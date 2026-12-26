// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A document's history against a real Dataregium (P-3103): the words sent with the first version, who wrote each, a version the server
 * merged, one with the person's choices after a conflict, one made of a proposal, one with the same file as the one before, and a
 * conflict that waits, as the command cde_list_versions and the list in Jämför versioner tell them; for an ordinary member, for one
 * outside the container's team before and after it is shared, and for one who is not in the project. The project has another document
 * first, so that the house's first version follows somebody else's commit. tools/check_dataregium.py runs it. Runs only with
 * ?cdehistory=1 and a server on this computer.
 */
(function () {
  'use strict';
  const D = /** @type {any} */ (globalThis).Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search); const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const BASE = (params.get('cde') || '').replace(/\/+$/, ''); const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, ''); const CLIENT = params.get('cdeclient') || '';
  if (params.get('cdehistory') !== '1' || !LOCAL.test(BASE) || !LOCAL.test(HELPER) || !CLIENT || !/^https?:$/.test(location.protocol)) {
    test('opencde history live: skipped', async () => 'skipped: give ?cdehistory=1&cde=<server on this computer>&cdehelper=<helper>&cdeclient=<client id>');
    return;
  }
  const t = D.require('ui/i18n').t; const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const datasets = D.require('data/datasets');
  const RUN = Date.now().toString(36); const REDIRECT = location.origin + '/oauth-callback.html'; const enc = encodeURIComponent;
  const log = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: cdehistory ' + text); const short = (/** @type {any} */ x, n = 900) => String(JSON.stringify(x)).slice(0, n);
  const who = /** @type {Record<string, any>} */ ({}); const at = { pid: '', doc: '', other: '', text: '', status: '', latest: 0, same: 0, made: /** @type {string[]} */ ([]) };
  const squash = (/** @type {any} */ el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ label) { for (const end = Date.now() + ms; ;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 300)); } }
  const refused = (/** @type {Promise<any>} */ p) => p.then((v) => ({ status: 0, message: 'not refused: ' + short(v) }), (err) => err); const said = (/** @type {any} */ err) => `${err && err.status} ${err && err.code} ${err && err.message}`.slice(0, 400);
  async function helper(/** @type {string} */ path, /** @type {any} */ query) { const j = await (await fetch(`${HELPER}${path}?${new URLSearchParams(query)}`)).json(); if (j.error) throw new Error('helper: ' + j.error); return j; }
  const step = (/** @type {string} */ text) => text.replace(/[^\x00-\x7f]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
  const house = (/** @type {string} */ name) => step(D.require('tests/fixtures/ifc').ifcText({ walls: 40, name })); const file = (/** @type {string} */ text, name = 'historik.ifc') => new File([text], name, { type: 'application/x-step' });
  const tagged = (/** @type {string} */ text, /** @type {string} */ tag, /** @type {string} */ to) => { const out = text.replace(`'${tag}',.SOLIDWALL.`, `'${to}',.SOLIDWALL.`); if (out === text) throw new Error('no wall ' + tag); return out; };
  const textOf = async (/** @type {number} */ n) => new TextDecoder().decode(await opencde.baseFile(who.officer, { documentId: at.doc, versionIndex: n }));
  const send = (/** @type {string} */ name, /** @type {string} */ text, /** @type {number} */ base, /** @type {string} */ message) => opencde.containerVersion(who[name], at.pid, at.doc, file(text), { baseVersionIndex: base, message });
  async function person(/** @type {string} */ name, /** @type {string} */ scope = 'profile bcf documents project') {
    const made = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' })).connector;
    Object.assign(made, { id: 'cde-history-' + name, name: 'Historik ' + name }); made.auth = Object.assign({}, made.auth, { scope }); const c = await connectors.save(made);
    await opencde.login(c, { popup: async (/** @type {string} */ url) => (await helper('/authorize', { url, user: name })).callback, redirectUri: REDIRECT }); who[name] = c; return c;
  }
  /** What the command answers one of the people. */
  const list = async (/** @type {string} */ name, /** @type {any} */ more = {}) => { const commands = await D.ensure(['ai', 'cde'], () => D.require('data/commands')); return commands.run('cde_list_versions', Object.assign({ source: who[name].name, project: 'Historik ' + RUN, file: at.doc, limit: 100 }, more)); };
  const listed = async (/** @type {string} */ name) => { const r = await list(name); if (!r.ok) throw new Error(name + ': ' + short(r)); return r.result; };
  const only = (/** @type {any} */ r, /** @type {string} */ kind) => r.entries.filter((/** @type {any} */ e) => e.kind === kind); const version = (/** @type {any} */ r, /** @type {number} */ n) => only(r, 'version').find((/** @type {any} */ e) => e.version === n) || {};
  /** Dela's panel for one of the people and a model; `page`: the server is taken for one on the net, whose own page asks. */
  async function sharing(/** @type {string} */ name, /** @type {string} */ id, page = false) {
    const local = await D.ensure(['cde'], () => D.require('api/families/opencde-local')); const isLocal = local.isLocal; if (page) local.isLocal = () => false;
    const { cdeSend } = await D.ensure(['cde', 'dela'], () => ({ cdeSend: D.require('ui/share/cde-send') })); const current = { ds: await datasets.get(id) };
    const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: { open: async () => true, confirm: async () => true } }, shell: { log() {}, activate() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [], trash: [] }), set() {} } };
    const panel = cdeSend.create(ctx, { dataset: () => current.ds }); cdeSend.setPopup(async (/** @type {string} */ url) => (await helper('/upload', { url, user: name, project: at.pid, title: 'Från sidan ' + RUN, version: '1.0' })).callback, REDIRECT);
    document.body.appendChild(panel.el); Object.assign(panel.state, { connectors: [who[name]], connector: who[name], projectId: at.pid }); panel.render();
    return { panel, close: () => { local.isLocal = isLocal; cdeSend.setPopup(null); panel.destroy(); panel.el.remove(); } };
  }
  /** A new document with its first words from Dela; gives its id. */
  async function firstFrom(/** @type {string} */ name, /** @type {string} */ words, /** @type {string} */ text, page = false) {
    const ds = await D.require('io/import').run(file(text, page ? 'granne.ifc' : 'historik.ifc'), { format: 'model' }, null, 'Historikhuset ' + (page ? 'B ' : 'A ') + RUN); at.made.push(ds.id); const dela = await sharing(name, ds.id, page);
    try {
      dela.panel.state.what = 'original'; dela.panel.render(); const field = await waitFor(() => dela.panel.el.querySelector('[data-cde-message]'), 10000, 'the field for the words'); assertField(field);
      field.value = words; field.dispatchEvent(new Event('input', { bubbles: true })); await dela.panel.send({}); if (dela.panel.state.error || !dela.panel.state.done) throw new Error('not sent: ' + dela.panel.state.error + ' ' + dela.panel.state.done);
      return String((await datasets.get(ds.id)).source.cde.documentId);
    } finally { dela.close(); }
  }
  const assertField = (/** @type {any} */ field) => { if (field.getAttribute('label') !== t('cde.send.message.first')) throw new Error('the field\'s name: ' + field.getAttribute('label')); };
  /** Jämför versioner's list of the server's versions, for a model somebody fetched. */
  async function comparing(/** @type {string} */ id, /** @type {(el: any, state: any) => Promise<any>} */ look) {
    await D.ensure(['bearbeta', 'cde']); const compare = D.require('ui/bearbeta/model-compare').create({ shell: { log() {} } }, await datasets.get(id), { preview: () => {} }); const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:340px;height:900px;overflow:auto;z-index:9'; box.append(compare.el); document.body.append(box);
    try { await compare.ready; await compare.loadServerVersions(); return await look(compare.el, compare.state); } finally { compare.destroy(); box.remove(); }
  }
  const fetched = async (/** @type {string} */ name) => { const entry = await waitFor(async () => (await opencde.filesList(who[name], at.pid)).find((/** @type {any} */ f) => f.documentId === at.doc), 60000, 'the file among the project\'s'); const ds = await opencde.importFile(who[name], { project_id: at.pid, name: 'Historik ' + RUN }, entry); at.made.push(ds.id); return ds; };

  test('opencde history live: the words with a model\'s first version from Dela reach the server, straight in and through the server\'s page (P-3021)', async (assert) => {
    const admin = await person('admin', 'profile bcf documents admin'); const users = await opencde.api(admin, '/admin/api/users'); const ids = Object.fromEntries((users.items || users.users || []).map((/** @type {any} */ u) => [u.username, String(u.user_id || u.id)]));
    const p = await opencde.api(admin, '/admin/api/projects', { method: 'POST', json: { name: 'Historik ' + RUN } }); at.pid = String(p.project_id || p.id);
    const member = (/** @type {string} */ n, /** @type {string} */ role) => opencde.api(admin, `/admin/api/projects/${enc(at.pid)}/members/${enc(ids[n])}`, { method: 'PUT', json: { role } });
    for (const [n, role] of Object.entries({ officer: 'manager', inspection_manager: 'editor', inspector: 'editor', developer: 'contributor' })) { await member(n, role); await person(n); }
    const caps = await opencde.capabilities(who.officer, { force: true }); log('server ' + short(caps.server) + '; git ' + short(caps.extensions && caps.extensions.git)); assert.ok(opencde.canHistory(caps), 'it keeps a history');
    at.text = house('historik.ifc'); at.other = await firstFrom('officer', 'Granngården', house('granne.ifc'), true); at.doc = await firstFrom('officer', 'Stommen är ritad.\n\nTaket kommer i nästa version.', at.text);
    assert.ok(at.other && at.doc && at.other !== at.doc, short(at));
    await waitFor(async () => { const all = await opencde.filesList(who.officer, at.pid); return [at.other, at.doc].every((id) => all.some((/** @type {any} */ f) => f.documentId === id)); }, 60000, 'both among the project\'s files'); at.text = await textOf(1);
    const one = await listed('officer'); log('the first version: ' + short(one)); const near = (await list('officer', { file: at.other })).result; log('through the page: ' + short(near));
    assert.deepEqual([one.total, version(one, 1).author, version(one, 1).message, version(one, 1).built_on, version(one, 1).merged_with], [1, 'officer', 'Stommen är ritad.\n\nTaket kommer i nästa version.', null, null]);
    assert.deepEqual([near.total, version(near, 1).message], [1, 'Granngården'], 'also where the person named the version 1.0 on the server\'s page');
    return String((caps.server || {}).version || '');
  }, 300000);

  test('opencde history live: a merged version, one with choices after a conflict, one of a proposal, one with the same file and a conflict that waits, read by an ordinary member (P-3103)', async (assert) => {
    const v2 = await send('officer', tagged(at.text, 'V11', 'V11-A'), 1, 'V11 ny märkning'); assert.equal(Number(v2.version_index), 2, short(v2));
    const v3 = await send('inspection_manager', tagged(at.text, 'V12', 'V12-B'), 1, 'V12 ny märkning'); const met = opencde.mergedOf(await opencde.versionMetadata(who.officer, at.doc, 3)); assert.ok(Number(v3.version_index) === 3 && met && met.withVersion === 2, short([v3, met]));
    const ds = await fetched('inspector'); await send('officer', tagged(await textOf(3), 'V13', 'V13-A'), 3, 'V13 av tegel');
    // The inspector chose otherwise for V13: refused, settled in Dela by the inspector's own choice.
    const mine = tagged(tagged(await textOf(3), 'V13', 'V13-B'), 'V14', 'V14-B'); await D.ensure(['recipes']); D.require('data/ifc-ops').hold(ds.id, new TextEncoder().encode(mine), 'historik.ifc', {}); await D.require('data/recipes').apply(ds.id, 'ifc_stored', { version: 0, renumbered: 0 }, {});
    const dela = await sharing('inspector', ds.id);
    try {
      const { panel } = dela; panel.state.message = 'V13 av betong'; await panel.send({ asVersionOf: at.doc }); assert.ok(panel.state.conflict && panel.state.conflict.commit, 'refused and kept: ' + short([panel.state.error, panel.state.done]));
      const box = await waitFor(() => panel.el.querySelector('[data-cde-conflicts] [data-cde-merge-choices]'), 15000, 'the choices: ' + squash(panel.el)); const picks = Array.from(box.closest('[data-cde-conflicts]').querySelectorAll('[data-cde-merge-pick]')); assert.equal(picks.length, 1, squash(box));
      const pick = /** @type {any} */ (picks[0]); pick.value = 'ours'; pick.dispatchEvent(new Event('change', { bubbles: true })); /** @type {any} */ (panel.el.querySelector('[data-cde-merge-apply]')).click();
      await waitFor(() => !panel.state.busy && (panel.state.done || panel.state.error), 120000, 'the version with the choice'); assert.equal(panel.state.error, '');
    } finally { dela.close(); }
    const five = await textOf(5); assert.ok(["'V11-A'", "'V12-B'", "'V13-B'", "'V14-B'"].every((x) => five.includes(x)), 'version 5 has the choice');
    const p = await opencde.proposeFile(who.inspection_manager, at.pid, { title: 'Bredare vägg', description: 'Kravet är 900 mm.', bytes: new TextEncoder().encode(tagged(five, 'V15', 'V15-P')), fileName: 'historik.ifc', base: { document_id: at.doc, version_index: 5 } });
    const trial = await opencde.proposalTrial(who.officer, p.proposalUrl, { pollMs: 1000 }); assert.equal(trial && trial.state, 'clean', short(trial)); const v6 = await opencde.approveProposal(who.officer, p.approveUrl, opencde.trialId(trial)); assert.equal(Number(v6.version_index), 6, short(v6));
    const again = await send('officer', await textOf(6), 6, 'Samma fil').catch((err) => err); at.same = again instanceof Error ? 0 : Number(again.version_index); log('the same file again: ' + (at.same ? 'version ' + at.same : said(again)));
    const last = at.same || 6; const v8 = await send('officer', tagged(await textOf(6), 'V16', 'V16-A'), last, ''); at.latest = Number(v8.version_index); assert.equal(at.latest, last + 1);
    const no = await refused(send('inspection_manager', tagged(at.text, 'V11', 'V11-C'), 1, 'V11 på gammal bas')); assert.equal(no.status, 412, said(no));

    const r = await listed('developer'); for (const e of r.entries) log(short(e)); const pick = (/** @type {any} */ e) => [e.author, e.built_on, e.merged_with, e.resolves_conflict];
    assert.deepEqual(only(r, 'version').map((/** @type {any} */ e) => e.version), [at.latest, 6, 5, 4, 3, 2, 1], 'newest first'); assert.deepEqual([r.total, r.truncated, r.entries.length], [r.entries.length, false, 11], 'with an upload, two conflicts and a proposal: ' + short(r.entries.map((/** @type {any} */ e) => e.kind)));
    assert.deepEqual(pick(version(r, 2)), ['officer', 1, null, false]); assert.deepEqual([version(r, 2).message, version(r, at.latest).message], ['V11 ny märkning', ''], 'and nothing where nothing was written');
    assert.deepEqual(pick(version(r, 3)), ['inspection_manager', 1, 2, false], 'on 1, merged by the server with 2'); assert.equal(version(r, 3).message, 'V12 ny märkning');
    assert.deepEqual([only(r, 'upload').length, only(r, 'upload')[0].author, only(r, 'upload')[0].built_on, only(r, 'upload')[0].became], [1, 'inspection_manager', 1, 3], 'the upload as it came');
    assert.deepEqual(pick(version(r, 5)), ['inspector', 3, 4, true], 'made on 3, met 4, settled'); const words = version(r, 5).message; assert.ok(words.startsWith('V13 av betong') && words.includes(t('cde.merge.said', { side: t('cde.merge.side.theirs', { latest: '4' }) })) && !/Dataregium-/.test(words), 'what was chosen: ' + words);
    const [waits, settled] = [only(r, 'conflict').find((/** @type {any} */ e) => e.built_on === 1) || {}, only(r, 'conflict').find((/** @type {any} */ e) => e.built_on === 3) || {}];
    assert.deepEqual([settled.author, settled.merged_with, settled.became, settled.kept_until, settled.message], ['inspector', 4, 5, null, 'V13 av betong'], 'the conflict that was settled stays'); assert.deepEqual([waits.author, waits.merged_with, waits.became, waits.message], ['inspection_manager', at.latest, null, 'V11 på gammal bas']); assert.ok(Date.parse(waits.kept_until) > Date.now(), short(waits));
    assert.deepEqual([version(r, 6).author, version(r, 6).message], ['inspection_manager', 'Bredare vägg\n\nKravet är 900 mm.'], 'the proposal\'s title and words'); assert.deepEqual([only(r, 'proposal').length, only(r, 'proposal')[0].became, only(r, 'proposal')[0].built_on], [1, 6, 5]);
    const short3 = (await list('developer', { limit: 3 })).result; assert.deepEqual([short3.entries.length, short3.total, short3.truncated], [3, 11, true], 'a part of it'); const out = at.same ? [at.same] : [];
    assert.deepEqual([r.unlisted, short3.unlisted], [out, out], 'the version with the same file is named'); assert.equal(r.unlisted_note, out.length ? t('elhistory.server.unchanged', { n: 1, list: String(at.same) }) : null);
    return at.same ? 'a version with the same file is not listed' : 'the server takes no version with the same file';
  }, 600000);

  test('opencde history live: Jämför versioner shows the same rows and lines, and compares with the version chosen (P-3103)', async (assert) => {
    const ds = await fetched('developer');
    await comparing(ds.id, async (el, state) => {
      assert.equal(state.serverError, ''); const rows = /** @type {any[]} */ (Array.from(el.querySelectorAll('[data-compare-history-kind]'))); const texts = rows.map(squash); for (const x of texts) log('row: ' + x); assert.equal(rows.length, 11);
      const row = (/** @type {string} */ start) => rows.find((x) => squash(x.querySelector('.dm-history-title')) === start); const how = (/** @type {any} */ x) => squash(x.querySelector('[data-compare-history-how]')); const words = (/** @type {any} */ x) => String(x.querySelector('[data-compare-history-said]').textContent);
      const of = (/** @type {number} */ n) => row(t('compare.history.row.version', { n: String(n) })); assert.ok([1, 2, 3, 4, 5, 6, at.latest].every(of), texts.join(' / '));
      assert.equal(how(of(1)), t('compare.history.how.first')); assert.equal(words(of(1)), 'Stommen är ritad.\n\nTaket kommer i nästa version.'); assert.ok(of(1).textContent.includes('officer') && !of(1).querySelector('.dm-history-down'), 'who, and no line below the first version though another document\'s commit is under it');
      assert.ok(how(of(3)).startsWith(t('compare.history.how.on', { n: '1' })) && how(of(3)).includes('2') && of(3).textContent.includes('inspection_manager'), how(of(3))); assert.equal(how(of(5)), [t('compare.history.how.on', { n: '3' }), t('compare.history.how.settles', { n: '4' })].join(' ')); assert.ok(words(of(6)).startsWith('Bredare vägg'), words(of(6)));
      assert.ok(!texts.some((x) => /Dataregium-|: version |undefined|null/.test(x)), 'none of the server\'s own lines'); const alike = el.querySelector('[data-compare-history-unchanged]'); assert.equal(!!alike, !!at.same); if (alike) assert.ok(alike.textContent.includes(String(at.same)), squash(alike));
      of(1).querySelector('[data-compare-history-item]').click(); await waitFor(() => el.querySelector('[data-compare-changed]') || el.querySelector('.dm-error'), 90000, 'the comparison with version 1'); assert.equal(squash(el.querySelector('.dm-error')), ''); assert.ok(state.result && state.result.counts.changed >= 6, short(state.result && state.result.counts));
    });
    return 'eleven rows';
  }, 240000);

  test('opencde history live: outside the container\'s team nothing of it is told until it is shared, then the shared versions alone, and nothing to one who left the project (P-3103)', async (assert) => {
    const ds = await fetched('developer'); const officer = who.officer; const ids = new File([D.require('tests/ids-fixture').IDS], 'team.ids', { type: 'application/xml' }); const need = String((await opencde.createContainer(officer, at.pid, { title: 'Teamets krav ' + RUN, path: '/Prov' }, ids)).container.document_id);
    const team = String((await opencde.api(officer, `/manage/1.0/projects/${enc(at.pid)}/teams`, { method: 'POST', json: { name: 'Stomme', responsible: 'officer', members: ['inspection_manager', 'inspector'], ids_document_id: need } })).team_id); await opencde.updateContainer(officer, at.pid, at.doc, { team_id: team });
    /** Jämför versioner for one who may not read the document: told in plain words, without a row or a choice of the server's, and the model stays. */
    const closed = (/** @type {any} */ a, /** @type {any} */ el, /** @type {any} */ state) => { a.equal(state.serverError, t('compare.server.gone')); a.ok(!state.history && !el.querySelector('[data-compare-history-kind]') && !state.choices.some((/** @type {any} */ c) => c.history || c.server), squash(el).slice(0, 500)); };
    /** Nothing about the document for one of the people: neither its name, its words nor who wrote. */
    const nothing = async (/** @type {string} */ name) => {
      const byId = await list(name); const byName = await list(name, { file: 'historik.ifc' }); const gone = await refused(opencde.history(who[name], at.doc)); const commit = await opencde.versionCommit(who[name], at.doc, 1).catch((/** @type {any} */ err) => err); log(`${name}: ${short(byId)} / ${short(byName)} / ${said(gone)} / ${commit instanceof Error ? said(commit) : short(commit)}`);
      assert.ok(!byId.ok && !byName.ok && !/Stommen|inspection_manager|V11/.test(short([byId, byName], 5000)), name + ' is told nothing'); assert.equal(gone.status, 404, said(gone)); assert.ok(commit === null || commit instanceof Error, short(commit));
    };
    await nothing('developer');
    await comparing(ds.id, async (el, state) => { closed(assert, el, state); });
    assert.equal((await listed('inspector')).entries.length, 11, 'the team sees all of it');

    at.status = String((((await opencde.containerTemplate(officer, at.pid)).data.status_codes || [])[0] || {}).code || '');
    await opencde.whenReady(() => opencde.transitionContainer(officer, at.pid, at.doc, 'shared', at.status ? { status: at.status } : {}), { mostSeconds: 180, only: (/** @type {any} */ err) => err.reason === 'checking' && err.retryAfter > 0 });
    const wip = await send('officer', tagged(await textOf(at.latest), 'V17', 'V17-W'), at.latest, 'Bara för teamet'); assert.equal(Number(wip.version_index), at.latest + 1, short(wip));
    const r = await listed('developer'); for (const e of r.entries) log('shared: ' + short(e)); assert.ok(r.entries.every((/** @type {any} */ e) => e.kind === 'version') && r.entries[0].version === at.latest && !/Bara för teamet|på gammal bas/.test(short(r, 9000)), 'the shared versions alone: ' + short(r.entries.map((/** @type {any} */ e) => [e.kind, e.version])));
    assert.deepEqual([version(r, 3).built_on, version(r, 3).merged_with, version(r, 5).built_on, version(r, 5).resolves_conflict], [1, 2, null, true], 'the merges are told, not what the settled one was made on'); assert.deepEqual([r.unlisted, r.unlisted_note, r.total], [[], null, r.entries.length], 'that there is a newer one is not told');
    await comparing(ds.id, async (el, state) => {
      assert.equal(state.serverError, ''); const rows = Array.from(el.querySelectorAll('[data-compare-history-kind]')); assert.equal(rows.length, r.entries.length); assert.ok(!/Bara för teamet|på gammal bas/.test(el.textContent) && !el.querySelector('[data-compare-history-unchanged]'), 'nothing of what the team works on'); const last = /** @type {any} */ (rows[rows.length - 1]); assert.ok(!last.querySelector('.dm-history-down') && last.querySelector('.dm-history-from'), 'the merge\'s branch begins at version 1 and nothing runs on below: ' + last.innerHTML.slice(0, 600));
    });

    const admin = who.admin; const users = await opencde.api(admin, '/admin/api/users'); const id = (users.items || users.users || []).find((/** @type {any} */ u) => u.username === 'developer'); await opencde.api(admin, `/admin/api/projects/${enc(at.pid)}/members/${enc(String(id.user_id || id.id))}`, { method: 'DELETE' }); await nothing('developer');
    await comparing(ds.id, async (el, state) => closed(assert, el, state));
    assert.ok((await opencde.projects(who.developer)).every((/** @type {any} */ p) => String(p.project_id) !== at.pid) && (await datasets.get(ds.id)), 'the project is gone from the list, the model is still here');
    return `${r.entries.length} versions`;
  }, 420000);

  test('opencde history live: a history of more than a hundred points comes a page at a time, and its lines run on to the next page (P-3103)', async (assert) => {
    const small = step(D.require('tests/fixtures/ifc').ifcText({ walls: 1, name: 'lang.ifc' })); const count = 103; const from = performance.now();
    const doc = String((await opencde.createContainer(who.officer, at.pid, { title: 'Lång historik ' + RUN, path: '/Prov', message: 'Version 1' }, file(small, 'lang.ifc'))).container.document_id); const next = (/** @type {number} */ n) => opencde.containerVersion(who.officer, at.pid, doc, file(tagged(small, 'V11', 'V11-' + n), 'lang.ifc'), { baseVersionIndex: n - 1, message: 'Version ' + n });
    for (let n = 2; n <= count; n++) { const v = await next(n); if (Number(v.version_index) !== n) throw new Error(`version ${n}: ${short(v)}`); }
    const no = await refused(opencde.containerVersion(who.inspector, at.pid, doc, file(tagged(small, 'V11', 'V11-X'), 'lang.ifc'), { baseVersionIndex: 1, message: 'På den första' })); assert.equal(no.status, 412, said(no)); log(`${count} versions in ${Math.round((performance.now() - from) / 1000)} s`);
    const whole = await opencde.history(who.officer, doc, { top: 500 }); const at2 = new Map(whole.entries.map((/** @type {any} */ e, /** @type {number} */ i) => [e.commit, i])); assert.ok(whole.entries.length === 104 && whole.entries.every((/** @type {any} */ e, /** @type {number} */ i) => e.parents.every((/** @type {string} */ p) => !at2.has(p) || Number(at2.get(p)) > i)), 'none above what was built on it');
    const r = (await list('officer', { file: doc })).result; assert.deepEqual([r.entries.length, r.total, r.truncated, r.entries[0].kind, r.entries[1].version, r.entries[99].version, r.entries[99].message, r.unlisted], [100, 104, true, 'conflict', 103, 5, 'Version 5', []], short(r.entries.slice(0, 3)));
    const entry = await waitFor(async () => (await opencde.filesList(who.officer, at.pid)).find((/** @type {any} */ f) => f.documentId === doc), 60000, 'the file'); const ds = await opencde.importFile(who.officer, { project_id: at.pid, name: 'Historik ' + RUN }, entry); at.made.push(ds.id);
    await comparing(ds.id, async (el, state) => {
      const rows = () => /** @type {any[]} */ (Array.from(el.querySelectorAll('[data-compare-history-kind]'))); const on = () => rows()[rows().length - 1].querySelectorAll('.dm-history-down').length; assert.equal(state.serverError, ''); assert.deepEqual([rows().length, on()], [100, 2], 'the versions\' line and the conflict\'s go on below the page');
      /** @type {any} */ (el.querySelector('[data-compare-history-older] button') || el.querySelector('[data-compare-history-older]')).click(); await waitFor(() => rows().length === 4, 60000, 'the older ones: ' + state.serverError);
      assert.ok(squash(rows()[0]).includes('Version 4') && squash(rows()[3]).includes(t('compare.history.how.first')) && on() === 0, 'to the first: ' + rows().map(squash).join(' / ')); assert.equal(squash(el.querySelector('[data-compare-history-page]')), t('compare.history.page', { page: '2', pages: '2' })); assert.ok(!el.querySelector('[data-compare-history-unchanged]'), 'none is said to be left out');
    });
    return `${Math.round((performance.now() - from) / 1000)} s`;
  }, 900000);

  test('opencde history live: the models and the sources put away', async () => {
    for (const id of at.made) await datasets.remove(id).catch(() => null);
    for (const c of Object.values(who)) { await opencde.logout(c).catch(() => null); await connectors.remove(c.id).catch(() => null); }
    return 'ok';
  });
})();
