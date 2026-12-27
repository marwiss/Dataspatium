// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Whom to credit, and the licence, of what comes from Lantmäteriet's collections: in exported tables, on map pictures and in documents (P-2474). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const exporter = D.require('io/export');
  const credit = D.require('data/credit');
  const t = D.t; const made = [];
  const WHO = 'Byggnader © Lantmäteriet'; const LINE = WHO + ' (CC BY 4.0)'; const URL_BY = 'https://creativecommons.org/licenses/by/4.0/';
  const columns = [{ name: 'objekt', type: 'text' }, { name: 'geometri', type: 'text' }]; const rows = [['Kvarnen', 'POINT(18.06 59.33)'], ['Ladan', 'POINT(18.07 59.34)']];
  /** A dataset as a preset's collection gives it: the source has the terms that api/connectors reads out of the preset. */
  async function fetched(collection, name) {
    const connectors = D.require('api/connectors'); const p = (await connectors.loadPresets()).find((x) => x.id === 'lantmateriet-geodata');
    const terms = connectors.termsOf(p, p.endpoints[0], { [p.licenses.param]: collection });
    const ds = await datasets.create({ name, columns, rows, source: { kind: 'api', connectorName: 'Lantmäteriet', license: terms.license.name, attribution: terms.attribution } }); made.push(ds.id); return ds;
  }
  const text = async (id, format) => { const out = await exporter.exportDataset(id, format); return out.blob.text(); };

  test('credit: a dataset\'s own, inherited by what is made from it, and none where nobody is to be credited', async (assert) => {
    const by = await fetched('byggnader', 'Byggnader'); const free = await fetched('regsoscb', 'RegSO'); const plain = await datasets.create({ name: 'Egen', columns, rows }); made.push(plain.id);
    assert.deepEqual(credit.of(by), { attribution: WHO, license: 'CC BY 4.0', url: URL_BY }); assert.ok(/Statistiska centralbyrån \(CC0 1\.0\)$/.test(credit.line(free)), credit.line(free)); assert.equal(credit.of(plain), null);
    const part = await datasets.createFromQuery(by.id, 'select objekt from data', { name: 'Urval' }); made.push(part.id); assert.equal(credit.line(part), LINE, 'what is made from it');
    const again = await datasets.createFromQuery(part.id, 'select count(*) as antal from data', { name: 'Antal' }); made.push(again.id); assert.equal(credit.line(await datasets.get(again.id)), LINE, 'and from that');
    const both = await credit.inherit({ kind: 'join', left: by.id, right: free.id }, datasets.get); assert.ok(both.attribution.includes(LINE) && both.attribution.includes('(CC0 1.0)') && !both.license, 'two licences: each says its own');
    const own = { kind: 'derived', from: plain.id }; assert.ok((await credit.inherit(own, datasets.get)) === own, 'nothing to add');
    const photo = { kind: 'raster', raster: { attribution: 'Foto Anna Exempel', license: null } }; assert.equal((await credit.inherit({ kind: 'derived', from: 'ds_12345678' }, async () => photo)).attribution, undefined, 'a name in a picture\'s file goes no further');
    return 'ok';
  });

  test('credit: Lantmäteriet\'s credit and licence follow into the exported table, and the table reads back as it was', async (assert) => {
    const ds = await fetched('byggnader', 'Byggnader'); const importer = D.require('io/import');
    await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js'); const X = /** @type {any} */ (globalThis).XLSX;
    for (const format of ['xlsx', 'ods']) {
      const out = await exporter.exportDataset(ds.id, format); const book = X.read(new Uint8Array(await out.blob.arrayBuffer()), { type: 'array' });
      const sheet = X.utils.sheet_to_json(book.Sheets[t('credit.sheet')], { header: 1 }); assert.deepEqual(sheet.map((r) => r[1]), [WHO, 'CC BY 4.0', URL_BY], format);
      const back = await importer.run(new File([out.blob], 'b.' + format), {}, null, 'Tillbaka'); made.push(back.id); assert.deepEqual([back.rowCount, back.columnCount], [2, 2], format + ' read back');
    }
    const geojson = JSON.parse(await text(ds.id, 'geojson')); assert.deepEqual([geojson.attribution, geojson.license, geojson.features.length], [WHO, 'CC BY 4.0 ' + URL_BY, 2]);
    const parse = (s) => new DOMParser().parseFromString(s, 'application/xml'); const xml = parse(await text(ds.id, 'xml')).documentElement; assert.deepEqual([xml.getAttribute('kreditering'), xml.getAttribute('licens')], [WHO, 'CC BY 4.0 ' + URL_BY]);
    assert.equal(parse(await text(ds.id, 'kml')).querySelector('Document > description').textContent, LINE);
    const gpx = parse(await text(ds.id, 'gpx')).querySelector('metadata > copyright'); assert.deepEqual([gpx.getAttribute('author'), gpx.textContent], [WHO, URL_BY]);
    const pack = await D.require('platform/storage/zip').readZip((await exporter.exportDataset(ds.id, 'datapackage')).blob); const about = JSON.parse(new TextDecoder().decode(pack['datapackage.json']));
    assert.deepEqual([about.licenses, about.sources], [[{ name: 'CC-BY-4.0', title: 'CC BY 4.0', path: URL_BY }], [{ title: WHO }]]);
    const rdf = await text(ds.id, 'dcat'); assert.ok(rdf.includes('<odrs:RightsStatement>') && rdf.includes(`>${WHO}</odrs:attributionText>`) && rdf.includes('licenses/by/4.0/') && !parse(rdf).querySelector('parsererror'), rdf);
    const SqliteEngine = D.require('engines/sqlite').SqliteEngine; const engine = new SqliteEngine(); await engine.start();
    try { await engine.open(await (await exporter.exportDataset(ds.id, 'gpkg')).blob.arrayBuffer()); assert.equal((await engine.exec('select description from gpkg_contents'))[0].values[0][0], LINE); } finally { engine.terminate(); }
    // CSV has no place for it: the file stays the table alone, and Exportera says what to name.
    const csv = await text(ds.id, 'csv'); assert.ok(!csv.includes('Lantmäteriet') && csv.trim().split(/\r?\n/).length === 3, csv); assert.equal(exporter.creditNote(ds, 'csv'), t('credit.missing', { credit: LINE })); assert.equal(exporter.creditNote(ds, 'xlsx'), t('credit.follows', { credit: LINE }));
    const plain = await datasets.create({ name: 'Egen', columns, rows }); made.push(plain.id); assert.equal(exporter.creditNote(plain, 'csv'), ''); assert.ok(!('attribution' in JSON.parse(await text(plain.id, 'geojson'))));
    return 'ok';
  }, 120000);

  test('credit: on the map, on its picture and in a document, once', async (assert) => {
    const by = await fetched('byggnader', 'Byggnader'); const free = await fetched('regsoscb', 'RegSO');
    await D.ensure(['visualisera', 'maps']); const leaflet = D.require('viz/leaflet'); const chart = D.require('viz/charts').create('map', by, 'Karta'); chart.map = leaflet.defaultMap(await datasets.columns(by.id), by);
    chart.map.basemap = 'none'; chart.map.layers.push(Object.assign({}, chart.map.layers[0], { id: 'l2' }), Object.assign({}, chart.map.layers[0], { id: 'l3', datasetId: free.id }));
    const creditOf = (svg) => Array.from(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('[data-credit] text')).map((x) => x.textContent).join(' ');
    const said = creditOf(await (await leaflet.toBlob(chart, 'svg', { width: 800 })).text()); assert.equal(said, `${LINE} · ${credit.line(free)}`, 'each source once');
    assert.equal(creditOf(await (await leaflet.toBlob(chart, 'svg', { width: 260 })).text()), said, 'in a narrow picture on several lines'); assert.equal(creditOf(await (await leaflet.toBlob(chart, 'svg', { width: 480, thumbnail: true })).text()), '', 'no room in a thumbnail');
    for (const format of ['png', 'pdf']) assert.ok((await leaflet.toBlob(chart, format, { width: 400 })).size > 1000, format);
    const el = document.createElement('div'); el.style.cssText = 'width:600px;height:300px'; document.body.appendChild(el); let handle = null;
    try { handle = await D.require('viz/ol-map').create(el, chart, {}); // The map asks its sources for their words after it has been drawn, not while it is.
      const shown = () => { const at = el.querySelector('.ol-attribution'); return !!at && at.textContent.includes(LINE); }; for (let i = 0; i < 100 && !shown(); i++) { handle.map.renderSync(); await new Promise((r) => setTimeout(r, 50)); }
      assert.ok(shown(), 'on the map itself'); assert.equal(creditOf(await handle.svg()), said); } finally { if (handle) handle.finalize(); el.remove(); }
    assert.ok((await leaflet.htmlFor('k1', chart)).includes(LINE), 'and in a published page');
    // A layer that not every row fits in says so, before whom to credit (P-3223).
    const cut = JSON.parse(JSON.stringify(chart)); Object.assign(cut.map.layers[0], { maxRows: 1, name: 'Hus' }); const line = 'Hus: ' + t('viz.cut', { rows: '1', total: '2' });
    assert.equal(creditOf(await (await leaflet.toBlob(cut, 'svg', { width: 800 })).text()), `${line} · ${said}`, 'in the picture'); assert.ok((await leaflet.htmlFor('k2', cut)).includes(line), 'and in the page'); assert.ok(!said.includes('Hus:'));
    const generate = await D.ensure(['docgen'], () => D.require('docgen/generate')); const words = async (body, id) => (await (await generate.generate({ name: 'Rapport', body }, id, 'md')).blob.text());
    const last = await words('# {{datamangd}}\n\nEn text.', by.id); assert.ok(last.trim().endsWith(`${t('raster.field.attribution')}: ${LINE}.*`), last);
    const own = await words('# {{datamangd}}\n\nKälla: {{kreditering}}', by.id); assert.equal(own.split(WHO).length, 2, 'a template that says it says it once');
    const plain = await datasets.create({ name: 'Egen', columns, rows }); made.push(plain.id); assert.ok(!(await words('En text.', plain.id)).includes(t('raster.field.attribution')));
    const quality = await (await D.ensure(['export'], () => D.require('docgen/quality'))).markdownFor(by.id); assert.ok(quality.includes(WHO) && quality.includes('licenses/by/4.0/'), 'the quality declaration');
    return 'ok';
  }, 120000);

  test('credit: under a chart\'s picture, beside it in a published page, in a document made for a handover, and for what was made before the credit was handed on (P-2487)', async (assert) => {
    const input = { columns: [{ name: 'objekt', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Kvarnen', 3], ['Ladan', 5]] };
    const by = await datasets.create(Object.assign({ name: 'Byggnader', source: { kind: 'api', attribution: WHO, license: 'CC BY 4.0' } }, input)); const plain = await datasets.create(Object.assign({ name: 'Egen' }, input)); made.push(by.id, plain.id); await D.ensure(['visualisera', 'docgen']);
    const charts = D.require('viz/charts'); const render = D.require('viz/render');
    const chartOf = async (ds, kind) => { const c = charts.create(kind, ds, 'Antal'); if (kind === 'vega') c.vega.state = D.require('viz/vega-builder').defaultState('bar', await datasets.columns(ds.id)); else c.d3 = { template: 'lollipop', params: { category: 'objekt', value: 'antal', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f' } }; return c; };
    const parse = (/** @type {string} */ s) => new DOMParser().parseFromString(s, 'image/svg+xml').documentElement; const high = async (/** @type {Blob} */ b) => { const i = await createImageBitmap(b); return i.height; };
    for (const kind of ['vega', 'd3']) {
      const [chart, other] = [await chartOf(by, kind), await chartOf(plain, kind)]; const draw = (c, format, o = {}) => render.toBlob(c, format, Object.assign({ width: 500, scale: 1 }, o));
      const svg = parse(await (await draw(chart, 'svg')).text()); const bare = parse(await (await draw(other, 'svg')).text()); const box = (x) => x.getAttribute('viewBox').split(/[\s,]+/).map(Number);
      assert.equal(Array.from(svg.querySelectorAll('[data-credit] text')).map((x) => x.textContent).join(' '), LINE, kind); assert.ok(!bare.querySelector('[data-credit]'), kind + ' of one\'s own data');
      assert.ok(Math.abs(box(svg)[3] - box(bare)[3] - 21) < 0.01 && Number(svg.querySelector('[data-credit] rect').getAttribute('y')) >= box(bare)[3], `${kind}: below the drawing: ${box(svg)} and ${box(bare)}`);
      assert.equal(await high(await draw(chart, 'png')) - await high(await draw(other, 'png')), 21, kind + ' as a picture'); assert.equal(await high(await draw(chart, 'png', { thumbnail: true })), await high(await draw(other, 'png', { thumbnail: true })), 'a thumbnail has no room');
      assert.ok((await draw(chart, 'pdf')).size > 1000, kind + ' as PDF');
    }
    // R and matplotlib write points, in single quotes.
    const look = D.require('viz/theme').tokens(); const points = parse(D.require('viz/export').creditSvg("<svg xmlns='http://www.w3.org/2000/svg' width='720.00pt' height='432.00pt' viewBox='0 0 720.00 432.00'><rect width='100%' height='100%'/></svg>", LINE, look));
    assert.deepEqual([points.getAttribute('width'), points.getAttribute('height'), points.getAttribute('viewBox')], ['720.00pt', '447.75pt', '0 0 720 447.75']);
    const vega = await chartOf(by, 'vega'); const page = await (await D.require('viz/dashboards').toHtml({ name: 'Panel' }, { resolved: [{ chart: vega }] })).text(); assert.equal(page.split(LINE).length, 2, 'once in a published page');
    // A document whose texts are cleaned for a handover.
    const generate = D.require('docgen/generate'); const needs = await datasets.create({ name: 'Modell', columns, rows, source: { kind: 'api', attribution: WHO, license: 'CC BY 4.0' } }); made.push(needs.id); const passport = D.require('docgen/material-passport'); const real = passport.context;
    try { passport.context = async () => ({ datamangd: 'Modell', datum: '2026-12-25' }); const md = await (await generate.generate({ name: 'Pass', context: 'material-passport', body: '# {{datamangd}}\n\nEn text.' }, needs.id, 'md', { reviewed: { names: [], texts: 'mask' } })).blob.text(); assert.ok(md.trim().endsWith(`${t('raster.field.attribution')}: ${LINE}.*`), md); } finally { passport.context = real; }
    // What was made before the credit was handed on has none written: it is looked up through what it was made from.
    const child = await datasets.createFromQuery(by.id, 'select objekt from data', { name: 'Urval före' }); const grandchild = await datasets.createFromQuery(child.id, 'select objekt from data', { name: 'Urval av urvalet' }); made.push(child.id, grandchild.id);
    for (const ds of [child, grandchild]) { const source = Object.assign({}, (await datasets.get(ds.id)).source); delete source.attribution; delete source.license; await datasets.updateMeta(ds.id, { source }); }
    assert.equal(credit.line(await datasets.get(grandchild.id)), LINE); assert.equal(credit.line((await datasets.list()).find((d) => d.id === grandchild.id)), LINE, 'in the list too');
    return 'ok';
  }, 120000);

  test('credit: under a graph and a collection of pictures, and as text on the slides of a presentation (P-2536)', async (assert) => {
    await D.ensure(['visualisera'], () => null); const source = { kind: 'api', attribution: WHO, license: 'CC BY 4.0' }; const charts = D.require('viz/charts'); const render = D.require('viz/render'); const pptx = D.require('viz/pptx'); const zip = D.require('platform/storage/zip');
    const net = await D.require('data/graph').createGraphDataset({ name: 'Nät', graph: { directed: true, nodes: [{ id: 'a', label: 'Ort', name: 'Mora' }, { id: 'b', label: 'Ort', name: 'Orsa' }], edges: [{ id: 'e1', source: 'a', target: 'b', type: 'VÄG' }] } }); made.push(net.id); await datasets.updateMeta(net.id, { source });
    const c = document.createElement('canvas'); c.width = 40; c.height = 30; /** @type {any} */ (c.getContext('2d')).fillRect(0, 0, 40, 30); const bytes = new Uint8Array(await /** @type {Blob} */ (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()); const images = D.require('io/importers/images');
    const pics = await D.require('data/dataset-files').createDataset({ name: 'Bilder', kind: 'images', source, columns: images.COLUMNS, rows: [images.COLUMNS.map((/** @type {any} */ x) => ({ fil: 'a.png', beskrivning: 'Fasad' }[x.name] || null))], files: [{ name: 'a.png', kind: 'thumb', type: 'image/png', bytes }], meta: { images: { count: 1 } } }); made.push(pics.id); await datasets.updateMeta(pics.id, { source });
    const table = await datasets.create({ name: 'Byggnader', source, columns: [{ name: 'objekt', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Kvarnen', 3], ['Ladan', 5]] }); made.push(table.id);
    const bars = charts.create('vega', table, 'Antal'); bars.vega.state = D.require('viz/vega-builder').defaultState('bar', await datasets.columns(table.id)); const [graph, pictures] = [charts.create('graph', await datasets.get(net.id), 'Nätbild'), charts.create('pictures', await datasets.get(pics.id), 'Bildrutor')]; graph.graph = D.require('viz/graph-draw').defaultDef(await datasets.get(net.id));
    const high = async (/** @type {any} */ chart, more = {}) => { const i = await createImageBitmap(await render.toBlob(chart, 'png', Object.assign({ width: 500, scale: 1 }, more))); return i.height; };
    for (const chart of [graph, pictures]) {
      const svg = new DOMParser().parseFromString(await (await render.toBlob(chart, 'svg', { width: 500 })).text(), 'image/svg+xml').documentElement; assert.equal(Array.from(svg.querySelectorAll('[data-credit] text')).map((x) => x.textContent).join(' '), LINE, chart.name);
      assert.equal(await high(chart) - await high(chart, { credit: false }), 21, chart.name + ' as a picture'); assert.ok((await render.toBlob(chart, 'pdf', { width: 500 })).size > 1000);
    }
    // On a slide the picture is drawn small: whom to credit is text of its own there, and not in the picture too.
    const words = async (/** @type {Blob} */ blob) => { const files = await zip.readZip(new Uint8Array(await blob.arrayBuffer())); return Object.keys(files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort().map((n) => String(new DOMParser().parseFromString(new TextDecoder().decode(files[n]), 'text/xml').documentElement.textContent)); };
    const shown = render.toBlob; const asked = /** @type {any[]} */ ([]); render.toBlob = (/** @type {any} */ chart, /** @type {string} */ format, /** @type {any} */ o) => { asked.push(o.credit); return shown(chart, format, o); };
    try {
      const deck = await words((await pptx.fromCharts([bars, graph, pictures], { title: 'Diagram' })).blob); assert.deepEqual(deck.map((x) => x.split(LINE).length - 1), [0, 1, 1, 1], deck.join(' | '));
      const many = await words((await D.require('viz/batch').deck(bars, { groupColumn: 'objekt' })).blob); assert.deepEqual(many.map((x) => x.split(LINE).length - 1), [0, 1, 1], many.join(' | ')); assert.ok(asked.length === 5 && asked.every((x) => x === false), 'no strip in the pictures');
    } finally { render.toBlob = shown; }
    const long = await words(await pptx.build({ slides: [{ title: 'Lång', note: `${LINE}; `.repeat(8) }] })); assert.equal(long[0].split(LINE).length, 9);
    return 'ok';
  }, 120000);

  test('credit: a PDF of a drawing whose texts say how wide they are, as R\'s do, holds every text after one of a single letter (P-2536)', async (assert) => {
    await D.ensure(['visualisera', 'pdf'], () => null); const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300.00pt" height="100.00pt" viewBox="0 0 300.00 100.00">' + [['2', 9.5], ['Kvarnen', 60]].map(([word, w], i) => `<text x="20" y="${30 + i * 30}" textLength="${w}px" lengthAdjust="spacingAndGlyphs" style="font-size: 12px; font-family: sans-serif;">${word}</text>`).join('') + '</svg>';
    const bytes = new Uint8Array(await (await D.require('viz/export').svgToPdf(svg, { title: 'Bredder' })).arrayBuffer()); assert.deepEqual(await D.require('viz/pdfa').inspect(Array.from(bytes, (x) => String.fromCharCode(x)).join('')), []);
    const doc = await D.require('engines/pdf').open(bytes); const words = (await (await doc.getPage(1)).getTextContent()).items.map((/** @type {any} */ x) => x.str).join(' '); assert.ok(words.includes('2') && words.includes('Kvarnen'), words); return words;
  }, 60000);

  test('credit: remove test datasets', async () => { for (const id of made) await datasets.remove(id); return 'ok'; });
})();
