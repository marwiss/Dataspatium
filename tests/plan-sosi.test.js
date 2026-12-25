// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a Norwegian municipality's plans (P-441): a whole reguleringsplan read from an ArcGIS service in the SOSI plan model,
 * with the service's code lists, by plan number and by name, and the ready sources. A made-up service, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['sources', 'plan'], () => D.require('data/plan-sosi'));
  const sq = (x, y, w) => ({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]]] });
  const coded = (...pairs) => ({ type: 'codedValue', codedValues: pairs.map(([code, name]) => ({ code, name })) });
  const F = (names, domains = {}) => ['OBJTYPE', 'GLOBALID', 'PLANID', 'VERTNIV'].concat(names).map((name) => ({ name, domain: domains[name] || null }));
  const layer = (id, name, fields, more = {}) => Object.assign({ id, name, type: 'Feature Layer', fields, extent: { spatialReference: { wkid: 25832, latestWkid: 25832 } } }, more);
  const LEVEL = { VERTNIV: coded([1, '1 - Under grunnen'], [2, '2 - På grunnen']) };
  const LAYERS = { layers: [
    { id: 0, name: 'Plan', type: 'Group Layer', fields: [] },
    layer(1, 'Planområde', F(['PLANNAVN', 'PLANSTAT', 'IKRAFT', 'KOMM'], Object.assign({ PLANSTAT: coded([3, '3 - Endelig vedtatt arealplan']) }, LEVEL))),
    layer(2, 'Formål', F(['RPAREALFORMAL', 'REGFORM', 'FELTNAVN', 'UTNTYP', 'UTNTALL'], LEVEL), { types: [{ id: 0, domains: { REGFORM: coded([310, '310 -  Kjørevei']), VERTNIV: { type: 'inherited' } } }, { id: 1, domains: { UTNTYP: coded([16, '16 - Bebygd areal prosent']) } }] }),
    layer(3, 'Formål eldre lov', F(['RPAREALFORMAL', 'REGFORM', 'FELTNAVN'], LEVEL)),
    layer(4, 'Hensynssone', F(['RPSIKRING', 'HENSYNSONENAVN'], { RPSIKRING: coded([140, '140 - Frisiktsone']) })),
    layer(5, 'Høyde', F(['REGULERTHOYDE', 'HOYDE_REF'])),
    layer(6, 'Formål grense', [{ name: 'OBJTYPE' }, { name: 'KOMM' }]),
    layer(7, 'PlanerUnderArbeid', F(['PLANNAVN'])),
    layer(9, 'Midlertidig område', F(['BESTEMMELSESOMRNAVN', 'GYLDIGTILDATO'])),
    { id: 8, name: 'Tekst', type: 'Annotation Layer', fields: F([]) },
  ] };
  const f = (properties, geometry) => ({ type: 'Feature', geometry, properties });
  const OBJECTS = {
    1: [f({ OBJTYPE: 'RpOmråde', GLOBALID: '{A}', PLANID: '101', VERTNIV: 2, PLANNAVN: 'Bruket', PLANSTAT: 3, IKRAFT: Date.UTC(2019, 9, 17), KOMM: '9999' }, sq(10.9, 59.2, 0.01)),
      f({ OBJTYPE: 'RpOmråde', GLOBALID: '{B}', PLANID: '102', VERTNIV: 2, PLANNAVN: 'Bruket øst', PLANSTAT: 3, KOMM: '9999' }, sq(10.95, 59.2, 0.01)),
      f({ OBJTYPE: 'RpOmråde', GLOBALID: '{C}', PLANID: '103', VERTNIV: 2, PLANNAVN: 'Åsen', PLANSTAT: 3, KOMM: '9999' }, sq(10.8, 59.2, 0.01))],
    2: [f({ OBJTYPE: 'RpArealformålOmråde', GLOBALID: '{D}', PLANID: '101', VERTNIV: 2, RPAREALFORMAL: 1110, REGFORM: null, FELTNAVN: 'B1', UTNTYP: 16, UTNTALL: 30 }, sq(10.9, 59.2, 0.005)),
      f({ OBJTYPE: 'RbFormålOmråde', GLOBALID: '{E}', PLANID: '101', VERTNIV: 1, RPAREALFORMAL: null, REGFORM: 310, FELTNAVN: ' ' }, sq(10.905, 59.2, 0.005))],
    4: [f({ OBJTYPE: 'RpSikringSone', GLOBALID: '{F}', PLANID: '101', VERTNIV: 2, RPSIKRING: 140, HENSYNSONENAVN: 'H140_1' }, sq(10.9, 59.205, 0.001))],
    5: [f({ OBJTYPE: 'RpRegulertHøyde', GLOBALID: '{G}', PLANID: '101', VERTNIV: 2, REGULERTHOYDE: 15.5, HOYDE_REF: 'NN2000' }, { type: 'LineString', coordinates: [[10.9, 59.2], [10.901, 59.2]] })],
  };
  OBJECTS[9] = [f({ OBJTYPE: 'PblMidlByggAnleggOmråde', GLOBALID: '{H}', PLANID: '101', VERTNIV: 2, BESTEMMELSESOMRNAVN: '#', GYLDIGTILDATO: Date.UTC(2059, 11, 31) }, sq(10.9, 59.206, 0.001))];
  // One layer per law may show the same objects.
  OBJECTS[3] = OBJECTS[2];
  /** The made-up service: answers a query by plan number, or by the name's part, and keeps what was asked. */
  function service() {
    const asked = [];
    const get = async (url) => {
      const u = new URL(url); asked.push(u);
      if (/\/MapServer\/layers$/.test(u.pathname)) return LAYERS;
      const id = Number(/\/(\d+)\/query$/.exec(u.pathname)[1]); const where = u.searchParams.get('where') || '';
      const number = /^PLANID='(.*)'$/.exec(where); const like = /LIKE '%(.*)%'$/.exec(where);
      const re = like ? new RegExp(like[1].replace(/_/g, '.')) : null;
      return { type: 'FeatureCollection', features: (OBJECTS[id] || []).filter((x) => (number ? x.properties.PLANID === number[1] : re && re.test(String(x.properties.PLANNAVN || '').toUpperCase()))) };
    };
    return { asked, get };
  }
  const URL0 = 'https://plan.invalid/arcgis/rest/services/Plan/MapServer';

  test('plan sosi: a whole reguleringsplan by its number, its objects sorted by their own type and named by the service\'s lists', async (assert) => {
    const sosi = await load(); const s = service();
    const { format, plan, rows } = await sosi.fetchPlan(URL0 + '/', '101', s.get);
    assert.equal(format, 'reguleringsplan-arcgis');
    assert.deepEqual([plan.land, plan.slag, plan.beteckning, plan.namn, plan.status, plan.datumLagakraft, plan.kommunkod, plan.crs, plan.hojdsystem], ['NO', 'detaljplan', '101', 'Bruket', 'Endelig vedtatt arealplan', '2019-10-17', '9999', 'EPSG:25832', 'EPSG:5941']);
    assert.deepEqual(rows.map((r) => r.objekttyp), ['planomrade', 'anvandning', 'anvandning', 'administrativ', 'egenskap', 'administrativ'], 'each object once, the plan\'s area first');
    const [, home, road, zone, height, works] = rows;
    assert.deepEqual([works.beteckning, works.formulering, works.kategori], ['', 'Midlertidig bygge- og anleggsområde, gyldig til 2059-12-31', 'PblMidlByggAnleggOmråde'], 'a temporary area says until when');
    assert.deepEqual([home.beteckning, home.formulering, home.kod, home.varde, home.vardetyp, home.farg], ['B1', 'Boligbebyggelse', '1110', '30', 'Bebygd areal prosent', 'Gul']);
    assert.deepEqual([road.formulering, road.kod, road.kategori, road.farg, road.etikett], ['Kjørevei', '310', 'Offentlige trafikkområder', 'Ljusgrå', 'Under grunnen'], 'a purpose of the act of 1985, under the ground');
    assert.deepEqual([zone.beteckning, zone.formulering, zone.kod], ['H140_1', 'Frisiktsone', '140']);
    assert.ok(/15,5 \(NN2000\)/.test(height.formulering) && height.varde === '15.5', height.formulering);
    assert.ok(rows.every((r) => JSON.parse(r.geometri).coordinates), 'every object with its geometry');
    const layers = Array.from(new Set(s.asked.slice(1).map((u) => /\/(\d+)\/query/.exec(u.pathname)[1]))).sort();
    assert.deepEqual(layers, ['1', '2', '3', '4', '5', '9'], 'no boundaries, texts or plans in progress');
    // A date no calendar holds is left out, and does not stop the plan.
    const area = OBJECTS[1][0].properties; const day = area.IKRAFT; area.IKRAFT = 9e15;
    try { assert.ok(!(await sosi.fetchPlan(URL0 + '/', '101', service().get)).plan.datumLagakraft); } finally { area.IKRAFT = day; }
    return 'ok';
  });

  test('plan sosi: by name when one plan has it, else the numbers to choose from; an unknown one and the service\'s error are said', async (assert) => {
    const sosi = await load(); const t = D.require('ui/i18n').t;
    const says = async (id, get) => { try { const r = await sosi.fetchPlan(URL0, id, get || service().get); return r.plan.beteckning; } catch (err) { return err.message; } };
    assert.equal(await says('åsen'), '103', 'a part of the name, letters outside a–z as any');
    assert.equal(await says('Bruket'), '101', 'the plan with just that name before those that have it in theirs');
    assert.equal(await says('ruket'), t('plan.fetch.sosi.many', { n: 2, plans: '101 Bruket; 102 Bruket øst' }));
    assert.equal(await says('999'), t('plan.fetch.none'));
    assert.equal(await says(' '), t('plan.fetch.none'));
    assert.equal(await says('101', async () => ({ error: { code: 500, message: 'Service not started' } })), 'Service not started');
    assert.ok(sosi.whereOf("O'Hara").number === "PLANID='O''Hara'", 'a quote is doubled');
    return 'ok';
  });

  test('plan sosi: Fredrikstad, Hvaler and Arendal are ready sources, and Södertälje and Helsingborg go through the bridge', async (assert) => {
    await load();
    const connectors = D.require('api/connectors'); const reach = D.require('api/reach');
    const list = JSON.parse(await D.assets.loadText('presets/geodata/services.json')).services;
    for (const id of ['fredrikstad-reguleringsplaner', 'hvaler-reguleringsplaner', 'arendal-reguleringsplaner']) {
      const c = await connectors.get(id); const s = list.find((x) => x.id === id);
      assert.deepEqual([c.family.kind, c.family.plans, c.country, c.auth.type, s.url, s.preset, reach.blocked(c)], ['arcgis', 'sosi', 'NO', 'none', c.baseUrl, id, null], id);
    }
    for (const id of ['sodertalje-detaljplaner', 'helsingborg-detaljplaner']) assert.equal(reach.blocked(await connectors.get(id)), 'bridge', id);
    // Through the view: the card asks the service (a made-up one at the same kind of address) and saves the plan.
    const s = service(); const paths = ['', '/layers', '/1/query', '/2/query', '/3/query', '/4/query', '/5/query', '/9/query'].map((p) => 'tests/geo/sosi/MapServer' + p); const made = [];
    const answer = async (url) => (/MapServer$/.test(new URL(url).pathname) ? { layers: LAYERS.layers.map(({ id, name, type }) => ({ id, name, type })) } : s.get(url));
    for (const p of paths) D.net.virtual(p, async (url) => ({ kind: 'text', data: JSON.stringify(await answer(url)) }));
    const connector = Object.assign({}, await connectors.get('arendal-reguleringsplaner'), { id: 'test-sosi', baseUrl: 'dataspatium-asset://tests/geo/sosi/MapServer' });
    const view = D.require('ui/api/geodata-view').create({ connector, runFetch() {}, log() {}, onDataset(m) { made.push(m.id); } });
    try {
      view.start();
      assert.ok(view.el.querySelector('.dm-geo-plan'), 'the card that fetches a plan');
      await view.fetchPlan('101');
      assert.equal(made.length, 1, 'saved: ' + view.state.planMsg);
      const meta = await D.require('data/datasets').get(made[0]);
      assert.deepEqual([meta.kind, meta.name, meta.rowCount, meta.plan.format], ['plan', 'Bruket', 6, 'reguleringsplan-arcgis']);
    } finally {
      if (view.destroy) view.destroy();
      for (const p of paths) D.net.unvirtual(p);
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
      await connectors.remove('test-sosi').catch(() => {});
    }
    return 'ok';
  });
})();
