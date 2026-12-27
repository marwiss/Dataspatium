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

  test('csv calm: typed while it is still read, a file gives the dataset it gave when all was read first, also when a type does not hold', async (assert) => {
    const n = 40000; const pad = 'x'.repeat(40); const file = (/** @type {(i: number) => any[]} */ row, head = 'a;b;c;d') => [head].concat(Array.from({ length: n }, (_x, i) => row(i).join(';'))).join('\n') + '\n';
    const cases = /** @type {Array<[string, string, any?, any?]>} */ ([
      ['plain', file((i) => [i, `${i},5`, pad, '2024-01-02'])],
      ['a word late', file((i) => [i === n - 3 ? 'ord' : i, i, pad, 1])],
      ['a decimal early and late', file((i) => [i === 40 || i === n - 3 ? '1,5' : i, i, pad, 1])],
      ['a leading zero late', file((i) => [i === n - 9 ? '0123' : i, i, pad, 1])],
      ['zones, one written late', file((i) => [i === n - 5 ? '2024-01-01T10:00:00+02:00' : '2024-01-01T10:00:00Z', i, pad, 1])],
      ['a time without a zone late', file((i) => [i === n - 5 ? '2024-01-01T10:00:00' : '2024-01-01T10:00:00+01:00', i, pad, 1])],
      ['empty first', file((i) => [i < n / 2 ? '' : i, i, pad, 1])],
      ['a quote over several rows, blank and short rows', file((i) => (i % 9000 === 7 ? ['"rad\n\n;två ""x"""', i, pad] : i % 11000 === 3 ? [''] : [i, i, pad, 1]))],
      ['a quote never closed', file((i) => [i === n / 2 ? '"öppen' : i, i, pad, 1])],
      ['no header', file((i) => [i, i, pad, 1], '1;2;3;4;5'), { header: false }],
      ['asked types and a column left out', file((i) => [i % 900 ? i : 'ord', i, pad, 1]), {}, [{ name: 'a', type: 'integer', asked: true }, { name: 'b', type: 'text' }, { name: 'c', type: 'text', include: false }, { name: 'd', type: 'boolean' }]],
    ]);
    const had = csv.limits.page; const append = datasets.appendImportRows; const end = datasets.finishImport; const said = [];
    try {
      for (const [what, text, options = {}, specs] of cases) {
        const f = () => new File([text], 'fall.csv', { lastModified: 1 }); const ask = () => (specs ? specs.map((/** @type {any} */ c) => Object.assign({ include: true }, c)) : null);
        csv.limits.page = Infinity; const page = await csv.parse(f(), options); csv.limits.page = 0; assert.ok(JSON.stringify(await csv.parse(f(), options)) === JSON.stringify(page), what + ': the table');
        csv.limits.page = Infinity; const one = await importer.run(f(), options, ask(), 'Fall'); created.push(one.id);
        const rows = new Map(); let kept = null; datasets.appendImportRows = (/** @type {any} */ h, /** @type {any[]} */ r) => { rows.set(h, (rows.get(h) || 0) + r.length); return append(h, r); }; datasets.finishImport = (/** @type {any} */ h, /** @type {any[]} */ ...x) => { kept = h; return end(h, ...x); };
        csv.limits.page = 0; let two; try { two = await importer.run(f(), options, ask(), 'Fall'); } finally { datasets.appendImportRows = append; datasets.finishImport = end; } created.push(two.id);
        const sameOf = async (/** @type {any} */ m) => JSON.stringify([m.rowCount, m.columnCount, m.importOptions, m.importNotes || null, m.source, (await datasets.columns(m.id)), await datasets.allRows(m.id)]);
        assert.ok(await sameOf(two) === await sameOf(one), what + ': the dataset'); assert.equal(rows.get(kept), one.rowCount, what); said.push(`${what}: ${rows.size > 1 ? 'typed again' : 'typed once'}`);
        for (const m of [one, two]) await datasets.remove(m.id, { quiet: true });
      }
      // Which of them is typed again depends on how far the reading had come; that both ways are tried does not.
      assert.ok(said[0].endsWith('once') && said.some((x) => x.endsWith('again')), 'both ways were gone: ' + said.join('; '));
    } finally { csv.limits.page = had; datasets.appendImportRows = append; datasets.finishImport = end; }
    return said.join('; ');
  }, 180000);

  test('csv calm: where the page stops the longest while 300 000 rows are read, told in the log', async (assert) => {
    const text = big(300000); const idb = D.require('platform/storage/idb'); const steps = /** @type {Array<[number, string]>} */ ([]); const mark = (/** @type {string} */ what) => { steps.push([performance.now(), what]); };
    const back = /** @type {Array<() => void>} */ ([]); const follow = (/** @type {any} */ of, /** @type {string} */ name) => { const real = of[name]; of[name] = async (/** @type {any[]} */ ...x) => { mark(name); try { return await real.apply(of, x); } finally { mark(name + ' done'); } }; back.push(() => { of[name] = real; }); };
    for (const name of ['createEmpty', 'appendImportRows', 'finishImport']) follow(datasets, name); follow(idb, 'saveBlob');
    const channel = new MessageChannel(); let last = performance.now(); let on = true; const stops = /** @type {Array<[number, number]>} */ ([]);
    channel.port1.onmessage = () => { const now = performance.now(); if (now - last > 30) stops.push([last, now - last]); last = now; if (on) channel.port2.postMessage(0); };
    try {
      const file = new File([text], 'stopp.csv'); await new Promise((r) => setTimeout(r, 200)); const t0 = last = performance.now(); mark('read'); channel.port2.postMessage(0); const meta = await importer.run(file, {}, null, 'Stopp'); created.push(meta.id); const all = performance.now() - t0; assert.equal(meta.rowCount, 300000);
      const where = (/** @type {[number, number]} */ s) => `${Math.round(s[1])} ms at ${Math.round(s[0] - t0)}, after ${(steps.filter((x) => x[0] <= s[0]).pop() || [0, 'nothing'])[1]}, within it ${steps.filter((x) => x[0] > s[0] && x[0] <= s[0] + s[1]).map((x) => x[1]).join(' + ') || 'nothing'}`;
      const told = `${Math.round(all)} ms; ${stops.length} stops over 30 ms: ${stops.sort((a, b) => b[1] - a[1]).slice(0, 8).map(where).join('; ')}`; console.log('DATASPATIUM-LOG: csv stops ' + told); return told;
    } finally { on = false; channel.port1.close(); for (const f of back) f(); }
  }, 90000);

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
