// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan's Word file changed in place (io/exporters/word-sections): only what the person changed of its sections is changed, and its
 * pictures, tables and styles stay; the sections read back as they are in the app.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['plan', 'recipes', 'export']);
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const r = (text, bold) => `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const p = (inner, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`;
  const start = (id, name) => `<w:bookmarkStart w:id="${id}" w:name="${name}"/>`; const end = (id) => `<w:bookmarkEnd w:id="${id}"/>`;
  const PICTURE = '<w:r><w:drawing><pic/></w:drawing></w:r>'; const TABLE = `<w:tbl><w:tblPr/><w:tr><w:tc>${p(r('Bostäder'))}</w:tc><w:tc>${p(r('400'))}</w:tc></w:tr></w:tbl>`;
  const LAST = '<w:sectPr><w:headerReference w:type="default" r:id="rId7"/></w:sectPr>';
  const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}" xmlns:r="urn:r"><w:body>${p(r('Översiktsplan'), 'Rubrik1')}${p(r('Förord utan bokmärke.'))}`
    + `${p(r('Bostäder'), 'Rubrik2')}${p(start(1, 'S1') + r('Nya bostäder byggs ') + r('nära stationen', true) + r('.'))}${p(PICTURE)}${TABLE}${p(r('Grönområden &amp; parker bevaras.') + end(1))}`
    + `${p(start(2, 'S2') + r('Husen har högst fyra våningar.') + end(2))}`
    + `${p(r('Vatten'), 'Rubrik2')}${p(start(3, 'S3') + r('Stranden är till för alla.') + end(3))}${p(PICTURE)}`
    + `${p(start(4, 'S4') + r('Trafik') + '', 'Rubrik2')}${p(r('Gatorna byggs om.') + end(4))}${LAST}</w:body></w:document>`;
  const STYLES = `<w:styles xmlns:w="${W}">${[1, 2].map((n) => `<w:style w:type="paragraph" w:styleId="Rubrik${n}"><w:name w:val="heading ${n}"/></w:style>`).join('')}</w:styles>`;
  const zip = () => D.require('platform/storage/zip');
  const file = async (xml = XML) => new Uint8Array(await (await zip().createZip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': xml, 'word/styles.xml': STYLES, 'word/media/image1.png': new Uint8Array([1, 2, 3]) })).arrayBuffer());
  const xmlOf = async (bytes) => new TextDecoder().decode((await zip().readZip(bytes))['word/document.xml']);
  const readBack = async (bytes) => (await D.require('data/plan-delivery').readDocx(bytes)).map((b) => ({ avsnitt: b.name, rubrik: b.rubrik, text: b.text }));
  const count = (s, what) => s.split(what).length - 1;

  test('word sections: nothing changed gives the file\'s own bytes, and one changed line keeps every picture, table and style', async (assert) => {
    await load();
    const { patch } = D.require('io/exporters/word-sections');
    const bytes = await file(); const was = await readBack(bytes);
    assert.deepEqual(was.map((s) => [s.avsnitt, s.rubrik, s.text]), [['S1', 'Bostäder', 'Nya bostäder byggs nära stationen.\nBostäder\n400\nGrönområden & parker bevaras.'], ['S2', 'Bostäder', 'Husen har högst fyra våningar.'], ['S3', 'Vatten', 'Stranden är till för alla.'], ['S4', 'Trafik', 'Trafik\nGatorna byggs om.']]);
    const same = await patch(bytes, was); assert.ok(same.bytes === bytes && !same.changed);
    const now = was.map((s) => Object.assign({}, s)); now[0].text = now[0].text.replace('nära stationen', 'nära den nya stationen').replace('400', '450');
    const out = await patch(bytes, now); const xml = await xmlOf(out.bytes);
    assert.deepEqual(await readBack(out.bytes), now);
    assert.equal(xml, XML.replace('>nära stationen<', '>nära den nya stationen<').replace('>400<', '>450<'), 'only those words are changed, the bold ones still bold');
    assert.deepEqual(Array.from((await zip().readZip(out.bytes))['word/media/image1.png']), [1, 2, 3]);
    return 'ok';
  }, 30000);

  test('word sections: lines added and taken away, headings changed, a section added and one removed, each read back as it is', async (assert) => {
    await load();
    const { patch } = D.require('io/exporters/word-sections');
    const bytes = await file(); const was = await readBack(bytes);
    const tried = async (change, more = () => {}) => { const now = was.map((s) => Object.assign({}, s)); const list = change(now) || now; const out = await patch(bytes, list); assert.ok(out, 'changed in place: ' + change); assert.deepEqual(await readBack(out.bytes), list.filter(Boolean)); more(await xmlOf(out.bytes), out); };
    await tried((s) => { s[0].text = 'Först.\n' + s[0].text + '\nSist & <slut>.'; }, (x) => assert.deepEqual([count(x, '<w:drawing>'), count(x, '<w:tbl>'), count(x, 'headerReference')], [2, 1, 1]));
    await tried((s) => { s[1].text = 'En helt ny mening.\nOch en till.\nOch en tredje.'; });
    await tried((s) => { s[0].text = 'Nya bostäder byggs nära stationen.'; }, (x) => assert.deepEqual([count(x, '<w:drawing>'), count(x, '<w:tbl>')], [2, 1], 'the table is empty of words but there'));
    await tried((s) => { s[2].rubrik = 'Vatten och strand'; }, (x) => assert.ok(x.includes('<w:pStyle w:val="Rubrik2"/></w:pPr><w:r><w:t xml:space="preserve">Vatten och strand<')));
    await tried((s) => { s[3].rubrik = 'Gator'; s[3].text = 'Gator\nGatorna byggs om.'; });
    await tried((s) => { s[0].rubrik = 'Boende'; s[1].rubrik = 'Boende'; });
    await tried((s) => s.slice(0, 2).concat([{ avsnitt: 'Ny1', rubrik: 'Energi', text: 'Vindkraft prövas.\nSolceller byggs.' }, { avsnitt: 'Ny2', rubrik: 'Buller', text: '' }], s.slice(2)).map((x) => x), (x) => assert.ok(x.indexOf('Energi') > x.indexOf('fyra våningar') && x.indexOf('Buller') < x.indexOf('Vatten'), 'where it stands among the others'));
    await tried((s) => [{ avsnitt: 'Ny0', rubrik: 'Syfte', text: 'Planen visar vägen.' }].concat(s));
    await tried((s) => s.concat([{ avsnitt: 'Ny9', rubrik: 'Sist', text: 'Sist\nBokmärket börjar i rubriken.' }]), (x) => assert.ok(x.endsWith(LAST + '</w:body></w:document>'), 'the page\'s settings stay last'));
    await tried((s) => s.filter((x) => x.avsnitt !== 'S3'), (x) => assert.deepEqual([x.includes('Vatten'), count(x, '<w:drawing>')], [true, 2], 'the heading stays over the picture that is not the section\'s'));
    await tried((s) => s.slice(1), (x) => assert.deepEqual([count(x, '<w:drawing>'), count(x, '<w:tbl>'), x.includes('Bostäder')], [1, 0, true], 'its own picture and table go, the heading it shares stays'));
    await tried((s) => s.slice(0, 3), (x) => assert.ok(!x.includes('Trafik')));
    // Two sections under one heading, one of them with a heading of its own: the file cannot say it, and it is told.
    const now = was.map((s) => Object.assign({}, s)); now[1].rubrik = 'Höjder';
    assert.deepEqual((await patch(bytes, now)).headings, ['S2']);
    return 'ok';
  }, 30000);

  test('word sections: sections within each other, an empty bookmark and a sentence\'s bookmark are changed, or not at all', async (assert) => {
    await load();
    const { patch } = D.require('io/exporters/word-sections');
    const xml = `<w:document xmlns:w="${W}"><w:body>${p(start(1, 'Hela') + r('Rubrik'), 'Rubrik1')}${p(start(2, 'Del') + r('Den här delen.') + end(2))}${p(r('Resten.') + end(1))}${p(start(3, 'Tom') + end(3) + r('Bokmärket är tomt.'))}${p(r('Först. ') + start(5, 'Mening') + r('Mitt i.') + end(5) + r(' Sist.'))}${p(start(6, 'Intet') + end(6))}</w:body></w:document>`;
    const bytes = await file(xml); const was = await readBack(bytes);
    const now = (name, text) => was.map((s) => Object.assign({}, s, s.avsnitt === name ? { text } : null));
    const textOf = async (out, name) => (await readBack(out.bytes)).find((s) => s.avsnitt === name).text;
    const inner = await patch(bytes, now('Del', 'En annan del.'));
    assert.deepEqual([await textOf(inner, 'Del'), await textOf(inner, 'Hela')], ['En annan del.', 'Rubrik\nEn annan del.\nResten.'], 'the section around it says the same');
    assert.equal(await textOf(await patch(bytes, now('Tom', 'Bokmärket var tomt.\nOch en rad.')), 'Tom'), 'Bokmärket var tomt.\nOch en rad.');
    const mid = await patch(bytes, now('Mening', 'Mitt inne i.')); assert.ok((await xmlOf(mid.bytes)).includes('>Först. <') && (await xmlOf(mid.bytes)).includes('> Sist.<')); assert.equal(await textOf(mid, 'Mening'), 'Mitt inne i.');
    assert.equal(await textOf(await patch(bytes, now('Intet', 'Nu står det något.\nTvå rader.')), 'Intet'), 'Nu står det något.\nTvå rader.');
    const both = now('Del', 'Ett.'); both[0].text = 'Rubrik\nTvå.\nResten.';
    assert.equal(await patch(bytes, both), null, 'two sections that say different things about the same words');
    return 'ok';
  }, 30000);
})();
