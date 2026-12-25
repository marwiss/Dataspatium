// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the building's logbook (P-1093; analysis/logbook, docgen/logbook-report, ui/share/logbook): what is read of a model (its
 * products, materials, hazards, documents and reuse), what is said to be missing, that the document escapes its data, and that the
 * document and the linked container come from the copies the review let go, with their links by GlobalId. Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['analysera', 'share', 'issues', 'docgen', 'export'].filter((g) => !D.groups || D.groups.has(g)), () => null);

  const model = () => D.require('io/import').run(new File([D.require('tests/fixtures/logbook').ifcText()], 'loggbok.ifc'), { format: 'model' }, null, 'Provhuset');

  test('logbook: a document is known by its name in Swedish and English', async (assert) => {
    await load();
    const { documentKind } = D.require('analysis/logbook');
    assert.deepEqual(['Säkerhetsdatablad_lim.pdf', 'SDS 12', 'DoP-7', 'EPD tegel', 'Energideklaration 2026', 'Renovation passport', 'Drift- och underhållsplan', 'Smart readiness indicator', 'Indikator för smarthetsberedskap', 'Energicertifikat', 'Livscykel-GWP.xlsx', 'Klimatdeklaration 2026.pdf', 'Life-cycle GWP', 'GWP.xlsx', 'Byggnadsrenoveringspasset', 'Energirenoveringsplan 2027', 'Ritning A1', 'adopterad'].map(documentKind),
      ['safety', 'safety', 'performance', 'epd', 'energy', 'passport', 'operation', 'readiness', 'readiness', 'energy', 'lifecycle', 'climate', 'lifecycle', 'other', 'passport', 'passport', 'other', 'other']);
  });

  test('logbook: a climate declaration and a life-cycle GWP are found or missing each by itself, and an older logbook is still read (P-1929)', async (assert) => {
    await load();
    const logbook = D.require('analysis/logbook'); const ds = await model();
    try {
      const raw = await logbook.gather(ds.id); const make = (...names) => logbook.build(raw, { name: 'Provhuset', date: '2026-12-23', points: null, datasets: names.map((name, k) => ({ id: String(k), name, about: '' })) });
      const lacks = (L) => L.missing.map((m) => m.code).filter((c) => c === 'climate' || c === 'lifecycle');
      assert.deepEqual(lacks(make()), ['climate', 'lifecycle']); assert.deepEqual(lacks(make('Klimatdeklaration.pdf')), ['lifecycle']); assert.deepEqual(lacks(make('Livscykel-GWP.xlsx')), ['climate']);
      assert.deepEqual(lacks(make('Klimatdeklaration.pdf', 'Livscykel-GWP.xlsx')), []);
      const one = make('Klimatdeklaration och livscykel-GWP.pdf'); assert.deepEqual(lacks(one), [], 'one document of both');
      assert.deepEqual(await logbook.kindsIn({ name: 'Klimatdeklaration och livscykel-GWP.pdf', kind: 'table' }), ['climate', 'lifecycle']);
      assert.equal(logbook.kindWords(one.documents.find((d) => d.from === 'dataset')), `${t('logbook.kind.climate')}, ${t('logbook.kind.lifecycle')}`);
      // A logbook from before the two were told apart has the one kind for both.
      const now = make('Livscykel-GWP.xlsx'); const old = logbook.dataOf(now); old.documents = old.documents.map((d) => (d.kind === 'lifecycle' ? Object.assign({}, d, { kind: 'climate' }) : d));
      assert.ok(old.documents.some((d) => d.kind === 'climate'), 'as it was written');
      const earlier = await logbook.readEarlier(new File([JSON.stringify(old)], 'loggbok.json')); assert.deepEqual(logbook.compare(earlier, logbook.follow(now, earlier)).rows, [], 'nothing has changed');
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  });

  test('logbook: the products, hazards, documents and reuse come from the model, and what it lacks is said', async (assert) => {
    await load();
    const logbook = D.require('analysis/logbook'); const report = D.require('docgen/logbook-report'); const ds = await model();
    try {
      const raw = await logbook.gather(ds.id); const L = logbook.build(raw, { name: 'Provhuset', date: '2026-12-23', points: null, datasets: [{ id: 'x', name: 'Energideklaration.pdf', about: '' }] });
      const brick = L.products.find((p) => p.name === 'Tegelvägg');
      assert.deepEqual([brick.count, brick.maker, brick.gtin, brick.gtinWrong, brick.entered, brick.safety, brick.performance], [2, 'Prov | Tegel AB', '4006381333931', false, '2026-12-23', true, true]);
      assert.ok(brick.reuse.length === 1 && brick.reuse[0].startsWith('Demontering: Skruvad'), brick.reuse.join());
      assert.ok(L.hazards.length === 1 && L.hazards[0].what === 'Asbest' && L.hazards[0].value === 'Ja', JSON.stringify(L.hazards));
      assert.deepEqual(L.documents.map((d) => [d.kind, d.number, d.from]).sort(), [['energy', '', 'dataset'], ['epd', 'D-10', 'model'], ['operation', 'D-9', 'model'], ['performance', 'DoP-7', 'model'], ['safety', 'SDB-1', 'model']], 'the purpose and the name of the file tell a kind too (P-1165)');
      assert.equal(logbook.installedOf(brick), '2026-05-03', 'the day the model says it was put in place');
      const lacks = L.missing.map((m) => m.code);
      assert.ok(['type', 'passport', 'readiness', 'climate', 'lifecycle', 'control', 'life', 'maker', 'code'].every((c) => lacks.includes(c)), lacks.join()); assert.ok(!['hazards', 'gtin', 'safety', 'performance', 'energy'].some((c) => lacks.includes(c)), lacks.join());
      assert.ok(L.missing.every((m) => !/logbook\.missing|\{/.test(logbook.words(m))), L.missing.map(logbook.words).join(' '));
      // The day a product was first entered stays when the logbook is made again.
      const idb = D.require('platform/storage/idb'); await idb.setSetting('logbook.' + ds.id, { [brick.key]: brick.entered }); const again = logbook.build(raw, { name: 'Provhuset', date: '2027-01-02', points: [], seen: await logbook.seen(ds.id) });
      assert.equal(again.products.find((p) => p.name === 'Tegelvägg').entered, '2026-12-23'); await idb.deleteSetting('logbook.' + ds.id);
      // The next logbook, made elsewhere, follows this one by its data file: the days stay, and what differs is said (P-1163, P-1164).
      const file = new File([JSON.stringify(logbook.dataOf(L))], 'loggbok.json'); const earlier = await logbook.readEarlier(file);
      assert.ok(!(await file.text()).includes('"key"') && earlier.date === '2026-12-23', 'the browser\'s own keys stay here');
      const later = logbook.follow(logbook.build(raw, { name: 'Provhuset', date: '2027-03-04', points: null, datasets: [{ id: 'x', name: 'Energideklaration.pdf', about: '' }] }), earlier);
      assert.ok(later.products.every((p) => p.entered === '2026-12-23'), later.products.map((p) => p.entered).join());
      const still = logbook.compare(earlier, later); assert.deepEqual([still.rows.length, still.elements.added, still.elements.removed, still.elements.swapped], [0, 0, 0, 0], JSON.stringify(still));
      const gone = logbook.compare(earlier, Object.assign({}, later, { products: later.products.filter((p) => p.name !== 'Tegelvägg'), hazards: [], elements: later.elements.slice(1), documents: later.documents.concat({ name: 'Ny.pdf', number: '', link: '', kind: 'other', from: 'dataset', about: '' }) }));
      assert.deepEqual(gone.rows.map((r) => r.type + ' ' + r.change).sort(), ['document added', 'hazard removed', 'product removed'], JSON.stringify(gone.rows)); assert.equal(gone.elements.removed, 1);
      const changed = report.text(Object.assign({}, later, { changes: gone })); assert.ok(changed.includes('## ' + t('logbook.section.changes')) && changed.includes(t('logbook.changes.removed')) && !/logbook\.[a-z]/.test(changed), changed.slice(0, 1500));
      assert.equal(logbook.elementWords(logbook.compare(Object.assign({}, earlier, { elements: [] }), later)), t('logbook.changes.other'));
      for (const bad of ['{}', 'nej', '{"format":"dataspatium-logbook/1","products":[null,{"count":"<b>"}],"elements":7}']) { const got = await logbook.readEarlier(new File([bad], 'x.json')).catch((e) => e.message); if (bad.length > 5) assert.deepEqual(got.products.map((p) => p.count), [0]); else assert.equal(got, t('logbook.earlier.not')); }
      const md = report.text(L);
      assert.ok(md.includes('Prov \\| Tegel AB') && md.indexOf(t('logbook.section.missing')) < md.indexOf('## ' + t('logbook.section.products')) && !/logbook\.[a-z]/.test(md), md.slice(0, 1500));
      assert.ok(md.includes(t('logbook.doc.hazards')) && report.text(Object.assign({}, L, { hazards: [] })).includes(t('logbook.doc.nohazards')), 'no hazards stated is not said to be none');
      const country = D.require('data/country'); assert.ok(md.includes('2018:22'));
      try { await country.set('FI'); const other = report.text(L); assert.ok(!other.includes('Boverket') && other.includes('2024/1275') && other.includes(t('country.FI')), 'no Swedish guidance in Finland'); } finally { await country.set(null); }
      for (const format of report.FORMATS) assert.ok((await report.toBlob(L, format)).size > 500, format);
    } finally { await datasets.remove(ds.id); }
  }, 60000);

  test('logbook: an attachment in the control plan is known by its text when its name does not tell (P-1368)', async (assert) => {
    await load(); if (D.groups && D.groups.has('import')) await D.ensure(['import'], () => null);
    const logbook = D.require('analysis/logbook'); const utf = (s) => new TextEncoder().encode(s);
    const blocks = [{ type: 'heading', level: 1, runs: [{ text: 'Energideklaration' }] }, { type: 'paragraph', runs: [{ text: 'Prov' }] }];
    const pdf = new Uint8Array(await (await D.require('docgen/builders-office').toPdf(/** @type {any} */ ({ blocks }), { title: 'Prov' })).arrayBuffer());
    const files = [{ guid: 'a', name: 'bilaga 1.txt', type: 'text/plain', bytes: utf('Säkerhetsdatablad\n\nLim') }, { guid: 'b', name: 'skanning.pdf', type: 'application/pdf', bytes: pdf }, { guid: 'c', name: 'DoP-7.pdf', type: 'application/pdf', bytes: utf('ingen pdf') },
      { guid: 'd', name: 'trasig.pdf', type: 'application/pdf', bytes: utf('ingen pdf') }, { guid: 'e', name: 'foto.jpg', type: 'image/jpeg', bytes: utf('EPD') }, { guid: 'f', name: 'brev.txt', type: 'text/plain', bytes: utf('Om underhåll av taket') }];
    const points = [{ title: 'Punkt', requirement: '', status: 'done', elements: [], verifications: [{ files }] }];
    const attached = await logbook.attached(points);
    assert.deepEqual(attached, { a: 'safety', b: 'energy', c: 'performance', d: 'other', e: 'other', f: 'other' });
    assert.equal(files[1].bytes.length > 500 && files[1].bytes[0], 37, 'the attachment keeps its bytes');
    const raw = { elements: [], rows: [], products: new Map(), more: new Map(), reuse: new Map(), life: [], hazards: [], documents: [], facts: {}, version: null, area: null, hasFile: true };
    const L = logbook.build(raw, { name: 'Prov', date: '2026-12-23', points, attached });
    assert.deepEqual(L.documents.map((d) => d.kind), Object.values(attached)); assert.ok(!L.missing.some((m) => m.code === 'energy') && L.missing.some((m) => m.code === 'passport'), 'the energy declaration found is not said to be missing');
    assert.deepEqual(await logbook.attached(null), {});
    assert.ok(!logbook.scanned(points).length && !L.missing.some((m) => m.code === 'scanned' || m.code === 'remote'), 'one with text, or that is no PDF, is not called scanned');
  }, 60000);

  test('logbook: a scanned attachment is said to have no text and is read only when asked, and one not fetched from the server is said not to be here (P-1430)', async (assert) => {
    await load(); const [logbook, engine] = await D.ensure(['import', 'ocr', 'share'].filter((g) => !D.groups || D.groups.has(g)), () => [D.require('analysis/logbook'), D.require('engines/ocr')]);
    const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf(); doc.rect(20, 20, 60, 40, 'F'); const bytes = new Uint8Array(doc.output('arraybuffer'));
    const file = { guid: 's', name: 'skanning 1.pdf', type: 'application/pdf', bytes };
    const points = [{ title: 'Punkt', requirement: '', status: 'done', elements: [], verifications: [{ files: [file, { ...file, guid: 's2' }], remote: [{ guid: 'r', name: 'DoP-7.pdf', type: 'application/pdf', bytes: null, location: 'https://example.invalid/d', sha256: '' }] }] },
      { title: 'Struken', requirement: '', status: 'void', elements: [], verifications: [{ files: [], remote: [{ guid: 'v', name: 'x.pdf', bytes: null }] }] }];
    const raw = { elements: [], rows: [], products: new Map(), more: new Map(), reuse: new Map(), life: [], hazards: [], documents: [], facts: {}, version: null, area: null, hasFile: true };
    const make = async () => { const attached = await logbook.attached(points); return logbook.build(raw, { name: 'Prov', date: '2026-12-23', points, attached }); };
    const lacks = (/** @type {any} */ L, /** @type {string} */ code) => { const m = L.missing.find((x) => x.code === code); return m ? [m.n, ...m.examples] : null; };
    let asked = 0; engine.setEngine(async () => { asked++; return { text: 'Energideklaration\n\nHuset', confidence: 90 }; });
    try {
      let L = await make();
      assert.deepEqual([lacks(L, 'scanned'), lacks(L, 'remote')], [[2, 'skanning 1.pdf'], [1, 'DoP-7.pdf']]);
      assert.deepEqual(L.documents.map((d) => [d.kind, d.about]), [['other', `Punkt · ${t('logbook.scanned')}`], ['other', `Punkt · ${t('logbook.scanned')}`], ['performance', `Punkt · ${t('logbook.remote')}`]]);
      assert.ok(logbook.words(L.missing.find((m) => m.code === 'remote')).includes('DoP-7.pdf')); assert.equal(asked, 0, 'nothing is read by itself');
      const blank = logbook.scanned(points); assert.equal(blank.length, 1, 'the same file once');
      assert.deepEqual(await logbook.readScanned(blank, { signal: { stop: true } }), { read: 0, known: 0 }, 'stopped');
      assert.deepEqual(await logbook.readScanned(blank), { read: 1, known: 1 }); assert.equal(asked, 1);
      L = await make(); assert.deepEqual([lacks(L, 'scanned'), L.documents[0].kind, L.documents[0].about], [null, 'energy', 'Punkt']); assert.ok(!L.missing.some((m) => m.code === 'energy'), 'the energy declaration is found');
      assert.equal(logbook.scanned(points).length, 0);
    } finally { engine.setEngine(null); }
    return 'ok';
  }, 60000);

  test('logbook: the document and the container are made from the copies the review let go, linked by GlobalId', async (assert) => {
    await load();
    const plan = D.require('data/control-plan'); const ds = await model();
    try {
      const at = (await datasets.columns(ds.id)).findIndex((c) => c.name === 'guid'); const typ = (await datasets.columns(ds.id)).findIndex((c) => c.name === 'typ');
      const wall = (await datasets.allRows(ds.id)).filter((r) => /^IfcWall/i.test(String(r[typ])))[0][at];
      const point = await plan.add(ds.id, { title: 'Murning', requirement: 'Fogarna är fyllda', elements: [wall] });
      await plan.addVerification(ds.id, typeof point === 'string' ? point : point.guid, { result: 'pass', who: 'Kim Provare', date: '2026-12-20', files: [{ name: 'foto.txt', type: 'text/plain', bytes: new TextEncoder().encode('bild') }] });
      const opened = []; const saved = []; let include = true;
      /** The dialogs answered: the switch for the model is set in the first, and the last one's two buttons are pressed. */
      const open = async (o) => {
        opened.push(o.title);
        if (o.title === t('logbook.title')) { document.body.append(o.body); const lacks = () => o.body.querySelector('[data-logbook-missing]'); for (let i = 0; i < 400 && !lacks(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(lacks(), 'what is missing is said first');
          if (!include) { const sw = o.body.querySelector('[data-logbook-model]'); sw.checked = false; sw.dispatchEvent(new CustomEvent('change')); } o.body.remove(); }
        // The model's people are kept: without Python they cannot be replaced.
        for (const sel of o.body.querySelectorAll('[data-review-ifc]')) { sel.value = 'keep'; sel.dispatchEvent(new Event('change')); }
        if (o.title === t('logbook.made')) { document.body.append(o.body); for (const b of Array.from(o.body.querySelectorAll('[data-logbook-save]'))) b.click(); o.body.remove(); }
        return true;
      };
      const ctx = { ui: { button: D.require('ui/basic').button, toast: { show(s) { opened.push(s); } }, dialog: { open } }, shell: { log() {} }, store: { get: () => ({ datasets: [ds], trash: [] }) },
        services: { exporter: D.require('io/export'), files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => saved.push([name, blob]) } } };
      const dialog = D.require('ui/share/logbook'); const zip = D.require('platform/storage/zip'); const utf = (b) => new TextDecoder().decode(b);
      const made = await dialog.create(ctx, ds);
      assert.ok(made && opened.filter((x) => x === t('review.title')).length >= 1, opened.join(' | '));
      const ending = saved.map(([name]) => name.split('.').pop()); assert.deepEqual(ending, ['docx', 'icdd']);
      const files = await zip.readZip(saved[1][1]); const names = Object.keys(files);
      assert.ok(names.some((x) => x.endsWith('.ifc')) && names.includes('Payload documents/foto.txt') && names.includes(`Payload documents/${t('logbook.table.products')}.csv`) && names.some((x) => x.endsWith('.docx')), names.join(' | '));
      const kept = await D.require('analysis/logbook').readEarlier(new File([saved[1][1]], 'loggbok.icdd')); assert.ok(kept.products.some((p) => p.name === 'Tegelvägg' && p.entered) && kept.elements.length >= 3, 'the container gives the earlier logbook back');
      const links = utf(files['Payload triples/Links.rdf']); assert.ok(links.split(`>${wall}<`).length > 2, 'the attachment and the table\'s row are linked to the wall');
      assert.ok(!JSON.stringify(made.logbook).includes('Kim Provare'), 'the name under "who" goes as the review chose: a code');
      // Without the model the logbook's own texts are masked, and nothing is linked to an element.
      include = false; saved.length = 0; const bare = await dialog.create(ctx, ds); const less = await zip.readZip(saved[1][1]);
      assert.ok(!Object.keys(less).some((x) => x.endsWith('.ifc')) && !utf(less['Payload triples/Links.rdf']).includes(String(wall)), Object.keys(less).join(' | '));
      const said = JSON.stringify(bare.logbook); assert.ok(!said.includes('070-123 45 67') && said.includes('4006381333931'), 'the telephone number is masked, the GTIN is not');
    } finally { await datasets.remove(ds.id); }
  }, 120000);
})();
