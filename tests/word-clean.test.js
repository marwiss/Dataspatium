// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The cleaned copy of a Word file (docgen/word-clean, P-1704): what a file worked on by several holds beside its text, that none of it is
 * left in any part of the copy, that the copy is whole and reads as the text does, and the files that are not cleaned; and what the review
 * before sharing tells of comments and tracked changes in Word and PDF files that go along as they are (data/file-marks). Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['planweb', 'import', 'dela'], () => null);
  const kit = () => D.require('tests/fixtures/word-file'); const dec = (b) => new TextDecoder().decode(b); const unzip = (b) => D.require('platform/storage/zip').readZip(b);
  const all = (parts) => Object.entries(parts).map(([name, b]) => name + '\n' + dec(b)).join('\n');
  const xml = (bytes) => { const doc = new DOMParser().parseFromString(dec(bytes), 'application/xml'); assertWhole(doc); return doc; };
  const assertWhole = (doc) => { if (doc.getElementsByTagName('parsererror').length) throw new Error(doc.documentElement.textContent); };
  const texts = (doc) => Array.from(doc.getElementsByTagNameNS('*', 'p')).map((p) => Array.from(p.getElementsByTagNameNS('*', 't')).map((x) => x.textContent).join('')).filter(Boolean);

  test('word clean: comments, names, deleted, moved and hidden text, own data, embedded files and paths are in the file and in no part of its copy', async (assert) => {
    await load(); const clean = D.require('docgen/word-clean'); const bytes = await kit().marked(); const before = bytes.slice(); const was = all(await unzip(bytes));
    assert.deepEqual(kit().SECRETS.filter((x) => !was.includes(x)), [], 'all of it is in the file as it is');
    const got = await clean.clean(bytes); assert.equal(got.stop, ''); const parts = await unzip(got.bytes); const now = all(parts);
    assert.deepEqual(kit().SECRETS.filter((x) => now.includes(x)), [], 'none of it is in the copy');
    assert.ok(!/w:(ins|del|moveFrom|moveTo|comment\w*|rsid\w*|author|initials|trackRevisions|attachedTemplate|dataBinding)\b/.test(now), String(/.{40}w:(ins|del|moveFrom|moveTo|comment\w*|rsid\w*|author|initials|trackRevisions|attachedTemplate|dataBinding)\b.{20}/.exec(now)));
    // The style that hides may be there, with nothing written in it.
    assert.ok(!/w:vanish|w:val="Dold"/.test(['document', 'header1', 'footer1', 'footnotes'].map((x) => dec(parts[`word/${x}.xml`])).join(' ')));
    assert.deepEqual(clean.KINDS.map((k) => [k, got.removed[k] || 0]), [['comments', 1], ['changes', 11], ['hidden', 3], ['cut', 0], ['names', 4], ['facts', 2], ['embedded', 1], ['custom', 1], ['paths', 2], ['linked', 0], ['other', 1]]); assert.deepEqual(got.beside, ['Sidhuvud nytt', 'Provstadens kommun', 'Planbeskrivning']);
    assert.ok(before.length === bytes.length && before.every((b, i) => b === bytes[i]), 'the file is as it was'); assert.equal(await clean.clean(bytes), got, 'done once');
    const words = clean.told(got); for (const k of clean.KINDS.filter((x) => got.removed[x])) assert.ok(words.includes(t('wordclean.' + k, { n: got.removed[k] })), words); assert.ok(words.includes(t('wordclean.beside', { n: 3 })), words);
  });

  test('word clean: the copy is a whole Word file that reads as with every change accepted, and its page says the same', async (assert) => {
    await load(); const clean = D.require('docgen/word-clean'); const word = D.require('docgen/word-html'); const bytes = await kit().marked(); const got = await clean.clean(bytes); const parts = await unzip(got.bytes);
    assert.deepEqual(Object.keys(parts).sort(), ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/footer1.xml', 'word/footnotes.xml', 'word/header1.xml', 'word/media/image1.png', 'word/media/image3.png', 'word/settings.xml', 'word/styles.xml']);
    assert.deepEqual(texts(xml(parts['word/document.xml'])), ['Planens syfte', 'Syftet är att pröva bostäder.', 'Första andra delen.', 'Flyttad mening.', 'Synligt.', 'Kvar rad', 'Karta', 'Kvar i ruta']);
    assert.deepEqual([texts(xml(parts['word/header1.xml'])), texts(xml(parts['word/footer1.xml'])), texts(xml(parts['word/footnotes.xml']))], [['Sidhuvud nytt'], ['Provstadens kommun'], ['Enligt utredningen.']]);
    // Every relation has its part, every part its sort, and every reference its relation.
    const types = xml(parts['[Content_Types].xml']); for (const o of types.getElementsByTagName('Override')) assert.ok(parts[o.getAttribute('PartName').slice(1)], o.getAttribute('PartName'));
    for (const name of Object.keys(parts).filter((x) => x.endsWith('.rels'))) {
      const dir = name.replace(/_rels\/[^/]*$/, ''); const list = Array.from(xml(parts[name]).getElementsByTagName('Relationship')); for (const r of list) assert.ok(parts[dir + r.getAttribute('Target')], name + ' ' + r.getAttribute('Target')); if (!dir) continue;
      const ids = list.map((r) => r.getAttribute('Id')); for (const m of dec(parts['word/document.xml']).matchAll(/ r:(?:id|embed)="([^"]+)"/g)) assert.ok(ids.includes(m[1]), m[1]);
    }
    const to = { picture: () => 'x', link: () => '#', note: () => ({ n: 1, href: '#n', id: 'n' }), missing: '', bare: '', top: 1 }; const page = async (b) => (await word.read(b)).parts.map((x) => word.blocksHtml(x.blocks, to)).join('').replace(/<[^>]*>|\s/g, '');
    const said = await page(bytes); assert.equal(said, await page(got.bytes)); assert.ok(!/Dol[dt]|Struk/.test(said), 'nor is hidden text on the page: ' + said);
    const plain = await clean.clean(await kit().dp()); assert.deepEqual([plain.stop, plain.removed], ['', {}]); assert.ok(clean.told(plain).startsWith(t('wordclean.nothing')));
  });

  test('word clean: index entries, a program\'s own data, what is cut away of a picture and a drawing\'s facts stay behind, and what cannot be searched is told (P-1709)', async (assert) => {
    await load(); const clean = D.require('docgen/word-clean'); const enc = (s) => new TextEncoder().encode(s); const canvas = Object.assign(document.createElement('canvas'), { width: 8, height: 4 }); const g = canvas.getContext('2d'); g.fillStyle = '#f00'; g.fillRect(0, 0, 4, 4); g.fillStyle = '#00f'; g.fillRect(4, 0, 4, 4);
    const png = new Uint8Array(await (await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); })).arrayBuffer()); const emf = new Uint8Array(140); const v = new DataView(emf.buffer); v.setUint32(0, 1, true); v.setUint32(4, 140, true); emf.set(enc(' EMF'), 40); v.setUint32(60, 10, true); v.setUint32(64, 108, true); 'Ritprogram'.split('').forEach((c, i) => v.setUint16(108 + i * 2, c.charCodeAt(0), true));
    const field = (code, shown) => `<w:r><w:fldChar w:fldCharType="begin"><w:fldData>aGVtbGlndA==</w:fldData></w:fldChar></w:r>${code.map((c) => `<w:r><w:instrText xml:space="preserve">${c}</w:instrText></w:r>`).join('')}${shown ? `<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${shown}</w:t></w:r>` : ''}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const cropped = (id, rect) => `<w:p><w:r><w:drawing><wp:inline><wp:docPr id="9" name="Beskuren"/><a:blipFill><a:blip r:embed="${id}"/><a:srcRect ${rect}/></a:blipFill></wp:inline></w:drawing></w:r></w:p>`;
    const bytes = await kit().marked((p) => {
      p['word/media/image1.png'] = png; p['word/media/image3.png'] = emf; p['word/media/image4.pct'] = enc('okänt slag'); p['word/_rels/document.xml.rels'] = p['word/_rels/document.xml.rels'].replace('</Relationships>', '<Relationship Id="rId50" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image4.pct"/><Relationship Id="rId51" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image5.png"/></Relationships>'); p['word/media/image5.png'] = png;
      p['word/document.xml'] = p['word/document.xml'].replace('<w:sectPr>', `<w:p>${field([' XE "Sakägare ', 'Ek" '])}<w:r><w:t>Efter.</w:t></w:r></w:p><w:p>${field([' ADDIN ZOTERO_ITEM {"note":"Privat anteckning"} '], '(Ek 2020)')}</w:p>${cropped('rId51', 'r="50000" t="-10000"')}${cropped('rId50', 'l="10000"')}<w:sectPr>`);
    });
    const got = await clean.clean(bytes); assert.equal(got.stop, ''); const parts = await unzip(got.bytes); const now = all(parts); assert.ok(!/Sakägare|Privat anteckning|aGVtbGlndA|ZOTERO/.test(now), 'the fields\' own words are gone');
    const said = texts(xml(parts['word/document.xml'])); assert.ok(said.includes('Efter.') && said.includes('(Ek 2020)'), said.join('|')); assert.deepEqual([got.removed.hidden, got.removed.other, got.removed.cut, got.cropped, got.unseen], [4, 2, 1, 1, 1]);
    // The picture is now its left half alone, and the whole one is not there.
    const cut = Object.keys(parts).filter((n) => /beskuren/.test(n)); assert.deepEqual(cut, ['word/media/beskuren1.png']); assert.ok(!parts['word/media/image5.png'], 'the whole picture is left behind'); const image = await createImageBitmap(new Blob([parts[cut[0]]], { type: 'image/png' })); assert.deepEqual([image.width, image.height], [4, 4]); const c2 = Object.assign(document.createElement('canvas'), { width: 4, height: 4 }); const g2 = c2.getContext('2d'); g2.drawImage(image, 0, 0); assert.deepEqual(Array.from(g2.getImageData(3, 3, 1, 1).data), [255, 0, 0, 255]);
    assert.ok(/srcRect t="-10000"/.test(dec(parts['word/document.xml'])), 'what is drawn out past the picture stands'); const drawn = parts['word/media/image3.png']; assert.ok(drawn.length === 140 && !dec(drawn).replace(/\0/g, '').includes('Ritprogram') && !new DataView(drawn.buffer, drawn.byteOffset).getUint32(60, true)); assert.ok(clean.told(got).includes(t('wordclean.unseen', { n: 1 })) && clean.told(got).includes(t('wordclean.cropped', { n: 1 })));
  });

  test('word clean: a picture that would be fetched from the web when the file is opened stays behind, and one that is in the file and the links in the text go along (P-3227)', async (assert) => {
    await load(); const clean = D.require('docgen/word-clean'); const k = kit(); const rels = 'word/_rels/document.xml.rels'; const IMAGE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
    const rel = (id, target, kind) => `<Relationship Id="${id}" Type="${kind || IMAGE}" Target="${target}" TargetMode="External"/>`; const field = (code) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${code}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Fältets bild</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const drawn = (inside) => `<w:p><w:r><w:drawing><wp:inline><wp:docPr id="70" name="Länkad"/>${inside}</wp:inline></w:drawing></w:r></w:p>`; const old = (inside) => `<w:p><w:r><w:pict><v:shape id="s70">${inside}</v:shape></w:pict></w:r></w:p>`;
    const add = (list, body) => (p) => { p[rels] = p[rels].replace('</Relationships>', list + '</Relationships>'); p['word/document.xml'] = p['word/document.xml'].replace('<w:sectPr>', body + '<w:sectPr>'); };
    const bytes = await k.marked(add(rel('rId60', 'https://bild.example/a.png') + rel('rId61', 'https://bild.example/b.png') + rel('rId62', 'http://bild.example/c.png') + rel('rId63', 'https://kommun.example/', IMAGE.replace(/image$/, 'hyperlink')),
      drawn('<a:blip r:link="rId60"/>') + drawn('<a:blip r:embed="rId21" r:link="rId61"/>') + old('<v:imagedata r:id="rId23" r:href="rId62"/>') + old('<v:imagedata src="https://bild.example/d.png"/>') + `<w:p>${field(' INCLUDEPICTURE "https://bild.example/e.png" \\d ')}</w:p>` + '<w:p><w:hyperlink r:id="rId63"><w:r><w:t>Webbsidan</w:t></w:r></w:hyperlink></w:p>'));
    assert.equal((all(await unzip(bytes)).match(/bild\.example/g) || []).length, 5, 'five in the file as it is');
    const got = await clean.clean(bytes); assert.equal(got.stop, ''); const parts = await unzip(got.bytes); const now = all(parts); assert.ok(!now.includes('bild.example'), String(/.{80}bild\.example.{20}/.exec(now)));
    assert.deepEqual([got.removed.linked, got.removed.paths], [5, 2]); assert.ok(clean.told(got).includes(t('wordclean.linked', { n: 5 })), clean.told(got));
    const body = dec(parts['word/document.xml']); assert.ok(/<a:blip r:embed="rId21"\/>/.test(body) && (body.match(/<v:imagedata r:id="rId23"\/>/g) || []).length === 2, 'the pictures of the file itself stay'); assert.ok(body.includes('Fältets bild') && !body.includes('INCLUDEPICTURE "https'), 'and what the field shows');
    assert.ok(now.includes('https://kommun.example/') && body.includes('Webbsidan'), 'a link is followed only by the one who reads'); xml(parts['word/document.xml']);
    // The same in OpenDocument.
    const text = await k.odt((p) => { p['content.xml'] = p['content.xml'].replace('</office:text>', '<text:p><draw:frame draw:name="Länkad"><draw:image xlink:href="https://bild.example/f.png" xlink:type="simple"/></draw:frame></text:p></office:text>'); }); const odt = await clean.clean(text); assert.equal(odt.stop, '');
    const inside = all(await unzip(odt.bytes)); assert.ok(!inside.includes('bild.example') && inside.includes('Pictures/karta.png') && inside.includes('https://kommun.example/')); assert.equal(odt.removed.linked, 1);
  });

  test('word clean: a text in OpenDocument is cleaned the same way, and one in RTF is told of and does not go along unless it is chosen (P-1727)', async (assert) => {
    await load(); const clean = D.require('docgen/word-clean'); const words = D.require('data/word-files'); const marks = D.require('data/file-marks'); const k = kit(); const bytes = await k.odt(); const was = all(await unzip(bytes)); assert.deepEqual(k.ODT_SECRETS.filter((x) => !was.includes(x)), [], 'all of it is in the file as it is');
    const got = await clean.clean(bytes); assert.equal(got.stop, ''); const parts = await unzip(got.bytes); const now = all(parts); assert.deepEqual(k.ODT_SECRETS.filter((x) => now.includes(x)), [], 'none of it is in the copy');
    assert.deepEqual(clean.KINDS.map((x) => [x, got.removed[x] || 0]), [['comments', 1], ['changes', 2], ['hidden', 6], ['cut', 0], ['names', 3], ['facts', 1], ['embedded', 2], ['custom', 0], ['paths', 1], ['linked', 0], ['other', 1]]); assert.deepEqual([got.cropped, got.unseen], [0, 0]); assert.deepEqual(got.beside.slice().sort(), ['Buller per år', 'Planbeskrivning', 'Provstaden']);
    // The copy is whole: what it is stands first and unpacked, and the manifest names what is there and nothing else.
    assert.equal(dec(got.bytes.subarray(30, 77)), 'mimetypeapplication/vnd.oasis.opendocument.text'); assert.equal(new DataView(got.bytes.buffer, got.bytes.byteOffset).getUint16(8, true), 0, 'not packed');
    assert.deepEqual(Object.keys(parts).sort(), ['META-INF/manifest.xml', 'Object 1/content.xml', 'ObjectReplacements/Object 1', 'ObjectReplacements/Object 2', 'Pictures/karta.png', 'content.xml', 'meta.xml', 'mimetype', 'settings.xml', 'styles.xml']); for (const n of Object.keys(parts).filter((x) => x.endsWith('.xml'))) xml(parts[n]);
    const listed = Array.from(xml(parts['META-INF/manifest.xml']).getElementsByTagNameNS('*', 'file-entry')).map((e) => e.getAttribute('manifest:full-path')).filter((x) => !x.endsWith('/')); assert.deepEqual(listed.sort(), Object.keys(parts).filter((x) => x !== 'mimetype' && !x.startsWith('META-INF')).sort()); assert.ok(/AddParaTableSpacing/.test(dec(parts['settings.xml'])));
    const text = D.require('io/importers/documents').odtParagraphs(parts).paragraphs.map((x) => x.text); assert.deepEqual(text, ['Planens syfte', 'Syftet är att pröva bostäder.', 'Synligt. Av Provstadens kommun.', '(Ek 2020)', 'Läs underlaget på webben.']); assert.ok(dec(parts['content.xml']).includes('https://kommun.example/'));
    const none = await clean.clean(got.bytes); assert.deepEqual([none.stop, none.removed], ['', {}], 'nothing more to take out');
    // A cropped picture is cut where its measures are certain, and told of where they are not.
    const canvas = Object.assign(document.createElement('canvas'), { width: 96, height: 48 }); const g = canvas.getContext('2d'); g.fillStyle = '#f00'; g.fillRect(0, 0, 48, 48); g.fillStyle = '#00f'; g.fillRect(48, 0, 48, 48); const png = new Uint8Array(await (await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); })).arrayBuffer());
    const half = (rect) => k.odt((p) => { p['Pictures/karta.png'] = png; p['content.xml'] = p['content.xml'].replace('</office:automatic-styles>', `<style:style style:name="fr2" style:family="graphic"><style:graphic-properties fo:clip="rect(${rect})"/></style:style></office:automatic-styles>`).replace('draw:style-name="fr1"', 'draw:style-name="fr2"'); });
    const cut = await clean.clean(await half('0in, 0.5in, 0in, 0in')); assert.deepEqual([cut.removed.cut, cut.cropped], [1, 0]); const inCut = await unzip(cut.bytes); assert.ok(!inCut['Pictures/karta.png'] && inCut['Pictures/beskuren1.png'], Object.keys(inCut).join()); const image = await createImageBitmap(new Blob([inCut['Pictures/beskuren1.png']], { type: 'image/png' })); assert.deepEqual([image.width, image.height], [48, 48]); assert.ok(/draw:style-name="fr2-beskuren"/.test(dec(inCut['content.xml'])));
    const odd = await clean.clean(await half('0in, 0.25in, 0in, 0in')); assert.deepEqual([odd.removed.cut || 0, odd.cropped], [0, 1], 'a frame of another shape');
    const add = (p, s) => { p['META-INF/manifest.xml'] = p['META-INF/manifest.xml'].replace('</manifest:manifest>', s + '</manifest:manifest>'); };
    const stops = { macros: await k.odt((p) => { p['Basic/Standard/Modul1.xml'] = '<x/>'; }), signed: await k.odt((p) => { p['META-INF/documentsignatures.xml'] = '<x/>'; }), locked: await k.odt((p) => { add(p, '<manifest:file-entry manifest:full-path="x"><manifest:encryption-data/></manifest:file-entry>'); }), parts: await k.odt((p) => { p['content.xml'] = p['content.xml'].replace('text:name="Dolt" text:display="none">', 'text:name="Lånat"><text:section-source xlink:href="../annan.odt"/>'); }), broken: await k.odt((p) => { p['content.xml'] = p['content.xml'].slice(0, -20); }), kind: k.rtf() };
    for (const [stop, b] of Object.entries(stops)) { const x = await clean.clean(b); assert.deepEqual([x.stop, x.bytes], [stop, null], stop); assert.ok(!/wordclean\./.test(clean.stopWords(stop, 'Bilaga'))); }
    // On the way out, and told of where the files go as they are.
    const files = [{ name: 'a.odt', bytes }, { name: 'b.rtf', bytes: k.rtf() }]; assert.deepEqual((await words.cleaned(files)).map((f) => f.name), ['a.odt']); const look = await words.lookAll(files.map((f) => ({ name: f.name, size: f.bytes.length, read: async () => f.bytes }))); assert.deepEqual(look.files.map((f) => [f.name, f.stop]), [['a.odt', ''], ['b.rtf', 'kind']]);
    const o = await marks.look('a.odt', bytes); assert.deepEqual([o.comments, o.changes, o.names.sort()], [1, 2, ['Ida Infogare', 'Kim Kommentar', 'Stina Skrivare']]); const r = await marks.look('b.rtf', k.rtf()); assert.deepEqual([r.comments, r.changes, r.names.sort()], [1, 2, ['Ida Infogare', 'Kim Kommentar', 'Stina Skrivare', 'Åke Ek']]);
    const paper = D.require('docgen/plan-web-papers'); const file = new File([bytes], 'a.odt'); assert.equal((await paper.look(file)).stop, 'kind', 'not on a plan\'s page'); const sent = await paper.look(file, { odt: true }); assert.deepEqual([sent.ending, sent.stop, !!sent.cleaned.bytes, sent.unread], ['odt', '', true, false]);
  }, 60000);

  // With ?office=<address> tools/check_office.py gives files that LibreOffice has saved and has it open the copies, which go to the console in pieces.
  test('word clean: the copies of the tests\' own files, and of real ones when they are given, for another program to open (P-1743)', async (assert) => {
    await load(); const clean = D.require('docgen/word-clean'); const k = kit(); const where = new URLSearchParams(location.search).get('office') || ''; const live = /^http:\/\/127\.0\.0\.1:\d+\//.test(where); const told = /** @type {any} */ ({});
    const put = (/** @type {string} */ name, /** @type {Uint8Array} */ data) => { if (!live) return; const s = D.require('platform/text').base64Of(data); const n = Math.ceil(s.length / 3000); for (let i = 0; i < n; i++) console.log(`DATASPATIUM-FILE: ${name} ${i + 1}/${n} ${s.slice(i * 3000, (i + 1) * 3000)}`); };
    const given = live ? await (await fetch(where)).json() : {};
    const files = Object.entries(given).map(([name, s]) => ({ name, bytes: Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0)), read: null, gone: null })).concat(/** @type {any[]} */ ([
      { name: 'prov.docx', bytes: await k.marked(), read: ['Planens syfte', 'Syftet är att pröva bostäder.', 'Flyttad mening.', 'Synligt.', 'Kvar rad', 'Kvar i ruta', 'Enligt utredningen.', 'Sidhuvud nytt', 'Provstadens kommun'], gone: k.SECRETS },
      { name: 'prov.odt', bytes: await k.odt(), read: ['Planens syfte', 'Syftet är att pröva bostäder.', 'Synligt. Av Provstadens kommun.', '(Ek 2020)', 'Läs underlaget på webben.'], gone: k.ODT_SECRETS }]));
    for (const f of files) { const got = await clean.clean(f.bytes); told[f.name] = { stop: got.stop, removed: got.removed, read: f.read, gone: f.gone }; if (got.bytes) put(f.name, got.bytes); }
    put('office.json', new TextEncoder().encode(JSON.stringify(told))); assert.deepEqual(Object.values(told).map((x) => x.stop).filter(Boolean), [], JSON.stringify(told));
    return Object.entries(told).map(([n, x]) => n + ' ' + JSON.stringify(x.removed)).join(' | ');
  }, 60000);

  test('word clean: a dataset on its way to outsiders has cleaned copies unless the person says otherwise, one\'s own places get the files as they are, and the dataset is untouched (P-1708)', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const files = D.require('data/dataset-files'); const review = D.require('ui/share/review'); const scan = D.require('data/share-scan'); const bytes = await kit().marked(); const made = []; let body = /** @type {any} */ (null); let act = (_b) => {};
    const ctx = { ui: { dialog: { open: async (o) => { body = o.body; document.body.appendChild(body); try { act(body); } finally { body.remove(); } return true; } } }, store: { get: () => ({ datasets: [{ id: made[0], name: 'Handlingar' }], trash: [] }) }, services: { datasets } };
    const inCopy = async (tr) => { const copy = await datasets.importBytes(await scan.copy(made[0], tr || {}), { name: 'Kopia' }, { quiet: true }); made.push(copy.id); return Object.fromEntries(await Promise.all((await files.list(copy.id, 'original')).map(async (f) => [f.name, all(await unzip((await files.read(copy.id, f.name)).bytes))]))); };
    try {
      made.push((await D.require('io/import').runFiles([new File([bytes], 'a.docx'), new File([await kit().marked((p) => { p['word/vbaProject.bin'] = 'x'; })], 'b.docx')], { format: 'documents' }, 'Handlingar')).id);
      for (const kind of ['menu', 'bundle', 'icdd', 'logbook']) { act = () => {}; const got = await review.review(ctx, [made[0]], { to: { kind } }); assert.equal(body.querySelector('[data-review-words]').dataset.reviewWords, '2', kind); assert.equal((got.transform[made[0]] || {}).words, true, kind); assert.ok(!body.querySelector('[data-review-marks]'), 'told once'); }
      const line = (name) => body.querySelector(`[data-review-word="${name}"]`).textContent; assert.ok(line('a.docx').includes(t('wordclean.changes', { n: 11 })), line('a.docx')); assert.equal(line('b.docx'), t('wordclean.stop.macros', { name: 'b.docx' }));
      const cleaned = await inCopy({ words: true }); assert.deepEqual(Object.keys(cleaned), ['a.docx'], 'what cannot be cleaned stays'); assert.deepEqual(kit().SECRETS.filter((x) => cleaned['a.docx'].includes(x)), []);
      act = (b) => { const sel = b.querySelector('[data-review-words] dm-select'); assert.equal(sel.value, 'clean', 'never remembered'); sel.value = 'asis'; sel.dispatchEvent(new Event('change')); assert.equal(line('b.docx'), t('review.words.stays', { name: 'b.docx' })); assert.ok(b.textContent.includes(t('review.words.asis'))); };
      const whole = await review.review(ctx, [made[0]], { to: { kind: 'menu' } }); assert.ok(!(whole.transform[made[0]] || {}).words); assert.deepEqual(Object.keys(await inCopy(whole.transform[made[0]])), ['a.docx', 'b.docx']); act = () => {}; await review.review(ctx, [made[0]], { to: { kind: 'menu' } }); assert.equal(body.querySelector('[data-review-words] dm-select').value, 'clean');
      for (const kind of ['device', 'github:x', 'server']) { const got = await review.review(ctx, [made[0]], { to: { kind, connectorId: 'x' } }); assert.ok(!body.querySelector('[data-review-words]') && body.querySelector('[data-review-marks]'), kind); assert.ok(!(got.transform[made[0]] || {}).words); }
      const own = (await files.read(made[0], 'a.docx')).bytes; assert.ok(own.length === bytes.length && own.every((x, i) => x === bytes[i]), 'the dataset has its file');
      // An export of the files to one's own computer says what is in them.
      const note = D.require('ui/share/file-note').create({ id: made[0] }); for (let i = 0; i < 100 && note.hidden; i++) await new Promise((r) => { setTimeout(r, 50); }); assert.equal(note.dataset.fileNote, '2 24'); assert.ok(note.textContent.includes('Kim Kommentar') && note.textContent.includes(t('export.files.asis')), note.textContent);
      // A control plan's attachments.
      act = () => {}; const points = () => [{ guid: '1', verifications: [{ files: [{ name: 'a.docx', bytes }, { name: 'b.png', bytes: new Uint8Array(4) }] }] }]; const sent = await review.points(ctx, { points: points() }); const paper = sent[0].verifications[0].files; assert.deepEqual(paper.map((f) => f.name), ['a.docx', 'b.png']); const inside = all(await unzip(paper[0].bytes)); assert.deepEqual(kit().SECRETS.filter((x) => inside.includes(x)), []);
      act = (b) => { const sel = b.querySelector('[data-review-words] dm-select'); sel.value = 'asis'; sel.dispatchEvent(new Event('change')); }; assert.equal((await review.points(ctx, { points: points() }))[0].verifications[0].files[0].bytes, bytes);
    } finally { for (const id of made.reverse()) await datasets.remove(id, { quiet: true }); }
  }, 120000);

  test('word clean: a file with macros, a lock, a signature, text from elsewhere, an older kind or a broken part is not cleaned, and says why', async (assert) => {
    await load(); const clean = D.require('docgen/word-clean'); const k = kit(); const enc = (s) => new TextEncoder().encode(s); const old = (more) => { const b = new Uint8Array(1200); b.set([0xd0, 0xcf, 0x11, 0xe0]); b.set(Uint8Array.from(more.split('').flatMap((c) => [c.charCodeAt(0), 0])), 600); return b; };
    const cases = { macros: await k.marked((p) => { p['word/vbaProject.bin'] = enc('Sub x()'); }), locked: await k.marked((p) => { p['word/settings.xml'] = p['word/settings.xml'].replace('<w:trackRevisions/>', '<w:documentProtection w:edit="readOnly" w:enforcement="1"/>'); }),
      signed: await k.marked((p) => { p['_xmlsignatures/sig1.xml'] = '<Signature/>'; }), parts: await k.marked((p) => { const r = 'word/_rels/document.xml.rels'; p['word/del.html'] = '<p>Från annat håll</p>'; p[r] = p[r].replace('</Relationships>', '<Relationship Id="rId40" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/aFChunk" Target="del.html"/></Relationships>'); }),
      broken: await k.marked((p) => { p['word/document.xml'] = p['word/document.xml'].slice(0, -20); }), old: old('WordDocument') };
    for (const [stop, bytes] of Object.entries(cases)) { const got = await clean.clean(bytes); assert.deepEqual([got.stop, got.bytes], [stop, null], stop); assert.ok(clean.stopWords(stop, 'Bilaga.docx').startsWith('Bilaga.docx') && !/wordclean\./.test(clean.stopWords(stop, 'Bilaga.docx')), stop); }
    assert.equal((await clean.clean(old('EncryptedPackage'))).stop, 'locked', 'a password'); assert.equal((await clean.clean(enc('hej'))).stop, 'broken');
  });

  test('word clean: the review tells how many comments and changes the Word and PDF files have, and by whom, where they go along as they are', async (assert) => {
    await load(); const marks = D.require('data/file-marks'); const datasets = D.require('data/datasets'); const bytes = await kit().marked(); const pdf = kit().notedPdf(); let id = '';
    const word = await marks.look('a.docx', bytes); assert.deepEqual([word.comments, word.changes, word.names.sort(), word.unread], [1, 12, ['Ida Infogare', 'Kim Kommentar', 'Stina Skrivare'], false]);
    assert.deepEqual(await marks.look('b.pdf', pdf), { comments: 2, changes: 0, names: ['Kim Kommentar'], unread: false }, 'a link is no remark');
    const many = await marks.lookAll([{ name: 'a.docx', bytes }, { name: 'b.pdf', bytes: pdf }, { name: 'c.txt', bytes }, { name: 'd.docx', bytes: new Uint8Array(4) }].map((f) => ({ name: f.name, size: f.bytes.length, read: async () => f.bytes }))); assert.deepEqual([many.comments, many.changes, many.files, many.unread], [3, 12, ['a.docx', 'b.pdf'], 1]);
    const open = async (run) => { let body = /** @type {any} */ (null); await run({ ui: { dialog: { open: async (o) => { body = o.body; return false; } } }, store: { get: () => ({ datasets: [{ id, name: 'Handlingar' }], trash: [] }) }, services: { datasets } }); return body && body.querySelector('[data-review-marks]'); };
    try {
      id = (await D.require('io/import').runFiles([new File([bytes], 'a.docx')], { format: 'documents' }, 'Handlingar')).id;
      const review = D.require('ui/share/review'); const told = await open((ctx) => review.review(ctx, [id])); assert.ok(told, 'told'); assert.equal(told.dataset.reviewMarks, '1 12');
      for (const x of [t('review.marks.comments', { n: 1 }), t('review.marks.changes', { n: 12 }), 'a.docx', 'Kim Kommentar']) assert.ok(told.textContent.includes(x), told.textContent);
      const point = await open((ctx) => review.points(ctx, { points: [{ guid: '1', verifications: [{ files: [{ name: 'b.pdf', bytes: pdf }] }] }] })); assert.ok(point && point.dataset.reviewMarks === '2 0', 'a control plan\'s attachment');
    } finally { if (id) await datasets.remove(id, { quiet: true }); }
  }, 90000);
})();
