// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the phase 7 formats: XML, JSON-stat files, SQLite, ODS, the portable folder (with an in-memory
 * directory standing in for File System Access) and SPSS, Parquet, RDS and PX through R.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const importer = D.require('io/import');
  const exporter = D.require('io/export');
  const datasets = D.require('data/datasets');
  const workspace = D.require('data/workspace');
  const folder = D.require('platform/storage/folder');
  const sqlite = D.require('engines/sqlite');
  const rFormats = D.require('io/importers/r-formats');
  const created = [];
  const CSV = 'kommun;kod;befolkning;andel;datum;aktiv\r\nStockholm;0180;984748;9,37;2024-12-31;ja\r\nGöteborg;1480;596841;5,68;2024-12-31;nej\r\nMalmö;1280;362133;3,45;2024-12-31;ja\r\n';
  const TYPES = ['text', 'text', 'integer', 'number', 'date', 'boolean'];
  async function baseDataset(name) {
    const meta = await importer.run(new File([CSV], 'formattest.csv', { type: 'text/csv' }), {}, null, name);
    created.push(meta.id);
    return meta;
  }
  const XML = '<?xml version="1.0" encoding="UTF-8"?>\n<kommuner uppdaterad="2025-01-01">\n'
    + '  <kommun kod="0180"><namn>Stockholm</namn><befolkning>984748</befolkning><lage><lan>Stockholms län</lan></lage></kommun>\n'
    + '  <kommun kod="1480"><namn>Göteborg</namn><befolkning>596841</befolkning><lage><lan>Västra Götalands län</lan></lage></kommun>\n'
    + '  <kommun kod="1280"><namn>Malmö</namn><befolkning>362133</befolkning><lage><lan>Skåne län</lan></lage></kommun>\n</kommuner>\n';

  test('formats: XML import finds the repeated element and flattens attributes and nested elements', async (assert) => {
    const file = new File([XML], 'kommuner.xml', { type: 'application/xml' });
    const p = await importer.preview(file, {});
    assert.equal(p.importer, 'xml');
    assert.equal(p.recordTag, 'kommun');
    assert.deepEqual(p.columns, ['kod', 'namn', 'befolkning', 'lage.lan']);
    assert.deepEqual(p.inferred.map((c) => c.type), ['text', 'text', 'integer', 'text']);
    const meta = await importer.run(file, {}, null, 'XML-kommuner');
    created.push(meta.id);
    assert.equal(meta.rowCount, 3);
    const rows = await datasets.query(meta.id, { orderBy: 'befolkning', dir: 'desc' });
    assert.deepEqual(rows[0], ['0180', 'Stockholm', 984748, 'Stockholms län']);
    const root = await importer.preview(file, { recordTag: 'kommuner' });
    assert.equal(root.totalRows, 1, 'the root element can be chosen as the record');
    return p.columns.join(',');
  });

  test('formats: XML export re-imports with identical values and types', async (assert) => {
    const meta = await baseDataset('XML-rundtur');
    const { blob, filename } = await exporter.exportDataset(meta.id, 'xml');
    assert.ok(filename.endsWith('.xml'), filename);
    const text = await blob.text();
    assert.ok(text.startsWith('<?xml') && text.includes('<rad>') && text.includes('<kommun>Göteborg</kommun>'), text.slice(0, 300));
    const p = await importer.preview(new File([text], filename, { type: 'application/xml' }), {});
    assert.equal(p.recordTag, 'rad', 'rows win over the column list: ' + JSON.stringify(p.pathSuggestions));
    const back = await importer.run(new File([text], filename, { type: 'application/xml' }), {}, null, 'XML tillbaka');
    created.push(back.id);
    assert.equal(back.rowCount, 3);
    const cols = await datasets.columns(back.id);
    assert.deepEqual(cols.map((c) => c.name), ['kommun', 'kod', 'befolkning', 'andel', 'datum', 'aktiv']);
    assert.deepEqual(cols.map((c) => c.type), TYPES);
    assert.deepEqual(await datasets.query(back.id, { orderBy: 'kommun' }), await datasets.query(meta.id, { orderBy: 'kommun' }));
  });

  test('formats: ODS export re-imports with identical values and types', async (assert) => {
    const meta = await baseDataset('ODS-rundtur');
    const { blob, filename } = await exporter.exportDataset(meta.id, 'ods');
    assert.ok(filename.endsWith('.ods'), filename);
    assert.equal(blob.type, 'application/vnd.oasis.opendocument.spreadsheet');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.equal(String.fromCharCode(bytes[0], bytes[1]), 'PK', 'ODS is a ZIP container');
    const back = await importer.run(new File([blob], filename), {}, null, 'ODS tillbaka');
    created.push(back.id);
    assert.equal(back.rowCount, 3);
    const cols = await datasets.columns(back.id);
    assert.deepEqual(cols.map((c) => c.type), TYPES);
    assert.deepEqual(await datasets.query(back.id, { orderBy: 'kommun' }), await datasets.query(meta.id, { orderBy: 'kommun' }));
  }, 40000);

  test('formats: JSON-stat files become one row per cell', async (assert) => {
    const stat = {
      version: '2.0', class: 'dataset', label: 'Folkmängd', id: ['region', 'tid'], size: [2, 2],
      dimension: {
        region: { label: 'region', category: { index: { '0180': 0, '1480': 1 }, label: { '0180': 'Stockholm', '1480': 'Göteborg' } } },
        tid: { label: 'år', category: { index: { 2020: 0, 2021: 1 }, label: { 2020: '2020', 2021: '2021' } } },
      },
      value: [975551, 978770, 583056, 587549],
    };
    const file = new File([JSON.stringify(stat)], 'folkmangd.json', { type: 'application/json' });
    const p = await importer.preview(file, {});
    assert.equal(p.importer, 'json');
    assert.ok(p.jsonStat, 'detected as JSON-stat');
    assert.equal(p.totalRows, 4);
    const meta = await importer.run(file, {}, null, 'JSON-stat');
    created.push(meta.id);
    const rows = await datasets.query(meta.id);
    assert.equal(rows.length, 4);
    const flat = rows.flat().map(String);
    assert.ok(flat.includes('Stockholm') && flat.includes('975551') && flat.includes('2021'), JSON.stringify(rows));
    const plain = await importer.preview(new File([JSON.stringify([{ a: 1 }, { a: 2 }])], 'plain.json'), {});
    assert.ok(!plain.jsonStat, 'a plain array takes the ordinary path');
    return p.columns.join(',');
  });

  test('formats: SQLite import reads a plain table with declared types and restores a Dataspatium file', async (assert) => {
    const engine = new sqlite.SqliteEngine();
    await engine.start();
    await engine.open();
    await engine.run('create table kommuner (kod text, namn text, befolkning integer, andel real)');
    await engine.run('insert into kommuner values (?, ?, ?, ?)', ['0180', 'Stockholm', 984748, 9.37]);
    await engine.run('insert into kommuner values (?, ?, ?, ?)', ['1480', 'Göteborg', 596841, 5.68]);
    await engine.run('insert into kommuner values (?, ?, ?, ?)', ['1280', 'Malmö', 362133, 3.45]);
    const bytes = await engine.export();
    engine.terminate();
    const file = new File([bytes], 'kommuner.db', { type: 'application/vnd.sqlite3' });
    const p = await importer.preview(file, {});
    assert.equal(p.importer, 'sqlite');
    assert.deepEqual(p.tables, ['kommuner']);
    assert.equal(p.dataspatium, false);
    assert.deepEqual(p.inferred.map((c) => c.type), ['text', 'text', 'integer', 'number']);
    const meta = await importer.run(file, {}, null, 'SQLite-tabell');
    created.push(meta.id);
    assert.equal(meta.rowCount, 3);
    assert.deepEqual((await datasets.query(meta.id, { orderBy: 'kod' }))[0], ['0180', 'Stockholm', 984748, 9.37]);
    // A Dataspatium file (tables data, _columns, _meta, _log) comes back with its metadata.
    const own = await baseDataset('SQLite-egen');
    const ownFile = new File([await datasets.exportBytes(own.id)], 'egen.sqlite');
    const p2 = await importer.preview(ownFile, {});
    assert.equal(p2.dataspatium, true);
    assert.equal(p2.datasetName, 'SQLite-egen');
    assert.deepEqual(p2.columns, ['kommun', 'kod', 'befolkning', 'andel', 'datum', 'aktiv']);
    const restored = await importer.run(ownFile, {}, null, 'SQLite-egen kopia');
    created.push(restored.id);
    assert.ok(restored.id !== own.id, 'a new id since the original still exists');
    assert.equal(restored.name, 'SQLite-egen kopia');
    assert.deepEqual((await datasets.columns(restored.id)).map((c) => c.type), TYPES);
    assert.deepEqual(await datasets.query(restored.id, { orderBy: 'kommun' }), await datasets.query(own.id, { orderBy: 'kommun' }));
  }, 40000);

  /** In-memory stand-in for a FileSystemDirectoryHandle (the subset platform/storage/folder uses). */
  function memoryDirectory(name) {
    const files = new Map(); const dirs = new Map();
    const concat = (chunks) => { const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0)); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; };
    return {
      kind: 'directory', name,
      async getDirectoryHandle(n, opts = {}) { if (!dirs.has(n)) { if (!opts.create) throw new DOMException('Not found: ' + n, 'NotFoundError'); dirs.set(n, memoryDirectory(n)); } return dirs.get(n); },
      async getFileHandle(n, opts = {}) {
        if (!files.has(n)) { if (!opts.create) throw new DOMException('Not found: ' + n, 'NotFoundError'); files.set(n, new Uint8Array(0)); }
        return {
          kind: 'file', name: n,
          async getFile() { return new File([files.get(n)], n); },
          async createWritable() {
            const chunks = [];
            return { async write(d) { chunks.push(d instanceof Uint8Array ? d : new Uint8Array(await new Blob([d]).arrayBuffer())); }, async close() { files.set(n, concat(chunks)); } };
          },
        };
      },
      async removeEntry(n) { if (!files.delete(n) && !dirs.delete(n)) throw new DOMException('Not found: ' + n, 'NotFoundError'); },
      async *entries() { for (const [n, d] of dirs) yield [n, d]; for (const [n] of files) yield [n, { kind: 'file', name: n }]; },
      async queryPermission() { return 'granted'; },
    };
  }

  test('formats: portable folder saves the workspace as files, reloads missing datasets and prunes removed ones', async (assert) => {
    const root = memoryDirectory('Dataspatium-mapp');
    const meta = await baseDataset('Mapptest');
    const first = await workspace.saveToFolder(root);
    assert.ok(first.written >= 1, 'wrote ' + first.written);
    const paths = await folder.listFiles(root);
    assert.ok(paths.includes('manifest.json'), paths.join(','));
    assert.ok(paths.includes(`datasets/${meta.id}.sqlite`), paths.join(','));
    const manifest = JSON.parse(new TextDecoder().decode(await folder.readFile(root, 'manifest.json')));
    assert.ok(manifest.datasets.some((d) => d.id === meta.id && d.name === 'Mapptest'), 'manifest lists the dataset');
    const second = await workspace.saveToFolder(root);
    assert.equal(second.written, 0, 'unchanged datasets are not rewritten');
    // Remove the dataset from the workspace and get it back from the folder, with the same id.
    await datasets.remove(meta.id);
    created.splice(created.indexOf(meta.id), 1);
    const loaded = await workspace.loadFromFolder(root);
    assert.equal(loaded.imported.length, 1);
    assert.equal(loaded.imported[0].id, meta.id);
    created.push(meta.id);
    assert.equal((await datasets.query(meta.id)).length, 3);
    const again = await workspace.loadFromFolder(root);
    assert.equal(again.imported.length, 0, 'loading again skips what exists');
    assert.ok(again.existing >= 1);
    // Removing the dataset and saving prunes its file.
    await datasets.remove(meta.id);
    created.splice(created.indexOf(meta.id), 1);
    const pruned = await workspace.saveToFolder(root);
    assert.ok(pruned.removed >= 1, 'removed ' + pruned.removed);
    assert.ok(!(await folder.listFiles(root)).includes(`datasets/${meta.id}.sqlite`), 'file pruned');
    assert.ok(!folder.supported() || typeof globalThis.showDirectoryPicker === 'function');
    return paths.join(', ');
  }, 40000);

  test('formats via R: SPSS, Parquet and RDS round trips keep values and types', async (assert) => {
    const meta = await baseDataset('R-rundtur');
    const results = {};
    for (const fmt of ['sav', 'parquet', 'rds']) {
      const { blob, filename } = await exporter.exportDataset(meta.id, fmt);
      assert.ok(blob.size > 100, `${fmt}: ${blob.size} bytes`);
      const back = await importer.run(new File([blob], filename), {}, null, `R-rundtur ${fmt}`);
      created.push(back.id);
      assert.equal(back.rowCount, 3, fmt + ' rows');
      const cols = await datasets.columns(back.id);
      assert.deepEqual(cols.map((c) => c.name), ['kommun', 'kod', 'befolkning', 'andel', 'datum', 'aktiv'], fmt + ' columns');
      const rows = await datasets.query(back.id, { orderBy: 'kommun' });
      assert.equal(rows[0][0], 'Göteborg', fmt);
      assert.equal(rows[0][1], '1480', fmt + ': kod stays text');
      assert.equal(Number(rows[0][2]), 596841, fmt);
      assert.ok(Math.abs(Number(rows[0][3]) - 5.68) < 1e-9, fmt + ' andel ' + rows[0][3]);
      assert.equal(rows[0][4], '2024-12-31', fmt + ' date');
      results[fmt] = cols.map((c) => c.type).join('/');
    }
    assert.equal(results.parquet, TYPES.join('/'));
    assert.equal(results.rds, TYPES.join('/'));
    // SPSS has no logical type and stores all numbers as doubles.
    assert.ok(/^text\/text\/(integer|number)\/number\/date\/(integer|number)$/.test(results.sav), 'sav types ' + results.sav);
    return JSON.stringify(results);
  }, 300000);

  test('formats via R: a column name SPSS cannot hold is made one it can, and stays as the label', async (assert) => {
    const meta = await importer.run(new File(['Ort;Energi (kWh);2 år\nUmeå;12,5;1\nLuleå;3;2\n'], 'namn.csv'), {}, null, 'SPSS-namn');
    created.push(meta.id);
    for (const fmt of ['sav', 'dta']) {
      const { blob, filename } = await exporter.exportDataset(meta.id, fmt);
      const back = await importer.run(new File([blob], filename), {}, null, 'SPSS-namn ' + fmt);
      created.push(back.id);
      const cols = await datasets.columns(back.id);
      assert.deepEqual(cols.slice(0, 2).map((c) => c.name), ['Ort', 'Energi_kWh'], fmt + ' names');
      assert.ok(/^v_2_/.test(cols[2].name), fmt + ' begins with a letter: ' + cols[2].name);
      assert.equal(cols[1].label, 'Energi (kWh)', fmt + ' label');
    }
  }, 300000);

  // ---- GeoParquet (PLAN 12 c) ----
  /** A Parquet file's frame around a footer: PAR1, (no data), the footer, its length and PAR1. @param {Uint8Array} footer */
  function parquetAround(footer) {
    const out = new Uint8Array(4 + footer.length + 8);
    out.set([0x50, 0x41, 0x52, 0x31], 0); out.set(footer, 4);
    new DataView(out.buffer).setUint32(4 + footer.length, footer.length, true);
    out.set([0x50, 0x41, 0x52, 0x31], 8 + footer.length);
    return out;
  }
  /** A footer in Thrift's compact protocol: version, a schema with one element (skipped), and the key-value metadata. */
  function footerWith(pairs) {
    const enc = new TextEncoder(); const b = [];
    const str = (x) => { const u = enc.encode(x); let n = u.length; while (n >= 0x80) { b.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } b.push(n); b.push(...u); };
    b.push(0x15, 0x04); // 1: version i32 2
    b.push(0x19, 0x1c, 0x48); str('x'); b.push(0x15, 0x02, 0x00); // 2: schema, one element: name (4), num_children (5)
    b.push(0x39, (pairs.length << 4) | 0x0c); // 5: key_value_metadata, a list of structs
    for (const [k, v] of pairs) { b.push(0x18); str(k); b.push(0x18); str(v); b.push(0x00); }
    b.push(0x00);
    return new Uint8Array(b);
  }
  const GEO = (encoding, crs) => JSON.stringify({ version: '1.1.0', primary_column: 'geom', columns: { geom: Object.assign({ encoding, geometry_types: ['Point', 'Polygon'] }, crs === undefined ? {} : { crs }) } });
  const SWEREF = { type: 'ProjectedCRS', name: 'SWEREF99 TM', id: { authority: 'EPSG', code: 3006 } };

  test('formats: a GeoParquet footer is read for its metadata, its system and its encoding, without R (PLAN 12 c)', async (assert) => {
    const meta = rFormats.footerMetadata(footerWith([['ARROW:schema', 'abc'], ['geo', GEO('WKB', SWEREF)]]));
    assert.deepEqual(Object.keys(meta), ['ARROW:schema', 'geo']);
    const geo = await rFormats.geoOf(new File([parquetAround(footerWith([['geo', GEO('WKB', SWEREF)]]))], 'hus.parquet'));
    assert.ok(geo && geo.primary === 'geom', JSON.stringify(geo));
    assert.equal(rFormats.crsOfColumn(geo.columns.geom), 'EPSG:3006');
    assert.equal(rFormats.crsOfColumn({ encoding: 'WKB' }), 'EPSG:4326', 'no crs is OGC:CRS84');
    assert.equal(rFormats.crsOfColumn({ crs: null }), '', 'a crs of null is unknown');
    assert.equal(rFormats.crsOfColumn({ crs: { id: { authority: 'OGC', code: 'CRS84' } } }), 'EPSG:4326');
    assert.equal(rFormats.crsOfColumn({ crs: { type: 'CompoundCRS', components: [{ id: { authority: 'EPSG', code: 3006 } }, { id: { authority: 'EPSG', code: 5613 } }] } }), 'EPSG:3006');
    assert.equal(await rFormats.geoOf(new File([parquetAround(footerWith([['pandas', '{}']]))], 'tabell.parquet')), null, 'plain Parquet');
    assert.equal(await rFormats.geoOf(new File(['PAR1 inte en parquetfil'], 'trasig.parquet')), null, 'not Parquet');
    const p = await importer.preview(new File([parquetAround(footerWith([['geo', GEO('WKB', SWEREF)]]))], 'hus.parquet'), {});
    assert.ok(p.viaR && p.geo === true && p.crs === 'EPSG:3006', JSON.stringify(p));
    let err = null;
    try { await rFormats.geoTable(new File([parquetAround(footerWith([['geo', GEO('point', SWEREF)]]))], 'punkter.parquet')); } catch (e) { err = e; }
    assert.ok(err && err.message === D.t('import.err.geoparquet.encoding', { column: 'geom', encoding: 'point' }), 'GeoArrow encodings are refused before R starts: ' + (err && err.message));
    return 'ok';
  });

  test('formats via R: a GeoParquet file is a map layer with its geometry as GeoJSON and its system kept (PLAN 12 c)', async (assert) => {
    const bridge = D.require('data/r-bridge').bridge;
    const hex = (bytes) => Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');
    const wkb = (type, rings) => {
      const pts = type === 1 ? rings[0] : rings.flat();
      const size = 5 + (type === 3 ? 4 + rings.length * 4 : 0) + pts.length * 16;
      const dv = new DataView(new ArrayBuffer(size)); let at = 0;
      dv.setUint8(at, 1); dv.setUint32(at + 1, type, true); at += 5;
      if (type === 3) { dv.setUint32(at, rings.length, true); at += 4; }
      for (const ring of (type === 3 ? rings : [rings[0]])) {
        if (type === 3) { dv.setUint32(at, ring.length, true); at += 4; }
        for (const [x, y] of ring) { dv.setFloat64(at, x, true); dv.setFloat64(at + 8, y, true); at += 16; }
      }
      return hex(new Uint8Array(dv.buffer));
    };
    const point = wkb(1, [[[319000, 6399000]]]);
    const square = wkb(3, [[[319010, 6399010], [319020, 6399010], [319020, 6399020], [319010, 6399020], [319010, 6399010]]]);
    const code = [
      'suppressPackageStartupMessages(library(nanoparquet))',
      'h <- function(s) as.raw(strtoi(substring(s, seq(1, nchar(s), 2), seq(2, nchar(s), 2)), 16L))',
      'df <- data.frame(namn = c("Brunnen", "Tomten"), hojd = c(12.5, 14))',
      'df$geom <- list(h("' + point + '"), h("' + square + '"))',
      'nanoparquet::write_parquet(df, "/tmp/geo-test.parquet", metadata = c(geo = ' + JSON.stringify(GEO('WKB', SWEREF)) + '))',
    ].join('\n');
    const res = await bridge.run(code);
    const error = res.entries.find((e) => e.kind === 'error');
    assert.ok(!error, error ? error.text : 'written');
    const bytes = await bridge.readFile('/tmp/geo-test.parquet');
    await bridge.removeFile('/tmp/geo-test.parquet');
    const file = new File([bytes], 'brunnar.parquet');
    const geo = await rFormats.geoOf(file);
    assert.ok(geo && geo.primary === 'geom', 'nanoparquet keeps the key geo');
    const meta = await importer.run(file, {}, null, 'GeoParquet-test');
    created.push(meta.id);
    assert.equal(meta.rowCount, 2);
    const cols = await datasets.columns(meta.id);
    assert.deepEqual(cols.map((c) => c.name), ['namn', 'hojd', 'geom'], 'a name the map knows is kept');
    const rows = await datasets.query(meta.id, { orderBy: 'namn' });
    assert.deepEqual(JSON.parse(rows[0][2]), { type: 'Point', coordinates: [319000, 6399000] });
    const poly = JSON.parse(rows[1][2]);
    assert.ok(poly.type === 'Polygon' && poly.coordinates[0].length === 5 && poly.coordinates[0][2][0] === 319020, rows[1][2]);
    assert.equal(Number(rows[0][1]), 12.5);
    const full = await datasets.get(meta.id);
    assert.equal(full.importOptions && full.importOptions.crs, 'EPSG:3006', 'the system is kept as the import option');
    assert.ok(D.require('viz/leaflet').layerFor(cols, full), 'a map layer');
    return 'ok';
  }, 300000);

  const PX = ['CHARSET="ANSI";', 'AXIS-VERSION="2000";', 'CODEPAGE="utf-8";', 'LANGUAGE="sv";', 'DECIMALS=0;', 'SUBJECT-AREA="Befolkning";',
    'SUBJECT-CODE="BE";', 'MATRIX="BE0101TEST";', 'TITLE="Folkmängd efter region och år";', 'CONTENTS="Folkmängd";', 'UNITS="antal";',
    'STUB="region";', 'HEADING="år";', 'VALUES("region")="Stockholm","Göteborg";', 'VALUES("år")="2020","2021";', 'DATA=', '975551 978770', '583056 587549;'].join('\r\n') + '\r\n';

  test('formats via R: a PX file (SCB) imports as a long table with Swedish labels intact', async (assert) => {
    const file = new File([PX], 'be0101test.px');
    const p = await importer.preview(file, {});
    assert.equal(p.importer, 'r');
    assert.ok(p.viaR && p.pkg === 'pxR', JSON.stringify(p));
    const utf8 = new TextDecoder().decode(rFormats.pxToUtf8(new TextEncoder().encode(PX)));
    assert.ok(/CODEPAGE="utf-8";/.test(utf8) && utf8.includes('Göteborg'), utf8.slice(0, 120));
    const latin = rFormats.pxToUtf8(new Uint8Array([...new TextEncoder().encode('CHARSET="ANSI";\nTITLE="'), 0xe5, 0xe4, 0xf6, ...new TextEncoder().encode('";\n')]));
    assert.ok(new TextDecoder().decode(latin).includes('TITLE="åäö"'), 'ANSI files are decoded as Windows-1252');
    const meta = await importer.run(file, {}, null, 'PX-test');
    created.push(meta.id);
    assert.equal(meta.rowCount, 4);
    const cols = await datasets.columns(meta.id);
    assert.deepEqual(cols.map((c) => c.name).sort(), ['region', 'value', 'år'].sort());
    const rows = await datasets.query(meta.id, { orderBy: 'value', dir: 'desc' });
    const top = rows[0].map(String);
    assert.ok(top.includes('Stockholm') && top.includes('2021') && top.includes('978770'), JSON.stringify(rows));
    return cols.map((c) => c.name + ':' + c.type).join(', ');
  }, 240000);

  test('formats: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* already removed */ } }
    assert.ok(true);
    return created.length + ' datasets removed';
  });
})();
