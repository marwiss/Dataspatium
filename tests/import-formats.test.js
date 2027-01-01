// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Filer and Klistra in in Inhämta (PLAN 12 c and d): the formats by group under the drop zone from the table of formats
 * (io/formats), Välj mapp under Fler alternativ, folders dropped with a stubbed webkitGetAsEntry (a folder with folders in it and a
 * shapefile with its parts), the list of Klistra in by group, and pasted JSON, XML, HTML, STEP and Markdown read as the format and
 * kind they are. tests/io.test.js keeps the table with the importers, tests/sniff.test.js the list of Klistra in with io/sniff.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const formats = D.require('io/formats');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const kinds = D.require('data/kinds');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  const button = (root, text) => Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.textContent.trim() === text);
  const click = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
  /** The groups and formats of a dm-kv list as the person reads them. */
  const listed = (kv) => ({ groups: Array.from(kv.querySelectorAll('dt')).map((e) => e.textContent), formats: Array.from(kv.querySelectorAll('dd')).map((e) => e.textContent) });
  const expected = (groups) => ({ groups: groups.map((g) => t('import.formats.group.' + g.group)), formats: groups.map((g) => g.formats.map(formats.nameOf).join(', ')) });

  /** A polygon shapefile (type 5) with one ring, and a dBASE III table (as in tests/maps.test.js). */
  function buildShp(ring) {
    const contentLen = 4 + 32 + 4 + 4 + 4 + ring.length * 16;
    const out = new Uint8Array(100 + 8 + contentLen); const dv = new DataView(out.buffer);
    dv.setInt32(0, 9994, false); dv.setInt32(24, out.length / 2, false); dv.setInt32(28, 1000, true); dv.setInt32(32, 5, true);
    let p = 100; dv.setInt32(p, 1, false); dv.setInt32(p + 4, contentLen / 2, false); p += 8;
    dv.setInt32(p, 5, true); p += 4;
    const xs = ring.map((c) => c[0]); const ys = ring.map((c) => c[1]);
    dv.setFloat64(p, Math.min(...xs), true); dv.setFloat64(p + 8, Math.min(...ys), true); dv.setFloat64(p + 16, Math.max(...xs), true); dv.setFloat64(p + 24, Math.max(...ys), true); p += 32;
    dv.setInt32(p, 1, true); dv.setInt32(p + 4, ring.length, true); dv.setInt32(p + 8, 0, true); p += 12;
    for (const [x, y] of ring) { dv.setFloat64(p, x, true); dv.setFloat64(p + 8, y, true); p += 16; }
    return out;
  }
  function buildDbf(name, value) {
    const length = 10; const headerLength = 32 + 32 + 1; const recordLength = 1 + length;
    const out = new Uint8Array(headerLength + recordLength + 1); const dv = new DataView(out.buffer);
    out[0] = 0x03; dv.setUint32(4, 1, true); dv.setUint16(8, headerLength, true); dv.setUint16(10, recordLength, true);
    for (let k = 0; k < name.length; k++) out[32 + k] = name.charCodeAt(k);
    out[32 + 11] = 'C'.charCodeAt(0); out[32 + 16] = length; out[64] = 0x0d;
    out.fill(0x20, headerLength, headerLength + recordLength);
    out.set(new TextEncoder().encode(value), headerLength + 1);
    out[out.length - 1] = 0x1a;
    return out;
  }
  const PRJ = 'PROJCS["SWEREF99_TM",GEOGCS["GCS_SWEREF99",DATUM["D_SWEREF99",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],UNIT["Meter",1.0]]';
  const RING = [[600000, 6500000], [600000, 6501000], [601000, 6501000], [601000, 6500000], [600000, 6500000]];

  test('import formats: Inhämta lists what it reads by group under the drop zone, and Välj mapp is under Fler alternativ', async (assert) => {
    await withApp(async (shell, root) => {
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      assert.equal(zone.getAttribute('accept'), formats.accept() + ',.dwg,.ipynb', 'the picker offers the table of formats, DWG, which the user\'s own converter reads (P-493), and Jupyter notebooks');
      assert.ok(zone.textContent.includes(t('import.drop')), 'files and folders can be dropped');
      const list = await waitFor(() => root.querySelector('.dm-center [data-import-formats]'), 3000, 'the formats');
      const fold = /** @type {HTMLDetailsElement} */ (list.closest('details')); assert.ok(!fold.open && fold.querySelector('summary').textContent === t('import.formats.which'), 'folded (P-2396)');
      const listedHere = (f) => D.require('data/country').shows('format:' + f.id); const groups = formats.grouped(listedHere); // a format of one country's package shows with that country (P-2797)
      assert.deepEqual(groups.map((g) => g.group), ['models', 'plans', 'geo', 'tables', 'databases', 'stats', 'documents', 'images', 'graphs', 'archives'], 'by purpose, in order');
      assert.deepEqual(listed(list), expected(groups));
      const shown = listed(list).formats;
      assert.ok(['IFC', 'IFCZIP', 'DXF'].every((n) => shown[0].includes(n)), 'the building models: ' + shown[0]);
      assert.ok(['GeoJSON', 'KML', 'GPX', 'GeoPackage', 'GeoTIFF'].every((n) => shown[2].includes(n)), 'geodata and maps: ' + shown[2]);
      // Välj en mapp stands on the page, beside the linked file; the box for a text is under Fler alternativ (I1).
      const more = /** @type {HTMLDetailsElement} */ (root.querySelector('.dm-center details.dm-more[data-import-more]'));
      assert.ok(more && more.querySelector('summary').textContent === t('common.more'), 'Fler alternativ');
      const folders = Array.from(root.querySelectorAll('.dm-center dm-button')).filter((b) => b.textContent.trim() === t('import.folder'));
      assert.equal(folders.length, 1, 'one Välj mapp');
      assert.ok(!more.contains(folders[0]) && more.contains(root.querySelector('.dm-center dm-input[type="textarea"]')), 'a folder in sight, the box for a text folded');
      assert.ok(!more.open, 'folded until it is opened');
    });
    return 'ok';
  }, 30000);

  test('import formats: dropped folders are read whole with the folders in them, and a shapefile\'s parts go with its .shp', async (assert) => {
    const fileEntry = (file) => ({ isFile: true, isDirectory: false, name: file.name, file: (ok) => ok(file) });
    /** A folder whose reader gives its entries in two parts, then an empty one. */
    const dirEntry = (name, children) => ({ isFile: false, isDirectory: true, name, createReader: () => { const parts = [children.slice(0, 1), children.slice(1)]; let i = 0; return { readEntries: (ok) => ok(parts[i++] || []) }; } });
    const karta = dirEntry('karta', [new File([buildShp(RING)], 'rutor.shp'), new File([buildDbf('NAMN', 'Ruta')], 'rutor.dbf'), new File([PRJ], 'rutor.prj'), new File([new Uint8Array(100)], 'rutor.shx'), new File(['UTF-8'], 'rutor.cpg')].map(fileEntry));
    const texter = dirEntry('texter', [fileEntry(new File(['# Anteckning\n\nText om rutan.\n'], 'anteckning.md'))]);
    const folder = dirEntry('Undersökning', [fileEntry(new File(['kommun;antal\nLund;1\nUmeå;2\n'], 'punkter.csv')), karta, texter]);
    const loose = new File(['x;y\n1;2\n3;4\n'], 'extra.csv');
    await withApp(async (shell, root) => {
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      const got = new Promise((resolve) => zone.addEventListener('dm-files', (e) => resolve(/** @type {any} */ (e).detail.files), { once: true }));
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', { value: { files: [loose], items: [{ webkitGetAsEntry: () => folder }, { webkitGetAsEntry: () => fileEntry(loose) }] } });
      zone.dispatchEvent(drop);
      const files = await got;
      assert.deepEqual(files.map((f) => f.dmPath), ['Undersökning/punkter.csv', 'Undersökning/karta/rutor.shp', 'Undersökning/karta/rutor.dbf', 'Undersökning/karta/rutor.prj',
        'Undersökning/karta/rutor.shx', 'Undersökning/karta/rutor.cpg', 'Undersökning/texter/anteckning.md', 'extra.csv'], 'every file, in the folders below too');
      // Inhämta sorts them: the shapefile with its parts as one, each table and the document.
      await waitFor(() => root.querySelectorAll('.dm-center .dm-sort-row').length === 4, 8000, 'four rows');
      assert.ok(!root.textContent.includes('rutor.prj') && !root.textContent.includes('rutor.dbf'), 'the parts are neither datasets nor unread');
      const sorted = await importer.sortFiles(files);
      assert.deepEqual(sorted.groups.map((g) => [g.importer, g.files.map((f) => f.name).join(' ')]), [['documents', 'anteckning.md'], ['csv', 'punkter.csv'], ['shapefile', 'rutor.shp'], ['csv', 'extra.csv']]);
      assert.deepEqual(sorted.skipped.map((f) => f.name), [], 'nothing left unread');
      const p = await importer.preview(sorted.groups[2].files[0], {});
      assert.deepEqual(p.columns, ['NAMN', 'geometry_type', 'geometry'], 'the attributes of the dbf beside it');
      assert.equal(p.crs, 'SWEREF99_TM', 'the coordinate system of the prj beside it');
      assert.equal(p.dataRows[0][0], 'Ruta');
    });
    return 'ok';
  }, 30000);

  test('import formats: what is pasted on the page is taken in as if it were dropped there, and an address waits for Hämta (I1)', async (assert) => {
    await withApp(async (shell, root) => {
      shell.activate('inhamta'); const zone = () => root.querySelector('.dm-center dm-dropzone');
      await waitFor(zone, 5000, 'the page');
      const paste = (text, files = [], at = zone()) => { const e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: { getData: () => text, files, items: [] } }); at.dispatchEvent(e); return e.defaultPrevented; };
      const again = async () => { shell.modes.get('inhamta').openSource('file'); await waitFor(zone, 5000, 'the page again'); };
      // An address stands in its field and nothing is fetched.
      assert.ok(paste(' https://exempel.invalid/tal.csv\n'), 'taken');
      const field = /** @type {any} */ (root.querySelector('.dm-center dm-input[type="url"]')); assert.equal(field.value, 'https://exempel.invalid/tal.csv'); assert.ok(field.contains(document.activeElement), 'Enter fetches it'); assert.ok(zone(), 'nothing has begun');
      // In a field the paste is the field's own.
      assert.ok(!paste('a;b', [], field.querySelector('input')), 'left to the field'); assert.ok(zone());
      // A table from a spreadsheet, which has a picture of itself beside its text.
      const picture = new File([new Uint8Array(4)], 'image.png', { type: 'image/png' });
      paste('kommun\tantal\nLund\t3\nUmeå\t4\n', [picture]);
      // The line above the preview is there before the preview itself.
      await waitFor(() => root.querySelector('.dm-center [data-paste-recognised]') && root.querySelector('.dm-center').textContent.includes('Umeå'), 8000, 'the table');
      // Back: the text is in the box, to correct.
      click(await waitFor(() => button(root, t('common.back')), 3000, 'Tillbaka')); await waitFor(zone, 3000, 'the page');
      const box = /** @type {any} */ (root.querySelector('.dm-center dm-input[type="textarea"]')); assert.ok(box.value.includes('Lund\t3') && box.closest('details').open, 'the text to correct');
      // A copied file, whose name some systems put beside it.
      await again(); paste('folk.csv', [new File(['ort;folk\nKiruna;9\n'], 'folk.csv', { type: 'text/csv' })]);
      await waitFor(() => root.querySelector('.dm-center').textContent.includes('Kiruna'), 8000, 'the file'); assert.ok(!root.querySelector('.dm-center [data-paste-recognised]'), 'as a file');
      // The link to either part opens the page at it.
      await again(); await shell.openRoute({ mode: 'inhamta', object: 'paste' }); await waitFor(() => document.activeElement && document.activeElement.closest('[data-open-part="paste"]'), 3000, 'the box');
      await shell.openRoute({ mode: 'inhamta', object: 'url' }); await waitFor(() => document.activeElement && document.activeElement.closest('[data-open-part="url"]'), 3000, 'the address');
      assert.ok(!root.querySelector('.dm-center [data-import-more]').open, 'an empty box is folded again');
      // A finger has a button for the clipboard; a browser that does not hand it out gets the box.
      const media = globalThis.matchMedia; const board = Object.getOwnPropertyDescriptor(navigator, 'clipboard'); let held = async () => 'vik;djup\nRåstasjön;3\n';
      try {
        globalThis.matchMedia = /** @type {any} */ ((q) => (/any-pointer: coarse/.test(q) ? { matches: true, addEventListener() {}, removeEventListener() {} } : media.call(globalThis, q)));
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => held() } });
        const here = async () => { await again(); click(await waitFor(() => root.querySelector('.dm-center [data-paste-here]'), 3000, 'Klistra in')); };
        await here(); await waitFor(() => root.querySelector('.dm-center [data-paste-recognised]') && root.querySelector('.dm-center').textContent.includes('Råstasjön'), 8000, 'the text of the clipboard');
        held = async () => { throw new Error('no'); }; await here(); await waitFor(() => document.activeElement && document.activeElement.closest('[data-open-part="paste"]'), 3000, 'the box to paste in');
      } finally { globalThis.matchMedia = media; if (board) Object.defineProperty(navigator, 'clipboard', board); else delete (/** @type {any} */ (navigator)).clipboard; }
      assert.equal(shell.modes.get('inhamta').sourceTree.el.querySelectorAll('[data-source="paste"], [data-source="url"]').length, 0, 'no rows of their own');
    });
    return 'ok';
  }, 40000);

  test('import formats: Klistra in names what it recognises by group, and a pasted text goes on as the format it is', async (assert) => {
    await withApp(async (shell, root) => {
      shell.activate('inhamta');
      await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the page'); shell.modes.get('inhamta').openSource('paste');
      const list = await waitFor(() => root.querySelector('.dm-center [data-paste-formats]'), 5000, 'the list');
      const groups = formats.grouped((f) => !!f.text && D.require('data/country').shows('format:' + f.id));
      assert.deepEqual(listed(list), expected(groups), 'the formats a text is recognised as, by group');
      const all = listed(list).formats.join(', ');
      assert.ok(['JSON', 'XML', 'IFC', 'Markdown', 'TSV', 'GeoJSON', 'GraphML'].every((n) => all.includes(n)), all);
      const paste = async (text) => {
        const box = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center dm-input[type="textarea"]'), 5000, 'the text box'));
        box.value = text;
        click(await waitFor(() => button(root, t('import.paste.use')), 3000, 'Använd texten'));
        return waitFor(() => root.querySelector('.dm-center [data-paste-recognised]'), 8000, 'what the text is');
      };
      // JSON is read as JSON, and the dataset says it was pasted.
      let line = await paste('{"rader": [{"kommun": "Lund", "antal": 1}, {"kommun": "Umeå", "antal": 2}]}');
      assert.equal(line.textContent, t('import.paste.recognised', { format: 'JSON' }));
      assert.ok(!root.querySelector(`.dm-center dm-select[label="${t('import.encoding')}"]`), 'no encoding for a pasted text');
      const before = new Set(shell.store.get().datasets.map((d) => d.id));
      click(await waitFor(() => button(root, t('common.import')), 3000, 'Importera'));
      await waitFor(() => root.querySelector('.dm-center .dm-success'), 10000, 'the result');
      const meta = await waitFor(() => shell.store.get().datasets.find((d) => !before.has(d.id) && d.name === t('import.paste.file')), 3000, 'the dataset');
      created.push(meta.id);
      const ds = await datasets.get(meta.id);
      assert.equal(kinds.of(ds), kinds.PROFILES.table, 'a table');
      assert.equal(ds.source.kind, 'paste', 'pasted');
      assert.equal(ds.rowCount, 2);
      // A table keeps its delimiter to choose.
      click(button(root, t('import.another')));
      line = await paste('kommun;antal\nLund;1\nUmeå;2\n');
      assert.equal(line.textContent, t('import.paste.recognised', { format: 'CSV' }));
      assert.ok(root.querySelector(`.dm-center dm-select[label="${t('import.delimiter')}"]`), 'the delimiter');
      // Other text is a text document.
      click(button(root, t('common.back')));
      line = await paste('Hej!\nDet här är en anteckning, inget annat.\nMed vänlig hälsning');
      assert.equal(line.textContent, t('import.paste.recognised.text'));
    });
    return 'ok';
  }, 45000);

  test('import formats: pasted JSON, XML, HTML, STEP and Markdown become datasets of the kinds of their formats', async (assert) => {
    const ifc = D.require('tests/fixtures/ifc');
    const CASES = [
      ['json', '[{"kommun": "Lund", "antal": 1}, {"kommun": "Umeå", "antal": 2}]', 'table'],
      ['xml', '<?xml version="1.0" encoding="UTF-8"?>\n<kommuner><kommun namn="Lund" antal="1"/><kommun namn="Umeå" antal="2"/></kommuner>', 'table'],
      ['html', '<!DOCTYPE html>\n<html><body><table><tr><th>kommun</th><th>antal</th></tr><tr><td>Lund</td><td>1</td></tr><tr><td>Umeå</td><td>2</td></tr></table></body></html>', 'table'],
      ['ifc', ifc.ifcText(), 'model'],
      ['md', '# Anteckning\n\nEtt stycke om **kommunen**.\n\n- en punkt\n', 'document'],
    ];
    const got = [];
    for (const [id, text, kind] of CASES) {
      const file = await importer.recognise(new File([text], t('import.paste.file')));
      assert.equal(importer.recognisedAs(file).id, id, 'recognised as ' + id);
      assert.equal(formats.byId(id).kind, kind, 'the table says ' + kind);
      const meta = await importer.run(file, { pasted: true }, null, 'Inklistrat ' + id);
      created.push(meta.id);
      const ds = await datasets.get(meta.id);
      assert.equal(kinds.of(ds), kinds.PROFILES[kind], id + ' becomes ' + kind);
      if (kind === 'table') assert.equal(ds.source.kind, 'paste', id + ': pasted');
      got.push(id + ':' + (ds.kind || 'table'));
    }
    return got.join(', ');
  }, 60000);

  test('import formats: a PNG that createImageBitmap refuses is read through an img element (Safari, P-1530)', async (assert) => {
    const images = await D.ensure(['import'], () => D.require('io/importers/images')); const real = globalThis.createImageBitmap;
    const c = document.createElement('canvas'); c.width = 160; c.height = 120; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = 'steelblue'; g.fillRect(0, 0, 160, 120);
    const png = await new Promise((resolve) => c.toBlob(resolve, 'image/png')); assert.ok(png, 'the canvas gives a PNG');
    globalThis.createImageBitmap = /** @type {any} */ (() => Promise.reject(new DOMException('no decoder', 'InvalidStateError')));
    try {
      const row = (await images.preview(new File([png], 'huset.png', { type: 'image/png' }))).dataRows[0]; const at = (n) => row[images.COLUMNS.findIndex((x) => x.name === n)]; assert.deepEqual([at('bredd'), at('hojd')], [160, 120]);
      let said = ''; try { await images.preview(new File(['ingen bild'], 'trasig.png', { type: 'image/png' })); } catch (err) { said = err.message; }
      assert.equal(said, t('import.err.image', { name: 'trasig.png' }), 'what is no picture is still refused');
    } finally { globalThis.createImageBitmap = real; }
    return 'ok';
  }, 20000);

  test('import formats: an OpenDocument spreadsheet without styles.xml, which the format lets it be, is read (P-1538)', async (assert) => {
    const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"';
    const cell = (/** @type {string} */ x) => (/^\d/.test(x) ? `<table:table-cell office:value-type="float" office:value="${x}"><text:p>${x}</text:p></table:table-cell>` : `<table:table-cell office:value-type="string"><text:p>${x}</text:p></table:table-cell>`);
    const rows = [['namn', 'antal'], ['Dörr', '3']].map((r) => `<table:table-row>${r.map(cell).join('')}</table:table-row>`).join('');
    const file = await D.require('platform/storage/zip').createZip({ mimetype: 'application/vnd.oasis.opendocument.spreadsheet', 'content.xml': `<?xml version="1.0"?><office:document-content ${ns}><office:body><office:spreadsheet><table:table table:name="Blad">${rows}</table:table></office:spreadsheet></office:body></office:document-content>`,
      'META-INF/manifest.xml': '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>' });
    const got = await importer.parse(new File([file], 'blad.ods'));
    assert.deepEqual([got.columns, got.rows], [['namn', 'antal'], [['Dörr', 3]]]);
  });

  test('import formats: the settings say what the file is and show what is known of it (J73, J74, J75, J80)', async (assert) => {
    assert.deepEqual(['ort.osm.pbf', 'ort.osm.bz2', 'ort.osm', 'min_karta.pbf', 'a.b.csv'].map((n) => importer.baseName(n)), ['ort', 'ort', 'ort', 'min karta', 'a.b']);
    const picture = async (name, w) => { const c = document.createElement('canvas'); c.width = w; c.height = 20; const g = c.getContext('2d'); g.fillStyle = 'rgb(30, 90, 30)'; g.fillRect(0, 0, w, 20); return new File([await new Promise((resolve) => c.toBlob(resolve, 'image/png'))], name, { type: 'image/png' }); };
    await withApp(async (shell, root) => {
      shell.activate('inhamta');
      const drop = async (files, what) => {
        /** @type {HTMLElement} */ (root.querySelector('.dm-left [data-source="file"]')).click();
        const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
        zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files }, bubbles: true }));
        await waitFor(() => !root.querySelector('.dm-center dm-dropzone') && root.querySelector('.dm-center .dm-two-col .dm-table-wrap') && !root.querySelector('.dm-center dm-progress'), 10000, what);
      };
      const facts = () => { const out = {}; for (const dt of Array.from(root.querySelectorAll('.dm-right dt'))) out[dt.textContent] = dt.nextElementSibling ? dt.nextElementSibling.textContent : ''; return out; };
      const heading = () => { const x = root.querySelector('.dm-center .dm-table-wrap h3'); return x ? x.textContent : ''; };
      await drop([new File(['<osm version="0.6"><node id="1" lat="55.7" lon="13.19"><tag k="name" v="Prov"/></node></osm>'], 'ort.osm')], 'the map data');
      assert.equal(facts()[t('import.format')], 'OpenStreetMap XML');
      const [a, b] = [await picture('en.png', 30), await picture('två.png', 40)];
      await drop([a], 'one picture');
      assert.ok(root.querySelector('.dm-center').textContent.includes(t('import.images.originals.hint', { size: D.require('ui/i18n').formatBytes(a.size) })), 'the size of one alone (J134)');
      await drop([a, b], 'the pictures');
      assert.equal(heading(), t('import.preview', { n: 2 })); assert.equal(facts()[t('datasets.rows')], '2');
      assert.ok(root.querySelector('.dm-center').textContent.includes(t('import.images.originals.hint', { size: D.require('ui/i18n').formatBytes(a.size + b.size) })), 'the size in its own unit');
      await drop([new File([JSON.stringify(D.require('tests/fixtures/sdmx').ecbExr)], 'kurser.json')], 'SDMX');
      assert.equal(root.querySelector('.dm-center [data-import-stat]').textContent, t('import.sdmx'));
      await drop([new File(['CHARSET="ANSI";\nTITLE="Prov";\nSTUB="kon";\nVALUES("kon")="man","kvinnor";\nDATA=\n1 2;\n'], 'prov.px')], 'a file for R');
      assert.equal(heading(), '', 'no heading over nothing'); assert.ok(root.querySelector('.dm-center').textContent.includes(t('import.r.nopreview')) && !(t('datasets.columns') in facts()), 'and no columns counted');
    });
    return 'ok';
  }, 60000);

  test('import formats: cleanup', async (assert) => {
    await datasets.flushSaves();
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return created.length + ' removed';
  });
})();
