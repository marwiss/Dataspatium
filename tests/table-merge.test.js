// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of data/table-merge and a table's join with a server's latest version (P-772): the merge itself, and the whole way with a mocked OpenCDE server. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  /** @returns {Promise<any>} */
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const recipes = D.require('data/recipes');
  const merger = D.require('data/table-merge');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const work = D.require('data/work-copies');
  const BASE = 'dataspatium-asset://tests/table-merge-cde';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const enc = new TextEncoder();
  const json = (data, status) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, status ? { status } : {});
  /** The server: its versions' files, and whether it is a Dataregium. */
  const W = { latest: 2, files: /** @type {Record<number, string>} */ ({}), dataregium: true, hits: /** @type {string[]} */ ([]) };
  D.net.virtual('tests/table-merge-cde/', async (url) => {
    const path = (url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname).split('?')[0];
    W.hits.push(path);
    if (path === '/.well-known/dataregium') return W.dataregium ? json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: {} }) : json({ message: 'Not Found' }, 404);
    if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] });
    if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token' });
    if (path === '/foundation/oauth2/token') return json({ access_token: 'tok-table', refresh_token: 'r', expires_in: 3600 });
    if (path === '/documents/1.0/document-versions') return json({ versions: [{ document_id: 'doc-t', version_index: W.latest, version_number: String(W.latest), file_description: { name: 'rum.csv', size_in_bytes: 1 } }] });
    const m = /^\/documents\/1\.0\/documents\/doc-t\/versions\/(\d+)\/download$/.exec(path);
    if (m && W.files[Number(m[1])]) return { kind: 'text', data: W.files[Number(m[1])] };
    return json({ message: 'Not Found' }, 404);
  });
  const V2 = 'nr;namn;yta\n1;Kök;12,5\n2;Hall;30,25\n3;Bad;7,5\n';
  let connector = /** @type {any} */ (null);
  const created = /** @type {string[]} */ ([]);
  /** A table imported from version 2 of the document, with the cells given changed here. @param {string} theirs version 3 @param {Array<[number, string, any]>} edits row number, column, value */
  async function copy(theirs, edits = [], specs = null) {
    if (!connector) {
      connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dm-test-table', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
    }
    W.latest = 3; W.files = { 2: V2, 3: theirs };
    const ds = await importer.run(new File([V2], 'rum.csv', { type: 'text/csv' }), {}, specs, 'Rum');
    created.push(ds.id);
    const meta = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-t', projectName: 'Projektet', kind: 'document', documentId: 'doc-t', versionIndex: 2, fileName: 'rum.csv', fetchedAt: new Date().toISOString() } }) });
    await new Promise((r) => setTimeout(r, 5));
    for (const [rowid, column, value] of edits) await recipes.apply(ds.id, 'edit_cell', { rowid, column, value });
    await datasets.save(ds.id);
    return datasets.get(ds.id);
  }
  const rows = async (id) => datasets.query(id);

  test('table merge: cell by cell on the key, typed, with rows and columns that came and went', async (assert) => {
    const col = (name, type) => ({ name, type });
    const side = (columns, list) => ({ columns, rows: list, ids: list.map((_r, i) => i + 1) });
    const three = [col('nr', 'integer'), col('namn', 'text'), col('yta', 'number')];
    const base = side(three, [[1, 'A', 12.5], [2, 'B', 30], [3, 'C', 7]]);
    const r = await merger.merge(base, side(three, [[1, 'A', 99], [2, 'B', 30], [3, 'C', 7], [8, 'Min', 1]]), side(three.concat(col('plan', 'text')), [[1, 'Aa', 12.5, 'x'], [3, 'C', 7, 'y'], [9, 'Din', 2, 'z']]), { key: 'nr' });
    assert.ok(r.ok, JSON.stringify(r.conflicts));
    assert.deepEqual(r.counts, { cells: 1, added: 1, removed: 1 });
    assert.deepEqual(r.patch.removed, [2], 'the row taken away there and untouched here');
    assert.deepEqual(r.patch.added, [[9, 'Din', 2, 'z']]);
    assert.deepEqual(r.patch.addColumns.map((c) => c.name), ['plan']);
    const c = await merger.merge(base, side(three, [[1, 'X', 12.5], [2, 'B2', 30]]), side(three, [[1, 'Y', 12.5], [3, 'C3', 7]]), { key: 'nr' });
    assert.deepEqual(c.conflicts.map((x) => [x.kind, x.guid, x.deletedBy]), [['attribute', '1', null], ['row', '2', 'theirs'], ['row', '3', 'ours']]);
    // A row the server took away, with something written in a column only this table has: asked about, and gone when that is empty.
    const mine = (note) => merger.merge(base, side(three.concat(col('egen', 'text')), [[1, 'A', 12.5, null], [2, 'B', 30, note], [3, 'C', 7, null]]), side(three, [[1, 'A', 12.5], [3, 'C', 7]]), { key: 'nr' });
    const noted = await mine('Min anteckning'); const blank = await mine(null);
    assert.deepEqual([noted.conflicts.map((x) => [x.kind, x.guid, x.deletedBy]), noted.patch.removed, blank.conflicts.length, blank.patch.removed], [[['row', '2', 'theirs']], [], 0, [2]]);
    assert.ok(noted.conflicts[0].ours.includes('Min anteckning'), noted.conflicts[0].ours);
    assert.equal(merger.fit('1 234,5', 'number', 'comma'), 1234.5); assert.equal(merger.fit('okänd', 'number'), 'okänd', 'what the type cannot hold is kept');
    // A code is no number, unless the column's codes were made numbers here.
    assert.deepEqual(['007', '0', '0,5'].map((v) => merger.fit(v, 'integer', 'comma')), ['007', 0, 0.5]); assert.equal(merger.fit('007', 'integer', 'point', true), 7);
    const cols = [{ name: 'nr', type: 'integer' }]; const read = (list, base) => merger.sideOf({ columns: ['nr'], rows: list.map((v) => [v]) }, cols, 'point', base);
    const plain = await read(['1', '2'], null); const codes = await read(['001', '002'], null);
    assert.deepEqual([(await read(['1', '007'], plain)).rows, codes.rows, (await read(['001', '007'], codes)).rows], [[[1], ['007']], [[1], [2]], [[1], [7]]]);
    assert.equal(merger.typeFor('integer', 1.5), 'number'); assert.equal(merger.typeFor('number', 'okänd'), 'text');
    return 'ok';
  });

  test('table merge: a table changed on both sides is joined with the server\'s latest, and an undo takes it all back', async (assert) => {
    const ds = await copy('nr;namn;yta\n1;Kök;14,0\n2;Hall;30,25\n4;Klädkammare;3,5\n', [[2, 'namn', 'Entré']]);
    const before = await rows(ds.id);
    const asked = await work.join(ds.id);
    assert.equal(asked.state, 'key', 'no key is known'); assert.ok(asked.keys.includes('nr') && asked.keys.includes('namn'), asked.keys.join());
    assert.deepEqual(await rows(ds.id), before, 'nothing changed yet');
    const r = await work.join(ds.id, { key: 'nr' });
    assert.equal(r.state, 'joined', JSON.stringify(r));
    assert.deepEqual(await rows(ds.id), [[1, 'Kök', 14], [2, 'Entré', 30.25], [4, 'Klädkammare', 3.5]]);
    assert.ok(r.note.includes(t('tablemerge.done', { cells: 1, added: 1, removed: 1 })), r.note);
    let meta = await datasets.get(ds.id);
    assert.equal(meta.source.cde.versionIndex, 3); assert.equal(meta.source.mergeKey, 'nr', 'the key is remembered');
    assert.ok(!(await recipes.steps(ds.id)).some((s) => s.op === 'table_stored'), 'in the history, not in the recipe');
    await recipes.undo(ds.id);
    meta = await datasets.get(ds.id);
    assert.deepEqual(await rows(ds.id), before); assert.equal(meta.source.cde.versionIndex, 2, 'back on the version it built on');
    await recipes.redo(ds.id);
    assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 3);
    return 'ok';
  }, 60000);

  test('table merge: a column left out at the import is remembered and stays out', async (assert) => {
    const ds = await copy(V2.replace('30,25', '31,0'), [], [{ name: 'nr', type: 'integer' }, { name: 'namn', type: 'text' }, { name: 'yta', type: 'number', decimal: 'comma', include: false }]);
    assert.deepEqual(ds.importOptions.leftOut, ['yta']);
    const r = await work.join(ds.id, { key: 'nr' });
    assert.equal(r.state, 'joined'); assert.ok(r.note.includes(t('tablemerge.aside', { names: 'yta' })), r.note);
    assert.deepEqual((await datasets.columns(ds.id)).map((c) => c.name), ['nr', 'namn']);
    return 'ok';
  }, 60000);

  test('table merge: the dialogs ask for the key and a side per conflict, and what is given up is saved first', async (assert) => {
    const ds = await copy(V2.replace('Kök', 'Pentry').replace('30,25', '31,0'), [[1, 'namn', 'Matplats']]);
    const said = /** @type {string[]} */ ([]);
    const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show: (m) => said.push(m) }, dialog: D.require('ui/overlays').dialog }, shell: { log: () => {}, activate: () => {} }, store: { get: () => ({ datasets: [ds] }), set: () => {} } });
    const press = (dialog, sel) => /** @type {HTMLElement} */ (dialog.querySelector(sel)).click();
    const joining = D.require('ui/datasets/work-copies').joinHere(ctx, ds.id, ds.name);
    const first = await waitFor(() => document.querySelector('dialog[open] [data-table-join="key"]'), 20000, 'the question of the key');
    const pick = first.querySelector('[data-table-join-key]');
    assert.ok(pick.options.some((o) => o.value === 'nr'), 'the columns that can');
    pick.value = 'nr';
    press(first.closest('dialog'), '.dm-dialog-actions dm-button[variant="primary"] button');
    const second = await waitFor(() => document.querySelector('dialog[open] [data-table-join="conflicts"] [data-conflict-group]'), 20000, 'the conflicts');
    assert.ok(second.textContent.includes('nr 1'), 'named by the key: ' + second.textContent);
    assert.ok(second.textContent.includes(t('work.clash.row', { what: 'namn', base: 'Kök', ours: 'Matplats', theirs: 'Pentry' })), second.textContent);
    const dialog = second.closest('dialog');
    const side = /** @type {any} */ (second.querySelector('[data-compare-clash-pick]'));
    side.value = 'theirs'; side.dispatchEvent(new Event('change', { bubbles: true }));
    const apply = await waitFor(() => { const b = dialog.querySelector('[data-compare-clash-apply]'); return b && !b.hasAttribute('disabled') ? b : null; }, 5000, 'the button');
    /** @type {HTMLElement} */ (apply.querySelector('button') || apply).click();
    const r = await joining;
    assert.equal(r.state, 'joined', JSON.stringify(r));
    assert.deepEqual(await rows(ds.id), [[1, 'Pentry', 12.5], [2, 'Hall', 31], [3, 'Bad', 7.5]]);
    assert.ok((await datasets.listVersions(ds.id)).some((v) => v.label === t('work.saved', { version: '3' })), 'saved before my name was given up');
    assert.ok(said.some((m) => m.includes(t('work.join.saved', { name: t('work.saved', { version: '3' }) }))), said.join(' | '));
    return 'ok';
  }, 90000);

  test('table merge: a table goes to a server that does not look at the base only when it has been joined', async (assert) => {
    W.dataregium = false;
    const guard = await D.ensure(['cde', 'dela'], () => D.require('ui/share/version-guard'));
    const kept = await opencde.capabilities(connector, { force: true });
    assert.equal(kept.present, false);
    const asked = /** @type {string[]} */ ([]);
    const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show: () => {} }, dialog: { open: async (o) => { asked.push(o.body.getAttribute('data-version-guard')); return 'send'; } } }, shell: { log: () => {}, activate: () => {} }, store: { get: () => ({ datasets: [] }), set: () => {} } });
    try {
      let ds = await copy(V2.replace('Bad', 'Dusch'), [[1, 'yta', 13]]);
      await merger.remember(ds.id, 'nr');
      const ready = await guard.joined(ctx, connector, await datasets.get(ds.id), false);
      assert.ok(ready && ready.source.cde.versionIndex === 3, 'joined, and on the latest');
      assert.deepEqual(await rows(ds.id), [[1, 'Kök', 13], [2, 'Hall', 30.25], [3, 'Dusch', 7.5]]);
      assert.equal(asked.length, 0, 'nothing to ask');
      // No column tells the rows: it stops, whatever is answered.
      ds = await copy('nr;namn;yta\n1;Kök;1\n1;Kök;1\n');
      assert.equal(await guard.joined(ctx, connector, ds, false), null);
      assert.deepEqual(asked, ['stop']);
    } finally { W.dataregium = true; await opencde.capabilities(connector, { force: true }); }
    return 'ok';
  }, 60000);

  test('table merge: cleanup', async () => {
    if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
