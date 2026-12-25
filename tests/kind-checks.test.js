// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Kontrollera's checks of the kinds that are not tables or IFC models (data/kind-checks, F169 b): a detailed plan's
 * catalogue and structure (outside the boundary, gaps, overlaps: a combination such as BD none, uses apart in height none, a sliver
 * or a small one failed and a larger one said; property areas outside a use, provisions without an area, a designation for two
 * wordings), a comprehensive plan's themes of BFS 2024:2, objects without a category and outside the plan,
 * map layers' geometry (empty, broken, crossing itself, outside the range, clockwise, twice, no CRS), a graph's edges and ids,
 * documents without text and pictures without place or time; then the cards in Kontrollera with a finding opening its object.
 * Own small fixtures only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const E0 = 674000; const N0 = 6580000;
  /** A rectangle in metres from the origin as GeoJSON in degrees. */
  function rect(x0, y0, x1, y1) {
    const geo = D.require('data/geo');
    const ll = (x, y) => geo.swerefToWgs84(E0 + x, N0 + y).map((v) => Math.round(v * 1e9) / 1e9);
    return JSON.stringify({ type: 'Polygon', coordinates: [[ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]] });
  }
  const made = [];
  async function planDataset(name, rows, slag = 'detaljplan', planExtra = {}) {
    const plan = D.require('data/plan');
    const cols = slag === 'oversiktsplan' ? plan.OP_COLUMNS : plan.DP_COLUMNS;
    const meta = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: cols, rows: rows.map((o) => cols.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name]))), meta: { plan: Object.assign({ slag, namn: name, crs: 'EPSG:3006' }, planExtra) } });
    made.push(meta.id);
    return D.require('data/datasets').get(meta.id);
  }
  const keys = (sections) => sections.flatMap((s) => s.findings.map((f) => f.key.replace(/^kindcheck\./, '') + ':' + f.status));
  const findingOf = (sections, key) => sections.flatMap((s) => s.findings).find((f) => f.key === 'kindcheck.' + key);
  const BROKEN = [
    { objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 0, 100, 100) },
    // B over C in a strip half a metre wide along their border: an overlap by mistake (Lantmäteriet's guidance 3.2.5).
    { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', geometri: rect(-10, 0, 50.5, 100) },
    { objektid: 'c', objekttyp: 'anvandning', beteckning: 'C', formulering: 'Centrum', geometri: rect(50, 0, 62, 100) },
    { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', geometri: rect(70, 0, 100, 100) },
    { objektid: 'e1', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 200 m²', geometri: rect(10, 10, 30, 30) },
    { objektid: 'e2', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 300 m²', geometri: rect(110, 10, 120, 20) },
    { objektid: 'x', objekttyp: 'egenskap', beteckning: 'n1', formulering: 'Marklov krävs', geometri: null },
  ];

  test('kind checks: a detailed plan outside its boundary, with a gap, an overlap, a property area outside, a provision without area, a designation twice and no catalogue references', async (assert) => {
    const ds = await planDataset('Prov struktur', BROKEN);
    const res = await D.require('data/kind-checks').run(ds, 'plan');
    const k = keys(res);
    for (const want of ['plan.catalog.missing:warn', 'plan.use.outside:fail', 'plan.gaps:fail', 'plan.overlaps:fail', 'plan.prop.outside:fail', 'plan.placeless:warn', 'plan.designation:fail']) assert.ok(k.includes(want), want + ' in ' + k.join(', '));
    // An area that crosses itself is said, also in a detailed plan (P-1399).
    assert.ok(k.includes('op.invalid.none:ok'), k.join(', ')); const bow = JSON.stringify({ type: 'Polygon', coordinates: [[[15, 59], [15.001, 59.001], [15.001, 59], [15, 59.0008], [15, 59]]] });
    const torn = (await D.require('data/kind-checks').detailedPlan(BROKEN.concat([{ objektid: 'bow', objekttyp: 'egenskap', beteckning: 'b', formulering: 'Prov', geometri: bow }]), { plan: {} })).flatMap((s) => s.findings).find((f) => f.key === 'kindcheck.op.invalid');
    assert.ok(torn && torn.status === 'warn' && torn.count === 1 && torn.objects[0].objektid === 'bow' && torn.objects[0].label.includes(D.t('kindcheck.op.invalid.crossed')), JSON.stringify(torn)); assert.deepEqual(torn.requirements, ['DP-Krav-0018'], 'the requirement of a boundary that crosses itself');
    assert.deepEqual(findingOf(res, 'plan.use.outside').objects.map((o) => o.objektid), ['b'], 'B goes outside');
    assert.deepEqual(findingOf(res, 'plan.prop.outside').objects.map((o) => o.objektid), ['e2'], 'the second e1 outside the uses');
    // Each finding that answers to a requirement of the national specification has its id, as the server's check names them (P-531).
    const ids = (r, key) => findingOf(r, key).requirements;
    assert.deepEqual([ids(res, 'plan.use.outside'), ids(res, 'plan.gaps'), ids(res, 'plan.placeless'), ids(res, 'plan.catalog.missing'), ids(res, 'plan.designation')], [['DP-0003'], ['DP-0002'], ['DP-Krav-0003'], ['DP-Krav-0017'], []]);
    assert.deepEqual(ids(res, 'plan.overlaps'), ['DP-Krav-0013', 'DP-Krav-0014'], 'either, when the day the plan began is not known');
    const begun = async (day, land) => D.require('data/kind-checks').detailedPlan(BROKEN, { plan: { datumPaborjat: day, land } });
    assert.deepEqual([ids(await begun('2021-12-31'), 'plan.overlaps'), ids(await begun('2022-01-01'), 'plan.overlaps')], [['DP-Krav-0014'], ['DP-Krav-0013']]);
    assert.ok(!ids(await begun('', 'NO'), 'plan.gaps'), 'a plan of another country answers to none');
    const known = new Set(D.require('data/natspec-dp').REQUIREMENTS.map((r) => r.id));
    for (const f of res.flatMap((s) => s.findings)) for (const id of f.requirements) assert.ok(known.has(id), id);
    assert.ok(findingOf(res, 'plan.gaps').params.share > 5, 'the gap between C and GATA: ' + findingOf(res, 'plan.gaps').params.share);
    assert.deepEqual(findingOf(res, 'plan.overlaps').objects.map((o) => o.objektid).sort(), ['b', 'c'], 'B and C overlap');
    assert.deepEqual(findingOf(res, 'plan.designation').objects.map((o) => o.objektid).sort(), ['e1', 'e2'], 'e1 for two wordings');
    // The structure as the plan editor reads it while drawing (B-105 c), with fewer points: the same objects.
    const live = D.require('data/kind-checks').planStructure(BROKEN, 1000);
    assert.deepEqual([live.boundary, live.outside.map((r) => r.objektid), live.overlaps.map((p) => p.map((r) => r.objektid).sort()), live.propsOutside.map((r) => r.objektid)], [true, ['b'], [['b', 'c']], ['e2']], 'outside, overlapping and outside the uses');
    assert.ok(live.gaps > 5, 'the gap: ' + live.gaps);
    // The same plan put right passes the structure.
    const good = await planDataset('Prov rätt', [BROKEN[0], Object.assign({}, BROKEN[1], { geometri: rect(0, 0, 60, 100) }), Object.assign({}, BROKEN[3], { geometri: rect(60, 0, 100, 100) }), BROKEN[4]]);
    const ok = keys(await D.require('data/kind-checks').run(good, 'plan'));
    for (const want of ['plan.use.inside:ok', 'plan.nogaps:ok', 'plan.prop.inside:ok', 'plan.designation.ok:ok']) assert.ok(ok.includes(want), want + ' in ' + ok.join(', '));
    assert.ok(!ok.some((x) => /:fail$/.test(x)), 'nothing fails');
    return 'ok';
  }, 30000);

  test('kind checks: uses on one geometry are a combination, uses apart in height do not overlap, a sliver fails and a larger overlap is said (Lantmäteriet 3.2.4–3.2.5)', async (assert) => {
    const kc = D.require('data/kind-checks');
    const base = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 0, 100, 100) }];
    const use = (id, beteckning, geometri, extra = {}) => Object.assign({ objektid: id, objekttyp: 'anvandning', beteckning, formulering: beteckning, geometri }, extra);
    const pairs = (list) => list.map((p) => p.map((r) => r.objektid).sort().join('+')).sort();
    // B and D on one geometry, beside GATA: one area BD, no overlap.
    let st = kc.planStructure(base.concat([use('b', 'B', rect(0, 0, 60, 100)), use('d', 'D', rect(0, 0, 60, 100)), use('g', 'GATA', rect(60, 0, 100, 100))]));
    assert.deepEqual([st.uses, pairs(st.overlaps), pairs(st.shared), st.gaps], [2, [], [], 0], 'BD and GATA');
    // The same geometry written another way (spacing and key order) is still the same area.
    const other = JSON.stringify({ coordinates: JSON.parse(rect(0, 0, 60, 100)).coordinates, type: 'Polygon' }).replace(/,/g, ', ');
    st = kc.planStructure(base.concat([use('b', 'B', rect(0, 0, 60, 100)), use('d', 'D', other), use('g', 'GATA', rect(60, 0, 100, 100))]));
    assert.deepEqual([st.uses, pairs(st.overlaps), pairs(st.shared)], [2, [], []], 'the text of the geometry aside');
    // A sliver along the border (0,5 m × 100 m) fails; so does a small one (2 m × 2 m).
    st = kc.planStructure(base.concat([use('b', 'B', rect(0, 0, 60.5, 100)), use('g', 'GATA', rect(60, 0, 100, 100))]));
    assert.deepEqual([pairs(st.overlaps), pairs(st.shared)], [['b+g'], []], 'a sliver is unintended');
    st = kc.planStructure(base.concat([use('b', 'B', rect(0, 0, 60, 100)), use('g', 'GATA', rect(60, 0, 100, 100)), use('p', 'PARK', rect(58, 49, 62, 51))]), 1000);
    assert.deepEqual(pairs(st.overlaps), ['b+p', 'g+p'], 'a small overlap is unintended, also with the editor\'s fewer points');
    // A larger partial overlap is said, not failed.
    st = kc.planStructure(base.concat([use('b', 'B', rect(0, 0, 70, 100)), use('c', 'C', rect(40, 0, 100, 100))]));
    assert.deepEqual([pairs(st.overlaps), pairs(st.shared)], [[], ['b+c']], 'they hold together there');
    // GATA up to +5 and B from +5 over it: apart in height, no overlap; with heights that meet, an overlap again.
    st = kc.planStructure(base.concat([use('g', 'GATA', rect(0, 0, 100, 100), { overkant: 5 }), use('b', 'B', rect(0, 0, 100, 60), { underkant: 5 })]));
    assert.deepEqual([pairs(st.overlaps), pairs(st.shared)], [[], []], 'vertically apart');
    st = kc.planStructure(base.concat([use('g', 'GATA', rect(0, 0, 100, 100), { overkant: 8 }), use('b', 'B', rect(0, 0, 100, 60), { underkant: 5 })]));
    assert.deepEqual(pairs(st.shared), ['b+g'], 'heights that meet');
    // In Kontrollera: the larger overlap a warning, the sliver a failure.
    const ds = await planDataset('Prov överlapp', base.concat([use('b', 'B', rect(0, 0, 70, 100)), use('c', 'C', rect(40, 0, 99.6, 100)), use('g', 'GATA', rect(99.5, 0, 100, 100))]));
    const k = keys(await kc.run(ds, 'plan'));
    assert.ok(k.includes('plan.overlaps.shared:warn') && k.includes('plan.overlaps:fail'), k.join(', '));
    return 'ok';
  }, 30000);

  test('kind checks: slivers along borders drawn twice and uses narrower than a metre are named, shared borders and wide gaps are not (P-418)', async (assert) => {
    const kc = D.require('data/kind-checks');
    const use = (id, geometri) => ({ objektid: id, objekttyp: 'anvandning', beteckning: id.toUpperCase(), formulering: id, geometri });
    const run = async (uses) => (await kc.detailedPlan([{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 0, 100, 100) }].concat(uses), { plan: { land: 'DK' } })).find((s) => s.id === 'structure').findings;
    const of = (list, key) => { const f = list.find((x) => x.key === 'kindcheck.plan.' + key); return f ? [f.params, f.objects.map((o) => o.objektid).sort()] : null; };
    let list = await run([use('b', rect(0, 0, 60, 100)), use('g', rect(60.2, 0, 100, 100))]);
    assert.deepEqual(of(list, 'slivers'), [{ n: 1, cm: 20 }, ['b', 'g']], 'a gap of 20 cm: ' + JSON.stringify(list));
    list = await run([use('b', rect(0, 0, 60, 100)), use('g', rect(60, 0, 100, 99.7))]);
    assert.deepEqual(of(list, 'slivers'), [{ n: 1, cm: 30 }, ['dp', 'g']], 'a gap to the plan\'s boundary');
    list = await run([use('b', rect(0, 0, 60, 100)), use('g', rect(60, 0, 100, 100))]);
    assert.ok(of(list, 'slivers.ok') && !of(list, 'slivers') && !of(list, 'narrow'), 'a shared border');
    list = await run([use('b', rect(0, 0, 60, 100)), use('g', rect(60, 0, 60.6, 100)), use('c', rect(60.6, 0, 100, 100))]);
    assert.deepEqual([of(list, 'slivers'), of(list, 'narrow')], [null, [{ n: 1 }, ['g']]], 'a use of 60 cm is no sliver between the others, but narrow');
    return 'ok';
  }, 30000);

  test('kind checks: a comprehensive plan\'s themes of BFS 2024:2, an object without category and one outside the plan', async (assert) => {
    const ds = await planDataset('Prov ÖP', [
      { objektid: 'pg', tema: 'plangeometri', innehallstyp: 'Plangeometri', geometri: rect(0, 0, 100, 100) },
      { objektid: 'u', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometri: rect(10, 10, 50, 50) },
      { objektid: 'o', tema: 'omrade', innehallstyp: '', namn: 'Utan kategori', geometri: rect(60, 60, 70, 70) },
      { objektid: 'r', tema: 'riksintressen', innehallstyp: 'Naturvård', geometri: rect(80, 80, 140, 140) },
    ], 'oversiktsplan');
    const res = await D.require('data/kind-checks').run(ds, 'plan');
    const themes = res.find((s) => s.id === 'themes').findings;
    assert.equal(themes.length, 15, 'the fifteen themes of the regulation\'s tables');
    assert.ok(themes.some((f) => f.key === 'kindcheck.op.theme.present' && f.params.n === 1 && f.params.law === '3 kap. 3 §'), 'land use present');
    assert.ok(themes.some((f) => f.key === 'kindcheck.op.theme.missing' && f.status === 'info' && f.params.law === '3 kap. 2 §'), 'utvecklingsinriktning said missing');
    assert.deepEqual(findingOf(res, 'op.nocategory').objects.map((o) => o.objektid), ['o'], 'the object without category');
    assert.deepEqual(findingOf(res, 'op.outside').objects.map((o) => o.objektid), ['r'], 'the national interest outside the plan');
    return 'ok';
  }, 30000);

  test('kind checks: the county administrative board\'s review statement by the plan\'s stage, files, objections and answers (P-379)', async (assert) => {
    const { check } = D.require('data/plan-statement');
    const area = (objektid) => ({ objektid, tema: 'lansstyrelsensinvandning' });
    const section = (typ, objekt) => ({ typ, rubrik: '', avsnitt: 'a', objekt });
    const keys = (p) => check(Object.assign({ stage: 'lagakraft', files: [], sections: [], areas: [] }, p)).map((f) => f.status + ' ' + f.key.replace('kindcheck.op.statement.', '') + (f.rows.length ? ' ' + f.rows.map((r) => r.objektid) : ''));
    assert.deepEqual(keys({ stage: 'samrad' }), [], 'nothing to present before the review');
    assert.deepEqual(keys({ stage: 'granskning' }), ['info nofile', 'info none']); assert.deepEqual(keys({}), ['warn nofile', 'info none'], 'missing from an adopted plan');
    for (const name of ['bilagor/Granskningsyttrande 2024.pdf', 'Länsstyrelsens yttrande.pdf', 'Yttrande_fran_Lansstyrelsen.docx']) assert.deepEqual(keys({ files: ['plan.gpkg', name] }), ['ok file', 'info none'], name);
    assert.deepEqual(keys({ files: ['Yttrande från Trafikverket.pdf'] }), ['warn nofile', 'info none'], 'another\'s statement');
    const gy = { files: ['granskningsyttrande.pdf'] };
    const objection = section('Länsstyrelsens invändning', ['{A}', 'B']); const answer = section('Kommentar på länsstyrelsens invändning', ['a']);
    assert.deepEqual(keys(Object.assign({ areas: [area('a'), area('b'), area('c')], sections: [objection] }, gy)), ['ok file', 'warn areas.silent c', 'info noanswer a,b,c']);
    assert.deepEqual(keys(Object.assign({ areas: [area('a'), area('b')], sections: [objection, answer] }, gy)), ['ok file', 'ok areas.told', 'info areas.open b']);
    assert.deepEqual(keys(Object.assign({ areas: [area('a')], sections: [objection, answer] }, gy)), ['ok file', 'ok areas.told', 'ok answered']);
    const ds = await planDataset('Prov ÖP med invändning', [{ objektid: 'x', tema: 'lansstyrelsensinvandning', innehallstyp: 'Riksintresse', geometri: rect(0, 0, 10, 10) }], 'oversiktsplan');
    const part = (await D.require('data/kind-checks').run(ds, 'plan')).find((s) => s.id === 'statement');
    assert.deepEqual(part.findings.filter((f) => f.count).map((f) => [f.key, f.objects[0].objektid]), [['kindcheck.op.statement.areas.silent', 'x'], ['kindcheck.op.statement.noanswer', 'x']], 'in the plan\'s checks, with the area to open');
    return 'ok';
  }, 30000);

  test('kind checks: a comprehensive plan against the ÖP catalogue in force when it began', async (assert) => {
    const opc = D.require('data/op-catalog');
    const cat = await opc.load();
    assert.ok(cat.versions.length >= 8 && cat.versions[0].version === '0.1', 'every version, oldest first');
    assert.equal(cat.versions[opc.versionAt(cat.versions, '2026-12-13')].version, '2.3', 'the day before 2.4 was published');
    assert.equal(cat.versions[opc.versionAt(cat.versions, '2026-12-14')].version, '2.4', '2.4 from the day it was published');
    assert.equal(cat.versions[opc.versionAt(cat.versions, '2026-06-10')].version, '2.1', 'the last published on or before the day');
    assert.equal(cat.versions[opc.versionAt(cat.versions, '2020-01-01')].version, '0.1', 'before the first, the first');
    const SKV = 'Särskilt värdefulla byggnadsverk, allmänna platser och bebyggelseområden';
    const rows = [
      { objektid: 'pg', tema: 'plangeometri', innehallstyp: 'Plangeometri', geometri: rect(0, 0, 100, 100) },
      { objektid: 'u', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometri: rect(10, 10, 50, 50) },
      { objektid: 's', tema: 'sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden', innehallstyp: SKV, geometri: rect(20, 20, 30, 30) },
      { objektid: 'x', tema: 'omrade', innehallstyp: 'Påhittad typ', geometri: rect(60, 60, 70, 70) },
    ];
    const section = async (extra) => (await D.require('data/kind-checks').run(await planDataset('Prov ÖP-katalog', rows, 'oversiktsplan', extra), 'plan')).find((s) => s.id === 'catalog');
    const f = (sec, key) => sec.findings.find((x) => x.key === 'kindcheck.op.catalog.' + key);
    const in21 = await section({ datumPaborjat: '2026-06-10' });
    assert.equal(f(in21, 'version').params.version, '2.1');
    assert.equal(f(in21, 'version').params.newest, cat.versions[cat.versions.length - 1].version);
    assert.deepEqual(f(in21, 'renamed').objects.map((o) => o.objektid), ['s'], 'renamed in the version in force');
    assert.ok(f(in21, 'renamed').objects[0].label.includes('Särskilt värdefull kulturmiljö'), 'with its name there');
    assert.deepEqual(f(in21, 'unknown').objects.map((o) => o.objektid), ['x'], 'in no version');
    assert.equal(f(in21, 'unknown').status, 'fail');
    const in02 = await section({ datumPaborjat: '2024-06-01' });
    assert.equal(f(in02, 'version').params.version, '0.2');
    assert.deepEqual(f(in02, 'later').objects.map((o) => o.objektid).sort(), ['pg', 's'], 'came later than 0.2');
    assert.ok(f(in02, 'later').objects.find((o) => o.objektid === 'pg').label.includes('2.0'), 'with the version it came in');
    const newest = await section({});
    assert.ok(f(newest, 'version.nodate'), 'without a day, the newest');
    const scanned = await section({ datumPaborjat: '2024-06-01', digitaltUrsprung: false });
    assert.deepEqual([f(scanned, 'version.nodate'), f(scanned, 'version.undigital').params.started], [undefined, '2024-06-01'], 'a day that is there is never said to be missing (G679)');
    assert.equal(f(newest, 'renamed'), undefined, 'the newest has the name again');
    const nordic = await planDataset('Prov ÖP Danmark', rows, 'oversiktsplan', { land: 'DK' });
    assert.ok(!(await D.require('data/kind-checks').run(nordic, 'plan')).some((s) => s.id === 'catalog'), 'not for a plan from another country');
    return 'ok';
  }, 30000);

  test('kind checks: a comprehensive plan\'s links to sections of the types OP-048 and OP-050 ask for, before its delivery (P-390)', async (assert) => {
    const op = await D.ensure(['plan'], () => D.require('data/op-sections-check'));
    const rows = [
      { objektid: 'pg', tema: 'plangeometri', innehallstyp: 'Plangeometri', geometri: rect(0, 0, 100, 100) },
      { objektid: 'Use-1', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometri: rect(10, 10, 50, 50) },
      { objektid: 'ri', tema: 'riksintressen', innehallstyp: 'Naturvård', geometri: rect(20, 20, 30, 30) },
      { objektid: 'mkn', tema: 'miljokvalitetsnormer', innehallstyp: 'Vatten', geometri: rect(20, 20, 30, 30) },
      { objektid: 'omr', tema: 'omrade', innehallstyp: 'Område', geometri: rect(60, 60, 70, 70) },
    ];
    const ids = (r) => r.map((x) => [x.id, x.tried, x.missing.map((o) => o.objektid), x.untyped.map((o) => o.objektid)]);
    assert.deepEqual(ids(op.check(rows, [])), [['OP-048', 2, ['Use-1', 'mkn'], []], ['OP-050', 2, ['ri', 'mkn'], []]], 'an area and the plan itself are asked for nothing');
    const link = (objektid, typ) => ({ objektid, typ });
    assert.deepEqual(ids(op.check(rows, [link('{USE-1}', '56D85084-B9D9-43C4-8243-1FBD3B6D3205'), link('mkn', 'ställningstagande'), link('ri', ''), link('', 'Beskrivning')])),
      [['OP-048', 2, [], []], ['OP-050', 2, ['ri', 'mkn'], ['ri']]], 'the id with braces, the type by the catalogue\'s id or name; the whole plan is no object');
    assert.deepEqual([{ digitaltUrsprung: true, status: 'Antagen' }, { digitaltUrsprung: true, status: 'Samråd' }, { status: 'Fastställd som aktuell' }, { digitaltUrsprung: false, status: 'Antagen' }, null].map(op.applies), ['yes', 'later', 'origin', 'no', 'later']);
    const ds = await planDataset('Prov ÖP-text', rows, 'oversiktsplan', { digitaltUrsprung: true, status: 'Antagen' });
    const engine = (await D.require('data/datasets').ensureOpen(ds.id)).engine;
    await engine.exec('create table if not exists _sections (avsnitt text, dokument text, rubrik text, text text, typ text, ordning integer)');
    await engine.exec('create table if not exists _section_links (avsnitt text, objektid text, dokument text, typ text, kalla text)');
    await engine.exec("insert into _sections values ('S1', 'plan.docx', 'Bostäder', 'Text', 'Ställningstagande', 0)");
    await engine.exec("insert into _section_links values ('S1', 'use-1', 'plan.docx', '', 'modell')");
    const own = (await D.require('data/kind-checks').run(ds, 'plan')).find((s) => s.id === 'sections').findings;
    assert.deepEqual(own.map((f) => [f.status, f.params.rule, f.params.n, f.objects.map((o) => o.objektid)]), [['fail', 'OP-048', 1, ['mkn']], ['fail', 'OP-050', 2, ['ri', 'mkn']]], 'the type of the section where the link has none');
    const said = await op.note(ds.id);
    assert.ok(/^2 /.test(said) && !/opsections/.test(said), said);
    const abroad = await planDataset('Prov ÖP-text DK', rows, 'oversiktsplan', { land: 'DK' });
    assert.deepEqual([await op.run(abroad.id), await op.note(abroad.id)], [null, '']);
    return 'ok';
  }, 30000);

  test('kind checks: map layers\' geometries, the same twice, a layer without coordinate system; a graph\'s edges and ids; documents and pictures', async (assert) => {
    const kc = D.require('data/kind-checks');
    const sq = (x, y, d, cw) => { const r = [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]; return JSON.stringify({ type: 'Polygon', coordinates: [cw ? r.slice().reverse() : r] }); };
    const rows = [
      { lager: 'a', objektid: '1', geometri: sq(15, 59, 0.01) },
      { lager: 'a', objektid: '2', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15, 59], [15.01, 59.01], [15.01, 59], [15, 59.01], [15, 59]]] }) },
      { lager: 'a', objektid: '3', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15, 59], [15.01, 59], [15.01, 59.01]]] }) },
      { lager: 'a', objektid: '4', geometri: '' },
      { lager: 'b', objektid: '5', geometri: JSON.stringify({ type: 'Point', coordinates: [674000, 6580000] }) },
      { lager: 'b', objektid: '6', geometri: sq(16, 60, 0.01, true) },
      { lager: 'a', objektid: '7', geometri: sq(15, 59, 0.01) },
    ];
    const res = await kc.layers({ layers: { lager: [{ namn: 'a', titel: 'Ytor', crs: 'EPSG:3006' }, { namn: 'b', titel: 'Punkter', crs: '' }] } }, rows);
    const ids = (key) => findingOf(res, key).objects.map((o) => o.objektid).sort();
    assert.deepEqual(ids('layers.crossing'), ['2'], 'a bow tie');
    assert.deepEqual(ids('layers.broken'), ['3'], 'an open ring of three points');
    assert.deepEqual(ids('layers.empty'), ['4'], 'no geometry');
    assert.deepEqual(ids('layers.range'), ['5'], 'metres where degrees belong');
    assert.deepEqual(ids('layers.clockwise'), ['6'], 'clockwise, as a note');
    assert.equal(findingOf(res, 'layers.clockwise').status, 'info');
    assert.deepEqual(ids('layers.duplicates'), ['1', '7'], 'the same square twice in a');
    assert.ok(findingOf(res, 'layers.nocrs').params.names === 'Punkter', 'the layer without coordinate system');
    // A graph: an edge to a node that is not there, a node without edges, an id twice.
    const meta = await D.require('data/dataset-files').createDataset({ name: 'Prov graf', kind: 'graph', columns: [{ name: 'id', type: 'text' }, { name: 'etikett', type: 'text' }, { name: 'namn', type: 'text' }, { name: 'egenskaper', type: 'text' }],
      rows: [['a', 'Person', 'Anna', '{}'], ['b', 'Person', 'Bo', '{}'], ['c', 'Person', 'Ensam', '{}'], ['b', 'Person', 'Bo igen', '{}']] });
    made.push(meta.id);
    const handle = await D.require('data/datasets').ensureOpen(meta.id);
    await handle.engine.run('create table if not exists _edges (id text, kalla text, mal text, typ text, egenskaper text)');
    await handle.engine.run("insert into _edges values ('e1', 'a', 'b', 'KÄNNER', '{}'), ('e2', 'a', 'z', 'KÄNNER', '{}')");
    const g = await kc.run(await D.require('data/datasets').get(meta.id), 'graph');
    assert.deepEqual(findingOf(g, 'graph.dangling').objects.map((o) => o.id), ['a'], 'the edge to z, from a');
    assert.deepEqual(findingOf(g, 'graph.isolated').objects.map((o) => o.id), ['c'], 'the lonely node');
    assert.deepEqual(findingOf(g, 'graph.ids').objects.map((o) => o.id), ['b'], 'b twice');
    // Documents: a page without text and a document without any; pictures without place or time.
    const docs = kc.documents({ documents: [{ name: 'a.pdf', pages: 3 }, { name: 'b.pdf', pages: 1 }] }, [{ dokument: 'a.pdf', sida: 1, text: 'Hej' }, { dokument: 'a.pdf', sida: 3, text: 'Då' }]);
    assert.deepEqual(findingOf(docs, 'document.pages').objects.map((o) => o.label), ['a.pdf, 2'], 'page 2');
    assert.deepEqual(findingOf(docs, 'document.notext').objects.map((o) => o.dokument), ['b.pdf'], 'b without text');
    const pics = kc.images([{ fil: 'a.jpg', lat: 59.3, lon: 18, datum: '2026-05-01T10:00:00' }, { fil: 'b.jpg', lat: null, lon: null, datum: '' }]);
    assert.deepEqual([findingOf(pics, 'images.noplace').objects.map((o) => o.fil), findingOf(pics, 'images.notime').objects.map((o) => o.fil)], [['b.jpg'], ['b.jpg']]);
    return 'ok';
  }, 30000);

  test('kind checks: Kontrollera shows a plan\'s checks as cards, a chosen finding in the inspector, and its object opens in the plan view', async (assert) => {
    const ds = await planDataset('Prov kort', BROKEN);
    const sparse = await planDataset('Prov kort ÖP', [{ objektid: 'u', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometri: rect(0, 0, 50, 50) }], 'oversiktsplan');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the plan in the store');
      // Themes that are missing are told with their number, never as nothing found; and what is one is said of one.
      shell.store.set({ selectedId: sparse.id }); shell.activate('kontrollera');
      const themes = await waitFor(() => root.querySelector('.dm-center [data-card="kind-themes"]'), 20000, 'the themes'); const said = D.t('kindcheck.missing', { n: 14, all: 15 });
      assert.ok(themes.textContent.includes(said) && !themes.textContent.includes(D.t('kindcheck.none')), themes.textContent);
      assert.equal(root.querySelector('.dm-center').textContent.includes('Alla 1 '), false, 'one is not all');
      shell.store.set({ selectedId: ds.id });
      shell.activate('kontrollera');
      const box = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-kind="plan"]'), 20000, 'the plan\'s checks');
      assert.ok(box.querySelector('[data-card="kind-catalog"]') && box.querySelector('[data-card="kind-structure"]'), 'a card for the catalogue and one for the structure');
      assert.ok(!/\d\.\d+ ?%/.test(box.textContent), 'the shares are written with the language\'s decimal sign');
      /** @type {any} */ (box.querySelector('[data-kindcheck-finding="kindcheck.plan.use.outside"]')).click();
      const chosen = await waitFor(() => root.querySelector('.dm-right [data-kindcheck-chosen="kindcheck.plan.use.outside"]'), 5000, 'the finding in the inspector');
      assert.ok(/DP-0003/.test(box.textContent) || /DP-0003/.test(root.querySelector('.dm-center').textContent), 'the requirement\'s id beside the finding');
      const rule = chosen.querySelector('[data-kindcheck-requirement="DP-0003"]');
      assert.ok(rule && rule.textContent.includes('10 cm'), 'the requirement in words: ' + (rule && rule.textContent));
      const obj = /** @type {any} */ (chosen.querySelector('[data-kindcheck-object]'));
      assert.ok(obj && /B/.test(obj.textContent), 'its object: ' + (obj && obj.textContent));
      obj.click();
      await waitFor(() => shell.store.get().mode === 'bearbeta' && shell.store.get().selectedId === ds.id, 5000, 'the plan in Bearbeta');
      await waitFor(() => root.querySelector('.dm-plan-view[data-plan-picked="1"]'), 20000, 'B chosen on the plan map');
      return 'ok';
    } finally { root.remove(); }
  }, 60000);

  test('kind checks: cleanup', async () => {
    for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {});
    return 'ok';
  });
})();
