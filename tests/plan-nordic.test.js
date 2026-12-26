// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for plans from the other Nordic countries (data/plan-nordic): the projections they come in, Plandata.dk
 * lokalplaner and kommuneplanrammer, Finland's kaavatietomalli, Iceland's stafrænt skipulag, a Norwegian
 * reguleringsplan GeoPackage, SOSI text and plan GML, fetching one plan from a service (virtual Plandata and Skipulagsstofnun services) and
 * the plan tools without Boverket's catalogue. Own test data only; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const nordic = D.require('data/plan-nordic');
  const plan = D.require('data/plan');
  const geo = D.require('data/geo');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const detaljplanImp = D.require('io/importers/detaljplan');
  const sqlite = D.require('engines/sqlite');
  const connectors = D.require('api/connectors');
  const t = D.require('ui/i18n').t;
  const BASE = 'dataspatium-asset://tests/geo';
  const served = []; const names = [];
  function serve(name, fn) {
    names.push(name);
    D.net.virtual(name, (url) => { served.push(url); return Promise.resolve().then(() => fn(new URL(url))).then((out) => ({ kind: 'text', data: typeof out === 'string' ? out : JSON.stringify(out) })); });
  }
  const sq = (x, y, w, hgt) => ({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + hgt], [x, y + hgt], [x, y]]] });
  const feat = (id, geometry, properties) => ({ type: 'Feature', id, geometry, properties });
  const first = (g) => geo.parseGeometry(g).coordinates[0][0];

  // Plandata.dk: a lokalplan with two delområder and one byggefelt in EPSG:25832 (north-west Zealand).
  const DK = () => ({ type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::25832' } }, features: [
    feat('lp.1', sq(690000, 6180000, 400, 300), { planid: 11922461, komnr: 306, kommunenavn: 'Odsherred', objektkode: 20, plantype: 20.1, plannr: '2024-05', plannavn: 'Ferieboliger ved Røgeriet', anvgen: 51, anvendelsegenerel: 'Rekreativt område', zone: 1, zonestatus: 'Byzone', status: 'V', datoforsl: 20251028, datovedt: 20260630, datoikraft: 20260716, bebygpct: 40, doklink: 'https://dokument.plandata.dk/x.pdf' }),
    feat('d.1', sq(690000, 6180000, 200, 300), { planid: 1, lokplan_id: 11922461, komnr: 306, objektkode: 30, plantype: 30.1, delnr: 'I', anvgen: 11, anvendelsegenerel: 'Boligområde', zone: 1, status: 'V', bebygpct: 30, maxetager: 2, maxbygnhjd: 8.5, anvspec1: 1110, anvspec2: 1120 }),
    feat('d.2', sq(690200, 6180000, 200, 300), { planid: 2, lokplan_id: 11922461, komnr: 306, objektkode: 30, plantype: 30.1, delnr: 'II', anvgen: 51, anvendelsegenerel: 'Rekreativt område', zone: 1, status: 'V' }),
    feat('b.1', sq(690020, 6180020, 100, 100), { planid: 3, lokplan_id: 11922461, komnr: 306, objektkode: 30, plantype: 30.4, delnr: 'I', byggefelttype: 1, status: 'V', maxbygnhjd: 8.5 }),
  ] });
  const DK_KP = () => ({ type: 'FeatureCollection', features: [
    feat('r.1', sq(12.1, 55.6, 0.01, 0.01), { planid: 2908149, komnr: 813, kommunenavn: 'Frederikshavn', objektkode: 10, plantype: 10.1, komplan_id: 2673954, plannr: 'FRE.B.01.01', plannavn: 'Jerup Kommuneplan 2015', anvgen: 11, fzone: 1, planstatus: 'V', datoikraft: 20150325, distrikt: '9' }),
    feat('r.2', sq(12.11, 55.6, 0.01, 0.01), { planid: 2908150, komnr: 813, kommunenavn: 'Frederikshavn', objektkode: 10, plantype: 10.1, komplan_id: 2673954, plannr: 'FRE.E.01.01', plannavn: 'Jerup Kommuneplan 2015', anvgen: 31, fzone: 1, planstatus: 'V', datoikraft: 20150325 }),
  ] });
  // Finland: a small asemakaava in the national plan data model (ETRS-TM35FIN), two plan objects and three regulation groups.
  const FI = () => ({
    planKey: '46877e24-6cd0-4534-a863-755417bc9002', permanentPlanIdentifier: 'AK-001847', planType: 'http://uri.suomi.fi/codelist/rytj/RY_Kaavalaji/code/31', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13',
    name: { fin: 'Asemakaava 1107', swe: 'Detaljplan 1107' }, scale: 2000, approvalDate: '2025-03-17', periodOfValidity: { begin: '2025-11-13' }, administrativeAreaIdentifiers: ['749'],
    geographicalArea: { srid: '3067', geometry: sq(376800, 6670000, 300, 200) },
    planObjects: [
      { planObjectKey: 'o1', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13', undergroundStatus: 'http://uri.suomi.fi/codelist/rytj/RY_MaanalaisuudenLaji/code/02', geometry: { srid: '3067', geometry: sq(376800, 6670000, 150, 200) }, name: { fin: 'Korttelialue 1' }, objectNumber: 1 },
      { planObjectKey: 'o2', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13', undergroundStatus: 'http://uri.suomi.fi/codelist/rytj/RY_MaanalaisuudenLaji/code/02', geometry: { srid: '3067', geometry: sq(376950, 6670000, 150, 200) }, name: { fin: 'Puisto' }, objectNumber: 2 },
    ],
    planRegulationGroups: [
      { planRegulationGroupKey: 'g1', titleOfPlanRegulation: { fin: 'Asuinkerrostalojen korttelialue' }, letterIdentifier: 'AK', colorNumber: '#8c4b2a', planRegulations: [
        { planRegulationKey: 'r1', type: 'http://uri.suomi.fi/codelist/rytj/RY_Kaavamaarayslaji/code/asuinkerrostaloalue', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13' },
        { planRegulationKey: 'r2', type: 'http://uri.suomi.fi/codelist/rytj/RY_Kaavamaarayslaji/code/sallittuKerrosala', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13', value: { dataType: 'numeric', number: 3200, unitOfMeasure: 'k-m2' } },
        { planRegulationKey: 'r3', type: 'http://uri.suomi.fi/codelist/rytj/RY_Kaavamaarayslaji/code/maanpaallinenKerroslukuArvovali', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13', value: { dataType: 'positiveNumericRange', minimumValue: 2, maximumValue: 4 } },
      ] },
      { planRegulationGroupKey: 'g2', titleOfPlanRegulation: { fin: 'Puisto' }, letterIdentifier: 'VP', planRegulations: [
        { planRegulationKey: 'r4', type: 'http://uri.suomi.fi/codelist/rytj/RY_Kaavamaarayslaji/code/puisto', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13' },
      ] },
    ],
    planRegulationGroupRelations: [{ planObjectKey: 'o1', planRegulationGroupKey: 'g1' }, { planObjectKey: 'o2', planRegulationGroupKey: 'g2' }],
    generalRegulationGroups: [{ generalRegulationGroupKey: 'y1', titleOfPlanRegulation: { fin: 'Yleismääräykset' }, planRegulations: [{ planRegulationKey: 'r5', type: 'http://uri.suomi.fi/codelist/rytj/RY_Kaavamaarayslaji/code/sanallinenMaarays', lifeCycleStatus: 'http://uri.suomi.fi/codelist/rytj/kaavaelinkaari/code/13', value: { dataType: 'text', text: 'Autopaikkoja 1 ap / 100 k-m2.' } }] }],
  });
  // Iceland: a stafrænt deiliskipulag as its five layers (WGS 84, as the service answers with outSR=4326).
  const IS_LAYERS = {
    0: [feat(1, sq(-21.95, 64.12, 0.004, 0.002), { OBJECTID: 1, audkenni: '7759', skipnr: '19585', malsMed: 'DSK', malsnr: '202408055', skipStig: 'Deiliskipulag', heiti: 'Deiliskipulag íbúðabyggðar við Ásbrún', heitiStj: 'Borgarbyggð', nrStj: '3609', skipulagsskjol: 'https://example.test/7759.pdf', gildirFra: 1168387200000, gildirTil: null })],
    1: [feat(2, sq(-21.95, 64.12, 0.004, 0.0005), { OBJECTID: 2, audkenni: '7759', skipnr: '19585', samgongurTeg: 'Vegur', lysing: 'Aðkomuvegur', skilmalar: ' ' })],
    2: [feat(3, sq(-21.95, 64.1205, 0.002, 0.0015), { OBJECTID: 3, audkenni: '7759', skipnr: '19585', staerd: 1200, nytHlutf: 0.35, landnr: '123456', heiti: 'Ásbrún 2', skilmalar: ' ' })],
    3: [feat(4, sq(-21.949, 64.1205, 0.0005, 0.0015), { OBJECTID: 4, audkenni: '7759', skipnr: '19585', kvadirTeg: 'Helgunarsvæði veitna', skilmalar: 'Ekki eru heimilar framkvæmdir.', lysing: 'Lagnir' })],
    4: [feat(5, sq(-21.9495, 64.121, 0.001, 0.0008), { OBJECTID: 5, audkenni: '7759', skipnr: '19585', byggTeg: 'Íbúðarhús', haedirOfan: 2, byggmagn: 420, ibudirFj: 2, stadfang: 'Ásbrún 2', lysing: 'Parhús' })],
  };
  const IS_ADAL = [
    feat(1, sq(-20.3, 63.95, 0.02, 0.01), { OBJECTID: 1, audkenni: '15310', skipnr: '15310', skipStig: 'Aðalskipulag', heiti: 'Aðalskipulag Rangárþings ytra 2016-2028', heitiStj: 'Rangárþing ytra', nrStj: '8614', gildirFra: 1566777600000, gildirTil: null }),
    feat(2, sq(-20.3, 63.95, 0.01, 0.01), { OBJECTID: 2, audkenni: '15310', skipnr: '15310', flokkur: 'AT', numer: 1, heiti: 'Kornþurrkunarstöð', akvaedi: 'Hús fyrir kornþurrkun.', gildirFra: 1566777600000 }),
    feat(3, sq(-20.29, 63.95, 0.01, 0.01), { OBJECTID: 3, audkenni: '15310', skipnr: '15310', flokkur: 'ÍB', numer: 2, heiti: 'Hella', akvaedi: 'Íbúðarbyggð.', ibudirFj: 40, gildirFra: 1566777600000 }),
  ];
  const planRows = (r) => r.rows;

  test('plan-nordic: UTM, TM35FIN, GK and ISN93 coordinates become WGS 84', (assert) => {
    assert.deepEqual(geo.tmToWgs84(500000, 0, geo.TM_ZONES[25832]).map((v) => Math.round(v * 1e6) / 1e6), [9, 0], 'UTM 32 false origin');
    const isn = geo.lccToWgs84(500000, 500000, geo.ISN93);
    assert.ok(Math.abs(isn[0] + 19) < 1e-6 && Math.abs(isn[1] - 65) < 1e-6, 'ISN93 origin: ' + isn);
    const rvk = geo.toWgs84({ type: 'Point', coordinates: [357000, 408000] }, 'EPSG:3057').coordinates;
    assert.ok(rvk[0] > -22.4 && rvk[0] < -21.5 && rvk[1] > 64.0 && rvk[1] < 64.3, 'Reykjavík: ' + rvk);
    const hel = geo.toWgs84({ type: 'Point', coordinates: [376895, 6670011] }, 'urn:ogc:def:crs:EPSG::3067').coordinates;
    assert.ok(hel[0] > 24.6 && hel[0] < 25.1 && hel[1] > 60.1 && hel[1] < 60.3, 'Helsinki TM35FIN: ' + hel);
    const gk = geo.toWgs84({ type: 'Point', coordinates: [25500000, 6673000] }, 'EPSG:3879').coordinates;
    assert.ok(Math.abs(gk[0] - 25) < 1e-6 && gk[1] > 60.1 && gk[1] < 60.3, 'GK25 central meridian: ' + gk);
    const cph = geo.toWgs84({ type: 'Point', coordinates: [724000, 6176000] }, 'EPSG:25832').coordinates;
    assert.ok(cph[0] > 12.3 && cph[0] < 12.8 && cph[1] > 55.5 && cph[1] < 55.8, 'Copenhagen UTM 32: ' + cph);
    assert.ok(geo.knownCrs('EPSG:25833') && geo.knownCrs(3057) && !geo.knownCrs('EPSG:2154'));
    assert.equal(geo.epsgOf('urn:ogc:def:crs:EPSG::25832'), 25832);
    return 'ok';
  });

  test('plan-nordic: Plandata.dk lokalplaner and kommuneplanrammer become plan rows with Danish colours', async (assert) => {
    assert.equal(plan.detect(DK()), 'plandata'); assert.equal(plan.detect(DK_KP()), 'plandata-kommuneplan');
    assert.equal(nordic.detectTable(['planid', 'komnr', 'anvgen', 'geometri']), 'plandata');
    const r = await nordic.read('plandata', DK(), {});
    assert.equal(r.plan.land, 'DK'); assert.equal(r.plan.beteckning, '2024-05'); assert.equal(r.plan.kommun, 'Odsherred'); assert.equal(r.plan.status, 'Vedtaget'); assert.equal(r.plan.datumLagakraft, '2026-07-16');
    assert.deepEqual(r.rows.map((x) => x.objekttyp), ['planomrade', 'anvandning', 'anvandning', 'egenskap']);
    const bolig = r.rows[1];
    assert.equal(bolig.beteckning, 'I'); assert.equal(bolig.farg, 'Gul'); assert.equal(bolig.kod, '11'); assert.ok(/Boligområde/.test(bolig.formulering) && /2 etager/.test(bolig.formulering), bolig.formulering);
    assert.equal(bolig.kategori, '1110, 1120'); assert.equal(bolig.varde, '30'); assert.equal(bolig.enhet, '%');
    assert.equal(r.rows[2].farg, 'Grön'); assert.equal(r.rows[3].formulering, 'Byggefelt med begrænsende byggeret');
    const c = first(r.rows[0].geometri);
    assert.ok(c[0] > 11.5 && c[0] < 12.5 && c[1] > 55.5 && c[1] < 56, 'EPSG:25832 → WGS 84: ' + c);
    assert.equal(plan.fillOf(bolig), '#ffffa5', 'fillOf uses the colour name');
    const legend = plan.legend(r.rows);
    assert.deepEqual(legend.map((e) => e.beteckning), ['I', 'II']);
    const areas = plan.areasByUse(r.rows, 'detaljplan');
    assert.equal(areas.length, 2); assert.ok(Math.abs(areas[0].area - 60000) < 1500, 'about 6 ha: ' + areas[0].area);
    // A lokalplan without delområder: the plan polygon is also the use area.
    const alone = await nordic.read('plandata', { type: 'FeatureCollection', features: [DK().features[0]] }, {});
    assert.deepEqual(alone.rows.map((x) => x.objekttyp), ['planomrade', 'anvandning']); assert.equal(alone.rows[1].farg, 'Grön');
    const kp = await nordic.read('plandata-kommuneplan', DK_KP(), {});
    assert.equal(kp.plan.slag, 'oversiktsplan'); assert.equal(kp.plan.land, 'DK'); assert.equal(kp.plan.format, 'plandata-kommuneplan');
    assert.deepEqual(kp.rows.map((x) => [x.tema, x.innehallstyp, x.farg]), [['markochvattenanvandning', 'Boligområde', 'Gul'], ['markochvattenanvandning', 'Erhvervsområde', 'Lila']]);
    assert.equal(plan.opFillOf(kp.rows[1]), D.require('data/plan-catalog').COLORS.lila);
    assert.deepEqual(plan.OP_COLUMNS.map((x) => x.name).slice(-3), ['farg', 'ordning', 'geometri']);
    return `${r.rows.length} + ${kp.rows.length} rader`;
  });

  test('plan-nordic: a kaavatietomalli plan gets uses with the map letters and Finnish colours; the file imports as a plan', async (assert) => {
    assert.equal(plan.detect(FI()), 'kaavatietomalli');
    const codes = await nordic.loadKaavamaarayslaji();
    assert.ok(codes.size >= 260 && codes.get('asuinkerrostaloalue').kort === 'AK' && /Omr/.test(codes.get('asuinkerrostaloalue').sv), 'code list: ' + codes.size);
    const r = nordic.fromKaavatietomalli(FI(), { lang: 'sv', codes });
    // The German names are the app's own (P-2907): every code has one, the code and the map letter stay, and the plan's own words are never translated.
    assert.deepEqual(Array.from(codes.values()).filter((x) => !x.de || x.de === x.fi && !['Park', 'Sauna'].includes(x.de)).map((x) => x.kod), []);
    const german = nordic.fromKaavatietomalli(FI(), { lang: 'de', codes }); assert.deepEqual([german.rows[1].beteckning, german.rows[1].kod, german.rows[1].formulering, german.plan.namn], ['AK', 'asuinkerrostaloalue', 'Gebiet für mehrgeschossige Wohnhäuser', nordic.fromKaavatietomalli(FI(), { lang: 'fi', codes }).plan.namn]);
    assert.equal(r.plan.land, 'FI'); assert.equal(r.plan.beteckning, 'AK-001847'); assert.equal(r.plan.namn, 'Detaljplan 1107'); assert.equal(r.plan.typ, 'Asemakaava'); assert.equal(r.plan.skala, '1:2000');
    const types = r.rows.map((x) => x.objekttyp);
    assert.deepEqual(types, ['planomrade', 'anvandning', 'egenskap', 'egenskap', 'anvandning', 'administrativ'], types.join(','));
    const ak = r.rows[1];
    assert.equal(ak.beteckning, 'AK'); assert.equal(ak.kod, 'asuinkerrostaloalue'); assert.equal(ak.farg, 'Brun'); assert.ok(/flervåningshus|Kvartersområde/i.test(ak.formulering), ak.formulering);
    assert.equal(r.rows[2].varde, '3200'); assert.equal(r.rows[2].enhet, 'k-m2'); assert.equal(r.rows[3].varde, '2–4');
    assert.equal(r.rows[4].beteckning, 'VP'); assert.equal(r.rows[4].farg, 'Grön');
    assert.equal(r.rows[5].formulering, 'Autopaikkoja 1 ap / 100 k-m2.'); assert.equal(r.rows[5].geometri, null);
    const c = first(ak.geometri);
    assert.ok(c[0] > 24.5 && c[0] < 25.2 && c[1] > 60.1 && c[1] < 60.3, 'TM35FIN → WGS 84: ' + c);
    const file = new File([JSON.stringify(FI())], 'ak-1107.json', { type: 'application/json' });
    let meta = null;
    try {
      const p = await importer.preview(file, {});
      assert.equal(p.importer, 'detaljplan', 'sniffed'); assert.equal(p.planFormat, 'kaavatietomalli'); assert.equal(p.plan.land, 'FI');
      meta = await importer.run(file, {}, null, null);
      assert.equal(meta.kind, 'plan'); assert.equal(meta.rowCount, 6); assert.ok(meta.plan && meta.plan.land === 'FI' && meta.plan.format === 'kaavatietomalli', JSON.stringify(meta.plan));
      return 'ok';
    } finally { if (meta) await datasets.remove(meta.id).catch(() => {}); }
  });

  test('plan-nordic: stafrænt deiliskipulag and aðalskipulag become plans; one plan is fetched whole from a virtual Skipulagsstofnun service', async (assert) => {
    const all = Object.values(IS_LAYERS).flat();
    assert.equal(plan.detect({ type: 'FeatureCollection', features: all }), 'skipulag');
    assert.equal(plan.detect({ type: 'FeatureCollection', features: IS_ADAL }), 'skipulag-adal');
    const r = nordic.fromSkipulag(all, {});
    assert.equal(r.plan.land, 'IS'); assert.equal(r.plan.beteckning, '19585'); assert.equal(r.plan.kommun, 'Borgarbyggð'); assert.equal(r.plan.status, 'Í gildi'); assert.equal(r.plan.datumLagakraft, '2007-01-10'); assert.equal(r.plan.malsmedferd, 'DSK');
    assert.deepEqual(r.rows.map((x) => x.objekttyp), ['planomrade', 'anvandning', 'anvandning', 'egenskap', 'administrativ']);
    const hus = r.rows.find((x) => x.kod === 'Íbúðarhús');
    assert.ok(hus && hus.farg === 'Gul' && hus.varde === '420' && hus.enhet === 'm²' && /2 hæðir/.test(hus.formulering), JSON.stringify(hus));
    const veg = r.rows.find((x) => x.kategori === 'Samgöngur'); const lod = r.rows.find((x) => x.kategori === 'Lóð');
    assert.equal(veg.farg, 'Ljusgrå'); assert.equal(veg.kod, 'Vegur'); assert.ok(/1200 m²/.test(lod.formulering) && lod.varde === '0.35', lod.formulering);
    const op = nordic.fromSkipulag(IS_ADAL, {});
    assert.equal(op.plan.slag, 'oversiktsplan'); assert.equal(op.plan.format, 'skipulag-adal'); assert.equal(op.plan.kommun, 'Rangárþing ytra');
    assert.deepEqual(op.rows.map((x) => [x.tema, x.innehallstyp, x.farg]), [['omrade', 'Skipulagsmörk', ''], ['markochvattenanvandning', 'Athafnasvæði', 'Blågrå'], ['markochvattenanvandning', 'Íbúðarbyggð', 'Gul']]);
    assert.equal(op.rows[2].namn, 'ÍB2 Hella');
    // The requests for one plan: five layers of Stafraent_deiliskipulag by skipnr, or the aðalskipulag layers with "ask:".
    const req = nordic.fetchPlanRequests('skipulag', BASE + '/arcgis/rest/services', '19585');
    assert.equal(req.stage1.length, 5); assert.ok(req.stage1[0].url.includes('/Stafraent_deiliskipulag/MapServer/0/query?') && req.stage1[0].url.includes(encodeURIComponent("skipnr='19585'")) && req.stage1[0].url.includes('outSR=4326'), req.stage1[0].url);
    assert.ok(nordic.fetchPlanRequests('skipulag', BASE + '/arcgis/rest/services', 'ask:15310').stage1[1].url.includes('/Stafraent_adalskipulag/MapServer/11/query?'));
    const ids = [];
    try {
      // Virtual providers match the exact path: one per layer of the deiliskipulag service.
      for (const i of [0, 1, 2, 3, 4]) serve(`tests/geo/arcgis/rest/services/Stafraent_deiliskipulag/MapServer/${i}/query`, (u) => ({ type: 'FeatureCollection', features: /19585/.test(u.searchParams.get('where') || '') ? IS_LAYERS[i] : [] }));
      const connector = Object.assign({}, await connectors.get('skipulagsstofnun'), { id: 'test-skipulag', baseUrl: BASE + '/arcgis/rest/services' });
      assert.equal(connector.family.plans, 'skipulag', 'the preset offers plan fetching');
      assert.equal((await connectors.get('skipulagsstofnun')).baseUrl, 'https://luk.hms.is/server/rest/services', 'the merged agency\'s server');
      const view = D.require('ui/api/geodata-view').create({ connector, runFetch() {}, log() {}, onDataset(m) { ids.push(m.id); } });
      view.start();
      assert.ok(view.el.querySelector('.dm-geo-plan'), 'the fetch-plan card is shown');
      served.length = 0;
      await view.fetchPlan('19585');
      assert.equal(served.length, 5, 'five layer requests: ' + served.length + ' ' + view.state.planMsg);
      assert.equal(ids.length, 1, 'one plan saved: ' + view.state.planMsg);
      const meta = await datasets.get(ids[0]);
      assert.equal(meta.kind, 'plan'); assert.equal(meta.rowCount, 5); assert.equal(meta.plan.land, 'IS'); assert.equal(meta.name, 'Deiliskipulag íbúðabyggðar við Ásbrún');
      await view.fetchPlan('999');
      assert.ok(view.state.planErr && view.state.planMsg === t('plan.fetch.none'), 'no objects → explained: ' + view.state.planMsg);
      return 'ok';
    } finally {
      for (const i of [0, 1, 2, 3, 4]) D.net.unvirtual(`tests/geo/arcgis/rest/services/Stafraent_deiliskipulag/MapServer/${i}/query`);
      for (const id of ids) await datasets.remove(id).catch(() => {});
    }
  }, 30000);

  test('plan-nordic: a lokalplan is fetched from a virtual Plandata WFS in two stages and saved as a plan; the Plan tab hides the catalogue tools', async (assert) => {
    const ids = [];
    try {
      serve('tests/geo/plandata-wfs', (u) => {
        const type = u.searchParams.get('typeNames') || ''; const cql = u.searchParams.get('CQL_FILTER') || '';
        const feats = DK().features.map((f) => Object.assign({}, f, { geometry: geo.toWgs84(f.geometry, 'EPSG:25832') }));
        if (/lokalplan_vedtaget/.test(type)) return { type: 'FeatureCollection', features: /planid=11922461|plannr='2024-05'/.test(cql) ? [feats[0]] : [] };
        if (/lokalplandelomraade/.test(type)) return { type: 'FeatureCollection', features: /lokplan_id=11922461/.test(cql) ? [feats[1], feats[2]] : [] };
        if (/byggefelt/.test(type)) return { type: 'FeatureCollection', features: /lokplan_id=11922461/.test(cql) ? [feats[3]] : [] };
        return { type: 'FeatureCollection', features: [] };
      });
      const preset = await connectors.get('plandata-dk');
      assert.ok(preset && preset.family.plans === 'plandata' && preset.level === 1, 'Plandata preset');
      const connector = Object.assign({}, preset, { id: 'test-plandata', baseUrl: BASE + '/plandata-wfs' });
      served.length = 0;
      const parsed = await nordic.fetchPlan('plandata', connector.baseUrl, '2024-05', (url) => D.require('api/families/databases').getJson(connector, url));
      assert.equal(served.length, 3, 'lokalplan, then delområder and byggefelter: ' + served.length);
      assert.ok(served[0].includes(encodeURIComponent("plannr='2024-05'")) && served[1].includes(encodeURIComponent('lokplan_id=11922461')), served.join(' | '));
      assert.equal(parsed.format, 'plandata'); assert.equal(parsed.rows.length, 4);
      const meta = await detaljplanImp.importParsed(parsed, null, { kind: 'api', connector: connector.id });
      ids.push(meta.id);
      assert.equal(meta.kind, 'plan'); assert.equal(meta.name, 'Ferieboliger ved Røgeriet'); assert.equal(meta.plan.land, 'DK');
      // API answers from one Plandata layer can be kept as a plan too (Spara som detaljplan): the button names the kind of plan.
      const table = { columns: ['planid', 'komnr', 'kommunenavn', 'objektkode', 'plantype', 'plannr', 'plannavn', 'anvgen', 'zone', 'status', 'geometri'], rows: [[11922461, 306, 'Odsherred', 20, 20.1, '2024-05', 'Ferieboliger', 51, 1, 'V', JSON.stringify(geo.toWgs84(sq(690000, 6180000, 400, 300), 'EPSG:25832'))]] };
      assert.ok(plan.detectTable(table.columns)); assert.equal(plan.tableFormat(table.columns), 'plandata');
      assert.deepEqual(plan.tablePlan(table.columns, table.rows), { format: 'plandata', slag: 'detaljplan', plans: 1 });
      assert.deepEqual(plan.tablePlan(['planid', 'komnr', 'komplan_id', 'anvgen', 'plannavn', 'geometri']), { format: 'plandata-kommuneplan', slag: 'oversiktsplan', plans: 1 });
      assert.deepEqual(plan.tablePlan(['skipnr', 'audkenni', 'flokkur', 'geometry']), { format: 'skipulag-adal', slag: 'oversiktsplan', plans: 1 });
      assert.equal(plan.tablePlan(['id', 'namn', 'geometri']), null, 'no plan, no button');
      // One NGP plan (its area and provisions share the plan's identity) is a plan; the areas of many plans are a map of plans.
      const ngp = ['id', 'feature:typ', 'detaljplan:objektidentitet', 'detaljplan:status', 'planbestammelse:bestammelseformulering', 'geometri'];
      const onePlan = [['a', 'detaljplan', 'p1', 'gällande', null, null], ['b', 'användningsbestämmelse', 'p1', 'gällande', 'Bostäder', null]];
      assert.deepEqual(plan.tablePlan(ngp, onePlan), { format: 'ngp', slag: 'detaljplan', plans: 1 });
      const areas = [['a', 'detaljplan', 'p1', 'gällande', null, null], ['b', 'detaljplan', 'p2', 'gällande', null, null], ['c', 'detaljplan', 'p3', 'upphävd', null, null]];
      assert.equal(plan.tablePlan(ngp, areas).plans, 3, 'three plans');
      // A lokalplan's delområder name it by lokplan_id: one plan.
      assert.equal(plan.tablePlan(['planid', 'lokplan_id', 'komnr', 'anvgen', 'geometri'], [[1, 9, 306, 51, null], [2, 9, 306, 51, null]]).plans, 1);
      const m2 = await detaljplanImp.importTable(table.columns, table.rows, 'Lokalplan via API', {});
      ids.push(m2.id);
      assert.equal(m2.rowCount, 2); assert.equal(m2.plan.format, 'plandata');
      // The Plan tab for a Danish plan: summary, provisions and areas, no catalogue check or search.
      const panel = D.require('ui/analysis/plan-panel');
      const ds = (await datasets.list()).find((d) => d.id === meta.id);
      const base = D.require('ui/base');
      const ctx = { ui: Object.assign({ h: base.h, t: base.t, i18n: base.i18n, replace: base.replace, icon: D.require('ui/icons').icon, button: D.require('ui/basic').button }, D.require('ui/overlays')), shell: { log() {} }, store: { get: () => ({ datasets: [ds], selectedId: meta.id }), subscribe() { return () => {}; } } };
      const p = panel.create(ctx, {});
      const c = p.center();
      const tabs = /** @type {any} */ (c.body[0]);
      assert.deepEqual(tabs.tabs.map((x) => x.id), ['summary', 'provisions', 'areas'], 'tools without the catalogue');
      return 'ok';
    } finally {
      D.net.unvirtual('tests/geo/plandata-wfs');
      for (const id of ids) await datasets.remove(id).catch(() => {});
    }
  }, 30000);

  test('plan-nordic: a Norwegian reguleringsplan GeoPackage imports whole with arealformål names and colours', async (assert) => {
    const wkbPolygon = (rings) => {
      const n = 9 + rings.reduce((s, r) => s + 4 + r.length * 16, 0);
      const buf = new ArrayBuffer(n); const dv = new DataView(buf); let pos = 0;
      dv.setUint8(pos++, 1); dv.setUint32(pos, 3, true); pos += 4; dv.setUint32(pos, rings.length, true); pos += 4;
      for (const r of rings) { dv.setUint32(pos, r.length, true); pos += 4; for (const c of r) { dv.setFloat64(pos, c[0], true); dv.setFloat64(pos + 8, c[1], true); pos += 16; } }
      return new Uint8Array(buf);
    };
    const gpb = (geometry, srs) => { const wkb = wkbPolygon(geometry.coordinates); const out = new Uint8Array(8 + wkb.length); out[0] = 0x47; out[1] = 0x50; out[2] = 0; out[3] = 0x01; new DataView(out.buffer).setInt32(4, srs, true); out.set(wkb, 8); return out; };
    const engine = new sqlite.SqliteEngine();
    await engine.start(); await engine.open();
    await engine.exec("create table gpkg_spatial_ref_sys (srs_name text, srs_id integer primary key, organization text, organization_coordsys_id integer, definition text); insert into gpkg_spatial_ref_sys values ('ETRS89 / UTM zone 33N', 25833, 'EPSG', 25833, ''); create table gpkg_contents (table_name text primary key, data_type text, identifier text, srs_id integer); create table gpkg_geometry_columns (table_name text, column_name text, geometry_type_name text, srs_id integer, z integer, m integer);");
    for (const [name, cols] of [['RpOmråde', 'lokalId text, planidentifikasjon text, plannavn text, plantype text, planstatus text, ikrafttredelsesdato text, kommunenummer text'], ['RpArealformålOmråde', 'lokalId text, planidentifikasjon text, arealformål integer, feltbetegnelse text, eierform text, beskrivelse text, utnyttingstall real, utnyttingstype text'], ['RpSikringSone', 'lokalId text, planidentifikasjon text, hensynskategori text, beskrivelse text']]) {
      await engine.exec(`create table "${name}" (fid integer primary key, område blob, ${cols}); insert into gpkg_contents values ('${name}', 'features', '${name}', 25833); insert into gpkg_geometry_columns values ('${name}', 'område', 'MULTIPOLYGON', 25833, 0, 0);`);
    }
    await engine.run('insert into "RpOmråde" (fid, område, lokalId, planidentifikasjon, plannavn, plantype, planstatus, ikrafttredelsesdato, kommunenummer) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', [1, gpb(sq(262000, 6650000, 300, 200), 25833), 'p1', '0301-2024-01', 'Detaljregulering Testbyen', '35', '3', '2024-06-20', '0301']);
    const uses = [[2, sq(262000, 6650000, 100, 200), 'a1', 1110, 'BBB1', 'Annen eierform', 'Boligbebyggelse', 60, 'BYA'], [3, sq(262100, 6650000, 100, 200), 'a2', 2010, 'o_SV1', 'Offentlig', 'Veg', null, null], [4, sq(262200, 6650000, 100, 200), 'a3', 3050, 'o_GP1', 'Offentlig', 'Park', null, null]];
    for (const u of uses) await engine.run('insert into "RpArealformålOmråde" (fid, område, lokalId, planidentifikasjon, arealformål, feltbetegnelse, eierform, beskrivelse, utnyttingstall, utnyttingstype) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [u[0], gpb(u[1], 25833), u[2], '0301-2024-01', u[3], u[4], u[5], u[6], u[7], u[8]]);
    await engine.run('insert into "RpSikringSone" (fid, område, lokalId, planidentifikasjon, hensynskategori, beskrivelse) values (?, ?, ?, ?, ?, ?)', [5, gpb(sq(262020, 6650020, 50, 50), 25833), 's1', '0301-2024-01', 'H190', 'Sikringsone - andre sikringssoner']);
    const bytes = await engine.export();
    engine.terminate();
    const file = new File([bytes], 'regplan-testbyen.gpkg', { type: 'application/geopackage+sqlite3' });
    let meta = null;
    try {
      assert.equal(nordic.gpkgKind(['RpOmråde', 'RpArealformålOmråde']), 'reguleringsplan'); assert.equal(nordic.gpkgKind(['Skipulag', 'Lodir', 'Byggingarreitir']), 'skipulag'); assert.equal(nordic.gpkgKind(['kommuner']), null);
      const p = await importer.preview(file, {});
      assert.equal(p.importer, 'sqlite'); assert.equal(p.planGpkg, 'reguleringsplan'); assert.ok(!p.oversiktsplan);
      meta = await importer.run(file, { plan: true }, null, null);
      assert.equal(meta.kind, 'plan'); assert.equal(meta.rowCount, 5); assert.equal(meta.name, 'Detaljregulering Testbyen');
      assert.ok(meta.plan.land === 'NO' && meta.plan.format === 'reguleringsplan-gpkg' && meta.plan.beteckning === '0301-2024-01' && meta.plan.datumLagakraft === '2024-06-20', JSON.stringify(meta.plan));
      const cols = await datasets.columns(meta.id);
      const rows = await D.require('viz/data').fetchRows(meta.id, { fields: cols.map((c) => c.name), limit: 10 });
      const by = Object.fromEntries(rows.rows.map((r) => [r.objektid, r]));
      assert.equal(by.a1.objekttyp, 'anvandning'); assert.equal(by.a1.beteckning, 'BBB1'); assert.equal(by.a1.formulering, 'Boligbebyggelse'); assert.equal(by.a1.kod, '1110'); assert.equal(by.a1.farg, 'Gul'); assert.equal(by.a1.varde, '60'); assert.equal(by.a1.vardetyp, 'BYA');
      assert.equal(by.a2.farg, 'Ljusgrå'); assert.equal(by.a3.farg, 'Grön'); assert.equal(by.a3.formulering, 'Park'); assert.equal(by.a1.kategori, 'Bebyggelse og anlegg');
      assert.equal(by.s1.objekttyp, 'administrativ'); assert.equal(by.s1.kod, 'H190');
      const c = first(by.p1.geometri);
      assert.ok(c[0] > 10.5 && c[0] < 11 && c[1] > 59.8 && c[1] < 60.1, 'UTM 33 → Oslo: ' + c);
      return 'ok';
    } finally { if (meta) await datasets.remove(meta.id).catch(() => {}); }
  }, 60000);

  test('plan: an API answer that is one plan is saved as a plan by default, the areas of many plans as a map with a note (F132 a)', async (assert) => {
    const view = D.require('ui/api/api-view');
    const ctx = { shell: { log() {}, activate() {} }, store: { get: () => ({ datasets: [] }), set() {} } };
    const ngp = ['id', 'feature:typ', 'detaljplan:objektidentitet', 'detaljplan:status', 'planbestammelse:bestammelseformulering', 'geometri'];
    const buttons = (v) => Array.from(v.el.querySelectorAll('.dm-api-save dm-button')).map((b) => [b.getAttribute('label'), b.getAttribute('variant') || '']);
    const shown = (rows) => {
      const v = view.create(ctx, { id: 'test-plan-view', name: 'Planprov', endpoints: [] });
      v.state.result = { name: 'Planprov', table: { columns: ngp, rows } };
      document.body.appendChild(v.el);
      v.start();
      return v;
    };
    const one = shown([['a', 'detaljplan', 'p1', 'gällande', null, null], ['b', 'användningsbestämmelse', 'p1', 'gällande', 'Bostäder', null]]);
    try {
      assert.deepEqual(buttons(one), [[t('plan.save.detaljplan'), 'primary'], [t('api.save.table'), '']], 'the plan first and primary, the table second');
      assert.ok(!one.el.querySelector('[data-plan-many]'), 'no note for one plan');
    } finally { one.destroy(); one.el.remove(); }
    const many = shown([['a', 'detaljplan', 'p1', 'gällande', null, null], ['b', 'detaljplan', 'p2', 'gällande', null, null]]);
    try {
      assert.deepEqual(buttons(many), [[t('api.save'), 'primary']], 'only Spara som datamängd for the areas of two plans');
      const note = many.el.querySelector('[data-plan-many]');
      assert.ok(note && note.getAttribute('data-plan-many') === '2' && note.textContent === t('plan.many.detaljplan', { n: '2' }), 'the note says how many plans');
    } finally { many.destroy(); many.el.remove(); }
    // What was saved is scrolled into view with its button, below a long table in a low window (J137).
    const frame = Object.assign(document.createElement('div'), { style: 'position:absolute; left:0; top:0; width:700px; height:260px; overflow:auto' });
    const saved = view.create(ctx, { id: 'test-plan-view', name: 'Planprov', endpoints: [] });
    saved.state.result = { name: 'Planprov', table: { columns: ['namn'], rows: Array.from({ length: 60 }, (_x, i) => ['rad ' + i]) } }; saved.state.saved = { id: 'x', text: 'Sparad' };
    frame.appendChild(saved.el); document.body.appendChild(frame);
    try {
      saved.start();
      const inView = () => { const done = saved.el.querySelector('.dm-success'); if (!done) return false; const a = done.getBoundingClientRect(); const b = frame.getBoundingClientRect(); return frame.scrollTop > 0 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1; };
      for (let i = 0; i < 100 && !inView(); i++) await new Promise((r) => setTimeout(r, 30));
      assert.ok(inView(), 'the receipt in view, scrolled ' + frame.scrollTop);
    } finally { saved.destroy(); frame.remove(); }
    return 'ok';
  });

  // ---- Norwegian plans as SOSI text and as plan GML (IB-14); own test data ----
  // A reguleringsplan in SOSI 4.5: the plan area from two curves, a housing area with a hole (a curve turned round), a road area whose
  // edge is an arc, and a safety zone. UTM 32 in centimetres; positions are northing first.
  const SOSI_PLAN = [
    '! Own test plan, not a real one',
    '.HODE',
    '..TEGNSETT UTF-8',
    '..TRANSPAR',
    '...KOORDSYS 22',
    '...ORIGO-NØ 0 0',
    '...ENHET 0.01',
    '..SOSI-VERSJON 4.5',
    '.KURVE 1:',
    '..OBJTYPE RpGrense',
    '..NØ',
    '670000000 30000000 ...KP 1',
    '670000000 30030000',
    '670020000 30030000',
    '.KURVE 2:',
    '..OBJTYPE RpGrense',
    '..NØ',
    '670020000 30030000',
    '670020000 30000000',
    '670000000 30000000',
    '.KURVE 3:',
    '..NØ',
    '670000000 30000000',
    '670000000 30015000',
    '670020000 30015000',
    '.KURVE 4:',
    '..NØ',
    '670000000 30000000',
    '670020000 30000000',
    '670020000 30015000',
    '.KURVE 5:',
    '..NØ',
    '670005000 30005000',
    '670005000 30006000',
    '670006000 30006000',
    '670006000 30005000',
    '670005000 30005000',
    '.KURVE 6:',
    '..NØ',
    '670020000 30015000',
    '670000000 30015000',
    '670000000 30030000',
    '.BUEP 7:',
    '..NØ',
    '670000000 30030000',
    '670010000 30032000',
    '670020000 30030000',
    '.KURVE 8:',
    '..NØ 670020000 30030000 670020000 30015000',
    '.FLATE 10:',
    '..OBJTYPE RpOmråde',
    '..IDENTIFIKASJON',
    '...LOKALID "p1"',
    '...NAVNEROM "https://example.test/plan"',
    '..NASJONALAREALPLANID',
    '...KOMM 4601',
    '...PLANID "4601-2025-07"',
    '..PLANNAVN "Detaljregulering Prøvetun" ! the name',
    '..PLANTYPE 35',
    '..PLANSTAT 3',
    '..IKRAFT 20250915',
    '..REF :1 :2',
    '..NØ',
    '670010000 30015000',
    '.FLATE 11:',
    '..OBJTYPE RpArealformålOmråde',
    '..IDENTIFIKASJON',
    '...LOKALID "a1"',
    '..RPAREALFORMÅL 1110',
    '..FELTNAVN "BBB1"',
    '..EIERFORM 3',
    '..UTNYTTING',
    '...UTNTYP BYA',
    '...UTNTALL 30',
    '..REF :3 :-4 (:5)',
    '..NØ',
    '670010000 30010000',
    '.FLATE 12:',
    '..OBJTYPE RpArealformålOmråde',
    '..IDENTIFIKASJON',
    '...LOKALID "a2"',
    '..RPAREALFORMÅL 2010',
    '..FELTNAVN "o_SV1"',
    '..REF :6 :7',
    ':8',
    '..NØ',
    '670010000 30020000',
    '.FLATE 13:',
    '..OBJTYPE RpSikringSone',
    '..IDENTIFIKASJON',
    '...LOKALID "s1"',
    '..RPSIKRING 190',
    '..HENSYNSONENAVN "H190_1"',
    '..REF :5',
    '..NØ',
    '670005500 30005500',
    '.SLUTT',
  ].join('\r\n');
  const NO_NS = 'http://skjema.geonorge.no/SOSI/produktspesifikasjon/Reguleringsplan/5.0';
  const ring = (x, y, w, hgt) => [[x, y], [x + w, y], [x + w, y + hgt], [x, y + hgt], [x, y]].map((p) => p.join(' ')).join(' ');
  const surface = (id, x, y, w, hgt) => `<app:område><gml:Surface gml:id="${id}-g" srsName="http://www.opengis.net/def/crs/EPSG/0/25833"><gml:patches><gml:PolygonPatch><gml:exterior><gml:LinearRing><gml:posList>${ring(x, y, w, hgt)}</gml:posList></gml:LinearRing></gml:exterior></gml:PolygonPatch></gml:patches></gml:Surface></app:område>`;
  const ident = (id) => `<app:identifikasjon><app:Identifikasjon><app:lokalId>${id}</app:lokalId><app:navnerom>https://example.test/plan</app:navnerom></app:Identifikasjon></app:identifikasjon>`;
  // The same kind of plan as plan GML 5.0: the name and id on an Arealplan of their own, which the plan area points to.
  const GML_PLAN = `<?xml version="1.0" encoding="UTF-8"?>
<gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:app="${NO_NS}" xmlns:xlink="http://www.w3.org/1999/xlink" gml:id="fc">
 <gml:featureMember><app:Arealplan gml:id="ap">${ident('ap1')}<app:nasjonalArealplanId><app:NasjonalArealplanId><app:administrativEnhet><app:AdministrativEnhetskode><app:kommunenummer>0301</app:kommunenummer></app:AdministrativEnhetskode></app:administrativEnhet><app:planidentifikasjon>0301-2026-02</app:planidentifikasjon></app:NasjonalArealplanId></app:nasjonalArealplanId><app:plantype>35</app:plantype><app:plannavn>Detaljregulering Gml-tunet</app:plannavn><app:planstatus>3</app:planstatus><app:ikrafttredelsesdato>2026-03-01</app:ikrafttredelsesdato><app:rpOmråde xlink:href="#po"/></app:Arealplan></gml:featureMember>
 <gml:featureMember><app:RpOmråde gml:id="po">${ident('p1')}${surface('po', 262000, 6650000, 300, 200)}<app:arealplan xlink:href="#ap"/></app:RpOmråde></gml:featureMember>
 <gml:featureMember><app:RpArealformålOmråde gml:id="a1">${ident('a1')}${surface('a1', 262000, 6650000, 150, 200)}<app:arealformål>1110</app:arealformål><app:feltnavn>BFS1</app:feltnavn><app:eierform>3</app:eierform><app:utnytting><app:Utnytting><app:utnyttingstype>BYA</app:utnyttingstype><app:utnyttingstall>35</app:utnyttingstall></app:Utnytting></app:utnytting><app:planområde xlink:href="#po"/></app:RpArealformålOmråde></gml:featureMember>
 <gml:featureMember><app:RpArealformålOmråde gml:id="a2">${ident('a2')}${surface('a2', 262150, 6650000, 150, 200)}<app:arealformål>3050</app:arealformål><app:feltnavn>o_GP1</app:feltnavn><app:planområde xlink:href="#po"/></app:RpArealformålOmråde></gml:featureMember>
</gml:FeatureCollection>`;

  test('plan-nordic: SOSI text reads its head, character sets, curves turned round, holes and arcs (IB-14)', async (assert) => {
    const sosi = D.require('io/sosi');
    const enc = (s) => new TextEncoder().encode(s);
    assert.ok(sosi.sniff('! a comment\n.HODE\n..TEGNSETT UTF-8\n') && !sosi.sniff('{"type": "FeatureCollection"}'));
    assert.equal(sosi.charsetOf(enc('.HODE\n..TEGNSETT ISO8859-10\n')), 'iso-8859-10'); assert.equal(sosi.charsetOf(enc('.HODE\n')), 'iso-8859-10');
    assert.equal(sosi.decode(enc('.HODE\n..TEGNSETT ND7\n..PLANNAVN "Pr|ve{ng ]s"\n')).split('\n')[2], '..PLANNAVN "Prøveæng Ås"');
    // ISO 8859-10, the standard's default: ø = F8, å = E5.
    assert.equal(sosi.decode(new Uint8Array([0x2e, 0x48, 0x4f, 0x44, 0x45, 0x0a, 0x50, 0x72, 0xf8, 0x76, 0xe5])), '.HODE\nPrøvå');
    const parsed = sosi.parse(SOSI_PLAN);
    assert.equal(sosi.crsOf(parsed), 'EPSG:25832'); assert.equal(parsed.head.enhet, 0.01);
    const feats = sosi.features(parsed);
    const by = Object.fromEntries(feats.filter((f) => f.kind === 'FLATE').map((f) => [f.props['IDENTIFIKASJON.LOKALID'], f]));
    assert.equal(by.p1.type, 'RpOmråde'); assert.equal(by.p1.props.PLANNAVN, 'Detaljregulering Prøvetun'); assert.equal(by.p1.props['NASJONALAREALPLANID.PLANID'], '4601-2025-07');
    assert.equal(by.p1.geometry.coordinates[0].length, 5, 'two curves joined into one closed ring');
    assert.deepEqual(by.a1.geometry.coordinates[0], [[300000, 6700000], [300150, 6700000], [300150, 6700200], [300000, 6700200], [300000, 6700000]], 'easting first, the second curve turned round');
    assert.equal(by.a1.geometry.coordinates.length, 2, 'the hole'); assert.equal(by.a1.props['UTNYTTING.UTNTALL'], '30');
    const eastings = by.a2.geometry.coordinates[0].map((p) => p[0]);
    assert.ok(eastings.length > 15 && Math.abs(Math.max(...eastings) - 300320) < 0.01, 'the arc bulges 20 m east: ' + Math.max(...eastings));
    return feats.length + ' features';
  });

  test('plan-nordic: a Norwegian reguleringsplan as SOSI text and as plan GML 5.0 imports as a plan with arealformål names (IB-14)', async (assert) => {
    const made = [];
    try {
      assert.ok(detaljplanImp.sniffNorwegian(SOSI_PLAN) && detaljplanImp.sniffNorwegian(GML_PLAN) && !detaljplanImp.sniffNorwegian('.HODE\n..TEGNSETT UTF-8\n.KURVE 1:\n..OBJTYPE Vegkant\n'));
      const sos = new File([SOSI_PLAN], 'regplan-provetun.sos', { type: '' });
      const p = await importer.preview(sos, {});
      assert.equal(p.importer, 'detaljplan'); assert.equal(p.planFormat, 'reguleringsplan-sosi');
      const meta = await importer.run(sos, {}, null, null); made.push(meta);
      assert.equal(meta.kind, 'plan'); assert.equal(meta.name, 'Detaljregulering Prøvetun'); assert.equal(meta.rowCount, 4);
      assert.ok(meta.plan.land === 'NO' && meta.plan.format === 'reguleringsplan-sosi' && meta.plan.beteckning === '4601-2025-07' && meta.plan.kommunkod === '4601' && meta.plan.crs === 'EPSG:25832', JSON.stringify(meta.plan));
      const cols = await datasets.columns(meta.id);
      const rows = (await D.require('viz/data').fetchRows(meta.id, { fields: cols.map((c) => c.name), limit: 10 })).rows;
      const by = Object.fromEntries(rows.map((r) => [r.objektid, r]));
      assert.equal(by.a1.formulering, 'Boligbebyggelse'); assert.equal(by.a1.beteckning, 'BBB1'); assert.equal(by.a1.farg, 'Gul'); assert.equal(by.a1.varde, '30'); assert.equal(by.a1.vardetyp, 'BYA');
      assert.equal(by.a2.kod, '2010'); assert.equal(by.a2.farg, 'Ljusgrå');
      assert.equal(by.s1.objekttyp, 'administrativ'); assert.equal(by.s1.kod, '190');
      const c = first(by.p1.geometri);
      assert.ok(c[0] > 5 && c[0] < 6 && c[1] > 60 && c[1] < 61, 'UTM 32 → west Norway: ' + c);
      const files = await D.require('data/dataset-files').list(meta.id);
      assert.ok(files.some((f) => f.name === 'regplan-provetun.sos' && f.type === 'text/vnd.sosi'), 'the SOSI file is kept as the original');

      const gml = new File([GML_PLAN], 'regplan-gml.gml', { type: 'application/gml+xml' });
      const g = await importer.run(gml, {}, null, null); made.push(g);
      assert.equal(g.kind, 'plan'); assert.equal(g.rowCount, 3); assert.equal(g.name, 'Detaljregulering Gml-tunet');
      assert.ok(g.plan.format === 'reguleringsplan-gml' && g.plan.beteckning === '0301-2026-02' && g.plan.kommunkod === '0301' && g.plan.datumLagakraft === '2026-03-01', JSON.stringify(g.plan));
      const gr = (await D.require('viz/data').fetchRows(g.id, { fields: ['objektid', 'formulering', 'farg', 'varde', 'geometri'], limit: 10 })).rows;
      const gb = Object.fromEntries(gr.map((r) => [r.objektid, r]));
      assert.equal(gb.a1.formulering, 'Boligbebyggelse'); assert.equal(gb.a1.varde, '35'); assert.equal(gb.a2.formulering, 'Park'); assert.equal(gb.a2.farg, 'Grön');
      const gc = first(gb.p1.geometri);
      assert.ok(gc[0] > 10.5 && gc[0] < 11 && gc[1] > 59.8 && gc[1] < 60.1, 'UTM 33 → Oslo: ' + gc);

      // A SOSI file that is not a plan is refused with a message, not read as something else.
      let err = null;
      try { await importer.preview(new File(['.HODE\n..TEGNSETT UTF-8\n...KOORDSYS 22\n.KURVE 1:\n..OBJTYPE Vegkant\n..NØ\n1 1\n2 2\n.SLUTT\n'], 'veg.sos'), {}); } catch (e) { err = e; }
      assert.ok(err && err.message === t('import.err.sosi'), String(err && err.message));
      return 'ok';
    } finally { for (const m of made) await datasets.remove(m.id).catch(() => {}); }
  }, 60000);

  test('plan-nordic P-1045: an area for building works in a GeoPackage says until when it holds', (assert) => {
    const at = JSON.stringify({ type: 'Point', coordinates: [262010, 6650010] });
    const { rows } = nordic.fromNorwegianTables([{ name: 'PblMidlByggAnleggOmråde', crs: 'EPSG:25833', columns: ['lokalId', 'beskrivelse', 'gyldigTilDato', 'område'], rows: [['m1', null, '2031-06-30T00:00:00', at], ['m2', 'Riggområde', '2031-06-30', at], ['m3', null, null, at]] }]);
    assert.deepEqual(rows.map((r) => [r.objekttyp, r.formulering]), [['administrativ', 'Midlertidig bygge- og anleggsområde, gyldig til 2031-06-30'], ['administrativ', 'Riggområde, gyldig til 2031-06-30'], ['administrativ', 'Midlertidig bygge- og anleggsområde']]);
    return 'ok';
  });

  test('plan-nordic: a regulated height is read as a level or as a height over a named ground, and said to be neither when the plan does not say (P-719)', async (assert) => {
    const NAME = 'høydeFraPlanbestemmelse_';
    const at = JSON.stringify({ type: 'Point', coordinates: [262010, 6650010] });
    const table = { name: 'RpRegulertHøyde', crs: 'EPSG:25833', columns: ['lokalId', NAME + 'regulertHøyde', NAME + 'typeHøyde', NAME + 'terrengreferanse', NAME + 'høydereferansesystem', 'stedfesting'],
      rows: [['h1', 102.5, 'GH', null, 'NN2000', at], ['h2', 9, 'MH', 'ferdigPlanertTerreng', null, at], ['h3', 12, 'MH', null, null, at], ['h4', 98, 'TH', null, 'NN2000', at], ['h5', 11, 'GH', 'gatenivå', 'NN2000', at], ['h6', null, 'GH', null, 'NN2000', at]] };
    const { plan, rows } = nordic.fromNorwegianTables([table]);
    const by = Object.fromEntries(rows.map((r) => [r.objektid, r]));
    assert.equal(plan.hojdsystem, 'EPSG:5941', 'the levels are in NN2000');
    assert.equal(by.h1.formulering, 'Regulert gesimshøyde kote 102,5 (NN2000)'); assert.equal(by.h1.overkant, 102.5, 'an eaves level bounds the building upwards');
    assert.equal(by.h2.formulering, 'Regulert mønehøyde 9 m over ferdig planert terreng'); assert.equal(by.h2.overkant, null, 'a height over ground is no level');
    assert.deepEqual(JSON.parse(by.h2.egenskaper), { typeHoyde: 'mønehøyde', terrengreferanse: 'ferdig planert terreng' });
    assert.ok(/ikke oppgitt/.test(by.h3.formulering) && by.h3.overkant === null, by.h3.formulering);
    assert.ok(by.h4.overkant === null && by.h4.underkategori === 'terrenghøyde', 'a terrain level bounds no building');
    assert.ok(/både/.test(by.h5.formulering) && by.h5.overkant === null, by.h5.formulering);
    assert.ok(by.h6.varde === '' && by.h6.formulering === 'RpRegulertHøyde', 'no number, no height');
    assert.ok(rows.every((r) => r.geometri), 'the place is read from stedfesting');
    // The same through a plan GML, where the height is a point with the values in a data type of their own; and the earlier
    // specification's height, a level on a line, in SOSI text.
    const point = `<gml:featureMember><app:RpRegulertHøyde gml:id="h1">${ident('h1')}<app:stedfesting><gml:Point gml:id="h1-g" srsName="http://www.opengis.net/def/crs/EPSG/0/25833"><gml:pos>262050 6650050</gml:pos></gml:Point></app:stedfesting><app:høydeFraPlanbestemmelse><app:HøydeFraPlanbestemmelse><app:regulertHøyde>8.5</app:regulertHøyde><app:typeHøyde>GH</app:typeHøyde><app:terrengreferanse>eksistrendeTerreng</app:terrengreferanse></app:HøydeFraPlanbestemmelse></app:høydeFraPlanbestemmelse></app:RpRegulertHøyde></gml:featureMember>\n</gml:FeatureCollection>`;
    const sosi = SOSI_PLAN.replace('.SLUTT', ['.KURVE 20:', '..OBJTYPE RpRegulertHøyde', '..IDENTIFIKASJON', '...LOKALID "h1"', '..REGULERTHØYDE 47.5', '..HØYDEREFERANSESYSTEM NN2000', '..NØ', '670001000 30001000', '670002000 30002000', '.SLUTT'].join('\r\n'));
    const made = [];
    try {
      for (const [file, said, system] of [[new File([GML_PLAN.replace('</gml:FeatureCollection>', point)], 'hoyde.gml'), 'Regulert gesimshøyde 8,5 m over eksisterende terreng', ''], [new File([sosi], 'hoyde.sos'), 'Regulert høyde kote 47,5 (NN2000)', 'EPSG:5941']]) {
        const meta = await importer.run(file, {}, null, null); made.push(meta);
        const got = (await D.require('viz/data').fetchRows(meta.id, { fields: ['objektid', 'formulering', 'geometri'], limit: 20 })).rows.find((r) => r.objektid === 'h1');
        assert.ok(got && got.formulering === said && got.geometri, file.name + ': ' + JSON.stringify(got));
        assert.equal(meta.plan.hojdsystem || '', system);
      }
    } finally { for (const m of made) await datasets.remove(m.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('plan-nordic: a Norwegian purpose stands under the heading of its group, not of its capitals (G812)', async (assert) => {
    const { formOf } = D.require('data/plan-geometry'); const use = (/** @type {string} */ beteckning, /** @type {string} */ kategori, anvandningsform = '') => formOf({ objekttyp: 'anvandning', beteckning, kategori, anvandningsform });
    assert.deepEqual([use('BBB1', 'Bebyggelse og anlegg', '3'), use('o_SV1', 'Samferdselsanlegg og teknisk infrastruktur'), use('o_GP', 'Grønnstruktur', '1'), use('VFS', 'Bruk og vern av sjø og vassdrag')], ['kvarter', 'allman', 'allman', 'vatten']);
    assert.deepEqual([use('GATA', ''), use('B', 'Bostäder', 'Kvartersmark'), use('W1', '')], ['allman', 'kvarter', 'vatten'], 'a Swedish plan as before');
  });

  test('plan-nordic: cleanup', async (assert) => {
    for (const n of names) D.net.unvirtual(n);
    assert.ok(true);
  });
})();
