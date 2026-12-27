// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for ZIP and gzip with contents the app does not know by their name (io/archive, io/import-pipeline zipKind, unpack and
 * recognise; PLAN 12 c), on small archives made here: a ZIP of a CSV, a MIF with its MID, a picture the app does not read, a file
 * without an extension, a folder, the Mac's own files and a file over the limit, packed with deflate and stored; a Dataspatium
 * bundle, a shapefile ZIP (read whole as before) and gzip files of a CSV and of JSON without a name. Inhämta sorts a dropped ZIP
 * as a folder and imports the chosen files each through the normal pipeline.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const archive = D.require('io/archive');
  const importer = D.require('io/import');
  const pipeline = D.require('io/import-pipeline');
  const zip = D.require('platform/storage/zip');
  const datasets = D.require('data/datasets');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const CSV = 'kommun;invanare\nUmeå;130000\nLuleå;79000\nKiruna;22000\n';
  const MIF = 'Version 300\nDelimiter ","\nColumns 1\n  Namn Char(10)\nData\nPoint 18.07 59.33\n';
  const MID = '"Punkt"\n';
  const JSON_TEXT = JSON.stringify([{ a: 1, b: 'x' }, { a: 2, b: 'y' }]);
  const files = (level) => zip.createZip({
    'leverans/tabell.csv': CSV, 'leverans/kartor/lager.mif': MIF, 'leverans/kartor/lager.mid': MID, 'leverans/foto.heic': new Uint8Array([1, 2, 3]),
    'leverans/utan-namn': JSON_TEXT, 'leverans/tom/': new Uint8Array(0), '__MACOSX/leverans/._tabell.csv': new Uint8Array([0]), 'leverans/stor.csv': 'a;b\n' + '1;2\n'.repeat(2000),
  }, { level });
  const gzip = async (text) => new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

  test('archive: a ZIP of other files is listed, and the files the app reads are unpacked and sorted as a folder', async (assert) => {
    for (const level of [6, 0]) {
      const file = new File([await files(level)], 'leverans.zip');
      assert.equal(await pipeline.zipKind(file), 'unknown', 'level ' + level);
      const list = await archive.entries(file);
      assert.equal(list.find((e) => e.path === 'leverans/tabell.csv').method, level ? 8 : 0);
      const before = archive.limits.entry;
      let sorted;
      try { archive.limits.entry = 4096; sorted = await pipeline.sortFiles([file]); } finally { archive.limits.entry = before; }
      const by = Object.fromEntries(sorted.groups.map((g) => [g.files[0].name, g]));
      assert.deepEqual(Object.keys(by).sort(), ['lager.mif', 'tabell.csv', 'utan-namn.json'], 'level ' + level + ': ' + Object.keys(by).join());
      assert.equal(by['tabell.csv'].importer, 'csv');
      assert.equal(by['lager.mif'].importer, 'mif', 'the MID went with its MIF');
      assert.equal(by['utan-namn.json'].importer, 'json', 'a file without an extension is recognised by its contents');
      assert.equal(/** @type {any} */ (by['tabell.csv'].files[0]).dmPath, 'leverans/leverans/tabell.csv', 'its path under the ZIP\'s name');
      assert.equal(await by['tabell.csv'].files[0].text(), CSV, 'unpacked as it was');
      const left = Object.fromEntries(sorted.skipped.map((s) => [s.name, s.reason]));
      assert.deepEqual(left, { 'leverans/foto.heic': 'unread', 'leverans/stor.csv': 'size' }, 'the folder and the Mac\'s files without a word: ' + JSON.stringify(left));
    }
    const zipped = new File([await files(6)], 'leverans.zip');
    const refused = await importer.preview(zipped, {}).then(() => '', (err) => err.message);
    assert.equal(refused, t('import.err.zip.many', { name: 'leverans.zip' }), 'asked for as one file, it says so');
    return 'ok';
  });

  test('archive: a bundle goes where bundles go, and the ZIPs read whole stay as they were', async (assert) => {
    const bundle = new File([await zip.createZip({ 'manifest.json': JSON.stringify({ app: 'Dataspatium', kind: 'bundle', format: 2 }), 'datasets/x.sqlite': new Uint8Array([1]) })], 'paket.zip');
    assert.equal(await pipeline.zipKind(bundle), 'bundle');
    const other = new File([await zip.createZip({ 'manifest.json': JSON.stringify({ app: 'Annat' }), 'a.csv': CSV })], 'annat.zip');
    assert.equal(await pipeline.zipKind(other), 'unknown', 'another program\'s manifest');
    const shp = new File([await zip.createZip({ 'vagar.shp': new Uint8Array(100), 'vagar.dbf': new Uint8Array(10) })], 'vagar.zip');
    assert.equal(await pipeline.zipKind(shp), null, 'a shapefile ZIP is read whole');
    assert.equal(await pipeline.zipKind(new File([CSV], 'falsk.zip')), null, 'no ZIP at all');
    return 'ok';
  });

  test('archive: a bundle or a package from the field that lost its name is known by its manifest.json, and another program\'s is not', async (assert) => {
    const rows = await zip.createZip({ 'manifest.json': JSON.stringify({ kind: 'field-rows', version: 1, name: 'Träd', formId: 'f1', rows: [] }) });
    const form = await zip.createZip({ 'manifest.json': JSON.stringify({ kind: 'field-form', version: 1, name: 'Träd', form: { id: 'f1', title: 'Träd', fields: [] } }) });
    const bundle = await zip.createZip({ 'manifest.json': JSON.stringify({ app: 'Dataspatium', kind: 'bundle', format: 2 }), 'datasets/x.sqlite': new Uint8Array([1]) });
    // Renamed to a plain .zip: the rows and the form go where bundles go, as a bundle always did.
    assert.deepEqual([await pipeline.zipKind(new File([rows], 'Träd-rader.zip')), await pipeline.zipKind(new File([form], 'formular (1).zip'))], ['bundle', 'bundle'], 'by the manifest, not the name');
    // Without an extension: recognised as a ZIP by its manifest.json, then known as the app's.
    for (const [bytes, name] of [[rows, 'rader'], [form, 'formular'], [bundle, 'paket']]) {
      const found = await pipeline.recognise(new File([bytes], name));
      assert.ok(/\.zip$/.test(found.name) && await pipeline.zipKind(found) === 'bundle', name + ' as ' + found.name);
    }
    // Another program's ZIP with a manifest.json and nothing else the app knows is still a folder of files.
    const other = await pipeline.recognise(new File([await zip.createZip({ 'manifest.json': JSON.stringify({ app: 'Annat' }), 'a.csv': CSV })], 'annat'));
    assert.ok(/\.zip$/.test(other.name) && await pipeline.zipKind(other) === 'unknown', 'another program\'s manifest: ' + other.name);
    return 'ok';
  });

  test('zip: a file that would become far larger than it is when unpacked is not unpacked, large ordinary ones are, and it is said in words (P-3225)', async (assert) => {
    const before = Object.assign({}, zip.limits); const bytes = async (/** @type {any} */ x) => new Uint8Array(await x.arrayBuffer());
    const fails = (/** @type {any} */ x, /** @type {any} */ o) => zip.readZip(x, o).then(() => null, (err) => err);
    // Much alike in it: thousands of times smaller packed. The other is like a model, some ten times smaller.
    const flat = await bytes(await zip.createZip({ 'a.txt': new Uint8Array(300000), 'b.txt': new Uint8Array(300000), 'c.txt': 'kort' }));
    const lines = Array.from({ length: 6000 }, (_, i) => `#${i}=IFCCARTESIANPOINT((${(i * 7919) % 10007}.,${(i * 104729) % 9973}.,0.));`).join('\n'); const model = await bytes(await zip.createZip({ 'hus.ifc': lines }));
    try {
      Object.assign(zip.limits, { free: 400000 });
      const err = await fails(flat); assert.ok(err && err.tooLarge && err.message === t('import.err.zip.large', { packed: Math.ceil(flat.length / 1024) + ' kB', max: '391 kB' }), String(err && err.message));
      assert.deepEqual(Object.keys(await zip.readZip(flat, { filter: (/** @type {any} */ e) => e.name !== 'b.txt' })), ['a.txt', 'c.txt'], 'only what is unpacked counts');
      Object.assign(zip.limits, { free: 1000 }); assert.ok(lines.length > 100000 && zip.text((await zip.readZip(model))['hus.ifc']) === lines, 'a model of its ordinary size is above what is free, and is read');
      Object.assign(zip.limits, { most: 100000 }); assert.ok((await fails(model)).tooLarge, 'but nothing is above the most');
      // What restores a workspace and reads issues passes the words on instead of calling it another kind of file.
      const [workspace, bcf] = await D.ensure(['import'], () => [D.require('data/workspace'), D.require('data/bcf-xml')]); for (const run of [() => workspace.inspect(new Blob([model])), () => bcf.read(model)]) assert.equal(await run().then(() => '', (/** @type {any} */ e) => e.message), (await fails(model)).message);
    } finally { Object.assign(zip.limits, before); }
    assert.equal(Object.keys(await zip.readZip(flat)).length, 3, 'a small file is never asked about'); assert.deepEqual([zip.limits.free, zip.limits.ratio, zip.limits.most], [536870912, 100, 4294967296]);
    // The size in the file's own list is the room an entry gets: one that says too little gives no more than it said.
    const less = flat.slice(); const v = new DataView(less.buffer); let at = less.length - 22; while (v.getUint32(at, true) !== 0x06054b50) at--; v.setUint32(v.getUint32(at + 16, true) + 24, 10, true); const got = await zip.readZip(less); assert.deepEqual([got['a.txt'].length, got['a.txt'].buffer.byteLength], [10, 10]);
    return 'ok';
  });

  test('archive: a gzip file is the file inside it, recognised by its name or its contents', async (assert) => {
    const p = await importer.preview(new File([await gzip(CSV)], 'kommuner.csv.gz'), {});
    assert.equal(p.importer, 'csv');
    assert.deepEqual(p.columns, ['kommun', 'invanare']);
    assert.equal(p.dataRows.length, 3);
    const nameless = await importer.preview(new File([await gzip(JSON_TEXT)], 'svar.gz'), {});
    assert.ok(nameless.importer === 'json' && nameless.recognised === 'JSON', nameless.importer + ' ' + nameless.recognised);
    const meta = await importer.run(new File([await gzip(CSV)], 'kommuner.csv.gz'), {}, null, null);
    created.push(meta.id);
    assert.equal(meta.name, 'kommuner');
    assert.equal(meta.rowCount, 3);
    const bad = await importer.preview(new File([new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3])], 'trasig.csv.gz'), {}).then(() => '', (err) => err.message);
    assert.equal(bad, t('import.err.gz', { name: 'trasig.csv.gz' }));
    const before = archive.limits.entry;
    try {
      archive.limits.entry = 16;
      const large = await importer.preview(new File([await gzip(CSV)], 'stor.csv.gz'), {}).then(() => '', (err) => err.message);
      assert.equal(large, t('import.err.gz.large', { max: '1 kB' }));
    } finally { archive.limits.entry = before; }
    return 'ok';
  });

  test('archive: Inhämta sorts a dropped ZIP as a folder and imports the chosen files', async (assert) => {
    const file = new File([await files(6)], 'leverans.zip');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.activate('inhamta');
      const known = new Set(shell.store.get().datasets.map((d) => d.id));
      const dz = await waitFor(() => root.querySelector('dm-dropzone'), 3000, 'the drop zone');
      dz.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
      await waitFor(() => root.querySelectorAll('.dm-sort-row').length === 4, 15000, 'the files of the ZIP');
      assert.ok(root.textContent.includes('leverans/foto.heic'), 'what is not read is named');
      const run = Array.from(root.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('import.sort.run'));
      /** @type {HTMLElement} */ (run.querySelector('button')).click();
      await waitFor(() => root.querySelector('.dm-success'), 30000, 'the result');
      const made = await waitFor(() => { const list = shell.store.get().datasets.filter((d) => !known.has(d.id)); return list.length >= 4 ? list : null; }, 10000, 'the datasets');
      for (const d of made) created.push(d.id);
      assert.deepEqual(made.map((d) => d.name).sort(), ['lager', 'stor', 'tabell', 'utan namn'], made.map((d) => d.name).join());
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return 'ok';
  }, 60000);

  test('archive: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
