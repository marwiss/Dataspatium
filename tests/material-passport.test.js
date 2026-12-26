// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the material passport (P-2443): analysis/material-passport by itself, the document and the Excel file of docgen/material-passport
 * with the review of personal data, and the IDS file that asks for what a receiver needs. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const importer = D.require('io/import');
  const made = [];
  const load = async () => { await D.ensure(['analysera']); return D.ensure(['docgen'], () => D.require('docgen/generate')); };
  const g = (n) => '0Pass' + String(n).padStart(17, '0');
  const template = () => D.require('docgen/documents').get('builtin-materialpass');

  test('material passport: products, materials and statuses by themselves, a whole counted in its parts, and what is missing counted and not guessed', async (assert) => {
    await load(); const passport = D.require('analysis/material-passport');
    const el = (id, typ, more) => Object.assign({ id, guid: g(id), typ, namn: 'D' + id, vaning: 'Plan 1', typnamn: null, hasParts: false }, more);
    const row = (id, label, volume, mass, more) => Object.assign({ id, guid: g(id), typ: 'IfcWall', namn: 'D' + id, key: 'm:' + label, label, hasMaterial: !!label, materialCategory: '', volume, area: 10, mass, massFrom: mass === null ? null : 'density', hazards: [] }, more);
    const raw = { facts: {}, version: {}, elements: [el(1, 'IfcWall', { typnamn: 'Vägg A' }), el(2, 'IfcWall', { typnamn: 'Vägg A' }), el(3, 'IfcCurtainWall', { hasParts: true }), el(4, 'IfcBuildingElementProxy', { guid: g(1) }), el(5, 'IfcOpeningElement'), el(6, 'IfcBuildingElementPart', { guid: 'kort' })],
      rows: [row(1, 'Tegel', 2, 3000), row(1, 'Puts', 0.5, null), row(2, 'Tegel', 2, 3000), row(4, '', null, null, { area: null }), row(5, 'Luft', 1, 1), row(6, 'Glas', null, null)],
      products: new Map([[1, { manufacturer: 'M', gtin: '4006381333931' }], [2, { manufacturer: 'M', gtin: '4006381333932' }]]), hazards: [[4, g(4), 'IfcBuildingElementProxy', 'D4', 'Plan 1', 'Byggdelen', 'X', 'Asbest', 'Ja']], classes: new Map([[1, 'V1']]), status: new Map([[1, 'NEW'], [2, 'EXISTING']]), types: new Map([[1, g(90)], [2, g(90)]]) };
    const P = passport.build(raw); const lacks = Object.fromEntries(P.missing.map((m) => [m.id, m.n]));
    assert.deepEqual(lacks, { guid: 1, same: 2, material: 1, amount: 1, mass: 3, code: 4, status: 3, product: 3, maker: 3, gtin: 1, proxy: 1, part: 1 }, 'the opening is no part, and the curtain wall is counted in its parts');
    assert.equal(P.parts.length, 5); assert.deepEqual([P.parts[0].mass, P.parts[0].volume, P.parts[0].area, P.parts[1].mass], [null, 2.5, 10, 3000], 'a layer without a mass leaves the mass unknown, and the layers share the area');
    assert.deepEqual(P.statuses.map((s) => [s.status, s.count]), [['NEW', 1], ['EXISTING', 1], ['', 3]]); assert.deepEqual(P.classes.map((s) => [s.code, s.count]), [['V1', 1], ['', 4]]);
    assert.deepEqual(P.materials.map((m) => [m.name, m.status, m.count, m.mass, m.noMass]), [['Glas', '', 1, null, 1], ['Puts', 'NEW', 1, null, 1], ['Tegel', 'NEW', 1, 3000, 0], ['Tegel', 'EXISTING', 1, 3000, 0]]);
    assert.deepEqual(P.products.filter((x) => x.name).map((x) => [x.name, x.type, x.count, x.gtin]), [['Vägg A', g(90), 1, '4006381333931'], ['Vägg A', g(90), 1, '4006381333932']]);
    // The mass of the wall whose plaster has none is known in part, and stands among the materials alone.
    assert.deepEqual([P.totals.mass, P.totals.partly, P.totals.noMass, P.totals.single], [3000, 3000, 3, 4]); assert.deepEqual(P.heaviest.map((m) => [m.name, m.count, m.mass]), [['Tegel', 2, 6000]]);
    assert.deepEqual(P.unknown.map((m) => [m.name, m.mass, m.noMass, m.noCode, m.count]), [['Tegel', 6000, 0, 1, 2], ['Puts', null, 1, 0, 1], ['Glas', null, 1, 1, 1], ['', null, 1, 1, 1]], 'the most known mass first, then the largest volume');
    for (const m of P.missing) assert.ok(!/passport\.|\{/.test(passport.missingWord(m)), m.id);
    const sheets = passport.tables(P); for (const s of sheets) { assert.ok(s.rows.length && s.rows.every((r) => r.length === s.columns.length) && s.columns.every((c) => c.label && !/^passport\./.test(c.label)) && !/^passport\./.test(s.name), s.name); assert.ok(s.columns.some((c) => /GlobalId/.test(c.label)), s.name + ' has the GlobalIds'); }
    // What is to be demolished or is temporary is told apart, and stays in the tables that have a status (P-2508).
    const less = passport.build(Object.assign({}, raw, { status: new Map([[1, 'TEMPORARY'], [2, 'DEMOLISH'], [6, 'EXISTING']]) }));
    assert.deepEqual([less.totals.count, less.totals.mass, less.totals.partly, less.totals.single, less.totals.gone], [3, null, null, 2, { count: 2, volume: 4.5, mass: 3000, noMass: 1 }]);
    assert.deepEqual([less.heaviest, less.unknown.map((m) => m.name), less.classes.map((c) => c.code), less.parts.length, less.materials.length], [[], ['Glas', ''], [''], 5, 4]); assert.deepEqual(less.statuses.map((s) => [s.status, s.count]), [['EXISTING', 1], ['DEMOLISH', 1], ['TEMPORARY', 1], ['', 2]]); assert.equal(P.totals.gone.count, 0);
    const none = passport.build(Object.assign({}, raw, { elements: [], rows: [], hazards: [] })); assert.deepEqual([none.missing, none.totals.mass], [[], null]); assert.equal(passport.tables(none).find((s) => s.name === t('passport.sheet.hazards')).rows[0][2], t('passport.hazards.none'), 'no hazard named is said to prove nothing');
    return 'ok';
  });

  test('material passport: 27 000 parts without a material are put together at once and in turns alike, in time that follows their number (P-2457)', async (assert) => {
    await load(); const passport = D.require('analysis/material-passport'); const turns = D.require('platform/turns');
    const rawOf = (/** @type {number} */ n) => { const ids = Array.from({ length: n }, (_x, i) => i + 1); return { facts: {}, version: {}, products: new Map(), hazards: [], classes: new Map(), status: new Map(), types: new Map(),
      elements: ids.map((id) => ({ id, guid: g(id), typ: 'IfcBuildingElementProxy', namn: 'D' + id, vaning: 'Väg', typnamn: null, hasParts: false })), rows: ids.map((id) => ({ id, guid: g(id), typ: 'IfcBuildingElementProxy', namn: 'D' + id, key: '', label: '', hasMaterial: false, materialCategory: '', volume: 1, area: null, mass: null, massFrom: null, hazards: [] })) }; };
    const few = rawOf(300); assert.deepEqual(await turns.through(passport.buildSteps(few)), passport.build(few)); const some = passport.build(few); assert.deepEqual(await turns.through(passport.tableSteps(some)), passport.tables(some));
    const raw = rawOf(27000); const t0 = performance.now(); const P = await turns.through(passport.buildSteps(raw)); const sheets = await turns.through(passport.tableSteps(P)); const ms = performance.now() - t0;
    assert.equal(P.unknown.length, 1); assert.equal(P.unknown[0].guids.length, 27000); assert.equal(sheets.find((/** @type {any} */ s) => s.name === t('passport.sheet.parts')).rows.length, 27000);
    // The longest stretch between two places to rest, the best of three since the machine may stop anywhere.
    const longest = (/** @type {() => Generator<any, any, any>} */ make) => Math.min(...[0, 1, 2].map(() => { const work = make(); let most = 0; for (;;) { const at = performance.now(); const x = work.next(); most = Math.max(most, performance.now() - at); if (x.done) return most; } }));
    const stretch = [longest(() => passport.buildSteps(raw)), longest(() => passport.tableSteps(P))].map(Math.round); assert.ok(stretch.every((v) => v < 100), 'between two rests ' + stretch.join(' and ') + ' ms');
    return `27 000 parts in ${Math.round(ms)} ms, at most ${stretch.join(' and ')} ms at a time`;
  });

  test('material passport: the document and the Excel file of a model, with a phone number taken out of both', async (assert) => {
    const generate = await load(); const house = await importer.run(new File([D.require('tests/fixtures/logbook').passportText()], 'hus.ifc'), { format: 'model' }, null, 'Huset'); made.push(house.id); const doc = await template();
    const { ast, ctx, cleaned } = await generate.buildAst(doc, house.id); const words = JSON.stringify(ast);
    assert.ok(!/\{\{|undefined|NaN|passport\./.test(words), words.slice(0, 600)); assert.ok(cleaned > 0 && !words.includes('070-123'), 'the phone number in a name');
    assert.ok(ast.blocks.findIndex((b) => b.type === 'pagebreak') > 0 && ctx.okant.rader.length && ctx.tyngsta.rader.length && ctx.utanmassa.includes('kg'), 'the building in brief on a page of its own, and why the masses differ');
    assert.ok(ctx.statusar.rader.every((r) => r.namn.charAt(0) === r.namn.charAt(0).toUpperCase()), 'the words of a column begin alike');
    const template1 = t('doc.builtin.materialpass.body'); assert.ok(template1.indexOf('{{utanmassa}}') > template1.indexOf('{{tyngsta.fler}}') && template1.indexOf('{{utanmassa}}') < template1.indexOf('{{sidbrytning}}') && template1.split('{{utanmassa}}').length === 2, 'said once, under the heaviest materials it explains');
    const walls = ctx.delar.rader.filter((r) => /0/.test(r.guid)); assert.ok(walls.length === Number(ctx.antal) + 1 && ctx.rivs.startsWith(t('passport.gone', { n: 1 })) && JSON.stringify(ast).includes(ctx.rivs) && walls.every((r) => r.guid.length >= 22), 'every part with its GlobalId');
    assert.deepEqual(ctx.statusar.rader.slice(0, 2).map((r) => [r.namn, r.antal]), [[t('model.status.EXISTING'), '1'], [t('model.status.DEMOLISH'), '1']]);
    assert.ok(ctx.produkter.rader.some((r) => /Tegelvägg/.test(r.namn) && r.gtin === '4006381333931' && r.guid.includes('0Loggbok')), JSON.stringify(ctx.produkter.rader.slice(0, 3))); assert.ok(ctx.klassningar.rader.some((r) => /V1/.test(r.namn) && r.antal === '1'), JSON.stringify(ctx.klassningar.rader));
    assert.ok(ctx.farliga.rader.some((r) => /Asbest/.test(r.vad)) && ctx.saknas.finns, 'the hazard and what is missing');
    for (const format of ['docx', 'pdf']) { const out = await generate.generate(doc, house.id, format); assert.ok(out.blob.size > 3000 && out.filename.endsWith('.' + format), format); }
    assert.deepEqual(generate.formatsFor(doc).map((f) => f.id).slice(-1), ['xlsx']); assert.ok(!generate.formatsFor(await D.require('docgen/documents').get('builtin-rapport')).some((f) => f.id === 'xlsx'), 'only a document with tables');
    const read = async (options) => { const out = await generate.generate(doc, house.id, 'xlsx', options); assert.ok(out.filename.endsWith('.xlsx'), out.filename); await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js'); const X = /** @type {any} */ (globalThis).XLSX; const book = X.read(new Uint8Array(await out.blob.arrayBuffer()), { type: 'array' }); return Object.fromEntries(book.SheetNames.map((n) => [n, X.utils.sheet_to_json(book.Sheets[n], { header: 1 })])); };
    const book = await read(); assert.deepEqual(Object.keys(book), ['products', 'materials', 'parts', 'layers', 'hazards', 'unknown', 'missing'].map((k) => t('passport.sheet.' + k)));
    const parts = book[t('passport.sheet.parts')]; assert.equal(parts.length - 1, Number(ctx.antal) + 1, 'the wall to be demolished too'); const guids = new Set((await (await datasets.ensureOpen(house.id)).engine.exec("select guid from data where kategori = 'byggdel'"))[0].values.map((r) => r[0]));
    assert.ok(parts.slice(1).every((r) => guids.has(r[0])), 'the GlobalIds as they stand in the model'); assert.ok(!JSON.stringify(book).includes('070-123') && JSON.stringify(book).includes('4006381333931'), 'cleaned, and the GTIN kept');
    assert.ok(JSON.stringify(await read({ reviewed: { texts: 'keep', names: [] } })).includes('070-123'), 'as the person chose');
    const table = await datasets.create({ name: 'Tabell', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }); made.push(table.id); await assert.throws(() => generate.buildAst(doc, table.id), /IFC/);
    return 'ok';
  }, 240000);

  test('material passport: Exportera offers Excel for this template only', async (assert) => {
    await load(); await D.ensure(['exportera']); const id = made[0];
    const panel = D.require('ui/docs/document-panel').create({ store: { get: () => ({ datasets: [{ id, name: 'Huset' }], selectedId: id }) }, shell: { log() {} } }); document.body.append(panel.el);
    const formats = () => Array.from(panel.el.querySelectorAll('dm-select')).map((s) => (/** @type {any} */ (s).options || []).map((o) => o.value)).find((v) => v.includes('docx')) || [];
    try {
      const t0 = performance.now(); while (!panel.state.doc) { if (performance.now() - t0 > 30000) throw new Error('timeout waiting for the templates'); await new Promise((r) => setTimeout(r, 50)); }
      panel.choose('builtin-materialpass'); assert.ok(formats().includes('xlsx'), formats().join(' ')); panel.state.format = 'xlsx';
      const batch = () => Array.from(panel.el.querySelectorAll('dm-button')).some((b) => b.getAttribute('label') === t('doc.batch')); assert.ok(!batch(), 'no document per group of a whole building');
      panel.choose('builtin-rapport'); assert.ok(batch()); assert.ok(!formats().includes('xlsx') && panel.state.format !== 'xlsx', 'and the choice goes with it');
    } finally { panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 60000);

  test('material passport IDS: valid, listed in every country, IFC\'s own names, and a right and a wrong case of each requirement', async (assert) => {
    await load(); const presets = D.require('analysis/ids-presets'); const file = 'Dataspatium_Materialpass.ids'; assert.ok((await presets.list()).some((x) => x.file === file));
    const ids = await presets.load('presets/ids/' + file); assert.ok(/docs\.madaster\.com/.test(ids.text) && /2026-12-25/.test(ids.text), 'the source and the day'); assert.ok(!/CPset/i.test(ids.text));
    const lint = await D.require('data/ids-lint').lint(ids.text); assert.deepEqual(lint.findings.map((f) => `${f.rule} ${f.spec}: ${f.message}`), []); assert.equal(lint.specifications, 9);
    const facts = (good) => { const wall = (n, cls) => `#${n}=${cls}('${good ? g(n) : 'kort'}',$,'V',$,$,$,$,$,$);`;
      return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-25T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', `#1=IFCPROJECT('${g(1)}',$,'P',$,$,$,$,$,#2);`, '#2=IFCUNITASSIGNMENT((#3,#4));', '#3=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);', '#4=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);',
        wall(5, 'IFCWALL'), wall(6, 'IFCWALLSTANDARDCASE'), `#7=IFCWINDOW('${g(7)}',$,'F',$,$,$,$,$,$,$,$,$,$);`, ...(good ? ["#10=IFCMATERIAL('Tegel',$,'brick');", `#11=IFCRELASSOCIATESMATERIAL('${g(11)}',$,$,$,(#5,#6,#7),#10);`, "#12=IFCCLASSIFICATION($,$,$,'Prov',$,$,$);", "#13=IFCCLASSIFICATIONREFERENCE($,'V1','Tegel',#12,$,$);", `#14=IFCRELASSOCIATESCLASSIFICATION('${g(14)}',$,$,$,(#5,#6,#7),#13);`,
          "#15=IFCQUANTITYVOLUME('NetVolume',$,$,2.,$);", `#16=IFCELEMENTQUANTITY('${g(16)}',$,'Qto_WallBaseQuantities',$,$,(#15));`, `#17=IFCRELDEFINESBYPROPERTIES('${g(17)}',$,$,$,(#5,#6),#16);`, "#18=IFCQUANTITYAREA('Area',$,$,1.2,$);", `#19=IFCELEMENTQUANTITY('${g(19)}',$,'Qto_WindowBaseQuantities',$,$,(#18));`, `#20=IFCRELDEFINESBYPROPERTIES('${g(20)}',$,$,$,(#7),#19);`,
          "#21=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('EXISTING')),$);", `#22=IFCPROPERTYSET('${g(22)}',$,'Pset_WallCommon',$,(#21));`, `#23=IFCRELDEFINESBYPROPERTIES('${g(23)}',$,$,$,(#5,#6),#22);`, `#24=IFCPROPERTYSET('${g(24)}',$,'Pset_WindowCommon',$,(#21));`, `#25=IFCRELDEFINESBYPROPERTIES('${g(25)}',$,$,$,(#7),#24);`]
          : [`#30=IFCBUILDINGELEMENTPROXY('${g(30)}',$,'X',$,$,$,$,$,$);`, `#31=IFCBUILDINGELEMENTPART('${g(31)}',$,'S',$,$,$,$,$,$);`]), 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'); };
    const failed = async (good) => (await D.require('data/ids-check').run(new TextEncoder().encode(facts(good)), ids.text)).summary.specs.map((x, i) => (x.status ? -1 : i)).filter((i) => i >= 0);
    assert.deepEqual([await failed(true), await failed(false)], [[], [0, 1, 2, 3, 4, 5, 6, 7, 8]]);
    return 'ok';
  }, 120000);

  test('material passport: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => null); });
})();
