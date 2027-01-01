// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a building checked against a detailed plan (data/plan-check, ui/kinds/plan-check-card, F169 d): the model's place from
 * IfcMapConversion or IfcSite, the building area per SS 21054 as far as the model allows (F170 b), and the checks of placement (kvartersmark, allmän plats, prickmark,
 * outside the plan), height (over the ground, over the zero plane) and building area, passing and failing; then a small IFC model
 * with a map conversion checked in Kontrollera's card and shown in the plan's 3D view. The place's basis (data/plan-basis, PLAN 25
 * step 8 P1 a): detaljplan, områdesbestämmelser, ingen plan and okänt, the plans that do not apply, the comprehensive plan as
 * guidance, and the person's confirmation of no plan kept in the model's dataset. The plan under a storey in plan
 * (data/plan-underlay, P1 b): the georeference inverted, the plan's boundary, uses and prickmark carried into the model's own
 * coordinates, drawn and snapped to in the storey's plan, and hidden and shown again. The building right meter (data/plan-meter,
 * P1 c): the change set's walls and slabs as parts, the distances to the plan's boundary and prickmark, the limits, and the meter
 * under the plan with the same numbers as the card. The plan at the place (data/plan-site, P1 d): the plan's height volumes in the
 * model's coordinates, the ground from a stubbed terrain model in the model's heights, and both in the model's 3D view, with the
 * card measuring over that ground. The workspace's map layers under the storey (data/site-layers, P1 e): property boundaries and
 * buildings near the model in its coordinates, with the source's accuracy, chosen in the line under the plan and snapped to. Own test
 * data only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('dataspatium.theme', 'planBuildings');
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** The plan's origin in SWEREF 99 TM. */
  const E0 = 674000; const N0 = 6580000;
  /** A rectangle in metres from the origin as a GeoJSON polygon in degrees. */
  function rect(x0, y0, x1, y1) {
    const geo = D.require('data/geo');
    const ll = (x, y) => geo.swerefToWgs84(E0 + x, N0 + y).map((v) => Math.round(v * 1e9) / 1e9);
    return JSON.stringify({ type: 'Polygon', coordinates: [[ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]] });
  }
  /** The plan: B on kvartersmark (0–60), GATA (60–100), nockhöjd 8 m and byggnadsarea 200 m² in B, prickmark (30–60), +20,0. */
  const ROWS = () => [
    { objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 0, 100, 100) },
    { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', farg: 'gul', geometri: rect(0, 0, 60, 100) },
    { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: rect(60, 0, 100, 100) },
    { objektid: 'h', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 8 meter', kategori: 'Höjd på byggnadsverk', varde: '8', vardetyp: 'max', enhet: 'meter', geometri: rect(0, 0, 60, 100) },
    { objektid: 'e', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 200 m²', kategori: 'Utnyttjandegrad', varde: '200', enhet: 'kvadratmeter', geometri: rect(0, 0, 30, 50) },
    { objektid: 'p', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', geometri: rect(30, 0, 60, 100) },
    { objektid: 'z', objekttyp: 'egenskap', beteckning: 'h2', formulering: 'Högsta totalhöjd är +20,0 meter över nollplanet', kategori: 'Höjd på byggnadsverk', varde: '20', enhet: 'meter', geometri: rect(0, 0, 60, 100) },
  ].map((o) => Object.assign({ objekttyp: '', beteckning: '', formulering: '', katalogreferens: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null, farg: '' }, o));
  /** A box [x0..x1] × [y0..y1] × [z0..z1] as its twelve triangles, flat x, y, z. */
  function boxTris(x0, y0, x1, y1, z0, z1) {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const faces = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 6, 2], [1, 5, 6], [2, 7, 3], [2, 6, 7], [3, 4, 0], [3, 7, 4]];
    return faces.flatMap((f) => f.flatMap((i) => c[i]));
  }
  /** A building of one box standing on the ground, h metres high. */
  const box = (x0, y0, x1, y1, h) => [{ tris: boxTris(x0, y0, x1, y1, 0, h) }];
  const place = (z0) => ({ toTM: (x, y) => [E0 + x, N0 + y], z0 });
  const status = (res, check, id) => { const f = res.findings.find((x) => x.check === check && (!id || (x.rows[0] && x.rows[0].objektid === id))); return f ? f.status : 'none'; };

  /**
   * The model view's storey in plan, used as the select Vy was: the bar's storey menu chooses the storey and the tab 2D shows it
   * (F586 a); the value '' is the tab 3D. @param {Element} root
   */
  function storeyView(root) {
    let value = '';
    const menu = () => /** @type {any} */ (root.querySelector('[data-model-tools-storey]'));
    return {
      get options() { const m = menu(); return [{ value: '', label: '3D' }].concat(m ? m.items().filter((x) => !x.separator && x.id !== 'new').map((x) => ({ value: x.id, label: x.id })) : []); },
      get value() { return value; },
      set value(v) { value = v; },
      dispatchEvent() {
        if (value) menu().items().find((x) => x.id === value).onSelect();
        root.querySelector('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: value ? 'model:2d' : 'model:3d' } }));
        return true;
      },
    };
  }
  test('plan check: the model\'s place from IfcMapConversion (turned and scaled) or IfcSite, the convex hull and the building drawn from above', async (assert) => {
    const pc = D.require('data/plan-check');
    const conv = (a, b, h) => `#1=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#2=IFCMAPCONVERSION(#9,#1,${E0}.,${N0}.,${h},${a},${b},1.);`;
    const p = pc.placementOf(conv('1.', '0.', '12.5'));
    assert.deepEqual([p.from, p.toTM(3, 4), p.z0], ['map', [E0 + 3, N0 + 4], 12.5], 'eastings and northings plus the model\'s point, and the height of Z = 0');
    const turned = pc.placementOf(conv('0.', '1.', '$'));
    const q = turned.toTM(1, 0);
    assert.ok(Math.abs(q[0] - E0) < 1e-6 && Math.abs(q[1] - (N0 + 1)) < 1e-6 && turned.z0 === null, 'the X axis to the north: ' + q);
    const site = pc.placementOf("#5=IFCSITE('x',$,'Tomten',$,$,$,$,$,.ELEMENT.,(59,20,0,0),(18,0,0,0),14.,$,$);");
    const o = site.toTM(0, 0); const geo = D.require('data/geo');
    const back = geo.swerefToWgs84(o[0], o[1]);
    assert.ok(site.from === 'site' && site.z0 === 14 && Math.abs(back[0] - 18) < 1e-6 && Math.abs(back[1] - (59 + 20 / 60)) < 1e-6, 'the site\'s latitude, longitude and elevation');
    assert.equal(pc.placementOf("#5=IFCSITE('x',$,'Tomten',$,$,$,$,$,.ELEMENT.,$,$,$,$,$);"), null, 'no georeference');
    const named = pc.placementOf("#5=IFCSITE('x',$,'Tomt; etapp 2',$,$,$,$,$,.ELEMENT.,(59,20,0,0),(18,0,0,0),14.,$,$);"); assert.ok(named && named.from === 'site' && named.z0 === 14, 'a semicolon in the name (P-1507)');
    // A name or a description may hold a semicolon and an apostrophe, and even what looks like an end (P-1618).
    const odd = (/** @type {string} */ text) => { const p = pc.placementOf(text); const q = D.require('data/sun').placeIn(text, null); return [p && p.from, p && p.z0, q && Math.round(q.lat * 1000), q && q.lon]; };
    for (const name of ["Kvarnen; etapp 2", "Ola''s tomt); del 3", ";"]) assert.deepEqual(odd(`#5=IFCSITE('x',$,'${name}','a;b',$,$,$,$,.ELEMENT.,(59,20,0,0),(18,0,0,0),14.,$,$);`), ['site', 14, 59333, 18], name);
    const phased = conv('1.', '0.', '12.5').replace(/\$/, "'Skede; ett'"); assert.ok(pc.placementOf(phased), 'the map conversion beside it is read as before');
    const hull = pc.hull([[0, 0], [4, 0], [4, 3], [0, 3], [2, 1], [1, 2]]);
    assert.equal(Math.abs(D.require('data/plan-geometry').ringArea(hull)), 12, 'the hull of a rectangle with points inside');
    const b = await pc.buildingOf(box(10, 10, 22, 18, 9), place(10));
    // A road beside the house, with its line, its layers, rails and kerbs, is no building: the area is the house's alone, on the same grid (G425, G426).
    const house = box(10, 10, 22, 18, 9).map((p) => Object.assign(p, { kind: 'IfcWall' })); const strip = (kind, y) => ({ kind, tris: boxTris(-40, y, 60, y + 6, 0, 0.3) });
    const road = ['IfcCourse', 'IFCRAIL', 'IfcKerb', 'IfcAlignment', 'IfcAlignmentSegment', 'IfcTrackElement', 'IfcEarthworksFill', 'IfcReferent'].map((k, i) => strip(k, 20 + i)); const near = [strip('IfcRailing', 40), strip('IfcSlab', 50)];
    assert.deepEqual(pc.builtOf(house.concat(road, near)), house.concat(near), 'what belongs to a building');
    assert.equal((await pc.buildingOf(pc.builtOf(house.concat(road)), place(10))).area, b.area);
    assert.deepEqual([b.area, b.height, b.baseAbs, b.topAbs], [96, 9, 10, 19], 'area, height and absolute heights');
    return 'ok';
  });

  test('plan check: on kvartersmark, too high, on prickmark, on allmän plats, outside the plan, over the zero plane and the building area, passing and failing', async (assert) => {
    const pc = D.require('data/plan-check');
    const rows = ROWS();
    // In B, 9 m against nockhöjd 8 m, 96 m² against 200 m², +19 against +20.
    let res = pc.check(await pc.buildingOf(box(10, 10, 22, 18, 9), place(10)), rows);
    assert.deepEqual([status(res, 'use', 'b'), status(res, 'height', 'h'), status(res, 'area', 'e'), status(res, 'absolute', 'z'), status(res, 'prick'), status(res, 'outside')], ['ok', 'fail', 'ok', 'ok', 'none', 'none'], 'too high, the rest passes');
    const h = res.findings.find((f) => f.check === 'height');
    assert.deepEqual([h.value, h.limit, h.ground, h.text], [9, 8, 'model', 'h₁ Högsta nockhöjd är 8 meter'], 'the numbers, the ground assumed and the provision');
    assert.equal(res.ground.from, 'model');
    // A lower building passes the height; 7 m from a terrain at +5 under a model at +10 is 12 m over the ground and fails.
    res = pc.check(await pc.buildingOf(box(10, 10, 22, 18, 7), place(10)), rows);
    assert.equal(status(res, 'height', 'h'), 'ok', '7 m passes');
    res = pc.check(await pc.buildingOf(box(10, 10, 22, 18, 7), place(10)), rows, { groundAt: () => 5 });
    assert.deepEqual([status(res, 'height', 'h'), res.ground.from, res.findings.find((f) => f.check === 'height').value], ['fail', 'terrain', 12], 'counted from the terrain');
    // Over the zero plane: +21 fails, a model without its height is unknown.
    res = pc.check(await pc.buildingOf(box(10, 10, 22, 18, 7), place(14)), rows);
    assert.equal(status(res, 'absolute', 'z'), 'fail', '+21 over +20');
    res = pc.check(await pc.buildingOf(box(10, 10, 22, 18, 7), place(null)), rows);
    assert.equal(status(res, 'absolute', 'z'), 'unknown', 'no height above the sea');
    // Partly on prickmark.
    res = pc.check(await pc.buildingOf(box(25, 10, 40, 18, 5), place(10)), rows);
    assert.equal(status(res, 'prick', 'p'), 'fail', 'on prickmark');
    assert.ok(Math.abs(res.findings.find((f) => f.check === 'prick').share - 2 / 3) < 0.05, 'two thirds on it');
    // On GATA (allmän plats), and outside the plan.
    res = pc.check(await pc.buildingOf(box(70, 10, 80, 18, 5), place(10)), rows);
    assert.deepEqual([status(res, 'use', 'g'), res.findings.find((f) => f.check === 'use').form], ['fail', 'allman'], 'on allmän plats');
    res = pc.check(await pc.buildingOf(box(150, 10, 160, 18, 5), place(10)), rows);
    assert.equal(status(res, 'outside'), 'fail', 'outside the plan');
    // Too large for e1: 20 × 12 = 240 m² against 200 m².
    res = pc.check(await pc.buildingOf(box(2, 2, 22, 14, 5), place(10)), rows);
    assert.deepEqual([status(res, 'area', 'e'), res.findings.find((f) => f.check === 'area').value], ['fail', 240], 'the building area');
    assert.deepEqual(pc.buildingAreaLimit({ formulering: 'Största byggnadsarea är 30 % av fastighetsarean', varde: '', enhet: '' }), { percent: 30 }, 'a share');
    return 'ok';
  });

  test('plan check: byggnadshöjd from allmän plats\'s level within six metres, nockhöjd by the plan\'s dates, the uncertainty of a sloping ground and a compound building (PLAN 30 a)', async (assert) => {
    const pc = D.require('data/plan-check');
    const row = (id, formulering, more) => Object.assign({ objektid: id, objekttyp: 'egenskap', beteckning: '', formulering, katalogreferens: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null, farg: '', geometri: rect(0, 0, 60, 100) }, more || {});
    const base = ROWS().filter((r) => ['dp', 'b', 'g'].includes(r.objektid));
    // A long house 8 × 30 m, 7 m high, its floor at +15, its east long side 4 m from GATA; the ground rises 0.1 m per metre eastwards.
    const slope = (e) => 10 + 0.1 * (e - E0);
    const groundAt = (e) => slope(e);
    const b = await pc.buildingOf(box(48, 10, 56, 40, 7), place(15), { groundAt });
    assert.deepEqual([b.facades.length, b.compound, b.outline.length], [4, false, 5], 'four facades and the outline of a rectangle');
    const one = (rows, plan) => pc.check(b, base.concat(rows), { groundAt, plan }).findings.find((f) => f.check === 'height');
    const y = row('y', 'Högsta byggnadshöjd är 6,5 meter', { varde: '6,5', vardetyp: 'max', enhet: 'meter' });
    let f = one([y], {});
    const east = f.facades[f.facade];
    assert.deepEqual([f.why, east.bearing, east.length], ['street', 90, 30], 'the long side facing GATA suggested');
    assert.ok(Math.abs(f.reference.mean - 15.2) < 0.02 && Math.abs(f.reference.corners - 15.2) < 0.02, 'the mean level beside the building: ' + JSON.stringify(f.reference));
    assert.ok(f.reference.from === 'street' && Math.abs(f.reference.street - 16) < 0.06 && Math.abs(f.reference.near - 4) < 0.05, 'allmän plats\'s level within six metres: ' + JSON.stringify(f.reference));
    assert.ok(f.status === 'ok' && Math.abs(f.value - 6) < 0.06 && f.assume.includes('existing'), '22 − 16 = 6 m: ' + f.value);
    // nockhöjd: from the mean level in a plan under BFS 2020:5 (6.8 m fails), from allmän plats's in an older one (6.0 passes).
    const n = row('n', 'Högsta nockhöjd är 6,5 meter', { varde: '6,5', vardetyp: 'max', enhet: 'meter' });
    f = one([n], { datumPaborjat: '2023-03-01' });
    assert.deepEqual([f.status, f.reference.from, f.reference.applies, f.assume.includes('regime.pbf')], ['fail', 'mean', false, true], 'BFS 2020:5: ' + JSON.stringify(f));
    assert.ok(Math.abs(f.value - 6.8) < 0.02, 'from the mean level');
    f = one([n], { datumPaborjat: '2015-01-01' });
    assert.deepEqual([f.status, f.reference.from, f.assume.includes('six.old')], ['ok', 'street', true], 'an older plan, an interpretation');
    f = one([n], {});
    assert.deepEqual([f.status, f.reference.from, f.assume.includes('six.unknown'), f.assume.includes('regime.unknown')], ['fail', 'mean', true, true], 'the dates unknown');
    assert.deepEqual([pc.regimeOf({ datumLagakraft: '1985-06-01' }), pc.regimeOf({ datumPaborjat: '2012-01-01' }), pc.regimeOf({ datumLagakraft: '2024-01-01' })],
      [{ regime: 'apbf', bfs2020: false }, { regime: 'pbf', bfs2020: false }, { regime: null, bfs2020: null }], 'the rules by the plan\'s dates');
    // A ground curved across the house: the corners lie 0.23 m over the mean, so 0.13 m over a limit cannot be said, 0.6 m fails.
    const curved = (e) => 10 + 0.1 * Math.pow(e - E0 - 52, 2);
    const c = await pc.buildingOf(box(48, 10, 56, 40, 7), place(10), { groundAt: curved });
    const nock = (limit) => pc.check(c, base.concat([row('n', 'Högsta nockhöjd är ' + limit + ' meter', { varde: String(limit), vardetyp: 'max', enhet: 'meter' })]), { groundAt: curved, plan: { datumPaborjat: '2023-03-01' } }).findings.find((x) => x.check === 'height');
    f = nock(5.5);
    assert.ok(f.status === 'unknown' && f.within > 0.2 && f.within < 0.26 && f.value > 5.55, 'within the uncertainty: ' + JSON.stringify([f.value, f.within, f.reference]));
    assert.equal(nock(5).status, 'fail', 'beyond it');
    // An L: compound, its outline with six corners, four facades.
    const l = await pc.buildingOf([{ tris: boxTris(10, 10, 30, 18, 0, 6) }, { tris: boxTris(10, 18, 18, 40, 0, 6) }], place(15), { groundAt: () => 15 });
    assert.deepEqual([l.compound, l.outline.length, l.facades.length], [true, 7, 4], 'an L');
    // Said in words.
    const i18n = D.require('ui/i18n');
    assert.ok(['plancheck.measured.facade', 'plancheck.level.street', 'plancheck.facade.why.street', 'plancheck.assume.six.old', 'plancheck.within', 'plancheck.dir.nw'].every((k) => i18n.t(k) !== k), 'the words');
    return 'ok';
  });

  test('plan check: dormers with and without, a compound building per body, storeys with attic and basement, BS 39 §, a complementary building and the model\'s finished ground (utredning rules 9–11, 17–21, 25)', async (assert) => {
    const pc = D.require('data/plan-check');
    const row = (id, formulering, more) => Object.assign({ objektid: id, objekttyp: 'egenskap', beteckning: '', formulering, katalogreferens: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null, farg: '', geometri: rect(0, 0, 60, 100) }, more || {});
    const base = ROWS().filter((r) => ['dp', 'b', 'g'].includes(r.objektid));
    const height = (b, limit, o) => pc.check(b, base.concat([row('y', 'Högsta byggnadshöjd är ' + limit + ' meter', { varde: String(limit), vardetyp: 'max', enhet: 'meter' })]), o || {}).findings.find((f) => f.check === 'height');
    // Dormers and frontispieces from the file: a dormer is an IfcRoof in an IfcRoof, with its parts; a frontispiece by its name.
    const step = "#1=IFCROOF('a',#9,'Tak',$,$,$,$,$,.GABLE_ROOF.);#2=IFCROOF('b',#9,'Kupa',$,$,$,$,$,.GABLE_ROOF.);#3=IFCSLAB('c',#9,'Kupans tak',$,$,$,$,$,.ROOF.);"
      + "#4=IFCWALL('d',#9,'Kupans front',$,$,$,$,$,$);#5=IFCWALL('e',#9,'Frontespis mot gatan',$,$,$,$,$,$);#6=IFCWALL('f',#9,'Vägg',$,$,$,$,$,$);"
      + "#7=IFCRELAGGREGATES('g',#9,$,$,#1,(#2));#8=IFCRELAGGREGATES('h',#9,$,$,#2,(#3,#4));";
    const rises = pc.risesOf(step);
    assert.deepEqual([rises.get(2), rises.get(3), rises.get(4), rises.get(5), rises.has(1), rises.has(6)], [2, 2, 2, 5, false, false], 'the dormer with its parts and the frontispiece: ' + JSON.stringify(Array.from(rises)));
    // A house 12 × 8 m to 5.5 m with a 30° gable roof, and a dormer 4 m wide 0.5 m in from the south facade, to 7.3 m, with a window.
    const ridge = 5.5 + 4 * Math.tan(Math.PI / 6);
    const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
    const gable = [...quad([10, 10, 5.5], [22, 10, 5.5], [22, 14, ridge], [10, 14, ridge]), ...quad([10, 18, 5.5], [10, 14, ridge], [22, 14, ridge], [22, 18, 5.5])];
    const house = [{ tris: boxTris(10, 10, 22, 18, 0, 5.5), storey: 'Plan 1', kind: 'IfcWall' }, { tris: gable, roof: true, storey: 'Plan 1', kind: 'IfcRoof' },
      { tris: boxTris(14, 10.5, 18, 12.5, 5.5, 7.3), roof: true, storey: 'Plan 1', kind: 'IfcRoof', rise: 2 },
      { tris: boxTris(15, 10.55, 17, 10.65, 6, 7), storey: 'Plan 1', kind: 'IfcWindow' }];
    const d = await pc.buildingOf(house, place(10));
    let f = height(d, 6);
    assert.ok(f.status === 'fail' && Math.abs(f.without - 5.5) < 0.05 && f.rises.length === 1 && Math.abs(f.rises[0].value - 6.8) < 0.08 && f.assume.includes('rises'), 'byggnadshöjd with the dormer, and without it: ' + JSON.stringify([f.value, f.without, f.rises]));
    const r0 = f.rises[0];
    assert.ok(Math.abs(r0.width - 4) < 0.1 && Math.abs(r0.share - 0.33) < 0.02 && Math.abs(r0.setback - 0.5) < 0.06 && r0.ridge === false && r0.glass >= 0.2 && r0.glass <= 0.35 && f.pitch === 30, 'its measures: ' + JSON.stringify(r0));
    // An L of 8 × 30 and 12 × 8 m: two bodies, the smaller with three outer facades, the height told per body.
    const l = await pc.buildingOf([{ tris: boxTris(10, 10, 30, 18, 0, 6) }, { tris: boxTris(10, 18, 18, 40, 0, 6) }], place(15), { groundAt: () => 15 });
    assert.ok(l.bodies.length === 2 && Math.abs(l.bodies[0].area - 240) < 8 && Math.abs(l.bodies[1].area - 96) < 8, 'two bodies: ' + JSON.stringify(l.bodies.map((b) => b.area)));
    assert.deepEqual(l.bodies.map((b) => b.facades.filter((x) => !x.inner).length), [4, 3], 'the side against the other body is no facade');
    f = height(l, 7, { groundAt: () => 15 });
    assert.ok(f.bodies.length === 2 && f.bodies.every((b) => Math.abs(b.value - 6) < 0.06) && f.assume.includes('compound'), 'per body: ' + JSON.stringify(f.bodies));
    // The number of storeys: Roman numerals, an attic allowed besides, the catalogue's words.
    assert.deepEqual([pc.storeyRuleOf(row('s', 'Högsta antal våningar är angivet som 2.', { varde: '2', vardetyp: 'Max' })), pc.storeyRuleOf(row('s', 'På med romersk siffra betecknat område får byggnad uppföras med högst det antal våningar som siffran anger.', { beteckning: 'II' })),
      pc.storeyRuleOf(row('s', 'Antal våningar jämte vindsinredning', { beteckning: 'Iv' })), pc.storeyRuleOf(row('s', 'Lägsta antal våningar är angivet som 3.', { varde: '3', vardetyp: 'Min' })), pc.storeyRuleOf(row('s', 'Utöver angivet våningsantal får vind icke inredas'))],
    [{ bound: 'max', count: 2, attic: false }, { bound: 'max', count: 2, attic: false }, { bound: 'exact', count: 1, attic: true }, { bound: 'min', count: 3, attic: false }, null], 'the provisions');
    // A storey and a half: Plan 1 to 2.7 m, the attic's floor at 2.9 under knee walls to 4.0 m and a 30° roof: z(S) 1.1 m over it.
    const r2 = 4 + 4 * Math.tan(Math.PI / 6);
    const roof2 = [...quad([10, 10, 4], [22, 10, 4], [22, 14, r2], [10, 14, r2]), ...quad([10, 18, 4], [10, 14, r2], [22, 14, r2], [22, 18, 4])];
    const half = [{ tris: boxTris(10, 10, 22, 18, 0, 2.7), storey: 'Plan 1', kind: 'IfcWall' }, { tris: boxTris(10, 10, 22, 18, 2.9, 4), storey: 'Vind', kind: 'IfcWall' }, { tris: roof2, roof: true, storey: 'Vind', kind: 'IfcRoof' }];
    const levels = [{ name: 'Plan 1', elevation: 0 }, { name: 'Vind', elevation: 2.9 }];
    const v = await pc.buildingOf(half, place(10), { levels });
    const storeys = (b, s, o) => pc.check(b, base.concat([s]), o || {}).findings.find((x) => x.check === 'storeys');
    f = storeys(v, row('s', 'Högsta antal våningar är angivet som 1.', { varde: '1', vardetyp: 'Max' }));
    assert.deepEqual([f.status, f.value, f.most, f.list.map((x) => x.kind + ':' + x.counts).join(',')], ['unknown', 1, 2, 'storey:yes,attic:habitable'], 'the attic counts if it can be furnished: ' + JSON.stringify(f.list));
    assert.ok(f.assume.includes('storeys.attic') && f.assume.includes('storeys.ground'), 'said: ' + f.assume);
    assert.equal(storeys(v, row('s', 'Antal våningar jämte vindsinredning', { beteckning: 'Iv' })).status, 'unknown', 'without the ground the lowest storey may be a basement');
    assert.equal(storeys(v, row('s', 'Antal våningar jämte vindsinredning', { beteckning: 'Iv' }), { groundAt: () => 10 }).status, 'ok', 'an attic allowed besides');
    // A basement to 1.8 m under a floor at 2.0 m, the ground at 0.2 m: the floor above lies 1.8 m over it, so it counts (three storeys).
    const tall = [{ tris: boxTris(10, 10, 22, 18, -2, 1.8), storey: 'Källare', kind: 'IfcWall' }, { tris: boxTris(10, 10, 22, 18, 2, 4.7), storey: 'Plan 1', kind: 'IfcWall' }, { tris: boxTris(10, 10, 22, 18, 4.9, 7.6), storey: 'Plan 2', kind: 'IfcWall' }];
    const kl = [{ name: 'Källare', elevation: -2 }, { name: 'Plan 1', elevation: 2 }, { name: 'Plan 2', elevation: 4.9 }];
    const groundAt = () => 10.2;
    const k = await pc.buildingOf(tall, place(10), { groundAt, levels: kl });
    f = storeys(k, row('s', 'Högsta antal våningar är angivet som 2.', { varde: '2', vardetyp: 'Max' }), { groundAt });
    assert.deepEqual([f.status, f.value, f.list[0].kind, f.list[0].counts, f.list[0].over, f.assume.includes('storeys.minor'), f.assume.includes('storeys.basement')], ['fail', 3, 'basement', 'yes', 1.8, true, true], 'a basement that counts: ' + JSON.stringify(f.list));
    const low = await pc.buildingOf(tall.map((p) => Object.assign({}, p, { tris: p.storey === 'Källare' ? boxTris(10, 10, 22, 18, -2.5, 1.0) : p.storey === 'Plan 1' ? boxTris(10, 10, 22, 18, 1.2, 4.7) : p.tris })), place(10), { groundAt, levels: [{ name: 'Källare', elevation: -2.5 }, { name: 'Plan 1', elevation: 1.2 }, { name: 'Plan 2', elevation: 4.9 }] });
    f = storeys(low, row('s', 'Högsta antal våningar är angivet som 2.', { varde: '2', vardetyp: 'Max' }), { groundAt });
    assert.deepEqual([f.status, f.list[0].counts], ['ok', 'no'], 'one with the floor above 1.0 m over the ground does not');
    // BS 39 §: a plan in force in 1980 with byggnadshöjd 7.5 m and no distance: 4.5 m to the neighbours, the boundary to GATA left out.
    const old = { datumLagakraft: '1980-05-01' };
    const by = row('y', 'Högsta byggnadshöjd är 7,5 meter', { varde: '7,5', vardetyp: 'max', enhet: 'meter' });
    const parcels = { rings: [[[E0, N0], [E0 + 60, N0], [E0 + 60, N0 + 100], [E0, N0 + 100], [E0, N0]]], accuracy: 0.5, sources: ['Fastigheter'] };
    const bs = (b, plan) => pc.check(b, base.concat([by]), { plan, parcels }).findings.find((x) => x.check === 'bs39');
    assert.ok(pc.needsParcels(base.concat([by]), old) && !pc.needsParcels(base.concat([by]), { datumLagakraft: '1995-01-01' }), 'the boundaries are fetched for it');
    f = bs(await pc.buildingOf(box(48, 10, 56, 40, 7), place(10)), old);
    assert.deepEqual([f.status, f.limit, Math.abs(f.value - 10) < 0.06, f.height], ['ok', 4.5, true, 7.5], '10 m to the south boundary; the east one along GATA left out: ' + JSON.stringify(f));
    assert.equal(bs(await pc.buildingOf(box(48, 2, 56, 40, 7), place(10)), old).status, 'fail', '2 m is too near');
    assert.equal(bs(await pc.buildingOf(box(48, 10, 56, 40, 7), place(10)), { datumLagakraft: '1995-01-01' }), undefined, 'not in a newer plan');
    // A complementary building: 25 m² and 3.8 m to the ridge passes what can be told outside a plan; 4.2 m fails in a plan.
    const shed = (h) => pc.buildingOf(box(10, 10, 15, 15, h), place(10));
    f = pc.check(await shed(3.8), [], { complement: true, outside: true }).findings[0];
    assert.deepEqual([f.check, f.status, f.limit, f.inPlan, f.conditions.map((c) => c.status).join(',')], ['complement', 'unknown', 4.5, false, 'ok,ok,unknown,unknown,unknown'], 'outside a plan: ' + JSON.stringify(f.conditions));
    f = pc.check(await shed(4.2), base, { complement: true }).findings.find((x) => x.check === 'complement');
    assert.deepEqual([f.status, f.limit, f.value, f.conditions[1].status], ['fail', 4, 4.2, 'fail'], 'in a plan, 4.2 m over 4.0 m');
    // The finished ground the model draws: its terrain's faces, absolute with the model's elevation, null outside it.
    const terrain = [0, 0, 1, 50, 0, 1, 50, 50, 1, 0, 0, 1, 50, 50, 1, 0, 50, 1];
    const fin = pc.groundOfTerrain(terrain, place(10));
    assert.deepEqual([fin(E0 + 5, N0 + 5), fin(E0 + 60, N0 + 5), pc.groundOfTerrain(terrain, place(null))], [11, null, null], 'the finished ground');
    f = height(await pc.buildingOf(box(10, 10, 22, 18, 7), place(10), { groundAt: fin }), 6, { groundAt: fin, finished: true });
    assert.ok(Math.abs(f.value - 6) < 0.06 && f.assume.includes('finished') && !f.assume.includes('existing'), 'measured from it: ' + JSON.stringify([f.value, f.assume]));
    const i18n = D.require('ui/i18n');
    assert.ok(['plancheck.rises.item', 'plancheck.check.storeys.max', 'plancheck.storeys.kind.attic.habitable', 'plancheck.check.bs39', 'plancheck.complement.value', 'plancheck.assume.finished', 'plancheck.complement.switch'].every((key) => i18n.t(key) !== key), 'the words');
    return 'ok';
  });

  test('plan check: area regulations bind in what they regulate, with no kvartersmark: a use is for the board to weigh and outside them is no finding (P3)', async (assert) => {
    const pc = D.require('data/plan-check');
    const full = (o) => Object.assign({ objekttyp: '', beteckning: '', formulering: '', katalogreferens: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null, farg: '' }, o);
    // Area regulations over half the building: the main feature of the use (nature), and a nockhöjd of 6 m.
    const rows = [
      full({ objektid: 'ob', objekttyp: 'planomrade', beteckning: 'OB', geometri: rect(0, 0, 16, 100) }),
      full({ objektid: 'l', objekttyp: 'anvandning', beteckning: 'NATUR', formulering: 'Natur', geometri: rect(0, 0, 16, 100) }),
      full({ objektid: 'h', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 6 meter', kategori: 'Höjd på byggnadsverk', varde: '6', vardetyp: 'max', enhet: 'meter', geometri: rect(0, 0, 16, 100) }),
    ];
    const building = await pc.buildingOf(box(10, 10, 22, 18, 7), place(10));
    const asPlan = pc.check(building, rows);
    assert.deepEqual([status(asPlan, 'outside'), status(asPlan, 'use', 'l')], ['fail', 'fail'], 'read as a detailed plan, half outside and on what a plan would call allmän plats');
    const res = pc.check(building, rows, { regulation: true });
    const use = res.findings.find((f) => f.check === 'use');
    assert.deepEqual([status(res, 'outside'), use.status, use.regulation, use.text, status(res, 'height', 'h')], ['none', 'unknown', true, 'NATUR Natur', 'fail'], 'no finding outside them, the use for the board, the height tried as in a plan');
    assert.ok(pc.isRegulation({ typ: 'Områdesbestämmelser' }) && pc.isRegulation({ namn: 'Omradesbestammelser for byn' }) && !pc.isRegulation({ typ: 'Detaljplan' }), 'by their type or name');
    const i18n = D.require('ui/i18n');
    assert.ok(i18n.t('plancheck.use.regulation', { share: 50 }) !== 'plancheck.use.regulation' && i18n.t('plancheck.regulation') !== 'plancheck.regulation', 'said in words');
    return 'ok';
  });

  test('plan check: nockhöjd to the roof, totalhöjd to the top, byggnadshöjd against the facade, least and exact heights, the roof pitch and the gross area (P3)', async (assert) => {
    const pc = D.require('data/plan-check');
    const row = (id, formulering, more) => Object.assign({ objektid: id, objekttyp: 'egenskap', beteckning: '', formulering, katalogreferens: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null, farg: '', geometri: rect(0, 0, 60, 100) }, more || {});
    const base = ROWS().filter((r) => r.objektid === 'dp' || r.objektid === 'b');
    // Two storeys of 12 × 8 m to 5.5 m, a gable roof at 30° to its ridge at 5.5 + 4 · tan 30° ≈ 7.81 m, and a chimney to 9.5 m.
    const rise = 4 * Math.tan(Math.PI / 6);
    const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
    const gable = [...quad([10, 10, 5.5], [22, 10, 5.5], [22, 14, 5.5 + rise], [10, 14, 5.5 + rise]), ...quad([10, 18, 5.5], [10, 14, 5.5 + rise], [22, 14, 5.5 + rise], [22, 18, 5.5])];
    const house = (roof) => [
      { tris: boxTris(10, 10, 22, 18, 0, 3), storey: 'Plan 1', kind: 'IfcWall' },
      { tris: boxTris(10, 10, 22, 18, 3, 5.5), storey: 'Plan 2', kind: 'IfcWall' },
      { tris: boxTris(12, 11, 13, 12, 5, 9.5), storey: 'Plan 2', kind: 'IfcChimney' },
      ...(roof ? [{ tris: gable, roof: true, storey: 'Plan 2', kind: 'IfcRoof' }] : []),
    ];
    const b = await pc.buildingOf(house(true), place(10));
    assert.ok(Math.abs(b.roofTop - (5.5 + rise)) < 0.01 && b.top === 9.5, 'the roof\'s top under the chimney\'s: ' + b.roofTop + ', ' + b.top);
    assert.deepEqual(b.pitch, { max: 30, min: 30 }, 'the gable\'s pitch');
    assert.deepEqual([b.gross.all, b.gross.above, b.gross.storeys], [192, 192, 2], 'the gross area of the two storeys');
    const one = (rows, check) => pc.check(b, base.concat(rows)).findings.find((f) => f.check === check);
    // Highest heights: the ridge passes at 7.81 under 8 m, the total height fails at 9.5 over 9 m.
    let f = one([row('n', 'Högsta nockhöjd är 8 meter', { varde: '8', vardetyp: 'max', enhet: 'meter' })], 'height');
    assert.deepEqual([f.status, f.measure, f.bound, f.measured, f.value], ['ok', 'nock', 'max', 'roof', 7.81], 'nockhöjd to the roof: ' + JSON.stringify(f));
    f = one([row('t', 'Högsta totalhöjd är 9 meter', { varde: '9', vardetyp: 'max', enhet: 'meter' })], 'height');
    assert.deepEqual([f.status, f.measure, f.measured, f.value], ['fail', 'total', 'top', 9.5], 'totalhöjd to the top');
    // byggnadshöjd against a long side: the 30° roof lies under the 45° plane from the wall's top at 5.5 m, the chimney is left out,
    // and the gables reach the ridge.
    f = one([row('y', 'Högsta byggnadshöjd är 5 meter', { varde: '5', vardetyp: 'max', enhet: 'meter' })], 'height');
    assert.deepEqual([f.status, f.measure, f.measured, Math.abs(f.value - 5.5) <= 0.02, f.facades.length, f.facades[f.facade].length, f.why, f.reference.from], ['fail', 'byggnad', 'facade', true, 4, 12, 'high', 'model'], 'byggnadshöjd 5.5 m (within the grid\'s half cell) against a long side: ' + JSON.stringify(f.facades));
    assert.ok(f.facades.filter((x) => x.length === 8).every((x) => x.value > 7.7 && x.value <= 7.82), 'the gables to the ridge');
    assert.ok(['regime.unknown', 'fittings', 'own'].every((a) => f.assume.includes(a)) && !f.assume.includes('existing'), 'the assumptions: ' + f.assume);
    f = one([row('y', 'Högsta byggnadshöjd är 10 meter', { varde: '10', vardetyp: 'max', enhet: 'meter' })], 'height');
    assert.equal(f.status, 'ok', 'the top under 10 m');
    f = one([row('y', 'Lägsta byggnadshöjd är 10 meter', { varde: '10', vardetyp: 'min', enhet: 'meter' })], 'height');
    assert.deepEqual([f.status, f.bound], ['fail', 'min'], 'the top under a least byggnadshöjd');
    f = one([row('y', 'Lägsta byggnadshöjd är 4 meter', { varde: '4', vardetyp: 'min', enhet: 'meter' })], 'height');
    assert.equal(f.status, 'ok', 'over the least');
    // A least ridge and an exact total height.
    f = one([row('m', 'Lägsta nockhöjd är 9 meter', { varde: '9', vardetyp: 'min', enhet: 'meter' })], 'height');
    assert.deepEqual([f.status, f.bound, f.limit, f.storeys], ['fail', 'min', 9, []], 'the ridge under the least');
    f = one([row('x', 'Totalhöjd är exakt 9,5 meter', { varde: '9,5', vardetyp: 'exakt', enhet: 'meter' })], 'height');
    assert.deepEqual([f.status, f.bound], ['ok', 'exact'], 'exactly 9.5 m');
    f = one([row('x', 'Totalhöjd är exakt 11 meter', { varde: '11', vardetyp: 'exakt', enhet: 'meter' })], 'height');
    assert.equal(f.status, 'fail', 'not 11 m');
    // Over the zero plane: the ridge at +17.81 under +18, the least total height +20 not reached.
    f = one([row('z', 'Högsta nockhöjd är +18,0 meter över nollplanet', { varde: '18', enhet: 'meter' })], 'absolute');
    assert.deepEqual([f.status, f.measured, f.value], ['ok', 'roof', 17.81], 'the ridge over the zero plane');
    f = one([row('z', 'Lägsta totalhöjd är +20,0 meter över nollplanet', { varde: '20', vardetyp: 'min', enhet: 'meter' })], 'absolute');
    assert.deepEqual([f.status, f.bound], ['fail', 'min'], 'under the least over the zero plane');
    // The pitch: 30° over the largest 27°, over the least 20°; a building without a roof has none and its ridge is its top.
    f = one([row('v', 'Största takvinkel är 27 grader', { kategori: 'Takvinkel', varde: '27', enhet: 'grader' })], 'pitch');
    assert.deepEqual([f.status, f.bound, f.value, f.limit], ['fail', 'max', 30, 27], 'too steep');
    f = one([row('v', 'Minsta takvinkel är 20 grader', { kategori: 'Takvinkel', varde: '20', enhet: 'grader' })], 'pitch');
    assert.deepEqual([f.status, f.bound], ['ok', 'min'], 'steep enough');
    const flat = await pc.buildingOf(house(false), place(10));
    const noRoof = pc.check(flat, base.concat([row('v', 'Största takvinkel är 27 grader', { varde: '27' }), row('n', 'Högsta nockhöjd är 9 meter', { varde: '9', vardetyp: 'max' })])).findings;
    assert.deepEqual([noRoof.find((x) => x.check === 'pitch').status, flat.pitch], ['unknown', null], 'no roof, no pitch');
    assert.deepEqual(['status', 'measured', 'value'].map((k) => noRoof.find((x) => x.check === 'height')[k]), ['fail', 'top', 9.5], 'the top stands for the ridge');
    // The gross area: 192 m² over 150 m²; 60 % of the area (6000 m²) passes; a cellar under the ground is left out "ovan mark".
    f = one([row('g', 'Största bruttoarea är 150 m²', { kategori: 'Utnyttjandegrad', varde: '150', enhet: 'kvadratmeter' })], 'gross');
    assert.deepEqual([f.status, f.value, f.limit, f.percent], ['fail', 192, 150, null], 'too large');
    f = one([row('g', 'Största bruttoarea är 60 % av fastighetsarean', { varde: '60', enhet: 'procent' })], 'gross');
    assert.deepEqual([f.status, f.percent, f.limit], ['ok', 60, 3600], 'a share of the area');
    const cellar = await pc.buildingOf([{ tris: boxTris(10, 10, 22, 18, -3, 0), storey: 'Källare' }, ...house(true)], place(10), { groundAt: () => 10 });
    assert.deepEqual([cellar.gross.all, cellar.gross.above], [288, 192], 'the cellar in all, not above the ground');
    const above = pc.check(cellar, base.concat([row('g', 'Största bruttoarea ovan mark är 200 m²', { varde: '200', enhet: 'kvadratmeter' })]), { groundAt: () => 10 }).findings.find((x) => x.check === 'gross');
    assert.deepEqual([above.status, above.above, above.value], ['ok', true, 192], 'ovan mark');
    // A model whose parts name no storey has no gross area.
    const plain = pc.check(await pc.buildingOf(box(10, 10, 22, 18, 5), place(10)), base.concat([row('g', 'Största bruttoarea är 150 m²', { varde: '150' })])).findings.find((x) => x.check === 'gross');
    assert.deepEqual([plain.status, plain.value], ['unknown', null], 'no storeys, unknown');
    // The least distance to the property boundary: the property 5–30 × 5–25 around the building at 10–22 × 10–18 is 5 m from it.
    const tm = (x0, y0, x1, y1) => [[E0 + x0, N0 + y0], [E0 + x1, N0 + y0], [E0 + x1, N0 + y1], [E0 + x0, N0 + y1], [E0 + x0, N0 + y0]];
    const parcels = (accuracy, ...rings) => ({ rings, accuracy, sources: ['Fastighetsindelning'] });
    const gap = (least, p) => pc.check(b, base.concat([row('f', `Byggnad ska placeras minst ${least} meter från fastighetsgräns`, { kategori: 'Placering' })]), { parcels: p }).findings.find((x) => x.check === 'boundary');
    f = gap('4,5', parcels(0, tm(5, 5, 30, 25)));
    assert.ok(f.status === 'ok' && Math.abs(f.value - 5) < 0.2 && f.limit === 4.5, 'far enough: ' + JSON.stringify([f.status, f.value, f.limit]));
    assert.equal(gap('6', parcels(0, tm(5, 5, 30, 25))).status, 'fail', 'too near');
    f = gap('5,5', parcels(1, tm(5, 5, 30, 25)));
    assert.deepEqual([f.status, f.accuracy, f.sources], ['unknown', 1, ['Fastighetsindelning']], 'within the source\'s accuracy');
    assert.equal(gap('5,5', parcels(null, tm(5, 5, 30, 25))).status, 'fail', 'a source that does not give its accuracy is read as drawn');
    f = gap('1', parcels(0, tm(5, 5, 30, 25), tm(15, 0, 40, 30)));
    assert.deepEqual([f.status, f.value], ['fail', 0], 'a boundary through the building');
    f = gap('4', null);
    assert.deepEqual([f.status, f.value, f.sources], ['unknown', null, []], 'no boundaries in the workspace');
    assert.deepEqual(pc.boundaryRuleOf(row('a', 'Huvudbyggnad får inte placeras närmare fastighetsgräns än 4 meter')), { least: 4 }, 'närmare … än');
    assert.equal(pc.boundaryRuleOf(row('a', 'Byggnad ska placeras i fastighetsgräns mot gata')), null, 'no distance');
    // The rules read from the provisions.
    assert.deepEqual(pc.heightRuleOf(row('a', 'Högsta takvinkel är 30 grader')), null, 'a pitch is not a height');
    assert.deepEqual(pc.pitchRuleOf(row('a', 'Största takvinkel är 45°')), { bound: 'max', degrees: 45 }, 'the pitch from the text');
    assert.deepEqual(pc.grossRuleOf(row('a', 'Största bruttoarea är 25 procent av fastighetsarean')), { bound: 'max', percent: 25, above: false });
    return 'ok';
  }, 30000);

  test('plan check: the building area by SS 21054 as far as the model allows: an L\'s inside corner, balconies and eaves under 3 m, between 3 and 5 m and over 5 m, outdoor stairs and low decks, a courtyard, the roof from the file and parts under the ground', async (assert) => {
    const pc = D.require('data/plan-check');
    const pg = D.require('data/plan-geometry');
    // Prickmark at x 30–60 (ROWS) and, for the L, in its inside corner (x 20–29, y 25–40).
    const corner = Object.assign(ROWS()[6], { objektid: 'pc', beteckning: '', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', varde: '', enhet: '', geometri: rect(20, 25, 29, 40) });
    const rows = ROWS().concat([corner]);
    const prick = (res, id) => status(res, 'prick', id);
    // An L: its convex hull reaches into the corner's prickmark, its building area does not.
    const L = [{ tris: boxTris(10, 10, 29, 20, 0, 6) }, { tris: boxTris(10, 20, 18, 40, 0, 6) }];
    const hullArea = Math.abs(pg.ringArea(pc.hull([[10, 10], [29, 10], [29, 20], [18, 40], [10, 40]])));
    let b = await pc.buildingOf(L, place(10));
    assert.ok(Math.abs(b.area - (190 + 160)) < 1 && b.area < hullArea - 50, 'the L\'s area, not its hull\'s: ' + b.area);
    let res = pc.check(b, rows);
    assert.equal(prick(res, 'pc'), 'none', 'the inside corner on prickmark passes');
    // A balcony 2 m out over prickmark: its underside at 2.5 m makes it building area, and at 4 m too, since it reaches more than
    // 1.5 m out (SS 21054:2020 6.4.2); 1.2 m out at 4 m, or 2 m out at 5.5 m, it is none (MÖD P 6928-17).
    const house = { tris: boxTris(14, 10, 29.5, 18, 0, 9) };
    const balcony = (z, x = 31.5) => ({ tris: boxTris(29.5, 10, x, 14, z, z + 0.2) });
    res = pc.check(await pc.buildingOf([house, balcony(2.5)], place(10)), rows);
    assert.equal(prick(res, 'p'), 'fail', 'a balcony 2.5 m over the ground fails');
    res = pc.check(await pc.buildingOf([house, balcony(4)], place(10)), rows);
    assert.equal(prick(res, 'p'), 'fail', 'a balcony 4 m over the ground reaching 2 m out fails');
    b = await pc.buildingOf([house, balcony(4, 30.7)], place(10));
    res = pc.check(b, rows);
    assert.ok(prick(res, 'p') === 'none' && Math.abs(b.excluded.high - 4.8) < 0.3 && Math.abs(b.area - 124) < 0.5, 'a balcony 4 m over it reaching 1.2 m passes and is left out: ' + JSON.stringify(b.excluded));
    b = await pc.buildingOf([house, balcony(5.5)], place(10));
    res = pc.check(b, rows);
    assert.ok(prick(res, 'p') === 'none' && Math.abs(b.excluded.high - 8) < 0.3, 'a balcony 5.5 m over it passes and is left out: ' + JSON.stringify(b.excluded));
    // Eaves over prickmark: 0.4 m is no building area; 1 m is when the eave is under 3 m, not at 4 or 6 m; 2 m is at 4 m, not at 6 m.
    const body = (top) => ({ tris: boxTris(14, 10, 29.8, 18, 0, top) });
    const eave = (x, z) => ({ tris: boxTris(13.6, 9.6, x, 18.4, z, z + 0.2), roof: true });
    b = await pc.buildingOf([body(6), eave(30.2, 6)], place(10));
    res = pc.check(b, rows);
    assert.ok(prick(res, 'p') === 'none' && b.excluded.eave > 5 && Math.abs(b.area - 15.8 * 8) < 0.5, 'an eave of 0.4 m passes: ' + JSON.stringify(b.excluded));
    const eaveAt = async (x, z) => prick(pc.check(await pc.buildingOf([body(z), eave(x, z)], place(10)), rows), 'p');
    assert.deepEqual([await eaveAt(30.8, 2.6), await eaveAt(30.8, 4), await eaveAt(30.8, 6), await eaveAt(31.8, 4), await eaveAt(31.8, 6)],
      ['fail', 'none', 'none', 'fail', 'none'], 'eaves of 1 m at 2.6, 4 and 6 m, and of 2 m at 4 and 6 m');
    // An outdoor stair and a low deck over prickmark are no building area (6.3.1); a deck reaching 0.8 m over the ground is.
    const home = { tris: boxTris(14, 10, 29, 18, 0, 6) };
    b = await pc.buildingOf([home, { tris: boxTris(29, 12, 31, 14, 0, 1), kind: 'IfcStair' }], place(10));
    res = pc.check(b, rows);
    assert.ok(prick(res, 'p') === 'none' && Math.abs(b.excluded.stairs - 4) < 0.3, 'an outdoor stair is left out: ' + JSON.stringify(b.excluded));
    b = await pc.buildingOf([home, { tris: boxTris(29, 10, 33, 18, 0.2, 0.4), kind: 'IfcSlab' }], place(10));
    res = pc.check(b, rows);
    assert.ok(prick(res, 'p') === 'none' && Math.abs(b.excluded.low - 32) < 0.5 && Math.abs(b.area - 120) < 0.5, 'a deck 0.4 m over the ground is left out: ' + JSON.stringify(b.excluded));
    res = pc.check(await pc.buildingOf([home, { tris: boxTris(29, 10, 33, 18, 0.2, 0.8), kind: 'IfcSlab' }], place(10)), rows);
    assert.equal(prick(res, 'p'), 'fail', 'a deck 0.8 m over the ground counts');
    // A courtyard is no building area: 20 × 20 with 8 × 8 open in the middle.
    const ring = [boxTris(0, 0, 20, 6, 0, 4), boxTris(0, 14, 20, 20, 0, 4), boxTris(0, 6, 6, 14, 0, 4), boxTris(14, 6, 20, 14, 0, 4)].map((tris) => ({ tris }));
    b = await pc.buildingOf(ring, place(10));
    assert.ok(Math.abs(b.area - 336) < 1, 'the courtyard not counted: ' + b.area);
    // The roof from the file: IfcRoof and its aggregated slabs, a slab with ROOF and a covering with ROOFING.
    const ids = pc.roofIdsOf("#10=IFCROOF('a',#2,'Tak; sadel',$,$,#3,$,$,.GABLE_ROOF.);\n#11=IFCSLAB('b',#2,'Takfall',$,$,#3,#4,$,$);\n#12=IFCRELAGGREGATES('c',#2,$,$,#10,(#11));\n#13=IFCSLAB('d',#2,'Bjälklag',$,$,#3,#4,$,.FLOOR.);\n#14=IFCSLAB('e',#2,'Tak',$,$,#3,#4,$,.ROOF.);\n#15=IFCCOVERING('f',#2,'Takpapp',$,$,#3,#4,$,.ROOFING.);");
    assert.deepEqual(Array.from(ids).sort((x, y) => x - y), [10, 11, 14, 15], 'the roof\'s ids');
    // A cellar under prickmark: left out, and counted for a provision that says it covers what is under the ground.
    const terrain = { groundAt: () => 10 };
    const cellar = [{ tris: boxTris(14, 10, 29, 18, 0, 6) }, { tris: boxTris(14, 10, 34, 18, -3, -0.2) }];
    b = await pc.buildingOf(cellar, place(10), terrain);
    assert.ok(b.ground.from === 'terrain' && Math.abs(b.excluded.under - 40) < 0.5 && Math.abs(b.area - 120) < 0.5, 'the cellar beyond the house left out: ' + JSON.stringify(b.excluded));
    res = pc.check(b, rows, terrain);
    assert.equal(prick(res, 'p'), 'none', 'prickmark without words on what is under the ground');
    const deep = rows.map((r) => (r.objektid === 'p' ? Object.assign({}, r, { formulering: 'Marken får inte förses med byggnad, inte heller underjordisk' }) : r));
    res = pc.check(b, deep, terrain);
    assert.ok(prick(res, 'p') === 'fail' && Math.abs(res.findings.find((f) => f.check === 'prick').under - 32) < 1, 'the cellar on prickmark that covers it');
    assert.deepEqual([pc.undergroundCounts({ formulering: 'Marken får endast förses med underjordiska byggnader' }), pc.undergroundCounts({ formulering: 'Marken får inte förses med byggnad. Underjordiska byggnader får inte finnas.' })], [false, true], 'the words that allow and those that forbid');
    return 'ok';
  });

  test('plan check: a building wholly under the ground is said to be so, keeps its area and passes no height (G658)', async (assert) => {
    const pc = D.require('data/plan-check'); const rows = ROWS(); const deep = { groundAt: () => 30 };
    const b = await pc.buildingOf(box(10, 10, 22, 18, 7), place(10), deep); assert.deepEqual([b.area, b.buried], [96, 13]);
    const res = pc.check(b, rows, Object.assign({ complement: true }, deep)); const of = (r, c) => r.findings.find((f) => f.check === c);
    assert.deepEqual([res.findings[0].check, res.findings[0].value, of(res, 'use').status, of(res, 'area').status], ['buried', 13, 'ok', 'ok']);
    assert.deepEqual(['height', 'absolute', 'complement'].map((c) => [of(res, c).status, of(res, c).value]), [['unknown', null], ['unknown', null], ['unknown', null]], 'no height is tried');
    const words = (await D.ensure(['kontrollera'], () => D.require('ui/kinds/plan-check-card'))).wordsOf; const t = D.require('ui/i18n').t;
    const w = words(res.findings[0]); assert.equal(w.title, t('plancheck.check.buried')); assert.ok(/13/.test(w.said) && !/[-−]\d/.test(words(of(res, 'height')).said), w.said);
    // On prickmark: nothing under the ground is refused unless the provision covers it.
    const cellar = await pc.buildingOf(box(40, 10, 52, 18, 3), place(10), deep); const prick = (list) => of(pc.check(cellar, list, deep), 'prick').status;
    assert.deepEqual([prick(rows), prick(rows.map((r) => (r.objektid === 'p' ? Object.assign({}, r, { formulering: 'Marken får inte förses med byggnad, inte heller underjordisk' }) : r)))], ['unknown', 'fail']);
    const on = await pc.buildingOf(box(10, 10, 22, 18, 7), place(10), { groundAt: () => 10 }); assert.deepEqual([on.buried, of(pc.check(on, rows, { groundAt: () => 10 }), 'buried')], [null, undefined], 'on the ground nothing is said');
    // The walls under and the roof over: the whole area, and said (P-2186).
    const sunk = [...box(10, 10, 22, 18, 3), { tris: boxTris(10, 10, 22, 18, 3, 5), roof: true, kind: 'IfcRoof' }]; const low = await pc.buildingOf(sunk, place(10), { groundAt: () => 14 }); const said = pc.check(low, rows, { groundAt: () => 14 });
    assert.deepEqual([low.area, low.sunk, low.buried, said.findings[0].check, words(said.findings[0]).title], [96, true, null, 'sunk', t('plancheck.check.sunk')]);
    // Its area is tried as on the ground, none of its heights, and the reason and what to do about it are said (P-2319).
    assert.deepEqual(['height', 'absolute', 'area'].map((c) => [of(said, c).status, c === 'area' || of(said, c).value]), [['unknown', null], ['unknown', null], ['ok', true]]); assert.deepEqual(said.storeys, []);
    assert.deepEqual(D.require('data/plan-proposal').proposalOf(Object.assign({ building: Object.assign({}, low, { ringLonLat: [[15, 59], [15, 59.1], [15.1, 59.1], [15, 59]] }) }, said)).map((x) => x.key).filter((k) => k !== 'area' && k !== 'pitch'), [], 'and no height is proposed for a new plan');
    for (const c of ['height', 'absolute']) assert.ok(words(of(said, c)).said.includes(t('plancheck.height.untried.sunk', { limit: '§' }).split('§')[1]), words(of(said, c)).said);
    // A cellar that reaches out under an eave is no such house.
    const eave = await pc.buildingOf([{ tris: boxTris(10, 10, 22, 18, 0, 5) }, { tris: boxTris(10, 10, 24, 18, -3, -0.2) }, { tris: boxTris(9.6, 9.6, 22.4, 18.4, 5, 6), roof: true, kind: 'IfcRoof' }], place(10), { groundAt: () => 10 }); assert.equal(eave.sunk, false); assert.ok(Math.abs(eave.area - 96) < 1, String(eave.area));
    return 'ok';
  });

  test('plan check: per storey and building part, which ones lie on prickmark and which storeys are too high (F170 c)', async (assert) => {
    const pc = D.require('data/plan-check');
    // Plan 1 (walls) stops at x 29; Plan 2 (a slab and walls) reaches 1.5 m out over the prickmark at x 30–60, its underside 2.5 m
    // over the ground, and its top at 9 m is over the nockhöjd of 8 m.
    const parts = [
      { tris: boxTris(10, 10, 29, 18, 0, 3), storey: 'Plan 1', kind: 'IfcWall' },
      { tris: boxTris(10, 10, 31.5, 18, 2.5, 2.8), storey: 'Plan 2', kind: 'IfcSlab' },
      { tris: boxTris(10, 10, 31.5, 18, 2.8, 9), storey: 'Plan 2', kind: 'IfcWall' },
    ];
    const b = await pc.buildingOf(parts, place(10));
    assert.deepEqual(b.storeys.map((x) => x.name), ['Plan 1', 'Plan 2'], 'the storeys from the lowest');
    assert.ok(Math.abs(b.storeys[0].area - 152) < 2 && Math.abs(b.storeys[1].area - 172) < 2, 'each storey\'s building area: ' + JSON.stringify(b.storeys));
    assert.ok(Math.abs(b.storeys[1].top - 9) < 0.01 && b.storeys[1].topAbs === 19, 'and its top, absolute too');
    assert.deepEqual(b.kinds.map((k) => k.name).sort(), ['IfcSlab', 'IfcWall'], 'the kinds');
    const res = pc.check(b, ROWS());
    const prick = res.findings.find((f) => f.check === 'prick');
    assert.equal(prick.status, 'fail', 'the overhang on prickmark fails');
    assert.deepEqual(prick.by.storeys.map((x) => x.name), ['Plan 2'], 'only the upper storey is on it');
    assert.ok(Math.abs(prick.by.storeys[0].m2 - 12) < 3, 'with about 12 m²: ' + prick.by.storeys[0].m2);
    assert.deepEqual(prick.by.kinds.map((x) => x.name).sort(), ['IfcSlab', 'IfcWall'], 'and the parts');
    const height = res.findings.find((f) => f.check === 'height');
    assert.equal(height.status, 'fail');
    assert.deepEqual(height.storeys.map((x) => x.name), ['Plan 2'], 'the storey over the limit, not the one under it');
    assert.ok(Math.abs(height.storeys[0].value - 9) < 0.01);
    const absolute = res.findings.find((f) => f.check === 'absolute');
    assert.equal(absolute.status, 'ok', '+19 under +20');
    // Without storeys (a model whose elements name none) the area is still one storey without a name.
    const plain = await pc.buildingOf(box(10, 10, 22, 18, 5), place(10));
    assert.deepEqual(plain.storeys.map((x) => x.name), [''], 'one storey without a name');
    return 'ok';
  }, 30000);

  test('plan check: what lies outside the plan is as large per building part as the building\'s own parts, also thin walls the samples miss (J161)', async (assert) => {
    const pc = D.require('data/plan-check');
    for (const [w, d, thick] of [[10, 8, 0.15], [9.6, 8.4, 0.25], [8, 10, 0.2]]) {
      const wall = (x0, y0, x1, y1) => ({ tris: boxTris(x0, y0, x1, y1, 0, 2.7), storey: 'Plan 1', kind: 'IfcWall' }); const said = `${w} × ${d} m, walls ${thick} m: `;
      const b = await pc.buildingOf([{ tris: boxTris(0, 0, w, d, -0.2, 0), storey: 'Plan 1', kind: 'IfcSlab' }, wall(0, 0, w, thick), wall(0, d - thick, w, d), wall(0, thick, thick, d - thick), wall(w - thick, thick, w, d - thick)], { toTM: (x, y) => [E0 + 5000 + x, N0 + 5000 + y], z0: 10 });
      const own = Object.fromEntries(b.kinds.map((k) => [k.name, k.area])); const ring = w * d - (w - 2 * thick) * (d - 2 * thick);
      assert.ok(Math.abs(own.IfcWall - ring) < 0.35, `${said}${own.IfcWall} of ${ring}`);
      const f = pc.check(b, ROWS()).findings.find((x) => x.check === 'outside'); assert.equal(f.share, 1, said + 'all of it outside');
      assert.deepEqual(Object.fromEntries(f.by.kinds.map((x) => [x.name, x.m2])), own, said + 'the parts outside'); assert.deepEqual(f.by.storeys.map((x) => x.m2), b.storeys.map((x) => x.area), said + 'the storeys outside');
    }
    return 'ok';
  }, 30000);

  test('plan basis: a detailed plan, area regulations, no plan as confirmed and unknown, with the plans that do not apply and the comprehensive plan as guidance (P1 a)', (assert) => {
    const pb = D.require('data/plan-basis');
    const full = (rows) => rows.map((o) => Object.assign({ objekttyp: '', geometri: '' }, o));
    const source = { connectorName: 'Provkälla', fetchedAt: '2026-12-01T10:00:00Z' };
    const dp = pb.planFrom({ id: 'dp1', name: 'Provplan', plan: { slag: 'detaljplan', beteckning: 'DP-1', namn: 'Provplan', status: 'Laga kraft', datumLagakraft: '2020-05-01' }, source }, ROWS());
    const old = pb.planFrom({ id: 'dp0', name: 'Gamla planen', plan: { slag: 'detaljplan', namn: 'Gamla planen', status: 'Upphävd', datumLagakraft: '1975-01-01' } }, full([{ objekttyp: 'planomrade', geometri: rect(0, 0, 100, 100) }]));
    const ob = pb.planFrom({ id: 'ob1', name: 'Provbestämmelser', plan: { slag: 'detaljplan', typ: 'Områdesbestämmelser', namn: 'Provbestämmelser' }, createdAt: '2026-11-30T08:00:00Z' }, full([{ objekttyp: 'planomrade', geometri: rect(200, 0, 300, 100) }]));
    const op = pb.planFrom({ id: 'op1', name: 'Provöversiktsplan', plan: { slag: 'oversiktsplan', namn: 'Provöversiktsplan' } },
      full([{ tema: 'Mark- och vattenanvändning', namn: 'Bostäder', geometri: rect(-500, -500, 150, 500) }, { tema: 'Plangeometri', namn: 'Hela kommunen', geometri: rect(-1000, -1000, 1000, 1000) }]));
    assert.deepEqual([dp.slag, old.slag, ob.slag, op.slag, op.areas.length], ['detaljplan', 'detaljplan', 'omradesbestammelser', 'oversiktsplan', 1], 'the kinds, and the comprehensive plan\'s outline is no guidance');
    const plans = [old, dp, ob, op];
    const at = (x, y, confirmed) => pb.basisAt({ e: E0 + x, n: N0 + y }, plans, confirmed);
    const inPlan = at(10, 10);
    assert.deepEqual([inPlan.basis, inPlan.plans.map((p) => p.id), inPlan.gone.map((p) => p.id), inPlan.held], ['detaljplan', ['dp1'], ['dp0'], 3], 'in the plan that applies; the repealed one told apart');
    const p = inPlan.plans[0];
    assert.deepEqual([p.beteckning, p.status, p.datum, p.from, p.got, p.areas], ['DP-1', 'Laga kraft', '2020-05-01', 'Provkälla', '2026-12-01', undefined], 'its designation, status, date and source, without its areas');
    assert.deepEqual(inPlan.overview, [{ plan: 'Provöversiktsplan', tema: 'Mark- och vattenanvändning', namn: 'Bostäder', precisering: '' }], 'the comprehensive plan as guidance');
    const regulated = at(250, 50);
    assert.deepEqual([regulated.basis, regulated.plans.map((x) => x.id), regulated.overview.length, regulated.plans[0].got], ['omradesbestammelser', ['ob1'], 0, '2026-11-30'], 'area regulations where no detailed plan holds the place');
    assert.deepEqual([at(400, 50).basis, at(400, 50).held], ['okand', 3], 'no plan of the workspace here is unknown, not no plan');
    const confirmed = { date: '2026-12-04', e: E0 + 400, n: N0 + 50 };
    assert.deepEqual([at(400, 50, confirmed).basis, at(450, 80, confirmed).basis, at(600, 50, confirmed).basis], ['ingen', 'ingen', 'okand'], 'the confirmation holds within 100 m of its place');
    assert.equal(at(10, 10, Object.assign({}, confirmed, { e: E0 + 10, n: N0 + 10 })).basis, 'detaljplan', 'a plan of the workspace goes before a confirmation');
    assert.deepEqual([pb.basisAt({ e: E0, n: N0 }, []).basis, pb.basisAt({ e: E0, n: N0 }, []).held], ['okand', 0], 'no plans at all');
    assert.ok(pb.isRegulation({ typ: '', namn: 'Områdesbestämmelser för Provbyn' }) && !pb.isRegulation({ typ: 'Detaljplan', namn: 'Provplan' }), 'area regulations by their type or name');
    // A proposal (F517 a): the basis where nothing in force holds the place, never before a plan in force; a repealed one never.
    const draft = pb.planFrom({ id: 'dp2', name: 'Förslaget', plan: { slag: 'detaljplan', namn: 'Förslaget', status: 'Granskning' } }, full([{ objekttyp: 'planomrade', geometri: rect(0, 0, 500, 100) }]));
    const withDraft = (x, y, c) => pb.basisAt({ e: E0 + x, n: N0 + y }, [old, dp, ob, op, draft], c);
    const proposed = withDraft(400, 50, confirmed);
    assert.deepEqual([proposed.basis, proposed.plans.map((x) => x.id), proposed.gone.length], ['forslag', ['dp2'], 0], 'the proposal is the basis, also before a confirmation of no plan');
    const both = withDraft(10, 10);
    assert.deepEqual([both.basis, both.plans.map((x) => x.id), both.gone.map((x) => x.id).sort()], ['detaljplan', ['dp1'], ['dp0', 'dp2']], 'a plan in force goes before the proposal');
    assert.deepEqual([pb.notInForce('Samråd'), pb.notInForce('granskning'), pb.notInForce('Upphävd'), pb.notInForce('Ersatt'), pb.notInForce('Laga kraft'), pb.notInForce('')], ['forslag', 'forslag', 'upphord', 'upphord', '', '']);
    assert.deepEqual([pb.notInForce('påbörjad'), pb.notInForce('antagen'), pb.notInForce('överklagad'), pb.notInForce('Antagen', '2020-03-01'), pb.notInForce('Vedtaget')], ['forslag', 'forslag', 'forslag', '', ''], 'a plan the app has begun is no plan in force, nor one adopted before it has gained legal force (P-1538)');
    const ended = pb.basisAt({ e: E0 + 50, n: N0 + 50 }, [old]);
    assert.deepEqual([ended.basis, ended.gone.map((x) => x.id)], ['okand', ['dp0']], 'a repealed plan is never the basis');
    return 'ok';
  });

  test('plan basis: a municipality\'s map of its plans tells detailed plans and area regulations by their category, without provisions, and is no map of property boundaries (P-715)', async (assert) => {
    const datasets = D.require('data/datasets');
    const maps = D.require('data/plan-maps'); const pb = D.require('data/plan-basis');
    const t = D.require('ui/i18n').t;
    assert.deepEqual(['Områdesbestämmelse', 'Ändringsområdesbestämmelse', 'Detaljplan', 'Ändringsdetaljplan', 'Stadsplan', 'Byggnadsplan', 'Generalsplan', 'Uppgift saknas', null].map(maps.slagOf),
      ['omradesbestammelser', 'omradesbestammelser', 'detaljplan', 'detaljplan', 'detaljplan', 'detaljplan', '', '', '']);
    assert.deepEqual(maps.columnsOf(['aktbet', 'popularnam', 'datum', 'kategori', 'geometri'].map((name) => ({ name }))), { kategori: 'kategori', beteckning: 'aktbet', namn: 'popularnam', datum: 'datum' });
    assert.equal(maps.columnsOf(['kategori', 'geometri'].map((name) => ({ name }))), null, 'a category alone is no plan');
    assert.ok(pb.isRegulation({ typ: '', kategori: 'Ändringsområdesbestämmelse', namn: 'Provbyn' }), 'a plan with the category');
    const columns = ['aktbet', 'popularnam', 'datum', 'kategori', 'geometri'].map((name) => ({ name, type: 'text' }));
    const made = [];
    const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Under plankartan');
    made.push(meta.id);
    const mount = document.createElement('div'); document.body.appendChild(mount);
    try {
      const map = await datasets.create({ name: 'Gällande detaljplaner', columns, rows: [['P93/2', 'Provskäret', '1992-10-29', 'Områdesbestämmelse', rect(200, 0, 300, 100)], ['P12/19', 'Provbyn', '2012-06-21', 'Detaljplan', rect(0, 0, 100, 100)],
        ['P70/1', 'Gamla byn', '1970-01-01', 'Stadsplan', rect(0, 0, 50, 50)], ['G1', 'Allt', '1950-01-01', 'Generalsplan', rect(-900, -900, 900, 900)]] });
      const other = await datasets.create({ name: 'Fastigheter', columns: [{ name: 'beteckning', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Prov 1:1', rect(200, 0, 300, 100)]] });
      made.push(map.id, other.id);
      const list = [{ id: map.id, name: map.name, kind: 'table' }, { id: other.id, name: other.name, kind: 'table' }];
      assert.deepEqual([await maps.isPlanMap(map.id), await maps.isPlanMap(other.id)], [true, false]);
      const at = (x, y) => pb.basisOf(meta.id, { e: E0 + x, n: N0 + y }, list);
      const regulated = await at(250, 50);
      assert.deepEqual([regulated.basis, regulated.plans.length, regulated.mapped.map((m) => m.beteckning)], ['omradesbestammelser', 0, ['P93/2']], 'area regulations, known from the map alone');
      const planned = await at(20, 20);
      assert.deepEqual([planned.basis, planned.mapped.map((m) => m.beteckning)], ['detaljplan', ['P12/19', 'P70/1']], 'the newest first');
      assert.deepEqual([(await at(400, 50)).basis, (await at(400, 50)).mapped.length], ['okand', 0], 'outside every outline nothing is said');
      const land = { toTM: (x, y) => [E0 + 250 + x, N0 + 50 + y] };
      const found = await D.require('data/site-facts').landAt(list, land, [0, 0]);
      assert.equal(found && found.label, 'Prov 1:1', 'the property, never the plan\'s outline');
      const parcels = await D.require('data/plan-meter').parcelsOf(land, list);
      assert.deepEqual(parcels && parcels.sources, ['Fastigheter'], 'nor as a boundary');
      const view = D.require('ui/kinds/plan-basis-view').create({ modelId: meta.id, datasets: () => list });
      mount.appendChild(view.el);
      await view.update({ e: E0 + 250, n: N0 + 50 }, 'origin');
      assert.equal(view.el.querySelector('[data-plan-basis-is]').getAttribute('data-plan-basis-is'), 'omradesbestammelser');
      const line = view.el.querySelector('[data-plan-basis-mapped]');
      assert.ok(line.textContent.includes('P93/2') && line.textContent.includes('Provskäret') && view.el.textContent.includes(t('planbasis.mapped.help')), 'named, and said to be without provisions');
    } finally { mount.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('plan basis: the view offers to fetch plans or confirm that the municipality says there is none, keeps the confirmation in the model\'s dataset and takes it back (P1 a)', async (assert) => {
    const datasets = D.require('data/datasets');
    const pb = D.require('data/plan-basis');
    const t = D.require('ui/i18n').t;
    const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Utan plan');
    const mount = document.createElement('div'); document.body.appendChild(mount);
    try {
      let fetched = 0;
      const view = D.require('ui/kinds/plan-basis-view').create({ modelId: meta.id, datasets: () => [], onFetch: () => { fetched++; } });
      mount.appendChild(view.el);
      await view.update(null);
      assert.ok(view.el.querySelector('[data-plan-basis-noplace]'), 'a model not on the map is told so');
      await view.update({ e: E0 + 400, n: N0 + 50 }, 'extent');
      assert.equal(view.el.querySelector('[data-plan-basis-is]').getAttribute('data-plan-basis-is'), 'okand');
      assert.ok(view.el.textContent.includes(t('planbasis.okand.none')), 'no plan in the workspace');
      /** @type {any} */ (view.el.querySelector('[data-plan-basis-fetch] button') || view.el.querySelector('[data-plan-basis-fetch]')).click();
      assert.equal(fetched, 1, 'Hämta planer opens where plans are fetched');
      /** @type {any} */ (view.el.querySelector('[data-plan-basis-confirm] button') || view.el.querySelector('[data-plan-basis-confirm]')).click();
      await waitFor(() => view.el.querySelector('[data-plan-basis-is="ingen"]'), 5000, 'no plan');
      const kept = await pb.confirmationOf(meta.id);
      assert.ok(kept && /^\d{4}-\d{2}-\d{2}$/.test(kept.date) && Math.abs(kept.e - (E0 + 400)) < 0.1, 'kept with its date and place: ' + JSON.stringify(kept));
      assert.ok(view.el.textContent.includes(kept.date), 'and told with its date');
      datasets.close(meta.id);
      assert.ok(await pb.confirmationOf(meta.id), 'still there when the dataset is opened again');
      /** @type {any} */ (view.el.querySelector('[data-plan-basis-withdraw] button') || view.el.querySelector('[data-plan-basis-withdraw]')).click();
      await waitFor(() => view.el.querySelector('[data-plan-basis-is="okand"]'), 5000, 'unknown again');
      assert.equal(await pb.confirmationOf(meta.id), null, 'taken back');
    } finally {
      mount.remove();
      await datasets.remove(meta.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('plan basis: a plan proposal that holds the place is the basis, said plainly not to have gained legal force (F517 a)', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    const t = D.require('ui/i18n').t;
    const made = [];
    const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Vid förslaget');
    made.push(meta.id);
    const mount = document.createElement('div'); document.body.appendChild(mount);
    try {
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Förslaget', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Förslaget', status: 'Samråd', crs: 'EPSG:3006' } } });
      made.push(p.id);
      const list = [Object.assign({ kind: 'plan', name: 'Förslaget' }, p)];
      const view = D.require('ui/kinds/plan-basis-view').create({ modelId: meta.id, datasets: () => list });
      mount.appendChild(view.el);
      await view.update({ e: E0 + 20, n: N0 + 20 }, 'origin');
      const badge = view.el.querySelector('[data-plan-basis-is]');
      assert.deepEqual([badge.getAttribute('data-plan-basis-is'), badge.getAttribute('kind'), badge.textContent], ['forslag', 'warn', t('planbasis.forslag')], 'the proposal is the basis, with a warning');
      assert.ok(view.el.querySelector('[data-plan-basis-proposal]').textContent === t('planbasis.forslag.help') && /laga kraft/.test(t('planbasis.forslag.help')), 'said plainly not to be in force');
      assert.ok(view.el.querySelector(`[data-plan-basis-plan="${p.id}"]`).textContent.includes('Samråd'), 'the plan with its status');
      assert.ok(!view.el.textContent.includes(t('planbasis.okand.outside.one')) && !view.el.querySelector('[data-plan-basis-gone]'), 'not said to miss the place, and named once');
      // The card Pröva mot detaljplanen chooses it and says so beside the choice.
      await D.ensure(['kontrollera'], () => null);
      const card = D.require('ui/kinds/plan-check-card').card({ ui: D.require('ui/basic'), store: { get: () => ({ datasets: list }), set: () => {} }, shell: { activate: () => {} } }, meta);
      mount.appendChild(card);
      const warned = card.querySelector('[data-plancheck-notinforce]');
      assert.ok(warned && warned.getAttribute('data-plancheck-notinforce') === 'forslag' && warned.textContent.includes(t('plancheck.proposal', { status: 'Samråd' })), 'the card warns: ' + (warned ? warned.textContent : 'none'));
      // A house outside the plan fails, and the card says what 9 kap. 60 § PBL still allows, in the wording of today (P-367).
      const house = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({ style: true, map: [511600, 6570600] })], 'hus.ifc'), { format: 'model' }, null, 'Huset utanför'); made.push(house.id);
      const other = D.require('ui/kinds/plan-check-card').card({ ui: D.require('ui/basic'), store: { get: () => ({ datasets: list }), set: () => {} }, shell: { activate: () => {} } }, house); mount.appendChild(other); assert.equal(await other.check.run(), '');
      const dates = D.require('data/rule-dates'); const allowed = other.querySelector('[data-plancheck-result="fail"] [data-plancheck-deviation]'); assert.ok(allowed && allowed.textContent === t('plancheck.deviation.' + (dates.today() < '2027-03-01' ? 'sfs2025-974' : 'sfs2026-2154')) && /9 kap\. 60 §.*1 (mars|March) 2027/.test(allowed.textContent), other.textContent.slice(0, 400));
      // Hämta ur planen writes it as a proposal on the IfcSite.
      const steps = D.require('data/site-facts').stepsOf({ basis: 'forslag', plan: { namn: 'Förslaget', beteckning: 'F-1', slag: 'detaljplan', status: 'Samråd' }, limits: {} }, 'site-guid');
      assert.equal(steps[0][1].description, t('planbasis.forslag.doc') + ' (Samråd)', 'the document reference says it is a proposal');
    } finally {
      mount.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('plan basis: Sök hos Lantmäteriet searches the NGP API in a box around the place, lists the plans and fetches one, after which the basis is read again (P1 a2)', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    await D.ensure(['sources'], () => null);
    const common = D.require('api/families/common');
    const ngp = D.require('api/ngp-plans');
    const realPost = common.postJson; const realFetch = ngp.fetchPlan;
    const asked = []; const taken = []; const list = []; const made = [];
    const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Söker plan');
    made.push(meta.id);
    const mount = document.createElement('div'); document.body.appendChild(mount);
    // The NGP API stubbed: one plan at the place; fetching it keeps the test plan as a dataset.
    common.postJson = async (connector, url, body) => {
      asked.push({ connector: connector.id, url, body });
      return { type: 'FeatureCollection', features: [{ id: 'f1', collection: '1262', properties: { detaljplan: { objektidentitet: 'plan-1', beteckning: 'DP-9', namn: 'Hittad plan', status: 'laga kraft', datumLagakraft: '2020-05-04' }, providers: [{ name: 'Lomma' }] } }] };
    };
    ngp.fetchPlan = async (connector, hit) => {
      taken.push([connector.id, hit.id]);
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Hittad plan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Hittad plan', beteckning: 'DP-9', crs: 'EPSG:3006' } } });
      made.push(p.id);
      list.push(Object.assign({ kind: 'plan', name: 'Hittad plan' }, p));
      return { meta: p, skipped: [], fallback: '' };
    };
    try {
      const view = D.require('ui/kinds/plan-basis-view').create({ modelId: meta.id, datasets: () => list });
      mount.appendChild(view.el);
      await view.update({ e: E0 + 20, n: N0 + 20 }, 'origin');
      assert.equal(view.el.querySelector('[data-plan-basis-is]').getAttribute('data-plan-basis-is'), 'okand');
      assert.equal(asked.length, 0, 'nothing asked before the press');
      /** @type {any} */ (view.el.querySelector('[data-plan-basis-search] button')).click();
      await waitFor(() => view.el.querySelector('[data-plan-basis-hit="plan-1"]'), 10000, 'the plan found');
      const a = asked[0];
      assert.equal(a.connector, 'lantmateriet-ngp-detaljplan', 'Lantmäteriet\'s source');
      assert.ok(/\/search\?crs=/.test(a.url) && a.body.query['feature.typ'].eq === 'detaljplan', 'a search for detailed plans: ' + a.url);
      const ll = D.require('data/geo').swerefToWgs84(E0 + 20, N0 + 20);
      const b = a.body.bbox;
      assert.ok(b[0] < ll[0] && b[2] > ll[0] && b[1] < ll[1] && b[3] > ll[1] && (b[3] - b[1]) * 111320 < 2 * ngp.NEAR_M + 1, 'a box of 50 m around the place: ' + JSON.stringify(b));
      assert.ok(view.el.querySelector('[data-plan-basis-hit="plan-1"]').textContent.includes('Hittad plan (DP-9), laga kraft, Lomma'), 'the plan with its status and municipality');
      /** @type {any} */ (view.el.querySelector('[data-plan-basis-take="plan-1"] button')).click();
      await waitFor(() => view.el.querySelector('[data-plan-basis-is="detaljplan"]'), 10000, 'the basis read again');
      assert.deepEqual(taken, [['lantmateriet-ngp-detaljplan', 'plan-1']], 'the hit fetched from the same source');
      assert.ok(!view.el.querySelector('[data-plan-basis-found]'), 'the list gone');
    } finally {
      common.postJson = realPost; ngp.fetchPlan = realFetch;
      mount.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('plan under the storey: the georeference inverted, and the plan\'s areas near the place carried into the model\'s own coordinates by kind (P1 b)', (assert) => {
    const pc = D.require('data/plan-check');
    const pu = D.require('data/plan-underlay');
    const conv = (crs, e, n, a, b, k) => `#1=IFCPROJECTEDCRS('${crs}',$,$,$,$,$,$);\n#2=IFCMAPCONVERSION(#9,#1,${e},${n},0.,${a},${b},${k});`;
    for (const [crs, e, n] of [['EPSG:3006', E0 + '.', N0 + '.'], ['EPSG:3011', '150000.', '6580000.']]) {
      const place = pc.placementOf(conv(crs, e, n, '0.8', '0.6', '1.'));
      const back = pu.fromTMOf(place);
      const worst = [[0, 0], [37.5, -12.25], [-200, 310]].reduce((m, [x, y]) => { const tm = place.toTM(x, y); const q = back(tm[0], tm[1]); return Math.max(m, Math.hypot(q[0] - x, q[1] - y)); }, 0);
      assert.ok(worst < 1e-3, crs + ' and back within a millimetre: ' + worst);
    }
    const shifted = { toTM: (x, y) => [E0 + 10 + x, N0 + 10 + y] };
    const areas = ROWS().map(pc.areaOf).filter(Boolean);
    const items = pu.itemsOf(areas, /** @type {any} */ (pu.fromTMOf(shifted)), { e: E0 + 10, n: N0 + 10 }, (a) => pu.kindOf(a.row, null));
    assert.deepEqual(items.map((i) => i.kind), ['allman', 'kvarter', 'prick', 'boundary'], 'the uses, prickmark and the boundary, bottom first; the other provisions are not drawn');
    const kvarter = items.find((i) => i.kind === 'kvarter');
    assert.ok(kvarter.rings[0].some((q) => Math.hypot(q[0] + 10, q[1] + 10) < 1e-3) && kvarter.rings[0].some((q) => Math.hypot(q[0] - 50, q[1] - 90) < 1e-3), 'the kvartersmark from −10, −10 to 50, 90 in the model, within a millimetre (the fixture rounds its degrees): ' + JSON.stringify(kvarter.rings[0]));
    assert.equal(kvarter.label, 'B', 'with its designation');
    assert.equal(pu.itemsOf(areas, /** @type {any} */ (pu.fromTMOf(shifted)), { e: E0 + 5000, n: N0 }, () => 'overview').length, 0, 'nothing beyond reach');
    return 'ok';
  });

  test('plan under the storey: Vy in Bearbeta draws the plan of the workspace under the storey, snaps to its corners and hides it (P1 b)', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    const fixtures = D.require('tests/fixtures/ifc');
    const t = D.require('ui/i18n').t;
    // The model's origin at E0 + 10, N0 + 10: the plan's corner at E0, N0 is −10, −10 in the model.
    const text = fixtures.ifcText({ walls: 2 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0 + 10}.,${N0 + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const made = [];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await D.require('io/import').run(new File([text], 'underlag.ifc'), { format: 'model' }, null, 'Underlagshuset');
      made.push(meta.id);
      assert.equal(await D.require('data/plan-underlay').underlayOf(meta.id, null, []), null, 'none for a model not on the map');
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Provplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Provplan', beteckning: 'DP-1', crs: 'EPSG:3006' } } });
      made.push(p.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id) && shell.store.get().datasets.some((d) => d.id === p.id), 5000, 'both in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root));
      sel.value = 'Plan 1';
      sel.dispatchEvent(new Event('change'));
      // A render may replace the plan's element while it is drawn: always read the plan shown now.
      const shown = () => { const m = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return m && m._dmStorey; };
      let view = await waitFor(shown, 30000, 'the plan drawn');
      const toggle = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan-under-toggle]'), 30000, 'the plan under the storey'));
      // The underlay is drawn after its line appears.
      view = await waitFor(() => { const v = shown(); return v && Object.keys(v.underlaid()).length ? v : null; }, 10000, 'the plan drawn under the storey').catch(() => shown() || view);
      assert.deepEqual(view.underlaid(), { allman: 1, kvarter: 1, prick: 1, boundary: 1 }, 'the boundary, the uses and prickmark');
      const line = root.querySelector('[data-model-plan-under]').textContent;
      assert.ok(line.includes('Provplan (DP-1)'), 'the plan named: ' + line);
      const z = view.frame.origin[2];
      const snap = view.snapNear([-10.2, -9.85, z], 0.5, null);
      assert.ok(snap && snap.kind === 'end' && Math.hypot(snap.at[0] + 10, snap.at[1] + 10) < 1e-3, 'a point snaps to the plan\'s corner: ' + JSON.stringify(snap));
      (toggle.querySelector('button') || toggle).click();
      await waitFor(() => !Object.keys(view.underlaid()).length, 5000, 'hidden');
      const again = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan-under-toggle]'), 5000, 'the button again'));
      assert.ok(again.textContent.includes(t('model.plan.under.show')), 'the button shows it again');
      const far = view.snapNear([-10.2, -9.85, z], 0.5, null);
      assert.ok(!far || Math.hypot(far.at[0] + 10, far.at[1] + 10) > 1e-3, 'a hidden plan is not snapped to');
      (again.querySelector('button') || again).click();
      await waitFor(() => view.underlaid().boundary === 1, 5000, 'shown again');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('building right meter: the change set\'s walls and slabs as parts in the model\'s coordinates, on their storey\'s plane (P1 c)', (assert) => {
    const pm = D.require('data/plan-meter');
    const boundsOf = (tris) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], tris[i + k]); b[k + 3] = Math.max(b[k + 3], tris[i + k]); } return b.map((v) => Math.round(v * 1000) / 1000); };
    const storeys = [{ name: 'Plan 2', elevation: 3, frame: { origin: [0, 0, 3], angle: 0 } }, { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } },
      { name: 'Vriden', elevation: 0, frame: { origin: [10, 0, 6], angle: Math.PI / 2 } }];
    const parts = pm.draftParts([
      { tool: 'create_wall', start: [0, 0], end: [4, 0], thickness: null, height: null },
      { tool: 'create_wall', storey: 'Plan 2', start: [0, 0], end: [0, 5], thickness: 0.3, height: 2.5 },
      { tool: 'create_slab', storey: 'Plan 1', outline: [[0, 0], [4, 0], [4, 5], [0, 5]], thickness: null },
      { tool: 'create_wall', storey: 'Vriden', start: [0, 0], end: [2, 0], thickness: 0.2, height: 1 },
      { tool: 'create_wall', storey: 'Okänd', start: [0, 0], end: [2, 0] },
      { tool: 'create_door', host: 'new-1' }], storeys);
    assert.deepEqual(parts.map((p) => [p.storey, p.kind]), [['Plan 1', 'IfcWall'], ['Plan 2', 'IfcWall'], ['Plan 1', 'IfcSlab'], ['Vriden', 'IfcWall']], 'walls and slabs only, on the lowest storey without one, none on a storey the model lacks');
    assert.deepEqual(boundsOf(parts[0].tris), [0, -0.1, 0, 4, 0.1, 3], 'a wall as thick and high as a type would leave it, 0.2 m and 3 m');
    assert.deepEqual(boundsOf(parts[1].tris), [-0.15, 0, 3, 0.15, 5, 5.5], 'a wall on its storey');
    assert.deepEqual(boundsOf(parts[2].tris), [0, 0, -0.25, 4, 5, 0], 'a slab with its top at the storey');
    assert.deepEqual(boundsOf(parts[3].tris), [9.9, 0, 6, 10.1, 2, 7], 'a storey turned a quarter: its X axis to the north');
    assert.equal(parts[0].tris.length, 12 * 9, 'a box of twelve triangles');
    return 'ok';
  });

  test('building right meter: the least distances to the plan\'s boundary and to prickmark, and the numbers with the plan\'s limits (P1 c)', async (assert) => {
    const pc = D.require('data/plan-check');
    const pm = D.require('data/plan-meter');
    const rows = ROWS();
    const near = await pc.buildingOf(box(5, 60, 15, 70, 7), place(10));
    assert.deepEqual(pm.distancesOf(near, rows), { boundary: 5, prick: 15 }, '5 m to the boundary on the west, 15 m to the prickmark on the east');
    const ok = pm.summaryOf(near, pc.check(near, rows), pm.distancesOf(near, rows));
    assert.deepEqual([ok.area.value, ok.area.limit, ok.area.status], [100, null, null], 'no limit on the building area outside e1');
    assert.deepEqual([ok.height.value, ok.height.limit, ok.height.status, ok.placed], [7, 8, 'ok', 'ok'], 'the height under h1');
    const big = await pc.buildingOf(box(5, 10, 25, 30, 9), place(10));
    const bad = pm.summaryOf(big, pc.check(big, rows), pm.distancesOf(big, rows));
    assert.deepEqual([bad.area.value, bad.area.limit, bad.area.status], [400, 200, 'fail'], 'over the building area of e1');
    assert.deepEqual([bad.height.limit, bad.height.status], [8, 'fail'], 'over the height of h1');
    const on = await pc.buildingOf(box(25, 60, 35, 70, 5), place(10));
    const d = pm.distancesOf(on, rows);
    assert.equal(d.prick, 0, 'on the prickmark');
    assert.equal(pm.summaryOf(on, pc.check(on, rows), d).placed, 'prick');
    const free = pm.summaryOf(near, null, null);
    assert.deepEqual([free.area.limit, free.height.limit, free.placed, free.boundary], [null, null, null, null], 'without a plan, the numbers alone');
    return 'ok';
  });

  test('building right meter: outside the plan only when the building is outside the plan boundary, and where the plan has no use it says that (G467)', async (assert) => {
    const pc = D.require('data/plan-check'); const pm = D.require('data/plan-meter'); const card = D.require('ui/kinds/plan-check-card'); const trial = D.require('data/site-trial');
    const [bound, use] = ROWS(); const of = async (/** @type {any[]} */ parts, /** @type {any[]} */ rows) => { const b = await pc.buildingOf(parts, place(10)); const c = pc.check(b, rows); return { c, placed: pm.summaryOf(b, c, pm.distancesOf(b, rows)).placed, at: c.findings.map((f) => [f.check, f.status]) }; };
    const inside = box(70, 10, 82, 18, 5); const said = (/** @type {any} */ r, i = 0) => card.wordsOf(r.c.findings[i]).said;
    let r = await of(inside, [bound]); assert.deepEqual([r.placed, r.at], ['nouse', [['nouse', 'unknown']]], 'a boundary alone, the house inside it'); assert.ok(said(r).startsWith(D.t('plancheck.nouse', { share: '100' })), said(r));
    const verdict = (/** @type {any} */ x) => trial.judge({ basis: { basis: 'detaljplan', plans: [{}] }, findings: x.c.findings, conditions: [], neighbours: null }).key;
    assert.equal(verdict(r), 'mapped', 'a plan without provisions is no plan to be against');
    r = await of(inside, [bound, use]); assert.deepEqual([r.placed, r.at, verdict(r)], ['nouse', [['nouse', 'unknown']], 'weigh'], 'beside the only use');
    r = await of(inside, [use]); assert.deepEqual([r.placed, r.at], ['offuse', [['outside', 'fail']]], 'without the boundary only the uses are known'); assert.ok(said(r).startsWith(D.t('plancheck.outside', { share: '100' })), said(r));
    r = await of(box(120, 10, 132, 18, 5), [bound, use]); assert.deepEqual([r.placed, r.at, verdict(r)], ['outside', [['outside', 'fail']], 'against'], 'wholly outside'); assert.ok(said(r).startsWith(D.t('plancheck.outside.bounds', { share: '100' })), said(r));
    r = await of(box(94, 10, 106, 18, 5), [bound, use]); assert.deepEqual([r.placed, r.at], ['partly', [['outside', 'fail'], ['nouse', 'unknown']]], 'over the boundary');
    for (const k of ['prick', 'outside', 'partly', 'offuse', 'use', 'nouse']) assert.ok(D.require('ui/i18n').has('model.plan.meter.placed.' + k), k);
    return 'ok';
  });

  test('building right meter: under the plan in Bearbeta with the card\'s numbers, and the change set\'s walls counted (P1 c)', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    const fixtures = D.require('tests/fixtures/ifc');
    const text = fixtures.ifcText({ walls: 2 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0 + 10}.,${N0 + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const made = [];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await D.require('io/import').run(new File([text], 'matare.ifc'), { format: 'model' }, null, 'Mätarhuset');
      made.push(meta.id);
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Provplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Provplan', beteckning: 'DP-1', crs: 'EPSG:3006' } } });
      made.push(p.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id) && shell.store.get().datasets.some((d) => d.id === p.id), 5000, 'both in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root));
      sel.value = 'Plan 1';
      sel.dispatchEvent(new Event('change'));
      const meterEl = /** @type {any} */ (await waitFor(() => { const el = root.querySelector('[data-model-plan-meter]'); return el && el._dmMeter ? el : null; }, 60000, 'the meter'));
      const got = meterEl._dmMeter;
      const card = await D.require('ui/kinds/plan-check-card').run(meta.id, p.id);
      assert.equal(got.building.area, card.building.area, 'the building area as the card gives it');
      const h1 = card.findings.find((f) => f.check === 'height');
      assert.ok(h1 && got.summary.height.value === h1.value && got.summary.height.limit === 8, 'the height and its limit as the card gives them: ' + JSON.stringify(got.summary.height));
      assert.ok(meterEl.querySelector('[data-model-plan-meter-area]') && meterEl.querySelector('[data-model-plan-meter-height]').getAttribute('data-model-plan-meter-height') === 'ok', 'the line: ' + meterEl.textContent);
      assert.ok(meterEl.querySelector('[data-model-plan-meter-boundary]') && got.summary.boundary > 0, 'the distance to the boundary');
      // A wall of the change set 20 m long: the building area grows by its footprint.
      const storeys = (await D.require('data/ifc-step').plan((await D.require('data/model').original(meta.id)).bytes)).storeys;
      const more = await D.require('data/plan-meter').measure(meta.id, p.id, { ops: [{ tool: 'create_wall', storey: 'Plan 1', start: [-5, 0], end: [-5, 20], thickness: 0.5, height: 4 }], storeys });
      assert.equal(more.drafted, 1);
      assert.ok(Math.abs(more.building.area - got.building.area - 10) < 1, 'the wall\'s 10 m² counted: ' + more.building.area + ' against ' + got.building.area);
      // A wall, not a slab on the ground alone: a part whose top is under 0.6 m is no building area (SS 21054 6.3.1).
      const onPrick = await D.require('data/plan-meter').measure(meta.id, p.id, { ops: [{ tool: 'create_wall', storey: 'Plan 1', start: [25, 5], end: [40, 5], thickness: 0.3, height: 3 }], storeys });
      assert.equal(onPrick.summary.placed, 'prick', 'a wall drawn onto the prickmark shows at once');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('plan at the place: the plan\'s height volumes in the model\'s coordinates, on the ground, over the zero plane only with the model\'s height (P1 d)', (assert) => {
    const ps = D.require('data/plan-site');
    const got = ps.volumesIn(ROWS(), place(10), { base: 0 });
    const byId = (r, id) => r.volumes.find((v) => v.row.objektid === id);
    assert.deepEqual([got.volumes.length, got.flat, got.unplaced], [2, 4, 0], 'h1 and +20,0 as volumes; the uses, e1 and prickmark flat');
    assert.deepEqual([byId(got, 'h').bottom, byId(got, 'h').top, byId(got, 'h').absolute], [0, 8, false], 'Högsta nockhöjd 8 m from the ground');
    assert.deepEqual([byId(got, 'z').bottom, byId(got, 'z').top, byId(got, 'z').absolute], [0, 10, true], '+20,0 over the zero plane in a model whose Z = 0 is +10,0');
    const xs = byId(got, 'h').rings[0].map((q) => q[0]); const ys = byId(got, 'h').rings[0].map((q) => q[1]);
    assert.deepEqual([Math.round(Math.min(...xs)), Math.round(Math.max(...xs)), Math.round(Math.min(...ys)), Math.round(Math.max(...ys))], [0, 60, 0, 100], 'the area in the model\'s own metres');
    const on = ps.volumesIn(ROWS(), place(10), { base: 0, groundAt: () => 2 });
    assert.deepEqual([byId(on, 'h').bottom, byId(on, 'h').top, byId(on, 'z').top], [2, 10, 10], 'standing on the ground at the area\'s middle');
    const lost = ps.volumesIn(ROWS(), place(null), { base: 0 });
    assert.deepEqual([lost.volumes.length, lost.unplaced], [1, 1], 'over the zero plane left out when the model does not say its height');
    const far = ps.volumesIn(ROWS(), { toTM: (x, y) => [E0 + 5000 + x, N0 + y], z0: 10 }, { base: 0 });
    assert.equal(far.volumes.length, 0, 'nothing drawn far from the model');
    return 'ok';
  });

  test('plan at the place: the ground from the terrain model over the building, in the model\'s heights or laid at its lowest point (P1 d)', async (assert) => {
    const ps = D.require('data/plan-site');
    const asked = [];
    const sample = async (pts) => { asked.push(pts.length); return { heights: pts.map((q, k) => (k === 0 ? null : 30 + (q[0] - E0) * 0.1)) }; };
    const box = ps.groundBox({ min: [10, 10, 0], max: [20, 20, 6] });
    assert.deepEqual(box, [-20, -20, 50, 50], 'the building and 30 m around it');
    const g = await ps.groundOf(place(10), [0, 0, 40, 40], sample, 0);
    assert.equal(asked[0], ps.GROUND_N * ps.GROUND_N, 'one grid of heights');
    assert.deepEqual([g.from, Math.round(g.at(20, 20) * 100) / 100, g.absAt(20, 20), g.at(100, 100)], ['model', 22, 32, null], 'the absolute height less the model\'s Z = 0; nothing outside');
    assert.deepEqual([g.z[0], g.z[1]], [20, 20.13], 'the grid in the model\'s heights from the north-west; a point without a height takes the lowest');
    const mid = await ps.groundOf(place(null), [0, 0, 40, 40], sample, -1);
    assert.deepEqual([mid.from, Math.round(mid.at(20, 20) * 100) / 100], ['middle', -1], 'without the model\'s height, the ground under the middle at its lowest point');
    assert.equal(await ps.groundOf(place(10), [0, 0, 40, 40], async (pts) => ({ heights: pts.map(() => null) }), 0), null, 'no heights, no ground');
    return 'ok';
  });

  test('plan at the place: Planen på platsen in the model\'s 3D view, and Mark ur höjdmodellen under it with the card measuring over that ground (P1 d)', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    const fixtures = D.require('tests/fixtures/ifc');
    const text = fixtures.ifcText({ walls: 2 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0 + 10}.,${N0 + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const made = [];
    await D.ensure(['api']);
    const heights = D.require('api/heights');
    const realAt = heights.at;
    const asked = [];
    // The terrain model stubbed: +15,0 in the west, rising a tenth of a metre a metre to the east.
    heights.at = async (pts) => { asked.push(pts.length); return { heights: pts.map((q) => 15 + (q[0] - E0) * 0.1), tiles: 1 }; };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await D.require('io/import').run(new File([text], 'platsen.ifc'), { format: 'model' }, null, 'Platshuset');
      made.push(meta.id); const { parcels } = await siteLayers(made);
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Platsplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Platsplan', beteckning: 'DP-2', crs: 'EPSG:3006' } } });
      made.push(p.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id) && shell.store.get().datasets.some((d) => d.id === p.id), 5000, 'both in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      const canvas = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 30000, 'the 3D view'));
      /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-site-toggle] button'), 5000, 'Planen på platsen')).click();
      const note = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-site-plan]'), 20000, 'the note'));
      assert.equal(note.getAttribute('data-model-site-plan'), p.id, 'the plan named: ' + note.textContent);
      assert.equal(canvas.getAttribute('data-model-site'), '2 flat', 'h1 and +20,0 as volumes, no ground yet');
      assert.equal(asked.length, 0, 'nothing asked before the press');
      // Without the key the dialog asks for it here, as the orthophoto's does; let go of, nothing more is said (G543).
      const press = () => /** @type {HTMLButtonElement} */ (root.querySelector('[data-model-site-terrain] button')); await waitFor(press, 5000, 'Mark ur höjdmodellen');
      const read = heights.at; heights.at = async () => { throw Object.assign(new Error('nyckel'), { code: 'key' }); };
      const { toast } = D.require('ui/overlays'); const show = toast.show; const said = []; toast.show = (text, o) => { said.push(text); return show.call(toast, text, o); };
      try {
        press().click(); const dialog = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog [data-basemap-key="ortho-se"]'), 10000, 'the dialog for the key')).closest('dialog');
        assert.ok(dialog.textContent.includes(D.t('heights.key')), 'for the height model: ' + dialog.textContent.slice(0, 200));
        const cancel = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent.trim() === D.t('common.cancel')); cancel.click();
        await waitFor(() => !press().disabled && !document.querySelector('dialog [data-basemap-key]'), 5000, 'let go of'); assert.ok(!said.includes('nyckel'), 'nothing said');
      } finally { heights.at = read; toast.show = show; }
      press().click();
      await waitFor(() => root.querySelector('[data-model-site-ground]'), 10000, 'the ground');
      assert.equal(asked[0], D.require('data/plan-site').GROUND_N ** 2, 'one grid of heights');
      assert.equal(canvas.getAttribute('data-model-site'), '2 ground', 'the volumes on the ground');
      assert.equal(root.querySelector('[data-model-site-ground]').getAttribute('data-model-site-ground'), 'model', 'in the model\'s heights from its map conversion');
      // A map layer on that ground (P-441), chosen in the note and taken away there.
      const add = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-site-note] [data-model-plan-layer-add]'), 10000, 'Kartlager på marken')); add.value = parcels.id; add.dispatchEvent(new Event('change'));
      await waitFor(() => canvas.getAttribute('data-model-site-lines') === '2', 10000, 'two boundaries on the ground');
      /** @type {HTMLElement} */ (await waitFor(() => root.querySelector(`[data-model-site-note] [data-model-plan-layer-remove="${parcels.id}"] button`), 5000, 'the layer named')).click();
      await waitFor(() => canvas.getAttribute('data-model-site-lines') === '0', 10000, 'taken away');
      // Refused the internet, the layer has its way on beside the list, also when the note is drawn anew, and the press makes the choice again (P-1512).
      const own = D.require('data/site-layers'); const real = own.layerOf; const { ConsentError } = D.require('platform/consent'); own.layerOf = async () => { throw new ConsentError('api', 'denied'); };
      const noted = (sel) => /** @type {any} */ (root.querySelector('[data-model-site-note] ' + sel));
      try { const list = await waitFor(() => !noted('[data-model-plan-layer-remove]') && noted('[data-model-plan-layer-add]'), 5000, 'the list again'); list.value = parcels.id; list.dispatchEvent(new Event('change')); await waitFor(() => noted('[data-consent-way="api"] button'), 10000, 'the way on'); } finally { own.layerOf = real; }
      const way = noted('[data-consent-way="api"] button'); way.click(); await waitFor(() => canvas.getAttribute('data-model-site-lines') === '2', 10000, 'the layer after all'); await waitFor(() => !noted('[data-consent-way]'), 5000, 'and the way on is gone');
      (await waitFor(() => noted(`[data-model-plan-layer-remove="${parcels.id}"] button`), 5000, 'the layer named again')).click(); await waitFor(() => canvas.getAttribute('data-model-site-lines') === '0', 10000, 'taken away again');
      const ground = D.require('viz/plan-3d').groundOf(p.id);
      const ll = D.require('data/geo').swerefToWgs84(E0 + 12, N0 + 12);
      assert.ok(ground && Math.abs(ground(ll[0], ll[1]) - 16.2) < 0.05, 'kept for the plan: ' + (ground && ground(ll[0], ll[1])));
      const card = await D.require('ui/kinds/plan-check-card').run(meta.id, p.id);
      const h1 = card.findings.find((f) => f.check === 'height');
      assert.equal(h1 && h1.ground, 'terrain', 'the card measures the height over the ground read');
      /** @type {HTMLElement} */ (root.querySelector('[data-model-site-toggle] button')).click();
      await waitFor(() => !canvas.hasAttribute('data-model-site') && !root.querySelector('[data-model-site-note]'), 5000, 'off again');
    } finally {
      heights.at = realAt;
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('map layers on the ground: outlines follow the ground, lie at the model\'s lowest point without one, and stop where the model is far', async (assert) => {
    const m = await D.ensure(['kontrollera'], () => D.require('ui/bearbeta/map-layers'));
    const layers = [{ items: [{ kind: 'parcel', rings: [[[0, 0], [12, 0], [12, 4]]] }, { kind: 'building', rings: [[[90000, 0], [90010, 0], [90010, 10]]] }] }];
    assert.deepEqual(m.linesOf(layers, 2, null), [{ kind: 'parcel', points: [[0, 0, 2.05], [12, 0, 2.05], [12, 4, 2.05]] }]);
    const over = m.linesOf(layers, 2, (x) => (x > 10 ? null : x)); const p = over[0].points;
    assert.deepEqual([over.length, p.length, p[1].map((v) => Math.round(v * 100) / 100), p[3]], [1, 5, [4, 0, 4.05], [12, 0, 2.05]], 'a corner each five metres at most, and the level outside the ground read');
    return 'ok';
  });

  /** A table of property areas and one of buildings near the plan's origin, with one row far away and the source's accuracy. */
  async function siteLayers(made) {
    const dsFiles = D.require('data/dataset-files');
    const parcels = await dsFiles.createDataset({ name: 'Fastigheter', columns: [{ name: 'fastighetsbeteckning', type: 'text' }, { name: 'lagesosakerhet', type: 'number' }, { name: 'geometri', type: 'text' }],
      rows: [['Provby 1:1', 0.5, rect(0, 0, 30, 40)], ['Provby 1:2', 2, rect(30, 0, 60, 40)], ['Bortby 9:9', 1, rect(5000, 0, 5030, 40)]] });
    made.push(parcels.id);
    const houses = await dsFiles.createDataset({ name: 'Byggnader', columns: [{ name: 'husnummer', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['1', rect(40, 10, 50, 20)]] });
    made.push(houses.id);
    return { parcels, houses };
  }

  test('map layers under the storey: property boundaries and buildings near the model in its coordinates, with the source\'s accuracy (P1 e)', async (assert) => {
    const sl = D.require('data/site-layers');
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      const { parcels, houses } = await siteLayers(made);
      const at = { toTM: (x, y) => [E0 + 10 + x, N0 + 10 + y], z0: 12 };
      const p = await sl.layerOf(parcels.id, at);
      assert.deepEqual([p.kind, p.rows, p.items.length, p.truncated, p.items[0].line, p.items[0].label], ['parcel', 2, 2, false, true, 'Provby 1:1'], 'the two near, as boundaries, with their designations');
      const xs = p.items[0].rings[0].map((q) => Math.round(q[0] * 100) / 100); const ys = p.items[0].rings[0].map((q) => Math.round(q[1] * 100) / 100);
      assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [-10, 20, -10, 30], 'in the model\'s own metres');
      assert.deepEqual(p.accuracy, { column: 'lagesosakerhet', min: 0.5, max: 2, words: [] }, 'the source\'s accuracy from its column');
      const h = await sl.layerOf(houses.id, at);
      assert.deepEqual([h.kind, h.items[0].line, h.accuracy], ['building', false, null], 'buildings by their name, as areas, without an accuracy');
      assert.equal(await sl.layerOf(parcels.id, null), null, 'none for a model not on the map');
      const list = [{ id: parcels.id, name: 'Fastigheter', kind: 'table' }, { id: houses.id, name: 'Byggnader', kind: 'table' }, { id: 'x', name: 'Planen', kind: 'plan' }];
      assert.deepEqual((await sl.candidatesIn(list)).map((c) => c.name), ['Fastigheter', 'Byggnader'], 'tables with places only');
      assert.deepEqual(sl.accuracyOf('kvalitet', ['God', 'God', 'Osäker', null]), { column: 'kvalitet', min: null, max: null, words: ['God', 'Osäker'] }, 'words as the values found');
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  });

  test('map layers: points are carried when asked for, and marked by a cross with an upright on the ground (P-441)', async (assert) => {
    const sl = D.require('data/site-layers'); const datasets = D.require('data/datasets'); const made = [];
    try {
      const geo = D.require('data/geo');
      const deg = (x, y) => geo.swerefToWgs84(E0 + x, N0 + y);
      const trees = await D.require('data/dataset-files').createDataset({ name: 'Träd', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }],
        rows: [['Ek', JSON.stringify({ type: 'Point', coordinates: deg(12, 7) })], ['Par', JSON.stringify({ type: 'MultiPoint', coordinates: [deg(1, 2), deg(3, 4)] })], ['Bort', JSON.stringify({ type: 'Point', coordinates: deg(9000, 0) })]] });
      made.push(trees.id);
      const place = { toTM: (x, y) => [E0 + x, N0 + y], z0: 0 };
      assert.equal((await sl.layerOf(trees.id, place)).items.length, 0, 'the checks that ask for areas and lines get no points');
      const l = await sl.layerOf(trees.id, place, { points: true });
      assert.deepEqual([l.rows, l.items.map((i) => [i.kind, i.label, i.rings.length].concat(i.at.map((v) => Math.round(v * 10) / 10)))], [2, [['point', 'Ek', 0, 12, 7], ['point', 'Par', 0, 1, 2], ['point', 'Par', 0, 3, 4]]]);
      const m = await D.ensure(['kontrollera'], () => D.require('ui/bearbeta/map-layers'));
      assert.equal(m.linesOf(new Map([['a', { items: [{ kind: 'parcel', rings: [[[0, 0], [12, 0]]] }, { kind: 'point', rings: [], at: [12, 7] }] }]]).values(), 2, null).length, 4, 'an iterator, which is read once, gives both the points and the outlines');
      const lines = m.linesOf([{ items: [{ kind: 'point', rings: [], at: [12, 7] }, { kind: 'point', rings: [], at: [90000, 0] }] }], 2, null);
      assert.deepEqual(lines.map((x) => x.points), [[[11.5, 7, 2.05], [12.5, 7, 2.05]], [[12, 6.5, 2.05], [12, 7.5, 2.05]], [[12, 7, 2.05], [12, 7, 3.05]]], 'and none for a point far away');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });

  test('map layers: a click takes the nearest line or point within reach, else the smallest area, where the ray meets the ground (P-441)', async (assert) => {
    const m = await D.ensure(['kontrollera'], () => D.require('ui/bearbeta/map-layers'));
    const square = (a, b) => [[a, a], [b, a], [b, b], [a, b], [a, a]];
    const layers = [{ id: 'a', items: [{ id: 1, area: true, rings: [square(0, 40), square(30, 35)] }, { id: 2, area: true, rings: [square(0, 10)] }, { id: 3, rings: [[[0, 20], [40, 20]]] }, { id: 4, rings: [], at: [25, 25] }] }];
    const at = (q) => { const got = m.itemAt(layers, q, 0.5); return got && got.item.id; };
    assert.deepEqual([at([5, 5]), at([15, 15]), at([15, 20.3]), at([25.2, 25.2]), at([32, 32]), at([50, 50])], [2, 1, 3, 4, null, null]);
    assert.deepEqual(m.onGround({ origin: [0, 0, 10], direction: [Math.SQRT1_2, 0, -Math.SQRT1_2] }, 0, null).map((v) => Math.round(v * 100) / 100), [10, 0]);
    assert.deepEqual(m.onGround({ origin: [0, 0, 10], direction: [Math.SQRT1_2, 0, -Math.SQRT1_2] }, 0, () => 4).map((v) => Math.round(v * 100) / 100), [6, 0], 'the ground lies higher');
    assert.equal(m.onGround({ origin: [0, 0, 10], direction: [0, 0, 1] }, 0, null), null, 'a ray that goes up meets none');
    return 'ok';
  });

  test('the site\'s conditions: the building in shore protection and on clay, a remain near it, no property boundary taken from them (P3)', async (assert) => {
    const dsFiles = D.require('data/dataset-files');
    const datasets = D.require('data/datasets');
    const sf = D.require('data/site-facts');
    const sl = D.require('data/site-layers');
    const meter = D.require('data/plan-meter');
    const made = [];
    try {
      const layer = async (name, columns, rows) => { const m = await dsFiles.createDataset({ name, columns: columns.concat([{ name: 'geometri', type: 'text' }]), rows }); made.push(m.id); return m; };
      await layer('Strandskydd', [{ name: 'namn', type: 'text' }], [['Strandskydd vid Provsjön', rect(0, 0, 100, 100)]]);
      await layer('Fornlämningar', [{ name: 'lamningstyp', type: 'text' }], [['Boplats', rect(60, 10, 64, 14)]]);
      await layer('SGU jordarter', [{ name: 'jordart', type: 'text' }], [['Lera', rect(0, 0, 15, 100)], ['Morän', rect(15, 0, 100, 100)]]);
      await layer('Vägar', [{ name: 'namn', type: 'text' }], [['Provvägen', rect(0, 200, 100, 210)]]);
      assert.deepEqual(['Strandskydd', 'Fornlämningar', 'Kulturhistoriska lämningar (geodataplattformen)', 'Naturvårdsregistret', 'SGU jordarter', 'Riksintresse kulturmiljövård', 'NZ.Flood.100years', 'NZ.Landslide.Zone1', 'Översiktlig stabilitetskartering', 'US.civilProtectionSite.Skyddsrum', 'Fastigheter'].map(sl.themeOf), ['strandskydd', 'lamning', 'lamning', 'natur', 'mark', 'riksintresse', 'oversvamning', 'skred', 'skred', null, null], 'the themes by name, the MCF layers by their titles (IB-20 d)');
      const list = (await datasets.list()).filter((d) => made.includes(d.id));
      // The building at 10–20 × 10–18 in the model, whose origin is E0, N0.
      const place = { toTM: (x, y) => [E0 + x, N0 + y], z0: 0 };
      const ring = [[E0 + 10, N0 + 10], [E0 + 20, N0 + 10], [E0 + 20, N0 + 18], [E0 + 10, N0 + 18], [E0 + 10, N0 + 10]];
      const got = await sf.conditionsOf(place, ring, list);
      const of = (theme) => got.find((c) => c.theme === theme);
      assert.deepEqual(got.map((c) => c.theme).sort(), ['lamning', 'mark', 'strandskydd'], 'the layers of a theme, not the roads: ' + JSON.stringify(got.map((c) => c.layer)));
      assert.deepEqual([of('strandskydd').inside, of('strandskydd').labels, of('strandskydd').layer], [true, ['Strandskydd vid Provsjön'], 'Strandskydd'], 'in shore protection');
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(of('strandskydd').date), 'the day it was fetched');
      assert.deepEqual([of('lamning').inside, of('lamning').distance], [false, 40], 'a remain 40 m away');
      assert.deepEqual([of('mark').inside, of('mark').labels.sort()], [true, ['Lera', 'Morän']], 'on clay and till');
      // A layer of a theme is not a property boundary.
      assert.equal(await meter.parcelsOf(place, list.filter((d) => d.name !== 'Vägar')), null, 'no property boundaries from them');
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('the site\'s conditions: a hole in an area is no part of it, and a large area holds the building though its corners are far away', async (assert) => {
    const sf = D.require('data/site-facts');
    const datasets = D.require('data/datasets');
    const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
    const house = box(10, 10, 20, 18);
    const area = box(0, 0, 100, 100);
    assert.deepEqual(sf.lieOf(house, [area], true), { inside: true, distance: 0, hole: false }, 'in the area');
    assert.deepEqual(sf.lieOf(house, [area, box(5, 5, 30, 30)], true), { inside: false, distance: 5, hole: true }, 'in a hole: outside, 5 m from its edge');
    assert.deepEqual(sf.lieOf(house, [area, box(15, 5, 30, 30)], true), { inside: true, distance: 0, hole: false }, 'over the hole\'s edge: partly in the area');
    assert.deepEqual(sf.lieOf(house, [area, box(12, 12, 14, 14)], true), { inside: true, distance: 0, hole: false }, 'around a small hole: in the area');
    assert.deepEqual(sf.lieOf(house, [area, box(60, 60, 90, 90)], true).inside, true, 'a hole elsewhere changes nothing');
    assert.deepEqual(sf.lieOf(house, [[[0, 40], [50, 40]], [[0, 0], [50, 0]]], false), { inside: false, distance: 10, hole: false }, 'lines: the nearest of all of them, never inside');
    const made = [];
    try {
      const tm = (r) => r.map(([x, y]) => [E0 + x, N0 + y]);
      const poly = (...rings) => JSON.stringify({ type: 'Polygon', coordinates: rings.map(tm) });
      const add = async (name, g) => { const m = await D.require('data/dataset-files').createDataset({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [[name, g]] }); made.push(m.id); };
      await add('Strandskydd', poly(area, box(5, 5, 30, 30)));
      await add('Riksintresse friluftsliv', poly(box(-9000, -9000, 9000, 9000)));
      await add('Naturreservat', poly(box(-9000, -9000, 9000, 9000), box(-300, -300, 300, 300)));
      const got = await sf.conditionsOf({ toTM: (x, y) => [E0 + x, N0 + y], z0: 0 }, tm(house), (await datasets.list()).filter((d) => made.includes(d.id)));
      const of = (theme) => { const c = got.find((x) => x.theme === theme); return c && [c.inside, c.hole, c.distance]; };
      assert.deepEqual([of('strandskydd'), of('riksintresse'), of('natur')], [[false, true, 5], [true, false, 0], [false, true, null]], JSON.stringify(got));
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('the buildings around: counted within 50 and 150 m of the building, the nearest, and one standing where it is to stand (P3)', async (assert) => {
    const dsFiles = D.require('data/dataset-files');
    const datasets = D.require('data/datasets');
    const sf = D.require('data/site-facts');
    const made = [];
    try {
      const place = { toTM: (x, y) => [E0 + x, N0 + y], z0: 0 };
      const ring = [[E0 + 10, N0 + 10], [E0 + 20, N0 + 10], [E0 + 20, N0 + 18], [E0 + 10, N0 + 18], [E0 + 10, N0 + 10]];
      assert.equal(await sf.neighboursOf(place, ring, []), null, 'without a building layer, nothing to tell');
      // A barn where the house is to stand, one house 30 m away, one 100 m away, one 400 m away; and shore protection, no building.
      const houses = await dsFiles.createDataset({ name: 'Byggnader', columns: [{ name: 'husnummer', type: 'text' }, { name: 'geometri', type: 'text' }],
        rows: [['1', rect(12, 12, 16, 16)], ['2', rect(50, 10, 60, 18)], ['3', rect(120, 10, 130, 18)], ['4', rect(420, 10, 430, 18)]] });
      made.push(houses.id);
      const shore = await dsFiles.createDataset({ name: 'Strandskydd', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Sjön', rect(0, 0, 100, 100)]] });
      made.push(shore.id);
      const list = (await datasets.list()).filter((d) => made.includes(d.id));
      const n = await sf.neighboursOf(place, ring, list);
      assert.deepEqual([n.near, n.around, n.overlapping, n.nearest], [1, 2, 1, 30], 'one within 50 m, two within 150 m, the nearest 30 m away, one where it stands: ' + JSON.stringify(n));
      assert.deepEqual(n.layers.map((x) => x.layer), ['Byggnader'], 'from the building layer, not from shore protection');
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(n.layers[0].date), 'with the day it was fetched');
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('site plan: the building on an A3 at 1:500 with its distances to the property boundaries, heights, areas and the model file\'s checksum (L2)', async (assert) => {
    const pc = D.require('data/plan-check');
    const sp = D.require('data/site-plan');
    const sheets = D.require('viz/plan-sheet');
    const i18n = D.require('ui/i18n');
    const building = await pc.buildingOf(box(10, 10, 22, 18, 7), place(10));
    // The property 0–40 × 0–30 around it and a neighbour east of it: the distances to its own boundaries, 10, 10, 12 and 18 m.
    const ring = (x0, y0, x1, y1) => [[E0 + x0, N0 + y0], [E0 + x1, N0 + y0], [E0 + x1, N0 + y1], [E0 + x0, N0 + y1], [E0 + x0, N0 + y0]];
    const parcels = { rings: [ring(0, 0, 40, 30), ring(40, 0, 80, 30)], accuracy: 1.5, sources: ['Provgränser'] };
    const dims = sp.boundaryDistances(building.ring, parcels);
    const values = dims.map((d) => d.value);
    assert.equal(values.length, 4, 'one per side of its own property: ' + values.join(', '));
    [10, 10, 12, 18].forEach((v, i) => assert.ok(Math.abs(values[i] - v) < 0.6, `${values[i]} ≈ ${v}`));
    assert.deepEqual(sp.boundaryDistances(building.ring, null), [], 'no distances without boundaries');
    const areas = sp.areasOf(building);
    assert.ok(Math.abs(areas.bya - 96) < 3 && areas.opa === null, 'BYA about 96 m², OPA not counted: ' + areas.bya);
    const options = sp.sheetOf({ building, parcels, ground: [], facts: { model: 'Provhus', file: 'provhus.ifc', sha256: 'ab12cd34ef56ab78cd90ef12ab34cd56', property: 'Provby 1:1', date: '2026-12-06' } });
    const sheet = sheets.build(options);
    const svg = sheet.pages[0];
    assert.deepEqual([sheet.paper, sheet.scale, sheet.pages.length], ['A3', 500, 1], 'one A3 at 1:500');
    const nf = (v) => i18n.formatNumber(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    for (const text of [i18n.t('siteplan.title').toLocaleUpperCase(i18n.locale()), 'Provby 1:1', 'ab12cd34ef56ab78', nf(values[0]), i18n.t('siteplan.new'), 'Provgränser']) assert.ok(svg.includes(text), 'the sheet says ' + text);
    assert.ok(!/<script|javascript:/i.test(svg), 'no script in the sheet');
    assert.ok(svg.includes(i18n.t('siteplan.page', { n: 1, of: 1 })) && !svg.includes(i18n.t('plan.sheet.page', { n: 1, of: 1 })), 'the title block names a site plan (K30)');
    // A plan that is not in force is told as such (K28).
    const planLines = (/** @type {any} */ o) => { const at = sp.sheetOf(Object.assign({ building, parcels, ground: [], facts: { model: 'Provhus', date: '2026-12-06' } }, o)).site.sections.find((/** @type {any} */ x) => x.heading === i18n.t('siteplan.plan')); return at && at.lines; };
    assert.deepEqual([planLines({}), planLines({ plan: 'Kvarnen' }), planLines({ plan: 'Kvarnen', planState: 'forslag', planStatus: 'Samråd' })], [undefined, ['Kvarnen'], ['Kvarnen', i18n.t('siteplan.plan.forslag', { status: 'Samråd' })]]);
    return 'ok';
  });

  test('site plan: a detailed plan that does not hold the building is neither named nor drawn, and the plan chosen stays chosen when no plan is confirmed (J159, J160)', async (assert) => {
    const pc = D.require('data/plan-check'); const sp = D.require('data/site-plan'); const t = D.t; const plan = D.require('data/plan'); const datasets = D.require('data/datasets');
    const facts = { model: 'Provhus', date: '2026-12-24' }; const planned = (/** @type {any} */ o) => o.site.sections.find((/** @type {any} */ x) => x.heading === t('siteplan.plan')).lines; const held = ROWS().filter((r) => r.objekttyp === 'planomrade');
    const inside = await pc.buildingOf(box(10, 10, 22, 18, 7), place(10)); const edge = await pc.buildingOf(box(94, 10, 106, 18, 7), place(10)); const beyond = await pc.buildingOf(box(1010, 10, 1022, 18, 7), place(10));
    const shares = [inside, edge, beyond].map((b) => sp.shareIn(b, ROWS())); assert.ok(shares[0] === 1 && Math.abs(shares[1] - 0.5) < 0.06 && shares[2] === 0, 'all, half and nothing of it: ' + shares);
    const sheet = (/** @type {any} */ building, /** @type {number} */ planIn) => sp.sheetOf({ building, parcels: null, ground: [], planRows: held, plan: 'Strandkvarteret', planState: 'forslag', planStatus: 'Samråd', planIn, facts });
    const off = sheet(beyond, 0); assert.deepEqual([planned(off), off.rows], [[t('siteplan.plan.outside')], []], 'no name, no area and no prickmark'); assert.ok(!D.require('viz/plan-sheet').build(off).pages.join('').includes('Strandkvarteret'), 'nowhere on the sheet');
    assert.deepEqual([planned(sheet(inside, 1)), sheet(inside, 1).rows.length], [['Strandkvarteret', t('siteplan.plan.forslag', { status: 'Samråd' })], 1]); assert.ok(planned(sheet(edge, 0.5)).includes(t('siteplan.plan.part', { share: '50' })), 'partly outside is said');
    // In Kontrollera: a model a kilometre from both plans, the second of them chosen.
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0 + 1010}.,${N0 + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); const made = [];
    const sheets = D.require('viz/plan-sheet'); const realBuild = sheets.build;
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); const store = shell.store;
      const meta = await D.require('io/import').run(new File([text], 'utanfor.ifc'), { format: 'model' }, null, 'Utanför'); made.push(meta.id);
      for (const name of ['Alvkvarteret', 'Strandkvarteret']) made.push((await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name]))), meta: { plan: { slag: 'detaljplan', namn: name, crs: 'EPSG:3006' } } })).id);
      await waitFor(() => made.every((id) => store.get().datasets.some((/** @type {any} */ d) => d.id === id)), 5000, 'all in the store');
      store.set({ selectedId: meta.id }); shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'plan-check'); const q = (/** @type {string} */ s) => /** @type {any} */ (root.querySelector('[data-card="plan-check"] ' + s));
      await waitFor(() => q('[data-plan-basis-confirm] button'), 20000, 'Ingen plan enligt kommunen'); const sel = q('[data-plancheck-plan]'); const second = sel.options.map((/** @type {any} */ x) => x.value).find((/** @type {string} */ id) => id !== sel.value && made.includes(id)); const first = sel.value; assert.ok(second && first, 'two plans, the first chosen by itself');
      // The first is tried, so that its answer is kept; then the second is chosen and the municipality's word written.
      q('[data-plancheck-run] button').click(); await waitFor(() => q('[data-plancheck-result]'), 60000, 'the first tried');
      const again = q('[data-plancheck-plan]'); again.value = second; again.dispatchEvent(new Event('change')); q('[data-plan-basis-confirm] button').click();
      await waitFor(() => q('[data-plan-basis-withdraw]'), 20000, 'confirmed'); await new Promise((r) => setTimeout(r, 600));
      assert.equal(q('[data-plancheck-plan]').value, second, 'the plan chosen is still chosen'); assert.ok(!q('[data-plancheck-result]'), 'and no answer of the other plan is shown under it');
      q('[data-plancheck-run] button').click(); await waitFor(() => q('[data-plancheck-finding="outside"]'), 60000, 'outside the plan'); let drawn = /** @type {any} */ (null);
      sheets.build = (/** @type {any} */ o) => { drawn = o; return realBuild(o); }; const files = shell.ctx.services.files; const keep = files.download; files.download = () => {};
      try { q('[data-plancheck-siteplan] button').click(); await waitFor(() => q('[data-plancheck-siteplan-saved]'), 60000, 'the site plan'); } finally { files.download = keep; }
      assert.deepEqual([planned(drawn), drawn.rows], [[t('siteplan.plan.outside')], []], 'the drawing names no plan');
    } finally { sheets.build = realBuild; root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 180000);

  test('site plan: the footings outside the walls are no building area and no floor, the areas are rounded alike, and nothing is said of a plan there is none of (G571, G572)', async (assert) => {
    const pc = D.require('data/plan-check'); const sp = D.require('data/site-plan'); const wrong = /** @type {string[]} */ ([]); const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(what); };
    const house = [{ tris: boxTris(10, 10, 20, 18, 0, 2.7), storey: 'Plan 1', kind: 'IfcWall' }, { tris: boxTris(10, 10, 20, 18, -0.2, 0), storey: 'Plan 1', kind: 'IfcSlab' }];
    const foot = { tris: boxTris(9.85, 9.85, 20.15, 18.15, -0.5, -0.2), storey: 'Plan 1', kind: 'IfcFooting' };
    const terrain = { groundAt: () => 9.9 };
    for (const [what, parts, o] of /** @type {any[]} */ ([['in the storey', [...house, foot], {}], ['in a storey of its own', [...house, Object.assign({}, foot, { storey: 'Grund' })], {}], ['with the ground known', [...house, foot], terrain], ['without footings', house, {}]])) {
      const b = await pc.buildingOf(parts, place(10), o); check(Math.abs(b.area - 80) < 0.9, `${what}: BYA ${b.area}`); check(b.gross && Math.abs(b.gross.all - 80) < 0.9, `${what}: BTA ${b.gross && b.gross.all}`);
      check(b.gross && b.gross.above === b.gross.all, `${what}: above the ground ${b.gross && b.gross.above}`); check(sp.areasOf(b).storeys.map((s) => s.name).join() === 'Plan 1', `${what}: ${JSON.stringify(sp.areasOf(b).storeys)}`);
    }
    const alone = await pc.buildingOf([Object.assign({}, foot, { tris: boxTris(9.85, 9.85, 20.15, 18.15, -1.2, -0.2) })], place(10)); check(alone.area > 80, 'nothing but footings is still seen: ' + alone.area);
    const b = await pc.buildingOf(house, place(10)); const odd = Object.assign({}, b, { area: 85.46, gross: { all: 85.46, above: 85.46, storeys: 1 }, storeys: [Object.assign({}, b.storeys[0], { gross: 85.46, measured: 85.46 })] });
    const o = sp.sheetOf({ building: odd, parcels: null, ground: [], facts: { model: 'Provhus', date: '2026-12-24' } }); const lines = o.site.sections[0].lines.join(' | '); check((lines.match(/85/g) || []).length >= 3 && !/86/.test(lines), 'rounded alike: ' + lines);
    const svg = D.require('viz/plan-sheet').build(o).pages[0]; const words = svg.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '); check(!words.includes(D.t('plan.sheet.base.none').split('. ')[1].split(' ').slice(0, 3).join(' ') + ' ' + D.t('plan.sheet.base.none').split('. ')[1].split(' ')[3]), 'the plan\'s borders are told of: ' + words.slice(0, 900));
    check(o.site.shows === D.t('siteplan.base.none'), 'what the map shows: ' + o.site.shows); check(!sp.sheetOf({ building: odd, planRows: [{ objekttyp: 'planomrade' }], plan: 'Kvarnen', facts: { model: 'Provhus', date: '2026-12-24' } }).site.shows, 'with a plan as before');
    assert.deepEqual(wrong, [], wrong.join('\n'));
  });

  test('gross area: a roof drawn as a storey of its own is no storey, in the area nor on the site plan (K29)', async (assert) => {
    const pc = D.require('data/plan-check'); const sp = D.require('data/site-plan');
    const items = [{ tris: boxTris(10, 10, 22, 18, 0, 3), storey: 'Plan 1', kind: 'IfcWall' }, { tris: boxTris(10, 10, 22, 18, 3, 3.3), storey: 'Tak', kind: 'IfcSlab' }];
    const b = await pc.buildingOf(items, place(10)); const names = b.storeys.map((/** @type {any} */ s) => [s.name, s.left]);
    assert.deepEqual(names, [['Plan 1', ''], ['Tak', 'low']]); assert.equal(b.gross.storeys, 1); assert.ok(Math.abs(b.gross.all - 96) < 3, 'one storey: ' + b.gross.all);
    const areas = sp.areasOf(b); assert.deepEqual([areas.storeys.map((s) => s.name), areas.left], [['Plan 1'], [{ name: 'Tak', why: 'low' }]]);
    const o = sp.sheetOf({ building: b, parcels: null, ground: [], facts: { model: 'Provhus', date: '2026-12-23' } }); assert.ok(o.site.sections[0].lines.includes(D.t('siteplan.storey.low', { names: 'Tak' })), o.site.sections[0].lines.join(' | '));
    return 'ok';
  });

  test('gross area: under a sloping roof what is high and wide enough counts, and a storey of nothing but a roof does not (P-1978)', async (assert) => {
    const pc = D.require('data/plan-check'); const sp = D.require('data/site-plan'); const quad = (/** @type {number[][]} */ ...p) => [p[0], p[1], p[2], p[0], p[2], p[3]].flat(); const slope = Math.tan(Math.PI / 6);
    const near = (/** @type {number} */ got, /** @type {number} */ want, /** @type {string} */ why) => assert.ok(Math.abs(got - want) < 2, `${why}: ${got}, not ${want}`);
    // 12 × 8 m, a gable roof of 30° from `eaves` with its ridge along x, over an attic whose floor lies at 3 m.
    const gable = (/** @type {number} */ eaves, rise = slope) => quad([10, 10, eaves], [22, 10, eaves], [22, 14, eaves + 4 * rise], [10, 14, eaves + 4 * rise]).concat(quad([10, 18, eaves], [10, 14, eaves + 4 * rise], [22, 14, eaves + 4 * rise], [22, 18, eaves]));
    const ground = { tris: boxTris(10, 10, 22, 18, 0, 2.8), storey: 'Plan 1', kind: 'IfcWall' }; const floor = { tris: boxTris(10, 10, 22, 18, 2.8, 3), storey: 'Vind', kind: 'IfcSlab' }; const roof = (/** @type {number} */ eaves, storey = 'Vind', rise = slope) => ({ tris: gable(eaves, rise), roof: true, storey, kind: 'IfcRoof' });
    const levels = [{ name: 'Plan 1', elevation: 0 }, { name: 'Vind', elevation: 3 }, { name: 'Tak', elevation: 3 }]; const of = (/** @type {any[]} */ parts) => pc.buildingOf(parts, place(10), { levels }); const attic = (/** @type {any} */ b) => b.storeys.find((/** @type {any} */ s) => s.name === 'Vind');
    // 1.9 m is reached 1.9 / tan 30° = 3.29 m in from each eave, so 1.42 m is high enough and 2.62 m counts.
    const flat = await of([ground, floor, roof(3)]); near(attic(flat).measured, 12 * (8 - 2 * (1.9 / slope - 0.6)), 'without a knee wall'); near(attic(flat).gross, 96, 'the whole of it'); near(flat.gross.all, 96 + attic(flat).measured, 'in the building');
    const knee = await of([ground, floor, roof(4)]); near(attic(knee).measured, 12 * (8 - 2 * (0.9 / slope - 0.6)), 'with a knee wall of one metre');
    const whole = await of([ground, floor, roof(4.7)]); near(attic(whole).measured, 96, 'the line is less than 0.6 m in: all of it');
    // The ridge at 5 m: high enough over 0.4 m alone, which is too narrow; at 5.08 m over 0.7 m.
    const narrow = await of([ground, floor, roof(3, 'Vind', 0.5)]); assert.equal(attic(narrow).measured, 0, 'too narrow'); const over = 1.9 / 0.52; near(attic(await of([ground, floor, roof(3, 'Vind', 0.52)])).measured, 12 * (8 - 2 * (over - 0.6)), 'just wide enough');
    // A dormer lifts the roof over its own part.
    const lifted = await of([ground, floor, roof(3), { tris: quad([14, 10.5, 5.2], [18, 10.5, 5.2], [18, 13, 5.7], [14, 13, 5.7]), roof: true, storey: 'Vind', kind: 'IfcRoof', rise: 2 }]); assert.ok(attic(lifted).measured > attic(flat).measured + 3, 'with a dormer: ' + attic(lifted).measured);
    // The same roof as a storey of its own, of 2.3 m: no storey; and a terrace that is a flat roof under the storey takes nothing from it.
    const alone = await of([ground, roof(3, 'Tak')]); assert.deepEqual(alone.storeys.map((/** @type {any} */ s) => s.left), ['', 'roof']); near(alone.gross.all, 96, 'the storey alone'); assert.equal(alone.gross.storeys, 1);
    const upper = { tris: boxTris(10, 10, 22, 18, 3, 5.8), storey: 'Vind', kind: 'IfcWall' }; near(attic(await of([ground, { tris: boxTris(10, 10, 22, 18, 2.8, 3), roof: true, storey: 'Plan 1', kind: 'IfcSlab' }, upper])).measured, 96, 'over a terrace'); near(attic(await of([ground, roof(0.3, 'Plan 1', 0.3), upper])).measured, 96, 'a lower part\'s roof');
    // A slab laid on the ridge as a storey of its own does not make the attic higher.
    near(attic(await of([ground, floor, roof(4), { tris: boxTris(10, 10, 22, 18, 6.3, 6.5), storey: 'Tak', kind: 'IfcSlab' }])).measured, attic(knee).measured, 'under a slab on the ridge');
    const lines = (/** @type {any} */ b) => sp.sheetOf({ building: b, parcels: null, ground: [], facts: { model: 'Provhus', date: '2026-12-23' } }).site.sections[0].lines; const n0 = (/** @type {number} */ v) => D.require('ui/i18n').formatNumber(v, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    assert.ok(lines(knee).includes(D.t('siteplan.storey.part', { name: 'Vind', value: n0(attic(knee).measured), whole: n0(attic(knee).gross) })), lines(knee).join(' | ')); assert.ok(lines(alone).includes(D.t('siteplan.storey.roof', { names: 'Tak' })), lines(alone).join(' | '));
    return 'ok';
  });

  test('gross area: an attic is as high as its ceiling and collar beams, and its floor is the slab when the storey has no level (P-1995)', async (assert) => {
    const pc = D.require('data/plan-check'); const quad = (/** @type {number[][]} */ ...p) => [p[0], p[1], p[2], p[0], p[2], p[3]].flat(); const at = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z, kind = 'IfcCovering') => ({ tris: boxTris(x0, 10, x1, 18, z, z + 0.05), storey: 'Vind', kind, ceiling: kind === 'IfcCovering' });
    // 12 × 8 m, a gable roof of 45° from the attic's floor at 3 m: 1.9 m is reached 1.9 m in, and 0.6 m past it counts.
    const parts = [{ tris: boxTris(10, 10, 22, 18, 0, 2.8), storey: 'Plan 1', kind: 'IfcWall' }, { tris: boxTris(10, 10, 22, 18, 2.8, 3), storey: 'Vind', kind: 'IfcSlab' }, { tris: quad([10, 10, 3], [22, 10, 3], [22, 14, 7], [10, 14, 7]).concat(quad([10, 18, 3], [10, 14, 7], [22, 14, 7], [22, 18, 3])), roof: true, storey: 'Vind', kind: 'IfcRoof' }];
    const levels = [{ name: 'Plan 1', elevation: 0 }, { name: 'Vind', elevation: 3 }]; const attic = async (/** @type {any[]} */ more, /** @type {any[]} */ of = levels) => (await pc.buildingOf(parts.concat(more), place(10), { levels: of })).storeys.find((/** @type {any} */ x) => x.name === 'Vind');
    const near = (/** @type {number} */ got, /** @type {number} */ want, /** @type {string} */ why) => assert.ok(Math.abs(got - want) < 2, `${why}: ${got}, not ${want}`); const beams = (/** @type {number} */ z, /** @type {number} */ gap) => { const out = []; for (let x = 10.2; x < 22; x += gap) out.push({ tris: boxTris(x, 11, x + 0.045, 17, z, z + 0.2), storey: 'Vind', kind: 'IfcBeam' }); return out; };
    const whole = 12 * (8 - 2 * 1.3); near((await attic([])).measured, whole, 'the roof alone'); const bare = await attic([], []); near(bare.measured, whole, 'without levels'); assert.equal(bare.floor, 3, 'the top of the slab, not its underside');
    near((await attic([at(10, 22, 5.4)])).measured, whole, 'a ceiling at 2.4 m'); near((await attic([at(10, 22, 4.8)])).measured, 0, 'a ceiling at 1.8 m'); near((await attic([at(10, 16, 4.8)])).measured, 6.6 * 5.4, 'over half of it');
    near((await attic([{ tris: boxTris(10, 13, 16, 15, 3.9, 4), storey: 'Vind', kind: 'IfcSlab' }])).measured, whole, 'a raised floor with room over it');
    near((await attic(beams(4.8, 1.2))).measured, 0, 'collar beams at 1.8 m, 1.2 m apart'); near((await attic(beams(5, 1.2))).measured, whole, 'at 2.0 m'); near((await attic(beams(4.8, 3))).measured, whole, 'beams far apart are walked between'); near((await attic(beams(2.5, 0.6))).measured, whole, 'the floor\'s own joists');
    assert.deepEqual([...pc.ceilingIdsOf("#1=IFCCOVERING('a',$,'Tak; (inre)',$,$,#2,#3,$,.CEILING.);\n#4=IFCCOVERING('b',$,'.CEILING.',$,$,#2,#3,$,.FLOORING.);\n#5=IFCCOVERINGTYPE('c',$,'T',$,$,$,$,$,$,.CEILING.);")], [1]);
    // The same number in the Norwegian check's gross area.
    const bta = async (/** @type {any[]} */ more) => D.require('data/norway-check').check(await pc.buildingOf(parts.concat(more), place(10), { levels })).measures.bta;
    await D.ensure(['kontrollera'], () => null); near(await bta([]), 96 + whole, 'Norway'); near(await bta([at(10, 22, 4.8)]), 96, 'Norway, under a low ceiling');
    return 'ok';
  });

  test('open area: the spaces the model calls external, by PredefinedType or IsExternal, with their floor from above, on the site plan (L2)', async (assert) => {
    const pc = D.require('data/plan-check');
    const pm = D.require('data/plan-meter');
    const sp = D.require('data/site-plan');
    const i18n = D.require('ui/i18n');
    const datasets = D.require('data/datasets');
    const fixtures = D.require('tests/fixtures/ifc');
    const ext = pc.externalSpacesOf([
      "#1=IFCSPACE('a',#2,'B1; söder',$,$,#3,#4,'Balkong',.ELEMENT.,.EXTERNAL.,$);",
      "#5=IFCSPACE('b',#2,'R1',$,$,#3,#4,'Rum, med .EXTERNAL. i namnet',.ELEMENT.,.INTERNAL.,$);",
      "#6=IFCSPACE('c',#2,'L1',$,$,#3,#4,$,.ELEMENT.,.EXTERNAL.,0.);",
      "#7=IFCSPACETYPE('d',#2,'Typ',$,$,$,$,$,$,.EXTERNAL.,$);"].join('\n'));
    assert.deepEqual(Array.from(ext), [1, 6], 'IFC4 PredefinedType and IFC2X3 InteriorOrExteriorSpace, not a name or a type');
    const building = await pc.buildingOf(box(10, 10, 22, 18, 7), place(10));
    assert.deepEqual([sp.areasOf(building, { value: 12.04, count: 1 }).opa, sp.areasOf(building, { value: 12, count: 1 }).opaSpaces, sp.areasOf(building, null).opa], [12, 1, null], 'OPA from the external spaces, null without');
    const made = [];
    try {
      let text = fixtures.ifcText({ walls: 2, spaces: true });
      text = text.replace('.ELEMENT.,.SPACE.,$)', '.ELEMENT.,.EXTERNAL.,$)');
      const meta = await D.require('io/import').run(new File([text], 'oppen.ifc'), { format: 'model' }, null, 'Öppenarean');
      made.push(meta.id);
      const open = await pm.openAreaOf(meta.id);
      assert.ok(open && open.count === 1 && open.measured === 1 && Math.abs(open.value - 12) < 0.05, 'the kitchen called external, 4 × 3 m measured from above: ' + JSON.stringify(open));
      assert.deepEqual(open.storeys.map((s) => s.name), ['Plan 1'], 'on its storey');
      const none = await D.require('io/import').run(new File([fixtures.ifcText({ walls: 2, spaces: true })], 'inre.ifc'), { format: 'model' }, null, 'Bara inre rum');
      made.push(none.id);
      assert.equal(await pm.openAreaOf(none.id), null, 'no external space, no open area');
      const options = sp.sheetOf({ building, parcels: null, ground: [], open, facts: { model: 'Provhus', file: 'oppen.ifc', sha256: 'ab12', property: 'Provby 1:1', date: '2026-12-07' } });
      const line = i18n.t('siteplan.opa.value', { value: i18n.formatNumber(12, { minimumFractionDigits: 0, maximumFractionDigits: 0 }), n: 1 });
      assert.ok(options.site.sections[0].lines.includes(line), 'the sheet says it: ' + options.site.sections[0].lines.join(' | '));
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('map layers under the storey: chosen in the line under the plan, drawn and snapped to, and taken away (P1 e)', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    const fixtures = D.require('tests/fixtures/ifc');
    const text = fixtures.ifcText({ walls: 2 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0 + 10}.,${N0 + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const made = [];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const { parcels } = await siteLayers(made);
      const shell = await D.require('app').start(root);
      const meta = await D.require('io/import').run(new File([text], 'lager.ifc'), { format: 'model' }, null, 'Lagerhuset');
      made.push(meta.id);
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Lagerplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Lagerplan', beteckning: 'DP-3', crs: 'EPSG:3006' } } });
      made.push(p.id);
      await waitFor(() => [meta.id, p.id, parcels.id].every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'all in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root));
      sel.value = 'Plan 1';
      sel.dispatchEvent(new Event('change'));
      const mapEl = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan] .dm-model-plan-map'), 30000, 'the plan'));
      const view = await waitFor(() => mapEl._dmStorey, 10000, 'the plan drawn');
      const add = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan-layer-add]'), 30000, 'Kartlager under planen'));
      assert.ok(add.options.some((o) => o.value === parcels.id) && !add.options.some((o) => o.value === p.id), 'the layers offered, not the plan');
      add.value = parcels.id;
      add.dispatchEvent(new Event('change'));
      const line = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector(`[data-model-plan-layer="${parcels.id}"]`), 10000, 'the layer named'));
      assert.ok(line.textContent.includes('0,5') || line.textContent.includes('0.5'), 'with the accuracy: ' + line.textContent);
      assert.equal(view.underlaid().parcel, 2, 'two boundaries under the storey: ' + JSON.stringify(view.underlaid()));
      const z = view.frame.origin[2];
      const snap = view.snapNear([20.2, 29.8, z], 0.5, null);
      assert.ok(snap && snap.kind === 'end' && Math.hypot(snap.at[0] - 20, snap.at[1] - 30) < 1e-3, 'a point snaps to the property\'s corner: ' + JSON.stringify(snap));
      // A click beside the model takes the property there: marked, and its values in the inspector (P-441).
      const spot = view.pixelOf(view.toPlan([-6, 26, z]));
      assert.equal(view.pickAt(...spot), null, 'none of the model there');
      view.map.dispatchEvent({ type: 'click', pixel: spot, originalEvent: new MouseEvent('click') });
      const item = /** @type {HTMLElement} */ (await waitFor(() => { const e = root.querySelector('[data-model-inspector-section="layer-item"]'); return e && /Provby 1:1/.test(e.textContent || '') ? e : null; }, 10000, 'the property in the inspector'));
      assert.ok(/Fastigheter/.test(item.textContent || '') && (item.textContent || '').includes(D.require('ui/i18n').formatNumber(0.5)), 'its layer, and a decimal as the language writes it: ' + item.textContent);
      assert.equal(view.underlaid().marked, 1);
      /** @type {HTMLElement} */ (root.querySelector(`[data-model-plan-layer-remove="${parcels.id}"] button`)).click();
      await waitFor(() => !view.underlaid().parcel && !view.underlaid().marked && !root.querySelector('[data-model-inspector-section="layer-item"]'), 5000, 'taken away');
      // The theme turned while a wall is drawn: the plan is drawn anew and the wall goes on from its first point.
      const menu = /** @type {any} */ (root.querySelector('[data-model-tools-group="build"]')); menu.items().flatMap((x) => [x].concat(x.items || [])).find((x) => x.id === 'wall').onSelect();
      const said = () => (root.querySelector('.dm-model-hint') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(); const first = said(); view.tool().click(200, 150);
      const next = await waitFor(() => said() !== first && said(), 5000, 'the wall begun');
      const theme = D.require('ui/theme'); const was = theme.get();
      try {
        theme.set(theme.effective() === 'dark' ? 'light' : 'dark');
        await waitFor(() => { const el = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return el && el !== mapEl && el._dmStorey && el._dmStorey.tool(); }, 20000, 'the plan in the other colours');
        assert.equal(said(), next, 'the wall goes on');
      } finally { theme.set(was); }
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('the place in IFC: the limits of the plan where the model stands, and the steps that write the plan, the limits and the property on IfcSite (P2)', (assert) => {
    const sf = D.require('data/site-facts');
    const { t } = D.require('ui/i18n');
    const l = sf.limitsAt(ROWS(), { e: E0 + 10, n: N0 + 10 });
    assert.deepEqual([l.height, l.absolute, l.area, l.coverage], [8, 20, 200, null], 'nockhöjd 8 m, +20,0 over the zero plane and 200 m² at the place');
    assert.ok(l.provisions.includes('Högsta nockhöjd är 8 meter') && l.provisions.includes('Bostäder'), 'the provisions there: ' + JSON.stringify(l.provisions));
    const out = sf.limitsAt(ROWS(), { e: E0 + 40, n: N0 + 80 });
    assert.deepEqual([out.height, out.area], [8, null], 'outside the area with Största byggnadsarea');
    assert.equal(sf.siteIdOf("#5=IFCSITE('2O2Fr$t4X7Zf8NOew3FLOH',#2,'Tomt',$,$,#6,$,$,.ELEMENT.,$,$,$,$,$);"), '2O2Fr$t4X7Zf8NOew3FLOH');
    assert.equal(sf.siteIdOf('#5=IFCWALL(...);'), null);
    const facts = { plan: { beteckning: 'DP-7', namn: 'Provplanen', name: 'Provplanen', slag: 'detaljplan' }, limits: { height: 8, absolute: 20, area: null, coverage: 0.3 }, land: { label: 'Provby 1:1', layer: 'Fastigheter' } };
    assert.deepEqual(sf.stepsOf(facts, 'S'), [
      ['set_document', { ids: ['S'], name: 'Provplanen', identification: 'DP-7', location: null, description: t('planbasis.detaljplan') }],
      ['set_properties', { ids: ['S'], pset: 'Pset_SiteCommon', properties: [{ name: 'BuildingHeightLimit', value: 8 }, { name: 'SiteCoverageRatio', value: 0.3 }] }],
      ['set_properties', { ids: ['S'], pset: 'Pset_LandRegistration', properties: [{ name: 'LandID', value: 'Provby 1:1' }] }],
    ], 'the plan as a reference, the limits IFC has a place for, the property; a height over the zero plane stays in the plan');
    assert.deepEqual(sf.stepsOf({ plan: null, limits: {}, land: null }, 'S'), [], 'nothing without a plan or a property');
    assert.deepEqual(sf.stepsOf(facts, null), [], 'nothing without a site');
    return 'ok';
  });

  test('the place in IFC: Hämta ur planen in Placera på kartan reads the plan and the property at the place given and adds the steps on the IfcSite (P2)', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    const { t } = D.require('ui/i18n');
    await D.ensure(['kontrollera'], () => null);
    const made = []; const added = [];
    const mount = document.createElement('div'); mount.style.width = '600px'; document.body.appendChild(mount);
    try {
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Provplanen', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Provplanen', beteckning: 'DP-7', crs: 'EPSG:3006' } } });
      made.push(p.id);
      const { parcels } = await siteLayers(made);
      const list = [Object.assign({ kind: 'plan', name: 'Provplanen' }, p), { id: parcels.id, name: 'Fastigheter', kind: 'table' }];
      const text = D.require('tests/fixtures/ifc').ifcText({ walls: 1 });
      const siteId = D.require('data/site-facts').siteIdOf(text);
      assert.ok(siteId, 'the fixture has a site');
      const panel = D.require('ui/bearbeta/place-map').create({ datasetId: 'x', text: async () => text, bounds: () => null, datasets: () => list,
        ops: () => added.map(([tool, args]) => Object.assign({ tool }, args)),
        add: (name, args) => { if (name === 'manage_changeset') added.pop(); else added.push([name, args]); return { ok: true, description: name }; }, onDone: () => {}, tileFactory: () => { throw new Error('no tiles'); } });
      mount.appendChild(panel.el);
      await waitFor(() => !panel.state.loading, 5000, 'the panel');
      Object.assign(panel.state.values, { eastings: String(E0 + 10), northings: String(N0 + 10), rotation: '0' });
      panel.state.crs = '3006';
      const n = await panel.fromPlan();
      assert.equal(n, 3, 'three steps: ' + JSON.stringify(added) + ' ' + panel.state.fromPlan.error);
      assert.deepEqual(added[0], ['set_document', { ids: [siteId], name: 'Provplanen', identification: 'DP-7', location: null, description: t('planbasis.detaljplan') }], 'the plan on the site');
      assert.deepEqual(added[1], ['set_properties', { ids: [siteId], pset: 'Pset_SiteCommon', properties: [{ name: 'BuildingHeightLimit', value: 8 }, { name: 'BuildableArea', value: 200 }] }], 'its limits there');
      assert.deepEqual(added[2], ['set_properties', { ids: [siteId], pset: 'Pset_LandRegistration', properties: [{ name: 'LandID', value: 'Provby 1:1' }] }], 'the property from the layer');
      const shown = panel.el.querySelector('[data-place-map-from-plan-result]');
      assert.ok(shown && shown.textContent.includes('Fastigheter'), 'the steps and the property\'s source told');
      // Fetched once more: the three steps wait already, which is said, and none is added.
      assert.deepEqual([await panel.fromPlan(), added.length], [0, 3]);
      assert.ok(panel.el.querySelector('[data-place-map-from-plan-result]').textContent.includes(t('place.fromplan.already', { n: 3 })), 'said');
      // Far from the plan and the properties: nothing to write, said so.
      added.length = 0;
      Object.assign(panel.state.values, { eastings: String(E0 + 9000), northings: String(N0 + 9000) });
      assert.equal(await panel.fromPlan(), 0);
      assert.equal(added.length, 0);
      assert.ok(panel.el.querySelector('[data-place-map-from-plan-error]').textContent.includes(t('planbasis.okand')), 'the basis told');
      panel.destroy();
      // The AI reads the same facts for a model on the map (get_site_rules).
      const conv = text.replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0 + 10}.,${N0 + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
      const meta = await D.require('io/import').run(new File([conv], 'regler.ifc'), { format: 'model' }, null, 'Regelhuset');
      made.push(meta.id);
      const realList = datasets.list;
      datasets.list = async () => list;
      let rules = null;
      try { rules = await D.require('ai/model-tools').call(meta.id, 'get_site_rules', {}); } finally { datasets.list = realList; }
      assert.deepEqual([rules.basis, rules.plan && rules.plan.designation, rules.limits.height, rules.limits.area, rules.land && rules.land.designation], ['detaljplan', 'DP-7', 8, 200, 'Provby 1:1'], 'the AI\'s facts: ' + JSON.stringify(rules));
      // And tries the model against the plan with check_plan, the open change set's draft walls counted (P3).
      let tried = null; let widened = null;
      datasets.list = async () => list;
      try {
        const tools = D.require('ai/model-tools');
        tried = await tools.call(meta.id, 'check_plan', {});
        widened = await tools.call(meta.id, 'check_plan', {}, { changeset: { ops: [{ tool: 'create_wall', start: [0, -20], end: [14, -20], storey: null }] } });
      } finally { datasets.list = realList; }
      assert.ok(!tried.error && tried.basis === 'detaljplan' && tried.plan.designation === 'DP-7' && tried.drafted === 0, 'the plan and no draft: ' + JSON.stringify(tried).slice(0, 300));
      const of = (r, check) => r.findings.find((x) => x.check === check);
      assert.ok(of(tried, 'height') && of(tried, 'height').limit === 8 && of(tried, 'height').measure === 'nock' && of(tried, 'area').limit === 200, 'the height and the building area with their limits');
      assert.ok(widened.drafted === 1 && widened.building.area > tried.building.area + 1, 'the draft wall widens the building: ' + widened.building.area + ' > ' + tried.building.area);
    } finally {
      mount.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('plan volumes: the building rights of a detailed plan as an IFC 4.3 model of zones, georeferenced, with the provisions\' texts', async (assert) => {
    const volumes = await D.ensure(['kontrollera'], () => D.require('data/plan-volumes'));
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    assert.equal(volumes.str('Högsta \'x\''), "'H\\X2\\00F6\\X0\\gsta ''x'''", 'a STEP string with its quotes and letters');
    assert.ok(/^[0-9A-Za-z_$]{22}$/.test(volumes.newGlobalId()) && volumes.newGlobalId() !== volumes.newGlobalId(), 'GlobalIds');
    const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
    const p = await dsFiles.createDataset({ name: 'Volymplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Volymplan', crs: 'EPSG:3006' } } });
    const made = [p.id];
    try {
      const got = await volumes.volumesOf(p.id);
      assert.ok(got.volumes.length === 1 && got.volumes[0].height === 8 && got.volumes[0].name === 'h1' && got.absolute === 1, 'nockhöjd 8 m in B, +20,0 left out: ' + JSON.stringify(got.volumes.map((v) => [v.name, v.height])) + ' ' + got.absolute);
      // With the ground read (12 m) each area stands on it in RH 2000, and the height over the zero plane is there too (P-479).
      const level = await volumes.volumesOf(p.id, { groundAt: () => 12.5 });
      assert.deepEqual([level.levelled, level.absolute, level.volumes.map((v) => [v.name, v.bottom, v.height])], [true, 0, [['h1', 12.5, 8], ['h2', 12.5, 7.5]]]);
      const high = volumes.ifcText(level);
      assert.ok(/IFCMAPCONVERSION\([^)]*,12\.,1\.,0\.,\$\)/.test(high) && /IFCPROJECTEDCRS\('EPSG:3006',[^)]*'RH2000'/.test(high) && /IFCCARTESIANPOINT\(\(0\.,0\.,0\.5\)\)/.test(high) && /IFCEXTRUDEDAREASOLID\([^)]*,7\.5\)/.test(high), 'the levels in the file');
      const above = await volumes.volumesOf(p.id, { groundAt: () => 25 });
      assert.deepEqual([above.volumes.map((v) => v.name), above.absolute], [['h1'], 1], 'a height under the ground has no volume, and is said');
      const r = await volumes.create(p.id);
      made.push(r.meta.id);
      assert.deepEqual([r.zones, r.levelled], [1, false]);
      const file = await D.require('data/model').original(r.meta.id);
      const text = new TextDecoder().decode(file.bytes);
      assert.ok(/FILE_SCHEMA\(\('IFC4X3_ADD2'\)\)/.test(text) && (text.match(/IFCSPATIALZONE\(/g) || []).length === 1 && /\.RESERVATION\.\)/.test(text) && /IFCRELREFERENCEDINSPATIALSTRUCTURE\(/.test(text), 'one zone of type RESERVATION referenced in the site');
      assert.ok(/IFCEXTRUDEDAREASOLID\([^)]*,8\.\)/.test(text), 'extruded 8 m');
      const place = D.require('data/plan-check').placementOf(text);
      const tm = place.toTM(0, 0);
      assert.ok(place && Math.abs(tm[0] - (E0 + 30)) < 1 && Math.abs(tm[1] - (N0 + 50)) < 1, 'georeferenced at the plan\'s middle: ' + tm);
      assert.equal((await datasets.get(r.meta.id)).kind, 'model');
      // A plan of vertically delimited provisions only (BFS 2020:5 3 kap. 1 §) needs no ground: they lie between their edges.
      const tunnel = Object.assign({}, ROWS()[1], { objektid: 't', beteckning: 'T', underkant: -8, overkant: 4 });
      const deep = await dsFiles.createDataset({ name: 'Tunnelplan', kind: 'plan', columns: plan.DP_COLUMNS, rows: [ROWS()[0], tunnel].map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name]))), meta: { plan: { slag: 'detaljplan', namn: 'Tunnelplan', crs: 'EPSG:3006' } } });
      made.push(deep.id);
      const under = await volumes.volumesOf(deep.id);
      assert.deepEqual([under.levelled, under.volumes.map((v) => [v.name, v.bottom, v.height])], [true, [['T', -8, 12]]]);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  });

  test('neighbour page: escaped text and only pictures held in the page', async (assert) => {
    const page = await D.ensure(['docgen'], () => D.require('docgen/neighbour-page'));
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const html = await (await page.build({ title: 'Huset <b>', intro: 'Om "huset"', facts: [{ label: 'Höjd', value: '<i>6 m</i>' }], views: [{ label: 'Från söder', src: png }, { label: 'Elsewhere', src: 'https://example.org/x.png' }, { label: 'Script', src: 'javascript:alert(1)' }], note: 'Inget beslut' })).text();
    assert.equal((html.match(/<img /g) || []).length, 1, 'only the picture held in the page');
    assert.ok(!html.includes('<b>') && !html.includes('<i>6') && html.includes('&lt;i&gt;6 m&lt;/i&gt;') && !/<script/i.test(html) && html.includes('Inget beslut'), 'escaped, no script');
  });

  test('plan proposal: a volume study gives the catalogue\'s provisions rounded up, with the ridge under the top', async (assert) => {
    const proposal = await D.ensure(['kontrollera'], () => D.require('data/plan-proposal'));
    const geo = D.require('data/geo');
    const ring = [[E0, N0], [E0 + 8, N0], [E0 + 8, N0 + 10], [E0, N0 + 10], [E0, N0]];
    const building = { ring, ringLonLat: ring.map((q) => geo.swerefToWgs84(q[0], q[1])), area: 80.4, base: 0, top: 7.6, roofTop: 7.1, height: 7.6, topAbs: null, pitch: { max: 27.2, min: 27.2 } };
    const items = proposal.proposalOf({ building, ground: { from: 'model', height: null } });
    assert.deepEqual(items.map((i) => [i.key, i.value]), [['nock', 7.5], ['total', 8], ['area', 85], ['pitch', 28]]);
    assert.equal(items[0].row.formulering, 'Högsta nockhöjd är 7,5 meter.');
    assert.ok(items.every((i) => i.row.katalogreferens && i.row.vardetyp === 'max'), 'the catalogue\'s provisions, each a highest value');
    // Over the terrain: the top 15,2 over a ground at 10,0 is 5,2 m, 5,5 proposed.
    const terrain = proposal.proposalOf({ building: Object.assign({}, building, { topAbs: 15.2, roofTop: null, pitch: null }), ground: { from: 'terrain', height: 10 } });
    assert.deepEqual(terrain.map((i) => [i.key, i.value]), [['total', 5.5], ['area', 85]]);
    assert.deepEqual(proposal.proposalOf({ building: null }), [], 'nothing without a building');
  });

  test('plan check: an IFC model with a map conversion checked in Kontrollera\'s card against a plan of the workspace, and shown on the plan in 3D', async (assert) => {
    const datasets = D.require('data/datasets');
    const dsFiles = D.require('data/dataset-files');
    const plan = D.require('data/plan');
    const fixtures = D.require('tests/fixtures/ifc');
    // The test house (walls 0–14 m along X, two storeys, 5.5 m high from its slab at −0.3) placed at E0 + 10, N0 + 10, Z = 0 at +12,0.
    const text = fixtures.ifcText({ walls: 3 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0 + 10}.,${N0 + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    assert.ok(/IFCMAPCONVERSION/.test(text), 'the map conversion in the file');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const made = [];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await D.require('io/import').run(new File([text], 'provhus.ifc'), { format: 'model' }, null, 'Provhus');
      made.push(meta.id);
      const rows = ROWS().map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const p = await dsFiles.createDataset({ name: 'Provplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Provplan', crs: 'EPSG:3006' } } });
      made.push(p.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id) && shell.store.get().datasets.some((d) => d.id === p.id), 5000, 'both in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'plan-check');
      // The place's basis at the model's origin: the plan of the workspace that holds it, chosen (P1 a).
      const basis = await waitFor(() => card.querySelector('[data-plan-basis-is]'), 20000, 'the basis');
      assert.ok(basis.getAttribute('data-plan-basis-is') === 'detaljplan' && card.querySelector(`[data-plan-basis-plan="${p.id}"]`), 'in the plan: ' + card.querySelector('[data-plan-basis]').textContent);
      await waitFor(() => /** @type {any} */ (card.querySelector('[data-plancheck-plan]')).value === p.id, 5000, 'the plan chosen');
      const sel = /** @type {any} */ (card.querySelector('[data-plancheck-plan]'));
      sel.value = p.id; sel.dispatchEvent(new Event('change'));
      /** @type {any} */ (root.querySelector('[data-card="plan-check"] [data-plancheck-run] button')).click();
      const result = await waitFor(() => root.querySelector('[data-plancheck-result]'), 60000, 'the result');
      const findings = Array.from(root.querySelectorAll('[data-plancheck-finding]')).map((li) => li.getAttribute('data-plancheck-finding') + ':' + li.getAttribute('data-plancheck-status'));
      // The house stands in B at +12: about 5.8 m high, under nockhöjd 8 m; its top at about +17.5 under +20.
      assert.ok(findings.includes('use:ok') && findings.includes('height:ok') && findings.includes('absolute:ok') && !findings.some((f) => /prick|outside/.test(f)), 'passes: ' + findings.join(', '));
      assert.equal(result.getAttribute('data-plancheck-result'), 'ok');
      assert.ok(result.textContent.includes(D.require('ui/i18n').t('plancheck.storeys')), 'the building area per storey (F170 c)');
      assert.ok(root.querySelector('[data-plancheck-assumption]'), 'the ground assumed from the model, said so');
      assert.ok(card.querySelector('[data-plan-basis]').textContent.includes(D.require('ui/i18n').t('planbasis.at.building', { e: '', n: '' }).slice(0, 12)), 'the basis at the middle of the building after the check');
      const check = shell.store.get().planCheck;
      assert.ok(check && check.planId === p.id && check.height > 5 && check.height < 6.5 && check.ring.length >= 4 && !check.failed, 'the building kept for the 3D view: ' + JSON.stringify(check && { h: check.height, n: check.ring.length }));
      // A volume study (P4): the provisions a new plan could set for the building, made a plan that the building passes.
      const proposed = Array.from(root.querySelectorAll('[data-planproposal-item]')).map((li) => li.getAttribute('data-planproposal-item'));
      assert.ok(proposed.includes('total') && proposed.includes('area'), 'proposed: ' + proposed.join(', '));
      // The same provisions put in the plan that is chosen, after a yes, as one step that undo takes back (P-2986).
      const inPlan = async () => (await D.require('data/plan-meter').planOf(p.id)).rows.length; const was = await inPlan(); const added = await D.require('data/plan-proposal').stepsFor(await D.require('ui/kinds/plan-check-card').run(meta.id, p.id, shell.store.get().datasets), p.plan || {});
      assert.ok(root.querySelector('[data-planproposal-add] button') && added.steps.length === proposed.length && added.steps.every((/** @type {any} */ x) => x.tool === 'add_provision' && x.kind === 'egenskap'), JSON.stringify(added.steps));
      assert.equal(await D.require('data/plan-proposal').addTo(await D.require('ui/kinds/plan-check-card').run(meta.id, p.id, shell.store.get().datasets), p.id), proposed.length); assert.equal(await inPlan(), was + proposed.length); await D.require('data/recipes').undo(p.id); assert.equal(await inPlan(), was, 'one undo');
      /** @type {any} */ (root.querySelector('[data-planproposal-create] button')).click();
      const made2 = await waitFor(() => shell.store.get().datasets.find((d) => d.kind === 'plan' && /Provhus/.test(d.name || '')), 20000, 'the plan proposal');
      made.push(made2.id);
      await waitFor(() => shell.store.get().selectedId === made2.id && root.querySelector('.dm-plan-view'), 20000, 'the proposal opened in Bearbeta');
      const again = await D.require('ui/kinds/plan-check-card').run(meta.id, made2.id, shell.store.get().datasets);
      const limited = again.findings.filter((f) => /^(height|area|pitch)$/.test(f.check));
      assert.ok(limited.length >= 2 && limited.every((f) => f.status === 'ok'), 'the building fits its proposal: ' + JSON.stringify(limited.map((f) => [f.check, f.status, f.value, f.limit])));
      shell.store.set({ selectedId: meta.id });
      shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'plan-check');
      const selP = /** @type {any} */ (await waitFor(() => root.querySelector('[data-card="plan-check"] [data-plancheck-plan]'), 20000, 'the card after the proposal'));
      selP.value = p.id; selP.dispatchEvent(new Event('change'));
      // The ground over the walls and under the roof: the card gives no height, and says why and what to do about it (P-2319).
      const meter = D.require('data/plan-meter'); const real = meter.groundsOf; const words = D.require('ui/i18n').t; const press = () => /** @type {any} */ (root.querySelector('[data-card="plan-check"] [data-plancheck-run] button')).click();
      meter.groundsOf = (/** @type {any} */ base) => { let z = -Infinity; for (const x of base.parts) if (!x.roof && /Wall|Slab|Floor/i.test(String(x.kind))) for (let i = 2; i < x.tris.length; i += 3) z = Math.max(z, x.tris[i]); z += 0.05 + (Number(base.place.z0) || 0); return { groundAt: () => z, finished: true }; };
      try {
        press(); const low = await waitFor(() => root.querySelector('[data-plancheck-finding="sunk"], [data-plancheck-finding="buried"]') && root.querySelector('[data-plancheck-finding="height"]'), 60000, 'the height under the ground');
        assert.equal(low.getAttribute('data-plancheck-status'), 'unknown', low.textContent);
        if (root.querySelector('[data-plancheck-finding="sunk"]')) assert.ok(low.textContent.includes(words('plancheck.height.untried.sunk', { limit: '§' }).split('§')[1]), low.textContent);
      } finally { meter.groundsOf = real; }
      press();
      await waitFor(() => !root.querySelector('[data-plancheck-finding="sunk"], [data-plancheck-finding="buried"]') && root.querySelector('[data-plancheck-show="b"] button'), 60000, 'the result again');
      // Visa i planen: the plan map at the provision's area; Visa i 3D: the plan in 3D with the building on it.
      /** @type {any} */ (root.querySelector('[data-plancheck-show="b"] button')).click();
      await waitFor(() => shell.store.get().selectedId === p.id && root.querySelector('.dm-plan-view[data-plan-picked="1"]'), 20000, 'the area chosen on the plan map');
      await waitFor(() => root.querySelector('.dm-ol[data-plan-building="ok"]'), 20000, 'the outline of the building on the plan map (P4)');
      shell.store.set({ selectedId: meta.id });
      shell.activate('kontrollera');
      await D.require('tests/open-check').open(root, 'plan-check');
      const sel2 = /** @type {any} */ (root.querySelector('[data-plancheck-plan]'));
      sel2.value = p.id; sel2.dispatchEvent(new Event('change'));
      /** @type {any} */ (root.querySelector('[data-plancheck-run] button')).click();
      await waitFor(() => root.querySelector('[data-plancheck-3d] button'), 60000, 'Visa i 3D');
      assert.ok(root.querySelector('[data-plancheck-conditions-none]'), 'no layers of the site\'s conditions in the workspace, said so (P3)');
      /** @type {any} */ (root.querySelector('[data-plancheck-3d] button')).click();
      await waitFor(() => root.querySelector('.dm-plan-3d[data-plan-3d-building="ok"]'), 30000, 'the building in 3D');
      // The model's own shape replaces the raised footprint (P4), standing on its lowest point.
      const shaped = await waitFor(() => root.querySelector('.dm-plan-3d[data-plan-3d-building-shape="model"]'), 30000, 'the model\'s own shape');
      const hd3 = /** @type {any} */ (shaped)._dmPlan3d;
      const pos = hd3.scene.children.map((c) => c.children && c.children[0] && c.children[0].geometry).find((g) => g && g.type === 'BufferGeometry' && g.getAttribute('position').count % 3 === 0 && !g.parameters);
      assert.ok(pos, 'a mesh of triangles');
      const zs = pos.getAttribute('position').array.filter((v, i) => i % 3 === 2);
      assert.ok(Math.abs(Math.min(...zs)) < 0.01 && Math.abs(Math.max(...zs) - check.height) < 0.05, 'from its lowest point to its height: ' + Math.min(...zs) + '..' + Math.max(...zs));
      // The basis for the neighbours' hearing (P4, L4): the view from four quarters on a page of its own, without script.
      const pics = hd3.pictures();
      assert.ok(pics.length === 4 && pics.every((q) => /^data:image[/]png;base64,/.test(q.src) && q.src.length > 1000), 'four pictures: ' + pics.map((q) => q.key + ' ' + q.src.length).join(', '));
      const hearingFiles = [];
      const keepDownload = shell.ctx.services.files.download;
      shell.ctx.services.files.download = (blob, name) => { hearingFiles.push({ blob, name }); };
      try {
        /** @type {any} */ (await waitFor(() => root.querySelector('[data-plan-3d-hearing] button'), 5000, 'the button for the hearing')).click();
        await waitFor(() => hearingFiles.length, 20000, 'the page saved');
      } finally { shell.ctx.services.files.download = keepDownload; }
      const page = await hearingFiles[0].blob.text();
      assert.ok(/[.]html$/.test(hearingFiles[0].name) && (page.match(/<img src="data:image[/]png;base64,/g) || []).length === 4 && !/<script/i.test(page) && page.includes('Provplan'), 'the page: ' + hearingFiles[0].name + ' ' + page.length);
      // The findings that did not pass as issues (P3): against a plan with nockhöjd 4 m, a BCF file with a topic per such finding.
      const lowRows = ROWS().map((o) => (o.objektid === 'h' ? Object.assign(o, { formulering: 'Högsta nockhöjd är 4 meter', varde: '4' }) : o))
        .map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
      const low = await dsFiles.createDataset({ name: 'Låg plan', kind: 'plan', columns: plan.DP_COLUMNS, rows: lowRows, meta: { plan: { slag: 'detaljplan', namn: 'Låg plan', crs: 'EPSG:3006' } } });
      made.push(low.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === low.id), 5000, 'the low plan in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'plan-check');
      await waitFor(() => root.querySelector(`[data-card="plan-check"] [data-plancheck-plan] option[value="${low.id}"]`), 20000, 'the low plan offered');
      const sel3 = /** @type {any} */ (root.querySelector('[data-plancheck-plan]'));
      sel3.value = low.id; sel3.dispatchEvent(new Event('change'));
      /** @type {any} */ (root.querySelector('[data-plancheck-run] button')).click();
      const save = await waitFor(() => root.querySelector('[data-plancheck-issues] button'), 60000, 'Spara fynden som ärenden');
      const notPassed = Array.from(root.querySelectorAll('[data-plancheck-finding]')).filter((li) => li.getAttribute('data-plancheck-status') !== 'ok');
      assert.ok(notPassed.some((li) => li.getAttribute('data-plancheck-finding') === 'height'), 'too high for 4 m');
      const files = shell.ctx.services.files;
      const realDownload = files.download;
      const saved = [];
      files.download = (blob, name) => { saved.push({ blob, name }); };
      try {
        /** @type {any} */ (save).click();
        await waitFor(() => saved.length && root.querySelector('[data-plancheck-issues-saved]'), 20000, 'the file saved');
      } finally { files.download = realDownload; }
      assert.ok(/\.bcfzip$/.test(saved[0].name), 'a BCF file: ' + saved[0].name);
      const bcf = await D.require('data/bcf-xml').read(new Uint8Array(await saved[0].blob.arrayBuffer()));
      const i18n = D.require('ui/i18n');
      assert.equal(bcf.topics.length, notPassed.length, 'a topic per finding that did not pass');
      assert.ok(bcf.topics.every((tp) => tp.labels.includes(i18n.t('plancheck.issue.label'))), 'labelled as from the plan check');
      assert.ok(bcf.topics.some((tp) => /4 meter/.test(tp.description) && tp.description.includes('Låg plan')), 'with the provision and the plan: ' + bcf.topics.map((tp) => tp.description).join(' | '));
      // The hearing's page says which provision is not met and why the building is red, and the building stands in the middle (G660).
      /** @type {any} */ (root.querySelector('[data-plancheck-3d] button')).click();
      const red = /** @type {any} */ (await waitFor(() => { const e = /** @type {any} */ (root.querySelector('.dm-plan-3d[data-plan-3d-building="fail"][data-plan-3d-building-shape="model"]')); return e && e._dmPlan3d; }, 30000, 'the building in red'));
      for (const q of red.pictures()) {
        const img = new Image(); img.src = q.src; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = /** @type {any} */ (cv.getContext('2d')); g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, cv.width, cv.height).data; let n = 0; let sx = 0; let sy = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i] > 90 && px[i] > 2.5 * px[i + 1] && px[i] > 2.5 * px[i + 2]) { n++; sx += (i / 4) % cv.width; sy += Math.floor(i / 4 / cv.width); }
        assert.ok(n > 50 && Math.abs(sx / n / cv.width - 0.5) < 0.15 && Math.abs(sy / n / cv.height - 0.5) < 0.2, `${q.key}: ${n} red points round ${(sx / n / cv.width).toFixed(2)}, ${(sy / n / cv.height).toFixed(2)}`);
      }
      const pages = []; files.download = (blob, name) => { pages.push({ blob, name }); };
      try { /** @type {any} */ (await waitFor(() => root.querySelector('[data-plan-3d-hearing] button'), 5000, 'the button for the hearing')).click(); await waitFor(() => pages.length, 20000, 'the page saved'); } finally { files.download = realDownload; }
      const told = await pages[0].blob.text(); assert.ok(told.includes('4 meter') && told.includes(D.require('ui/i18n').t('hearing.colour.fail')), 'the provision and the colour');
      shell.store.set({ selectedId: meta.id }); shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'plan-check');
      await waitFor(() => root.querySelector('[data-plancheck-siteplan] button'), 20000, 'the answer shown again');
      // The site plan as a PDF (L2), from the same result.
      const pdfs = [];
      files.download = (blob, name) => { pdfs.push({ blob, name }); };
      try {
        /** @type {any} */ (root.querySelector('[data-plancheck-siteplan] button')).click();
        await waitFor(() => pdfs.length && root.querySelector('[data-plancheck-siteplan-saved]'), 60000, 'the site plan saved');
      } finally { files.download = realDownload; }
      assert.ok(/\.pdf$/.test(pdfs[0].name) && pdfs[0].blob.size > 1000, 'a PDF: ' + pdfs[0].name + ' ' + pdfs[0].blob.size);
      const head = new TextDecoder('latin1').decode(new Uint8Array(await pdfs[0].blob.slice(0, 8).arrayBuffer()));
      assert.ok(head.startsWith('%PDF'), 'a PDF file');
      // The application's package makes the same sheet, with the detailed plan that holds the place (P-480).
      const packed = await D.require('ui/kinds/site-plan-sheet').forModel(await datasets.get(meta.id), shell.store.get().datasets);
      assert.ok(packed.blob.size > 1000 && packed.scale > 0, 'the site plan for the package: 1:' + packed.scale);
      return 'ok';
    } finally {
      root.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 180000);
})();
