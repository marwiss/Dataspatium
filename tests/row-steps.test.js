// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests that a step is written, taken back and saved by the rows it changed (P-3179): the journal of the SQLite engine and its patches both ways, a
 * dataset whose saving is cut off anywhere opens as the old or the new and never as something between, and, with the real Pyodide (`?python=1` or cached
 * components), an approved change leaves the tables and facts that reading its whole file gives, and undo gives the file back to the byte. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { house } = D.require('tests/house-fixture');
  const created = /** @type {string[]} */ ([]);
  const bytesOf = (/** @type {string} */ s) => new TextEncoder().encode(s);
  const latin = (/** @type {Uint8Array} */ bytes) => new TextDecoder('latin1').decode(bytes);
  /** All that stands in a database, in words. @param {any} engine @param {string[]} [but] */
  async function dump(engine, but = []) {
    const out = /** @type {Record<string, any>} */ ({}); const [names] = await engine.exec("select name from main.sqlite_master where type = 'table' order by name");
    for (const [name] of names.values) {
      if (but.includes(name)) continue;
      const [r] = await engine.exec(name === '_meta' ? 'select * from _meta order by key' : `select _rowid_, * from "${name}" order by _rowid_`);
      if (r) out[name] = r.values.map((/** @type {any[]} */ row) => row.map((v) => (v instanceof Uint8Array ? latin(v) : v)));
    }
    return JSON.stringify(out);
  }
  const opened = async (/** @type {ArrayBuffer} */ bytes = /** @type {any} */ (undefined)) => { const { SqliteEngine } = D.require('engines/sqlite'); const e = new SqliteEngine(); await e.start(); await e.open(bytes); return e; };

  test('row steps: whatever a step does, its rows go back and forth, and laid on the file from before they give the one from after (P-3179)', async (assert) => {
    let seed = 7; const upTo = (/** @type {number} */ n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const e = await opened(); let other = null;
    try {
      await e.execMany(['create table data (id integer, "namn å" text, tal real, x)', 'create table _meta (key text primary key, value text)', 'create table _entities (id integer primary key, a text)', 'create table _files (name text, kind text, size integer, bytes blob)', 'create index ix on data (id)']);
      await e.insertRows('data', ['id', 'namn å', 'tal', 'x'], Array.from({ length: 200 }, (_x, i) => [i, 'n' + i, i / 3, i % 5 ? null : new Uint8Array([1, 0, i])]));
      await e.insertRows('_entities', ['id', 'a'], Array.from({ length: 200 }, (_x, i) => [i * 3, 'a' + i])); for (const k of ['a', 'b', 'c', 'model', 'ifcNames']) await e.run('insert into _meta values (?, ?)', [k, '1']);
      let file = 'HEAD;' + Array.from({ length: 50 }, (_x, i) => `#${i}=X(${i});\n`).join('') + 'END;'; await e.insertRows('_files', ['name', 'kind', 'size', 'bytes'], [['m.ifc', 'original', file.length, bytesOf(file)]]);
      const start = (await e.export()).slice(0); const steps = []; const kept = []; let made = false; const works = [
        (/** @type {number} */ r) => e.run('delete from data where id = ?', [r]), (/** @type {number} */ r) => e.run('insert into data values (?, ?, ?, ?)', [r, 'ny', -0.5, null]), (/** @type {number} */ r) => e.run('update data set "namn å" = ? where id = ?', ['v' + r, r]),
        (/** @type {number} */ r) => e.run('insert or replace into _entities values (?, ?)', [r, 'e' + r]), (/** @type {number} */ r) => e.run('delete from _entities where id = ?', [r * 3]), () => e.run('delete from _meta where key = ?', ['b']),
        (/** @type {number} */ r) => e.run('insert or replace into _meta values (?, ?)', [['a', 'b', 'c', 'model', 'ny'][r % 5], String(r)]),
        async (/** @type {number} */ r) => { const at = upTo(file.length - 20); const gone = upTo(9); const put = '<' + r + '>'; const next = file.slice(0, at) + put + file.slice(at + gone); assert.ok(await e.mendFile(1, [[at, gone, bytesOf(put)]], bytesOf(next))); file = next; }];
      for (let round = 0; round < 45; round++) {
        const was = await dump(e); const { at } = await e.watch(); const fileWas = file; await e.run('savepoint dm_op');
        for (let i = 1 + upTo(9); i; i--) await works[upTo(works.length)](1 + upTo(260));
        if (round === 20) { made = true; await e.run('create table _ny (k text primary key, v integer)'); await e.run("insert into _ny values ('q', 1)"); }
        if (round % 9 === 4) {
          await e.run('rollback to dm_op'); await e.run('release dm_op'); file = fileWas; assert.equal(await dump(e), was, 'rolled back'); const c = await e.changes(at); assert.deepEqual([Object.keys(c.back.tables), c.back.files], [[], []], 'and the journal with it'); continue;
        }
        await e.run('release dm_op'); const c = await e.changes(at); assert.ok(c, 'round ' + round); steps.push({ was, now: await dump(e), c }); if (round % 5 === 0) kept.push((await e.changes(0, true)).forth);
      }
      const last = await e.changes(0, true); if (last) kept.push(last.forth);
      const end = await dump(e); other = await opened(start); for (const p of kept) await other.patch(p); assert.equal(await dump(other), end, 'laid on the file from before');
      const plain = (/** @type {string} */ s) => s.replace(/,?"_ny":\[\]/, ''); const now = async () => { const [r] = await e.exec('select count(*) from _ny'); const all = JSON.parse(await dump(e)); if (!r.values[0][0]) delete all._ny; return JSON.stringify(all); };
      for (const s of steps.reverse()) { await e.patch(s.c.back); assert.equal(await now(), plain(s.was), 'back'); await e.patch(s.c.forth); assert.equal(await now(), plain(s.now), 'and forth'); await e.patch(s.c.back); }
      const before = await dump(e); let refused = false;
      try { await e.patch({ tables: { data: { sql: '', cols: ['id'], rows: [[2, null]] } }, files: [{ rid: 1, size: 5, to: 5, splices: [] }] }); } catch (_err) { refused = true; }
      assert.ok(refused, 'another file is not mended'); assert.equal(await dump(e), before, 'and nothing of the patch is laid');
      assert.equal(await e.mendFile(1, [[0, 0, bytesOf('X')]], bytesOf('annat')), false, 'splices that do not give the file are not taken'); assert.equal(await dump(e), before);
      // One byte that is another is seen wherever it stands, at the end of the last four too; and what is given away is not kept here.
      const own = (await e.exec('select bytes from _files where _rowid_ = 1'))[0].values[0][0]; const next = new Uint8Array(own.length + 1); next[0] = 88; next.set(own, 1);
      for (const at of [1, next.length >> 1, next.length - 4, next.length - 3, next.length - 2, next.length - 1]) { const other = next.slice(); other[at] ^= 1; assert.equal(await e.mendFile(1, [[0, 0, bytesOf('X')]], other), false, 'byte ' + at); assert.equal(other.length, next.length); }
      const given = next.slice(); assert.equal(await e.mendFile(1, [[0, 0, bytesOf('X')]], given, true), true); assert.equal(given.length, 0, 'given away'); assert.equal(await e.mendFile(1, [[0, 1, bytesOf('')]], own.slice(), true), true); assert.equal(await dump(e), before, 'and back');
      await e.watch(); await e.run('drop table _entities'); assert.equal(await e.changes(0, true), null, 'a table made anew cannot be told row by row');
      return `${steps.length} steps, ${kept.length} patches, ${made}`;
    } finally { e.terminate(); if (other) other.terminate(); }
  });

  const read = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); created.push(ds.id); await D.require('data/datasets').saveNow(ds.id); return ds.id; };

  test('row steps: a model saved by its rows opens as the new; cut off in the middle of the saving, or before it, it opens as the old; and the rows go into the file later (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const id = await read(house().text, 'rader'); const rest = datasets.restFor(1e9); const later = D.require('data/tables-later'); const compared = later.restFor(1e9);
    const reopened = async () => { datasets.close(id); return dump((await datasets.ensureOpen(id)).engine); };
    /** A step as an approved change is: rows, a fact and the file, with a line of the log. */
    const step = async (/** @type {string} */ word) => {
      const h = await datasets.ensureOpen(id); const rows = await datasets.follow(h); assert.ok(rows, 'the model can be followed'); const [[rid, file]] = (await h.engine.exec("select _rowid_, bytes from _files where kind = 'original'"))[0].values;
      const at = file.indexOf(10) + 1; const put = bytesOf(`/* ${word} */\n`); const next = new Uint8Array(file.length + put.length); next.set(file.subarray(0, at)); next.set(put, at); next.set(file.subarray(at), at + put.length);
      assert.ok(await h.engine.mendFile(rid, [[at, 0, put]], next)); await h.engine.run('update data set namn = ? where _rowid_ = 2', [word]); await h.engine.run('delete from _properties where _rowid_ = 1'); await datasets.appendLog(h, 'op', { op: word }); rows.done(); datasets.scheduleSave(id, 1e8);
    };
    try {
      const first = await reopened(); await step('ett'); const h = await datasets.ensureOpen(id); const saved = h.meta.byteSize; await datasets.saveNow(id); const one = await dump(h.engine);
      assert.equal((await idb.steps(id)).length, 1, 'the rows lie beside the file'); assert.equal(h.meta.byteSize, saved, 'which is not written'); assert.ok(!datasets.hasPendingSaves(id)); assert.equal(await reopened(), one, 'and are laid on it when it is opened');
      assert.ok(one !== first);
      // The page goes away before anything is saved.
      await step('två'); await new Promise((done) => setTimeout(done, 20)); assert.equal(await reopened(), one, 'not saved: the old');
      // The browser stops in the middle of the writing: the rows are put, and the record is not.
      await step('tre'); const d = await idb.open(); const put = d.datasets.put; let stopped = 0; d.datasets.put = () => { stopped++; throw new Error('cut off'); };
      try { await datasets.saveNow(id).catch(() => {}); } finally { d.datasets.put = put; }
      assert.equal(stopped, 1); assert.equal((await idb.steps(id)).length, 1, 'the rows went with the record'); assert.equal(await reopened(), one, 'cut off: the old');
      // What was refused is saved with the next, whole.
      await step('fyra'); await datasets.saveNow(id); await step('fem'); await datasets.saveNow(id); assert.equal((await idb.steps(id)).length, 3); const last = await dump((await datasets.ensureOpen(id)).engine);
      // The writing of the file is cut off: what is there still holds. Then it is let through.
      const chunk = d.blobs.put; let n = 0; d.blobs.put = (/** @type {any} */ x) => { if (/:g[0-9a-z]{9,}$/.test(x.parent) || x.key === 'ds:' + id + ':0') { n++; throw new Error('cut off'); } return chunk.call(d.blobs, x); };
      try { await datasets.settle(id).catch(() => {}); } finally { d.blobs.put = chunk; }
      assert.ok(n > 0, 'it was cut off'); assert.equal((await idb.steps(id)).length, 3); assert.equal(await reopened(), last, 'cut off while the file is written: the same content');
      await datasets.settle(id); assert.equal((await idb.steps(id)).length, 0, 'the rows are in the file'); assert.equal(await reopened(), last);
      // Rows that wait to be saved are not in a file that has them already.
      await step('sex'); await datasets.settle(id); await datasets.saveNow(id); const six = await dump((await datasets.ensureOpen(id)).engine); assert.equal(await reopened(), six);
      // Another change that nobody followed: all of it is written.
      await (await datasets.ensureOpen(id)).engine.run("update data set namn = 'för hand' where _rowid_ = 3"); await step('sju'); await datasets.saveNow(id); assert.equal((await idb.steps(id)).length, 0, 'the whole file'); const seven = await dump((await datasets.ensureOpen(id)).engine); assert.equal(await reopened(), seven);
      return 'seven steps';
    } finally { datasets.restFor(rest); later.restFor(compared); }
  }, 120000);

  /** A step whose rows are said by the test, as an approved change's are. @param {string} id @param {(h: any) => Promise<any>} write @returns {Promise<any>} the patch that takes it back */
  const byHand = async (id, write) => { const datasets = D.require('data/datasets'); const h = await datasets.ensureOpen(id); const rows = await datasets.follow(h); await write(h); const { back } = await rows.changes(); rows.done(); return back; };
  const TABLES = () => D.require('data/model').TABLE_FIELDS;
  const tablesOf = async (/** @type {any} */ engine) => { const out = []; for (const [table, cols] of Object.entries(TABLES())) { const [r] = await engine.exec(`select ${cols.join(', ')} from ${table} order by id, _rowid_`); out.push(r ? r.values : []); } return JSON.stringify(out); };

  test('row steps: the tables are compared with the whole file afterwards; a row that was forgotten is told by class and column and made right, and what the person changed is left alone (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const later = D.require('data/tables-later'); const id = await read(house().text, 'jämförs'); const rest = later.restFor(1e9); const logged = /** @type {string[]} */ ([]); const log = D.log;
    D.log = (/** @type {any[]} */ ...a) => { if (a[0] === 'tables-later') logged.push(a.slice(1).join(' ')); return log.apply(D, a); };
    try {
      const h = await datasets.ensureOpen(id); const right = await tablesOf(h.engine); const nothing = await byHand(id, async () => {}); later.begin(id, nothing); assert.equal((await later.now(id)).same, true); assert.ok(!later.owes(id) && !h.unproved);
      // Planted: a value that a change left behind, a property that it forgot, and a record.
      const [[typ]] = (await h.engine.exec("select typ from data where kategori = 'byggdel' order by _rowid_ limit 1"))[0].values; const plants = /** @type {Array<[string, RegExp]>} */ ([
        [`update data set material = 'glömd' where _rowid_ = (select min(_rowid_) from data where kategori = 'byggdel')`, new RegExp(`data: ${typ}, material`)], ['delete from _properties where _rowid_ = (select max(_rowid_) from _properties)', /_properties: rows/],
        ["update _entities set attribut = attribut || ' ' where id = (select max(id) from _entities)", /_entities: \w+, attribut/], ["insert into data (id, typ, kategori) values (999999, 'IfcWall', 'byggdel')", /data: IfcWall, /]]);
      for (const [sql, said] of plants) {
        const back = await byHand(id, (x) => x.engine.run(sql)); assert.ok((await tablesOf(h.engine)) !== right); later.begin(id, back); assert.ok(h.unproved); logged.length = 0; const got = await later.now(id);
        assert.equal(got.same, false, sql); assert.ok(said.test(got.where.join('; ')), got.where.join('; ')); assert.ok(logged.some((x) => said.test(x)), 'it stands in the log'); assert.equal(await tablesOf(h.engine), right, 'made right: ' + sql);
      }
      await datasets.flushSaves(); assert.equal((await D.require('platform/storage/idb').steps(id)).length, 0, 'and the whole file is written');
      // What the person has changed by hand differed before the change too.
      await h.engine.run("update data set beskrivning = 'för hand' where _rowid_ = 3"); const mine = await tablesOf(h.engine); let back = await byHand(id, async () => {}); later.begin(id, back); let got = await later.now(id);
      assert.deepEqual([got.same, got.own], [true, true]); assert.equal(await tablesOf(h.engine), mine, 'left alone');
      back = await byHand(id, (x) => x.engine.run("update data set tagg = 'fel' where _rowid_ = 4")); later.begin(id, back); got = await later.now(id); assert.equal(got.same, false, 'beside it a forgotten row is still seen');
      // It is done by itself, and a change meanwhile puts it off.
      later.restFor(30); back = await byHand(id, async () => {}); later.begin(id, back); for (let n = 0; n < 200 && later.owes(id); n++) await new Promise((done) => setTimeout(done, 50)); assert.ok(!later.owes(id), 'by itself');
      // Asked for twice at once it is done once; and while the dataset is used it stands still, so that no question waits for a slice of it.
      const sums = h.engine.sums; let begun = 0; h.engine.sums = (/** @type {any[]} */ ...a) => { begun++; return sums.apply(h.engine, a); };
      try { later.restFor(1e9); later.begin(id, await byHand(id, async () => {})); const both = await Promise.all([later.now(id), later.now(id)]); assert.deepEqual([both.map((x) => x && x.same), begun], [[true, true], 1], 'one comparison'); } finally { delete h.engine.sums; }
      let done = false; await h.engine.exec('select 1'); const counting = h.engine.sums(TABLES(), () => true, () => false).then((/** @type {any} */ x) => { done = true; return x; });
      for (let n = 0; n < 20; n++) { await h.engine.exec('select count(*) from data'); await new Promise((go) => setTimeout(go, 20)); }
      assert.ok(!done, 'it stands still while others ask'); assert.ok((await counting).tables.data.rows > 0, 'and goes on afterwards'); assert.ok(await h.engine.sums(TABLES()), 'at once for one who waits');
      return logged.length + ' lines';
    } finally { D.log = log; later.restFor(rest); }
  }, 120000);

  test('row steps: while rows lie beside the file an older version of the app cannot open it, and one that had it open cannot write over it; copies, versions and backups have the rows in them (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const later = D.require('data/tables-later'); const id = await read(house().text, 'bredvid'); const rests = [datasets.restFor(1e9), later.restFor(1e9)];
    /** What is stored, chunk by chunk, as an older version reads it: it knows nothing of the mark, and for a model nothing of the steps. */
    const raw = async () => { const d = await idb.open(); const at = await d.blobs.get(`ds:${id}:at`); const parts = (await d.blobs.where('parent').equals(at ? at.data : 'ds:' + id).toArray()).sort((/** @type {any} */ a, /** @type {any} */ b) => a.index - b.index); return new Blob(parts.map((/** @type {any} */ x) => x.data)).arrayBuffer(); };
    const readable = async () => { const { SqliteEngine } = D.require('engines/sqlite'); const e = new SqliteEngine(); await e.start(); try { await e.open(await raw()); await e.exec('select count(*) from data'); return true; } catch (_err) { return false; } finally { e.terminate(); } };
    const named = async (/** @type {ArrayBuffer} */ bytes) => { const e = await opened(bytes); try { return [(await e.exec('select namn from data where _rowid_ = 2'))[0].values[0][0], latin((await e.exec("select bytes from _files where kind = 'original'"))[0].values[0][0]).includes('/* ny */')]; } finally { e.terminate(); } };
    try {
      assert.ok(await readable(), 'a file with everything in it is one that anybody opens'); const old = await idb.getDataset(id); const before = await raw();
      await byHand(id, async (h) => { const [[rid, file]] = (await h.engine.exec("select _rowid_, bytes from _files where kind = 'original'"))[0].values; const at = file.indexOf(10) + 1; const put = bytesOf('/* ny */\n'); const next = new Uint8Array(file.length + put.length); next.set(file.subarray(0, at)); next.set(put, at); next.set(file.subarray(at), at + put.length); assert.ok(await h.engine.mendFile(rid, [[at, 0, put]], next)); await h.engine.run("update data set namn = 'ny' where _rowid_ = 2"); });
      datasets.scheduleSave(id, 1e8); await datasets.saveNow(id); assert.equal((await idb.steps(id)).length, 1);
      // (a) An older tab opened after the change, and one that was open before it.
      assert.ok(!(await readable()), 'an older version does not open it, and so writes nothing over it and gives nothing old away'); let said = '';
      try { await idb.saveBlob('ds:' + id, before, { id, upTo: 0, record: Object.assign({}, old, { updatedAt: new Date().toISOString(), rev: idb.stamp() }), was: idb.stampOf(old) }); } catch (err) { said = /** @type {any} */ (err).code; }
      assert.equal(said, 'changed', 'one that had it open is told that it has been saved elsewhere'); assert.equal((await idb.steps(id)).length, 1); datasets.close(id); assert.deepEqual(await named(await datasets.bytesOf(id)), ['ny', true], 'and nothing is lost');
      // (b) All that leaves or is kept has the rows in it. Closed first, so that it is what is stored that is read.
      const ways = /** @type {Record<string, () => Promise<ArrayBuffer>>} */ ({
        export: () => datasets.exportBytes(id), shared: async () => (await datasets.exportBytesTransformed(id)), copy: async () => { const c = await datasets.duplicate(id, { name: 'kopia' }); created.push(c.id); return datasets.bytesOf(c.id); },
        version: async () => { const v = await datasets.snapshot(id, 'v'); return datasets.versionBytes(id, v.n); }, stored: () => datasets.bytesOf(id),
        backup: async () => (await D.require('data/workspace').collect({ datasetIds: [id], listAll: false })).files[`datasets/${id}.sqlite`], bundle: async () => (await D.require('data/workspace').collect({ datasetIds: [id], listAll: false, kind: 'bundle' })).files[`datasets/${id}.sqlite`] });
      for (const [way, get] of Object.entries(ways)) { datasets.close(id); const bytes = await get(); assert.deepEqual(await named((await D.require('platform/turns').copy(bytes)).buffer), ['ny', true], way); }
      // Put into the file it is an ordinary one again; so is one that is written whole.
      await later.now(id); await datasets.ensureOpen(id); later.forget(id); await datasets.settle(id); assert.equal((await idb.steps(id)).length, 0); assert.ok(await readable(), 'all in the file: anybody opens it'); assert.deepEqual(await named(await raw()), ['ny', true]);
      return Object.keys(ways).join(', ');
    } finally { datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 120000);

  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const bridgeOf = () => D.require('data/python-bridge').bridge;
  const ready = async () => { if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return false; await bridgeOf().start(); await bridgeOf().ensurePackages(['ifcopenshell']); return true; };
  const FIELDS = { data: 'id, guid, typ, kategori, namn, beskrivning, objekttyp, tagg, vaning, typnamn, material, klassificering, egenskaper, mangder', _properties: 'id, uppsattning, namn, varde, tal, enhet, kalla', _quantities: 'id, uppsattning, namn, varde, slag, enhet', _entities: 'id, typ, attribut, del_av_typ' };
  /** What the tables and the facts say, however they came to say it: the order between the elements in the long tables is not told. */
  const said = async (/** @type {string} */ id) => {
    const h = await D.require('data/datasets').ensureOpen(id); const out = /** @type {Record<string, any>} */ ({});
    for (const [table, cols] of Object.entries(FIELDS)) { const [r] = await h.engine.exec(`select ${cols} from ${table} order by id, _rowid_`); out[table] = r ? r.values : []; }
    const { file: _file, maxId, timestamp: _time, ...facts } = JSON.parse((await h.engine.exec("select value from _meta where key = 'model'"))[0].values[0][0]); const sorted = (/** @type {any[]} */ l) => l.slice().sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
    return { tables: out, facts: Object.assign(facts, { types: sorted(facts.types), elementTypes: sorted(facts.elementTypes) }), maxId, open: h.meta.model.rows };
  };

  test('row steps: an approved change leaves the tables and facts that reading its file gives, undo gives the file back to the byte, and all of it is there when the model is opened again (P-3179)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const model = D.require('data/model'); const { text, ids } = house(); const id = await read(text, 'godkänd'); const rest = datasets.restFor(1e9);
    const rail = ids['Racke 1']; const fileNow = async () => latin((await model.original(id)).bytes); const { engine } = await datasets.ensureOpen(id); const plain = (/** @type {string} */ s) => s; let whole = 0;
    const walls = (await engine.exec("select id from data where typ like 'IfcWall%' order by id"))[0].values.map((/** @type {any[]} */ r) => r[0]); const storeys = (await engine.exec("select vaning from data where typ like 'IfcWall%' and vaning is not null order by id"))[0].values.map((/** @type {any[]} */ r) => r[0]);
    const list = /** @type {any[][]} */ ([
      [{ tool: 'set_attributes', items: [{ id: rail, name: 'Räcke åt söder' }] }], [{ tool: 'set_properties', ids: [rail, walls[0]], pset: 'SE_Prov', properties: { Uppgift: 'Ny', Antal: 3 } }],
      [{ tool: 'create_wall', storey: storeys[0], start: [30, 30], end: [34, 30], height: 2.5, thickness: 0.2, name: 'Ny vägg' }], [{ tool: 'transform_elements', ids: [walls[0]], dx: 0.1 }],
      [{ tool: 'set_properties', ids: [rail], pset: 'SE_Prov', properties: { Antal: 4 } }], [{ tool: 'delete_elements', ids: [rail], confirm: true }], [{ tool: 'delete_elements', ids: [walls[walls.length - 1]], confirm: true }]]);
    const been = [{ file: await fileNow(), said: await said(id) }]; const done = /** @type {string[]} */ ([]);
    try {
      for (const changes of list) {
        const name = changes[0].tool; let refused = '';
        try { await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(changes) }); } catch (err) { refused = String((err && /** @type {any} */ (err).message) || err); }
        assert.equal(refused, '', name); const mark = recipes.undoMark(id); if (!mark.patch) whole++; done.push(name + (mark.patch ? '' : ' (whole)'));
        const file = await fileNow(); const now = await said(id); const again = await read(file, 'läst'); const read2 = await said(again); await datasets.remove(again);
        assert.deepEqual(now.tables, read2.tables, name + ': the tables'); assert.deepEqual(now.facts, read2.facts, name + ': the facts'); assert.ok(now.maxId >= read2.maxId, name); assert.equal(now.open, now.tables.data.length, 'the open record too'); been.push({ file, said: now });
      }
      assert.ok(whole === 0, 'by rows: ' + done.join(', ')); await datasets.saveNow(id); assert.ok((await D.require('platform/storage/idb').steps(id)).length > 0, 'saved by rows');
      // What Ångra holds gives the copies from before each step.
      const copies = await recipes.copies(id); const third = await D.require('data/model-past').fileIn(await copies[2].bytes()); assert.equal(latin(third), been[been.length - 4].file, 'a copy from before the last three');
      const at = been.length - 1; const same = async (/** @type {number} */ k, /** @type {string} */ why) => { assert.ok(plain(await fileNow()) === been[k].file, `${why}: the file of ${k}, to the byte`); const s = await said(id); assert.deepEqual([s.tables, s.facts], [been[k].said.tables, been[k].said.facts], `${why}: the tables of ${k}`); };
      for (let k = at - 1; k >= at - 3; k--) { await recipes.undo(id); await same(k, 'undone'); }
      datasets.close(id); await same(at - 3, 'opened again');
      for (let k = at - 4; k >= 0; k--) { await recipes.undo(id); await same(k, 'undone'); }
      for (let k = 1; k <= at; k++) { await recipes.redo(id); await same(k, 'done again'); }
      assert.equal((await recipes.steps(id)).length, list.length, 'the recipe has every step'); await datasets.saveNow(id); datasets.close(id); await same(at, 'opened at last');
      // Tables that somebody has changed by hand are not mended: the whole file is read, and undo still takes it back.
      const h = await datasets.ensureOpen(id); let asked = 0; h.engine.changes = async () => { asked++; return null; };
      // Rows that cannot be told (a table made anew in the step): the step is done once more with the whole file, and is taken back as any other.
      try { await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify([{ tool: 'set_attributes', items: [{ id: walls[0], description: 'Gjord igen' }] }]) }); } finally { delete h.engine.changes; }
      assert.ok(asked > 0, 'asked for its rows'); assert.ok(!recipes.undoMark(id).patch, 'kept whole'); assert.equal((await h.engine.exec('select beskrivning from data where id = ?', [walls[0]]))[0].values[0][0], 'Gjord igen'); await recipes.undo(id); await same(at, 'taken back whole');
      await h.engine.run('update data set beskrivning = ? where id = ?', ['för hand', walls[0]]); await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify([{ tool: 'set_attributes', items: [{ id: walls[0], description: 'Bärande' }] }]) });
      assert.ok(!recipes.undoMark(id).patch, 'the whole file'); assert.equal((await h.engine.exec('select beskrivning from data where id = ?', [walls[0]]))[0].values[0][0], 'Bärande'); await recipes.undo(id); assert.equal(await fileNow(), been[at].file);
      return done.join(', ');
    } finally { datasets.restFor(rest); }
  }, 900000);

  /** What `work` saves, and then the page goes away: what is written after the save itself never comes, and all that the page held is forgotten. @param {string} id @param {() => Promise<any>} work */
  async function goneAfter(id, work) {
    const idb = D.require('platform/storage/idb'); const datasets = D.require('data/datasets'); const real = idb.putUndo; const waiting = /** @type {Array<() => void>} */ ([]);
    idb.putUndo = () => new Promise((done) => waiting.push(() => done(undefined)));
    try { await work(); if (datasets.hasPendingSaves(id)) await datasets.saveNow(id); await new Promise((done) => setTimeout(done, 100)); } finally { idb.putUndo = real; }
    datasets.close(id); datasets.notify('remote', { action: 'saved', id, name: 'prov' }); for (const done of waiting) done();
    assertClosed(datasets.isOpen(id)); await D.require('data/recipes').recall(id);
  }
  const assertClosed = (/** @type {boolean} */ open) => { if (open) throw new Error('the dataset is still open'); };

  test('row steps: a page that goes away as soon as a change is saved, or taken back, has the way back and the way on when it is read in again (P-3179)', async (assert) => {
    const recipes = D.require('data/recipes'); const datasets = D.require('data/datasets'); const out = [];
    // A cell of a table, whose file is written whole.
    const ds = await D.require('io/import').run(new File(['namn,antal\na,1\nb,2\n'], 'prov.csv'), {}, null, 'ångra kvar'); created.push(ds.id); await datasets.saveNow(ds.id);
    const cell = async () => (await (await datasets.ensureOpen(ds.id)).engine.exec('select antal from data order by _rowid_'))[0].values[0][0];
    await goneAfter(ds.id, () => recipes.apply(ds.id, 'edit_cell', { rowid: 1, column: 'antal', value: '7' })); assert.equal(await cell(), 7); assert.ok(recipes.canUndo(ds.id), 'a cell'); await recipes.undo(ds.id); assert.equal(await cell(), 1); out.push('cell');
    // An approved change of a model, saved by its rows; then the same taken back.
    if (!await ready()) return out.join(', ') + '; the model skipped: Python components not cached (open the page with ?python=1)';
    const model = D.require('data/model'); const { text, ids } = house(); const id = await read(text, 'ångra kvar'); const rest = datasets.restFor(1e9); const now = async () => latin((await model.original(id)).bytes); const was = await now();
    try {
      await goneAfter(id, () => recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify([{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], name: 'Annat namn' }] }]) })); const changed = await now(); assert.ok(changed !== was);
      assert.ok(recipes.canUndo(id), 'an approved change'); assert.ok(recipes.undoMark(id).patch, 'by its rows');
      await goneAfter(id, () => recipes.undo(id)); assert.ok(await now() === was, 'taken back, to the byte'); assert.ok(!recipes.canUndo(id)); assert.ok(recipes.canRedo(id), 'and can be done again');
      await goneAfter(id, () => recipes.redo(id)); assert.ok(await now() === changed, 'done again'); assert.ok(recipes.canUndo(id) && !recipes.canRedo(id)); await recipes.undo(id); assert.ok(await now() === was);
    } finally { datasets.restFor(rest); }
    out.push('model'); return out.join(', ');
  }, 300000);

  test('row steps: when there is no room for what can be undone, the change is saved without it (P-3179)', async (assert) => {
    const recipes = D.require('data/recipes'); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const d = await idb.open();
    const ds = await D.require('io/import').run(new File(['namn,antal\na,1\n'], 'prov.csv'), {}, null, 'fullt'); created.push(ds.id); await datasets.saveNow(ds.id);
    const put = d.blobs.put; let full = 0; d.blobs.put = (/** @type {any} */ x) => { if (x.key === `ds:${ds.id}:undo`) { full++; throw new Error('no room'); } return put.call(d.blobs, x); };
    try { await recipes.apply(ds.id, 'edit_cell', { rowid: 1, column: 'antal', value: '9' }); await datasets.saveNow(ds.id); await new Promise((done) => setTimeout(done, 100)); } finally { d.blobs.put = put; }
    assert.ok(full > 0); assert.ok(!datasets.hasPendingSaves(ds.id), 'it is saved'); datasets.close(ds.id); assert.equal((await (await datasets.ensureOpen(ds.id)).engine.exec('select antal from data'))[0].values[0][0], 9);
  }, 60000);

  test('row steps: what an approval wrote is not summed again for the next change, and a file altered in any other way is (P-3179)', async (assert) => {
    const model = D.require('data/model'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const ops = D.require('data/ifc-ops'); const digest = D.require('platform/digest');
    await D.ensure(['engines']); const bridge = D.require('data/python-bridge').bridge; const { text, ids } = house(); const id = await read(text, 'summan'); const rest = datasets.restFor(1e9); const compared = D.require('data/tables-later').restFor(1e9);
    const hex = async (/** @type {any} */ bytes) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
    const fileNow = async () => (await model.original(id)).bytes; const real = { run: bridge.runIfcChangeset, sum: digest.sha256Hex }; let told = ''; let counted = 0; let n = 0; const seen = /** @type {string[]} */ ([]);
    digest.sha256Hex = (/** @type {any} */ bytes, /** @type {any} */ o) => { if (!(o && o.given)) counted++; return real.sum(bytes, o); };
    /** What Python is told of the file, and how many sums were counted for it, when a change is asked for. */
    const next = async (/** @type {string} */ why, /** @type {number} */ sums) => {
      counted = 0; told = ''; await ops.previewChangeset(id, [{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], description: 'Nästa' }] }], { changesetId: 'summa-' + n++ });
      assert.equal(told, await hex(await fileNow()), why + ': the sum of the file that is there'); assert.equal(counted, sums, why + ': sums counted'); seen.push(why);
    };
    try {
      // The wheel's part played: the file with another name for the rail.
      const changed = bytesOf(text.replace("'Racke 1'", "'Racke 9'")); assert.ok(changed.length === bytesOf(text).length && latin(changed) !== text, 'a file as long as the one before');
      bridge.runIfcChangeset = async (/** @type {any} */ _changes, /** @type {any} */ _file, /** @type {any} */ o) => { told = o.sum || ''; return { bytes: changed.slice(), info: { elements: 1, entities: 1, file: 'summan.ifc', operations: 1, created: [], changed: [], deleted: [], findings: [], errors: 0 }, log: [], sums: { was: told, now: hex(changed) } }; };
      await next('as it was read in', 1); await next('asked again', 0);
      await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify([{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], name: 'Racke 9' }] }]), changeset_id: 'summa' }); assert.ok(latin(await fileNow()).includes("'Racke 9'"), 'approved');
      await next('approved', 0); await datasets.saveNow(id); await next('saved', 0);
      // Another way in to the file: one of the same length in the same row, which no version or size tells of.
      const { engine } = await datasets.ensureOpen(id); const other = bytesOf(text.replace("'Racke 1'", "'Racke 7'")); await engine.run("update _files set bytes = ? where kind = 'original'", [other]); await next('written by another hand', 1);
      // A write that is taken back, with the sum of what stood there meanwhile asked for in between.
      await engine.run('savepoint prov'); await engine.run("update _files set bytes = ? where kind = 'original'", [changed]); await next('in the middle of a step', 1); await engine.run('rollback to prov'); await engine.run('release prov'); await next('the step taken back', 1);
      await recipes.undo(id); assert.ok(latin(await fileNow()).includes("'Racke 1'"), 'undone'); await next('undone', 1); datasets.close(id); await next('opened again', 1);
      // The real wheel: the approval by its rows and by the preview's own result.
      bridge.runIfcChangeset = real.run; if (!await ready()) return seen.join(', ') + '; the wheel skipped: Python components not cached (open the page with ?python=1)';
      bridge.runIfcChangeset = (/** @type {any} */ changes, /** @type {any} */ file, /** @type {any} */ o) => { told = o.sum || ''; return real.run.call(bridge, changes, file, o); };
      for (const name of ['Racke A', 'Racke B']) {
        const changes = [{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], name }] }]; const got = await ops.previewChangeset(id, changes, { changesetId: name, near: 'later' }); if (got.later) await got.later();
        await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(changes), changeset_id: name }); assert.ok(latin(await fileNow()).includes(name)); await next(name, 0);
      }
      return seen.join(', ');
    } finally { bridge.runIfcChangeset = real.run; digest.sha256Hex = real.sum; datasets.restFor(rest); D.require('data/tables-later').restFor(compared); }
  }, 300000);

  /**
   * A model with a change done as an approved one is: the rail has another name in the file, the tables and the log, and the change can be taken back by its rows.
   * @param {string} name @param {{old?: boolean, first?: (h: any) => Promise<any>}} [o] `old`: as 0.8.5 to 0.9.0 kept it, `first`: done before the change
   * @returns {Promise<{id: string, h: any, was: string, now: string, file: () => Promise<string>, read: (text: string) => Promise<string>}>} `read`: the tables that reading a file anew gives
   */
  async function renamed(name, o = {}) {
    const datasets = D.require('data/datasets'); const model = D.require('data/model'); const idb = D.require('platform/storage/idb'); const was = house().text; const id = await read(was, name); const h = await datasets.ensureOpen(id); const at = was.indexOf("'Racke 1'") + 7; const now = was.slice(0, at) + '9' + was.slice(at + 1); if (o.first) await o.first(h);
    const patch = await byHand(id, async () => {
      const [[rid]] = (await h.engine.exec("select _rowid_ from _files where kind = 'original'"))[0].values; if (!(await h.engine.mendFile(rid, [[at, 1, bytesOf('9')]], bytesOf(now)))) throw new Error('the file was not mended');
      for (const [table, col] of [['data', 'namn'], ['_entities', 'attribut']]) await h.engine.run(`update ${table} set ${col} = replace(${col}, 'Racke 1', 'Racke 9') where ${col} like '%Racke 1%'`); await datasets.appendLog(h, 'op', { op: o.op || 'prov' });
    });
    datasets.scheduleSave(id, 1e8); await datasets.saveNow(id); await idb.putUndo(id, { mark: await D.require('data/undo-keep').markOf(h), undo: [Object.assign({ label: 'namnet', patch }, o.old ? {} : { made: '' })], redo: [] }, new Map()); await D.require('data/recipes').recall(id);
    return { id, h, was, now, file: async () => latin((await model.original(id)).bytes), read: async (text) => { const other = await read(text, name + ' läst'); return tablesOf((await datasets.ensureOpen(other)).engine); } };
  }
  /** At the moment a step asks for its rows, `work` is done first; five seconds at most, for one that waits for the step. @param {any} engine @param {() => Promise<any>} work @returns {() => number} how many times */
  const before = (engine, work) => { let n = 0; engine.changes = async (/** @type {number} */ from, /** @type {boolean} */ take) => { if (!take) { n++; await Promise.race([work(), new Promise((done) => setTimeout(done, 5000))]); } return Object.getPrototypeOf(engine).changes.call(engine, from, take); }; return () => n; };
  const FORGET = "update data set material = 'glömd' where _rowid_ = (select min(_rowid_) from data where kategori = 'byggdel')";

  test('row steps: tables that are made anew from the file while a change is taken back or made again leave its way back, and say what the file says (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const later = D.require('data/tables-later'); const rests = [datasets.restFor(1e9), later.restFor(1e9)]; const wrong = /** @type {string[]} */ ([]);
    try {
      for (const way of ['undo', 'redo']) {
        const x = await renamed('tabeller görs om, ' + way); const { engine } = x.h; const right = { was: await x.read(x.was), now: await x.read(x.now) }; assert.ok(right.was !== right.now); assert.equal(await tablesOf(engine), right.now, 'the change by hand is the whole change'); if (way === 'redo') await recipes.undo(x.id);
        // A row that a change forgot, so that the comparison makes the tables anew; they are held back beside the old ones until the step is in the middle of its own.
        later.begin(x.id, await byHand(x.id, (h) => h.engine.run(FORGET)));
        let go = () => {}; const gate = new Promise((done) => { go = () => done(undefined); }); let there = () => {}; const staged = new Promise((done) => { there = () => done(undefined); });
        engine.insertRows = async (/** @type {any[]} */ ...a) => { if (/^_ny\d+_data$/.test(a[0])) { delete engine.insertRows; there(); await gate; } return Object.getPrototypeOf(engine).insertRows.apply(engine, a); };
        const compared = later.now(x.id); await staged; const asked = before(engine, () => { go(); return compared; });
        try { await recipes[way](x.id); } finally { go(); delete engine.changes; delete engine.insertRows; } await compared;
        const undone = way === 'undo'; assert.ok(asked() > 0, 'asked for its rows'); assert.ok(await x.file() === (undone ? x.was : x.now), way + ': the file'); await later.now(x.id);
        if (await tablesOf(engine) !== (undone ? right.was : right.now)) wrong.push(`${way}: the tables are another file's`);
        if (!(undone ? recipes.canRedo(x.id) : recipes.canUndo(x.id))) { wrong.push(`${way}: no way back`); continue; }
        // And the way back holds, though the tables have been made anew since.
        await recipes[undone ? 'redo' : 'undo'](x.id); await later.now(x.id); if (await tablesOf(engine) !== (undone ? right.now : right.was) || await x.file() !== (undone ? x.now : x.was)) wrong.push(`${way}: gone over again it is another`);
        await datasets.flushSaves(); datasets.close(x.id); assert.equal(await tablesOf((await datasets.ensureOpen(x.id)).engine), undone ? right.now : right.was, 'opened again');
      }
      assert.deepEqual(wrong, []);
      return 'undo, redo';
    } finally { datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 120000);

  test('row steps: tables made anew from a file that a change is taken back from meanwhile are not left as those of the other file (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const later = D.require('data/tables-later'); const rests = [datasets.restFor(1e9), later.restFor(1e9)];
    try {
      const said = []; for (const old of [false, true]) {
      const x = await renamed('annan fil' + (old ? ', äldre steg' : ''), { old, op: 'ifc_prov' }); const { engine } = x.h; const right = await x.read(x.was); const after = await x.read(x.now); later.begin(x.id, await byHand(x.id, (h) => h.engine.run(FORGET)));
      // The whole undo comes while the new tables lie beside the old ones, also one that reads the tables from the file itself: neither waits for the other.
      engine.insertRows = async (/** @type {any[]} */ ...a) => { if (/^_ny\d+_data$/.test(a[0])) { delete engine.insertRows; await recipes.undo(x.id); } return Object.getPrototypeOf(engine).insertRows.apply(engine, a); };
      await later.now(x.id); assert.ok(await x.file() === x.was, 'the file is taken back'); await later.now(x.id);
      const named = (await engine.exec("select namn from data where namn like 'Racke%' order by namn"))[0].values.join(', '); assert.equal(await tablesOf(engine), right, 'the tables say what the file says; they have ' + named + (later.owes(x.id) ? '' : ', and nothing is to be compared')); assert.ok(recipes.canRedo(x.id)); said.push(named);
      await recipes.redo(x.id); await later.now(x.id); assert.ok(await x.file() === x.now && await tablesOf(engine) === after, 'made again');
      } return said.join('; ');
    } finally { datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 120000);

  test('row steps: a change taken back while the whole file is on its way out keeps its way back, and is saved (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const later = D.require('data/tables-later'); const rests = [datasets.restFor(1e9), later.restFor(1e9)];
    try {
      const x = await renamed('hela filen'); const { engine } = x.h; const right = await x.read(x.was);
      // Something nobody followed, so that the file is written whole; the undo begins as it is taken out.
      await engine.run('update data set tagg = tagg where _rowid_ = 1'); datasets.scheduleSave(x.id, 1e8); let undone = /** @type {Promise<any>|null} */ (null); let begun = () => {}; const laid = new Promise((done) => { begun = () => done(undefined); });
      engine.patch = (/** @type {any[]} */ ...a) => { delete engine.patch; const p = engine.patch(...a); p.then(begun, begun); return p; };
      engine.export = async () => { delete engine.export; const bytes = await engine.export(); undone = recipes.undo(x.id); await laid; return bytes; };
      const saved = datasets.saveNow(x.id); const asked = before(engine, () => saved); try { await saved; await undone; } finally { delete engine.changes; delete engine.patch; delete engine.export; }
      assert.ok(asked() > 0, 'asked for its rows'); assert.ok(await x.file() === x.was); assert.ok(recipes.canRedo(x.id), 'it can be made again'); await recipes.redo(x.id); assert.ok(await x.file() === x.now); assert.ok(recipes.canUndo(x.id)); await recipes.undo(x.id);
      await datasets.flushSaves(); datasets.close(x.id); assert.equal(await tablesOf((await datasets.ensureOpen(x.id)).engine), right, 'opened again'); assert.ok(await x.file() === x.was); return 'kept';
    } finally { datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 120000);

  test('row steps: a step whose rows cannot be told is taken back and made again by the whole file, and when that fails too it is said at once (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const later = D.require('data/tables-later'); const rests = [datasets.restFor(1e9), later.restFor(1e9)]; const lost = /** @type {string[]} */ ([]);
    const end = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'way-lost') lost.push(x.action); });
    try {
      const x = await renamed('raderna okända'); const { engine } = x.h; const right = { was: await x.read(x.was), now: await x.read(x.now) }; const blind = () => { engine.changes = async (/** @type {number} */ from, /** @type {boolean} */ take) => (take ? Object.getPrototypeOf(engine).changes.call(engine, from, take) : null); };
      const same = async (/** @type {boolean} */ undone, /** @type {string} */ why) => { assert.ok(await x.file() === (undone ? x.was : x.now), why + ': the file'); assert.equal(await tablesOf(engine), undone ? right.was : right.now, why + ': the tables'); };
      blind(); await recipes.undo(x.id); await same(true, 'undone'); assert.ok(recipes.canRedo(x.id)); await recipes.redo(x.id); await same(false, 'made again'); assert.ok(recipes.canUndo(x.id)); await recipes.undo(x.id); await same(true, 'undone again');
      delete engine.changes; await recipes.redo(x.id); await same(false, 'made again'); assert.deepEqual(lost, [], 'nothing to say'); assert.ok(recipes.canUndo(x.id));
      // A redo by its rows, with the whole file as its way back.
      const y = await renamed('raderna okända igen'); await recipes.undo(y.id); y.h.engine.changes = async (/** @type {number} */ from, /** @type {boolean} */ take) => (take ? Object.getPrototypeOf(y.h.engine).changes.call(y.h.engine, from, take) : null);
      await recipes.redo(y.id); assert.ok(await y.file() === y.now); assert.ok(recipes.canUndo(y.id), 'a way back'); await recipes.undo(y.id); assert.ok(await y.file() === y.was); assert.equal(await tablesOf(y.h.engine), right.was);
      const z = await renamed('ingen väg'); z.h.engine.changes = async (/** @type {number} */ from, /** @type {boolean} */ take) => (take ? Object.getPrototypeOf(z.h.engine).changes.call(z.h.engine, from, take) : null); z.h.engine.laid = async () => null;
      await recipes.undo(z.id); assert.deepEqual(lost, ['undo'], 'said as it happens'); assert.ok(await z.file() === z.was); assert.ok(!recipes.canRedo(z.id)); for (const way of ['undo', 'redo']) assert.ok(!D.t('recipe.way.lost.' + way).startsWith('recipe.'), way); return 'by the whole file';
    } finally { end(); datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 120000);

  test('row steps: a change taken back after the tables were made anew from the file does not lay its rows on those of others, also one that an older version kept (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const later = D.require('data/tables-later'); const rests = [datasets.restFor(1e9), later.restFor(1e9)]; const wrong = /** @type {string[]} */ ([]);
    // Rows that do not stand as a reading of the file numbers them, as after a removal: the first of each table is gone and comes last.
    const holes = async (/** @type {any} */ h) => { for (const t of ['data', '_properties', '_quantities']) await h.engine.run(`update ${t} set _rowid_ = _rowid_ + 100000`).then(() => h.engine.run(`update ${t} set _rowid_ = _rowid_ - 100001 where _rowid_ > 100001`)); };
    try {
      for (const [name, old, remake] of /** @type {Array<[string, boolean, boolean]>} */ ([['ny', false, true], ['äldre', true, true], ['äldre, ej omgjord', true, false], ['orörd', false, false]])) {
        const x = await renamed(name, { old, first: holes }); const { engine } = x.h; const sorted = async (/** @type {any} */ e) => JSON.stringify((await Promise.all(Object.entries(TABLES()).map(async ([t, cols]) => ((await e.exec(`select ${cols.join(', ')} from ${t}`))[0] || { values: [] }).values.map((/** @type {any} */ r) => JSON.stringify(r)).sort()))));
        const right = async (/** @type {string} */ text) => { const d = await read(text, name + ' läst'); return sorted((await datasets.ensureOpen(d)).engine); }; const was = await right(x.was); const now = await right(x.now); assert.equal(await sorted(engine), now, name + ': the change');
        if (remake) { later.begin(x.id, await byHand(x.id, (h) => h.engine.run(FORGET))); assert.equal((await later.now(x.id)).same, false); assert.equal(await sorted(engine), now, name + ': made anew'); }
        for (const way of ['undo', 'redo', 'undo']) {
          let patched = /** @type {any} */ (null); engine.patch = (/** @type {any[]} */ ...a) => { patched = a; return Object.getPrototypeOf(engine).patch.apply(engine, a); }; await recipes[way](x.id); delete engine.patch; const undone = way === 'undo';
          if (await x.file() !== (undone ? x.was : x.now)) wrong.push(`${name}, ${way}: the file`); if (await sorted(engine) !== (undone ? was : now)) wrong.push(`${name}, ${way}: the tables`); if (!(undone ? recipes.canRedo(x.id) : recipes.canUndo(x.id))) wrong.push(`${name}, ${way}: no way back`);
          if (name === 'orörd' && !(patched && patched[1].indexOf('data') < 0)) wrong.push(`${name}, ${way}: not by its rows`);
        }
        await later.now(x.id); await datasets.flushSaves(); datasets.close(x.id); if (await sorted((await datasets.ensureOpen(x.id)).engine) !== was) wrong.push(name + ': opened again');
      }
      assert.deepEqual(wrong, []); return 'four ways';
    } finally { datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 180000);

  test('row steps: what the person has changed by hand in a model\'s tables does not go without a word when an older undo reads them from the file, and is brought back (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const later = D.require('data/tables-later'); const rests = [datasets.restFor(1e9), later.restFor(1e9)]; let said = /** @type {string[]} */ ([]);
    const end = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'hand-lost') said.push(x.action); });
    /** As a cell edited in the table. @param {any} h */
    const edit = async (h) => { await h.engine.run("update data set beskrivning = 'för hand' where _rowid_ = 3"); await datasets.appendLog(h, 'op', { op: 'edit_cell' }); };
    try {
      const x = await renamed('för hand', { old: true, first: edit }); const hand = async () => Number((await x.h.engine.exec("select count(*) from data where beskrivning = 'för hand'"))[0].values[0][0]);
      assert.equal(await hand(), 1); await recipes.undo(x.id); assert.deepEqual(said, ['undo'], 'said as it happens'); assert.equal(await hand(), 0); assert.ok(await x.file() === x.was); await recipes.redo(x.id); assert.equal(await hand(), 1, 'brought back'); assert.ok(await x.file() === x.now);
      // An edit that the file agrees with again, and none at all, are nothing to speak of; nor is a step that goes by its rows.
      said = []; const y = await renamed('för hand, tillbaka', { old: true, first: async (h) => { const [[was]] = (await h.engine.exec('select beskrivning from data where _rowid_ = 3'))[0].values; await edit(h); await h.engine.run('update data set beskrivning = ? where _rowid_ = 3', [was]); } }); await recipes.undo(y.id);
      const z = await renamed('inget för hand', { old: true }); await recipes.undo(z.id); const w = await renamed('för hand, egna rader', { first: edit }); await recipes.undo(w.id); assert.deepEqual(said, []); assert.equal(Number((await w.h.engine.exec("select count(*) from data where beskrivning = 'för hand'"))[0].values[0][0]), 1, 'kept');
      for (const k of ['recipe.hand.lost.undo', 'recipe.hand.lost.redo']) assert.ok(D.t(k) !== k); return 'said once';
    } finally { end(); datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 120000);

  test('row steps: when only what is said of a model is wrong, that is put right and no row gets another number (P-3179)', async (assert) => {
    const datasets = D.require('data/datasets'); const later = D.require('data/tables-later'); const rests = [datasets.restFor(1e9), later.restFor(1e9)]; const id = await read(house().text, 'bara fakta');
    try {
      const h = await datasets.ensureOpen(id); await h.engine.run('update _properties set _rowid_ = _rowid_ + 5000 where _rowid_ = 1'); const numbers = async () => JSON.stringify((await h.engine.exec('select _rowid_, id, namn from _properties order by _rowid_'))[0].values); const was = await numbers(); const entities = h.meta.model.entities;
      const back = await byHand(id, async () => { h.meta.model = Object.assign({}, h.meta.model, { entities: entities + 1 }); await h.engine.run("update _meta set value = ? where key = 'model'", [JSON.stringify(h.meta.model)]); }); later.begin(id, back);
      const got = await later.now(id); assert.deepEqual([got.same, got.where], [false, ['facts: entities']]); assert.equal(await numbers(), was, 'the rows stand where they stood'); assert.equal(h.meta.model.entities, entities); assert.ok(!later.owes(id));
      await datasets.flushSaves(); datasets.close(id); const again = await datasets.ensureOpen(id); assert.equal(again.meta.model.entities, entities, 'and it is saved'); assert.equal(JSON.parse((await again.engine.exec("select value from _meta where key = 'model'"))[0].values[0][0]).entities, entities); return 'the facts alone';
    } finally { datasets.restFor(rests[0]); later.restFor(rests[1]); }
  }, 60000);

  test('row steps: a table dropped and made again alike cannot be told row by row (P-3179)', async (assert) => {
    const e = await opened(); try { await e.execMany(['create table data (a)', 'create table _entities (id)']); await e.run('insert into _entities values (5)'); const { at } = await e.watch(); await e.execMany(['drop table _entities', 'create table _entities (id)']); assert.equal(await e.changes(at), null); return 'null'; } finally { e.terminate(); }
  });

  test('row steps: cleanup', async () => { for (const id of created) await D.require('data/datasets').remove(id).catch(() => {}); });
})();
