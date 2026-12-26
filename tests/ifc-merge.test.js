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
 * about first, and the file's encoding named under More options merges again without loss. After a merge the rooms both sides changed
 * around have their boundary surfaces worked out anew (data/merge-rooms, P-259), with the core itself when Python is at hand, and the
 * quantities of an element that both sides reshaped are measured on the merged form instead of being asked about (P-3108).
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
  /** A file of the corpus as the app writes it: the merge named in its header as the program that wrote it (P-6). */
  const expected = (key) => file(key).replace("'IfcMerge corpus','IfcMerge corpus 0.1'", `'${ifcMerge.writer()}','IfcMerge corpus 0.1'`);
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
    assert.equal(dec.decode(r.bytes), expected(c.expectedFile), 'the corpus\' expected.ifc');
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
    assert.equal(dec.decode(r.bytes), expected(c.expectedFile), 'the expected file, byte for byte');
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
    assert.equal(dec.decode(r.bytes), expected(c.expectedFile), 'the expected file');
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
      base: "'Wall 3'", ours: "'Wall 3 north'", theirs: "'Wall 3 south'", version_index: 3, kind: 'attribute', section: 'data', entity: 'IFCWALL', index: 2, ref: null, deletedBy: null, duplicateIfKept: null, chosen: null, elements: [{ id: 59, guid: '1MergeCorpusGuid000010', type: 'IFCWALL', name: 'Wall 3 north' }], elementsTotal: 1 }, 'an attribute by GlobalId and name');
    // A conflict in something an object uses names the object (P-166): a point of a wall's place, and a point many share.
    const c5 = corpus.cases['05-same-attribute-conflict'];
    const point = (from, x) => enc.encode(file(c5.baseFile).replace(new RegExp(`#${from}=IFCCARTESIANPOINT\\(\\(\\d+\\.`), `#${from}=IFCCARTESIANPOINT((${x}.`));
    const place = async (id) => ifcMerge.details((await ifcMerge.merge(bytes(c5.baseFile), point(id, 11), point(id, 12))).conflicts)[0];
    assert.deepEqual((await place(33)).elements.map((e) => e.name), ['Wall 1'], 'the wall whose axis it is');
    const shared = await place(11);
    assert.ok(shared.elementsTotal === 7 && shared.elements.length === 5, 'a shared point: ' + JSON.stringify(shared.elementsTotal));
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
    assert.equal(dec.decode(inBase.bytes), expected(corpus.cases['41-duplicate-globalid-in-base'].expectedFile), 'and merges to the corpus\' file');
    return 'ok';
  });

  test('ifc merge: a choice per conflict (F603 a) takes the losing side back to base and merges again; the rest stays a conflict', async (assert) => {
    const key = '1MergeCorpusGuid000010.Name';
    const mine = await run('05-same-attribute-conflict', { choices: { [key]: 'ours' } });
    assert.ok(mine.ok && mine.conflicts.length === 0, 'merged with mine kept: ' + JSON.stringify(mine.conflicts).slice(0, 200));
    const text = dec.decode(mine.bytes);
    assert.ok(text.includes("'Wall 3 north'") && !text.includes("'Wall 3 south'"), 'my name kept');
    assert.deepEqual(mine.chosen, [{ key, kind: 'attribute', chosen: 'ours' }], 'what was chosen');
    const latest = await run('05-same-attribute-conflict', { choices: { '*': 'theirs' } });
    assert.ok(latest.ok && dec.decode(latest.bytes).includes("'Wall 3 south'") && !dec.decode(latest.bytes).includes("'Wall 3 north'"), 'the latest taken for all');
    const none = await run('05-same-attribute-conflict', { choices: { 'other.Name': 'ours' } });
    assert.ok(!none.ok && none.conflicts.length === 1 && none.chosen.length === 0, 'a choice for another key leaves the conflict');
    // Deleted on my side, renamed on the other: keeping mine deletes it, taking the latest keeps it renamed with what it uses.
    const gone = await run('07-delete-vs-change', { choices: { '*': 'ours' } });
    assert.ok(gone.ok, 'my deletion kept: ' + JSON.stringify(gone.conflicts).slice(0, 300));
    assert.ok(!dec.decode(gone.bytes).includes('1MergeCorpusGuid000010'), 'the wall is gone');
    const kept = await run('07-delete-vs-change', { choices: { '*': 'theirs' } });
    assert.ok(kept.ok, 'the latest kept: ' + JSON.stringify(kept.conflicts).slice(0, 300));
    assert.ok(dec.decode(kept.bytes).includes("'Wall 3 renamed'"), 'the wall renamed, with its placement and form');
    assert.deepEqual(kept.chosen.map((x) => x.kind), ['delete-modify', 'reference-to-deleted', 'reference-to-deleted'], 'each conflict settled');
    // What a person can choose: not a whole file or a duplicated GlobalId.
    const kinds = (name) => run(name).then((r) => ifcMerge.details(r.conflicts).map((x) => ifcMerge.choosable(x)));
    assert.deepEqual(await kinds('07-delete-vs-change'), [true, true, true]);
    assert.deepEqual((await kinds('31-rewritten')).concat(await kinds('39-header-conflict'), await kinds('34-duplicate-globalid')), [false, true, false]);
    const rewritten = await run('31-rewritten', { choices: { '*': 'ours' }, align: false });
    assert.ok(!rewritten.ok && rewritten.chosen.length === 0, 'a whole file is not settled by a choice');
    return 'ok';
  });

  test('ifc merge: the file\'s own name in the header is never a conflict, and another header attribute goes by the choice (K47)', async (assert) => {
    const base = file(corpus.cases['39-header-conflict'].baseFile); const nameOf = (text) => /FILE_NAME\s*\(\s*('[^']*')/.exec(text)[1];
    const named = (name) => enc.encode(base.replace(/(FILE_NAME\s*\(\s*)'[^']*'/, `$1'${name}'`));
    const by = async (choices) => { const r = await ifcMerge.merge(enc.encode(base), named('min.ifc'), named('serverns.ifc'), choices ? { choices } : {}); assert.ok(r.ok, JSON.stringify(r.conflicts)); return [nameOf(dec.decode(r.bytes)), r.chosen.length]; };
    assert.deepEqual(await by(null), ["'serverns.ifc'", 0], 'the latest version\'s name, and nobody is asked');
    assert.deepEqual(await by({ '*': 'ours' }), ["'min.ifc'", 0], 'mine when I keep mine'); assert.deepEqual(await by({ 'FILE_NAME.name': 'ours' }), ["'min.ifc'", 0], 'as a server\'s own list names it');
    for (const [side, word] of [['ours', 'ReferenceView'], ['theirs', 'CoordinationView']]) {
      const r = await run('39-header-conflict', { choices: { 'FILE_DESCRIPTION.description': side } });
      assert.ok(r.ok && dec.decode(r.bytes).includes(word), side + ': ' + JSON.stringify(r.conflicts)); assert.deepEqual(r.chosen, [{ key: 'FILE_DESCRIPTION.description', kind: 'attribute', chosen: side }]);
    }
    return 'ok';
  });

  test('ifc merge: a merged file names the merge as the program that wrote it, the same each time, and two programs that wrote the sides are no conflict (P-6)', async (assert) => {
    const base = file(corpus.cases['39-header-conflict'].baseFile); const of = (text) => /FILE_NAME\s*\((.*)\);/.exec(text)[1];
    const by = (pre, system = 'IfcMerge corpus 0.1') => enc.encode(base.replace("'IfcMerge corpus','IfcMerge corpus 0.1'", `'${pre}','${system}'`));
    assert.ok(/^Dataspatium \d+\.\d+\.\d+ \(IFC Three-Way Merge \d+\.\d+\.\d+\)$/.test(ifcMerge.writer()), ifcMerge.writer());
    const want = of(base).replace("'IfcMerge corpus',", `'${ifcMerge.writer()}',`);
    for (const [mine, theirs] of [['Program A 1.0', 'Program B 2.0'], ['IfcMerge corpus', 'Program B 2.0'], ['Program A 1.0', 'IfcMerge corpus'], ['IfcMerge corpus', 'IfcMerge corpus'], [ifcMerge.writer(), 'Program B 2.0']]) {
      const r = await ifcMerge.merge(enc.encode(base), by(mine), by(theirs)); assert.ok(r.ok && !r.chosen.length, mine + ', ' + theirs + ': ' + JSON.stringify(r.conflicts));
      assert.equal(of(dec.decode(r.bytes)), want, mine + ', ' + theirs + ': the rest of FILE_NAME as it was');
      assert.equal(dec.decode((await ifcMerge.merge(enc.encode(base), by(mine), by(theirs))).bytes), dec.decode(r.bytes), 'the same again');
    }
    // The program the model comes from is another matter: two of them are still asked about.
    const two = await ifcMerge.merge(enc.encode(base), by('A', 'System A'), by('B', 'System B'));
    assert.deepEqual(ifcMerge.details(two.conflicts).map((x) => x.key), ['FILE_NAME.originating_system']);
    return 'ok';
  }, 60000);

  test('ifc merge: the choices are made also when my file is a new export with ids of its own, and give the very bytes they give without it', async (assert) => {
    const anew = (text) => text.replace(/#(\d+)/g, (_m, n) => '#' + (Number(n) + 7000));
    for (const name of ['05-same-attribute-conflict', '07-delete-vs-change', '42-replaced-with-same-globalid']) {
      const c = corpus.cases[name];
      const mine = () => enc.encode(anew(file(c.oursFile)));
      const open = await ifcMerge.merge(bytes(c.baseFile), mine(), bytes(c.theirsFile), {});
      assert.ok(!open.ok && open.aligned && open.aligned.side === 'ours' && !open.chosen.length, name + ': aligned, and the conflicts wait for the person');
      const plain = await run(name);
      assert.deepEqual(ifcMerge.details(open.conflicts).map((x) => x.key), ifcMerge.details(plain.conflicts).map((x) => x.key), name + ': the same conflicts by the same keys');
      for (const side of ['ours', 'theirs']) {
        const one = await run(name, { choices: { '*': side } });
        const r = await ifcMerge.merge(bytes(c.baseFile), mine(), bytes(c.theirsFile), { choices: { '*': side } });
        assert.ok(one.ok && r.ok && !!r.aligned, `${name}, ${side}: settled after the alignment: ${JSON.stringify(r.conflicts).slice(0, 200)}`);
        assert.equal(dec.decode(r.bytes), dec.decode(one.bytes), `${name}, ${side}: the same file as without the new export`);
        assert.deepEqual(r.chosen, one.chosen, `${name}, ${side}: the same choices`);
        const ids = new Set(Array.from(anew(file(c.oursFile)).matchAll(/^#(\d+)=/gm), (m) => Number(m[1])));
        assert.ok(r.renumbered.length > 0 && r.renumbered.every((p) => ids.has(p[0]) && p[0] !== p[1]), 'from the new export\'s own ids to the final ones');
      }
    }
    // One choice for one attribute, and none for the rest.
    const c = corpus.cases['05-same-attribute-conflict'];
    const r = await ifcMerge.merge(bytes(c.baseFile), enc.encode(anew(file(c.oursFile))), bytes(c.theirsFile), { choices: { 'other.Name': 'ours' } });
    assert.ok(!r.ok && r.conflicts.length === 1 && !r.chosen.length, 'a choice for something else leaves the conflict');
    return 'ok';
  });

  test('ifc merge: keeping a room the latest deleted brings back what it uses and what ties it in, and nothing points at a missing record (H3, gap 56)', async (assert) => {
    const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');", "FILE_NAME('h3.ifc','2026-12-21T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
    const tail = ['ENDSEC;', 'END-ISO-10303-21;', ''];
    const base = {
      1: "IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,$,$)",
      2: "IFCBUILDINGSTOREY('2YvctVUKr0kugbFTf53O9L',$,'S1',$,$,$,$,$,.ELEMENT.,0.)",
      3: 'IFCCARTESIANPOINT((0.,0.,0.))',
      4: 'IFCAXIS2PLACEMENT3D(#3,$,$)',
      5: 'IFCLOCALPLACEMENT($,#4)',
      10: "IFCSPACE('1u7soQgxD4OvYKl5JV1FTs',$,'102',$,$,#5,$,'DINING ROOM',.ELEMENT.,.INTERNAL.,$)",
      11: "IFCSPACE('1u7soQgxD4OvYKl5JV1FTt',$,'103',$,$,$,$,'KITCHEN',.ELEMENT.,.INTERNAL.,$)",
      12: "IFCRELAGGREGATES('3YvctVUKr0kugbFTf53O9L',$,$,$,#2,(#10,#11))",
      20: "IFCPROPERTYSINGLEVALUE('FloorCovering',$,IFCLABEL('LVT-1'),$)",
      21: "IFCPROPERTYSET('4YvctVUKr0kugbFTf53O9L',$,'Pset_SpaceCoveringRequirements',$,(#20))",
      22: "IFCRELDEFINESBYPROPERTIES('5YvctVUKr0kugbFTf53O9L',$,$,$,(#10),#21)",
    };
    const file = (recs) => enc.encode(head.concat(Object.keys(recs).map((k) => '#' + k + '=' + recs[k] + ';'), tail).join('\n'));
    // The latest deleted the dining room with its placement and its property set, and took it out of the storey.
    const theirs = Object.assign({}, base, { 12: "IFCRELAGGREGATES('3YvctVUKr0kugbFTf53O9L',$,$,$,#2,(#11))" });
    for (const id of [3, 4, 5, 10, 20, 21, 22]) delete theirs[id];
    // Mine changed its floor covering and its description.
    const ours = Object.assign({}, base, { 10: "IFCSPACE('1u7soQgxD4OvYKl5JV1FTs',$,'102','Kept',$,#5,$,'DINING ROOM',.ELEMENT.,.INTERNAL.,$)", 20: "IFCPROPERTYSINGLEVALUE('FloorCovering',$,IFCLABEL('CARPET - 1'),$)" });
    const plain = await ifcMerge.merge(file(base), file(ours), file(theirs));
    assert.ok(!plain.ok && plain.conflicts.length >= 2, 'the room and its value collide: ' + JSON.stringify(plain.conflicts.map((c) => c.kind)));
    const mine = await ifcMerge.merge(file(base), file(ours), file(theirs), { choices: { '*': 'ours' } });
    assert.ok(mine.ok, 'merged with mine kept: ' + JSON.stringify(mine.conflicts).slice(0, 300));
    const text = dec.decode(mine.bytes);
    const recs = new Map(Array.from(text.matchAll(/^#(\d+)\s*=\s*(.*);\s*$/gm), (m) => [Number(m[1]), m[2]]));
    for (const id of [3, 4, 5, 10, 20, 21, 22]) assert.ok(recs.has(id), '#' + id + ' back: ' + text.slice(0, 900));
    assert.ok(/CARPET - 1/.test(recs.get(20)) && /'Kept'/.test(recs.get(10)), 'with my changes');
    assert.ok(/\(#11,#10\)/.test(recs.get(12)), 'the room in the storey again: ' + recs.get(12));
    const missing = [];
    for (const [id, rec] of recs) for (const m of rec.replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g)) if (!recs.has(Number(m[1]))) missing.push('#' + id + ' -> #' + m[1]);
    assert.deepEqual(missing, [], 'nothing points at a missing record');
    // Taking the latest deletes the room and all that was its.
    const latest = await ifcMerge.merge(file(base), file(ours), file(theirs), { choices: { '*': 'theirs' } });
    assert.ok(latest.ok && !dec.decode(latest.bytes).includes('DINING ROOM') && !dec.decode(latest.bytes).includes('CARPET'), 'the room gone: ' + JSON.stringify(latest.conflicts).slice(0, 300));
    return 'ok';
  });

  test('ifc merge: a property set or a storey that both sides give the same object is a conflict, settled by keeping one side (H4, gap 58)', async (assert) => {
    const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');", "FILE_NAME('h4.ifc','2026-12-21T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
    const tail = ['ENDSEC;', 'END-ISO-10303-21;', ''];
    const base = {
      1: "IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,$,$)",
      2: "IFCBUILDINGSTOREY('2YvctVUKr0kugbFTf53O9L',$,'S1',$,$,$,$,$,.ELEMENT.,0.)",
      3: "IFCBUILDINGSTOREY('2YvctVUKr0kugbFTf53O9M',$,'S2',$,$,$,$,$,.ELEMENT.,3.)",
      4: "IFCBUILDINGSTOREY('2YvctVUKr0kugbFTf53O9N',$,'S3',$,$,$,$,$,.ELEMENT.,6.)",
      10: "IFCWALL('1u7soQgxD4OvYKl5JV1FTs',$,'W1',$,$,$,$,$,.STANDARD.)",
      11: "IFCWALL('1u7soQgxD4OvYKl5JV1FTt',$,'W2',$,$,$,$,$,.STANDARD.)",
      12: "IFCRELCONTAINEDINSPATIALSTRUCTURE('3YvctVUKr0kugbFTf53O9L',$,$,$,(#10,#11),#2)",
      13: "IFCRELCONTAINEDINSPATIALSTRUCTURE('3YvctVUKr0kugbFTf53O9M',$,$,$,(#11),#3)",
      14: "IFCRELCONTAINEDINSPATIALSTRUCTURE('3YvctVUKr0kugbFTf53O9N',$,$,$,(#11),#4)",
    };
    const file = (recs) => enc.encode(head.concat(Object.keys(recs).map((k) => '#' + k + '=' + recs[k] + ';'), tail).join('\n'));
    const status = (n, guid, value) => ({
      [n]: `IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$)`,
      [n + 1]: `IFCPROPERTYSET('${guid}A',$,'Pset_WallCommon',$,(#${n}))`,
      [n + 2]: `IFCRELDEFINESBYPROPERTIES('${guid}B',$,$,$,(#10),#${n + 1})`,
    });
    // Both give the wall W1 a Pset_WallCommon of their own (A: Status NEW, B: EXISTING) and move it, A to S2, B to S3; B also gives
    // W2 a set of another name, which is no conflict.
    const ours = Object.assign({}, base, status(20, '4YvctVUKr0kugbFTf53O9', 'NEW'), {
      12: "IFCRELCONTAINEDINSPATIALSTRUCTURE('3YvctVUKr0kugbFTf53O9L',$,$,$,(#11),#2)", 13: "IFCRELCONTAINEDINSPATIALSTRUCTURE('3YvctVUKr0kugbFTf53O9M',$,$,$,(#11,#10),#3)" });
    const theirs = Object.assign({}, base, status(20, '5YvctVUKr0kugbFTf53O9', 'EXISTING'), {
      12: "IFCRELCONTAINEDINSPATIALSTRUCTURE('3YvctVUKr0kugbFTf53O9L',$,$,$,(#11),#2)", 14: "IFCRELCONTAINEDINSPATIALSTRUCTURE('3YvctVUKr0kugbFTf53O9N',$,$,$,(#11,#10),#4)",
      30: "IFCPROPERTYSINGLEVALUE('Note',$,IFCLABEL('x'),$)", 31: "IFCPROPERTYSET('6YvctVUKr0kugbFTf53O9A',$,'Pset_Own',$,(#30))", 32: "IFCRELDEFINESBYPROPERTIES('6YvctVUKr0kugbFTf53O9B',$,$,$,(#11),#31)" });
    const plain = await ifcMerge.merge(file(base), file(ours), file(theirs));
    assert.ok(!plain.ok && !plain.bytes, 'not merged: the text merge alone would tie the wall twice');
    const rows = ifcMerge.details(plain.conflicts);
    assert.deepEqual(rows.map((x) => [x.kind, x.key, x.step_id, x.ours, x.theirs]), [
      ['same-tie', '1u7soQgxD4OvYKl5JV1FTs/IfcRelContainedInSpatialStructure', 10, "IFCBUILDINGSTOREY 'S2' #3", "IFCBUILDINGSTOREY 'S3' #4"],
      ['same-tie', '1u7soQgxD4OvYKl5JV1FTs/Pset_WallCommon', 10, 'Pset_WallCommon: Status = NEW', 'Pset_WallCommon: Status = EXISTING'],
    ], 'one row per tie, with each side\'s storey and set');
    assert.ok(rows.every((x) => ifcMerge.choosable(x)), 'each can be settled by keeping one side');
    const recsOf = (bytes) => new Map(Array.from(dec.decode(bytes).matchAll(/^#(\d+)\s*=\s*(.*);\s*$/gm), (m) => [Number(m[1]), m[2]]));
    const missing = (recs) => { const out = []; for (const [id, rec] of recs) for (const m of rec.replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g)) if (!recs.has(Number(m[1]))) out.push('#' + id + ' -> #' + m[1]); return out; };
    for (const [side, keep, lose, storey] of [['ours', 'NEW', 'EXISTING', '#3'], ['theirs', 'EXISTING', 'NEW', '#4']]) {
      const m = await ifcMerge.merge(file(base), file(ours), file(theirs), { choices: { '*': side } });
      assert.ok(m.ok, side + ' kept: ' + JSON.stringify(m.conflicts).slice(0, 300));
      const recs = recsOf(m.bytes); const all = Array.from(recs.values());
      assert.equal(all.filter((r) => /^IFCPROPERTYSET\(.*'Pset_WallCommon'/.test(r)).length, 1, side + ': one Pset_WallCommon');
      assert.ok(all.some((r) => r.includes(`'${keep}'`)) && !all.some((r) => r.includes(`'${lose}'`)), side + ': ' + keep + ' kept, the other set gone with its property');
      const holds = all.filter((r) => /^IFCRELCONTAINEDINSPATIALSTRUCTURE\(/.test(r) && /[(,]#10[,)]/.test(r));
      assert.ok(holds.length === 1 && holds[0].endsWith(storey + ')'), side + ': the wall in one storey, ' + storey + ': ' + holds.join(' | '));
      assert.ok(all.some((r) => r.includes("'Pset_Own'")), side + ': the other set on W2 kept');
      assert.deepEqual(missing(recs), [], side + ': nothing points at a missing record');
      assert.deepEqual(m.chosen.map((c) => [c.kind, c.chosen]), [['same-tie', side], ['same-tie', side]], side + ': the choices said');
    }
    // A set each of its own name on the same wall is no conflict.
    const other = Object.assign({}, base, { 30: "IFCPROPERTYSINGLEVALUE('Note',$,IFCLABEL('x'),$)", 31: "IFCPROPERTYSET('6YvctVUKr0kugbFTf53O9A',$,'Pset_Own',$,(#30))", 32: "IFCRELDEFINESBYPROPERTIES('6YvctVUKr0kugbFTf53O9B',$,$,$,(#10),#31)" });
    const clean = await ifcMerge.merge(file(base), file(Object.assign({}, base, status(20, '4YvctVUKr0kugbFTf53O9', 'NEW'))), file(other));
    assert.ok(clean.ok && clean.bytes, 'sets of different names merge: ' + JSON.stringify(clean.conflicts).slice(0, 300));
    return 'ok';
  });

  test('ifc merge: an element written anew on one side and changed on the other is one element when the change is kept, under the key of the app and of the server', async (assert) => {
    const c = corpus.cases['42-replaced-with-same-globalid']; const G = '1MergeCorpusGuid000009';
    const three = () => [enc.encode(file(c.baseFile)), enc.encode(file(c.oursFile)), enc.encode(file(c.theirsFile))];
    for (const key of [G, '#49', '*']) {
      const [base, ours, theirs] = three();
      const r = await ifcMerge.merge(base, ours, theirs, { choices: { [key]: 'ours' } });
      assert.ok(r.ok, key + ': ' + JSON.stringify(r.conflicts).slice(0, 300));
      const text = dec.decode(r.bytes);
      assert.equal(text.split(G).length, 2, key + ': the GlobalId once');
      assert.ok(/^#49=IFCWALL/m.test(text) && !/#77\b/.test(text), key + ': the record that was changed, and nothing points at the other');
      assert.deepEqual(r.chosen.map((x) => [x.key, x.kind, x.chosen]), [[G, 'delete-modify', 'ours']]);
      const other = await ifcMerge.merge(base, ours, theirs, { choices: { [key]: 'theirs' } });
      const kept = dec.decode(other.bytes);
      assert.ok(kept.split(G).length === 2 && /^#77=IFCWALL/m.test(kept) && !/#49\b/.test(kept), key + ': the new one when that is chosen');
    }
    return 'ok';
  });

  test('ifc merge: an owner history is decided by itself and listed, and each file is read in its own encoding', async (assert) => {
    const c = corpus.cases['19-owner-history-conflict'];
    const r = await run('19-owner-history-conflict');
    assert.ok(r.ok, 'merged');
    assert.equal(dec.decode(r.bytes), expected(c.expectedFile));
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
    assert.equal(dec.decode(m.bytes), expected('base').replace("'Wall 1'", "'V\\X2\\00E4\\X0\\gg 1'").replace("'Wall 2'", "'Wall \\X2\\00E4\\X0\\'"), 'both changes, the raw characters as \\X2\\ codes');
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
  async function modelOf(oursKey, cde, texts = /** @type {string[]|null} */ (null)) {
    const ds = await importer.run(new File([texts ? texts[0] : file('base')], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Sammanfogning ' + oursKey);
    created.push(ds.id);
    if (cde) { const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: Object.assign({ fetchedAt: new Date().toISOString() }, cde) }) }); }
    if (!table) { table = await datasets.create({ name: 'Namn', columns: [{ name: 'guid', type: 'text' }, { name: 'namn', type: 'text' }], rows: [['1MergeCorpusGuid000008', 'Wall 1']] }); created.push(table.id); }
    await wait(5);
    bridge.runIfcApply = async () => ({ bytes: texts ? enc.encode(texts[1]) : bytes(oursKey), info: { changed: 1, rows: 1, file: 'model.ifc' }, log: [] });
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
    assert.equal(await fileOf(ds.id), expected(c.expectedFile), 'the merged file is the model');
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
  const W = { latest: 3, files: /** @type {Record<number, string|Uint8Array|null>} */ ({}), maxStep: null, hits: [], sent: {}, asked: /** @type {any} */ (null), refused: /** @type {any} */ (null) };
  D.net.virtual('tests/ifc-merge-cde/', async (url) => {
    const rest = url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname;
    const path = rest.split('?')[0];
    W.hits.push(path);
    // Skicka som version through the Documents API's upload flow: the file's bytes are kept, and the next version is answered.
    if (path === '/documents/1.0/upload-documents') return json({ upload_ui_url: BASE + '/upload-ui', expires_in: 600, max_size_in_bytes: 0 });
    if (path === '/documents/1.0/upload-sessions/s1/instructions') return json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: BASE + '/upload-part', http_method: 'PUT', content_range_start: 0, content_range_end: W.uploadSize - 1 }], upload_completion: { url: BASE + '/documents/1.0/upload-sessions/s1/complete', http_method: 'POST' } }] });
    if (path === '/upload-part') { const body = W.sent['/upload-part'].raw; const raw = body && typeof body.arrayBuffer === 'function' ? await body.arrayBuffer() : body; W.uploaded = dec.decode(new Uint8Array(raw)); return { kind: 'text', data: '' }; }
    if (path === '/documents/1.0/upload-sessions/s1/complete' && W.refused) { const said = W.refused; W.refused = null; return json(typeof said === 'object' ? said : { code: 'version_conflict', message: said, conflicts: ['*'], conflict_details: [], merge: { base_version_index: 2, latest_version_index: 3 } }, 412); }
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
    const c = options.files ? { oursFile: '' } : corpus.cases[name];
    if (!connector) {
      realRequest = http.request; http.request = spyRequest;
      connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dm-test-ifc-merge', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      bridge.runIfcProposal = async (base, own) => { wheel.seen.push({ base: dec.decode(base), model: dec.decode(own) }); return { changes: [CHANGE], truncated: false, instances: 1, unexpressed: { created: 0, deleted: 0, relations: 0, geometry: 0 } }; };
    }
    const ds = await modelOf(c.oursFile, { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-m', projectName: 'Sammanfogning', kind: 'document', documentId: 'doc-m', versionIndex: 2, reference: BASE + '/elsewhere' }, options.files);
    if (options.floor) await model.raiseMaxId(ds.id, options.floor);
    W.files = options.files ? { 2: options.files[0], 3: options.files[2] } : { 2: file(c.baseFile), 3: options.missing ? null : options.theirs || file(c.theirsFile) };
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
    assert.equal(wheel.seen[0].model, expected(c.expectedFile), 'with the merged model, renumbered above the model\'s maxId');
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
    // The wall by its name, not the merge's key, which stands in the row's tip (P-827).
    const named = (name, attribute) => { const words = D.require('ui/thing-words'); return `${words.wordsOf({ cls: 'IFCWALL', name })}, ${words.attributeWord(attribute)}:`; };
    const expect = {
      '05-same-attribute-conflict': [['attribute', [named('Wall 3 north', 'Name'), 'Wall 3 north (', 'Wall 3 south (']]],
      '07-delete-vs-change': [['delete-modify', [t('cde.merge.deleted.self', { who: t('cde.merge.side.ours') }), t('cde.merge.op.delete')]],
        ['reference-to-deleted', [named('Wall 3', 'ObjectPlacement'), t('cde.merge.deleted', { ref: '52', who: t('cde.merge.side.ours') }), t('cde.merge.op.keep')]],
        ['reference-to-deleted', [named('Wall 3', 'Representation'), '#58']]],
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
        if (kind !== 'file' && kind !== 'duplicate-globalid') assert.ok(!lines[i].textContent.includes('1MergeCorpusGuid000010') && /** @type {any} */ (lines[i].matches('[data-tip]') ? lines[i] : lines[i].querySelector('[data-tip]')).getAttribute('data-tip'), 'the key in the tip: ' + lines[i].textContent);
        assert.ok(!/\)\s[A-ZÅÄÖ]/.test(lines[i].textContent) || kind === 'duplicate-globalid', 'a full stop before the next sentence: ' + lines[i].textContent);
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
    assert.ok(list && list.getAttribute('data-cde-merge-resolved') === '1' && list.querySelector('[data-tip="1MergeCorpusGuid000009.OwnerHistory"]') && !list.textContent.includes('1MergeCorpusGuid') && list.textContent.includes(t('cde.merge.resolved.row', { key: D.require('ui/thing-words').wordsOf({ cls: 'IFCWALL', name: 'Wall 2 (ours)' }), chosen: t('cde.merge.side.theirs', { latest: '3' }) })), 'the owner history from the latest version: ' + (list && list.textContent));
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
      // The merge is the model now, and the encoding can still be changed: it is taken back, made again and proposed anew (P-523).
      const mergedAs = await fileOf(ds.id);
      const later = /** @type {any} */ (panel.el.querySelector('[data-cde-merge="clean"] [data-cde-merge-encodings]'));
      assert.ok(later && later.textContent.includes(t('cde.merge.encoding.hint.done')), 'the choice stays under More options');
      const other = /** @type {any} */ (later.querySelector('[data-cde-merge-encoding-choice="theirs"]'));
      assert.equal(other.value, 'iso-8859-2', 'with the encoding named before');
      delete W.sent['/bcf/3.0/projects/p-m/topics/t-m/snippet'];
      other.value = 'windows-1251'; other.dispatchEvent(new Event('change'));
      later.querySelector('[data-cde-merge-again]').click();
      await waitFor(() => !panel.state.busy && W.sent['/bcf/3.0/projects/p-m/topics/t-m/snippet'], 30000, 'the proposal after another encoding');
      const now = await fileOf(ds.id);
      assert.ok(now !== mergedAs && now.includes('\\X2\\0434') && !now.includes('\\X2\\00E4'), 'the text read as Windows-1251 in the model, once');
      assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 3, 'on the latest again');
      const recipes = D.require('data/recipes');
      await recipes.undo(ds.id);
      assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 2, 'an ordinary undo of the merge moves the model back to its base as well');
      assert.equal(await fileOf(ds.id), file(corpus.cases['01-add-wall-each-side'].oursFile), 'with the file from before it');
      await recipes.redo(ds.id);
      assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 3, 'and a redo forward again');
      await assert.throws(() => ifcMerge.takeBack(ds.id, {}), new RegExp(t('ifcmerge.err.changed').slice(0, 30)));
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
    W.uploadSize = new TextEncoder().encode(expected(c.expectedFile)).length; W.uploaded = null;
    cdeSend.setPopup(() => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(BASE + '/documents/1.0/upload-sessions/s1/instructions')}`), REDIRECT);
    // Python not running, as on most pages: the review keeps the corpus' person (with Python, started by an earlier test with
    // ?python=1, it would pseudonymise it), so that the file that goes is the merge itself.
    const state = bridge.state; bridge.state = 'idle';
    try {
      await panel.send({ asVersionOf: 'doc-m' });
      assert.equal(panel.state.error, '', 'no error');
      const started = JSON.parse(W.sent['/documents/1.0/upload-documents'].body);
      assert.equal(started.files[0].base_version_index, 3, 'the version builds on the latest');
      assert.equal(W.uploaded, expected(c.expectedFile), 'and is the merged model');
      assert.equal(wheel.seen.length, 0, 'no proposal computed');
      const told1 = panel.el.querySelector('[data-cde-merge="clean"]');
      assert.ok(told1 && told1.textContent.includes(t('cde.merge.done.version', { latest: '3', base: '2' })), 'the merge told in Dela, for a version: ' + (told1 && told1.textContent));
      assert.equal((await datasets.get(ds.id)).source.cde.versionIndex, 4, 'the dataset points at its new version');
      // Conflicts with the latest: shown, and no upload starts.
      await proposing('05-same-attribute-conflict');
      delete W.sent['/documents/1.0/upload-documents']; W.uploaded = null;
      await panel.send({ asVersionOf: 'doc-m' });
      assert.ok(!W.sent['/documents/1.0/upload-documents'] && W.uploaded === null, 'nothing went up');
      const box = panel.el.querySelector('[data-cde-merge="conflicts"]');
      assert.ok(box && box.getAttribute('data-cde-merge-conflicts') === '1', 'the conflict in Dela');
      // A choice per conflict (F603 a): the latest's name taken, merged again here, and the version goes on the latest.
      const k = '1MergeCorpusGuid000010.Name';
      const c5 = corpus.cases['05-same-attribute-conflict'];
      const pick = (root, side) => { const p = /** @type {any} */ (root.querySelector(`[data-cde-merge-pick="${k}"]`)); p.value = side; p.dispatchEvent(new Event('change', { bubbles: true })); };
      const chosenAs = async (side) => dec.decode((await ifcMerge.merge(bytes(c5.baseFile), bytes(c5.oursFile), bytes(c5.theirsFile), { choices: { [k]: side } })).bytes);
      assert.ok(box.querySelector('[data-cde-merge-choices="1"]'), 'a choice for the conflict');
      box.querySelector('[data-cde-merge-apply]').click();
      assert.ok(!W.sent['/documents/1.0/upload-documents'], 'nothing chosen: nothing goes');
      let want = await chosenAs('theirs');
      W.uploadSize = enc.encode(want).length;
      pick(box, 'theirs');
      box.querySelector('[data-cde-merge-apply]').click();
      await waitFor(() => W.uploaded !== null, 20000, 'the version with my choice');
      assert.equal(W.uploaded, want, 'the latest\'s name in the version: ' + String(W.uploaded).slice(0, 80));
      assert.equal(JSON.parse(W.sent['/documents/1.0/upload-documents'].body).files[0].base_version_index, 3, 'on the latest');
      const told = await waitFor(() => panel.el.querySelector('[data-cde-merge="clean"] [data-cde-merge-chosen]'), 5000, 'told');
      assert.equal(told.textContent, t('cde.merge.chosen', { n: 1 }), 'one conflict settled by my choice');
      // One's own change was given up: the model as it was is a version, and Dela says so (P-166).
      const saved = t('work.saved', { version: '3' });
      const kept = (await datasets.listVersions(current.id)).filter((v) => v.label === saved);
      assert.equal(kept.length, 1, 'the model saved before the choice');
      const line = panel.el.querySelector('[data-cde-merge="clean"] [data-cde-merge-saved]');
      assert.equal(line && line.textContent, t('work.join.saved', { name: saved }));
      // The merge cannot run: nothing goes before the person has said so, and then on the version it builds on, for the server to judge.
      const open = ctx.ui.dialog.open; const asked = []; let reply = /** @type {any} */ (false);
      ctx.ui.dialog.open = async (o) => { if (!(o.body && o.body.matches && o.body.matches('[data-version-guard]'))) return open(o); asked.push(o.body.getAttribute('data-version-guard')); return reply; };
      try {
        const own = file(corpus.cases['01-add-wall-each-side'].oursFile);
        for (const go of [false, true]) {
          reply = go ? 'send' : false;
          await proposing('01-add-wall-each-side', { missing: true });
          delete W.sent['/documents/1.0/upload-documents']; W.uploaded = null; W.uploadSize = enc.encode(own).length;
          await panel.send({ asVersionOf: 'doc-m' });
          const said = panel.el.querySelector('[data-cde-merge="failed"]');
          assert.ok(said && said.textContent.includes(t(go ? 'cde.guard.sent' : 'cde.guard.stopped', { base: '2' })), 'told what was done: ' + (said && said.textContent));
          assert.equal(W.uploaded, go ? own : null, go ? 'sent as it is' : 'nothing went up');
          if (go) assert.equal(JSON.parse(W.sent['/documents/1.0/upload-documents'].body).files[0].base_version_index, 2, 'on the version it builds on');
        }
        assert.deepEqual(asked, ['choice', 'choice'], 'this server looks at the base, so there is a choice');
      } finally { ctx.ui.dialog.open = open; }
      // The server's 412 with the same conflict: the choice in its report merges here and sends.
      await proposing('05-same-attribute-conflict');
      delete W.sent['/documents/1.0/upload-documents']; W.uploaded = null;
      want = await chosenAs('ours');
      W.uploadSize = enc.encode(want).length;
      // References in a conflict row as #n, as in the file, and the record's class where the details give it (R7, FU-3681).
      panel.state.conflict = { keys: ['#5290.ConnectionGeometry'], details: [{ key: '#5290.ConnectionGeometry', guid: null, path: null, step_id: 5290, attribute: 'ConnectionGeometry', op: 'set', entity: 'IfcRelSpaceBoundary1stLevel',
        base: { step_id: 3928 }, ours: { step_id: 6069 }, theirs: [{ step_id: 5945 }, { step_id: 5946 }], version_index: 3 }], merge: { latestVersionIndex: 3 }, commit: null, expiresAt: null, gone: false, documentId: 'doc-m' };
      panel.render();
      const refs = (await waitFor(() => panel.el.querySelector('[data-cde-conflicts]'), 5000, 'the references\' report')).textContent;
      assert.ok(refs.includes(t('cde.send.conflict.row', { key: 'IFCRELSPACEBOUNDARY1STLEVEL #5290, ConnectionGeometry', op: t('cde.merge.op.set'), base: '#3928', ours: '#6069', theirs: '(#5945, #5946)' })) && !refs.includes('step_id'), 'references as #n: ' + refs.slice(0, 300));
      panel.state.conflict = { keys: [k], details: [{ key: k, guid: '1MergeCorpusGuid000010', path: '', step_id: 59, attribute: 'Name', op: 'set', base: "'Wall 3'", ours: "'Wall 3 north'", theirs: "'Wall 3 south'", version_index: 3 },
        // A record deleted on the latest's side and a value with STEP's escapes, in words (FU-3679).
        { key: '#585', guid: null, path: null, step_id: 585, attribute: null, op: 'set', base: "IFCDOOR('3fjmDBN1M9TuwIOx8hbAkJ',#5,'Testy B','Provd\\X2\\00F6\\X0\\rr',$)", ours: "IFCDOOR('3fjmDBN1M9TuwIOx8hbAkJ',#6,'Testy B','Provd\\X2\\00F6\\X0\\rr',$)", theirs: null, version_index: 3 },
        { key: '#585.Description', guid: null, path: null, step_id: 585, attribute: 'Description', op: 'set', base: "'Provd\\X2\\00F6\\X0\\rr'", ours: "'Ny'", theirs: "'Gammal'", version_index: 3 }],
        merge: { latestVersionIndex: 3 }, commit: null, expiresAt: null, gone: false, documentId: 'doc-m' };
      panel.render();
      const report = await waitFor(() => panel.el.querySelector('[data-cde-conflicts] [data-cde-merge-choices]'), 5000, 'the choice in the 412 report');
      assert.ok(panel.el.querySelector('[data-cde-conflicts]').textContent.includes(t('cde.send.conflict.hint.choose', { latest: '3' })), 'the hint points at the choice');
      const thing = (cls, name) => D.require('ui/thing-words').wordsOf({ cls, name });
      const words = panel.el.querySelector('[data-cde-conflicts]').textContent;
      assert.ok(words.includes('IFCDOOR Testy B') && words.includes(t('cde.send.conflict.row', { key: thing('IfcDoor', 'Testy B'), op: t('cde.merge.op.set'), base: 'IFCDOOR Testy B', ours: 'IFCDOOR Testy B', theirs: t('cde.send.conflict.deleted') })), 'a deleted record by its class and name: ' + words.slice(0, 400));
      assert.ok(words.includes('Provdörr') && !words.includes('X2'), 'STEP\'s escapes as characters');
      const rowOf = (key) => Array.from(panel.el.querySelectorAll('[data-cde-conflict-row] [data-tip]')).find((x) => x.getAttribute('data-tip') === key);
      assert.ok(rowOf('#585.Description').textContent.startsWith(thing('IfcDoor', 'Testy B') + ', ' + t('record.attr.Description') + ': '), 'the thing and the attribute\'s word, the key in the tip: ' + rowOf('#585.Description').textContent);
      // The record's class and name from the model here, where the server's details give no class (R7, FU-3684).
      const labelled = await waitFor(() => { const row = rowOf(k); return row && /^Wall 3/.test(row.textContent) && row.textContent.includes(', ' + t('record.attr.Name') + ': '); }, 5000, 'the class from the model here');
      assert.ok(labelled, panel.el.querySelector('[data-cde-conflicts]').textContent.slice(0, 300));
      pick(report.closest('[data-cde-conflicts]'), 'ours');
      report.querySelector('[data-cde-merge-apply]').click();
      await waitFor(() => W.uploaded !== null, 20000, 'the version after the 412');
      assert.equal(W.uploaded, want, 'my name kept, merged on the latest');
      assert.equal(panel.state.conflict, null, 'the report gone');
      // The key as a real server gives it: the STEP id, also for an instance with a GlobalId (P-174). The choice is the same, for the
      // version it was made on, and a later one on the server shows the conflict anew.
      const serverRow = (latest, o) => ({ keys: ['#59.Name'], details: [Object.assign({ key: '#59.Name', guid: '1MergeCorpusGuid000010', path: null, step_id: 59, attribute: 'Name', op: 'set', base: 'Wall 3', ours: 'Wall 3 north', theirs: 'Wall 3 south', version_index: latest }, o)],
        merge: { latestVersionIndex: latest }, commit: null, expiresAt: null, gone: false, documentId: 'doc-m' });
      const choose = async (side) => {
        const el = await waitFor(() => panel.el.querySelector('[data-cde-conflicts] [data-cde-merge-pick="#59.Name"]'), 5000, 'the server\'s row');
        /** @type {any} */ (el).value = side; el.dispatchEvent(new Event('change', { bubbles: true }));
        panel.el.querySelector('[data-cde-conflicts] [data-cde-merge-apply]').click();
      };
      for (const side of ['theirs', 'ours']) {
        await proposing('05-same-attribute-conflict');
        delete W.sent['/documents/1.0/upload-documents']; W.uploaded = null;
        want = await chosenAs(side); W.uploadSize = enc.encode(want).length;
        panel.state.conflict = serverRow(3); panel.render();
        await choose(side);
        await waitFor(() => W.uploaded !== null, 20000, 'the version after the server\'s own key, ' + side);
        assert.equal(W.uploaded, want, side + ' by the STEP id');
      }
      await proposing('05-same-attribute-conflict');
      delete W.sent['/documents/1.0/upload-documents']; W.uploaded = null;
      panel.state.conflict = serverRow(2, { op: 'delete', attribute: null, duplicate_if_kept: [{ step_id: 77, side: 'theirs', guid: '1MergeCorpusGuid000010' }] }); panel.render();
      const twin = (await waitFor(() => panel.el.querySelector('[data-cde-conflicts]'), 5000, 'the row with a twin')).textContent;
      assert.ok(twin.includes(t('cde.merge.duplicate.kept', { guid: '1MergeCorpusGuid000010', ids: '#77', who: t('cde.merge.side.theirs', { latest: '2' }) })), 'what would share the GlobalId: ' + twin.slice(0, 400));
      await choose('ours');
      await waitFor(() => panel.el.querySelector('[data-cde-merge="conflicts"]'), 20000, 'version 3 came after the choice');
      assert.equal(W.uploaded, null, 'the choice was made for version 2: shown anew, and nothing went');
      // A record that only stands referenced, which the server's details have named by the element referring to it (gap 54):
      // the record here names it, and a side given as the bare reference shows that record.
      panel.state.conflict = { keys: ['#59'], details: [{ key: '#59', guid: null, path: null, step_id: 59, entity: 'IfcSpace', attribute: null, op: 'delete', base: '#59', ours: '#59', theirs: null, version_index: 3 }],
        merge: { latestVersionIndex: 3 }, commit: null, expiresAt: null, gone: false, documentId: 'doc-m' };
      panel.render();
      const named = await waitFor(() => { const el = panel.el.querySelector('[data-cde-conflicts]'); return el && /IFCWALL/.test(el.textContent) ? el.textContent : null; }, 5000, 'the record\'s own class');
      assert.ok(!named.includes('IFCSPACE') && !/\s#59,/.test(named) && /IFCWALL/.test(named), 'not the referring class, nor the bare reference: ' + named.slice(0, 300));
      // A property by its name and value, which has no GlobalId to name it by.
      panel.state.conflict = { keys: ['#538082'], details: [{ key: '#538082', guid: null, path: null, step_id: 538082, entity: 'IfcPropertySingleValue', attribute: null, op: 'delete', base: "IFCPROPERTYSINGLEVALUE('FloorCovering',$,IFCLABEL('LVT-1'),$)", ours: "IFCPROPERTYSINGLEVALUE('FloorCovering',$,IFCLABEL('CARPET - 1'),$)", theirs: null, version_index: 6 }],
        merge: { latestVersionIndex: 6 }, commit: null, expiresAt: null, gone: false, documentId: 'doc-m' };
      panel.render();
      const valued = (await waitFor(() => panel.el.querySelector('[data-cde-conflicts]'), 5000, 'the property row')).textContent;
      assert.ok(valued.includes('IFCPROPERTYSINGLEVALUE FloorCovering = LVT-1') && valued.includes('IFCPROPERTYSINGLEVALUE FloorCovering = CARPET - 1'), 'name and value: ' + valued.slice(0, 300));
      // A merge that ties an object twice (op "tie", SA-439): each side's set by its name and values, a storey by its class and name.
      panel.state.conflict = { keys: ['1Xezbq735AdBO_4DerG66G/Status', '1Xezbq735AdBO_4DerG66G/IfcRelContainedInSpatialStructure'], details: [
        { key: '1Xezbq735AdBO_4DerG66G/Status', path: null, step_id: 242, entity: 'IfcWallStandardCase', guid: '1Xezbq735AdBO_4DerG66G', attribute: null, op: 'tie', reason: 'same-tie', base: null,
          theirs: { step_id: 499, entity: 'IfcPropertySet', name: 'Status', values: ['Status = NEW'], values_count: 1 },
          ours: { step_id: 506, entity: 'IfcPropertySet', name: 'Status', values: ['Status = EXISTING', 'Note = a'], values_count: 4 }, version_index: 6 },
        { key: '1Xezbq735AdBO_4DerG66G/IfcRelContainedInSpatialStructure', path: null, step_id: 242, entity: 'IfcWallStandardCase', guid: '1Xezbq735AdBO_4DerG66G', attribute: null, op: 'tie', reason: 'same-tie', base: null,
          theirs: { step_id: 3, entity: 'IfcBuildingStorey', name: 'S2' }, ours: { step_id: 4, entity: 'IfcBuildingStorey', name: 'S3' }, version_index: 6 }],
        merge: { latestVersionIndex: 6 }, commit: null, expiresAt: null, gone: false, documentId: 'doc-m' };
      panel.render();
      const tied = (await waitFor(() => panel.el.querySelector('[data-cde-conflicts]'), 5000, 'the tie rows')).textContent;
      assert.ok(tied.includes('Status: Status = NEW #499') && tied.includes('Status: Status = EXISTING, Note = a (+2) #506'), 'the sets by their values: ' + tied.slice(0, 400));
      assert.ok(tied.includes("IFCBUILDINGSTOREY 'S2' #3") && tied.includes("IFCBUILDINGSTOREY 'S3' #4"), 'the storeys by class and name: ' + tied.slice(0, 400));
      // The reason of each row (SA-445): deleted and still referred to is told apart from deleted and changed, and by whom.
      const row = (reason, o) => Object.assign({ key: '#59', guid: null, path: null, step_id: 59, entity: 'IfcWall', attribute: null, op: 'delete', reason, base: 'IFCWALL()', ours: 'IFCWALL()', theirs: null, version_index: 6 }, o);
      panel.state.conflict = { keys: ['#59', '#60', '#61', 'x'], details: [row('required_entity_deleted', {}), row('entity_deleted_and_modified', { key: '#60', ours: null, theirs: 'IFCWALL()' }),
        row('attribute_conflict', { key: '#61.Name', attribute: 'Name', op: 'set', theirs: "'B'" }), row('something_new', { key: 'x' })],
        origin: 'merge', merge: { latestVersionIndex: 6 }, commit: null, expiresAt: null, gone: false, documentId: 'doc-m' };
      panel.render();
      const rows = Array.from(panel.el.querySelectorAll('[data-cde-conflicts] li')).map((x) => x.textContent);
      assert.ok(rows[0].includes(t('cde.conflict.reason.required_entity_deleted.theirs', { latest: '6' })), rows[0]);
      assert.ok(rows[1].includes(t('cde.conflict.reason.entity_deleted_and_modified.ours', { latest: '6' })), rows[1]);
      assert.ok(rows[2].includes(t('cde.conflict.reason.attribute_conflict', { latest: '6' })), rows[2]);
      assert.ok(!/something_new|cde\.conflict/.test(rows[3]), 'a reason not known is left out: ' + rows[3]);
      assert.ok(panel.el.querySelector('[data-cde-conflict-origin="merge"]'), 'and that it arises in the merge');
      panel.state.conflict = null; panel.render();
    } finally { cdeSend.setPopup(null); bridge.state = state; }
    return 'ok';
  }, 60000);

  test('ifc merge in Dela: a server that merges and stops at the header alone, such as the program that wrote the file, gets the version merged here instead of a question (P-6)', async (assert) => {
    const cdeSend = D.require('ui/share/cde-send'); const c = corpus.cases['22-id-floor'];
    await proposing('22-id-floor', { floor: 500 });
    const before = opencde.mergesUploads; const state = bridge.state; bridge.state = 'idle'; opencde.mergesUploads = async () => true;
    cdeSend.setPopup(() => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(BASE + '/documents/1.0/upload-sessions/s1/instructions')}`), REDIRECT);
    try {
      W.refused = "The upload builds on version 2, and the document's latest version is 3: both sides changed the file's header, so it cannot be merged";
      W.uploaded = null; W.uploadSize = enc.encode(expected(c.expectedFile)).length;
      await panel.send({ asVersionOf: 'doc-m' });
      assert.ok(W.refused === null, 'the server was asked first'); assert.equal(panel.state.error, ''); assert.equal(panel.state.conflict, null, 'no question');
      assert.equal(W.uploaded, expected(c.expectedFile), 'merged here'); assert.equal(JSON.parse(W.sent['/documents/1.0/upload-documents'].body).files[0].base_version_index, 3, 'and sent on the latest');
      // Any other reason for the whole file is still the person's to look at.
      await proposing('22-id-floor', { floor: 500 }); W.uploaded = null; W.refused = 'The upload builds on version 2: the files are not of one IFC schema, so it cannot be merged';
      W.uploadSize = enc.encode(file(c.oursFile)).length;
      await panel.send({ asVersionOf: 'doc-m' }); assert.deepEqual(panel.state.conflict && panel.state.conflict.keys, ['*']);
      panel.state.conflict = null; panel.render();
    } finally { W.refused = null; opencde.mergesUploads = before; cdeSend.setPopup(null); bridge.state = state; }
    return 'ok';
  }, 60000);

  // ---- The rooms after a merge (P-259) -------------------------------------------------------------------------------------------
  const rooms = D.require('tests/fixtures/merge-rooms');
  const mergeRooms = D.require('data/merge-rooms');
  const roomBytes = (name, side) => enc.encode(rooms.file(name, side));
  /** The boundaries of a file: the bounded element's name, and whether each points at a surface that is there. */
  const surfaces = (text) => Array.from(text.matchAll(/^#\d+=IFCRELSPACEBOUNDARY1STLEVEL\((.*)\);$/gm)).map((x) => {
    const refs = Array.from(x[1].matchAll(/#(\d+)/g)).map((y) => Number(y[1]));
    return { by: Number((/,#\d+,#(\d+),#\d+,\./.exec(x[1]) || [])[1]), there: refs.every((id) => text.includes('\n#' + id + '=')) };
  });
  /** A model dataset with ours' file, and the merge with theirs that became it. */
  async function roomModel(name) {
    const ds = await importer.run(new File([rooms.file(name, 'ours')], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Rum ' + name);
    created.push(ds.id);
    const result = await ifcMerge.mergeModel(ds.id, roomBytes(name, 'base'), roomBytes(name, 'theirs'));
    assertOk(result);
    await ifcMerge.adopt(ds.id, result, { version: 3 });
    return { id: ds.id, result, mark: recipes.undoMark(ds.id) };
  }
  const assertOk = (r) => { if (!r.ok) throw new Error('conflicts: ' + JSON.stringify(r.conflicts).slice(0, 400)); };

  test('ifc merge: two walls drawn at the same wall of a room merge without a question, with nothing left loose, and the merge says what each side touched', async (assert) => {
    const r = await ifcMerge.merge(roomBytes('wall', 'base'), roomBytes('wall', 'ours'), roomBytes('wall', 'theirs'));
    assert.ok(r.ok && r.conflicts.length === 0, JSON.stringify(r.conflicts).slice(0, 300));
    assert.equal(r.derived, 2, 'one conflict on a surface settled by the app, and a boundary of the same wall that both sides wrote anew'); assert.equal(r.chosen.length, 0, 'and it is not called the person\'s choice');
    const text = dec.decode(r.bytes);
    const idOf = (name) => Number(new RegExp(`\n#(\\d+)=IFC(?:WALL|SPACE)\\('[^']*',\\$,'${name}'`).exec(text)[1]);
    assert.deepEqual(r.touched, { ours: [idOf('IA')], theirs: [idOf('IB')], rooms: [idOf('Room 1')] }, 'the new walls by their ids in the merged file');
    const ids = new Set(Array.from(text.matchAll(/^#(\d+)=/gm)).map((x) => x[1]));
    const used = new Set(Array.from(text.matchAll(/^#\d+=(.*)$/gm)).flatMap((x) => Array.from(x[1].matchAll(/#(\d+)/g)).map((y) => y[1])));
    assert.deepEqual(Array.from(used).filter((id) => !ids.has(id)), [], 'no reference to a missing record');
    assert.deepEqual(text.split('\n').filter((l) => { const m = /^#(\d+)=(\w+)/.exec(l); return m && !used.has(m[1]) && !/^IFC(REL|PROJECT)/.test(m[2]); }), [], 'and the surface not taken left nothing loose');
    const plain = await run('01-add-wall-each-side');
    assert.ok(plain.touched === null && plain.derived === 0, 'a file without boundaries has no rooms to go through');
    return surfaces(text).length + ' boundaries';
  }, 30000);

  test('ifc merge: the room both sides changed around is found and its surfaces worked out anew as a step of the merge, which goes with it when it is taken back', async (assert) => {
    const real = bridge.runIfcChangeset; const asked = [];
    try {
      const m = await roomModel('wall');
      const left = await mergeRooms.find(m.id, m.result);
      assert.deepEqual([left.rooms.map((x) => x.name), left.nameless, left.through, left.state], [['Room 1'], 0, [], 'due']);
      bridge.runIfcChangeset = async (changes, bytesIn) => { asked.push(changes); return { bytes: (await model.original(m.id)).bytes, info: { changed: 1, file: 'model.ifc' }, log: [] }; };
      await mergeRooms.recompute(m.id, left, m.mark);
      assert.equal(left.state, 'done', left.detail);
      assert.deepEqual(asked, [[{ tool: 'edit_element', id: left.rooms[0].guid, name: 'Room 1' }]], 'the core is asked to name the room what it is called');
      assert.ok(recipes.undoMark(m.id) !== m.mark && ifcMerge.standing(m.id, m.mark), 'a step of its own, and the merge can still be made again');
      await ifcMerge.takeBack(m.id, m.mark);
      assert.equal(await fileOf(m.id), rooms.file('wall', 'ours'), 'both steps taken back');
      // A core that fails leaves the merge as it was, and says why.
      const again = await roomModel('wall'); const due = await mergeRooms.find(again.id, again.result);
      bridge.runIfcChangeset = async () => { throw new Error('inget Python i provet'); };
      await mergeRooms.recompute(again.id, due, again.mark);
      assert.ok(due.state === 'failed' && /inget Python/.test(due.detail) && recipes.undoMark(again.id) === again.mark, 'the model stays as merged');
    } finally { bridge.runIfcChangeset = real; }
    return 'ok';
  }, 60000);

  test('ifc merge: a wall of the latest version straight through a room made here is pointed out in Dela, with the button that works out the surfaces', async (assert) => {
    const m = await roomModel('room');
    const left = await mergeRooms.find(m.id, m.result);
    assert.deepEqual([left.rooms.map((x) => x.name), left.through], [['Room 1'], [{ wall: 'IB', room: 'Room 1' }]]);
    const words = { theirs: 'version 3', done: 'klart', failed: '', title: '', hint: '', fileHint: '' };
    const view = (state, act) => D.require('ui/share/cde-send').mergeView({ state: 'clean', rooms: Object.assign({}, left, { state }), derived: 1 }, words, { rooms: act });
    let clicks = 0;
    const due = view('due', () => { clicks++; });
    assert.equal(due.querySelector('[data-cde-merge-through]').textContent, t('mergerooms.through', { wall: 'IB', room: 'Room 1' }));
    assert.equal(due.querySelector('[data-cde-merge-rooms]').textContent, t('mergerooms.due', { n: 1, names: 'Room 1' }));
    assert.equal(due.querySelector('[data-cde-merge-derived]').textContent, t('mergerooms.derived', { n: 1 }));
    due.querySelector('[data-cde-merge-rooms-run]').click();
    assert.equal(clicks, 1);
    assert.ok(!view('done', () => {}).querySelector('[data-cde-merge-rooms-run]') && !view('due').querySelector('[data-cde-merge-rooms-run]'), 'no button when it is done, or when the merge is no longer the last change');
    return 'ok';
  }, 60000);

  test('ifc merge: the core works out the merged room\'s surfaces against both sides\' walls (Python)', async (assert) => {
    const wantReal = new URLSearchParams(location.search).get('python') === '1';
    if (!wantReal && !(await D.require('engines/python/catalog').cachedRuntime())) return 'Pyodide is not in the cache: skipped';
    for (const [name, walls] of [['wall', 6], ['room', 5]]) {
      const m = await roomModel(name);
      const left = await mergeRooms.find(m.id, m.result);
      await mergeRooms.recompute(m.id, left, m.mark);
      assert.equal(left.state, 'done', left.detail);
      const got = surfaces(await fileOf(m.id));
      assert.ok(got.every((x) => x.there), 'every surface is there');
      assert.equal(new Set(got.map((x) => x.by)).size, walls, name + ': the room is bounded by every wall it touches, of both sides');
    }
    return 'ok';
  }, 240000);

  // ---- Quantities measured on a form both sides changed (P-3108), and a refusal without a word of what collides (P-3110) -----------
  const qty = D.require('tests/fixtures/merge-quantities');
  const qb = (/** @type {any} */ o) => enc.encode(qty.file(o));
  /** The merge of three variants of the wall as Dela makes it. */
  const qtyMerge = (/** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ all = {}, /** @type {any} */ more = { quantities: true }) => ifcMerge.merge(qb(all), qb(Object.assign({}, all, a)), qb(Object.assign({}, all, b)), more);
  const near = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
  /** The merged wall as a model of its own, with what is left to measure. */
  async function qtyModel(/** @type {any} */ theirs = qty.theirs) {
    const ds = await importer.run(new File([qty.file(qty.ours)], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Mängder'); created.push(ds.id);
    const result = await ifcMerge.mergeModel(ds.id, qb({}), qb(theirs)); assertOk(result); await ifcMerge.adopt(ds.id, result, { version: 3 });
    return { id: ds.id, result, mark: recipes.undoMark(ds.id) };
  }

  test('ifc merge: the net area of a wall that one made lower and the other put a door in is nobody\'s to choose, and what a person wrote still is (P-3108)', async (assert) => {
    const r = await qtyMerge(qty.ours, qty.theirs);
    assert.ok(r.ok && !r.conflicts.length, 'no question: ' + JSON.stringify(r.conflicts).slice(0, 400));
    assert.deepEqual([r.counted, r.measured.map((/** @type {any} */ x) => [x.guid, x.type])], [2, [[qty.WALL, 'IFCWALL']]], 'the area and the volume, of one wall');
    assert.deepEqual(r.chosen, [], 'and it is not called the person\'s choice'); assert.ok(!near(qty.said(dec.decode(r.bytes)), qty.merged), 'until it is measured the set has a side\'s value');
    const asked = async (/** @type {string} */ what, /** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ all = {}, /** @type {any} */ more = undefined) => {
      const got = await qtyMerge(a, b, all, more);
      assert.deepEqual([got.ok, got.conflicts.map((/** @type {any} */ c) => c.attributeName).sort(), got.counted], [false, ['AreaValue', 'VolumeValue'], 0], what);
    };
    await asked('a value written by hand on a side that left the form as it was', qty.ours, { area: 7.5, volume: 1.2 });
    await asked('the same the other way round', { area: 7.5, volume: 1.2 }, qty.theirs);
    await asked('another way of measuring', qty.ours, qty.theirs, { method: 'Mätregler 2026' });
    await asked('a set of another name', qty.ours, qty.theirs, { set: 'Egna mängder' });
    await asked('a set that two walls share', qty.ours, qty.theirs, { shared: true });
    await asked('a merge whose caller has nothing measured afterwards', qty.ours, qty.theirs, {}, {});
    assert.equal((await qtyMerge(qty.ours, qty.theirs, { method: 'BaseQuantities' })).counted, 2, 'the method the core writes');
    return 'ok';
  }, 60000);

  test('ifc merge: the quantities wait with words until the core measures them, and a value that is the merged form\'s needs nothing (P-3108)', async (assert) => {
    const real = bridge.runIfcChangeset; const state = bridge.state; const asked = /** @type {any[]} */ ([]);
    try {
      const m = await qtyModel(); const left = await mergeRooms.find(m.id, m.result);
      assert.deepEqual([left.rooms.map((/** @type {any} */ x) => [x.name, !!x.bounds, !!x.measure]), left.state], [[[qty.NAME, false, true]], 'due']);
      const words = mergeRooms.words(left); assert.ok(words.includes(t('mergeqty.due', { n: 1, names: qty.NAME })) && words.includes(t('mergeqty.where')), 'neither value is right, and where to have it done: ' + words);
      // Kept with the model, and asked about before it goes.
      await mergeRooms.keepDue(m.id, left, null); assert.deepEqual((await mergeRooms.due(m.id)).map((/** @type {any} */ x) => [x.guid, x.measure]), [[qty.WALL, true]]);
      bridge.state = 'idle'; let dialog = /** @type {any} */ (null);
      const got = await D.require('ui/share/cde-send').roomsFirst({ dialog: { open: async (/** @type {any} */ o) => { dialog = o; return 'anyway'; } } }, m.id);
      assert.deepEqual([dialog.title, dialog.body.textContent.includes(t('mergeqty.ask', { n: 1, names: qty.NAME }))], [t('mergeqty.ask.title'), true]);
      assert.deepEqual(got, { go: true, note: t('mergeqty.ask.note', { names: qty.NAME }) }, 'the version says so when it goes without');
      // Without the package that measures, or without Python, it says why and goes on waiting.
      bridge.runIfcChangeset = async () => { throw new Error('ifc5d saknas'); }; await mergeRooms.recompute(m.id, left, m.mark);
      assert.ok(left.state === 'failed' && mergeRooms.words(left).includes('ifc5d saknas') && (await mergeRooms.due(m.id)).length === 1, 'still to be done: ' + mergeRooms.words(left));
      bridge.runIfcChangeset = async (/** @type {any} */ changes) => { asked.push(changes); return { bytes: (await model.original(m.id)).bytes, info: { changed: 1, file: 'model.ifc' }, log: [] }; };
      await mergeRooms.recompute(m.id, left, m.mark);
      assert.deepEqual([left.state, asked, await mergeRooms.due(m.id)], ['done', [[{ tool: 'compute_quantities', ids: [qty.WALL] }]], []], left.detail);
      // A room and a wall at once, and the package missing: the room's boundaries all the same.
      const both = { rooms: [{ id: 14, guid: '1QtoStorey000000000001', name: 'Rummet', bounds: true }, { id: 30, guid: qty.WALL, name: qty.NAME, measure: true }], nameless: 0, through: [], state: 'due', detail: '' };
      await mergeRooms.keepDue(m.id, both, null); asked.length = 0;
      bridge.runIfcChangeset = async (/** @type {any} */ changes) => { asked.push(changes.map((/** @type {any} */ c) => c.tool)); if (changes.some((/** @type {any} */ c) => c.tool === 'compute_quantities')) throw new Error('ifc5d saknas'); return { bytes: (await model.original(m.id)).bytes, info: { changed: 1, file: 'model.ifc' }, log: [] }; };
      await mergeRooms.recompute(m.id, both, m.mark);
      assert.deepEqual([asked, both.state, (await mergeRooms.due(m.id)).map((/** @type {any} */ x) => x.name)], [[['edit_element', 'compute_quantities'], ['edit_element']], 'failed', [qty.NAME]]);
      // The side that goes in had the merged wall's own values: the body says so, and nothing is asked of anyone.
      const fits = await qtyModel({ door: true, area: qty.merged[0], volume: qty.merged[1] }); assert.equal(fits.result.counted, 2);
      assert.equal(await mergeRooms.find(fits.id, fits.result), null, 'measured on the body with the door\'s hole in it');
    } finally { bridge.runIfcChangeset = real; bridge.state = state; }
    return 'ok';
  }, 90000);

  test('ifc merge: the core measures the merged wall, 6.40 m² (Python; P-3108)', async (assert) => {
    const wantReal = new URLSearchParams(location.search).get('python') === '1';
    if (!wantReal && !(await D.require('engines/python/catalog').cachedRuntime())) return 'Pyodide is not in the cache: skipped';
    const m = await qtyModel(); const left = await mergeRooms.find(m.id, m.result);
    await mergeRooms.recompute(m.id, left, m.mark); assert.equal(left.state, 'done', left.detail);
    const got = qty.said(await fileOf(m.id)); assert.ok(near(got, qty.merged), `6.3975 m² and 0.9596 m³: ${got.join(', ')}`);
    return got.join(', ');
  }, 240000);

  test('ifc merge in Dela: a server that stops at the measured values alone gets the version merged and measured here without a question, and at one press where it names more than the app would (P-3108, P-3110)', async (assert) => {
    const cdeSend = D.require('ui/share/cde-send'); const files = [{}, qty.ours, qty.theirs].map((o) => qty.file(o));
    const before = opencde.mergesUploads; const state = bridge.state; const real = bridge.runIfcChangeset; const asked = /** @type {any[]} */ ([]);
    opencde.mergesUploads = async () => true;
    cdeSend.setPopup(() => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(BASE + '/documents/1.0/upload-sessions/s1/instructions')}`), REDIRECT);
    try {
      await proposing('', { files }); bridge.state = 'idle';
      const detail = (/** @type {number} */ id, /** @type {string} */ attribute, /** @type {string[]} */ v) => ({ key: `#${id}.${attribute}`, guid: null, path: null, step_id: id, entity: 'IfcQuantityArea', attribute, op: 'set', base: v[0], ours: v[1], theirs: v[2], version_index: 3 });
      W.refused = { code: 'version_conflict', message: 'Both sides', conflicts: ['#30.Name', '#62.AreaValue', '#63.VolumeValue'], conflict_details: [Object.assign(detail(30, 'Name', ["'a'", "'b'", "'c'"]), { entity: 'IfcWall' }), detail(62, 'AreaValue', ['8.775', '8.2875', '6.885']), detail(63, 'VolumeValue', ['1.31625', '1.243125', '1.03275'])], merge: { base_version_index: 2, latest_version_index: 3 } };
      W.asked = W.refused; W.uploaded = null; W.uploadSize = enc.encode(files[1]).length; delete W.sent['/documents/1.0/upload-documents'];
      await panel.send({ asVersionOf: 'doc-m' });
      const go = await waitFor(() => panel.el.querySelector('[data-cde-conflict-clean-go]'), 20000, 'the button that merges here');
      assert.ok(!panel.el.querySelector('[data-cde-merge-pick], [data-cde-conflict-row]'), 'nothing to choose between'); assert.equal(panel.state.error, '');
      const text = panel.el.querySelector('[data-cde-conflicts]').textContent; assert.ok(text.includes(t('cde.send.conflict.clean', { latest: '3' })), text.slice(0, 300));
      bridge.runIfcChangeset = async (/** @type {any} */ changes) => { asked.push(changes); const bytesNow = (await model.original(current.id)).bytes; W.uploadSize = bytesNow.length; return { bytes: bytesNow, info: { changed: 1, file: 'model.ifc' }, log: [] }; };
      W.uploaded = null; const only = Object.assign({}, W.asked, { conflicts: W.asked.conflicts.slice(1), conflict_details: W.asked.conflict_details.slice(1) }); go.click(); await waitFor(() => W.uploaded !== null && !panel.state.busy, 30000, 'the version merged here').catch((/** @type {any} */ err) => { throw new Error(`${err.message}: ${panel.state.error}; ${panel.el.textContent.slice(0, 600)}`); });
      assert.deepEqual(asked, [[{ tool: 'compute_quantities', ids: [qty.WALL] }]], 'measured before it went'); assert.equal(JSON.parse(W.sent['/documents/1.0/upload-documents'].body).files[0].base_version_index, 3, 'on the latest');
      assert.ok(W.uploaded.includes('IFCDOOR(') && W.uploaded.includes('#7,2.55)'), 'with the door and the height');
      assert.equal(panel.el.querySelector('[data-cde-merge-counted]').textContent, t('mergeqty.derived', { n: 2 }));
      // Measured values alone: merged, measured and sent at the first press.
      await proposing('', { files }); asked.length = 0; W.refused = only; W.uploaded = null; W.uploadSize = enc.encode(files[1]).length;
      await panel.send({ asVersionOf: 'doc-m' }); assert.equal(panel.state.error, '');
      assert.deepEqual([W.refused, panel.state.conflict, asked.length, JSON.parse(W.sent['/documents/1.0/upload-documents'].body).files[0].base_version_index], [null, null, 1, 3], 'without a question');
      assert.ok(W.uploaded.includes('IFCDOOR(') && W.uploaded.includes('#7,2.55)'), 'with the door and the height');
    } finally { W.refused = null; bridge.runIfcChangeset = real; opencde.mergesUploads = before; cdeSend.setPopup(null); bridge.state = state; }
    return 'ok';
  }, 90000);

  test('ifc merge: cleanup', async () => {
    bridge.runIfcProposal = realProposal; bridge.runIfcApply = realApply;
    if (realRequest && http.request === spyRequest) http.request = realRequest;
    if (panel) { panel.destroy(); panel.el.remove(); }
    if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
