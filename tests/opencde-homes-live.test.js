// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model with two homes against two real Dataregium servers started for the run (P-2333; tools/check_dataregium.py): the own one on
 * 127.0.0.1 and the shared one under a name of its own, which the app takes for a server on the net. Spara på den egna servern makes a
 * document and then versions, the document's description says which shared one it belongs to, a second copy fetched from the own server has
 * both homes, Hämta in det senaste joins the shared version without and with a clash, and the changes go as a proposal that another person
 * approves. Served over http and given ?cdehomes=1&cde=<own>&cdeclient=<id>&cdehelper=<helper>&cdeshared=<shared>&cdesharedclient=<id>&cdesharedhelper=<helper>,
 * with python=1 for the proposal; otherwise it is skipped. Never against servers that others use.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search);
  const given = (/** @type {string} */ name) => (params.get(name) || '').replace(/\/+$/, '');
  const OWN = { base: given('cde'), client: given('cdeclient'), helper: given('cdehelper') };
  const SHARED = { base: given('cdeshared'), client: given('cdesharedclient'), helper: given('cdesharedhelper') };
  const LOCAL = /^http:\/\/127\.0\.0\.1(:\d+)?$/;
  if (params.get('cdehomes') !== '1' || !LOCAL.test(OWN.base) || !/^https:\/\/[a-z]+\.test(:\d+)?$/.test(SHARED.base) || ![OWN.helper, SHARED.helper].every((x) => LOCAL.test(x)) || !OWN.client || !SHARED.client || !/^https?:$/.test(location.protocol)) {
    test('opencde homes live: skipped', async () => 'skipped: give ?cdehomes=1 and the two servers started for the run');
    return;
  }
  const t = D.require('ui/i18n').t;
  const opencde = D.require('api/families/opencde');
  const datasets = D.require('data/datasets');
  const connectors = D.require('api/connectors');
  const RUN = Date.now().toString(36); const REDIRECT = location.origin + '/oauth-callback.html'; const enc = encodeURIComponent;
  const log = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: cdehomes ' + text);
  const short = (/** @type {any} */ v, n = 700) => { try { return String(JSON.stringify(v)).slice(0, n); } catch (_e) { return String(v).slice(0, n); } };
  const made = /** @type {string[]} */ ([]);
  const S = { me: /** @type {any} */ (null), boss: /** @type {any} */ (null), mine: /** @type {any} */ (null), project: '', doc: '', own: '', text: '', first: '' };
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 300)); }
  }
  /** A person signed in at one of the servers, with a source of their own. @param {any} server @param {string} user @param {string} id @param {string} name @param {string} [scope] */
  async function person(server, user, id, name, scope = 'profile bcf documents project') {
    const c = JSON.parse(JSON.stringify((await D.require('api/families/databases').createConnector('opencde', { baseUrl: server.base, clientId: server.client, clientSecret: '' })).connector)); const auto = c.id;
    const disc = await opencde.discover(server.base); Object.assign(c, { id, name }); c.auth = Object.assign({}, c.auth, { authUrl: disc.authUrl, tokenUrl: disc.tokenUrl, revocationUrl: disc.revocationUrl, scope });
    await connectors.remove(auto); const saved = await connectors.save(c);
    await opencde.login(saved, { redirectUri: REDIRECT, popup: async (/** @type {string} */ url) => { const j = await (await fetch(`${server.helper}/authorize?${new URLSearchParams({ url, user }).toString()}`)).json(); if (j.error) throw new Error('helper: ' + j.error); return j.callback; } });
    return saved;
  }
  const step = (/** @type {string} */ text) => text.replace(/[^\x00-\x7f]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
  const fileOf = (/** @type {string} */ text) => new File([text], 'provhus.ifc', { type: 'application/x-step' });
  const tagged = (/** @type {string} */ text, /** @type {string} */ from, /** @type {string} */ to) => { const out = text.replace(`'${from}',.SOLIDWALL.`, `'${to}',.SOLIDWALL.`); if (out === text) throw new Error('no wall with the tag ' + from); return out; };
  const textAt = async (/** @type {any} */ c, /** @type {string} */ doc, /** @type {number} */ n) => new TextDecoder().decode(await opencde.baseFile(c, { documentId: doc, versionIndex: n }));
  const textOf = async (/** @type {string} */ id) => new TextDecoder().decode((await D.require('data/model').original(id)).bytes);
  const has = (/** @type {string} */ text, /** @type {string[]} */ tags) => tags.every((x) => text.includes(`'${x}',.SOLIDWALL.`));
  const homes = async (/** @type {string} */ id) => { const s = (await datasets.get(id)).source; return [s.cde.documentId, Number(s.cde.versionIndex), s.other && s.other.documentId, s.other && Number(s.other.versionIndex)]; };
  /** A step of the person's own: the model's file becomes `text`. @param {string} id @param {string} text */
  async function work(id, text) { await D.ensure(['recipes']); D.require('data/ifc-ops').hold(id, new TextEncoder().encode(text), 'provhus.ifc', {}); await D.require('data/recipes').apply(id, 'ifc_stored', { version: 0, renumbered: 0 }, {}); }
  /** The boss's version of the shared document, on the latest. @param {string} from @param {string} to */
  async function theirs(from, to) {
    const n = Number((await opencde.documentVersions(S.boss, [S.doc]))[0].version_index); const v = await opencde.containerVersion(S.boss, S.project, S.doc, fileOf(tagged(await textAt(S.boss, S.doc, n), from, to)), { baseVersionIndex: n, message: `${from} blir ${to}` });
    assertIs(Number(v.version_index), n + 1); return n + 1;
  }
  const assertIs = (/** @type {any} */ a, /** @type {any} */ b) => { if (a !== b) throw new Error(`${short(a)} is not ${short(b)}`); };
  /** What the app needs around it, its dialogs answered: the words written and the main button pressed. */
  const told = /** @type {any[]} */ ([]);
  const ctxOf = (/** @type {string} */ words = '') => { const overlays = D.require('ui/overlays'); return { ui: { button: D.require('ui/basic').button, toast: overlays.toast, dialog: { confirm: async () => true, open: async (/** @type {any} */ o) => { const box = o.body && o.body.querySelector && o.body.querySelector('[data-server-message]'); if (box) box.value = words; return true; } } },
    shell: { log: (/** @type {string} */ x) => log('said: ' + x), activate() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [], trash: [] }), set: (/** @type {any} */ v) => { told.push(v); } } }; };
  const lineOf = async (/** @type {string} */ doc) => { const project = (await datasets.get(S.first)).source; const at = [project.cde, project.other].find((x) => x && x.documentId === doc); return D.require('data/home-link').parse(((await opencde.container(S.mine, at.projectId, doc)).data || {}).description); };

  test('opencde homes live: one person at both servers and another at the shared one, which the app does not take for its own (P-2333)', async (assert) => {
    await D.ensure(['cde', 'dela', 'recipes']); const link = D.require('data/home-link');
    S.me = await person(SHARED, 'inspection_manager', 'homes-shared-me', 'Gemensam'); S.boss = await person(SHARED, 'officer', 'homes-shared-boss', 'Gemensam, en annan'); S.mine = await person(OWN, 'officer', 'homes-own', 'Min egen');
    assert.deepEqual([S.me, S.mine].map((c) => D.require('api/families/opencde-local').isLocal(c)), [false, true]); assert.deepEqual([link.isNear(S.me), link.isNear(S.mine)], [false, true]);
    const admin = await person(SHARED, 'admin', 'homes-shared-admin', 'Gemensam, admin', 'profile bcf documents admin');
    const users = await opencde.api(admin, '/admin/api/users'); const ids = Object.fromEntries((users.items || users.users || []).map((/** @type {any} */ u) => [u.username, String(u.user_id || u.id)]));
    const p = await opencde.api(admin, '/admin/api/projects', { method: 'POST', json: { name: 'Två servrar ' + RUN } }); S.project = String(p.project_id || p.id);
    for (const [n, role] of [['officer', 'manager'], ['inspection_manager', 'editor']]) await opencde.api(admin, `/admin/api/projects/${enc(S.project)}/members/${enc(ids[n])}`, { method: 'PUT', json: { role } });
    S.text = step(D.require('tests/fixtures/ifc').ifcText({ walls: 40, name: 'provhus.ifc' }));
    const c = await opencde.createContainer(S.boss, S.project, { title: 'Gemensamt hus ' + RUN, path: '/', message: 'Första' }, fileOf(S.text)); S.doc = String(c.container.document_id);
    return S.doc;
  }, 180000);

  const fetched = async (/** @type {any} */ c, /** @type {string} */ project, /** @type {string} */ doc) => { const entry = await waitFor(async () => (await opencde.filesList(c, project)).find((/** @type {any} */ f) => f.documentId === doc), 60000, 'the file among the project\'s'); const ds = await opencde.importFile(c, { project_id: project, name: 'Projektet' }, entry); made.push(ds.id); return ds.id; };

  test('opencde homes live: Spara på den egna servern makes a document there and then versions, and its description says which shared version each builds on (P-2301, P-2300)', async (assert) => {
    S.first = await fetched(S.me, S.project, S.doc); const save = D.require('ui/bearbeta/own-save');
    assert.deepEqual(await homes(S.first), [S.doc, 1, undefined, undefined]); await work(S.first, tagged(S.text, 'V11', 'V11-M'));
    assert.equal(await save.save(ctxOf('Första egna'), S.first), true); const [own, n, other, at] = await homes(S.first); assert.deepEqual([n, other, at], [1, S.doc, 1]); assert.ok(own && own !== S.doc); S.own = own;
    assert.ok(has(await textAt(S.mine, own, 1), ['V11-M', 'V12']), 'the change is on the own server'); assert.equal(Number((await opencde.documentVersions(S.boss, [S.doc]))[0].version_index), 1, 'and not on the shared one');
    const line = await waitFor(() => lineOf(own), 20000, 'the line in the description'); assert.deepEqual(line, { origin: new URL(SHARED.base).origin, documentId: S.doc, versionIndex: 1, projectId: S.project, at: 1 });
    await work(S.first, tagged(await textOf(S.first), 'V14', 'V14-M')); assert.equal(await save.save(ctxOf('Andra egna'), S.first), true); assert.deepEqual(await homes(S.first), [own, 2, S.doc, 1]);
    assert.ok(has(await textAt(S.mine, own, 2), ['V11-M', 'V14-M'])); assert.equal((await waitFor(async () => { const x = await lineOf(own); return x && x.at === 2 ? x : null; }, 20000, 'the line for version 2')).versionIndex, 1);
    assert.ok(!(await textAt(S.mine, own, 2)).includes(new URL(SHARED.base).host), 'the IFC file says nothing of the servers');
    return `${own} version 2`;
  }, 240000);

  test('opencde homes live: a second copy from the own server has both homes, and the shared document\'s latest is joined into it without and with a clash (P-2300, P-2302)', async (assert) => {
    const project = (await datasets.get(S.first)).source.cde.projectId; const id = await fetched(S.mine, project, S.own); const view = D.require('ui/datasets/work-copies');
    await waitFor(async () => (await datasets.get(id)).source.other, 20000, 'the shared home of the copy'); assert.deepEqual(await homes(id), [S.own, 2, S.doc, 1]); assert.equal((await datasets.get(id)).source.other.connectorId, S.me.id);
    const button = D.require('ui/bearbeta/own-save').latestButton(ctxOf(), await datasets.get(id)); assert.ok(button, 'the button is there');
    let n = await theirs('V12', 'V12-B'); let r = await view.joinHere(ctxOf(), id, 'Andra datorn', S.doc);
    assert.deepEqual([r.state, r.from, r.to], ['joined', 1, n], short(r)); assert.ok(has(await textOf(id), ['V11-M', 'V12-B', 'V14-M']), 'both sides\' changes'); assert.deepEqual(await homes(id), [S.own, 2, S.doc, n], 'the own copy is still in use');
    // The same wall on both sides.
    n = await theirs('V11', 'V11-B'); r = await view.joinHere(ctxOf(), id, 'Andra datorn', S.doc); assert.equal(r.state, 'conflicts', short(r)); assert.equal(r.conflicts.length, 1, short(r.conflicts)); assert.ok(has(await textOf(id), ['V11-M']), 'nothing is changed yet');
    await D.ensure(['bearbeta']); const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log() {} } }, await datasets.get(id), { preview: () => {}, conflict: { join: true, latest: r.to, clashes: r.conflicts, document: S.doc } }); document.body.appendChild(panel.el);
    try { await panel.ready; const pick = await waitFor(() => panel.el.querySelector('[data-compare-clash-pick]'), 30000, 'the choice: ' + panel.state.error); panel.picks[pick.getAttribute('data-compare-clash-pick')] = 'ours'; const done = await panel.settle(); assert.ok(done && done.state === 'joined', panel.state.error + short(done)); }
    finally { panel.destroy(); panel.el.remove(); }
    assert.ok(has(await textOf(id), ['V11-M', 'V12-B', 'V14-M'])); assert.deepEqual(await homes(id), [S.own, 2, S.doc, n]);
    assert.equal(await D.require('ui/bearbeta/own-save').save(ctxOf('Med det senaste'), id), true); assert.deepEqual(await homes(id), [S.own, 3, S.doc, n]);
    const line = await waitFor(async () => { const x = await lineOf(S.own); return x && x.at === 3 ? x : null; }, 20000, 'the line for version 3'); assert.equal(line.versionIndex, n, 'version 3 of the own copy builds on the shared one\'s ' + n);
    return `shared version ${n}`;
  }, 420000);

  test('opencde homes live: what was done in the own copy goes as a proposal from a computer that made none of it, and another person approves it (P-2300, P-2109)', async (assert) => {
    if (params.get('python') !== '1') return 'left out: the proposal is computed with Python (python=1)';
    const project = (await datasets.get(S.first)).source.cde.projectId; const id = await fetched(S.mine, project, S.own); await waitFor(async () => (await datasets.get(id)).source.other, 20000, 'the shared home of the copy');
    const n = Number((await opencde.documentVersions(S.boss, [S.doc]))[0].version_index); let current = await datasets.get(id); const off = datasets.subscribe(async () => { current = (await datasets.get(id)) || current; });
    await D.require('data/python-bridge').bridge.start(); const panel = D.require('ui/share/cde-send').create(ctxOf(), { dataset: () => current }); document.body.appendChild(panel.el);
    try {
      panel.state.connectors = [S.mine, S.me]; panel.state.connector = S.mine; panel.render();
      const press = await waitFor(() => panel.el.querySelector('[data-cde-home-change]'), 20000, 'the change of home'); (press.querySelector('button') || press).click();
      await waitFor(() => panel.state.connector.id === S.me.id && !panel.state.busy && panel.el.querySelector('[data-cde-propose]'), 60000, 'Föreslå ändringarna: ' + panel.state.error); assert.deepEqual((await homes(id)).slice(0, 2), [S.doc, n]);
      await panel.propose({ title: 'Från min egen kopia ' + RUN, description: 'Två väggar' }); assert.equal(panel.state.error, ''); const p = panel.state.proposed; assert.ok(p && p.approveUrl, panel.state.proposalNote + ' ' + short(panel.state.proposal, 1500)); log('proposed ' + short(p.changeSet && p.changeSet.changes, 900));
      const trial = await opencde.proposalTrial(S.boss, p.proposalUrl, { pollMs: 1000 }); assert.equal(trial.state, 'clean', short(trial, 1200)); assert.equal(Number((await opencde.documentVersions(S.boss, [S.doc]))[0].version_index), n, 'nothing is changed before it is approved');
      const v = await opencde.approveProposal(S.boss, p.approveUrl, opencde.trialId(trial)); assert.equal(Number(v.version_index), n + 1, short(v));
      const after = await textAt(S.boss, S.doc, n + 1); assert.ok(has(after, ['V11-M', 'V12-B', 'V14-M']), 'the own changes beside the other\'s: ' + short(after.match(/'V1[1-4][^']*',\.SOLIDWALL/g)));
      // The first copy takes the approved version in, and there is nothing left between them.
      const r = await D.require('ui/datasets/work-copies').joinHere(ctxOf(), S.first, 'Första datorn', S.doc); assert.equal(r.state, 'joined', short(r)); assert.ok(has(await textOf(S.first), ['V11-M', 'V12-B', 'V14-M'])); assert.deepEqual((await homes(S.first)).slice(2), [S.doc, n + 1]);
      return `version ${n + 1}`;
    } finally { off(); panel.destroy(); panel.el.remove(); }
  }, 600000);

  test('opencde homes live: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
