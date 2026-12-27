// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what Dataregium 0.1.1 brought (P-2165, P-2679), against a mocked server under D.net.virtual: a version comes as what differs
 * from the one kept here and is held against its SHA-256, the whole file comes when anything at all is wrong or the server is older; a
 * version taken in before its whole check is over never counts as checked, and the person is told of errors found afterwards; an older
 * version's geometry is waited for while the server makes it again. No network.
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
  const idb = D.require('platform/storage/idb');
  const BASE = 'dataspatium-asset://versionpatch/one'; const FORM = 'dataregium-ifc-patch/1'; const DOC = '/documents/1.0/documents/doc1/versions/';
  const enc = new TextEncoder(); const dec = new TextDecoder();
  async function waitFor(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 10000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 20)); } }
  const json = (/** @type {any} */ data, status = 200, /** @type {any} */ headers = undefined) => Object.assign({ kind: 'text', data: JSON.stringify(data), status }, headers ? { headers } : {});
  const sha = (/** @type {string} */ text) => D.require('platform/digest').sha256Hex(enc.encode(text));
  const plain = (/** @type {string} */ text) => text.replace(/[^\x00-\x7f]/g, 'a');
  /** What the server holds and says. @type {any} */
  let srv = {};

  /** A signed-in server. @param {any} given */
  async function serve(given = {}) {
    srv = Object.assign({ files: {}, offers: true, maxLines: 200000, bend: null, refuse: null, meta: {}, report: null, geometry: [], etag: true }, given);
    const seen = /** @type {any[]} */ ([]);
    D.net.virtual('versionpatch/one/', async (/** @type {any} */ url) => {
      const at = new URL(String(url).replace('dataspatium-asset://', 'https://')); const path = at.pathname.replace(/^\/one/, '');
      if (path === '/foundation/versions') return json({ versions: [{ api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] });
      if (path === '/foundation/oauth2/token') return json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 });
      if (path === '/foundation/1.0/current-user') return json({ id: 'bo', name: 'bo' });
      if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium' }, tier: 'bim-gis', apis: {}, extensions: { ...(srv.containers ? { git: { enabled: true, ifcmerge: true }, containers: { enabled: true, parts: ['versions'], container_url: '/manage/1.0/projects/{project_id}/containers/{document_id}' } } : {}), ifc_geometry: { enabled: true, url: DOC.replace('doc1', '{document_id}') + '{version_index}/ifc-geometry' },
        ifc_changes: Object.assign({ enabled: true, patch_form: FORM }, srv.takes ? { version_patch_url: '/documents/1.0/upload-sessions/{session_id}/patches/{session_file_id}' } : {}, srv.offers ? { patch_out: { form: FORM, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-patch?from={from}', max_lines: srv.maxLines } } : {}) } });
      const m = /^\/documents\/1\.0\/documents\/doc1\/versions\/(\d+)\/([a-z-]+)$/.exec(path); const n = m ? Number(m[1]) : 0;
      if (m && m[2] === 'download') return { kind: 'text', data: srv.files[n] };
      if (m && m[2] === 'metadata') return json({ metadata: (typeof srv.meta === 'function' ? srv.meta(n) : srv.meta[n]) || [] });
      if (m && m[2] === 'ifc-validation') return json(srv.report || { status: 'issues', issues: [] });
      if (m && m[2] === 'ifc-geometry') return srv.geometry.length > 1 ? srv.geometry.shift() : srv.geometry[0];
      if (m && m[2] === 'ifc-patch') {
        if (srv.refuse) return json({ message: 'No patch', code: 'no_patch', reason: srv.refuse }, 409);
        const from = Number(at.searchParams.get('from')); const got = await D.require('data/ifc-patch').diff(enc.encode(srv.files[from]), enc.encode(srv.files[n]));
        const answer = { form: FORM, base: { document_id: 'doc1', version_index: from, sha256: got.base_sha256 }, header: got.patch.header, lines: got.patch.lines, result_sha256: got.result_sha256, provenance: null };
        const etag = `"${srv.etag === true ? got.result_sha256 : srv.etag}"`; if (srv.bend) srv.bend(answer);
        return json(answer, 200, { ETag: etag });
      }
      // A container's own upload, where the server names its file 'file' (Dataregium's routes_containers).
      if (srv.containers && path === '/manage/1.0/projects/p1/containers/doc1') return json({ document_id: 'doc1' }, 200, { ETag: '"7"' });
      if (srv.containers && path === '/manage/1.0/projects/p1/containers/doc1/versions') return json({ upload: { documents_to_upload: [{ session_file_id: 'file', upload_file_parts: [{ url: BASE + '/part', http_method: 'PUT', content_range_start: 0, content_range_end: 100000000 }], upload_completion: { url: BASE + '/documents/1.0/upload-sessions/s-9/files/0/complete' } }] } });
      if (path === '/documents/1.0/upload-sessions/s-9/patches/file') return typeof srv.patchAnswer === 'function' ? srv.patchAnswer() : srv.patchAnswer; if (path === '/part') return json({});
      if (path === '/documents/1.0/upload-sessions/s-9/files/0/complete') return srv.completeAnswer ? srv.completeAnswer() : json({ document_id: 'doc1', version_index: 2, version_number: '2' });
      return json({ message: 'Not Found', code: 'not_found' }, 404);
    });
    const { opencde, families } = await D.ensure(['families', 'cde'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const real = http.request; http.request = (/** @type {any} */ req) => { if (String(req.url).startsWith(BASE)) seen.push(String(req.url).slice(BASE.length)); return real(req); };
    const connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.capabilities(connector, { force: true });
    await opencde.login(connector, { popup: (/** @type {string} */ url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
    const forget = async () => { for (const k of ['', '@1', '@2', '@3']) { await idb.deleteSetting(`cde-base:${connector.id}:doc1${k}`); await idb.deleteBlob(`cde-base:${connector.id}:doc1${k}`); } };
    return { connector, opencde, seen, forget, done: async () => { http.request = real; await forget(); D.net.unvirtual('versionpatch/one/'); await connectors.remove(connector.id).catch(() => {}); } };
  }
  const entry = (/** @type {number} */ n) => ({ reference: BASE + DOC + n + '/download', filename: 'hus.ifc', documentId: 'doc1', versionIndex: n });

  test('version patch: a new version comes as what differs from the one kept here, and is the server\'s file to the byte', async (/** @type {any} */ assert) => {
    const one = plain(fixtures.ifcText({ walls: 3 })); const two = one.replace(/(IFCWALL\('[^']*',#\d+,')/, '$1Ny ').replace('ENDSEC;\nEND-ISO', '#99999=IFCLABEL(\'x\');\nENDSEC;\nEND-ISO');
    const net = await serve({ files: { 1: one, 2: two, 3: two.replace('Ny ', 'Nyare ') } });
    try {
      const asked = () => net.seen.splice(0).map((u) => u.replace('/documents/1.0/documents/doc1/versions/', '')).filter((u) => /download|ifc-patch/.test(u));
      const read = async (/** @type {number} */ n) => dec.decode(await (await net.opencde.downloadFile(net.connector, entry(n))).arrayBuffer());
      asked(); assert.equal(await read(1), one); assert.deepEqual(asked(), ['1/download'], 'nothing is kept yet: the whole file, and no question');
      assert.equal(await read(2), two); assert.deepEqual(asked(), ['2/ifc-patch?from=1'], 'only what differs');
      assert.equal(dec.decode((await net.opencde.keptBase(net.connector, 'doc1', 2)).bytes), two, 'the new version is the next base');
      assert.equal(dec.decode(await net.opencde.baseFile(net.connector, { documentId: 'doc1', versionIndex: 3 })), srv.files[3], 'also where a version is compared or merged'); assert.deepEqual(asked(), ['3/ifc-patch?from=2']);
      const version = { document_id: 'doc1', version_index: 1, title: 'hus.ifc', links: { document_version_download: { url: BASE + DOC + '1/download' } } };
      assert.equal(await (await net.opencde.downloadVersion(net.connector, version)).text(), one, 'an older one too'); assert.deepEqual(asked(), ['1/ifc-patch?from=2']);
    } finally { await net.done(); }
    return 'ok';
  }, 60000);

  test('version patch: a wrong sum, another base, too many lines or a refusal fetches the whole file, and an older server is never asked', async (/** @type {any} */ assert) => {
    const one = plain(fixtures.ifcText({ walls: 3 })); const two = one.replace(/(IFCWALL\('[^']*',#\d+,')/, '$1Ny ');
    const net = await serve({ files: { 1: one, 2: two } });
    try {
      const wrong = 'a'.repeat(64);
      const cases = /** @type {Array<[string, any]>} */ ([
        ['a changed line', { bend: (/** @type {any} */ a) => { a.lines[0][1] = a.lines[0][1].replace('Ny ', 'Falsk '); } }], ['another sum', { bend: (/** @type {any} */ a) => { a.result_sha256 = wrong; } }],
        ['another sum in the ETag', { etag: wrong }], ['another base', { bend: (/** @type {any} */ a) => { a.base.sha256 = wrong; } }], ['another document', { bend: (/** @type {any} */ a) => { a.base.document_id = 'doc2'; } }],
        ['another form', { bend: (/** @type {any} */ a) => { a.form = 'other/2'; } }], ['no lines', { bend: (/** @type {any} */ a) => { a.lines = null; } }],
        ['too_large', { refuse: 'too_large' }], ['too_many_lines', { refuse: 'too_many_lines' }], ['not_exact', { refuse: 'not_exact' }]]);
      for (const [name, more] of cases) {
        Object.assign(srv, { bend: null, refuse: null, etag: true }, more); await net.forget(); await net.opencde.keepBase(net.connector, 'doc1', 1, enc.encode(one)); net.seen.length = 0;
        assert.equal(await (await net.opencde.downloadFile(net.connector, entry(2))).text(), two, name);
        assert.deepEqual(net.seen.filter((u) => /download|ifc-patch/.test(u)).map((u) => u.split('/').pop()), ['ifc-patch?from=1', 'download'], name + ': the whole file after it');
      }
      Object.assign(srv, { bend: null, refuse: null, etag: true, maxLines: 1 }); srv.files[2] = two.replace('IFCPROJECT(', 'IFCPROJECT( ');
      const less = async (/** @type {string} */ name, /** @type {string[]} */ expected) => { await net.opencde.capabilities(net.connector, { force: true }); await net.forget(); await net.opencde.keepBase(net.connector, 'doc1', 1, enc.encode(one)); net.seen.length = 0; assert.equal(await (await net.opencde.downloadFile(net.connector, entry(2))).text(), srv.files[2], name); assert.deepEqual(net.seen.filter((u) => /download|ifc-patch/.test(u)).map((u) => u.split('/').pop()), expected, name); };
      await less('more lines than the server says it gives', ['ifc-patch?from=1', 'download']);
      srv.offers = false; await less('Dataregium 0.1.0', ['download']);
    } finally { await net.done(); }
    return 'ok';
  }, 60000);

  test('version patch P-2713: a new version of a container goes as what differs, whole when refused or when the server takes none, and a version conflict is not sent twice', async (/** @type {any} */ assert) => {
    const one = plain(fixtures.ifcText({ walls: 3 })); const two = one.replace(/(IFCWALL\('[^']*',#\d+,')/, '$1Ny ');
    const net = await serve({ files: { 1: one }, containers: true, takes: true, patchAnswer: json({ document_id: 'doc1', version_index: 2, version_number: '2' }, 201) });
    try {
      const send = async (/** @type {number|undefined} */ base) => {
        await net.opencde.capabilities(net.connector, { force: true }); await net.forget(); await net.opencde.keepBase(net.connector, 'doc1', 1, enc.encode(one)); net.seen.length = 0;
        const got = await net.opencde.containerVersion(net.connector, 'p1', 'doc1', new File([two], 'hus.ifc'), { baseVersionIndex: base }).catch((/** @type {any} */ e) => e);
        return { got, went: net.seen.filter((u) => /patches|\/part$|complete$/.test(u)).map((u) => u.replace('/documents/1.0/upload-sessions/s-9/', '')) };
      };
      const as = await send(1); assert.deepEqual(as.went, ['patches/file'], 'the patch alone, to the file as the server names it'); assert.deepEqual([as.got.version_index, as.got.sent.form, as.got.sent.lines], [2, 'patch', 1]);
      srv.patchAnswer = json({ message: 'No', code: 'patch_mismatch' }, 422); const whole = await send(1); assert.deepEqual(whole.went, ['patches/file', '/part', 'files/0/complete'], 'refused: the whole file in the same session'); assert.ok(whole.got.version_index === 2 && !whole.got.sent);
      srv.patchAnswer = json({ message: 'Newer', code: 'version_conflict', conflicts: ['#1.Name'] }, 412); const met = await send(1); assert.deepEqual([met.went, met.got.code, met.got.sent.form], [['patches/file'], 'version_conflict', 'patch'], 'others have changed the same: told');
      assert.deepEqual((await send(undefined)).went, ['/part', 'files/0/complete'], 'no version it builds on'); srv.takes = false; assert.deepEqual((await send(1)).went, ['/part', 'files/0/complete'], 'a server that takes no patches');
    } finally { await net.done(); }
    return 'ok';
  }, 60000);

  test('version patch: a version overtaken by another while the server merged it goes again by itself, and says so in words when it never gets in (P-3110)', async (/** @type {any} */ assert) => {
    const one = plain(fixtures.ifcText({ walls: 3 })); const two = one.replace(/(IFCWALL\('[^']*',#\d+,')/, '$1Ny '); let left = 0; let body = /** @type {any} */ ({});
    const answer = () => (left-- > 0 ? json(Object.assign({ message: 'The document has a newer version', code: 'version_conflict' }, body), 412) : json({ document_id: 'doc1', version_index: 3, version_number: '3' }, 201));
    const net = await serve({ files: { 1: one }, containers: true, takes: true, patchAnswer: answer, completeAnswer: answer });
    try {
      const send = async (/** @type {boolean} */ patches, /** @type {any} */ says, /** @type {number} */ times, /** @type {any} */ more = {}) => {
        srv.takes = patches; body = says; left = times; await net.opencde.capabilities(net.connector, { force: true }); await net.forget(); await net.opencde.keepBase(net.connector, 'doc1', 1, enc.encode(one)); net.seen.length = 0;
        const got = await net.opencde.containerVersion(net.connector, 'p1', 'doc1', new File([two], 'hus.ifc'), Object.assign({ baseVersionIndex: 1, waits: [1, 1] }, more)).catch((/** @type {any} */ e) => e);
        const n = (/** @type {RegExp} */ re) => net.seen.filter((u) => re.test(u)).length; return { got, went: [n(/containers\/doc1\/versions$/), n(/patches|\/part$/), n(/patches|complete$/)] };
      };
      // Uploads begun, files or patches sent, and completions asked for. Dataregium 0.5.1 and before: no `retry`, and the parts are gone.
      for (const patches of [false, true]) { const a = await send(patches, {}, 1); assert.deepEqual([a.got.version_index, a.went], [3, [2, 2, 2]], `the whole of it again, ${patches ? 'as a patch' : 'the file'}`); }
      const never = await send(false, {}, 9); assert.deepEqual([never.got.code, never.got.overtaken, never.went], ['version_conflict', true, [3, 3, 3]], 'three tries and no more'); assert.ok(never.got.message.includes(D.t('opencde.err.overtaken')), never.got.message);
      const seen = await send(false, {}, 9, { etag: '"7"' }); assert.deepEqual([seen.got.code, seen.went], ['version_conflict', [1, 1, 1]], 'a caller with the ETag it had seen is asked at once');
      // After it: `retry`, and the same completion is asked for.
      const again = await send(false, { retry: true }, 1); assert.deepEqual([again.got.version_index, again.went], [3, [1, 1, 2]], 'the file is not sent again');
      const patched = await send(true, { retry: true }, 1); assert.deepEqual([patched.got.version_index, patched.went], [3, [1, 2, 2]], 'a patch is its own completion');
      const kept = await send(false, { retry: true }, 9); assert.deepEqual([kept.got.overtaken, kept.went], [true, [1, 1, 3]], 'with a ceiling, and no other upload after it');
      const real = await send(false, { conflicts: ['#1.Name'], merge: { base_version_index: 1, latest_version_index: 2 } }, 9); assert.deepEqual([real.got.overtaken, real.went], [undefined, [1, 1, 1]], 'a conflict is a conflict');
      const bare = await send(false, { merge: { base_version_index: 1, latest_version_index: 2 } }, 9); assert.deepEqual([bare.got.overtaken, bare.went], [undefined, [1, 1, 1]], 'and so is one that names the versions it compared');
    } finally { await net.done(); }
    return 'ok';
  }, 60000);

  test('version patch: a large file is put together in a worker, the same to the byte', async (/** @type {any} */ assert) => {
    const patcher = D.require('data/ifc-patch'); const head = 'ISO-10303-21;\r\nHEADER;\r\nFILE_NAME(\'a\');\r\nENDSEC;\r\nDATA;\r\n'; const foot = 'ENDSEC;\r\nEND-ISO-10303-21;\r\n';
    const rows = Array.from({ length: 60000 }, (_x, i) => `#${i + 1}=IFCLABEL('row ${i} of a long file');\r\n`); const next = rows.slice(); next[5] = '#6=IFCLABEL(\'it\'\'s; new\');\r\n'; next.splice(70, 1); next.push('#70001=IFCLABEL(\'last\');\r\n');
    const a = enc.encode(head + rows.join('') + foot); const b = enc.encode(head + next.join('') + foot); assert.ok(a.length > patcher.INLINE_MAX, 'large enough');
    const got = await patcher.diff(a, b); const made = await patcher.applyAnswer(a, enc.encode(JSON.stringify({ form: FORM, base: { version_index: 1 }, header: got.patch.header, lines: got.patch.lines, result_sha256: got.result_sha256 })), 200000);
    assert.deepEqual([made.form, made.lines, made.result_sha256, a.length > 0], [FORM, 3, got.result_sha256, true]); assert.equal(await D.require('platform/digest').sha256Hex(made.bytes), got.result_sha256);
    const refused = await patcher.applyAnswer(a, enc.encode(JSON.stringify({ form: FORM, header: null, lines: [[6, null], [7, null]] })), 1).then(() => '', (/** @type {any} */ e) => String(e.message)); assert.ok(refused.includes('invalid_patch'), refused);
    return 'ok';
  }, 60000);

  /** The app's parts a view uses, with what it said. */
  function shellOf() {
    const said = /** @type {any[]} */ ([]);
    return { said, ctx: { ui: { button: D.require('ui/basic').button, toast: { show: (/** @type {string} */ text, /** @type {any} */ o) => { said.push(Object.assign({ text }, o)); return null; } } }, store: { set: (/** @type {any} */ x) => { said.push(x); }, get: () => ({}) }, shell: { log: () => {}, activate: (/** @type {string} */ mode) => { said.push({ mode }); } } } };
  }
  const status = (/** @type {string} */ value, issues = '') => [{ name: 'ifc_validation_status', value: [value], data_type: 'string' }].concat(issues ? [{ name: 'ifc_validation_issues', value: [issues], data_type: 'string' }] : []);

  test('pending check: a version taken in before the whole check is over never shows as checked, and errors found afterwards are told', async (/** @type {any} */ assert) => {
    let state = 'pending'; const net = await serve({ meta: () => status(state, state === 'issues' ? '3' : '') }); const { said, ctx } = shellOf(); const validation = D.require('data/ifc-validation'); let card = /** @type {any} */ (null); let ds = /** @type {any} */ (null);
    const consent = D.require('platform/consent'); const was = consent.state; consent.state = async () => 'granted'; const waits = /** @type {number[]} */ ([]);
    try {
      const { cards, follow } = await D.ensure(['cards', 'cde'], () => ({ cards: D.require('ui/kinds/insight-cards'), follow: D.require('ui/datasets/check-follow') }));
      ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Pumphuset');
      const cde = { connectorId: net.connector.id, projectId: 'p1', documentId: 'doc1', versionIndex: 2, kind: 'document' };
      await datasets.updateMeta(ds.id, { source: Object.assign({}, ds.source, { cde }) }); ds = await datasets.get(ds.id);
      // The version before it was without errors: that word is not the new version's.
      await validation.record(ds.id, 'server', { status: 'passed', issues: 0, of: validation.versionOf({ documentId: 'doc1', versionIndex: 1 }) });
      card = cards.validationCard(ctx, ds); document.body.appendChild(card);
      const badge = () => card.querySelector('[data-validation-status]'); await new Promise((r) => setTimeout(r, 200));
      assert.equal(badge().getAttribute('data-validation-status'), '', 'the older version\'s result is not shown for this one'); card.remove();

      let there = true; let over = /** @type {any} */ (null); let steps = 0;
      const what = { cde, name: ds.name, datasetId: ds.id, alive: () => there, onOver: (/** @type {any} */ x, /** @type {string} */ words) => { over = [x.status, words]; }, sleep: async (/** @type {number} */ ms) => { waits.push(ms / 1000); await new Promise((r) => setTimeout(r, 5)); if (++steps === 5) state = 'issues'; } };
      const text = await follow.sent(ctx, net.opencde, net.connector, { document_id: 'doc1', version_index: 2, checking: { size: 10 * 1048576 } }, what);
      assert.equal(text, t('validation.follow.waits')); assert.equal((await validation.results(ds.id)).server.status, 'pending', 'kept as waiting');
      await waitFor(() => over, 'over');
      assert.deepEqual(waits.map((x) => Math.round(x)), [20, 32, 51, 82, 131], 'about two seconds a megabyte, then more and more seldom');
      assert.equal(over[0], 'issues'); const told = said.filter((x) => x.text); assert.equal(told.length, 1, 'told once'); assert.ok(told[0].text === t('validation.follow.issues', { name: 'Pumphuset', version: '2', n: 3 }) && told[0].timeout === 0, told[0].text);
      told[0].action.onClick(); assert.ok(said.some((x) => x.openCheck && x.openCheck.check === 'validation') && said.some((x) => x.mode === 'kontrollera'), 'and leads to the check');
      assert.equal((await validation.results(ds.id)).server.status, 'issues');
      assert.equal(await follow.sent(ctx, net.opencde, net.connector, { document_id: 'doc1', version_index: 2 }, what), '', 'nothing is said of a version with no check going');

      // The view goes: no more questions. A server that no longer lets the person in ends it too.
      state = 'pending'; net.seen.length = 0; there = false; assert.equal(await follow.follow(ctx, net.opencde, net.connector, Object.assign({}, what, { sleep: async () => {} })), 'gone'); assert.equal(net.seen.length, 0);
      consent.state = async () => 'unknown'; there = true; assert.equal(await follow.follow(ctx, net.opencde, net.connector, Object.assign({}, what, { sleep: async () => {} })), 'signin'); assert.equal(net.seen.length, 0, 'never without the consent kept'); consent.state = async () => 'granted';
      assert.equal(await follow.follow(ctx, net.opencde, net.connector, Object.assign({}, what, { sleep: async () => {} })), 'late', 'and not for ever'); assert.ok(net.seen.length < 60, 'sparsely: ' + net.seen.length);

      // The card follows by itself what is kept as waiting, and says that it does not count as checked.
      const { least, first } = follow.LIMITS; follow.LIMITS.least = follow.LIMITS.first = 0.3;
      try {
        await validation.record(ds.id, 'server', { status: 'pending', of: validation.versionOf(cde) }); state = 'pending';
        card = cards.validationCard(ctx, ds); document.body.appendChild(card);
        await waitFor(() => card.textContent.includes(t('validation.pending.following')), 'the card says that it waits'); assert.ok(badge().getAttribute('data-validation-status') === 'pending' && !badge().hasAttribute('kind'), 'no word of approval');
        state = 'warnings'; await waitFor(() => badge().getAttribute('data-validation-status') === 'warnings', 'the card shows the result');
      } finally { Object.assign(follow.LIMITS, { least, first }); }
      assert.deepEqual([follow.firstWait(0), follow.firstWait(200 * 1048576), follow.firstWait(20 * 1048576, 30)], [5, 60, 10]);
    } finally { consent.state = was; if (card) card.remove(); if (ds) await datasets.remove(ds.id); await net.done(); }
    return 'ok';
  }, 60000);

  test('pending check P-2714: with a yes for one time the person gets a button to ask with, and only the server\'s own word ends the waiting', async (/** @type {any} */ assert) => {
    let state = 'pending'; const net = await serve({ meta: () => status(state, state === 'issues' ? '2' : '') }); const { said, ctx } = shellOf(); const consent = D.require('platform/consent'); const was = consent.state; let kept = 'unknown'; consent.state = async () => kept;
    const follow = await D.ensure(['cde'], () => D.require('ui/datasets/check-follow')); const what = { cde: { documentId: 'doc1', versionIndex: 2 }, name: 'Pumphuset', datasetId: '', alive: () => true };
    try {
      assert.equal(await follow.byItself(net.opencde, net.connector), false, 'not by itself'); kept = 'granted'; assert.equal(await follow.byItself(net.opencde, net.connector), true); kept = 'unknown';
      const last = () => said.filter((x) => x.text).pop(); const press = async (/** @type {string} */ expected) => { const n = said.length; last().action.onClick(); await waitFor(() => said.length > n && last().text === expected, expected); };
      follow.offer(ctx, net.opencde, net.connector, what, t('validation.follow.waits')); assert.deepEqual([last().text, last().action.label, last().timeout], [t('validation.follow.waits'), t('validation.follow.ask'), 0]);
      net.seen.length = 0; await press(t('validation.follow.still')); assert.ok(net.seen.length >= 1 && last().action.label === t('validation.follow.ask'), 'still going on: the button stays');
      state = 'passed'; await press(t('validation.follow.over', { name: 'Pumphuset', version: '2', status: t('validation.status.passed', { n: '0' }) })); assert.ok(!last().action, 'over');
      // A check that could not be made says why, when the server does (P-3212).
      const over = (/** @type {string} */ why) => t('validation.follow.over', { name: 'Pumphuset', version: '2', status: t('validation.status.unknown') }) + why;
      for (const [report, why] of /** @type {Array<[any, string]>} */ ([[{ status: 'unknown', error_code: 'unavailable', error: 'x' }, ' ' + t('validation.reason.unavailable')], [{ status: 'unknown' }, '']])) {
        state = 'pending'; follow.offer(ctx, net.opencde, net.connector, what, 'x'); state = 'unknown'; srv.report = report; await press(over(why));
      }
      srv.report = null;
      state = 'pending'; follow.offer(ctx, net.opencde, net.connector, what, 'x'); state = 'issues'; const n = said.length; await press(t('validation.follow.issues', { name: 'Pumphuset', version: '2', n: 2 })); assert.equal(said.length, n + 1, 'errors are told once'); assert.equal(last().timeout, 0);
      assert.equal(follow.following(net.connector, what.cde), false, 'nothing is asked of the server by itself');
    } finally { consent.state = was; await net.done(); }
    return 'ok';
  }, 60000);

  test('geometry of an older version: the app waits while the server makes it again, can be stopped, and takes a final no at once', async (/** @type {any} */ assert) => {
    const busy = json({ message: 'Making it', code: 'conflict', reason: 'not_ready' }, 409, { 'Retry-After': '7' }); const made = { kind: 'text', data: 'glTF', status: 200 };
    const net = await serve({ geometry: [busy, busy, made] }); const waits = /** @type {number[]} */ ([]); const told = /** @type {number[]} */ ([]);
    try {
      const ask = (/** @type {any} */ signal) => net.opencde.ifcGeometry(net.connector, 'doc1', 1, { lod: 'box', signal });
      const got = await net.opencde.whenReady(() => ask(undefined), { onWait: (/** @type {number} */ n) => told.push(n), sleep: async (/** @type {number} */ ms) => { waits.push(ms); } });
      assert.equal(dec.decode(got), 'glTF'); assert.deepEqual(waits, [7000, 7000], 'as long as the server says'); assert.ok(told.length, 'and the person is told');
      srv.geometry = [busy]; const stop = new AbortController(); const stopped = net.opencde.whenReady(() => ask(stop.signal), { signal: stop.signal }).then(() => '', (/** @type {any} */ e) => e.kind); await new Promise((r) => setTimeout(r, 100)); stop.abort(); assert.equal(await stopped, 'aborted', 'Avbryt');
      srv.geometry = [json({ message: 'The file has no shapes', code: 'not_found', reason: 'final' }, 404)]; net.seen.length = 0; const no = await net.opencde.whenReady(() => ask(undefined), { sleep: async () => { throw new Error('waited'); } }).then(() => null, (/** @type {any} */ e) => e); assert.deepEqual([no.status, no.reason, net.seen.length], [404, 'final', 1], 'a final no is not asked again');
    } finally { await net.done(); }
    return 'ok';
  }, 60000);
})();
