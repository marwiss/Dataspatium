// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** A large delimited file is read beside the page, not on it (P-3157), and gives the same table to the letter as when it is read on the page. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const importer = D.require('io/import'); const csv = D.require('io/importers/csv'); const datasets = D.require('data/datasets');
  const created = /** @type {string[]} */ ([]);
  const COLUMNS = 8;
  /** Some megabytes of text. @param {number} n */
  function big(n) {
    const lines = ['kod;ort;ar;andel;datum;antal;yta;not'];
    for (let i = 0; i < n; i++) lines.push(`${String(100 + (i % 290)).padStart(4, '0')};Ort ${i % 290};${2000 + (i % 25)};${i % 100},${i % 10};2024-01-${String(1 + (i % 28)).padStart(2, '0')};${i};${i * 3},25;"rad ${i}; med tecken"`);
    return lines.join('\r\n') + '\r\n';
  }
  /** The longest time the page could not answer while `work` went on, in ms. @param {() => Promise<any>} work */
  async function longest(work) {
    const channel = new MessageChannel(); let last = performance.now(); let most = 0; let on = true;
    channel.port1.onmessage = () => { const now = performance.now(); most = Math.max(most, now - last); last = now; if (on) channel.port2.postMessage(0); };
    channel.port2.postMessage(0);
    try { const got = await work(); await new Promise((r) => setTimeout(r, 0)); return { got, most }; } finally { on = false; channel.port1.close(); }
  }

  test('csv calm: a file of several megabytes is not parsed on the page, which answers while it is read', async (assert) => {
    const text = big(60000); const file = () => new File([text], 'stor.csv', { type: 'text/csv' });
    await csv.preview(new File(['a;b\n1;2\n'], 'liten.csv'), {});
    const Papa = /** @type {any} */ (globalThis).Papa; const parse = Papa.parse; let most = 0;
    // What the same reading takes in one go on this machine, as a measure for the longest stop.
    const t0 = performance.now(); const table = { columns: [], rows: parse.call(Papa, text, { delimiter: ';', skipEmptyLines: 'greedy' }).data.slice(1) };
    importer.materialize(Object.assign(table, { columns: text.slice(0, text.indexOf('\r')).split(';') }), D.require('data/types').inferColumns(table.columns, table.rows)); const whole = performance.now() - t0;
    Papa.parse = (/** @type {any} */ given, /** @type {any} */ o) => { most = Math.max(most, typeof given === 'string' ? given.length : 0); return parse.call(Papa, given, o); };
    let seen;
    // A stop of the machine's own is no stop of the reading: the calmest of three readings counts.
    try {
      for (let i = 0; i < 3 && !(seen && seen.most < whole / 2); i++) { const now = await longest(() => importer.run(file(), {}, null, 'Lugn')); created.push(now.got.id); if (!seen || now.most < seen.most) seen = now; }
    } finally { Papa.parse = parse; }
    assert.equal(seen.got.rowCount, 60000); assert.equal((await datasets.columns(seen.got.id)).length, COLUMNS);
    assert.ok(most < 600 * 1024, `at most a small text is parsed on the page: ${most} of ${text.length} letters`);
    assert.ok(seen.most < whole / 2, `the longest stop, ${Math.round(seen.most)} ms, is well under the ${Math.round(whole)} ms the reading takes in one go`);
    return `${Math.round(text.length / 1e5) / 10} MB: ${most} letters on the page, longest stop ${Math.round(seen.most)} ms of ${Math.round(whole)}`;
  }, 90000);

  test('csv calm: beside the page and on it a file gives the same table, whatever is odd in it', async (assert) => {
    const latin = (/** @type {string} */ s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
    const files = /** @type {Array<[string, any, any?]>} */ ([
      ['quotes and line breaks in them', 'namn;text\r\nA;"rad ett\r\nrad två"\r\nB;"han sa ""hej"""\r\n'],
      ['a byte order mark', '\ufeffnamn,tal\nA,1\nB,2\n'],
      ['windows-1252', latin('namn;ort\nÅsa;Umeå\nÖrjan;Växjö\n')],
      ['windows-1252 chosen', latin('namn;ort\nÅsa;Umeå\n'), { encoding: 'windows-1252' }],
      ['utf-16', new Uint8Array([0xff, 0xfe, ...Array.from('a;b\n1;å\n').flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])])],
      ['short and long rows', 'a;b;c\n1;2\n1;2;3;4\n;;\n5\n'],
      ['blank rows', 'a\tb\n\n1\t2\n\n\n3\t4\n'],
      ['no heading', '1;2\n3;4\n', { header: false }],
      ['no heading, guessed', '1;2\n3;4\n'],
      ['same and missing headings', 'a;a;;b\n1;2;3;4\n'],
      ['a delimiter of its own', 'a|b\n1;2|3\n', { delimiter: '|' }],
      ['one column', 'ord\nett\ntvå\n'],
      ['exact', 'a;b\n 1 ;"2 "\n\n;\n\'3;4\n', { exact: true }],
      ['apostrophes', "a;b\n'0123;'x\n1;2\n"],
      ['only a heading', 'a;b\n'],
      ['a stray quote', 'a;b\n1;"två\n3;4\n'],
    ]);
    const had = csv.limits.page;
    try {
      for (const [what, bytes, options] of files) {
        const file = () => new File([bytes], 'prov.csv');
        csv.limits.page = Infinity; const page = await csv.parse(file(), options || {});
        csv.limits.page = 0; const beside = await csv.parse(file(), options || {});
        assert.deepEqual(beside, page, what);
      }
      const text = big(12000); csv.limits.page = Infinity; const page = await csv.parse(new File([text], 'p.csv'), {});
      csv.limits.page = 0; const beside = await csv.parse(new File([text], 'p.csv'), {});
      assert.equal(JSON.stringify(beside), JSON.stringify(page), 'rows in several portions');
      const specs = () => D.require('data/types').inferColumns(page.columns, page.rows);
      assert.equal(JSON.stringify(await importer.materializeInTurns(beside, specs())), JSON.stringify(importer.materialize(page, specs())), 'the typed rows, in turns and at once');
    } finally { csv.limits.page = had; }
    return files.length + ' files';
  }, 60000);

  test('csv calm: typed and taken in a portion at a time, a file gives the dataset it gave when all was typed first', async (assert) => {
    const rows = 12000; const lines = ['nr;tal;blandat;kod;tid;ja']; for (let i = 0; i < rows; i++) lines.push([i, `${i},5`, i === rows - 2 ? 'ord' : i, i === rows - 5 ? '0123' : i, `2024-01-0${1 + (i % 9)}T10:00:00${i % 2 ? 'Z' : '+01:00'}`, i % 7 ? 'ja' : ''].join(';')); const text = lines.join('\n');
    const read = () => csv.parse(new File([text], 'delar.csv'), {}); const specs = (/** @type {any} */ x) => D.require('data/types').inferColumns(x.columns, x.rows.slice(0, 100)).map((/** @type {any} */ c) => Object.assign({ include: c.name !== 'ja' }, c, c.name === 'kod' ? { asked: true, type: 'date' } : {}));
    const all = await read(); const one = importer.materialize(all, specs(all)); const a = await datasets.create({ name: 'Hel', columns: one.columns, rows: one.rows, source: { kind: 'file' }, importOptions: { x: 1 } }); created.push(a.id);
    const kept = await read(); const table = Object.assign({}, kept); const two = await importer.intoDataset(table, specs(table), {}, { name: 'Delar', source: { kind: 'file' }, importOptions: { x: 1 } }); created.push(two.meta.id);
    assert.equal(two.meta.rowCount, rows); assert.deepEqual(two.meta.importOptions, a.importOptions); assert.equal(kept.rows.length, rows); assert.ok(kept.rows.every(Boolean), 'the table given keeps its rows'); assert.equal(table.rows.length, 0, 'and is not held');
    assert.deepEqual(await datasets.columns(two.meta.id), await datasets.columns(a.id)); const content = async (/** @type {string} */ id) => JSON.stringify(await datasets.allRows(id));
    const got = await content(two.meta.id); assert.ok(got.length > rows * 20, String(got.length)); assert.ok(got === await content(a.id), 'the same rows'); assert.deepEqual(importer.notesOf([two.typed]), importer.notesOf([one]), 'the same is said'); assert.ok(importer.notesOf([one]).length > 0, 'something is said');
    // One that fails on the way leaves nothing behind.
    const append = datasets.appendImportRows; let ids = (await datasets.list()).length; let asked = 0; datasets.appendImportRows = async (/** @type {any[]} */ ...x) => { if (++asked === 2) throw new Error('full'); return append(...x); };
    try { const again = await read(); await importer.intoDataset(again, specs(again), {}, { name: 'Halv' }); assert.ok(false, 'it should fail'); } catch (err) { assert.equal(/** @type {any} */ (err).message, 'full'); } finally { datasets.appendImportRows = append; }
    assert.equal((await datasets.list()).length, ids); return got.length + ' letters';
  }, 60000);

  test('csv calm: without the worker the file is read on the page', async (assert) => {
    const had = csv.limits.page; const create = D.workers.create; let asked = 0;
    try {
      csv.limits.page = 0; D.workers.create = () => { asked += 1; throw new Error('no worker here'); };
      assert.deepEqual((await csv.parse(new File(['a;b\n1;2\n'], 'prov.csv'), {})).rows, [['1', '2']]); assert.equal(asked, 1);
    } finally { D.workers.create = create; csv.limits.page = had; }
    return 'ok';
  });

  test('csv calm: cleanup', async () => { for (const id of created) await datasets.remove(id, { quiet: true }).catch(() => {}); return 'ok'; });
})();
