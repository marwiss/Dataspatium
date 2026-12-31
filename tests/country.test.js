// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the national package (F590 a, F591 a, F594 a, B-131): Sweden by default; every country and area of the presets has a
 * package, and Internationellt none; a choice is kept and heard; `applies` and `shows` with the table SCOPES; the IDS templates of the
 * package and the international ones (by the file name's code); the terms in the package's term language; the card Nationellt paket in
 * Hantera chooses; Kontrollera shows the Swedish cards in Sweden and, elsewhere, one notice in their place, and in Norway the card
 * Pröva mot plan- og bygningsloven; the Norwegian check's eaves, ridge, distance and free-standing building on drawn buildings
 * (data/norway-check); the model tools, templates, processes, forms and AI tools by the package; Inhämta's chips and the sources added
 * from the start by the package; the backup carries the package. The choice is put back after each test. Nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const country = D.require('data/country');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const CHIPS = 'dataspatium.api.countries';
  /** Runs `fn` and puts the package, the term language and the chips' choice back as they were. @param {() => Promise<any>} fn */
  async function keeping(fn) {
    const was = country.choice(); const lang = country.languageChoice(); const chips = localStorage.getItem(CHIPS);
    try { return await fn(); } finally {
      await country.set(was);
      if (lang === null || country.languages().includes(lang)) await country.setLanguage(lang);
      if (chips === null) localStorage.removeItem(CHIPS); else localStorage.setItem(CHIPS, chips);
    }
  }

  test('country: Norway, Denmark, Finland and Iceland work with the interface in Swedish, English and German, on words of their own (B-411)', async (assert) => keeping(async () => {
    const i18n = D.require('ui/i18n'); const before = i18n.language(); const cards = D.require('ui/settings/country'); const own = { NO: 'nb', DK: 'da', FI: 'fi', IS: 'is' }; const raw = /** @type {string[]} */ ([]);
    try {
      for (const lang of ['sv', 'en', 'de']) {
        assert.ok(await i18n.loadLanguage(lang) && i18n.setLanguage(lang, { persist: false }));
        for (const [code, term] of Object.entries(own)) {
          await country.set(code); assert.equal(country.termLanguage(), term, code + ' keeps its term language in ' + lang); assert.ok(country.terms().length && country.terms().every((k) => country.term(k)), code + ': a word for each term');
          const text = cards.countryCard({}).textContent; assert.ok(country.terms().every((k) => text.includes(String(country.term(k)))), code + ' in ' + lang + ': the country\'s words on the card'); assert.ok(!/undefined|\[object/.test(text), text);
          for (const m of text.matchAll(/\b[a-z]+(?:\.[a-z]+){2,}\b/g)) if (!/\.(no|dk|fi|is|se|eu|org|com)$/.test(m[0])) raw.push(`${code} ${lang}: ${m[0]}`);
        }
      }
      assert.deepEqual(raw, [], 'no key without a text'); assert.deepEqual(i18n.loaded().filter((x) => !['sv', 'en', 'de'].includes(x)), []);
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  }));

  test('country: Sweden by default, a choice kept and heard, and the IDS templates of the country only', async (assert) => keeping(async () => {
    await country.set(null);
    assert.ok(country.current() === 'SE' && country.choice() === null && country.is('se'), 'Sweden by default');
    assert.ok(country.shows('card:plan-check') && country.profile().area === 'SS 21054:2020', 'the plan check and SS 21054');
    const heard = [];
    const off = country.subscribe((c) => heard.push(c));
    try {
      assert.equal(await country.set('no'), 'NO', 'Norway chosen');
    } finally { off(); }
    assert.deepEqual(heard, ['NO'], 'heard once');
    assert.equal(await country.load(), 'NO', 'kept in the workspace');
    const no = country.profile();
    assert.ok(!country.shows('card:plan-check') && country.shows('card:rules') && !country.shows('card:permit') && no.area === 'NS 3940:2012' && no.heights === 'NN2000', 'Norway\'s own: ' + JSON.stringify(no));
    assert.ok(!country.idsShown('presets/ids/SE-Dataspatium_Grund.ids') && country.idsShown('NO-Dataspatium_Grunn.ids'), 'a template by its code');
    const presets = await D.ensure(['bearbeta'], () => D.require('analysis/ids-presets'));
    assert.ok(!(await presets.list()).some((x) => x.file.startsWith('SE-')), 'no Swedish templates offered in Norway');
    const loaded = await presets.load(presets.PREFIX + 'SE-Dataspatium_Bygglov.ids');
    assert.ok(loaded.text.includes('<'), 'a check that names its file still reads it');
    await country.set('SE');
    assert.ok((await presets.list()).every((x) => /^(SE-)?Dataspatium_/.test(x.file)) && (await presets.list()).length >= 4, 'the Swedish templates and those of every country in Sweden');
    let refused = null;
    try { await country.set('XX'); } catch (err) { refused = err; }
    assert.ok(refused && country.current() === 'SE', 'an unknown country is refused and changes nothing');
    return 'ok';
  }));

  /** A box [x0..x1] × [y0..y1] × [z0..z1] as its twelve triangles, flat x, y, z. */
  function boxTris(x0, y0, x1, y1, z0, z1) {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const faces = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 6, 2], [1, 5, 6], [2, 7, 3], [2, 6, 7], [3, 4, 0], [3, 7, 4]];
    return faces.flatMap((f) => f.flatMap((i) => c[i]));
  }
  /** A quadrilateral as two triangles. */
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const place = { toTM: (x, y) => [574000 + x, 6640000 + y], z0: 10 };

  test('country: the Norwegian check measures eaves along level facades and the ridge, and judges pbl § 29-4 and SAK10 § 4-1 a', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const pc = D.require('data/plan-check');
    const no = D.require('data/norway-check');
    assert.equal(no.eavesOf([{ edge: { min: 5, mid: 5.2, max: 5.3 } }, { edge: { min: 5, mid: 6.4, max: 7.8 } }]), 5.2, 'the level facade gives the eaves, the gable does not');
    assert.equal(no.eavesOf([{ edge: { min: 5, mid: 6.4, max: 7.8 } }, { edge: null }]), null, 'gables only: no eaves');
    // A house of 12 × 8 m with walls to 5.5 m and a gable roof at 30°, its ridge at 5.5 + 4 · tan 30° ≈ 7.81 m along x.
    const rise = 4 * Math.tan(Math.PI / 6);
    const gable = [...quad([10, 10, 5.5], [22, 10, 5.5], [22, 14, 5.5 + rise], [10, 14, 5.5 + rise]), ...quad([10, 18, 5.5], [10, 14, 5.5 + rise], [22, 14, 5.5 + rise], [22, 18, 5.5])];
    const house = await pc.buildingOf([{ tris: boxTris(10, 10, 22, 18, 0, 5.5), storey: 'Plan 1', kind: 'IfcWall' }, { tris: gable, roof: true, storey: 'Plan 1', kind: 'IfcRoof' }], place);
    let r = no.check(house);
    assert.ok(Math.abs(r.measures.eaves - 5.5) < 0.35 && Math.abs(r.measures.ridge - 7.81) < 0.35 && Math.abs(r.measures.bya - 96) < 4, 'eaves, ridge and BYA: ' + JSON.stringify(r.measures));
    assert.equal(r.measures.ground, 'lowest', 'without ground the lowest point stands for it');
    const find = (res, c) => res.findings.find((f) => f.check === c);
    assert.ok(find(r, 'height').status === 'ok' && /29-4 første ledd/.test(find(r, 'height').rule), 'under 8 and 9 m');
    assert.ok(find(r, 'distance').needs === 4 && find(r, 'distance').facades.length === 4 && find(r, 'distance').status === 'unknown', 'never under 4 m, per facade, measured by a person: ' + JSON.stringify(find(r, 'distance')));
    assert.ok(find(r, 'exempt').status === 'fail' && find(r, 'exempt').conditions.find((c) => c.what === 'area').status === 'fail', '96 m² is no building without application');
    r = no.check(house, { groundAt: () => 11, finished: true });
    assert.ok(Math.abs(r.measures.eaves - 4.5) < 0.35 && r.measures.ground === 'terrain' && r.findings[0].assume.includes('ground.finished'), 'over the finished ground a metre up: ' + JSON.stringify(r.measures));
    // A flat-roofed block of 10 m: eaves and ridge both over, and 5 m to the boundary.
    r = no.check(await pc.buildingOf([{ tris: boxTris(0, 0, 10, 10, 0, 10), roof: false }], place));
    assert.ok(find(r, 'height').status === 'fail' && find(r, 'distance').needs === 5, 'too high without a plan, half the height to the boundary: ' + JSON.stringify(r.measures));
    // A shed of 4 × 5 m to 2.8 m: every measure within SAK10 § 4-1 a, the rest for a person.
    r = no.check(await pc.buildingOf([{ tris: boxTris(0, 0, 4, 5, 0, 2.8) }], place));
    const ex = find(r, 'exempt');
    assert.ok(ex.status === 'unknown' && ['area', 'ridge', 'eaves'].every((w) => ex.conditions.find((c) => c.what === w).status === 'ok') && ['bra', 'storeys', 'boundary', 'use'].every((w) => ex.conditions.find((c) => c.what === w).status === 'unknown'), 'the measures within, the rest said: ' + JSON.stringify(ex.conditions));
    // Its walls under the ground and its roof over it: the area as on the ground, and said (P-2186); a metre up on the walls nothing is said.
    const parts = [{ tris: boxTris(10, 10, 22, 18, 0, 5.5), kind: 'IfcWall' }, { tris: gable, roof: true, kind: 'IfcRoof' }]; const at = async (g) => no.check(await pc.buildingOf(parts, place, { groundAt: () => g }), { groundAt: () => g });
    for (const [g, sunk] of [[16.5, true], [11, false]]) { r = await at(g); assert.ok(r.measures.sunk === sunk && Math.abs(r.measures.bya - 96) < 4 && find(r, 'height').assume.includes('sunk') === sunk, JSON.stringify([g, r.measures])); }
    // No height is tried there, by the law, a plan or the exemption (P-2319).
    r = no.check(await pc.buildingOf(parts, place, { groundAt: () => 16.5 }), { groundAt: () => 16.5, plans: [{ name: 'Fjellveien', heights: [{ what: 'ridge', basis: 'level', ground: '', value: 40 }] }] });
    assert.deepEqual([r.measures.eaves, r.measures.ridge, find(r, 'plan').status, find(r, 'height').status], [null, null, 'unknown', 'unknown'], JSON.stringify(r.measures)); assert.ok(find(r, 'exempt').conditions.filter((c) => c.what === 'ridge' || c.what === 'eaves').every((c) => c.status === 'unknown'));
    // Under the ground: said, its area as measured on the ground, and no height passes, by the law or by a plan (G658).
    const deep = { groundAt: () => 30 }; const sunk = await pc.buildingOf([{ tris: boxTris(10, 10, 22, 18, 0, 5.5), kind: 'IfcWall' }, { tris: gable, roof: true, kind: 'IfcRoof' }], place, deep);
    r = no.check(sunk, Object.assign({ plans: [{ name: 'Fjellveien', heights: [{ what: 'ridge', basis: 'level', ground: '', value: 40 }] }] }, deep));
    assert.deepEqual([r.measures.eaves, r.measures.ridge, Math.abs(r.measures.bya - 96) < 4, Math.abs(r.measures.buried - 12.19) < 0.02], [null, null, true, true], JSON.stringify(r.measures));
    assert.deepEqual(['plan', 'height', 'distance'].map((c) => [find(r, c).status, find(r, c).assume.includes('buried')]), [['unknown', true], ['unknown', true], ['unknown', true]]);
    assert.ok(find(r, 'exempt').conditions.filter((c) => c.what === 'ridge' || c.what === 'eaves').every((c) => c.status === 'unknown'), 'nor the exemption\'s');
    r = no.check(house, { groundAt: () => 16.5 }); // the eaves a metre under, the ridge over
    assert.deepEqual([find(r, 'height').measures.map((x) => x.status), find(r, 'height').assume[0], r.measures.buried], [['unknown', 'ok'], 'below', null]);
    return 'ok';
  });

  /** A Norwegian plan's rows at metres from the check's place: two use areas side by side, and regulated heights as points. */
  function norwegianPlan(heights) {
    const geo = D.require('data/geo'); const noHeight = D.require('data/no-height'); const DP = D.require('data/plan').DP_COLUMNS;
    const at = (x, y) => geo.swerefToWgs84(574000 + x, 6640000 + y);
    const area = (x0, x1) => JSON.stringify({ type: 'Polygon', coordinates: [[at(x0, -20), at(x1, -20), at(x1, 60), at(x0, 60), at(x0, -20)]] });
    const row = (o) => Object.assign(Object.fromEntries(DP.map((c) => [c.name, c.type === 'real' ? null : ''])), o);
    return [row({ objektid: 'bolig', objekttyp: 'anvandning', beteckning: 'B1', formulering: 'Boligbebyggelse', geometri: area(-20, 60) }), row({ objektid: 'vei', objekttyp: 'anvandning', beteckning: 'V', formulering: 'Veg', geometri: area(60, 120) })]
      .concat(heights.map(([x, y, o], i) => { const r = noHeight.read(o); return row({ objektid: 'h' + i, objekttyp: 'egenskap', kategori: 'RpRegulertHøyde', formulering: r.formulering, varde: String(r.value), enhet: 'm', overkant: r.overkant, egenskaper: JSON.stringify(r.facts), geometri: JSON.stringify({ type: 'Point', coordinates: at(x, y) }) }); }));
  }

  test('country: a Norwegian plan\'s regulated heights go before pbl § 29-4 where the building stands, as a level and over the ground (P-748)', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const pc = D.require('data/plan-check'); const no = D.require('data/norway-check'); const heights = D.require('data/no-plan-heights');
    const block = await pc.buildingOf([{ tris: boxTris(0, 0, 10, 10, 0, 10) }], place);
    const run = (list, o = {}) => no.check(block, Object.assign({ plans: [{ name: 'Fjellveien', heights: heights.under(norwegianPlan(list), block.samples) }] }, o));
    const of = (r, check) => r.findings.find((f) => f.check === check);
    const level = (value, type) => ({ value, type, system: 'NN2000' }); const over = (value, type, ground = 'ferdigPlanertTerreng') => ({ value, type, ground });
    // The block stands 10 m over the sea and is 10 m high: its top reaches level 20.
    let r = run([[5, 5, level(21, 'MH')], [80, 5, level(12, 'MH')]]);
    assert.deepEqual(of(r, 'plan').measures.map((x) => [x.what, x.basis, x.value, x.limit, x.status]), [['ridge', 'level', 20, 21, 'ok']], 'the road\'s height is not the building\'s');
    assert.deepEqual(of(r, 'height').measures.map((x) => x.what), ['eaves'], 'the law keeps the height the plan does not set');
    assert.equal(of(run([[5, 5, level(19, 'MH')]]), 'plan').status, 'fail');
    r = run([[5, 5, level(19, 'MH')], [30, 30, level(24, 'MH')]]);
    assert.ok(of(r, 'plan').status === 'unknown' && of(r, 'plan').assume.includes('plan.several'), 'between two heights a person says');
    r = run([[5, 5, over(9, 'GH')], [5, 6, over(11, 'MH')]]);
    assert.deepEqual([of(r, 'plan').measures.map((x) => x.status), !!of(r, 'height'), of(r, 'plan').assume], [['fail', 'ok'], false, ['ground.lowest']]);
    assert.deepEqual(of(run([[5, 5, over(9, 'MH')]], { groundAt: () => 12, finished: true }), 'plan').measures.map((x) => [x.value, x.status]), [[8, 'ok']], 'over the finished ground');
    r = run([[5, 5, over(9, 'MH', 'eksisterendeTerreng')]]);
    assert.ok(of(r, 'plan').status === 'unknown' && of(r, 'plan').assume.includes('plan.noterrain'), 'told when there is no terrain');
    assert.equal(of(run([[5, 5, over(9, 'MH', 'eksisterendeTerreng')]], { existingAt: () => 8 }), 'plan').status, 'fail', '12 m over the terrain');
    assert.ok(of(run([[5, 5, over(9, 'MH', 'gatenivå')]]), 'plan').assume.includes('plan.street'));
    assert.ok(!of(run([[5, 5, level(12, 'TH')]]), 'plan'), 'the terrain\'s own height limits no building');
    return 'ok';
  });

  test('country: a Norwegian plan\'s volumes stand to the regulated heights on the workspace\'s terrain, and are left out and told without one (P-748)', async (assert) => {
    const volumes = await D.ensure(['kontrollera'], () => D.require('data/plan-volumes')); await D.ensure(['raster'], () => null);
    const plan = D.require('data/plan'); const made = [];
    const raster = async (name, bits, format) => { const file = D.require('tests/fixtures/geotiff').file({ width: 80, height: 60, bands: 1, bits, format, geo: { res: 2, east: 573960, north: 6640080, epsg: 3006 }, pixel: () => [100] }, name + '.tif'); const m = await D.require('data/raster').importFiles([file], {}, name); made.push(m.id); };
    try {
      const rows = norwegianPlan([[5, 5, { value: 112.5, type: 'MH', system: 'NN2000' }], [80, 5, { value: 9, type: 'GH', ground: 'ferdigPlanertTerreng' }]]);
      const p = await datasets.create({ name: 'Fjellveien', kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows, plan.DP_COLUMNS) }); made.push(p.id);
      const handle = await datasets.ensureOpen(p.id);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify({ slag: 'detaljplan', land: 'NO', namn: 'Fjellveien', crs: 'EPSG:25832', hojdsystem: 'EPSG:5941' })]);
      handle.meta.plan = { slag: 'detaljplan', land: 'NO', namn: 'Fjellveien', crs: 'EPSG:25832', hojdsystem: 'EPSG:5941' }; await datasets.save(p.id);
      await raster('Bilde', 8, 'uint');
      let got = await volumes.volumesOf(p.id);
      assert.deepEqual([got.volumes.map((v) => [v.name, v.height]), got.absolute, got.ground, got.levelled], [[['V', 9]], 1, '', false], 'the level is left out, and a picture is no terrain');
      await raster('Terreng', 32, 'float');
      got = await volumes.volumesOf(p.id);
      assert.deepEqual([got.volumes.map((v) => [v.name, v.bottom, v.height]), got.absolute, got.ground, got.levelled], [[['B1', 100, 12.5], ['V', 100, 9]], 0, 'Terreng', true]);
      const text = volumes.ifcText(got);
      const place = D.require('data/plan-check').placementOf(text); const tm = place.toTM(0, 0);
      assert.ok(/IFCPROJECTEDCRS\('EPSG:25832',[^)]*'NN2000'/.test(text) && Math.abs(tm[0] - 574050) < 3 && Math.abs(tm[1] - 6640020) < 3, 'in the plan\'s own zone, at the plan: ' + tm);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('country: the Norwegian distance to the boundary by facade, judged only outside the boundary line\'s own accuracy, and fetched from the preset\'s service (P-719)', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const pc = D.require('data/plan-check'); const no = D.require('data/norway-check');
    const nb = D.require('data/norway-boundary'); const parcels = D.require('api/no-parcels');
    // The parcel is 30 × 24 m; the block of 10 × 10 × 10 m stands 5.05 m from its west edge, 15 m from its east, 3 m from its south, 11 m from its north: each facade needs 5 m.
    const E = 574000; const N = 6640000;
    const xy = (x, y) => [E + x, N + y];
    const feature = (type, props, geometry) => ({ type, props, geometry });
    const line = (a, b, cls, more = {}, type = 'Eiendomsgrense') => feature(type, Object.assign({ noyaktighetsklasse: cls, omtvistet: 'false' }, more), { type: 'LineString', coordinates: [a, b] });
    const ringOf = (x0, y0, x1, y1) => [xy(x0, y0), xy(x1, y0), xy(x1, y1), xy(x0, y1), xy(x0, y0)];
    const teig = (more = {}) => feature('Teig', Object.assign({ matrikkelnummerTekst: '208/485', teigMedFlereMatrikkelenheter: 'false', 'område': JSON.stringify({ type: 'Polygon', coordinates: [ringOf(-5.05, -3, 25, 21)] }) }, more), { type: 'Point', coordinates: xy(5, 5) });
    const [sw, se, ne, nw] = ringOf(-5.05, -3, 25, 21);
    const EXACT = 'NøyaktigeMålinger'; const ROUGH = 'MindreNøyaktigeMålingerOgGrenserFraTK';
    const all = [teig(), line(nw, sw, EXACT), line(se, ne, ROUGH), line(sw, se, EXACT), line(ne, nw, 'SkisserteGrenser'), line(xy(60, 0), xy(60, 9), EXACT)];
    const block = await pc.buildingOf([{ tris: boxTris(0, 0, 10, 10, 0, 10) }], place);
    const checked = (features) => no.check(block, { boundary: nb.measure(block, nb.read(features)) });
    const distance = (r) => r.findings.find((f) => f.check === 'distance');
    const by = (r, bearing) => distance(r).facades.find((f) => Math.abs(((f.bearing - bearing + 540) % 360) - 180) <= 10); // from true north, some degrees off the grid the box is drawn in
    let r = checked(all);
    assert.equal(distance(r).parcel, '208/485'); assert.equal(distance(r).facades.length, 4);
    assert.ok(Math.abs(by(r, 270).has.distance - 5.05) < 0.2 && by(r, 270).status === 'unknown', 'within the accuracy of an exact line: ' + JSON.stringify(by(r, 270)));
    assert.ok(by(r, 90).status === 'ok' && by(r, 90).has.accuracy === 2, '15 m to a line of up to 2 m: ' + JSON.stringify(by(r, 90)));
    assert.ok(by(r, 180).status === 'fail' && distance(r).status === 'fail', '3 m where 5 are needed: ' + JSON.stringify(by(r, 180)));
    assert.ok(by(r, 0).status === 'unknown' && by(r, 0).has.accuracy === null, 'a sketched line is no measure: ' + JSON.stringify(by(r, 0)));
    // An auxiliary line, a disputed one, a line the service left out, several properties, and no parcel at all.
    const well = (more, extra = []) => [teig(more), line(nw, sw, EXACT), line(se, ne, EXACT), line(sw, se, EXACT), line(ne, nw, EXACT), ...extra];
    assert.equal(by(checked([teig(), line(se, ne, EXACT, { hjelpelinjetype: 'Fiktiv' }, 'Hjelpelinje')]), 90).status, 'unknown', 'an auxiliary line');
    assert.equal(by(checked([teig(), line(se, ne, EXACT, { omtvistet: 'true' })]), 90).status, 'unknown', 'in dispute');
    assert.ok(by(checked([teig()]), 90).status === 'unknown' && Math.abs(by(checked([teig()]), 90).has.distance - 15) < 0.2, 'the parcel\'s own edge, of unknown worth');
    assert.ok(distance(checked(well({ teigMedFlereMatrikkelenheter: 'true' }))).assume.includes('boundary.several'));
    r = checked([line(nw, sw, EXACT)]);
    assert.ok(distance(r).status === 'unknown' && distance(r).assume.includes('boundary.noparcel') && !distance(r).facades[0].status, 'no parcel, no judgement');
    r = checked([Object.assign(teig(), { props: { 'område': JSON.stringify({ type: 'Polygon', coordinates: [ringOf(5, -30, 60, 60)] }) } })]);
    assert.ok(distance(r).assume.includes('boundary.crosses') && distance(r).status === 'unknown', 'over a boundary');
    // A small house of 3 m with room on every side clears 4 m; the exemption's 1 m still leaves other buildings to a person.
    const low = await pc.buildingOf([{ tris: boxTris(5, 5, 10, 10, 0, 3) }], place);
    r = no.check(low, { boundary: nb.measure(low, nb.read(well({}))) });
    const ex = r.findings.find((f) => f.check === 'exempt').conditions.find((c) => c.what === 'boundary');
    assert.ok(distance(r).status === 'ok' && ex.status === 'unknown' && ex.value > 7, JSON.stringify(distance(r)));
    // A model placed in UTM 32 lies in the same place in the app's own system.
    const utm = pc.placementOf("#1=IFCPROJECTEDCRS('EPSG:25832',$,$,$,$,$,$);\n#2=IFCMAPCONVERSION(#9,#1,597000.,6643000.,12.5,1.,0.,1.);");
    const ll = D.require('data/geo').swerefToWgs84(utm.toTM(0, 0)[0], utm.toTM(0, 0)[1]);
    assert.ok(utm.from === 'map' && utm.z0 === 12.5 && ll[0] > 10.7 && ll[0] < 10.8 && ll[1] > 59.8 && ll[1] < 60, 'Oslo: ' + ll);
    // The service: three requests to the preset's address, only the box round the building, and an answer that is no GML is told.
    const asked = [];
    const doc = (body) => '<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:app="http://skjema.geonorge.no/SOSI/produktspesifikasjon/Matrikkelen-Eiendomskart-Teig/20211101">' + body + '</wfs:FeatureCollection>';
    const S33 = 'srsName="urn:ogc:def:crs:EPSG::25833"';
    const pos = (points) => points.map((p) => p.join(' ')).join(' ');
    const ANSWERS = {
      'app:Teig': `<wfs:member><app:Teig gml:id="t1"><app:representasjonspunkt><gml:Point gml:id="p1" ${S33}><gml:pos>${pos([xy(5, 5)])}</gml:pos></gml:Point></app:representasjonspunkt><app:område><gml:Polygon gml:id="o1" ${S33}><gml:exterior><gml:LinearRing><gml:posList>${pos(ringOf(-5.05, -3, 25, 21))}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></app:område><app:matrikkelnummerTekst>208/485</app:matrikkelnummerTekst><app:teigMedFlereMatrikkelenheter>false</app:teigMedFlereMatrikkelenheter></app:Teig></wfs:member>`,
      'app:Eiendomsgrense': `<wfs:member><app:Eiendomsgrense gml:id="g1"><app:grense><gml:LineString gml:id="l1" ${S33}><gml:posList>${pos([sw, se])}</gml:posList></gml:LineString></app:grense><app:omtvistet>false</app:omtvistet><app:noyaktighetsklasse>NøyaktigeMålinger</app:noyaktighetsklasse></app:Eiendomsgrense></wfs:member>`,
      'app:Hjelpelinje': '',
    };
    const conn = Object.assign({}, await D.require('api/connectors').get(parcels.CONNECTOR));
    assert.ok(/^https:\/\/wfs\.geonorge\.no\//.test(conn.baseUrl), 'the preset names the service');
    let answer = (url) => doc(ANSWERS[url.searchParams.get('typeNames')]);
    D.net.virtual('tests/geo/teig-wfs', (url) => { const u = new URL(url); asked.push(u); return Promise.resolve({ kind: 'text', data: answer(u) }); });
    parcels.setConnector(Object.assign(conn, { baseUrl: 'dataspatium-asset://tests/geo/teig-wfs' }));
    try {
      const got = await parcels.fetchAround(block.outline);
      assert.ok(got.parcels.length === 1 && got.lines.length === 1 && got.lines[0].accuracy === 0.1, JSON.stringify(got));
      assert.deepEqual(asked.map((u) => u.searchParams.get('typeNames')), ['app:Teig', 'app:Eiendomsgrense', 'app:Hjelpelinje']);
      assert.ok(asked.every((u) => u.searchParams.get('bbox').startsWith('573950,6639950,574060,6640060,')), 'whole ten metres round the building: ' + asked[0].searchParams.get('bbox'));
      assert.equal(by(no.check(block, { boundary: nb.measure(block, got) }), 180).status, 'fail', 'the same judgement from the answer');
      answer = () => '<html><body>Busy</body></html>';
      let err = null;
      try { await parcels.fetchAround(block.outline); } catch (e) { err = e; }
      assert.equal(err && err.message, t('norway.boundary.err.answer'));
    } finally { parcels.setConnector(null); D.net.unvirtual('tests/geo/teig-wfs'); }
    return 'ok';
  });

  test('country: the card in Hantera chooses Norway, and Kontrollera then shows one notice instead of the Swedish cards', async (assert) => keeping(async () => {
    await country.set(null);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    let model = null;
    try {
      const shell = await D.require('app').start(root);
      model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Landhuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'model in store');
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      await waitFor(() => D.require('tests/open-check').row(root, 'plan-check'), 8000, 'the Swedish cards in Sweden'); D.require('tests/open-check').groups(root);
      assert.ok(root.querySelector('.dm-center [data-check-open="permit"]') && root.querySelector('.dm-center [data-check-open="rules"]') && !root.querySelector('[data-country-notice]'), 'all of them, and no notice');
      shell.openSettings(); const set = () => document.querySelector('dialog[open] [data-page="settings"]');
      const card = await waitFor(() => set() && set().querySelector('[data-settings="country"]'), 8000, 'the card Land för modelleringen');
      assert.equal(card.getAttribute('data-country-current'), 'SE');
      assert.ok(card.textContent.includes(t('country.title')) && card.textContent.includes('SS 21054:2020') && card.textContent.includes('NS 3940:2012'), 'each package with what it governs');
      assert.deepEqual(Array.from(card.querySelectorAll('[data-country]')).map((b) => b.getAttribute('data-country')), country.PACKAGES.map((c) => c.code), 'Internationellt and every package');
      assert.ok(card.querySelector('[data-country="INT"]').textContent.includes(t('country.INT')) && card.querySelector('[data-country="FO"]').textContent.includes('BK17') && card.querySelector('[data-country="DK"]').textContent.includes('BR18 § 455; Byggeloven'), 'Internationellt, and what each package governs');
      assert.ok(!card.querySelector('[data-country-language]'), 'Swedish has one term language');
      /** @type {HTMLElement} */ (card.querySelector('[data-country="NO"]')).click();
      await waitFor(() => country.current() === 'NO', 3000, 'Norway chosen');
      await waitFor(() => { const c = set().querySelector('[data-settings="country"]'); return c && c.getAttribute('data-country-current') === 'NO'; }, 3000, 'the card redrawn');
      // Closed over Kontrollera they leave the mode where it was, drawn for the country chosen (P-3270).
      await shell.closeSettings(); assert.equal(shell.store.get().mode, 'kontrollera');
      shell.store.set({ selectedId: model.id });
      await shell.activate('kontrollera');
      const notice = await waitFor(() => root.querySelector('.dm-center [data-country-notice="SE"]'), 8000, 'the notice'); D.require('tests/open-check').groups(root);
      assert.ok(!root.querySelector('.dm-center [data-check-open="plan-check"]') && !root.querySelector('.dm-center [data-check-open="permit"]') && root.querySelector('.dm-center [data-check-open="rules"]'), 'no Swedish card in Norway, but the one that measures without its rules');
      assert.ok(notice.textContent.includes(t('plancheck.title')) && notice.textContent.includes(t('asbuilt.title')) && !notice.textContent.includes(t('controlplan.title')) && notice.textContent.includes(t('country.NO')), 'the notice names them and the package: ' + notice.textContent);
      assert.ok(!root.querySelector('.dm-center [data-check-open="as-built"]') && root.querySelector('.dm-center [data-check-open="control-plan"]') && !root.querySelector('.dm-center [data-check-open="basics"]'), 'Byggt enligt lovet and Grunduppgifter are Swedish too, the control plan is anyone\'s (P-1642)');
      assert.ok(root.querySelector('.dm-center [data-check-open="designations"]'), 'the other checks stay');
      // The notice has the way to where the country is chosen (P-2412).
      /** @type {HTMLElement} */ (notice.querySelector('[data-country-change] button')).click();
      await waitFor(() => { const c = set() && set().querySelector('[data-settings="country"]'); return c && document.activeElement === c; }, 8000, 'the card in view'); await shell.closeSettings();
      shell.store.set({ selectedId: model.id }); await shell.activate('kontrollera'); await waitFor(() => root.querySelector('.dm-center [data-country-notice="SE"]'), 8000, 'Kontrollera again');
      const norway = await D.require('tests/open-check').open(root, 'norway-check');
      assert.ok(norway && norway.textContent.includes(t('norway.title')), 'the Norwegian card in Norway');
      /** @type {HTMLElement} */ (norway.querySelector('[data-norway-run] button') || norway.querySelector('[data-norway-run]')).click();
      await waitFor(() => root.querySelector('.dm-right [data-norway-measures], .dm-right [data-norway-error]'), 15000, 'measured or told why not');
      if (root.querySelector('.dm-right [data-norway-measures]')) {
        assert.equal(root.querySelectorAll('.dm-right [data-norway-finding]').length, 3, 'three findings');
        assert.ok(root.querySelector('.dm-right [data-norway-measures]').textContent.includes('Gesimshøyde'), 'the eaves in bokmål');
      }
      assert.ok(norway.querySelector('[data-norway-fetch]'), 'the boundaries are fetched only on a press of their own');
      // Internationellt: no national card, and the notice of the Swedish ones.
      await country.set('INT');
      shell.store.set({ selectedId: null });
      shell.store.set({ selectedId: model.id });
      await waitFor(() => root.querySelector('.dm-center [data-country-notice="SE"]') && !root.querySelector('.dm-center [data-check-open="norway-check"]'), 8000, 'the notice without the Norwegian card'); D.require('tests/open-check').groups(root); assert.ok(!root.querySelector('.dm-center [data-check-open="norway-check"]'), 'nor when every group is open');
      assert.ok(!root.querySelector('.dm-center [data-check-open="plan-check"]') && root.querySelector('.dm-center [data-check-open="designations"]'), 'no card of a law, the international checks stay');
      return 'ok';
    } finally { if (model) await datasets.remove(model.id); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }), 60000);

  test('country: the IDS file for a Norwegian building application follows IDS 1.0, belongs to Norway and holds a model to its place and areas (P-388)', async (assert) => keeping(async () => {
    await D.ensure(['kontrollera']);
    const presets = D.require('analysis/ids-presets');
    await country.set('NO');
    const listed = (await presets.list()).map((x) => x.file);
    assert.ok(listed.includes('NO-Dataspatium_Byggesak.ids') && !listed.some((f) => /^SE-/.test(f)), 'listed in Norway: ' + listed.join(', '));
    await country.set('SE');
    assert.ok(!(await presets.list()).some((x) => /^NO-/.test(x.file)), 'not in Sweden');
    const file = await presets.load('presets/ids/NO-Dataspatium_Byggesak.ids');
    const lint = await D.require('data/ids-lint').lint(file.text);
    // Only a zone that is a dwelling or other unit of use has these requirements, not a fire or parking zone, so the two filters on the zone's Reference stay.
    assert.deepEqual(lint.findings.map((f) => f.rule + ' ' + (f.params.name || f.message)), ['IDS-L09 Pset_ZoneCommon.Reference', 'IDS-L09 Pset_ZoneCommon.Reference'], 'nothing else for the lint');
    assert.equal(lint.specifications, 23);
    // A plot with and without a well-formed number, on a file of a few lines.
    const ifc = (land) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('a.ifc','2026-12-23T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('0ByggesakProject000001',$,'P',$,$,$,$,$,$);\n#2=IFCSITE('0ByggesakSite000000001',$,'Tomt',$,$,$,$,$,.ELEMENT.,$,$,12.5,${land},$);\n#3=IFCRELAGGREGATES('0ByggesakRel0000000001',$,$,$,#1,(#2));\nENDSEC;\nEND-ISO-10303-21;\n`;
    const verdict = async (land) => (await D.require('data/ids-check').run(new TextEncoder().encode(ifc(land)), file.text)).summary.specs.find((x) => /matrikkelnummer/.test(x.name));
    assert.ok((await verdict("'1234-56/7/0/0'")).status, 'a full number');
    assert.ok(!(await verdict("'1234-056/7'")).status && !(await verdict('$')).status, 'one with a leading zero, and none');
  }));

  test('country: applies, shows and the table of scopes, the IDS templates and the terms by the package', async (assert) => keeping(async () => {
    assert.deepEqual(country.CODES, D.require('api/schema').COUNTRIES, 'the scopes are the presets\' codes');
    assert.ok(country.PACKAGES.every((c) => country.CODES.includes(c.code) && !['NORDIC', 'EU'].includes(c.code)), 'a package per country and area, and Internationellt');
    assert.deepEqual(country.PACKAGES.map((c) => c.code).sort(), ['AX', 'DE', 'DK', 'FI', 'FO', 'GL', 'INT', 'IS', 'NO', 'SE'], 'every area with its own laws (F594 a)');
    assert.ok(Object.values(country.SCOPES).every((s) => country.CODES.includes(s) || D.require('data/rulesets').countriesOf(...s.slice(6).split('.')).length), 'every row of the table has a known code, or a figure some country has in the register');
    for (const c of country.PACKAGES) assert.ok(D.require('ui/i18n').has('country.' + c.code), 'a name for ' + c.code);
    await country.set(null);
    const table = (code) => ['SE', 'NO', 'DK', 'NORDIC', 'EU', 'INT', '', null, 'XX'].map((s) => (country.applies(s, code) ? 1 : 0)).join('');
    assert.equal(table('SE'), '100111110', 'Sweden: its own, Norden, the EU and the international');
    assert.equal(table('NO'), '010111110', 'Norway');
    assert.equal(table('INT'), '000011110', 'Internationellt: the EU and the international only');
    assert.ok(country.shows('card:plan-check') && !country.shows('card:norway-check') && country.shows('card:designations') && country.shows('anything:else'), 'Sweden shows its cards; what the table does not name is international');
    assert.deepEqual(country.hiddenBy(['card:plan-check', 'card:norway-check', 'card:topology']), [{ scope: 'NO', entries: ['card:norway-check'] }], 'what Sweden hides, by package');
    assert.equal(country.idsScope('presets/ids/SE-Dataspatium_Grund.ids'), 'SE');
    assert.equal(country.idsScope('Dataspatium_Grund.ids'), 'INT', 'a file without a code is international');
    // P-147: the laws and terms of the other Nordic countries, and nothing guessed where the law was not read.
    await country.set('FI');
    assert.equal(country.term('bta'), 'kerrosala', 'Finnish first');
    await country.setLanguage('sv');
    assert.equal(country.term('bta'), 'våningsyta', 'the Swedish text of the same act');
    assert.equal(country.term('bta', 'DK'), 'etageareal');
    assert.equal(country.term('bta', 'GL'), null, 'no word where none was read');
    assert.ok(country.PACKAGES.filter((c) => !c.law.length).every((c) => c.code === 'INT'), 'every country has its laws');
    const laws = country.PACKAGES.flatMap((c) => c.law.concat((c.states || []).flatMap((s) => s.law)));
    assert.ok(Object.entries(country.LAW_URLS).every(([name, url]) => laws.includes(name) && url.startsWith('https://')), 'every address belongs to a law of a package');
    const greenland = country.PACKAGES.find((c) => c.code === 'GL').law;
    assert.ok(greenland.length === 3 && greenland.every((l) => country.LAW_URLS[l].startsWith('https://nalunaarutit.gl/')), 'Greenland\'s laws open in the official collection');
    const cards = D.require('ui/settings/country');
    for (const code of ['DK', 'FI', 'IS', 'AX']) {
      await country.set(code);
      const el = cards.countryCard({});
      assert.ok(el.querySelectorAll('[data-country-laws] a[rel="noopener"]').length >= 2 && el.querySelector('[data-country-terms]').textContent.includes(country.term('bta')), 'the laws and the terms on the card: ' + code);
    }
    await country.set('SE');
    assert.ok(!cards.countryCard({}).querySelector('[data-country-mapped]'), 'Sweden as before');
    await country.set('INT');
    assert.equal(await country.load(), 'INT', 'Internationellt kept');
    assert.ok(!country.idsShown('SE-Dataspatium_Grund.ids') && country.idsShown('Dataspatium_Grund.ids') && country.idsShown('EU-x.ids'), 'the IDS templates of Internationellt');
    assert.ok(!country.shows('card:plan-check') && !country.shows('card:norway-check') && country.shows('model-tool:climate') && !country.shows('ai:check_rules'), 'no national entry, and the tools stay (B-289)');
    await country.set('NO');
    assert.deepEqual(country.languages(), ['nb', 'nn'], 'Norway has two term languages');
    assert.equal(country.term('eaves'), 'gesimshøyde', 'bokmål first');
    assert.equal(await country.setLanguage('nn'), 'nn');
    assert.ok(country.term('eaves') === 'gesimshøgd' && country.term('ridge') === 'mønehøgd', 'nynorsk when chosen, whatever the interface\'s language');
    let refused = null;
    try { await country.setLanguage('sv'); } catch (err) { refused = err; }
    assert.ok(refused && country.termLanguage() === 'nn', 'a language the package does not have is refused');
    await country.set('SE');
    assert.equal(country.termLanguage(), 'sv', 'the choice of another package does not follow');
    assert.equal(country.term('eaves'), null, 'no Swedish term for the key');
    return 'ok';
  }));

  test('country: the model tools, templates, processes, forms, AI tools and sources from the start follow the package', async (assert) => keeping(async () => {
    await D.ensure(['docgen', 'ai'], () => null);
    const documents = D.require('docgen/documents');
    const newDataset = D.require('ui/datasets/new-dataset');
    const tools = D.require('ai/model-tools');
    const connectors = D.require('api/connectors');
    const ids = async () => (await documents.list()).filter((d) => d.builtin).map((d) => d.id);
    await country.set('SE');
    assert.ok((await ids()).includes('builtin-kontrollplan-kalmar'), 'the control plan\'s templates in Sweden');
    assert.ok(newDataset.shownItems().some((x) => x.id === 'newdetailplan'), 'Ny detaljplan in Sweden');
    assert.ok(tools.offered().some((x) => x.name === 'check_rules'), 'Boverket\'s rules for the AI in Sweden');
    assert.deepEqual(connectors.defaultAdded(), connectors.DEFAULT_ADDED, 'SCB and Boverket from the start');
    await country.set('NO');
    assert.ok(!(await ids()).some((id) => id.startsWith('builtin-kontrollplan')) && (await ids()).includes('builtin-rapport'), 'no Swedish control plan template in Norway, the others stay');
    assert.ok(!newDataset.shownItems().some((x) => x.id === 'newdetailplan' || x.id === 'newplan') && newDataset.shownItems().some((x) => x.id === 'newtable'), 'no Swedish plan forms in Norway');
    const offered = tools.offered().map((x) => x.name);
    assert.ok(offered.includes('check_rules') && offered.includes('read_section') && !offered.includes('check_plan') && offered.includes('get_model_overview'), 'Norway\'s own rules for the AI, and no Swedish plan tool (P-1669)');
    assert.ok(tools.offered().filter((x) => /^(check_rules|read_section)$/.test(x.name)).every((x) => !/Boverket|BFS/.test(x.description)), 'and not described as Boverket\'s');
    assert.deepEqual(connectors.defaultAdded(), ['ssb-pxweb-v2', 'kartverket-kommuneinfo'], 'Statistics Norway and Kartverket from the start');
    const guides = await D.ensure(['sources'], () => D.require('data/guides'));
    assert.deepEqual(guides.shown().map((g) => g.id), ['prices'], 'only the ECB\'s guide in Norway');
    await country.set('SE');
    assert.equal(guides.shown().length, guides.GUIDES.length, 'every guide in Sweden');
    for (const [code, list] of Object.entries(connectors.DEFAULT_ADDED_BY)) {
      assert.ok(country.of(code), 'a package: ' + code);
      for (const id of list) assert.ok(await connectors.get(id), 'a preset: ' + id);
    }
    return 'ok';
  }));

  test('country: Inhämta\'s chips start from the package, a saved choice wins, and the backup carries the package', async (assert) => keeping(async () => {
    const workspace = D.require('data/workspace');
    await country.set('NO');
    localStorage.removeItem(CHIPS);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const shell = await D.require('app').start(root);
      const openCatalogue = async () => {
        await shell.activate('inhamta');
        const pane = await waitFor(() => root.querySelector('.dm-left'), 5000, 'the sources');
        const item = await waitFor(() => Array.from(pane.querySelectorAll('.dm-list-item')).find((b) => b.textContent.includes(t('api.sources'))), 5000, 'the catalogue item');
        /** @type {HTMLElement} */ (item).click();
        return waitFor(() => root.querySelector('.dm-chips'), 5000, 'the chips');
      };
      const pressed = (chips) => Array.from(chips.querySelectorAll('.dm-chip')).filter((c) => c.getAttribute('aria-pressed') === 'true').map((c) => c.textContent);
      let chips = await openCatalogue();
      assert.deepEqual(pressed(chips).sort(), [t('country.NO'), t('country.NORDIC'), t('country.EU'), t('country.INT')].sort(), 'Norway, Norden, the EU and the international');
      await waitFor(() => root.querySelector('[data-api-catalog] [data-catalog="fhi-statistikk"]'), 5000, 'a Norwegian source in the catalogue');
      assert.ok(!root.querySelector('[data-api-catalog] [data-catalog="kolada"]'), 'no Swedish source');
      /** @type {HTMLElement} */ (Array.from(chips.querySelectorAll('.dm-chip')).find((c) => c.textContent === t('api.countries.all'))).click();
      await waitFor(() => root.querySelector('[data-api-catalog] [data-catalog="kolada"]'), 5000, 'every country');
      assert.equal(localStorage.getItem(CHIPS), '"all"', 'Alla länder saved');
      await shell.activate('hantera');
      chips = await openCatalogue();
      assert.ok(pressed(chips).includes(t('api.countries.all')), 'the saved choice wins over the package');
    } finally { history.replaceState(null, '', location.pathname + location.search); root.remove(); }
    // The backup's manifest carries the package, and restoring one brings it back.
    const backup = await workspace.backup();
    const opened = await workspace.inspect(backup.blob);
    assert.equal(opened.manifest.package, 'NO', 'the package in the manifest');
    await country.set('SE');
    const res = await workspace.restore({ entries: {}, manifest: opened.manifest });
    assert.ok(res.package === 'NO' && country.current() === 'NO', 'restored with the backup');
    const before = await workspace.restore({ entries: {}, manifest: { kind: 'workspace-backup' } });
    assert.equal(before.package, 'NO', 'a backup from before the packages keeps the package in effect');
    return 'ok';
  }), 60000);

  /** A German plan as small as they come: its edge and one area. */
  const GERMAN = () => { const poly = '<gml:Polygon srsName="EPSG:25832"><gml:exterior><gml:LinearRing><gml:posList>480000 5524000 480100 5524000 480100 5524100 480000 5524100 480000 5524000</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>';
    return `<?xml version="1.0" encoding="UTF-8"?><xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/6/0" xmlns:gml="http://www.opengis.net/gml/3.2" gml:id="a"><gml:featureMember><xplan:BP_Plan gml:id="p"><xplan:name>Am Musterweg</xplan:name><xplan:raeumlicherGeltungsbereich>${poly}</xplan:raeumlicherGeltungsbereich></xplan:BP_Plan></gml:featureMember><gml:featureMember><xplan:BP_BaugebietsTeilFlaeche gml:id="f"><xplan:position>${poly}</xplan:position><xplan:GRZ>0.4</xplan:GRZ></xplan:BP_BaugebietsTeilFlaeche></gml:featureMember></xplan:XPlanAuszug>`; };
  test('country: nothing German is offered in Sweden or Norway, and a German plan opened there is shown with one line on where its tools are', async (assert) => keeping(async () => {
    const german = Object.keys(country.SCOPES).filter((k) => country.SCOPES[k] === 'DE'); assert.ok(german.includes('card:germany-check') && german.includes('format:xplanarchive'), 'what is Germany\'s: ' + german.join(', '));
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); const made = [];
    try {
      await country.set('NO'); const shell = await D.require('app').start(root); await D.ensure(['plan', 'import']);
      const plan = await importer.run(new File([GERMAN()], 'plan.gml'), {}, null, null); made.push(plan.id); assert.ok(plan.kind === 'plan' && plan.plan.land === 'DE', 'read under Norway\'s package');
      const model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Huset'); made.push(model.id);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      for (const code of ['NO', 'SE', 'DE']) {
        const de = code === 'DE'; await country.set(code); assert.deepEqual(german.filter((k) => country.shows(k)), de ? german : [], code + ': the table');
        await shell.activate('inhamta'); /** @type {HTMLElement} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-left .dm-list-item')).find((b) => b.textContent.includes(t('import.sources.files'))), 8000, 'Filer')).click();
        const list = await waitFor(() => root.querySelector('.dm-center [data-import-formats]'), 8000, 'the formats'); assert.equal(list.textContent.includes('XPlanArchiv'), de, code + ': in the list of formats'); assert.ok(list.textContent.includes('GeoJSON'), 'the others stand');
        shell.store.set({ selectedId: model.id }); await shell.activate('kontrollera'); await waitFor(() => root.querySelector('.dm-center [data-check-open="designations"]'), 8000, 'the checks');
        assert.equal(!!root.querySelector('.dm-center [data-check-open="germany-check"]'), de, code + ': the German check'); assert.ok(!root.querySelector('[data-country-notice="DE"]'), 'and no notice of it');
        shell.store.set({ selectedId: plan.id }); await shell.activate('bearbeta'); await waitFor(() => root.querySelector('.dm-right [data-plan-about]'), 15000, code + ': the plan shown');
        const line = root.querySelectorAll('.dm-right [data-plan-country="DE"]'); assert.equal(line.length, de ? 0 : 1, code + ': the one line');
        if (!de) assert.ok(line[0].textContent.includes(t('country.DE')) && line[0].querySelector('[data-country-change]'), 'names the package and has the way to it');
        // The checks of the plan's file and the schema files say the same in Kontrollera, where they are (found by hand).
        await shell.activate('kontrollera'); await waitFor(() => root.querySelector('.dm-center [data-kontrollera-kind="plan"], .dm-center [data-kontrollera-kind]'), 15000, code + ': the plan checked'); const there = root.querySelector('.dm-center [data-kontrollera-country="DE"]');
        assert.ok(de ? !there : there && there.textContent.includes(t('country.DE')) && there.querySelector('[data-country-change]'), code + ': the way to the file\'s checks');
        if (de) await waitFor(() => root.querySelector('.dm-center [data-card="xplan-schema"]'), 8000, 'the schema files');
      }
      return 'ok';
    } finally { for (const id of made) await datasets.remove(id); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }), 90000);
})();
