// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataspatium against a real Dataregium started for the run (tools/check_dataregium.py), with several people at once: the sign-in through
 * a real popup, containers shared, rejected and published, a model's publication in one call, the decision on a revision, the elements'
 * status from the dialog and from the phone, the publication of a version, the server's clash check, merge and geometry, proposals with
 * the write tools' steps, teams, and two and three clients on the same old version. It makes projects and members of its own, so it runs only when the page is served over http and given
 * ?cdetasks=1&cde=<server>&cdehelper=<helper>&cdeclient=<client id>; otherwise it is skipped. The helper (tools/cde-helper.py) plays
 * the people at the server's own pages; the seed's users are asked for by name. Never against a server that others use.
 * The server is tier 2, with PostgreSQL alone; what is tier 3 (the graph's questions, what no GlobalId reaches and the merge; platform/tier)
 * is tried by itself with &cdegraph=1, against a server that has the graph (P-2274). Proposals with names of persons need the app's Python:
 * &cdenames=1&python=1 tries them alone (P-1923), with made-up names. &cderuns=1 tries Kör på servern alone, and &cderuns=<MB>&python=1
 * measures how a model of that size is changed and checked there (P-2108).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test: always } = D.require('tests/harness');
  const params = new URLSearchParams(location.search);
  const BASE = (params.get('cde') || '').replace(/\/+$/, '');
  const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, '');
  const CLIENT = params.get('cdeclient') || '';
  const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
  if (params.get('cdetasks') !== '1' || !LOCAL.test(BASE) || !LOCAL.test(HELPER) || !CLIENT || !/^https?:$/.test(location.protocol)) {
    always('opencde tasks live: skipped', async () => 'skipped: give ?cdetasks=1&cde=<server on this computer>&cdehelper=<helper>&cdeclient=<client id>');
    return;
  }
  const GRAPH = params.get('cdegraph') === '1'; const NAMES = params.get('cdenames') === '1'; const RUNS = params.get('cderuns') || ''; const LARGE = Number(RUNS) > 1 ? Number(RUNS) : 0;
  /** A test of tier 2, and one that needs the server's graph. @type {typeof always} */
  const test = (...args) => { if (!GRAPH && !NAMES && !RUNS) always(...args); };
  /** What needs the app's own Python too. @type {typeof always} */
  const nameTest = (...args) => { if (NAMES) always(...args); };
  /** Heavy work as runs on the server, alone, and the measurement of a large model. @type {typeof always} */
  const runTest = (...args) => { if (RUNS === '1') always(...args); };
  /** @type {typeof always} */
  const largeTest = (...args) => { if (LARGE) always(...args); };
  /** @type {typeof always} */
  const graphTest = (...args) => { if (GRAPH) always(...args); };
  const t = D.require('ui/i18n').t;
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const places = D.require('platform/storage/places');
  const fixtures = D.require('tests/fixtures/ifc');
  /** The questions a server answers from the files and their change sets, without a graph (Dataregium's docs/en/ifc-db.md). */
  const FILE_ONLY = ['entity', 'element-properties', 'changed-since'];
  const REDIRECT = location.origin + '/oauth-callback.html';
  const RUN = Date.now().toString(36);
  const log = (text) => console.log('DATASPATIUM-LOG: cdetasks ' + text);
  const short = (v, n = 400) => { try { return String(JSON.stringify(v)).slice(0, n); } catch (_e) { return String(v).slice(0, n); } };
  const enc = encodeURIComponent;
  /** The people by the seed's user names, each with a connector and token of its own. @type {Record<string, any>} */
  const who = {};
  const shared = { base: /** @type {any} */ (null), project: '', teamProject: '', users: /** @type {Record<string, string>} */ ({}), status: '', wall: /** @type {any} */ (null), model: '' };
  async function helper(path, query) {
    const res = await fetch(`${HELPER}${path}?${new URLSearchParams(query).toString()}`);
    const j = await res.json();
    if (j.error) throw new Error('helper: ' + j.error);
    return j;
  }
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 500)); }
  }
  /** A step of the app that must not wait for ever: past its time the error says which dialog stands open and unanswered. */
  const within = (promise, ms, what) => { let timer = 0; return Promise.race([promise, new Promise((_, no) => { timer = window.setTimeout(() => no(new Error(`${what}: not done after ${ms} ms; open: ` + (Array.from(document.querySelectorAll('dialog[open]')).map((x) => x.textContent.replace(/\s+/g, ' ').slice(0, 300)).join(' | ') || 'no dialog'))), ms); })]).finally(() => clearTimeout(timer)); };
  /** The error of a call that has to be refused; what it answered instead is told. */
  async function refused(promise) {
    try { const v = await promise; return { status: 0, message: 'not refused: ' + short(v) }; } catch (err) { return err; }
  }
  const said = (err) => `${err && err.status} ${err && err.code} ${err && err.message}`.slice(0, 400);
  /** STEP as the standard writes it: every character outside ASCII as \X2\…\X0\. */
  const step = (text) => text.replace(/[^\x00-\x7f]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
  const house = (options) => step(fixtures.ifcText(Object.assign({ walls: 3, name: 'provhus.ifc' }, options)));
  /** The same house 0.1 m further in every direction: the site's own placement moved, so that corners lie inside the first one's walls. */
  const moved = (text) => { let n = 0; const out = text.replace(/IFCCARTESIANPOINT\(\(0\.,0\.,0\.\)\)/g, (m) => (++n === 2 ? 'IFCCARTESIANPOINT((100.,100.,100.))' : m)); if (n < 2) throw new Error('no placement to move'); return out; };
  /** An owner history that IFC4's own rule holds for: the fixture's says ADDED without a date. */
  const sound = (text) => text.replace(/\.ADDED\.,\$,\$,\$,/, '.NOCHANGE.,$,$,$,');
  const ifcFile = (text, name = 'provhus.ifc') => new File([text], name, { type: 'application/x-step' });
  /** The house with one wall's Tag changed: V11 is the first wall of the first storey. */
  function tagged(text, tag, to) {
    const out = text.replace(`'${tag}',.SOLIDWALL.`, `'${to}',.SOLIDWALL.`);
    if (out === text) throw new Error('no wall with the tag ' + tag);
    return out;
  }
  /** Sign a person in, with a source of their own and the scope asked for. */
  async function person(name, scope) {
    const c = Object.assign(JSON.parse(JSON.stringify(shared.base)), { id: 'cde-tasks-' + name, name: 'Provserver ' + name });
    c.auth = Object.assign({}, c.auth, { scope: scope || 'profile bcf documents project' });
    const saved = await connectors.save(c);
    await opencde.login(saved, { popup: async (url) => (await helper('/authorize', { url, user: name })).callback, redirectUri: REDIRECT });
    who[name] = saved;
    return saved;
  }
  /** A new container with its first version, by one of the people. */
  async function put(name, title, file, pid = shared.project, extra = {}) {
    const made = await opencde.createContainer(who[name], pid, Object.assign({ title, path: '/Prov', message: 'Prov ' + RUN }, extra), file);
    if (!made.container || (file && !made.version)) throw new Error('no container: ' + short(made));
    return made;
  }
  /** Waits until the server has checked a version and its model can be asked about. */
  async function checked(connector, doc, version, needs, ms = 180000) {
    return waitFor(async () => {
      const r = await opencde.validationReport(connector, doc, version);
      const state = r && String(r.status || r.state || '');
      if (!r || ['pending', 'queued', 'running'].includes(state)) return null;
      return needs && !needs(r) ? null : r;
    }, ms, `the check of ${doc} version ${version}`);
  }
  const textOf = async (connector, doc, version) => new TextDecoder().decode(await opencde.baseFile(connector, { documentId: doc, versionIndex: version }));
  const latestRevision = async (connector, doc, pid = shared.project) => (await opencde.containerList(connector, pid, doc, 'revisions')).slice(-1)[0];
  async function answer(kind, label, fill) {
    const body = await waitFor(() => document.querySelector(`dialog[open] [data-server-dialog="${kind}"]`), 15000, 'the dialog ' + kind);
    if (fill) fill(body);
    const dlg = /** @type {HTMLElement} */ (body.closest('dialog'));
    const btn = await waitFor(() => Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === label), 5000, label);
    /** @type {HTMLElement} */ (btn.querySelector('button')).click();
  }
  let started = /** @type {any} */ (null);
  async function appCtx() {
    if (started) return started.ctx;
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const shell = await D.require('app').start(root);
    started = { root, shell, ctx: shell.ctx };
    return started.ctx;
  }
  /** Everything asked of the server from here on, for the last test: what the app sends as JSON is held against the server's own API document (P-2353). */
  const asked = /** @type {Array<{method: string, path: string, body: any, status: number}>} */ ([]); const http = D.require('api/http'); const plainRequest = http.request;
  http.request = (/** @type {any} */ req) => {
    if (String(req.url).startsWith(BASE + '/')) { let body; if (typeof req.body === 'string') { try { body = JSON.parse(req.body); } catch (_e) { body = undefined; } } const one = { method: String(req.method || 'GET').toUpperCase(), path: new URL(req.url).pathname, body, status: 0 }; asked.push(one); return plainRequest(req).then((/** @type {any} */ res) => { one.status = Number(res && res.status) || 0; return res; }, (/** @type {any} */ err) => { one.status = Number(err && err.status) || 0; throw err; }); }
    return plainRequest(req);
  };
  /** IDS that wants a wall's Tag to match a pattern. @param {string} pattern */
  const wantsTag = (pattern) => `<?xml version="1.0" encoding="UTF-8"?><ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><info><title>Krav</title></info><specifications><specification name="Vägg" ifcVersion="IFC4"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Tag</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="${pattern}"/></xs:restriction></value></attribute></requirements></specification></specifications></ids>`;

  const quietCtx = () => ({ shell: { log: () => {}, activate: () => {} }, store: { set: () => {}, get: () => ({}) }, ui: { toast: { show: () => {} } } });

  always('opencde tasks live: a person signs in through the browser\'s own popup, with PKCE, and the app reads who it is', async (assert) => {
    const disc = await opencde.discover(BASE);
    const res = await families.createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' });
    shared.base = res.connector;
    if (!shared.base.auth.authUrl) Object.assign(shared.base.auth, { authUrl: disc.authUrl, tokenUrl: disc.tokenUrl, revocationUrl: disc.revocationUrl });
    shared.base = await connectors.save(shared.base);
    const caps = await opencde.capabilities(shared.base, { force: true });
    const ext = caps.extensions || {};
    log('server ' + short(caps.server) + '; containers ' + short(ext.containers && ext.containers.parts, 700) + '; git ' + short(ext.git));
    // No stand-in here: the window opens, the script on the computer writes the name and the password in it, and the callback page answers.
    const creds = await opencde.login(shared.base, { redirectUri: REDIRECT });
    assert.ok(creds && creds.token, 'a token through the popup');
    const me = await opencde.currentUser(shared.base);
    assert.ok(/officer/.test(short(me)), 'who it is: ' + short(me));
    return 'signed in';
  }, 120000);

  always('opencde tasks live: throwaway projects with members of each role', async (assert) => {
    const admin = await person('admin', 'profile bcf documents admin');
    const users = await opencde.api(admin, '/admin/api/users');
    const list = users.items || users.users || [];
    for (const u of list) shared.users[u.username] = String(u.user_id || u.id);
    const roles = { officer: 'manager', inspection_manager: 'editor', inspector: 'editor', developer: 'contributor' };
    assert.ok(Object.keys(roles).every((n) => shared.users[n]), 'the seed\'s users: ' + Object.keys(shared.users).join(', '));
    const project = async (name, given) => {
      const p = await opencde.api(admin, '/admin/api/projects', { method: 'POST', json: { name } });
      const id = String(p.project_id || p.id);
      for (const [n, role] of Object.entries(given)) await opencde.api(admin, `/admin/api/projects/${enc(id)}/members/${enc(shared.users[n])}`, { method: 'PUT', json: { role } });
      return id;
    };
    shared.project = await project('Dataspatium uppgifter ' + RUN, roles);
    shared.teamProject = await project('Dataspatium team ' + RUN, Object.assign({}, roles, { developer: 'editor' }));
    for (const n of Object.keys(roles)) await person(n);
    const template = await opencde.containerTemplate(who.officer, shared.project);
    shared.status = String(((template.data.status_codes || [])[0] || {}).code || '');
    log('status codes ' + short(template.data.status_codes) + '; element statuses ' + short(template.data.element_status_codes));
    return shared.project;
  }, 120000);

  test('opencde tasks live: a server of tier 2 has no graph, and the app offers what the tier has and nothing of the graph\'s (P-2274)', async (assert) => {
    const caps = await opencde.capabilities(who.officer, { force: true }); const has = (name) => opencde.hasExtension(caps, name);
    assert.equal(caps.tier, 'bim-gis', short(caps.tier));
    const names = await opencde.ifcQueriesOffered(who.officer, '00000000-0000-4000-8000-000000000000', 1); // of one element at most (P-2284)
    assert.deepEqual([opencde.graphStoreOf(caps), names.filter((x) => !FILE_ONLY.includes(x)), await opencde.canMerge(who.officer)], ['', [], false], 'nothing of the graph');
    assert.deepEqual([has('ifc_changes'), caps.extensions.ifc_changes.tried, await opencde.canClash(who.officer), has('git'), has('ifc_diff'), has('ifc_validation'), has('ifc_precheck'), has('containers'), has('publication'), has('revert')], Array(10).fill(true), short(caps.extensions, 3000));
    // The geometry and an element's properties come without the graph (tried on a model below).
    assert.equal(await opencde.canGeometry(who.officer), true);
    assert.equal(await opencde.proposeUnreachable(who.officer, shared.project, '00000000-0000-4000-8000-000000000000', 1), null, 'no such proposal is asked for');
    const no = await refused(opencde.mergeReport(who.officer, shared.project, {})); assert.equal(no.message, t('merge.unsupported'));
    const tier = D.require('platform/tier'); assert.ok(['cde.ifc-graph', 'cde.unreachable', 'cde.merge', 'ai.server-query'].every((f) => tier.FEATURES[f].tier === 3), 'they are tier 3 in the app');
    return 'without the graph';
  }, 60000);

  graphTest('opencde tasks live: a server of tier 3 answers from its graph what a wall is (cde.ifc-graph, P-2274)', async (assert) => {
    const caps = await opencde.capabilities(who.officer, { force: true });
    assert.deepEqual([caps.tier, opencde.graphStoreOf(caps), opencde.hasExtension(caps, 'ifc_queries')], ['experimental', 'neo4j', true]);
    const text = house(); const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1]; assert.ok(guid, 'a wall');
    const doc = String((await put('officer', 'Graf ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1);
    const names = await waitFor(async () => { const l = await opencde.ifcQueryNames(who.officer, doc, 1).catch(() => null); return l && l.length ? l : null; }, 120000, 'the questions');
    const got = await waitFor(async () => { const r = await opencde.ifcQuery(who.officer, doc, 1, 'entity', { global_id: guid }).catch(() => null); return r && r.rows && r.rows.length ? r : null; }, 120000, 'the wall in the graph');
    assert.ok(/IfcWall/.test(short(got, 2000)), short(got, 2000)); const offered = await opencde.ifcQueriesOffered(who.officer, doc, 1); assert.ok(['storeys', 'elements', 'entity', 'element-properties'].every((x) => offered.includes(x)), offered.join()); return `${names.length} questions`;
  }, 300000);

  test('opencde tasks live: a container is shared, rejected with a reason and shared anew, and a model is published in one call (P-457)', async (assert) => {
    const pid = shared.project; const { officer, inspection_manager: editor } = who;
    const text = house();
    const made = await put('inspection_manager', 'Vägghus ' + RUN, ifcFile(text));
    const doc = String(made.container.document_id);
    shared.wall = { doc, text };
    const opts = shared.status ? { status: shared.status } : {};
    const sharedNow = await opencde.transitionContainer(editor, pid, doc, 'shared', opts);
    assert.equal(sharedNow.data.revision && sharedNow.data.revision.state, 'shared', short(sharedNow.data));
    const no = await refused(opencde.transitionContainer(editor, pid, doc, 'published', opts));
    assert.equal(no.status, 403, 'an editor may not publish: ' + said(no));
    const back = await opencde.transitionContainer(officer, pid, doc, 'published', { outcome: 'rejected', reason: 'Väggen V11 saknar brandklass' });
    assert.equal(back.data.revision.state, 'shared', 'a rejection moves nothing');
    const journal = await opencde.containerList(editor, pid, doc, 'journal');
    const row = journal.find((x) => x.action === 'rejected');
    assert.ok(row && row.reason === 'Väggen V11 saknar brandklass', 'the reason in the journal: ' + short(journal));
    const v2 = await opencde.containerVersion(editor, pid, doc, ifcFile(tagged(text, 'V11', 'V11-R')), { baseVersionIndex: 1, message: 'Rättad vägg' });
    assert.equal(Number(v2.version_index), 2, short(v2));
    assert.equal((await latestRevision(editor, doc)).state, 'wip', 'a new revision in progress');
    await opencde.transitionContainer(editor, pid, doc, 'shared', opts);

    const model = await opencde.createModel(officer, pid, { name: 'Huset ' + RUN });
    shared.model = String(model.data.model_id);
    await opencde.modelMember(officer, pid, shared.model, doc, true);
    const second = await put('inspection_manager', 'Rumslista ' + RUN, new File(['rum,yta\nA,12\n'], 'rum.csv', { type: 'text/csv' }));
    const doc2 = String(second.container.document_id);
    await opencde.modelMember(officer, pid, shared.model, doc2, true);
    const named = async (ids) => Promise.all(ids.map(async (id) => ({ document_id: id, etag: (await opencde.container(officer, pid, id)).etag })));
    const early = await refused(opencde.publishModel(officer, pid, shared.model, await named([doc, doc2]), { dryRun: true }));
    log('a model with one not shared: ' + said(early) + ' ' + short(early.body || early.data));
    assert.equal(early.status, 409, 'all or none');
    await opencde.transitionContainer(editor, pid, doc2, 'shared', opts);
    // The trial too is refused while a file is being checked, with how long to wait: it goes again as the app does.
    const whenDone = (/** @type {() => Promise<any>} */ go) => opencde.whenReady(go, { mostSeconds: 180, only: (/** @type {any} */ err) => err.reason === 'checking' && err.retryAfter > 0 });
    const dry = await whenDone(async () => opencde.publishModel(officer, pid, shared.model, await named([doc, doc2]), { dryRun: true, ...opts }));
    assert.ok(dry.dry_run && dry.published.length === 2, 'tried first: ' + short(dry));
    assert.equal((await opencde.container(officer, pid, doc)).data.revision.state, 'shared', 'the trial published nothing');
    const real = await whenDone(async () => opencde.publishModel(officer, pid, shared.model, await named([doc, doc2]), { reason: 'Prov', ...opts }));
    assert.ok(!real.dry_run && real.published.length === 2, short(real));
    assert.equal((await opencde.container(officer, pid, doc)).data.revision.state, 'published');
    return 'published';
  }, 240000);

  test('opencde tasks live: a manager writes the project\'s own code lists, a container gets its identifier from them, and those there are held against the template (P-863, K1, K2)', async (assert) => {
    const ctx = await appCtx(); const writer = D.require('ui/datasets/server-send').create(ctx); const made = []; const pins = {};
    const name = 'Dataspatium kodlistor ' + RUN; const field = (body, sel) => /** @type {any} */ (body.querySelector(sel));
    const p = await opencde.api(who.admin, '/admin/api/projects', { method: 'POST', json: { name } }); const pid = String(p.project_id || p.id);
    for (const [n, role] of Object.entries({ officer: 'manager', inspection_manager: 'editor' })) await opencde.api(who.admin, `/admin/api/projects/${enc(pid)}/members/${enc(shared.users[n])}`, { method: 'PUT', json: { role } });
    try {
      for (const n of ['officer', 'inspection_manager']) pins[n] = (await places.pinServer(who[n])).id;
      const parts = (await opencde.containersOf(who.officer)).parts;
      const item = (n, id) => writer.menu({ id: `s:${pins[n]}|p|${pid}`, label: name, data: { connectorId: who[n].id, project: true, parts } }).find((i) => i.id === id);
      const list = (n, title, extra) => put(n, title, new File(['rum,yta\nA,12\n'], 'rum.csv', { type: 'text/csv' }), pid, extra);
      await list('officer', 'Utan beteckning');
      const before = await opencde.containerTemplate(who.officer, pid);
      assert.equal(before.data.identifier.fields.find((f) => f.name === 'project').codes.length, 0, 'the server\'s own template leaves the project\'s list empty');
      const fill = (body) => {
        field(body, '[data-lists-codes="project"]').value = 'PRV Provet'; field(body, '[data-lists-codes="originator"]').value = 'ARK Arkitekt\nKON\tKonstruktör';
        field(body, '[data-lists-system]').value = 'Projektets'; field(body, '[data-lists-classes]').value = 'A1 Hus';
      };
      // An editor may not: told in the dialog, and nothing is changed.
      const trying = item('inspection_manager', 'server-template-lists').onSelect();
      await answer('lists', t('common.save'), fill);
      await waitFor(() => { const x = document.querySelector('dialog[open] [data-lists-note]'); return x && x.textContent === t('cde.lists.manager'); }, 20000, 'only a manager');
      await answer('lists', t('common.cancel')); await within(trying, 30000, 'the editor\'s try');
      const writing = item('officer', 'server-template-lists').onSelect();
      await answer('lists', t('common.save'), fill); await within(writing, 30000, 'the code lists saved');
      const now = await opencde.containerTemplate(who.inspection_manager, pid);
      assert.deepEqual(now.data.identifier.fields.map((f) => (f.codes ? f.codes.map((c) => c.code).join('') : f.digits)), ['PRV', 'ARKKON', 'MDTS', 4], short(now.data.identifier));
      assert.ok(now.data.name === name && now.data.classification.system === 'Projektets' && now.data.element_status_codes.length === before.data.element_status_codes.length && now.etag !== before.etag, short(now.data, 900));
      const { presets: _presets, ...whole } = now.data;
      assert.equal((await refused(opencde.putContainerTemplate(who.officer, pid, whole, before.etag))).status, 412, 'not over another\'s change');
      const fields = { project: 'PRV', originator: 'KON', type: 'S', number: '0001' };
      const good = await list('inspection_manager', 'Med beteckning', { fields, container_type: 'schedule', classification: 'A1' });
      assert.equal(good.container.information_id, 'PRV-KON-S-0001');
      const no = await refused(list('inspection_manager', 'Fel kod', { fields: Object.assign({}, fields, { originator: 'EL', number: '0002' }) }));
      assert.ok(no.status === 400 && no.field === 'fields', 'a code that is not in the list: ' + said(no));
      await within(item('inspection_manager', 'server-template-check').onSelect(), 30000, 'the check');
      const id = ctx.store.get().selectedId; made.push(id);
      const got = (await (await datasets.ensureOpen(id)).engine.exec('select titel, brister, saknas, beteckning from data order by rowid'))[0].values;
      assert.deepEqual(got.map((r) => [r[0], r[1], r[3]]), [['Utan beteckning', got[0][1], ''], ['Med beteckning', 0, 'PRV-KON-S-0001']], short(got));
      assert.ok(String(got[0][2]).includes(t('cde.gap.identifier')) && String(got[0][2]).includes('Projektets'), short(got));
      return String(got.length);
    } finally {
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      for (const x of Object.values(pins)) await places.forget(x).catch(() => null);
      for (const id of made) await datasets.remove(id).catch(() => null);
    }
  }, 240000);

  test('opencde tasks live: the decision on a revision is recorded once, by a manager, and signed (P-269)', async (assert) => {
    const pid = shared.project; const { doc } = shared.wall;
    const rev = await latestRevision(who.officer, doc);
    const decision = { case_number: 'BYGG 2026-000123', outcome: 'granted', decided_on: '2026-12-22', authority: 'Byggnadsnämnden i Provköping', note: 'Startbesked ges när kontrollplanen är fastställd.' };
    const no = await refused(opencde.recordDecision(who.inspection_manager, pid, doc, rev.revision_id, decision));
    assert.equal(no.status, 403, 'an editor may not: ' + said(no));
    assert.equal((await refused(opencde.recordDecision(who.officer, pid, doc, rev.revision_id, Object.assign({}, decision, { case_number: 'x'.repeat(101) })))).field, 'case_number');
    await opencde.recordDecision(who.officer, pid, doc, rev.revision_id, decision);
    const again = await refused(opencde.recordDecision(who.officer, pid, doc, rev.revision_id, decision));
    assert.equal(again.status, 409, 'once: ' + said(again));
    const read = await opencde.revisionDecision(who.developer, pid, doc, rev.revision_id);
    assert.ok(read && read.case_number === decision.case_number && read.authority === decision.authority && read.signature && read.signature.signature, 'read by another member, signed: ' + short(read));
    return read.signature.algorithm || 'signed';
  }, 60000);

  /** The container's model fetched as a dataset by one of the people. */
  async function fetched(name, doc, pid = shared.project) {
    const entry = await waitFor(async () => (await opencde.filesList(who[name], pid)).find((f) => f.documentId === doc), 60000, 'the file among the project\'s');
    return opencde.importFile(who[name], { project_id: pid, name: 'Provprojektet' }, entry);
  }

  test('opencde tasks live: in Hantera a revision is shared and rejected with a reason, its model is published after a trial, and the decision is written from the row and from the model (P-457, P-269)', async (assert) => {
    const pid = shared.project; const ctx = await appCtx(); const made = []; const pins = {};
    const writer = D.require('ui/datasets/server-send').create(ctx);
    const field = (body, sel) => /** @type {any} */ (body.querySelector(sel));
    /** One dialog of the row's menu, answered as a person would. */
    const through = async (going, kind, label, fill) => { await answer(kind, label, fill); await going; };
    try {
      for (const n of ['officer', 'inspection_manager']) pins[n] = (await places.pinServer(who[n])).id;
      const title = 'Granskas ' + RUN;
      const doc = String((await put('inspection_manager', title, ifcFile(house()))).container.document_id);
      const model = String((await opencde.createModel(who.officer, pid, { name: 'Huset i Hantera ' + RUN })).data.model_id);
      await opencde.modelMember(who.officer, pid, model, doc, true);
      const row = (n) => ({ id: `s:${pins[n]}|p|${pid}|d|${doc}`, label: title, data: { container: true } });
      const state = async () => (await opencde.container(who.officer, pid, doc)).data.revision;
      await through(writer.move(row('inspection_manager'), 'shared'), 'move', t('cde.container.move.go.shared'), (body) => {
        const s = field(body, '[data-server-status]');
        assert.ok(!shared.status || (s && s.options.some((o) => o.value === shared.status)), 'the template\'s statuses');
        if (s) s.value = shared.status;
        field(body, '[data-server-reason]').value = 'Till granskning';
      });
      assert.equal((await state()).state, 'shared');
      await through(writer.reject(row('officer')), 'reject', t('cde.container.reject.go'), (body) => { field(body, '[data-server-reason]').value = 'Dörren D1 saknar brandklass'; });
      const journal = await opencde.containerList(who.inspection_manager, pid, doc, 'journal');
      assert.ok(journal.some((x) => x.action === 'rejected' && x.reason === 'Dörren D1 saknar brandklass') && journal.some((x) => x.reason === 'Till granskning'), 'both reasons in the journal: ' + short(journal));
      assert.equal((await state()).state, 'shared', 'where it was');
      await through(writer.publishModel({ id: `s:${pins.officer}|p|${pid}|m|${model}`, label: 'Huset i Hantera' }), 'model-publish', t('cde.model.publish.go', { n: 1 }),
        (body) => assert.ok(field(body, '[data-server-publish-ready]').textContent.includes(title), body.textContent.slice(0, 300)));
      const published = await state(); assert.equal(published.state, 'published', short(published));
      // The decision from the row, then read there by an editor.
      await through(writer.decision(row('officer')), 'decision', t('cde.decision.go'), (body) => { field(body, '[data-server-decision-case]').value = 'BYGG 2026-000457'; field(body, '[data-server-decision-authority]').value = 'Byggnadsnämnden i Provköping'; });
      const had = await opencde.revisionDecision(who.inspection_manager, pid, doc, published.revision_id);
      assert.ok(had && had.case_number === 'BYGG 2026-000457' && had.outcome === 'granted', short(had));
      await through(writer.decision(row('inspection_manager')), 'decision', t('common.close'),
        (body) => assert.ok(body.getAttribute('data-server-decision') === 'granted' && body.textContent.includes('BYGG 2026-000457') && body.textContent.includes(t('cde.decision.signed')), 'read by an editor: ' + body.textContent.slice(0, 400)));
      // And from Granska lovmodellen, on the revision that the model's version belongs to: read when it is there, written when not.
      await D.ensure(['kontrollera']);
      const permit = D.require('ui/kinds/permit-decision');
      const words = { caseNumber: 'BYGG 2026-000458', outcome: 'avslag', date: '2026-12-22', authority: 'Byggnadsnämnden i Provköping', note: 'Byggnaden placeras för nära gränsen.' };
      const there = await fetched('officer', doc); made.push(there.id);
      const read = await permit.write(there, words);
      assert.ok(read && read.had && read.kept.caseNumber === 'BYGG 2026-000457', 'the one that is there: ' + short(read));
      const other = String((await put('inspection_manager', 'Avslås ' + RUN, ifcFile(house(), 'avslag.ifc'))).container.document_id);
      await opencde.transitionContainer(who.inspection_manager, pid, other, 'shared', shared.status ? { status: shared.status } : {});
      const second = await fetched('officer', other); made.push(second.id);
      const writing = permit.write(second, words);
      const body = await waitFor(() => document.querySelector('dialog[open] [data-permit-decision]'), 15000, 'the question before it is written');
      const go = await waitFor(() => Array.from(/** @type {HTMLElement} */ (body.closest('dialog')).querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('cde.decision.go')), 5000, 'the button');
      /** @type {HTMLElement} */ (go.querySelector('button')).click();
      const wrote = await writing;
      assert.ok(wrote && !wrote.had && wrote.kept.outcome === 'refused' && wrote.kept.caseNumber === 'BYGG 2026-000458', short(wrote));
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      for (const id of made) await datasets.remove(id).catch(() => null);
      for (const id of Object.values(pins)) await places.forget(id).catch(() => null);
    }
    return 'in Hantera and from the model';
  }, 240000);

  test('opencde tasks live: the elements\' status is set from the app\'s dialog by a contributor and recorded once (P-269)', async (assert) => {
    const { doc } = shared.wall; const connector = who.developer;
    const elementStatus = D.require('ui/bearbeta/element-status');
    const ds = await fetched('developer', doc);
    let box = null;
    try {
      const engine = (await datasets.ensureOpen(ds.id)).engine;
      const got = await engine.exec("select id from data where typ like 'IfcWall%' and guid is not null order by id limit 2");
      const rows = await elementStatus.rowsOf(ds.id, got[0].values.map((r) => Number(r[0])));
      assert.equal(rows.length, 2);
      box = elementStatus.body(quietCtx(), ds, rows);
      await box.load();
      assert.equal(box.state.error, '');
      assert.ok(box.state.link.codes.some((c) => c.code === 'installed'), short(box.state.link.codes));
      box.state.code = 'installed'; box.state.note = 'Monterad enligt ritning';
      await box.set();
      assert.ok(!box.state.error && !box.state.left.length, box.state.error + short(box.state.left));
      const journal = await opencde.elementStatus(connector, shared.project, shared.model);
      const mine = journal.entries.filter((e) => rows.some((r) => r.guid === e.global_id));
      assert.ok(mine.length === 2 && mine.every((e) => e.status === 'installed' && e.note === 'Monterad enligt ritning' && e.by), short(mine));
      const entry = { global_id: rows[0].guid, status: 'inspected', at: new Date().toISOString(), client_id: crypto.randomUUID() };
      await opencde.addElementStatus(connector, shared.project, shared.model, entry);
      await opencde.addElementStatus(connector, shared.project, shared.model, entry);
      const later = await opencde.elementStatus(connector, shared.project, shared.model, journal.next);
      assert.equal(later.entries.filter((e) => e.status === 'inspected').length, 1, 'sent twice, recorded once: ' + short(later));
      const bad = await refused(opencde.addElementStatus(connector, shared.project, shared.model, { global_id: rows[0].guid, status: 'okand' }));
      assert.equal(bad.status, 400, said(bad));
      // Many in one call: one the journal has already, one new and one whose code the template lacks, which stops none of the others.
      const batch = await opencde.addElementStatuses(connector, shared.project, shared.model, [entry, { global_id: rows[1].guid, status: 'inspected' }, { global_id: rows[1].guid, status: 'okand' }]);
      assert.deepEqual((batch || []).map((x) => x.result), ['present', 'recorded', 'refused'], short(batch));
      assert.ok(batch[2].field === 'status' && batch[1].entry.by, short(batch));
    } finally { if (box) { box.destroy(); box.el.remove(); } await datasets.remove(ds.id); }
    return 'recorded';
  }, 120000);

  test('opencde tasks live: a checklist goes to the phone, is answered there, and the status reaches the server (P-336)', async (assert) => {
    await D.ensure(['mobile', 'field', 'families', 'kontrollera']);
    const lists = D.require('data/site-checklists'); const cardMod = D.require('ui/kinds/site-checklist');
    const mobile = D.require('mobile/app'); const collect = D.require('data/field-collect'); const fieldForm = D.require('data/field-form');
    const before = await idb.getSetting('site.checklists', null);
    const phone = document.createElement('div'); phone.style.cssText = 'position:absolute; left:-10000px; top:0; width:360px; height:800px;'; document.body.appendChild(phone);
    const made = []; let app = null; let form = null; const ds = await fetched('developer', shared.wall.doc); made.push(ds.id);
    try {
      await lists.reset();
      const elements = (await lists.elementsOf(ds.id, (await lists.classesOf(ds.id)).map((x) => x.typ), 'Plan 1')).filter((e) => /^IfcWall/.test(e.typ));
      assert.equal(elements.length, 3, 'the first storey\'s walls');
      const codes = (await opencde.containerTemplate(who.developer, shared.project)).data.element_status_codes;
      const out = await lists.formOf(ds, elements, codes); made.push(out.tableId); form = out.form;
      app = await mobile.start(phone, { hash: '' });
      const kept = await mobile.keep(out.pack.blob, out.pack.name, 'Datorn');
      app.state.bundles = await mobile.listBundles();
      await app.field.adopt(kept);
      await app.field.open((await mobile.listBundles()).find((x) => x.kind === 'form' && x.form.id === form.id));
      const last = elements[2];
      await app.field.site.answer(last, '', 'in_progress');
      const items = await app.field.packages(app.field.rows);
      const res = await collect.apply(await collect.plan(await fieldForm.readPackage(new Blob([items[0].data]))));
      if (res.imagesId) made.push(res.imagesId);
      const card = cardMod.create(quietCtx(), ds); await card.refresh();
      await card.sendStatuses();
      assert.equal(card.state.error, '');
      await card.sendStatuses();
      const entries = (await opencde.elementStatus(who.developer, shared.project, shared.model)).entries.filter((e) => e.global_id === last.guid);
      assert.ok(entries.length === 1 && entries[0].status === 'in_progress', 'one entry from the phone: ' + short(entries));
    } finally {
      if (app) app.destroy();
      if (form) { await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); }
      phone.remove(); await idb.setSetting('site.checklists', before);
      for (const id of made.reverse()) await datasets.remove(id).catch(() => null);
    }
    return 'sent';
  }, 120000);

  test('opencde tasks live: a version is published once by a manager, with its case number, and its archive is fetched (P-503)', async (assert) => {
    const made = await put('inspection_manager', 'Publiceras ' + RUN, new File(['a,b\n1,2\n'], 'publiceras.csv', { type: 'text/csv' }));
    const doc = String(made.container.document_id);
    const no = await refused(opencde.publish(who.inspection_manager, doc, 1));
    assert.equal(no.status, 403, said(no));
    await opencde.publish(who.officer, doc, 1, { decision_case: 'BYGG 2026-000123 ' + 'x'.repeat(120), decision_date: '2026-12-22' });
    const p = await opencde.publication(who.developer, doc, 1);
    assert.ok(p && p.published_at && p.sha256, short(p));
    const file = await opencde.publicationFile(who.developer, doc, 1, 'publiceras.zip');
    const bytes = new Uint8Array(await file.arrayBuffer());
    assert.ok(bytes[0] === 0x50 && bytes[1] === 0x4b && (!p.size_in_bytes || p.size_in_bytes === bytes.length), 'a ZIP of the size said');
    const again = await refused(opencde.publish(who.officer, doc, 1));
    assert.ok(again.status === 409 && again.reason === 'already_published' && again.message === t('cde.publication.err.already'), said(again) + ' ' + again.reason);
    // A model: refused while its check has errors, which the app says in plain words, and published when it has none.
    const model = await put('officer', 'Modell med fel ' + RUN, ifcFile(house().replace(/\.ADDED\.,\d+,/, '.ADDED.,$$,')));
    const mdoc = String(model.container.document_id);
    assert.equal((await checked(who.officer, mdoc, 1)).status, 'issues');
    const err = await refused(opencde.publish(who.officer, mdoc, 1));
    assert.ok(err.status === 409 && err.reason === 'issues' && err.message === t('cde.publication.err.issues') + ' ' + t('cde.check.failed', { list: t('cde.check.of.schema') }), 'refused in the app\'s words, with the check that found the errors: ' + said(err) + ' ' + err.reason);
    const good = await put('officer', 'Publicerad modell ' + RUN, ifcFile(sound(house())));
    const gdoc = String(good.container.document_id);
    const report = await checked(who.officer, gdoc, 1);
    await opencde.publish(who.officer, gdoc, 1).catch((e) => { throw new Error(said(e) + ' ' + short(report, 900)); });
    const zip = await opencde.publicationFile(who.developer, gdoc, 1);
    assert.ok(zip.size > 1000 && (await opencde.publication(who.developer, gdoc, 1)).published_at, 'the model\'s archive');
    return `${bytes.length} bytes`;
  }, 240000);

  /** A proposal's address of approval, as the capability writes it. */
  async function approveUrl(connector, pid, topic) {
    const caps = await opencde.capabilities(connector);
    return String(caps.extensions.ifc_changes.approve_url).replace('{project_id}', enc(pid)).replace('{topic_guid}', enc(topic));
  }

  graphTest('opencde tasks live: what no GlobalId reaches is proposed for removal, tried clean and taken away (P-504)', async (assert) => {
    const pid = shared.project;
    const text = house().replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, "#99001=IFCACTORROLE(.ARCHITECT.,$,$);\nENDSEC;\nEND-ISO-10303-21;\n");
    assert.ok(text.includes('#99001='), 'the loose instance');
    const made = await put('inspection_manager', 'Lösa delar ' + RUN, ifcFile(text));
    const doc = String(made.container.document_id);
    await checked(who.officer, doc, 1);
    // The converted model may come after the check: 404 until then.
    const got = await waitFor(async () => {
      try { return await opencde.proposeUnreachable(who.officer, pid, doc, 1); } catch (err) { if (err && (err.status === 404 || /convert/i.test(err.message))) return null; throw err; }
    }, 120000, 'the proposal');
    assert.ok(got.topic_guid && got.changes >= 1, short(got));
    const trial = await opencde.proposalTrial(who.officer, got.proposal_url, { pollMs: 1000 });
    assert.equal(trial.state, 'clean', short(trial, 900));
    const v = await opencde.approveProposal(who.officer, await approveUrl(who.officer, pid, got.topic_guid), opencde.trialId(trial));
    const after = await textOf(who.officer, doc, Number(v.version_index));
    assert.ok(!/IFCACTORROLE\(\.ARCHITECT\./.test(after) && /IFCWALL\(/.test(after), 'the loose one gone, the walls kept');
    return `${got.changes} taken away`;
  }, 420000);

  test('opencde tasks live: the server finds the clashes between two models and makes topics of them (P-505)', async (assert) => {
    const pid = shared.project;
    const a = String((await put('inspection_manager', 'Krock A ' + RUN, ifcFile(house()))).container.document_id);
    const b = String((await put('inspection_manager', 'Krock B ' + RUN, ifcFile(moved(house()), 'krock.ifc'))).container.document_id);
    await checked(who.officer, a, 1); await checked(who.officer, b, 1);
    const body = { a: { document_id: a, version_index: 1, types: ['IfcWall'] }, b: { document_id: b, version_index: 1, types: ['IfcWall'] }, mode: 'intersection', tolerance: 0.001 };
    const report = await waitFor(async () => { try { return await opencde.serverClash(who.inspection_manager, pid, body, { timeoutMs: 240000 }); } catch (err) { if (err && err.status === 404) return null; throw err; } }, 240000, 'the clash check');
    assert.equal(report.state, 'done', short(report, 900));
    const clashes = report.clashes || (report.report && report.report.clashes) || [];
    assert.ok(clashes.length >= 6 && clashes.every((c) => c.kind === 'intersection' && c.depth > 0.05), 'the walls 0.1 m apart: ' + short(report, 900));
    // Bodies whose sides coincide have no corner inside each other: what the server says of them is only told, as a question to it.
    const same = String((await put('inspection_manager', 'Krock samma ' + RUN, ifcFile(house(), 'samma.ifc'))).container.document_id);
    await checked(who.officer, same, 1);
    const twin = await waitFor(async () => { try { return await opencde.serverClash(who.inspection_manager, pid, Object.assign({}, body, { b: Object.assign({}, body.b, { document_id: same }) }), { timeoutMs: 240000 }); } catch (err) { if (err && err.status === 404) return null; throw err; } }, 240000, 'the second check');
    log(`the same walls in the same place: ${twin.state}, count ${twin.count}, sets ${twin.set_a} and ${twin.set_b}`);
    // Two walls that are one and the same are told as twins and not as a clash (P-1370).
    const twins = D.require('analysis/clash').fromServer(twin, [{ datasetId: 'a', documentId: a, versionIndex: 1 }, { datasetId: 'b', documentId: same, versionIndex: 1 }]).clashes.filter((/** @type {any} */ c) => c.a.guid === c.b.guid);
    assert.ok(twins.length >= 6 && twins.every((/** @type {any} */ c) => c.kind === 'twin'), 'each wall and itself: ' + short(twins.map((/** @type {any} */ c) => c.kind)) + short(twin, 900)); assert.ok(clashes.every((/** @type {any} */ c) => !c.twin), 'and none of those that only meet');
    const topics = await opencde.serverClashTopics(who.inspection_manager, pid, report.id, [0, 1]);
    assert.equal(topics.length, 2, short(topics));
    const guid = topics[0].guid || topics[0].topic_guid;
    assert.ok((await opencde.viewpoints(who.inspection_manager, pid, guid)).length >= 1, 'with a viewpoint');
    return `${clashes.length} clashes`;
  }, 600000);

  test('opencde tasks live: the server leaves out what is to be demolished and says how much, and checks it when a status is asked for (P-2515)', async (assert) => {
    const clash = D.require('analysis/clash'); const pid = shared.project; const plain = house(); const wall = /#(\d+)\s*=\s*IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(plain); let n = Math.max(...Array.from(plain.matchAll(/^#(\d+)/gm), (m) => Number(m[1])));
    const old = plain.replace(/ENDSEC;\s*END-ISO/, () => `#${++n}=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$);\n#${n + 1}=IFCPROPERTYSET('1ProvStatusSet00000001',$,'Pset_WallCommon',$,(#${n}));\n#${n + 2}=IFCRELDEFINESBYPROPERTIES('1ProvStatusRel00000001',$,$,$,(#${wall[1]}),#${n + 1});\nENDSEC;\nEND-ISO`);
    const a = String((await put('inspection_manager', 'Rivs A ' + RUN, ifcFile(old, 'rivs.ifc'))).container.document_id); const b = String((await put('inspection_manager', 'Rivs B ' + RUN, ifcFile(moved(house()), 'nytt.ifc'))).container.document_id); await checked(who.officer, a, 1); await checked(who.officer, b, 1);
    const ask = async (more) => clash.fromServer(await waitFor(async () => { try { return await opencde.serverClash(who.inspection_manager, pid, Object.assign({ a: { document_id: a, version_index: 1, types: ['IfcWall'] }, b: { document_id: b, version_index: 1, types: ['IfcWall'] }, mode: 'intersection', tolerance: 0.001 }, more), { timeoutMs: 240000 }); } catch (err) { if (err && err.status === 404) return null; throw err; } }, 240000, 'the clash check'),
      [{ datasetId: 'a', documentId: a, versionIndex: 1 }, { datasetId: 'b', documentId: b, versionIndex: 1 }]); const hits = (r) => r.clashes.filter((c) => c.a.guid === wall[2] && c.a.datasetId === 'a').length;
    const without = await ask({}); const all = await ask({ with_demolished: true }); log('demolished: ' + short([without.demolished, without.setA, without.clashes.length, all.demolished, all.setA, all.clashes.length]));
    assert.deepEqual([without.demolished, hits(without)], [1, 0], 'one wall left out'); assert.ok(all.demolished === 0 && hits(all) > 0 && all.clashes.length > without.clashes.length, 'and there when asked for'); return `${without.clashes.length} and ${all.clashes.length}`;
  }, 720000);

  test('opencde tasks live: an issue\'s view that hides 20 000 elements goes to the server and comes back whole, also as a BCF file (P-2621)', async (assert) => {
    const bcfXml = D.require('data/bcf-xml'); const pid = shared.project; const ext = await opencde.extensions(who.officer, pid); const guids = Array.from({ length: 20000 }, (_x, i) => '0Dold' + i.toString(36).padStart(17, '0'));
    const made = await opencde.createTopic(who.officer, pid, { title: 'Mycket dolt ' + RUN, topic_type: (ext.topic_type || [])[0], topic_status: (ext.topic_status || [])[0] }); const camera = { camera_view_point: { x: 12, y: -8, z: 4 }, camera_direction: { x: -0.6, y: 0.7, z: -0.3 }, camera_up_vector: { x: 0, y: 0, z: 1 }, field_of_view: 60, aspect_ratio: 1.6 };
    const t0 = performance.now(); const vp = await opencde.createViewpoint(who.officer, pid, made.guid, { perspective_camera: camera, components: { selection: [], visibility: { default_visibility: true, exceptions: guids.map((g) => ({ ifc_guid: g })) } } }); const t1 = performance.now();
    const list = await opencde.viewpoints(who.officer, pid, made.guid); assert.ok(vp.guid && list.length === 1, short(list, 600)); const t2 = performance.now();
    const back = (await opencde.api(who.officer, `${opencde.bcfBase(who.officer)}/projects/${enc(pid)}/topics/${enc(made.guid)}/viewpoints/${enc(vp.guid)}/visibility`)).visibility; const t3 = performance.now();
    assert.ok(back.default_visibility !== false && back.exceptions.length === guids.length && new Set(back.exceptions.map((x) => x.ifc_guid)).size === guids.length, 'every one of them: ' + short(back, 300));
    const file = await bcfXml.write([{ topic: await opencde.oneTopic(who.officer, pid, made.guid), comments: [], viewpoints: [{ viewpoint: Object.assign({}, list[0], { components: { selection: [], coloring: [], visibility: back } }), snapshot: null }], header: [] }], { projectName: 'Prov', projectId: pid, author: 'prov' });
    const again = await bcfXml.read(new Uint8Array(await file.arrayBuffer())); const seen = again.viewpoints[0]; assert.deepEqual(seen.components.visibility.exceptions.map((x) => x.ifc_guid).sort(), guids.slice().sort(), 'and in the file');
    log(`20 000 hidden: sent in ${Math.round(t1 - t0)} ms, the list ${Math.round(t2 - t1)} ms, read in ${Math.round(t3 - t2)} ms`); return 'whole';
  }, 240000);

  test('opencde tasks live: what fails an IDS check becomes topics from the panel, which the next checks update, comment on and leave alone where somebody else has written (P-1070)', async (assert) => {
    const pid = shared.project; const ctx = await appCtx(); const made = []; const { shell, root } = started; const name = 'inspection_manager';
    const { issues, send, sending } = await D.ensure(['kontrollera', 'draw', 'import'], () => ({ issues: D.require('analysis/ids-issues'), send: D.require('ui/share/ids-send'), sending: D.require('ui/share/defect-send') }));
    const spec = (title, cls, req) => `<specification name="${title}" ifcVersion="IFC4 IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>${cls}</simpleValue></name></entity></applicability><requirements>${req}</requirements></specification>`;
    const text = `<?xml version="1.0" encoding="UTF-8"?><ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><info><title>Krav</title></info><specifications>${spec('Vägg', 'IFCWALL', '<attribute cardinality="required"><name><simpleValue>Tag</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="X[0-9]+"/></xs:restriction></value></attribute>')}${spec('Pålar', 'IFCPILE', '<attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute>')}</specifications></ids>`;
    const dialogButton = (sel, label) => { const body = document.querySelector('dialog[open] ' + sel); const b = body && Array.from(/** @type {any} */ (body.closest('dialog')).querySelectorAll('dm-button')).find((x) => x.textContent.trim() === label); return b && /** @type {any} */ (b.querySelector('button')); };
    try {
      const doc = String((await put(name, 'IDS-ärenden ' + RUN, ifcFile(house()))).container.document_id); await checked(who[name], doc, 1); const ds = await fetched(name, doc); made.push(ds.id);
      const own = await D.require('io/import').run(new File([text], 'krav.ids'), { format: 'ids' }, null, 'Kraven ' + RUN); made.push(own.id);
      const to = await sending.projectOf(ds); assert.ok(to && to.cde.projectId === pid, 'the model\'s project: ' + short(to && to.cde)); const go = t('defects.send.server', { project: to.name });
      /** The dialog, the server and the review where it asks, as a person answers them, until `done`. */
      const answered = async (done, what) => { (await waitFor(() => dialogButton('[data-ids-issues-send-dialog]', go), 30000, 'the dialog')).click(); return waitFor(async () => { const b = dialogButton('[data-review-issue]', t('review.continue')); if (b) b.click(); return done(); }, 60000, what); };
      // From the panel in Kontrollera, with its own button.
      await waitFor(() => [ds.id, own.id].every((id) => shell.store.get().datasets.some((d) => d.id === id)), 10000, 'the model and the requirements in the app');
      // The app chooses what was just read in, once its list is read: the person's own choice comes after that.
      await new Promise((r) => { setTimeout(r, 500); }); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'ids', ids: own.id } }); shell.activate('kontrollera');
      const button = await waitFor(() => root.querySelector('.dm-center [data-ids-issues]'), 60000, 'the button beside the table').catch((err) => { throw new Error(`${err.message}; chosen ${shell.store.get().selectedId === ds.id ? 'the model' : 'something else'}: ${short((root.querySelector('.dm-center') || root).textContent.replace(/\s+/g, ' '), 600)}`); }); assert.equal(button.getAttribute('data-ids-issues'), '2'); button.querySelector('button').click();
      const at = issues.receiverOf(to); await answered(async () => Object.keys((await issues.sent(ds.id))[at] || {}).length === 2, 'both issues on the server');
      const out = await D.require('analysis/model').idsCheck(ds.id, new TextEncoder().encode(text)); const { failed } = issues.groups(out); const tag = failed.find((g) => /^Tag/.test(g.req)); const guid = await issues.topicOf(ds, tag.key);
      const topic = () => opencde.oneTopic(who.officer, pid, guid); const comments = async () => (await opencde.comments(who.officer, pid, guid)).map((c) => String(c.comment)); const views = async () => (await opencde.viewpoints(who.officer, pid, guid)).length;
      const first = await topic(); assert.ok(first && first.title.includes('Tag') && first.description.includes('krav.ids') && first.topic_type && first.topic_status, short(first)); assert.ok(await opencde.oneTopic(who.officer, pid, await issues.topicOf(ds, failed.find((g) => !g.req).key)), 'the elements that are missing'); assert.deepEqual([await views(), (await comments()).length], [1, 0]);
      /** The next check, sent the same way. */
      const round = async (table) => { let got = /** @type {any} */ (null); let bad = /** @type {any} */ (null); send.open(ctx, ds, table, 'krav.ids').then((x) => { got = x || {}; }, (err) => { bad = err; }); await answered(() => { if (bad) throw bad; return got; }, 'the issues sent'); return ['made', 'updated', 'same', 'met', 'closed'].map((k) => got[k]).join(' '); };
      const mended = (left) => { let n = 0; return Object.assign({}, out, { rows: out.rows.map((r) => (/^Tag/.test(String(r[1])) && r[2] === 'underkänd' && ++n > left ? [r[0], r[1], 'godkänd', r[3], r[4], r[5], null] : r)), summary: Object.assign({}, out.summary, { specs: out.summary.specs.map((x) => (x.name === 'Vägg' ? Object.assign({}, x, { status: !left }) : x)) }) }); };
      assert.equal(await round(out), '0 0 2 0 0', 'nothing new'); assert.deepEqual([await views(), (await comments()).length], [1, 0], 'and nothing said');
      assert.equal(await round(mended(1)), '0 1 1 0 0'); const less = await topic(); assert.ok(less.description !== first.description && less.description.includes(t('idsissues.count', { n: 1 })) && less.topic_type === first.topic_type && less.topic_status === first.topic_status && less.title === first.title, short(less)); assert.deepEqual([await views(), await comments()], [2, [t('idsissues.comment', { n: 1, was: tag.count })]]);
      // Somebody else writes in the topic: that text stays, and the app's comes in a comment. The view of all the walls is there already.
      const { guid: _g, server_assigned_id: _s, creation_author: _a, creation_date: _d, modified_author: _m, modified_date: _t, authorization: _z, ...body } = less; await opencde.updateTopic(who.officer, pid, guid, Object.assign(body, { description: 'Väggarna märks om i nästa version.' }));
      assert.equal(await round(out), '0 1 1 0 0'); assert.equal((await topic()).description, 'Väggarna märks om i nästa version.'); assert.equal(await views(), 2, 'no second view of the same walls'); assert.ok((await comments()).some((c) => c.includes('krav.ids')), short(await comments(), 900));
      assert.equal(await round(mended(0)), '0 0 1 1 0'); assert.ok((await comments()).includes(t('idsissues.met')), short(await comments(), 900)); assert.equal((await topic()).topic_status, first.topic_status, 'its status is the project\'s to set');
      log(`ids issues: ${tag.count} walls, ${(await comments()).length} comments, ${await views()} views`);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      for (const id of made) { await idb.deleteSetting(issues.KEY + id).catch(() => null); await datasets.remove(id).catch(() => null); }
    }
    return 'from the panel to the server and back';
  }, 300000);

  graphTest('opencde tasks live: a building of an IFC2X3 model comes into an IFC4 model, prepared with the person\'s choices (P-506)', async (assert) => {
    const pid = shared.project; const officer = who.officer;
    const a = String((await put('officer', 'Sammanslagning A ' + RUN, ifcFile(house()))).container.document_id);
    // The seed's small IFC2X3 model, put in the run's own project.
    const permit = (await opencde.projects(officer)).find((p) => p.name === 'Building permit');
    assert.ok(permit, 'the seed\'s project');
    const seed = (await opencde.filesList(officer, permit.project_id)).find((f) => /\.ifc$/i.test(f.filename || '') && f.documentId);
    assert.ok(seed, 'the seed\'s model');
    const bytes = await opencde.baseFile(officer, { documentId: seed.documentId, versionIndex: seed.versionIndex || 1 });
    const text = new TextDecoder().decode(bytes);
    const building = (/IFCBUILDING\s*\(\s*'([0-9A-Za-z_$]{22})'/.exec(text) || [])[1];
    assert.ok(building && /IFC2X3/.test(text), 'a building in IFC2X3');
    // As it is, its angles are in degrees and A's in radians, which the server does not convert; for the main path they are in radians too.
    const radians = text.replace(/(IFCUNITASSIGNMENT\(\([^)]*)#39\b/, '$1#36');
    assert.ok(radians !== text && /#36=\s*IFCSIUNIT\(\*,\.PLANEANGLEUNIT\.,\$,\.RADIAN\.\)/.test(text), 'the seed\'s units');
    const deg = String((await put('officer', 'Sammanslagning grader ' + RUN, new File([bytes], 'grader.ifc'))).container.document_id);
    const b = String((await put('officer', 'Sammanslagning B ' + RUN, new File([radians], 'b.ifc'))).container.document_id);
    await checked(officer, a, 1); await checked(officer, b, 1); await checked(officer, deg, 1);
    const body = { base: { document_id: a, version_index: 1 }, other: { project_id: pid, document_id: b, version_index: 1 }, building };
    const bare = await waitFor(async () => { const e = await refused(opencde.mergeReport(officer, pid, body)); return e.status === 404 ? null : e; }, 120000, 'the converted models');
    assert.equal(bare.status, 422, 'another schema needs preparing: ' + said(bare));
    const other = await waitFor(async () => { const j = await opencde.prepareMerge(officer, pid, Object.assign({}, body, { other: Object.assign({}, body.other, { document_id: deg }) }), { timeoutMs: 240000 }).catch((e) => e); return j && j.status === 404 ? null : j; }, 120000, 'the refused preparation');
    assert.ok(other.state === 'failed' && /units other than A's/.test(other.error) && /PLANEANGLEUNIT DEGREE/.test(other.error), 'another angle unit is refused by its name: ' + short(other, 700));
    let job = await opencde.prepareMerge(officer, pid, body, { timeoutMs: 240000 });
    const problems = (job.report && job.report.problems) || [];
    log(`prepared: ${job.state}, problems ${short(problems, 1500)}`);
    if (job.state === 'conflict') {
      const resolutions = {};
      for (const p of problems) { assert.ok(p.key && Array.isArray(p.options) && p.options.length, 'a problem with a way out: ' + short(p)); resolutions[p.key] = p.options[0]; }
      job = await opencde.prepareMerge(officer, pid, Object.assign({}, body, { resolutions }), { timeoutMs: 240000 });
    }
    assert.equal(job.state, 'done', short(job, 1200));
    const ready = Object.assign({}, body, { other: Object.assign({}, body.other, { prepared: job.merge_id }), default: 'b' });
    const report = await opencde.mergeReport(officer, pid, ready);
    log('the report: ' + short(report, 700));
    const done = await opencde.merge(officer, pid, ready, { timeoutMs: 240000 });
    assert.equal(done.state, 'done', short(done, 1200));
    const after = await textOf(officer, a, Number(done.version_index));
    assert.ok(after.includes(building) && /FILE_SCHEMA\(\('IFC4'\)\)/.test(after), 'the building in the IFC4 model');
    return problems.length + ' problems resolved';
  }, 900000);

  graphTest('opencde tasks live: a building made in the same program comes in, and the program stands once (G718)', async (assert) => {
    const pid = shared.project; const officer = who.officer; const text = sound(house());
    // Another model from the same program: the same house with GlobalIds of its own.
    const others = text.replace(/'0D([0-9A-Za-z_$]{20})'/g, (_m, x) => `'0d${x}'`);
    const guids = (x) => (x.match(/=\s*IFC\w+\('[0-3][0-9A-Za-z_$]{21}'/g) || []).map((y) => y.slice(-23, -1)); const [mine, its] = [guids(text), guids(others)];
    assert.ok(its.length === mine.length && new Set(its).size === its.length && !its.some((x) => mine.includes(x)), 'each GlobalId once, and none of A\'s');
    const a = String((await put('officer', 'Samma program A ' + RUN, ifcFile(text))).container.document_id); const b = String((await put('officer', 'Samma program B ' + RUN, ifcFile(others))).container.document_id);
    await checked(officer, a, 1); await checked(officer, b, 1);
    const building = (/IFCBUILDING\s*\(\s*'([0-9A-Za-z_$]{22})'/.exec(others) || [])[1]; assert.ok(building && !text.includes(building), 'a building of its own');
    const body = { base: { document_id: a, version_index: 1 }, other: { project_id: pid, document_id: b, version_index: 1 }, building, default: 'b' };
    const report = await waitFor(async () => { const r = await opencde.mergeReport(officer, pid, body).catch((e) => e); return r && r.status === 404 ? null : r; }, 120000, 'the converted models'); log('the report: ' + short(report, 700));
    const done = await opencde.merge(officer, pid, body, { timeoutMs: 240000 }); assert.equal(done.state, 'done', short(done, 1200));
    const version = Number(done.version_index); const programs = (x) => (x.match(/=\s*IFCAPPLICATION\(/gi) || []).length;
    const rules = (r) => (r.issues || []).filter((i) => /IfcApplication\.UR\d/.test(String(i.message) + ' ' + String(i.rule || '')));
    const after = await textOf(officer, a, version); const said1 = await checked(officer, a, version);
    log(`a building brought in: ${programs(text)} program before, ${programs(after)} after; the rules: ${short(rules(said1), 500)}; the check: ${said1.status} ${short((said1.issues || []).slice(0, 5), 900)}`);
    assert.ok(after.includes(building), 'the building is there');
    assert.equal(programs(after), programs(text), 'the program once'); assert.deepEqual(rules(said1), []);
    return `${programs(after)} program`;
  }, 900000);

  // The server makes it without its graph.
  test('opencde tasks live: a large model\'s geometry comes as boxes and in full (P-507)', async (assert) => {
    const text = house({ walls: 2500, name: 'stort.ifc' });
    const t0 = performance.now();
    const doc = String((await put('inspection_manager', 'Stort hus ' + RUN, ifcFile(text, 'stort.ifc'))).container.document_id);
    const t1 = performance.now();
    await checked(who.officer, doc, 1);
    const t2 = performance.now();
    const glb = async (lod) => waitFor(async () => {
      try { return await opencde.ifcGeometry(who.officer, doc, 1, { lod }); } catch (err) { if (err && (err.status === 409 || err.status === 404)) return null; throw err; }
    }, 300000, 'the geometry ' + lod);
    const box = await glb('box'); const full = await glb('full'); const t3 = performance.now();
    const magic = (b) => new TextDecoder().decode(new Uint8Array(b, 0, 4));
    assert.ok(magic(box) === 'glTF' && magic(full) === 'glTF', 'binary glTF');
    log(`5000 walls, ${(text.length / 1e6).toFixed(1)} MB: sent in ${((t1 - t0) / 1000).toFixed(1)} s, checked after ${((t2 - t1) / 1000).toFixed(1)} s, geometry after ${((t3 - t2) / 1000).toFixed(1)} s (box ${box.byteLength}, full ${full.byteLength} bytes)`);
    return `${full.byteLength} bytes`;
  }, 720000);

  test('opencde tasks live: a proposal with a group made by the write tools, and one with a type from the person\'s own library, are tried and approved (P-553)', async (assert) => {
    const pid = shared.project; const editor = who.inspection_manager;
    const text = house();
    const doc = String((await put('inspection_manager', 'Förslagshus ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    const steps = await opencde.opsTools(editor);
    log('the server\'s steps: ' + (steps ? steps.length + ', create_group ' + steps.includes('create_group') + ', append_type ' + steps.includes('append_type') : 'not told'));
    const propose = async (title, version, ops) => {
      const changeSet = { base: { document_id: doc, version_index: version }, provenance: { user: 'Dataspatium', ai_model: null, tool_call: null, created_at: new Date().toISOString() }, changes: [] };
      const p = await opencde.proposeChanges(editor, pid, { title, changeSet, ops, changesetId: crypto.randomUUID(), madeBy: ops.map(() => 'hand') });
      const trial = await opencde.proposalTrial(who.officer, p.proposalUrl, { pollMs: 1000 });
      assert.equal(trial.state, 'clean', title + ': ' + short(trial, 1200));
      const v = await opencde.approveProposal(who.officer, p.approveUrl, opencde.trialId(trial));
      return textOf(who.officer, doc, Number(v.version_index));
    };
    const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1];
    const grouped = await propose('Grupp ' + RUN, 1, [{ tool: 'create_group', ifc_class: 'IfcGroup', name: 'Provgrupp', description: null, object_type: null, long_name: null, predefined_type: null, ids: [guid], parent: null, spatial: null, origin_port: null }]);
    assert.ok(/IFCGROUP\('[^']{22}',[^;]*'Provgrupp'/.test(grouped) && /IFCRELASSIGNSTOGROUP\(/.test(grouped), 'the group with its wall');
    // A library of the person's own, which the proposals of that person reach in every project; the type gets a GlobalId of its own.
    const typeGuid = (/IFCWALLTYPE\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1];
    const own = '1' + typeGuid.slice(1);
    const library = text.split("'0Dataspatium").join("'1Dataspatium").replace(/(IFCWALLTYPE\('[^']{22}',#\d+,)'[^']*'/, "$1'Bibliotekets typ'");
    const up = await opencde.api(editor, '/documents/1.0/users/me/type-libraries?name=' + enc('Provbibliotek ' + RUN), { method: 'POST', body: new TextEncoder().encode(library), headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="typer.ifc"' } });
    try {
      const reached = await waitFor(async () => (await opencde.typeLibraries(editor, pid, doc)).find((x) => String(x.id) === String(up.id)), 30000, 'the library among those reached');
      const types = (await opencde.typeLibraryTypes(editor, pid, reached.id, doc)).types;
      assert.ok(types.some((x) => x.guid === own), short(types));
      const typed = await propose('Typ ' + RUN, 2, [{ tool: 'append_type', library: String(reached.id), type: own }]);
      assert.ok(typed.includes(own) && /IFCGROUP\(/.test(typed), 'the library\'s type beside the group');
    } finally { await opencde.api(editor, '/documents/1.0/users/me/type-libraries/' + enc(String(up.id)), { method: 'DELETE' }).catch((err) => log('the library was not removed: ' + said(err))); }
    return 'approved';
  }, 600000);

  test('opencde tasks live: a new container gets its team from an editor in two teams, in one, in none and from a manager, who also changes it (P-554)', async (assert) => {
    const pid = shared.teamProject; const officer = who.officer; const editor = who.inspection_manager;
    const ids = D.require('tests/ids-fixture').IDS;
    const idsDoc = String((await put('officer', 'Teamens del ' + RUN, new File([ids], 'team.ids', { type: 'application/xml' }), pid)).container.document_id);
    const team = async (name, members) => String((await opencde.api(officer, `/manage/1.0/projects/${enc(pid)}/teams`, { method: 'POST', json: { name, responsible: 'officer', members, ids_document_id: idsDoc } })).team_id);
    const ark = await team('Arkitektur', ['inspection_manager']);
    const kon = await team('Konstruktion', ['inspection_manager']);
    const vvs = await team('VVS', ['developer']);
    const teamOf = (c) => (c && c.team ? String(c.team.team_id) : '');
    const make = (name, title, extra) => opencde.createContainer(who[name], pid, Object.assign({ title: title + ' ' + RUN, path: '/Team' }, extra), null);
    assert.equal(teamOf((await make('developer', 'Ett team')).container), vvs, 'the only team is given by the server');
    const several = await refused(make('inspection_manager', 'Två team'));
    assert.ok(several.status === 400 && several.field === 'team_id', 'in two teams the server asks: ' + said(several));
    const foreign = await refused(make('inspection_manager', 'Främmande', { team_id: vvs }));
    assert.equal(foreign.status, 403, said(foreign));
    const none = await refused(make('inspector', 'Inget team'));
    assert.equal(none.status, 400, said(none));
    const chosen = String((await make('officer', 'Chefens', { team_id: ark })).container.document_id);
    const no = await refused(opencde.updateContainer(editor, pid, chosen, { team_id: kon }));
    assert.equal(no.status, 403, 'an editor may not move it: ' + said(no));
    const moved = await opencde.updateContainer(officer, pid, chosen, { team_id: vvs });
    assert.equal(teamOf(moved.data), vvs);
    const hidden = await refused(opencde.container(editor, pid, chosen));
    assert.equal(hidden.status, 404, 'what another team works on is not seen: ' + said(hidden));

    // The app's own dialog, by the editor in two teams.
    const ctx = await appCtx(); const kept = localStorage.getItem('dataspatium.cde.team'); localStorage.removeItem('dataspatium.cde.team');
    const pl = await places.pinServer(editor); let table = null;
    try {
      table = await ctx.services.importer.run(new File(['rum,yta\nA,12\n'], 'team.csv', { type: 'text/csv' }), {}, null, 'Teamtabell');
      await waitFor(() => ctx.store.get().datasets.some((d) => d.id === table.id), 10000, 'the dataset in the store');
      const title = 'Från dialogen ' + RUN;
      const sending = D.require('ui/datasets/server-send').create(ctx).send({ id: 's:' + pl.id + '|p|' + pid }, [table.id]);
      await answer('create', t('cde.container.new.send'), (body) => {
        const el = /** @type {any} */ (body.querySelector('[data-server-team]'));
        assert.ok(el && !el.closest('[hidden]'), 'the team is asked for');
        assert.ok(el.options.some((o) => String(o.value) === kon), 'the person\'s teams: ' + short(el.options));
        el.value = kon; /** @type {any} */ (body.querySelector('[data-server-title]')).value = title;
      });
      await sending;
      const c = (await opencde.api(editor, (await opencde.containersOf(editor)).url('list', pid))).find((x) => x.title === title);
      assert.ok(c && teamOf(c) === kon, 'the container of the dialog: ' + short(c));
    } finally {
      if (table) await datasets.remove(table.id).catch(() => null);
      await places.forget(pl.id).catch(() => null);
      if (kept === null) localStorage.removeItem('dataspatium.cde.team'); else localStorage.setItem('dataspatium.cde.team', kept);
    }
    return 'three teams';
  }, 180000);

  test('opencde tasks live: the app remembers the last team, tells a person in no team what to do and sends nothing, and says when a document from Dela got no team (P-172)', async (assert) => {
    const pid = shared.teamProject; const editor = who.inspection_manager; const { inspector } = who;
    const teams = await D.require('api/families/opencde-manage').containerTeams(editor, pid);
    const kon = teams.teams.find((x) => x.name === 'Konstruktion').id;
    assert.ok(teams.listed && teams.mine.length === 2, short(teams));
    const ctx = await appCtx(); const kept = localStorage.getItem('dataspatium.cde.team'); localStorage.removeItem('dataspatium.cde.team');
    const writer = D.require('ui/datasets/server-send').create(ctx); const pins = []; const made = [];
    const list = async () => opencde.api(who.officer, (await opencde.containersOf(who.officer)).url('list', pid));
    try {
      const table = await ctx.services.importer.run(new File(['rum,yta\nA,12\n'], 'minne.csv', { type: 'text/csv' }), {}, null, 'Minnestabell'); made.push(table.id);
      await waitFor(() => ctx.store.get().datasets.some((d) => d.id === table.id), 10000, 'the dataset in the store');
      const own = await places.pinServer(editor); pins.push(own.id);
      const target = { id: 's:' + own.id + '|p|' + pid };
      // Two in a row: chosen the first time, already there the next.
      for (const n of [1, 2]) {
        const sending = writer.send(target, [table.id]);
        await answer('create', t('cde.container.new.send'), (body) => {
          const el = /** @type {any} */ (body.querySelector('[data-server-team]'));
          assert.equal(el.value, n === 1 ? '' : kon, 'time ' + n);
          el.value = kon; /** @type {any} */ (body.querySelector('[data-server-title]')).value = `Minne ${n} ${RUN}`;
        });
        await within(sending, 30000, 'sending ' + n);
      }
      const mine = (await list()).filter((x) => String(x.title).startsWith('Minne '));
      assert.ok(mine.length === 2 && mine.every((x) => x.team && x.team.name === 'Konstruktion'), short(mine, 900));
      // In none of the teams: no dialog, no container, and the words say what to do.
      const his = await places.pinServer(inspector); pins.push(his.id);
      const before = (await list()).length;
      await within(writer.send({ id: 's:' + his.id + '|p|' + pid }, [table.id]), 30000, 'the person in no team');
      assert.ok(!document.querySelector('dialog[open] [data-server-dialog="create"]'), 'no dialog to fill in for nothing');
      assert.ok(Array.from(document.querySelectorAll('.dm-toast')).some((x) => x.textContent.includes(t('cde.team.err.none'))), 'in plain words: ' + Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join(' | ').slice(0, 600));
      assert.equal((await list()).length, before, 'nothing created');
      // From Dela the server chooses the team, and has none to choose for a person in two.
      const dela = await sharing('inspection_manager', table.id, pid);
      try {
        Object.assign(dela.panel.state, { what: 'dataset', format: 'csv' });
        await within(dela.panel.send({}), 60000, 'Dela');
        assert.equal(dela.panel.state.error, '');
        assert.ok(dela.panel.state.done.includes(t('cde.send.noteam', { menu: t('cde.container.edit') })), 'told that the whole project sees it: ' + dela.panel.state.done);
      } finally { dela.close(); }
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => null);
      for (const id of pins) await places.forget(id).catch(() => null);
      if (kept === null) localStorage.removeItem('dataspatium.cde.team'); else localStorage.setItem('dataspatium.cde.team', kept);
    }
    return 'two, none and Dela';
  }, 240000);

  test('opencde tasks live: a step the server\'s tools do not make is refused by its number, which the app says it by (P-306)', async (assert) => {
    const pid = shared.project; const editor = who.inspection_manager; const text = house();
    const doc = String((await put('inspection_manager', 'Vägrat steg ' + RUN, ifcFile(text))).container.document_id);
    const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1];
    const group = { tool: 'create_group', ifc_class: 'IfcGroup', name: 'Provgrupp', description: null, object_type: null, long_name: null, predefined_type: null, ids: [guid], parent: null, spatial: null, origin_port: null };
    const changeSet = { base: { document_id: doc, version_index: 1 }, provenance: { user: 'Dataspatium', ai_model: null, tool_call: null, created_at: new Date().toISOString() }, changes: [] };
    for (const [what, op] of [['a field of a newer version', Object.assign({}, group, { fran_en_nyare_karna: 1 })], ['an operation of a newer version', { tool: 'nytt_verktyg', name: 'x' }]]) {
      const err = await refused(opencde.proposeChanges(editor, pid, { title: 'Vägras ' + RUN, changeSet, ops: [group, op], changesetId: crypto.randomUUID(), madeBy: ['hand', 'hand'] }));
      log(`${what}: ${said(err)}, field ${err.field}`);
      assert.ok((err.status === 400 || err.status === 422) && /\bstep 2\b|\bops\.1\./.test(String(err.detail || err.message)), what + ' names the second step: ' + said(err));
      assert.ok(/^ops\b/.test(String(err.field)), 'by its field (P-556): ' + err.field);
      assert.ok(!/'define_type'/.test(err.message), 'without the list of every operation: ' + said(err));
    }
    return 'step 2';
  }, 180000);

  /** A new version sent on a chosen base through the Documents API, as Dela does it: a patch when the server takes one. */
  const send = (name, doc, text, base, message) => opencde.uploadDocument(who[name], ifcFile(text), { documentId: doc, baseVersionIndex: base, message, redirectUri: REDIRECT,
    popup: async (url) => (await helper('/upload', { url, user: name, project: shared.project, title: 'Två klienter', version: String(Date.now() % 1e6) })).callback });

  test('opencde tasks live: two clients on one base are merged, a clash is refused with both sides, and the history tells of it (P-32, P-174)', async (assert) => {
    const pid = shared.project; const text = house({ walls: 40 });
    const doc = String((await put('officer', 'Två klienter ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    const a = await send('officer', doc, tagged(text, 'V11', 'V11-A'), 1, 'A ändrar V11');
    assert.equal(Number(a.version_index), 2, short(a));
    log(`A sent ${short(a.sent)} (the file ${text.length} bytes)`);
    const b = await send('inspection_manager', doc, tagged(text, 'V12', 'V12-B'), 1, 'B ändrar V12');
    log(`B on the old base: version ${b.version_index}, sent ${short(b.sent)}, merged ${short(b.merged)}, alignment ${short(b.alignment)}, reading ${short(b.reading)}`);
    assert.ok(Number(b.version_index) === 3 && b.merged && b.merged.withVersion === 2, 'merged with A\'s: ' + short(b, 900));
    const both = await textOf(who.officer, doc, 3);
    assert.ok(both.includes("'V11-A'") && both.includes("'V12-B'"), 'both changes');
    const meta = await opencde.versionMetadata(who.officer, doc, 3);
    log('the merged version\'s metadata: ' + short(meta.filter((x) => /merge/.test(x.name)), 1200));
    assert.ok(meta.some((x) => x.name === 'ifc_merge_encodings'), 'how each side was read (P-174): ' + short(meta.map((x) => x.name)));
    if (a.sent && a.sent.form === 'patch') assert.ok(a.sent.bytes < a.sent.fileBytes / 5, 'a patch far smaller than the file');
    // The same attribute of the same wall on the first base: refused, and nothing is lost.
    const clash = await refused(send('inspector', doc, tagged(text, 'V11', 'V11-C'), 1, 'C ändrar också V11'));
    const said412 = clash.body || clash.data || {};
    log('the clash: ' + said(clash) + ' ' + short(clash.conflicts || said412, 1500));
    assert.ok(clash.status === 412 && clash.conflicts && clash.conflicts.length >= 1, 'refused with what clashes: ' + said(clash));
    const list = await opencde.history(who.officer, doc);
    // A refused upload is kept a day as an entry of its own kind, with the words its sender wrote (0.7.7); the server's subject names the versions.
    const kept = list.entries.find((e) => e.kind === 'conflict');
    assert.ok(kept && kept.baseVersionIndex === 1 && kept.mergedWith === 3 && kept.versionIndex === null && Date.parse(kept.expiresAt) > Date.now(), 'the refused one in the history: ' + short(list, 1200));
    assert.ok(/C ändrar också V11/.test(kept.message), 'its sender\'s words: ' + short(kept));
    const before = await opencde.commitFile(who.officer, doc, kept.commit).catch((e) => e);
    assert.ok(before instanceof Uint8Array && before.length > 100, 'the refused file at its commit: ' + (before instanceof Error ? said(before) : 'none'));
    assert.deepEqual(list.entries.filter((e) => e.kind === 'version').map((e) => e.versionIndex), [3, 2, 1], 'the versions, newest first');
    const commit = await opencde.versionCommit(who.officer, doc, 2);
    assert.ok(/A ändrar V11/.test(commit.message) && commit.author === 'officer', 'the message of the version: ' + short(commit, 700));
    const caps = await opencde.capabilities(who.officer);
    if (opencde.canSides(caps)) { const d = await opencde.sidesDiff(who.officer, doc, '1', '3'); const walls = ['V11', 'V12'].map((tag) => (new RegExp(`IFCWALL\\('([^']{22})'[^;]*'${tag}',`).exec(text) || [])[1]); log('versions 1 and 3: ' + short(d, 700)); assert.ok(walls.every((g) => g && short(d, 1e6).includes(g)), 'versions 1 and 3 compared: ' + walls.join()); }
    assert.equal(Number((await opencde.documentVersions(who.officer, [doc]))[0].version_index), 3, 'nothing written by the refusal');
    return a.sent ? a.sent.form : 'ok';
  }, 420000);

  /** A model of the test's own where A changed V11 on the first version and B changed V12 on it too, so that version 3 is merged. */
  async function threeVersions(title) {
    const text = house({ walls: 40 });
    const doc = String((await put('officer', title + ' ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    await send('officer', doc, tagged(text, 'V11', 'V11-A'), 1, 'A ändrar V11');
    const b = await send('inspection_manager', doc, tagged(text, 'V12', 'V12-B'), 1, 'B ändrar V12');
    assertThree(b);
    return { doc, text, latest: 3 };
  }
  const assertThree = (v) => { if (Number(v.version_index) !== 3) throw new Error('not version 3: ' + short(v)); };

  test('opencde tasks live: a proposal is approved after another client has sent a version (P-33)', async (assert) => {
    const pid = shared.project; const text = house({ walls: 40 }); const editor = who.inspection_manager;
    const doc = String((await put('officer', 'Förslag och version ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1];
    const changeSet = { base: { document_id: doc, version_index: 1 }, provenance: { user: 'Dataspatium', ai_model: null, tool_call: null, created_at: new Date().toISOString() }, changes: [] };
    const ops = [{ tool: 'create_group', ifc_class: 'IfcGroup', name: 'Etapp', description: null, object_type: null, long_name: null, predefined_type: null, ids: [guid], parent: null, spatial: null, origin_port: null }];
    const p = await opencde.proposeChanges(editor, pid, { title: 'Etapp ' + RUN, changeSet, ops, changesetId: crypto.randomUUID(), madeBy: ['hand'] });
    const trial = await opencde.proposalTrial(who.officer, p.proposalUrl, { pollMs: 1000 });
    assert.equal(trial.state, 'clean', short(trial, 900));
    const v2 = await send('inspector', doc, tagged(text, 'V12', 'V12-B'), 1, 'B skickar emellan');
    assert.equal(Number(v2.version_index), 2);
    const v3 = await opencde.approveProposal(who.officer, p.approveUrl, opencde.trialId(trial));
    assert.equal(Number(v3.version_index), 3, short(v3));
    const after = await textOf(who.officer, doc, 3);
    assert.ok(after.includes("'V12-B'") && /IFCGROUP\('[^']{22}',[^;]*'Etapp'/.test(after), 'the version between and the proposal, both');
    assert.deepEqual(opencde.mergedOf(await opencde.versionMetadata(who.officer, doc, 3)), { withVersion: 2 });
    return 'merged with version 2';
  }, 420000);

  test('opencde tasks live: a re-export with other STEP ids on an old base is aligned and merged (P-174)', async (assert) => {
    const { doc, text, latest } = await threeVersions('Omexport');
    const other = tagged(text, 'V13', 'V13-D').replace(/#(\d+)/g, (_m, n) => '#' + (Number(n) + 70000));
    const d = await send('inspection_manager', doc, other, 1, 'D exporterar om');
    const meta = await opencde.versionMetadata(who.officer, doc, Number(d.version_index));
    log('re-exported: ' + short({ version: d.version_index, sent: d.sent, merged: d.merged, alignment: d.alignment, renumbered: d.renumbered }) + '; ' + short(meta.filter((x) => /^ifc_/.test(x.name)), 1500));
    assert.ok(d.merged && d.merged.withVersion === latest, 'merged with the latest: ' + short(d, 900));
    assert.ok(d.alignment && d.alignment.aligned && d.alignment.aligned.paired > 0, 'the ids are paired with the base\'s');
    const after = await textOf(who.officer, doc, Number(d.version_index));
    assert.ok(["'V11-A'", "'V12-B'", "'V13-D'"].every((x) => after.includes(x)), 'the three changes');
    assert.equal((after.match(/=\s*IFCWALL\(/g) || []).length, (text.match(/=IFCWALL\(/g) || []).length, 'no wall twice');
    return 'paired ' + d.alignment.aligned.paired;
  }, 300000);

  test('opencde tasks live: one goes back to an older version while another sends on an old base (P-34)', async (assert) => {
    const { doc, text, latest } = await threeVersions('Tillbaka');
    const stale = await refused(opencde.revert(who.officer, doc, 1, latest - 1, 'På gammal bas'));
    assert.equal(stale.status, 412, 'on an older base: ' + said(stale));
    const back = await opencde.revert(who.officer, doc, 1, latest, 'Tillbaka till den första');
    assert.equal(back.versionIndex, latest + 1, short(back));
    // The answer is the new version, as an upload's; what it goes back to is in its metadata.
    const from = (await opencde.versionMetadata(who.officer, doc, latest + 1)).find((x) => x.name === 'reverted_from_version_index');
    assert.equal(String(from && [].concat(from.value)[0]), '1', 'the version gone back to: ' + short(from));
    assert.ok(!(await textOf(who.officer, doc, latest + 1)).includes("'V11-A'"), 'as the first version');
    const c = await send('inspector', doc, tagged(text, 'V14', 'V14-C'), 1, 'C på sin gamla bas').then((v) => v, (err) => err);
    log(`C after the going back: ${c instanceof Error ? said(c) : short({ version: c.version_index, merged: c.merged, sent: c.sent })}`);
    assert.ok(!(c instanceof Error) && Number(c.version_index) === latest + 2, c instanceof Error ? said(c) : short(c));
    const after = await textOf(who.officer, doc, latest + 2);
    assert.ok(after.includes("'V14-C'") && !after.includes("'V11-A'"), 'C\'s change on the version gone back to');
    return 'version ' + (latest + 2);
  }, 300000);

  /** The house with a wall written anew, as some programs do: another STEP id with the same GlobalId, and what pointed at it follows. */
  function anew(text, tag, id = 90001) {
    const m = new RegExp(`^#(\\d+)=(IFCWALL\\([^;]*'${tag}',\\.SOLIDWALL\\.\\);)\\n`, 'm').exec(text);
    if (!m) throw new Error('no wall with the tag ' + tag);
    return text.replace(m[0], '').replace(new RegExp('#' + m[1] + '\\b', 'g'), '#' + id).replace(/ENDSEC;\s*END-ISO/, () => `#${id}=${m[2]}\nENDSEC;\nEND-ISO`);
  }
  /** A step of the person's own on a model: its file becomes `text`, as after any tool, and the version it was fetched as stays. */
  async function work(id, text) {
    await D.ensure(['recipes']);
    D.require('data/ifc-ops').hold(id, new TextEncoder().encode(text), 'provhus.ifc', {});
    await D.require('data/recipes').apply(id, 'ifc_stored', { version: 0, renumbered: 0 }, {});
  }
  /**
   * Dela's panel for one of the people and their model, with the server's page answered by the helper. The server is on this computer, so
   * a version goes straight in; with `page` it is taken for one on the net, whose page asks. `pages` counts the pages answered.
   */
  async function sharing(name, id, pid = shared.project, page = false, dialog = /** @type {any} */ (null)) {
    const local = await D.ensure(['cde'], () => D.require('api/families/opencde-local')); const isLocal = local.isLocal; const pages = { n: 0 }; if (page) local.isLocal = () => false;
    const overlays = D.require('ui/overlays'); const told = /** @type {any[]} */ ([]);
    let current = await datasets.get(id);
    const cdeSend = await D.ensure(['cde', 'dela'], () => D.require('ui/share/cde-send'));
    const ctx = { ui: { button: D.require('ui/basic').button, toast: overlays.toast, dialog: dialog || { open: async () => true, confirm: async () => true } }, shell: { log() {}, activate() {} },
      services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [], trash: [] }), set: (v) => { told.push(v); } } };
    const panel = cdeSend.create(ctx, { dataset: () => current });
    cdeSend.setPopup(async (url) => { pages.n++; return (await helper('/upload', { url, user: name, project: pid, title: 'Från Dela', version: String(Date.now() % 1e6) })).callback; }, REDIRECT);
    document.body.appendChild(panel.el);
    panel.state.connectors = [who[name]]; panel.state.connector = who[name]; panel.render();
    return { panel, told, pages, close: () => { local.isLocal = isLocal; cdeSend.setPopup(null); panel.destroy(); panel.el.remove(); } };
  }
  /** Whether another person than the one who proposed must approve in the project, by the server's own way for its managers; on in a new project since 0.5.8. @param {string} pid @param {boolean} on */
  async function another(pid, on) { const now = await opencde.api(who.officer, `/manage/1.0/projects/${enc(pid)}`, { method: 'PUT', json: { approval_by_another: on } }); assertSame(now && now.approval_by_another, on, 'approval_by_another ' + short(now)); }
  const assertSame = (/** @type {any} */ a, /** @type {any} */ b, /** @type {string} */ what) => { if (a !== b) throw new Error(`${what}: ${short(a)} for ${short(b)}`); };
  /** Förslag of the model in Bearbeta, fetched, with the row of one proposal. @param {string} id @param {string} guid */
  async function proposalsOf(id, guid) {
    const card = D.require('ui/bearbeta/proposals-card').create(quietCtx(), await datasets.get(id)); document.body.appendChild(card.el); await card.ready; await card.fetch();
    const row = (card.state.rows || []).find((/** @type {any} */ x) => String(x.topic_guid) === guid); if (!row) throw new Error('the proposal is not in the list: ' + card.state.error + short(card.state.rows, 900));
    return { card, row, close: () => { card.destroy(); card.el.remove(); } };
  }
  /** Chooses a side per conflict in Dela's report of the server's 412 and sends again. */
  async function settle(panel, picks) {
    const box = await waitFor(() => panel.el.querySelector('[data-cde-conflicts] [data-cde-merge-choices]'), 15000, 'the choices: ' + panel.el.textContent.slice(0, 600));
    const report = /** @type {HTMLElement} */ (box.closest('[data-cde-conflicts]'));
    // The report shows the app's own reading of the conflicts when it has one (P-3056), whose keys are the app's.
    const c = panel.state.conflict; const shown = (/** @type {string} */ key) => { const d = c.details.find((/** @type {any} */ x) => String(x.key) === key); const own = d && c.own && c.own.find((/** @type {any} */ x) => (x.step_id === d.step_id || (d.guid && x.guid === d.guid)) && (x.attribute || null) === (d.attribute || null)); return own ? String(own.key) : key; };
    for (const [key, side] of Object.entries(picks)) {
      const p = /** @type {any} */ (report.querySelector(`[data-cde-merge-pick="${shown(key)}"]`));
      if (!p) throw new Error('no choice for ' + key + ': ' + report.textContent.slice(0, 600));
      p.value = side; p.dispatchEvent(new Event('change', { bubbles: true }));
    }
    /** @type {any} */ (report.querySelector('[data-cde-merge-apply]')).click();
    await waitFor(() => !panel.state.busy && (panel.state.done || panel.state.error || (panel.state.merge && panel.state.merge.state !== 'clean')), 120000, 'the version with the choices');
    if (panel.state.error || !panel.state.done) throw new Error('not sent: ' + panel.state.error + ' ' + panel.el.textContent.slice(0, 900));
  }

  test('opencde tasks live: in Dela the second client sees what clashes, compares the refused version with the latest, chooses a side for each and sends on the latest (P-32, P-174)', async (assert) => {
    const text = house({ walls: 40 }); const name = 'inspection_manager';
    const doc = String((await put('officer', 'Krock i Dela ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    const ds = await fetched(name, doc); let dela = /** @type {any} */ (null);
    try {
      await send('officer', doc, tagged(tagged(text, 'V11', 'V11-A'), 'V13', 'V13-A'), 1, 'A ändrar två väggar');
      await work(ds.id, tagged(tagged(tagged(text, 'V11', 'V11-B'), 'V13', 'V13-B'), 'V14', 'V14-B'));
      dela = await sharing(name, ds.id); const { panel } = dela;
      await panel.send({ asVersionOf: doc });
      assert.equal(panel.state.error, '');
      const c = panel.state.conflict;
      assert.ok(c && c.details.length === 2 && c.details.every((x) => x.op === 'set' && x.attribute === 'Tag' && x.reason === 'attribute_conflict'), 'the two that both changed: ' + short(c, 1500));
      const words = panel.el.querySelector('[data-cde-conflicts]').textContent;
      assert.ok(['V11-A', 'V11-B', 'V13-A', 'V13-B'].every((x) => words.includes(x)) && !words.includes('V14'), 'in words: ' + words.slice(0, 900));
      assert.ok(c.commit && !opencde.expired(c.expiresAt) && panel.el.querySelector('[data-cde-conflict-branch]'), 'the refused version is kept: ' + short(c.commit) + ' ' + c.expiresAt);
      await panel.compareBranch();
      assert.equal(panel.state.error, '');
      const handed = dela.told.find((x) => x && x.openModelCompare);
      assert.ok(handed && handed.openModelCompare.conflict.diff, 'handed to Jämför versioner');
      await D.ensure(['bearbeta']);
      const compare = D.require('ui/bearbeta/model-compare').create({ shell: { log() {} } }, await datasets.get(ds.id), { preview: () => {}, conflict: handed.openModelCompare.conflict });
      try {
        await compare.ready;
        assert.equal(compare.state.error, '');
        assert.ok(compare.state.result && compare.state.result.counts.changed === 3, 'the three walls that differ between the refused one and the latest: ' + short(compare.state.result && compare.state.result.counts));
        assert.equal(compare.el.querySelectorAll('[data-compare-clashes] [data-compare-clash]').length, 2, 'and the two that clash');
      } finally { compare.destroy(); }
      const keyOf = (value) => c.details.find((x) => short(x.theirs).includes(value)).key;
      await settle(panel, { [keyOf('V11-A')]: 'ours', [keyOf('V13-A')]: 'theirs' });
      const latest = Number((await opencde.documentVersions(who.officer, [doc]))[0].version_index);
      assert.equal(latest, 3, 'one new version'); assert.equal(dela.pages.n, 0, 'straight in, without the server\'s page');
      const after = await textOf(who.officer, doc, latest);
      assert.ok(["'V11-B'", "'V13-A'", "'V14-B'"].every((x) => after.includes(x)) && !after.includes("'V11-A'") && !after.includes("'V13-B'"), 'each as chosen, and what did not clash');
      assert.equal(Number((await datasets.get(ds.id)).source.cde.versionIndex), 3, 'the model is that version now');
      assert.ok((await datasets.listVersions(ds.id)).some((v) => v.label === t('work.saved', { version: '2' })), 'the model before the choice is saved');
    } finally { if (dela) dela.close(); await datasets.remove(ds.id).catch(() => null); }
    return 'version 3';
  }, 420000);

  test('opencde tasks live: a model two people wrote their program in is merged, by the server and in the app, checked without the rules UR1 and UR2 broken, and published (G718)', async (assert) => {
    const text = sound(house({ walls: 4 }));
    /** The house with a wall changed in a program the file did not name before: the program, who used it and an owner history of the wall's own. */
    const worked = (tag, to, n, version, from = text) => {
      const app = new RegExp('IFCOWNERHISTORY\\((#\\d+),(#\\d+),').exec(from); const org = new RegExp(app[2] + '=\\s*IFCAPPLICATION\\((#\\d+),').exec(from); assert.ok(org, 'the program of the house');
      return tagged(from, tag, to).replace(new RegExp(`(IFCWALL\\('[^']{22}',)#\\d+(,[^;]*'${to}',)`), `$1#${n + 1}$2`)
        .replace(/ENDSEC;\s*END-ISO/, () => `#${n}=IFCAPPLICATION(${org[1]},'${version}','Provappen','provappen');\n#${n + 1}=IFCOWNERHISTORY(${app[1]},#${n},$,.NOCHANGE.,$,$,$,1700000000);\nENDSEC;\nEND-ISO`);
    };
    const programs = (x) => (x.match(/=\s*IFCAPPLICATION\([^;]*'provappen'\)/gi) || []).length;
    const rules = (r) => (r.issues || []).filter((i) => /IfcApplication\.UR\d/.test(String(i.message)) || /IfcApplication\.UR\d/.test(String(i.rule || '')));
    /** The version's text, after its check has nothing to say of the programs and it is published. */
    const published = async (doc, version, what) => {
      const after = await textOf(who.officer, doc, version); assert.equal(programs(after), 1, what + ': the program once');
      const report = await checked(who.officer, doc, version); assert.deepEqual(rules(report), [], what + ': ' + short(report, 900));
      await opencde.publish(who.officer, doc, version).catch((e) => { throw new Error(what + ': ' + said(e) + ' ' + short(report, 1200)); });
      assert.ok((await opencde.publication(who.officer, doc, version)).published_at, what + ': published'); return after;
    };
    const mine = worked('V11', 'V11-B', 95001, '1.1'); const latest = worked('V12', 'V12-A', 96001, '1.0');
    const start = async (title) => { const doc = String((await put('officer', title + ' ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1); await send('officer', doc, latest, 1, 'A i sitt program'); return doc; };
    // The server's own merge of a file on the old base.
    const first = await start('Program, servern'); const v = await send('inspection_manager', first, mine, 1, 'B i sitt program');
    assert.ok(Number(v.version_index) === 3 && v.merged, 'merged by the server: ' + short(v, 900));
    const byServer = await published(first, 3, 'the server\'s merge'); assert.ok(byServer.includes("'V11-B'") && byServer.includes("'V12-A'"), 'both changes');
    // The app's own, sent on the latest.
    const second = await start('Program, appen'); const bytes = (x) => new TextEncoder().encode(x);
    const got = await D.require('data/ifc-merge').merge(bytes(await textOf(who.officer, second, 1)), bytes(mine), bytes(await textOf(who.officer, second, 2)));
    assert.ok(got.ok, short(got.conflicts, 900)); await send('inspection_manager', second, new TextDecoder().decode(got.bytes), 2, 'Sammanfogad i appen');
    const byApp = await published(second, 3, 'the app\'s merge'); assert.ok(byApp.includes("'1.1','Provappen','provappen 1.1'"), 'both versions of the program'); assert.ok(byApp.includes("'V11-B'") && byApp.includes("'V12-A'"), 'both changes');
    return 'published';
  }, 600000);

  test('opencde tasks live: a model exported anew with ids of its own clashes with the latest, and in Dela the choices settle it (P-174)', async (assert) => {
    const text = house({ walls: 40 }); const name = 'inspection_manager';
    const doc = String((await put('officer', 'Omexport med krock ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    const ds = await fetched(name, doc); let dela = /** @type {any} */ (null);
    try {
      await send('officer', doc, tagged(tagged(text, 'V11', 'V11-A'), 'V13', 'V13-A'), 1, 'A ändrar två väggar');
      await work(ds.id, tagged(tagged(tagged(text, 'V11', 'V11-B'), 'V13', 'V13-B'), 'V14', 'V14-B').replace(/#(\d+)/g, (_m, n) => '#' + (Number(n) + 70000)));
      dela = await sharing(name, ds.id, undefined, true); const { panel } = dela;
      await panel.send({ asVersionOf: doc });
      const c = panel.state.conflict;
      assert.ok(c && c.details.length === 2 && c.details.every((x) => x.attribute === 'Tag'), 'aligned by the server, and only the two clash: ' + panel.state.error + ' ' + short(c, 1500));
      log('the keys of the aligned clash: ' + c.details.map((x) => x.key).join(', '));
      const keyOf = (value) => c.details.find((x) => short(x.theirs).includes(value)).key;
      await settle(panel, { [keyOf('V11-A')]: 'ours', [keyOf('V13-A')]: 'theirs' });
      assert.ok(dela.pages.n > 1, 'through the server\'s page');
      const after = await textOf(who.officer, doc, 3);
      assert.ok(["'V11-B'", "'V13-A'", "'V14-B'"].every((x) => after.includes(x)) && !after.includes("'V11-A'") && !after.includes("'V13-B'"), 'each as chosen, and what did not clash');
      assert.equal((after.match(/=\s*IFCWALL\(/g) || []).length, (text.match(/=IFCWALL\(/g) || []).length, 'no wall twice');
    } finally { if (dela) dela.close(); await datasets.remove(ds.id).catch(() => null); }
    return 'version 3';
  }, 420000);

  test('opencde tasks live: a wall that one client wrote anew and another changed is told with what would share its GlobalId, and keeping the change leaves one wall (P-174)', async (assert) => {
    const text = house({ walls: 40 }); const name = 'inspection_manager';
    const doc = String((await put('officer', 'Omskriven vägg ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    const ds = await fetched(name, doc); let dela = /** @type {any} */ (null);
    try {
      const a = await send('officer', doc, anew(text, 'V12'), 1, 'A skriver om V12');
      log(`written anew: version ${a.version_index}, renumbered ${short(a.renumbered)}, at #90001 in the version: ${/^#90001=IFCWALL/m.test(await textOf(who.officer, doc, 2))}`);
      await work(ds.id, tagged(text, 'V12', 'V12-C'));
      dela = await sharing(name, ds.id); const { panel } = dela;
      await panel.send({ asVersionOf: doc });
      const c = panel.state.conflict;
      assert.ok(c && c.details.length === 1, 'one conflict: ' + panel.state.error + short(c, 1500));
      const row = c.details[0]; const guid = (new RegExp("IFCWALL\\('([^']{22})'[^;]*'V12',").exec(text) || [])[1];
      log('the row: ' + short(row, 1200));
      assert.ok(row.op === 'delete' && row.reason === 'entity_deleted_and_modified' && Array.isArray(row.duplicate_if_kept) && row.duplicate_if_kept.length === 1, short(row, 1200));
      assert.equal(row.duplicate_if_kept[0].guid, guid);
      const words = panel.el.querySelector('[data-cde-conflicts]').textContent;
      assert.ok(words.includes(t('cde.merge.duplicate.kept', { guid, ids: '#' + row.duplicate_if_kept[0].step_id, who: t('cde.merge.side.theirs', { latest: '2' }) })), 'said in Dela: ' + words.slice(0, 900));
      await settle(panel, { [row.key]: 'ours' });
      const after = await textOf(who.officer, doc, 3);
      assert.ok(after.includes("'V12-C'") && after.split(guid).length === 2, 'the changed wall, once');
      assert.equal((after.match(/=\s*IFCWALL\(/g) || []).length, (text.match(/=IFCWALL\(/g) || []).length);
    } finally { if (dela) dela.close(); await datasets.remove(ds.id).catch(() => null); }
    return 'one wall';
  }, 420000);

  test('opencde tasks live: a file in Windows-1252 on an old base is merged, and its version tells the encoding and the strings written again (P-174)', async (assert) => {
    const text = house({ walls: 40 });
    const doc = String((await put('officer', 'Teckenkodning ' + RUN, ifcFile(text))).container.document_id);
    await checked(who.officer, doc, 1);
    await send('officer', doc, tagged(text, 'V11', 'V11-A'), 1, 'A ändrar V11');
    const was = step("'Vägg 1.3'"); if (!text.includes(was)) throw new Error('no wall named Vägg 1.3');
    const raw = Uint8Array.from(tagged(text, 'V12', 'V12-B').replace(was, "'Vägg 1.3 söder'"), (ch) => ch.charCodeAt(0));
    const b = await send('inspection_manager', doc, /** @type {any} */ (raw), 1, 'B från ett annat program');
    const meta = await opencde.versionMetadata(who.officer, doc, Number(b.version_index));
    log('Windows-1252: ' + short({ version: b.version_index, sent: b.sent, merged: b.merged, reading: b.reading }) + ' ' + short(meta.filter((x) => /^ifc_merge/.test(x.name)), 1200));
    assert.ok(b.merged && b.merged.withVersion === 2, 'merged: ' + short(b, 900));
    assert.ok(b.reading && b.reading.reencoded >= 1 && b.reading.lost === 0 && b.reading.sides.some((x) => x.side === 'ours' && x.encoding === 'windows-1252' && !x.certain), 'read as a guess, nothing lost: ' + short(b.reading));
    assert.ok(meta.some((x) => x.name === 'ifc_merge_reencoded'), short(meta.map((x) => x.name)));
    const after = await textOf(who.officer, doc, Number(b.version_index));
    assert.ok(after.includes(step("'Vägg 1.3 söder'")) && after.includes("'V11-A'") && after.includes("'V12-B'"), 'the letters as STEP writes them');
    return 'reencoded ' + b.reading.reencoded;
  }, 420000);

  test('opencde tasks live: a project that is there gets the Swedish template from its manager, and a permit document the status BL (P-170)', async (assert) => {
    const made = await opencde.api(who.admin, '/admin/api/projects', { method: 'POST', json: { name: 'Dataspatium bygglov ' + RUN } });
    const pid = String(made.project_id || made.id); const { officer, inspection_manager: editor } = who;
    for (const [n, role] of [['officer', 'manager'], ['inspection_manager', 'editor']]) await opencde.api(who.admin, `/admin/api/projects/${enc(pid)}/members/${enc(shared.users[n])}`, { method: 'PUT', json: { role } });
    const before = await opencde.containerTemplate(officer, pid);
    assert.ok(before.data.presets.includes('sv-exempel') && !before.data.status_codes.some((x) => x.code === 'BL'), 'the server\'s own to begin with: ' + short(before.data.status_codes));
    const doc = String((await put('inspection_manager', 'Situationsplan ' + RUN, new File(['rum,yta\nA,12\n'], 'plan.csv', { type: 'text/csv' }), pid, { container_type: before.data.container_types[0] })).container.document_id);
    assert.equal((await refused(opencde.setContainerTemplate(editor, pid, 'sv-exempel', before.etag))).status, 403, 'only a manager');
    await opencde.setContainerTemplate(officer, pid, 'sv-exempel', before.etag);
    assert.equal((await refused(opencde.setContainerTemplate(officer, pid, 'neutral', before.etag))).status, 412, 'not over a newer one');
    const kept = await opencde.container(editor, pid, doc); assert.equal(kept.data.container_type, before.data.container_types[0], 'the container keeps its type');
    await opencde.updateContainer(editor, pid, doc, { title: 'Situationsplan, ny' }, kept.etag);
    const moved = await opencde.transitionContainer(editor, pid, doc, 'shared', { status: 'BL' });
    assert.equal(moved.data.revision.status, 'BL', short(moved.data));
    return 'BL';
  }, 120000);

  /** A model of the size of a real project's: 10,000 walls, each with a set of 24 long notes of its own; about 80 MB. */
  function bigHouse() {
    const text = house({ walls: 5000, name: 'mycket-stort.ifc' });
    const owner = (/^#(\d+)=IFCOWNERHISTORY/m.exec(text) || [])[1];
    const note = step('Kontrolleras mot handlingen innan den godkänns, och mot leverantörens anvisning. ').repeat(2);
    const out = []; let id = 1000000; let n = 0;
    for (const m of text.matchAll(/^#(\d+)=IFCWALL\(/gm)) {
      const no = String(++n).padStart(6, '0'); const props = [];
      for (let i = 1; i <= 24; i++) { props.push('#' + (++id)); out.push(`#${id}=IFCPROPERTYSINGLEVALUE('Notering ${i}',$,IFCTEXT('${note}${n}.${i}'),$);`); }
      const pset = ++id; const rel = ++id;
      out.push(`#${pset}=IFCPROPERTYSET('0DataspatiumBigP${no}',#${owner},'Noteringar',$,(${props.join(',')}));`, `#${rel}=IFCRELDEFINESBYPROPERTIES('0DataspatiumBigR${no}',#${owner},$,$,(#${m[1]}),#${pset});`);
    }
    return text.replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, () => out.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n');
  }

  test('opencde tasks live: a model of about 80 MB goes up in parts, is changed by two clients with patches that are merged, and is opened in the app (P-507)', async (assert) => {
    const text = bigHouse(); const mb = text.length / 1e6; const took = []; let from = performance.now();
    const lap = (what) => { const now = performance.now(); took.push(`${what} ${((now - from) / 1000).toFixed(1)} s`); log(`${mb.toFixed(1)} MB: ${took[took.length - 1]}`); from = now; };
    assert.ok(mb > 60 && mb < 110, mb.toFixed(1) + ' MB');
    const doc = String((await put('inspection_manager', 'Mycket stort hus ' + RUN, ifcFile(text, 'mycket-stort.ifc'))).container.document_id); lap('sent');
    const report = await checked(who.officer, doc, 1, undefined, 900000); lap('checked');
    log('its check: ' + short(report, 300));
    const a = await send('officer', doc, tagged(text, 'V11', 'V11-A'), 1, 'A ändrar en vägg'); lap('A\'s version');
    assert.ok(a.sent && a.sent.form === 'patch' && a.sent.bytes < 5000, 'one line, not 80 MB: ' + short(a.sent));
    const b = await send('inspection_manager', doc, tagged(text, 'V12', 'V12-B'), 1, 'B ändrar en annan'); lap('B\'s version, merged');
    assert.ok(Number(b.version_index) === 3 && b.merged && b.merged.withVersion === 2, short(b, 700));
    const ds = await fetched('developer', doc); lap('fetched and opened');
    try {
      const engine = (await datasets.ensureOpen(ds.id)).engine;
      const got = await engine.exec("select count(*), count(guid) from data where typ = 'IfcWall'");
      assert.deepEqual(got[0].values[0].map(Number), [10000, 10000], 'every wall in the app\'s table');
      assert.equal(Number(ds.source.cde.versionIndex), 3);
    } finally { await datasets.remove(ds.id).catch(() => null); }
    return took.join(', ');
  }, 1800000);

  test('opencde tasks live: provisions for void are sent to the project, answered there by another person, and the answers fetched (P-1702)', async (assert) => {
    // The project has the server's ready statuses of a Swedish review, one word for each answer and none that says open.
    const p = await opencde.api(who.admin, '/admin/api/projects', { method: 'POST', json: { name: 'Dataspatium hål ' + RUN, extensions: { topic_status: ['Ny kommentar', 'Ska åtgärdas', 'Ny granskning', 'Har åtgärdats', 'Avvisad', 'Godkänd'] } } });
    const pid = String(p.project_id || p.id);
    for (const [n, role] of [['officer', 'manager'], ['developer', 'contributor']]) await opencde.api(who.admin, `/admin/api/projects/${enc(pid)}/members/${enc(shared.users[n])}`, { method: 'PUT', json: { role } });
    const voids = await D.ensure(['kontrollera', 'analysera', 'share'], () => D.require('analysis/void-provisions'));
    const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/void-house').make({}).text], 'hallen.ifc'), { format: 'model' }, null, 'Hallen ' + RUN);
    try {
      const { provisions } = await voids.run(ds.id); assert.equal(provisions.length, 2);
      const ext = await opencde.extensions(who.developer, pid); assert.ok(ext.topic_status.includes('Godkänd'), short(ext));
      const options = { type: 'Request', status: ext.topic_status[0], ext };
      const send = async (list) => voids.send(opencde, who.developer, pid, await Promise.all(list.map((x) => voids.issueOf(x, { t }))), options);
      const fetchedNow = async (list) => (await voids.answersAt(opencde, who.developer, pid, list)).map((x) => [x.p.namn, x.kind, x.note]);
      assert.deepEqual(await send(provisions), { sent: 2, updated: 0, same: 0 });
      assert.deepEqual(await send(provisions), { sent: 0, updated: 0, same: 2 }, 'the server gives the words back as they were sent, so nothing is said twice');
      assert.deepEqual(await fetchedNow(provisions), [], 'nobody has answered');
      const [first] = provisions; const found = (await opencde.topics(who.officer, pid)).filter((x) => String(x.description || '').includes(first.guid)); assert.equal(found.length, 1, short(found));
      const topicNow = () => opencde.oneTopic(who.officer, pid, found[0].guid); assert.equal((await topicNow()).topic_status, 'Ny kommentar');
      /** The other person's answer: a status and a reason, as in the server's own page. */
      const reply = async (status, words) => {
        const { guid, server_assigned_id, creation_author, creation_date, modified_author, modified_date, authorization, ...body } = await topicNow();
        await opencde.updateTopic(who.officer, pid, guid, Object.assign(body, { topic_status: status })); await opencde.createComment(who.officer, pid, guid, { comment: words });
      };
      await reply('Godkänd', 'Täta efteråt'); assert.deepEqual(await fetchedNow(provisions), [[first.namn, 'approved', 'Täta efteråt']]);
      const [told] = await voids.answersAt(opencde, who.developer, pid, provisions); assert.equal(told.who, (await topicNow()).modified_author, 'the server says who answered'); assert.ok(told.who);
      // Moved in the model since: the old answer is not fetched again, and the project is asked anew.
      const at = first.found.opening.centre; const moved = Object.assign({}, first, { answer: { kind: '', status: t('voidprov.status.asked'), date: new Date().toISOString().slice(0, 10), note: t('voidprov.moved') }, found: Object.assign({}, first.found, { opening: Object.assign({}, first.found.opening, { centre: [at[0] + 0.5, at[1], at[2]] }) }) });
      assert.deepEqual(await fetchedNow([moved]), [], 'the answer was of the hole before');
      assert.deepEqual(await send([moved]), { sent: 0, updated: 1, same: 0 }); assert.equal((await topicNow()).topic_status, 'Ny granskning'); assert.deepEqual(await fetchedNow([moved]), [], 'asked anew');
      await reply('Avvisad', 'För nära upplaget'); assert.deepEqual(await fetchedNow([moved]), [[first.namn, 'refused', 'För nära upplaget']]);
      return 'sent, approved, moved and refused';
    } finally { await datasets.remove(ds.id).catch(() => null); }
  }, 180000);

  test('opencde tasks live: a model not tried against the project\'s IDS is not called passed, and as it is published the app waits for that check and goes on by itself (P-2364, P-2476)', async (assert) => {
    const ctx = await appCtx(); const made = []; let pin = ''; let card = /** @type {any} */ (null); const seen = /** @type {string[]} */ ([]);
    const p = await opencde.api(who.admin, '/admin/api/projects', { method: 'POST', json: { name: 'Dataspatium krav ' + RUN } }); const pid = String(p.project_id || p.id);
    for (const [n, role] of Object.entries({ officer: 'manager', inspection_manager: 'editor' })) await opencde.api(who.admin, `/admin/api/projects/${enc(pid)}/members/${enc(shared.users[n])}`, { method: 'PUT', json: { role } });
    const watch = new MutationObserver(() => { const el = document.querySelector('[data-server-check]'); const text = el ? el.textContent : ''; if (text && !seen.includes(text)) seen.push(text); });
    try {
      await put('officer', 'Krav ' + RUN, new File([wantsTag('V[0-9]+')], 'krav.ids', { type: 'application/xml' }), pid);
      const title = 'Prövas ' + RUN; const doc = String((await put('inspection_manager', title, ifcFile(sound(house())), pid)).container.document_id);
      const report = await checked(who.officer, doc, 1); const validation = D.require('data/ifc-validation'); const ids = validation.checksOf(report).find((c) => c.name === 'ids');
      assert.ok(ids && ids.untried && validation.idsUntried(report) === 1, 'the report says that the IDS file was not tried: ' + short(report.checks, 1500));
      const untold = validation.fromMetadata(await opencde.versionMetadata(who.officer, doc, 1)); assert.deepEqual([untold.status, untold.notRun], ['passed', ['ids']], 'the version says itself what was not tried (P-2518)');
      const ds = await fetched('officer', doc, pid); made.push(ds.id); await waitFor(() => ctx.store.get().datasets.some((d) => d.id === ds.id), 10000, 'the model in the app');
      card = D.require('ui/kinds/insight-cards').validationCard(ctx, await datasets.get(ds.id)); document.body.appendChild(card);
      const line = async () => { const b = /** @type {any} */ (await waitFor(() => card.querySelector('[data-validation-fetch]'), 10000, 'the button')); (b.querySelector('button') || b).click(); return waitFor(() => (card.querySelector('[data-validation-status]') || { getAttribute: () => '' }).getAttribute('data-validation-status') && !card.querySelector('[data-validation-fetch][loading]') && card, 20000, 'the server\'s check: ' + card.textContent.slice(0, 400)); };
      await line(); const words = await waitFor(() => card.querySelector('[data-validation-ids-untried]'), 10000, 'said on the card: ' + card.textContent.slice(0, 600)); assert.equal(words.textContent, t('validation.ids.untried', { n: 1 }));
      const quality = D.require('docgen/model-quality'); const kept = (await validation.results(ds.id)).server; if (quality.outcome) assert.ok(quality.outcome('server', kept).state !== 'ok', 'and no clean bill in the report: ' + short(quality.outcome('server', kept)));
      // Published from the row's menu: the server starts the check, answers 409, and the app asks again when it is done.
      pin = (await places.pinServer(who.officer)).id; const writer = D.require('ui/datasets/server-send').create(ctx); const row = { id: `s:${pin}|p|${pid}|d|${doc}`, label: title, data: { container: true } };
      const chosen = (body) => { const s = /** @type {any} */ (body.querySelector('[data-server-status]')); const o = s && s.options.find((x) => x.value); if (o && !s.value) s.value = o.value; };
      const sharing1 = writer.move(row, 'shared'); await answer('move', t('cde.container.move.go.shared'), chosen); await within(sharing1, 60000, 'shared');
      watch.observe(document.body, { childList: true, subtree: true, characterData: true });
      const publishing = writer.move(row, 'published'); await answer('move', t('cde.container.move.go.published'), chosen); await within(publishing, 180000, 'published');
      assert.equal((await opencde.container(who.officer, pid, doc)).data.revision.state, 'published', 'published; waited: ' + short(seen) + '; toasts: ' + Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join(' | ').slice(0, 600));
      assert.ok(seen.some((x) => x.includes(t('cde.check.waiting.ids', { name: title }))), 'told what it waits for: ' + short(seen)); assert.ok(!document.querySelector('[data-server-check]'), 'and no longer when it is done');
      const after = validation.checksOf(await opencde.validationReport(who.officer, doc, 1)).find((c) => c.name === 'ids'); const sum = validation.specsSummary(after); assert.ok(!after.untried && sum.total === 1 && sum.passed === 1, 'tried now: ' + short(after, 900)); assert.ok(!validation.fromMetadata(await opencde.versionMetadata(who.officer, doc, 1)).notRun, 'nothing left out');
      await line(); await waitFor(() => !card.querySelector('[data-validation-ids-untried]'), 10000, 'the card says so no more');
      // A model that does not meet it: refused, with the check that failed named.
      const bad = String((await put('officer', 'Underkänd ' + RUN, ifcFile(sound(tagged(house(), 'V11', 'fel'))), pid)).container.document_id); await checked(who.officer, bad, 1);
      const no = await refused(opencde.whenReady(() => opencde.publish(who.officer, bad, 1), { only: (/** @type {any} */ e) => e.reason === 'checking' }));
      assert.ok(no.status === 409 && no.reason === 'issues' && D.require('ui/datasets/server-check').why(no).includes(t('cde.check.of.ids')), 'refused by the requirements: ' + said(no) + ' ' + short(no.checks));
      return 'waited and published';
    } finally {
      watch.disconnect(); if (card) card.remove(); for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      for (const id of made) await datasets.remove(id).catch(() => null); if (pin) await places.forget(pin).catch(() => null);
    }
  }, 480000);

  test('opencde tasks live: a proposal that meets another change of the same wall is refused with the wall\'s name and both values (P-2476)', async (assert) => {
    const pid = shared.project; const text = house(); const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'[^;]*'V11',/.exec(text) || [])[1];
    const doc = String((await put('inspection_manager', 'Förslag krockar ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1);
    const changeSet = { base: { document_id: doc, version_index: 1 }, provenance: { user: 'Dataspatium', ai_model: null, tool_call: null, created_at: new Date().toISOString() }, changes: [{ guid, attribute: 'Tag', op: 'set', old: 'V11', new: 'V11-F' }] };
    const p = await opencde.proposeChanges(who.inspection_manager, pid, { title: 'Ny märkning ' + RUN, changeSet, changesetId: crypto.randomUUID() });
    const trial = await opencde.proposalTrial(who.officer, p.proposalUrl, { pollMs: 1000 }); assert.equal(trial.state, 'clean', short(trial, 900));
    const ds = await fetched('officer', doc); let card = /** @type {any} */ (null);
    try {
      await send('inspector', doc, tagged(text, 'V11', 'V11-M'), 1, 'Märker om V11');
      card = D.require('ui/bearbeta/proposals-card').create(quietCtx(), await datasets.get(ds.id)); document.body.appendChild(card.el); await card.ready; await card.fetch();
      const row = card.state.rows.find((r) => String(r.topic_guid) === String(p.topic.guid)); assert.ok(row, short(card.state.rows, 900));
      const version = await card.approve(row, { confirmed: true }); assert.equal(version, null, 'nothing approved'); assert.equal(card.state.error, t('proposals.err.conflict.named'));
      const el = card.el.querySelector('[data-proposal-clash]'); const words = el ? el.textContent : ''; log('the clash of the proposal: ' + words.slice(0, 600));
      const name = String((/IFCWALL\('[^']{22}',[^,]*,'([^']*)'[^;]*'V11',/.exec(text) || [])[1] || ''); assert.ok(el && el.getAttribute('data-proposal-clash') === '1' && words.includes('V11-M') && words.includes('V11-F') && !words.includes(guid), 'the wall and both values: ' + words.slice(0, 900));
      assert.ok(!name || words.includes(name.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_m, x) => x.match(/.{4}/g).map((c) => String.fromCharCode(parseInt(c, 16))).join(''))), 'the wall by its name ' + name + ': ' + words.slice(0, 600));
      return 'one wall named';
    } finally { if (card) { if (card.destroy) card.destroy(); card.el.remove(); } await datasets.remove(ds.id).catch(() => null); }
  }, 300000);

  test('opencde tasks live: two documents with files of one name are told apart by their titles, and the palette\'s commands reach the server\'s documents and requirements (P-2476)', async (assert) => {
    const p = await opencde.api(who.admin, '/admin/api/projects', { method: 'POST', json: { name: 'Dataspatium titlar ' + RUN } }); const pid = String(p.project_id || p.id); const ctx = await appCtx();
    await opencde.api(who.admin, `/admin/api/projects/${enc(pid)}/members/${enc(shared.users.officer)}`, { method: 'PUT', json: { role: 'manager' } });
    const titles = ['Rumslista hus A', 'Rumslista hus B']; const docs = []; for (const x of titles) docs.push(String((await put('officer', x, new File(['rum,yta\nA,12\n'], 'rum.csv', { type: 'text/csv' }), pid)).container.document_id));
    const view = D.require('ui/api/opencde-view').create({ connector: who.officer, ctx, log() {}, onDataset() {}, onConnector() {} }); document.body.appendChild(view.el);
    const box = /** @type {HTMLElement} */ (view.el); view.start();
    try {
      const sel = /** @type {any} */ (await waitFor(() => Array.from(box.querySelectorAll('dm-select')).find((x) => (/** @type {any} */ (x).options || []).some((o) => o.value === pid)), 30000, 'the projects: ' + box.textContent.slice(0, 500)));
      sel.value = pid; sel.dispatchEvent(new Event('change', { bubbles: true }));
      const files = await waitFor(async () => { const l = box.querySelectorAll('[data-opencde-file="rum.csv"]'); if (l.length === 2) return l; const b = Array.from(box.querySelectorAll('dm-button')).find((x) => x.textContent.trim() === t('opencde.files.show')); if (b && !b.hasAttribute('loading')) /** @type {any} */ (b.querySelector('button')).click(); await new Promise((r) => setTimeout(r, 1000)); return null; }, 40000, 'the two files: ' + box.textContent.slice(0, 700));
      const shown = Array.from(files).map((x) => x.textContent); assert.ok(titles.every((x) => shown.some((s) => s.includes(x) && s.includes('rum.csv'))), short(shown));
    } finally { if (view.destroy) view.destroy(); box.remove(); }
    // The palette: each command with the words a person writes, run as from there.
    const { commands } = await D.ensure(['cde'], () => ({ commands: D.require('ui/datasets/server-commands') })); const list = await commands.list(ctx); assert.deepEqual(['server-container', 'server-requirements'].filter((id) => !list.some((c) => c.id === id && !c.off && c.label)), [], short(list.map((c) => [c.id, c.off])));
    const choose = async (/** @type {any} */ body, /** @type {string} */ attr, /** @type {string} */ value) => { const el = await waitFor(() => { const x = /** @type {any} */ (body().querySelector(`[${attr}]`)); return x && (x.options || []).some((o) => o.value === value) ? x : null; }, 30000, attr + ': ' + body().textContent.slice(0, 400)); if (el.value !== value) { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); } };
    const dialog = () => /** @type {any} */ (document.querySelector('dialog[open] [data-server-dialog="pick"]'));
    try {
      for (const id of ['server-container', 'server-requirements']) {
        const going = list.find((c) => c.id === id).run(); await waitFor(dialog, 15000, 'the dialog of ' + id);
        if (dialog().querySelector('[data-server-pick-server]')) await choose(dialog, 'data-server-pick-server', who.officer.id);
        await choose(dialog, 'data-server-pick-project', pid);
        if (id === 'server-requirements') { await waitFor(() => dialog().textContent.includes(t('places.server.requirements.none')) || dialog().querySelector('[data-server-pick-requirements]'), 30000, 'the requirements: ' + dialog().textContent.slice(0, 400)); /** @type {any} */ (dialog().closest('dialog')).close(); await within(going, 10000, id); continue; }
        const hit = await waitFor(() => dialog().querySelector(`[data-server-pick-doc="${docs[1]}"]`), 30000, 'the document: ' + dialog().textContent.slice(0, 500)); assert.ok(hit.textContent.includes(titles[1]), hit.textContent);
        /** @type {any} */ (hit.querySelector('button')).click(); const menu = await waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((x) => x.textContent.includes(t('cde.container.share'))), 30000, 'what can be done with it');
        assert.ok(menu.textContent.includes(titles[1]), menu.textContent.slice(0, 300)); /** @type {any} */ (menu).close(); await within(Promise.resolve(going).catch(() => null), 20000, id);
      }
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); }
    return 'titles and commands';
  }, 300000);

  test('opencde tasks live: a version\'s geometry and a wall\'s properties come from a server without a graph, which says how long to wait and the app reads it (P-2305)', async (assert) => {
    assert.ok(await opencde.canGeometry(who.officer), 'geometry is offered'); const text = house({ walls: 400 }); const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1];
    const doc = String((await put('inspection_manager', 'Form ' + RUN, ifcFile(text, 'form.ifc'))).container.document_id);
    const waits = /** @type {any[]} */ ([]); const asking = (/** @type {() => Promise<any>} */ go) => opencde.whenReady(go, { mostSeconds: 240, onAgain: (/** @type {any} */ err) => { waits.push([err.reason, err.retryAfter]); } });
    const glb = await asking(() => opencde.ifcGeometry(who.officer, doc, 1, { lod: 'full' })); assert.equal(new TextDecoder().decode(new Uint8Array(glb, 0, 4)), 'glTF');
    const wall = await asking(() => opencde.ifcQuery(who.officer, doc, 1, 'entity', { global_id: guid })); assert.ok(/IfcWall/.test(short(wall, 2000)), short(wall, 900));
    log('waited for: ' + short(waits)); assert.ok(waits.length && waits.every((w) => w[0] === 'not_ready' && w[1] > 0), 'each refusal says how long, and a page on another origin reads it: ' + short(waits));
    const offered = await opencde.ifcQueriesOffered(who.officer, doc, 1); assert.deepEqual(offered.filter((x) => !FILE_ONLY.includes(x)), [], 'and nothing of the graph\'s');
    // Without a graph the names come with the geometry itself: the wall's, and the storey's with its level (P-2306).
    const nodes = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true)))).nodes; const one = nodes.find((x) => x.name === guid); log('a wall in the geometry: ' + short(one && one.extras));
    assert.ok(one && one.extras.name && String(one.extras.class).toLowerCase() === 'ifcwall' && one.extras.step > 0, short(one)); const level = nodes.find((x) => x.name === one.extras.storey); assert.ok(level && level.extras.name && Number.isFinite(level.extras.elevation), short(level && level.extras));
    // As the inspector of a model that stays on the server reads one element (P-2286): its attributes and its properties.
    const read = await D.require('data/model-server').readElement({ connectorId: who.officer.id, documentId: doc, versionIndex: 1 }, guid); assert.ok(read.attributes.some((a) => a.name === 'Name' && a.value === one.extras.name) && Array.isArray(read.properties), short(read, 900));
    const none = await refused(opencde.ifcGeometry(who.officer, doc, 99, {})); assert.equal(none.status, 404, said(none)); return `${glb.byteLength} bytes, ${read.properties.length} properties`;
  }, 360000);

  test('opencde tasks live: an element\'s history is read in one answer: added, changed, removed and brought back (P-2370)', async (assert) => {
    const text = house(); const owner = (/#(\d+)=\s*IFCOWNERHISTORY/.exec(text) || [])[1]; assert.ok(owner, 'the owner history'); const guid = '0EtappProv000000000001';
    const withGroup = (/** @type {string} */ name) => text.replace(/ENDSEC;\s*END-ISO/, () => `#91001=IFCGROUP('${guid}',#${owner},'${name}',$,$);\nENDSEC;\nEND-ISO`);
    const doc = String((await put('officer', 'Historik ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1);
    await send('officer', doc, withGroup('Etapp ett'), 1, 'Etappen läggs till'); await send('inspection_manager', doc, withGroup('Etapp 1'), 2, 'Byter namn'); await send('officer', doc, text, 3, 'Tar bort etappen'); await send('inspection_manager', doc, withGroup('Etapp 1'), 4, 'Etappen är tillbaka');
    const got = await waitFor(async () => { const h = await opencde.elementHistory(who.officer, doc, guid); return h && !h.waiting.length && h.steps.length >= 4 ? h : null; }, 180000, 'the history');
    assert.deepEqual(got.steps.map((x) => [x.versionIndex, x.change]), [[2, 'added'], [3, 'changed'], [4, 'removed'], [5, 'returned']], short(got, 1500));
    const whole = await D.require('data/element-history').readWhole(opencde, who.officer, doc, [guid]); log('the history as the inspector has it: ' + short(whole, 1500));
    assert.deepEqual(whole.rows.map((r) => [r.version, r.kind]), [[5, 'returned'], [4, 'removed'], [3, 'changed'], [2, 'added']]);
    const named = whole.rows[2].fields.find((f) => f.name === 'Name' || /namn|name/i.test(f.name)); assert.ok(named && named.here === 'Etapp 1' && named.there === 'Etapp ett', 'the name before and after: ' + short(whole.rows[2]));
    assert.ok(/inspection_manager/.test(whole.rows[2].author) && whole.rows[2].ts, short(whole.rows[2])); return '4 steps';
  }, 300000);

  test('opencde tasks live: two programs of one name and version with identifiers of their own are one after a merge (P-2339)', async (assert) => {
    const text = sound(house({ walls: 4 })); const history = new RegExp('IFCOWNERHISTORY\\((#\\d+),(#\\d+),').exec(text); const org = new RegExp(history[2] + '=\\s*IFCAPPLICATION\\((#\\d+),').exec(text);
    const worked = (/** @type {string} */ tag, /** @type {string} */ to, /** @type {number} */ n, /** @type {string} */ identifier) => tagged(text, tag, to).replace(new RegExp(`(IFCWALL\\('[^']{22}',)#\\d+(,[^;]*'${to}',)`), `$1#${n + 1}$2`)
      .replace(/ENDSEC;\s*END-ISO/, () => `#${n}=IFCAPPLICATION(${org[1]},'1.0','Provappen','${identifier}');\n#${n + 1}=IFCOWNERHISTORY(${history[1]},#${n},$,.NOCHANGE.,$,$,$,1700000000);\nENDSEC;\nEND-ISO`);
    const mine = worked('V11', 'V11-B', 95001, 'provappen-b'); const latest = worked('V12', 'V12-A', 96001, 'provappen-a'); const programs = (/** @type {string} */ x) => (x.match(/=\s*IFCAPPLICATION\([^;]*'Provappen'/gi) || []).length;
    const doc = String((await put('officer', 'Ett program, två namn ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1); await send('officer', doc, latest, 1, 'A i sitt program');
    const bytes = (/** @type {string} */ x) => new TextEncoder().encode(x); const own = await D.require('data/ifc-merge').merge(bytes(await textOf(who.officer, doc, 1)), bytes(mine), bytes(await textOf(who.officer, doc, 2))); assert.ok(own.ok && programs(new TextDecoder().decode(own.bytes)) === 1, 'the app\'s merge: ' + short(own.conflicts, 600));
    const v = await send('inspection_manager', doc, mine, 1, 'B i sitt program'); assert.ok(v.merged && Number(v.version_index) === 3, short(v, 900));
    const after = await textOf(who.officer, doc, 3); assert.equal(programs(after), 1, 'the program once: ' + (after.match(/IFCAPPLICATION\([^;]*/gi) || []).join(' | ')); assert.ok(after.includes("'V11-B'") && after.includes("'V12-A'"), 'both changes');
    const report = await checked(who.officer, doc, 3); assert.deepEqual((report.issues || []).filter((i) => /IfcApplication\.UR/.test(String(i.message) + String(i.rule || ''))), [], short(report, 900)); return 'one program';
  }, 300000);

  nameTest('opencde tasks live: a change proposal with names of persons: the names stay, the organisation goes, and the approved version comes back with what is said about them (P-1923)', async (assert) => {
    const { bridge } = D.require('data/python-bridge'); await bridge.start(); await waitFor(() => bridge.state !== 'busy', 600000, 'Python');
    const pid = shared.project; const text = house({ persons: true }); const swap = (from, to, of) => { if (of.split(from).length !== 2) throw new Error('not once in the model: ' + from); return of.replace(from, () => to); };
    const doc = String((await put('inspection_manager', 'Personnamn ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1);
    // What goes over the net, whoever sends it: the names must be in none of it.
    const http = D.require('api/http'); const realRequest = http.request; const sent = /** @type {string[]} */ ([]);
    http.request = (/** @type {any} */ req) => { const b = req.body; sent.push(`${req.method || 'GET'} ${req.url} ${b === undefined || b === null ? '' : typeof b === 'string' ? b : b instanceof Uint8Array ? new TextDecoder().decode(b) : String(b)}`); return realRequest(req); };
    let dela = /** @type {any} */ (null); let panel = /** @type {any} */ (null); let ds = /** @type {any} */ (null); let theirs = /** @type {any} */ (null);
    const role = (/** @type {string} */ name) => opencde.api(who.admin, `/admin/api/projects/${enc(pid)}/members/${enc(shared.users.inspection_manager)}`, { method: 'PUT', json: { role: name } });
    try {
      ds = await fetched('officer', doc);
      // A program of the person's own saves the model with another name for a person, for an organisation and for a wall.
      const work = [["IFCPERSON($,'Berg','Bo'", "IFCPERSON($,'Provhemlig','Bo'"], ["IFCORGANIZATION($,'Arkitektkontoret Test AB'", "IFCORGANIZATION($,'Provkontoret AB'"], ["'V11',.SOLIDWALL.", "'V11-N',.SOLIDWALL."]].reduce((s, [a, b]) => swap(a, b, s), new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes));
      await new Promise((r) => setTimeout(r, 20)); await D.require('data/ifc-edit').adopt(ds.id, new TextEncoder().encode(work), { app: 'bonsai', saves: 1 });
      dela = await sharing('officer', ds.id); dela.panel.state.takesChanges = await opencde.takesChanges(who.officer); dela.panel.render(); await waitFor(() => dela.panel.state.stepsFor === ds.id, 10000, 'the steps');
      const going = dela.panel.propose(); const dlg = await waitFor(() => document.querySelector('dialog[open] [data-ai-propose-title]') && document.querySelector('dialog[open]'), 180000, 'the words of the proposal: ' + dela.panel.state.error + dela.panel.state.proposalNote);
      assert.ok(dlg.textContent.includes(t('cde.propose.persons')), 'said before anything goes: ' + dlg.textContent.slice(0, 900));
      /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button')).click(); await within(going, 120000, 'the proposal');
      const s = dela.panel.state; assert.equal(s.error, '', 'proposed'); assert.ok(s.proposed && s.proposed.kind !== 'file', 'as a change set: ' + short(s.proposal, 1500));
      log('sent: ' + short(s.proposed.changeSet.changes, 1500));
      assert.ok(short(s.proposed.changeSet, 20000).includes('Provkontoret AB') && short(s.proposed.changeSet, 20000).includes('V11-N'), 'the organisation and the wall go');
      const trial = await waitFor(() => (s.proposed.trial && !['queued', 'running'].includes(s.proposed.trial.state) ? s.proposed.trial : null), 180000, 'the trial'); assert.equal(trial.state, 'clean', short(trial, 1500));
      // As in every new project another person must approve (P-3236): said in the button's place, also that there is no other, and nothing is asked in vain.
      const own = (/** @type {string} */ end) => t('ai.change.approve.server.own' + end); const told = () => (dela.panel.el.querySelector('[data-ai-approve-who]') || {}).textContent;
      await waitFor(() => told(), 30000, 'who may approve'); assert.equal(told(), own('.none')); assert.ok(!dela.panel.el.querySelector('[data-ai-approve-server]'), 'no button');
      const before = sent.length; await dela.panel.approveOnServer({ confirmed: true }); assert.deepEqual([sent.length, s.error, s.proposed.approved], [before, '', null]);
      const no = await refused(opencde.approveProposal(who.officer, s.proposed.approveUrl, s.proposed.trial.id)); assert.deepEqual([no.status, no.code], [403, 'own_proposal'], said(no));
      await role('manager');
      const mineToo = await proposalsOf(ds.id, s.proposed.guid); try {
        await mineToo.card.showDiff(mineToo.row); assert.equal((mineToo.card.el.querySelector('[data-proposal-who]') || {}).textContent, own(''), 'another manager now'); assert.ok(!mineToo.card.el.querySelector(`[data-proposal-approve="${s.proposed.guid}"]`), 'no button there either');
      } finally { mineToo.close(); }
      // The other manager has the model from the server, reads the proposal in Förslag and approves it.
      theirs = await fetched('inspection_manager', doc); const other = await proposalsOf(theirs.id, s.proposed.guid); let version = /** @type {any} */ (null);
      try {
        await other.card.showDiff(other.row); assert.ok(!other.card.el.querySelector('[data-proposal-who]') && other.card.el.querySelector(`[data-proposal-approve="${s.proposed.guid}"]`), 'the button: ' + other.card.el.textContent.slice(0, 700));
        version = await other.card.approve(other.row, { confirmed: true }); assert.equal(other.card.state.error, ''); assert.equal(version && Number(version.version_index), 2, short(version));
      } finally { other.close(); }
      log('approved by another manager, after: ' + own('.none') + ' / ' + own(''));
      const two = await textOf(who.officer, doc, 2); assert.ok(two.includes("'Provkontoret AB'") && two.includes("'V11-N'") && /'Berg',\s*'Bo'/.test(two) && !two.includes('Provhemlig'), 'version 2 has the organisation, and the person as before');
      assert.ok(sent.some((x) => x.includes('Provkontoret AB')) && !sent.some((x) => x.includes('Provhemlig')), 'the name in nothing that was sent');
      // The approved version takes the model's place, as in Hantera: the name written here stays, and it is said.
      const meta = await opencde.adoptStored(who.officer, ds.id, version); assert.equal(meta.ownNames, t('review.memory.own.changed', { n: 1 }), short(meta.ownNames));
      const now = new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes); assert.ok(now.includes("'Provhemlig'") && now.includes("'Provkontoret AB'"), 'both here'); assert.equal(Number((await datasets.get(ds.id)).source.cde.versionIndex), 2);
      dela.close(); dela = null; await another(pid, false); // From here one approves one's own again.

      // The steps in Ändra med AI, made by hand: an approval by an organisation and a person.
      panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: (/** @type {string} */ m) => log('panel: ' + m) }, ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [], trash: [] }), set: () => {} } }, { datasetId: ds.id, mode: 'build', preview: () => {} }); document.body.appendChild(panel.el);
      await waitFor(() => panel.state.cde && panel.state.changeset, 60000, 'the panel knows where the model comes from');
      const wall = Number((await (await datasets.ensureOpen(ds.id)).engine.exec("select id from data where typ like 'IfcWall%' limit 1"))[0].values[0][0]);
      const step1 = D.require('ai/write-tools').call(panel.state.changeset, 'set_approval', { name: 'Etapp prov', ids: [wall], given_by: 'Provbeställaren AB', given_by_person: { given_name: 'Test', family_name: 'Provdold' } }, { by: 'hand' }); assert.ok(typeof step1.error !== 'string', short(step1));
      await panel.preview(); assert.equal(panel.state.error, '', 'the preview');
      // What the server takes is asked with its check of the preview.
      await waitFor(() => { const v = panel.state.preview; return panel.state.opsForm && v && v.server && v.server.status !== 'pending'; }, 180000, 'the server\'s check of the preview'); log('the preview is made');
      // The review may ask about words that look like a person's: what it asks is written in the log, and answered as it stands.
      const asked = /** @type {string[]} */ ([]); const sending = panel.propose({ title: 'Godkännande ' + RUN, description: 'Etapp prov' }); let sent2 = false; sending.then(() => { sent2 = true; }, () => { sent2 = true; });
      for (let n = 0; n < 240 && !sent2; n++) {
        const open = document.querySelector('dialog[open]');
        if (open) { asked.push(open.textContent.replace(/\s+/g, ' ').slice(0, 700)); log('asked: ' + asked[asked.length - 1]); assert.ok(asked.length < 4, 'asked again and again: ' + asked.join(' | ')); /** @type {any} */ (open.querySelector('.dm-dialog-actions dm-button[variant="primary"] button') || Array.from(open.querySelectorAll('.dm-dialog-actions dm-button button')).pop()).click(); }
        await new Promise((r) => setTimeout(r, 500));
      }
      assert.ok(sent2, 'the proposal went: ' + panel.state.error + ' ' + asked.join(' | ')); await sending; assert.ok(!asked.join(' ').includes('Provdold'), 'the person is not among what is asked about');
      log('proposed'); assert.equal(panel.state.error, '', 'proposed');
      const mine = panel.state.proposed; assert.ok(mine && mine.unnamed && mine.changeSet.ops && mine.changeSet.ops.length === 1, 'as a step without its person: ' + short(mine && mine.changeSet, 1200));
      const second = await waitFor(() => (mine.trial && !['queued', 'running'].includes(mine.trial.state) ? mine.trial : null), 180000, 'the second trial'); assert.equal(second.state, 'clean', short(second, 1500));
      await panel.approveOnServer({ confirmed: true }); assert.equal(panel.state.error, ''); assert.equal(mine.approved && mine.approved.index, 3); assert.ok(panel.el.querySelector('[data-ai-adopt-unnamed]'), 'said beside the button');
      const three = await textOf(who.officer, doc, 3); assert.ok(/IFCAPPROVAL\(/.test(three) && !/Provdold|Provhemlig/.test(three), 'the approval without the person'); log('the organisation in version 3: ' + three.includes(step('Provbeställaren AB')));
      assert.ok(three.includes(step('Provbeställaren AB')) || three.includes('Provbeställaren AB'), 'and its organisation'); { const at = sent.find((x) => /Provdold|Provhemlig/.test(x)); assert.ok(!at, 'no name in anything sent: ' + (at || '').slice(0, 160)); }
      const button = await waitFor(() => panel.el.querySelector('[data-ai-adopt-server] button'), 5000, 'the button that fetches the version'); button.click(); await waitFor(() => mine.adopted && !panel.state.approvingServer, 120000, 'the version as the model: ' + panel.state.error);
      const last = new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes); assert.ok(last.includes("'Provhemlig'") && /IFCAPPROVAL\(/.test(last), 'the name written here is there still, with the approval');
      return 'versions 2 and 3';
    } finally {
      http.request = realRequest; document.querySelectorAll('dialog[open]').forEach((x) => /** @type {any} */ (x).close()); if (dela) dela.close(); if (panel) { panel.destroy(); panel.el.remove(); } for (const d of [ds, theirs]) if (d) await datasets.remove(d.id).catch(() => null);
      await another(pid, true); await role('editor');
    }
  }, 1500000);

  nameTest('opencde tasks live: names of persons: asked once for the server, the next version goes as answered, and codes take the names\' place in an IFC model (P-2422)', async (assert) => {
    const { bridge } = D.require('data/python-bridge'); await bridge.start(); await waitFor(() => bridge.state !== 'busy', 600000, 'Python');
    const privacy = D.require('data/server-privacy'); const address = privacy.addressOf(BASE); await privacy.forget(address); const text = house({ persons: true });
    const doc = String((await put('officer', 'Personuppgifter ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1);
    const ds = await fetched('officer', doc); let dela = /** @type {any} */ (null);
    const change = async (/** @type {string} */ from, /** @type {string} */ to) => work(ds.id, tagged(new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes), from, to));
    /** Sent from Dela: the review answered with `choice` when it opens; gives how many times it did, what it said, and the version's text. */
    const round = async (/** @type {string} */ choice, /** @type {number} */ version) => {
      let done = false; let bad = /** @type {any} */ (null); const states = /** @type {string[]} */ ([]); dela.panel.send({ asVersionOf: doc }).then(() => { done = true; }, (/** @type {any} */ err) => { bad = err; done = true; });
      await waitFor(async () => {
        const body = document.querySelector('dialog[open] [data-review-server]');
        if (body) {
          const dlg = /** @type {HTMLElement} */ (body.closest('dialog')); const sel = /** @type {any} */ (dlg.querySelector('[data-review-server-choice]')); states.push(String(body.getAttribute('data-review-server')) + ':' + sel.value); assert.ok(states.length < 3, 'asked again and again: ' + dlg.textContent.slice(0, 900));
          assert.ok(choice, 'no question was to come: ' + dlg.textContent.slice(0, 600)); const go = /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button'));
          if (states.length === 1 && !sel.value) { go.click(); await new Promise((r) => setTimeout(r, 200)); assert.ok(dlg.hasAttribute('open') && dlg.textContent.includes(t('review.server.missing')), 'not without an answer'); }
          sel.value = choice; sel.dispatchEvent(new Event('change', { bubbles: true })); go.click();
        } else { const other = document.querySelector('dialog[open]'); assert.ok(!other, 'another dialog: ' + (other ? other.textContent.slice(0, 600) : '')); }
        return done;
      }, 420000, `version ${version} sent; ` + dela.panel.el.textContent.slice(0, 600));
      if (bad) throw bad; assert.equal(dela.panel.state.error, ''); assert.equal(Number((await datasets.get(ds.id)).source.cde.versionIndex), version); return { states, text: await textOf(who.officer, doc, version) };
    };
    const named = (/** @type {string} */ x) => /IFCPERSON\([^;]*'Berg'/.test(x);
    try {
      assert.ok(named(text), 'the made-up person'); dela = await sharing('officer', ds.id, shared.project, false, D.require('ui/overlays').dialog);
      await change('V11', 'V11-1'); const two = await round('keep', 2); assert.deepEqual(two.states, ['first:']); assert.ok(named(two.text) && two.text.includes("'V11-1'"), 'kept as answered'); assert.equal((await privacy.get(address)).answer, 'keep');
      await change('V12', 'V12-2'); const three = await round('', 3); assert.deepEqual(three.states, [], 'no question the next time'); assert.ok(named(three.text) && three.text.includes("'V12-2'"));
      // Asked anew, and answered with codes: Python writes them in a copy, and the model here keeps its names.
      await privacy.forget(address); await change('V13', 'V13-3'); const four = await round('replace', 4); assert.deepEqual(four.states, ['first:']); const people = (/** @type {string} */ x) => (x.match(/IFCPERSON\([^;]*;/g) || []).join(' '); log('the persons of version 4: ' + people(four.text).slice(0, 500));
      assert.ok(!named(four.text) && !/'Berg'/.test(people(four.text)) && four.text.includes("'V13-3'"), 'no name in the version: ' + people(four.text).slice(0, 600)); assert.ok(named(new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes)), 'and the names here');
      await change('V11-1', 'V11-5'); const five = await round('', 5); assert.deepEqual(five.states, []); assert.equal(people(five.text), people(four.text), 'the same codes'); assert.ok(five.text.includes("'V11-5'"));
      const report = await checked(who.officer, doc, 5); log('the check of the version with codes: ' + report.status + ' ' + short((report.issues || []).slice(0, 4), 700)); return '4 versions';
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); if (dela) dela.close(); await privacy.forget(address); await datasets.remove(ds.id).catch(() => null); }
  }, 1500000);

  // ---- P-2517: what the app sends that had not been tried against a real server ------------------------------------------------
  const treePlace = D.require('ui/datasets/server-place');
  const sel = (/** @type {any} */ body, /** @type {string} */ s) => /** @type {any} */ (body.querySelector(s));
  /** A field as a person changes it: the value, and the event that says so. */
  const fillIn = (/** @type {any} */ body, /** @type {string} */ s, /** @type {any} */ value) => { const el = sel(body, s); if (!el) throw new Error('no field ' + s + ' in ' + body.textContent.slice(0, 400)); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); return el; };
  const shut = () => { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); };
  /** A project of its own, with its people's roles. */
  async function ownProject(name, roles, more = {}) {
    const p = await opencde.api(who.admin, '/admin/api/projects', { method: 'POST', json: Object.assign({ name: `Dataspatium ${name} ${RUN}` }, more) }); const pid = String(p.project_id || p.id);
    for (const [n, role] of Object.entries(roles)) await opencde.api(who.admin, `/admin/api/projects/${enc(pid)}/members/${enc(shared.users[n])}`, { method: 'PUT', json: { role } });
    return pid;
  }
  /** The rows under a row of a server in Hantera, those of its folders with them, as the tree draws them. */
  async function rowsUnder(id, data) {
    const all = /** @type {any[]} */ ([]); const add = (list) => { for (const r of list || []) { all.push(r); add(r.children); } };
    add(await treePlace.loadChildren({ id, label: '', data })); return all;
  }
  /** What a row's menu does, by the entry's id; the entry has to be there. */
  function choose(writer, row, id) {
    const menu = writer.menu(row); const hit = menu.find((i) => i.id === id);
    if (!hit) throw new Error(`no ${id} among ${menu.map((i) => i.id).join(', ')} of ${row && row.label}`);
    return hit.onSelect();
  }
  /** Shared, and published when asked for, when the server's own check is done. */
  async function moveOn(name, pid, doc, to) {
    const opts = shared.status ? { status: shared.status } : {};
    return opencde.whenReady(() => opencde.transitionContainer(who[name], pid, doc, to, opts), { mostSeconds: 180, only: (/** @type {any} */ err) => err.reason === 'checking' && err.retryAfter > 0 });
  }

  test('opencde tasks live: a container is locked from Hantera with a note, holds for another editor, is renewed, and is released by the manager, which the journal tells (P-2517)', async (assert) => {
    const ctx = await appCtx(); const writer = D.require('ui/datasets/server-send').create(ctx); const pins = {};
    const pid = await ownProject('lås', { officer: 'manager', inspection_manager: 'editor', inspector: 'editor' });
    try {
      for (const n of ['officer', 'inspection_manager', 'inspector']) pins[n] = (await places.pinServer(who[n])).id;
      const doc = String((await put('inspector', 'Takplan', new File(['rum,yta\nA,12\n'], 'tak.csv', { type: 'text/csv' }), pid)).container.document_id);
      const row = async (n) => { const all = await rowsUnder(`s:${pins[n]}|p|${pid}`); const hit = all.find((r) => r.id.endsWith('|d|' + doc)); assert.ok(hit, n + ' sees the container: ' + short(all.map((r) => r.label))); return hit; };
      const note = 'Ritar om taket – klart i kväll';
      const going = choose(writer, await row('inspector'), 'server-lock');
      await answer('lock', t('cde.lock.take.go'), (body) => { fillIn(body, '[data-server-lock-minutes]', '60'); fillIn(body, '[data-server-lock-note]', note); });
      await within(going, 30000, 'the lock');
      const held = opencde.lockOf((await opencde.container(who.inspector, pid, doc)).data); assert.ok(held && held.mine && held.note === note, 'the lock with its note: ' + short(held));
      const span = Date.parse(held.until) - Date.now(); assert.ok(span > 55 * 60000 && span < 61 * 60000, 'for an hour: ' + held.until);
      const other = await row('inspection_manager'); assert.equal(other.rowAttrs['data-server-locked'], 'other', short(other.rowAttrs));
      assert.deepEqual(writer.menu(other).map((i) => i.id).filter((id) => ['server-lock', 'server-unlock', 'server-edit', 'server-version', 'server-share'].includes(id)), [], 'nothing that changes it is offered another editor');
      const etag = (await opencde.container(who.inspection_manager, pid, doc)).etag;
      const no = await refused(opencde.updateContainer(who.inspection_manager, pid, doc, { title: 'Annan rubrik' }, etag)); log('a change over a lock: ' + said(no));
      assert.ok(no.status === 423 && no.heldBy && String(no.message).includes(no.heldBy) && no.until, 'told who has it and until when: ' + said(no));
      assert.equal((await refused(opencde.lockContainer(who.inspection_manager, pid, doc, { minutes: 30 }))).status, 423, 'nor may the lock be taken over');
      assert.equal((await refused(opencde.unlockContainer(who.inspection_manager, pid, doc))).status, 403, 'nor released by another editor');
      const renewing = choose(writer, await row('inspector'), 'server-lock'); await answer('lock', t('cde.lock.renew.go'), (body) => { assert.equal(sel(body, '[data-server-lock-note]').value, note, 'the note as it was'); fillIn(body, '[data-server-lock-minutes]', '1440'); }); await within(renewing, 30000, 'the lock renewed');
      const longer = opencde.lockOf((await opencde.container(who.inspector, pid, doc)).data); assert.ok(Date.parse(longer.until) - Date.parse(held.until) > 20 * 3600000 && longer.note === note, short(longer));
      const releasing = choose(writer, await row('officer'), 'server-unlock'); await answer('unlock', t('cde.lock.release')); await within(releasing, 30000, 'the lock released by the manager');
      assert.equal(opencde.lockOf((await opencde.container(who.officer, pid, doc)).data), null, 'nobody has it');
      const journal = await opencde.containerList(who.officer, pid, doc, 'journal'); const of = journal.filter((x) => /locked$/.test(x.action)); log('the lock in the journal: ' + short(of, 900));
      assert.deepEqual([of.filter((x) => x.action === 'locked').length >= 1, of.filter((x) => x.action === 'unlocked').map((x) => x.outcome)], [true, ['overridden']], short(of, 900));
      await opencde.updateContainer(who.inspection_manager, pid, doc, { title: 'Annan rubrik' }); return 'locked, renewed and released';
    } finally { shut(); for (const x of Object.values(pins)) await places.forget(x).catch(() => null); }
  }, 180000);

  test('opencde tasks live: a project\'s requirements are written, changed, chosen away for a container with a reason, and retired, all from Hantera (P-2517)', async (assert) => {
    const ctx = await appCtx(); const writer = D.require('ui/datasets/server-send').create(ctx); const pins = {};
    const pid = await ownProject('informationskrav', { officer: 'manager', inspection_manager: 'editor' });
    try {
      for (const n of ['officer', 'inspection_manager']) pins[n] = (await places.pinServer(who[n])).id;
      const idsDoc = String((await put('officer', 'Väggkrav', new File([wantsTag('V[0-9]+')], 'väggar – krav.ids', { type: 'application/xml' }), pid)).container.document_id);
      const team = String((await opencde.api(who.officer, `/manage/1.0/projects/${enc(pid)}/teams`, { method: 'POST', json: { name: 'Arkitektur', responsible: 'officer', members: ['inspection_manager'], ids_document_id: idsDoc } })).team_id);
      const top = `s:${pins.officer}|p|${pid}|r`; const list = async () => rowsUnder(top); const newOne = { id: top, label: 'Krav', data: { connectorId: who.officer.id, requirements: true } };
      // A PIR by an IDS file of the project, for one type of container.
      const pir = choose(writer, newOne, 'server-req-new');
      await answer('req-new', t('common.save'), (body) => {
        fillIn(body, '[data-server-req-level]', 'PIR'); fillIn(body, '[data-server-req-code]', 'PIR-1'); fillIn(body, '[data-server-req-title]', 'Väggarna har littera'); fillIn(body, '[data-server-description]', 'Varje vägg har V och ett tal.');
        assert.ok(sel(body, '[data-server-req-kind]').options.some((o) => o.value === 'ids'), 'IDS among the checks: ' + short(sel(body, '[data-server-req-kind]').options)); fillIn(body, '[data-server-req-kind]', 'ids'); fillIn(body, '[data-server-req-ids]', idsDoc);
      }); await within(pir, 30000, 'the PIR');
      // An EIR of the team. Its code is taken: told at the code, with what was written still there, and another goes.
      const eir = choose(writer, newOne, 'server-req-new');
      await answer('req-new', t('common.save'), (body) => { fillIn(body, '[data-server-req-level]', 'EIR'); fillIn(body, '[data-server-req-team]', team); fillIn(body, '[data-server-req-code]', 'PIR-1'); fillIn(body, '[data-server-req-title]', 'Filen följer IFC'); fillIn(body, '[data-server-req-kind]', 'ifc_schema'); });
      const told = await waitFor(() => { const x = sel(document, 'dialog[open] [data-server-dialog="req-new"] [data-server-req-code]'); return x && x.error === t('cde.field.code.taken') ? x : null; }, 15000, 'the code said as taken: ' + (sel(document, 'dialog[open]') || { textContent: 'no dialog' }).textContent.slice(0, 500) + Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join(' | '));
      assert.equal(told.value, 'PIR-1'); await answer('req-new', t('common.save'), (body) => { assert.equal(sel(body, '[data-server-req-title]').value, 'Filen följer IFC'); fillIn(body, '[data-server-req-code]', 'EIR-1'); }); await within(eir, 30000, 'the EIR');
      const all = await opencde.informationRequirements(who.inspection_manager, pid); assert.deepEqual(all.map((r) => [r.code, r.level, r.check.kind, r.team ? r.team.team_id : '']).sort(), [['EIR-1', 'EIR', 'ifc_schema', team], ['PIR-1', 'PIR', 'ids', '']], short(all, 1500));
      const pirId = all.find((r) => r.code === 'PIR-1').requirement_id; assert.equal((await refused(opencde.createRequirement(who.inspection_manager, pid, { level: 'PIR', code: 'X', title: 'X', check: { kind: 'step' } }))).status, 403, 'an editor may not');
      // Changed, over nobody else's change.
      const before = await opencde.requirement(who.officer, pid, pirId); const editing = choose(writer, (await list()).find((r) => r.id.endsWith(pirId)), 'server-req-edit');
      await answer('req-edit', t('common.save'), (body) => { assert.equal(sel(body, '[data-server-description]').value, 'Varje vägg har V och ett tal.'); fillIn(body, '[data-server-req-title]', 'Väggarnas littera – V och ett tal'); fillIn(body, '[data-server-description]', ''); }); await within(editing, 30000, 'the change');
      const now = await opencde.requirement(who.officer, pid, pirId); assert.deepEqual([now.data.title, now.data.description, now.etag !== before.etag], ['Väggarnas littera – V och ett tal', '', true], short(now.data)); assert.equal((await refused(opencde.updateRequirement(who.officer, pid, pirId, { title: 'Gammal' }, before.etag))).status, 412);
      // A container that lacks it: the check fails, and the editor chooses the requirement away, with a reason.
      const doc = String((await put('inspection_manager', 'Huset', ifcFile(sound(tagged(house(), 'V11', 'fel'))), pid)).container.document_id); await checked(who.officer, doc, 1);
      const statuses = async () => (await opencde.containerRequirements(who.inspection_manager, pid, doc)).data; const first = await statuses(); log('the container\'s requirements: ' + short(first, 1500)); assert.deepEqual(first.requirements.map((r) => r.code).sort(), ['EIR-1', 'PIR-1'], short(first, 900));
      const row = (await rowsUnder(`s:${pins.inspection_manager}|p|${pid}`)).find((r) => r.id.endsWith('|d|' + doc)); const showing = choose(writer, row, 'server-requirements');
      const sw = await waitFor(() => sel(document, `dialog[open] [data-server-req-applies="${pirId}"]`), 20000, 'the requirement\'s switch: ' + (sel(document, 'dialog[open]') || { textContent: '' }).textContent.slice(0, 500));
      sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true })); await answer('req-reason', t('common.save'), (body) => fillIn(body, '[data-server-reason]', 'Huset är en förstudie'));
      await waitFor(() => sel(document, `dialog[open] [data-server-req="${pirId}"][data-server-req-status="removed"]`), 20000, 'not asked of it: ' + sel(document, 'dialog[open]').textContent.slice(0, 600));
      const gone = (await statuses()).requirements.find((r) => r.requirement_id === pirId); assert.deepEqual([gone.applies, gone.reason], [false, 'Huset är en förstudie'], short(gone));
      const back = await waitFor(() => sel(document, `dialog[open] [data-server-req-applies="${pirId}"]`), 10000, 'the switch again'); back.checked = true; back.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => sel(document, `dialog[open] [data-server-req="${pirId}"]:not([data-server-req-status="removed"])`), 20000, 'asked of it again'); await answer('requirements', t('common.close')); await within(showing, 30000, 'the requirements');
      const journal = await opencde.containerList(who.officer, pid, doc, 'journal'); assert.ok(journal.some((x) => x.action === 'requirement_removed' && x.reason === 'Huset är en förstudie') && journal.some((x) => x.action === 'requirement_added'), short(journal, 1500));
      const retiring = choose(writer, (await list()).find((r) => r.id.endsWith(pirId)), 'server-req-retire'); const dlg = await waitFor(() => sel(document, 'dialog[open] [data-server-dialog="req-retire"]'), 10000, 'the question'); assert.ok(dlg.textContent.includes('PIR-1')); await answer('req-retire', t('cde.req.retire')); await within(retiring, 30000, 'retired');
      assert.deepEqual((await opencde.informationRequirements(who.officer, pid)).map((r) => r.code), ['EIR-1']); return 'PIR and EIR';
    } finally { shut(); for (const x of Object.values(pins)) await places.forget(x).catch(() => null); }
  }, 300000);

  test('opencde tasks live: an organisation\'s requirements with an IDS file of their own reach its project, and the project is closed and handed over to its asset, whose file is fetched from there (P-2517)', async (assert) => {
    const ctx = await appCtx(); const writer = D.require('ui/datasets/server-send').create(ctx); const pins = {}; const made = [];
    const admin = (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ json) => opencde.api(who.admin, '/admin/api' + path, { method, json });
    const org = await admin('POST', '/organisations', { name: 'Provkommunen ' + RUN }); const oid = String(org.organisation_id || org.id); const asset = await admin('POST', `/organisations/${enc(oid)}/assets`, { name: 'Provskolan' }); const aid = String(asset.asset_id || asset.id);
    for (const [n, role] of [['officer', 'manager'], ['inspection_manager', 'member']]) await admin('PUT', `/organisations/${enc(oid)}/members/${enc(shared.users[n])}`, { role });
    const pid = await ownProject('överlämning', { officer: 'manager', inspection_manager: 'editor' }); await admin('PUT', `/projects/${enc(pid)}/organisation`, { organisation_id: oid, asset_id: aid });
    try {
      for (const n of ['officer', 'inspection_manager']) pins[n] = (await places.pinServer(who[n])).id;
      const orgRow = async (n) => { const all = await rowsUnder(`s:${pins[n]}|o`); const hit = all.find((r) => r.id.endsWith('|' + oid)); assert.ok(hit, 'the organisation in the tree: ' + short(all.map((r) => r.label))); return hit; };
      const row = await orgRow('officer'); const fileName = 'krav på väggar – prov.ids'; const text = wantsTag('V[0-9]+');
      const oir = choose(writer, row, 'server-req-new');
      await answer('req-new', t('common.save'), (body) => {
        fillIn(body, '[data-server-req-code]', 'OIR-1'); fillIn(body, '[data-server-req-title]', 'Väggarna har littera'); fillIn(body, '[data-server-req-kind]', 'ids'); sel(body, '[data-server-req-idsfile]').file = new File([text], fileName, { type: 'application/xml' });
      }); await within(oir, 30000, 'the OIR');
      const air = choose(writer, row, 'server-req-new'); await answer('req-new', t('common.save'), (body) => { fillIn(body, '[data-server-req-level]', 'AIR'); fillIn(body, '[data-server-req-asset]', aid); fillIn(body, '[data-server-req-code]', 'AIR-1'); fillIn(body, '[data-server-req-title]', 'Filen följer IFC'); fillIn(body, '[data-server-req-kind]', 'ifc_schema'); }); await within(air, 30000, 'the AIR');
      const owner = { organisation: oid }; const reqs = await opencde.informationRequirements(who.officer, owner); const first = reqs.find((r) => r.code === 'OIR-1');
      assert.deepEqual([reqs.map((r) => r.code).sort(), first && first.check.ids_file && first.check.ids_file.name], [['AIR-1', 'OIR-1'], fileName], short(reqs, 1500));
      const back = await opencde.requirementIdsFile(who.inspection_manager, { organisation: oid, requirementId: first.requirement_id, name: fileName }); assert.equal(back && await back.text(), text, 'the file as it went');
      const stale = (await opencde.requirement(who.officer, owner, first.requirement_id)).etag; await opencde.updateRequirement(who.officer, owner, first.requirement_id, { title: 'Väggarnas littera' });
      assert.equal((await refused(opencde.putRequirementIds(who.officer, oid, first.requirement_id, { name: fileName, bytes: new TextEncoder().encode(text) }, stale))).status, 412, 'no file over another\'s change'); assert.equal((await refused(opencde.putRequirementIds(who.inspection_manager, oid, first.requirement_id, { name: fileName, bytes: new TextEncoder().encode(text) }))).status, 403, 'nor by a member');
      assert.ok(!writer.menu(await orgRow('inspection_manager')).some((i) => i.id === 'server-req-new'), 'a member is not offered to write them'); const belongs = await opencde.projectOrganisation(who.officer, pid); assert.deepEqual([belongs.organisation && belongs.organisation.organisation_id, belongs.asset && belongs.asset.asset_id], [oid, aid], short(belongs));
      // Two containers, one of them published; the requirements reach both.
      const model = String((await put('inspection_manager', 'Skolans modell', ifcFile(sound(house()), 'skolan.ifc'), pid)).container.document_id); const left = String((await put('inspection_manager', 'Rumslista', new File(['rum,yta\nA,12\n'], 'rum.csv', { type: 'text/csv' }), pid)).container.document_id);
      // The server tries the file against the IDS files as it is shared, and until then no requirement is called passed.
      await moveOn('inspection_manager', pid, model, 'shared'); await moveOn('officer', pid, model, 'published');
      const asks = (await opencde.containerRequirements(who.officer, pid, model)).data.requirements; log('what the organisation asks of the model: ' + short(asks, 1500)); assert.deepEqual(asks.map((r) => [r.code, r.status]).sort(), [['AIR-1', 'passed'], ['OIR-1', 'passed']], short(asks, 900));
      // A version tried against an organisation's IDS file has a report, whose entry has requirement_id and no document_id (P-2530).
      const report = await opencde.validationReport(who.officer, model, 1).catch((e) => e); log('the report with an organisation\'s IDS file: ' + (report instanceof Error ? said(report) : short(report.checks, 1500))); assert.ok(!(report instanceof Error) && report.checks, 'the report is read: ' + said(report));
      const caps = await opencde.containersOf(who.officer); const projectRow = (n) => ({ id: `s:${pins[n]}|p|${pid}`, label: 'Överlämning', data: { connectorId: who[n].id, project: true, parts: caps.parts } });
      // An editor reads that it is open and has nothing to press.
      const reading = choose(writer, projectRow('inspection_manager'), 'server-handover'); const open = await waitFor(() => sel(document, 'dialog[open] [data-server-dialog="handover"]'), 20000, 'the editor\'s dialog'); assert.ok(open.textContent.includes(t('cde.handover.open')) && !sel(open, '[data-server-handover-retain]'), open.textContent.slice(0, 400)); await answer('handover', t('common.close')); await within(reading, 10000, 'the editor\'s reading');
      const closing = choose(writer, projectRow('officer'), 'server-handover'); await answer('handover', t('cde.handover.close'), (body) => { fillIn(body, '[data-server-handover-retain]', '2001-01-01'); fillIn(body, '[data-server-handover-reason]', 'Skolan är klar'); });
      await waitFor(() => { const x = sel(document, 'dialog[open] [data-server-handover-retain]'); return x && x.error === t('cde.handover.field.retain_until'); }, 20000, 'the day refused at its field: ' + (sel(document, 'dialog[open]') || { textContent: 'no dialog' }).textContent.slice(0, 400)); assert.equal((await opencde.handover(who.officer, pid)).data.state, 'open', 'and nothing is closed');
      const day = new Date(Date.now() + 3653 * 86400000).toISOString().slice(0, 10); await answer('handover', t('cde.handover.close'), (body) => fillIn(body, '[data-server-handover-retain]', day)); await within(closing, 60000, 'the project closed');
      const done = (await opencde.handover(who.officer, pid)).data; log('the handover: ' + short(done, 1500)); assert.deepEqual([done.state, done.retain_until, done.reason, done.handed_over.map((x) => x.document_id), done.not_handed_over.map((x) => x.document_id)], ['closed', day, 'Skolan är klar', [model], [left]], short(done, 1500));
      const seen = choose(writer, projectRow('officer'), 'server-handover'); const after = await waitFor(() => sel(document, 'dialog[open] [data-server-handover-state="closed"]'), 20000, 'the closed project\'s dialog'); assert.ok(after.textContent.includes('Skolan är klar') && sel(after, '[data-server-handover-handed-over="1"]') && sel(after, '[data-server-handover-not-handed-over="1"]'), after.textContent.slice(0, 600)); await answer('handover', t('common.close')); await within(seen, 10000, 'read');
      const no = await refused(opencde.updateContainer(who.officer, pid, left, { title: 'Efteråt' })); assert.ok([403, 409].includes(no.status), 'nothing is changed any more: ' + said(no)); assert.ok((await rowsUnder(`s:${pins.officer}|p|${pid}`)).some((r) => r.rowAttrs && r.rowAttrs['data-server-info'] === 'closed'), 'said in the tree');
      // The asset has the file, for a member of the organisation, from the server's own path.
      const handed = await rowsUnder(`s:${pins.inspection_manager}|o|${oid}|a|${aid}`); assert.deepEqual(handed.map((r) => r.rowAttrs && r.rowAttrs['data-server-handed']), [model], short(handed.map((r) => [r.label, r.sub])));
      const item = (await opencde.assetInformation(who.inspection_manager, oid, aid))[0]; const ds = await opencde.importFile(who.inspection_manager, { project_id: pid, name: 'Överlämning' }, await opencde.assetEntry(who.inspection_manager, oid, aid, item)); made.push(ds.id); assert.ok(ds.kind === 'model' && ds.source.cde.documentId === model, short(ds.source));
      return 'closed and handed over';
    } finally { shut(); for (const id of made) await datasets.remove(id).catch(() => null); for (const x of Object.values(pins)) await places.forget(x).catch(() => null); }
  }, 480000);

  test('opencde tasks live: a revision\'s status is signed from the journal as shared and again as published, by a manager, and the signature is checked against the server\'s key (P-2517)', async (assert) => {
    const ctx = await appCtx(); const writer = D.require('ui/datasets/server-send').create(ctx); const kpl = D.require('api/families/kpl'); let pin = '';
    const pid = await ownProject('signatur', { officer: 'manager', inspection_manager: 'editor' });
    try {
      pin = (await places.pinServer(who.officer)).id; const doc = String((await put('inspection_manager', 'Bygghandling', new File(['rum,yta\nA,12\n'], 'rum.csv', { type: 'text/csv' }), pid)).container.document_id);
      const rev = (await latestRevision(who.officer, doc, pid)).revision_id; const wip = await refused(kpl.signRevision(who.officer, pid, doc, rev)); assert.equal(wip.status, 409, 'not one in work: ' + said(wip));
      assert.equal(await kpl.revisionSignature(who.officer, pid, doc, rev), null, 'unsigned');
      /** The journal's dialog, with its revision's line read. */
      const journal = async (/** @type {(line: () => any) => Promise<any>} */ work) => {
        const row = (await rowsUnder(`s:${pin}|p|${pid}`)).find((r) => r.id.endsWith('|d|' + doc)); const going = choose(writer, row, 'server-journal');
        await waitFor(() => { const x = sel(document, `dialog[open] [data-server-signature-of="${rev}"] [data-server-signature]`); return x && x.getAttribute('data-server-signature') !== 'reading'; }, 30000, 'the revision\'s signature read');
        await work(() => sel(document, `dialog[open] [data-server-signature-of="${rev}"] [data-server-signature]`)); await answer('journal', t('common.close')); await within(going, 10000, 'the journal');
      };
      const sign = async (/** @type {() => any} */ line, /** @type {string} */ was, /** @type {string} */ state) => {
        assert.equal(line().getAttribute('data-server-signature'), was, line().textContent); const b = sel(document, `dialog[open] [data-server-sign="${rev}"]`); assert.ok(b, 'the button that signs'); (b.querySelector('button') || b).click();
        await waitFor(() => line().getAttribute('data-server-signature') === 'valid', 30000, 'signed and checked: ' + line().textContent); assert.ok(line().textContent.includes(t('places.server.state.' + state)) && !sel(document, `dialog[open] [data-server-sign="${rev}"]`), line().textContent);
      };
      await moveOn('inspection_manager', pid, doc, 'shared'); assert.equal((await refused(kpl.signRevision(who.inspection_manager, pid, doc, rev))).status, 403, 'an editor may not');
      await journal((line) => sign(line, 'none', 'shared')); assert.equal((await refused(kpl.signRevision(who.officer, pid, doc, rev))).status, 409, 'once in each state');
      await moveOn('officer', pid, doc, 'published'); await journal((line) => sign(line, 'earlier', 'published'));
      const sig = await kpl.revisionSignature(who.inspection_manager, pid, doc, rev); const keys = await kpl.revisionKeys(who.inspection_manager); const good = await kpl.verifyRevision(sig, keys, { documentId: doc, revisionId: rev }); log('signed: ' + short(good, 900));
      assert.deepEqual([good.state, good.signed.state], ['valid', 'published']); assert.equal((await kpl.verifyRevision(Object.assign({}, sig, { signed: sig.signed.replace('"published"', '"shared"') }), keys, { documentId: doc, revisionId: rev })).state, 'invalid', 'a changed text does not hold');
      return good.signed.key_id;
    } finally { shut(); if (pin) await places.forget(pin).catch(() => null); }
  }, 180000);

  test('opencde tasks live: a control plan opened by its command goes to the server with its points\' own fields, which are replaced only when they differ, and its verification comes back signed (P-2517)', async (assert) => {
    const ctx = await appCtx(); const plan = await D.ensure(['issues'], () => D.require('data/control-plan')); const kpl = D.require('api/families/kpl'); let ds = /** @type {any} */ (null);
    const pid = await ownProject('kontrollplan', { officer: 'manager', inspector: 'editor' }, { template: 'kontrollplan-pbl' });
    try {
      const doc = String((await put('officer', 'Kontrollhuset', ifcFile(house()), pid)).container.document_id); ds = await fetched('officer', doc, pid); await waitFor(() => ctx.store.get().datasets.some((d) => d.id === ds.id), 10000, 'the model in the app');
      ctx.store.set({ selectedId: ds.id }); const commands = await D.ensure(['cde'], () => D.require('ui/datasets/server-commands')); const list = await commands.list(ctx); const command = list.find((c) => c.id === 'control-plan'); assert.ok(command && !command.off, short(list.map((c) => [c.id, c.off])));
      await command.run(); const card = await waitFor(() => { const x = started.root.querySelector('[data-card="control-plan"]'); return x && x.textContent.includes(t('controlplan.title')) ? x : null; }, 30000, 'the control plan\'s card: ' + started.root.textContent.slice(0, 600)); assert.ok(card);
      const long = 'Ritning A-40.1-101, AMA Hus HSD.1. '.repeat(80).trim(); assert.ok(long.length > 2000);
      const p = await plan.add(ds.id, { title: 'Fuktmätning före inbyggnad', method: 'measure', documentation: 'protocol', who: 'TE', stage: 'Före inbyggnad', properties: [3, 6], requirement: 'BBR 6:5', basis: long });
      await plan.addVerification(ds.id, p.guid, { result: 'pass', value: '12,5', unit: '%', who: 'TE', date: '2026-12-22', files: [{ name: 'mätprotokoll – våtrum.txt', type: 'text/plain', bytes: new TextEncoder().encode('Fukt 12,5 %') }] });
      const sent = await plan.send(who.officer, pid, ds.id); assert.deepEqual([sent.created, sent.comments, sent.properties], [1, 1, 1], short(sent)); const guid = (await plan.list(ds.id))[0].server.guid;
      const held = await kpl.properties(who.inspector, pid, guid); log('the point\'s own fields: ' + short(held, 600)); assert.deepEqual([held.properties.requirements, { value: held.properties.measured_value.value, unit: held.properties.measured_value.unit }, held.properties.stage, held.properties.basis.length, !!held.etag], [[3, 6], { value: 12.5, unit: '%' }, 'Före inbyggnad', 2000, true], short(held, 900));
      const again = await plan.send(who.officer, pid, ds.id); assert.deepEqual([again.created, again.updated, again.comments, again.properties], [0, 0, 0, 0], 'nothing is sent twice: ' + short(again));
      await kpl.putProperties(who.inspector, pid, guid, Object.assign({}, held.properties, { basis: 'Rättad ritning' }), held.etag); assert.equal((await refused(kpl.putProperties(who.officer, pid, guid, held.properties, held.etag))).status, 412, 'not over another\'s change');
      const all = await opencde.documentReferences(who.officer, pid, guid); const refs = all.filter((r) => !/JWS/.test(r.description || '')); assert.deepEqual([refs.length, all.length], [1, 2], 'the file, and the server\'s own signature beside it: ' + short(all)); const back = await opencde.bcfDocument(who.inspector, pid, refs[0].document_guid); assert.equal(new TextDecoder().decode(back), 'Fukt 12,5 %'); assert.equal(refs[0].description, 'mätprotokoll – våtrum.txt');
      const pulled = await plan.pull(who.officer, pid, ds.id); assert.deepEqual([pulled.verified, pulled.failed, pulled.unsupported], [1, 0, 0], 'the server\'s signature of the verification: ' + short(pulled)); return 'sent and signed';
    } finally { shut(); if (ds) { ctx.store.set({ selectedId: null }); await ctx.shell.activate('hantera').catch(() => null); await datasets.remove(ds.id).catch(() => null); } }
  }, 240000);

  test('opencde tasks live: the command for change proposals leads to the model\'s list of them, where one is fetched and approved (P-2517)', async (assert) => {
    const ctx = await appCtx(); let ds = /** @type {any} */ (null); const pid = shared.project; const text = house();
    try {
      const doc = String((await put('officer', 'Förslag från paletten ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1); ds = await fetched('officer', doc); await waitFor(() => ctx.store.get().datasets.some((d) => d.id === ds.id), 10000, 'the model in the app');
      const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1]; const changeSet = { base: { document_id: doc, version_index: 1 }, provenance: { user: 'Dataspatium', ai_model: null, tool_call: null, created_at: new Date().toISOString() }, changes: [] };
      const ops = [{ tool: 'create_group', ifc_class: 'IfcGroup', name: 'Etapp palett', description: null, object_type: null, long_name: null, predefined_type: null, ids: [guid], parent: null, spatial: null, origin_port: null }]; const title = 'Etapp palett ' + RUN;
      const p = await opencde.proposeChanges(who.inspection_manager, pid, { title, changeSet, ops, changesetId: crypto.randomUUID(), madeBy: ['hand'] }); const trial = await opencde.proposalTrial(who.officer, p.proposalUrl, { pollMs: 1000 }); assert.equal(trial.state, 'clean', short(trial, 900));
      ctx.store.set({ selectedId: ds.id }); const { commands } = await D.ensure(['cde'], () => ({ commands: D.require('ui/datasets/server-commands') })); const command = (await commands.list(ctx)).find((c) => c.id === 'server-proposals'); assert.ok(command && !command.off, short(command && command.off));
      await command.run(); const fetchIt = await waitFor(() => sel(started.root, '[data-proposals] [data-proposals-fetch]'), 60000, 'the list in the model\'s view: ' + started.root.textContent.slice(0, 600)); await waitFor(() => fetchIt.contains(document.activeElement), 16000, 'the keyboard at its button: ' + (document.activeElement && document.activeElement.outerHTML.slice(0, 200)));
      (fetchIt.querySelector('button') || fetchIt).click(); const card = await waitFor(() => { const x = sel(started.root, '[data-proposals-list="1"]'); return x && x.textContent.includes(title) ? x : null; }, 60000, 'the proposal: ' + (sel(started.root, '[data-proposals]') || { textContent: '' }).textContent.slice(0, 500));
      const approve = Array.from(card.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('proposals.approve')); assert.ok(approve, 'the button that approves: ' + card.textContent.slice(0, 500)); /** @type {any} */ (approve.querySelector('button')).click();
      const dlg = await waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((x) => x.textContent.includes(title)), 30000, 'the question before it is approved'); /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button')).click();
      await waitFor(async () => Number((await latestVersion(doc)) || 0) === 2, 120000, 'version 2'); assert.ok(/IFCGROUP\('[^']{22}',[^;]*'Etapp palett'/.test(await textOf(who.officer, doc, 2)), 'with the group'); return 'approved from the palette';
    } finally { shut(); if (ds) { ctx.store.set({ selectedId: null }); await ctx.shell.activate('hantera').catch(() => null); await datasets.remove(ds.id).catch(() => null); } }
  }, 420000);
  const latestVersion = async (/** @type {string} */ doc) => { const c = (await opencde.container(who.officer, shared.project, doc)).data; return c.latest_version && c.latest_version.version_index; };

  test('opencde tasks live: a file is checked by the server without becoming a version, also under a name with letters no header holds, and one the server does not have is told as gone (P-2517)', async (assert) => {
    const pid = shared.project; const editor = who.inspection_manager; const name = 'Kvarteret Łódź – prov “A”.ifc'; const bytes = new TextEncoder().encode(sound(house())); let url = '';
    const real = http.request; http.request = async (/** @type {any} */ req) => { const res = await real(req); if (/\/ifc-precheck$/.test(String(req.url).split('?')[0])) { try { url = JSON.parse(res.text).url; } catch (_e) { url = ''; } } return res; };
    let report = /** @type {any} */ (null); try { report = await opencde.precheck(editor, pid, bytes, name, { pollMs: 1000 }); } finally { http.request = real; }
    log('the precheck: ' + short(Object.assign({}, report, { issues: (report.issues || []).length }), 900)); assert.ok(['passed', 'warnings', 'issues'].includes(report.status), report.status); assert.equal(report.file_name, name, 'under its own name');
    const life = Date.parse(report.expires_at) - Date.parse(report.created_at); assert.ok(life > 23 * 3600000 && life < 25 * 3600000, 'kept for a day, as the app says: ' + report.expires_at);
    assert.ok(url.startsWith(BASE) && url.includes(report.id), url); const gone = await refused(opencde.api(editor, url.replace(report.id, crypto.randomUUID()))); assert.equal(gone.status, 404, 'what the server answers for one it does not have: ' + said(gone));
    assert.equal((await refused(opencde.precheck(who.developer, pid, bytes, name))).status, 403, 'a contributor may not');
    const no = await refused(opencde.precheck(editor, pid, bytes, 'hus.txt')); assert.equal(no.status, 400, 'only IFC: ' + said(no)); return report.status;
  }, 240000);

  test('opencde tasks live: over BCF API 2.1 the issues panel makes, answers and changes an issue, and a model\'s material goes with its documents referred to (P-2517)', async (assert) => {
    const pid = await ownProject('bcf 2.1', { officer: 'manager', inspection_manager: 'editor' }); const old = Object.assign(JSON.parse(JSON.stringify(shared.base)), { id: 'cde-tasks-bcf21', name: 'Provserver BCF 2.1' }); old.auth = Object.assign({}, old.auth, { scope: 'profile bcf documents project' }); let c = /** @type {any} */ (null); let panel = /** @type {any} */ (null); let ds = /** @type {any} */ (null);
    const spoken = /** @type {string[]} */ ([]); const real = http.request; http.request = (/** @type {any} */ req) => { if (String(req.url).startsWith(BASE + '/bcf/')) spoken.push(String(req.method || 'GET') + ' ' + new URL(req.url).pathname); return real(req); };
    try {
      c = await connectors.save(old); await opencde.setBcfVersion(c, '2.1'); await opencde.login(c, { popup: async (url) => (await helper('/authorize', { url, user: 'inspection_manager' })).callback, redirectUri: REDIRECT }); who.bcf21 = c; assert.equal(opencde.bcfVersion(c), '2.1');
      const doc = String((await put('officer', 'Huset i 2.1', ifcFile(house()), pid)).container.document_id); const entry = await waitFor(async () => (await opencde.filesList(who.officer, pid)).find((f) => f.documentId === doc), 60000, 'the file'); ds = await opencde.importFile(who.officer, { project_id: pid, name: 'Prov' }, entry);
      const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog }, shell: { log: (/** @type {string} */ m) => log('panel 2.1: ' + m) }, services: { files: D.require('platform/files') } };
      const ext = await opencde.extensions(c, pid); assert.ok(Array.isArray(ext.users) && ext.users.length, 'who may be given an issue: ' + short(ext, 600));
      const wall = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(house()) || [])[1]; const made = await opencde.createTopic(c, pid, { title: 'Väggen – åtgärda', description: 'Från 2.1', topic_type: (ext.topic_type || [])[0], topic_status: (ext.topic_status || [])[0] }); assert.ok(made.guid, short(made));
      await opencde.createViewpoint(c, pid, made.guid, { perspective_camera: { camera_view_point: { x: 12, y: -8, z: 4 }, camera_direction: { x: -0.6, y: 0.7, z: -0.3 }, camera_up_vector: { x: 0, y: 0, z: 1 }, field_of_view: 60, aspect_ratio: 1.6 }, components: { selection: [{ ifc_guid: wall, originating_system: 'Dataspatium' }], visibility: { default_visibility: true } } });
      panel = D.require('ui/bearbeta/model-issues').create(ctx, ds, { connectorId: c.id, projectId: pid, select: () => {}, view: () => ({ position: [0, 0, 5], target: [0, 0, 0], up: [0, 1, 0], fov: 50, aspect: 1.5 }), marked: () => [] }); document.body.appendChild(panel.el);
      await panel.start(); await waitFor(() => panel.state.topics, 30000, 'the issues: ' + panel.state.error); assert.equal(panel.state.error, ''); await panel.choose(panel.state.topics.find((x) => x.guid === made.guid)); panel.state.comment = 'Första ordet'; await panel.sendComment(); assert.equal(panel.state.error, '');
      const first = (await opencde.comments(c, pid, made.guid))[0]; const answerIt = await waitFor(() => sel(panel.el, `[data-issue-reply="${first.guid}"]`), 10000, 'the button that answers: ' + panel.el.textContent.slice(0, 500)); answerIt.click(); panel.state.comment = 'Ett svar'; await panel.sendComment();
      const both = await opencde.comments(c, pid, made.guid); assert.deepEqual(both.map((x) => [x.comment, x.reply_to_comment_guid || '']), [['Första ordet', ''], ['Ett svar', first.guid]], short(both));
      const next = (ext.topic_status || [])[1]; if (next) { await panel.setStatus(next); assert.equal(panel.state.error, ''); assert.equal((await opencde.oneTopic(c, pid, made.guid)).topic_status, next); }
      const viewsNow = () => opencde.api(c, `/bcf/2.1/projects/${enc(pid)}/topics/${enc(made.guid)}/viewpoints`); const add = Array.from(panel.el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('issues.viewpoint.add')); assert.ok(add, 'the button that adds a view: ' + panel.el.textContent.slice(0, 600)); /** @type {any} */ (add.querySelector('button')).click();
      const views = await waitFor(async () => { const l = await viewsNow(); return l.length === 2 ? l : null; }, 30000, 'a view of its own: ' + panel.state.error); assert.equal(panel.state.error, ''); assert.ok( views.every((v) => !v.perspective_camera || !('aspect_ratio' in v.perspective_camera)), short(views, 900));
      await opencde.updateComment(c, pid, made.guid, first.guid, { comment: 'Första ordet, rättat' }); assert.equal((await opencde.comments(c, pid, made.guid)).find((x) => x.guid === first.guid).comment, 'Första ordet, rättat');
      // The material behind a model: its brief and a picture as documents, and the topic that refers to them.
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='; const out = await D.require('data/model-material').upload(c, pid, doc, { brief: 'Ett hus.', name: 'Huset – 2.1', attachments: [{ name: 'fasad – söder.png', mediaType: 'image/png', data: png }] });
      const refs = await opencde.documentReferences(c, pid, out.topic.guid); log('references in 2.1: ' + short(refs, 900)); assert.deepEqual(refs.map((r) => r.document_guid).sort(), out.documents.map((d) => d.id).concat([doc]).sort(), short(refs, 900)); assert.ok(refs.some((r) => r.description === 'fasad – söder.png'), short(refs));
      const mine = spoken.filter((x) => x.includes('/bcf/2.1/')); assert.ok(mine.some((x) => x.startsWith('PUT')) && mine.filter((x) => x.startsWith('POST')).length >= 8, short(mine, 2000)); return `${mine.length} calls`;
    } finally { http.request = real; shut(); if (panel) { panel.destroy(); panel.el.remove(); } if (ds) await datasets.remove(ds.id).catch(() => null); }
  }, 300000);

  // ---- P-2532: what was left of it ----------------------------------------------------------------------------------------------
  test('opencde tasks live: the control plan goes from its own button through the review, a deviation related to its point, and nothing twice (P-2532)', async (assert) => {
    const ctx = await appCtx(); const plan = await D.ensure(['issues'], () => D.require('data/control-plan')); const kpl = D.require('api/families/kpl'); let ds = /** @type {any} */ (null);
    const pid = await ownProject('kontrollknapp', { officer: 'manager', inspector: 'editor' }, { template: 'kontrollplan-pbl' }); const NAME = 'Testa Testsson'; const MAIL = 'testa.testsson@example.com';
    try {
      const doc = String((await put('officer', 'Knapphuset', ifcFile(house()), pid)).container.document_id); ds = await fetched('officer', doc, pid); await waitFor(() => ctx.store.get().datasets.some((d) => d.id === ds.id), 10000, 'the model in the app');
      const wall = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(house()) || [])[1];
      const p = await plan.add(ds.id, { title: 'Tätskikt i våtrum', method: 'visual', who: NAME, stage: 'Före inbyggnad', properties: [3], requirement: 'BBR 6:5', elements: [wall] });
      await plan.addVerification(ds.id, p.guid, { result: 'fail', note: 'Ring ' + MAIL, who: NAME, date: '2026-12-22', files: [{ name: 'foto av golv.txt', type: 'text/plain', bytes: new TextEncoder().encode('Skarven') }] });
      const dev = await plan.addDeviation(ds.id, p.guid, { title: 'Skarven släpper', who: NAME });
      ctx.store.set({ selectedId: ds.id }); const commands = await D.ensure(['cde'], () => D.require('ui/datasets/server-commands')); await (await commands.list(ctx)).find((c) => c.id === 'control-plan').run();
      const card = () => started.root.querySelector('[data-card="control-plan"]'); const press = async (/** @type {string} */ what) => { const b = await waitFor(() => { const x = card() && card().querySelector(`[data-control-${what}] button`); return x && !x.disabled ? x : null; }, 30000, `the button ${what}: ` + started.root.textContent.slice(0, 500)); b.click(); };
      const review = () => waitFor(() => sel(document, 'dialog[open] [data-review-controlplan]'), 60000, 'the review: ' + (card() ? card().textContent.slice(0, 600) : ''));
      const end = async (/** @type {any} */ body, /** @type {string} */ label) => { const b = Array.from(body.closest('dialog').querySelectorAll('dm-button')).find((x) => x.textContent.trim() === label); assert.ok(b, label); /** @type {any} */ (b).querySelector('button').click(); };
      const done = async (/** @type {string} */ text) => waitFor(() => { const x = card() && (sel(card(), '[data-control-done]') || sel(card(), '.dm-card-said')); return x && x.textContent.includes(text) ? x.textContent : null; }, 90000, `"${text}"`).catch((err) => { throw new Error(err.message + ': ' + (card() ? (sel(card(), '.dm-card-said') || { textContent: 'nothing said' }).textContent : 'no card')); });
      const words = (/** @type {number} */ created, /** @type {number} */ same) => t('controlplan.sent', { created: String(created), updated: '0', same: String(same) });
      // Cancel sends nothing; the review says to whom, and offers what is to be done with names, words and attachments.
      await press('send'); const first = await review(); log('the review of the plan: ' + first.textContent.replace(/\s+/g, ' ').slice(0, 900));
      assert.ok(first.textContent.includes(who.officer.name) && first.textContent.includes('kontrollknapp') && ['who', 'texts', 'pictures'].every((k) => sel(first, `[data-review-points="${k}"]`)), first.textContent.slice(0, 900));
      await end(first, t('common.cancel')); await done(t('controlplan.send.cancelled')); assert.equal((await opencde.allTopics(who.officer, pid)).length, 0, 'Cancel sends nothing');
      await press('send'); await end(await review(), t('review.continue')); await done(words(2, 0));
      const topics = await opencde.allTopics(who.inspector, pid); assert.deepEqual(topics.map((x) => x.title).sort(), ['Skarven släpper', 'Tätskikt i våtrum'], short(topics, 1500));
      const point = topics.find((x) => x.title === 'Tätskikt i våtrum'); const wrong = topics.find((x) => x.title === 'Skarven släpper');
      assert.deepEqual((await opencde.relatedTopics(who.inspector, pid, wrong.guid)).map((x) => x.related_topic_guid), [point.guid], 'the deviation is related to its point'); assert.deepEqual(await opencde.relatedTopics(who.inspector, pid, point.guid), []);
      const comments = await opencde.comments(who.inspector, pid, point.guid); const held = [await kpl.properties(who.inspector, pid, point.guid), await kpl.properties(who.inspector, pid, wrong.guid)];
      const all = JSON.stringify([topics, comments, held]); log('what the server has of the plan: ' + all.slice(0, 1800)); assert.ok(!all.includes(NAME) && !all.includes(MAIL), 'neither the name nor the address went: ' + all); assert.equal(comments.length, 1);
      const refs = (await opencde.documentReferences(who.inspector, pid, point.guid)).filter((r) => r.description === 'foto av golv.txt'); assert.equal(refs.length, 1, 'the attachment'); assert.equal(new TextDecoder().decode(await opencde.bcfDocument(who.inspector, pid, refs[0].document_guid)), 'Skarven');
      const files = await opencde.topicFiles(who.inspector, pid, point.guid); assert.ok(files.length === 1 && String(files[0].reference || '').includes(doc), 'tied to the model\'s file: ' + short(files));
      const views = await opencde.api(who.inspector, `/bcf/3.0/projects/${enc(pid)}/topics/${enc(point.guid)}/viewpoints`); assert.ok(views.length === 1 && views[0].perspective_camera && JSON.stringify(await opencde.api(who.inspector, `/bcf/3.0/projects/${enc(pid)}/topics/${enc(point.guid)}/viewpoints/${enc(views[0].guid)}/selection`)).includes(wall), 'a view on its element, though the point was made without one: ' + short(views, 900));
      // Pressed again nothing is made and nothing is written; the statuses then come back by their own button.
      const before = asked.length; await press('send'); await end(await review(), t('review.continue')); await done(words(0, 2)); const writes = asked.slice(before).filter((r) => r.method !== 'GET' && /\/(bcf|kpl)\//.test(r.path)); assert.deepEqual(writes.map((r) => r.method + ' ' + r.path), [], 'nothing written the second time');
      await opencde.relateTopic(who.officer, pid, point, await opencde.extensions(who.officer, pid), wrong.guid); assert.deepEqual((await opencde.relatedTopics(who.officer, pid, point.guid)).map((x) => x.related_topic_guid), [wrong.guid]);
      const signed = await waitFor(async () => { const r = await plan.pull(who.officer, pid, ds.id); return r.verified ? r : null; }, 30000, 'the server\'s signature'); assert.equal(signed.failed, 0, short(signed)); assert.ok((await plan.get(ds.id, dev.guid)).server.related === point.guid);
      await press('pull'); await done(t('controlplan.pulled', { changed: '0', missing: '0' })); return 'sent by its button';
    } finally { shut(); if (ds) { ctx.store.set({ selectedId: null }); await ctx.shell.activate('hantera').catch(() => null); await datasets.remove(ds.id).catch(() => null); } }
  }, 360000);

  test('opencde tasks live: a type library goes to the person, the asset, the organisation and the project from the app, its next version too, and is read back (P-2532)', async (assert) => {
    const ctx = await appCtx(); const libraries = D.require('api/families/opencde-libraries'); const sending = await D.ensure(['share'], () => D.require('ui/share/library-send')); const made = /** @type {string[]} */ ([]); const mine = /** @type {string[]} */ ([]); const name = 'Väggtyper – prov ' + RUN;
    const admin = (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ json) => opencde.api(who.admin, '/admin/api' + path, { method, json });
    const org = await admin('POST', '/organisations', { name: 'Typkommunen ' + RUN }); const oid = String(org.organisation_id || org.id); const asset = await admin('POST', `/organisations/${enc(oid)}/assets`, { name: 'Typskolan' }); const aid = String(asset.asset_id || asset.id);
    for (const [n, role] of [['officer', 'manager'], ['inspection_manager', 'member']]) await admin('PUT', `/organisations/${enc(oid)}/members/${enc(shared.users[n])}`, { role });
    const pid = await ownProject('typer', { officer: 'manager', inspection_manager: 'editor' }); await admin('PUT', `/projects/${enc(pid)}/organisation`, { organisation_id: oid, asset_id: aid });
    const text = house(); const own = '1' + (/IFCWALLTYPE\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1].slice(1); const library = text.split("'0Dataspatium").join("'1Dataspatium");
    /** The dialogs answered as a person would: where, and as which library; the review as it stands. */
    const send = async (/** @type {string} */ lib, /** @type {string} */ model, /** @type {string} */ level, /** @type {string} */ as) => {
      const titles = /** @type {string[]} */ ([]); const set = (/** @type {any} */ body, /** @type {string} */ attr, /** @type {(list: any[]) => any} */ pick) => { const el = body.querySelector(`[${attr}]`); const list = el.options || Array.from(el.querySelectorAll('option')); const value = pick(Array.from(list)); assert.ok(value !== undefined, attr + ': ' + short(Array.from(list).map((o) => o.label || o.textContent))); const s = el.querySelector('select') || el; s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); };
      const open = async (/** @type {any} */ o) => { titles.push(o.title); if (o.title !== t('library.send.title')) return true; document.body.appendChild(o.body); try { const label = t('library.send.to.' + level, { name: level === 'asset' ? 'Typskolan' : level === 'organisation' ? 'Typkommunen ' + RUN : level === 'project' ? 'Provprojektet' : '' }); set(o.body, 'data-library-send-to', (l) => (l.find((x) => (x.label || x.textContent) === label) || {}).value); if (as) set(o.body, 'data-library-send-as', (l) => (l.find((x) => x.value === as) || {}).value); } finally { o.body.remove(); } return true; };
      const said = await sending.send(Object.assign({}, ctx, { ui: Object.assign({}, ctx.ui, { dialog: Object.assign({}, ctx.ui.dialog, { open }) }) }), lib, model); log(`a library to ${level}: ${said}; asked: ${titles.join(', ')}`); return said;
    };
    try {
      const doc = String((await put('officer', 'Typhuset', ifcFile(text), pid)).container.document_id); const model = await fetched('officer', doc, pid); made.push(model.id);
      const lib = await D.require('io/import').run(ifcFile(library, 'väggtyper.ifc'), { format: 'model' }, null, name); made.push(lib.id);
      const homes = await libraries.homes(who.officer, pid); assert.deepEqual(homes.map((x) => [x.level, x.name]), [['user', ''], ['asset', 'Typskolan'], ['organisation', 'Typkommunen ' + RUN]], short(homes));
      const kept = async (/** @type {string} */ level) => (await libraries.kept(who.officer, homes.find((x) => x.level === level))).filter((x) => x.name === name);
      for (const level of ['user', 'asset', 'organisation']) { await send(lib.id, model.id, level, ''); const there = await kept(level); assert.deepEqual(there.map((x) => x.version), [1], level + ': ' + short(there)); if (level === 'user') mine.push(there[0].id); }
      const again = (await kept('organisation'))[0]; await send(lib.id, model.id, 'organisation', again.id); assert.deepEqual((await kept('organisation')).map((x) => [x.id, x.version]), [[again.id, 2]], 'its next version, and no library more');
      // The project's own file is made its library where it lies.
      const kit = String((await put('officer', 'Projektets typer', ifcFile(library, 'projektets typer.ifc'), pid)).container.document_id); const inside = await fetched('officer', kit, pid); made.push(inside.id); await send(inside.id, model.id, 'project', '');
      assert.equal((await refused(libraries.publish(who.officer, pid, kit))).message, t('library.send.err.there'), 'once'); assert.equal((await refused(libraries.publish(who.inspection_manager, pid, doc))).message, t('library.send.err.role'), 'by a manager');
      assert.equal((await refused(libraries.upload(who.inspection_manager, homes[2], { name: 'Nej', fileName: 'nej.ifc', bytes: new TextEncoder().encode(library) }))).message, t('library.send.err.role'), 'a member adds nothing to the organisation');
      // Read back from the model, as Typer lists them: each with its types and its file.
      const all = await opencde.typeLibraries(who.officer, pid, doc); log('the libraries reached: ' + short(all, 2500)); const here = (/** @type {string} */ level) => all.filter((x) => x.level === level && (level === 'project' ? x.document_id === kit : x.name === name));
      for (const level of ['user', 'asset', 'organisation', 'project']) {
        const one = here(level); assert.equal(one.length, 1, level + ': ' + short(all, 1500)); const types = (await opencde.typeLibraryTypes(who.officer, pid, one[0].id, doc)).types; assert.ok(types.some((x) => x.guid === own), level + ': ' + short(types));
        const file = await opencde.typeLibraryFile(who.officer, one[0]); assert.ok(file && new TextDecoder().decode(file).includes(own), level + ': the file, checked against its sum');
      }
      const others = await opencde.typeLibraries(who.inspection_manager, pid, doc); assert.deepEqual(['user', 'asset', 'organisation', 'project'].map((l) => others.some((x) => x.level === l && (x.name === name || x.document_id === kit))), [false, true, true, true], 'another member reaches all but the person\'s own: ' + short(others, 1200));
      return `${all.length} libraries`;
    } finally { shut(); for (const id of mine) await opencde.api(who.officer, '/documents/1.0/users/me/type-libraries/' + enc(id), { method: 'DELETE' }).catch((err) => log('the library was not removed: ' + said(err))); for (const id of made) await datasets.remove(id).catch(() => null); }
  }, 360000);

  test('opencde tasks live: a manager connects the project to a repository at a forge from the panel and takes it away, and the server says no in the form\'s own words (P-2532)', async (assert) => {
    const manage = D.require('api/families/opencde-manage'); const pid = await ownProject('spegling', { officer: 'manager', inspection_manager: 'editor' }); const TOKEN = 'prov_' + RUN + '_paahittad'; const url = 'https://example.com/prov/hus.git'; const lines = /** @type {string[]} */ ([]);
    const ext = await manage.remoteExtension(who.officer); assert.deepEqual(ext && ext.hosts, ['example.com'], 'the run\'s server mirrors to a made-up host alone: ' + short(ext));
    const panel = D.require('ui/api/manage-panel').create({ connector: who.officer, log: (/** @type {string} */ m) => lines.push(m) }); document.body.appendChild(panel.el);
    try {
      await panel.start(); await waitFor(() => panel.state.projects.some((p) => p.project_id === pid), 30000, 'the projects managed: ' + panel.state.error); panel.select(pid); const form = await waitFor(() => !panel.state.busy && panel.state.projectId === pid && sel(panel.el, '[data-manage-remote="none"]'), 30000, 'the form: ' + panel.el.textContent.slice(0, 600)); assert.ok(form);
      sel(panel.el, '[data-manage-remote-token]').value = TOKEN; const day = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      assert.equal(await panel.connectRemote({ url, expires: day, maxFileMib: 50, ack: true }), true, panel.state.error);
      const now = await manage.remote(who.officer, ext, pid); log('the mirror: ' + short(now)); assert.deepEqual([now.url, now.maxFileBytes, String(now.expiresAt).slice(0, 10), now.pushed.length], [url, 50 * 1048576, day, 0], short(now)); assert.ok(['waiting', 'error'].includes(now.status), now.status);
      assert.ok(sel(panel.el, `[data-manage-remote="${panel.state.remote.status}"]`) && panel.el.textContent.includes('50 MiB'), panel.el.textContent.slice(0, 700)); assert.equal(sel(panel.el, '[data-manage-remote-token]'), null, 'no token in sight'); assert.ok(!JSON.stringify([panel.state, now, lines]).includes(TOKEN) && !panel.el.textContent.includes(TOKEN), 'the token is told nowhere');
      assert.equal(await panel.removeRemote({ confirmed: true }), true, panel.state.error); assert.equal(await manage.remote(who.officer, ext, pid), null); assert.ok(sel(panel.el, '[data-manage-remote="none"]'), 'the form again');
      // What the app's own form stops goes straight to the server here, and it says no as well; and an editor may not.
      const good = /** @type {any} */ (manage.remoteBody({ url, token: TOKEN, expires: day, maxFileMib: 50 }, ext)).body; for (const wrong of [{ url: 'https://example.org/prov/hus.git' }, { url: 'http://example.com/prov/hus.git' }, { token: 'kort' }, { acknowledged: false }]) { const no = await refused(manage.setRemote(who.officer, ext, pid, Object.assign({}, good, wrong))); assert.ok([400, 422].includes(no.status) && !String(no.message).includes(TOKEN), short(Object.keys(wrong)) + ': ' + said(no)); }
      const editor = await refused(manage.setRemote(who.inspection_manager, ext, pid, good)); assert.ok([403, 404].includes(editor.status), said(editor)); assert.equal(await manage.remote(who.officer, ext, pid), null, 'and nothing is connected'); return 'connected and taken away';
    } finally { shut(); panel.el.remove(); await manage.removeRemote(who.officer, ext, pid).catch(() => null); }
  }, 120000);

  test('opencde tasks live: over BCF API 2.1 an issue is tied to its model\'s file and related to another, and change proposals go as snippets and are approved (P-2532)', async (assert) => {
    const c = who.bcf21; assert.ok(c && opencde.bcfVersion(c) === '2.1', 'signed in over 2.1 by the test before'); const pid = await ownProject('bcf 2.1 filer', { officer: 'manager', inspection_manager: 'editor' }); let ds = /** @type {any} */ (null); const spoken = /** @type {string[]} */ ([]); const real = http.request; http.request = (/** @type {any} */ req) => { if (String(req.url).startsWith(BASE + '/bcf/')) spoken.push(String(req.method || 'GET') + ' ' + new URL(req.url).pathname); return real(req); };
    try {
      const text = house(); const doc = String((await put('officer', 'Filhuset', ifcFile(text), pid)).container.document_id); await checked(who.officer, doc, 1); const entry = await waitFor(async () => (await opencde.filesList(who.officer, pid)).find((f) => f.documentId === doc), 60000, 'the file'); ds = await opencde.importFile(who.officer, { project_id: pid, name: 'Prov' }, entry);
      const ext = await opencde.extensions(c, pid); const [one, two] = [await opencde.createTopic(c, pid, { title: 'Väggens läge' }), await opencde.createTopic(c, pid, { title: 'Dörrens läge' })];
      // The model's file: from its own header here, since 2.1 has no list of the project's files.
      const file = await opencde.modelFile(c, pid, ds.source.cde, D.require('data/bcf-xml').headerOf(await datasets.get(ds.id))[0]); const tied = await opencde.linkTopic(c, pid, one, ext, file); log('files in 2.1: ' + short([file, tied])); assert.equal(tied && tied.length, 1, short(tied));
      const files = await opencde.topicFiles(c, pid, one.guid); assert.deepEqual(files.map((f) => [f.file_name, f.ifc_project, 'filename' in f]), [[file.filename, file.ifc_project, false]], 'the name as 2.1 has it: ' + short(files)); assert.equal((await opencde.topicFiles(who.officer, pid, one.guid))[0].filename, file.filename, 'and as 3.0 has it');
      assert.equal(await opencde.relateTopic(c, pid, one, ext, two.guid), true); assert.equal(await opencde.relateTopic(c, pid, one, ext, two.guid), true); assert.deepEqual((await opencde.relatedTopics(c, pid, one.guid)).map((x) => x.related_topic_guid), [two.guid]);
      // Two proposals: a change set, and a whole file; each read back as its snippet, tried and approved.
      const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'/.exec(text) || [])[1]; const changeSet = { base: { document_id: doc, version_index: 1 }, provenance: { user: 'Dataspatium', ai_model: null, tool_call: null, created_at: new Date().toISOString() }, changes: [] };
      const ops = [{ tool: 'create_group', ifc_class: 'IfcGroup', name: 'Etapp 2.1', description: null, object_type: null, long_name: null, predefined_type: null, ids: [guid], parent: null, spatial: null, origin_port: null }];
      const p = await opencde.proposeChanges(c, pid, { title: 'Etapp 2.1', changeSet, ops, changesetId: crypto.randomUUID(), madeBy: ['hand'] }); const snippet = (/** @type {string} */ g) => opencde.api(c, `${opencde.bcfBase(c)}/projects/${enc(pid)}/topics/${enc(g)}/snippet`, { responseType: 'arraybuffer' }).then((/** @type {ArrayBuffer} */ b) => new TextDecoder().decode(b));
      const back = JSON.parse(await snippet(p.topic.guid)); assert.deepEqual([back.base.document_id, back.ops], [doc, ops], short(back));
      const trial = await opencde.proposalTrial(c, p.proposalUrl, { pollMs: 1000 }); assert.equal(trial.state, 'clean', short(trial, 900)); await opencde.approveProposal(who.officer, p.approveUrl, opencde.trialId(trial)); const second = await textOf(who.officer, doc, 2); assert.ok(second.includes('Etapp 2.1'), 'with the group'); await checked(who.officer, doc, 2);
      const whole = tagged(second, 'V11', 'V11-B'); const f = await opencde.proposeFile(c, pid, { title: 'Hela filen', bytes: new TextEncoder().encode(whole), fileName: 'filhuset.ifc', base: { document_id: doc, version_index: 2 }, patch: false }); assert.equal(await snippet(f.topic.guid), whole, 'the file as it went');
      const tried = await opencde.proposalTrial(c, f.proposalUrl, { pollMs: 1000 }); assert.equal(tried.state, 'clean', short(tried, 900)); await opencde.approveProposal(who.officer, f.approveUrl, opencde.trialId(tried)); assert.ok((await textOf(who.officer, doc, 3)).includes("'V11-B'"), 'version 3');
      const mine = spoken.filter((x) => x.includes('/bcf/2.1/')); assert.ok(['/files', '/related_topics', '/snippet'].every((x) => mine.some((y) => y.startsWith('PUT') && y.endsWith(x))), short(mine, 2000)); return `${mine.length} calls`;
    } finally { http.request = real; shut(); if (ds) await datasets.remove(ds.id).catch(() => null); }
  }, 420000);

  /** The fixture's house in metres instead of millimetres: every length a tenth of a hundredth of what it was, with the same STEP ids. @param {string} text */
  const inMetres = (text) => { const m = (/** @type {string} */ v) => String(Number(v) / 1000).replace(/^(-?\d+)$/, '$1.'); const nums = (/** @type {string} */ list) => list.split(',').map(m).join(',');
    const out = text.replace('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)', 'IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)').replace(/IFCCARTESIANPOINT\(\(([^)]*)\)\)/g, (_m, l) => `IFCCARTESIANPOINT((${nums(l)}))`).replace(/(IFCRECTANGLEPROFILEDEF\([^;]*?,)([\d.]+,[\d.]+)\)/g, (_m, a, l) => `${a}${nums(l)})`)
      .replace(/(IFCEXTRUDEDAREASOLID\([^;]*?,)([\d.]+)\)/g, (_m, a, l) => `${a}${m(l)})`).replace(/(IFCMATERIALLAYER\(#\d+,)([\d.]+)/g, (_m, a, l) => a + m(l)).replace(/(IFCBUILDINGSTOREY\([^;]*?\.ELEMENT\.,)([\d.]+)\)/g, (_m, a, l) => `${a}${m(l)})`).replace(/(IFCDOOR\([^;]*?'D\d+',)([\d.]+),([\d.]+)/g, (_m, a, x, y) => `${a}${m(x)},${m(y)}`);
    if (out === text || /\.MILLI\.,\.METRE\./.test(out)) throw new Error('the house is not in metres'); return out; };

  test('opencde tasks live: two versions in different units are compared in metres, a moved wall and a door with its wall, and a wall under a new GlobalId is one wall (P-1885, P-1908, P-2111)', async (assert) => {
    const plain = house({ walls: 3 }); const ref = (/** @type {RegExp} */ re) => (re.exec(plain) || [])[1];
    // The door stands in an opening of the wall that is moved.
    const [owner, holed, leaf, place] = [ref(/#(\d+)=\s*IFCOWNERHISTORY/), ref(/#(\d+)=\s*IFCWALL\([^;]*'V12',/), ref(/#(\d+)=\s*IFCDOOR\(/), ref(/#\d+=\s*IFCDOOR\('[^']{22}',#\d+,'[^']*',\$,\$,#(\d+)/)]; assert.ok(owner && holed && leaf && place, 'a wall and a door');
    const mm = plain.replace(/ENDSEC;\s*END-ISO/, () => `#91001=IFCOPENINGELEMENT('1ProvOppning0000000001',#${owner},'Hal',$,$,#${place},$,$,.OPENING.);\n#91002=IFCRELVOIDSELEMENT('1ProvVoidRel0000000001',#${owner},$,$,#${holed},#91001);\n#91003=IFCRELFILLSELEMENT('1ProvFillRel0000000001',#${owner},$,$,#91001,#${leaf});\nENDSEC;\nEND-ISO`); const metres = inMetres(mm); const turned = metres.replace('IFCCARTESIANPOINT((5.,0.,0.))', 'IFCCARTESIANPOINT((5.,0.25,0.))'); assert.ok(turned !== metres, 'a wall to move');
    const door = /IFCDOOR\('([^']{22})',(#\d+|\$),'([^']*)'/.exec(turned); assert.ok(door, 'a door'); const two = turned.replace(door[0], door[0].replace(`'${door[3]}'`, "'Entre'"));
    const wall = (/IFCWALL\('([0-9A-Za-z_$]{22})'[^;]*'V11',/.exec(two) || [])[1]; const anew = '3NyttIdProv00000000001'; const three = two.split(wall).join(anew);
    const doc = String((await put('officer', 'Två enheter ' + RUN, ifcFile(mm))).container.document_id); await checked(who.officer, doc, 1);
    await send('officer', doc, two, 1, 'I meter, en vägg flyttad'); await send('officer', doc, three, 2, 'En vägg skriven på nytt');
    const compared = (/** @type {number} */ a, /** @type {number} */ b) => opencde.whenReady(() => opencde.versionDiff(who.officer, doc, a, b), { mostSeconds: 180 }); const json = await compared(2, 1); log('the units and what moved: ' + short([json.by, json.unit_scale, json.changed.map((/** @type {any} */ e) => [e.type, e.name, e.moved, e.host, e.attributes.map((/** @type {any} */ x) => x.path)])], 2500));
    assert.deepEqual([json.unit_scale.a, json.unit_scale.b], [1, 0.001], 'metres against millimetres');
    const ds = await fetched('officer', doc); try {
      const diff = D.require('data/model-diff'); const { engine } = await datasets.ensureOpen(ds.id); const unit = ((ds.model && ds.model.units) || {}).LENGTHUNIT;
      const got = await diff.fromServer(engine, json, 'v1', {}, {}, unit); const moves = got.changed.filter((/** @type {any} */ e) => e.fields.some((/** @type {any} */ f) => f.name === 'placering'));
      assert.ok(moves.length >= 1 && moves.every((/** @type {any} */ e) => e.fields.find((/** @type {any} */ f) => f.name === 'placering').by === '0.000, 0.250, 0.000'), 'only what moved, and 0.25 m: ' + short(moves, 1500));
      assert.ok(moves.length < json.changed.filter((/** @type {any} */ e) => e.attributes.some((/** @type {any} */ x) => x.path === 'ObjectPlacement')).length, 'the numbers of every placement differ, and that is no move');
      const entre = got.changed.find((/** @type {any} */ e) => e.guid === door[1]); assert.ok(entre && /^IfcWall/.test(String(entre.hostName)) && entre.host, 'the door says which wall it is in: ' + short(entre));
      // The command says what the panel says (B-404), and the host by its name once the app holds the version.
      const commands = await D.ensure(['ai', 'cde'], () => D.require('data/commands')); const told = await commands.run('cde_compare_versions', { source: who.officer.id, project: shared.project, file: doc, a: 1, b: 2, limit: null }); assert.ok(told.ok, short(told, 1500));
      assert.deepEqual([told.result.counts.changed, told.result.changed.map((/** @type {any} */ e) => e.guid).sort()], [got.counts.changed, got.changed.map((/** @type {any} */ e) => e.guid).sort()], 'the panel\'s and the command\'s'); const leaf2 = told.result.changed.find((/** @type {any} */ e) => e.guid === door[1]); assert.equal(leaf2.host, entre.host);
      const renewed = await commands.run('cde_compare_versions', { source: who.officer.id, project: shared.project, file: doc, a: 2, b: 3, limit: null }); assert.deepEqual(renewed.result && renewed.result.new_guids.map((/** @type {any} */ e) => [e.guid, e.was]), [[anew, wall]], short(renewed, 1500));
      const last = await diff.fromServer(engine, await compared(3, 2), 'v2', {}, {}, unit);
      assert.deepEqual(last.renewed.map((/** @type {any} */ e) => [e.guid, e.guidThere, e.sure, e.why]), [[anew, wall, true, 'place']], 'one wall with a new GlobalId'); assert.deepEqual([last.counts.onlyHere, last.counts.onlyThere], [0, 0], short(last.counts));
      return `${moves.length} moved of ${json.changed.length}`;
    } finally { await datasets.remove(ds.id).catch(() => null); }
  }, 420000);

  test('opencde tasks live: a proposal is rejected with a reason and a comment from the list of proposals, taken back by the one who made it, and neither approved nor rejected after that (P-2437)', async (assert) => {
    const pid = shared.project; const text = house(); const guid = (/IFCWALL\('([0-9A-Za-z_$]{22})'[^;]*'V11',/.exec(text) || [])[1]; const doc = String((await put('officer', 'Avslag ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1);
    const caps = await opencde.capabilities(who.officer, { force: true }); assert.deepEqual(opencde.rejecting(caps), { reasons: ['wrong_solution', 'incomplete', 'conflicts', 'out_of_scope', 'other'], most: 2000 });
    const propose = async (/** @type {string} */ name, /** @type {string} */ to) => { const changeSet = { base: { document_id: doc, version_index: 1 }, provenance: { user: 'Dataspatium', ai_model: null, tool_call: null, created_at: new Date().toISOString() }, changes: [{ guid, attribute: 'Tag', op: 'set', old: 'V11', new: to }] };
      const p = await opencde.proposeChanges(who[name], pid, { title: to + ' ' + RUN, changeSet, changesetId: crypto.randomUUID() }); const trial = await opencde.proposalTrial(who[name], p.proposalUrl, { pollMs: 1000 }); assert.equal(trial.state, 'clean', short(trial, 900)); return { guid: String(p.topic.guid), p, trial }; };
    const first = await propose('inspection_manager', 'V11-X'); const own = await propose('officer', 'V11-Y'); const ds = await fetched('officer', doc); let list = /** @type {any} */ (null);
    try {
      const no = await refused(opencde.rejectProposal(who.inspector, pid, first.guid, { proposalId: opencde.trialId(first.trial), reason: 'other' })); assert.equal(no.status, 403, 'not for one who does not decide: ' + said(no));
      const wrong = await refused(opencde.rejectProposal(who.officer, pid, first.guid, { proposalId: 'another-trial', reason: 'other' })); assert.deepEqual([wrong.status, wrong.field], [409, 'proposal_id'], said(wrong));
      list = await proposalsOf(ds.id, first.guid); const at = (/** @type {string} */ id) => list.card.el.querySelector(`[data-proposal="${id}"]`); /** @type {any} */ (at(first.guid).querySelector('[data-proposal-reject] button')).click();
      const box = await waitFor(() => document.querySelector('dialog[open] [data-proposal-reject-dialog]'), 30000, 'the question why: ' + list.card.el.textContent.slice(0, 600)); /** @type {any} */ (box.querySelector('[data-reject-reason]')).value = 'incomplete'; /** @type {any} */ (box.querySelector('[data-reject-comment]')).value = 'Saknar brandklass på väggen';
      const dlg = /** @type {any} */ (box.closest('dialog')); Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button').click();
      await waitFor(() => at(first.guid) && at(first.guid).getAttribute('data-proposal-state') === 'rejected', 60000, 'rejected in the list: ' + list.card.state.error); const told = at(first.guid).textContent; log('the rejected one: ' + told.slice(0, 500));
      assert.ok(['officer', t('proposals.reason.incomplete'), 'Saknar brandklass på väggen', t('proposals.state.rejected')].every((x) => told.includes(x)) && !at(first.guid).querySelector('[data-proposal-approve], [data-proposal-reject]'), 'who, why and in which words: ' + told.slice(0, 900));
      const comments = await opencde.comments(who.inspection_manager, pid, first.guid); assert.ok(comments.some((/** @type {any} */ c) => /Saknar brandklass/.test(c.comment)), 'in the issue: ' + short(comments));
      for (const go of [() => opencde.rejectProposal(who.officer, pid, first.guid, { proposalId: opencde.trialId(first.trial), reason: 'other' }), () => opencde.approveProposal(who.officer, first.p.approveUrl, opencde.trialId(first.trial))]) { const err = await refused(go()); assert.deepEqual([err.status, err.reason], [409, 'already_rejected'], said(err)); }
      const taken = await list.card.reject(list.card.state.rows.find((/** @type {any} */ r) => String(r.topic_guid) === own.guid), { said: { reason: 'wrong_solution' } }); assert.deepEqual([taken && taken.state, taken && taken.rejected_by], ['rejected', 'officer'], 'the person\'s own: ' + list.card.state.error);
      assert.equal(Number(await latestVersion(doc)), 1, 'no version came of either'); return 'two rejected';
    } finally { if (list) list.close(); await datasets.remove(ds.id).catch(() => null); }
  }, 420000);

  test('opencde tasks live: two clients whose programs write other file names are merged, and the latest version\'s name holds, in the app as on the server (P-1981)', async (assert) => {
    const text = house({ walls: 4 }); const nameOf = (/** @type {string} */ x) => (/FILE_NAME\s*\(\s*'([^']*)'/.exec(x) || [])[1]; const named = (/** @type {string} */ x, /** @type {string} */ to) => x.replace(/(FILE_NAME\s*\(\s*)'[^']*'/, `$1'${to}'`);
    const doc = String((await put('officer', 'Filnamn ' + RUN, ifcFile(text))).container.document_id); await checked(who.officer, doc, 1); const a = named(tagged(text, 'V11', 'V11-A'), 'hus-a.ifc'); const b = named(tagged(text, 'V12', 'V12-B'), 'hus-b.ifc');
    await send('officer', doc, a, 1, 'A'); const bytes = (/** @type {string} */ x) => new TextEncoder().encode(x); const own = await D.require('data/ifc-merge').merge(bytes(text), bytes(b), bytes(a)); assert.ok(own.ok, short(own.conflicts, 600));
    const v = await send('inspection_manager', doc, b, 1, 'B'); assert.ok(Number(v.version_index) === 3 && v.merged, 'no clash over the name: ' + short(v, 900)); const after = await textOf(who.officer, doc, 3); assert.ok(after.includes("'V11-A'") && after.includes("'V12-B'"), 'both changes');
    log('the name after the merge: ' + [nameOf(after), nameOf(new TextDecoder().decode(own.bytes))].join(' | ')); assert.deepEqual([nameOf(after), nameOf(new TextDecoder().decode(own.bytes))], ['hus-a.ifc', 'hus-a.ifc'], 'the latest version\'s name'); return 'hus-a.ifc';
  }, 300000);

  test('opencde tasks live: a manager puts a document in the trash and takes it back, an editor may not, and a published one stays (P-2712)', async (assert) => {
    const pid = shared.project; const title = 'Kastas ' + RUN; const doc = String((await put('inspection_manager', title, new File(['rum,yta\nA,12\n'], 'kastas.csv', { type: 'text/csv' }))).container.document_id); const etag = async () => (await opencde.container(who.officer, pid, doc)).etag;
    const no = await refused(opencde.trashContainer(who.inspection_manager, pid, doc, { etag: await etag() })); assert.equal(no.status, 403, 'an editor: ' + said(no)); const stale = await refused(opencde.trashContainer(who.officer, pid, doc, { etag: '"gammal"' })); assert.equal(stale.status, 412, 'not as it was read: ' + said(stale));
    await opencde.trashContainer(who.officer, pid, doc, { etag: await etag(), reason: 'Fel fil' }); const there = (await opencde.trashOf(who.officer, pid)).find((x) => x.document_id === doc); log('in the trash: ' + short(there)); assert.ok(there && there.title === title && there.reason === 'Fel fil' && there.trashed_by === 'officer', short(there));
    assert.ok(!(await opencde.filesList(who.officer, pid)).some((f) => f.documentId === doc), 'gone from the project\'s files'); await opencde.restoreContainer(who.officer, pid, doc);
    assert.ok(!(await opencde.trashOf(who.officer, pid)).some((x) => x.document_id === doc) && (await opencde.filesList(who.officer, pid)).some((f) => f.documentId === doc), 'back again');
    const opts = shared.status ? { status: shared.status } : {}; await opencde.transitionContainer(who.inspection_manager, pid, doc, 'shared', opts); await opencde.transitionContainer(who.officer, pid, doc, 'published', opts);
    const kept = await refused(opencde.trashContainer(who.officer, pid, doc, { etag: await etag() })); assert.deepEqual([kept.status, kept.reason], [409, 'published'], said(kept)); return 'there and back';
  }, 180000);

  always('opencde tasks live: every change set and patch sent has the form of the server\'s own two JSON Schemas, read without a token (P-2517)', async (assert) => {
    const caps = await opencde.capabilities(who.officer); const ext = caps.extensions.ifc_changes; const at = (/** @type {string} */ u) => (/^https?:/.test(u) ? u : BASE + u);
    const read = async (/** @type {string} */ u) => { const res = await fetch(at(u)); const j = await res.json(); assert.ok(res.ok && /2020-12/.test(String(j.$schema)) && String(j.$id).endsWith(new URL(at(u)).pathname), u + ': ' + res.status + ' ' + short(j)); return j; };
    const forms = { change: await read(ext.schema), patch: await read(ext.patch_schema) };
    const NOTES = new Set(['$schema', '$id', '$defs', '$ref', 'title', 'description', 'default', 'examples', 'example', 'deprecated', 'format', 'discriminator', '$comment', 'readOnly', 'writeOnly']); const unknown = new Set(); const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b);
    const kindOf = (/** @type {any} */ v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v); const isA = (/** @type {any} */ v, /** @type {string} */ k) => (k === 'integer' ? typeof v === 'number' && Number.isInteger(v) : k === kindOf(v));
    /** What a value breaks of a schema, all of 2020-12 that the two use; a word of a schema this does not know is told, never passed over. @returns {string[]} */
    const breaks = (/** @type {any} */ v, /** @type {any} */ s, /** @type {any} */ root, /** @type {string} */ where) => {
      if (s === true || s === undefined) return []; if (s === false) return [where + ': not allowed']; const bad = /** @type {string[]} */ ([]); const say = (/** @type {string} */ x) => bad.push(`${where}: ${x}`); const go = (/** @type {any} */ x, /** @type {any} */ y, /** @type {string} */ w) => breaks(x, y, root, w);
      if (s.$ref) bad.push(...go(v, String(s.$ref).slice(2).split('/').reduce((o, k) => (o || {})[k.replace(/~1/g, '/').replace(/~0/g, '~')], root) || false, where));
      const object = kindOf(v) === 'object'; const array = Array.isArray(v); const text = typeof v === 'string'; const number = typeof v === 'number'; const long = text ? Array.from(v).length : 0;
      for (const [k, x] of Object.entries(s)) {
        if (NOTES.has(k) || k === 'then' || k === 'else') continue;
        if (k === 'type') { if (![].concat(x).some((y) => isA(v, y))) say(`${kindOf(v)} for ${[].concat(x).join(' or ')}`); } else if (k === 'enum') { if (!x.some((y) => same(y, v))) say('not one of its values: ' + short(v, 60)); } else if (k === 'const') { if (!same(x, v)) say('not ' + short(x, 60)); }
        else if (k === 'pattern') { if (text && !new RegExp(x, 'u').test(v)) say('not in the pattern ' + String(x).slice(0, 80)); } else if (k === 'minLength') { if (text && long < x) say('too short'); } else if (k === 'maxLength') { if (text && long > x) say('too long'); }
        else if (k === 'minimum') { if (number && v < x) say('under ' + x); } else if (k === 'maximum') { if (number && v > x) say('over ' + x); } else if (k === 'exclusiveMinimum') { if (number && v <= x) say('not over ' + x); } else if (k === 'exclusiveMaximum') { if (number && v >= x) say('not under ' + x); } else if (k === 'multipleOf') { if (number && !Number.isInteger(v / x)) say('no multiple of ' + x); }
        else if (k === 'required') { if (object) for (const y of x) if (!(y in v)) say('lacks ' + y); } else if (k === 'properties') { if (object) for (const [y, z] of Object.entries(x)) if (y in v) bad.push(...go(v[y], z, where + '.' + y)); }
        else if (k === 'patternProperties') { if (object) for (const [y, z] of Object.entries(x)) for (const n of Object.keys(v)) if (new RegExp(y, 'u').test(n)) bad.push(...go(v[n], z, where + '.' + n)); }
        else if (k === 'additionalProperties') { if (object) for (const n of Object.keys(v)) if (!(s.properties && n in s.properties) && !Object.keys(s.patternProperties || {}).some((y) => new RegExp(y, 'u').test(n))) bad.push(...go(v[n], x, where + '.' + n)); }
        else if (k === 'propertyNames') { if (object) for (const n of Object.keys(v)) bad.push(...go(n, x, where + '.' + n)); } else if (k === 'minProperties') { if (object && Object.keys(v).length < x) say('too few fields'); } else if (k === 'maxProperties') { if (object && Object.keys(v).length > x) say('too many fields'); }
        else if (k === 'prefixItems') { if (array) x.forEach((/** @type {any} */ y, /** @type {number} */ i) => { if (i < v.length) bad.push(...go(v[i], y, `${where}[${i}]`)); }); } else if (k === 'items') { if (array) v.slice((s.prefixItems || []).length).forEach((y, i) => { if (bad.length < 50) bad.push(...go(y, x, `${where}[${i + (s.prefixItems || []).length}]`)); }); }
        else if (k === 'minItems') { if (array && v.length < x) say('too few'); } else if (k === 'maxItems') { if (array && v.length > x) say('too many'); } else if (k === 'uniqueItems') { if (x && array && new Set(v.map((y) => JSON.stringify(y))).size !== v.length) say('one of them twice'); }
        else if (k === 'allOf') { for (const y of x) bad.push(...go(v, y, where)); } else if (k === 'anyOf' || k === 'oneOf') { const all = x.map((/** @type {any} */ y) => go(v, y, where)); const hits = all.filter((y) => !y.length).length; if (!hits) bad.push(...all.sort((a, b) => a.length - b.length)[0]); else if (k === 'oneOf' && hits > 1) say('more than one of the forms'); }
        else if (k === 'not') { if (!go(v, x, where).length) say('of the form it must not have'); } else if (k === 'if') bad.push(...go(v, go(v, x, where).length ? s.else : s.then, where)); else if (k === 'dependentRequired') { if (object) for (const [y, z] of Object.entries(x)) if (y in v) for (const n of z) if (!(n in v)) say(`${y} without ${n}`); } else unknown.add(k);
      }
      return bad;
    };
    // The check finds a fault put there on purpose, before it is trusted with what was sent.
    const sent = asked.filter((r) => r.body && typeof r.body === 'object' && ['POST', 'PUT'].includes(r.method)); const patches = sent.filter((r) => r.body.form === 'dataregium-ifc-patch/1'); const changes = sent.filter((r) => !r.body.form && r.body.base && r.body.provenance && Array.isArray(r.body.changes));
    const bad = /** @type {string[]} */ ([]); const known = /** @type {string[]} */ ([]);
    for (const [what, list, form] of /** @type {Array<[string, any[], any]>} */ ([['change set', changes, forms.change], ['patch', patches, forms.patch]])) for (const r of list) { const x = breaks(r.body, form, form, what); if (x.length) (r.status >= 200 && r.status < 300 ? bad : known).push(`${r.method} ${r.path.replace(/[0-9a-f-]{32,}/g, '{id}')} answered ${r.status}: ${x.slice(0, 4).join('; ')}`); }
    log(`held against the two schemas: ${changes.length} change sets, ${patches.length} patches; to ${Array.from(new Set(changes.concat(patches).map((r) => r.method + ' ' + r.path.replace(/[0-9a-f-]{32,}/g, '{id}')))).join('; ')}`); for (const x of known) log('refused by the server, and not in the form: ' + x);
    assert.deepEqual(Array.from(unknown), [], 'words of the schemas that are not checked here'); assert.deepEqual(bad, [], 'taken by the server but not in its own form');
    if (changes.length) { const one = changes.find((r) => r.status < 300).body; assert.ok(breaks(Object.assign({}, one, { fel: 1 }), forms.change, forms.change, 'x').length && breaks(Object.assign({}, one, { base: {} }), forms.change, forms.change, 'x').length, 'a field too many and one too few are found'); }
    if (patches.length) { const one = patches.find((r) => r.status < 300).body; assert.ok(breaks(Object.assign({}, one, { lines: [['1', null]] }), forms.patch, forms.patch, 'x').length && breaks(Object.assign({}, one, { result_sha256: 'X' }), forms.patch, forms.patch, 'x').length, 'a text for a number and a sum that is none are found'); }
    // Only the steps that are refused on purpose, a tool and a field the server does not know (P-306), may be out of the form.
    assert.ok(known.length <= 2, short(known, 3000)); if (!GRAPH && !NAMES && !RUNS) assert.ok(changes.length >= 5 && patches.length >= 3, `${changes.length} change sets and ${patches.length} patches`); return `${changes.length} and ${patches.length}`;
  }, 60000);

  always('opencde tasks live: what was sent as JSON has a number where the server\'s API document says number, and true or false where it says boolean (P-2353)', async (assert) => {
    const api = await helper('/openapi', {}); assert.ok(api.paths, 'the API document');
    const paths = Object.keys(api.paths).map((path) => ({ path, re: new RegExp('^' + path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+') + '$'), holes: (path.match(/\{/g) || []).length })).sort((a, b) => a.holes - b.holes);
    const at = (/** @type {any} */ s) => { let x = s; for (let n = 0; x && x.$ref && n < 9; n++) x = String(x.$ref).slice(2).split('/').reduce((o, k) => o && o[k], api); return x; };
    /** What is wrong in a value under a schema, as far as numbers and true or false go; with a choice of schemas, only when none takes it. */
    const wrong = (/** @type {any} */ v, /** @type {any} */ schema, /** @type {string} */ where, /** @type {number} */ deep = 0) => {
      const s = at(schema); if (!s || v === undefined || v === null || deep > 12) return [];
      for (const k of ['anyOf', 'oneOf']) if (Array.isArray(s[k])) { const all = s[k].map((/** @type {any} */ x) => ({ x: at(x), bad: wrong(v, x, where, deep + 1) })).filter((/** @type {any} */ y) => !y.x || y.x.type !== 'null'); return all.some((/** @type {any} */ y) => !y.bad.length) ? [] : (all[0] || { bad: [] }).bad; }
      if (Array.isArray(s.allOf)) return s.allOf.flatMap((/** @type {any} */ x) => wrong(v, x, where, deep + 1));
      const types = [].concat(s.type || []); const is = Array.isArray(v) ? 'array' : typeof v; const fits = !types.length || types.some((k) => (k === 'integer' ? is === 'number' && Number.isInteger(v) : k === is));
      if (!fits) return [`${where}: ${is} for ${types.join(' or ')}`];
      if (is === 'object') return Object.entries(v).flatMap(([k, x]) => wrong(x, (s.properties && s.properties[k]) || (typeof s.additionalProperties === 'object' ? s.additionalProperties : null), where + '.' + k, deep + 1));
      return is === 'array' && s.items ? v.slice(0, 200).flatMap((/** @type {any} */ x, /** @type {number} */ i) => wrong(x, s.items, `${where}[${i}]`, deep + 1)) : [];
    };
    const tried = new Map(); const loose = new Set(); const bad = /** @type {string[]} */ ([]);
    for (const r of asked) {
      if (!['POST', 'PUT', 'PATCH'].includes(r.method) || r.body === undefined) continue;
      const hit = paths.find((p) => p.re.test(r.path) && api.paths[p.path][r.method.toLowerCase()]); const op = hit && api.paths[hit.path][r.method.toLowerCase()]; const content = op && at(op.requestBody) && at(op.requestBody).content; const schema = content && content['application/json'] && content['application/json'].schema;
      const key = r.method + ' ' + (hit ? hit.path : r.path.replace(/[0-9a-f-]{32,}/g, '{id}')); const one = schema && at(schema);
      if (!one || !(one.properties || one.anyOf || one.oneOf || one.allOf || one.items || one.type !== 'object')) { loose.add(key); continue; }
      tried.set(key, (tried.get(key) || 0) + 1); bad.push(...wrong(r.body, schema, key));
    }
    log(`held against the document: ${tried.size}: ${Array.from(tried.keys()).join('; ')}`); log(`without a form in the document: ${loose.size}: ${Array.from(loose).join('; ')}`);
    const rest = paths.flatMap((p) => ['post', 'put', 'patch'].filter((m) => api.paths[p.path][m] && !/^\/(admin|mcp|signin|scim)/.test(p.path)).map((m) => m.toUpperCase() + ' ' + p.path)).filter((k) => !tried.has(k) && !loose.has(k)); for (let n = 0; n < rest.length; n += 25) log(`not sent here (${rest.length}): ${rest.slice(n, n + 25).join('; ')}`);
    assert.deepEqual(Array.from(new Set(bad)), []); assert.ok(tried.size >= (GRAPH || NAMES || RUNS ? 1 : 10), 'enough was held against it: ' + tried.size); return `${tried.size} forms`;
  }, 60000);

  runTest('opencde tasks live: the steps in Ändringar run on the server, which says itself that they may: tried, stopped, proposed and approved, and the version taken home (P-2108)', async (assert) => {
    const pid = shared.project; const runs = D.require('data/ifc-runs'); const sizes = D.require('data/model-size'); const most = sizes.LIMITS.change; let panel = /** @type {any} */ (null); let ds = /** @type {any} */ (null);
    const may = await runs.may(who.officer, pid); log('runs: ' + short(may)); assert.ok(may && may.allowed && may.change.bytes > 0 && may.check.bytes > 0 && may.most > 0 && may.orderBytes > 0, 'the server says yes, with its limits: ' + short(may));
    const made = await put('officer', 'Körning ' + RUN, ifcFile(house())); const doc = String(made.container.document_id); await checked(who.officer, doc, 1);
    try {
      await another(pid, false); // One approves one's own here, as a project may have it.
      ds = await fetched('officer', doc);
      panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: (/** @type {string} */ m) => log('panel: ' + m) }, ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [], trash: [] }), set: () => {} } }, { datasetId: ds.id, preview: async () => {} });
      document.body.appendChild(panel.el); panel.setMode('change'); await waitFor(() => panel.state.cde && panel.state.changeset, 60000, 'the panel knows where the model comes from');
      const wall = Number((await (await datasets.ensureOpen(ds.id)).engine.exec("select id from data where typ like 'IfcWall%' limit 1"))[0].values[0][0]);
      const added = D.require('ai/write-tools').call(panel.state.changeset, 'set_properties', { ids: [wall], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI60' }, { name: 'Reference', value: 'Fråga prov@example.com' }] }, { by: 'hand' }); assert.ok(typeof added.error !== 'string', short(added));
      // The model is taken for one too large for the browser: Python never starts, and the server is asked.
      sizes.LIMITS.change = 10; await panel.preview(); assert.ok(panel.state.error, 'too large here'); const q = (/** @type {string} */ s) => panel.el.querySelector(s); const press = (/** @type {string} */ s) => q(s).querySelector('button').click();
      await waitFor(() => q('[data-server-run-offer="yes"]'), 60000, 'the offer: ' + panel.el.textContent.slice(0, 900));
      const answer = async (/** @type {string} */ what) => { const dlg = await waitFor(() => document.querySelector('dialog[open]'), 60000, what); log(what + ': ' + dlg.textContent.replace(/\s+/g, ' ').slice(0, 500)); const pick = /** @type {any} */ (dlg.querySelector('[data-review-server-choice]')); if (pick) { pick.value = 'replace'; pick.dispatchEvent(new Event('change', { bubbles: true })); } /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button')).click(); await waitFor(() => !dlg.isConnected || !dlg.open, 30000, what + ' closed'); };
      const over = async (/** @type {string} */ what) => { await waitFor(() => { const el = q('[data-server-run]'); return (el && !['queued', 'running'].includes(el.getAttribute('data-server-run'))) || q('[data-server-run-error]'); }, 240000, what); assert.ok(!q('[data-server-run-error]'), what + ': ' + (q('[data-server-run-error]') || {}).textContent); return q('[data-server-run]').getAttribute('data-server-run'); };
      // Avbryt in the panel, while two others stand before it in the queue; then the same steps anew.
      const cde = { documentId: doc, versionIndex: 1 }; const guid = (/IFCWALL\('([^']{22})'/.exec(house()) || [])[1]; const order = async (/** @type {string} */ name) => runs.order(who.officer, pid, { kind: 'change', propose: false, change_set: await runs.changeSetOf(who.officer, { cde, user: 'prov', ops: [{ tool: 'set_attributes', items: [{ id: guid, description: name }] }] }) });
      await order('Före 1'); await order('Före 2'); press('[data-server-run-start]'); await answer('the question'); await answer('the review');
      await waitFor(() => q('[data-server-run-stop]'), 60000, 'Avbryt'); log('stopped in the panel at: ' + q('[data-server-run]').textContent); press('[data-server-run-stop]'); assert.equal(await over('the stop'), 'cancelled'); assert.equal((await opencde.documentVersions(who.officer, [doc])).length, 1, 'nothing made'); press('[data-server-run-close]');
      await waitFor(() => q('[data-server-run-start]'), 60000, 'the offer again'); press('[data-server-run-start]'); await answer('the question'); await waitFor(() => q('[data-server-run]'), 60000, 'the second order, with the review answered before'); assert.equal(await over('the trial'), 'done');
      assert.equal(q('[data-server-run-trial]') && q('[data-server-run-trial]').getAttribute('data-server-run-trial'), 'clean', panel.el.textContent.slice(-900)); log('trial: ' + q('[data-server-run-part]').textContent);
      assert.equal((await opencde.documentVersions(who.officer, [doc])).length, 1, 'the document is as it was');
      press('[data-server-run-propose]'); await answer('the words'); await new Promise((r) => setTimeout(r, 1000)); if (document.querySelector('dialog[open]')) await answer('the review'); // answered for the server above: not asked again
      const p = await waitFor(() => (q('[data-server-run-error]') ? { error: q('[data-server-run-error]').textContent } : panel.state.proposed), 240000, 'the proposal'); assert.ok(p && p.guid, short(p)); const trial = await waitFor(() => (p.trial && !['queued', 'running'].includes(p.trial.state) ? p.trial : null), 180000, 'the proposal\'s trial'); assert.equal(trial.state, 'clean', short(trial, 1500));
      await panel.approveOnServer({ confirmed: true }); assert.equal(panel.state.error || '', '', 'approved'); assert.equal(p.approved && p.approved.index, 2, short(p.approved));
      const two = await textOf(who.officer, doc, 2); assert.ok(two.includes("'FireRating'") && two.includes('EI60') && !two.includes('prov@example.com'), 'version 2 has the step, and a code where the address was');
      const take = await waitFor(() => panel.el.querySelector('[data-ai-adopt-server] button'), 5000, 'the button that fetches the version'); take.click(); await waitFor(() => p.adopted && !panel.state.approvingServer, 120000, 'the version as the model: ' + panel.state.error);
      const home = new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes); assert.ok(home.includes('EI60'), 'taken home, though the model is too large to change here');
      // A run is stopped by the one who ordered it, wherever it has come.
      const first = await order('Ett'); const second = await order('Två'); log('queued: ' + short([first, second], 700)); await runs.cancel(who.officer, pid, second.run_id); const gone = await runs.get(who.officer, pid, second.run_id); assert.equal(gone.state, 'cancelled', short(gone));
      const kept = await runs.follow(who.officer, pid, first.run_id, { pollMs: 500 }); assert.equal(kept.state, 'done', short(kept));
      // The run of one person is nobody else's.
      const other = await refused(runs.get(who.inspection_manager, pid, first.run_id)); assert.ok([403, 404].includes(other.status), said(other));
      // One who may not write in the project is told so by the server, before and at the order.
      const less = await runs.may(who.developer, pid); log('a contributor: ' + short(less)); if (!less.allowed) { assert.equal(less.reason, 'role'); const no = await refused(runs.order(who.developer, pid, { kind: 'check', document_id: doc, version_index: 1 })); assert.equal(no.status, 403, said(no)); assert.equal(runs.refusal(no), t('serverrun.no.role')); }
      return 'tried, proposed, approved, stopped';
    } finally { sizes.LIMITS.change = most; await another(pid, true); document.querySelectorAll('dialog[open]').forEach((x) => /** @type {any} */ (x).close()); if (panel) { panel.destroy(); panel.el.remove(); } if (ds) await datasets.remove(ds.id).catch(() => null); }
  }, 1200000);

  runTest('opencde tasks live: a run is stopped in the middle of its work: no version is made of it, its issue stays untried, and the next one gets its turn (P-2519)', async (assert) => {
    const pid = shared.project; const runs = D.require('data/ifc-runs'); const text = house({ walls: 6000, name: 'stort.ifc' }); const guid = (/IFCWALL\('([^']{22})'/.exec(text) || [])[1];
    const doc = String((await put('officer', 'Avbryts ' + RUN, ifcFile(text, 'stort.ifc'))).container.document_id); await checked(who.officer, doc, 1, null, 600000);
    const order = async (/** @type {string} */ name, /** @type {string} */ of, /** @type {string} */ id) => runs.order(who.officer, pid, { kind: 'change', propose: true, title: name + ' ' + RUN, change_set: await runs.changeSetOf(who.officer, { cde: { documentId: of, versionIndex: 1 }, user: 'prov', ops: [{ tool: 'set_attributes', items: [{ id, description: name }] }] }) });
    const small = String((await put('officer', 'Efter ' + RUN, ifcFile(house()))).container.document_id); await checked(who.officer, small, 1);
    const topics = async () => (await opencde.topics(who.officer, pid, { $top: 500 })).length; const before = await topics();
    const first = await order('Mitt i', doc, guid); const next = await order('Sedan', small, (/IFCWALL\('([^']{22})'/.exec(house()) || [])[1]); const seen = /** @type {string[]} */ ([]); const t0 = performance.now();
    for (;;) { const r = await runs.get(who.officer, pid, first.run_id); if (seen[seen.length - 1] !== r.state) seen.push(r.state); if (r.state !== 'queued') break; if (performance.now() - t0 > 240000) break; await new Promise((go) => setTimeout(go, 100)); }
    assert.equal(seen[seen.length - 1], 'running', 'caught at its work: ' + short(seen)); await new Promise((go) => setTimeout(go, 700)); await runs.cancel(who.officer, pid, first.run_id); const t1 = performance.now();
    const gone = await waitFor(async () => { const r = await runs.get(who.officer, pid, first.run_id); return r.state === 'running' ? null : r; }, 60000, 'the end of it'); assert.equal(gone.state, 'cancelled', short(gone)); log(`stopped after ${Math.round(t1 - t0)} ms of ${short(seen)}, told ${Math.round(performance.now() - t1)} ms later`);
    const kept = await runs.follow(who.officer, pid, next.run_id, { pollMs: 500 }); assert.equal(kept.state, 'done', 'the next: ' + short(kept)); assert.equal((await runs.get(who.officer, pid, first.run_id)).state, 'cancelled', 'and it stays stopped');
    assert.equal((await opencde.documentVersions(who.officer, [doc])).length, 1, 'no version'); assert.equal(await topics(), before + 2, 'an issue each: the stopped one\'s stays, as the app says');
    const left = (await opencde.topics(who.officer, pid, { $top: 500 })).find((/** @type {any} */ x) => x.title === 'Mitt i ' + RUN); assert.ok(left, 'the stopped one\'s issue'); const end = await opencde.api(who.officer, `${opencde.bcfBase(who.officer)}/projects/${pid}/topics/${left.guid}/ifc-proposal`); assert.equal(end.state, 'failed', 'never clean, so never approved: ' + short(end)); log('the stopped one: ' + short(end)); return seen.join(', ');
  }, 1500000);

  runTest('opencde tasks live: a version is checked again on the server from the list of files, without being fetched (P-2108)', async (assert) => {
    const doc = String((await put('officer', 'Kontroll ' + RUN, ifcFile(house()))).container.document_id); await checked(who.officer, doc, 1);
    const open = D.require('ui/share/server-run').openCheck({ connectorId: who.officer.id, projectId: shared.project, documentId: doc, versionIndex: 1 }, 'provhus.ifc');
    try {
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 30000, 'the dialog'); await waitFor(() => dlg.querySelector('[data-server-run-check-start]'), 60000, 'the button: ' + dlg.textContent); dlg.querySelector('[data-server-run-check-start]').querySelector('button').click();
      const found = await waitFor(() => dlg.querySelector('[data-server-run-found], .dm-error'), 240000, 'what it found'); assert.ok(found.hasAttribute('data-server-run-found'), found.textContent); log('the check: ' + dlg.textContent.replace(/\s+/g, ' ').slice(0, 700));
      /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button')).click(); await open; return 'checked';
    } finally { document.querySelectorAll('dialog[open]').forEach((x) => /** @type {any} */ (x).close()); }
  }, 600000);

  // How large a model the server changes and checks, measured (P-2108): &cderuns=<MB>, by itself, on a machine of GitHub's.
  largeTest(`opencde tasks live: a model of ${LARGE} MB is changed and checked on the server`, async (assert) => {
    const { bridge } = D.require('data/python-bridge'); await bridge.start(); await waitFor(() => bridge.state !== 'busy', 600000, 'Python'); await D.assets.loadScript('fixtures/facility.js'); const facility = D.require('tests/fixtures/facility'); const runs = D.require('data/ifc-runs'); const pid = shared.project;
    const { parts, roads } = facility.many(await facility.road(), LARGE); const guid = (/IFCKERB\('([^']{22})'/.exec(await parts[1].text()) || [])[1]; assert.ok(guid, 'a kerb'); const file = new File(parts, `anlaggning-${LARGE}.ifc`, { type: 'application/x-step' });
    const may = await runs.may(who.officer, pid); log(`${LARGE} MB: ${roads} vägar, ${Math.round(file.size / 1e6)} MB; servern ${short(may)}`); assert.ok(may && may.allowed && may.change.bytes >= file.size, 'the server takes the file');
    const timed = async (/** @type {string} */ what, /** @type {() => Promise<any>} */ work) => { log(`${LARGE} MB: ${what} börjar`); const from = performance.now(); const out = await work(); log(`${LARGE} MB: ${what} ${Math.round((performance.now() - from) / 1000)} s ${short(out && out.state ? { state: out.state, error: out.error, started_at: out.started_at, finished_at: out.finished_at, trial: out.trial && { state: out.trial.state, applied: out.trial.applied, error_count: out.trial.error_count } } : '', 900)}`); return out; };
    const made = await timed('uppladdning', () => put('officer', 'Stor ' + LARGE, file)); const doc = String(made.container.document_id);
    // The upload's own check goes first in the same queue.
    await timed('serverns kontroll vid uppladdningen', () => checked(who.officer, doc, 1, null, 3600000)).catch((err) => log(`${LARGE} MB: kontrollen vid uppladdningen: ${said(err)}`));
    const changed = await timed('ändring', async () => { const run = await runs.order(who.officer, pid, { kind: 'change', propose: false, change_set: await runs.changeSetOf(who.officer, { cde: { documentId: doc, versionIndex: 1 }, user: 'prov', ops: [{ tool: 'set_attributes', items: [{ id: guid, description: 'Prov' }] }] }) }); return runs.follow(who.officer, pid, run.run_id); });
    const again = await timed('kontroll', async () => runs.follow(who.officer, pid, (await runs.order(who.officer, pid, { kind: 'check', document_id: doc, version_index: 1 })).run_id));
    assert.deepEqual([changed.state, again.state], ['done', 'done'], short([changed, again], 1500)); return 'measured';
  }, 9000000);

  always('opencde tasks live: cleanup', async () => {
    http.request = plainRequest;
    for (const c of Object.values(who).concat(shared.base ? [shared.base] : [])) {
      try { await opencde.logout(c); } catch (err) { log('not signed out: ' + said(err)); }
      await connectors.remove(c.id).catch(() => null);
    }
    if (started) { if (started.shell.destroy) started.shell.destroy(); started.root.remove(); }
    return 'signed out';
  }, 60000);
})();
