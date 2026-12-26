// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Working copies and notices (P-166, P-168, P-355) against a virtual Dataregium: a model edited without the net is listed with its
 * steps and joined with the server's latest version when the net is back; conflicts leave the model as it was and are settled by a
 * side each in Jämför versioner; the notices ask a server only when the person has turned them on, with the consent kept, signed in,
 * with the net there and the page seen, and never ask the person for anything. Nothing goes on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const corpus = D.require('tests/fixtures/ifcmerge');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const model = D.require('data/model');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const consent = D.require('platform/consent');
  const idb = D.require('platform/storage/idb');
  const work = D.require('data/work-copies');
  const serverWatch = D.require('data/server-watch');
  const { bridge } = D.require('data/python-bridge');
  const BASE = 'dataspatium-asset://tests/work-copies-cde';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const enc = new TextEncoder(); const dec = new TextDecoder();
  const file = (key) => corpus.files[key];
  const json = (data, status) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, status ? { status } : {});
  const W = { latest: 2, files: /** @type {Record<number, string>} */ ({}), hits: /** @type {string[]} */ ([]), events: /** @type {any[]} */ ([]), down: false, parts: /** @type {string[]|null} */ (null), docs: /** @type {Record<string, any[]>} */ ({}), sums: /** @type {Record<number, string>} */ ({}) };
  D.net.virtual('tests/work-copies-cde/', async (url) => {
    const rest = url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname;
    const path = rest.split('?')[0];
    W.hits.push(rest);
    if (W.down) return json({ message: 'down' }, 501);
    if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: W.parts ? { containers: { enabled: true, parts: W.parts, list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}' } } : {} });
    if (path === '/bcf/3.0/projects') return json([{ project_id: 'p-w', name: 'Projektet' }, { project_id: 'p-2', name: 'Grannprojektet' }, { project_id: 'p-3', name: 'Stängt för mig' }]);
    const listed = /^\/documents\/1\.0\/projects\/([^/]+)\/containers$/.exec(path);
    if (listed) return W.docs[listed[1]] ? json(W.docs[listed[1]]) : json({ message: 'Forbidden' }, 403);
    if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
    if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token' });
    if (path === '/foundation/oauth2/token') return json({ access_token: 'tok-work', refresh_token: 'r', expires_in: 3600 });
    if (path === '/foundation/1.0/current-user') return json({ id: 'me@example.org', name: 'Test' });
    if (path === '/documents/1.0/document-versions') return json({ versions: [{ document_id: 'doc-w', version_index: W.latest, version_number: String(W.latest) }] });
    if (path === '/bcf/3.0/projects/p-w/topics/comments/events') return json(W.events);
    if (path === '/bcf/3.0/projects/p-w/topics/t-mine') return json({ guid: 't-mine', title: 'Dörren', creation_author: 'me@example.org' });
    if (path === '/bcf/3.0/projects/p-w/topics/t-other') return json({ guid: 't-other', title: 'Fönstret', creation_author: 'someone@example.org' });
    const m = /^\/documents\/1\.0\/documents\/doc-w\/versions\/(\d+)\/(download|metadata)$/.exec(path);
    if (m && m[2] === 'metadata') return json({ metadata: W.sums[Number(m[1])] ? [{ name: 'sha256', value: [W.sums[Number(m[1])]] }] : [] });
    if (m && W.files[Number(m[1])]) return { kind: 'text', data: W.files[Number(m[1])] };
    return json({ message: 'Not Found' }, 404);
  });

  let connector = /** @type {any} */ (null); let table = /** @type {any} */ (null);
  const created = /** @type {string[]} */ ([]);
  /** The browser says the net is gone, or there, while `fn` runs. @param {boolean} on @param {() => Promise<any>} fn */
  async function net(on, fn) {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
    try { return await fn(); } finally { delete (/** @type {any} */ (navigator)).onLine; }
  }
  const popup = (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`);
  async function connect() {
    // A test before may have signed out.
    if (connector) { if (!opencde.signedIn(connector)) await opencde.login(connector, { popup, redirectUri: REDIRECT }); return connector; }
    connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dm-test-work', clientSecret: '' })).connector;
    await opencde.login(connector, { popup, redirectUri: REDIRECT });
    return connector;
  }
  /** A model fetched as version 2 of the document and changed by a step here. @param {string} name of the corpus' case @param {boolean} [changed] */
  async function copy(name, changed = true) {
    await connect();
    const c = corpus.cases[name];
    W.latest = 3; W.files = { 2: file(c.baseFile), 3: file(c.theirsFile) };
    const ds = await importer.run(new File([file(c.baseFile)], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Arbetskopia ' + name);
    created.push(ds.id);
    const meta = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-w', projectName: 'Projektet', kind: 'document', documentId: 'doc-w', versionIndex: 2, fetchedAt: new Date().toISOString() } }) });
    if (changed) {
      if (!table) { table = await datasets.create({ name: 'Namn', columns: [{ name: 'guid', type: 'text' }, { name: 'namn', type: 'text' }], rows: [['1MergeCorpusGuid000008', 'Wall 1']] }); created.push(table.id); }
      await new Promise((r) => setTimeout(r, 5));
      const real = bridge.runIfcApply;
      bridge.runIfcApply = async () => /** @type {any} */ ({ bytes: enc.encode(file(c.oursFile)), info: { changed: 1, rows: 1, file: 'model.ifc' }, log: [] });
      try { await recipes.apply(ds.id, 'ifc_apply_table', { table: table.id, key: 'guid' }); } finally { bridge.runIfcApply = real; }
    }
    await datasets.save(ds.id);
    return datasets.get(ds.id);
  }
  const textOf = async (id) => dec.decode((await model.original(id)).bytes);
  const refusal = async (fn) => { try { await fn(); return ''; } catch (e) { return String(/** @type {any} */ (e).message); } };

  test('work copies: a model edited without the net is listed with its steps, and joined with the latest version when the net is back', async (assert) => {
    const c = corpus.cases['01-add-wall-each-side'];
    const ds = await copy('01-add-wall-each-side');
    await net(false, async () => {
      W.hits = [];
      const [f] = await work.list([ds]);
      assert.equal(f.state, 'changed', 'changed here'); assert.equal(f.steps, 1); assert.equal(f.base, 2); assert.equal(f.project, 'Projektet');
      assert.equal(await refusal(() => work.join(ds.id)), t('work.err.offline'), 'no join without the net');
      const r = await work.check([ds]);
      assert.ok(r.checked === 0 && r.errors[0] === t('work.err.offline'), 'and no question');
      assert.equal(W.hits.length, 0, 'the server is not asked');
    });
    await net(true, async () => {
      assert.equal((await work.check([ds])).checked, 1);
      const f = await work.facts(ds);
      assert.ok(f && f.state === 'both' && f.seen && f.seen.latest === 3, 'changed on both sides: ' + JSON.stringify(f));
      const r = await work.join(ds.id);
      assert.equal(r.state, 'joined'); assert.equal(r.to, 3);
    });
    const text = await textOf(ds.id);
    const walls = (s) => (s.match(/=\s*IFCWALL\(/g) || []).length;
    assert.equal(walls(text), walls(file(c.baseFile)) + 2, 'both walls are in the model');
    const after = await datasets.get(ds.id);
    assert.equal(after.source.cde.versionIndex, 3, 'the copy builds on the latest');
    const f = await work.facts(after);
    assert.ok(f && f.state === 'changed', 'and its own steps are left to send: ' + (f && f.state));
    assert.ok(!W.hits.some((u) => u.includes('tok-work')), 'the token is in no address');
    assert.equal((await net(true, () => work.join(ds.id))).state, 'same', 'nothing newer');
    await recipes.undo(ds.id);
    assert.equal(await textOf(ds.id), file(c.oursFile), 'the join is an undoable step');
    return 'ok';
  }, 60000);

  test('work copies: conflicts leave the model as it was, are kept with the copy, and are settled by a side each in Jämför versioner', async (assert) => {
    const c = corpus.cases['05-same-attribute-conflict'];
    const ds = await copy('05-same-attribute-conflict');
    const r = await net(true, () => work.join(ds.id));
    assert.equal(r.state, 'conflicts'); assert.equal(r.conflicts.length, 1);
    assert.equal(await textOf(ds.id), file(c.oursFile), 'nothing is changed');
    const f = await work.facts(await datasets.get(ds.id));
    assert.ok(f && f.state === 'conflict' && f.seen && f.seen.conflict && f.seen.conflict.n === 1 && f.base === 2, 'kept with the copy');
    const said = /** @type {any[]} */ ([]);
    const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: (/** @type {string} */ m) => said.push(m) } }, await datasets.get(ds.id), { preview: () => {}, conflict: { join: true, latest: 3, clashes: r.conflicts } });
    document.body.appendChild(panel.el);
    try {
      await panel.ready;
      // The server compares no versions: not an error while nobody has asked for that (J115), and said when somebody does.
      assert.equal(panel.state.error, '', 'opened without an error');
      await panel.run();
      assert.equal(panel.state.error, t('compare.server.nodiff'), 'asked for, it is said');
      const pick = panel.el.querySelector('[data-compare-clash-pick]');
      assert.ok(pick, 'a choice for the conflict: ' + panel.el.textContent.slice(0, 300));
      assert.equal(await panel.settle(), null, 'nothing chosen, nothing done');
      panel.picks[pick.getAttribute('data-compare-clash-pick')] = 'ours';
      const done = await net(true, () => panel.settle());
      assert.ok(done && done.state === 'joined', 'joined with the choice: ' + panel.state.error);
      assert.ok(said.some((m) => m.includes(t('work.join.joined', { to: '3' }))), 'told');
    } finally { panel.destroy(); panel.el.remove(); }
    const text = await textOf(ds.id);
    assert.ok(text.includes("'Wall 3 north'") && !text.includes("'Wall 3 south'"), 'my name kept');
    const after = await work.facts(await datasets.get(ds.id));
    assert.ok(after && after.base === 3 && after.state === 'changed', 'no conflict is left');
    return 'ok';
  }, 60000);

  test('work copies: the shared document of a model with two homes is joined without changing home, and its conflicts are kept and settled as its own (P-2302)', async (assert) => {
    /** The copy with its own home in use and the shared document beside it. @param {string} name */
    const beside = async (name) => {
      const ds = await copy(name); const shared = ds.source.cde; const own = Object.assign({}, shared, { connectorId: 'opencde-own-beside', host: '127.0.0.1:8000', documentId: 'doc-own', versionIndex: 7 });
      await datasets.updateMeta(ds.id, { source: Object.assign({}, ds.source, { cde: own, other: shared }) }); return datasets.get(ds.id);
    };
    const c = corpus.cases['01-add-wall-each-side']; const ds = await beside('01-add-wall-each-side');
    const r = await net(true, () => work.join(ds.id, { document: 'doc-w' })); assert.equal(r.state, 'joined'); assert.equal(r.from, 2); assert.equal(r.to, 3);
    const now = (await datasets.get(ds.id)).source; assert.deepEqual([now.cde.documentId, now.cde.versionIndex, now.other.documentId, now.other.versionIndex], ['doc-own', 7, 'doc-w', 3], 'the own copy is still in use, on its own version');
    const walls = (/** @type {string} */ s) => (s.match(/=\s*IFCWALL\(/g) || []).length; assert.equal(walls(await textOf(ds.id)), walls(file(c.baseFile)) + 2, 'both walls are in the model');
    await recipes.undo(ds.id); assert.equal(await textOf(ds.id), file(c.oursFile)); assert.equal((await datasets.get(ds.id)).source.other.versionIndex, 2, 'taken back with its version');

    const hard = await beside('05-same-attribute-conflict'); const clash = corpus.cases['05-same-attribute-conflict'];
    const x = await net(true, () => work.join(hard.id, { document: 'doc-w' })); assert.equal(x.state, 'conflicts'); assert.equal(await textOf(hard.id), file(clash.oursFile), 'nothing is changed');
    assert.equal(await work.seen(hard), null, 'the own copy has no conflict'); const kept = await work.seen(hard, 'doc-w'); assert.ok(kept && kept.conflict && kept.conflict.n === 1);
    const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log() {} } }, hard, { preview: () => {}, conflict: { join: true, latest: 3, clashes: x.conflicts, document: 'doc-w' } }); document.body.appendChild(panel.el);
    try {
      await panel.ready; const pick = panel.el.querySelector('[data-compare-clash-pick]'); const key = pick.getAttribute('data-compare-clash-pick');
      // Both buttons for them all, with a press: a side taken by hand gives way, and the last one pressed holds (P-2123).
      const at = (/** @type {string} */ q) => /** @type {any} */ (panel.el.querySelector(q)); const all = (/** @type {string} */ side) => { const b = at(`[data-compare-clash-all="${side}"]`); (b.querySelector('button') || b).click(); };
      assert.equal(at('[data-conflict-settled]').getAttribute('data-conflict-settled'), '0'); panel.picks[key] = 'ours'; all('theirs');
      assert.deepEqual([panel.picks['*'], panel.picks[key], at('[data-conflict-settled]').getAttribute('data-conflict-settled'), at('[data-compare-clash-pick]').value], ['theirs', undefined, '1', 'theirs'], 'the latest for all');
      all('ours'); assert.equal(at('[data-compare-clash-pick]').value, 'ours'); assert.ok(!at('[data-compare-clash-apply]').hasAttribute('disabled'));
      const done = await net(true, () => panel.settle()); assert.ok(done && done.state === 'joined', panel.state.error);
    } finally { panel.destroy(); panel.el.remove(); }
    const last = (await datasets.get(hard.id)).source; assert.deepEqual([last.cde.versionIndex, last.other.versionIndex], [7, 3]); assert.ok((await textOf(hard.id)).includes("'Wall 3 north'"));
  }, 60000);

  test('work copies: choices hold for the values that were seen; a later version shows its conflicts anew, and what is given up is kept as a version', async (assert) => {
    const c = corpus.cases['05-same-attribute-conflict'];
    const ds = await copy('05-same-attribute-conflict');
    const first = await net(true, () => work.join(ds.id));
    const key = first.conflicts[0].key;
    assert.deepEqual(first.conflicts[0].elements.map((e) => [e.type, e.guid]), [['IFCWALL', '1MergeCorpusGuid000010']], 'the object the conflict lies in');
    await work.choose(ds.id, { [key]: 'theirs' });
    const kept = await work.facts(await datasets.get(ds.id));
    assert.deepEqual(kept && kept.seen && kept.seen.conflict && kept.seen.conflict.picks, { [key]: 'theirs' }, 'the choice is kept with the copy');
    // Someone sends version 4 with another name before the choice is used.
    W.files[4] = file(c.theirsFile).replace("'Wall 3 south'", "'Wall 3 west'"); W.latest = 4;
    const mine = await datasets.get(ds.id);
    await net(true, () => work.check([mine]));
    assert.equal((await work.facts(await datasets.get(ds.id))).state, 'both', 'the conflicts with version 3 are over');
    const again = await net(true, () => work.join(ds.id, { choices: { [key]: 'theirs' } }));
    assert.ok(again.state === 'conflicts' && again.moved && again.to === 4, 'not settled with what the person never saw: ' + JSON.stringify([again.state, again.moved, again.to]));
    assert.deepEqual(again.picks, {}, 'the choice was for another value');
    assert.equal(await textOf(ds.id), file(c.oursFile), 'nothing is changed');
    // The same conflict in version 5, which only another object changed: the choice still holds and is only shown.
    await work.choose(ds.id, { [key]: 'theirs' });
    W.files[5] = W.files[4]; W.latest = 5;
    const held = await net(true, () => work.join(ds.id, { choices: { '*': 'theirs' } }));
    assert.ok(held.moved && held.picks[key] === 'theirs', 'the choice for an unchanged conflict is kept');
    const done = await net(true, () => work.join(ds.id, { choices: held.picks }));
    assert.equal(done.state, 'joined');
    assert.ok((await textOf(ds.id)).includes("'Wall 3 west'"), 'the server\'s name');
    const versions = await datasets.listVersions(ds.id);
    assert.ok(versions.length === 1 && versions[0].label === done.saved, 'the model as it was is a version: ' + JSON.stringify(versions));
    const log = (await datasets.log(ds.id)).map((e) => String((e.details && e.details.description) || '')).join('\n');
    assert.ok(log.includes(t('work.join.chosen', { mine: 0, theirs: 1 })), 'the choices stand in the history');
    await datasets.restoreVersion(ds.id, versions[0].n);
    assert.ok((await textOf(ds.id)).includes("'Wall 3 north'"), 'my name is back');
    assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 2, 'and the copy builds on the version it was made from, so that nobody\'s change is written over');
    return 'ok';
  }, 60000);

  test('work copies: cde_update_dataset takes the server\'s latest version in the same dataset, as the button does, and never over unsent changes unasked (P-3085)', async (assert) => {
    const commands = D.require('data/commands'); const ds = await copy('01-add-wall-each-side'); const c = corpus.cases['01-add-wall-each-side']; let asked = 0; const yes = { approve: async () => { asked++; return true; } };
    await net(true, async () => {
      const row = async () => (await commands.run('list_datasets', {})).result.datasets.find((/** @type {any} */ d) => d.id === ds.id); assert.equal((await row()).server_version, 2, 'the list tells the version');
      const own = await commands.run('cde_update_dataset', { dataset: ds.id, own_changes: null }, yes); assert.ok(!own.ok && own.error === t('commands.err.cde.own', { name: ds.name, n: 1 }), own.error); assert.equal(asked, 0, 'told before the person is asked');
      const no = await commands.run('cde_update_dataset', { dataset: ds.id, own_changes: 'replace' }); assert.ok(!no.ok && no.refused, 'it needs the person\'s yes'); assert.equal(await textOf(ds.id), file(c.oursFile), 'the model is as it was');
      const got = await commands.run('cde_update_dataset', { dataset: ds.id, own_changes: 'replace' }, yes); assert.ok(got.ok, got.error);
      assert.deepEqual([got.result.updated, got.result.from, got.result.server_version, got.result.own_changes, got.result.saved_version], [true, 2, 3, 1, t('work.saved.adopt', { version: '3' })]);
      assert.equal(await textOf(ds.id), file(c.theirsFile), 'the server\'s version is the model'); assert.equal((await row()).server_version, 3); assert.ok((await datasets.get(ds.id)).versions.some((/** @type {any} */ v) => v.label === got.result.saved_version), 'and the own changes lie in a version');
      const again = await commands.run('cde_update_dataset', { dataset: ds.id, own_changes: null }, yes); assert.ok(again.ok, again.error); assert.deepEqual([again.result.updated, again.result.server_version], [false, 3]);
      const wrong = await commands.run('cde_update_dataset', { dataset: table.id, own_changes: null }, yes); assert.ok(!wrong.ok && wrong.error === t('commands.err.model', { name: 'Namn' }), wrong.error);
      const refresh = await refusal(async () => { await (await D.ensure(['families'], () => D.require('api/runner'))).refreshDataset(ds.id); }); assert.equal(refresh, t('api.err.server'), 'an update from the source leaves it alone and says what to do');
      await recipes.undo(ds.id); assert.equal(await textOf(ds.id), file(c.oursFile), 'undo takes it back');
    });
    return 'ok';
  }, 60000);

  test('work copies: cde_merge_dataset joins as the button does, and tells the conflicts for the person to settle (P-3088)', async (assert) => {
    const commands = D.require('data/commands'); const yes = { approve: async () => true }; const ds = await copy('01-add-wall-each-side'); const c = corpus.cases['01-add-wall-each-side'];
    await net(true, async () => {
      const no = await commands.run('cde_merge_dataset', { dataset: ds.id, key: null }); assert.ok(!no.ok && no.refused, 'it needs the person\'s yes'); assert.equal(await textOf(ds.id), file(c.oursFile));
      const got = await commands.run('cde_merge_dataset', { dataset: ds.id, key: null }, yes); assert.ok(got.ok, got.error); const r = got.result;
      assert.deepEqual([r.state, r.from, r.server_version, r.rooms.state, r.conflicts, r.said], ['joined', 2, 3, 'none', { count: 0, list: [] }, t('work.join.joined', { to: '3' })]);
      const walls = (/** @type {string} */ s) => (s.match(/=\s*IFCWALL\(/g) || []).length; assert.equal(walls(await textOf(ds.id)), walls(file(c.baseFile)) + 2, 'both walls'); assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 3);
      assert.equal((await commands.run('cde_merge_dataset', { dataset: ds.id, key: null }, yes)).result.state, 'same'); await recipes.undo(ds.id); assert.equal(await textOf(ds.id), file(c.oursFile), 'undo takes it back');
      const clash = corpus.cases['05-same-attribute-conflict']; const other = await copy('05-same-attribute-conflict'); const stopped = (await commands.run('cde_merge_dataset', { dataset: other.id, key: null }, yes)).result;
      assert.deepEqual([stopped.state, stopped.conflicts.count, stopped.conflicts.list.length], ['conflicts', 1, 1]); assert.ok(stopped.conflicts.list[0].ours !== stopped.conflicts.list[0].theirs && stopped.said === t('work.join.conflicts', { n: 1, to: '3' }), JSON.stringify(stopped)); const told = stopped.conflicts.list[0]; assert.ok(told.property === null && ['Wall 3 north', 'Wall 3 south', t('cde.merge.side.theirs', { latest: '3' })].every((x) => told.said.includes(x)) && !/IFC|'/.test(told.said), 'the values in words: ' + told.said);
      assert.equal(await textOf(other.id), file(clash.oursFile), 'nothing is changed'); assert.equal((await work.facts(await datasets.get(other.id))).state, 'conflict', 'and the button shows them');
      let asked = 0; const wrong = await commands.run('cde_merge_dataset', { dataset: table.id, key: null }, { approve: async () => { asked++; return true; } }); assert.ok(!wrong.ok && !asked && wrong.error === t('commands.err.cde.join', { name: 'Namn' }), wrong.error);
    });
    return 'ok';
  }, 60000);

  test('work copies: the rooms both sides changed around are worked out anew after the join, or told as left when Python does not run (P-3088)', async (assert) => {
    const commands = D.require('data/commands'); const ask = D.require('data/python-ask'); const rooms = D.require('data/merge-rooms'); const fx = D.require('tests/fixtures/merge-rooms');
    const real = { change: bridge.runIfcChangeset, apply: bridge.runIfcApply, state: bridge.state, ready: ask.ready }; const asked = /** @type {any[]} */ ([]); let may = false; let calls = 0;
    /** The room's model as version 2 with ours made here, and theirs as the server's version 3. */
    const made = async () => {
      await connect(); W.latest = 3; W.files = { 2: fx.file('wall', 'base'), 3: fx.file('wall', 'theirs') };
      // The base kept from the tests before is another file of the same version.
      await opencde.keepBase(connector, 'doc-w', 2, enc.encode(W.files[2]));
      const ds = await importer.run(new File([fx.file('wall', 'base')], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Rum i kopia'); created.push(ds.id); const meta = await datasets.get(ds.id);
      await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-w', projectName: 'Projektet', kind: 'document', documentId: 'doc-w', versionIndex: 2, fetchedAt: new Date().toISOString() } }) });
      await new Promise((r) => setTimeout(r, 5)); bridge.runIfcApply = async () => /** @type {any} */ ({ bytes: enc.encode(fx.file('wall', 'ours')), info: { changed: 1, rows: 1, file: 'model.ifc' }, log: [] });
      try { await recipes.apply(ds.id, 'ifc_apply_table', { table: table.id, key: 'guid' }); } finally { bridge.runIfcApply = real.apply; }
      await datasets.save(ds.id); return datasets.get(ds.id);
    };
    try {
      bridge.state = 'idle'; ask.ready = async () => { asked.push(1); if (may) bridge.state = 'ready'; return may; };
      bridge.runIfcChangeset = async (_changes, _bytes) => { calls++; return /** @type {any} */ ({ bytes: (await model.original(ds.id)).bytes, info: { changed: 1, file: 'model.ifc' }, log: [] }); };
      await copy('01-add-wall-each-side'); let ds = await made(); const run = () => commands.run('cde_merge_dataset', { dataset: ds.id, key: null }, { approve: async () => true });
      await net(true, async () => {
        const no = await run(); assert.ok(no.ok, no.error);
        assert.deepEqual([no.result.state, no.result.rooms.state, no.result.rooms.names, no.result.rooms.reason, asked.length, calls], ['joined', 'due', ['Room 1'], t('commands.err.python.read'), 1, 0]);
        assert.ok(no.result.said.includes(t('mergerooms.due', { n: 1, names: 'Room 1' })), no.result.said); assert.equal((await rooms.due(ds.id)).length, 1, 'kept with the copy at its new version, so that Dela asks before it goes');
        may = true; const later = await run(); assert.ok(later.ok, later.error); assert.deepEqual([later.result.state, later.result.rooms.state, calls], ['same', 'done', 1], 'the same command again works them out'); assert.equal((await rooms.due(ds.id)).length, 0);
        ds = await made(); const r = await work.join(ds.id); assert.deepEqual([r.state, r.rooms.state, calls, asked.length], ['joined', 'done', 2, 2], 'the button does it at once when Python runs, and asks for nothing');
        assert.ok(work.words('x', r).includes(t('mergerooms.done', { n: 1, names: 'Room 1' }))); await recipes.undo(ds.id); await recipes.undo(ds.id); assert.equal(await textOf(ds.id), fx.file('wall', 'ours'), 'two steps back');
      });
    } finally { bridge.runIfcChangeset = real.change; bridge.runIfcApply = real.apply; bridge.state = real.state; ask.ready = real.ready; await opencde.keepBase(connector, 'doc-w', 2, enc.encode(file(corpus.cases['01-add-wall-each-side'].baseFile))); }
    return 'ok';
  }, 90000);

  test('work copies: the kept file of a version stays as long as a dataset builds on it', async (assert) => {
    const ds = await copy('01-add-wall-each-side', false);
    const [two, three] = [2, 3].map((n) => enc.encode(W.files[n]));
    await opencde.keepBase(connector, 'doc-w', 2, two);
    await opencde.keepBase(connector, 'doc-w', 3, three);
    const old = await opencde.keptBase(connector, 'doc-w', 2);
    assert.ok(old && dec.decode(old.bytes) === W.files[2], 'version 2 beside version 3');
    assert.equal(dec.decode((await opencde.keptBase(connector, 'doc-w', 3)).bytes), W.files[3]);
    for (const id of created) { const d = await datasets.get(id); if (d && d.source && d.source.cde && Number(d.source.cde.versionIndex) === 2) await datasets.updateMeta(id, { source: Object.assign({}, d.source, { cde: Object.assign({}, d.source.cde, { versionIndex: 3 }) }) }); }
    await opencde.keepBase(connector, 'doc-w', 3, three);
    assert.equal(await opencde.keptBase(connector, 'doc-w', 2), null, 'gone when nothing builds on it');
    assert.ok(ds.id);
    return 'ok';
  }, 60000);

  test('work copies: sending a model others have changed joins it first; a conflict opens the list by object and nothing goes', async (assert) => {
    const ds = await copy('05-same-attribute-conflict');
    const said = /** @type {string[]} */ ([]); const set = /** @type {any[]} */ ([]); const modes = /** @type {string[]} */ ([]);
    const overlays = D.require('ui/overlays');
    const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show: (m) => said.push(m) }, dialog: overlays.dialog }, shell: { log: () => {}, activate: (m) => modes.push(m) }, services: {},
      store: { get: () => ({ datasets: [ds] }), set: (v) => set.push(v), subscribe: () => () => {} } });
    W.hits = [];
    await D.ensure(['cde', 'dela']);
    await net(true, () => D.require('ui/datasets/server-send').create(ctx).newVersionOf(ds));
    assert.ok(set.length === 1 && set[0].openModelCompare.conflict.join && set[0].openModelCompare.conflict.clashes.length === 1, 'the conflicts are opened: ' + said.join(' | '));
    assert.deepEqual(modes, ['rita']);
    assert.ok(!W.hits.some((u) => /upload/.test(u)), 'nothing goes up');
    // The model's own card says the same, from this browser, with the way to the conflicts.
    W.hits = [];
    const card = D.require('ui/kinds/insight-cards').cdeCard(ctx, ds);
    document.body.appendChild(card);
    try {
      for (let i = 0; i < 200 && !card.querySelector('[data-cde-work]'); i++) await new Promise((r) => setTimeout(r, 25));
      const part = card.querySelector('[data-cde-work]');
      assert.ok(part && part.getAttribute('data-cde-work') === 'conflict' && part.querySelector('[data-cde-conflicts-open]'), 'the state on the card: ' + card.textContent.slice(0, 300));
      assert.equal(W.hits.length, 0, 'the server is not asked');
    } finally { card.remove(); }
    return 'ok';
  }, 60000);

  test('conflicts by object: a thing in one object under it, a shared thing by itself, values without STEP\'s types and quotes', (assert) => {
    const list = D.require('ui/bearbeta/conflict-list');
    const wall = { id: 1, guid: 'w1', type: 'IFCWALL', name: 'V1' }; const door = { id: 2, guid: 'd1', type: 'IFCDOOR', name: 'D1' };
    const x = (step, key, elements, more) => Object.assign({ key, step_id: step, elements, elementsTotal: elements.length, section: 'data', kind: 'attribute' }, more);
    const got = list.groups([x(1, 'w1.Name', [wall]), x(9, '#9.NominalValue', [wall]), x(7, '#7.Depth', [wall, door]), { key: '*', kind: 'file', section: 'data' }]);
    assert.deepEqual(got.map((g) => [g.key, g.conflicts.length]), [['w1', 2], ['#7', 1], ['*', 1]]);
    assert.deepEqual(["IFCLABEL('it''s')", '.EXTERNAL.', '$', null, "'EI 60'", '2.5'].map(list.plain), ["it's", 'EXTERNAL', '–', '–', 'EI 60', '2.5']);
    assert.deepEqual([list.sideOf({ '*': 'ours' }, 'a'), list.sideOf({ '*': 'ours', a: 'none' }, 'a'), list.sideOf({ '*': 'ours', a: 'theirs' }, 'a'), list.sideOf({}, 'a')], ['ours', '', 'theirs', '']);
    return 'ok';
  });

  test('work copies: the cards on the page Servrar say how each copy stands, and the buttons wait for the net', async (assert) => {
    const ds = await copy('01-add-wall-each-side');
    await net(true, () => work.check([ds]));
    const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show: () => {} } }, shell: { log: () => {}, activate: () => {} }, store: { get: () => ({ datasets: [ds] }), set: () => {} } });
    const cards = D.require('ui/datasets/work-copies').create(ctx);
    document.body.appendChild(cards.el);
    try {
      await net(false, async () => {
        await cards.load();
        const row = cards.el.querySelector(`[data-work-copy="${ds.id}"]`);
        assert.ok(row && row.getAttribute('data-work-state') === 'both', 'the copy with its state');
        assert.ok(cards.el.querySelector('[data-work-offline]'), 'the page says that the net is gone');
        assert.ok(row.querySelector('[data-work-join]').hasAttribute('disabled'), 'the join waits');
      });
      await net(true, async () => {
        await cards.load();
        assert.ok(!cards.el.querySelector('[data-work-offline]') && !cards.el.querySelector('[data-work-join]').hasAttribute('disabled'), 'the net is back');
        // Two servers whose sources are gone are both named, each once (J113).
        const real = work.check; work.check = async () => ({ checked: 0, errors: ['Ett saknas.', 'Två saknas.', 'Ett saknas.'] });
        try { /** @type {any} */ (cards.el.querySelector('[data-work-check] button')).click(); for (let i = 0; i < 100 && !cards.el.textContent.includes('Ett saknas. Två saknas.'); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(cards.el.textContent.includes('Ett saknas. Två saknas.'), 'both named'); assert.ok(!cards.el.textContent.includes('Två saknas. Ett saknas.'), 'each once'); } finally { work.check = real; }
      });
    } finally { cards.el.remove(); }
    return 'ok';
  }, 60000);

  test('same file: the other projects are read on a press only, each place told by its content, and only one of our own versions can be followed (P-382)', async (assert) => {
    const ds = await copy('01-add-wall-each-side');
    const sameFile = D.require('data/same-file');
    const [one, two, alien] = ['a', 'b', 'c'].map((x) => x.repeat(64));
    const doc = (id, file, sha256, version) => ({ document_id: id, title: 'Titel ' + id, latest_version: { version_index: version, files: [{ file_name: file, size_in_bytes: 10, sha256 }] } });
    W.parts = ['list', 'versions']; W.sums = { 1: one, 2: two };
    W.docs = { 'p-w': [doc('doc-w', 'model.ifc', alien, 3), doc('doc-n', 'annan.ifc', alien, 1)], 'p-2': [doc('d1', 'kopia.ifc', one, 4), doc('d2', 'annat namn.ifc', two.toUpperCase(), 1), doc('d3', 'Model.ifc', alien, 2)] };
    try {
      await opencde.capabilities(connector, { force: true });
      const f = await work.facts(ds);
      W.hits = [];
      const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show: () => {} } } });
      const dialog = D.require('ui/datasets/same-file').body(ctx, f);
      await dialog.ready;
      assert.equal(W.hits.length, 0, 'opening it asks nothing');
      await net(true, () => dialog.look());
      assert.equal(dialog.state.error, '');
      const got = Object.fromEntries(dialog.state.rec.places.map((p) => [p.documentId, p.state + ':' + p.ours]));
      assert.deepEqual(got, { d1: 'behind:1', d2: 'current:2', d3: 'differs:0' }, 'an earlier version, the same, and another content under our name');
      assert.ok(dialog.state.rec.errors.length === 1 && dialog.state.rec.errors[0] === t('samefile.err.forbidden', { project: 'Stängt för mig' }), 'a project that could not be read is said in the app\'s words (J114): ' + dialog.state.rec.errors.join(' '));
      const can = (id) => !!dialog.el.querySelector(`[data-same-place="${id}"] [data-same-send]`);
      assert.ok(can('d1') && can('d2') && !can('d3'), 'our versions can be followed, a content of theirs never');
      assert.ok(!sameFile.takes({ ours: 2 }, 2, 0) && sameFile.takes({ ours: 1 }, 2, 0), 'nothing to send where it is the same');
      assert.equal((await sameFile.kept(ds)).places.length, 3, 'kept with the dataset');
      assert.ok(!W.hits.some((u) => /download|upload|tok-work/.test(u)), 'lists only, and the token in no address');
    } finally { W.parts = null; W.sums = {}; await opencde.capabilities(connector, { force: true }); }
    return 'ok';
  }, 60000);

  test('server notices: a server is asked only when turned on, allowed, signed in and reachable; a new version and an answer by another are told', async (assert) => {
    const ds = await copy('01-add-wall-each-side', false);
    await net(true, async () => {
      W.hits = [];
      assert.equal(await serverWatch.look({ id: 'x', source: { kind: 'file' } }), 'none', 'a file of one\'s own');
      assert.equal(await serverWatch.look(ds), 'off', 'off until turned on');
      assert.equal(W.hits.length, 0, 'nothing asked while off');
      await serverWatch.setOn(connector, true);
      const asked = /** @type {string[]} */ ([]);
      const flag = localStorage.getItem('dataspatium.consent'); const kept = await idb.getSetting('consent.opencde', null);
      localStorage.removeItem('dataspatium.consent'); await consent.set('opencde', null);
      consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: true, remember: false }; });
      try {
        assert.equal(await serverWatch.look(ds), 'consent', 'no consent kept: left alone');
        assert.equal(asked.length, 0, 'and the person is not asked'); assert.equal(W.hits.length, 0);
      } finally { consent.setAsker(/** @type {any} */ (null)); await consent.set('opencde', kept); if (flag !== null) localStorage.setItem('dataspatium.consent', flag); }
      const now = Date.now() + 60000;
      const event = (topic, guid, author, ms) => ({ topic_guid: topic, comment_guid: guid, author, date: new Date(now + ms).toISOString(), actions: [{ type: 'comment_created' }] });
      W.events = [event('t-mine', 'c1', 'someone@example.org', 0), event('t-mine', 'c2', 'me@example.org', 1), event('t-other', 'c3', 'someone@example.org', 2)];
      assert.equal(await serverWatch.look(ds), 'asked');
      const news = await serverWatch.pending();
      assert.deepEqual(news.map((n) => n.kind).sort(), ['answer', 'version'], 'the version, and the answer in one\'s own issue only: ' + JSON.stringify(news));
      const answer = /** @type {any} */ (news.find((n) => n.kind === 'answer'));
      assert.ok(answer.name === 'Dörren' && answer.author === 'someone@example.org', 'who answered in what');
      W.hits = [];
      await serverWatch.look(ds);
      assert.equal((await serverWatch.pending()).length, 2, 'told once');
      const query = decodeURIComponent((W.hits.find((u) => u.includes('/comments/events')) || '').replace(/\+/g, ' '));
      assert.ok(query.includes(new Date(now + 2).toISOString()), 'the next question goes from the last event: ' + query);
      assert.ok(!W.hits.some((u) => u.includes('tok-work')), 'the token is in no address');
      await serverWatch.dismiss(answer.id);
      assert.equal((await serverWatch.pending()).length, 1, 'put away');
      await work.join(ds.id);
      assert.equal((await serverWatch.pending()).length, 0, 'a version taken in is no news');
      W.down = true;
      assert.ok(await refusal(() => serverWatch.look(ds)), 'a server that is down is a failure, for the longer wait');
      W.down = false;
    });
    W.hits = [];
    assert.equal(await net(false, () => serverWatch.look(ds)), 'away', 'without the net'); assert.equal(W.hits.length, 0);
    await opencde.logout(connector); W.hits = [];
    assert.equal(await net(true, () => serverWatch.look(ds)), 'signin', 'signed out'); assert.equal(W.hits.length, 0);
    await serverWatch.setOn(connector, false);
    assert.equal(await serverWatch.look(ds), 'off'); assert.equal((await serverWatch.news()).length, 0, 'the notices went with it');
    return 'ok';
  }, 60000);

  test('server notices: the net back tells of the copies changed without it, once and until they are sent, and asks no server', async (assert) => {
    const ds = await copy('01-add-wall-each-side');
    W.hits = [];
    const mine = async () => (await serverWatch.pending()).filter((n) => n.kind === 'changed' && n.datasetId === ds.id);
    assert.equal(await serverWatch.changedSince([ds], new Date(Date.now() + 1000).toISOString()), 0, 'not changed since then');
    const since = new Date(Date.parse(ds.updatedAt) - 1000).toISOString();
    assert.equal(await serverWatch.changedSince([ds, { id: 'x', updatedAt: '9' }], since), 1);
    await serverWatch.changedSince([ds], since);
    assert.equal((await mine()).length, 1, 'told once');
    assert.equal(W.hits.length, 0, 'no server is asked');
    await new Promise((r) => setTimeout(r, 5));
    const now = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, now.source, { cde: Object.assign({}, now.source.cde, { fetchedAt: new Date().toISOString() }) }) });
    assert.equal((await mine()).length, 0, 'over when it is sent');
    return 'ok';
  }, 60000);

  test('take along: the app\'s files count as kept only when each is in the browser', async (assert) => {
    const along = D.require('data/take-along'); const kept = new Set(['a']); const asked = [];
    const o = (deaf) => ({ urls: ['a', 'b', 'c'], tries: 2, match: async (u) => kept.has(u), ask: async (u) => { asked.push(u); if (u === deaf) throw new Error('offline'); kept.add(u); } });
    assert.deepEqual(await along.keepApp(o('c')), ['c'], 'the one that did not come');
    assert.deepEqual(asked, ['b', 'c'], 'what is there is not asked for');
    assert.deepEqual(await along.keepApp(o('')), []);
    return 'ok';
  });

  test('take along: what is here is read without a server, and what is missing is fetched on a press only', async (assert) => {
    const ds = await copy('01-add-wall-each-side', false);
    const along = D.require('data/take-along');
    const catalog = await D.ensure(['engines'], () => D.require('engines/python/catalog'));
    const real = { cachedPackages: catalog.cachedPackages, specsFor: catalog.specsFor };
    // Firefox asks the person whether the storage may be kept, and the promise waits for the answer.
    const persist = idb.requestPersist; let persistAsked = 0;
    idb.requestPersist = () => { persistAsked++; return new Promise(() => {}); };
    const got = /** @type {string[]} */ ([]);
    catalog.cachedPackages = async () => got.length === 2; catalog.specsFor = async () => [{ id: 'one' }, { id: 'two' }];
    try {
      // Another document's number, so that no file is kept for it from the tests before.
      W.files[1] = W.files[2];
      const meta = await datasets.get(ds.id);
      await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: Object.assign({}, meta.source.cde, { versionIndex: 1 }) }) });
      W.hits = [];
      const view = D.require('ui/datasets/take-along').body(/** @type {any} */ ({ ui: { button: D.require('ui/basic').button } }), { id: ds.id, name: ds.name });
      await view.ready;
      const part = (id) => view.state.rec.parts.find((p) => p.id === id);
      assert.ok(part('file').ok && !part('base').ok && !part('tools').ok, 'the file is here, the rest is not: ' + JSON.stringify(view.state.rec));
      assert.equal(W.hits.length, 0, 'opening it asks nothing');
      assert.ok((await net(false, () => refusal(() => along.prepare(ds.id)))) === t('work.err.offline'), 'nothing to fetch without the net');
      // Signed out: the base says which server to sign in to, and the press in the dialog brings the sign-in before it fetches.
      await opencde.logout(connector);
      const spec = { verified: async () => null, ensure: async () => { throw new Error('none here'); } };
      const refused = await net(true, () => along.prepare(ds.id, { components: spec }));
      assert.ok(refused.errors.some((e) => e.includes(t('opencde.err.signin.first', { name: connector.name }))), 'which server: ' + refused.errors.join('; '));
      const flow = { login: opencde.login, redirectUri: opencde.redirectUri, openLoginWindow: opencde.openLoginWindow }; const pressed = [];
      opencde.redirectUri = () => REDIRECT; opencde.openLoginWindow = (c) => { pressed.push(c ? 'window ' + c.id : 'window without its source'); return null; };
      opencde.login = async (c) => { pressed.push(c.id); await flow.login(c, { popup, redirectUri: REDIRECT }); };
      try {
        const fetching = net(true, () => D.require('ui/datasets/work-copies').signIn(part('base').server));
        assert.deepEqual(pressed, ['window ' + connector.id], 'the window opens in the click itself, for the source, so that none covers a question about another host (P-996)');
        await fetching;
        assert.deepEqual(pressed, ['window ' + connector.id, connector.id], 'and then the sign-in');
        await net(true, () => D.require('ui/datasets/work-copies').signIn(part('base').server));
        assert.equal(pressed.length, 2, 'signed in already: nothing is asked');
      } finally { Object.assign(opencde, flow); }
      const out = await net(true, () => along.prepare(ds.id, { components: { verified: async () => null, ensure: async (spec) => { got.push(spec.id); } } }));
      assert.deepEqual(got, ['one', 'two'], 'the tools one by one');
      assert.ok(persistAsked > 0, 'the browser is asked to keep it, and not waited for');
      assert.ok(out.parts.find((p) => p.id === 'base').ok && out.parts.find((p) => p.id === 'tools').ok, 'both are here: ' + JSON.stringify(out));
      assert.ok(W.hits.some((u) => u.includes('/versions/1/download')), 'the version the copy builds on');
      W.hits = [];
      assert.ok((await net(false, () => along.readiness(ds))).parts.length === 4 && !W.hits.length, 'and read without the net');
      assert.ok(!D.require('data/work-copies').mergeable(Object.assign({}, meta, { model: Object.assign({}, meta.model, { geometry: 'server' }) })), 'a model with the server\'s geometry only cannot be changed');
    } finally { Object.assign(catalog, real); idb.requestPersist = persist; }
    return 'ok';
  }, 60000);

  test('work copies: no empty sign-in window opens over the question about another host (P-996)', async (assert) => {
    const work2 = D.require('ui/datasets/work-copies'); const answers = D.require('api/families/opencde-answers');
    const own = { id: connector.id, get: connectors.get }; const real = { login: opencde.login, redirectUri: opencde.redirectUri }; const open = window.open; const opened = []; const windows = []; const state = await D.require('tests/harness').consentKept('opencde');
    const other = Object.assign({}, connector, { auth: Object.assign({}, connector.auth, { type: 'oauth2', authUrl: 'https://login-work.example/auth', tokenUrl: 'https://login-work.example/token' }) });
    const key = 'dataspatium.consent'; const override = localStorage.getItem(key); let source = other;
    try {
      localStorage.removeItem(key);
      await opencde.logout(connector); await consent.set('opencde', 'granted');
      opencde.redirectUri = () => REDIRECT; window.open = /** @type {any} */ (() => { const w = { closed: false, close() { this.closed = true; } }; opened.push(w); return w; });
      connectors.get = async (id) => (id === own.id ? source : own.get(id)); opencde.login = async (_c, o) => { windows.push(o && o.window); };
      await work2.beforeSignIn([own.id]); await net(true, () => work2.signIn(own.id));
      assert.deepEqual([opened.length, windows], [0, [undefined]], 'none is opened, and the sign-in asks first');
      // Read while it had one host only, and changed before the press: the window opened is closed again.
      source = connector; await work2.beforeSignIn([own.id]); source = other;
      assert.ok(!answers.unasked(connector) && answers.unasked(other), 'one host, and two'); { await net(true, () => work2.signIn(own.id)); assert.ok(opened.every((w) => w.closed) && windows[1] === undefined, 'closed before the question'); }
    } finally {
      window.open = open; connectors.get = own.get; Object.assign(opencde, real); if (override !== null) localStorage.setItem(key, override); await consent.set('opencde', state === 'denied' ? 'denied' : null); await work2.beforeSignIn([own.id]);
    }
    return `${opened.length} opened`;
  }, 30000);

  test('work copies: the sign-in window opens in the press itself on the page, on the model\'s card and in Samma fil, for a source read beforehand (P-1215)', async (assert) => {
    const ds = await copy('01-add-wall-each-side'); await net(true, () => work.check([ds])); await opencde.logout(connector);
    const real = { login: opencde.login, redirectUri: opencde.redirectUri, openLoginWindow: opencde.openLoginWindow }; const pressed = [];
    const waitFor = async (fn, what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 10000) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 20)); } };
    const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show: () => {} } }, shell: { log: () => {}, activate: () => {} }, store: { get: () => ({ datasets: [ds] }), set: () => {} } });
    const click = (el) => (el.querySelector('button') || el).click();
    opencde.redirectUri = () => REDIRECT; opencde.openLoginWindow = (c) => { pressed.push(c.id); return null; }; opencde.login = async () => { throw new Error('stopped here'); };
    const cards = D.require('ui/datasets/work-copies').create(ctx); document.body.append(cards.el); let card = null; let dialog = null;
    try {
      await net(true, async () => {
        await cards.load(); click(cards.el.querySelector('[data-work-join]')); assert.deepEqual(pressed, [connector.id], 'on the page Servrar'); await waitFor(() => cards.state.error === 'stopped here' && !cards.state.busy, 'the end');
        card = D.require('ui/kinds/insight-cards').cdeCard(ctx, ds); document.body.append(card);
        click(await waitFor(() => card.querySelector('[data-cde-join]'), 'the button of the card')); await waitFor(() => card.textContent.includes('stopped here'), 'the end on the card'); assert.equal(pressed.length, 2, 'on the card');
        dialog = D.require('ui/datasets/same-file').body(ctx, await work.facts(ds)); document.body.append(dialog.el);
        assert.ok(dialog.el.querySelector('[data-same-find]').hasAttribute('disabled'), 'the button waits for the source'); await dialog.ready;
        click(dialog.el.querySelector('[data-same-find]')); assert.equal(pressed.length, 3, 'in Samma fil'); await waitFor(() => dialog.state.error === 'stopped here', 'the end in the dialog');
      });
    } finally { Object.assign(opencde, real); cards.el.remove(); if (card) card.remove(); if (dialog) dialog.el.remove(); }
    return 'ok';
  }, 60000);

  test('work copies: cleanup', async () => {
    if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
