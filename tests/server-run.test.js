// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Kör på servern (P-2108): steps and checks run on the model's own server, against a mocked Dataregium under D.net.virtual that
 * speaks its ifc-runs (ADR 0043). Nothing is offered without the server's yes and nothing sent before the person's, the steps' texts are
 * reviewed first, the run is followed and stopped, and its trial becomes a proposal like any other. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('tier.servers');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const http = D.require('api/http');
  const connectors = D.require('api/connectors');
  const BASE = 'dataspatium-asset://serverrun/one'; const P = 'eeeeeeee-1111-4222-8333-666666666666';
  const RUNS = `/documents/1.0/projects/${P}/ifc-runs`; const PROPOSAL = `/bcf/3.0/projects/${P}/topics/topic-1/ifc-proposal`;
  async function waitFor(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 10000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 20)); } }
  const json = (/** @type {any} */ data, status = 200) => ({ kind: 'text', data: data === null ? '' : JSON.stringify(data), status });
  const MB = 1024 * 1024;
  /** What the server says and has been sent. @type {any} */
  let srv = {};
  const fresh = () => ({ may: { allowed: true, limits: { change: { max_file_bytes: 512 * MB, max_seconds: 300 }, check: { max_file_bytes: 512 * MB, max_seconds: 300 } }, max_unfinished: 3, max_order_bytes: 5000000, runs: [] }, offered: true, orders: [], deleted: [], runs: new Map(), refuse: null, asked: 0, next: null });
  const trial = (/** @type {any} */ more) => Object.assign({ state: 'clean', kind: 'change_set', created_at: '2026-12-25T08:00:00Z', change_count: 1, applied: 1, issue_count: 0, error_count: 0, issues: [], notes: [], objects: ['0Vagg00000000000000001'], removed: [] }, more || {});
  const run = (/** @type {string} */ id, /** @type {any} */ more) => Object.assign({ run_id: id, kind: 'change', state: 'queued', document_id: 'doc1', version_index: 1, author: 'bo', created_at: '2026-12-25T08:00:00Z', expires_at: '2027-01-01T08:00:00Z', url: BASE + RUNS + '/' + id }, more);

  async function serve(signIn = true) {
    srv = fresh(); const seen = /** @type {any[]} */ ([]);
    D.net.virtual('serverrun/one/', (/** @type {any} */ url) => {
      const req = seen[seen.length - 1] || {}; const path = String(url).slice(BASE.length).split('?')[0]; const method = String(req.method || 'GET');
      const say = (/** @type {any} */ data, status = 200) => Promise.resolve(json(data, status));
      if (path === '/foundation/versions') return say({ versions: [{ api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return say({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] });
      if (path === '/foundation/oauth2/token') return say({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 });
      if (path === '/foundation/1.0/current-user') return say({ id: 'bo', name: 'bo' });
      if (path === '/.well-known/dataregium') return say({ server: { name: 'Dataregium' }, tier: 'bim-gis', apis: {}, extensions: Object.assign({ ifc_changes: { enabled: true, tried: true, ops_form: 'dataspatium-tools/1', made_by: ['hand', 'code', 'ai'], schema: '/documents/1.0/ifc-changes/schema' } }, srv.offered ? { ifc_runs: { enabled: true, url: '/documents/1.0/projects/{project_id}/ifc-runs', run_url: '/documents/1.0/projects/{project_id}/ifc-runs/{run_id}', kinds: ['change', 'check'] } } : {}) });
      if (path === RUNS && method === 'POST') {
        const body = JSON.parse(String(req.body)); srv.orders.push(body); if (srv.refuse) return say(srv.refuse.body, srv.refuse.status);
        const id = 'run-' + srv.orders.length; const made = run(id, Object.assign({ kind: body.kind, position: 2 }, body.propose === undefined ? {} : { propose: body.propose }, body.propose ? { result: { topic_guid: 'topic-1', proposal_url: BASE + PROPOSAL } } : {}));
        srv.runs.set(id, [{}, { position: 0 }, { state: 'running', position: undefined, started_at: '2026-12-25T08:01:00Z' }].concat(srv.next || [{ state: 'done', position: undefined, trial: body.kind === 'change' && !body.propose ? trial() : undefined }]).map((x) => Object.assign({}, made, x)));
        return say(made, 202);
      }
      if (path === RUNS) { srv.asked += 1; return say(srv.may); }
      const id = path.startsWith(RUNS + '/') ? path.slice(RUNS.length + 1) : '';
      if (id) {
        const steps = srv.runs.get(id); if (!steps) return say({ message: 'Run not found', code: 'not_found' }, 404);
        if (method === 'DELETE') { srv.deleted.push(id); srv.runs.set(id, [Object.assign({}, steps[0], { state: 'cancelled', position: undefined })]); return say(null, 204); }
        // Held at a state until the test lets it on.
        const at = srv.hold ? steps.findIndex((/** @type {any} */ x) => x.state === srv.hold) : -1; const now = at >= 0 ? steps[at] : steps[0]; if (at < 0 && steps.length > 1) steps.shift(); return say(now);
      }
      if (path === PROPOSAL) return say(trial({ proposal_id: 'try-1', may_approve: true }));
      if (path === '/documents/1.0/documents/doc1/versions/1/ifc-validation') return say(srv.report || { status: 'issues', issue_count: 2, error_count: 1, issues: [{ kind: 'schema', severity: 'error', message: 'Fel <b>ett</b>', step_id: 7 }, { kind: 'rule', rule: 'GRF003', severity: 'warning', message: 'Två' }] });
      if (path === '/documents/1.0/documents/doc1/versions/1/metadata') return say({ metadata: [{ name: 'ifc_validation_status', value: ['issues'], data_type: 'string' }, { name: 'ifc_validation_issues', value: ['2'], data_type: 'string' }] });
      return say({ message: 'Not Found', code: 'not_found' }, 404);
    });
    const { opencde, families } = await D.ensure(['families'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const real = http.request; http.request = (/** @type {any} */ req) => { if (String(req.url).startsWith(BASE)) seen.push(req); return real(req); };
    const connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.capabilities(connector, { force: true });
    const login = () => opencde.login(connector, { popup: (/** @type {string} */ url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
    if (signIn) await login();
    return { connector, opencde, login, done: async () => { http.request = real; D.net.unvirtual('serverrun/one/'); await connectors.remove(connector.id).catch(() => {}); } };
  }
  /** A model as if fetched from the server. */
  async function house(/** @type {any} */ connector, name = 'Körhuset') {
    const ds = await importer.run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, name);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, ds.source, { cde: { connectorId: connector.id, projectId: P, projectName: 'Kvarnen', documentId: 'doc1', versionIndex: 1, kind: 'document', fetchedAt: new Date(Date.now() + 1000).toISOString() } }) });
    return datasets.get(ds.id);
  }
  const dialogOpen = (/** @type {string} */ what) => waitFor(() => document.querySelector('dialog[open]'), what);
  const yes = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button')).pop()).querySelector('button').click();
  const no = () => /** @type {any} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button')).querySelector('button').click();
  const closed = () => waitFor(() => !document.querySelector('dialog[open]'), 'the dialog closed');
  /** The part of Ändringar by itself, with the steps given and the flow of a proposal it hands over to. */
  function part(/** @type {any} */ ds, /** @type {any} */ net, /** @type {any[]} */ ops) {
    const box = document.createElement('div'); document.body.appendChild(box);
    const state = { cde: ds.source.cde, changeset: { ops }, proposed: null, error: '' }; let sum = 'a'; let held = '';
    const render = () => { const v = r.view(); box.replaceChildren(...(v ? [v] : [])); };
    const flow = D.require('ui/share/change-proposal').create({ state, log: () => {}, fail: (/** @type {any} */ err) => { state.error = String(err.message || err); }, render: () => {}, datasetId: ds.id });
    const r = D.require('ui/share/server-run').change({ state, ctx: { ui: {}, shell: { log: () => {} } }, datasetId: ds.id, render, log: () => {}, flow, busy: () => false, sum: () => sum, held: () => held, know: async () => {}, pollMs: 15,
      words: async () => ({ title: 'Brandklass', description: 'Ring 070-123 45 67', hint: 'Skickas' }), steps: async () => ({ ops: state.changeset.ops, madeBy: ops.map(() => 'hand'), changesetId: 'cs-1' }) });
    const q = (/** @type {string} */ s) => /** @type {any} */ (box.querySelector(s));
    return { r, state, render, q, set: (/** @type {any} */ o) => { if (o.sum) sum = o.sum; if (o.held !== undefined) held = o.held; }, done: () => { r.destroy(); box.remove(); }, net };
  }
  const STEPS = [{ tool: 'set_properties', ids: ['0Vagg00000000000000001'], pset: 'Pset_WallCommon', properties: { FireRating: 'EI60', Reference: 'fråga anna.andersson@example.com' } }];

  test('server run: the steps are offered, asked about, reviewed, tried and proposed, and nothing leaves before the last yes', async (/** @type {any} */ assert) => {
    const net = await serve(); const ds = await house(net.connector); const p = part(ds, net, STEPS);
    try {
      p.render(); assert.ok(!p.q('[data-server-run-part]'), 'nothing is offered before the server has said yes');
      await p.r.look(net.connector); p.render();
      assert.ok(p.q('[data-server-run-offer="yes"]') && !p.q('[data-server-run-start]').hasAttribute('disabled'), 'the server says yes');
      let going = p.r.start(false); let dlg = await dialogOpen('the question');
      assert.ok(['Kvarnen', net.connector.name].every((x) => dlg.textContent.includes(x)), 'what goes and where: ' + dlg.textContent);
      no(); await going; assert.equal(srv.orders.length, 0, 'a no sends nothing'); await closed();
      going = p.r.start(false); await dialogOpen('the question'); yes();
      dlg = await waitFor(() => document.querySelector('[data-review-steps-dialog]'), 'the review'); assert.equal(srv.orders.length, 0, 'the review comes before anything is sent');
      no(); await going; assert.equal(srv.orders.length, 0, 'and a no there sends nothing'); await closed();
      srv.hold = 'queued'; going = p.r.start(false); await dialogOpen('the question'); yes(); await waitFor(() => document.querySelector('[data-review-steps-dialog]'), 'the review'); yes();
      await waitFor(() => p.q('[data-server-run="queued"]'), 'the queue'); assert.equal(p.q('[data-server-run]').textContent, t('serverrun.queued.place', { n: 2 }), 'the place in the queue'); assert.ok(p.q('[data-server-run-stop]') && !p.q('[data-server-run-start]'), 'one at a time, with a way to stop');
      srv.hold = ''; await going;
      const sent = srv.orders[0]; const text = JSON.stringify(sent);
      assert.deepEqual([sent.kind, sent.propose, sent.change_set.base, sent.change_set.ops_form, sent.change_set.changes, sent.change_set.changeset_id, sent.change_set.made_by], ['change', false, { document_id: 'doc1', version_index: 1 }, 'dataspatium-tools/1', [], 'cs-1', ['hand']]);
      assert.ok(!text.includes('anna.andersson') && !text.includes('ISO-10303') && /^fråga [0-9a-f]{16}$/.test(sent.change_set.ops[0].properties.Reference), 'the address goes as a code, and no file goes: ' + sent.change_set.ops[0].properties.Reference);
      assert.deepEqual([sent.change_set.ops[0].ids, STEPS[0].properties.Reference], [['0Vagg00000000000000001'], 'fråga anna.andersson@example.com'], 'the GlobalId is as it was, and so is the step here');
      assert.equal(p.q('[data-server-run-trial]').getAttribute('data-server-run-trial'), 'clean'); assert.equal(p.q('[data-server-run-objects]').textContent, t('serverrun.objects', { made: 1, gone: 0 }));
      // Other steps than those tried: the trial is told to be old, and cannot be proposed.
      p.set({ sum: 'b' }); p.render(); assert.ok(p.q('[data-server-run-old]') && p.q('[data-server-run-propose]').hasAttribute('disabled') && p.q('[data-server-run-start]'), 'changed since'); p.set({ sum: 'a' }); p.render();
      going = p.r.start(true); dlg = await dialogOpen('the words'); assert.ok(dlg.querySelector('[data-ai-propose-title]'), 'an issue has words'); yes(); await waitFor(() => document.querySelector('[data-review-steps-dialog]'), 'the review'); yes(); await going;
      const second = srv.orders[1]; assert.ok(second.propose === true && second.title === 'Brandklass' && /^Ring [0-9a-f]{16}$/.test(second.description), 'the issue\'s words are reviewed too: ' + second.description);
      assert.equal(second.change_set.ops[0].properties.Reference, sent.change_set.ops[0].properties.Reference, 'the same value has the same code');
      assert.deepEqual([p.state.proposed.guid, p.state.proposed.trial.state, p.state.proposed.trial.id, p.state.proposed.mayApprove, p.state.proposed.sent, !!p.state.proposed.changeSet], ['topic-1', 'clean', 'try-1', true, 'a', true], 'from here a proposal like any other');
      assert.ok(!p.q('[data-server-run]') && await D.require('data/ifc-runs').kept(ds.id) === null, 'the run has been handed over');
    } finally { p.done(); await datasets.remove(ds.id); await net.done(); }
    return 'ok';
  }, 60000);

  test('server run: a server that says no, or nothing, is offered to nobody, and one refused by the browser is told why', async (/** @type {any} */ assert) => {
    const net = await serve(); const ds = await house(net.connector); let p = part(ds, net, STEPS);
    try {
      const offer = () => { const el = p.q('[data-server-run-offer]'); return el ? el.getAttribute('data-server-run-offer') + ': ' + el.textContent : ''; };
      srv.may = Object.assign({}, srv.may, { allowed: false, reason: 'off' }); await p.r.look(net.connector); p.render(); assert.equal(offer(), '', 'a no is not said to one who has not asked');
      await p.r.start(false); assert.ok(!document.querySelector('dialog[open]') && srv.orders.length === 0, 'nor can it be passed by');
      for (const reason of ['off', 'tier', 'role']) { srv.may.reason = reason; await p.r.tooLarge(); p.render(); assert.equal(offer(), 'no: ' + t('serverrun.no.' + reason)); assert.ok(!p.q('[data-server-run-start]'), 'no button'); }
      srv.offered = false; await net.opencde.capabilities(net.connector, { force: true }); await p.r.tooLarge(); p.render(); assert.equal(offer(), 'no: ' + t('serverrun.no.none'), 'an older server');
      srv.offered = true; await net.opencde.capabilities(net.connector, { force: true });
      // The server says yes, but the steps cannot go: why is said beside the grey button.
      srv.may = fresh().may; srv.may.limits.change.max_file_bytes = 100; await p.r.tooLarge(); p.render(); assert.ok(/^held: /.test(offer()) && p.q('[data-server-run-start]').hasAttribute('disabled'), 'larger than the server takes: ' + offer());
      srv.may = fresh().may; p.set({ held: 'Biblioteket finns bara här' }); await p.r.tooLarge(); p.render(); assert.equal(offer(), 'held: Biblioteket finns bara här'); p.set({ held: '' });
      p.r.state.moved = true; p.render(); assert.equal(offer(), 'held: ' + t('serverrun.moved', { version: '1' }), 'changed here since it was fetched'); p.r.state.moved = false;
      // Refusals at the order, and the words of each.
      const going = async () => { const now = p.r.start(false); await dialogOpen('the question'); yes(); await waitFor(() => document.querySelector('[data-review-steps-dialog]'), 'the review'); yes(); await now; return p.q('[data-server-run-error]').textContent; };
      srv.refuse = { status: 409, body: { code: 'conflict', message: 'You have 3 runs', max_unfinished: 3 } }; assert.equal(await going(), t('serverrun.err.many', { n: 3 }));
      srv.refuse = { status: 422, body: { code: 'validation_error', message: 'large', reason: 'too_large', max_file_bytes: 1 } }; assert.equal(await going(), t('serverrun.err.large'));
      srv.refuse = { status: 403, body: { code: 'forbidden', message: 'off', reason: 'off' } }; assert.equal(await going(), t('serverrun.no.off'));
      p.done(); await net.opencde.logout(net.connector); const asked = srv.asked; p = part(ds, net, STEPS); await p.r.tooLarge(); p.render(); assert.ok(/^ask: /.test(offer()) && p.q('[data-server-run-ask]') && srv.asked === asked, 'one who is not signed in presses first, and nothing is asked before');
      // The mark that leads here is the browser's own refusal.
      const sizes = D.require('data/model-size'); const err = /** @type {any} */ ((() => { try { sizes.python(351e6, sizes.LIMITS.change); } catch (e) { return e; } return null; })()); assert.deepEqual([err.code, sizes.told(new Error('MemoryError')).code, sizes.told(new Error('Fel')).code], ['model.large', 'model.large', undefined]);
    } finally { p.done(); await datasets.remove(ds.id); await net.done(); }
    return 'ok';
  }, 60000);

  test('server run: a run is stopped, and one ordered before the page was closed is followed again', async (/** @type {any} */ assert) => {
    const net = await serve(); const ds = await house(net.connector); const plain = [{ tool: 'delete_elements', ids: ['0Vagg00000000000000001'], confirm: true }]; let p = part(ds, net, plain); const runs = D.require('data/ifc-runs');
    try {
      await p.r.look(net.connector); srv.hold = 'running';
      let going = p.r.start(false); await dialogOpen('the question'); yes(); await waitFor(() => p.q('[data-server-run="running"]'), 'it runs');
      assert.ok(!document.querySelector('[data-review-steps-dialog]'), 'no question where there is no personal data'); assert.ok(p.q('[data-server-run]').textContent.includes(t('serverrun.running.since', { time: D.require('ui/i18n').formatDateTime('2026-12-25T08:01:00Z') })), 'when it began');
      await p.r.stop(); await going; assert.deepEqual([srv.deleted, p.q('[data-server-run]').getAttribute('data-server-run')], [['run-1'], 'cancelled']); assert.ok(p.q('[data-server-run-close]') && !p.q('[data-server-run-stop]'), 'over');
      p.q('[data-server-run-close]').querySelector('button').click(); await waitFor(async () => (await runs.kept(ds.id)) === null, 'forgotten');
      going = p.r.start(false); await dialogOpen('the question'); yes(); await waitFor(() => p.q('[data-server-run="running"]'), 'it runs'); const kept = await runs.kept(ds.id); assert.deepEqual([kept.runId, kept.steps, kept.propose], ['run-2', 'a', false], 'remembered without the steps themselves');
      // The page is opened anew while the server works on.
      p.done(); await going; p = part(ds, net, plain); srv.hold = ''; await p.r.resume(); assert.equal(p.q('[data-server-run-trial]').getAttribute('data-server-run-trial'), 'clean', 'the trial is there again');
      p.done(); await net.opencde.logout(net.connector); p = part(ds, net, plain); const asked = srv.runs.get('run-2').length; await p.r.resume(); assert.ok(p.q('[data-server-run="unknown"]') && p.q('[data-server-run-resume]') && srv.runs.get('run-2').length === asked, 'signed out it waits for the person');
      p.done(); await net.login(); srv.runs.clear(); p = part(ds, net, plain); await p.r.resume(); assert.ok(!p.q('[data-server-run]') && await runs.kept(ds.id) === null, 'gone after seven days');
      // Failed and out of time are told as what they are.
      await p.r.look(net.connector);
      for (const [state, words] of [['failed', t('serverrun.failed', { error: 'slut på minne' })], ['timed_out', t('serverrun.timed_out')]]) { srv.next = [{ state, error: 'slut på minne', position: undefined }]; going = p.r.start(false); await dialogOpen('the question'); yes(); await going; assert.equal(p.q('[data-server-run]').textContent, words); p.set({ sum: 'x' + state }); }
      srv.next = [{ state: 'done', position: undefined, trial: trial({ state: 'issues', applied: 0, issue_count: 12, error_count: 1, objects: [], issues: Array.from({ length: 12 }, (_x, i) => ({ kind: 'op', message: `<img src=x> ${i}` })) }) }]; going = p.r.start(false); await dialogOpen('the question'); yes(); await going;
      assert.ok(p.q('[data-server-run-trial="issues"]') && p.q('[data-server-run-issues]').children.length === 10 && !p.q('[data-server-run-issues] img') && !p.q('[data-server-run-propose]'), 'its findings as text, and nothing to propose');
    } finally { p.done(); await runs.keep(ds.id, null); await datasets.remove(ds.id); await net.done(); }
    return 'ok';
  }, 60000);

  test('server run: the steps\' personal data are answered for once for each server', async (/** @type {any} */ assert) => {
    const share = await D.ensure(['share'], () => ({ review: D.require('ui/share/review'), privacy: D.require('data/server-privacy') })); const url = 'https://korning.example.invalid';
    const c = await connectors.save({ format: 'dataspatium-api/1', id: 'serverrun-privacy', name: 'Provservern', baseUrl: url, auth: { type: 'none' }, family: { type: 'opencde', clientId: 'x' }, endpoints: [] }); const id = 'no-such-dataset';
    const info = () => ({ ops: STEPS, words: { title: 'T' }, datasetId: id, connectorId: c.id, documentId: 'doc1', project: 'Kvarnen' });
    try {
      let going = share.review.steps({}, info()); await waitFor(() => document.querySelector('[data-review-server="first"]'), 'asked the first time'); yes(); await new Promise((r) => setTimeout(r, 100)); assert.ok(document.querySelector('[data-review-steps-dialog]'), 'it does not go on without an answer');
      const pick = /** @type {any} */ (document.querySelector('[data-review-server-choice]')); pick.value = 'replace'; pick.dispatchEvent(new Event('change', { bubbles: true })); yes(); let out = await going; await closed(); assert.ok(out.coded === 1 && !JSON.stringify(out.ops).includes('@'), 'codes');
      out = await share.review.steps({}, info()); assert.ok(!document.querySelector('[data-review-steps-dialog]') && out.coded === 1, 'answered before: no question');
      await share.privacy.change(url, 'keep'); out = await share.review.steps({}, info()); assert.ok(out.coded === 0 && out.ops === STEPS, 'kept, as answered');
      out = await share.review.steps({}, Object.assign(info(), { ops: [{ tool: 'delete_elements', ids: ['0701234567890123456789'], refs: ['new-1'] }] })); assert.equal(out.coded, 0, 'an id is no telephone number');
    } finally { await share.privacy.forget(url); await connectors.remove(c.id); }
    return 'ok';
  }, 60000);

  test('server run: a version is checked again on the server, from the card and from the list of files', async (/** @type {any} */ assert) => {
    const net = await serve(); const ds = await house(net.connector); const sizes = D.require('data/model-size'); const most = sizes.LIMITS.change; let card = null;
    try {
      const cards = await D.ensure(['cards'], () => D.require('ui/kinds/insight-cards')); sizes.LIMITS.change = 10;
      card = cards.validationCard({ ui: { button: D.require('ui/basic').button, toast: { show: () => {} } }, store: { set: () => {}, get: () => ({}) }, shell: { log: () => {}, activate: () => {} } }, ds); document.body.appendChild(card);
      const q = (/** @type {string} */ s) => /** @type {any} */ (card.querySelector(s)); const press = (/** @type {string} */ s) => q(s).querySelector('button').click();
      await waitFor(() => q('[data-validation-large]'), 'too large to be checked here'); assert.ok(!q('[data-server-run-check]') && srv.asked === 0, 'nothing is asked of the server by itself');
      press('[data-validation-ask]'); await waitFor(() => q('[data-server-run-check-start]'), 'the server says yes'); assert.ok(!q('[data-validation-large]'), 'and the question goes');
      press('[data-server-run-check-start]'); await waitFor(() => srv.orders.length, 'ordered'); assert.deepEqual(srv.orders[0], { kind: 'check', document_id: 'doc1', version_index: 1 }, 'only which version it is');
      await waitFor(() => q('[data-server-run="done"]') && q('[data-validation-status="issues"]'), 'the check\'s result is fetched', 40000);
      const cde = { connectorId: net.connector.id, projectId: P, documentId: 'doc1', versionIndex: 1 }; const open = D.require('ui/share/server-run').openCheck(cde, 'stor.ifc'); const dlg = await dialogOpen('the check'); await waitFor(() => dlg.querySelector('[data-server-run-check-start]'), 'the button');
      /** @type {any} */ (dlg.querySelector('[data-server-run-check-start]')).querySelector('button').click(); await waitFor(() => dlg.querySelector('[data-server-run-found="2"]'), 'what it found', 40000);
      assert.ok(dlg.textContent.includes('Fel <b>ett</b>') && !dlg.querySelector('b'), 'as text'); yes(); await open;
      // A check that could not be made is never told as one without findings (P-3212).
      for (const [given, status, words] of /** @type {Array<[any, string, string]>} */ ([
        [{ status: 'unknown', error_code: 'too_large', error: 'Out of memory' }, 'unknown', `${t('validation.status.unknown')}. ${t('validation.reason.too_large')}`],
        [{ status: 'unknown', issue_count: 0, error_count: 0 }, 'unknown', t('validation.status.unknown') + '.'], [{ status: 'pending' }, 'pending', t('validation.status.pending') + '.'], [{ status: 'passed', issue_count: 0 }, '', t('serverrun.check.clean')]])) {
        srv.report = Object.assign({ issues: [] }, given); const again = D.require('ui/share/server-run').openCheck(cde, 'stor.ifc'); const next = await dialogOpen('the check'); await waitFor(() => next.querySelector('[data-server-run-check-start]'), 'the button');
        /** @type {any} */ (next.querySelector('[data-server-run-check-start]')).querySelector('button').click(); const line = await waitFor(() => next.querySelector('[data-server-run-untold], [data-server-run-found]'), 'what is said of ' + JSON.stringify(given), 40000);
        assert.deepEqual([line.getAttribute('data-server-run-untold') || '', line.textContent, next.querySelectorAll('[data-server-run-untold], [data-server-run-found]').length], [status, words, 1]); yes(); await again;
      }
      const may = await D.require('data/ifc-runs').may(net.connector, P); assert.deepEqual([may.allowed, may.check.bytes, may.most], [true, 512 * MB, 3]);
    } finally { sizes.LIMITS.change = most; if (card) card.remove(); await datasets.remove(ds.id); await net.done(); }
    return 'ok';
  }, 240000);
})();
