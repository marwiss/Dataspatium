// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the merge of IFC versions in the browser (data/ifc-merge, PLAN 18) on cases of IfcMerge's corpus
 * (tests/fixtures/ifcmerge-fixture.js): the copied script is the file of its commit and stays off the page; the worker merges as
 * the corpus expects (a clean merge, renumbering above a floor, conflicts of every kind with who deleted, a whole file, a
 * duplicated GlobalId, a header attribute, an owner history decided by itself, each attribute by its name), keeps the bytes as they are, reports progress, ends after each merge,
 * stops on abort and names the side of a file that does not read; a merge becomes a model dataset as an undoable step that moves
 * the comments on renumbered elements and raises the model's maxId. In Dela's Till CDE against a virtual Dataregium (the wheel
 * stubbed, nothing on the net): a proposal on a base that is no longer the latest merges first and goes against the latest, and
 * conflicts are shown before anything goes; bytes that would be lost (a Windows-1252 file with a byte it does not define) are asked
 * about first, and the file's encoding named under More options merges again without loss.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const corpus = D.require('tests/fixtures/ifcmerge');
  const ifcMerge = D.require('data/ifc-merge');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const comments = D.require('data/comments');
  const model = D.require('data/model');
  const basic = D.require('ui/basic');
  const overlays = D.require('ui/overlays');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const http = D.require('api/http');
  const { bridge } = D.require('data/python-bridge');
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const file = (key) => corpus.files[key];
  const bytes = (key) => enc.encode(file(key));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(25); }
  }
  /** A case of the corpus merged in the worker, with its options. */
  const run = (name, extra) => { const c = corpus.cases[name]; return ifcMerge.merge(bytes(c.baseFile), bytes(c.oursFile), bytes(c.theirsFile), Object.assign({}, c.options, extra || {})); };
  /** The report's fields as the corpus states them (the worker adds the GlobalId of the instance). */
  const asCorpus = (list) => list.map((c) => ({ kind: c.kind, section: c.section, id: c.id, entity: c.entity, attribute: c.attribute, attributeName: c.attributeName, ref: c.ref, base: c.base, ours: c.ours, theirs: c.theirs, deletedBy: c.deletedBy, duplicateIfKept: c.duplicateIfKept }));
  const merging = () => D.workers.list().filter((w) => w.dmNamespace === 'ifc-merge').length;

  test('ifc merge: the script is the file of IfcMerge\'s commit, loaded as an asset, and the page has no IfcMerge of its own', async (assert) => {
    const text = await D.assets.loadText(ifcMerge.SOURCE.asset);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
    assert.equal(Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join(''), ifcMerge.SOURCE.sha256, 'the SHA-256 of the copied file');
    assert.ok(text.includes(`const VERSION = '${ifcMerge.SOURCE.version}';`), 'IfcMerge ' + ifcMerge.SOURCE.version);
    assert.equal(ifcMerge.SOURCE.commit, '54fc4296d8e818c2fb0f0a85f90195aaafd0cc9c');
    assert.ok(text.includes('attributeName: nameOf('), 'the version that names the attributes (IfcMerge F408 a)');
    assert.equal(corpus.commit, ifcMerge.SOURCE.commit, 'the corpus cases from the same commit');
    assert.ok(!('Ifc3Way' in globalThis) && !('IfcMerge' in globalThis), 'no global on the page');
    return 'ok';
  });

  test('ifc merge: a side written anew is aligned to base and merged again, as the corpus says; without align it is a conflict on the file', async (assert) => {
    const c = corpus.cases['56-align-written-anew'];
    assert.ok(c && c.align === 'ours', 'the corpus case of a new export');
    const r = await run('56-align-written-anew');
    assert.ok(r.ok && r.conflicts.length === 0, 'merged after the alignment: ' + JSON.stringify(r.conflicts).slice(0, 200));
    assert.equal(dec.decode(r.bytes), corpus.files[c.expectedFile], 'the corpus\' expected.ifc');
    const sum = (g) => Object.values(g).reduce((s, v) => s + v, 0);
    assert.deepEqual(r.aligned, { side: 'ours', paired: sum(c.alignStats.pairs), unpaired: sum(c.alignStats.unpaired), blocked: sum(c.alignStats.blocked) }, 'which side was aligned and how');
    assert.ok(r.renumbered.length > 0 && r.renumbered.every((p) => p[0] !== p[1]), 'ours\' own ids to their final ones, the moved only');
    const off = await run('56-align-written-anew', { align: false });
    assert.ok(!off.ok && off.conflicts.length === 1 && off.conflicts[0].kind === 'file' && off.conflicts[0].ours === 'rewritten' && off.aligned === null, 'align: false leaves the conflict on the file');
    return 'ok';
  });

  test('ifc merge: a clean merge in the worker gives the corpus\' bytes, its renumbering and the floor for the next merge, with progress, and the worker ends', async (assert) => {
    const shares = [];
    const r = await run('01-add-wall-each-side', { onProgress: (p) => shares.push(p) });
    const c = corpus.cases['01-add-wall-each-side'];
    assert.ok(r.ok, 'merged');
    assert.ok(r.bytes instanceof Uint8Array, 'bytes back');
    assert.equal(dec.decode(r.bytes), file(c.expectedFile), 'the expected file, byte for byte');
    assert.deepEqual(r.renumbered, c.renumbered, 'ours\' additions above base and theirs');
    assert.equal(r.stats.maxId, 109); assert.equal(r.stats.renumberedSide, 'ours');
    assert.deepEqual(r.conflicts, []); assert.deepEqual(r.resolved, []);
    assert.ok(shares.length >= 3 && shares.every((p, i) => p > 0 && p <= 1 && (i === 0 || p >= shares[i - 1])), 'progress while it read and merged: ' + shares.join(','));
    assert.equal(merging(), 0, 'the worker ended');
    // The caller's bytes stay: the files are copied unless handed over.
    const base = bytes(c.baseFile);
    await ifcMerge.merge(base, bytes(c.oursFile), bytes(c.theirsFile));
    assert.equal(base.byteLength, file(c.baseFile).length, 'copied');
    await ifcMerge.merge(base, bytes(c.oursFile), bytes(c.theirsFile), { transfer: true });
    assert.equal(base.byteLength, 0, 'handed over with transfer');
    return 'ok';
  });

  test('ifc merge: the floor moves the new ids above every id an earlier version had, and never renumbers by itself', async (assert) => {
    const c = corpus.cases['22-id-floor'];
    assert.equal(c.options.idFloor, 500);
    const r = await run('22-id-floor');
    assert.ok(r.ok);
    assert.equal(dec.decode(r.bytes), file(c.expectedFile), 'the expected file');
    assert.deepEqual(r.renumbered, c.renumbered, '#501 to #510');
    assert.equal(r.stats.maxId, 510, 'the next floor');
    const alone = corpus.cases['05-same-attribute-conflict'];
    const none = await ifcMerge.merge(bytes(alone.baseFile), bytes(alone.baseFile), bytes(alone.theirsFile), { idFloor: 500 });
    assert.ok(none.ok && none.renumbered.length === 0, 'a floor without additions on both sides renumbers nothing');
    return 'ok';
  });

  test('ifc merge: conflicts of every kind as the corpus states them, in Dataregium\'s form with what each side did and who deleted', async (assert) => {
    for (const name of ['05-same-attribute-conflict', '07-delete-vs-change', '31-rewritten', '32-schema-change', '34-duplicate-globalid', '39-header-conflict', '42-replaced-with-same-globalid']) {
      const r = await run(name);
      assert.ok(!r.ok && r.bytes === null, name + ': no file');
      assert.deepEqual(asCorpus(r.conflicts), corpus.cases[name].conflicts, name);
    }
    const attr = ifcMerge.details((await run('05-same-attribute-conflict')).conflicts, { versionIndex: 3 });
    assert.deepEqual(attr[0], { key: '1MergeCorpusGuid000010.Name', guid: '1MergeCorpusGuid000010', path: '', step_id: 59, attribute: 'Name', op: 'set', ops: { ours: 'set', theirs: 'set' },
      base: "'Wall 3'", ours: "'Wall 3 north'", theirs: "'Wall 3 south'", version_index: 3, kind: 'attribute', section: 'data', entity: 'IFCWALL', index: 2, ref: null, deletedBy: null, duplicateIfKept: null, chosen: null }, 'an attribute by GlobalId and name');
    const gone = ifcMerge.details((await run('07-delete-vs-change')).conflicts);
    assert.deepEqual(gone.map((x) => [x.kind, x.key, x.ops.ours, x.ops.theirs, x.deletedBy, x.ref]), [
      ['delete-modify', '1MergeCorpusGuid000010', 'delete', 'set', 'ours', null],
      ['reference-to-deleted', '1MergeCorpusGuid000010.ObjectPlacement', 'delete', 'keep', 'ours', 52],
      ['reference-to-deleted', '1MergeCorpusGuid000010.Representation', 'delete', 'keep', 'ours', 58]], 'deleted on one side, changed or still used on the other, by the schema\'s names');
    const head = ifcMerge.details((await run('39-header-conflict')).conflicts);
    assert.deepEqual(head.map((x) => [x.kind, x.key, x.attribute, x.index, x.step_id, x.guid, x.ops.ours, x.ops.theirs]), [['attribute', 'FILE_DESCRIPTION.description', 'description', 0, null, null, 'set', 'set']], 'a header attribute by its name in ISO 10303-21');
    // A schema or type IfcMerge does not know has no names: the attribute by its index.
    const bare = ifcMerge.details([{ kind: 'attribute', section: 'data', id: 7, entity: 'IFCWALLX', attribute: 3, attributeName: null, ref: null, base: "'a'", ours: "'b'", theirs: "'c'", deletedBy: null, guid: '1MergeCorpusGuid000099' }])[0];
    assert.deepEqual([bare.key, bare.attribute, bare.index], ['1MergeCorpusGuid000099.3', '3', 3], 'no name: the index');
    const whole = ifcMerge.details((await run('32-schema-change')).conflicts).concat(ifcMerge.details((await run('31-rewritten')).conflicts));
    assert.deepEqual(whole.map((x) => [x.kind, x.key, x.ours, x.theirs, x.section]), [['file', '*', 'schema', null, 'header'], ['file', '*', null, 'rewritten', 'data']], 'the whole file, on the side that is no edit in place');
    const twice = ifcMerge.details((await run('34-duplicate-globalid')).conflicts)[0];
    assert.deepEqual([twice.kind, twice.key, twice.guid, twice.step_id, twice.ref, twice.ops.ours, twice.ops.theirs], ['duplicate-globalid', '1MergeCorpusGuid000020', '1MergeCorpusGuid000020', 99, 86, 'add', 'add'], 'one GlobalId on two instances');
    // Replaced by the other side under the same GlobalId: deleted and changed, and the changed one, kept, would be a duplicate (IfcMerge 0.4.0).
    const replaced = ifcMerge.details((await run('42-replaced-with-same-globalid')).conflicts);
    assert.deepEqual(replaced.map((x) => [x.kind, x.deletedBy, x.duplicateIfKept]), [['delete-modify', 'theirs', [{ id: 77, side: 'theirs', globalId: '1MergeCorpusGuid000009' }]]], 'the duplicate if the changed one is kept');
    assert.ok(gone.every((x) => x.duplicateIfKept === null), 'none where nothing shares the GlobalId');
    // Two records that shared a GlobalId already in base, each changed by one side: no conflict (IfcMerge 0.3.1, its rules 9.6).
    const inBase = await run('41-duplicate-globalid-in-base');
    assert.ok(inBase.ok && inBase.conflicts.length === 0, 'a duplicate already in base is no conflict');
    assert.equal(dec.decode(inBase.bytes), file(corpus.cases['41-duplicate-globalid-in-base'].expectedFile), 'and merges to the corpus\' file');
    return 'ok';
  });

  test('ifc merge: an owner history is decided by itself and listed, and each file is read in its own encoding', async (assert) => {
    const c = corpus.cases['19-owner-history-conflict'];
    const r = await run('19-owner-history-conflict');
    assert.ok(r.ok, 'merged');
    assert.equal(dec.decode(r.bytes), file(c.expectedFile));
    const res = ifcMerge.details(r.resolved);
    assert.deepEqual(res.map((x) => [x.kind, x.key, x.chosen]), [['owner-history', '1MergeCorpusGuid000009.OwnerHistory', 'theirs']], 'the side that keeps its ids');
    // UTF-8 on one side and a Windows-1252 byte on the other: each file read in its own encoding (rules 2.6), and both written as
    // \X2\ codes, since the corpus' files are of edition 2, which has no raw characters from U+0080 (rules 10.3).
    const base = file('base');
    const raw = (text) => Uint8Array.from(text, (ch) => ch.charCodeAt(0));
    const ours = raw(base.replace("'Wall 1'", "'VÃ¤gg 1'"));
    const theirs = raw(base.replace("'Wall 2'", "'Wall ä'"));
    const m = await ifcMerge.merge(enc.encode(base), ours, theirs);
    assert.ok(m.ok);
    assert.equal(dec.decode(m.bytes), base.replace("'Wall 1'", "'V\\X2\\00E4\\X0\\gg 1'").replace("'Wall 2'", "'Wall \\X2\\00E4\\X0\\'"), 'both changes, the raw characters as \\X2\\ codes');
    assert.equal(m.stats.reencoded, 2, 'two strings written again');
    assert.equal(m.stats.encodings.ours.encoding, 'utf-8'); assert.equal(m.stats.encodings.theirs.encoding, 'windows-1252');
    const rd = ifcMerge.reading(m.stats);
    assert.deepEqual([rd.reencoded, rd.sides.map((x) => x.side)], [2, ['theirs']], 'Dela speaks of the side read as Windows-1252, and of the strings written again');
    // A named encoding wins over the one decided: theirs read as ISO 8859-2 gives another letter.
    const named = await ifcMerge.merge(enc.encode(base), enc.encode(base), raw(base.replace("'Wall 2'", "'Wall \u00e8'")), { encodings: { theirs: 'iso-8859-2' } });
    assert.ok(named.ok && dec.decode(named.bytes).includes("'Wall \\X2\\010D\\X0\\'"), 'č from ISO 8859-2: ' + dec.decode(named.bytes).match(/'Wall [^']*'/));
    const bom = new Uint8Array([0xEF, 0xBB, 0xBF].concat(Array.from(ours)));
    const clash = await ifcMerge.merge(enc.encode(base), bom, raw(base.replace("'Wall 1'", "'Wall 1 b'")));
    assert.equal(clash.conflicts[0].ours, "'Vägg 1'", 'a conflict shows the UTF-8 text, the byte order mark left out');
    return 'ok';
  });

  test('ifc merge: every encoding Dela offers is one the script takes, and a guess that lacks a byte counts it as lost', async (assert) => {
    const base = file('base');
    const raw = (text) => Uint8Array.from(text, (ch) => ch.charCodeAt(0));
    const theirs = raw(base.replace("'Wall 2'", "'V\u00e4ggen \u00e4r p\u00e5 \u00f6n f\u00f6r \u00e4lgen och r\u00f6kg\u00e5ngen\u0081'"));
    const guessed = ifcMerge.reading((await ifcMerge.merge(enc.encode(base), enc.encode(base), theirs)).stats);
    assert.deepEqual(guessed.sides.map((x) => [x.side, x.encoding, x.certain, x.replaced]), [['theirs', 'windows-1252', false, 1]], 'guessed as Windows-1252, whose 0x81 is no character');
    assert.equal(guessed.lost, 1);
    for (const name of ifcMerge.ENCODINGS) {
      const m = await ifcMerge.merge(enc.encode(base), enc.encode(base), theirs, { encodings: { theirs: name } });
      const e = m.stats.encodings.theirs;
      assert.ok(m.ok && e.encoding === name && e.certain !== false, name + ': ' + JSON.stringify(e));
    }
    return ifcMerge.ENCODINGS.length + ' encodings';
  }, 30000);

  test('ifc merge: an abort ends the worker, and a file that does not read names its side and line', async (assert) => {
    const c = corpus.cases['01-add-wall-each-side'];
    const ctl = new AbortController();
    const p = ifcMerge.merge(bytes(c.baseFile), bytes(c.oursFile), bytes(c.theirsFile), { signal: ctl.signal });
    ctl.abort();
    let err = null;
    try { await p; } catch (e) { err = e; }
    assert.ok(err && err.name === 'AbortError', 'aborted: ' + (err && err.name));
    assert.equal(merging(), 0, 'the worker ended');
    let early = null;
    try { await ifcMerge.merge(bytes(c.baseFile), bytes(c.oursFile), bytes(c.theirsFile), { signal: ctl.signal }); } catch (e) { early = e; }
    assert.ok(early && early.name === 'AbortError', 'an aborted signal starts nothing');
    let bad = null;
    try { await ifcMerge.merge(bytes(c.baseFile), enc.encode('ISO-10303-21;\nHEADER;\nFILE_SCHEMA((\'IFC4\'));\nENDSEC;\nDATA;\n#1=IFCWALL(;\n'), bytes(c.theirsFile)); } catch (e) { bad = e; }
    assert.ok(bad && bad.code === 'ifcmerge_parse' && bad.input === 'ours' && bad.line > 0, 'the side and line: ' + (bad && bad.message) + ' ' + (bad && bad.detail));
    assert.equal(bad.message, t('ifcmerge.err.parse', { side: t('ifcmerge.side.ours'), line: String(bad.line) }));
    assert.equal(merging(), 0);
    return 'ok';
  });

  // ---- a model dataset ------------------------------------------------------------------------------------------------------------
  const created = [];
  /** A table to write into the model, so that the model gets a step of its own (the wheel stubbed). */
  let table = null;
  const realApply = bridge.runIfcApply; const realProposal = bridge.runIfcProposal;
  /**
   * A model dataset that came from the base version (`cde`) and then became ours by a step after its fetch.
   * @param {string} oursKey @param {any} [cde] source.cde without the fetch time
   */
  async function modelOf(oursKey, cde) {
    const ds = await importer.run(new File([file('base')], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Sammanfogning ' + oursKey);
    created.push(ds.id);
    if (cde) { const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: Object.assign({ fetchedAt: new Date().toISOString() }, cde) }) }); }
    if (!table) { table = await datasets.create({ name: 'Namn', columns: [{ name: 'guid', type: 'text' }, { name: 'namn', type: 'text' }], rows: [['1MergeCorpusGuid000008', 'Wall 1']] }); created.push(table.id); }
    await wait(5);
    bridge.runIfcApply = async () => ({ bytes: bytes(oursKey), info: { changed: 1, rows: 1, file: 'model.ifc' }, log: [] });
    try { await recipes.apply(ds.id, 'ifc_apply_table', { table: table.id, key: 'guid' }); } finally { bridge.runIfcApply = realApply; }
    await datasets.save(ds.id);
    return datasets.get(ds.id);
  }
  const fileOf = async (id) => dec.decode((await model.original(id)).bytes);
  const elementComment = async (id) => (await comments.list(id)).find((c) => c.target && /^element:/.test(c.target.key));

  test('ifc merge: a clean merge becomes the model as an undoable step, with its maxId as the floor, the comments moved and the floor raised', async (assert) => {
    const c = corpus.cases['22-id-floor'];
    const ds = await modelOf(c.oursFile);
    assert.equal(await fileOf(ds.id), file(c.oursFile), 'the model is ours');
    await model.raiseMaxId(ds.id, 500);
    await comments.add(ds.id, { text: 'Den nya väggen', author: 'Test', target: { key: 'element:86', label: 'Wall 4', open: { openElement: { datasetId: ds.id, id: 86 } } } });
    const r = await ifcMerge.mergeModel(ds.id, bytes(c.baseFile), bytes(c.theirsFile));
    assert.ok(r.ok && r.fileName === 'model.ifc', 'merged, with the model\'s file name');
    assert.deepEqual(r.renumbered, c.renumbered, 'the model\'s maxId 500 was the floor');
    assert.equal(await fileOf(ds.id), file(c.oursFile), 'mergeModel leaves the dataset as it was');
    await ifcMerge.adopt(ds.id, r, { version: 3, description: 'Sammanfogad i provet' });
    assert.equal(await fileOf(ds.id), file(c.expectedFile), 'the merged file is the model');
    const handle = await datasets.ensureOpen(ds.id);
    const walls = (await handle.engine.exec("select id from data where typ = 'IfcWall' order by id"))[0].values.map((v) => v[0]);
    assert.deepEqual(walls, [39, 49, 59, 99, 510], 'the tables rebuilt from it: theirs\' wall kept its id, ours\' got #510');
    const moved = await elementComment(ds.id);
    assert.equal(moved.target.key, 'element:510', 'the comment followed its wall'); assert.equal(moved.target.open.openElement.id, 510);
    assert.equal((await datasets.get(ds.id)).model.maxId, 510, 'the floor raised to the merge\'s maxId');
    const entry = (await datasets.log(ds.id)).slice(-1)[0];
    assert.ok(entry.action === 'refresh' && entry.details.op === 'ifc_stored' && entry.details.description === 'Sammanfogad i provet', 'in the history, not the recipe');
    await recipes.undo(ds.id);
    assert.equal(await fileOf(ds.id), file(c.oursFile), 'undone');
    assert.equal((await elementComment(ds.id)).target.key, 'element:86', 'the comment back on the old id');
    assert.equal((await datasets.get(ds.id)).model.maxId, 510, 'the floor never falls');
    let refused = null;
    try { await ifcMerge.adopt(ds.id, { ok: false, bytes: null }); } catch (e) { refused = e; }
    assert.ok(refused && refused.message === t('ifcmerge.err.notmerged'), 'a merge with conflicts is never adopted');
    return 'ok';
  }, 30000);

  // ---- Dela's Till CDE against a virtual Dataregium --------------------------------------------------------------------------------
  const BASE = 'dataspatium-asset://tests/ifc-merge-cde';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const json = (data, status) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, status ? { status } : {});
  /** The server's versions of the document (2 the base, 3 the latest), the latest's highest STEP id, and what it was asked. */
  const W = { latest: 3, files: /** @type {Record<number, string|Uint8Array|null>} */ ({}), maxStep: null, hits: [], sent: {} };
  D.net.virtual('tests/ifc-merge-cde/', async (url) => {
    const rest = url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname;
    const path = rest.split('?')[0];
    W.hits.push(path);
    // Skicka som version through the Documents API's upload flow: the file's bytes are kept, and the next version is answered.
    if (path === '/documents/1.0/upload-documents') return json({ upload_ui_url: BASE + '/upload-ui', expires_in: 600, max_size_in_bytes: 0 });
    if (path === '/documents/1.0/upload-sessions/s1/instructions') return json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: BASE + '/upload-part', http_method: 'PUT', content_range_start: 0, content_range_end: W.uploadSize - 1 }], upload_completion: { url: BASE + '/documents/1.0/upload-sessions/s1/complete', http_method: 'POST' } }] });
    if (path === '/upload-part') { const body = W.sent['/upload-part'].raw; const raw = body && typeof body.arrayBuffer === 'function' ? await body.arrayBuffer() : body; W.uploaded = dec.decode(new Uint8Array(raw)); return { kind: 'text', data: '' }; }
    if (path === '/documents/1.0/upload-sessions/s1/complete') return json({ document_id: 'doc-m', version_index: W.latest + 1, version_number: String(W.latest + 1), title: 'Modell' });
    if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { ifc_changes: { enabled: true, schema: '/documents/1.0/ifc-changes/schema', snippet_type: 'DataregiumIfcChangeSet', max_changes: 10000, proposal_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal', approve_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal/approve', tried: true } } }));
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token' }));
    if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
    if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'test', name: 'Test' }));
    if (path === '/bcf/3.0/projects/p-m') return Promise.resolve(json({ project_id: 'p-m', name: 'Sammanfogning', authorization: { project_actions: ['createTopic', 'createDocument'] } }));
    if (path === '/bcf/3.0/projects/p-m/extensions') return Promise.resolve(json({ topic_type: ['Issue', 'Change proposal'], topic_status: ['Open'] }));
    if (path === '/bcf/3.0/projects/p-m/topics') return Promise.resolve(json({ guid: 't-m', title: 'x' }, 201));
    if (path === '/bcf/3.0/projects/p-m/topics/t-m/snippet') return Promise.resolve({ kind: 'text', data: '' });
    if (path === '/bcf/3.0/projects/p-m/topics/t-m/ifc-proposal') return Promise.resolve(json({ state: 'clean', change_count: 1, applied: 1, issue_count: 0, error_count: 0, issues: [] }));
    if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [{ document_id: 'doc-m', version_index: W.latest, version_number: String(W.latest) }] }));
    const m = /^\/documents\/1\.0\/documents\/doc-m\/versions\/(\d+)\/(download|metadata)$/.exec(path);
    if (m && m[2] === 'metadata') return Promise.resolve(json({ metadata: W.maxStep ? [{ name: 'ifc_max_step_id', value: String(W.maxStep) }] : [] }));
    if (m && W.files[Number(m[1])] instanceof Uint8Array) return Promise.resolve({ kind: 'binary', data: W.files[Number(m[1])] });
    if (m && typeof W.files[Number(m[1])] === 'string') return Promise.resolve({ kind: 'text', data: W.files[Number(m[1])] });
    return Promise.resolve(json({ message: 'Not Found' }, 404));
  });
  let realRequest = null;
  const spyRequest = (req) => { const u = String(req.url); if (u.startsWith(BASE) && req.body !== undefined) W.sent[u.slice(BASE.length).split('?')[0]] = { method: req.method, body: String(req.body), raw: req.body }; return realRequest(req); };
  const snippet = () => JSON.parse(W.sent['/bcf/3.0/projects/p-m/topics/t-m/snippet'].body);
  const CHANGE = { guid: '1MergeCorpusGuid000008', attribute: 'Name', op: 'set', old: 'Wall 1', new: 'Wall X' };
  const wheel = { seen: [] };
  let connector = null; let panel = null; let current = null;
  const ctx = {
    ui: { button: basic.button, toast: overlays.toast, dialog: { open: async () => true, confirm: async () => true } }, shell: { log() {} },
    services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [] }), set: () => {} },
  };
  /** The panel on a model from version 2 of the document that became ours by a step; the server's latest is the case's theirs. */
  async function proposing(name, options = {}) {
    const c = corpus.cases[name];
    if (!connector) {
      realRequest = http.request; http.request = spyRequest;
      connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dm-test-ifc-merge', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      bridge.runIfcProposal = async (base, own) => { wheel.seen.push({ base: dec.decode(base), model: dec.decode(own) }); return { changes: [CHANGE], truncated: false, instances: 1, unexpressed: { created: 0, deleted: 0, relations: 0, geometry: 0 } }; };
    }
    const ds = await modelOf(c.oursFile, { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-m', projectName: 'Sammanfogning', kind: 'document', documentId: 'doc-m', versionIndex: 2, reference: BASE + '/elsewhere' });
    if (options.floor) await model.raiseMaxId(ds.id, options.floor);
    W.files = { 2: file(c.baseFile), 3: options.missing ? null : options.theirs || file(c.theirsFile) };
    current = await datasets.get(ds.id);
    if (!panel) {
      panel = D.require('ui/share/cde-send').create(ctx, { dataset: () => current });
      document.body.appendChild(panel.el);
      panel.state.connectors = [connector]; panel.state.connector = connector;
      panel.state.takesChanges = await opencde.takesChanges(connector);
    }
    panel.render();
    await waitFor(() => panel.state.stepsFor === ds.id && panel.state.steps && panel.state.steps.steps.length, 5000, 'the steps since the fetch');
    wheel.seen = []; delete W.sent['/bcf/3.0/projects/p-m/topics']; delete W.sent['/bcf/3.0/projects/p-m/topics/t-m/snippet'];
    return ds;
  }

  test('ifc merge in Dela: a proposal on a base that is no longer the latest merges first, the model takes the merge, and the proposal goes against the latest', async (assert) => {
    const c = corpus.cases['22-id-floor'];
    W.maxStep = 520;
    const ds = await proposing('22-id-floor', { floor: 500 });
    await comments.add(ds.id, { text: 'Ny vägg', author: 'Test', target: { key: 'element:86', label: 'Wall 4', open: { openElement: { datasetId: ds.id, id: 86 } } } });
    await panel.propose({ title: 'Efter sammanfogning', description: 'Väggen.' });
    assert.equal(panel.state.error, '', 'no error');
    assert.ok(W.hits.includes('/documents/1.0/documents/doc-m/versions/3/download') && W.hits.includes('/documents/1.0/documents/doc-m/versions/2/download'), 'the base and the latest fetched from the source\'s own server');
    assert.equal(wheel.seen.length, 1);
    assert.equal(wheel.seen[0].base, file(c.theirsFile), 'the proposal compares against the latest version');
    assert.equal(wheel.seen[0].model, file(c.expectedFile), 'with the merged model, renumbered above the model\'s maxId');
    assert.deepEqual(snippet().base, { document_id: 'doc-m', version_index: 3 }, 'the proposal\'s base is the latest version');
    assert.deepEqual(snippet().changes, [CHANGE]);
    const meta = await datasets.get(ds.id);
    assert.equal(meta.source.cde.versionIndex, 3, 'the dataset points at the latest version');
    assert.equal(meta.source.cde.fetchedAt, current.source.cde.fetchedAt, 'and keeps its fetch time, so the steps since are still its own');
    assert.equal(meta.source.cde.reference, BASE + '/documents/1.0/documents/doc-m/versions/3/download', 'the latest version\'s file on its own server');
    assert.equal(meta.model.maxId, 520, 'the floor raised, also from the version\'s ifc_max_step_id');
    assert.equal((await elementComment(ds.id)).target.key, 'element:510', 'the comment on the new wall moved with it');
    const box = panel.el.querySelector('[data-cde-merge="clean"]');
    assert.ok(box && box.textContent.includes(t('cde.merge.done', { latest: '3', base: '2' })), 'told in Dela: ' + (box && box.textContent));
    assert.equal(box.querySelector('[data-cde-merge-renumbered]').getAttribute('data-cde-merge-renumbered'), '10', 'with the renumbered ids');
    assert.ok(!panel.el.querySelector('[data-cde-merging]'), 'the progress gone');
    assert.ok((await datasets.log(ds.id)).some((e) => e.action === 'refresh' && e.details.op === 'ifc_stored' && e.details.description === t('cde.merge.log', { latest: '3', base: '2' })), 'the merge in the history');
    W.maxStep = null;
    return 'ok';
  }, 60000);

  test('ifc merge in Dela: conflicts with the latest version are shown before anything goes, with who deleted, a whole file and a duplicated GlobalId', async (assert) => {
    const expect = {
      '05-same-attribute-conflict': [['attribute', ['1MergeCorpusGuid000010.Name', "'Wall 3 north'", "'Wall 3 south'", t('cde.merge.op.set')]]],
      '07-delete-vs-change': [['delete-modify', [t('cde.merge.deleted.self', { who: t('cde.merge.side.ours') }), t('cde.merge.op.delete')]],
        ['reference-to-deleted', ['1MergeCorpusGuid000010.ObjectPlacement', t('cde.merge.deleted', { ref: '52', who: t('cde.merge.side.ours') }), t('cde.merge.op.keep')]],
        ['reference-to-deleted', ['1MergeCorpusGuid000010.Representation', '#58']]],
      '39-header-conflict': [['attribute', ['FILE_DESCRIPTION.description', '[ReferenceView]', '[CoordinationView]', t('cde.merge.op.set')]]],
      '32-schema-change': [['file', [t('cde.merge.file.schema', { side: t('cde.merge.side.ours') })]]],
      '31-rewritten': [['file', [t('cde.merge.file.rewritten', { side: t('cde.merge.side.theirs', { latest: '3' }) })]]],
      '34-duplicate-globalid': [['duplicate-globalid', ['1MergeCorpusGuid000020', '#86', '#99']]],
      '42-replaced-with-same-globalid': [['delete-modify', [t('cde.merge.duplicate.kept', { guid: '1MergeCorpusGuid000009', ids: '#77', who: t('cde.merge.side.theirs', { latest: '3' }) })]]],
    };
    for (const [name, rows] of Object.entries(expect)) {
      const ds = await proposing(name);
      await panel.propose({ title: 'Krock', description: '' });
      assert.equal(panel.state.error, '', name + ': no error');
      assert.ok(!W.sent['/bcf/3.0/projects/p-m/topics'] && !W.sent['/bcf/3.0/projects/p-m/topics/t-m/snippet'], name + ': nothing sent');
      assert.equal(wheel.seen.length, 0, name + ': nothing computed');
      const box = panel.el.querySelector('[data-cde-merge="conflicts"]');
      assert.ok(box && box.getAttribute('data-cde-merge-conflicts') === String(rows.length), name + ': the conflicts in Dela');
      const lines = Array.from(box.querySelectorAll('[data-cde-merge-conflict]'));
      rows.forEach(([kind, words], i) => {
        assert.equal(lines[i].getAttribute('data-kind'), kind, name + ' row ' + i);
        for (const w of words) assert.ok(lines[i].textContent.includes(w), `${name} row ${i} says ${w}: ${lines[i].textContent}`);
      });
      assert.ok(box.textContent.includes(t(rows[0][0] === 'file' ? 'cde.merge.file.hint' : 'cde.merge.conflict.hint', { latest: '3', base: '2' })), name + ': what to do');
      const meta = await datasets.get(ds.id);
      assert.equal(meta.source.cde.versionIndex, 2, name + ': still on its base');
      assert.equal(await fileOf(ds.id), file(corpus.cases[name].oursFile), name + ': the model unchanged');
    }
    return 'ok';
  }, 120000);

  test('ifc merge in Dela: an owner history decided by itself is listed, and a latest version that cannot be read leaves the proposal on its base', async (assert) => {
    await proposing('19-owner-history-conflict');
    await panel.propose({ title: 'Ägarhistorik', description: '' });
    assert.equal(panel.state.error, '');
    const list = panel.el.querySelector('[data-cde-merge="clean"] [data-cde-merge-resolved]');
    assert.ok(list && list.getAttribute('data-cde-merge-resolved') === '1' && list.textContent.includes(t('cde.merge.resolved.row', { key: '1MergeCorpusGuid000009.OwnerHistory', chosen: t('cde.merge.side.theirs', { latest: '3' }) })), 'the owner history from the latest version: ' + (list && list.textContent));
    assert.equal(snippet().base.version_index, 3);
    await proposing('01-add-wall-each-side', { missing: true });
    await panel.propose({ title: 'Utan den senaste', description: '' });
    assert.equal(panel.state.error, '', 'no error');
    const note = panel.el.querySelector('[data-cde-merge="failed"]');
    assert.ok(note, 'told that the merge could not run');
    assert.equal(snippet().base.version_index, 2, 'the proposal goes on its base, and the server decides');
    assert.equal(wheel.seen[0].base, file('base'), 'against the base version');
    return 'ok';
  }, 60000);

  test('ifc merge in Dela: bytes that would be lost are asked about before anything goes, and the file\'s encoding named merges again', async (assert) => {
    const raw = (text) => Uint8Array.from(text, (ch) => ch.charCodeAt(0));
    // The latest version renames Wall 2 in Windows-1252 (å, ä, ö, enough for the guess) with a byte Windows-1252 does not define (0x81).
    const latest = raw(file('base').replace("'Wall 2'", "'V\u00e4ggen \u00e4r p\u00e5 \u00f6n f\u00f6r \u00e4lgen och r\u00f6kg\u00e5ngen\u0081'"));
    const asked = [];
    let answer = 'choose';
    const open = ctx.ui.dialog.open;
    ctx.ui.dialog.open = async (o) => { if (o.body && o.body.matches && o.body.matches('[data-cde-merge-loss]')) { asked.push(o.body.textContent); return answer; } return open(o); };
    try {
      const ds = await proposing('01-add-wall-each-side', { theirs: latest });
      await panel.propose({ title: 'Kodning', description: '' });
      assert.equal(panel.state.error, '', 'no error');
      const lost = t('cde.merge.lost.side', { n: '1', side: t('cde.merge.side.theirs', { latest: '3' }), encoding: 'windows-1252' });
      assert.ok(asked.length === 1 && asked[0].includes(lost), 'asked first, with the bytes and the file: ' + asked[0]);
      assert.ok(!W.sent['/bcf/3.0/projects/p-m/topics'] && wheel.seen.length === 0, 'nothing computed or sent');
      assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 2, 'still on its base');
      assert.equal(await fileOf(ds.id), file(corpus.cases['01-add-wall-each-side'].oursFile), 'the model unchanged');
      const held = panel.el.querySelector('[data-cde-merge="held"]');
      assert.ok(held && held.textContent.includes(t('cde.merge.held')) && held.textContent.includes(lost), 'told in Dela: ' + (held && held.textContent));
      const more = /** @type {any} */ (held.querySelector('[data-cde-merge-encodings]'));
      assert.ok(more && more.open, 'More options open after Choose encoding');
      const choice = /** @type {any} */ (more.querySelector('[data-cde-merge-encoding-choice="theirs"]'));
      assert.deepEqual(choice.options.map((o) => o.value), [''].concat(ifcMerge.ENCODINGS), 'the guess and the encodings the merge knows');
      // ISO 8859-2 defines 0x81 (a control character), so no byte is lost: the merge becomes the model and the proposal goes.
      choice.value = 'iso-8859-2'; choice.dispatchEvent(new Event('change'));
      more.querySelector('[data-cde-merge-again]').click();
      await waitFor(() => !panel.state.busy && W.sent['/bcf/3.0/projects/p-m/topics/t-m/snippet'], 30000, 'the proposal after merging again');
      assert.equal(asked.length, 1, 'not asked again');
      assert.equal(snippet().base.version_index, 3, 'proposed against the latest');
      const line = panel.el.querySelector('[data-cde-merge="clean"] [data-cde-merge-encoding="theirs"]');
      assert.ok(line && line.textContent.includes('iso-8859-2') && !line.textContent.includes(t('cde.merge.encoding.unsure')), 'read as named, no guess: ' + (line && line.textContent));
      assert.ok(!panel.el.querySelector('[data-cde-merge-encodings]'), 'no choice once the merge is the model');
      // Send anyway: the byte becomes a replacement character and the proposal goes.
      answer = 'send';
      await proposing('01-add-wall-each-side', { theirs: latest });
      await panel.propose({ title: 'Ändå', description: '' });
      assert.equal(asked.length, 2, 'asked again for another merge');
      assert.equal(snippet().base.version_index, 3, 'sent anyway');
      assert.ok(wheel.seen[0].model.includes('\\X2\\FFFD'), 'with the replacement character in the merged model');
    } finally { ctx.ui.dialog.open = open; }
    return 'ok';
  }, 90000);

  test('ifc merge in Dela: Skicka som version on a base that is no longer the latest merges first and builds on the latest; with conflicts nothing goes', async (assert) => {
    const cdeSend = D.require('ui/share/cde-send');
    const c = corpus.cases['22-id-floor'];
    assert.equal(await opencde.mergesUploads(connector), false, 'this server does not merge uploads itself');
    const ds = await proposing('22-id-floor', { floor: 500 });
    W.uploadSize = new TextEncoder().encode(file(c.expectedFile)).length; W.uploaded = null;
    cdeSend.setPopup(() => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(BASE + '/documents/1.0/upload-sessions/s1/instructions')}`), REDIRECT);
    // Python not running, as on most pages: the review keeps the corpus' person (with Python, started by an earlier test with
    // ?python=1, it would pseudonymise it), so that the file that goes is the merge itself.
    const state = bridge.state; bridge.state = 'idle';
    try {
      await panel.send({ asVersionOf: 'doc-m' });
      assert.equal(panel.state.error, '', 'no error');
      const started = JSON.parse(W.sent['/documents/1.0/upload-documents'].body);
      assert.equal(started.files[0].base_version_index, 3, 'the version builds on the latest');
      assert.equal(W.uploaded, file(c.expectedFile), 'and is the merged model');
      assert.equal(wheel.seen.length, 0, 'no proposal computed');
      assert.ok(panel.el.querySelector('[data-cde-merge="clean"]'), 'the merge told in Dela');
      assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 4, 'the dataset points at its new version');
      // Conflicts with the latest: shown, and no upload starts.
      await proposing('05-same-attribute-conflict');
      delete W.sent['/documents/1.0/upload-documents']; W.uploaded = null;
      await panel.send({ asVersionOf: 'doc-m' });
      assert.ok(!W.sent['/documents/1.0/upload-documents'] && W.uploaded === null, 'nothing went up');
      const box = panel.el.querySelector('[data-cde-merge="conflicts"]');
      assert.ok(box && box.getAttribute('data-cde-merge-conflicts') === '1', 'the conflict in Dela');
    } finally { cdeSend.setPopup(null); bridge.state = state; }
    return 'ok';
  }, 60000);

  test('ifc merge: cleanup', async () => {
    bridge.runIfcProposal = realProposal; bridge.runIfcApply = realApply;
    if (realRequest && http.request === spyRequest) http.request = realRequest;
    if (panel) { panel.destroy(); panel.el.remove(); }
    if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
