// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the app's PDF files as PDF/A-2b (P-435, P-437): a structural check of its own, written apart from viz/pdfa's inspection,
 * of what each maker of PDFs gives, and that a file with a fault never says PDF/A. With `?pdfa=1` every PDF that the chosen test
 * files make and that says PDF/A is written to the console in pieces (`DATASPATIUM-PDF: <number> <part>/<parts> <base64>`), for
 * veraPDF in .github/workflows/tests.yml.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const latin = async (blob) => new TextDecoder('x-user-defined').decode(await blob.arrayBuffer()).replace(/[\uf780-\uf7ff]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xf700));
  const load = async () => { await D.loadGroup('pdf'); return D.require('viz/pdfa'); };

  if (/[?&]pdfa=1/.test(location.search) && D.has('viz/pdfa')) {
    const pdfa = D.require('viz/pdfa'); const finish = pdfa.finish; let n = 0;
    pdfa.finish = async (doc, options) => {
      const blob = await finish(doc, options);
      if (!(await latin(blob)).includes('<pdfaid:part>')) return blob;
      const text = D.require('platform/text').base64Of(await blob.arrayBuffer()); const parts = Math.ceil(text.length / 3000); const no = ++n;
      for (let i = 0; i < parts; i++) console.log(`DATASPATIUM-PDF: ${no} ${i + 1}/${parts} ${text.slice(i * 3000, (i + 1) * 3000)}`);
      return blob;
    };
  }

  /** What PDF/A-2b asks for, read out of the bytes. @returns {{text: string, fonts: string[], title: string}} */
  function structure(assert, text) {
    assert.ok(/^%PDF-1\.7\n%[\x80-\xff]{4}\n/.test(text) && /\n%%EOF\n$/.test(text), 'the header with its binary mark, and the end');
    const at = Number(/startxref\n(\d+)\n/.exec(text)[1]);
    const rows = Array.from(text.slice(at).matchAll(/(\d{10}) 00000 n \n/g), (m) => Number(m[1]));
    rows.forEach((p, i) => assert.ok(text.startsWith(`${i + 1} 0 obj\n`, p), `object ${i + 1} where the table says`));
    const object = (n) => { const from = rows[n - 1]; return text.slice(from, text.indexOf('endobj', from)); };
    const tail = text.slice(at);
    assert.ok(/\/ID \[<([0-9A-F]{32})> <\1>\]/.test(tail) && !/\/ID \[<0{32}>/.test(tail) && !/Encrypt/.test(tail), 'its own id and no encryption');
    const root = object(Number(/\/Root (\d+)/.exec(tail)[1]));
    const xmp = object(Number(/\/Metadata (\d+)/.exec(root)[1]));
    // The text has one character per byte, and the packet is UTF-8.
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(xmp.slice(xmp.indexOf('<x:xmpmeta'), xmp.indexOf('<?xpacket end')), (c) => c.charCodeAt(0)));
    const packet = new DOMParser().parseFromString(utf8, 'application/xml');
    assert.ok(!packet.querySelector('parsererror'), 'the metadata is well formed');
    const value = (name) => (packet.getElementsByTagName(name)[0] || { textContent: '' }).textContent;
    assert.deepEqual([value('pdfaid:part'), value('pdfaid:conformance')], ['2', 'B']);
    const intent = /\/OutputIntents \[<<\/Type \/OutputIntent \/S \/GTS_PDFA1 .*\/DestOutputProfile (\d+) 0 R>>\]/.exec(root);
    const icc = object(Number(intent[1]));
    assert.ok(/\/N 3\n/.test(icc) && icc.slice(icc.indexOf('stream\n') + 7 + 16, icc.indexOf('stream\n') + 7 + 20) === 'RGB ', 'an RGB profile');
    const fonts = Array.from(text.matchAll(/\/Subtype \/Type0\n/g), (m) => object(rows.findLastIndex((p) => p < m.index) + 1));
    for (const f of fonts) {
      const descriptor = object(Number(/\/FontDescriptor (\d+)/.exec(object(Number(/\/DescendantFonts \[(\d+)/.exec(f)[1])))[1]));
      assert.ok(/\/ToUnicode \d+ 0 R/.test(f) && /stream\n/.test(object(Number(/\/FontFile2 (\d+)/.exec(descriptor)[1]))), 'the typeface is in the file');
    }
    assert.ok(!/\/Subtype \/(Type1|TrueType)\n/.test(text) && !/\/BaseFont \/(Helvetica|Times|Courier)/.test(text), 'no standard font');
    assert.ok(!/DeviceCMYK|\/JavaScript|\/EmbeddedFile/.test(text));
    assert.equal((text.match(/\/Subtype \/Link/g) || []).length, (text.match(/\/Subtype \/Link \/F 4 /g) || []).length, 'links are printed');
    return { text, fonts: fonts.map((f) => /\/BaseFont \/[A-Z]{6}\+(\S+)/.exec(f)[1]).sort(), title: value('dc:title') };
  }
  /** A small picture with half its pixels see-through. */
  async function picture() {
    const c = document.createElement('canvas'); c.width = 40; c.height = 20;
    const x = c.getContext('2d'); x.fillStyle = 'rgba(0,114,178,0.5)'; x.fillRect(0, 0, 20, 20);
    return { url: c.toDataURL('image/png'), png: new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()) };
  }

  test('pdfa: a document with code, a table and a picture is PDF/A-2b with only the faces it uses, and reads back', async (assert) => {
    const pdfa = await load();
    const { png } = await picture();
    const ast = D.require('docgen/markdown').parse('# Rapport åäö\n\n**Fet**\n\n*Kursiv − 5 ≤ α*\n\n- punkt\n\n| Namn | Värde |\n|---|---:|\n| Kök (1) | 2 |\n');
    ast.blocks.push({ type: 'code', text: 'x <- "å" # (kod)', language: 'r' }, { type: 'image', png, width: 40, height: 20, caption: 'Bild' });
    const blob = await D.require('docgen/builders-office').toPdf(ast, { title: 'Rapport & <prov> åäö' });
    const got = structure(assert, await latin(blob));
    assert.deepEqual(got.fonts, ['LiberationMono', 'LiberationSans', 'LiberationSans-Bold', 'LiberationSans-Italic']);
    assert.equal(got.title, 'Rapport & <prov> åäö');
    assert.deepEqual(await pdfa.inspect(got.text), []);
    assert.ok(/\/SMask \d+ 0 R/.test(got.text), 'the see-through picture keeps its mask');
    const engine = D.require('engines/pdf'); const read = await engine.open(new Uint8Array(await blob.arrayBuffer()));
    try {
      const facts = await engine.metadata(read);
      assert.equal(facts.title, 'Rapport & <prov> åäö');
      const said = (await (await read.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ');
      assert.ok(said.includes('Kursiv − 5 ≤ α') && said.includes('x <- "å" # (kod)') && said.includes('Kök (1)'), said);
    } finally { await read.destroy(); }
    return blob.size + ' bytes';
  }, 60000);

  test('pdfa: the file names its language, shows its title and has bookmarks nested as the headings', async (assert) => {
    const pdfa = await load();
    const ast = D.require('docgen/markdown').parse('# Rapport\n\n## Kök (å)\n\n### Mått\n\n## Bad\n');
    ast.blocks.push({ type: 'pagebreak' }, { type: 'heading', level: 1, runs: [{ text: 'Bilaga' }] });
    const blob = await D.require('docgen/builders-office').toPdf(ast, { title: 'Rapport' });
    const { text } = structure(assert, await latin(blob));
    assert.ok(/\/Lang \(sv\)/.test(text) && /\/ViewerPreferences <<\/DisplayDocTitle true>>/.test(text), 'language and title');
    assert.deepEqual(await pdfa.inspect(text), []);
    const read = await D.require('engines/pdf').open(new Uint8Array(await blob.arrayBuffer()));
    try {
      const names = (list) => list.map((o) => (o.items.length ? [o.title, names(o.items)] : o.title));
      const outline = await read.getOutline();
      assert.deepEqual(names(outline), [['Rapport', [['Kök (å)', ['Mått']], 'Bad']], 'Bilaga']);
      assert.equal(await read.getPageIndex(outline[1].dest[0]), 1, 'the second page');
    } finally { await read.destroy(); }
    return 'ok';
  }, 60000);

  test('pdfa: a report has a structure in reading order, with table heads, links, alternative texts and artifacts, and says PDF/UA only when it may', async (assert) => {
    const pdfa = await load(); const office = D.require('docgen/builders-office');
    const { png } = await picture(); const run = (text, more) => Object.assign({ text }, more);
    const rows = Array.from({ length: 60 }, (_v, i) => ['Rad ' + i, i === 20 ? 'lång text '.repeat(700) : String(i)]);
    const image = { type: 'image', png, width: 40, height: 20, caption: 'Bild av läget' };
    const ast = /** @type {any} */ ({ blocks: [{ type: 'heading', level: 2, runs: [run('Första')] }, { type: 'heading', level: 4, runs: [run('Hoppad')] },
      { type: 'paragraph', runs: [run('Se '), run('sidan', { link: 'https://example.org/å(b)' }), run(' och '), run('fel', { link: 'javascript:alert(1)' })] },
      { type: 'list', ordered: true, items: [[run('ett')], [run('två')]] }, { type: 'table', columns: ['Namn', 'Värde'], rows, numeric: [false, true], caption: 'Tabell' }, image,
      { type: 'code', text: 'a\n\nb' }, { type: 'rule' }] });
    const claimed = pdfa.claims.ua;
    assert.equal(claimed, true, 'the app says PDF/UA where it holds');
    try {
      pdfa.claims.ua = false;
      const quiet = structure(assert, await latin(await office.toPdf(ast, { title: 'Rapport' }))).text;
      assert.ok(!quiet.includes('pdfuaid') && /\/MarkInfo <<\/Marked true>>/.test(quiet), 'tagged, and says nothing of PDF/UA');
      assert.deepEqual(await pdfa.inspect(quiet, { ua: true }), []);
      pdfa.claims.ua = true;
      const blob = await office.toPdf(ast, { title: 'Rapport' }); const { text } = structure(assert, await latin(blob));
      assert.ok(text.includes('<pdfuaid:part>1<') && text.includes('<pdfaSchema:prefix>pdfuaid<'), 'says so, with the names described for PDF/A');
      const count = (s) => (text.match(new RegExp(`/Type /StructElem\\n/S /${s}\\n`, 'g')) || []).length;
      assert.deepEqual(['H1', 'H2', 'H4', 'L', 'LI', 'Lbl', 'LBody', 'Table', 'THead', 'TR', 'TH', 'TD', 'Figure', 'Link', 'Code'].map(count), [1, 1, 0, 1, 2, 2, 2, 1, 1, 61, 2, 120, 1, 1, 1]);
      assert.ok(text.includes('/URI (https://example.org/%C3%A5\\(b\\))') && !text.includes('javascript:'), 'only addresses of the web and mail become links');
      const read = await D.require('engines/pdf').open(new Uint8Array(await blob.arrayBuffer()));
      try {
        assert.ok(read.numPages > 1, 'the table goes over pages');
        const roles = []; const alts = [];
        const walk = (n) => { if (n.role) roles.push(n.role); if (n.alt) alts.push(n.alt); (n.children || []).forEach(walk); };
        walk(await (await read.getPage(1)).getStructTree());
        assert.deepEqual(roles.filter((r) => r !== 'Root').slice(0, 5), ['Document', 'H1', 'H2', 'P', 'Link'], roles.slice(0, 12).join(' '));
        walk(await (await read.getPage(read.numPages)).getStructTree());
        assert.deepEqual(alts, ['Bild av läget']);
      } finally { await read.destroy(); }
      const empty = await latin(await office.toPdf(/** @type {any} */ ({ blocks: [{ type: 'table', columns: ['A', 'B'], rows: [], caption: 'Tom' }] }), { title: 'Tom tabell' }));
      assert.ok(empty.includes('<pdfuaid:part>1<') && !/\/S \/THead\n/.test(empty) && /\/S \/TH\n/.test(empty), 'a table without rows has its head row alone');
      const alone = text.replace(/\/S \/TBody\n/, '/S /TBadd\n');
      assert.deepEqual(await pdfa.inspect(alone, { ua: true }), ['ua table'], 'a head without a body is a fault');
      image.caption = '';
      const bare = await latin(await office.toPdf(ast, { title: 'Rapport' }));
      assert.ok(!bare.includes('pdfuaid') && bare.includes('<pdfaid:part>2<'), 'a picture without a text: PDF/A, but not PDF/UA');
      assert.deepEqual(await pdfa.inspect(bare, { ua: true }), ['ua figure']);
    } finally { pdfa.claims.ua = claimed; }
    return 'ok';
  }, 60000);

  test('pdfa: a link in a table\'s cell is a link in every format, over a page break too, and other markup in cells stays as it stands', async (assert) => {
    await load(); const markdown = D.require('docgen/markdown'); const builders = D.require('docgen/builders');
    const long = 'ord '.repeat(3000);
    const ast = markdown.parse(`| Namn | Antal |\n|---|---:|\n| se [karta \\[1\\]](https://example.org/a?b=1) nu | [y](mailto:a@example.org) |\n| \\[x\\](https://example.org/nej) a_b_c [z](javascript:1) | 2 |\n| ${long}[slut](https://example.org/slut) efter | 3 |\n`);
    const table = ast.blocks[0];
    assert.deepEqual(table.rows.slice(0, 2), [['se karta [1] nu', 'y'], ['[x](https://example.org/nej) a_b_c [z](javascript:1)', '2']]);
    const { text } = structure(assert, await latin(await D.require('docgen/builders-office').toPdf(ast, { title: 'Länkar' })));
    assert.ok(text.includes('<pdfuaid:part>1<'), 'PDF/UA');
    assert.deepEqual(Array.from(text.matchAll(/\/URI \(([^)]*)\)/g), (m) => m[1]), ['https://example.org/a?b=1', 'mailto:a@example.org', 'https://example.org/slut']);
    const html = builders.toHtml(ast);
    assert.ok(html.includes('<td>se <a href="https://example.org/a?b=1">karta [1]</a> nu</td>') && (html.match(/<a href/g) || []).length === 3, 'HTML');
    assert.deepEqual(markdown.parse(builders.toMarkdown(ast).text).blocks[0].linked[0], table.linked[0], 'Markdown and back');
    assert.ok(builders.toLatex(ast).text.includes('\\href{https://example.org/slut}{slut}'), 'LaTeX');
    const zip = D.require('platform/storage/zip'); const word = await zip.readZip(await D.require('docgen/builders-office').toDocx(ast, { title: 'Länkar' }));
    assert.equal((zip.text(word['word/document.xml']).match(/<w:hyperlink /g) || []).length, 3, 'Word');
    return 'ok';
  }, 60000);

  test('pdfa: a chart is a picture named by its title, and says PDF/UA unless something in it stands outside the structure', async (assert) => {
    await load(); const { svgToPdf } = D.require('viz/export');
    const svg = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#eeeeee"/>${inside}</svg>`;
    const got = structure(assert, await latin(await svgToPdf(svg('<text x="10" y="50">Hej</text>'), { title: 'Befolkning' })));
    assert.ok(got.text.includes('<pdfuaid:part>1<') && (got.text.match(/\/S \/Figure\n/g) || []).length === 1, 'one figure');
    const linked = structure(assert, await latin(await svgToPdf(svg('<a href="https://example.org/"><text x="10" y="50">Hej</text></a>'), { title: 'Befolkning' })));
    assert.ok(!linked.text.includes('pdfuaid'), 'a link in the picture is no part of the structure');
    const nameless = structure(assert, await latin(await svgToPdf(svg(''), {})));
    assert.ok(!nameless.text.includes('pdfuaid') && !nameless.text.includes('/StructTreeRoot'), 'a chart without a name has no text to give');
    return 'ok';
  }, 60000);

  test('pdfa: a model\'s drawing with its QR code, a site plan and a table on a sheet have a structure and a bookmark each', async (assert) => {
    await load(); await D.ensure(['plan', 'kontrollera'], () => D.require('viz/model-sheets'));
    const sheets = D.require('viz/model-sheets'); const planSheet = D.require('viz/plan-sheet');
    const facts = { model: 'Provhus', file: 'provhus.ifc', sha256: 'ab12', date: '2026-12-23', qr: [[true, false], [false, true]] };
    const plan = sheets.planSheetOf({ name: 'Plan 1', floor: 0, box: [0, 0, 8, 10], walls: [0, 0, 8, 0, 8, 0, 8, 10], rooms: [], truncated: false }, { facts, north: { rotation: 0, from: 'map' }, sections: [], sheet: [1, 2], drawing: { kind: 'plan', storey: 'Plan 1' } });
    const site = D.require('data/site-plan').sheetOf({ building: { ring: [[400000, 6600000], [400010, 6600000], [400010, 6600008], [400000, 6600008], [400000, 6600000]], height: 5, area: 80, gross: null }, parcels: null, facts });
    const table = { rows: [], info: {}, title: 'M', paper: 'A3', scale: 1000, grid: false, ground: [], label: 'Dörrar', site: { focus: [0, 0, 100, 100], structured: true, scale: false, north: false, declaration: [], title: [{ text: 'FÖRTECKNING', tag: 'H1' }], sections: [],
      draw: (ctx, _toMm, h) => { ctx.fillStyle = '#000000'; ctx.font = h.font(8); [['Nr', 'Bredd'], ['D1', '9'], ['D2', '']].forEach((row, r) => row.forEach((s, c) => h.tagged(ctx, r ? 'TD' : 'TH', () => { if (s) ctx.fillText(s, h.frame.x + 10 + c * 30, h.frame.y + 10 + r * 5); }, { row: r }))); } } };
    const built = [plan, site, table].map((o) => planSheet.build(o));
    const blob = await planSheet.toPdf({ pages: built.flatMap((b) => b.pages), sizes: built.flatMap((b) => b.pages.map(() => ({ width: b.width, height: b.height }))), width: built[0].width, height: built[0].height }, { title: 'Provhus' });
    const { text } = structure(assert, await latin(blob));
    assert.deepEqual(await D.require('viz/pdfa').inspect(text, { ua: true }), []);
    assert.ok(text.includes('<pdfuaid:part>1<'), 'PDF/UA');
    const count = (s) => (text.match(new RegExp(`/Type /StructElem\\n/S /${s}\\n`, 'g')) || []).length;
    assert.deepEqual(['H1', 'Figure', 'Table', 'TR', 'TH', 'TD'].map(count), [3, 3, 1, 3, 2, 4], 'the drawing, its code and the site plan are figures; the table is a table');
    const read = await D.require('engines/pdf').open(new Uint8Array(await blob.arrayBuffer()));
    try {
      const outline = await read.getOutline(); const t = D.require('ui/i18n').t;
      assert.deepEqual(outline.map((o) => o.title), [plan.label, t('siteplan.title'), 'Dörrar']);
      assert.equal(await read.getPageIndex(outline[2].dest[0]), 2, 'its own sheet');
      const alts = []; const walk = (n) => { if (n.alt) alts.push(n.alt); (n.children || []).forEach(walk); };
      for (let p = 1; p <= read.numPages; p++) walk(await (await read.getPage(p)).getStructTree());
      assert.ok(alts.includes(t('plan.sheet.qr')) && alts.includes(plan.site.alt) && plan.site.alt.includes('Plan 1') && alts.some((a) => a.startsWith(t('siteplan.title'))), alts.join('|'));
    } finally { await read.destroy(); }
    return 'ok';
  }, 60000);

  test('pdfa: a chart\'s gradient, opacity, marker, pattern, clip, link and monospaced text stay PDF/A-2b', async (assert) => {
    const pdfa = await load();
    const { url } = await picture();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="300" height="200"><defs>
<linearGradient id="g"><stop offset="0" stop-color="#0072b2"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.4"/></linearGradient>
<marker id="m" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0,0L6,3L0,6z"/></marker>
<pattern id="p" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0,0L8,8" stroke="#000"/></pattern>
<clipPath id="c"><rect x="0" y="0" width="50" height="50"/></clipPath><g id="u"><text x="5" y="190" font-family="Inter">I form</text></g></defs>
<rect width="300" height="200" fill="url(#g)"/><rect x="60" y="60" width="50" height="50" fill="url(#p)" opacity="0.5"/><g clip-path="url(#c)"><circle cx="50" cy="50" r="40" fill="#d55e00" fill-opacity="0.3"/></g>
<path d="M10,150L100,150" stroke="#000" marker-end="url(#m)"/><use href="#u" xlink:href="#u"/><image x="200" y="10" width="40" height="20" xlink:href="${url}"/>
<a href="https://example.org/"><text x="10" y="50" font-family="Inter, sans-serif" font-weight="600">Hej åäö</text></a><text x="10" y="80" font-family="monospace">kod()</text><text x="10" y="100" font-family="serif" font-style="italic">seriff</text></svg>`;
    const got = structure(assert, await latin(await D.require('viz/export').svgToPdf(svg, { title: 'Diagram' })));
    assert.deepEqual(got.fonts, ['LiberationMono', 'LiberationSans', 'LiberationSans-Bold', 'LiberationSans-Italic']);
    assert.ok(/\/Subtype \/Link \/F 4 /.test(got.text) && /\/ca 0?\.5/.test(got.text), 'the link and the opacity are there');
    for (const m of got.text.matchAll(/\/Subtype \/Form\n[^]*?stream\n/g)) assert.ok(/\/Resources \d+ 0 R/.test(m[0]), 'a form names its resources');
    assert.deepEqual(await pdfa.inspect(got.text), []);
    return 'ok';
  }, 60000);

  test('pdfa: sheets of several sizes are PDF/A-2b in one file', async (assert) => {
    await load();
    const page = (w, h, s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><text x="10" y="20" font-size="5" font-family="&quot;Liberation Sans&quot;, Arial">${s}</text></svg>`;
    const plan = structure(assert, await latin(await D.ensure(['plan'], () => D.require('viz/plan-sheet')).then((s) => s.toPdf({ pages: [page(420, 297, 'Plankarta'), page(210, 297, 'Blad 2')], sizes: [{ width: 420, height: 297 }, { width: 210, height: 297 }], width: 420, height: 297 }, { title: 'Plan' }))));
    assert.deepEqual(plan.fonts, ['LiberationSans']);
    assert.equal((plan.text.match(/\/MediaBox/g) || []).length, 2);
    return 'ok';
  }, 60000);

  test('pdfa: a page of megabytes is written in pieces, with every operator as it was drawn, while the page runs', async (assert) => {
    const pdfa = await load();
    const doc = await pdfa.create({ unit: 'pt', format: [2384, 1684], orientation: 'landscape' });
    const tags = D.require('viz/pdf-tags').create(doc);
    for (let page = 0; page < 2; page++) {
      if (page) doc.addPage([2384, 1684], 'landscape');
      await tags.figure('Karta ' + page, 2384, 1684, async () => { for (let i = 0; i < 40000; i++) doc.line(i % 2300, (i * 7) % 1600, (i * 13) % 2300, (i * 3) % 1600); doc.text('Slut åäö', 50, 50); });
    }
    const drawn = doc.internal.pages.map((p) => (p ? p.join('\n') : ''));
    let turns = 0; let worst = 0; let last = performance.now(); let on = true; const c = new MessageChannel();
    c.port1.onmessage = () => { const now = performance.now(); turns++; worst = Math.max(worst, now - last); last = now; if (on) c.port2.postMessage(0); };
    c.port2.postMessage(0);
    const blob = await pdfa.finish(doc, { title: 'Stor', tags });
    on = false; c.port1.close();
    // How many turns and how long the longest block depend on the machine: they are told in the result, not demanded.
    assert.ok(turns > 1, `the page ran ${turns} times, the longest block ${Math.round(worst)} ms`);
    assert.deepEqual(doc.internal.pages.map((p) => (p ? p.join('\n') : '')).map((s, i) => s === drawn[i]), drawn.map(() => true), 'the document is as it was');
    const { text } = structure(assert, await latin(blob));
    assert.ok(text.includes('<pdfuaid:part>1<'), 'PDF/UA');
    const contents = Array.from(text.matchAll(/\/Contents (\d+) 0 R/g), (m) => Number(m[1])); assert.equal(contents.length, 2);
    for (const [i, n] of contents.entries()) {
      const at = text.indexOf(`\n${n} 0 obj\n`); const [whole, length] = /** @type {any} */ (/^\n\d+ 0 obj\n<<\n\/Length (\d+)\n\/Filter \/FlateDecode\n>>\nstream\n/.exec(text.slice(at, at + 200)));
      const from = at + whole.length; assert.equal(text.slice(from + Number(length), from + Number(length) + 10), '\nendstream', 'its length');
      const bytes = Uint8Array.from(text.slice(from, from + Number(length)), (ch) => ch.charCodeAt(0));
      const raw = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
      assert.ok(raw === drawn[i + 1], `page ${i + 1}: ${raw.length} of ${drawn[i + 1].length} characters`);
    }
    return `${blob.size} bytes, ${turns} turns, longest ${Math.round(worst)} ms`;
  }, 60000);

  test('pdfa: a character the typeface lacks is a square and is told, and nothing after it is lost', async (assert) => {
    const pdfa = await load(); const toast = D.require('ui/overlays').toast; const show = toast.show; const said = [];
    const map = Object.fromEntries(Array.from('ab 4-–□', (c) => [c.charCodeAt(0), 1])); let lost = 0;
    assert.equal(pdfa.settable('a\u0007\tb\u202f4\u20114\u22124\u200b漢😀b', map, () => { lost++; }), 'a    b 4-4–4□□b');
    assert.equal(lost, 2);
    toast.show = (text) => { said.push(text); return /** @type {any} */ ({}); };
    try {
      const doc = await pdfa.create({ unit: 'pt', format: 'a4' });
      doc.text('漢 efter', 50, 50);
      structure(assert, await latin(await pdfa.finish(doc, { title: 'Tecken' })));
      assert.deepEqual(said, [D.t('pdf.archive.missing', { n: 1 })]);
    } finally { toast.show = show; }
    return 'ok';
  }, 30000);

  test('pdfa: a file with a fault never says PDF/A, and the person is told', async (assert) => {
    const pdfa = await load(); const toast = D.require('ui/overlays').toast; const show = toast.show; const said = [];
    const doc = await pdfa.create({ unit: 'pt', format: 'a4' });
    doc.text('Prov', 50, 50);
    const good = await latin(await pdfa.finish(doc, { title: 'Prov' }));
    const faults = (from, to) => { assert.ok(from.test(good), String(from)); return pdfa.inspect(good.replace(from, to)); };
    assert.deepEqual(await pdfa.inspect(good), []);
    assert.deepEqual(await faults(/\/S \/GTS_PDFA1/, '/S /GTS_PDFX1'), ['intent']);
    assert.deepEqual(await faults(/\/FontFile2/, '/FontFile9'), ['font']);
    assert.deepEqual(await faults(/\/Metadata /, '/Netadata '), ['metadata']);
    assert.deepEqual(await faults(/\/ID \[</, '/IX [<'), ['trailer']);
    assert.deepEqual(await pdfa.inspect(good.slice(0, -40)), ['structure']);
    toast.show = (text) => { said.push(text); return /** @type {any} */ ({}); };
    try {
      const odd = await pdfa.create({ unit: 'pt', format: 'a4' });
      odd.text('Prov', 50, 50);
      for (let i = 0; i < 29; i++) odd.saveGraphicsState();
      for (let i = 0; i < 29; i++) odd.restoreGraphicsState();
      const text = await latin(await pdfa.finish(odd, { title: 'Djupt' }));
      assert.ok(text.startsWith('%PDF-') && !text.includes('pdfaid'), 'saved without the claim');
      assert.deepEqual(await pdfa.inspect(text), ['nesting']);
      assert.deepEqual(said, [D.t('pdf.archive.not')]);
      const notes = await pdfa.create({ unit: 'pt', format: 'a4' });
      notes.createAnnotation({ type: 'text', title: 'N', contents: 'N', bounds: { x: 1, y: 1, w: 9, h: 9 } });
      assert.ok(!(await latin(await pdfa.finish(notes))).includes('pdfaid'), 'a note has no appearance');
    } finally { toast.show = show; }
    return 'ok';
  }, 30000);
})();
