// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The logbook's place, year built and identity (P-2002), its files in every format, and the day of entry in the model instead of the browser
 * (P-1999): the same rows everywhere, which model each copy is of, GlobalIds in Excel, and nothing personal after the review. Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['ai', 'analysera', 'share', 'issues', 'docgen', 'export', 'import'].filter((g) => !D.groups || D.groups.has(g)), () => null);
  const g = (n) => '0Bok' + String(n).padStart(18, '0');
  const SUM = 'cd'.repeat(32);
  /** @param {string} text @param {string[]} lines */
  const more = (text, lines) => text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO');
  const take = (text, name) => D.require('io/import').run(new File([text], name), { format: 'model' }, null, 'Bokhuset');
  const idsOf = (text, cls) => Array.from(text.matchAll(new RegExp(`#(\\d+)=\\s*${cls}\\(`, 'g'))).map((m) => Number(m[1]));

  /** A diary with the days products were entered, and a service visit. @param {Array<[string, Array<number>]>} days @param {number} wall */
  const diary = (days, wall) => [`#95001=IFCWORKSCHEDULE('${g(1)}',$,'Loggbok',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`,
    ...days.flatMap(([day, ids], i) => [`#${95010 + i}=IFCTASK('${g(10 + i)}',$,'Dag',$,'LOGBOOKENTRY',$,$,'COMPLETED',$,.F.,$,#${95020 + i},.USERDEFINED.);`, `#${95020 + i}=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'${day}T00:00:00',$,1.);`,
      `#${95030 + i}=IFCRELASSIGNSTOPROCESS('${g(30 + i)}',$,$,$,(${ids.map((x) => '#' + x).join(',')}),$,#${95010 + i},$);`]),
    `#95040=IFCTASK('${g(40)}',$,'=1+1','Ring 070-123 45 67',$,$,$,'COMPLETED',$,.F.,$,#95041,.MAINTENANCE.);`, "#95041=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-02-03T00:00:00',$,1.);", `#95042=IFCRELASSIGNSTOPROCESS('${g(42)}',$,$,$,(#${wall}),$,#95040,$);`,
    `#95043=IFCDOCUMENTINFORMATION('sha256:${SUM}','Protokoll',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);`, `#95044=IFCRELASSOCIATESDOCUMENT('${g(44)}',$,$,$,(#95040),#95043);`,
    `#95045=IFCRELASSIGNSTOCONTROL('${g(45)}',$,$,$,(${days.map((_x, i) => '#' + (95010 + i)).concat('#95040').join(',')}),$,#95001);`];

  test('logbook place: the position from the site or the map, the building\'s years, use, identity and address, what is missing, and a form that writes in the standard sets', async (assert) => {
    await load(); const place = D.require('analysis/logbook-place'); const fixture = D.require('tests/fixtures/ifc'); const made = [];
    try {
      const plain = fixture.ifcText({ walls: 1 }); const house = idsOf(plain, 'IFCBUILDING')[0]; const site = idsOf(plain, 'IFCSITE')[0]; const context = idsOf(plain, 'IFCGEOMETRICREPRESENTATIONCONTEXT')[0];
      assert.ok(Math.abs(/** @type {number} */ (place.angle([59, 30, 36, 500000])) - 59.510138889) < 1e-8); assert.deepEqual([place.angle(null), place.angle([1, 2]), place.angle([-12, -30, 0])], [null, null, -12.5]);
      // By the site's own latitude and longitude, with everything the building can say.
      const one = more(plain.replace(/(#\d+=\s*IFCSITE\((?:[^,]*,){9})[^,]*,[^,]*,/, '$1(59,30,0),(17,45,0),').replace(/(#\d+=\s*IFCBUILDING\((?:[^,]*,){11})\$\)/, '$1#94001)'), ["#94001=IFCPOSTALADDRESS(.OFFICE.,'070-123 45 67',$,'Fraga Pella Provare',('Provgatan 1'),$,'Provstad',$,'123 45',$);",
        "#94002=IFCPROPERTYSINGLEVALUE('YearOfConstruction',$,IFCLABEL('1968'),$);", "#94003=IFCPROPERTYSINGLEVALUE('BuildingID',$,IFCIDENTIFIER('B-17'),$);", "#94004=IFCPROPERTYSINGLEVALUE('IsPermanentID',$,IFCBOOLEAN(.T.),$);", "#94005=IFCPROPERTYSINGLEVALUE('NumberOfStoreys',$,IFCINTEGER(3),$);",
        `#94006=IFCPROPERTYSET('${g(80)}',$,'Pset_BuildingCommon',$,(#94002,#94003,#94004,#94005));`, `#94007=IFCRELDEFINESBYPROPERTIES('${g(81)}',$,$,$,(#${house}),#94006);`]);
      const a = await take(one, 'lage.ifc'); made.push(a.id); const x = await place.read(a.id); const b = x.buildings[0];
      assert.ok(x.position && x.position.by === 'site' && Math.abs(x.position.lat - 59.5) < 1e-9 && Math.abs(x.position.lon - 17.75) < 1e-9, JSON.stringify(x.position));
      assert.deepEqual([x.buildings.length, b.built, b.ident, b.permanent, b.storeys, b.refurbished, b.address], [1, '1968', 'B-17', true, '3', '', 'Provgatan 1, 123 45 Provstad']);
      assert.ok(!/070-123|Pella/.test(JSON.stringify(x)), 'who to ask and their telephone number are never read'); assert.equal((await D.require('analysis/climate-declaration').facts(a.id)).address, 'Provgatan 1, 123 45 Provstad', 'the climate declaration has it too'); assert.deepEqual(place.missing(x), []);
      // By the map, with two buildings that say nothing.
      const two = more(plain, [`#94010=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);`, `#94011=IFCMAPCONVERSION(#${context},#94010,674000.,6580000.,0.,1.,0.,1.);`, `#94012=IFCBUILDING('${g(82)}',$,'Annexet',$,$,$,$,$,.ELEMENT.,$,$,$);`, `#94013=IFCRELAGGREGATES('${g(83)}',$,$,$,#${site},(#94012));`]);
      const c = await take(two, 'karta.ifc'); made.push(c.id); const y = await place.read(c.id);
      assert.ok(y.position && y.position.by === 'map' && Math.abs(y.position.lat - 59.3) < 0.1 && Math.abs(y.position.lon - 18.05) < 0.1, JSON.stringify(y.position)); assert.deepEqual([y.crs && y.crs.name, y.buildings.map((z) => z.name)], ['EPSG:3006', ['Testhuset', 'Annexet']]);
      assert.deepEqual(place.missing(y).map((m) => [m.code, m.n]), [['built', 2], ['ident', 2]]); assert.equal(place.tables(y)[0].rows.length, 2);
      assert.deepEqual(place.missing(Object.assign({}, y, { position: null, buildings: [] })).map((m) => m.code), ['position']);
      // What is filled in becomes steps in the standard's own sets, and only what differs.
      assert.deepEqual(place.stepsFor(x, b.guid, { built: '1968', refurbished: ' 2011 ', use: '', property: 'Provstad 1:2' }), [{ tool: 'set_properties', args: { ids: [b.guid], pset: 'Pset_BuildingCommon', properties: [{ name: 'YearOfLastRefurbishment', value: '2011' }] } }, { tool: 'set_properties', args: { ids: [x.site], pset: 'Pset_LandRegistration', properties: [{ name: 'LandID', value: 'Provstad 1:2' }] } }]);
      const why = (v) => { try { place.stepsFor(x, b.guid, v); return ''; } catch (err) { return /** @type {Error} */ (err).message; } };
      assert.deepEqual([why({ built: '68' }), why({ built: '1990', refurbished: '1980' })], [t('logbook.place.err.year', { field: t('logbook.place.built') }), t('logbook.place.err.order')]);
      const given = []; const form = D.require('ui/bearbeta/log-place').create({ datasetId: () => a.id, addAll: async (steps) => { given.push(...steps); return { added: steps.length, refused: null }; } }); document.body.append(form.el);
      try {
        await form.show(); assert.ok(form.el.textContent.includes('Provgatan 1') || JSON.stringify(/** @type {any} */ (form.el.querySelector('[data-log-place-facts]')).items).includes('Provgatan 1'));
        /** @type {any} */ (form.el.querySelector('[data-log-place-fill]')).click(); const input = /** @type {any} */ (form.el.querySelector('[data-op-field="use"]')); input.value = 'Skola'; input.dispatchEvent(new Event('input'));
        /** @type {any} */ (form.el.querySelector('[data-op-go]')).click(); await new Promise((r) => setTimeout(r, 50));
        assert.deepEqual(given, [{ tool: 'set_properties', args: { ids: [b.guid], pset: 'Pset_BuildingCommon', properties: [{ name: 'OccupancyType', value: 'Skola' }] } }]); assert.ok(!form.el.querySelector('[data-op-go]'), 'the form closes');
      } finally { form.destroy(); form.el.remove(); }
    } finally { for (const id of made) await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('logbook files: every format has the same rows and says which model it is of, Excel has GlobalIds, a formula is text, and the masked copy keeps sums but no telephone number', async (assert) => {
    await load(); const logbook = D.require('analysis/logbook'); const writer = D.require('io/exporters/logbook'); const zip = D.require('platform/storage/zip');
    const base = D.require('tests/fixtures/logbook').ifcText(); const walls = idsOf(base, 'IFCWALL(?:STANDARDCASE)?'); const text = more(base, diary([['2025-01-02', [walls[0], walls[1]]], ['2025-03-04', [walls[0]]]], walls[0]));
    const ds = await take(text, 'bok.ifc');
    try {
      const source = await writer.sourceOf(ds.id); const raw = await logbook.gather(ds.id);
      assert.equal(source.sum, await D.require('platform/digest').sha256Hex(new TextEncoder().encode(text)), 'the sum of the file as it is'); assert.ok(source.file === 'bok.ifc' && source.schema === 'IFC4' && /^[0-9A-Za-z_$]{22}$/.test(source.guid), JSON.stringify(source));
      const L = logbook.build(raw, { name: 'Bokhuset', date: '2026-12-24', points: null, source }); const brick = L.products.find((p) => p.name === 'Tegelvägg');
      assert.deepEqual([brick.entered, brick.written, brick.types.length], ['2025-01-02', true, 1], 'the first of the days'); assert.ok(L.products.some((p) => !p.written && p.entered === '2026-12-24') && L.missing.some((m) => m.code === 'entered' && m.of === L.products.length));
      const own = D.require('analysis/logbook-parts').PARTS.map((x) => [D.require(x).id, '']); assert.deepEqual(L.parts.map((p) => [p.id, p.error]), own, 'every part, and none failed'); assert.ok(own.length > 1);
      const tables = logbook.tables(L); const count = Object.fromEntries(tables.map((x) => [t('logbook.table.' + x.id), x.rows.length])); assert.deepEqual([count[t('logbook.table.events')], count[t('logbook.table.eventelements')]], [1, 1], 'the days of entry stand at the products');
      assert.ok(tables.every((x) => x.rows.every((r) => r.length === x.columns.length)), 'a cell for each column'); assert.ok(!tables.some((x) => x.columns.some((c) => c.name.includes('logbook.'))), 'every column has its words');
      // Excel
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js'); const XLSX = /** @type {any} */ (globalThis).XLSX;
      const book = XLSX.read(new Uint8Array(await (await writer.write(L, 'xlsx')).blob.arrayBuffer()), { type: 'array' }); const rows = (name) => XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1 });
      assert.deepEqual(Object.fromEntries(book.SheetNames.map((name) => [name, rows(name).length - 1])), count, 'a sheet per list');
      assert.equal(book.SheetNames[0], t('logbook.table.about')); assert.ok(rows(book.SheetNames[0]).some((r) => r[1] === source.sum));
      const parts = rows(t('logbook.table.elements')); assert.ok(parts[0][0] === 'guid' && parts.slice(1).every((r) => /^[0-9A-Za-z_$]{22}$/.test(r[0])), 'every element by its GlobalId');
      const happened = book.Sheets[t('logbook.table.events')]; const cell = Object.values(happened).find((c) => c && c.v === '=1+1'); assert.ok(cell && /** @type {any} */ (cell).t === 's' && !/** @type {any} */ (cell).f, 'text, not a formula');
      // CSV
      const csv = await writer.write(L, 'csv'); assert.equal(csv.ending, 'zip'); const files = await zip.readZip(csv.blob); const said = (name) => new TextDecoder().decode(files[name + '.csv']);
      assert.deepEqual(Object.fromEntries(Object.keys(count).map((name) => [name, said(name).trimEnd().split('\r\n').length - 1])), count); assert.ok(said(t('logbook.table.about')).includes(source.sum) && said(t('logbook.table.events')).includes("'=1+1"));
      // JSON, which the next logbook reads
      const json = await writer.write(L, 'json'); const data = JSON.parse(await json.blob.text());
      assert.deepEqual([data.format, data.source.sum, data.products.length, data.elements.length, data.materials.length, data.events.length, data.place.buildings.length], ['dataspatium-logbook/2', source.sum, L.products.length, L.elements.length, L.materials.length, 1, 1]); assert.ok(!('key' in data.elements[0]));
      // Each part stands in it with what was read, and none reads the model anew (G694).
      const { PARTS, data: partsOf } = D.require('analysis/logbook-parts'); const kept = partsOf(L.parts);
      for (const p of PARTS.map((x) => D.require(x))) { assert.ok(!(kept[p.id] && typeof kept[p.id].then === 'function'), p.id + ' is plain data'); assert.equal(JSON.stringify(data[p.id]), JSON.stringify(p.data ? kept[p.id] : L.parts.find((x) => x.id === p.id).x), p.id); }
      assert.ok(Array.isArray(data.reuse.rows), 'what can be reused is in it');
      const earlier = await logbook.readEarlier(new File([json.blob], 'l.json')); assert.equal(logbook.compare(earlier, L).rows.length, 0);
      const back = logbook.follow(logbook.build(raw, { name: 'x', date: '2027-01-01', points: null }), Object.assign({}, earlier, { products: earlier.products.map((p) => Object.assign({}, p, { entered: '2020-01-01' })) }));
      assert.deepEqual(back.products.map((p) => p.entered === (p.name === 'Tegelvägg' ? '2025-01-02' : '2020-01-01')).includes(false), false, 'the model\'s day goes before the earlier logbook\'s');
      // The documents
      const page = await (await writer.write(L, 'html')).blob.text(); assert.ok(page.includes(source.sum) && page.includes('bok.ifc') && page.indexOf(source.sum) < page.indexOf(t('logbook.section.missing')) && page.includes(t('logbook.doc.unwritten')) && page.includes(t('logbook.event.title')) && !/logbook\.[a-z]/.test(page), page.slice(0, 3000));
      const word = await zip.readZip((await writer.write(L, 'docx')).blob); assert.ok(new TextDecoder().decode(word['word/document.xml']).includes(source.sum)); assert.ok((await writer.write(L, 'pdf')).blob.size > 500);
      assert.ok(await writer.write(L, 'exe').then(() => false, () => true));
      // The copy without the model: masked, but what names things is as it was.
      const clean = await D.require('ui/share/logbook').cleaned(L, ds.id, null); const all = await (await writer.write(clean, 'json')).blob.text();
      assert.ok(JSON.stringify(data).includes('070-123 45 67') && !all.includes('070-123 45 67') && all.includes(source.sum) && all.includes('sha256:' + SUM) && all.includes('4006381333931') && all.includes(L.elements[0].guid), all.slice(0, 1500));
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 180000);

  test('logbook days: those the browser kept go to the model as steps, a no changes nothing, and they leave the browser when the model has them all', async (assert) => {
    await load(); const logbook = D.require('analysis/logbook'); const idb = D.require('platform/storage/idb'); const w = D.require('ai/write-tools'); const made = [];
    const base = D.require('tests/fixtures/logbook').ifcText(); const today = D.require('ui/i18n').formatDate();
    try {
      const ds = await take(base, 'dagar.ifc'); made.push(ds.id); const raw = await logbook.gather(ds.id); const first = logbook.build(raw, { name: 'x', date: today, points: null }); const brick = first.products.find((p) => p.name === 'Tegelvägg');
      const kept = { [brick.key]: '2024-05-06' }; await idb.setSetting('logbook.' + ds.id, kept);
      const L = logbook.build(raw, { name: 'x', date: today, points: null, seen: await logbook.seen(ds.id) }); const list = logbook.entries(L, today);
      assert.deepEqual(list.map((e) => [e.day, e.kind, e.elements.length]), [['2024-05-06', 'LOGBOOKENTRY', 2], [today, 'LOGBOOKENTRY', L.elements.length - 2]]); assert.equal(await logbook.settle(ds.id, L), false);
      /** The dialog, answered. @param {(o: any) => any} answer */
      const run = async (answer) => {
        const set = []; const ctx = { ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (/** @type {any} */ o) => { document.body.append(o.body); try { for (let i = 0; i < 400 && !o.body.querySelector('[data-logbook-missing]'); i++) await new Promise((r) => setTimeout(r, 50)); return await answer(o); } finally { o.body.remove(); } } } },
          shell: { log() {}, activate: async () => null }, store: { get: () => ({ datasets: [ds], trash: [] }), set: (x) => set.push(x) }, services: { exporter: D.require('io/export'), files: { safeName: (n, e) => `${n}.${e}`, download() {} } } };
        return { out: await D.require('ui/share/logbook').create(ctx, ds), set };
      };
      const no = await run(() => false); assert.deepEqual([no.out, no.set.length, await logbook.seen(ds.id)], [null, 0, kept], 'a no leaves all as it was');
      const yes = await run((o) => { const b = o.body.querySelector('[data-logbook-enter="2"]'); assert.ok(b, 'the button'); b.click(); return undefined; });
      const asked = yes.set.find((x) => x.openModelAi); assert.ok(asked && asked.selectedId === ds.id && asked.openModelAi.mode === 'change', JSON.stringify(yes.set)); assert.deepEqual(await logbook.seen(ds.id), kept, 'the browser\'s stay until the model has them');
      const cs = w.create(ds.id); for (const s of asked.openModelAi.steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
      assert.deepEqual(asked.openModelAi.steps.filter((s) => s.tool === 'set_task_time').map((s) => s.args.actual_finish), ['2024-05-06', today]);
      // The model with every day in it.
      const own = raw.elements.map((e) => e.id); const bricks = L.elements.filter((e) => e.key === brick.key).map((e) => e.id);
      const next = await take(more(base, diary([['2024-05-06', bricks], [today, own.filter((x) => !bricks.includes(x))]], bricks[0])), 'dagar2.ifc'); made.push(next.id); await idb.setSetting('logbook.' + next.id, kept);
      const done = logbook.build(await logbook.gather(next.id), { name: 'x', date: '2030-01-01', points: null });
      assert.deepEqual([done.products.every((p) => p.written), done.products.find((p) => p.name === 'Tegelvägg').entered, logbook.entries(done, today).length, done.missing.some((m) => m.code === 'entered')], [true, '2024-05-06', 0, false]);
      assert.equal(await logbook.settle(next.id, done), true); assert.deepEqual(await logbook.seen(next.id), {});
    } finally { for (const id of made) { await idb.deleteSetting('logbook.' + id).catch(() => null); await datasets.remove(id).catch(() => null); } }
    return 'ok';
  }, 180000);
})();
