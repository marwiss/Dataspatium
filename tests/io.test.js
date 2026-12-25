// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for importers, the dataset service, exporters (round trips) and workspace backup. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const importer = D.require('io/import');
  const exporter = D.require('io/export');
  const datasets = D.require('data/datasets');
  const workspace = D.require('data/workspace');
  const zip = D.require('platform/storage/zip');

  const CSV = 'kommun;kod;befolkning;andel;datum;aktiv\r\nStockholm;0180;984748;9,37;2024-12-31;ja\r\nGöteborg;1480;596841;5,68;2024-12-31;nej\r\nMalmö;1280;362133;3,45;2024-12-31;ja\r\n';
  const created = [];

  test('import: CSV preview infers Swedish types and keeps municipality codes as text', async (assert) => {
    const file = new File([CSV], 'befolkning.csv', { type: 'text/csv' });
    const p = await importer.preview(file, {});
    assert.equal(p.importer, 'csv');
    assert.equal(p.delimiter, ';');
    assert.equal(p.header, true);
    assert.deepEqual(p.columns, ['kommun', 'kod', 'befolkning', 'andel', 'datum', 'aktiv']);
    assert.deepEqual(p.inferred.map((c) => c.type), ['text', 'text', 'integer', 'number', 'date', 'boolean']);
    assert.equal(p.inferred[3].decimal, 'comma');
    return p.inferred.map((c) => c.type).join(',');
  });

  test('import: CSV to dataset, query, stats, save and reopen', async (assert) => {
    const file = new File([CSV], 'befolkning.csv', { type: 'text/csv' });
    const meta = await importer.run(file, {}, null, 'Testbefolkning');
    created.push(meta.id);
    assert.equal(meta.rowCount, 3);
    assert.equal(meta.columnCount, 6);
    const rows = await datasets.query(meta.id, { orderBy: 'befolkning', dir: 'desc' });
    assert.deepEqual(rows.map((r) => r[0]), ['Stockholm', 'Göteborg', 'Malmö']);
    assert.equal(rows[0][1], '0180', 'kod keeps its leading zero');
    assert.equal(rows[0][3], 9.37);
    assert.equal(rows[0][5], 1);
    assert.equal(await datasets.count(meta.id, { search: 'malm' }), 1);
    const stats = await datasets.columnStats(meta.id, 'befolkning');
    assert.equal(stats.total, 3); assert.equal(stats.min, 362133); assert.equal(stats.max, 984748);
    const listed = await datasets.list();
    assert.ok(listed.some((d) => d.id === meta.id), 'listed in IndexedDB');
    datasets.close(meta.id);
    // Two callers that open the dataset at the same time (a scheduled save and a view) share one handle.
    const [first, second] = await Promise.all([datasets.ensureOpen(meta.id), datasets.ensureOpen(meta.id)]);
    assert.ok(first === second, 'one handle for concurrent opens');
    const again = await datasets.query(meta.id, { limit: 1 });
    assert.equal(again[0][0], 'Stockholm');
    const log = await datasets.log(meta.id);
    assert.equal(log[0].action, 'import');
    await datasets.updateMeta(meta.id, { name: 'Testbefolkning 2' });
    assert.equal((await datasets.get(meta.id)).name, 'Testbefolkning 2');
  }, 30000);

  test('export: CSV (Excel profile) and JSON round trip', async (assert) => {
    const id = created[0];
    assert.ok(id, 'dataset from previous test');
    const csvBlob = await exporter.toCsv(id, { delimiter: ';', decimal: 'comma', bom: true });
    const head = new Uint8Array(await csvBlob.slice(0, 3).arrayBuffer());
    assert.deepEqual(Array.from(head), [0xef, 0xbb, 0xbf], 'UTF-8 BOM');
    const text = await csvBlob.text(); // Blob.text() strips the BOM
    assert.ok(text.startsWith('kommun;kod;'), 'header');
    assert.ok(text.includes('Stockholm;0180;984748;9,37;2024-12-31;true'), text.split('\r\n')[1]);
    const back = await importer.run(new File([csvBlob], 'export.csv'), {}, null, 'Återimport');
    created.push(back.id);
    const rows = await datasets.query(back.id, { orderBy: 'kommun' });
    const cols = await datasets.columns(back.id);
    assert.deepEqual(cols.map((c) => c.type), ['text', 'text', 'integer', 'number', 'date', 'boolean']);
    assert.deepEqual(rows[2], ['Stockholm', '0180', 984748, 9.37, '2024-12-31', 1]);
    const json = JSON.parse(await (await exporter.toJson(id)).text());
    assert.equal(json.length, 3); assert.equal(json[0].aktiv, true); assert.equal(json[0].kod, '0180');
  }, 30000);

  test('export: CSV puts an apostrophe before text a spreadsheet would run as a formula, never before numbers (CSV injection)', async (assert) => {
    const safe = exporter.csvSafe;
    for (const s of ['=SUM(A1:A2)', '+1+cmd', '-2+3', '@SUM(1)', '\t=1', '\r=1', '=HYPERLINK("http://x.example","y")']) assert.equal(safe(s), "'" + s, JSON.stringify(s));
    for (const s of ['-5', '+1,5', '-2.5e3', '-', '=', 'Stockholm', 'a=b', '', '–']) assert.equal(safe(s), s, 'unchanged: ' + JSON.stringify(s));
    const blob = await exporter.tableBlob([{ name: 'namn', type: 'text' }, { name: 'tal', type: 'number' }, { name: '=rubrik' }], [['=1+1', -2, '@x'], ['-3', 4.5, 'ok']], 'csv', { delimiter: ';', decimal: 'comma' });
    const text = await blob.text();
    assert.equal(text, "namn;tal;'=rubrik\r\n'=1+1;-2;'@x\r\n-3;4,5;ok\r\n", 'text guarded, numbers as they are');
    return 'ok';
  });

  test('export: Excel round trip keeps numbers, dates and booleans', async (assert) => {
    const id = created[0];
    const blob = await exporter.toXlsx(id);
    assert.ok(blob.size > 2000, 'xlsx size ' + blob.size);
    const file = new File([blob], 'export.xlsx');
    const p = await importer.preview(file, {});
    assert.equal(p.importer, 'excel');
    assert.deepEqual(p.sheets, ['Data']);
    const meta = await importer.run(file, {}, null, 'Excel-återimport');
    created.push(meta.id);
    const cols = await datasets.columns(meta.id);
    assert.deepEqual(cols.map((c) => c.type), ['text', 'text', 'integer', 'number', 'date', 'boolean']);
    const rows = await datasets.query(meta.id, { orderBy: 'kommun' });
    assert.deepEqual(rows[2], ['Stockholm', '0180', 984748, 9.37, '2024-12-31', 1]);
  }, 30000);

  test('import: JSON records, nested objects and NDJSON', async (assert) => {
    const records = JSON.stringify({ meta: { x: 1 }, data: [{ kommun: 'Umeå', info: { kod: '2480', andel: 1.3 }, taggar: ['a', 'b'] }, { kommun: 'Luleå', info: { kod: '2580', andel: 0.8 } }] });
    const p = await importer.preview(new File([records], 'data.json'), {});
    assert.deepEqual(p.columns, ['kommun', 'info.kod', 'info.andel', 'taggar']);
    assert.deepEqual(p.inferred.map((c) => c.type), ['text', 'integer', 'number', 'text']);
    const nd = '{"a":1,"b":"x"}\n{"a":2,"b":"y"}\n';
    const p2 = await importer.preview(new File([nd], 'data.ndjson'), {});
    assert.equal(p2.dataRows.length, 2);
    assert.deepEqual(p2.columns, ['a', 'b']);
  });

  test('import: pasted tab-separated text', async (assert) => {
    const meta = await importer.runText('namn\tvärde\nA\t1,5\nB\t2', {}, null, 'Inklistrat');
    created.push(meta.id);
    const rows = await datasets.query(meta.id);
    assert.deepEqual(rows, [['A', 1.5], ['B', 2]]);
  });

  test('import: every extension an importer reads by the file\'s name is in the table of formats and in the file picker of Inhämta', async (assert) => {
    const formats = D.require('io/formats');
    const pipeline = D.require('io/import-pipeline');
    // The extensions the importers read (detect in src/io/importers/), written out, so that one they stop reading shows here, with
    // the table's own and some that no importer reads today (so that one that starts to read them has to be in the table).
    const EXTENSIONS = ['csv', 'tsv', 'txt', 'tab', 'dat', 'fwf', 'prn', 'xlsx', 'xlsm', 'xls', 'xlsb', 'ods', 'fods', 'dbf', 'slk', 'sylk', 'dif', 'wk1', 'wk3', 'wk4',
      'wks', 'wq1', 'wq2', 'wb1', 'wb2', 'wb3', 'qpw', 'html', 'htm', 'xhtml', 'md', 'markdown', 'docx', 'tex', 'json', 'ndjson', 'jsonl', 'geojson', 'topojson', 'kml',
      'kmz', 'gpx', 'xml', 'sqlite', 'sqlite3', 'db', 's3db', 'gpkg', 'sql', 'shp', 'zip', 'sav', 'zsav', 'por', 'dta', 'sas7bdat', 'xpt', 'px', 'rds', 'rda', 'RData',
      'parquet', 'mdb', 'accdb', 'pdf', 'odt', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'tif', 'tiff', 'gtiff', 'qgs', 'qgz', 'bcf', 'bcfzip', 'graphml', 'gexf', 'cypher', 'cql',
      'cyp', 'ifc', 'ifczip', 'ifcxml', 'ifcjson', 'ifcx', 'dxf', 'obj', 'stl', 'ply', 'e57', 'las', 'laz', 'gltf', 'glb', 'usdz', 'usd', 'usda', 'usdc', 'dae', '3mf', 'geojsonl', 'geojsons', 'geojsonseq', 'gml'];
    const OTHERS = ['ids', 'citygml', 'cityjson', 'landxml', 'las', 'laz', 'e57', 'osm', 'pbf', 'fgb', 'mif', 'asc', 'xyz', 'svg', 'heic', 'gltf', 'glb', 'obj', 'stl', 'dwg', 'rtf', 'pptx', 'epub', 'yaml', 'toml', 'gz', 'prj', 'shx', 'cpg'];
    const importers = D.moduleNames().filter((n) => n.startsWith('io/importers/')).map((n) => D.require(n)).filter((m) => typeof m.detect === 'function');
    const byName = (ext) => new File([''], 'x.' + ext);
    const candidates = Array.from(new Set(EXTENSIONS.concat(formats.extensions(), OTHERS)));
    const read = candidates.filter((ext) => importers.some((m) => m.detect(byName(ext))));
    assert.deepEqual(EXTENSIONS.filter((ext) => !read.includes(ext)), [], 'every extension of the list is read by an importer');
    const table = new Set(formats.extensions());
    assert.deepEqual(read.filter((ext) => !table.has(ext.toLowerCase())), [], 'read by an importer but not in the table of formats (io/formats)');
    // Each format's own extensions go to its importer: the one the name picks (io/import importerFor), or the BCF and QGIS readers
    // that Inhämta asks before it; a format recognised by its contents shares its extension with another and is not asked here.
    const PROFILES = D.require('data/kinds').PROFILES;
    const ids = new Set();
    for (const f of formats.FORMATS) {
      assert.ok(!ids.has(f.id), 'one post per format: ' + f.id); ids.add(f.id);
      assert.ok(formats.GROUPS.includes(f.group), f.id + ': a group of its own purpose');
      assert.ok(f.kind === '' || PROFILES[f.kind], f.id + ': a kind of data/kinds');
      assert.ok(formats.nameOf(f) && !formats.nameOf(f).startsWith('import.'), f.id + ': a name');
      if (f.content) continue;
      for (const ext of f.ext) {
        const file = byName(ext);
        const got = f.importer === 'bcf' || f.importer === 'qgis' ? (D.require('io/importers/' + f.importer).detect(file) ? f.importer : '') : pipeline.importerFor(file).id;
        assert.equal(got, f.importer, `${f.id}: .${ext} goes to ${f.importer}`);
      }
    }
    // The drop zone of Inhämta, as the app draws it.
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    let accept = '';
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.activate('inhamta');
      const t0 = performance.now();
      while (!root.querySelector('.dm-center dm-dropzone') && performance.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 30));
      const zone = root.querySelector('.dm-center dm-dropzone');
      assert.ok(zone, 'the drop zone of Inhämta');
      accept = (zone && zone.getAttribute('accept')) || '';
    } finally { root.remove(); }
    const offered = new Set(accept.toLowerCase().split(',').map((x) => x.trim()));
    assert.deepEqual(read.filter((ext) => !offered.has('.' + ext.toLowerCase())), [], 'read by an importer but not offered by the file picker');
    assert.deepEqual(formats.extensions().filter((ext) => !offered.has('.' + ext)), [], 'in the table but not offered by the file picker');
    assert.ok(offered.has('.prj') && offered.has('.dbf'), 'a shapefile\'s parts can be picked with it');
    return read.length + ' extensions, ' + formats.FORMATS.length + ' formats';
  });

  test('presets: the bundled example dataset imports with the right types', async (assert) => {
    const preset = D.require('presets').examples[0];
    const meta = await importer.runPreset(preset);
    created.push(meta.id);
    assert.equal(meta.rowCount, 290);
    const cols = await datasets.columns(meta.id);
    assert.deepEqual(cols.map((c) => [c.name, c.type]), [['kommunkod', 'text'], ['kommun', 'text'], ['lanskod', 'text'], ['lan', 'text'], ['ar', 'integer'], ['folkmangd', 'integer'], ['landareal_km2', 'number']]);
    const stats = await datasets.columnStats(meta.id, 'folkmangd');
    assert.equal(stats.sum, 10587710);
    assert.equal(meta.source.publisher.slice(0, 3), 'SCB');
  }, 30000);

  test('workspace: backup to ZIP and restore adds the datasets back', async (assert) => {
    const before = (await datasets.list()).length;
    const { blob, count } = await workspace.backup();
    assert.equal(count, before);
    const entries = await zip.readZip(blob);
    assert.ok(entries['manifest.json'], 'manifest present');
    const manifest = JSON.parse(zip.text(entries['manifest.json']));
    assert.equal(manifest.datasets.length, before);
    const result = await workspace.restore(blob);
    assert.equal(result.imported.length, before);
    for (const m of result.imported) created.push(m.id);
    assert.equal((await datasets.list()).length, before * 2);
  }, 60000);

  test('cleanup: remove test datasets', async (assert) => {
    for (const id of created) await datasets.remove(id);
    const left = (await datasets.list()).filter((d) => created.includes(d.id));
    assert.equal(left.length, 0);
    return created.length + ' removed';
  });
})();
