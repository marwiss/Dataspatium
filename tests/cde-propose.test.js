// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Föreslå ändringarna in Dela's Till CDE (decision F123 a), against a virtual Dataregium and with the wheel stubbed
 * (Pyodide never runs here): the button is offered for a model fetched from a server with `ifc_changes` once it has steps since it
 * was fetched; the base version's file comes from the source's own server, the model's file is compared with it, and the proposal
 * goes with the AI panel's form, schema and provenance, the steps in place of an AI model; what the form cannot express is said at
 * the button with the way to a new version; the review takes values with personal data out or keeps them; the trial, the approval
 * and the collisions work as in the AI panel; and a person without the role editor is told before anything is computed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const ifcOps = D.require('data/ifc-ops');
  const basic = D.require('ui/basic');
  const overlays = D.require('ui/overlays');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const http = D.require('api/http');
  const { bridge } = D.require('data/python-bridge');
  const validation = D.require('data/ifc-validation');
  const idb = D.require('platform/storage/idb');
  const BASE = 'dataspatium-asset://tests/cde-propose';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const json = (data, status) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, status ? { status } : {});
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(25); }
  }
  /** What the virtual server answers, set by each test, and what it was asked. */
  const world = { changes: true, actions: ['update', 'createTopic', 'createDocument'], trials: 0, clean: true, approve: 'ok', refuse: '', base: fixtures.ifcText({ walls: 2 }), latest: 2, hits: [], sent: {} };
  D.net.virtual('tests/cde-propose/', (url) => {
    const rest = url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname;
    const path = rest.split('?')[0];
    world.hits.push(path);
    if (path === '/.well-known/dataregium') {
      const extensions = world.changes ? { ifc_changes: { enabled: true, schema: '/documents/1.0/ifc-changes/schema', snippet_type: 'DataregiumIfcChangeSet', max_changes: 10000, proposal_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal', approve_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal/approve', tried: true } } : {};
      return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions }));
    }
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token' }));
    if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
    if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'anna', name: 'Anna' }));
    if (path === '/bcf/3.0/projects/p-1') return Promise.resolve(json(Object.assign({ project_id: 'p-1', name: 'Testprojekt' }, /[?&]includeAuthorization=true/.test(rest) ? { authorization: { project_actions: world.actions } } : {})));
    if (path === '/bcf/3.0/projects/p-1/extensions') return Promise.resolve(json({ topic_type: ['Issue', 'Change proposal'], topic_status: ['Open'] }));
    if (path === '/bcf/3.0/projects/p-1/topics' && world.refuse) { const field = world.refuse; world.refuse = ''; return Promise.resolve(json({ code: 'validation_error', message: 'Invalid request. ' + field + ': <b>too long</b>', field }, 400)); }
    if (path === '/bcf/3.0/projects/p-1/topics') return Promise.resolve(json({ guid: 't-1', title: 'x' }, 201));
    if (path === '/bcf/3.0/projects/p-1/topics/t-1/snippet') return Promise.resolve({ kind: 'text', data: '' });
    if (path === '/documents/1.0/documents/doc-1/versions/2/download') return Promise.resolve({ kind: 'text', data: world.base });
    if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [{ document_id: 'doc-1', version_index: world.latest, version_number: String(world.latest) }] }));
    if (path === '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal') { world.trials++; return Promise.resolve(json(world.trials < 2 ? { state: 'queued' } : world.clean ? { state: 'clean', proposal_id: 'try-1', change_count: 2, applied: 2, issue_count: 0, error_count: 0, issues: [], ...(world.says || {}) } : { state: 'issues', change_count: 2, applied: 1, issue_count: 1, error_count: 1, issues: [{ kind: 'proposal', severity: 'error', message: 'change 2: the value is no longer EI60' }] })); }
    if (path === '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal/approve') {
      if (world.approve === 'details') return Promise.resolve(json({ message: 'The document has 2 newer versions and 1 of its changes collide with what came between', code: 'version_conflict', conflicts: ['#1062.NominalValue'], conflict_details: [{ key: '#1062.NominalValue', step_id: 1062, attribute: 'NominalValue', op: 'set', base: { type: 'IfcLabel', value: 'EI60' }, theirs: { type: 'IfcLabel', value: 'EI120' }, ours: { type: 'IfcLabel', value: 'EI90' }, version_index: 4, change_index: 1 }] }, 412));
      return Promise.resolve(json({ version_index: 3, version_number: '3', title: 'Hus' }, 201));
    }
    return Promise.resolve(json({ message: 'Not Found' }, 404));
  });
  /** What http.request was when the spy went in (other test files wrap it as they load), restored at the cleanup. */
  let realRequest = null;
  const spyRequest = (req) => { const u = String(req.url); if (u.startsWith(BASE) && req.body !== undefined) world.sent[u.slice(BASE.length).split('?')[0]] = { method: req.method, body: String(req.body) }; return realRequest(req); };
  /** The changes the stubbed wheel answers: a wall's name by its GlobalId, a property by its set's GlobalId and path. */
  const L = (v) => ({ type: 'IfcLabel', value: v });
  const NAME = { guid: '0Dataspatium0000000011', attribute: 'Name', op: 'set', old: 'Vägg 1.1', new: 'Vägg X' };
  const FIRE = { guid: '0Dataspatium0000000012', path: 'HasProperties[1]', attribute: 'NominalValue', op: 'set', old: L('EI60'), new: L('EI90') };
  const proposalOf = (changes, unexpressed, truncated) => ({ changes, truncated: !!truncated, instances: changes.length, unexpressed: Object.assign({ created: 0, deleted: 0, relations: 0, geometry: 0 }, unexpressed || {}) });
  let connector = null; let ds = null; let table = null; let panel = null; let current = null;
  /** What the review's dialog does: 'drop' or 'keep' the changes with personal data, or 'cancel'; and what it was shown. */
  const reviewing = { choice: 'drop', shown: [] };
  const ctx = {
    ui: { button: basic.button, toast: overlays.toast, dialog: { open: async (spec) => {
      const sel = /** @type {any} */ (spec.body.querySelector('[data-review-changes]'));
      reviewing.shown.push({ n: sel ? sel.getAttribute('data-review-changes') : null, text: spec.body.textContent });
      if (reviewing.choice === 'cancel') return false;
      if (sel) { sel.value = reviewing.choice; sel.dispatchEvent(new Event('change')); }
      return true;
    } } },
    shell: { log() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [] }) },
  };
  const realProposal = bridge.runIfcProposal; const realApply = bridge.runIfcApply;
  /** What the stubbed wheel was given, and what it answers next. */
  const wheel = { seen: [], answer: proposalOf([NAME, FIRE], { relations: 1 }) };
  const snippet = () => JSON.parse(world.sent['/bcf/3.0/projects/p-1/topics/t-1/snippet'].body);
  const button = () => /** @type {any} */ (panel.el.querySelector('[data-cde-propose]'));
  /** A button's tip (dm-button moves its title to the shared tooltip's data-tip). */
  const tipOf = (b) => { const inner = b && b.querySelector('button[data-tip]'); return inner ? inner.getAttribute('data-tip') : (b && b.tipText) || ''; };
  async function refresh() { await datasets.save(ds.id); current = await datasets.get(ds.id); panel.render(); }

  test('cde propose: the button is offered for a model from Dataregium with steps since it was fetched, and the changes go against the base from the server, with the steps as provenance', async (assert) => {
    realRequest = http.request; http.request = spyRequest;
    bridge.runIfcProposal = async (base, model) => { wheel.seen.push({ base: new TextDecoder().decode(base), model: new TextDecoder().decode(model) }); return wheel.answer; };
    connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dm-test-cde-propose', clientSecret: '' })).connector;
    await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
    ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Föreslå ändringarna');
    table = await datasets.create({ name: 'Brandklasser', columns: [{ name: 'guid', type: 'text' }, { name: 'Pset_WallCommon.FireRating', type: 'text' }], rows: [['0Dataspatium0000000011', 'EI90']] });
    const meta = await datasets.get(ds.id);
    // A reference on the source that is not the version's address: the base is fetched from the Documents API's own path.
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', kind: 'document', documentId: 'doc-1', versionIndex: 2, reference: BASE + '/elsewhere', fetchedAt: new Date().toISOString() } }) });
    current = await datasets.get(ds.id);
    panel = D.require('ui/share/cde-send').create(ctx, { dataset: () => current });
    document.body.appendChild(panel.el);
    panel.state.connectors = [connector]; panel.state.connector = connector;
    panel.state.takesChanges = await opencde.takesChanges(connector);
    assert.ok(panel.state.takesChanges, 'the server takes change proposals');
    panel.render();
    await waitFor(() => panel.state.stepsFor === ds.id, 3000, 'the steps read');
    assert.ok(panel.el.querySelector('[data-cde-send-version]') && !button(), 'no proposal before the model has changed');
    // A table written into the model (the wheel stubbed): the step is in the log after the fetch, and the button comes.
    await wait(5);
    const changed = fixtures.ifcText({ walls: 2 }).replace("IFCLABEL('EI60')", "IFCLABEL('EI90')").replace("'Vägg 1.1'", "'Vägg X'");
    bridge.runIfcApply = async () => ({ bytes: new TextEncoder().encode(changed), info: { changed: 1, rows: 1, file: 'testhus.ifc' }, log: [] });
    await recipes.apply(ds.id, 'ifc_apply_table', { table: table.id, key: 'guid' });
    assert.deepEqual((await ifcOps.stepsSinceFetch(ds.id)).steps, ['ifc_apply_table'], 'the step since the fetch');
    await refresh();
    const btn = await waitFor(() => button(), 3000, 'the button');
    assert.equal(btn.getAttribute('label'), t('cde.propose'), 'Föreslå ändringarna');
    assert.ok(btn.getAttribute('variant') !== 'primary' && panel.el.querySelectorAll('dm-button[variant="primary"]').length <= 1, 'not a second primary button');
    assert.equal(tipOf(btn), t('cde.propose.hint'), 'with its tip');
    await panel.propose({ title: 'Brandklass EI90', description: 'Från tabellen.' });
    assert.equal(panel.state.error, '', 'no error');
    assert.ok(world.hits.includes('/documents/1.0/documents/doc-1/versions/2/download') && !world.hits.includes('/elsewhere'), 'the base version fetched from the source\'s own server');
    assert.equal(wheel.seen.length, 1);
    assert.equal(wheel.seen[0].base, world.base, 'the wheel compares the server\'s file of the base version');
    assert.ok(wheel.seen[0].model.includes("IFCLABEL('EI90')") && wheel.seen[0].model.includes("'Vägg X'"), 'with the model\'s file now');
    const topic = JSON.parse(world.sent['/bcf/3.0/projects/p-1/topics'].body);
    assert.equal(topic.title, 'Brandklass EI90'); assert.equal(topic.topic_type, 'Change proposal', 'the project\'s type for proposals');
    assert.deepEqual(topic.bim_snippet, { snippet_type: 'DataregiumIfcChangeSet', is_external: false, reference: 'changes.json', reference_schema: BASE + '/documents/1.0/ifc-changes/schema' }, 'the same snippet as the AI panel\'s');
    const sent = snippet();
    assert.equal(sent.schema, BASE + '/documents/1.0/ifc-changes/schema');
    assert.deepEqual(sent.base, { document_id: 'doc-1', version_index: 2 }, 'the base version the model was fetched as');
    assert.equal(sent.provenance.user, 'Anna', 'the signed-in user');
    assert.equal(sent.provenance.ai_model, null, 'no AI model');
    assert.equal(sent.provenance.tool_call, 'ifc_apply_table', 'how the change was made');
    assert.ok(/^\d{4}-\d\d-\d\dT/.test(sent.provenance.created_at), 'and when');
    assert.deepEqual(sent.changes, [NAME, FIRE], 'the wheel\'s changes as they are');
    assert.equal(Object.keys(sent).sort().join(), 'base,changes,provenance,schema', 'nothing else in the snippet');
    const shown = panel.el.querySelector('[data-ai-proposed]');
    assert.ok(shown && shown.getAttribute('data-ai-proposed') === 't-1' && shown.textContent.includes('Brandklass'), 'the topic shown under the buttons');
    assert.ok(panel.el.querySelector('[data-cde-proposal]').getAttribute('data-cde-proposal') === '2', 'what the proposal carries');
    assert.ok((await datasets.log(ds.id)).some((e) => e.action === 'shared' && JSON.stringify(e.details).includes(t('cde.propose.log', { host: opencde.hostOf(BASE) }))), 'the proposal is in the dataset\'s history');
    // The server's trial and a manager's approval, as in the AI panel.
    await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'clean', 8000, 'the clean trial');
    await waitFor(() => panel.el.querySelector('[data-ai-approve-server]'), 3000, 'the approval button');
    await panel.approveOnServer({ confirmed: true });
    assert.equal(panel.state.error, '', 'approved without error');
    const approved = panel.el.querySelector('[data-ai-approved-server]');
    assert.ok(approved && approved.getAttribute('data-ai-approved-server') === '3', 'the new version shown');
    return 'ok';
  }, 60000);

  test('cde propose: a title the server refuses (400 with field) is told by the title when the dialog comes again (P-571)', async (assert) => {
    const D2 = () => document.querySelector('dialog[open] [data-ai-propose-title]');
    world.refuse = 'title';
    const proposing = panel.propose({ title: 'För lång titel', description: 'Orden står kvar.' });
    const title = /** @type {any} */ (await waitFor(D2, 8000, 'the dialog again'));
    const dlg = /** @type {any} */ (title.closest('dialog'));
    assert.equal(title.querySelector('.dm-field-error').textContent, t('cde.field.title'), 'by the title, in the app\'s words');
    assert.ok(!dlg.textContent.includes('too long'), 'not the server\'s');
    assert.ok(title.value === 'För lång titel' && dlg.querySelector('[data-ai-propose-description]').value === 'Orden står kvar.', 'what was written is kept');
    title.value = 'Kort titel';
    Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('ai.change.propose.send')).querySelector('button').click();
    await proposing;
    assert.equal(panel.state.error, '');
    assert.equal(JSON.parse(world.sent['/bcf/3.0/projects/p-1/topics'].body).title, 'Kort titel');
    assert.equal(panel.state.busy, '');
    return 'ok';
  }, 30000);

  test('cde propose: a base the server does not know is told at the top of the dialog, with what was written kept (P-665)', async (assert) => {
    world.refuse = 'base';
    const proposing = panel.propose({ title: 'Ny titel', description: 'Orden står kvar.' });
    const note = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-ai-propose-note]'), 8000, 'the dialog again'));
    const dlg = /** @type {any} */ (note.closest('dialog'));
    assert.ok(note.textContent === t('cde.field.base') && !dlg.textContent.includes('too long'), note.textContent);
    assert.equal(dlg.querySelector('[data-ai-propose-title]').value, 'Ny titel');
    Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('common.cancel')).querySelector('button').click();
    await proposing;
    assert.equal(panel.state.busy, '');
    return 'ok';
  }, 30000);

  test('cde propose: what the form cannot express is said at the button, with the way to a new version, and nothing goes', async (assert) => {
    const topics = () => world.hits.filter((p) => p === '/bcf/3.0/projects/p-1/topics').length;
    const before = topics();
    const button3 = t('cde.send.version', { n: '3' });
    const cases = [
      [proposalOf([], { created: 2, relations: 2 }), t('cde.propose.none.created', { n: '2', button: button3 })],
      [proposalOf([], { deleted: 1, relations: 1 }), t('cde.propose.none.unexpressed', { created: '0', deleted: '1', relations: '1', geometry: '0', button: button3 })],
      [proposalOf([], {}), t('cde.propose.none.same', { version: '2' })],
      [proposalOf([NAME], {}, true), t('cde.propose.none.truncated', { n: '1', button: button3 })],
    ];
    for (const [answer, words] of cases) {
      wheel.answer = answer;
      await panel.propose({ title: 'x' });
      const note = panel.el.querySelector('[data-cde-propose-note]');
      assert.ok(note && note.textContent === words, 'told why: ' + (note && note.textContent));
      assert.equal(tipOf(button()), words, 'the button says it too');
    }
    assert.equal(topics(), before, 'no topic was made');
    // While Python compares, the card says how far it has come, and Avbryt ends it without a fault (P-2978).
    const answers = bridge.runIfcProposal; let given = /** @type {any} */ (null);
    bridge.runIfcProposal = (_base, _model, o) => new Promise((_ok, no) => { given = o; o.signal.addEventListener('abort', () => no(Object.assign(new Error('x'), { name: 'AbortError' }))); });
    try {
      const going = panel.propose({ title: 'x' }); await waitFor(() => given, 5000, 'the comparison begun'); const bar = () => panel.el.querySelector('[data-cde-comparing] dm-progress');
      assert.ok(bar() && bar().hasAttribute('indeterminate') && bar().getAttribute('label') === t('cde.propose.comparing'), 'the comparison is said');
      given.onProgress({ done: 30, total: 120 }); assert.deepEqual([bar().getAttribute('value'), bar().hasAttribute('indeterminate')], ['25', false]);
      panel.render(); assert.equal(bar().getAttribute('value'), '25', 'kept when the card is drawn again'); panel.el.querySelector('[data-cde-comparing-stop] button').click(); await going;
      assert.deepEqual([panel.state.error, panel.state.busy, bar(), topics()], ['', '', null, before], 'ended, and nothing said to be wrong');
    } finally { bridge.runIfcProposal = answers; }
    // A proposal with something only the description can tell: the dialog lists it beside the count, and a cancel sends nothing.
    wheel.answer = proposalOf([NAME], { geometry: 1, relations: 2 });
    const realOpen = overlays.dialog.open; let asked = null;
    overlays.dialog.open = async (spec) => { asked = spec; return false; };
    try { await panel.propose(); } finally { overlays.dialog.open = realOpen; }
    assert.ok(asked && asked.title === t('ai.change.propose.title'), 'the dialog asked for the words');
    const text = asked.body.textContent;
    assert.ok(text.includes(t('ai.change.propose.summary', { n: '1', m: '1' })) && text.includes(t('cde.propose.unexpressed', { created: '0', deleted: '0', relations: '2', geometry: '1' })), 'what goes and what does not: ' + text);
    assert.ok(text.includes(t('op.ifc_apply_table')) && text.includes('Testprojekt'), 'how the change was made and where it goes');
    assert.ok(/** @type {any} */ (asked.body.querySelector('[data-ai-propose-description]')).value.includes(t('cde.propose.unexpressed', { created: '0', deleted: '0', relations: '2', geometry: '1' })), 'the description tells it');
    assert.equal(topics(), before, 'cancelled: nothing sent');
    return 'ok';
  }, 30000);

  test('cde propose: the review takes a value with personal data out of the proposal or keeps it, and a cancel sends nothing', async (assert) => {
    const MAIL = { guid: '0Dataspatium0000000016', attribute: 'Description', op: 'set', old: null, new: 'Kontakt anna.andersson@example.se' };
    wheel.answer = proposalOf([NAME, MAIL], {});
    reviewing.choice = 'drop'; reviewing.shown = [];
    await panel.propose({ title: 'Med e-post' });
    assert.equal(reviewing.shown.length, 1, 'the review was shown'); assert.equal(reviewing.shown[0].n, '1', 'with the one change');
    assert.ok(reviewing.shown[0].text.includes(t('review.changes.note')), 'and why it cannot be pseudonymised');
    assert.deepEqual(snippet().changes, [NAME], 'the change with the e-mail address was taken out');
    reviewing.choice = 'keep';
    await panel.propose({ title: 'Med e-post' });
    assert.deepEqual(snippet().changes, [NAME, MAIL], 'kept when the person keeps it');
    reviewing.choice = 'cancel'; delete world.sent['/bcf/3.0/projects/p-1/topics/t-1/snippet'];
    await panel.propose({ title: 'Med e-post' });
    assert.ok(!world.sent['/bcf/3.0/projects/p-1/topics/t-1/snippet'], 'cancelled: nothing sent');
    // The words of the issue are asked about too, also when the values hold nothing (P-2499).
    wheel.answer = proposalOf([NAME], {}); reviewing.choice = 'drop'; reviewing.shown = []; const TOPIC = '/bcf/3.0/projects/p-1/topics';
    await panel.propose({ title: 'Namn', description: 'Ring anna.andersson@example.se' });
    assert.deepEqual([reviewing.shown.length, reviewing.shown[0].text.includes(t('review.topic.note'))], [1, true], 'asked about the words');
    assert.ok(/^Ring [0-9a-f]{16}$/.test(JSON.parse(world.sent[TOPIC].body).description), 'a code in the issue: ' + world.sent[TOPIC].body);
    reviewing.choice = 'cancel'; delete world.sent[TOPIC]; await panel.propose({ title: 'Namn', description: 'Ring anna.andersson@example.se' }); assert.ok(!world.sent[TOPIC], 'cancelled: no issue');
    reviewing.choice = 'drop';
    // Without personal data no review is shown.
    wheel.answer = proposalOf([NAME], {}); reviewing.shown = [];
    await panel.propose({ title: 'Utan' });
    assert.equal(reviewing.shown.length, 0, 'nothing to decide on');
    reviewing.choice = 'drop';
    return 'ok';
  }, 30000);

  test('cde propose: a person\'s name never goes in a change set, the dialog says so before anything is sent, and names alone are no proposal (P-1900)', async (assert) => {
    const WHO = { guid: '0Dataspatium0000000011', path: 'GivingApproval.ThePerson', attribute: 'FamilyName', op: 'set', old: null, new: 'Testsson' }; const FIRST = { step_id: 77, attribute: 'GivenName', op: 'set', old: 'Test', new: 'Tess' };
    const SNIPPET = '/bcf/3.0/projects/p-1/topics/t-1/snippet'; wheel.answer = proposalOf([NAME, WHO, FIRST], {}); delete world.sent[SNIPPET];
    const going = panel.propose(); const dlg = await waitFor(() => document.querySelector('dialog[open]'), 8000, 'the words\' dialog');
    assert.ok(dlg.textContent.includes(t('cde.propose.persons')), dlg.textContent); assert.ok(!world.sent[SNIPPET], 'nothing sent yet');
    /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button')).click(); await going;
    assert.equal(panel.state.error, ''); assert.deepEqual(snippet().changes, [NAME]); assert.ok(!/Testsson|Tess/.test(JSON.stringify(world.sent)), 'the names in nothing that was sent');
    delete world.sent[SNIPPET]; wheel.answer = proposalOf([WHO], {}); await panel.propose({ title: 'Bara namn' });
    assert.ok(!world.sent[SNIPPET] && panel.state.proposalNote === t('cde.propose.none.persons'), panel.state.proposalNote);
    return 'ok';
  }, 30000);

  test('cde propose: a collision with a newer version is decided as in the AI panel, and the proposal goes again against the latest', async (assert) => {
    wheel.answer = proposalOf([NAME, FIRE], {});
    world.trials = 0; world.clean = true; world.approve = 'details';
    await panel.propose({ title: 'Krock' });
    await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'clean', 8000, 'the clean trial');
    await panel.approveOnServer({ confirmed: true });
    assert.equal(panel.state.error, t('ai.change.approve.server.conflict.choose', { k: '1' }), 'told to choose');
    const row = panel.el.querySelector('[data-ai-conflict="0"]');
    assert.ok(row.textContent.startsWith(t('ifcvalue.FireRating')) && row.querySelector('[data-tip="#1062.NominalValue"]'), 'the record by its name, the key in the tip: ' + row.textContent);
    assert.ok(row && row.textContent.includes('EI60') && row.textContent.includes('EI120') && row.textContent.includes('EI90'), 'base, what came between and the proposal: ' + (row && row.textContent));
    // The document moved on after the proposal went (the app merges before a proposal on a stale base, tests/ifc-merge.test.js).
    world.latest = 4;
    await panel.resolveConflicts(['ours']);
    assert.equal(panel.state.error, '', 'sent again');
    const again = snippet();
    assert.equal(again.base.version_index, 4, 'against the latest version');
    assert.deepEqual(again.changes.map((c) => [c.attribute, c.old]), [['Name', 'Vägg 1.1'], ['NominalValue', L('EI120')]], 'the kept change with what came between as its old value');
    assert.equal(again.provenance.tool_call, 'ifc_apply_table', 'the provenance kept');
    world.approve = 'ok'; world.latest = 2;
    return 'ok';
  }, 30000);

  test('cde propose: without the role editor the person is told before anything is computed, and a server without ifc_changes offers no button', async (assert) => {
    wheel.seen = []; world.actions = ['createTopic'];
    await panel.propose({ title: 'x' });
    assert.equal(panel.state.error, t('ai.change.propose.role.none'), 'told about the role');
    assert.equal(wheel.seen.length, 0, 'nothing computed');
    world.actions = ['update', 'createTopic', 'createDocument'];
    panel.state.takesChanges = false; panel.render();
    assert.ok(!button() && panel.el.querySelector('[data-cde-send-version]'), 'only the new version');
    // A step before the fetch does not count.
    const meta = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: Object.assign({}, meta.source.cde, { fetchedAt: new Date(Date.now() + 1000).toISOString() }) }) });
    assert.deepEqual((await ifcOps.stepsSinceFetch(ds.id)).steps, [], 'fetched after the step');
    return 'ok';
  }, 30000);

  test('cde propose: the check before sharing says whether the model has been checked against the IDS, its verdict and whether it changed since, and never stops the sending', async (assert) => {
    const line = () => /** @type {HTMLElement|null} */ (panel.el.querySelector('[data-cde-check]'));
    const again = async () => { panel.state.checksFor = null; panel.render(); await waitFor(() => panel.state.checksFor === ds.id && panel.state.checks, 3000, 'the checks read'); return waitFor(() => line(), 3000, 'the line'); };
    await idb.setSetting(validation.PREFIX + ds.id, {});
    let el = await again();
    assert.equal(el.getAttribute('data-cde-check'), 'none', 'not checked');
    assert.equal(el.textContent, t('cde.send.check.none'));
    assert.ok(panel.el.querySelector('[data-cde-send-version]'), 'the sending is still offered');
    await validation.record(ds.id, 'ids', { file: 'Bygglov.ids', checks: 12, pass: 10, fail: 2 });
    el = await again();
    assert.equal(el.getAttribute('data-cde-check'), 'fail', 'two requirements fail');
    assert.ok(el.textContent.includes('Bygglov.ids') && el.textContent.includes('12') && el.classList.contains('dm-warn'), el.textContent);
    assert.equal(el.getAttribute('data-cde-check-stale'), '0', 'the model has not changed since');
    await validation.record(ds.id, 'ids', { file: 'Bygglov.ids', checks: 12, pass: 12, fail: 0, at: '2000-01-01T00:00:00.000Z' });
    el = await again();
    assert.equal(el.getAttribute('data-cde-check'), 'pass', 'all met');
    assert.equal(el.getAttribute('data-cde-check-stale'), '1', 'but the model has changed since');
    assert.ok(el.textContent.endsWith(t('cde.send.check.stale')), el.textContent);
    await idb.deleteSetting(validation.PREFIX + ds.id);
    return 'ok';
  }, 30000);

  test('cde propose: a change set no one asked the AI for is a change set, carries no AI model, and one change is said in the singular (R8)', async (assert) => {
    const tools = JSON.stringify({ provider: 'Claude', model: 'm', questions: [], at: '2026-12-21T00:00:00Z' });
    const asked = JSON.stringify({ provider: 'Claude', model: 'm', questions: ['Rita väggarna'], at: '2026-12-21T00:00:00Z' });
    assert.equal(ifcOps.askedAi(tools), false, 'the tools name a provider they never used');
    assert.equal(ifcOps.askedAi(asked), true);
    assert.equal(ifcOps.askedAi('not json'), false);
    assert.equal(recipes.describe('ifc_changeset', { provenance: tools }), t('op.ifc_changeset.hand'), 'Ändringsset in the log');
    assert.equal(recipes.describe('ifc_changeset', { provenance: asked }), t('op.ifc_changeset'), 'AI-ändring where the AI was asked');
    // What the set did stands with it: its steps' names with their number, three of them and the rest counted.
    const did = (...names) => recipes.describe('ifc_changeset', { provenance: tools, changes: JSON.stringify(names.map((tool) => ({ tool }))) }).replace(t('op.ifc_changeset.did', { kind: t('op.ifc_changeset.hand'), what: '' }), '');
    const say = (tool) => t('ai.tool.' + tool);
    assert.equal(did('set_properties', 'create_wall', 'set_properties'), `${say('set_properties')} (2), ${say('create_wall')}`);
    assert.equal(did('set_properties', 'create_wall', 'set_material', 'create_slab', 'no_such'), `${say('set_properties')}, ${say('create_wall')}, ${say('set_material')}, ${t('op.ifc_changeset.more', { n: 2 })}`);
    assert.equal(did('no_such'), t('op.ifc_changeset.only', { n: 1 })); assert.equal(recipes.describe('ifc_changeset', { changes: 'not json' }), t('op.ifc_changeset.hand'));
    assert.equal(t('ai.change.propose.summary', { n: '1', m: '1' }), t('ai.change.propose.summary.one'), 'one attribute change on one instance');
    assert.equal(t('ai.change.trial.clean', { applied: '1', n: '1' }), t('ai.change.trial.clean.one'), 'the trial of one change');
    assert.equal(t('proposals.row', { n: '1', changes: '1', base: '15', author: 'a', when: 'w' }), t('proposals.row.one', { base: '15', author: 'a', when: 'w' }), 'one change against a version');
    return 'ok';
  });

  test('cde send: a model goes back to the server it came from, whichever stands first in the list (K45)', async (assert) => {
    const before = (await families.createConnector('opencde', { baseUrl: BASE + '/a', clientId: 'dm-test-first', clientSecret: '' })).connector;
    const later = (await families.createConnector('opencde', { baseUrl: BASE + '/z', clientId: 'dm-test-last', clientSecret: '' })).connector;
    const own = await datasets.get(ds.id); let shown = Object.assign({}, own, { id: 'x-1', source: { cde: { connectorId: later.id } } });
    const one = D.require('ui/share/cde-send').create(ctx, { dataset: () => shown });
    try {
      await one.start(); assert.equal(one.state.connector.id, later.id, 'the last one\'s model');
      shown = Object.assign({}, own, { id: 'x-2', source: { cde: { connectorId: before.id } } }); one.render(); assert.equal(one.state.connector.id, before.id, 'and the first one\'s when it is chosen');
      shown = Object.assign({}, own, { id: 'x-3', source: { kind: 'file' } }); one.render(); assert.equal(one.state.connector.id, before.id, 'one from no server keeps what is chosen');
    } finally { one.destroy(); for (const c of [before, later]) await connectors.remove(c.id); }
    return 'ok';
  });

  test('cde propose: who approves is the server\'s own word when it says it, a team without a user name, and as before when it does not (P-2358)', async (assert) => {
    const life = D.require('ui/share/change-proposal'); const was = { trials: world.trials, clean: world.clean, actions: world.actions }; world.clean = true;
    const tried = async (says) => {
      world.says = says; world.trials = 5; const mine = /** @type {any} */ ({ guid: 't-1', title: 'x', trial: { state: 'queued' }, approveUrl: BASE + '/approve', picks: [] }); const state = { cde: { projectId: 'p-1', connectorId: connector.id }, proposed: mine }; let asked = 0;
      const one = life.create({ state, log() {}, fail() { asked++; }, render() {} }); await one.trial(connector, BASE + '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal', mine);
      const el = document.createElement('div'); el.append(...one.view().filter(Boolean)); const who = el.querySelector('[data-ai-approve-who]');
      // Where the server has said no, nothing is asked of it.
      if (says.may_approve === false) { mine.trial.id = 'try-1'; await one.approve({ confirmed: true }); assert.deepEqual([asked, !!mine.approved], [0, false], 'not asked in vain'); }
      return { button: !!el.querySelector('[data-ai-approve-server]'), who: who ? who.textContent : '', kept: one.kept() };
    };
    try {
      world.actions = ['update', 'createTopic', 'createDocument'];
      const team = await tried({ may_approve: false, approvers: { role: 'team_responsible', team: 'Stomme', username: 'bo' } });
      assert.deepEqual([team.button, team.who], [false, t('ai.change.approve.server.team.user', { team: 'Stomme', user: 'bo' })]); assert.deepEqual(team.kept.approvers, { role: 'team_responsible', team: 'Stomme', username: 'bo' });
      assert.equal((await tried({ may_approve: false, approvers: { role: 'team_responsible', team: 'Stomme' } })).who, t('ai.change.approve.server.team', { team: 'Stomme' }), 'only the team where the name is not given');
      assert.deepEqual([(await tried({ may_approve: false, approvers: { role: 'manager' } })).who, (await tried({ may_approve: true, approvers: { role: 'manager' } })).button], [t('ai.change.approve.server.who'), true]);
      // The project has another person approve: said with who may, and what to do when nobody else may, which only `available` false says (P-3236).
      const own = { may_approve: false, may_approve_reason: 'own_proposal', may_reject: true }; const key = 'ai.change.approve.server.own';
      for (const [approvers, words] of /** @type {Array<[any, string]>} */ ([[{ role: 'manager' }, t(key)], [{ role: 'team_responsible', team: 'Stomme' }, t(key + '.team', { team: 'Stomme' })], [{ role: 'team_responsible', team: 'Stomme', username: 'bo' }, t(key + '.team.user', { team: 'Stomme', user: 'bo' })], [{ role: 'manager', available: true }, t(key)], [{ role: 'manager', available: false }, t(key + '.none')], [undefined, t(key)]])) {
        const got = await tried(Object.assign({ approvers }, own)); assert.deepEqual([got.button, got.who, got.kept.approvers.own], [false, words, true], JSON.stringify(approvers));
      }
      assert.ok(t(key + '.none') !== t(key) && !life.approversOf({ may_approve: false, approvers: { role: 'manager', available: false } }).none && !(await tried({ may_approve: true, approvers: { role: 'manager' } })).who, 'the requirement turned off');
      assert.deepEqual([life.isOwn({ status: 403, code: 'own_proposal' }), life.isOwn({ status: 403, code: 'forbidden' }), life.ownOf().own], [true, false, true]);
      assert.ok((await tried({})).button, 'a manager, by the project\'s own actions'); world.actions = ['createTopic', 'createDocument'];
      const old = await tried({}); assert.deepEqual([old.button, old.who, old.kept.approvers], [false, t('ai.change.approve.server.who'), null], 'as before when the server says nothing');
      assert.equal(life.approversOf({ approvers: { role: 'something else' } }), null);
    } finally { delete world.says; Object.assign(world, was); }
    return 'ok';
  }, 30000);

  test('cde propose: a trial that came without its id is read anew and never approved without one, and without one still the person is told so (P-3193)', async (assert) => {
    const life = D.require('ui/share/change-proposal'); const was = { trials: world.trials, clean: world.clean, approve: world.approve }; Object.assign(world, { clean: true, trials: 5, approve: 'ok' });
    const path = '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal'; const count = (/** @type {string} */ p) => world.hits.filter((/** @type {string} */ x) => x === p).length;
    const mine = /** @type {any} */ ({ guid: 't-1', title: 'x', trial: { state: 'queued' }, approveUrl: BASE + path + '/approve', proposalUrl: BASE + path, picks: [] }); const before = count(path + '/approve'); const state = /** @type {any} */ ({ cde: { connectorId: connector.id, projectId: 'p-1', documentId: 'doc-1' }, proposed: mine });
    try {
      const one = life.create({ state, log() {}, fail(/** @type {any} */ err) { state.error = String(err); }, render() {} }); world.says = { proposal_id: null, may_approve: true }; await one.trial(connector, mine.proposalUrl, mine); assert.deepEqual([mine.trial.state, mine.trial.id], ['clean', null]);
      let read = count(path); await one.approve({ confirmed: true });
      assert.deepEqual([count(path) - read, count(path + '/approve') - before, state.error, state.approvingServer, !!mine.approved], [1, 0, t('proposals.err.noid'), false, false], 'read once, not approved, and said why');
      world.says = { proposal_id: 'try-2', may_approve: true }; read = count(path); await one.approve({ confirmed: true });
      assert.deepEqual([count(path) - read, count(path + '/approve') - before, state.error, mine.trial.id], [1, 0, t('proposals.err.reread'), 'try-2'], 'what is there now is for the person to read');
      await one.approve({ confirmed: true }); assert.deepEqual([count(path + '/approve') - before, state.error, mine.approved && mine.approved.index], [1, '', 3], 'and then approved');
    } finally { delete world.says; Object.assign(world, was); }
    return 'ok';
  }, 30000);

  test('cde propose: cleanup', async () => {
    bridge.runIfcProposal = realProposal; bridge.runIfcApply = realApply;
    if (realRequest && http.request === spyRequest) http.request = realRequest;
    if (panel) { panel.destroy(); panel.el.remove(); }
    if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    for (const d of [ds, table]) if (d) await datasets.remove(d.id).catch(() => {});
    return 'ok';
  });

  test('cde send: the review of a next version is given the version it was made from, out of the browser when it is kept there', async (assert) => {
    const send = await D.ensure(['cde'], () => D.require('ui/share/cde-send')); const connectors = D.require('api/connectors'); const opencde = D.require('api/families/opencde');
    const was = { get: connectors.get, kept: opencde.keptBase }; const bytes = new Uint8Array([1, 2]);
    try {
      connectors.get = async (id) => ({ id }); opencde.keptBase = async (c, doc, version) => (c.id === 'k' && doc === '7' && version === 3 ? { bytes } : null);
      const to = send.toOf({ id: 'a', source: { cde: { connectorId: 'k', documentId: 7, versionIndex: 3 } } }, { versionOf: true });
      assert.deepEqual(to.versionOf, ['a']); assert.equal(await to.base(), bytes);
    } finally { connectors.get = was.get; opencde.keptBase = was.kept; }
    return 'ok';
  });
})();
