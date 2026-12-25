// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for reading a linked container (ICDD, ISO 21597-1; io/importers/icdd, ui/import/icdd-view; P-1168): one the app wrote, one
 * written by hand as another program might, what is refused, and the way through Inhämta. Nothing of ISO's is in them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const load = () => D.ensure(['import', 'share', 'export'].filter((g) => !D.groups || D.groups.has(g)), () => null);
  const enc = (/** @type {string} */ s) => new TextEncoder().encode(s);
  const zipped = async (/** @type {Record<string, Uint8Array>} */ files, name = 'prov.icdd') => new File([await D.require('platform/storage/zip').createZip(files)], name);
  const reader = () => D.require('io/importers/icdd');
  const ISO = 'https://standards.iso.org/iso/21597/-1/ed-1/en/';
  /** An index whose container names what is given. */
  const index = (/** @type {string} */ body, head = '') => `<?xml version="1.0"?>${head}<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:ct="${ISO}Container#">${body}</rdf:RDF>`;
  const waitFor = async (/** @type {() => any} */ fn, /** @type {string} */ label, ms = 20000) => { for (const end = performance.now() + ms; ;) { const v = fn(); if (v) return v; if (performance.now() > end) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };

  test('icdd file: a container the app wrote is read back, its documents, checksums and links by GlobalId', async (assert) => {
    await load(); const made = await D.require('io/exporters/icdd').build({ name: 'Skola <A>', creator: 'Prov', documents: [{ key: 'm', name: 'Modell "1"', file: 'hus å.ifc', bytes: enc('ISO') }, { key: 't', name: 'Mängder', file: 'mängder.csv', bytes: enc('a;b\n1;2'), description: 'Ur modellen' }],
      links: [[{ key: 't', id: 'g<1', field: 'guid' }, { key: 'm', id: 'g<1', field: 'GlobalId' }], [{ key: 't' }, { key: 'm' }]] });
    const file = new File([made.blob], 'skola.icdd'); const box = await reader().read(file); const yes = [t('icddfile.kind.internal'), t('icddfile.there'), t('icddfile.sum.ok')];
    assert.deepEqual(box.notes, [], JSON.stringify(box.notes)); assert.equal(box.description, 'Skola <A>');
    assert.deepEqual(reader().rowsOf(box, 'documents').map((r) => [r[0], r[1], r[3], r[5], r[2], r[6], r[7]]), [['Modell "1"', 'hus å.ifc', null, 3, ...yes], ['Mängder', 'mängder.csv', 'Ur modellen', 7, ...yes]]);
    assert.deepEqual(reader().rowsOf(box, 'links'), [[1, 'Mängder', 'guid', 'g<1', 'Modell "1"', 'GlobalId', 'g<1'], [2, 'Mängder', null, null, 'Modell "1"', null, null]]);
    assert.equal(await (await reader().documentFile(file, box.documents[1])).text(), 'a;b\n1;2');
    const ds = await importer.run(file, { table: 'links' }, null); try { assert.equal(ds.rowCount, 2); assert.equal(ds.name, t('icddfile.name.links', { name: 'skola' })); assert.equal(ds.source.format, 'icdd'); } finally { await datasets.remove(ds.id); }
    // The same under a ZIP's name, and without one.
    const { pipeline, bytes } = { pipeline: D.require('io/import-pipeline'), bytes: await file.arrayBuffer() };
    assert.equal(await pipeline.zipKind(new File([bytes], 'skola.zip')), null, 'not sorted file by file'); assert.equal((await pipeline.resolve(new File([bytes], 'skola.zip'))).id, 'icdd');
    assert.equal((await pipeline.recognise(new File([bytes], 'skola'))).name, 'skola.icdd', 'known by its index, though an IFC file lies in it');
  });

  /** As another program might write it: links first, a document type with entities, other prefixes, relative names, things in place, languages, and one document that is not there. */
  async function byHand() {
    const sum = await D.require('platform/digest').sha256Hex(enc('annat'));
    const head = `<!DOCTYPE r:RDF [\n<!ENTITY c "${ISO}Container#">\n<!ENTITY x 'http://exempel.invalid/låda'>\n]>`;
    const first = `<?xml version="1.0" encoding="UTF-8"?>\n${head}\n<r:RDF xml:base="&x;" xml:lang="de" xmlns="&c;" xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
      <r:Description r:about="#plan"><r:type r:resource="&c;InternalDocument"/><r:type r:resource="&c;SecuredDocument"/><filename>ritningar/plan%201.pdf</filename><checksum>${sum.toUpperCase()}</checksum><checksumAlgorithm>sha256</checksumAlgorithm><name xml:lang="de">Grundriss</name><name xml:lang="en-GB">Floor plan</name><name xml:lang="sv">Planritning</name></r:Description>
      <ExternalDocument r:ID="web" xmlns:c="&c;" c:name="Produktblad"><url r:datatype="http://www.w3.org/2001/XMLSchema#anyURI">https://exempel.invalid/blad?a=1&amp;b=2</url></ExternalDocument>
      <FolderDocument r:about="#foton"><foldername>foton</foldername></FolderDocument>
      <Linkset r:about="#set"><filename>a.rdf</filename></Linkset><Linkset r:about="#turtle"><filename>b.ttl</filename></Linkset><Linkset r:about="#borta"><filename>c.rdf</filename></Linkset>
      <ContainerDescription r:about=""><description>Kiste</description><containsLinkset r:resource="#set"/><containsLinkset r:resource="#turtle"/><containsLinkset r:resource="#borta"/>
        <containsDocument><InternalDocument r:about="#model"><filename>Hus.IFC</filename><versionID>B</versionID></InternalDocument></containsDocument><containsDocument r:resource="#plan"/>
        <containsDocument><InternalDocument r:about="#saknas"><filename>saknas.docx</filename><name>Beskrivning</name></InternalDocument></containsDocument></ContainerDescription>\n</r:RDF>`;
    const links = `<l:RDF xmlns:l="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:k="${ISO}Linkset#" xml:base="http://exempel.invalid/annan">
      <k:StringBasedIdentifier l:nodeID="i"><k:identifier>1abc</k:identifier><k:identifierField>GlobalId</k:identifierField></k:StringBasedIdentifier>
      <k:Directed1toNLink><k:hasToLinkElement l:parseType="Resource"><k:hasDocument l:resource="http://exempel.invalid/låda#plan"/></k:hasToLinkElement>
        <k:hasToLinkElement><k:LinkElement><k:hasDocument l:resource="http://exempel.invalid/l%C3%A5da#web"/><k:hasIdentifier><k:URIBasedIdentifier><k:uri>https://exempel.invalid/blad#s2</k:uri></k:URIBasedIdentifier></k:hasIdentifier></k:LinkElement></k:hasToLinkElement>
        <k:hasFromLinkElement><k:LinkElement><k:hasDocument l:resource="http://exempel.invalid/låda#model"/><k:hasIdentifier l:nodeID="i"/></k:LinkElement></k:hasFromLinkElement></k:Directed1toNLink>
      <k:BinaryLink><k:hasLinkElement><k:LinkElement><k:hasDocument l:resource="#okänt"/></k:LinkElement></k:hasLinkElement></k:BinaryLink></l:RDF>`;
    return { first, links, files: { 'låda/Payload triples/a.rdf': enc(links), 'låda/Payload triples/b.ttl': enc('@prefix a: <b> .'), 'låda/Payload documents/hus.ifc': enc('ISO'), 'låda/Payload documents/ritningar/plan 1.pdf': enc('%PDF'), 'låda/Payload documents/foton/a.jpg': enc('x'), 'låda/Payload documents/utanför.txt': enc('x'), 'låda/index.rdf': enc(first) } };
  }

  test('icdd file: a hand-written container in another order, with other prefixes, languages and nesting is read, and what it lacks is said', async (assert) => {
    await load(); const { files } = await byHand(); const box = await reader().read(await zipped(files, 'låda.zip')); const by = Object.fromEntries(box.documents.map((d) => [d.file || d.address, d]));
    assert.deepEqual(box.documents.map((d) => [d.name, d.file, d.kind, !!d.entry || d.inside.length, d.checked, d.version]).sort(), [['Beskrivning', 'saknas.docx', 'internal', 0, '', ''], ['Hus.IFC', 'Hus.IFC', 'internal', true, '', 'B'], ['Planritning', 'ritningar/plan%201.pdf', 'internal', true, 'wrong', ''], ['Produktblad', '', 'external', 0, '', ''], ['foton', 'foton', 'folder', 1, '', '']].sort());
    assert.equal(by['https://exempel.invalid/blad?a=1&b=2'].name, 'Produktblad'); assert.equal(box.description, 'Kiste');
    assert.deepEqual(reader().rowsOf(box, 'links'), [[1, 'Hus.IFC', 'GlobalId', '1abc', 'Planritning', null, null], [1, 'Hus.IFC', 'GlobalId', '1abc', 'Produktblad', null, 'https://exempel.invalid/blad#s2'], [2, 'http://exempel.invalid/annan#ok%C3%A4nt', null, null, null, null, null]]);
    assert.deepEqual(box.notes.map((n) => [n.key, n.params.list || n.params.name || n.params.n]), [['wrong', 'ritningar/plan%201.pdf'], ['missing', 'saknas.docx'], ['linkset.format', 'b.ttl'], ['linkset.missing', 'c.rdf'], ['ends', 1], ['extra', 'utanför.txt']], JSON.stringify(box.notes));
    assert.ok(t('icddfile.note.missing', box.notes[1].params).includes('saknas.docx')); const gone = await reader().documentFile(await zipped(files), by['saknas.docx']).catch((e) => e); assert.equal(gone.message, t('icddfile.err.gone', { name: 'saknas.docx' }));
  });

  test('icdd file: entities that fetch or grow, names that point out of the container and what is no container are refused', async (assert) => {
    await load(); const body = '<ct:ContainerDescription/>'; const why = async (/** @type {string} */ text, name = 'index.rdf') => { const err = await reader().read(await zipped({ [name]: enc(text) })).catch((e) => e); return err instanceof Error ? err.message : 'read'; };
    assert.equal(await why(index(body)), 'read'); assert.equal(await why(index(body, '<!DOCTYPE rdf:RDF [<!ENTITY a "b">]>')), 'read', 'short ones are read');
    for (const head of ['<!DOCTYPE rdf:RDF SYSTEM "http://exempel.invalid/a.dtd">', '<!DOCTYPE rdf:RDF [<!ENTITY a SYSTEM "file:///c:/x">]>', '<!DOCTYPE rdf:RDF [<!ENTITY a "b"><!ENTITY c "&a;&a;">]>', '<!DOCTYPE rdf:RDF [<!ENTITY % a "b"> %a;]>', `<!DOCTYPE rdf:RDF [<!ENTITY a "${'b'.repeat(400)}">]>`]) assert.equal(await why(index(body, head)), t('icddfile.err.entities'), head.slice(0, 80));
    assert.equal(await why(index('')), t('icddfile.err.container')); assert.equal(await why('@prefix ct: <x> .\n<a> a ct:b .').then((m) => m !== 'read'), true, 'Turtle'); assert.equal(await why('<html></html>'), t('icddfile.err.rdf')); assert.equal(await why(index(body), 'a/b/index.rdf'), t('icddfile.err.index'));
    // A name that points out of the folder finds nothing, though the ZIP has the file; the texts stay texts.
    const doc = (/** @type {string} */ name) => `<ct:InternalDocument><ct:filename>${name}</ct:filename><ct:name>&lt;img src=x onerror=alert(1)&gt;</ct:name></ct:InternalDocument>`;
    const box = await reader().read(await zipped({ 'index.rdf': enc(index(body + doc('../hemlig.txt') + doc('..%2Fhemlig.txt') + doc('..\\hemlig.txt') + doc('a.txt'))), 'hemlig.txt': enc('x'), 'Payload documents/a.txt': enc('x') }));
    assert.deepEqual(box.documents.map((d) => !!d.entry), [false, false, false, true]);
    const el = D.require('ui/import/icdd-view').documents({ icon: D.require('ui/icons').icon, button: D.require('ui/basic').button }, new File([], 'x.icdd'), box, { open() {}, several() {}, failed() {} }); assert.equal(el.querySelectorAll('img').length, 0); assert.ok(el.textContent.includes('<img src=x'));
  });

  test('icdd file: through Inhämta, what the container holds and lacks is shown, its links become a table, and a document is opened from it', async (assert) => {
    await load(); const { files } = await byHand(); files['låda/Payload documents/hus.ifc'] = enc(D.require('tests/fixtures/ifc').ifcText({ walls: 1 }));
    const P = await D.require('tests/person').start(); const made = /** @type {string[]} */ ([]);
    try {
      const drop = async () => { await P.mode('inhamta'); if (!P.see('.dm-center dm-dropzone')) await P.press(() => P.see('.dm-left [data-source="file"]'), 'the drop zone'); (await P.until('.dm-center dm-dropzone', 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { bubbles: true, detail: { files: [await zipped(files, 'låda.icdd')] } })); await P.until('.dm-center [data-import-icdd]', 'the container', 20000); };
      await drop(); const said = () => P.see('.dm-center [data-import-icdd]').textContent; assert.ok(said().includes('saknas.docx') && said().includes('b.ttl') && said().includes('Kiste'), said());
      const rows = () => Array.from(P.root.querySelectorAll('.dm-center [data-icdd-document]')); assert.equal(rows().length, 5); assert.deepEqual(rows().filter((r) => r.querySelector('[data-icdd-open]')).map((r) => r.getAttribute('data-icdd-document')).sort(), ['Hus.IFC', 'foton', 'ritningar/plan%201.pdf']);
      assert.ok(rows().some((r) => r.textContent.includes(t('icddfile.gone.long'))), 'the one that is missing'); assert.ok(!P.see('.dm-center [data-icdd-documents] a'), 'an address is no link');
      await P.choose(`.dm-center dm-select[label="${t('import.table')}"]`, 'links', 'Länkar'); await waitFor(() => { const w = P.see('.dm-center .dm-two-col'); return w && w.textContent.includes('1abc'); }, 'the links shown');
      await P.press(P.named(t('common.import')), 'Importera'); await P.until('.dm-center .dm-success', 'the table made', 20000);
      const linked = () => P.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === t('icddfile.name.links', { name: 'låda' })); await waitFor(linked, 'the links among the datasets'); const table = linked(); assert.ok(table && table.rowCount === 3, 'the links as a table'); made.push(table.id);
      await drop(); await P.press('.dm-center [data-icdd-document="Hus.IFC"] [data-icdd-open]', 'Öppna'); await waitFor(() => !P.see('.dm-center [data-import-icdd]') && P.named(t('common.import'))(), 'the model\'s own page');
      await P.press(P.named(t('common.import')), 'Importera'); await P.until('.dm-center .dm-success', 'the model made', 60000); const hus = () => P.shell.store.get().datasets.find((/** @type {any} */ d) => d.kind === 'model'); await waitFor(hus, 'the model among the datasets'); const model = hus(); assert.ok(model, 'an IFC file is a model'); made.push(model.id);
      await drop(); await P.press('.dm-center [data-icdd-several]', 'Ta in dokumenten'); await waitFor(() => P.root.querySelectorAll('.dm-center .dm-sort-row dm-switch').length === 3, 'all three to choose among');
    } finally { P.leave(); for (const id of made) await datasets.remove(id); }
  }, 180000);
})();
