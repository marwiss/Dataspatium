// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of an element's history (data/element-history, ui/bearbeta/history-section, P-844): saved versions followed one to the next by
 * GlobalId, and by the one the element had before; what changed, who the file's IfcOwnerHistory names and when; a version where it is
 * not; the steps in the app that name it; a server's versions compared by the server, and its own history of the element (P-2370), from
 * made-up ones. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 20000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const press = (el) => (el.querySelector('button') || el).click();
  /** A model in one of its states: the wall's name, fire rating and place, who wrote it last, and whether the slab is there. */
  function state(o) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'historik.ifc' });
    const owner = (person, seconds) => m.add(`IFCOWNERHISTORY(#${m.add(`IFCPERSONANDORGANIZATION(#${m.add(person)},#${m.add("IFCORGANIZATION($,'Provkontoret',$,$,$)")},$)`)},#${m.add(`IFCAPPLICATION(#${m.add("IFCORGANIZATION($,'Provbolaget',$,$,$)")},'1','Provprogrammet','prov')`)},$,.MODIFIED.,${seconds},$,$,${seconds})`);
    const history = owner(o.nobody ? "IFCPERSON('user','User',$,$,$,$,$,$)" : "IFCPERSON($,'Provare','Petra',$,$,$,$,$)", o.seconds);
    const guid = m.G(); const slabGuid = m.G();
    const wall = m.add(`IFCWALL('${o.guid || guid}',#${history},'${o.name}',$,$,#${m.place(o.x || 0, 0, 0)},#${m.box(4, 0.2, 3)},$,.STANDARD.)`);
    const all = [wall];
    if (o.slab) all.push(m.add(`IFCSLAB('${slabGuid}',#${history},'Platta',$,$,#${m.place(0, 0, -0.2)},#${m.box(4, 4, 0.2)},$,.FLOOR.)`));
    m.contain(m.storeys[0], all);
    m.properties([wall], 'Pset_WallCommon', { FireRating: `IFCLABEL('${o.fire}')` });
    return { m, guid, slabGuid, wall };
  }

  test('element history: the rows of versions in turn, and a server\'s diff read for one element (P-844)', async (assert) => {
    const history = await D.ensure(['bearbeta'], () => D.require('data/element-history'));
    const at = (name, owner, more = {}) => Object.assign({ guid: 'g', id: 1, fields: { namn: name }, props: new Map([['P.a', 1]]), place: null, owner }, more);
    const petra = { who: 'Petra Provare', app: 'P', at: '', action: 'MODIFIED' };
    const v = (n, st) => ({ n, label: 'v' + n, ts: '2026-01-0' + (n || 9), state: st });
    const got = history.rowsOf([v(1, null), v(2, at('A', petra)), v(3, at('A', petra)), v(4, at('B', petra)), v(5, null), v(null, at('B', null, { props: new Map() }))]);
    assert.deepEqual(got.rows.map((r) => [r.n, r.kind, r.since]), [[null, 'added', '2026-01-05'], [5, 'removed', '2026-01-04'], [4, 'changed', '2026-01-03'], [2, 'added', '2026-01-01']], 'newest first');
    assert.equal(got.same, 1, 'the third left it as it was');
    assert.deepEqual(got.rows[2].fields, [{ name: 'namn', here: 'B', there: 'A' }]);
    assert.deepEqual([got.rows[2].owner, got.rows[3].owner], [null, petra], 'nobody is named for a change the file does not say who made');
    assert.deepEqual(history.namesOf('g', { old: 'g', other: 'h', older: 'g' }), ['g', 'old', 'older']);
    const diff = (more) => Object.assign({ added: [], removed: [], changed: [], same: 1 }, more);
    assert.equal(history.fromDiff(diff({ removed: [{ guid: 'g' }] }), ['g']).kind, 'added', 'only in the newer');
    assert.equal(history.fromDiff(diff({ added: [{ guid: 'g' }] }), ['g']).kind, 'removed');
    assert.deepEqual(history.fromDiff(diff({ added: [{ guid: 'old' }], removed: [{ guid: 'g' }] }), ['g', 'old']).fields, [{ name: 'GlobalId', here: 'g', there: 'old' }]);
    assert.deepEqual(history.fromDiff(diff({ changed: [{ guid: 'g', attributes: [{ path: 'Name', old: 'B', new: 'A' }] }] }), ['g']), { kind: 'changed', fields: [{ name: 'Name', here: 'B', there: 'A' }] });
    // The server's placement is a matrix in the file's own unit, where it lies in the last column (P-1884).
    const placed = (from, to) => history.fromDiff(diff({ changed: [{ guid: 'g', attributes: [{ path: 'ObjectPlacement', old: from, new: to }] }] }), ['g'], 'mm').fields;
    const at0 = [[1, 0, 0, 12500], [0, 1, 0, 3000], [0, 0, 1, 0], [0, 0, 0, 1]];
    assert.deepEqual(placed(at0, [[1, 0, 0, 12000], [0, 1, 0, 3000], [0, 0, 1, 0], [0, 0, 0, 1]]), [{ name: 'placering', here: '12.500, 3.000, 0.000', there: '12.000, 3.000, 0.000', by: '0.500, 0.000, 0.000' }], 'moved, in metres');
    assert.deepEqual(placed(at0, [[0, -1, 0, 12500], [1, 0, 0, 3000], [0, 0, 1, 0], [0, 0, 0, 1]]), [{ name: 'riktning', here: '0°', there: '90°' }], 'turned alone');
    assert.deepEqual(placed(at0, [[1, 0, 0, 12500.25], [0, 1, 0, 3000], [0, 0, 1, 0], [0, 0, 0, 1]]), [{ name: 'ObjectPlacement', here: '12.5, 3, 0', there: '12.50025, 3, 0' }], 'less than a millimetre keeps its decimals');
    // Versions in different units (P-1908), and the way it went as the server says it (P-1885): in metres here, in millimetres before.
    const scaled = (from, to, moved) => history.fromDiff(diff({ unit_scale: { a: 1, b: 0.001 }, changed: [Object.assign({ guid: 'g', attributes: [{ path: 'ObjectPlacement', old: from, new: to }] }, moved ? { moved } : {})] }), ['g'], 'm').fields; const inM = [[1, 0, 0, 12.5], [0, 1, 0, 3], [0, 0, 1, 0], [0, 0, 0, 1]];
    assert.deepEqual(scaled(inM, [[1, 0, 0, 12000], [0, 1, 0, 3000], [0, 0, 1, 0], [0, 0, 0, 1]], { vector: [-0.5, 0, 0], distance: 0.5, turned: 0 }), [{ name: 'placering', here: '12.500, 3.000, 0.000', there: '12.000, 3.000, 0.000', by: '0.500, 0.000, 0.000' }], 'each side in its own unit');
    assert.deepEqual(scaled(inM, at0), [], 'the same place in another unit is no change');
    assert.deepEqual(placed(at0, null), [{ name: 'ObjectPlacement', here: '12.5, 3, 0', there: null }], 'none on the other side');
    assert.deepEqual([history.fromDiff(diff(), ['g']).kind, history.fromDiff(diff({ truncated: true }), ['g']).kind], ['same', 'unknown'], 'a list cut short does not say that nothing happened');
  }, 60000);

  test('element history: saved versions of a model followed in the inspector\'s section, with who and what (P-844)', async (assert) => {
    const { history, section, edit } = await D.ensure(['bearbeta'], () => ({ history: D.require('data/element-history'), section: D.require('ui/bearbeta/history-section'), edit: D.require('data/ifc-edit') }));
    const datasets = D.require('data/datasets');
    const first = state({ name: 'Vägg A', fire: 'EI30', seconds: 1767225600 });
    const ds = await D.require('io/import').run(first.m.file(), { format: 'model' }, null, 'Historikhus');
    const box = document.createElement('div'); document.body.appendChild(box);
    try {
      const enc = new TextEncoder();
      const next = async (o, description) => { await edit.adopt(ds.id, enc.encode(state(o).m.text()), { app: 'freecad', description }); };
      await datasets.snapshot(ds.id, 'Etapp 1');
      await next({ name: 'Vägg A', fire: 'EI60', seconds: 1767312000, slab: true }, 'Provsteg');
      await datasets.snapshot(ds.id, 'Etapp 2');
      await datasets.snapshot(ds.id, 'Etapp 2 igen');
      await next({ name: 'Vägg A flyttad', fire: 'EI60', seconds: 1767398400, slab: true, x: 1.5, nobody: true }, `Flyttade ${first.guid}`);
      const got = await history.read(ds.id, first.guid);
      assert.deepEqual(got.rows.map((r) => [r.label, r.kind]), [['', 'changed'], ['Etapp 2', 'changed'], ['Etapp 1', 'first']], JSON.stringify(got.rows));
      assert.deepEqual([got.same, got.versions, got.older], [1, 4, 0]);
      assert.deepEqual(got.rows[1].fields, [{ name: 'Pset_WallCommon.FireRating', here: 'EI60', there: 'EI30' }]);
      assert.deepEqual(got.rows[0].fields.map((f) => [f.name, f.here]), [['namn', 'Vägg A flyttad'], ['placering', '1.500, 0.000, 0.000']]);
      assert.deepEqual(got.rows[1].owner, { who: 'Petra Provare, Provkontoret', app: 'Provprogrammet', at: '2026-01-02T00:00:00.000Z', action: 'MODIFIED' });
      assert.equal(got.rows[0].owner.who, '', 'a user that names nobody is nobody');
      assert.deepEqual(got.steps.map((x) => x.text), [`Flyttade ${first.guid}`], 'the step that names the wall');
      const slab = await history.read(ds.id, first.slabGuid);
      assert.deepEqual(slab.rows.map((r) => [r.label, r.kind]), [['Etapp 2', 'added']], 'came with the second');
      assert.equal(await history.read(ds.id, first.guid, { stopped: () => true }), null);
      // The section: nothing is opened before the button; another element starts afresh.
      let guid = first.guid; const now = await datasets.get(ds.id);
      const ui = section.create({ dataset: () => now, element: () => (guid ? { id: 1, guid } : null) });
      box.appendChild(ui.el); ui.sync();
      const at = (q) => /** @type {any} */ (ui.el.querySelector(q));
      assert.ok(at('[data-history-read]') && !at('[data-history-rows]') && !at('[data-history-server-read]'), 'asked for, and no server for a file from the computer');
      press(at('[data-history-read]'));
      await waitFor(() => at('[data-history-rows="3"]'), 60000, 'the rows');
      assert.ok(/EI30 → EI60/.test(at('[data-history-version="2"]').textContent) && /Petra Provare/.test(at('[data-history-version="2"]').textContent), ui.el.textContent);
      assert.ok(at('[data-history-steps="1"]') && !/elhistory\./.test(ui.el.textContent), ui.el.textContent);
      guid = first.slabGuid; ui.sync();
      assert.ok(!at('[data-history-rows]') && at('[data-history-read]'), 'another element is not the wall\'s history');
      guid = ''; ui.sync();
      assert.ok(ui.el.textContent.includes(t('elhistory.noguid')));
    } finally { box.remove(); await datasets.remove(ds.id); }
  }, 180000);

  test('element history: a server without a history of its own is read a page at a time, and Hämta äldre versioner goes on where the first page ended (P-2123)', async (assert) => {
    const { history, section, opencde } = await D.ensure(['bearbeta', 'cde'], () => ({ history: D.require('data/element-history'), section: D.require('ui/bearbeta/history-section'), opencde: D.require('api/families/opencde') }));
    const secrets = D.require('api/secrets'); const connectors = D.require('api/connectors'); const real = { elementHistory: opencde.elementHistory, history: opencde.history, versionDiff: opencde.versionDiff, documentVersions: opencde.documentVersions };
    const C = { format: 'dataspatium-api/1', id: 'opencde-history-pages', name: 'Historikservern', baseUrl: 'https://cde.example.org', family: { type: 'opencde', bcfVersion: '3.0' }, auth: { type: 'oauth2_pkce' } };
    const datasets = D.require('data/datasets'); let ds = /** @type {any} */ (null);
    const count = history.PAGE + 3; const asked = /** @type {number[]} */ ([]); const box = document.createElement('div'); document.body.appendChild(box);
    const entries = Array.from({ length: count }, (_x, i) => ({ kind: 'version', versionIndex: count - i, author: 'anna', date: '2026-01-01T00:00:00Z', subject: 'v' + (count - i) }));
    try {
      await connectors.save(C); secrets.set(C.id, { token: 'made-up-token', expiresAt: String(Date.now() + 3600000) });
      Object.assign(opencde, { elementHistory: async () => null, documentVersions: async () => [], history: async () => ({ entries, total: null, more: false, top: 500, skip: 0 }),
        versionDiff: async (/** @type {any} */ _c, /** @type {string} */ _d, /** @type {number} */ a) => { asked.push(a); return { added: [], removed: [], same: 1, changed: a === count || a === 3 ? [{ guid: 'g', attributes: [{ path: 'Name', old: 'B', new: 'A' }] }] : [] }; } });
      ds = { id: (await datasets.create({ name: 'Sidvis', columns: [{ name: 'a', type: 'text' }], rows: [['x']] })).id, model: {}, source: { cde: { connectorId: C.id, connectorName: C.name, host: 'cde.example.org', projectId: 'p-1', documentId: 'doc-1', versionIndex: count } } };
      const ui = section.create({ dataset: () => ds, element: () => ({ id: 1, guid: 'g' }) }); box.appendChild(ui.el); ui.sync(); const at = (/** @type {string} */ q) => /** @type {any} */ (ui.el.querySelector(q)); const button = () => at('[data-history-server-read]');
      const kinds = () => Array.from(ui.el.querySelectorAll('[data-history-server-row]'), (x) => x.getAttribute('data-history-server-row'));
      press(button()); await waitFor(() => at('[data-history-server="1"]'), 20000, 'the first page: ' + ui.el.textContent); assert.equal(asked.length, history.PAGE); assert.deepEqual(kinds(), ['changed']); assert.ok(button().textContent.includes(t('elhistory.server.more')), button().textContent);
      press(button()); await waitFor(() => at('[data-history-server="3"]'), 20000, 'the older ones: ' + ui.el.textContent); assert.deepEqual(kinds(), ['changed', 'changed', 'oldest'], 'under the first ones');
      assert.deepEqual(asked.slice(history.PAGE), [3, 2], 'no version is compared twice'); assert.ok(!button() && !/elhistory\./.test(ui.el.textContent), 'nothing more to fetch: ' + ui.el.textContent);
    } finally { Object.assign(opencde, real); box.remove(); if (ds) await datasets.remove(ds.id); await secrets.forget(C.id); await connectors.remove(C.id); }
  }, 60000);

  test('element history: the server\'s versions, who gave each and what it did, a page at a time (P-844)', async (assert) => {
    const history = await D.ensure(['bearbeta'], () => D.require('data/element-history'));
    const count = history.PAGE + 3; const asked = [];
    const entries = Array.from({ length: count }, (_x, i) => ({ kind: 'version', versionIndex: count - i, author: i % 2 ? 'anna' : 'bo', date: '2026-01-01T00:00:00Z', subject: 'v' + (count - i) }));
    const server = (more = {}) => Object.assign({
      HISTORY_MAX: 500,
      history: async () => ({ entries: entries.concat([{ kind: 'conflict', versionIndex: null }, Object.assign({}, entries[0], { kind: 'upload' })]), total: null, more: false, top: 500, skip: 0 }),
      versionDiff: async (_c, _d, a, b) => {
        asked.push([a, b]);
        if (a === 5) throw Object.assign(new Error('not IFC'), { status: 400 });
        return { added: [], removed: a === 3 ? [{ guid: 'g' }] : [], changed: a === count ? [{ guid: 'g', attributes: [{ path: 'Name', old: 'B', new: 'A' }] }] : [], same: 1 };
      },
    }, more);
    const one = await history.readServer(server(), {}, 'doc', ['g']);
    assert.deepEqual(one.rows.map((r) => [r.version, r.kind, r.author]), [[count, 'changed', 'bo'], [5, 'unknown', entries[count - 5].author]]);
    assert.deepEqual([one.read, one.total, one.same, asked.length], [history.PAGE, count, history.PAGE - 2, history.PAGE], 'no more than a page is asked for');
    assert.deepEqual(asked[0], [count, count - 1], 'each against the one before it');
    const two = await history.readServer(server(), {}, 'doc', ['g'], { skip: one.read });
    assert.deepEqual(two.rows.map((r) => [r.version, r.kind]), [[3, 'added'], [1, 'oldest']]);
    assert.equal(two.read, count);
    // A version with the file of the one before is no commit that git lists: which they are is said (G745).
    assert.deepEqual([one.unchanged, history.unchangedOf([], 4), history.unchangedOf([{ kind: 'version', versionIndex: 3 }, { kind: 'conflict', versionIndex: 4 }], 0)], [[], [], []]);
    assert.deepEqual(history.unchangedOf([9, 8, 7, 6, 5, 3, 2, 1].map((versionIndex) => ({ kind: 'version', versionIndex })), 11), [4, 10, 11]); assert.deepEqual(history.rangesOf([4, 10, 11, 13, 14, 15]), ['4', '10', '11', '13–15']);
    const more = await history.readServer(server({ documentVersions: async () => [{ document_id: 'doc', version_index: count + 2 }, { document_id: 'other', version_index: 99 }] }), {}, 'doc', ['g'], { skip: count });
    assert.deepEqual(more.unchanged, [count + 1, count + 2], 'the latest too');
    assert.deepEqual((await history.readServer(server({ documentVersions: async () => { throw new Error('down'); } }), {}, 'doc', ['g'], { skip: count })).unchanged, [], 'and the history is read all the same');
    assert.equal(await history.readServer(server({ history: async () => null }), {}, 'doc', ['g']), null, 'a server without a history');
    assert.equal(await history.readServer(server({ versionDiff: async () => null }), {}, 'doc', ['g']), null, 'or without comparisons');
    const refused = await history.readServer(server({ versionDiff: async () => { throw Object.assign(new Error('no'), { status: 403 }); } }), {}, 'doc', ['g']).catch((e) => e);
    assert.ok(refused instanceof Error, 'a refusal is said, not taken for no change');
  }, 60000);

  test('element history: the server\'s own history of the element in one answer: came, changed, went and came back, who approved, and what is not compared yet (P-2370)', async (assert) => {
    const { history, section } = await D.ensure(['bearbeta'], () => ({ history: D.require('data/element-history'), section: D.require('ui/bearbeta/history-section') }));
    const { families, opencde } = await D.ensure(['cde'], () => ({ families: D.require('api/families/databases'), opencde: D.require('api/families/opencde') }));
    const datasets = D.require('data/datasets'); const connectors = D.require('api/connectors');
    const CDE = 'dataspatium-asset://tests/element-history-cde'; const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (/** @type {any} */ data, /** @type {number} */ status = 200) => ({ kind: 'text', data: JSON.stringify(data), status });
    const first = state({ name: 'Vägg A', fire: 'EI30', seconds: 1767225600 }); const G = first.guid; const OLD = '0aBcDeFgHiJkLmNoPqRsTu';
    const step = (/** @type {number} */ n, /** @type {string} */ change, /** @type {string} */ author, /** @type {any[]} */ attributes = []) => ({ version_index: n, version_number: `P0${n}`, commit: null, date: `2026-01-0${n}T10:00:00Z`, author, change, type: 'IfcWall', name: 'Vägg A', attributes });
    const world = { ext: /** @type {any} */ ({ enabled: true, url: '/documents/1.0/documents/{document_id}/ifc-history/{guid}' }), status: 200, by: /** @type {Record<string, any>} */ ({}) };
    const hits = /** @type {string[]} */ ([]);
    D.net.virtual('tests/element-history-cde/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0]; hits.push(path);
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: world.ext ? { ifc_history: world.ext } : {} }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      const one = /^\/documents\/1\.0\/documents\/doc-1\/ifc-history\/(.+)$/.exec(path);
      if (one) return Promise.resolve(world.status !== 200 ? json({ message: 'x' }, world.status) : json(Object.assign({ document_id: 'doc-1', guid: decodeURIComponent(one[1]), steps: [], waiting: [], untold: [] }, world.by[decodeURIComponent(one[1])])));
      const meta = /^\/documents\/1\.0\/documents\/doc-1\/versions\/(\d+)\/metadata$/.exec(path);
      if (meta) return Promise.resolve(meta[1] === '3' ? json({ message: 'down' }, 500) : json({ metadata: meta[1] === '2' ? [{ name: 'approved_by', value: ['cilla'], data_type: 'string' }] : meta[1] === '1' ? [{ name: 'approved_by', value: ['anna'], data_type: 'string' }] : [] }));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const box = document.createElement('div'); document.body.appendChild(box); let ds = /** @type {any} */ (null);
    const asked = (/** @type {string} */ part) => hits.filter((p) => p.includes(part));
    try {
      ds = await D.require('io/import').run(first.m.file(), { format: 'model' }, null, 'Serverhistorik');
      await datasets.updateMeta(ds.id, { source: Object.assign({}, ds.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'cde.example', projectId: 'p-1', documentId: 'doc-1', versionIndex: 5 } }) });
      await opencde.login(connector, { popup: (/** @type {string} */ url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      world.by[G] = { steps: [step(1, 'added', 'anna'), step(2, 'changed', 'bo', [{ path: 'Name', old: 'Vägg A', new: 'Vägg B' }]), step(3, 'removed', 'anna'), step(4, 'returned', 'bo'), step(5, 'changed', 'anna')], waiting: [7, 6], untold: [] };
      const got = await history.readWhole(opencde, connector, 'doc-1', [G]);
      assert.deepEqual(got.rows.map((/** @type {any} */ r) => [r.version, r.kind, r.author, r.approved]), [[5, 'changed', 'anna', ''], [4, 'returned', 'bo', ''], [3, 'removed', 'anna', ''], [2, 'changed', 'bo', 'cilla'], [1, 'added', 'anna', 'anna']], 'newest first, and one whose approver could not be read is there all the same');
      assert.deepEqual(got.rows[3].fields, [{ name: 'Name', here: 'Vägg B', there: 'Vägg A' }]); assert.deepEqual([got.waiting, got.untold], [[6, 7], []]);
      assert.equal(asked('/ifc-history/').length, 1, 'one call for all versions');
      // The section: the rows, who proposed and who approved, and Hämta igen while the server has versions left to compare.
      const now = await datasets.get(ds.id); const ui = section.create({ dataset: () => now, element: () => ({ id: 1, guid: G }) });
      box.appendChild(ui.el); ui.sync(); const at = (/** @type {string} */ q) => /** @type {any} */ (ui.el.querySelector(q)); hits.length = 0;
      press(at('[data-history-server-read]')); await waitFor(() => at('[data-history-server="5"]'), 30000, 'the server\'s rows: ' + ui.el.textContent);
      const text = (/** @type {number} */ i) => ui.el.querySelectorAll('[data-history-server-row]')[i].textContent;
      assert.deepEqual(Array.from(ui.el.querySelectorAll('[data-history-server-row]'), (x) => x.getAttribute('data-history-server-row')), ['changed', 'returned', 'removed', 'changed', 'added']);
      assert.ok(text(0).includes(t('elhistory.server.changed')) && text(1).includes(t('elhistory.kind.returned')) && text(1).includes(t('elhistory.server.returned')), text(0) + text(1));
      assert.ok(text(3).includes(t('elhistory.server.proposed', { who: 'bo', by: 'cilla' })) && /Vägg A → Vägg B/.test(text(3)), text(3));
      assert.ok(text(4).includes('anna') && !text(4).includes(t('elhistory.server.proposed', { who: 'anna', by: 'anna' })), 'one who approved their own is named once');
      assert.ok(at('[data-history-server-waiting="2"]') && at('[data-history-server-waiting]').textContent.includes('6') && !at('[data-history-server-untold]'), ui.el.textContent);
      assert.deepEqual([asked('/ifc-history/').length, asked('/ifc-diff').length, asked('/history?').length], [1, 0, 0], 'and no comparison version by version');
      world.by[G] = Object.assign({}, world.by[G], { waiting: [], untold: [3] });
      assert.ok(at('[data-history-server-read]').textContent.includes(t('elhistory.server.again')));
      press(at('[data-history-server-read]')); await waitFor(() => at('[data-history-server-untold="1"]'), 30000, 'read again');
      assert.ok(!at('[data-history-server-waiting]') && !at('[data-history-server-read]') && !/elhistory\./.test(ui.el.textContent), ui.el.textContent);
      // None of the versions has it: said, and not shown as a history without rows.
      world.by[G] = {}; const none = section.create({ dataset: () => now, element: () => ({ id: 1, guid: G }) }); box.appendChild(none.el); none.sync();
      press(none.el.querySelector('[data-history-server-read]')); await waitFor(() => none.el.querySelector('[data-history-server-nothing]'), 30000, 'that none has it');
      // The element had another GlobalId before version 3: asked for by both, and the change of it is one row.
      world.by[OLD] = { steps: [step(1, 'added', 'anna'), step(3, 'removed', 'bo')] }; world.by[G] = { steps: [step(3, 'added', 'bo'), step(4, 'changed', 'bo')] };
      const both = await history.readWhole(opencde, connector, 'doc-1', [G, OLD]);
      assert.deepEqual(both.rows.map((/** @type {any} */ r) => [r.version, r.kind]), [[4, 'changed'], [3, 'changed'], [1, 'added']]);
      assert.deepEqual(both.rows[1].fields, [{ name: 'GlobalId', here: G, there: OLD }]);
      // A refusal is said; a server that no longer keeps it gives nothing, and the versions are compared one at a time instead.
      world.status = 403; const refused = await history.readWhole(opencde, connector, 'doc-1', [G]).catch((/** @type {any} */ e) => e); assert.ok(refused instanceof Error, 'a refusal is no empty history');
      world.status = 404; assert.equal(await history.readWhole(opencde, connector, 'doc-1', [G]), null, 'no longer kept');
      world.status = 200;
      for (const ext of [null, { enabled: false }]) {
        world.ext = ext; await opencde.capabilities(connector, { force: true }); hits.length = 0;
        assert.equal(await history.readWhole(opencde, connector, 'doc-1', [G]), null, 'the way back to the comparisons'); assert.equal(asked('/ifc-history/').length, 0, 'and it is not asked for');
      }
    } finally { box.remove(); await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); if (ds) await datasets.remove(ds.id); }
  }, 120000);
})();
