// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the SQLite engine (sql.js in a shimmed worker). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { SqliteEngine } = D.require('engines/sqlite');

  test('sqlite: create, query, export and reopen', async (assert) => {
    const engine = new SqliteEngine();
    await engine.start();
    await engine.open();
    const version = await engine.version();
    assert.ok(/^3\./.test(version), 'sqlite version ' + version);
    await engine.run('create table t (id integer primary key, namn text, varde real)');
    const changed = await engine.run('insert into t (namn, varde) values (?, ?), (?, ?)', ['å', 1.5, 'ö', -2]);
    assert.equal(changed, 2);
    const rows = await engine.exec('select namn, varde from t order by id');
    assert.deepEqual(rows[0].columns, ['namn', 'varde']);
    assert.deepEqual(rows[0].values, [['å', 1.5], ['ö', -2]]);
    const bytes = await engine.export();
    assert.ok(bytes.byteLength > 1024, 'export size ' + bytes.byteLength);
    const header = new TextDecoder().decode(new Uint8Array(bytes, 0, 15));
    assert.equal(header, 'SQLite format 3');
    const second = new SqliteEngine();
    await second.start();
    await second.open(bytes);
    const count = await second.exec('select count(*) as n from t');
    assert.equal(count[0].values[0][0], 2);
    await assert.throws(() => second.exec('select * from missing_table'), /no such table/);
    engine.terminate();
    second.terminate();
    return 'sqlite ' + version;
  }, 30000);

  test('sqlite: the engines of many datasets open together, each with a copy of its own of the program', async (assert) => {
    const engines = Array.from({ length: 8 }, () => new SqliteEngine());
    try {
      const got = await Promise.all(engines.map(async (e, i) => { await e.start(); await e.open(); return (await e.exec(`select ${i} as n`))[0].values[0][0]; }));
      assert.deepEqual(got, engines.map((_, i) => i));
    } finally { for (const e of engines) e.terminate(); }
  }, 60000);

  test('sqlite: files come out of the dataset to the byte, small and large, after its memory has grown and after an export (P-3179)', async (assert) => {
    const engine = new SqliteEngine(); await engine.start(); await engine.open(); await engine.run('create table filer (n integer, bytes blob)');
    const made = (/** @type {number} */ size, /** @type {number} */ seed) => { const out = new Uint8Array(size); let x = seed; for (let i = 0; i < size; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; out[i] = x >> 16; } return out; };
    const files = [0, 1, 3, 4097, 1000001, 5000000].map((size, k) => made(size, k + 1)); const alike = (/** @type {Uint8Array} */ a, /** @type {Uint8Array} */ b) => a instanceof Uint8Array && a.length === b.length && a.every((v, i) => v === b[i]);
    const read = async (/** @type {string} */ when) => {
      const [r] = await engine.exec('select bytes, n from filer order by n'); assert.equal(r.values.length, files.length + 1);
      files.forEach((f, k) => assert.ok(alike(r.values[k][0], f), `${when}: the file of ${f.length} bytes`)); assert.equal(r.values[files.length][0], null, when + ': none is none');
    };
    try {
      for (const [k, f] of files.entries()) await engine.run('insert into filer values (?, ?)', [k, f]); await engine.run('insert into filer values (?, null)', [files.length]);
      await read('written'); await engine.run('create table stor as select randomblob(40000000) as b'); await read('its memory grown'); await engine.export(); await read('after an export'); return files.map((f) => f.length).join(', ');
    } finally { engine.terminate(); }
  }, 60000);
})();
