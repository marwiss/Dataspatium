// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* German Flächennutzungspläne in XPlanGML and the XPlanArchiv with a plan's documents (P-2736). The plans are invented. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('maps.overlays');
  const E0 = 480000; const N0 = 5524000;
  const ring = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((p) => p.join(' ')).join(' ');
  const poly = (x, y, w, h) => `<gml:Polygon srsName="EPSG:25832"><gml:exterior><gml:LinearRing><gml:posList>${ring(E0 + x, N0 + y, w, h)}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`;
  const x = (name, id, inner) => `<gml:featureMember><xplan:${name} gml:id="${id}">${inner}</xplan:${name}></gml:featureMember>`;
  const v = (name, value) => `<xplan:${name}>${value}</xplan:${name}>`;
  const ref = (name, id) => `<xplan:${name} xlink:href="#${id}"/>`;
  const at = (...a) => `<xplan:position>${poly(...a)}</xplan:position>`;
  const paper = (name, url, typ) => `<xplan:externeReferenz><xplan:XP_SpezExterneReferenz>${v('referenzName', name)}${v('referenzURL', url)}${v('typ', typ)}</xplan:XP_SpezExterneReferenz></xplan:externeReferenz>`;
  const file = (version, members) => `<?xml version="1.0" encoding="UTF-8"?>
<xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/${version}" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" gml:id="auszug">${members}</xplan:XPlanAuszug>`;
  const town = (ags, name) => `<xplan:gemeinde><xplan:XP_Gemeinde>${v('ags', ags)}${v('gemeindeName', name)}</xplan:XP_Gemeinde></xplan:gemeinde>`;
  const plan = (extra = '', id = 'p') => x('FP_Plan', id, v('name', 'FNP Musterstadt') + v('nummer', 'F 1') + extra + `<xplan:raeumlicherGeltungsbereich>${poly(0, 0, 2000, 1000)}</xplan:raeumlicherGeltungsbereich>` + town('06999001', 'Musterstadt') + town('06999002', 'Probedorf')
    + v('planArt', '2000') + v('rechtsstand', '4000') + v('planbeschlussDatum', '2023-02-01') + v('wirksamkeitsDatum', '2023-05-04') + ref('bereich', 'b1'));
  const PAPERS = paper('Begründung', 'anlagen/begruendung.pdf', '1010') + paper('Karte', 'anlagen/fehlt.pdf', '1070') + paper('Netz', 'https://example.org/x.pdf', '9999');
  const PLAN6 = file('6/1', plan(PAPERS)
    + x('FP_Bereich', 'b1', v('nummer', '1') + v('name', 'Kernstadt')) + x('FP_Bereich', 'b2', v('nummer', '2') + v('name', 'Probedorf'))
    + x('FP_BebauungsFlaeche', 'w', ref('gehoertZuBereich', 'b2') + v('rechtscharakter', '3000') + ref('refTextInhalt', 't') + at(0, 0, 1000, 500) + v('flaechenschluss', 'true') + v('GFZ', '0.8') + v('GRZ', '0.4') + v('allgArtDerBaulNutzung', '1000'))
    + x('FP_BebauungsFlaeche', 's', v('gliederung1', '3') + v('rechtscharakter', '3000') + at(1000, 0, 500, 500) + v('flaechenschluss', 'true') + v('GFZmin', '0.5') + v('GFZmax', '1.2') + v('allgArtDerBaulNutzung', '4000') + v('besondereArtDerBaulNutzung', '2100') + `<xplan:sondernutzung><xplan:FP_KomplexeSondernutzung>${v('allgemein', '23000')}</xplan:FP_KomplexeSondernutzung></xplan:sondernutzung>`)
    + x('FP_Gruen', 'g', v('rechtscharakter', '3000') + at(0, 500, 500, 500) + v('flaechenschluss', 'true') + `<xplan:zweckbestimmung><xplan:FP_KomplexeZweckbestGruen>${v('allgemein', '1000')}</xplan:FP_KomplexeZweckbestGruen></xplan:zweckbestimmung><xplan:zweckbestimmung><xplan:FP_KomplexeZweckbestGruen>${v('allgemein', '2600')}</xplan:FP_KomplexeZweckbestGruen></xplan:zweckbestimmung>`)
    + x('FP_ZentralerVersorgungsbereich', 'z', v('rechtscharakter', '3000') + at(100, 100, 100, 100) + v('flaechenschluss', 'false'))
    + x('SO_Strassenverkehr', 'st', v('rechtscharakter', '3000') + at(1500, 0, 100, 1000) + v('flaechenschluss', 'true') + v('artDerFestlegung', '1200'))
    + x('SO_Denkmalschutzrecht', 'd', v('rechtscharakter', '2000') + at(300, 300, 50, 50) + v('artDerFestlegung', '1100'))
    + x('FP_Kennzeichnung', 'k', v('rechtscharakter', '7000') + at(700, 700, 50, 50) + v('zweckbestimmung', '4000'))
    + x('FP_TextAbschnitt', 't', v('schluessel', '2') + v('text', 'Ortsränder sind einzugrünen.') + v('rechtscharakter', '3000'))
    + x('XP_PTO', 'n1', v('schriftinhalt', 'W')) + x('XP_PTO', 'n2', v('schriftinhalt', 'S')) + x('XP_BegruendungAbschnitt', 'ba', v('text', 'Anlass')));
  const as = (/** @type {any} */ content, name = 'plan.gml') => new File([content], name, { type: '' });
  const readOf = async (text) => { await D.ensure(['plan', 'import', 'visualisera']); return D.require('io/importers/detaljplan').read(as(text)); };
  const rowsBy = (rows) => Object.fromEntries(rows.map((r) => [r.objektid, r]));

  test('plan-xplan-fp: a Flächennutzungsplan keeps its German words and what is only taken over stands apart (P-2736)', async (assert) => {
    const got = await readOf(PLAN6); const by = rowsBy(got.rows); const p = got.plan;
    assert.deepEqual([p.slag, p.land, p.format, p.namn, p.beteckning, p.kommun, p.kommunkod, p.status, p.typ, p.datumPlanhandelse, p.crs, p.xplan], ['oversiktsplan', 'DE', 'flaechennutzungsplan-xplan', 'FNP Musterstadt', 'F 1', 'Musterstadt, Probedorf', '06999001, 06999002', 'Wirksam', 'Gemeinsamer Flächennutzungsplan', '2023-05-04', 'EPSG:25832', '6.1']);
    assert.deepEqual(p.uppgifter, [{ label: 'Planbeschluss', value: '2023-02-01' }, { label: 'Wirksamkeit', value: '2023-05-04' }]);
    assert.deepEqual([by.w.tema, by.w.innehallstyp, by.w.namn, by.w.precisering, by.w.farg, JSON.parse(by.w.egenskaper).bereich], ['Art der baulichen Nutzung', 'Wohnbaufläche', 'W', 'GFZ höchstens 0,8; GRZ höchstens 0,4', 'Röd', 'Probedorf']);
    assert.deepEqual([by.s.innehallstyp, by.s.namn, by.s.precisering, by.s.farg], ['Sonstiges Sondergebiet', 'SO 3', 'Klinikgebiet; GFZ 0,5 bis 1,2', 'Orange']);
    assert.deepEqual([by.g.tema, by.g.innehallstyp, by.g.kompletterande], ['Grünflächen', 'Grünfläche: Parkanlage, Friedhof', '1000, 2600']);
    assert.deepEqual([by.z.innehallstyp, by.z.farg, by.st.innehallstyp, by.st.tema], ['Zentraler Versorgungsbereich', '', 'Straßenverkehrsfläche: Hauptverkehrsstraße', 'Verkehrsflächen'], 'an area over the others fills nothing');
    assert.deepEqual([by.d.tema, by.d.innehallstyp, by.d.farg, by.k.tema], ['Nachrichtliche Übernahmen', 'Denkmalschutz: Denkmalschutz Einzelanlage', '', 'Kennzeichnungen']);
    assert.deepEqual([by.t.tema, by.t.namn, by.t.precisering, by.t.geometrityp], ['Textliche Darstellungen', '2', 'Ortsränder sind einzugrünen.', 'MultiPolygon']);
    assert.equal(by.p.tema, 'Räumlicher Geltungsbereich');
    assert.deepEqual(p.olast, [{ klass: 'XP_PTO', antal: 2 }, { klass: 'XP_BegruendungAbschnitt', antal: 1 }], 'what was not read is told by its class');
    assert.deepEqual(p.handlingar.map((d) => [d.roll, d.namn, d.lank]), [['Begründung', 'Begründung', 'anlagen/begruendung.pdf'], ['Karte', 'Karte', 'anlagen/fehlt.pdf'], ['Dokument', 'Netz', 'https://example.org/x.pdf']]);
    const themes = D.require('data/plan-xplan-fp').THEMES; assert.ok(got.rows.every((r) => themes.includes(r.tema)));
    return got.rows.length + ' rows';
  });

  test('plan-xplan-fp: an older version\'s codes, a class that is not known, and the refusals (P-2736)', async (assert) => {
    const old = await readOf(file('5/4', plan() + x('FP_Bereich', 'b1', v('nummer', '0') + v('versionBauNVODatum', '1990-01-23'))
      + x('FP_BebauungsFlaeche', 'm', v('rechtscharakter', '1000') + at(0, 0, 10, 10) + v('flaechenschluss', 'true') + v('allgArtDerBaulNutzung', '2000'))
      + x('FP_Wasserwirtschaft', 'h', v('rechtscharakter', '3000') + at(0, 0, 10, 10) + v('zweckbestimmung', '1100'))
      + x('FP_Strassenverkehr', 'v', at(20, 0, 10, 10) + v('flaechenschluss', 'true') + v('zweckbestimmung', '1300'))
      + x('SO_Gewaesser', 'w', v('rechtscharakter', '1500') + at(40, 0, 10, 10) + v('flaechenschluss', 'true'))
      + x('SO_Luftverkehrsrecht', 'l', at(60, 0, 10, 10)) + x('FP_NeueKlasse', 'n', v('rechtscharakter', '1000') + at(80, 0, 10, 10))));
    const by = rowsBy(old.rows);
    assert.deepEqual([by.m.innehallstyp, by.m.namn, by.h.tema, by.h.innehallstyp, by.v.innehallstyp, by.v.farg], ['Gemischte Baufläche', 'M', 'Hinweise', 'Fläche für die Wasserwirtschaft: Überschwemmungsgebiet', 'Straßenverkehrsfläche: Ortsdurchfahrt', 'Gul']);
    assert.deepEqual([by.w.tema, by.w.farg, by.l.tema, by.n.innehallstyp, old.plan.bauNVO], ['Wasserflächen und Flächen für die Wasserwirtschaft', 'Blå', 'Ohne Angabe des Rechtscharakters', 'Neue Klasse', '1990-01-23']);
    const refused = (text) => readOf(text).then(() => '', (err) => err.message);
    assert.ok(/2 Flächennutzungspläne/.test(await refused(file('6/0', plan() + plan('', 'p2')))));
    assert.ok(/DOCTYPE/.test(await refused(PLAN6.replace('<xplan:XPlanAuszug', '<!DOCTYPE a [<!ENTITY b "c">]>\n<xplan:XPlanAuszug'))));
    assert.ok((await readOf(file('6/0', plan()))).plan.anteckning, 'a plan with nothing but its outline says so');
    // A plan in its making or repealed is not told as one that applies.
    const { notInForce } = D.require('data/plan-basis');
    assert.deepEqual(['Wirksam', 'Planbeschluss', 'Im Verfahren', 'Öffentliche Auslegung', 'Aufgehoben', 'In Kraft getreten'].map((s) => notInForce(s)), ['', 'forslag', 'forslag', 'forslag', 'upphord', '']);
    return 'ok';
  });

  test('plan-xplan-fp: the map, the legend and the checks follow the plan\'s own headings (P-2736)', async (assert) => {
    const got = await readOf(PLAN6); const op = D.require('viz/op-symbols'); const by = rowsBy(got.rows);
    const legend = op.legend(got.rows.filter((r) => r.geometri));
    assert.deepEqual(legend.map((g) => g.label), ['Art der baulichen Nutzung', 'Verkehrsflächen', 'Grünflächen', 'Sonstige Planzeichen', 'Textliche Darstellungen', 'Nachrichtliche Übernahmen', 'Kennzeichnungen', 'Räumlicher Geltungsbereich']);
    assert.deepEqual(legend[0].entries.map((e) => e.label), ['Sonstiges Sondergebiet', 'Wohnbaufläche']); assert.ok(legend.every((g) => !g.law), 'no Swedish regulation stands for a German heading');
    const [w, z, out] = [op.symbolOf(by.w), op.symbolOf(by.z), op.symbolOf(by.p)];
    assert.ok(w.fill && !z.fill && out.edgeOnly && !out.fill); assert.ok(op.rankOf(by.w) < op.rankOf(by.z) && op.rankOf(by.z) < op.rankOf(by.p));
    const uses = D.require('data/plan').areasByUse(got.rows, 'oversiktsplan', 'EPSG:25832');
    assert.deepEqual(uses.map((u) => [u.label, Math.round(u.area / 1000)]), [['Wohnbaufläche', 500], ['Sonstiges Sondergebiet', 250], ['Grünfläche: Parkanlage, Friedhof', 250], ['Straßenverkehrsfläche: Hauptverkehrsstraße', 100]]);
    return 'ok';
  });

  const zipOf = async (parts, level) => new File([await D.require('platform/storage/zip').createZip(parts, { level })], 'plan.zip');
  const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);

  test('xplan-archive: a plan and its documents become one dataset, and the rest is told and not opened (P-2736)', async (assert) => {
    await D.ensure(['plan', 'import', 'kontrollera']); const importer = D.require('io/import'); const made = [];
    try {
      for (const level of [6, 0]) {
        const zip = await zipOf({ 'xplan.gml': PLAN6, 'Anlagen/Begruendung.pdf': PDF, 'anlagen/extra.png': new Uint8Array([1]), 'start.exe': new Uint8Array([77, 90]), 'inner.zip': new Uint8Array([80, 75]) }, level);
        const seen = await importer.preview(zip, {}); assert.equal(seen.importer, 'xplanarchive'); assert.equal(seen.planFormat, 'flaechennutzungsplan-xplan');
        const sorted = await D.require('io/import-pipeline').sortFiles([zip]); assert.deepEqual(sorted.groups.map((g) => g.importer), ['xplanarchive'], 'the ZIP is one plan, not a folder of files');
        const meta = await importer.run(zip, {}, null, null); made.push(meta);
        assert.deepEqual([meta.kind, meta.name, meta.plan.slag, meta.source.format], ['plan', 'FNP Musterstadt', 'oversiktsplan', 'xplan-archive']);
        const files = await D.require('data/dataset-files').list(meta.id);
        assert.deepEqual(files.map((f) => [f.name, f.kind]), [['Anlagen/Begruendung.pdf', 'bilaga'], ['anlagen/extra.png', 'bilaga'], ['plan.zip', 'arkiv'], ['xplan.gml', 'original']]);
        const lev = meta.plan.leverans; assert.equal(lev.filer.find((f) => f.namn === 'Anlagen/Begruendung.pdf').typ, 'Begründung');
        assert.deepEqual(lev.varningar.map((w) => w.split(':')[0]).sort(), ['anlagen/fehlt.pdf', 'inner.zip', 'start.exe']);
      }
    } finally { for (const d of made) await D.require('data/datasets').remove(d.id); }
    return 'ok';
  });

  test('xplan-archive: names that lead out, too many files, false sizes and several plans are refused (P-2736)', async (assert) => {
    await D.ensure(['plan', 'import']); const xa = D.require('io/importers/xplan-archive'); const archive = D.require('io/archive');
    assert.deepEqual(['a/b.pdf', './a//b.pdf', 'a\\b.pdf', '../b.pdf', 'a/../../b.pdf', '..\\b.pdf', '/etc/b.pdf', 'C:\\b.pdf', 'C:b.pdf', '\\\\server\\b.pdf', 'a\u0000.pdf', ''].map(xa.placeOf), ['a/b.pdf', 'a/b.pdf', 'a/b.pdf', '', '', '', '', '', '', '', '', '']);
    assert.deepEqual(['b.pdf', '%2e%2e/b.pdf', 'https://x.org/b.pdf', 'file:///b.pdf', '//x/b.pdf', 'b%20c.pdf#page=2'].map((s) => xa.pointed(s, 'top/')), ['top/b.pdf', '', '', '', '', 'top/b c.pdf']);
    const refused = (zip) => xa.readArchive(zip).then(() => '', (err) => err.message);
    const odd = await xa.readArchive(await zipOf({ 'xplan.gml': PLAN6, '../ut.pdf': PDF, '/rot.pdf': PDF, 'a/x.pdf': PDF, 'a\\x.pdf': PDF }, 6), {}, { keep: true });
    assert.deepEqual([odd.kept.map((f) => f.name), odd.refused.map((r) => r.why).sort()], [['a/x.pdf'], ['path', 'path', 'twice']]);
    const before = Object.assign({}, xa.LIMITS); const five = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n + '.pdf', new Uint8Array(3000)]));
    try {
      const zip = await zipOf(Object.assign({ 'xplan.gml': PLAN6 }, five), 6);
      xa.LIMITS.entries = 5; assert.ok(/6/.test(await refused(zip))); assert.equal(await xa.sniff(zip), false);
      Object.assign(xa.LIMITS, before, { total: PLAN6.length * 2 + 7000, file: 5000 }); const some = await xa.readArchive(zip, {}, { keep: true });
      assert.ok(some.kept.length < 5 && some.kept.length + some.refused.length === 5 && some.refused.every((r) => r.why === 'total'), JSON.stringify(some.refused));
      Object.assign(xa.LIMITS, before, { plan: 100 }); assert.ok(/xplan\.gml/.test(await refused(zip)));
    } finally { Object.assign(xa.LIMITS, before); }
    // A file that says it is ten bytes and unpacks to a megabyte is stopped, and the plan is read without it.
    const bomb = new Uint8Array(await (await zipOf({ 'xplan.gml': PLAN6, 'stor.pdf': new Uint8Array(1048576) }, 6)).arrayBuffer());
    const entry = (await archive.entries(new Blob([bomb]))).find((e) => e.path === 'stor.pdf'); assert.equal(entry.size, 1048576);
    const view = new DataView(bomb.buffer); for (let i = 0; i + 4 < bomb.length; i += 1) if (view.getUint32(i, true) === 0x02014b50 && view.getUint32(i + 24, true) === 1048576) view.setUint32(i + 24, 10, true);
    const got = await xa.readArchive(new File([bomb], 'bomb.zip'), {}, { keep: true }); assert.deepEqual([got.kept.length, got.refused.map((r) => [r.fil, r.why])], [0, [['stor.pdf', 'broken']]]);
    assert.ok(/a\.gml, b\.gml/.test(await refused(await zipOf({ 'a.gml': PLAN6, 'b.gml': PLAN6 }, 6))));
    assert.ok(/XPlanGML/.test(await refused(await zipOf({ 'a.txt': 'x' }, 6)))); assert.equal(await xa.sniff(await zipOf({ 'a.gml': '<gml/>' }, 6)), false);
    assert.equal((await archive.entryHead(new Blob([bomb]), entry, 4)).length, 4);
    return 'ok';
  });

  test('plan-sheets: a world file, the names it may have and a picture\'s size (P-2758)', async (assert) => {
    await D.ensure(['plan', 'import']); const ps = D.require('data/plan-sheets');
    assert.deepEqual(ps.world('2.0\r\n0\r\n0\r\n-2.0\r\n101\r\n199\r\n'), [2, 0, 100, 0, -2, 200], 'the centre of the first pixel becomes its corner');
    assert.deepEqual(ps.world('0,5 0 0 -0,5 10 10'), [0.5, 0, 9.75, 0, -0.5, 10.25], 'decimal commas');
    assert.deepEqual(['', '1 2 3', 'a b c d e f', '1 0 0 1 0 0', '0 0 0 0 0 0'].map(ps.world), [null, null, null, null, null], 'none, or seen in a mirror');
    assert.deepEqual(ps.worldNames('karten/blatt 1.jpeg'), ['karten/blatt 1.jgw', 'karten/blatt 1.jpegw', 'karten/blatt 1.jpegw', 'karten/blatt 1.wld']);
    assert.ok(ps.worldNames('a.tif').includes('a.tfw') && ps.worldNames('a.png').includes('a.pgw') && !ps.worldNames('a').length);
    for (const type of ['image/png', 'image/jpeg']) assert.deepEqual(ps.sizeOf(await picture(37, 21, type)), [37, 21], type);
    assert.deepEqual([new Uint8Array([1, 2, 3]), new Uint8Array(0), new Uint8Array([0xff, 0xd8, 0xff, 0xc0])].map(ps.sizeOf), [null, null, null]);
    return 'ok';
  });

  /** A picture, red to the left and blue to the right, as a file's bytes. */
  async function picture(w, h, type = 'image/png') {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#f00'; g.fillRect(0, 0, w, h); g.fillStyle = '#00f'; g.fillRect(w / 2, 0, w / 2, h);
    return new Uint8Array(await (await new Promise((r) => c.toBlob(r, type))).arrayBuffer());
  }
  const scan = (url, georef = '') => `<xplan:refScan><xplan:XP_ExterneReferenz>${v('art', 'PlanMitGeoreferenz')}${v('referenzName', 'Plan')}${georef ? v('georefURL', georef) : ''}${v('referenzURL', url)}</xplan:XP_ExterneReferenz></xplan:refScan>`;
  /** A plan of its boundary alone, 2 000 by 1 000 metres, with its scans. */
  const scanned = (...scans) => file('6/1', plan() + x('FP_Bereich', 'b1', v('nummer', '1') + scans.join('')));
  const near = (assert, bounds, want, label) => assert.ok(bounds && bounds.flat().every((n, i) => Math.abs(n - want.flat()[i]) < 2e-4), label + ': ' + JSON.stringify([bounds, want]));

  test('xplan-archive: scanned plan maps with a place are drawn over the plan, and the others are told and kept (P-2758)', async (assert) => {
    await D.ensure(['plan', 'import', 'kontrollera', 'raster', 'bearbeta']); const importer = D.require('io/import'); const tiff = D.require('tests/fixtures/geotiff'); const datasets = D.require('data/datasets'); const overlays = D.require('ui/viz/map-overlays');
    const bytes = async (spec) => new Uint8Array(await tiff.file(Object.assign({ width: 100, height: 50 }, spec)).arrayBuffer());
    const place = { res: 20, east: E0, north: N0 + 1000 }; const ids = [];
    try {
      const zip = await zipOf({
        'p/xplan.gml': scanned(scan('Karten/a.tif'), scan('karten/b.tif', 'karten/lage.tfw'), scan('karten/c.png'), scan('karten/ohne.png'), scan('karten/weg.tif'), scan('karten/kaputt.tif'), scan('karten/plan.pdf'), scan('https://example.org/d.tif')),
        'p/karten/a.tif': await bytes({ geo: Object.assign({ epsg: 25832 }, place) }), 'p/karten/b.tif': await bytes({}), 'p/karten/lage.tfw': [20, 0, 0, -20, E0 + 10, N0 + 990].join('\n'),
        'p/karten/c.png': await picture(200, 100), 'p/karten/c.pgw': [10, 0, 0, -10, E0 + 5, N0 + 995].join('\n'), 'p/karten/ohne.png': await picture(20, 10),
        'p/karten/weg.tif': await bytes({ geo: { epsg: 25832, res: 20, east: E0 + 90000, north: N0 } }), 'p/karten/kaputt.tif': new Uint8Array([1, 2, 3]), 'p/karten/plan.pdf': PDF, 'p/karten/daneben.png': await picture(20, 10),
      }, 6);
      const meta = await importer.run(zip, {}, null, null); ids.push(meta.id); const rasters = await overlays.recall(meta.id); ids.push(...rasters);
      assert.equal(rasters.length, 3, JSON.stringify(meta.plan.leverans.varningar));
      const got = await Promise.all(rasters.map((id) => datasets.get(id)));
      assert.deepEqual(got.map((d) => [d.kind, d.name]), ['a.tif', 'b.tif', 'c.png'].map((n) => ['raster', 'FNP Musterstadt: ' + n]));
      // 2 000 by 1 000 metres from the plan's corner, whichever way the place was said.
      const edge = D.require('data/geo').toWgs84({ type: 'MultiPoint', coordinates: [[E0, N0], [E0 + 2000, N0], [E0 + 2000, N0 + 1000], [E0, N0 + 1000]] }, 'EPSG:25832').coordinates;
      const want = [[Math.max(...edge.map((p) => p[1])), Math.min(...edge.map((p) => p[0]))], [Math.min(...edge.map((p) => p[1])), Math.max(...edge.map((p) => p[0]))]];
      for (const d of got) near(assert, D.require('data/raster').boundsOf(d.raster.files[0]), want, d.name);
      const why = Object.fromEntries(meta.plan.leverans.varningar.map((w) => [w.slice(0, w.indexOf(': ')), w.slice(w.indexOf(': ') + 2)])); const said = (k) => D.t('plan.xplanarchive.left.sheet.' + k);
      assert.deepEqual([why['p/karten/ohne.png'], why['p/karten/weg.tif'], why['p/karten/kaputt.tif']], [said('noplace'), said('elsewhere'), said('unread')]);
      assert.ok(!Object.keys(why).some((k) => /plan\.pdf|daneben/.test(k)), 'a PDF and a picture that is no scan are documents and nothing more');
      const files = (await D.require('data/dataset-files').list(meta.id)).map((f) => f.name); assert.ok(['a.tif', 'ohne.png', 'weg.tif', 'c.pgw', 'lage.tfw'].every((n) => files.includes('p/karten/' + n)), 'every file is kept with the plan: ' + files);
      assert.equal(meta.plan.anteckning, D.t('plan.xplan.outline.sheet'));
      const bare = await importer.run(await zipOf({ 'xplan.gml': scanned(scan('ohne.png')), 'ohne.png': await picture(20, 10) }, 6), {}, null, null); ids.push(bare.id);
      assert.deepEqual([bare.plan.anteckning, await overlays.recall(bare.id)], [D.t('plan.xplan.outline'), []], 'nothing drawn, nothing said to lie there');
    } finally { for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 60000);

  test('xplan-archive: too many or too large scans are not drawn, and the rasters go when the plan cannot be made (P-2758)', async (assert) => {
    await D.ensure(['plan', 'import', 'raster', 'bearbeta']); const ps = D.require('data/plan-sheets'); const xa = D.require('io/importers/xplan-archive'); const datasets = D.require('data/datasets'); const before = Object.assign({}, ps.LIMITS); const ids = [];
    const pgw = [10, 0, 0, -10, E0 + 5, N0 + 995].join('\n'); const png = await picture(200, 100); const zip = await zipOf({ 'xplan.gml': scanned(scan('a.png'), scan('b.png')), 'a.png': png, 'a.pgw': pgw, 'b.png': png, 'b.pgw': pgw }, 6);
    const run = async () => { const m = await xa.importFile(zip); ids.push(m.id, ...await D.require('ui/viz/map-overlays').recall(m.id)); return m.plan.leverans.varningar; };
    const importer = D.require('io/importers/detaljplan'); const real = importer.createPlanDataset;
    try {
      ps.LIMITS.sheets = 1; assert.deepEqual(await run(), ['b.png: ' + D.t('plan.xplanarchive.left.sheet.many')]);
      Object.assign(ps.LIMITS, before, { pixels: 19999 }); assert.deepEqual(await run(), ['a.png', 'b.png'].map((n) => n + ': ' + D.t('plan.xplanarchive.left.sheet.large')));
      Object.assign(ps.LIMITS, before); const was = (await datasets.list()).length;
      importer.createPlanDataset = async () => { throw new Error('full'); }; await assert.throws(() => xa.importFile(zip)); assert.equal((await datasets.list()).length, was, 'no rasters are left behind');
    } finally { importer.createPlanDataset = real; Object.assign(ps.LIMITS, before); for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 60000);

  const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
  const alike = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);

  test('plan-original: the plan that was read in goes out byte for byte, its file or its archive, named as the original, on every way out (P-2774)', async (assert) => {
    await D.ensure(['plan', 'import', 'export', 'dela', 'kontrollera']); const importer = D.require('io/import'); const exporter = D.require('io/export'); const scan = D.require('data/share-scan'); const send = D.require('ui/share/cde-send');
    const datasets = D.require('data/datasets'); const made = [];
    try {
      const odd = new File([new Uint8Array([0xef, 0xbb, 0xbf]), PLAN6.replace(/\n/g, '\r\n') + '\r\n<!-- sist -->\r\n'], 'fnp.gml'); // a mark, CRLF and a comment that no writer would make again
      const zip = await zipOf({ 'xplan.gml': PLAN6, 'Anlagen/Begruendung.pdf': PDF, 'start.exe': new Uint8Array([77, 90]) }, 6);
      for (const [file, ext] of /** @type {any[]} */ ([[odd, 'gml'], [zip, 'zip']])) {
        const was = await bytesOf(file); const meta = await importer.run(file, {}, null, null); made.push(meta);
        const own = exporter.originalFormat(meta); assert.deepEqual([own.id, own.ext, own.key], ['plan-original', ext, 'export.format.plan-original.' + (ext === 'gml' ? 'gml' : 'archive')]);
        const out = await exporter.exportDataset(meta.id, 'plan-original'); assert.equal(out.filename, 'FNP Musterstadt original.' + ext); assert.ok(alike(await bytesOf(out.blob), was), ext + ': exported unchanged');
        assert.ok(out.note.includes(file.name), 'what it is told to be: ' + out.note);
        // The copy that a review makes, with a changed name in the table: the original is still the original.
        const copy = await scan.exportCopy(meta, 'plan-original', { hash: ['namn'], drop: [], mask: [], side: {}, salt: 's' }); assert.ok(alike(await bytesOf(copy.blob), was), ext + ': in a reviewed copy'); assert.equal(copy.filename, out.filename);
        const asked = []; const review = D.require('ui/share/review'); const real = review.warn; review.warn = async (ctx, ids) => { asked.push(ids); return asked.length > 1; };
        try {
          const ctx = { store: null, services: { exporter }, shell: null }; const go = () => send.fileOf(ctx, meta, { what: 'original' });
          assert.equal(await go(), null, 'the answer no sends nothing'); const sent = await go(); assert.equal(sent.name, out.filename); assert.ok(alike(await bytesOf(sent), was), ext + ': to a server'); assert.deepEqual(asked, [[meta.id], [meta.id]]);
        } finally { review.warn = real; }
        const flow = await D.require('data/flows').STEPS.export.run({ datasetId: meta.id, format: 'original' }); assert.ok(alike(await bytesOf(flow.files[0].blob), was), ext + ': as a step and the command export_dataset');
      }
    } finally { for (const d of made) await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('plan-original: the archive stays behind when its documents are cleaned or taken away, and one that is too large is told (P-2774)', async (assert) => {
    await D.ensure(['plan', 'import', 'export', 'kontrollera']); const exporter = D.require('io/export'); const scan = D.require('data/share-scan'); const xa = D.require('io/importers/xplan-archive'); const datasets = D.require('data/datasets'); const { readZip } = D.require('platform/storage/zip');
    const w = D.require('tests/fixtures/word-file'); const made = []; const before = Object.assign({}, xa.LIMITS); const base = { hash: [], drop: [], mask: [], side: {} };
    try {
      const word = await w.marked(); const zip = await zipOf({ 'xplan.gml': PLAN6, 'Anlagen/Begruendung.docx': word }, 6);
      const meta = await xa.importFile(zip); made.push(meta);
      const found = await scan.inspect(meta.id, { words: true }); assert.ok(found.parts.some((p) => p.kind === 'words'), 'the Word file is looked into');
      assert.ok(found.parts.find((p) => p.kind === 'originals').names.includes('plan.zip'), 'the archive is told among the originals');
      const clean = await scan.exportCopy(meta, 'plan-original', Object.assign({ words: 'clean' }, base)); const inside = await readZip(await bytesOf(clean.blob));
      const names = (Array.isArray(inside) ? inside.map((e) => e.name) : Object.keys(inside)).sort(); assert.deepEqual(names, ['Anlagen/Begruendung.docx', 'xplan.gml'], 'the files, cleaned, in a new archive: never the uncleaned one'); assert.ok(!alike(await bytesOf(clean.blob), await bytesOf(zip)));
      assert.ok(!/ original\./.test(clean.filename), 'and it is not called the original: ' + clean.filename);
      await assert.throws(() => scan.exportCopy(meta, 'plan-original', Object.assign({ originals: true }, base)));
      xa.LIMITS.file = 100; const large = await xa.importFile(zip); made.push(large); assert.equal(large.source.archive, false); assert.ok(large.plan.leverans.varningar.some((v) => v.startsWith('plan.zip: ')));
      assert.ok(!(await D.require('data/dataset-files').list(large.id)).some((f) => f.kind === 'arkiv')); assert.equal(exporter.formatsFor(large, {}).find((f) => f.id === 'plan-original').key, 'export.format.plan-original', 'the files in a new ZIP, as before');
    } finally { Object.assign(xa.LIMITS, before); for (const d of made) await datasets.remove(d.id); }
    return 'ok';
  }, 60000);
})();
