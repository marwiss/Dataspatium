// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A comprehensive plan as a website (P-1258): a Word file read with its pictures, tables, lists, links and notes and cleaned
 * (docgen/word-html), the package's list and policy (docgen/web-package), the pages made of a plan and their script in a frame
 * (docgen/plan-web), and the dialog in Dela → Publicera with the review first (ui/share/plan-web). Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['planweb', 'dela'], () => null);
  const enc = (s) => new TextEncoder().encode(s); const dec = (b) => new TextDecoder().decode(b); const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  const r = (text, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const p = (inner, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`; const head = (n, inner) => p(inner, `<w:pStyle w:val="Rubrik${n}"/>`);
  const mark = (id, name, inner) => `<w:bookmarkStart w:id="${id}" w:name="${name}"/>${inner}<w:bookmarkEnd w:id="${id}"/>`;
  const item = (id, level, text) => p(r(text), `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`);
  const pic = (id, alt) => `<w:r><w:drawing><wp:inline><wp:docPr id="1" name="x"${alt ? ` descr="${alt}"` : ''}/><a:blip r:embed="${id}"/></wp:inline></w:drawing></w:r>`;
  const cell = (inner, pr = '') => `<w:tc>${pr ? `<w:tcPr>${pr}</w:tcPr>` : ''}${inner}</w:tc>`;
  const TABLE = `<w:tbl><w:tblPr><w:tblLook w:firstRow="1"/></w:tblPr><w:tr>${cell(p(r('Område')))}${cell(p(r('Bostäder')), '<w:gridSpan w:val="2"/>')}</w:tr><w:tr>${cell(p(r('Hamnen')), '<w:vMerge w:val="restart"/>')}${cell(p(r('400')))}${cell(p(r('500')))}</w:tr><w:tr>${cell(p(''), '<w:vMerge/>')}${cell(p(r('1')))}${cell(p(r('2')))}</w:tr></w:tbl>`;
  const TEXT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>`
    + head(1, r('Bebyggelse &amp; grönska')) + p(r('Ring Test Testsson på 070-123 45 67.'))
    + head(2, r('Nya bostäder')) + `<w:bookmarkStart w:id="1" w:name="op_s1"/>${p(r('Bostäder byggs ') + r('nära stationen', '<w:b/>') + r(' &lt;script&gt;alert(1)&lt;/script&gt;') + r('hemligt', '<w:vanish/>') + '<w:del w:author="x"><w:r><w:delText>struket</w:delText></w:r></w:del>' + r('.') + '<w:r><w:footnoteReference w:id="2"/></w:r>')}`
    + item(1, 0, 'Ett') + item(1, 1, 'Under') + item(1, 0, 'Två') + item(2, 0, 'Först') + TABLE + p(pic('rId1', 'En &quot;gata&quot;')) + p(pic('rId1')) + p(pic('rId2', 'Ritning')) + p(pic('rId3', 'Utanför')) + '<w:bookmarkEnd w:id="1"/>'
    + head(2, mark(2, 'op_s2', r('Parker'))) + p('<w:hyperlink r:id="rId4">' + r('Läs mer') + '</w:hyperlink>' + r(' ') + '<w:hyperlink r:id="rId5">' + r('ont') + '</w:hyperlink>' + r(' och ') + '<w:hyperlink w:anchor="op_s1">' + r('bostäder') + '</w:hyperlink>')
    + '</w:body></w:document>';
  const rel = (id, target, outside, kind = 'image') => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${target}"${outside ? ' TargetMode="External"' : ''}/>`;
  /** A Word file with styles, lists, a note, pictures and links, one of each kind that is let through and one that is not. */
  const word = async (start = '3', format = 'lowerLetter') => new Uint8Array(await (await D.require('platform/storage/zip').createZip({
    '[Content_Types].xml': '<Types/>', 'word/document.xml': TEXT, 'docProps/core.xml': '<cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:creator>Hemlig Författare</dc:creator></cp:coreProperties>',
    'word/styles.xml': `<w:styles ${NS}>${[1, 2].map((n) => `<w:style w:type="paragraph" w:styleId="Rubrik${n}"><w:name w:val="heading ${n}"/></w:style>`).join('')}</w:styles>`,
    'word/numbering.xml': `<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="-"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="${start}"/><w:numFmt w:val="${format}"/><w:lvlText w:val="%1)"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
    'word/footnotes.xml': `<w:footnotes ${NS}><w:footnote w:id="2">${p(r('Enligt utredningen.'))}</w:footnote></w:footnotes>`,
    'word/_rels/document.xml.rels': `<Relationships>${rel('rId1', 'media/image1.png')}${rel('rId2', 'media/image2.emf')}${rel('rId3', 'https://out.example.invalid/p.png', true)}${rel('rId4', 'https://kommun.example/plan?a=1&amp;b=2', true, 'hyperlink')}${rel('rId5', 'javascript:alert(1)', true, 'hyperlink')}${['styles', 'numbering', 'footnotes'].map((k, i) => rel('rId' + (6 + i), k + '.xml', false, k)).join('')}</Relationships>`,
    'word/media/image1.png': PNG, 'word/media/image2.emf': new Uint8Array([1, 0, 0, 0]),
  })).arrayBuffer());

  test('plan web: a Word file\'s headings, lists, tables, notes, links and pictures as HTML, escaped, and only addresses that may be there', async (assert) => {
    await load();
    const w = D.require('docgen/word-html'); const doc = await w.read(await word());
    assert.deepEqual(doc.parts.map((x) => [x.level, x.title, x.names]), [[1, 'Bebyggelse & grönska', []], [2, 'Nya bostäder', ['op_s1']], [2, 'Parker', ['op_s2']]]);
    const to = { picture: (x) => 'bilder/' + x.split('/').pop(), link: (n) => '#avsnitt/' + n, note: () => ({ n: 1, href: '#not-1', id: 'nothanvisning-1' }), missing: 'Saknas', bare: 'Bild', top: 1 };
    const html = doc.parts.map((x) => w.blocksHtml(x.blocks, to)).join('');
    assert.ok(html.startsWith('<h2>Bebyggelse &amp; grönska</h2>') && html.includes('<h3>Nya bostäder</h3>'), html);
    assert.ok(html.includes('<strong>nära stationen</strong> &lt;script&gt;alert(1)&lt;/script&gt;.<sup><a href="#not-1"'), html); assert.ok(!/hemligt|struket|<script|javascript:|example\.invalid/.test(html), html);
    assert.ok(html.includes('<ul><li>Ett<ul><li>Under</li></ul></li><li>Två</li></ul><ol type="a" start="3"><li>Först</li></ol>'), html);
    assert.ok(html.includes('<th scope="col" colspan="2">Bostäder</th>') && html.includes('<td rowspan="2">Hamnen</td><td>400</td><td>500</td></tr><tr><td>1</td><td>2</td></tr>'), html);
    assert.ok(html.includes('<img src="bilder/image1.png" alt="En &quot;gata&quot;" loading="lazy">') && html.includes('alt="Bild"') && html.includes('[Saknas: Ritning]'), html);
    assert.ok(html.includes('<a href="https://kommun.example/plan?a=1&amp;b=2" rel="noopener noreferrer">Läs mer</a> ont och <a href="#avsnitt/op_s1">bostäder</a>'), html);
    const picture = doc.pictures.get('word/media/image1.png'); assert.deepEqual([doc.pictures.size, picture.type, picture.used, picture.bare, doc.skipped], [1, 'image/png', 2, 1, 2]);
    assert.ok(w.blocksHtml(doc.notes.get('f2'), to) === '<p>Enligt utredningen.</p>');
    w.change(doc, new Map([['Ring Test Testsson på 070-123 45 67.', 'Ring [***].'], ['En "gata"', 'X']])); const after = w.textsOf(doc);
    assert.ok(after.includes('Ring [***].') && after.includes('X') && !after.some((x) => /070/.test(x)), after.join('|'));
  });

  test('plan web: a list that says it starts at a number without end is read with the last number Word has', async (assert) => {
    await load(); const w = D.require('docgen/word-html'); const to = { picture: () => 'x', link: () => '#', note: () => ({ n: 1, href: '#n', id: 'n' }), missing: '', bare: '', top: 1 };
    for (const format of ['upperRoman', 'lowerLetter', 'decimal']) for (const start of ['1e300', '-5', 'x']) {
      const html = (await w.read(await word(start, format))).parts.map((x) => w.blocksHtml(x.blocks, to)).join(''); assert.ok(html.includes('Först') && html.length < 20000, `${format} ${start}: ${html.length}`);
    }
    return 'ok';
  });

  test('plan web: the package\'s list names every file with its sum, and what is changed, added, missing or of another sort is told', async (assert) => {
    await load();
    const pack = D.require('docgen/web-package'); const about = { kind: 'oversiktsplan', id: 'x', title: 'T', language: 'sv', publisher: '', version: { slug: 'samrad', label: 'Samråd', stage: 'samrad', made: '2026-12-23' }, index: true, hosts: ['https://karta.example.se'], links: {} };
    const { blob, list } = await pack.pack({ 'index.html': enc('<p>'), 'bilder/bild-1.png': PNG }, about); const read = async () => D.require('platform/storage/zip').readZip(blob);
    assert.deepEqual([list.format, list.start, list.files.map((f) => f.path)], ['dataspatium-web/1', 'index.html', ['bilder/bild-1.png', 'index.html']]); assert.deepEqual(await pack.check(await read()), []);
    assert.equal(list.policy, "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://karta.example.se; base-uri 'none'; form-action 'none'"); assert.ok(pack.policy([], true).includes("script-src 'self' file:"));
    const tried = async (fn) => { const e = await read(); fn(e); return (await pack.check(e)).map((x) => x.code); }; const relist = (e, fn) => { const l = JSON.parse(dec(e['paket.json'])); fn(l); e['paket.json'] = enc(JSON.stringify(l)); };
    assert.deepEqual(await tried((e) => { e['index.html'] = enc('<b>'); }), ['changed']); assert.deepEqual(await tried((e) => { e['mer.js'] = enc('1'); }), ['extra']); assert.deepEqual(await tried((e) => { delete e['bilder/bild-1.png']; }), ['missing']);
    assert.deepEqual(await tried((e) => relist(e, (l) => l.files.push({ path: '../ut.html', type: 'text/html; charset=utf-8', size: 0, sha256: '' }))), ['path']);
    assert.deepEqual(await tried((e) => relist(e, (l) => { l.hosts = ["https://a.example; script-src *"]; })), ['host']); assert.deepEqual(await tried((e) => { delete e['paket.json']; }), ['list']);
    let said = ''; try { await pack.pack({ 'index.html': enc(''), 'kör.exe': enc('') }, about); } catch (err) { said = String(err.message); } assert.ok(/path kör\.exe/.test(said), said);
    assert.equal(pack.slug('Översiktsplan för Åmål 2040!'), 'oversiktsplan-for-amal-2040');
  });

  const created = []; const PLAN_ID = '6B1E1F2A-0C3D-4E5F-8A9B-1C2D3E4F5A6B';
  const square = (x, y, d = 0.01) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  /** A plan with three areas and the Word file above; `op_borta` names a section its text lacks. */
  async function planOf(name, files = null) {
    const plan = D.require('data/plan'); const row = (o) => plan.OP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name]));
    const area = (id, typ, namn, x) => row({ objektid: id, tema: 'markochvattenanvandning', innehallstyp: typ, namn, geometrityp: 'Polygon', geometri: square(x, 59.27) });
    const meta = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: plan.OP_COLUMNS, rows: [area('o-1', 'Bostadsbebyggelse', 'Hamnen <b>', 15.2), area('o-2', 'Grönområde', 'Parken', 15.22), area('o-3', 'Verksamheter', 'Industrin', 15.24)],
      files: files || [{ name: 'text.docx', kind: 'textdokument', bytes: await word() }], meta: { plan: { slag: 'oversiktsplan', objektid: `{${PLAN_ID}}`, namn: name, kommun: 'Testköping', kommunkod: '1880', status: 'Samråd', crs: 'EPSG:3006' } } });
    created.push(meta.id); const { engine } = await datasets.ensureOpen(meta.id);
    await engine.run('create table _sections (avsnitt text, dokument text, rubrik text, text text, typ text, ordning integer)'); await engine.run('create table _section_links (avsnitt text, objektid text, dokument text, typ text)');
    if (files) return meta;
    const read = await D.require('data/plan-delivery').readDocx(await word());
    for (const [i, s] of read.entries()) await engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', [s.name, 'text.docx', s.rubrik, s.text, i ? 'Beskrivning' : 'Ställningstagande', i + 1]);
    for (const [a, o] of [['op_s1', 'o-1'], ['op_s1', 'o-2'], ['op_s2', 'o-2']]) await engine.run('insert into _section_links values (?, ?, ?, ?)', [a, o, 'text.docx', '']);
    return meta;
  }
  const clearAll = async () => { while (created.length) await datasets.remove(created.pop()).catch(() => {}); };
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return D.require('ui/i18n').formatDate(d); };
  const shift = (over) => Object.assign({ heading: 'Översiktsplan <2040>', publisher: 'Testköping', stage: 'samrad', from: day(-9), till: day(9), comments: 'https://e.example.se/svar?a=1&b=2' }, over);

  test('plan web: the pages of a plan hold its text, areas, legend and data, with lasting addresses and nothing that runs but the package\'s own files', async (assert) => {
    await load(); const web = D.require('docgen/plan-web');
    try {
      const model = await web.gather((await planOf('ÖP Prov')).id); const rep = web.report(model);
      assert.deepEqual([rep.bare, rep.skipped, rep.pictures, rep.areas, rep.unlinked], [1, 2, 1, 3, 1]); assert.ok(web.textsOf(model).some((x) => x.includes('070-123')), 'also text outside the sections is looked through');
      const made = await web.build(model, shift({ logo: enc('<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>1</script><rect width="9" height="9"/></svg>'), wordFiles: true, versions: [{ label: 'Gällande', url: '../2030/' }] }), { today: '2026-12-23' });
      const html = dec(made.entries['index.html']); const doc = new DOMParser().parseFromString(html, 'text/html'); const files = Object.keys(made.entries).sort();
      assert.deepEqual(files, ['bilder/bild-1.png', 'bilder/logotyp.svg', 'data/op-prov.geojson', 'data/op-prov.gpkg', 'data/text.docx', 'index.html', 'karta.js', 'licenser.txt', 'ol.js', 'sida.js', 'stil.css', 'tillganglighet.html']);
      assert.deepEqual(Array.from(doc.scripts).map((s) => [s.getAttribute('src'), s.textContent]), [['ol.js', ''], ['karta.js', ''], ['sida.js', '']]); assert.ok(!doc.querySelector('form, [style], style, iframe') && !Array.from(doc.querySelectorAll('*')).some((e) => Array.from(e.attributes).some((a) => /^on/i.test(a.name))), 'nothing inline');
      assert.ok(/script-src 'self' file:; style-src 'self' file:; img-src 'self' file: data: blob:; /.test(doc.querySelector('meta[http-equiv]').getAttribute('content')) && !/https?:\/\/(?!e\.example|kommun\.example)/.test(html.replace(/xmlns="[^"]*"/g, '')), 'no host but the two links');
      assert.equal(doc.querySelector('h1').textContent, 'Översiktsplan <2040>'); assert.equal(doc.documentElement.lang, 'sv'); assert.ok(!/planweb\.|\{\w+\}/.test(doc.body.textContent), 'every word there');
      const ids = Array.from(doc.querySelectorAll('[id]')).map((e) => e.id); assert.equal(new Set(ids).size, ids.length, 'every id once'); assert.ok(['avsnitt/op_s1', 'avsnitt/op_s2', 'omrade/o-1', 'omrade/o-3'].every((x) => ids.includes(x)), ids.join(' '));
      for (const a of doc.querySelectorAll('a[href^="#"]')) assert.ok(ids.includes(decodeURIComponent(a.getAttribute('href').slice(1))), a.outerHTML);
      const s1 = doc.getElementById('avsnitt/op_s1'); assert.ok(s1.querySelector('img[src="bilder/bild-1.png"]') && s1.querySelector('table') && s1.querySelector('.noter li') && s1.textContent.includes('Hamnen <b>') && s1.textContent.includes('Ställningstagande'), s1.innerHTML);
      assert.equal(doc.querySelector('.skede a').getAttribute('href'), 'https://e.example.se/svar?a=1&b=2'); assert.equal(doc.querySelector('.andra a').getAttribute('href'), '../2030/');
      assert.ok(doc.querySelector('nav > ol > li > a') && !doc.querySelector('nav > ol > ul, nav .under') , 'only chapters are numbered');
      assert.ok(!/script|onload/.test(dec(made.entries['bilder/logotyp.svg']))); assert.ok(!files.some((f) => made.entries[f].length && /Hemlig Författare/.test(dec(made.entries[f]))));
      const zip = D.require('platform/storage/zip'); const sent = await zip.readZip(made.entries['data/text.docx']); assert.ok(sent['word/media/image1.png'] && !Object.values(sent).some((x) => /Hemlig|hemligt|struket/.test(dec(x))), 'who wrote it and what is hidden or deleted stay behind'); assert.deepEqual(made.left, []); assert.equal(dec(made.entries['data/op-prov.gpkg'].slice(0, 15)), 'SQLite format 3');
      const geo = JSON.parse(dec(made.entries['data/op-prov.geojson'])); assert.deepEqual(geo.features.map((f) => f.id).sort(), ['o-1', 'o-2', 'o-3']); assert.deepEqual(geo.features.find((f) => f.id === 'o-2').properties.avsnitt.sort(), ['op_s1', 'op_s2']);
      assert.deepEqual([made.list.kind, made.list.version.stage, made.list.index, made.list.hosts], ['oversiktsplan', 'samrad', true, []]); assert.deepEqual(made.list.links.avsnitt, ['op_s1', 'op_s2']); assert.deepEqual(await D.require('docgen/web-package').check(await zip.readZip(made.blob)), []);
      // The map as a file has more in it than the page shows, and says so (P-1705).
      const more = Array.from(doc.querySelectorAll('#data li')).find((li) => li.querySelector('a[href$=".gpkg"]')).textContent; assert.ok(more.includes('fler uppgifter om varje område'), more);
      const statement = dec(made.entries['tillganglighet.html']);
      for (const part of ['1 bild i texten saknar beskrivning', 'delvis förenlig med kraven i lagen (2018:1937)', 'sådana kartor omfattas inte av lagen (9 §)', 'https://www.digg.se/tdosanmalan', 'uppdaterades senast den']) assert.ok(statement.includes(part), part);
      const next = dec((await web.build(model, shift({ contact: 'plan@example.se <b>' }), { today: '2027-01-02' })).entries['tillganglighet.html']);
      assert.ok(next.includes('https://digitaliseringsmyndigheten.se/') && !next.includes('digg.se') && next.includes('<a href="mailto:plan@example.se">plan@example.se</a> &lt;b&gt;'), 'the authority that has the supervision when the page is made, and the contact as a link'); assert.ok(dec(made.entries['licenser.txt']).includes('OpenLayers Contributors'));
      assert.ok(['sida.js', 'stil.css'].every((f) => dec(made.entries[f]).startsWith('/* SPDX-License-Identifier: CC-BY-4.0')) && /sida\.js och stil\.css .* \(CC BY 4\.0\)/.test(dec(made.entries['licenser.txt'])), 'the site may be spread with Dataspatium named (F661)');
      assert.ok(/med Dataspatium\./.test(doc.querySelector('footer').textContent), 'the source named on the page');
      // Working material is kept out of the search engines; a background map names its host in the policy and in words.
      const other = await web.build(model, { heading: 'X', stage: 'arbete', basemap: { kind: 'xyz', url: 'https://karta.example.se/{z}/{x}/{y}.png', attribution: '© Kartan' } }); const page = dec(other.entries['index.html']);
      assert.ok(page.includes('content="noindex"') && page.includes("img-src 'self' file: data: blob: https://karta.example.se;") && page.includes('hämtas från karta.example.se') && dec(other.entries['karta.js']).includes('© Kartan'), 'the background');
      // A site's name without https:// is no folder beside the page (J149); folders and pages beside it are.
      assert.deepEqual(['exempel.se/hus', 'exempel.se', 'www.exempel.se/a/b.html', '//x', 'javascript:1'].map(web.versionAddress), ['', '', '', '', '']); for (const v of ['../v2/', './v2', 'v2/index.html', 'version2.html', 'v1.2/', 'hus/exempel.html', 'https://exempel.se/hus']) assert.equal(web.versionAddress(v), v);
      assert.deepEqual(web.faults(shift({ heading: '', till: '', comments: 'javascript:1', versions: [{ label: 'a', url: '//x' }], basemap: { kind: 'wms', url: '', layers: '' } })), ['heading', 'comments', 'notill', 'versions', 'basemap', 'attribution']);
      const pale = web.look('#ffee00'); assert.ok(pale.onColour === '#000000' && !pale.enough && D.require('viz/contrast').ratio(pale.link, '#ffffff') >= 4.5, JSON.stringify(pale));
    } finally { await clearAll(); }
  }, 90000);

  test('plan web: in a browser the map and the text follow each other, a search and a lasting address find their place, and the time runs out', async (assert) => {
    await load(); const web = D.require('docgen/plan-web'); const frames = [];
    /** The page in a frame, its own files put in as the browser would have fetched them. */
    const open = async (made, hash = '', size = 'width:1200px; height:800px;') => {
      // Inside the window: Safari hardly draws a frame that lies outside it, and the page waits for its own drawing.
      const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed; left:0; top:0; opacity:0.01; pointer-events:none; ' + size; frames.push(frame);
      frame.srcdoc = dec(made.entries['index.html']).replace(/<meta http-equiv[^>]*>/, '').replace(/<script defer[^>]*><\/script>/g, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${dec(made.entries['stil.css'])}</style>`).replace(/src="bilder\/[^"]*"/g, 'src="data:,"');
      document.body.appendChild(frame); await new Promise((done) => { frame.onload = done; }); const win = /** @type {any} */ (frame.contentWindow); const doc = /** @type {Document} */ (frame.contentDocument);
      if (hash) { win.location.hash = hash; await wait(50); }
      for (const name of ['ol.js', 'karta.js', 'sida.js']) { const url = URL.createObjectURL(new Blob([made.entries[name]], { type: 'text/javascript' })); await new Promise((done, bad) => { const s = doc.createElement('script'); s.onload = done; s.onerror = () => bad(new Error(name)); s.src = url; doc.head.appendChild(s); }); URL.revokeObjectURL(url); }
      return { win, doc, $: (sel) => /** @type {any} */ (doc.querySelector(sel)) };
    };
    const until = async (what, fn) => { for (let i = 0; i < 60; i++) { if (fn()) return; await wait(50); } assert.ok(fn(), what); };
    try {
      const model = await web.gather((await planOf('ÖP Ram')).id); const before = { avsnitt: { gammal: ['Hamnbacken', 'Samråd 2025', 'https://kommun.example/op/2025/'] }, omrade: {} };
      const x = await open(await web.build(model, shift({ versions: [] }), { before })); const map = x.$('#kartyta').dmMap;
      assert.ok(map && map.getLayers().getArray()[0].getSource().getFeatures().length === 3, 'the areas are on the map'); assert.equal(x.$('#skede').dataset.lage, 'nu'); assert.ok(!x.$('.skede a').closest('p').hidden);
      // From the text to the map.
      x.win.dispatchEvent(new Event('scroll')); x.$('[id="avsnitt/op_s1"] a[href="#omrade/o-2"]').click(); await until('the area chosen', () => !x.$('#valt').hidden); await wait(250); assert.ok(!x.$('#valt').hidden, 'a page that was just rolled does not take the map back');
      assert.equal(x.$('#valt h2').textContent, 'Parken'); assert.deepEqual(Array.from(x.doc.querySelectorAll('#valt li a')).map((a) => a.getAttribute('href')), ['#avsnitt/op_s1', '#avsnitt/op_s2']); assert.equal(map.getLayers().getArray().slice(-1)[0].getSource().getFeatures().length, 1);
      // The map is never turned, for there is no way back; the first press of the mouse gives it the focus that the drag and the wheel ask for.
      const acts = map.getInteractions().getArray().map((q) => Object.getPrototypeOf(q).constructor); assert.ok(![x.win.ol.interaction.DragRotate, x.win.ol.interaction.PinchRotate].some((q) => !q || acts.includes(q)) && acts.includes(x.win.ol.interaction.DragPan), 'moved and zoomed, not turned');
      const link = x.doc.activeElement; x.$('#kartyta canvas, #kartyta .ol-viewport').dispatchEvent(new x.win.PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })); assert.equal(x.doc.activeElement, link, 'a finger rolls the page');
      x.$('#kartyta .ol-viewport').dispatchEvent(new x.win.PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true })); assert.equal(x.doc.activeElement, x.$('#kartyta')); x.$('#valt h2').focus();
      // The keyboard goes to what was opened, Escape closes it and goes back to the link.
      assert.equal(x.doc.activeElement, x.$('#valt h2')); x.$('#valt h2').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assert.ok(x.$('#valt').hidden); assert.equal(x.doc.activeElement, x.$('[id="avsnitt/op_s1"] a[href="#omrade/o-2"]'), 'back at the link');
      // On paper the map has the sheet's size, and the window's again afterwards.
      await until('the map has its room back', () => map.getSize()[1] === x.$('#kartyta').clientHeight); const was = map.getSize().slice(); x.win.dispatchEvent(new Event('beforeprint')); assert.deepEqual(map.getSize().map((n) => Math.round(n / 10)), [68, 45], 'the size of the sheet'); assert.ok(x.$('#kartyta canvas.avtryck') && x.$('#kartyta canvas[hidden]'), 'the finished picture, hatches too'); x.win.dispatchEvent(new Event('afterprint')); assert.deepEqual(map.getSize(), was); assert.ok(!x.doc.body.classList.contains('utskrift') && !x.$('#kartyta .avtryck, #kartyta canvas[hidden]'));
      x.$('[id="avsnitt/op_s1"] [data-visa]').click(); assert.equal(map.getLayers().getArray().slice(-1)[0].getSource().getFeatures().length, 2, 'the section\'s areas are marked'); assert.ok(x.$('[id="avsnitt/op_s1"]').classList.contains('vald'));
      // Search in the text and among the areas.
      const box = x.$('#sokord'); box.value = 'stationen bostäder'; box.dispatchEvent(new Event('input', { bubbles: true })); await until('hits', () => x.$('#traffar li')); assert.equal(x.$('#traffar a').getAttribute('href'), '#avsnitt/op_s1'); assert.deepEqual(Array.from(x.doc.querySelectorAll('#traffar mark')).map((m) => m.textContent.toLowerCase()).slice(0, 2), ['bostäder', 'stationen']);
      box.value = 'hamnen'; box.dispatchEvent(new Event('input', { bubbles: true })); await until('an area found', () => x.$('#traffar a[href="#omrade/o-1"]')); box.value = 'finns inte'; box.dispatchEvent(new Event('input', { bubbles: true })); await until('none', () => !x.$('#traffar li') && x.$('#traffantal').textContent === 'Inga träffar');
      // A theme off is off the map.
      const layer = x.$('[data-lager="0"]'); layer.checked = false; layer.dispatchEvent(new Event('change', { bubbles: true })); const lit = map.getLayers().getArray()[0]; assert.equal(lit.getStyleFunction()(lit.getSource().getFeatures()[0]), null);
      // The land uses by two letters each on the map and in the legend, when the municipality chose it (P-1635).
      const signsOf = (y) => y.$('#kartyta').dmMap.getLayers().getArray().flatMap((l) => l.getSource().getFeatures()); const codesOf = (y) => signsOf(y).map((f) => f.get('code')).filter(Boolean).sort(); const linesOf = (y) => signsOf(y).filter((f) => f.getGeometry().getType() === 'LineString').length;
      assert.ok(web.lettered(model)); assert.deepEqual(codesOf(x), []); assert.ok(!x.$('svg text'));
      const lettered = await open(await web.build(model, shift({ versions: [], letters: true }))); await until('the letters as the page opens', () => codesOf(lettered).length === 3); const drawn = new Set(Array.from(lettered.doc.querySelectorAll('svg text')).map((e) => e.textContent)); assert.ok(codesOf(lettered).every((c) => drawn.has(c)) && drawn.has('Bo'), Array.from(drawn).join());
      // A small area has them beside it with a line, a tiny one none, and the map says so (P-1650).
      const lm = lettered.$('#kartyta').dmMap; const note = lettered.$('.kartnotis'); { const e = lm.getLayers().getArray()[0].getSource().getExtent(); const [x0, y0] = lm.getPixelFromCoordinate([e[0], e[3]]); const was = note.hidden; note.hidden = false; const b = lettered.$('.ol-zoom'); assert.ok(y0 >= note.offsetTop + note.offsetHeight && x0 >= b.offsetLeft + b.offsetWidth, 'neither the note nor the buttons lie on the plan'); note.hidden = was; } const to = async (res) => { lm.getView().cancelAnimations(); lm.getView().setMinZoom(0); lm.getView().setResolution(res); lm.renderSync(); await wait(150); }; const all = lm.getLayers().getArray()[0].getSource().getExtent(); lm.getView().setCenter([(all[0] + all[2]) / 2, (all[1] + all[3]) / 2]);
      await to(6); await until('in the areas', () => codesOf(lettered).length > 0 && linesOf(lettered) === 0); assert.ok(note.hidden); await to(90); await until('beside them', () => codesOf(lettered).length === 3 && linesOf(lettered) === 3); assert.ok(note.hidden); await to(900); await until('none, and told', () => codesOf(lettered).length === 0 && !note.hidden); assert.ok(note.textContent.includes('Zooma in'));
      // A theme off has no letters.
      await to(90); await until('there again', () => codesOf(lettered).length === 3); const theme = lettered.$('[data-lager="0"]'); theme.checked = false; theme.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(codesOf(lettered).length, 0);
      // The lasting addresses, and one of a section that is gone.
      x.win.location.hash = '#avsnitt/op_s2'; await until('the section', () => x.$('[id="avsnitt/op_s2"]').classList.contains('vald')); assert.ok(x.$('#meddelande').hidden);
      x.win.location.hash = '#avsnitt/gammal'; await until('gone is told', () => !x.$('#meddelande').hidden); assert.ok(x.$('#meddelande').textContent.includes('Hamnbacken') && x.$('#meddelande').textContent.includes('Samråd 2025')); assert.equal(x.$('#meddelande a').getAttribute('href'), 'https://kommun.example/op/2025/#avsnitt/gammal');
      const late = await open(await web.build(model, shift({ from: day(-20), till: day(-1), versions: [] }))); assert.equal(late.$('#skede').dataset.lage, 'slut'); assert.ok(late.$('.skede a').closest('p').hidden && !late.$('[data-nar="slut"]').hidden, 'no button when the time has run out');
      const soon = await open(await web.build(model, shift({ from: day(5), versions: [] })), '#omrade/o-3'); assert.equal(soon.$('#skede').dataset.lage, 'snart'); assert.equal(soon.$('#valt h2').textContent, 'Industrin', 'opened at an area');
      // On a background from another host, whose pictures cannot be read back, the areas have a canvas of their own: their hatches are printed.
      const withMap = await web.build(model, shift({ versions: [] })); const data = dec(withMap.entries['karta.js']); assert.ok(data.includes('"tiles":[]')); withMap.entries['karta.js'] = enc(data.replace('"tiles":[]', '"tiles":[{"url":"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","opts":{"attribution":"© Kartan"}}]'));
      const over = await open(withMap); await until('the background and the areas each on its canvas', () => over.$('.ol-layer canvas') && over.$('.planlager canvas')); over.$('.ol-layer canvas').getContext('2d').getImageData = () => { throw new Error('tainted'); };
      over.win.dispatchEvent(new Event('beforeprint')); assert.ok(over.$('.planlager .avtryck') && !over.$('.ol-layer .avtryck'), 'the areas as a finished picture, the background as it is'); over.win.dispatchEvent(new Event('afterprint'));
      assert.ok(over.$('.delar > footer') && over.$('footer').getBoundingClientRect().left >= over.$('#karta').getBoundingClientRect().right - 1, 'the footer is beside the map, so that it does not push it up');
    } finally { frames.forEach((f) => f.remove()); await clearAll(); }
  }, 120000);

  test('plan web: a name in the text is a link only in its own section, as a whole word, bent or not, and never when another place is meant', async (assert) => {
    await load(); const areas = ['Hamnen', 'Norra hamnen', 'Norra hamn', 'Centrum', 'Bostäder', 'Kvarn & Å', 'Hamnen', 'Ny skola', 'Ekbacken 1', 'Hamnen <b>'].map((name, i) => ({ name, id: 'o' + i, named: true })).concat({ name: 'Vatten', id: 'v', named: false }, { name: 'Ängen', id: '', named: true });
    const link = D.require('docgen/plan-web-names').linker(areas, ['bostäder']); const own = new Set([0, 2, 3, 4, 5, 6, 7, 8, 10, 11]); const say = (html) => { const el = document.createElement('div'); el.innerHTML = link(html, own, (i) => '#omrade/o' + i); return Array.from(el.querySelectorAll('.omradeslank')).map((a) => a.textContent + ':' + a.dataset.platser); };
    assert.deepEqual(say('<p>I Hamnen byggs. Hamnens kaj, hamnen.</p><p>Hamnens kaj.</p>'), ['Hamnen:0 6', 'Hamnens:0 6'], 'once in a paragraph, both areas of the name'); assert.deepEqual(say('<p>Norra hamnen, Södra Hamnen, Hamnen 2, Hamnen-området, Hamnenplan och Lillhamnen.</p>'), [], 'other places');
    assert.deepEqual(say('<p>Norra hamns kaj och Norra Hamn.</p>'), ['Norra hamns:2']); assert.deepEqual(say('<p>Bostäder byggs i centrum, en ny skola, vatten och Vatten, Ängen.</p>'), [], 'ordinary words, and an area without an address'); assert.deepEqual(say('<p>Vid <b>Centrum</b> och Ny skolas gård</p>'), ['Centrum:3', 'Ny skolas:7']);
    assert.deepEqual(say('<h3>Centrum</h3><p>Nya <b>Centrum</b> <a href="#x">Ekbacken 1</a> Ekbacken 12</p><ul><li>Ekbacken 1</li></ul>'), ['Ekbacken 1:8'], 'not in a heading, a link or after Nya'); assert.equal(link('<p>Kvarn &amp; Å &lt;b&gt;</p>', own, (i) => '#omrade/' + i), '<p><a class="omradeslank" href="#omrade/5" data-platser="5">Kvarn &amp; Å</a> &lt;b&gt;</p>', 'escaped as before'); assert.equal(link('<p>Hamnen</p>', new Set(), () => ''), '<p>Hamnen</p>');
  });

  test('plan web P-1729–P-1738: contents and search in reach, what the map shows, names in the text, hits marked, and the way back to the whole plan', async (assert) => {
    await load(); const web = D.require('docgen/plan-web'); const w = D.require('tests/fixtures/word-file'); const frames = [];
    const open = async (made, hash = '', size = 'width:1400px; height:800px;') => { const x = await D.require('tests/fixtures/plan-web-plan').open(made, hash, size); frames.push(x.frame); return x; }; const until = async (what, fn) => { for (let i = 0; i < 80; i++) { if (fn()) return; await wait(50); } assert.ok(fn(), what); };
    const roll = (x, y) => { x.win.scrollTo(0, y); x.win.dispatchEvent(new x.win.Event('scroll')); }; const key = (x, el, k) => el.dispatchEvent(new x.win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    try {
      const long = Array.from({ length: 12 }, (_x, i) => w.p('Stycke ' + (i + 1) + ' om staden och dess gator, med mycket att läsa på vägen till nästa avsnitt.')).join('');
      const model = await web.gather((await planOf('ÖP Läsa')).id); const text = await D.require('docgen/word-html').read(await w.docx(w.h(1, 'Inledning') + long + w.h(1, 'Staden') + long + w.h(2, 'Kajen') + '<w:bookmarkStart w:id="1" w:name="op_s1"/>' + w.p('Parken ligger vid vattnet. Där planteras lindar.') + long + '<w:bookmarkEnd w:id="1"/>' + w.h(2, 'Lindarna') + '<w:bookmarkStart w:id="2" w:name="op_s2"/>' + w.p('Lindar växer i Industrin och i parken.') + long + '<w:bookmarkEnd w:id="2"/>'));
      model.docs = [{ name: 'text.docx', role: 'textdokument', doc: text }]; const made = await web.build(model, shift({ versions: [] })); const x = await open(made); const map = x.$('#kartyta').dmMap; const row = () => x.$('#kartrubrik').textContent; const marked = () => map.getLayers().getArray().slice(-1)[0].getSource().getFeatures().length; const res = () => map.getView().getResolution();
      // The contents beside the map in a wide window, and the row of what is read.
      const side = x.$('#innehall'); const box = side.getBoundingClientRect(); assert.ok(box.width > 200 && box.right <= x.$('#karta').getBoundingClientRect().left + 1 && x.$('#text').getBoundingClientRect().left >= x.$('#karta').getBoundingClientRect().right - 1, 'three columns'); assert.equal(x.win.getComputedStyle(x.$('#oppnainnehall')).display, 'none'); assert.equal(row(), 'Hela planen');
      const fold = x.$('.vik'); assert.equal(fold.getAttribute('aria-label'), 'Avsnitt i Staden'); fold.click(); assert.ok(x.$('#innehall nav ul').hidden && fold.getAttribute('aria-expanded') === 'false');
      const now = () => { const a = x.$('#innehall [aria-current]'); return a ? a.textContent : ''; }; const whole = res(); roll(x, x.doc.getElementById('avsnitt/op_s1').offsetTop); await until('the section read', () => now() === 'Kajen'); assert.ok(!x.$('#innehall nav ul').hidden, 'its chapter unfolded'); assert.equal(row(), 'Kajen Hamnen <b>, Parken'); assert.equal(marked(), 2);
      x.$('#folj').checked = false; roll(x, 300); await until('the row follows also when the map does not', () => now() === 'Inledning'); assert.equal(row(), 'Kajen Hamnen <b>, Parken'); x.$('#folj').checked = true; roll(x, 310); await until('about no place', () => /^Inledning är inte kopplat till något område/.test(row()));
      // A name in the text: the map moves, the text and the focus stay; only what the section concerns.
      const links = Array.from(x.doc.querySelectorAll('.omradeslank')); assert.deepEqual(links.map((a) => [a.textContent, a.getAttribute('href')]), [['Parken', '#omrade/o-2']]); links[0].scrollIntoView({ block: 'center' }); x.win.dispatchEvent(new x.win.Event('scroll')); await wait(300); const rolled = x.win.scrollY; links[0].focus(); links[0].click(); assert.deepEqual([x.win.scrollY, x.$('#valt').hidden, x.win.location.hash, row(), marked()], [rolled, true, '#omrade/o-2', 'Parken', 1]); assert.equal(x.doc.activeElement, links[0]); assert.equal(x.$('#kartsvar').textContent, 'Kartan visar Parken.');
      const plain = await web.build(model, shift({ versions: [], nameLinks: false })); assert.ok(!dec(plain.entries['index.html']).includes('omradeslank'), 'turned off');
      // The panel closed: the areas of the section that is read are marked again.
      x.win.location.hash = '#avsnitt/op_s1'; await until('the section again', () => marked() === 2 && x.win.location.hash === '#avsnitt/op_s1'); x.$('[id="avsnitt/op_s1"] .liten a[href="#omrade/o-1"]').click(); assert.ok(!x.$('#valt').hidden && marked() === 1); key(x, x.$('#valt h2'), 'Escape'); assert.equal(marked(), 2); assert.ok(row().startsWith('Kajen'));
      // The search: in groups with their number, by the keyboard, with the words marked where one comes to.
      const field = x.$('#sokord'); field.value = 'lindar'; field.dispatchEvent(new x.win.Event('input', { bubbles: true })); await until('hits', () => x.$('#traffar li')); assert.deepEqual(Array.from(x.doc.querySelectorAll('#traffar h3')).map((e) => e.textContent), ['Rubriker (1)', 'I texten (1)']); assert.equal(x.$('#traffantal').textContent, '2 träffar');
      key(x, field, 'ArrowDown'); key(x, x.doc.activeElement, 'ArrowDown'); assert.equal(x.doc.activeElement.getAttribute('href'), '#avsnitt/op_s1'); x.doc.activeElement.click(); await until('the words marked', () => x.$('[id="avsnitt/op_s1"] mark.traff')); assert.equal(x.$('main mark.traff').textContent, 'lindar'); assert.ok(x.$('#traffar li') && field.value === 'lindar', 'the list stays');
      key(x, field, 'Enter'); await until('the first hit', () => x.$('[id="avsnitt/op_s2"] mark.traff')); assert.ok(!x.$('[id="avsnitt/op_s1"] mark.traff')); assert.equal(x.$('[id="avsnitt/op_s2"] h2 mark, [id="avsnitt/op_s2"] h3 mark').textContent, 'Lindar'); key(x, field, 'Escape'); assert.ok(!field.value && !x.$('#traffar li') && !x.$('mark.traff')); assert.equal(x.$('[id="avsnitt/op_s2"] .brod').textContent.includes('Lindar växer i Industrin'), true, 'the text as it was');
      // The whole plan by its button in the map; the plan never a dot and never out of sight.
      assert.ok(x.$('.ol-zoom #hela').getAttribute('aria-label') === 'Hela planen'); x.$('#hela').click(); await until('whole', () => Math.abs(res() - whole) < 0.01); map.getView().setResolution(whole * 50); assert.ok(res() <= whole * 5, String(res() / whole)); map.getView().setCenter([0, 0]); const extent = map.getLayers().getArray()[0].getSource().getExtent(); assert.ok(x.win.ol.extent.containsCoordinate(extent, map.getView().getCenter()), 'the middle on the plan');
      // Back at the start.
      const y = await open(made); const ym = y.$('#kartyta').dmMap; const first = ym.getView().getResolution(); y.win.location.hash = '#omrade/o-3'; await until('an area', () => !y.$('#valt').hidden); await until('near', () => ym.getView().getResolution() < first / 1.5); y.win.scrollTo(0, 0); y.win.location.hash = ''; await until('the whole plan again', () => y.$('#valt').hidden && Math.abs(ym.getView().getResolution() - first) < 0.01); assert.equal(y.$('#kartrubrik').textContent, 'Hela planen');
      // The wheel over a map that nobody has pressed: the page rolls and the way is told once; with Ctrl it zooms at once.
      const wheel = (o) => y.$('.ol-viewport').dispatchEvent(new y.win.WheelEvent('wheel', Object.assign({ deltaY: -200, bubbles: true, cancelable: true, clientX: 500, clientY: 300 }, o))); y.doc.activeElement.blur(); const still = ym.getView().getResolution(); assert.ok(wheel({}), 'the page rolls'); assert.ok(!y.$('.karthjalp').hidden && y.$('.karthjalp').textContent.includes('Ctrl')); assert.equal(ym.getView().getResolution(), still); await until('the map takes it', () => !wheel({ ctrlKey: true })); await until('zoomed', () => ym.getView().getResolution() < still * 0.99);
      // On a phone a button opens the same as a sheet; what is under it is out of reach; a choice closes it.
      const z = await open(made, '', 'width:390px; height:800px;'); const sheet = z.$('#innehall'); assert.equal(z.win.getComputedStyle(sheet).display, 'none'); const b = z.$('#oppnainnehall'); b.focus(); b.click(); assert.equal(z.win.getComputedStyle(sheet).display, 'block'); assert.ok(z.$('#text').inert && z.$('#karta').inert && z.$('.sidhuvud').inert && !sheet.inert && sheet.contains(z.doc.activeElement)); key(z, z.doc.activeElement, 'Escape'); assert.ok(!z.$('#text').inert && z.doc.activeElement === b);
      b.click(); z.$('#innehall a[href="#avsnitt/op_s2"]').click(); await until('there', () => z.$('[id="avsnitt/op_s2"]').classList.contains('vald')); assert.ok(z.win.getComputedStyle(sheet).display === 'none' && !z.$('#text').inert); const top = z.$('[id="avsnitt/op_s2"]').getBoundingClientRect().top; assert.ok(top >= z.$('#karta').getBoundingClientRect().bottom - 1, 'the heading under the map'); assert.ok(z.doc.documentElement.scrollWidth <= 390, 'nothing beside the window');
      // The background is quieter than the plan.
      assert.ok(/\.bakgrund\{opacity:\.\d+/.test(dec(made.entries['stil.css'])));
    } finally { frames.forEach((f) => f.remove()); await clearAll(); }
  }, 120000);

  test('plan web P-1734, P-1735, P-1739, P-1740: names on the map, what is told on the map, the boundary that is moved and short ways rolled', async (assert) => {
    await load(); const kit = D.require('tests/fixtures/plan-web-plan'); const frames = []; const until = async (what, fn) => { for (let i = 0; i < 80; i++) { if (fn()) return; await wait(50); } assert.ok(fn(), what); }; const KEY = 'dataspatium-web.karta'; const was = localStorage.getItem(KEY);
    const open = async (made, hash = '', size = 'width:1400px; height:900px;') => { const x = await kit.open(made, hash, size); frames.push(x.frame); return x; };
    try {
      localStorage.removeItem(KEY); const made = await kit.reading({ letters: true }); created.push(made.dataset); const x = await open(made); const map = x.$('#kartyta').dmMap; const signs = () => map.getLayers().getArray().slice(-2)[0].getSource().getFeatures(); const layer = () => map.getLayers().getArray().find((l) => l.getSource().getFeatures && l.getSource().getFeatures().some((f) => f.get('i') !== undefined)).getSource();
      // The names inside the areas that have room for them, with the letters over them, and none over another.
      await until('the names', () => signs().some((f) => f.get('name'))); const named = signs().filter((f) => f.get('name')); assert.ok(named.some((f) => f.get('name').replace('\n', ' ') === 'Lindparken' && f.get('code') === 'Gr'), named.map((f) => f.get('name')).join()); assert.ok(!named.some((f) => f.get('name') === 'Skolan'), 'too small'); assert.ok(signs().filter((f) => f.get('code')).length >= 4, 'the others keep their letters');
      // The name at the pointer.
      const O = x.win.ol; const at = (lon, lat) => map.getPixelFromCoordinate(O.proj.fromLonLat([kit.X + lon, kit.Y + lat])); const move = (lon, lat, type = 'mouse') => map.dispatchEvent({ type: 'pointermove', pixel: at(lon, lat), dragging: false, originalEvent: { pointerType: type } }); const tag = x.$('.kartnamn');
      map.renderSync(); move(0.04, 0.006); assert.ok(!tag.hidden && tag.textContent === 'Industrin', tag.textContent); move(0.047, 0.03); assert.ok(tag.hidden, 'beside the plan'); move(0.04, 0.006, 'touch'); assert.ok(tag.hidden, 'a finger covers it');
      // Several areas at one place, each with its facts and sections at once, on the map, which keeps its size.
      const size = map.getSize().slice(); const press = (lon, lat) => { map.dispatchEvent({ type: 'singleclick', pixel: at(lon, lat), coordinate: O.proj.fromLonLat([kit.X + lon, kit.Y + lat]) }); }; const panel = x.$('#valt'); for (const b of x.doc.querySelectorAll('[data-lager]')) if (!b.checked) { b.checked = true; b.dispatchEvent(new x.win.Event('change')); } map.renderSync(); press(0.008, 0.007);
      assert.deepEqual(Array.from(panel.querySelectorAll('.traffad h3 button')).map((b) => b.textContent).sort(), ['Gamla staden', 'Hamnen']); assert.deepEqual(Array.from(panel.querySelectorAll('.traffad li a')).map((a) => a.textContent).sort(), ['Kajen och bostäderna', 'Kulturmiljö']); assert.equal(panel.querySelectorAll('.traffad [data-lank]').length, 2); await wait(100); assert.deepEqual(map.getSize(), size, 'the map keeps its size');
      const over = panel.getBoundingClientRect(); const all = x.$('#kartyta').getBoundingClientRect(); assert.ok(over.left >= all.left && over.right <= all.right && over.bottom <= all.bottom && over.top > all.top + all.height / 2 - 1, 'in the lower half of the map'); panel.querySelector('.traffad h3 button').click(); assert.ok(!panel.querySelector('.traffad') && x.win.location.hash.startsWith('#omrade/'));
      // What was pressed is not left under what is told, and an area that is gone to is fitted over it.
      x.$('#valt .rad button').click(); x.$('#hela').click(); await until('whole', () => !map.getView().getAnimating()); press(0.046, 0.001); await until('the place is in sight', () => { const p = at(0.046, 0.001); return p[1] < panel.offsetTop || p[0] < panel.offsetLeft; });
      x.win.location.hash = '#omrade/a-4'; await until('the area', () => x.$('#valt h2').textContent === 'Industrin'); await wait(600); { const f = layer().getFeatures().find((q) => q.get('i') === x.win.dmPlan.areas.findIndex((a) => a.id === 'a-4')); const e = f.getGeometry().getExtent(); assert.ok(map.getPixelFromCoordinate([e[0], e[1]])[1] <= panel.offsetTop, 'over what is told'); }
      // The boundary: by the keyboard and the pointer, never so far that a part is lost, and kept.
      const g = x.$('#grans'); const share = () => Number(g.getAttribute('aria-valuenow')); const w = () => Math.round(x.$('#karta').getBoundingClientRect().width); const key = (k) => g.dispatchEvent(new x.win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); assert.equal(share(), 50); const half = w(); key('ArrowRight'); assert.ok(share() === 53 && w() > half); key('Home'); assert.ok(w() >= 318 && w() < half, String(w())); key('End'); assert.ok(x.$('#text').getBoundingClientRect().width >= 350); key('Enter'); assert.equal(share(), 50);
      g.setPointerCapture = () => {}; const drag = (type, px) => g.dispatchEvent(new x.win.PointerEvent(type, { pointerId: 1, button: 0, clientX: px, bubbles: true, cancelable: true })); const left = x.$('#karta').getBoundingClientRect().left; drag('pointerdown', left + half); drag('pointermove', left + half - 100); drag('pointerup', left + half - 100); assert.ok(Math.abs(w() - (half - 100)) <= 2, w() + ' ' + half); await until('the map drawn again', () => map.getSize()[0] === x.$('#kartyta').clientWidth);
      const y = await open(made); assert.equal(Number(y.$('#grans').getAttribute('aria-valuenow')), share(), 'kept'); g.dispatchEvent(new x.win.MouseEvent('dblclick')); assert.equal(share(), 50);
      // A short way is rolled and a long one not; not at all when less motion is asked for.
      const ways = []; const to = (id) => y.$(`#innehall nav a[href="#avsnitt/${id}"]`).click(); const own = y.win.Element.prototype.scrollIntoView; y.win.Element.prototype.scrollIntoView = function (o) { ways.push(o.behavior); own.call(this, Object.assign({}, o, { behavior: 'auto' })); }; const calm = y.win.matchMedia('(prefers-reduced-motion: reduce)').matches; to('op_kajen'); await until('there', () => ways.length === 1); to('op_vatten'); await until('far', () => ways.length === 2); to('op_kultur'); await until('near', () => ways.length === 3); assert.deepEqual(ways.slice(1), ['auto', calm ? 'auto' : 'smooth']);
      // On a phone what is told is a sheet at the foot of the window, there also when the map is hidden.
      const z = await open(made, '#omrade/a-2', 'width:390px; height:800px;'); const foot = z.$('#valt').getBoundingClientRect(); assert.ok(Math.abs(foot.bottom - z.win.innerHeight) <= 1 && foot.left === 0 && foot.height <= 800 * 0.45 + 1, JSON.stringify(foot)); assert.equal(z.win.getComputedStyle(z.$('#grans')).display, 'none');
      // On a phone the map's lower edge is moved instead (P-1754): with the arrows and the pointer, within limits, and kept to the next visit.
      const e = z.$('#hojd'); const tall = () => z.$('#kartyta').offsetHeight; const tap = (k) => e.dispatchEvent(new z.win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); const at0 = tall(); assert.ok(Math.abs(at0 - 256) <= 1 && e.getAttribute('aria-valuenow') === '32' && e.getAttribute('aria-orientation') === 'horizontal', String(at0));
      tap('ArrowDown'); assert.ok(Math.abs(tall() - 280) <= 1 && e.getAttribute('aria-valuenow') === '35', String(tall())); tap('End'); assert.ok(z.$('#karta').offsetHeight <= 800 - 118 && tall() > 280, 'some lines of the text are left: ' + z.$('#karta').offsetHeight); tap('Home'); assert.ok(Math.abs(tall() - 120) <= 1, String(tall()));
      const pull = (kind, y) => e.dispatchEvent(new z.win.PointerEvent(kind, { clientY: y, button: 0, pointerId: 1, bubbles: true, cancelable: true })); pull('pointerdown', 300); pull('pointermove', 360); pull('pointerup', 360); assert.ok(Math.abs(tall() - 180) <= 1, String(tall())); pull('pointermove', 500); assert.ok(Math.abs(tall() - 180) <= 1, 'let go of');
      const next = await open(made, '', 'width:390px; height:800px;'); assert.ok(Math.abs(next.$('#kartyta').offsetHeight - 180) <= 1, 'kept'); assert.ok(next.doc.documentElement.scrollWidth <= 390); tap('Enter'); assert.ok(Math.abs(tall() - 256) <= 1); assert.equal(x.win.getComputedStyle(x.$('#hojd')).display, 'none', 'not in a wide window'); z.$('#dolj').click(); assert.ok(z.$('#valt').getBoundingClientRect().height > 50);
    } finally { if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); frames.forEach((f) => f.remove()); await clearAll(); }
  }, 120000);

  test('plan web P-1741, P-1742: the map takes the themes of the chapter that is read until the visitor chooses, how much is read, and the reader\'s own size of the text', async (assert) => {
    await load(); const kit = D.require('tests/fixtures/plan-web-plan'); const frames = []; const until = async (what, fn) => { for (let i = 0; i < 80; i++) { if (fn()) return; await wait(50); } assert.ok(fn(), what); }; const KEY = 'dataspatium-web.text'; const was = localStorage.getItem(KEY);
    const open = async (made, hash = '', size = 'width:1400px; height:900px;') => { const x = await kit.open(made, hash, size); frames.push(x.frame); return x; };
    try {
      localStorage.removeItem(KEY); const made = await kit.reading({ chapters: { 'Mark och vatten': ['markochvattenanvandning'], Hänsyn: ['riksintressen', 'klimatrelateradrisk', 'gone'] } }); created.push(made.dataset); const x = await open(made); const boxes = Array.from(x.doc.querySelectorAll('[data-lager]')); const on = () => boxes.map((b) => Number(b.checked)).join(''); const land = boxes.findIndex((b) => /mark.*vatten/i.test(b.parentElement.textContent)); const only = boxes.map((_b, i) => Number(i === land)).join(''); const not = boxes.map((_b, i) => Number(i !== land)).join(''); const back = x.$('#amnenigen');
      assert.equal(boxes.length, 3); assert.equal(x.doc.querySelectorAll('.kapitel[data-amnen]').length, 2); assert.equal(on(), '111', 'as the plan starts'); assert.ok(back.hidden);
      x.win.location.hash = '#avsnitt/op_kajen'; await until('the land use alone', () => on() === only); x.win.location.hash = '#avsnitt/op_kultur'; await until('what is protected', () => on() === not); assert.ok(back.hidden, 'nothing of the visitor\'s own');
      const hidden = x.$('#kartyta').dmMap.getLayers().getArray().find((l) => l.getSource().getFeatures && l.getSource().getFeatures().some((f) => f.get('i') !== undefined)); const style = hidden.getStyleFunction(); assert.deepEqual(Array.from(new Set(hidden.getSource().getFeatures().filter((f) => style(f, 1)).map((f) => f.get('g') === land))), [false]);
      // The visitor's own choice stays from section to section, until it is taken back.
      boxes[land].click(); assert.ok(on() === '111' && !back.hidden); x.win.location.hash = '#avsnitt/op_kajen'; await until('the section', () => x.$('#kartrubrik').textContent.startsWith('Kajen')); assert.equal(on(), '111'); assert.ok(!back.hidden); back.click(); assert.ok(on() === only && back.hidden && x.doc.activeElement === x.$('#kartyta')); assert.equal(x.$('#kartsvar').textContent, 'Kartan visar det som hör till texten.');
      boxes[1 - Math.min(1, land)].click(); assert.ok(!back.hidden); boxes[1 - Math.min(1, land)].click(); assert.ok(back.hidden, 'chosen back by hand'); x.win.location.hash = ''; await until('as it started', () => on() === '111');
      // How much is read, as a line and in words.
      const bar = x.$('#last'); const roll = (y) => { x.win.scrollTo(0, y); x.win.dispatchEvent(new x.win.Event('scroll')); }; roll(0); await until('at the start', () => bar.value === 0); roll(x.doc.documentElement.scrollHeight); await until('all of it', () => bar.value === 100); assert.equal(x.$('#lastdel').textContent, '100 procent läst'); assert.equal(bar.getAttribute('aria-label'), 'Hur långt du har läst');
      // The size of the text: the text alone, with its headings, kept to the next visit, with an end in both directions.
      const px = (sel, w = x) => parseFloat(w.win.getComputedStyle(w.$(sel)).fontSize); const [less, more] = Array.from(x.doc.querySelectorAll('[data-storlek]')); assert.equal(px('.brod p'), 16); const head = px('.kapitel h2'); const side = px('#innehall nav a'); more.click(); more.click(); assert.ok(Math.abs(px('.brod p') - 16 * 1.3) < 0.1 && Math.abs(px('.kapitel h2') - head * 1.3) < 0.1 && px('#innehall nav a') === side); assert.equal(x.$('#storleken').textContent, 'Texten är 130 procent av vanlig storlek.');
      for (let i = 0; i < 6; i++) more.click(); assert.ok(more.getAttribute('aria-disabled') === 'true' && less.getAttribute('aria-disabled') === 'false' && Math.abs(px('.brod p') - 32) < 0.1); const z = await open(made, '', 'width:390px; height:800px;'); assert.ok(Math.abs(px('.brod p', z) - 32) < 0.1, 'kept'); assert.ok(z.doc.documentElement.scrollWidth <= 390, 'also on a phone');
      // The section that is read stays when the window gets another width, as when a phone is turned.
      while (less.getAttribute('aria-disabled') !== 'true' && px('.brod p') > 16.1) less.click(); x.win.location.hash = '#avsnitt/op_kultur'; const h = x.$('[id="avsnitt/op_kultur"]') || x.doc.activeElement; const from = () => h.getBoundingClientRect().top; await until('the section at the top', () => from() >= 0 && from() < 200); await wait(300);
      for (const [w, line] of [[390, () => x.$('#karta').getBoundingClientRect().bottom], [1400, () => 0]]) { x.frame.style.width = w + 'px'; await until('the section is still read at ' + w, () => Math.abs(x.win.innerWidth - w) <= 4 && from() >= line() - 60 && from() < line() + 120); await wait(300); }
      const plain = await kit.reading(); created.push(plain.dataset); assert.ok(!dec(plain.entries['index.html']).includes('data-amnen=')); const y = await open(plain, '#avsnitt/op_kultur'); assert.ok(Array.from(y.doc.querySelectorAll('[data-lager]')).every((b) => b.checked));
      // The site's foot is under the text, not over it.
      assert.ok(y.$('footer').getBoundingClientRect().top >= y.$('#text').getBoundingClientRect().bottom - 1);
      // The app suggests by what the sections are linked to.
      const web = D.require('docgen/plan-web'); const model = made.model; const offered = web.chaptersOf(model); assert.equal(offered.themes.length, 3); assert.deepEqual(offered.chapters, [{ key: 'Så ska Provby växa', themes: [] }, { key: 'Mark och vatten', themes: ['markochvattenanvandning'] }, { key: 'Hänsyn', themes: ['riksintressen', 'klimatrelateradrisk'] }]);
      const answer = await D.require('ui/share/plan-web').ask({ ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => {
        document.body.appendChild(o.body); try { await wait(0); const of = (key) => Array.from(o.body.querySelectorAll(`[data-planweb-chapter="${key}"] :checked`)).map((b) => b.dataset.planwebTheme); assert.deepEqual(of('Hänsyn'), ['markochvattenanvandning'], 'as it was kept'); o.body.querySelector('[data-planweb-suggest]').click(); assert.deepEqual(of('Hänsyn'), ['riksintressen', 'klimatrelateradrisk']); o.body.querySelector('[data-planweb-chapter="Mark och vatten"] :checked').click(); } finally { o.body.remove(); } return true;
      } } }, services: {} }, { id: made.dataset, name: 'Provby' }, { settings: Object.assign(web.defaults(model.info), { versions: [], chapters: { Hänsyn: ['markochvattenanvandning'] } }), address: '', report: web.report(model), chapters: offered, found: 0, masked: false });
      assert.deepEqual(answer.settings.chapters, { Hänsyn: ['riksintressen', 'klimatrelateradrisk'] });
      // Without links the chapter's own name decides, whatever its number and hyphens; a chapter with nothing to go by keeps its ticks, and it is told (J150).
      const loose = Object.assign({}, model, { sections: model.sections.map((s) => Object.assign({}, s, { objekt: [] })) }); assert.ok(web.chaptersOf(loose).chapters.every((c) => !c.themes.length), 'no name is a subject');
      const label = web.chaptersOf(model).themes.find((g) => g.id === 'markochvattenanvandning').label; const renamed = Object.assign({}, loose, { docs: loose.docs.map((d) => Object.assign({}, d, { doc: Object.assign({}, d.doc, { parts: d.doc.parts.map((p) => (p.title === 'Mark och vatten' ? Object.assign({}, p, { title: '3. ' + label.replace('-', '') }) : p)) }) })) });
      assert.deepEqual(web.chaptersOf(renamed).chapters.map((c) => c.themes), [[], ['markochvattenanvandning'], []]);
      const told = async (chapters) => { let words = ''; let ticked = 0; await D.require('ui/share/plan-web').ask({ ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => { document.body.appendChild(o.body); try { await wait(0); o.body.querySelector('[data-planweb-suggest]').click(); words = o.body.querySelector('[data-planweb-help="suggest"]').textContent; ticked = o.body.querySelectorAll('[data-planweb-chapter] :checked').length; } finally { o.body.remove(); } return false; } } }, services: {} },
        { id: made.dataset, name: 'Provby' }, { settings: Object.assign(web.defaults(model.info), { versions: [], chapters: { Hänsyn: ['riksintressen'] } }), address: '', report: web.report(model), chapters, found: 0, masked: false }); return [words, ticked]; };
      const say = D.require('ui/base').t; assert.deepEqual(await told(web.chaptersOf(loose)), [say('planweb.chapters.suggested.none'), 1]); assert.deepEqual(await told(web.chaptersOf(renamed)), [say('planweb.chapters.suggested', { n: 1, all: 3 }), 2]);
    } finally { if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); frames.forEach((f) => f.remove()); await clearAll(); }
  }, 120000);

  test('web find: words compared without accents but with å, ä and ö, place by place, and the keys between the field and the hits', async (assert) => {
    await load(); const F = D.require('docgen/web-find').find(); assert.equal(F.fold('Kafé Ångström ÄÖ Ü'), 'kafe ångström äö u'); assert.equal(F.fold('Résumé på').length, 'Résumé på'.length); assert.deepEqual(F.terms('  Kajen   LÅN '), ['kajen', 'lån']);
    const box = document.createElement('div'); const field = document.createElement('input'); const list = document.createElement('div'); const links = [1, 2].map((n) => { const a = document.createElement('a'); a.href = '#x' + n; list.append(a); return a; }); box.append(field, list); document.body.append(box); let gone = 0; let ran = 0; let went = ''; links.forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); went = a.hash; }));
    try {
      F.keys({ field, list, hits: () => links, empty: () => { gone++; field.value = ''; }, now: () => { ran++; } }); const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); field.value = 'a';
      key(field, 'ArrowDown'); assert.equal(document.activeElement, links[0]); key(links[0], 'ArrowDown'); key(links[1], 'ArrowDown'); assert.equal(document.activeElement, links[1]); key(links[1], 'ArrowUp'); key(links[0], 'ArrowUp'); assert.equal(document.activeElement, field); key(field, 'Enter'); assert.deepEqual([went, ran], ['#x1', 2]); links[1].focus(); key(links[1], 'Escape'); assert.ok(gone === 1 && document.activeElement === field && !field.value); key(field, 'Escape'); assert.equal(gone, 1, 'nothing to empty');
    } finally { box.remove(); }
  });

  test('plan web: the dialog says file by file what is taken out of the Word files, sends cleaned copies when asked and asks anew each time (P-1704)', async (assert) => {
    await load(); const dialog = D.require('ui/share/plan-web'); const idb = D.require('platform/storage/idb'); const kit = D.require('tests/fixtures/word-file'); const shown = []; let ds = /** @type {any} */ (null); let marks = null; let send = true;
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => shown.push(m) }, dialog: { open: async (o) => {
      const body = /** @type {any} */ (o.body); const primary = o.actions.find((a) => a.primary); const list = body.querySelector('[data-planweb-files]'); if (!list) { marks = body.querySelector('[data-review-marks]') || marks; return primary.value; }
      document.body.appendChild(body);
      try {
        await wait(0); const one = (name) => list.querySelector(`[data-planweb-file="${name}"]`); const said = one('text.docx').textContent; assert.ok(said.includes(t('wordclean.comments', { n: 1 })) && said.includes(t('wordclean.changes', { n: 11 })), said);
        assert.equal(one('makron.docx').dataset.planwebFileStop, 'macros'); assert.equal(one('makron.docx').textContent, t('wordclean.stop.macros', { name: 'makron.docx' }));
        const files = body.querySelector('[data-planweb-field="wordFiles"]'); assert.ok(!files.checked && !files.hasAttribute('disabled'), 'never chosen beforehand'); files.checked = send; const till = body.querySelector('[data-planweb-field="till"]'); till.value = day(9); const comments = body.querySelector('[data-planweb-field="comments"]'); comments.value = 'mailto:plan@kommun.example'; assert.ok(primary.check(), shown.join(' | '));
      } finally { body.remove(); }
      return true;
    } } }, shell: { log() {} }, store: { get: () => ({ datasets: ds ? [ds] : [], trash: [] }) }, services: { datasets, files: { safeName: (n, e) => `${n}.${e}`, download: () => {}, pick: async () => [] } } };
    try {
      const plain = await kit.marked((p) => { p['word/vbaProject.bin'] = 'x'; for (const n of ['word/document.xml', 'word/header1.xml']) p[n] = p[n].replace(/ w:author="[^"]*"/g, ''); delete p['word/comments.xml']; });
      ds = await datasets.get((await planOf('ÖP Filer', [{ name: 'text.docx', kind: 'textdokument', bytes: await kit.marked() }, { name: 'makron.docx', kind: 'textdokument', bytes: plain }])).id); const key = dialog.keyOf(ds); await idb.deleteSetting(key);
      const made = await dialog.create(ctx, ds); assert.ok(made, shown.join(' | ')); assert.ok(marks && marks.dataset.reviewMarks === '1 12', 'the review says so first');
      const sent = Object.keys(made.entries).filter((x) => x.endsWith('.docx')); assert.deepEqual(sent, ['data/text.docx']); assert.deepEqual(made.left, ['makron.docx']); assert.ok(shown.some((x) => String(x).includes(t('planweb.done.left', { names: 'makron.docx' }))), shown.join(' | '));
      const parts = await D.require('platform/storage/zip').readZip(made.entries['data/text.docx']); const words = Object.values(parts).map((x) => dec(x)).join(' ') + Object.entries(made.entries).filter(([n]) => /\.(html|js|geojson)$/.test(n)).map(([, x]) => dec(x)).join(' '); assert.deepEqual(kit.SECRETS.filter((x) => words.includes(x)), [], 'neither in the file nor on the page');
      const kept = await idb.getSetting(key, null); assert.equal(kept.settings.wordFiles, false); assert.equal(dialog.start(Object.assign({}, kept, { settings: Object.assign({}, kept.settings, { wordFiles: true }) }), ds.plan).wordFiles, false, 'not remembered, nor from before');
      send = false; const without = await dialog.create(ctx, ds); assert.ok(!Object.keys(without.entries).some((x) => x.endsWith('.docx'))); await idb.deleteSetting(key);
    } finally { await clearAll(); }
  }, 120000);

  test('plan web: Dela makes it of a reviewed copy, masks what the Word file holds, says what is wrong and remembers the sections for the next version', async (assert) => {
    await load(); const dialog = D.require('ui/share/plan-web'); const idb = D.require('platform/storage/idb'); const saved = []; const shown = []; let ds = null; let act = async (_o) => true;
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => shown.push(m) }, dialog: { open: (o) => act(o) } }, shell: { log() {} }, store: { get: () => ({ datasets: ds ? [ds] : [], trash: [] }) },
      services: { datasets: Object.assign({}, datasets, { importBytes: datasets.importBytes, remove: datasets.remove }), files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => saved.push([name, blob]), pick: async () => [new File([PNG], 'logo.png')] } } };
    try {
      ds = await datasets.get((await planOf('ÖP Dela')).id); const key = dialog.keyOf(ds); await idb.deleteSetting(key); const count = (await datasets.list()).length;
      act = async (o) => {
        if (!/ÖP Dela/.test(o.title)) return o.actions.find((a) => a.primary).value; // the review
        const body = /** @type {any} */ (o.body); document.body.appendChild(body);
        try {
          await wait(0); const f = (id) => body.querySelector(`[data-planweb-field="${id}"]`); const check = o.actions.find((a) => a.primary).check;
          assert.equal(body.querySelector('[data-planweb-personal]').dataset.planwebPersonal, '1'); assert.ok(body.querySelector('[data-planweb-report]').textContent.includes(t('planweb.report.unlinked', { n: '1', all: '3' }))); assert.ok(f('wordFiles').hasAttribute('disabled'), 'no whole Word file while its text is masked');
          assert.deepEqual([f('stage').value, f('publisher').value], ['samrad', 'Testköping']); assert.ok(!check() && f('till').error, 'the last day is missing'); f('till').value = day(9); f('comments').value = 'http:'; assert.ok(!check() && f('comments').error); f('comments').value = 'mailto:plan@kommun.example';
          assert.ok(f('letters') && !f('letters').checked); f('letters').checked = true; assert.ok(!body.querySelector('[data-planweb-chapter]'), 'a single theme is nothing to choose among'); f('colour').value = '#ffee00'; f('colour').dispatchEvent(new Event('input')); assert.ok(body.querySelector('[data-planweb-help="colour"]').textContent.includes('1')); f('address').value = 'https://kommun.example/op/samrad/';
          f('basemap').value = 'wms'; f('basemap').dispatchEvent(new Event('change')); assert.ok(!f('layers').hidden && !check() && f('url').error); f('basemap').value = 'none'; assert.ok(check(), shown.join(' | '));
        } finally { body.remove(); }
        return true;
      };
      const made = await dialog.create(ctx, ds); assert.ok(made && saved.length === 1 && saved[0][0].endsWith('.zip'), shown.join(' | ')); assert.equal((await datasets.list()).length, count, 'the copy is gone');
      const html = dec(made.entries['index.html']); assert.ok(!html.includes('070-123') && html.includes('[***]'), 'masked'); assert.ok(html.includes('mailto:plan@kommun.example')); assert.ok(/"code":"Bo"/.test(dec(made.entries['karta.js'])), 'the letters chosen');
      const kept = await idb.getSetting(key, null); assert.equal(kept.out[0].address, 'https://kommun.example/op/samrad/'); assert.deepEqual(kept.known.avsnitt.op_s1, ['Nya bostäder', made.list.version.label, 'https://kommun.example/op/samrad/']);
      // The next version: the plan has moved on to another stage, and the last one stands among the other versions.
      const next = dialog.start(kept, Object.assign({}, ds.plan, { status: 'Granskning' })); assert.deepEqual([next.stage, next.till, next.colour, next.versions], ['granskning', '', '#ffee00', [{ label: made.list.version.label, url: 'https://kommun.example/op/samrad/' }]]);
      act = async () => false; assert.equal(await dialog.create(ctx, ds), null, 'cancelled'); assert.equal(saved.length, 1); await idb.deleteSetting(key);
    } finally { await clearAll(); }
  }, 120000);
})();
