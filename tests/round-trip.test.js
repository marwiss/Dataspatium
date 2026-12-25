// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What leaves in a file and comes back is the same table: awkward values through each writer and its reader, and what the review leaves out. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const importer = D.require('io/import');
  const exporter = D.require('io/export');
  const datasets = D.require('data/datasets');
  const types = D.require('data/types');
  const workspace = D.require('data/workspace');
  const zip = D.require('platform/storage/zip');
  const shareScan = D.require('data/share-scan');
  const created = [];
  const t = D.t;

  const COLUMNS = [['kod', 'text'], ['text', 'text'], ['antal', 'integer'], ['andel', 'number'], ['dag', 'date'], ['tid', 'datetime'], ['klar', 'boolean']]
    .map(([name, type]) => ({ name, type }));
  const ROWS = [
    ['007', '=1+1', 0, -0.5, '2024-02-29', '2024-12-31 23:59:59', 1],
    ['0180', "'=redan", 9007199254740991, 1234567.891, '1850-06-01', '2024-03-31 02:30:00', 0],
    ['90071992547409931', 'rad ett\nrad två; "citat", slut', null, 1e-7, null, null, null],
    ['1,5', '-5', -1, 0, '1900-02-28', '1899-05-05 10:00:00', 1],
    ['a\tb', '@summa', 12, 2.5, '2024-01-01', '2024-01-01 00:00:00', 0],
  ];
  async function make(name, columns, rows, more = {}) {
    const meta = await datasets.create(Object.assign({ name, columns, rows }, more));
    created.push(meta.id);
    return meta;
  }
  async function back(id, format, options, ext, name) {
    const out = await exporter.exportDataset(id, format, options);
    const meta = await importer.run(new File([out.blob], 'tur.' + ext), {}, null, name || 'Tillbaka ' + format);
    created.push(meta.id);
    return { meta, out, columns: await datasets.columns(meta.id), rows: await datasets.allRows(meta.id) };
  }

  test('round trip: a table of awkward values comes back the same from CSV, Excel, OpenDocument, XML and a data package', async (assert) => {
    const ds = await make('Tur och retur', COLUMNS, ROWS);
    const ways = [['csv', { delimiter: ';', decimal: 'comma', bom: true }, 'csv'], ['csv', { delimiter: ',', decimal: 'point' }, 'csv'], ['xlsx', {}, 'xlsx'], ['ods', {}, 'ods'], ['xml', {}, 'xml'], ['datapackage', {}, 'zip']];
    const wrong = [];
    for (const [format, options, ext] of ways) {
      const got = await back(ds.id, format, options, ext);
      if (JSON.stringify(got.columns.map((c) => c.name)) !== JSON.stringify(COLUMNS.map((c) => c.name)) || got.rows.length !== ROWS.length) { wrong.push(`${format}: ${got.columns.map((c) => c.name)} ${got.rows.length}`); continue; }
      ROWS.forEach((row, r) => row.forEach((v, c) => {
        const had = got.rows[r][c];
        const same = v === null ? had === null || had === '' : typeof v === 'number' && typeof had === 'number' ? Math.abs(v - had) <= Math.abs(v) * 1e-12 : String(had) === String(v);
        if (!same) wrong.push(`${format} ${COLUMNS[c].name} ${r + 1}: ${JSON.stringify(v)} -> ${JSON.stringify(had)}`);
      }));
    }
    assert.deepEqual(wrong, [], 'every value as it was');
    return ways.map((w) => w[0]).join(', ');
  }, 90000);

  test('round trip: an XML file keeps names that share letters, a single row and texts with control characters', async (assert) => {
    const ds = await make('Namn', [{ name: 'å', type: 'text' }, { name: 'ä', type: 'text' }, { name: 'kod nr', type: 'text' }], [['ett\u0001', 'två', '01']]);
    const got = await back(ds.id, 'xml', {}, 'xml');
    assert.deepEqual(got.columns.map((c) => c.name.toLowerCase().replace(/[ _]/g, ' ')), ['å', 'ä', 'kod nr']);
    assert.deepEqual(got.rows, [['ett', 'två', '01']]);
  }, 30000);

  test('round trip: what a sheet of Excel cannot hold is said before a file is written', async (assert) => {
    const ds = await make('Lång text', [{ name: 'wkt', type: 'text' }], [['x'.repeat(32768)]]);
    let said = '';
    try { await exporter.exportDataset(ds.id, 'xlsx'); } catch (err) { said = String(err && err.message); }
    assert.ok(said.includes('wkt') && said.includes('ODS'), said);
    const got = await back(ds.id, 'ods', {}, 'ods');
    assert.equal(String(got.rows[0][0]).length, 32768);
  }, 30000);

  test('import: a type taken from a sample gives way to a later value that does not fit, in one read and in parts', async (assert) => {
    const spec = (name, type, more) => Object.assign({ name, type, include: true }, more);
    const got = importer.materialize({ columns: ['a', 'b', 'c', 'd', 'e'], rows: [['1', '1', '2024-01-01', 'ja', '1'], ['2,5', '007', '2024-01-01 10:00', 'kanske', 'x']] },
      [spec('a', 'integer'), spec('b', 'integer'), spec('c', 'date'), spec('d', 'boolean'), spec('e', 'integer', { asked: true })]);
    assert.deepEqual(got.columns.map((c) => c.type), ['number', 'text', 'datetime', 'text', 'integer']);
    assert.deepEqual(got.rows, [[1, '1', '2024-01-01 00:00:00', 'ja', 1], [2.5, '007', '2024-01-01 10:00:00', 'kanske', null]], 'nothing lost but where the person chose the type');
    const lines = ['kod;tal;ord'];
    for (let i = 0; i < 400; i++) lines.push(`${i + 1};${i + 1};${i % 2 ? 'ja' : 'nej'}`);
    lines.push('0042;7,25;kanske', '43;8,5;ja');
    const file = new File([lines.join('\n') + '\n'], 'delar.csv');
    const meta = await importer.run(file, { stream: true, chunkSize: 1024 }, null, 'I delar');
    created.push(meta.id);
    assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.type), ['text', 'number', 'text']);
    const rows = await datasets.allRows(meta.id);
    assert.equal(rows.length, 402);
    assert.deepEqual(rows[0], ['1', 1, 'false'], 'the rows already in');
    assert.deepEqual(rows.slice(-2), [['0042', 7.25, 'kanske'], ['43', 8.5, 'ja']]);
  }, 60000);

  test('import: decimals, days and heads of years are read as they are written', async (assert) => {
    assert.equal(types.parseNumber('2.5', 'comma'), 2.5, 'a point among decimal commas');
    assert.equal(types.parseNumber('1.234,5', 'comma'), 1234.5);
    assert.equal(types.parseNumber('2,5', 'point'), 2.5);
    assert.equal(types.parseNumber('1,234.5', 'point'), 1234.5);
    assert.equal(types.parseValue('25/12/2024', 'date'), '2024-12-25');
    assert.equal(types.parseValue('12/25/2024', 'date'), null, 'the month first is no date of ours');
    assert.equal(types.detectType(['12/25/2024', '01/02/2024']).type, 'text');
    const years = await importer.preview(new File(['kommun;2019;2020\nUmeå;1;2\nLuleå;3;4\n'], 'ar.csv'), {});
    assert.equal(years.header, true);
    assert.deepEqual(years.columns, ['kommun', '2019', '2020']);
    const words = await importer.preview(new File(['kommun;2019\nUmeå;bra\nLuleå;sämre\n'], 'ar2.csv'), {});
    assert.equal(words.header, true, 'years over words');
  }, 30000);

  test('round trip: a GeoPackage keeps every row, the columns fid and geom, and the truth values; KML and GPX say what they leave out', async (assert) => {
    const columns = [['fid', 'integer'], ['Geom', 'integer'], ['klar', 'boolean'], ['lon', 'number'], ['lat', 'number']].map(([name, type]) => ({ name, type }));
    const ds = await make('Platser', columns, [[7, 5, 1, 18.1, 59.3], [9, 6, 0, null, null], [11, null, null, 18.2, 59.4]]);
    const got = await back(ds.id, 'gpkg', {}, 'gpkg');
    const at = (name) => got.columns.findIndex((c) => c.name.toLowerCase() === name);
    assert.equal(got.rows.length, 3, 'the row without a place too');
    assert.deepEqual(got.rows.map((r) => r[at('fid')]), [7, 9, 11], 'its own key');
    assert.deepEqual(got.rows.map((r) => r[at('geom_2')]), [5, 6, null], got.columns.map((c) => c.name).join(', '));
    const seen = await importer.preview(new File([got.out.blob], 'tur.gpkg'), {});
    assert.equal(seen.declaredTypes[seen.columns.indexOf('klar')], 'boolean');
    assert.deepEqual(got.rows.map((r) => r[at('klar')]), [1, 0, null]);
    const twice = await make('Lika', columns, [[1, 5, 1, 18.1, 59.3], [1, 6, 0, 18.3, 59.3]]);
    const again = await back(twice.id, 'gpkg', {}, 'gpkg');
    assert.deepEqual(again.rows.map((r) => r[again.columns.findIndex((c) => c.name === 'fid_2')]), [1, 1], 'a fid that is no key is a column of its own');
    for (const format of ['kml', 'gpx', 'dxf']) {
      const out = await exporter.exportDataset(ds.id, format);
      assert.equal(out.note, t('export.note.places', { n: 1 }), format);
    }
    const kml = await (await exporter.exportDataset(ds.id, 'kml')).blob.text();
    assert.ok(kml.includes('<value>true</value>'), 'a truth value is said as one');
  }, 60000);

  test('import: whole numbers past 2^53 come out of an SQLite file with every digit', async (assert) => {
    const sql = 'create table matning (id integer, namn text); insert into matning values (9007199254740993, \'a\'), (-9223372036854775808, \'b\'), (5, \'c\');';
    const meta = await importer.run(new File([sql], 'stora.sql'), {}, null, 'Stora tal');
    created.push(meta.id);
    assert.deepEqual((await datasets.allRows(meta.id)).map((r) => String(r[0])), ['9007199254740993', '-9223372036854775808', '5']);
  }, 30000);

  test('round trip: a graph keeps texts with braces, line breaks and backslashes in Cypher, and its tables run no formula', async (assert) => {
    await D.ensure(['graph']);
    const graph = D.require('data/graph');
    const g = { directed: true, nodes: [{ id: 'a', label: 'A', name: '=x {y}', properties: { sokvag: 'C:\\', text: 'ett\r\ntvå; "tre"', djup: '{"a":{"b":1}}' } }, { id: 'b', label: 'B', name: 'b', properties: {} }],
      edges: [{ id: 'e1', source: 'a', target: 'b', type: 'HAR', properties: { not: 'x } ] y' } }] };
    const got = graph.parse('cypher', graph.write('cypher', g));
    assert.equal(got.nodes.length, 2); assert.equal(got.edges.length, 1);
    for (const [k, v] of Object.entries(g.nodes[0].properties)) assert.equal(got.nodes[0].properties[k], v, k);
    assert.equal(got.edges[0].properties.not, 'x } ] y');
    const ds = await graph.createGraphDataset({ name: 'Graf ut', graph: g });
    created.push(ds.id);
    const files = await zip.readZip((await exporter.exportDataset(ds.id, 'graph-csv')).blob);
    const nodes = new TextDecoder().decode(files['noder.csv']);
    assert.ok(/(^|,|")'=x \{y\}/m.test(nodes), nodes);
    const xml = graph.write('graphml', { directed: true, nodes: [{ id: 'a', label: '', name: 'x\u0002y', properties: {} }], edges: [] });
    assert.equal(graph.parse('graphml', xml).nodes[0].name, 'xy', 'no control character stops the file');
  }, 60000);

  test('round trip: an issue keeps its texts, days, people, components and camera through a BCF file', async (assert) => {
    const bcf = D.require('data/bcf-xml'); const guid = bcf.newGuid(); const view = bcf.newGuid(); const part = '0123456789ABCDEFGHIJKL';
    const topic = { guid, title: 'Dörr <A&B> "1"', description: 'rad ett\nrad två\uffff', topic_type: 'Fråga', topic_status: 'Öppen', priority: 'Hög', labels: ['a, b', 'å'], assigned_to: 'kajsa@example.se', creation_author: 'bo@example.se',
      creation_date: '2024-03-31T02:30:00+02:00', due_date: '2024-12-31', reference_links: ['https://example.se/?a=1&b=2'] };
    const camera = { camera_view_point: { x: 6580000.123, y: -0.5, z: 1e-7 }, camera_direction: { x: 0, y: 1, z: 0 }, camera_up_vector: { x: 0, y: 0, z: 1 }, field_of_view: 45, aspect_ratio: 1.6 };
    const blob = await bcf.write([{ topic, comments: [{ guid: bcf.newGuid(), date: '2024-04-01T08:00:00Z', author: 'bo@example.se', comment: '=1+1; "ja"', viewpoint_guid: view }],
      viewpoints: [{ viewpoint: { guid: view, perspective_camera: camera, components: { selection: [{ ifc_guid: part }], visibility: { default_visibility: false, exceptions: [{ ifc_guid: part }] } } } }] }]);
    const got = await bcf.read(await blob.arrayBuffer()); const back1 = got.topics[0];
    for (const k of ['guid', 'title', 'topic_type', 'topic_status', 'priority', 'labels', 'assigned_to', 'creation_author', 'creation_date', 'reference_links']) assert.deepEqual(back1[k], topic[k], k);
    assert.equal(back1.description, 'rad ett\nrad två');
    assert.equal(back1.due_date, '2024-12-31T00:00:00Z');
    assert.equal(got.comments[0].comment, '=1+1; "ja"');
    const sorted = (o) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
    assert.deepEqual(sorted(got.viewpoints[0].perspective_camera), sorted(camera), 'a camera far from the origin');
    assert.deepEqual([got.viewpoints[0].components.visibility.default_visibility, got.viewpoints[0].components.selection[0].ifc_guid], [false, part]);
  }, 30000);

  test('import: lines in a cell of a table in HTML, Markdown and Word do not run together', async (assert) => {
    const read = async (parts, name, options = {}) => { const p = await importer.preview(new File(parts, name), options); return p.dataRows.map((r) => r.map(String)); };
    const want = [['10 20', 'ett två'], ['3', 'fet text']];
    assert.deepEqual(await read(['<table><tr><th>a</th><th>b</th></tr><tr><td>10<br>20</td><td><p>ett</p><p>två</p></td></tr><tr><td>3</td><td><b>fe</b>t text</td></tr></table>'], 't.html'), want);
    assert.deepEqual(await read(['| a | b |\n| --- | --- |\n| 10<br>20 | ett<br>två |\n| 3 | fet text |\n'], 't.md'), want);
    assert.equal((await importer.preview(new File(['# Lista\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n'], 'lista.md'), {})).importer, 'tables', 'a table under a heading is a table');
    assert.equal((await importer.preview(new File(['# Text\n\nEn rad.\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n'], 'text.md'), {})).importer, 'documents', 'a text with a table in it is a document');
    const cell = (xml) => `<w:tc><w:p><w:r>${xml}</w:r></w:p></w:tc>`; const t1 = (x) => `<w:t xml:space="preserve">${x}</w:t>`;
    const word = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tr>${cell(t1('a'))}${cell(t1('b'))}</w:tr><w:tr>${cell(t1('10') + '<w:br/>' + t1('20'))}${cell(t1('ett') + '<w:tab/>' + t1('två'))}</w:tr><w:tr>${cell(t1('3'))}${cell(t1('fe') + t1('t text'))}</w:tr></w:tbl></w:body></w:document>`;
    assert.deepEqual((await read([await zip.createZip({ 'word/document.xml': word })], 't.docx')).slice(-2), want);
    // As in Markdown: a heading and a caption may stand by the table; text, a picture or one table more makes a document.
    const kind = async (/** @type {string} */ before, after = '') => (await importer.preview(new File([await zip.createZip({ 'word/document.xml': word.replace('<w:body>', '<w:body>' + before).replace('</w:body>', after + '<w:sectPr/></w:body>') })], 'lista.docx'), {})).importer;
    const p = (text, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r>${t1(text)}</w:r></w:p>`;
    assert.equal(await kind(p('Lista', 'Rubrik1') + p('Tabell 1', 'Beskrivning'), '<w:p/>'), 'tables', 'a table under a heading is a table');
    assert.equal(await kind(p('Lista', 'Rubrik1') + p('En rad.')), 'documents', 'a text with a table in it is a document');
    assert.equal(await kind(p('Ett', 'Rubrik1') + p('Två', 'Rubrik2')), 'documents', 'headings over headings are a document');
    assert.equal(await kind('', '<w:p><w:r><w:drawing/></w:r></w:p>'), 'documents', 'a picture is not lost');
    assert.equal(await kind('', '<w:tbl><w:tr>' + cell(t1('c')) + '</w:tr></w:tbl>'), 'documents', 'two tables are a document');
  }, 30000);

  test('documents: names with underscores, brackets and line breaks stand in Markdown, LaTeX and HTML', async (assert) => {
    await D.ensure(['docgen']);
    const markdown = D.require('docgen/markdown'); const builders = D.require('docgen/builders');
    const ast = markdown.parse('Tabellen min_fil_2024 och _betonat_');
    assert.equal(ast.blocks[0].runs.map((r) => r.text).join(''), 'Tabellen min_fil_2024 och betonat');
    ast.blocks.push({ type: 'table', columns: ['a', 'b'], rows: [['[okänd]', 'rad ett\nrad två'], ['C:\\temp {x}', '']] });
    const md = builders.toMarkdown(ast).text;
    assert.ok(md.includes('| [okänd] | rad ett<br>rad två |'), md);
    const tex = builders.toLatex(ast).text;
    assert.ok(tex.includes('{[}okänd]') && tex.includes('C:\\textbackslash{}temp \\{x\\}'), tex);
    return 'ok';
  }, 30000);

  test('documents: a document per value, also when two values give the same file name', async (assert) => {
    await D.ensure(['docgen']);
    const ds = await make('Per grupp', [{ name: 'grupp', type: 'text' }], [['A/B'], ['A:B'], ['C']]);
    const doc = { name: 'Brev', body: 'Till {{grupp}}' };
    const out = await D.require('docgen/generate').batch(doc, ds.id, { groupColumn: 'grupp', format: 'html' });
    const files = Object.keys(await zip.readZip(out.blob)).filter((n) => n.endsWith('.html'));
    assert.equal(files.length, 3, files.join(', '));
    assert.equal(new Set(out.files).size, 3);
    const fixed = await D.require('docgen/generate').batch(doc, ds.id, { groupColumn: 'grupp', format: 'html', pattern: 'brev' });
    assert.equal(Object.keys(await zip.readZip(fixed.blob)).filter((n) => n.endsWith('.html')).length, 3, 'a pattern without the group');
  }, 60000);

  test('documents: values past the limit get no document, and that is told', async (assert) => {
    const ds = await make('Många grupper', [{ name: 'grupp', type: 'text' }], [['a'], ['b'], ['c']]);
    await D.ensure(['docgen']);
    const run = (limit) => D.require('docgen/generate').batch({ name: 'Brev', body: 'Hej' }, ds.id, { groupColumn: 'grupp', format: 'html', limit });
    const some = await run(2);
    assert.equal(some.count, 2);
    assert.equal(some.left, t('viz.batch.left', { n: 2, all: 3 }));
    assert.ok(some.problems.includes(some.left), 'for a flow\'s log');
    assert.equal((await run(3)).left, '');
  }, 30000);

  test('charts: a file per group, also when two groups give the same file name, and the groups past the limit are told', async (assert) => {
    await D.ensure(['draw']);
    const ds = await make('Diagram per grupp', [{ name: 'grupp', type: 'text' }, { name: 'tal', type: 'number' }], [['A/B', 1], ['A:B', 2], ['C', 3]]);
    const chart = D.require('viz/charts').create('vega', await datasets.get(ds.id), 'Stapel');
    chart.vega.state = D.require('viz/vega-builder').defaultState('bar', await datasets.columns(ds.id));
    const run = (limit) => D.require('viz/batch').run(chart, { groupColumn: 'grupp', formats: ['svg'], width: 300, limit });
    const all = await run(10);
    assert.equal(Object.keys(await zip.readZip(all.blob)).filter((n) => n.endsWith('.svg')).length, 3, all.files.join(', '));
    assert.equal(all.left, '');
    const some = await run(2);
    assert.deepEqual([some.count, some.left], [2, t('viz.batch.left', { n: 2, all: 3 })]);
  }, 60000);

  test('review: a package tells neither the values, the names nor the comments that the review took out', async (assert) => {
    const mail = 'kajsa@example.se';
    const ds = await make(`Lista ${mail}`, [{ name: 'epost', type: 'text' }, { name: 'ort', type: 'text' }], [[mail, 'Umeå'], ['bo@example.se', 'Luleå']], { description: `Från ${mail}` });
    await datasets.appendLog(await datasets.ensureOpen(ds.id), 'op', { description: `Ersätt ${mail} i epost` });
    await D.require('data/comments').add(ds.id, { text: `Ring ${mail}` });
    const found = await shareScan.inspect(ds.id);
    assert.ok(found.parts.some((p) => p.kind === 'filename'), 'the name and the description are flagged');
    const res = await workspace.bundle({ name: 'Paket', datasetIds: [ds.id], author: '', message: '', include: {}, datapackage: true,
      transform: { [ds.id]: { drop: ['epost'], hash: [], mask: [], side: {}, filename: true, comments: true } } });
    const files = await zip.readZip(res.blob);
    const leaks = [];
    for (const [path, bytes] of Object.entries(files)) if (new TextDecoder('latin1').decode(bytes).includes(mail) || path.includes(mail)) leaks.push(path);
    assert.deepEqual(leaks, [], 'the address is in no file of the package');
    const log = new TextDecoder().decode(files['CHANGELOG.md']);
    assert.ok(log.includes(t('log.action.op')), 'that a step was made is told: ' + log);
    const meta = await datasets.get(ds.id);
    const copy = await shareScan.exportCopy(meta, 'xml', { drop: ['epost'], hash: [], mask: [], side: {}, filename: true, comments: true });
    assert.ok(!copy.filename.includes(mail) && !(await copy.blob.text()).includes(mail), copy.filename);
    assert.ok((await datasets.get(ds.id)).name.includes(mail), 'the dataset itself is as it was');
  }, 60000);

  test('data package: a part that cannot be read stops the whole, and the person is told which', async (assert) => {
    const dp = await D.ensure(['import'], () => D.require('io/datapackage'));
    const part = (name, encoding) => ({ name, title: name, path: name + '.csv', encoding, schema: { fields: [{ name: 'a', type: 'integer' }] } });
    const file = new File([await zip.createZip({ 'datapackage.json': JSON.stringify({ name: 'halv', resources: [part('halv-ett', 'utf-8'), part('halv-tva', 'x-finns-inte')] }), 'halv-ett.csv': 'a\n1\n', 'halv-tva.csv': 'a\n2\n' })], 'halv.zip');
    const before = (await datasets.list('all')).length;
    const failure = (work) => work.then(() => '', (err) => String((err && err.message) || err));
    assert.ok(await failure(dp.importFile(file)), 'the import fails');
    assert.equal((await datasets.list('all')).length, before, 'nothing half is left behind');
    const told = await failure(dp.bundleFiles([{ name: 'Trasig tabell', bytes: new TextEncoder().encode('no database at all '.repeat(100)) }], 'Paket'));
    assert.ok(told.includes('Trasig tabell'), told);
  }, 30000);

  test('import: times with a zone keep their instant in one zone per column, and the import says which', async (assert) => {
    const file = new File(['utc,lokal,blandad\n2024-01-01T23:30:00Z,2024-07-01T12:00:00+02:00,2024-01-01T10:00:00Z\n2024-06-01T08:00:00Z,2024-01-01T12:00:00+01:00,2024-01-01T10:00:00+0100\n2024-06-01T08:00:00.5Z,2024-01-01T00:30:00Z,2024-01-01 07:00\n'], 'tider.csv');
    for (const options of [{}, { stream: true }]) {
      const meta = await importer.run(file, options, null, 'Tider'); created.push(meta.id);
      const rows = await datasets.allRows(meta.id);
      assert.deepEqual(rows.map((r) => r[0]), ['2024-01-01 23:30:00', '2024-06-01 08:00:00', '2024-06-01 08:00:00']);
      assert.deepEqual(rows.map((r) => r[1]), ['2024-07-01 12:00:00', '2024-01-01 13:00:00', '2024-01-01 02:30:00']);
      assert.deepEqual(rows.map((r) => r[2]), ['2024-01-01 11:00:00', '2024-01-01 10:00:00', '2024-01-01 07:00:00']);
      const columns = await datasets.columns(meta.id);
      assert.deepEqual(columns.map((c) => c.description), ['UTC', '+02:00', '+01:00'].map((zone) => t('import.zone.column', { zone })));
      assert.deepEqual(meta.importNotes.map((n) => n.text), [t('import.note.zone', { column: 'utc', zone: 'UTC' }), t('import.note.zone', { column: 'lokal', zone: '+02:00' }), t('import.note.zone.mixed', { column: 'blandad', zone: '+01:00' })]);
      await datasets.appendRows(meta.id, { columns: ['utc'], rows: [['2024-01-01T02:00:00+02:00']] });
      assert.equal((await datasets.allRows(meta.id))[3][0], '2024-01-01 00:00:00', 'a later row in the column\'s zone');
    }
    const text = await make('Tid som text', [{ name: 'tid', type: 'text' }], [['2024-01-01T10:00:00Z'], ['2024-01-01T12:00:00+02:00']]);
    await D.require('data/recipes').apply(text.id, 'set_type', { column: 'tid', type: 'datetime' });
    assert.deepEqual((await datasets.allRows(text.id)).map((r) => r[0]), ['2024-01-01 12:00:00', '2024-01-01 12:00:00']);
    assert.equal((await datasets.columns(text.id))[0].description, t('import.zone.column', { zone: '+02:00' }));
  }, 60000);

  test('import: values lost to a type the person chose are counted and told with their first rows', async (assert) => {
    const file = new File(['a,b\n1,x\nett,y\n2.5,z\n,w\ntre,v\nfyra,u\n'], 'val.csv');
    const specs = [{ name: 'a', type: 'integer', include: true, asked: true }, { name: 'b', type: 'text', include: true }];
    for (const options of [{}, { stream: true }]) {
      const meta = await importer.run(file, options, specs, 'Val'); created.push(meta.id);
      assert.equal(meta.importNotes.length, 1);
      assert.equal(meta.importNotes[0].kind, 'warn');
      const said = meta.importNotes[0].text;
      assert.ok(said.startsWith('4 ') && [[2, 'ett'], [3, '2.5'], [5, 'tre']].every(([row, value]) => said.includes(t('import.note.lost.row', { row, value }))) && !said.includes('fyra'), said);
    }
  }, 60000);

  test('round trip: a GeoPackage keeps heights, and plans stay in the plane', async (assert) => {
    const point = { type: 'Point', coordinates: [15, 60, 12.5] }; const line = { type: 'LineString', coordinates: [[15, 60, 1], [15.1, 60.1, 2]] }; const flat = { type: 'Point', coordinates: [15, 60] };
    const ds = await make('Höjder', [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], [['punkt', JSON.stringify(point)], ['linje', JSON.stringify(line)], ['plan', JSON.stringify(flat)]]);
    const { columns, rows } = await back(ds.id, 'gpkg', {}, 'gpkg');
    const at = columns.findIndex((c) => /geom/i.test(c.name));
    assert.deepEqual(rows.map((r) => JSON.parse(r[at])), [point, line, flat]);
    const kinds = D.require('io/export-kinds'); const read = D.require('io/importers/sqlite');
    const bytes = await kinds.writeGeoPackage({ flat: true, features: [{ table: 'x', columns: [], rows: [{ geometry: point, values: [] }] }] });
    assert.deepEqual(JSON.parse((await read.parse(new File([bytes], 'x.gpkg'), { table: 'x' })).rows[0][1]), flat);
  }, 60000);

  test('round trip: JSON and GeoJSON keep columns named after years in their place, and the features\' ids', async (assert) => {
    const names = ['kommun', '2023', '2022', 'summa'];
    const ds = await make('År som kolumner', names.map((name, i) => ({ name, type: i ? 'integer' : 'text' })), [['Umeå "a": 1', 1, 2, 3]]);
    const json = await back(ds.id, 'json', {}, 'json');
    assert.deepEqual([json.columns.map((c) => c.name), json.rows], [names, [['Umeå "a": 1', 1, 2, 3]]]);
    const feature = (id, more) => ({ type: 'Feature', id, properties: Object.assign({ namn: 'x' }, more), geometry: { type: 'Point', coordinates: [15, 60] } });
    const read = async (features) => { const meta = await importer.run(new File([JSON.stringify({ type: 'FeatureCollection', features })], 'f.geojson'), {}, null, 'Id'); created.push(meta.id); return meta; };
    const plain = await read([feature('a.1'), feature('a.2')]);
    assert.deepEqual((await datasets.allRows(plain.id)).map((r) => r[0]), ['a.1', 'a.2']);
    const out = JSON.parse(await (await exporter.exportDataset(plain.id, 'geojson')).blob.text());
    assert.deepEqual(out.features.map((f) => f.id), ['a.1', 'a.2']);
    assert.ok((await datasets.columns((await read([feature(7, { id: 'egen' })])).id)).some((c) => c.name === 'feature_id'), 'a property id of its own keeps its name');
    assert.equal((await datasets.columns((await read([feature(7, { id: 7 })])).id)).filter((c) => /id$/.test(c.name)).length, 1);
  }, 60000);

  test('data package: a table whose file is missing is named', async (assert) => {
    const part = (name) => ({ name, path: name + '.csv', schema: { fields: [{ name: 'a', type: 'integer' }] } });
    const file = new File([await zip.createZip({ 'datapackage.json': JSON.stringify({ name: 'p', resources: [part('finns'), part('borta')] }), 'finns.csv': 'a\n1\n' })], 'p.zip');
    const meta = await importer.run(file, {}, null, 'Finns'); created.push(meta.id);
    assert.deepEqual(meta.importNotes, [{ text: t('import.note.missing', { n: 1, names: 'borta' }), kind: 'warn' }]);
  }, 30000);

  test('documents: a year is written without a space, other numbers with one', async (assert) => {
    await D.ensure(['docgen']);
    const ds = await make('Årtal', [{ name: 'ar', type: 'integer' }, { name: 'byggår', type: 'integer' }, { name: 'antal', type: 'integer' }], [[2024, 1987, 2024]]);
    const ctx = await D.require('docgen/template').buildContext(ds.id);
    assert.deepEqual([ctx.rader[0].ar, ctx.rader[0]['byggår'], ctx.storsta.ar], ['2024', '1987', '2024']);
    assert.ok(ctx.rader[0].antal !== '2024' && ctx.rader[0].antal.replace(/\D/g, '') === '2024', ctx.rader[0].antal);
  }, 30000);

  test('exif: what an encoder writes of size and colours by itself is no camera, and one tag more is', async (assert) => {
    const exif = D.require('data/exif');
    // As Safari's canvas writes a JPEG: APP1 with which way up, colours and size, and an empty Photoshop record.
    const tiff = (extra) => {
      const own = [[0x0112, 3, 1], [0x8769, 4, 0]].concat(extra ? [[extra, 2, 0x41]] : []).sort((a, b) => a[0] - b[0]); const sub = [[0xA001, 3, 1], [0xA002, 4, 200], [0xA003, 4, 150]];
      const b = new Uint8Array(8 + 6 + own.length * 12 + 6 + sub.length * 12); const v = new DataView(b.buffer); const second = 8 + 6 + own.length * 12; b.set([0x4D, 0x4D, 0, 42]); v.setUint32(4, 8);
      const write = (at, list) => { v.setUint16(at, list.length); list.forEach(([tag, type, value], i) => { const e = at + 2 + i * 12; v.setUint16(e, tag); v.setUint16(e + 2, type); v.setUint32(e + 4, 1); if (tag === 0x8769) v.setUint32(e + 8, second); else if (type === 3) v.setUint16(e + 8, value); else if (type === 2) b[e + 8] = value; else v.setUint32(e + 8, value); }); };
      write(8, own); write(second, sub); return b;
    };
    const text = (s) => Array.from(s).map((c) => c.charCodeAt(0)); const segment = (marker, data) => [0xFF, marker, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
    const record = (size) => [...text('Photoshop 3.0\0'), ...text('8BIM'), 4, 4, 0, 0, 0, 0, 0, size, ...new Array(size).fill(65)]; const jpeg = (...parts) => new Uint8Array([0xFF, 0xD8, ...parts.flat(), 0xFF, 0xD9]);
    const block = (extra) => segment(0xE1, [...text('Exif\0\0'), ...tiff(extra)]);
    assert.equal(exif.told(jpeg(block(0), segment(0xED, record(0)))), null, 'the encoder\'s own');
    for (const extra of [0x0131, 0x0132, 0x8825, 0x010E]) assert.ok(exif.told(jpeg(block(extra))), 'tag ' + extra.toString(16));
    assert.ok(exif.told(jpeg(block(0), segment(0xED, record(4)))), 'a text record that holds something'); assert.ok(exif.told(jpeg(block(0), segment(0xFE, text('Kajsa')))), 'a comment'); assert.ok(exif.told(jpeg(segment(0xE1, text('http://ns.adobe.com/xap/1.0/\0<x/>')))), 'XMP');
    const png = (type, data) => new Uint8Array([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, data.length, ...text(type), ...data, 0, 0, 0, 0, 0, 0, 0, 0, ...text('IEND'), 0, 0, 0, 0]);
    assert.equal(exif.told(png('eXIf', Array.from(tiff(0)))), null); assert.ok(exif.told(png('eXIf', Array.from(tiff(0x010F))))); assert.ok(exif.told(png('tEXt', text('Author\0Kajsa'))));
    // The copy goes without it all the same.
    assert.equal(exif.strip(jpeg(block(0), segment(0xED, record(0)))).length, 4);
    return 'ok';
  });

  test('review: pictures\' camera and author, file names and comments on rows left out do not slip through', async (assert) => {
    const exif = D.require('data/exif'); const files = D.require('data/dataset-files');
    const jpeg = exif.insertApp1(new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]), exif.buildApp1({ artist: 'Kajsa Ek', make: 'Kameran', model: 'X1' }));
    const mail = 'kajsa@example.se'; const own = `bild ${mail}.jpg`;
    const ds = await make('Bilder ut', [{ name: 'fil', type: 'text' }, { name: 'ort', type: 'text' }], [[own, 'Umeå'], ['b.jpg', 'Luleå']], { kind: 'images' });
    for (const name of [own, 'b.jpg']) await files.put(await datasets.ensureOpen(ds.id), [{ name, kind: 'original', type: 'image/jpeg', bytes: jpeg }]);
    const comments = D.require('data/comments');
    await comments.add(ds.id, { text: 'Om den första', target: { key: `image:${own}`, label: own, open: null } });
    await comments.add(ds.id, { text: 'Om den andra', target: { key: 'image:b.jpg', label: 'b.jpg', open: null } });
    await comments.add(ds.id, { text: 'Om orten', column: 'ort' });
    const found = await shareScan.inspect(ds.id);
    const camera = found.parts.find((p) => p.id === 'camera'); const names = found.parts.find((p) => p.id === 'filenames');
    assert.deepEqual([camera.count, camera.names, camera.start], [2, ['Kajsa Ek', 'Kameran X1'], 'remove']);
    assert.deepEqual([names.names, names.start], [[own], 'mask']);
    const engineOf = async (tr) => { const e = new (D.require('engines/sqlite').SqliteEngine)(); await e.start(); await e.open(await shareScan.copy(ds.id, tr)); return e; };
    const clean = await engineOf({ camera: true, filenames: true });
    try {
      const got = (await clean.exec('select name, bytes from _files order by name'))[0].values;
      assert.ok(got.length === 2 && got.every((r) => !String(r[0]).includes(mail) && !exif.told(r[1])), got.map((r) => r[0]).join(', '));
      assert.equal(Number((await clean.exec('select count(*) from data where fil in (select name from _files)'))[0].values[0][0]), 2, 'the rows still name their files');
    } finally { clean.terminate(); }
    const part = await engineOf({ only: [2], drop: ['ort'] });
    try { assert.deepEqual((await part.exec('select text from _comments'))[0].values.map((r) => r[0]), ['Om den andra']); } finally { part.terminate(); }
    assert.equal((await comments.list(ds.id)).length, 3, 'the dataset itself is as it was');
    assert.equal(await shareScan.inWords({ name: `Lista ${mail}` }, { filename: true }, `Förslag: Lista ${mail}`), 'Förslag: ' + await shareScan.nameOf({ name: `Lista ${mail}` }, { filename: true }));
  }, 60000);

  test('round trip: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
