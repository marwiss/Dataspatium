// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the linked container (ICDD, ISO 21597-1; io/exporters/icdd, ui/share/icdd): what the ZIP holds, that its RDF is well
 * formed and joins up, that ISO's ontologies are named and not included, the links by GlobalId, and the review first (P-435).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const load = () => new Promise((resolve, reject) => D.ensure(['share', 'export'].filter((g) => !D.groups || D.groups.has(g)), () => resolve(null)).catch(reject));
  const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
  const parse = (bytes) => { const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml'); if (doc.querySelector('parsererror')) throw new Error(doc.querySelector('parsererror').textContent); return doc; };
  const of = (doc, name) => Array.from(doc.getElementsByTagName(name));
  const about = (el) => el.getAttributeNS(RDF, 'about');
  const to = (el, name) => Array.from(el.getElementsByTagName(name)).map((x) => x.getAttributeNS(RDF, 'resource'));

  test('icdd: the container, its documents and its links are well-formed RDF that joins up, without ISO\'s own files', async (assert) => {
    await load();
    const icdd = D.require('io/exporters/icdd'); const zip = D.require('platform/storage/zip');
    const enc = (s) => new TextEncoder().encode(s);
    const made = await icdd.build({ name: 'Skola <A> & B', creator: 'Bolaget', note: 'Se:', documents: [{ key: 'm', name: 'Modell "1"', file: 'hus.ifc', bytes: enc('ISO') }, { key: 't', name: 'Mängder\u0001', file: 'hus.ifc', bytes: enc('a;b') }],
      links: [[{ key: 't', id: 'g<1', field: 'guid' }, { key: 'm', id: 'g<1', field: 'GlobalId' }], [{ key: 't' }, { key: 'borta' }]] });
    assert.deepEqual([made.links, made.left, made.files], [1, 0, ['hus.ifc', 'hus (2).ifc']], 'a link to a document that is not there is left out, and no name twice');
    const files = await zip.readZip(made.blob);
    assert.deepEqual(Object.keys(files).sort(), ['Ontology resources/readme.txt', 'Payload documents/hus (2).ifc', 'Payload documents/hus.ifc', 'Payload triples/Links.rdf', 'index.rdf']);
    const index = parse(files['index.rdf']); const links = parse(files['Payload triples/Links.rdf']);
    const container = of(index, 'ct:ContainerDescription')[0]; const documents = of(index, 'ct:InternalDocument');
    assert.equal(of(container, 'ct:conformanceIndicator')[0].textContent, 'ICDD-Part1-Container');
    assert.deepEqual(to(container, 'ct:containsDocument'), documents.map(about)); assert.deepEqual(to(container, 'ct:containsLinkset'), of(index, 'ct:Linkset').map(about));
    assert.ok(documents.every((d) => to(d, 'ct:belongsToContainer')[0] === about(container) && files['Payload documents/' + of(d, 'ct:filename')[0].textContent]), 'every document named is there');
    assert.equal(of(documents[0], 'ct:name')[0].textContent, 'Modell "1"'); assert.equal(of(documents[1], 'ct:name')[0].textContent, 'Mängder', 'no control characters');
    assert.ok(!new TextDecoder().decode(files['index.rdf']).includes('datatype'), 'a string without its datatype, which some readers take for a part of it');
    assert.equal(of(documents[0], 'ct:checksum')[0].textContent, await D.require('platform/components').sha256Hex(enc('ISO')));
    const elements = new Map(of(links, 'ls:LinkElement').map((x) => [about(x), x])); const marks = new Map(of(links, 'ls:StringBasedIdentifier').map((x) => [about(x), x]));
    const ends = to(of(links, 'ls:BinaryLink')[0], 'ls:hasLinkElement').map((id) => elements.get(id));
    assert.deepEqual(ends.map((e) => [to(e, 'ls:hasDocument')[0], of(marks.get(to(e, 'ls:hasIdentifier')[0]), 'ls:identifier')[0].textContent, of(marks.get(to(e, 'ls:hasIdentifier')[0]), 'ls:identifierField')[0].textContent]),
      [[about(documents[1]), 'g<1', 'guid'], [about(documents[0]), 'g<1', 'GlobalId']]);
    assert.ok(to(of(index, 'owl:Ontology')[0], 'owl:imports').includes('https://standards.iso.org/iso/21597/-1/ed-1/en/Container'), 'the ontology by its name, the xml:base of ISO\'s Container.rdf');
  });

  test('icdd: a model and a table made from it, linked by GlobalId for the elements the model has, after the review', async (assert) => {
    await load();
    const dialog = D.require('ui/share/icdd');
    const model = await importer.run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Containerhus');
    const at = (await datasets.columns(model.id)).findIndex((c) => c.name === 'guid');
    const guids = (await datasets.allRows(model.id)).map((r) => String(r[at] || '')).filter((g) => g.length === 22).slice(0, 2);
    const table = await datasets.create({ name: 'Mängder', columns: [{ name: 'guid', type: 'text' }, { name: 'area', type: 'real' }], rows: [[guids[0], 1], [guids[1], 2], [guids[0], 3], ['0000000000000000000000', 4], [null, 5]], source: { kind: 'derived', from: [model.id] } });
    const saved = []; const opened = [];
    /** @type {(o: any) => any} */ let answer = (o) => o.title === t('icdd.title');
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => { opened.push(o.title); return answer(o); } } }, shell: { log() {} }, store: { get: () => ({ datasets: [model, table], trash: [] }) },
      services: { exporter: D.require('io/export'), files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => saved.push([name, blob]) } } };
    try {
      const metas = [await datasets.get(model.id), await datasets.get(table.id)];
      const links = await dialog.linksOf(metas, {});
      assert.deepEqual(links.map((l) => l.map((e) => [e.key === model.id ? 'modell' : 'tabell', e.id, e.field])), guids.map((g) => [['tabell', g, 'guid'], ['modell', g, 'GlobalId']]), 'each element once, and none that the model lacks');
      assert.deepEqual((await dialog.linksOf(metas, { [table.id]: { drop: ['guid'], hash: [], mask: [], side: {} } })).map((l) => l.map((e) => e.id || '')), [['', '']], 'a changed copy is linked as a whole only');
      // A cancelled review saves nothing (the model's header may have nothing to review, and then none is asked).
      await dialog.create(ctx, { datasetIds: [model.id, table.id] });
      assert.ok(opened.length === 1 ? saved.length === 1 : saved.length === 0, 'the review was cancelled: ' + opened.join(', '));
      const comments = D.require('data/comments'); const before = await comments.author(); await comments.setAuthor('Kim Ek');
      // The model's people are kept: without Python they cannot be replaced.
      answer = (o) => { for (const sel of o.body.querySelectorAll('[data-review-ifc]')) { sel.value = 'keep'; sel.dispatchEvent(new Event('change')); } return true; }; saved.length = 0;
      const made = await dialog.create(ctx, { datasetIds: [model.id, table.id] });
      await comments.setAuthor(before); const index = new TextDecoder().decode((await D.require('platform/storage/zip').readZip(saved[0][1]))['index.rdf']);
      assert.ok(opened.includes(t('review.title')) && index.includes('>Dataspatium<') && !index.includes('Kim Ek'), 'the maker\'s name stays unless it is kept: ' + opened.join(', '));
      assert.ok(made && made.links === 2 && saved.length === 1 && saved[0][0].endsWith('.icdd'), JSON.stringify(made && made.links));
      assert.ok(made.files[0].endsWith('.ifc') && made.files[1].endsWith('.csv'), made.files.join(', '));
    } finally { await datasets.remove(table.id); await datasets.remove(model.id); }
  }, 60000);

  test('icdd: ISO\'s two files are the person\'s own, known by what they say, and go into the container unchanged (P-1793)', async (assert) => {
    await load(); const icdd = D.require('io/exporters/icdd'); const dialog = D.require('ui/share/icdd'); const zip = D.require('platform/storage/zip');
    // Stand-ins of the test's own that name themselves as ISO's files do; nothing of ISO's is copied here.
    const base = 'https://standards.iso.org/iso/21597/-1/ed-1/en/';
    const file = (name, by) => `<?xml version="1.0"?>\r\n<rdf:RDF xmlns:owl="o" xmlns:rdf="r"${by === 'base' ? ` xml:base="${base}${name}"` : ''}>\r\n<owl:Ontology rdf:about="${by === 'base' ? '' : base + name}"><owl:imports rdf:resource="${base}Container"/></owl:Ontology><owl:Class rdf:about="${base}Container#Å"/></rdf:RDF>`;
    const enc = (s) => new TextEncoder().encode(s);
    assert.deepEqual([file('Container', 'base'), file('Linkset', 'about'), file('Linkset', 'base'), file('Dokument', 'about'), file('Container#Party', 'about'), 'Container.rdf', ''].map((x) => icdd.ontologyOf(enc(x))), ['Container.rdf', 'Linkset.rdf', 'Linkset.rdf', '', '', '', '']);
    const ui = { button: D.require('ui/basic').button }; const field = dialog.ontologyField(ui); document.body.append(field);
    const input = /** @type {HTMLInputElement} */ (field.querySelector('[data-icdd-ontology-file]'));
    const pick = async (files, ready) => { const d = new DataTransfer(); files.forEach(([name, text]) => d.items.add(new File([text], name))); input.files = d.files; input.dispatchEvent(new Event('change')); for (let i = 0; i < 100 && !ready(); i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(ready(), field.textContent); };
    const count = () => (field.querySelector('[data-icdd-ontology]') || { dataset: {} }).dataset.icddOntology; const refused = () => (field.querySelector('[data-icdd-ontology-error]') || {}).textContent;
    const doc = { key: 'a', name: 'A', file: 'a.csv', bytes: enc('a') }; const inside = async () => zip.readZip((await icdd.build({ name: 'X', documents: [doc], note: 'Se:', ontologies: dialog.ontologies() })).blob);
    try {
      await pick([['Container (1).rdf', file('Container', 'base')], ['<b>bild</b>.xml', '<svg/>']], () => count() === '1' && refused());
      assert.ok(refused().includes('<b>bild</b>.xml') && !field.querySelector('b') && dialog.lacking(), refused());
      let files = await inside(); assert.ok(files['Ontology resources/Container.rdf'] && files['Ontology resources/readme.txt'], 'one of them: the note still says where the other is');
      await pick([['linkset.owl', file('Linkset', 'about')]], () => count() === '2'); assert.ok(!dialog.lacking() && !refused());
      files = await inside(); assert.deepEqual(Object.keys(files).filter((x) => x.startsWith('Ontology')).sort(), ['Ontology resources/Container.rdf', 'Ontology resources/Linkset.rdf']);
      assert.equal(new TextDecoder().decode(files['Ontology resources/Container.rdf']), file('Container', 'base'), 'unchanged'); assert.equal(new TextDecoder().decode(files['Ontology resources/Linkset.rdf']), file('Linkset', 'about'));
      assert.equal(dialog.ontologyField(ui).querySelector('[data-icdd-ontology]').getAttribute('data-icdd-ontology'), '2', 'kept for the next container');
      const drop = /** @type {HTMLElement} */ (field.querySelector('[data-icdd-ontology-drop]')); (drop.querySelector('button') || drop).click(); assert.ok(!count() && dialog.lacking());
      assert.deepEqual(Object.keys(await inside()).filter((x) => x.startsWith('Ontology')), ['Ontology resources/readme.txt']);
    } finally { const drop = /** @type {HTMLElement|null} */ (field.querySelector('[data-icdd-ontology-drop]')); if (drop) (drop.querySelector('button') || drop).click(); field.remove(); }
  });

  // With ?icdd=1 the containers go to the console in pieces for tools/check_icdd.py, which opens them with another program's reader.
  test('icdd: a made-up model with a table, and one without links, for another program to open (P-1794)', async (assert) => {
    await load(); const icdd = D.require('io/exporters/icdd'); const enc = (/** @type {string} */ s) => new TextEncoder().encode(s);
    const put = async (/** @type {string} */ name, /** @type {Uint8Array} */ data) => {
      if (new URLSearchParams(location.search).get('icdd') !== '1') return;
      const s = D.require('platform/text').base64Of(data); const parts = Math.ceil(s.length / 3000);
      for (let i = 0; i < parts; i++) console.log(`DATASPATIUM-FILE: ${name} ${i + 1}/${parts} ${s.slice(i * 3000, (i + 1) * 3000)}`);
    };
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'hus.ifc' }); const walls = ['Vägg A', 'Vägg B', 'Vägg C'].map((name, i) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place(0, i * 3, 0)},#${m.box(4, 0.2, 2.5)},$,$)`));
    m.contain(m.storeys[0], walls); const ids = Array.from(m.text().matchAll(/IFCWALL\('([^']+)'/g), (x) => x[1]); assert.equal(ids.length, 3);
    const model = { key: 'm', name: 'Modell & hus', file: 'hus å.ifc', bytes: enc(m.text()) }; const table = { key: 't', name: 'Mängder <väggar>', file: 'mängder.csv', bytes: enc('guid;yta\r\n' + ids.map((id) => id + ';10\r\n').join('')) };
    const links = [...ids.map((id) => [{ key: 't', id, field: 'guid' }, { key: 'm', id, field: 'GlobalId' }]), [{ key: 't' }, { key: 'm' }]]; const file = { m: model.file, t: table.file };
    /** @type {Record<string, any>} */ const told = {};
    for (const [name, joined] of /** @type {Array<[string, any[]]>} */ ([['lankad.icdd', links], ['utan-lankar.icdd', []]])) {
      const made = await icdd.build({ name: 'Provhus', creator: 'Provbolaget', note: 'Se:', documents: [model, table], links: joined }); assert.deepEqual([made.links, made.files], [joined.length, [model.file, table.file]]);
      told[name] = { documents: [model, table].map((d) => ({ name: d.name, file: d.file, type: /** @type {string} */ (d.file.split('.').pop()) })), links: joined.map((pair) => pair.map((/** @type {any} */ e) => ({ document: file[/** @type {'m'|'t'} */ (e.key)], id: e.id, field: e.field }))) };
      await put(name, new Uint8Array(await made.blob.arrayBuffer()));
    }
    await put('icdd.json', enc(JSON.stringify(told)));
  });
})();
