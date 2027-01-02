// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan as the national specification's exchange file, held against Lantmäteriet's schemas and the requirements that stop
 * a delivery (P-1099, data/plan-exchange, tests/fixtures/detaljplan-schema): a plan made here, begun and in force; a file with
 * metadata, documents, quality and two decisions that comes back unchanged; a changed shape, which no longer has the file's
 * metadata; and the fields of the plan's facts. Made-up plans only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const made = [];
  const keep = (meta) => { made.push(meta.id); return meta; };
  const rect = (e0, n0, e1, n1) => ({ type: 'Polygon', coordinates: [[[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]]] });
  const wgs = (g) => geo.toWgs84(g, 'EPSG:3006');
  const parts = () => D.ensure(['recipes', 'export', 'import', 'plan']).then(() => ({
    planNew: D.require('data/plan-new'), edit: D.require('data/plan-edit'), catalog: D.require('data/plan-catalog'), exporter: D.require('io/exporters/detaljplan'), importer: D.require('io/importers/detaljplan'), schema: D.require('tests/fixtures/detaljplan-schema'), exchange: D.require('data/plan-exchange'),
  }));
  const ID = (n) => `c0ffee00-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const B = 'f9e056a6-cda8-4b92-a15d-dc70d61dfa36'; const NOCK = 'ee5f8de3-89b0-479a-a5cb-7439d40623e8';
  const FORCE = { status: 'laga kraft', datumStatusforandring: '2026-06-20', diarienummer: 'BN 2026/14', beslutstyp: 'antagande av ny detaljplan', instans: 'kommunfullmäktige', datumAntagande: '2026-05-25', datumLagakraft: '2026-06-20', genomforandetid: '60', genomforandetidStartar: '2026-06-20',
    planbeskrivning: 'Planbeskrivning Provängen', handlingar: [{ roll: 'planbeskrivning', namn: 'Planbeskrivning Provängen', lank: 'https://example.org/planbeskrivning.pdf' }, { roll: 'plankarta', namn: 'Plankarta Provängen', lank: ID(900) }],
    kvalitet: { korrigeradeGranser: 'false', kontrolleratPlaneringsunderlag: 'true', digitaliseringsniva: 'komplett' } };

  test('plan exchange: a plan made in the app passes the schema, begun and in force, and says what is missing until then', async (assert) => {
    const x = await parts();
    const id = keep(await x.planNew.createDetailed({ name: 'Provängen', beteckning: 'DP 1', kommunkod: '1880', syfte: 'Bostäder' })).id;
    await x.edit.addProvision(id, { objekttyp: 'planomrade', geometry: wgs(rect(512000, 6571000, 512200, 6571100)) });
    // A use of two parts: a delivery has no multi-geometries.
    const both = wgs({ type: 'MultiPolygon', coordinates: [rect(512000, 6571000, 512100, 6571100).coordinates, rect(512100, 6571000, 512200, 6571100).coordinates] });
    await x.edit.addProvision(id, { objekttyp: 'anvandning', geometry: both, entry: await x.catalog.get(B), etikett: 'Fler bostäder.' });
    await x.edit.addProvision(id, { objekttyp: 'egenskap', geometry: wgs(rect(512010, 6571010, 512090, 6571090)), entry: await x.catalog.get(NOCK), values: { 'höjd': '9,5' }, etikett: 'Husen följer tallarna.' });
    let file = await x.exporter.build(id);
    assert.deepEqual([x.schema.faults(file), x.schema.stops(file)], [[], []], 'a plan begun');
    const use = file.features[1].properties.bestammelsegeometri;
    assert.deepEqual(use.map((g) => [g.geometri.typ, g.geometrimetadata.lagesbestamningsmetodIPlan.variant]), [['yta', 'digital karta'], ['yta', 'digital karta']], 'each part by itself, drawn on a map');
    // In force with nothing more said: the app says what the delivery would be stopped by.
    await x.edit.setFacts(id, { status: 'laga kraft' });
    assert.deepEqual(x.schema.stops(await x.exporter.build(id)), ['DP-0005', 'DP-0014', 'DP-0017']);
    const info = async () => (await datasets.get(id)).plan;
    assert.deepEqual(Array.from(new Set(x.exchange.missing(await info()).map((m) => m.requirement))), ['DP-0005', 'DP-0014', 'DP-0017'], 'the app\'s own list');
    await x.edit.setFacts(id, FORCE);
    file = await x.exporter.build(id);
    assert.deepEqual([x.schema.faults(file), x.schema.stops(file), x.exchange.missing(await info())], [[], [], []], 'a plan in force');
    assert.deepEqual(file.features.map((f) => f.properties.kvalitetsbeskrivning), Array(3).fill({ digitaliseringsniva: 'komplett', korrigeradeGranser: false, kontrolleratPlaneringsunderlag: true }), 'the quality on every provision too');
    // A document without a reference is no document of the delivery, and is named as missing.
    await x.edit.setFacts(id, { handlingar: [{ roll: 'plankarta', namn: 'Plankartan' }] });
    file = await x.exporter.build(id);
    assert.deepEqual([x.schema.faults(file), x.exchange.missing(await info()).map((m) => m.key)], [[], ['planbeskrivning', 'plankarta']]);
    await x.edit.undo(id);
    assert.equal((await info()).handlingar.length, 2, 'undone');
    // Traced from a scanned map: the plan's own answer.
    await x.edit.setFacts(id, { lagesbestamning: { metod: 'skannad', dag: '2026-12-01', kartskala: '1000', osakerhet: '0,4' } });
    file = await x.exporter.build(id);
    const g = file.features[2].properties.bestammelsegeometri[0];
    assert.deepEqual([g.geometri.absolutLagesosakerhetPlan, g.geometrimetadata.tidpunktForLagesbestamning, g.geometrimetadata.lagesbestamningsmetodIPlan.kartskala], [0.4, '2026-12-01T00:00:00Z', 1000]);
    assert.deepEqual([x.schema.faults(file), JSON.stringify(file).includes('osakertLage')], [[], false]);
    return 'ok';
  }, 60000);

  /** A delivery with all that the app has no field of its own for. */
  function delivery() {
    const when = '2026-02-03T10:00:00+01:00';
    const metadata = { tidpunktForLagesbestamning: when, lagesbestamningsmetodIPlan: { typ: 'vektorisering av analogt material', variant: 'skannad analog karta, skärmdigitalisering', kartskala: 1000 }, inpassningstransformation: [{ fransystem: 'egendefinierat', typAvSamband: 'tillfälligt' }] };
    const shape = (g, more, meta = metadata) => ({ geometri: Object.assign({ typ: 'yta', position: g, koordinatsystemPlan: 'EPSG:3006', dimension: 2 }, more), geometrimetadata: meta });
    const own = (n, typ) => ({ 'feature:typ': typ, objektidentitet: ID(n), objektversion: 2, versionGiltigFran: when });
    const quality = { digitaliseringsniva: 'ej komplett', beskrivningNiva: 'Illustrationerna saknas', korrigeradeGranser: true, kontrolleratPlaneringsunderlag: false };
    const paper = (namn, lank) => ({ namn, referens: [{ lank }] });
    const feature = (p) => ({ type: 'Feature', id: p.objektidentitet, geometry: null, properties: p });
    return { type: 'FeatureCollection', 'feature:mediatyp': 'application/vnd.lm.detaljplan.v4+json', features: [
      feature(Object.assign(own(1, 'detaljplan'), { kommun: 'Örebro', beteckning: 'S 12', namn: 'Stadsplan för Provbacken', syfte: 'Bostäder', status: 'laga kraft', datumStatusforandring: '1966-08-01', typ: 'stadsplan', kvalitetsbeskrivning: quality, anvandbarhet: 'medel', beskrivningAnvandbarhet: 'Gränserna är tolkade.',
        plangeometri: [shape(rect(512000, 6571000, 512200, 6571100), { absolutLagesosakerhetPlan: 0.7 })], ursprungligGeometri: [{ alternativGeometri: 'POINT(1 2)', referens: { lank: 'https://example.org/akt' } }],
        beslutsinformation: [
          { instansInomKommunen: 'kommunfullmäktige', diarienummerKommun: 'BN 1966/3', beslutstyp: 'antagande av ny detaljplan', beslutshandling: [{ innehall: ['plankarta', 'beslutsprotokoll'], dokument: Object.assign(paper('Akten', 'https://example.org/akt.pdf'), { kortnamn: 'P1', datum: { datum: '1966-08-01', handelse: 'publicerad' }, specifikReferens: ['blad 2'] }) }, { innehall: ['övrigt'], dokument: paper('Bilaga', 'https://example.org/bilaga.pdf') }],
            datumPaborjat: '1965-01-01', datumAntagande: '1966-05-01', datumLagakraft: ['1966-08-01', '1966-09-01'], genomforandetid: -1, genomforandetidStartar: '1966-08-01', arkividentitetKommun: 'A 7', foregaendePlansBeteckning: ['S 3'], planbestammelse: [ID(2)] },
          { beslutstyp: 'antagande om ändring', diarienummerKommun: 'BN 1970/8', datumAntagande: '1970-01-02', planbestammelse: [ID(3)] }],
        planbeskrivning: { planbeskrivning: { namn: 'Beskrivningen', referens: [{ namnrymd: 'https://example.org/', identitet: ID(77) }] } }, planeringsunderlag: [{ huvudomrade: 'utredningar', underlagstyp: 'grundkarta', underlag: paper('Grundkartan', 'https://example.org/grundkarta.pdf') }] })),
      feature(Object.assign(own(2, 'användningsbestämmelse'), { detaljplan: ID(1), planbestammelsekatalogreferens: B, anvandningsform: 'Kvartersmark', bestammelsekod: 'DP_KM_B2', beteckning: 'B', farg: 'Gul', kategori: 'Bostäder', bestammelseformulering: 'Bostäder', ursprungligBestammelseformulering: 'Med B betecknat område får användas endast för bostadsändamål', kvalitetsbeskrivning: Object.assign({}, quality, { korrigeradeGranser: false }), anvandbarhet: 'låg', beskrivningAnvandbarhet: 'Svårläst.',
        bestammelsegeometri: [shape(rect(512000, 6571000, 512050, 6571100), { absolutLagesosakerhetPlan: 0.7 }), shape(rect(512100, 6571000, 512150, 6571100), {}, { lagesbestamningsmetodIPlan: { typ: 'okänd', variant: 'okänd' } })] })),
      feature(Object.assign(own(3, 'egenskapsbestämmelse'), { detaljplan: ID(1), planbestammelsekatalogreferens: NOCK, anvandningsform: 'Kvartersmark', bestammelsekod: 'DP_KM_Eg_Hojd_HogstaHojd_Nockhojd', beteckning: 'h', kategori: 'Höjd på byggnadsverk', underkategori: 'Högsta höjd på byggnadsverk', bestammelseformulering: 'Högst [antal:decimaltal] hus om [yta:decimaltal] m²', kvalitetsbeskrivning: quality, planbestammelsebeskrivning: { motiv: 'Småskaligt' }, reglerarAnvandningsbestammelse: [ID(2)], sekundarEgenskapsgrans: true,
        bestammelsevarde: [{ datatyp: 'decimaltal', variabelvarde: '3', beskrivning: 'antal', vardetyp: 'max', enhet: 'antal' }, { datatyp: 'decimaltal', variabelvarde: '80', beskrivning: 'yta', vardetyp: 'exakt', enhet: 'kvadratmeter' }],
        bestammelsegeometri: [shape(rect(512010, 6571010, 512040, 6571090), {})] })),
    ] };
  }
  /** JSON with the keys in order, so that only what is said is compared. */
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

  test('plan exchange: a file with metadata, documents and two decisions comes back unchanged, and a changed shape loses only what was said of the old one', async (assert) => {
    const x = await parts();
    const source = delivery();
    assert.deepEqual([x.schema.faults(source), x.schema.stops(source)], [[], []], 'the made-up file is a right one');
    const meta = keep(await x.importer.importFile(new File([JSON.stringify(source)], 'provbacken.geojson', { type: 'application/geo+json' }), {}, 'Provbacken'));
    assert.deepEqual([meta.plan.handlingar.map((d) => d.roll), meta.plan.planbeskrivning, meta.plan.beslut, x.exchange.missing(meta.plan)], [['planbeskrivning', 'plankarta', 'övrigt'], 'Beskrivningen', 2, []]);
    let file = await x.exporter.build(meta.id);
    source.features.forEach((f, i) => { for (const k of Object.keys(f.properties)) assert.deepEqual(sorted(file.features[i].properties[k]), sorted(f.properties[k]), `${f.properties['feature:typ']}: ${k}`); });
    assert.deepEqual(sorted(file), sorted(source), 'and nothing more');
    // The use is given another shape: its own metadata goes, the plan area's stays.
    await x.edit.setGeometry(meta.id, ID(2), wgs(rect(512000, 6571000, 512060, 6571100)));
    file = await x.exporter.build(meta.id);
    const method = (i, key) => file.features[i].properties[key][0].geometrimetadata.lagesbestamningsmetodIPlan.typ;
    assert.deepEqual([method(1, 'bestammelsegeometri'), method(0, 'plangeometri'), x.schema.faults(file)], ['okänd', 'vektorisering av analogt material', []], 'not said of the new shape');
    await x.edit.undo(meta.id);
    assert.deepEqual(sorted((await x.exporter.build(meta.id)).features[1]), sorted(source.features[1]), 'undone: said again');
    // A fact changed here goes out, the rest of the decision stays.
    await x.edit.setFacts(meta.id, { diarienummer: 'BN 1966/4' });
    const decisions = (await x.exporter.build(meta.id)).features[0].properties.beslutsinformation;
    assert.deepEqual([decisions.length, decisions[0].diarienummerKommun, decisions[0].arkividentitetKommun, decisions[1].diarienummerKommun], [2, 'BN 1966/4', 'A 7', 'BN 1970/8']);
    return 'ok';
  }, 60000);

  test('plan exchange: the facts have the documents, the quality and the positions, and refuse what a delivery cannot hold', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const x = await parts();
    const id = keep(await x.planNew.createDetailed({ name: 'Fälten', syfte: 'Bostäder' })).id;
    const facts = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/plan-facts'));
    /** The dialog, filled by `fill` and saved when it lets it. */
    const open = async (fill) => facts.open({ dialog: { open: async (o) => {
      document.body.appendChild(o.body);
      const field = (key) => /** @type {any} */ (o.body.querySelector(`[data-plan-fact="${key}"]`));
      try { return await fill(field, o.actions[1].check, o.body); } finally { o.body.remove(); }
    } } }, { id, slag: 'detaljplan', info: (await datasets.get(id)).plan });
    const seen = {};
    await open((field, check, body) => {
      field('plankarta.lank').value = 'pärm 4'; field('kvalitet.korrigeradeGranser').value = 'true'; field('lage.kartskala').value = '1:1000';
      seen.refused = check(); seen.marked = Array.from(body.querySelectorAll('[data-plan-fact]')).filter((el) => /** @type {any} */ (el).error).map((el) => el.getAttribute('data-plan-fact'));
      seen.open = Array.from(body.querySelectorAll('[data-plan-facts-more]')).filter((d) => /** @type {any} */ (d).open).map((d) => d.getAttribute('data-plan-facts-more'));
      const values = { 'plankarta.namn': 'Kartan', 'plankarta.lank': 'https://example.org/karta.pdf', 'kvalitet.kontrolleratPlaneringsunderlag': 'false', 'lage.metod': 'skannad', 'lage.kartskala': '1000', typ: 'stadsplan', genomforandetid: '-1' };
      for (const [k, v] of Object.entries(values)) field(k).value = v;
      seen.taken = check(); return true;
    });
    assert.deepEqual([seen.refused, seen.marked, seen.open, seen.taken], [false, ['plankarta.namn', 'plankarta.lank', 'kvalitet.kontrolleratPlaneringsunderlag', 'lage.metod', 'lage.kartskala'], ['papers', 'quality', 'position'], true]);
    const info = (await datasets.get(id)).plan;
    assert.deepEqual([info.handlingar, info.kvalitet, info.lagesbestamning, info.typ, info.genomforandetid], [[{ roll: 'plankarta', namn: 'Kartan', lank: 'https://example.org/karta.pdf' }], { korrigeradeGranser: true, kontrolleratPlaneringsunderlag: false }, { metod: 'skannad', kartskala: 1000 }, 'stadsplan', '-1']);
    assert.equal(await open((field) => { seen.kept = [field('plankarta.namn').value, field('kvalitet.korrigeradeGranser').value, field('lage.kartskala').value]; return true; }), false, 'nothing changed, nothing written');
    assert.deepEqual(seen.kept, ['Kartan', 'true', '1000']);
    const kc = await D.ensure(['kontrollera'], () => D.require('data/kind-checks'));
    const found = (await kc.detailedPlan([], { plan: { status: 'laga kraft' } })).flatMap((s) => s.findings).find((f) => f.key === 'kindcheck.plan.facts.missing');
    assert.deepEqual([found.status, found.requirements], ['warn', ['DP-0005', 'DP-0014', 'DP-0017']], 'Kontrollera says what a plan in force lacks');
    return 'ok';
  }, 60000);

  test('plan exchange: legal force is told by a freely worded status or by its day alone, and is left open when the facts do not tell (P-1720)', async (assert) => {
    const { exchange } = await parts(); const of = (status, datumLagakraft = '') => exchange.legalForce({ status, datumLagakraft }, '2026-12-23');
    for (const s of ['laga kraft', 'Laga kraft', 'Vunnit laga kraft', 'Antagen, laga  kraft 2024-05-01', 'Lagakraftvunnen', 'Gällande detaljplan']) assert.equal(of(s), true, s);
    for (const s of ['samråd', 'Antagen', 'Överklagad', 'Upphävd, laga kraft 1990', 'Ej laga kraft', 'Har inte vunnit laga kraft', 'Avslutad', 'tillsyn']) assert.equal(of(s), false, s);
    for (const s of ['', 'Klar', 'Laga kraft väntas i vår', 'Laga kraft?', 'Samråd om gällande plan']) assert.equal(of(s), null, s || 'nothing');
    assert.deepEqual([of('', '2024-05-01'), of('Klar', '2024-05-01'), of('', '2027-05-01'), of('laga kraft', '2027-05-01'), of('Vunnit laga kraft', '2027-05-01'), of('Antagen', '2024-05-01'), of('Upphävd', '2024-05-01')], [true, true, false, true, null, null, false], 'its day');
    assert.deepEqual(['Vunnit laga kraft', 'Samråd', 'Klar', ''].map((status) => exchange.writtenStatus({ status })).concat(exchange.writtenStatus({ status: '', datumLagakraft: '2024-05-01' })), ['laga kraft', 'samråd', 'Klar', '', 'laga kraft'], 'what a delivery says');
    assert.deepEqual([exchange.missing({ status: 'Vunnit laga kraft' }).length > 5, exchange.missing({ status: 'Klar' })], [true, []]);
    const kc = await D.ensure(['kontrollera'], () => D.require('data/kind-checks')); const keys = async (status, more = {}) => (await kc.detailedPlan([], { plan: Object.assign({ status }, more) })).flatMap((s) => s.findings).map((f) => f.key).filter((k) => /facts\.missing|force\.unsure|status\.empty/.test(k));
    assert.deepEqual([await keys('Vunnit laga kraft'), await keys('Klar'), await keys('samråd')], [['kindcheck.plan.facts.missing'], ['kindcheck.plan.force.unsure'], []], 'what Kontrollera says');
    // No status at all is said too (P-1800), but not when the day tells, nor of a plan from another country.
    assert.deepEqual([await keys(''), await keys(' '), await keys('', { datumLagakraft: '2024-05-01' }), await keys('', { land: 'NO' })], [['kindcheck.plan.status.empty'], ['kindcheck.plan.status.empty'], ['kindcheck.plan.facts.missing'], []]);
  }, 60000);

  test('plan exchange: a transitional provision goes out as the property provision used today, and a document without a link is named', async (assert) => {
    const x = await parts(); const { t } = D.require('ui/i18n');
    const id = keep(await x.planNew.createDetailed({ name: 'Lagret', beteckning: 'S 4', kommunkod: '1880', syfte: 'Industri', kind: 'older', typ: 'stadsplan', datumAntagande: '1976-05-01', datumLagakraft: '1976-06-01' })).id;
    const area = wgs(rect(512000, 6571000, 512100, 6571100)); const old = 'På tomt som omfattar med w betecknat område får nybyggnad ej företas.';
    await x.edit.addProvision(id, { objekttyp: 'planomrade', geometry: area });
    await x.edit.addProvision(id, { objekttyp: 'anvandning', geometry: area, entry: await x.catalog.get(B) });
    assert.deepEqual(await x.exporter.make(id).then((r) => r.note), '', 'nothing to say');
    const handle = await datasets.ensureOpen(id);
    await handle.engine.exec('update data set objekttyp = ?, formulering = ?, beteckning = ?, katalogreferens = ? where objekttyp = ?', ['overgang', old, 'w', '481c9ae0-942f-433b-b2c0-1448761c1cc1', 'anvandning']);
    await x.edit.setFacts(id, { handlingar: [{ roll: 'plankarta', namn: 'Kartan i arkivet' }, { roll: 'planbeskrivning', namn: 'Beskrivningen', lank: 'https://example.org/b.pdf' }] });
    const { blob, note } = await x.exporter.make(id); const file = JSON.parse(await blob.text());
    assert.deepEqual(x.schema.faults(file), []);
    const p = file.features[1].properties; const today = await x.catalog.get(p.planbestammelsekatalogreferens);
    assert.deepEqual([p['feature:typ'], p.beteckning, p.bestammelsekod, x.catalog.isCurrent(today), p.ursprungligBestammelseformulering], ['egenskapsbestämmelse', 'w', 'DP_KM_Eg_Adm_Aldre', true, old]);
    assert.ok(p.bestammelsevarde.some((v) => v.variabelvarde === old.slice(0, -1)), JSON.stringify(p.bestammelsevarde));
    assert.equal(note, t('plan.dp.export.left', { n: 1, names: 'Kartan i arkivet' }) + ' ' + t('plan.dp.export.overgang', { n: 1 }));
    // An object of a type the specification has not is left out, and named (P-1085).
    await x.edit.addProvision(id, { objekttyp: 'anvandning', geometry: area, entry: await x.catalog.get(B) });
    await handle.engine.exec('update data set objekttyp = ?, beteckning = ? where objekttyp = ?', ['annan', 'Kr', 'anvandning']);
    const more = await x.exporter.make(id);
    assert.ok(more.note.endsWith(t('plan.dp.export.other', { n: 1, names: 'Kr' })), more.note);
    assert.equal(JSON.parse(await more.blob.text()).features.length, file.features.length, 'and not in the file');
    const kc = await D.ensure(['kontrollera'], () => D.require('data/kind-checks')); const found = (await kc.run(await datasets.get(id), 'plan')).flatMap((s) => s.findings);
    assert.deepEqual(['kindcheck.plan.papers.left', 'kindcheck.plan.overgang', 'kindcheck.plan.other'].map((k) => { const f = found.find((y) => y.key === k); return f && [f.status, f.params.n]; }), [['warn', 1], ['info', 1], ['warn', 1]]);
    return 'ok';
  }, 60000);

  test('plan exchange: a plan that goes to QGIS and back keeps the quality and the metadata of every object, its documents and its decisions', async (assert) => {
    const x = await parts(); const source = delivery();
    const meta = keep(await x.importer.importFile(new File([JSON.stringify(source)], 'provbacken.geojson', { type: 'application/geo+json' }), {}, 'Provbacken ut'));
    const out = await x.exporter.toGeoPackage(meta.id);
    const back = keep(await D.require('io/import').run(new File([out.bytes], 'provbacken.gpkg', { type: 'application/geopackage+sqlite3' }), { plan: true }, null, null));
    const file = await x.exporter.build(back.id); const props = (f, id) => f.features.map((y) => y.properties).find((y) => y.objektidentitet === id);
    for (const n of [1, 2, 3]) for (const key of ['kvalitetsbeskrivning', 'ursprungligGeometri']) assert.deepEqual(sorted(props(file, ID(n))[key]), sorted(props(source, ID(n))[key]), `${n} ${key}`);
    const said = (f, n, key) => props(f, ID(n))[key].map((g) => sorted([g.geometri.absolutLagesosakerhetPlan, g.geometrimetadata]));
    for (const [n, key] of [[1, 'plangeometri'], [2, 'bestammelsegeometri'], [3, 'bestammelsegeometri']]) assert.deepEqual(said(file, n, key), said(source, n, key), `${n} metadata`);
    // The documents with all that is said of them, every decision and what the plan rests on (P-1227).
    const area = (f) => sorted(f.features.map((y) => y.properties).find((y) => y.beslutsinformation));
    assert.ok(area(source).beslutsinformation.length > 1 && area(source).planeringsunderlag, 'the delivery has more decisions than one');
    for (const key of ['beslutsinformation', 'planbeskrivning', 'planeringsunderlag']) assert.deepEqual(area(file)[key], area(source)[key], key);
    // A date changed in the table of decisions counts; another program's decisions are kept too, the plan's provisions with the one in force.
    const row = (o) => Object.assign({ beslutstyp: 'antagande av ny detaljplan', datumantagande: '1966-05-02', datumlagakraft: '1966-06-01; 1966-07-01', genomforandetid: 120 }, o);
    const own = x.exchange.unpackDecisions([row({ uppgifter: '{"arkividentitetKommun":"A 7"}' }), row({ vald: 1, uppgifter: '{}', datumantagande: '1970-01-02' })]);
    assert.deepEqual([own.kept.vald, own.chosen.datumantagande, own.kept.lista[0]], [1, '1970-01-02', { arkividentitetKommun: 'A 7', beslutstyp: 'antagande av ny detaljplan', datumAntagande: '1966-05-02', datumLagakraft: ['1966-06-01', '1966-07-01'], genomforandetid: 120 }]);
    const other = x.exchange.unpackDecisions([{ beslutstyp: 'x' }, row({})]);
    assert.deepEqual([other.kept.vald, x.exchange.writeDecisions({ beslutsfakta: other.kept, datumLagakraft: '1966-06-01' }, ['a']).map((d) => d.planbestammelse)], [1, [[], ['a']]]);
    assert.equal(x.exchange.unpackDecisions([row({})]).kept, undefined, 'one decision of another program is the plan\'s facts alone');
    // What is said of a shape goes with that shape alone.
    const shape = rect(512000, 6571000, 512050, 6571100); const text = 'x'; const mine = { avtryck: x.exchange.print(text), beskrivningar: [{ absolutLagesosakerhetPlan: 1 }] };
    const packed = x.exchange.packMetadata(mine, text, shape);
    assert.deepEqual(x.exchange.unpackMetadata(packed, { type: 'MultiPolygon', coordinates: [shape.coordinates] }, 'y'), { avtryck: x.exchange.print('y'), beskrivningar: mine.beskrivningar });
    assert.equal(x.exchange.unpackMetadata(packed, rect(512000, 6571000, 512051, 6571100), 'y'), undefined, 'moved');
    assert.equal(x.exchange.packMetadata(mine, 'other', shape), null, 'changed here before it went');
    return 'ok';
  }, 60000);

  test('plan exchange: tidy', async () => { for (const id of made) { try { await datasets.remove(id); } catch (_e) { /* gone */ } } return 'ok'; });
})();
