// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for document generation: template context and Mustache rendering, table and chart tags, the
 * Markdown parser, the HTML/Markdown/LaTeX/DOCX/PDF builders, built-in and saved templates, batch
 * generation and the Dokument tab in Exportera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const template = D.require('docgen/template');
  const markdown = D.require('docgen/markdown');
  const builders = D.require('docgen/builders');
  const office = D.require('docgen/builders-office');
  const documents = D.require('docgen/documents');
  const generate = D.require('docgen/generate');
  const charts = D.require('viz/charts');
  const builder = D.require('viz/vega-builder');
  const zip = D.require('platform/storage/zip');
  const t = D.require('ui/i18n').t;
  const created = []; const chartIds = []; const docIds = [];
  let id = null;
  const NBSP = ' ';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { if (fn()) return; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const CSV = 'kommun;lan;ar;befolkning\nStockholm;Stockholms län;2023;984748\nGöteborg;Västra Götalands län;2023;596841\nMalmö;Skåne län;2023;362133\nStockholm;Stockholms län;2024;995574\nGöteborg;Västra Götalands län;2024;608993\nMalmö;Skåne län;2024;365644\n';

  test('docgen: test dataset and a saved chart', async () => {
    const meta = await importer.run(new File([CSV], 'dok.csv'), {}, [
      { name: 'kommun', type: 'text', include: true }, { name: 'lan', type: 'text', include: true }, { name: 'ar', type: 'integer', include: true }, { name: 'befolkning', type: 'integer', include: true }], 'Doktest');
    id = meta.id; created.push(id);
    const columns = await datasets.columns(id);
    const chart = charts.create('vega', meta, 'Doktest-diagram');
    chart.vega.state = builder.defaultState('bar', columns);
    const saved = await charts.save(chart); chartIds.push(saved.id);
    return 'dataset ' + id;
  });

  test('docgen: a value that begins as a list, a heading or a quote stays the text it is (P-1203)', async (assert) => {
    for (const s of ['1) Första', '2. Andra', '- tre', '# fyra', '> fem', 'a (b) [c](d) *e* |f|']) { const { blocks } = markdown.parse(markdown.literal(s)); assert.deepEqual([blocks.length, blocks[0].type, markdown.plain(blocks[0].runs)], [1, 'paragraph', s]); }
    return 'ok';
  });

  test('docgen: context and Mustache rendering with Swedish numbers and no HTML escaping', async (assert) => {
    const ctx = await template.buildContext(id);
    assert.equal(ctx.datamangd, 'Doktest'); assert.equal(ctx.antal_rader, '6'); assert.equal(ctx.kolumner.length, 4);
    assert.equal(ctx.summor.befolkning, '3' + NBSP + '913' + NBSP + '933');
    assert.equal(ctx.storsta.befolkning, '995' + NBSP + '574');
    const res = await template.renderTemplate('# {{datamangd}}\n\n{{#rader}}- {{kommun}} {{ar}}: {{befolkning}}\n{{/rader}}\nSumma {{summor.befolkning}} & klart <b>', ctx);
    assert.ok(res.text.includes('- Stockholm 2' + NBSP + '023: 984' + NBSP + '748') || res.text.includes('- Stockholm 2023: 984' + NBSP + '748'), res.text.slice(0, 200));
    assert.ok(res.text.includes('& klart <b>'), 'Mustache does not HTML-escape');
    const grp = await template.buildContext(id, { group: { column: 'kommun', value: 'Malmö' } });
    assert.equal(grp.antal_rader, '2'); assert.equal(grp.grupp, 'Malmö'); assert.equal(grp.gruppkolumn, 'kommun');
    const cb = await template.codebookContext(id);
    assert.equal(cb.kolumner.length, 4); assert.equal(cb.kolumner[0].unika, '3'); assert.ok('dubbletter' in cb);
  });

  test('docgen: table and chart tags are resolved into blocks', async (assert) => {
    const spec = template.parseTableSpec('kolumner: kommun, befolkning; sortera: befolkning fallande; topp: 2; filter: ar = 2024 och kommun != Malmö; rubrik: Störst');
    assert.deepEqual(spec.kolumner, ['kommun', 'befolkning']); assert.deepEqual(spec.sortera, { col: 'befolkning', dir: 'desc' }); assert.equal(spec.topp, 2); assert.equal(spec.filter.length, 2); assert.equal(spec.filter[1].op, '!='); assert.equal(spec.rubrik, 'Störst');
    assert.deepEqual(template.parseChartOptions(' | bredd: 600 | hojd: 300'), { bredd: 600, hojd: 300 });
    const ctx = await template.buildContext(id);
    const res = await template.renderTemplate('Intro\n{{#tabell}}kolumner: kommun, befolkning; sortera: befolkning fallande; topp: 2; filter: ar = 2024{{/tabell}}\n{{#tabell}}kalla: kolumner{{/tabell}}\n{{diagram "Doktest-diagram" | bredd: 400}}\n{{diagram "Finns inte"}}\n{{sidbrytning}}\nSlut', ctx);
    assert.equal(res.tables.length, 2);
    assert.deepEqual(res.tables[0].rows[0], ['Stockholm', '995' + NBSP + '574']); assert.equal(res.tables[0].rows.length, 2); assert.deepEqual(res.tables[0].numeric, [false, true]);
    assert.equal(res.tables[1].rows.length, 4);
    assert.ok(res.images[0].png && res.images[0].png.byteLength > 500 && res.images[0].width > 100, 'chart rendered ' + JSON.stringify([res.images[0].width, res.images[0].height, res.images[0].error]));
    assert.ok(res.images[1].error && res.images[1].error.includes('Finns inte'), 'missing chart reported');
    const ast = markdown.parse(res.text, res);
    assert.deepEqual(ast.blocks.map((b) => b.type), ['paragraph', 'table', 'table', 'image', 'paragraph', 'pagebreak', 'paragraph']);
  }, 30000);

  test('docgen: a chart in a document is drawn for white paper in the dark theme too', async (assert) => {
    const theme = D.require('ui/theme'); const was = theme.get(); const chart = D.require('viz/theme');
    try {
      theme.set('dark'); const dark = chart.tokens().background; const paper = await chart.onPaper(async () => chart.tokens());
      assert.equal(paper.dark, false); assert.ok(paper.background !== dark, paper.background); assert.equal(chart.tokens().background, dark, 'the page keeps its theme');
      const res = await template.renderTemplate('{{diagram "Doktest-diagram" | bredd: 200}}', await template.buildContext(id));
      const bitmap = await createImageBitmap(new Blob([res.images[0].png], { type: 'image/png' })); const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const g = canvas.getContext('2d'); g.drawImage(bitmap, 0, 0); assert.ok(Array.from(g.getImageData(2, 2, 1, 1).data.slice(0, 3)).every((v) => v > 230), 'a light corner');
    } finally { theme.set(was); }
    return 'ok';
  });

  test('docgen: {{diagram}} without a name puts in the dataset\'s own charts, and yes and no are words', async (assert) => {
    const ctx = await template.buildContext(id);
    const res = await template.renderTemplate('{{#har_diagram}}## Diagram{{/har_diagram}}\n\n{{diagram}}', ctx);
    assert.ok(res.images.length >= 1 && res.images[0].caption === 'Doktest-diagram' && res.images[0].png, 'its saved chart: ' + JSON.stringify(res.images.map((x) => x.error || x.caption)));
    assert.ok(res.text.includes('## Diagram'));
    const bare = await template.renderTemplate('{{#har_diagram}}## Diagram{{/har_diagram}}{{diagram}}', Object.assign({}, ctx, { _datasetId: 'finns-inte' }));
    assert.equal(bare.images.length, 0); assert.ok(!bare.text.includes('Diagram'), 'no heading over nothing');
    const meta = await importer.run(new File(['hus;klar\nA;ja\nB;nej\n'], 'klar.csv'), {}, [{ name: 'hus', type: 'text' }, { name: 'klar', type: 'boolean' }], 'Klar eller ej');
    created.push(meta.id);
    assert.deepEqual((await template.buildContext(meta.id)).rader.map((r) => r.klar), [t('common.yes'), t('common.no')]);
  }, 30000);

  test('docgen: markdown subset parses headings, inline runs, lists, tables and rules', (assert) => {
    const ast = markdown.parse('# Rubrik\n\nText med **fet** och *kursiv* och `kod` och [länk](https://x.se).\n\n- a\n- b\n\n1. ett\n2. två\n\n| k | v |\n|---|---:|\n| x | 1 |\n\n---\n## Under\nSista raden\nfortsätter');
    const [h1, p, ul, ol, table, rule, h2, last] = ast.blocks;
    assert.equal(h1.type, 'heading'); assert.equal(h1.level, 1); assert.equal(markdown.plain(h1.runs), 'Rubrik');
    assert.ok(p.runs.some((r) => r.bold && r.text === 'fet') && p.runs.some((r) => r.italic && r.text === 'kursiv') && p.runs.some((r) => r.code && r.text === 'kod') && p.runs.some((r) => r.link === 'https://x.se'), JSON.stringify(p.runs));
    assert.ok(ul.type === 'list' && !ul.ordered && ul.items.length === 2);
    assert.ok(ol.type === 'list' && ol.ordered && ol.items.length === 2);
    assert.ok(table.type === 'table' && table.columns.length === 2 && table.rows[0][1] === '1' && table.numeric[1] === true, JSON.stringify(table));
    assert.equal(rule.type, 'rule'); assert.equal(h2.level, 2); assert.equal(markdown.plain(last.runs), 'Sista raden fortsätter');
    assert.equal(markdown.title(ast), 'Rubrik');
  });

  /** What keeps an HTML page we write from a reader who does not see it, as far as a program can tell. @param {string} html @returns {string[]} */
  function pageFaults(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html'); const faults = [];
    if (!/^[a-z]{2}$/.test(doc.documentElement.lang)) faults.push('language');
    if (!doc.title.trim()) faults.push('title');
    let level = 0; for (const h of doc.querySelectorAll('h1,h2,h3,h4,h5,h6')) { const n = Number(h.tagName[1]); if (n > level + 1) faults.push('heading ' + h.textContent); level = n; }
    for (const th of doc.querySelectorAll('th')) if (!th.getAttribute('scope')) faults.push('table head ' + th.textContent);
    for (const table of doc.querySelectorAll('table')) if (!table.querySelector('th')) faults.push('table');
    for (const img of doc.querySelectorAll('img')) if (!(img.getAttribute('alt') || '').trim()) faults.push('picture');
    for (const a of doc.querySelectorAll('a')) if (!a.textContent.trim()) faults.push('link');
    return faults;
  }
  /** The same for a Word file's parts. @param {Record<string, any>} parts @returns {string[]} */
  function wordFaults(parts) {
    const xml = (name) => new DOMParser().parseFromString(zip.text(parts[name]), 'application/xml'); const faults = [];
    const body = xml('word/document.xml'); const all = (node, name) => Array.from(node.getElementsByTagName(name));
    if (!all(xml('word/styles.xml'), 'w:docDefaults').some((d) => all(d, 'w:lang').some((l) => /^[a-z]{2}-[A-Z]{2}$/.test(l.getAttribute('w:val') || '')))) faults.push('language');
    if (!all(xml('docProps/core.xml'), 'dc:title').some((n) => n.textContent.trim())) faults.push('title');
    let level = 0; for (const s of all(body, 'w:pStyle')) { const m = /^Heading(\d)$/.exec(s.getAttribute('w:val') || ''); if (!m) continue; if (Number(m[1]) > level + 1) faults.push('heading'); level = Number(m[1]); }
    for (const table of all(body, 'w:tbl')) if (!all(all(table, 'w:tr')[0], 'w:tblHeader').length || !all(table, 'w:tblLook').some((l) => l.getAttribute('w:firstRow') === 'true')) faults.push('table');
    for (const p of all(body, 'wp:docPr')) if (!(p.getAttribute('descr') || '').trim()) faults.push('picture');
    for (const a of all(body, 'w:hyperlink')) if (!a.textContent.trim()) faults.push('link');
    return faults;
  }
  test('docgen: a list item goes on over the lines set in under it, and a line that is not set in ends the list (P-1539, G764)', (assert) => {
    const { blocks } = markdown.parse('- Enter sparar,\n  **Esc\n  avbryter** allt.\n- Tab går vidare.\n\n1. ett\n   och mer\n2. två\nefter');
    assert.deepEqual(blocks.map((b) => b.type), ['list', 'list', 'paragraph']);
    assert.deepEqual(blocks[0].items.map(markdown.plain), ['Enter sparar, Esc avbryter allt.', 'Tab går vidare.']);
    assert.ok(blocks[0].items[0].some((r) => r.bold && r.text === 'Esc avbryter'), JSON.stringify(blocks[0].items[0]));
    assert.deepEqual(blocks[1].items.map(markdown.plain), ['ett och mer', 'två']);
    assert.equal(markdown.plain(blocks[2].runs), 'efter');
  });

  test('docgen: Word and HTML files name their language and title, their headings skip no level, tables have heads, pictures and links have texts', async (assert) => {
    const ast = markdown.parse('### Först\n\n#### Under\n\n[ ](https://example.org/x) och [sidan](https://example.org/)\n\n| Namn | Antal |\n|---|---:|\n| [ett](https://example.org/1) | 1 |\n');
    const png = await (await smallPng()).arrayBuffer();
    ast.blocks.push({ type: 'image', png, width: 4, height: 4, caption: 'Bild', alt: 'Huset från söder' }, { type: 'image', png, width: 4, height: 4, caption: '' });
    const html = builders.toHtml(ast, { title: 'Prov' });
    assert.deepEqual(pageFaults(html), []);
    assert.ok(html.includes('<h1>Först</h1>') && html.includes('<h2>Under</h2>') && html.includes('alt="Huset från söder"') && html.includes(`alt="${D.t('doc.picture.undescribed')}"`) && html.includes('<a href="https://example.org/x">https://example.org/x</a>'));
    assert.equal(ast.blocks[0].level, 3, 'the document itself is not changed');
    assert.deepEqual(wordFaults(await zip.readZip(await office.toDocx(ast, { title: 'Prov' }))), []);
    // The inspections find what they look for.
    assert.deepEqual(pageFaults('<html><body><h1>a</h1><h3>b</h3><img src="x" alt=""><table><tr><th>c</th></tr></table><a href="#"></a></body></html>'), ['language', 'title', 'heading b', 'table head c', 'picture', 'link']);
    // A dashboard's page, with a neighbours' table after it.
    const page = await D.require('docgen/neighbour-page').build({ title: 'Granne', intro: 'Om', facts: [{ label: 'Höjd', value: '7 m' }], views: [{ label: 'Från söder', src: 'data:image/png;base64,AAAA' }], note: 'Underlag' });
    assert.deepEqual(pageFaults(await page.text()), []);
  });
  const smallPng = async () => { const c = document.createElement('canvas'); c.width = 4; c.height = 4; c.getContext('2d').fillRect(0, 0, 4, 4); return /** @type {Promise<Blob>} */ (new Promise((r) => c.toBlob(/** @type {any} */ (r), 'image/png'))); };

  test('docgen: HTML, Markdown, LaTeX, DOCX and PDF builders escape and structure the content', async (assert) => {
    const ast = markdown.parse('# Titel & test\n\nStycke med <taggar> och 100 % säkert.\n\n| kommun | varde |\n|---|---:|\n| Malmö | 1 234 |\n');
    const html = builders.toHtml(ast, {});
    assert.ok(html.includes('<title>Titel &amp; test</title>') && html.includes('&lt;taggar&gt;') && html.includes('<table>') && html.includes('class="num"'), 'html escaped and structured');
    const dom = builders.toDom(ast);
    assert.equal(dom.querySelectorAll('table').length, 1); assert.ok(!dom.querySelector('taggar'), 'no injected elements');
    const md = builders.toMarkdown(ast);
    assert.ok(md.text.includes('# Titel & test') && md.text.includes('| kommun | varde |') && md.text.includes('---:'), md.text);
    const tex = builders.toLatex(ast, {});
    assert.ok(tex.text.includes('\\title{Titel \\& test}') && tex.text.includes('\\toprule') && tex.text.includes('100 \\%') && tex.text.includes('\\begin{longtable}{lr}'), tex.text.slice(0, 700));
    const docxBlob = await office.toDocx(ast, { title: 'Test' });
    assert.ok(docxBlob.size > 2000, 'docx size ' + docxBlob.size);
    const parts = await zip.readZip(docxBlob);
    const xml = zip.text(parts['word/document.xml']);
    assert.ok(xml.includes('Malmö') && xml.includes('Titel &amp; test') && xml.includes('<w:tbl>'), 'docx xml contains text and a table');
    const pdf = await office.toPdf(ast, { title: 'Test' });
    assert.equal(pdf.type, 'application/pdf');
    assert.equal(new TextDecoder().decode(new Uint8Array(await pdf.slice(0, 5).arrayBuffer())), '%PDF-');
    assert.ok(pdf.size > 1000, 'pdf size ' + pdf.size);
  }, 30000);

  test('docgen: a value of a dataset is text in the document, never a heading, a link or a table, and stays so in the Markdown file', async (assert) => {
    const value = 'Klart\n\n# Godkänd\n\n[läs](https://example.org/a) **fet** | x'; const ctx = { _raw: true, datamangd: value, rader: [{ a: value }] };
    const blocksOf = async (body) => { const got = await template.renderTemplate(body, ctx); return markdown.parse(got.text, got).blocks; };
    for (const body of ['Namn: {{datamangd}}', '{{#rader}}{{a}}{{/rader}}']) {
      const blocks = await blocksOf(body);
      assert.deepEqual(blocks.map((b) => b.type), ['paragraph', 'paragraph', 'paragraph'], 'the paragraphs are kept, and nothing else is made');
      assert.ok(blocks.every((b) => b.runs.every((r) => !r.link && !r.bold)), JSON.stringify(blocks));
      assert.equal(markdown.plain(blocks[1].runs), '# Godkänd'); assert.equal(markdown.plain(blocks[2].runs), '[läs](https://example.org/a) **fet** | x');
    }
    assert.equal((await blocksOf('{{{datamangd}}}'))[1].type, 'heading', 'three braces give the value as it is');
    // Out as Markdown and in again, and nothing there that another reader would fetch or run.
    const texts = ['![bild](https://example.org/p.png)', '<img src=x> [a]: b', '# rubrik', '1. ett', '> citat', '- punkt', 'C:\\temp\\[x](y)'];
    const md = builders.toMarkdown({ blocks: texts.map((text) => ({ type: 'paragraph', runs: [{ text }] })).concat(/** @type {any} */ ({ type: 'table', columns: ['a', 'b'], rows: texts.map((x) => [x, 'slut\\| kvar']) })) }).text;
    assert.ok(!/(?<!\\)\]\(|(?<!\\)<img|(?<!\\)\]:/.test(md), md);
    const back = markdown.parse(md).blocks;
    assert.deepEqual(back.slice(0, texts.length).map((b) => [b.type, markdown.plain(b.runs || [])]), texts.map((x) => ['paragraph', x]));
    assert.deepEqual(back[texts.length].rows, texts.map((x) => [x, 'slut\\| kvar'])); assert.ok(!back[texts.length].linked);
    const link = (to) => builders.toMarkdown({ blocks: [{ type: 'paragraph', runs: [{ text: 'x', link: to }] }] }).text.trim();
    assert.deepEqual(['https://example.org/a', 'figures/a.png', 'javascript:alert', 'java&#115;cript:alert'].map(link), ['[x](https://example.org/a)', '[x](figures/a.png)', 'x', 'x']);
    // The report of a dataset's rules is made of the same kind of values.
    const report = D.require('data/rules').toMarkdown({ total: 1, summary: { rules: 1, passed: 0, failed: 1, ran: '2026-12-27T10:00' }, results: [{ rule: { type: 'notnull', column: 'a' }, ok: false, failures: 1, share: 1, sampleColumns: ['a'], sample: [[value]] }] }, { name: value });
    assert.deepEqual(markdown.parse(report).blocks.filter((b) => b.type === 'heading').map((b) => markdown.plain(b.runs)).filter((x) => x === 'Godkänd'), []);
    assert.ok(!markdown.parse(report).blocks.some((b) => b.linked), report);
    return 'ok';
  }, 30000);

  test('docgen: the change log of a package and a plan\'s list of provisions keep every name and text as text', (assert) => {
    const value = 'Klart\n\n# Godkänd\n\n- [läs](https://example.org/a) | x\n\n> citat';
    const made = { log: D.require('data/changelog').markdown({ name: value, author: value, message: value, created: '2026-12-27T10:00', changes: [{ name: value, entries: [{ ts: '2026-12-27T10:00', text: value }] }], comments: [{ dataset: value, author: value, column: value, text: value }] }),
      plan: D.require('data/plan').provisionsMarkdown({ namn: value, beteckning: value, kommun: value, syfte: value }, [{ objekttyp: 'egenskap', beteckning: 'h1', formulering: value, kategori: value, underkategori: value, etikett: value }], { plan: 'Plan', beteckning: 'Beteckning', kommun: 'Kommun', syfte: 'Syfte', motiv: 'Motiv', egenskap: 'Egenskap' }) };
    for (const [kind, md] of Object.entries(made)) {
      const blocks = markdown.parse(md).blocks; const runs = blocks.flatMap((b) => (b.runs || []).concat(...(b.items || [])));
      assert.deepEqual(blocks.filter((b) => b.type === 'heading').map((b) => markdown.plain(b.runs)).filter((x) => /^Godkänd/.test(x)), [], kind);
      assert.ok(!runs.some((r) => r && r.link) && !blocks.some((b) => b.type === 'quote' || b.type === 'table'), kind + ': ' + md); assert.ok(md.includes('\\[läs\\]'), md);
    }
    return 'ok';
  });

  test('docgen: an address in data never ends the LaTeX command it stands in, nor starts another', (assert) => {
    const tex = (md) => builders.toLatex(markdown.parse(md)).text;
    const evil = tex('| a |\n|---|\n| [x](https://example.org/a%20b?q=1&r}\\input{/etc/passwd}#s) |\n');
    assert.ok(evil.includes('\\href{https://example.org/a\\%20b?q=1\\&r\\%7D\\%5Cinput\\%7B/etc/passwd\\%7D\\#s}{x}'), evil);
    assert.ok(!/\\input\{/.test(evil));
    assert.ok(!/\\href/.test(tex('[x](javascript:alert)')), 'only the web and mail, as in the other formats');
    return 'ok';
  });

  test('docgen: a list after a table\'s caption is printed in the text\'s colour, not the caption\'s', async (assert) => {
    const ast = { blocks: [{ type: 'table', caption: 'Rubrik', columns: ['A'], rows: [['1']] }, { type: 'list', items: [[{ text: 'punkt' }]] }] };
    const engine = D.require('engines/pdf');
    const read = await engine.open(new Uint8Array(await (await office.toPdf(/** @type {any} */ (ast), { title: 'Test' })).arrayBuffer()));
    try {
      const list = await (await read.getPage(1)).getOperatorList(); const ops = /** @type {any} */ (globalThis).pdfjsLib.OPS;
      let colour = []; const colours = {};
      list.fnArray.forEach((fn, i) => {
        if (fn === ops.setFillRGBColor) colour = Array.from(list.argsArray[i]);
        else if (fn === ops.showText) colours[list.argsArray[i][0].map((g) => (g && g.unicode) || '').join('')] = colour;
      });
      assert.deepEqual([colours.Rubrik, colours.punkt], [[107, 117, 131], [31, 37, 46]]);
    } finally { await read.destroy(); }
  }, 30000);

  test('docgen: a heading in the PDF never ends a page alone: it goes with the table or text after it', async (assert) => {
    for (const lines of [31, 32, 33, 34, 35, 36]) {
      const blocks = Array.from({ length: lines }, () => ({ type: 'paragraph', runs: [{ text: 'rad' }] }));
      blocks.push(/** @type {any} */ ({ type: 'heading', level: 2, runs: [{ text: 'Avvikelser' }] }), /** @type {any} */ ({ type: 'table', columns: ['Kolumnen'], rows: [['1']] }));
      const read = await D.require('engines/pdf').open(new Uint8Array(await (await office.toPdf(/** @type {any} */ ({ blocks }), { title: 'Test' })).arrayBuffer()));
      try {
        const pages = [];
        for (let i = 1; i <= read.numPages; i++) pages.push((await (await read.getPage(i)).getTextContent()).items.map((x) => x.str).join(' '));
        const where = (/** @type {string} */ word) => pages.findIndex((text) => text.includes(word));
        assert.ok(where('Avvikelser') >= 0 && where('Avvikelser') === where('Kolumnen'), `${lines} lines before: on the same page`);
      } finally { await read.destroy(); }
    }
    return 'ok';
  }, 60000);

  test('docgen: built-in templates generate in every format; saved templates round-trip', async (assert) => {
    const list = await documents.list();
    assert.ok(list.length >= 3 && list.some((d) => d.id === 'builtin-kodbok') && list.some((d) => d.id === 'builtin-rapport'));
    const report = list.find((d) => d.id === 'builtin-rapport');
    const html = await generate.generate(report, id, 'html');
    assert.ok(html.filename.endsWith('.html'));
    const text = await html.blob.text();
    assert.ok(text.includes('Doktest') && text.includes('<table>') && text.includes('Stockholm'), 'report html');
    const kodbok = await generate.generate(list.find((d) => d.id === 'builtin-kodbok'), id, 'md');
    const mdText = await kodbok.blob.text();
    assert.ok(mdText.includes('## kommun') && mdText.includes('Unika värden: 3'), mdText.slice(0, 400));
    const tex = await generate.generate(report, id, 'tex');
    assert.ok(tex.filename.endsWith('.zip'));
    const entries = await zip.readZip(tex.blob);
    assert.ok(entries['main.tex'] && zip.text(entries['main.tex']).includes('\\begin{document}'), 'latex zip');
    assert.ok((await generate.generate(report, id, 'docx')).blob.size > 2000);
    assert.equal((await generate.generate(report, id, 'pdf')).blob.type, 'application/pdf');
    const custom = await documents.save(documents.create('Min mall', '# {{datamangd}}\n\n{{diagram "Doktest-diagram" | bredd: 300}}\n'));
    docIds.push(custom.id);
    const withChart = await generate.generate(custom, id, 'md');
    assert.ok(withChart.filename.endsWith('.zip'), 'markdown with figures is zipped');
    const mdz = await zip.readZip(withChart.blob);
    assert.ok(Object.keys(mdz).some((n) => n.startsWith('figures/')), Object.keys(mdz).join(','));
    const json = documents.exportJson(custom);
    assert.ok(json.includes('dataspatium-doc/1'));
    const imported = await documents.importJson(json); docIds.push(imported.id);
    assert.equal(imported.body, custom.body);
    const prev = await generate.preview(custom, id);
    assert.ok(prev.el.querySelector('h1') && prev.el.querySelector('img'), 'preview DOM with image');
  }, 60000);

  test('docgen: a template from somebody else reads other datasets only after a yes, which is asked once and kept with it; the person\'s own ask nothing (P-3226)', async (assert) => {
    const dialog = D.require('ui/overlays').dialog; const real = dialog.confirm; const asked = /** @type {string[]} */ ([]); let answer = false;
    dialog.confirm = async (/** @type {string} */ text) => { asked.push(text); await wait(50); return answer; };
    const other = await datasets.create({ name: 'Mallens datamängd', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }); created.push(other.id);
    const body = '# {{datamangd}}\n\n{{diagram "Doktest-diagram" | bredd: 300}}\n';
    const pictures = async (/** @type {any} */ doc, /** @type {string} */ on, /** @type {any} */ options) => { const r = await generate.buildAst(doc, on, options); return { n: r.ast.blocks.filter((/** @type {any} */ b) => b.type === 'image' && !b.error && b.png).length, told: r.problems.includes(t('doc.err.others', { name: 'Doktest-diagram' })), r }; };
    try {
      const own = await documents.save(documents.create('Egen', body)); docIds.push(own.id);
      const mine = await pictures(own, other.id, {}); assert.deepEqual([asked.length, mine.told, !!own.received], [0, false, false], 'one\'s own asks nothing');
      const got = await documents.importJson(documents.exportJson(own)); docIds.push(got.id); assert.ok(got.received, 'marked when imported');
      assert.ok(!documents.exportJson(got).includes('received'), 'the mark is no part of the file');
      await pictures(got, /** @type {any} */ (id), {}); assert.equal(asked.length, 0, 'its own dataset is what it is used with');
      const alone = await pictures(got, other.id, { ask: false }); assert.deepEqual([asked.length, alone.told], [0, true], 'where nobody can be asked it is no');
      assert.equal((await documents.get(got.id)).others, undefined, 'and nothing is kept');
      const two = await Promise.all([pictures(got, other.id, {}), pictures(got, other.id, {})]);
      assert.deepEqual([asked.length, two[0].told, two[1].told], [1, true, true], 'one question for both'); assert.ok(asked[0].includes('Doktest (Doktest-diagram)'), asked[0]);
      const html = await (await generate.generate(got, other.id, 'html')).blob.text(); assert.ok(html.includes('Mallens datamängd') && !html.includes('<img'), 'the document is made without them');
      assert.equal(asked.length, 1, 'the no is kept');
      // The panel's copy has been open since before the question: saving it keeps the mark and the answer.
      const saved = await documents.save(Object.assign({}, got, { received: false, others: true })); assert.deepEqual([saved.received, saved.others], [true, false]);
      answer = true; await documents.others(got.id, undefined); const yes = await pictures(got, other.id, {}); assert.deepEqual([asked.length, yes.told, yes.n], [2, false, mine.n]);
      const again = await pictures(got, other.id, {}); assert.deepEqual([asked.length, again.told], [2, false], 'the yes is kept');
      return asked.length + ' questions';
    } finally { dialog.confirm = real; }
  }, 60000);

  test('docgen: batch per group to ZIP (HTML and LaTeX)', async (assert) => {
    const grp = (await documents.list()).find((d) => d.id === 'builtin-grupp');
    const result = await generate.batch(grp, id, { groupColumn: 'kommun', format: 'html', pattern: '{dokument}-{grupp}' });
    assert.equal(result.count, 3);
    const entries = await zip.readZip(result.blob);
    const malmoName = Object.keys(entries).find((n) => n.includes('Malmö') && n.endsWith('.html'));
    assert.ok(malmoName && entries['manifest.json'], Object.keys(entries).join(','));
    const malmo = zip.text(entries[malmoName]);
    assert.ok(malmo.includes('Malmö') && !malmo.includes('Stockholm'), 'rows filtered to the group');
    const texBatch = await generate.batch(grp, id, { groupColumn: 'kommun', format: 'tex' });
    assert.ok(Object.keys(await zip.readZip(texBatch.blob)).some((n) => /\/main\.tex$/.test(n)), 'one folder per group for LaTeX');
  }, 60000);

  test('app: Dokument shows the document over the whole width, and the template, its name, saving, files and help come with Ändra mallen, which is remembered (E1)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = `position:absolute; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px;`; document.body.appendChild(root); const KEY = 'dataspatium.document.template'; localStorage.removeItem(KEY);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); shell.store.set({ selectedId: id }); shell.activate('exportera');
      const go = async () => { await waitFor(() => root.querySelectorAll('.dm-center dm-tabs [role="tab"]').length === 3, 5000, 'three tabs'); /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center dm-tabs [role="tab"]')[2]).click(); await waitFor(() => root.querySelector('.dm-doc-preview h1'), 20000, 'the document'); };
      await go(); const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center')); const box = () => /** @type {HTMLElement} */ (root.querySelector('.dm-doc-preview'));
      const has = (/** @type {string} */ key) => Array.from(center.querySelectorAll('dm-button, dm-input')).some((x) => x.getAttribute('label') === t(key)); const LATER = ['doc.name', 'doc.body', 'doc.save.copy', 'doc.export.template', 'doc.import.template']; const help = () => root.querySelector('.dm-right [data-pane-section="doc-vars"]');
      const shut = { windows: Math.round(center.scrollHeight / center.clientHeight * 100) / 100, wide: Math.round(box().getBoundingClientRect().width / (center.clientWidth) * 100) / 100, over: box().scrollWidth - box().clientWidth, braces: (center.innerText.match(/\{\{/g) || []).length, fields: LATER.filter(has).length };
      console.log('DATASPATIUM-LOG: docgen document ' + JSON.stringify(shut));
      assert.ok(shut.windows <= 1.01 && shut.wide > 0.85 && !shut.braces && !shut.fields, 'the document alone: ' + JSON.stringify(shut)); assert.ok(!help(), 'and no help for writing'); assert.ok(has('doc.create') && has('doc.batch'), 'the ways to a file'); if (innerWidth >= 1400) assert.ok(shut.over <= 0, 'the table has room');
      const drawn = box().querySelector('h1'); const press = () => /** @type {HTMLElement} */ (root.querySelector('[data-doc-edit] button')).click(); press();
      assert.deepEqual(LATER.filter((k) => !has(k)), [], 'all of it beside the document'); assert.ok(box().querySelector('h1') === drawn, 'which is not drawn anew'); await waitFor(help, 3000, 'the help'); assert.equal(root.querySelector('[data-doc-edit] button').getAttribute('aria-pressed'), 'true');
      const text = /** @type {any} */ (Array.from(center.querySelectorAll('dm-input')).find((x) => x.getAttribute('label') === t('doc.body'))); text.value = '# Egen rubrik'; text.dispatchEvent(new Event('input')); press();
      await waitFor(() => box().querySelector('h1') && box().querySelector('h1').textContent === 'Egen rubrik', 5000, 'what was written is in the document when the template is shut'); assert.ok(!has('doc.body') && !help(), 'shut again'); press();
      shell.activate('hantera'); await waitFor(() => !root.querySelector('.dm-doc-preview'), 5000, 'another mode'); shell.activate('exportera'); await go(); assert.ok(has('doc.body') && localStorage.getItem(KEY) === 'open', 'it was open, and is');
      // What was written here is let go of, as a person does, so that no later test meets it.
      const templates = /** @type {any} */ (root.querySelector('.dm-doc-head dm-select')); templates.value = 'builtin-kodbok'; templates.dispatchEvent(new Event('change')); const yes = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button')).find((x) => x.getAttribute('label') === t('doc.discard.ok') && x.querySelector('button'))); await waitFor(yes, 5000, 'the question');
      yes().querySelector('button').click(); await waitFor(() => /** @type {any} */ (root.querySelector('.dm-doc-head dm-select')).value === 'builtin-kodbok' && !document.querySelector('dialog[open]'), 5000, 'another template'); return JSON.stringify(shut);
    } finally { localStorage.removeItem(KEY); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }, 60000);

  test('app: Exportera has Data, Diagram and Dokument tabs and previews a template', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: id });
      shell.activate('exportera');
      await waitFor(() => root.querySelectorAll('.dm-center dm-tabs [role="tab"]').length === 3, 5000, 'three tabs');
      /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center dm-tabs [role="tab"]')[2]).click();
      await waitFor(() => root.querySelector('.dm-doc-preview h1'), 20000, 'document preview');
      assert.ok(root.querySelector('.dm-doc-preview h1').textContent.includes('Doktest'), 'preview shows the dataset name');
      assert.ok(root.querySelector('.dm-doc-preview table'), 'preview has a table');
      const sel = /** @type {any} */ (root.querySelector('.dm-doc-head dm-select'));
      assert.ok(sel.options.length >= 3, 'templates listed: ' + sel.options.length);
      assert.ok(Array.from(root.querySelectorAll('dm-button')).some((b) => b.getAttribute('label') === t('doc.create')), 'create button');
      // A template that names its group is shown with the first one as an example, and says so; the others are shown as they are (E5).
      const example = () => root.querySelector('.dm-doc-preview [data-doc-example]'); assert.ok(!example(), 'no group in this one'); sel.value = 'builtin-grupp'; sel.dispatchEvent(new Event('change'));
      await waitFor(() => example() && root.querySelector('.dm-doc-preview h1'), 20000, 'the example'); const shown = root.querySelector('.dm-doc-preview').textContent;
      assert.ok(shown.includes('kommun = Göteborg') && !shown.includes(' = .') && !shown.includes('Malmö'), 'the first group alone: ' + shown.slice(0, 300)); assert.equal(example().textContent, t('doc.preview.group', { group: 'Göteborg', column: 'kommun', many: t('doc.batch'), one: t('doc.create') })); assert.equal(t('viz.batch'), t('doc.batch'), 'one name in Diagram and in Dokument');
      /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center dm-tabs [role="tab"]')[1]).click();
      await waitFor(() => Array.from(root.querySelectorAll('.dm-list-item')).some((b) => b.textContent.includes('Doktest-diagram')), 5000, 'chart listed');
      return 'ok';
    } finally {
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);

  test('docgen: cleanup', async () => {
    for (const d of docIds) { try { await documents.remove(d); } catch (_e) { /* ignore */ } }
    for (const c of chartIds) { try { await charts.remove(c); } catch (_e) { /* ignore */ } }
    for (const d of created) { try { await datasets.remove(d); } catch (_e) { /* ignore */ } }
    return `${docIds.length} templates, ${chartIds.length} charts, ${created.length} datasets removed`;
  });
})();
