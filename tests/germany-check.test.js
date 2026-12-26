// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a building against a Bebauungsplan and Hesse's building act (P-2737). Everything is invented: the plan, the parcels and the
 * building of 10 by 8 metres. A span that the model leaves open is never told to hold, another state's act never gives a green answer,
 * and nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['kontrollera', 'plan', 'import']);
  const E0 = 45000; const N0 = 5540000;
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((p) => [E0 + p[0], N0 + p[1]]);
  /** An area of a plan, from metres in SWEREF 99 TM. */
  const wgs = (ring) => { const geo = D.require('data/geo'); return JSON.stringify({ type: 'Polygon', coordinates: [ring.map((p) => geo.swerefToWgs84(p[0], p[1]))] }); };
  const row = (objektid, o) => Object.assign({ objektid, objekttyp: 'egenskap', beteckning: '', formulering: '', kod: '', kategori: 'Maß der baulichen Nutzung', underkategori: '', varde: '', vardetyp: '', egenskaper: '' }, o);
  const PLAN = (more = [], at = wgs(box(-50, -50, 200, 200))) => [row('wa', { objekttyp: 'anvandning', kategori: 'Art der baulichen Nutzung', kod: 'WA', formulering: 'Allgemeines Wohngebiet' })].concat(more).map((r) => Object.assign({ geometri: at }, r));
  const v = (kod, varde, vardetyp = 'höchstens', extra = {}) => row('wa:' + kod + vardetyp, Object.assign({ kod, varde: String(varde), vardetyp, formulering: kod + ' ' + varde }, extra));
  const storey = (name, floor, top, gross, measured = gross) => ({ name, floor, top, base: floor, gross, measured, left: '' });
  const facade = (bearing, from, to, out, length, edge = { min: 6, mid: 6, max: 6 }) => ({ bearing, from: [E0 + from[0], N0 + from[1]], to: [E0 + to[0], N0 + to[1]], out, length, edge, rises: [] });
  /** 10 by 8 metres with its corner in the origin, two storeys of 3 metres and a flat roof; the ground at 0. */
  const building = (o = {}) => Object.assign({ area: 80, cell: 0.1, base: 0, top: 6, roofTop: 6, z0: 100, buried: null, sunk: false, pitch: { min: 0, max: 0 }, outline: box(0, 0, 10, 8), ring: box(0, 0, 10, 8),
    samples: [1, 5, 9].flatMap((x) => [1, 4, 7].map((y) => [E0 + x, N0 + y])), storeys: [storey('EG', 0, 3, 80), storey('OG', 3, 6, 80)],
    facades: [facade(0, [0, 8], [10, 8], [0, 1], 10), facade(180, [0, 0], [10, 0], [0, -1], 10), facade(90, [10, 0], [10, 8], [1, 0], 8), facade(270, [0, 0], [0, 8], [-1, 0], 8)] }, o);
  const find = (got, check) => got.findings.find((f) => f.check === check);
  const states = (f) => Object.fromEntries(f.lines.map((l) => [l.what === 'facade' ? Math.round(l.extra.bearing / 90) * 90 % 360 : l.what, l.status]));

  test('germany-check: which storeys count in Hesse, and what the model leaves open is told as open (P-2737)', async (assert) => {
    await ready(); const g = D.require('data/germany-check');
    const of = (storeys, ground = 0) => { const got = g.storeysOf({ storeys }, ground); return [got.list.map((s) => s.state + (s.why ? ':' + s.why : '')), got.count, got.area]; };
    assert.deepEqual(of([storey('KG', -2.6, 0, 80), storey('EG', 0, 3, 80), storey('OG', 3, 6, 80)]), [['no:cellar', 'yes', 'yes'], { lo: 2, hi: 2 }, { lo: 160, hi: 160 }]);
    assert.deepEqual(of([storey('KG', -1.4, 1.5, 80), storey('EG', 1.5, 4.5, 80)])[0], ['yes', 'yes'], 'a cellar whose ceiling lies 1.50 m over the ground is over it');
    assert.deepEqual(of([storey('KG', -1.6, 1.4, 80), storey('EG', 1.4, 4.4, 80)])[0], ['maybe:cellar', 'yes']);
    assert.deepEqual(of([storey('EG', 0, 3, 80), storey('ZG', 3, 5.2, 80), storey('OG', 5.2, 8, 80)])[0], ['yes', 'no:low', 'yes']);
    assert.deepEqual(of([storey('EG', 0, 3, 80), storey('SG', 3, 6, 59)])[0], ['yes', 'no:setback']); assert.deepEqual(of([storey('EG', 0, 3, 80), storey('SG', 3, 6, 62)])[0], ['yes', 'yes'], 'over three quarters');
    assert.deepEqual(of([storey('EG', 0, 3, 80), storey('DG', 3, 7, 80, 50)]), [['yes', 'no:roof'], { lo: 1, hi: 1 }, { lo: 80, hi: 80 }], 'with 1.90 m over too little it has 2.30 m over less');
    assert.deepEqual(of([storey('EG', 0, 3, 80), storey('DG', 3, 7, 80, 70)]), [['yes', 'maybe:roof'], { lo: 1, hi: 2 }, { lo: 80, hi: 160 }]);
    return 'ok';
  });

  test('germany-check: the use of the plot fails for certain, holds only when the rest is given, and an older edition holds nothing (P-2737)', async (assert) => {
    await ready(); const g = D.require('data/germany-check');
    const rows = PLAN([v('GRZ', 0.3), v('GFZ', 0.5), v('Z', 2), v('BMZ', 3)]); const use = (o, b = building(), r = rows, bauNVO = 'Version vom 21.11.2017') => find(g.check(b, Object.assign({ state: 'HE', plans: [{ id: 'p', name: 'Am Probeweg', rows: r, bauNVO }] }, o)), 'use');
    assert.deepEqual(states(use({})), { grz: 'unknown', gfz: 'unknown', storeys: 'ok', bmz: 'unknown' }, 'no plot: only the storeys'); assert.ok(use({}).assume.includes('plot'));
    assert.deepEqual(states(use({ plot: 400 })), { grz: 'unknown', gfz: 'unknown', storeys: 'ok', bmz: 'unknown' }, 'under the limit, but garages count too');
    assert.deepEqual(states(use({ plot: 400, side: 60 })), { grz: 'ok', 'grz.all': 'ok', gfz: 'ok', storeys: 'ok', bmz: 'ok' });
    assert.equal(states(use({ plot: 400, side: 120 }))['grz.all'], 'fail', '0.5 where 0.45 is the most'); assert.deepEqual(states(use({ plot: 250 })), { grz: 'fail', gfz: 'fail', storeys: 'ok', bmz: 'unknown' }, 'the building alone is too much');
    assert.deepEqual(states(use({ plot: 400, side: 60 }, building(), rows, '1977')), { grz: 'ok', 'grz.all': 'unknown', gfz: 'unknown', storeys: 'ok', bmz: 'unknown' }); assert.ok(use({ plot: 400 }, building(), rows, '').assume.includes('edition.none'));
    const north = use({ state: 'SH', plot: 250 }); assert.deepEqual(states(north), { grz: 'fail', gfz: 'unknown', storeys: 'unknown', bmz: 'unknown' }, 'BauNVO is the federation\'s; the storeys are the state\'s'); assert.ok(north.assume.includes('state'));
    // The limit by exception, a span, and one that must be kept.
    assert.equal(states(use({ plot: 250 }, building(), PLAN([v('GRZ', 0.3), v('GRZ', 0.4, 'ausnahmsweise')]))).grz, 'unknown');
    const z = (varde, kind, extra) => states(use({}, building(), PLAN([v('Z', varde, kind, extra)]))).storeys; assert.deepEqual([z(1), z(3, 'zwingend'), z(2, 'zwingend'), z(4, 'von bis', { egenskaper: '{"min":3}' }), z(1, 'mindestens')], ['fail', 'fail', 'ok', 'fail', 'ok']);
    // The area that may be built on goes before the Baugebiet; what does not bind is not tried, nor what holds elsewhere.
    const field = Object.assign(row('ub', { formulering: 'Überbaubare Grundstücksfläche', kategori: 'Bauweise, Baulinien, Baugrenzen' }), { geometri: wgs(box(-2, -2, 14, 12)) });
    const own = PLAN([v('Z', 1), field, Object.assign(v('Z', 3), { objektid: 'ub:Z', geometri: field.geometri }), Object.assign(v('GRZ', 0.1), { objekttyp: 'administrativ' }), Object.assign(v('GFZ', 0.1), { objektid: 'x:GFZ', geometri: wgs(box(60, 60, 20, 20)) })]);
    assert.deepEqual(states(use({ plot: 100 }, building(), own)), { storeys: 'ok' });
    const inside = (b) => find(g.check(b, { state: 'HE', plans: [{ id: 'p', name: 'P', rows: own, bauNVO: '' }] }), 'field').status;
    assert.deepEqual([inside(building()), inside(building({ outline: box(5, 0, 10, 8) }))], ['ok', 'fail'], 'three metres over the Baugrenze');
    return 'ok';
  });

  test('germany-check: the plan\'s heights by what they are counted from, and the longest building (P-2737)', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const xplan = D.require('data/plan-xplan');
    const height = (kod, varde, bezug, more = {}) => v(kod, varde, 'höchstens', Object.assign({ underkategori: xplan.HEIGHTS, objektid: 'wa:' + kod + bezug, egenskaper: JSON.stringify({ bezug }) }, more));
    const of = (list, o = {}, b = building()) => find(g.check(b, Object.assign({ state: 'HE', plans: [{ id: 'p', name: 'P', rows: PLAN(list), bauNVO: '' }] }, o)), 'heights');
    assert.deepEqual(of([height('TH', 6.5, xplan.GROUND), height('FH', 5, xplan.GROUND), height('OK', 106.05, 'NHN'), height('GBH', 105, 'NHN'), height('GBH', 9, 'über Straße'), height('WH', 9, xplan.GROUND)]).lines.map((l) => l.status), ['ok', 'fail', 'unknown', 'fail', 'unknown', 'unknown']);
    assert.equal(of([height('OK', 9, xplan.GROUND)], { groundAt: () => 96 }).lines[0].status, 'fail', 'ten metres over the ground there');
    assert.deepEqual(of([height('OK', 300, 'NHN')], {}, building({ z0: null })).assume, ['noheight']); assert.equal(of([height('OK', 8, xplan.GROUND)], {}, building({ buried: 2 })).status, 'unknown');
    const open = PLAN([row('wa:bauweise', { kod: 'o', underkategori: 'Bauweise', kategori: 'Bauweise, Baulinien, Baugrenzen' })]); const long = (n, o = {}) => find(g.check(building({ facades: [facade(0, [0, 8], [n, 8], [0, 1], n)] }), Object.assign({ state: 'HE', plans: [{ id: 'p', name: 'P', rows: open, bauNVO: '' }] }, o)), 'length').status;
    assert.deepEqual([long(51), long(49), long(49, { boundary: { why: null, least: 3, facades: [null], labels: [] } })], ['fail', 'unknown', 'ok'], 'alone only when it is seen to stand free');
    return 'ok';
  });

  test('germany-check: the Abstandsfläche of each facade, square to the wall, by the kind of area and what lies beyond (P-2737)', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const b = D.require('data/germany-boundary');
    assert.deepEqual([6, 6.4, 7, 9.99, 10].map((h) => g.depthOf(h, 0.4)), [2.5, 2.5, 2.8, 3.9, 4], 'rounded down to 0.10 m, at least 2.50 m');
    const k = b.scaleAt(E0); assert.ok(k > 1.0015 && k < 1.003, String(k));
    // Two parcels under one house: their common line is no boundary. North 8 m, south 2 m to a street, east 1.5 m, west 20 m.
    const data = { parcels: [{ id: 'a', label: 'Flur 1, 1/1', area: 300, polygons: [[box(-20, -2, 25, 18)]] }, { id: 'b', label: 'Flur 1, 1/2', area: 120, polygons: [[box(5, -2, 6.5, 18)]] }, { id: 'c', label: 'Flur 1, 2', area: 500, polygons: [[box(11.5, -2, 30, 18)]] }],
      uses: [{ word: 'Straßenverkehr', open: true, polygons: [[box(-50, -10, 200, 8)]] }] };
    const near = b.measure(building(), data); assert.deepEqual([near.why, near.labels, near.area], [null, ['Flur 1, 1/1', 'Flur 1, 1/2'], 420]);
    assert.deepEqual(near.facades.map((f) => Math.round(f.distance * 10) / 10), [8, 2, 1.5, 20]); assert.deepEqual(near.facades.map((f) => f.open), [false, true, false, false]);
    const of = (o) => find(g.check(building(), Object.assign({ state: 'HE', boundary: near }, o)), 'distance'); const wa = [{ id: 'p', name: 'P', rows: PLAN(), bauNVO: '' }];
    const got = of({ plans: wa }); assert.deepEqual(got.lines[0].limit, { lo: 2.5, hi: 2.5 }); assert.deepEqual(got.lines.map((l) => [l.status, l.note]), [['ok', ''], ['unknown', 'open'], ['fail', ''], ['ok', '']]); assert.equal(got.status, 'fail');
    assert.deepEqual(find(g.check(building({ area: 40, facades: building().facades.map((f) => Object.assign({}, f, { edge: { min: 2.6, mid: 2.6, max: 2.6 } })) }), { state: 'HE', boundary: near, plans: wa }), 'distance').lines.map((l) => l.note), ['', 'open', 'garage', '']);
    // Twenty metres high: 8 m by the rule, 4 m in a commercial area, and between them when the kind of area is not known.
    const high = building({ facades: building().facades.map((f) => Object.assign({}, f, { edge: { min: 20, mid: 20, max: 20 } })) }); const north = (o) => { const l = find(g.check(high, Object.assign({ state: 'HE', boundary: Object.assign({}, near, { facades: near.facades.map((f, i) => (i ? f : Object.assign({}, f, { distance: 6 }))) }) }, o)), 'distance').lines[0]; return [l.limit.lo, l.limit.hi, l.status]; };
    assert.deepEqual([north({ plans: wa }), north({}), north({ zone: 'other' }), north({ zone: 'trade' })], [[8, 8, 'fail'], [4, 8, 'unknown'], [8, 8, 'fail'], [4, 8, 'unknown']]);
    // A steep roof counts by a third, a gable in mean, a dormer leaves it open.
    const over = (z) => z; const f = facade(0, [0, 0], [10, 0], [0, 1], 10);
    assert.deepEqual([g.wallHeight(f, { pitch: { min: 50, max: 50 }, roofTop: 12 }, over), g.wallHeight(f, { pitch: { min: 30, max: 50 }, roofTop: 12 }, over), g.wallHeight(f, { pitch: { min: 40, max: 40 }, roofTop: 12 }, over), g.wallHeight(Object.assign({}, f, { edge: { min: 6, mid: 8, max: 10 } }), { roofTop: 10 }, over), g.wallHeight(Object.assign({}, f, { length: 20, edge: { min: 6, mid: 8, max: 10 } }), { roofTop: 10 }, over)],
      [{ lo: 8, hi: 8 }, { lo: 6, hi: 8 }, { lo: 6, hi: 6 }, { lo: 8, hi: 8 }, { lo: 6, hi: 10 }]);
    // Nothing is green without the boundaries, over a parcel's edge, or in a state whose act is not here.
    assert.ok(g.check(building(), { state: 'HE', plans: wa }).findings.every((x) => x.check !== 'distance' || x.lines.every((l) => l.status === 'unknown')));
    assert.equal(b.measure(building(), { parcels: [data.parcels[1]], uses: [] }).why, 'over'); assert.equal(b.measure(building(), { parcels: [data.parcels[2]], uses: [] }).why, 'none');
    for (const state of ['', 'SH']) { const x = find(g.check(building(), { state, boundary: near, plans: wa }), 'distance'); assert.deepEqual([x.status, x.lines, x.assume], ['unknown', [], ['state']]); }
    return 'ok';
  });

  test('germany-check: North Rhine-Westphalia and Bavaria by their own acts, and what the model leaves open there (P-2768)', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const rulesets = D.require('data/rulesets'); const vals = (state) => rulesets.valuesOf(g.PERMIT[state]);
    const of = (state, storeys) => g.storeysOf({ storeys }, 0, vals(state)).list.map((s) => s.state + (s.why ? ':' + s.why : ''));
    // NRW: 1.60 m over the ground, and 2.30 m clear, so the slab comes off; a storey smaller than three quarters of the one below does not count.
    assert.deepEqual(of('NW', [storey('KG', -1.4, 1.5, 80), storey('EG', 1.5, 4.5, 80)]), ['no:cellar', 'yes']); assert.deepEqual(of('NW', [storey('EG', 0, 3, 80), storey('OG', 3, 5.7, 80), storey('DG', 5.7, 8, 80)]), ['yes', 'maybe:low', 'no:low']);
    assert.deepEqual(of('NW', [storey('EG', 0, 3, 80), storey('SG', 3, 6, 59)]), ['yes', 'no:setback']); assert.deepEqual(of('NW', [storey('EG', 0, 3, 100), storey('OG', 3, 6, 60), storey('OG2', 6, 9, 60)]), ['yes', 'maybe:setback', 'yes']);
    // Bavaria: a cellar by its ceiling's underside, a storey under a roof by two thirds of itself, and one that is set back counts.
    assert.deepEqual(of('BY', [storey('KG', -2.6, 0, 80), storey('EG', 0, 3, 80), storey('SG', 3, 6, 30)]), ['no:cellar', 'yes', 'yes']); assert.deepEqual([of('BY', [storey('KG', -1, 1.5, 80)]), of('BY', [storey('KG', -0.5, 2, 80)])], [['maybe:cellar'], ['yes']]);
    assert.deepEqual([of('BY', [storey('EG', 0, 3, 80), storey('DG', 3, 7, 80, 30)]), of('BY', [storey('EG', 0, 3, 80), storey('DG', 3, 7, 80, 60)])], [['yes', 'no:roof'], ['yes', 'maybe:roof']]);
    const plan = (list, bauNVO) => [{ id: 'p', name: 'P', rows: PLAN(list), bauNVO }]; const z = (state, bauNVO) => find(g.check(building(), { state, plans: plan([v('Z', 2)], bauNVO) }), 'use');
    assert.deepEqual([z('NW', '1977').status, z('BY', 'Version vom 21.11.2017').status, z('BY', '1977').status, z('BY', '').assume.includes('storeys.older')], ['ok', 'ok', 'unknown', true], 'a Bavarian plan from before the definition of 1982 may count otherwise');
    // The distance: no rounding down and at least 3 m; a gable by a third in NRW; a flat-pitched roof by a third in Bavaria.
    const over = (x) => x; const f = facade(0, [0, 0], [10, 0], [0, 1], 10); const gable = Object.assign({}, f, { edge: { min: 6, mid: 8, max: 10 } }); const wall = (state, x, pitch, roofTop) => { const h = g.wallHeight(x, { pitch: { min: pitch, max: pitch }, roofTop }, over, vals(state)); return [h.lo, h.hi]; };
    assert.deepEqual([wall('NW', gable, 40, 10), wall('BY', gable, 40, 10), wall('NW', f, 40, 12), wall('BY', f, 40, 12), wall('NW', f, 50, 12), wall('BY', f, 75, 12)], [[7.33, 8], [6, 10], [6, 6], [6, 8], [8, 8], [6, 12]]);
    const tall = (h, more = {}) => building(Object.assign({ facades: building().facades.map((x) => Object.assign({}, x, { edge: { min: h, mid: h, max: h } })), storeys: Array.from({ length: Math.round(h / 3) }, (_x, i) => storey('G' + i, i * 3, i * 3 + 3, 80)), top: h, roofTop: h }, more));
    const near = (d) => ({ why: null, least: d, area: 400, labels: ['1'], facades: [0, 1, 2, 3].map(() => ({ distance: d, open: false, beside: '' })) });
    const need = (state, h, o = {}, d = 5) => { const x = find(g.check(tall(h), Object.assign({ state, zone: 'other', at: [12.5, 49], boundary: near(d) }, o)), 'distance'); return [x.lines[0].limit.lo, x.lines[0].limit.hi, x.status, x.rule]; };
    assert.deepEqual([need('NW', 12), need('BY', 12), need('NW', 12, {}, 3), need('BY', 6)], [[4.8, 4.8, 'unknown', 'BauO NRW § 6'], [4.8, 4.8, 'unknown', 'BayBO Art. 6'], [4.8, 4.8, 'fail', 'BauO NRW § 6'], [3, 3, 'ok', 'BayBO Art. 6']]);
    assert.deepEqual(need('NW', 9), [3, 3.6, 'ok', 'BauO NRW § 6'], 'a dwelling house of three storeys needs 3 m'); assert.ok(find(g.check(tall(9), { state: 'NW', zone: 'other', boundary: near(5) }), 'distance').assume.includes('low'));
    // Bavaria's large cities ask for up to 1 H, and so may a model without a place; a commercial area has its own.
    const city = { at: [11.58, 48.14] }; assert.deepEqual([need('BY', 12, city), need('BY', 12, { at: null }), need('BY', 12, Object.assign({}, city, { zone: 'trade' }))].map((x) => x.slice(0, 3)), [[4.8, 12, 'unknown'], [4.8, 12, 'unknown'], [3, 3, 'ok']]);
    const core = PLAN([]).map((r) => (r.objekttyp === 'anvandning' ? Object.assign({}, r, { kod: 'MK' }) : r)); const mk = find(g.check(tall(20), { state: 'NW', at: [7, 51], boundary: near(6), plans: [{ id: 'p', name: 'P', rows: core, bauNVO: '' }] }), 'distance'); assert.deepEqual([mk.lines[0].limit, mk.status, mk.assume.includes('zone.core')], [{ lo: 4, hi: 8 }, 'unknown', true]);
    // A case from before the wording at hand is not tried, and the words are the state's own.
    for (const [state, day] of [['NW', '2023-12-31'], ['BY', '2026-04-30']]) { const r = g.check(building(), { state, day, boundary: near(9) }); const x = find(r, 'distance'); assert.deepEqual([x.status, x.lines.length, x.assume, r.act], ['unknown', 0, ['state.day'], '']); }
    const card = D.require('ui/kinds/germany-check-card'); for (const [state, name] of [['NW', 'BauO NRW'], ['BY', 'BayBO']]) { const r = g.check(tall(12), { state, inner: true, at: [12.5, 49], boundary: near(2), plans: plan([], '') }); const x = find(r, 'distance'); const said = card.assumedOf(x) + x.lines.map((l) => card.saidOf(l)).join(' '); assert.ok(said.includes(name) && !/HBO|Hess|germany\.|undefined|\{/.test(said), said); }
    return 'ok';
  });

  test('germany-check: Baden-Württemberg and Lower Saxony by their own acts, the latter point by point', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const rulesets = D.require('data/rulesets'); const vals = (state) => rulesets.valuesOf(g.PERMIT[state]);
    const of = (state, storeys) => g.storeysOf({ storeys }, 0, vals(state)).list.map((s) => s.state + (s.why ? ':' + s.why : ''));
    // BW: 2.30 m floor to floor, and three quarters of the storey below; under a roof the model's 1.90 m inside is only about the act's height outside.
    assert.deepEqual([of('BW', [storey('KG', -1.6, 1.2, 80), storey('EG', 1.2, 3.6, 80)]), of('BW', [storey('EG', 0, 3, 80), storey('SG', 3, 6, 55)]), of('BW', [storey('EG', 0, 3, 80), storey('DG', 3, 7, 80, 56)]), of('BW', [storey('EG', 0, 3, 80), storey('DG', 3, 7, 80, 40)])],
      [['no:cellar', 'yes'], ['yes', 'no:setback'], ['yes', 'maybe:roof'], ['yes', 'no:roof']]);
    // NI: 2.20 m clear, and two thirds of the storey below for the topmost.
    assert.deepEqual([of('NI', [storey('EG', 0, 3, 90), storey('OG', 3, 5.5, 90)]), of('NI', [storey('EG', 0, 3, 90), storey('SG', 3, 6, 59)]), of('NI', [storey('EG', 0, 3, 90), storey('SG', 3, 6, 62)])], [['yes', 'maybe:low'], ['yes', 'no:setback'], ['yes', 'yes']]);
    const over = (x) => x; const f = facade(0, [0, 0], [10, 0], [0, 1], 10); const gable = Object.assign({}, f, { edge: { min: 6, mid: 8, max: 10 } }); const wall = (state, x, pitch, roofTop) => { const h = g.wallHeight(x, { pitch: { min: pitch, max: pitch }, roofTop }, over, vals(state)); return [h.lo, h.hi]; };
    // A gable by a quarter in BW, in NI down to where it is 6 m wide; a roof by a quarter over 45° in BW, and in NI only one so steep that it decides.
    assert.deepEqual([wall('BW', gable, 40, 10), wall('NI', gable, 40, 10), wall('BW', f, 50, 12), wall('NI', f, 50, 12), wall('BW', f, 75, 12), wall('NI', f, 75, 12)], [[7, 8], [7.6, 7.6], [7.5, 7.5], [6, 6], [6, 12], [6, 12]]);
    assert.deepEqual([g.wallHeight(gable, { roofTop: 10 }, over, vals('NI')), g.wallHeight(Object.assign({}, f, { rises: [{ z: 9, share: 0.2, setback: 0.4 }] }), { pitch: { min: 40, max: 40 }, roofTop: 11 }, over, vals('NI'))], [{ lo: 6, hi: 10 }, { lo: 6, hi: 8 }], 'a stepped top may count whole, and a dormer less the further in it stands');
    const tall = (h, more = {}) => building(Object.assign({ facades: building().facades.map((x) => Object.assign({}, x, { edge: { min: h, mid: h, max: h } })), storeys: Array.from({ length: Math.round(h / 3) }, (_x, i) => storey('G' + i, i * 3, i * 3 + 3, 80)), top: h, roofTop: h }, more));
    const near = (d) => ({ why: null, least: d, area: 400, labels: ['1'], facades: [0, 1, 2, 3].map(() => ({ distance: d, open: false, beside: '' })) });
    const need = (state, h, o = {}, d = 5, more = {}) => { const x = find(g.check(tall(h, more), Object.assign({ state, zone: 'other', boundary: near(d) }, o)), 'distance'); return [x.lines[0].limit.lo, x.lines[0].limit.hi, x.status, x.rule]; };
    assert.deepEqual([need('BW', 12), need('NI', 12), need('NI', 12, {}, 3), need('BW', 6)], [[4.8, 4.8, 'unknown', 'LBO BW § 5'], [4.8, 4.8, 'unknown', 'NBauO § 5'], [4.8, 4.8, 'fail', 'NBauO § 5'], [2.5, 2.5, 'ok', 'LBO BW § 5']]);
    assert.deepEqual([need('BW', 12, { zone: 'trade' }), need('NI', 12, { zone: 'trade' })].map((x) => x.slice(0, 2)), [[2.5, 2.5], [3, 4.8]]);
    const narrow = { facades: building().facades.map((x) => Object.assign({}, x, { length: 4, edge: { min: 3, mid: 3, max: 3 } })) }; assert.deepEqual([need('BW', 3, {}, 5, narrow), need('NI', 3, {}, 5, narrow)].map((x) => x.slice(0, 2)), [[2, 2], [3, 3]], 'a wall of at most 5 m needs 2 m in BW');
    const zone = (state, kod) => { const rows = PLAN([]).map((r) => (r.objekttyp === 'anvandning' ? Object.assign({}, r, { kod }) : r)); const x = find(g.check(tall(20), { state, boundary: near(5), plans: [{ id: 'p', name: 'P', rows, bauNVO: '' }] }), 'distance'); return [x.lines[0].limit.lo, x.lines[0].limit.hi]; };
    assert.deepEqual([zone('BW', 'MD'), zone('BW', 'WA'), zone('BW', 'GE'), zone('BW', 'SO'), zone('NI', 'MK'), zone('NI', 'SO')], [[4, 4], [8, 8], [2.5, 2.5], [2.5, 8], [8, 8], [4, 8]]);
    for (const [state, day] of [['BW', '2026-03-15'], ['NI', '2025-06-30']]) { const r = g.check(building(), { state, day, boundary: near(9) }); const x = find(r, 'distance'); assert.deepEqual([x.status, x.lines.length, x.assume, r.act], ['unknown', 0, ['state.day'], '']); }
    const card = D.require('ui/kinds/germany-check-card'); for (const [state, name] of [['BW', 'LBO BW'], ['NI', 'NBauO']]) { const r = g.check(tall(12, { pitch: { min: 72, max: 72 }, roofTop: 15 }), { state, inner: true, boundary: near(2), plans: [{ id: 'p', name: 'P', rows: PLAN([]), bauNVO: '' }] }); const x = find(r, 'distance'); const said = card.assumedOf(x) + x.lines.map((l) => card.saidOf(l)).join(' '); assert.ok(said.includes(name) && !/HBO|Hess|germany\.|undefined|\{/.test(said), said); }
    // On sloping ground the point by point measure is a wider span in NI.
    const at = building().z0 === null || building().z0 === undefined ? null : (e) => building().z0 + building().base + (e - building().outline[0][0]) * 0.1; if (at) { const w = (state) => { const v = find(g.check(tall(12), { state, zone: 'other', boundary: near(5), groundAt: at }), 'distance').lines[0].value; return v.hi - v.lo; }; assert.ok(w('NI') > w('BW') + 0.5, w('NI') + ' ' + w('BW')); }
    return 'ok';
  });

  test('germany-check: Saxony, Berlin, Hamburg, Rhineland-Palatinate and Brandenburg by their own acts (P-2923)', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const rulesets = D.require('data/rulesets'); const vals = (state) => rulesets.valuesOf(g.PERMIT[state]); const FIVE = ['SN', 'BE', 'HH', 'RP', 'BB'];
    const each = (storeys) => FIVE.map((state) => { const s = g.storeysOf({ storeys }, 0, vals(state)).list.pop(); return s.state + (s.why ? ':' + s.why : ''); });
    // Under a roof by the share of its own area (SN, BE, RP) or of the storey below (BE, HH), set back by the storey below but not in Saxony; in Brandenburg no height is asked for.
    assert.deepEqual(each([storey('KG', -1.6, 1.2, 90)]), FIVE.map(() => 'no:cellar')); assert.deepEqual(each([storey('EG', 0, 3, 90), storey('SG', 3, 6, 55)]), ['yes', 'no:setback', 'no:setback', 'no:setback', 'yes']);
    assert.deepEqual(each([storey('EG', 0, 3, 90), storey('DG', 3, 7, 90, 52)]), ['no:roof', 'no:roof', 'no:roof', 'no:roof', 'maybe:roof']); assert.deepEqual(each([storey('EG', 0, 3, 90), storey('DG', 3, 7, 90, 62)]), ['maybe:roof', 'maybe:roof', 'maybe:roof', 'maybe:roof', 'maybe:roof']);
    assert.deepEqual(each([storey('EG', 0, 2.5, 90)]), ['maybe:low', 'maybe:low', 'maybe:low', 'yes', 'yes']); assert.deepEqual(each([storey('EG', 0, 2.1, 90)]), ['no:low', 'no:low', 'no:low', 'no:low', 'yes']);
    const over = (x) => x; const f = facade(0, [0, 0], [12, 0], [0, 1], 12); const gable = Object.assign({}, f, { edge: { min: 6, mid: 8, max: 12 } }); const wall = (x, pitch, roofTop) => FIVE.map((state) => { const h = g.wallHeight(x, { pitch: { min: pitch, max: pitch }, roofTop }, over, vals(state)); return [h.lo, h.hi]; });
    // A wall under a roof of 40°, of 50° and of 75°; a gable by its top, or by a third at most in Rhineland-Palatinate.
    assert.deepEqual([wall(f, 40, 12), wall(f, 50, 12), wall(f, 75, 12)], [[[6, 8], [6, 6], [6, 8], [6, 6], [6, 6]], [[6, 8], [6, 6], [6, 8], [8, 8], [6, 6]], [[6, 12], [6, 12], [6, 12], [6, 12], [6, 12]]]);
    assert.deepEqual(wall(gable, 40, 12), [[6, 12], [6, 12], [6, 12], [6, 8], [6, 12]]);
    const tall = (h, more = {}) => building(Object.assign({ facades: building().facades.map((x) => Object.assign({}, x, { edge: { min: h, mid: h, max: h } })), storeys: Array.from({ length: Math.round(h / 3) }, (_x, i) => storey('G' + i, i * 3, i * 3 + 3, 80)), top: h, roofTop: h }, more));
    const near = (d) => ({ why: null, least: d, area: 400, labels: ['1'], facades: [0, 1, 2, 3].map(() => ({ distance: d, open: false, beside: '' })) });
    const need = (h, o = {}, d = 9) => FIVE.map((state) => { const x = find(g.check(tall(h), Object.assign({ state, zone: 'other', boundary: near(d) }, o)), 'distance'); return [x.lines[0].limit.lo, x.lines[0].limit.hi, x.status].join(' '); });
    assert.deepEqual([need(6), need(9), need(15)], [['3 3 ok', '3 3 ok', '2.5 2.5 ok', '3 3 ok', '3 3 ok'], ['3 3.6 ok', '3 3.6 ok', '3.6 3.6 ok', '3.6 5 ok', '3 3.6 ok'], ['6 6 ok', '6 6 ok', '6 6 ok', '6 6 ok', '6 6 ok']]);
    assert.deepEqual([need(15, { zone: 'trade' }), need(15, {}, 5), need(15, { zone: '' })], [['3 3 ok', '3 3 ok', '3 6 ok', '3.75 5 ok', '3 3 ok'], FIVE.map(() => '6 6 fail'), ['3 6 ok', '3 6 ok', '3 6 ok', '3 6 ok', '3 6 ok']]);
    const mk = find(g.check(tall(15), { state: 'RP', boundary: near(5), plans: [{ id: 'p', name: 'P', rows: PLAN([]).map((r) => (r.objekttyp === 'anvandning' ? Object.assign({}, r, { kod: 'MK' }) : r)), bauNVO: '' }] }), 'distance'); assert.deepEqual([mk.lines[0].limit, mk.status, mk.assume.includes('zone.core')], [{ lo: 3, hi: 6 }, 'unknown', true], 'a Kerngebiet may be let have less');
    const card = D.require('ui/kinds/germany-check-card'); const words = { SN: 'SächsBO', BE: 'BauO Bln', HH: 'HBauO', RP: 'LBauO RP', BB: 'BbgBO' };
    for (const state of FIVE) {
      const r = g.check(tall(9, { pitch: { min: 72, max: 72 }, roofTop: 12 }), { state, inner: true, boundary: near(2), plans: [{ id: 'p', name: 'P', rows: PLAN([]), bauNVO: '' }] }); const x = find(r, 'distance'); const said = card.assumedOf(x) + x.lines.map((l) => card.saidOf(l)).join(' ');
      assert.ok(said.includes(words[state]) && x.rule.startsWith(words[state] + ' §') && !/HBO|Hess|germany\.|undefined|NRW|\{/.test(said), said); assert.equal(x.assume.includes('burn'), state === 'RP');
      const day = new Date(Date.parse(rulesets.of(g.PERMIT[state]).from) - 864e5).toISOString().slice(0, 10); assert.deepEqual(find(g.check(building(), { state, day, boundary: near(9) }), 'distance').assume, ['state.day']);
    }
    return 'ok';
  });

  test('germany-check: Bremen and Thuringia by their own acts (P-2923)', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const rulesets = D.require('data/rulesets'); const vals = (state) => rulesets.valuesOf(g.PERMIT[state]); const TWO = ['HB', 'TH'];
    const each = (storeys) => TWO.map((state) => { const s = g.storeysOf({ storeys }, 0, vals(state)).list.pop(); return s.state + (s.why ? ':' + s.why : ''); });
    // Bremen counts by the street too, which is not known: between well under the ground and 2 m over it a person judges.
    assert.deepEqual([each([storey('KG', -4, -1.2, 90)]), each([storey('KG', -1.6, 1.2, 90)]), each([storey('KG', -0.8, 1.8, 90)])], [['no:cellar', 'no:cellar'], ['maybe:cellar', 'no:cellar'], ['maybe:cellar', 'maybe:low']]);
    // Set back: Bremen by the storey below, Thuringia not at all. Under a roof: Bremen by the storey below, Thuringia by its own area.
    assert.deepEqual([each([storey('EG', 0, 3, 90), storey('SG', 3, 6, 55)]), each([storey('EG', 0, 3, 90), storey('DG', 3, 7, 90, 52)]), each([storey('EG', 0, 3, 90), storey('DG', 3, 7, 90, 62)])], [['no:setback', 'yes'], ['no:roof', 'no:roof'], ['maybe:roof', 'maybe:roof']]);
    // Bremen from floor to floor, but the topmost to the underside of the roof; Thuringia by the rooms.
    assert.deepEqual([each([storey('EG', 0, 2.5, 90)]), each([storey('EG', 0, 2.1, 90)])], [['maybe:low', 'maybe:low'], ['no:low', 'no:low']]); const lower = g.storeysOf({ storeys: [storey('EG', 0, 2.5, 90), storey('OG', 2.5, 5.5, 90)] }, 0, vals('HB')).list; assert.deepEqual(lower.map((s) => s.state), ['yes', 'yes']);
    const f = facade(0, [0, 0], [12, 0], [0, 1], 12); const wall = (pitch) => TWO.map((state) => { const h = g.wallHeight(f, { pitch: { min: pitch, max: pitch }, roofTop: 12 }, (x) => x, vals(state)); return [h.lo, h.hi]; }); assert.deepEqual([wall(50), wall(75)], [[[6, 8], [6, 6]], [[6, 12], [6, 12]]]);
    const tall = (h, more = {}) => building(Object.assign({ facades: building().facades.map((x) => Object.assign({}, x, { edge: { min: h, mid: h, max: h } })), storeys: Array.from({ length: Math.round(h / 3) }, (_x, i) => storey('G' + i, i * 3, i * 3 + 3, 80)), top: h, roofTop: h }, more));
    const near = (d) => ({ why: null, least: d, area: 400, labels: ['1'], facades: [0, 1, 2, 3].map(() => ({ distance: d, open: false, beside: '' })) });
    const need = (h, o = {}, d = 9) => TWO.map((state) => { const x = find(g.check(tall(h), Object.assign({ state, zone: 'other', boundary: near(d) }, o)), 'distance'); return [x.lines[0].limit.lo, x.lines[0].limit.hi, x.status].join(' '); });
    assert.deepEqual([need(9), need(15), need(15, {}, 5), need(15, { zone: 'trade' }), need(15, { inner: true }, 5)], [['3 3.6 ok', '3 3.6 ok'], ['6 6 ok', '6 6 ok'], ['6 6 fail', '6 6 fail'], ['3 3 ok', '3 3 ok'], ['6 6 unknown', '6 6 unknown']], 'where no plan rules, the surroundings may let the house stand nearer');
    const card = D.require('ui/kinds/germany-check-card'); const words = { HB: 'BremLBO', TH: 'ThürBO' };
    for (const state of TWO) {
      const r = g.check(tall(9, { pitch: { min: 72, max: 72 }, roofTop: 12 }), { state, inner: true, boundary: near(2), plans: [{ id: 'p', name: 'P', rows: PLAN([]), bauNVO: '' }] }); const x = find(r, 'distance'); const said = card.assumedOf(x) + x.lines.map((l) => card.saidOf(l)).join(' ');
      assert.ok(said.includes(words[state]) && x.rule.startsWith(words[state] + ' §') && x.assume.includes('low') && said.includes(state === 'TH' ? 'GVBl. 2026 S. 150' : 'Brem.GBl. 2026 S. 623') && !/HBO|Hess|germany\.|undefined|NRW|\{/.test(said), said); assert.equal(said.includes('§ 54a'), state === 'TH');
      const day = new Date(Date.parse(rulesets.of(g.PERMIT[state]).from) - 864e5).toISOString().slice(0, 10); assert.deepEqual(find(g.check(building(), { state, day, boundary: near(9) }), 'distance').assume, ['state.day']);
    }
    return 'ok';
  });

  test('germany-check: the building\'s volume, dormers by their width, and two houses\' strips against each other (P-2769)', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const use = (list, o = {}, b = building()) => find(g.check(b, Object.assign({ state: 'HE', plans: [{ id: 'p', name: 'P', rows: PLAN(list), bauNVO: 'Version vom 21.11.2017' }] }, o)), 'use');
    // Two storeys of 80 m² and 3 m: 480 m³.
    assert.deepEqual([500, 480, 400].map((x) => use([v('BM', x)]).lines[0].status), ['ok', 'ok', 'fail']); assert.deepEqual([use([v('BMZ', 5)], { plot: 100, side: 0 }).status, use([v('BMZ', 4)], { plot: 100 }).status, use([v('BMZ', 5)], { plot: 100 }).status], ['ok', 'fail', 'unknown'], 'another house may stand on the plot');
    const cellar = building({ storeys: [storey('KG', -2.6, 0, 80), storey('EG', 0, 3, 80), storey('OG', 3, 6, 80)] }); const open = use([v('BM', 500)], {}, cellar); assert.deepEqual([open.status, open.lines[0].value, open.assume.includes('rooms')], ['unknown', { lo: 480, hi: 688 }, true], 'rooms for living in count in a cellar too');
    assert.equal(use([v('BM', 700)], {}, cellar).status, 'ok', 'with every storey under it');
    // Dormers over a wall of 6 m, up to 9 m.
    const f = facade(0, [0, 0], [10, 0], [0, 1], 10); const wall = (rises, pitch = 40) => g.wallHeight(Object.assign({}, f, { rises }), { pitch: { min: pitch, max: pitch }, roofTop: 12 }, (z) => z); const d = (share, setback = 1) => ({ z: 9, share, setback });
    assert.deepEqual([wall([d(0.15)]), wall([d(0.15), d(0.15)]), wall([d(0.3), d(0.3)]), wall([d(0.1, 0.4)]), wall([{ z: 9 }]), wall([d(0.3)], 50)].map((x) => [x.lo, x.hi]), [[6, 6], [6, 7], [6, 9], [6, 9], [6, 9], [8, 8]]);
    // Another house to the east, six metres high too: each needs 2.50 m, so five between them.
    const beside = (gap, o = {}, more = {}) => { const move = (/** @type {any} */ x) => Object.assign({}, x, { from: [x.from[0] + 10 + gap, x.from[1]], to: [x.to[0] + 10 + gap, x.to[1]] }); const other = building(Object.assign({ outline: box(10 + gap, 0, 10, 8), ring: box(10 + gap, 0, 10, 8), facades: building().facades.map(move) }, more)); const r = find(g.check(building(), Object.assign({ state: 'HE', zone: 'other', others: [{ name: 'Haus 2', building: other, gap }] }, o)), 'between'); return [r.status, r.lines[0].note]; };
    assert.deepEqual([beside(6), beside(4), beside(4, { zone: '' }), beside(2, { zone: '' })], [['ok', ''], ['fail', ''], ['unknown', ''], ['fail', '']], 'a commercial area lets walls without openings stand three metres apart');
    assert.deepEqual(beside(3, {}, { area: 30, storeys: [storey('EG', 0, 3, 30)] }), ['unknown', 'garage']); assert.equal(find(g.check(building(), { state: 'HE' }), 'between'), undefined, 'nothing is said without another house');
    const has = D.require('ui/i18n').has; for (const key of ['line.bmz', 'line.mass', 'check.between', 'beside.ok', 'beside.fail', 'beside.unknown', 'beside.garage', 'others.left']) assert.ok(has('germany.' + key), key);
    return 'ok';
  });

  test('germany-check: the houses of one model that stand apart are told from each other and held against each other (P-2769)', async (assert) => {
    await ready(); const { split } = D.require('data/house-parts'); const g = D.require('data/germany-check'); const planCheck = D.require('data/plan-check');
    const part = (kind, x, y, z, w, d, h, roof = false) => { const c = [[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z], [x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]; const q = (a, b, e, f) => [a, b, e, a, e, f];
      return { id: 1, kind, roof, ceiling: false, storey: 'EG', rise: null, tris: [...q(0, 1, 2, 3), ...q(4, 5, 6, 7), ...q(0, 1, 5, 4), ...q(1, 2, 6, 5), ...q(2, 3, 7, 6), ...q(3, 0, 4, 7)].flatMap((i) => c[i]) }; };
    // Four walls, a floor, a free wall upstairs and a roof half a metre out.
    const house = (x, roof = true) => [part('IfcWall', x, 0, 0, 10, 0.3, 6), part('IfcWall', x, 7.7, 0, 10, 0.3, 6), part('IfcWall', x, 0, 0, 0.3, 8, 6), part('IfcWall', x + 9.7, 0, 0, 0.3, 8, 6), part('IfcSlab', x, 0, -0.2, 10, 8, 0.2), Object.assign(part('IfcWall', x + 4, 4, 3, 2, 0.1, 2.7), { storey: 'OG' })].concat(roof ? [part('IfcSlab', x - 0.5, -0.5, 6, 11, 9, 0.3, true)] : []);
    const plate = [part('IfcSlab', -1, -1, -0.3, 27, 10, 0.3), part('IfcWall', -1, -1, -3, 27, 0.3, 2.7)]; const sizes = async (parts, o) => { const { houses } = await split(parts, o); return houses && houses.map((h) => h.length); };
    assert.deepEqual([await sizes(house(0)), await sizes([...house(16), ...house(0)]), await sizes([...house(0), ...house(11)]), await sizes([...house(0), ...house(10.1)])], [[7], [7, 7], [7, 7], [14]], 'eaves that meet join nothing; a house built against another is one with it');
    assert.deepEqual([await sizes([...house(0), ...house(14), ...plate], { ground: 0 }), await sizes([...house(0, false), ...house(14, false), part('IfcRoof', 0, 0, 6, 24, 8, 0.3, true)])], [[7, 7], [13]], 'a garage under them joins nothing, a roof over both does');
    assert.deepEqual([(await sizes([...house(0), part('IfcWall', -20, -20, 0, 60, 0.2, 1.5), part('IfcColumn', 30, 3, 0, 0.3, 0.3, 8)])).length, await sizes([part('IfcSlab', 0, 0, 0, 5, 5, 0.2)]), await sizes([...house(0), ...house(9000), part('IfcWall', 0, 9000, 0, 5, 5, 3)])], [1, [], null], 'a fence and a post are no houses; too wide a model is not told apart');
    const may = async (parts, o) => { const r = await split(parts, o); return r.houses.length + r.may.join(); };
    assert.deepEqual([await may([...house(0), ...house(14), ...plate, part('IfcSlab', -1, -1, -0.3, 27, 10, 0.3)]), await may([...house(0), ...house(14), ...plate], { ground: 0 }), await may([...house(0), ...house(10.3)], { ground: 0 }), await may([...house(0), ...house(10)], { ground: 0 }), await may(house(0)), await may([...house(0), ...house(20)])], ['1below', '2', '1close', '1', '1', '2'], 'one that may be several is told');
    // Measured each by itself, 4 and 6 metres between two walls that need 2.50 each.
    const place = { toTM: (x, y) => [E0 + x, N0 + y], z0: 100 };
    const apart = async (gap, o = {}) => { const { houses } = await split([...house(0), ...house(10 + gap)]); const list = []; for (const h of houses) list.push(await planCheck.buildingOf(h, place, {})); const r = g.check(await planCheck.buildingOf(houses.flat(), place, {}), Object.assign({ state: 'HE', zone: 'other', houses: list.map((b, i) => ({ name: 'Haus ' + (i + 1), building: b })) }, o)); return [find(r, 'between'), find(r, 'distance')]; };
    const [near, walls] = await apart(4); const [far] = await apart(6); assert.deepEqual([near.status, near.lines.map((l) => [l.what, l.extra.name, l.extra.other, Math.round(l.extra.distance)]), far.status], ['fail', [['apart', 'Haus 1', 'Haus 2', 4]], 'ok'], JSON.stringify([near, far]));
    assert.deepEqual(walls.lines.map((l) => l.extra.house).join(), 'Haus 1,Haus 1,Haus 1,Haus 1,Haus 2,Haus 2,Haus 2,Haus 2', 'each house has its own walls');
    // What the boundary gives is each house's own.
    const has = (list) => ({ why: null, labels: ['1'], area: 900, least: Math.min(...list), facades: list.map((d) => ({ distance: d, open: false, beside: '' })) }); const { houses } = await split([...house(0), ...house(20)]); const two = []; for (const h of houses) two.push(await planCheck.buildingOf(h, place, {}));
    const judged = find(g.check(two[0], { state: 'HE', zone: 'other', boundary: has([9, 9, 9, 9]), houses: [{ name: 'Haus 1', building: two[0], near: has([9, 9, 9, 9]) }, { name: 'Haus 2', building: two[1], near: has([9, 9, 1, 9]) }] }), 'distance'); assert.deepEqual(judged.lines.map((l) => l.status).join(), 'ok,ok,ok,ok,ok,ok,fail,ok');
    const known = D.require('ui/i18n').has; for (const key of ['house', 'houses', 'houses.left', 'houses.wide', 'houses.may.below', 'houses.may.close', 'apart.ok', 'apart.fail', 'apart.unknown']) assert.ok(known('germany.' + key), key);
    return 'ok';
  });

  test('germany-check: a plan\'s own depth goes before the act\'s, and § 34 leaves a short distance to a person beside the neighbours\' measures (P-2803)', async (assert) => {
    await ready(); const g = D.require('data/germany-check'); const b = D.require('data/germany-boundary'); const geo = D.require('data/geo');
    const deep = (varde, at, o = {}) => Object.assign(row('af', Object.assign({ formulering: 'Maß der Tiefe der Abstandsfläche', kategori: 'Bauweise, Baulinien, Baugrenzen', varde: String(varde), vardetyp: varde === '' ? '' : 'Tiefe', enhet: 'm' }, o)), { geometri: wgs(at) });
    const has = (list) => ({ why: null, labels: ['1'], area: 400, least: Math.min(...list), facades: list.map((distance) => ({ distance, open: false, beside: '' })), cell: 0.1 });
    const said = (rows, near = [4, 4, 4, 4], o = {}) => find(g.check(building(), Object.assign({ state: 'HE', zone: 'other', plans: rows ? [{ id: 'p', name: 'P', rows: PLAN(rows), bauNVO: '' }] : [], boundary: has(near) }, o)), 'distance');
    const all = box(-20, -20, 60, 60); const north = (f) => [f.lines[0].status, f.lines[0].limit, f.lines[0].extra.by];
    assert.deepEqual(north(said([], [1.5, 4, 4, 4])), ['fail', { lo: 2.5, hi: 2.5 }, '']);
    assert.deepEqual(north(said([deep(1.5, all)], [2, 4, 4, 4])), ['ok', { lo: 1.5, hi: 1.5 }, 'plan'], 'less than the act asks, by the plan'); assert.deepEqual(north(said([deep(5, all)])), ['fail', { lo: 5, hi: 5 }, 'plan']);
    assert.deepEqual(north(said([deep(5, box(-1, 7, 6, 6))])), ['unknown', { lo: 2.5, hi: 5 }, 'part'], 'half the wall'); assert.deepEqual(said([deep(5, box(-1, 7, 12, 6))]).lines.map((l) => l.extra.by), ['plan', '', 'part', 'part'], 'the walls beside it stand partly in it');
    assert.deepEqual(north(said([deep('', all)])), ['unknown', null, 'unsaid']); assert.deepEqual(north(said([deep(5, all, { objekttyp: 'administrativ' })])), ['ok', { lo: 2.5, hi: 2.5 }, ''], 'a note is no Festsetzung');
    // A case from before the amendment that is still open: between the old least distance and the new a person says; before the act nothing is tried (P-2771).
    const dated = (/** @type {string} */ day, d = 2.8) => { const f = said([], [d, 6, 6, 6], { day }); return [f.lines.length ? f.lines[0].status : '', f.lines.length ? f.lines[0].limit : null, f.assume.filter((/** @type {string} */ a) => /edition|state/.test(a))]; };
    assert.deepEqual([dated('2025-10-14', 3.1), dated('2025-10-13', 3.1), dated('2025-10-13', 3.6), dated('2025-10-13', 1.9), dated('2018-07-06')], [['ok', { lo: 2.5, hi: 2.5 }, []], ['unknown', { lo: 2.5, hi: 3 }, ['edition.before']], ['ok', { lo: 2.5, hi: 3 }, ['edition.before']], ['fail', { lo: 2.5, hi: 3 }, ['edition.before']], ['', null, ['state.day']]]);
    // § 34: what fails by the act is a person's to judge, unless a plan sets the depth; and nothing of it is ever told to hold.
    const inner = said(null, [1, 4, 4, 4], { inner: true }); assert.deepEqual([inner.lines[0].status, inner.lines[0].note, inner.lines[1].status], ['unknown', 'around', 'ok']); assert.equal(said([deep(5, all)], [4, 6, 6, 6], { inner: true }).lines[0].status, 'fail');
    // The neighbours: a parcel with a house and a garage, one that reaches out of the answer, one house over two parcels, and the building's own.
    const poly = (x, y, w, h) => [[box(x, y, w, h)]]; const lot = (id, x, y, w, h, area, whole = true) => ({ id, label: id, area, whole, polygons: poly(x, y, w, h) });
    const data = { uses: [], parcels: [lot('own', -5, -5, 20, 20, 400), lot('a', 15, -5, 20, 20, 400), lot('b', 35, -5, 20, 20, 400, false), lot('c', -25, -5, 10, 20, 200), lot('d', -15, -5, 10, 20, 200)], buildings: [poly(0, 0, 10, 8), poly(18, -2, 10, 10), poly(30, 10, 4, 5), poly(37, 0, 10, 12), poly(-20, 0, 10, 10), poly(50, 10, 20, 4)].map((polygons) => ({ polygons })) };
    const k = b.scaleAt(E0); const around = b.around(building(), data); assert.deepEqual(around.map((x) => x.label), ['a', 'b', 'c; d']);
    assert.ok(Math.abs(around[0].area - 100 / k / k) < 0.02 && around[0].share === Math.round(120 / k / k / 4) / 100 && Math.abs(around[0].least - 3 / k) < 0.02, JSON.stringify(around)); assert.deepEqual([around[1].share, around[2].share], [null, null]);
    const got = g.check(building(), { state: 'SH', inner: true, plot: 400, boundary: Object.assign(has([4, 4, 4, 4]), { around }) }); const f = find(got, 'around'); assert.deepEqual([f.status, f.lines.map((l) => [l.what, l.status, l.note])], ['unknown', [['around.area', 'unknown', 'under'], ['around.share', 'unknown', 'under'], ['around.edge', 'unknown', 'within']]]);
    assert.deepEqual(find(g.check(building(), { state: 'HE', inner: true }), 'around').assume, ['around.fetch', 'around.judge']); assert.ok(!find(g.check(building(), { state: 'HE' }), 'around'));
    const card = D.require('ui/kinds/germany-check-card'); for (const x of [f, inner, said([deep(5, all)]), said([deep('', all)])]) for (const l of x.lines) assert.ok(!/germany\.|undefined|NaN|[{}]/.test(card.saidOf(l) + card.titleOf(x) + card.assumedOf(x)), card.saidOf(l));
    // An answer tells which parcels it holds whole; a dimension arrow is a length, and a circle an angle.
    const at = (x, y) => [[475000 + x, 5524000 + y], [475010 + x, 5524000 + y], [475010 + x, 5524010 + y], [475000 + x, 5524000 + y]]; const feature = (type, id, x) => ({ type, id, props: { flaeche: 50 }, geometry: { type: 'Polygon', coordinates: [at(x, 0)] } });
    const read = b.read([feature('Flurstueck', '1', 0), feature('Flurstueck', '2', 95), feature('GebaeudeBauwerk', '3', 0)], [474990, 5523990, 475100, 5524100]); assert.deepEqual([read.parcels.map((x) => x.whole), read.buildings.length], [[true, false], 1]);
    const line = { type: 'LineString', coordinates: [[475000, 5524000], [475003, 5524000]] }; const rows = D.require('data/plan-xplan').read({ crs: 'EPSG:25832', features: [{ type: 'BP_Plan', id: 'p', props: { name: 'P' }, geometry: null }].concat([['1000', 'm1'], ['2000', 'm2']].map(([typ, id]) => ({ type: 'BP_AbstandsMass', id, props: { typ, wert: '3', rechtscharakter: '1000' }, geometry: line }))) }, 6).rows.filter((r) => /^m/.test(r.objektid));
    assert.deepEqual(rows.map((r) => [r.formulering, r.varde, r.enhet]), [['Abstandsmaß: Maßpfeil', '3', 'm'], ['Abstandsmaß: Maßkreis', '3', '°']]);
    return 'ok';
  });

  test('germany-check: the parcels are asked for by a box in metres and read into the app\'s grid, and the texts are there (P-2737)', async (assert) => {
    await ready(); const p = D.require('api/de-parcels'); const geo = D.require('data/geo'); const consent = D.require('platform/consent'); const g = D.require('data/germany-boundary');
    const wgsAt = geo.tmToWgs84(475050, 5524050, geo.TM_ZONES[25832]); const at = geo.wgs84ToSweref(wgsAt[0], wgsAt[1]); const outline = [[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]].map((q) => [at[0] + q[0], at[1] + q[1]]);
    const urls = p.urlsOf('https://example.org/wfs', outline); assert.equal(urls.length, 2); assert.ok(/GebaeudeBauwerk/.test(p.urlsOf('https://example.org/wfs', outline, true)[2])); const bbox = new URL(urls[0]).searchParams.get('bbox').split(',').slice(0, 4).map(Number); assert.ok(bbox.every((x) => x % 10 === 0) && bbox[0] <= 475000 && bbox[2] >= 475100 && bbox[1] <= 5524000 && bbox[3] >= 5524100 && bbox[2] - bbox[0] <= 140, bbox.join());
    const surface = (x, y, w, h) => `<geometrie><gml:MultiSurface srsName="urn:ogc:def:crs:EPSG::25832"><gml:surfaceMember><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>${[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((q) => q.join(' ')).join(' ')}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></gml:surfaceMember></gml:MultiSurface></geometrie>`;
    const answer = (inner) => `<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns="http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/2.0">${inner}</wfs:FeatureCollection>`;
    const PARCEL = answer(`<wfs:member><Flurstueck gml:id="F1"><gemarkung>Musterstadt</gemarkung><flur>4</flur><flstnrzae>13</flstnrzae><flstnrnen>2</flstnrnen>${surface(475040, 5524040, 40, 30)}<flaeche>1200.0000</flaeche></Flurstueck></wfs:member>`);
    const USE = answer(`<wfs:member><Nutzung gml:id="N1">${surface(475040, 5524030, 40, 10)}<nutzart>Straßenverkehr</nutzart></Nutzung></wfs:member>`); const asked = [];
    D.net.virtual('tests/alkis', (/** @type {string} */ url) => { asked.push(url); return Promise.resolve({ kind: 'text', data: /Nutzung/.test(url) ? USE : PARCEL }); });
    consent.setAsker(async () => 'once'); p.setAddress('dataspatium-asset://tests/alkis');
    try {
      const data = await p.fetchAround('HE', outline); assert.equal(asked.length, 2); assert.deepEqual([data.parcels[0].label, data.parcels[0].area, data.uses[0].open], ['Musterstadt, Flur 4, 13/2', 1200, true]);
      const near = g.measure({ outline, samples: [[at[0] + 5, at[1] + 4]], facades: [{ from: outline[0], to: outline[1], out: [0, -1] }], cell: 0.1 }, data);
      assert.ok(near.why === null && near.facades[0].open && Math.abs(near.facades[0].distance - 10) < 1.5, JSON.stringify(near.facades)); assert.ok(!p.has('BY') && !p.has('BW') && ['HE', 'NW', 'NI', 'SN', 'BB', 'HH', 'RP', 'TH', 'ST', 'MV'].every((x) => p.has(x)) && p.has('BE') && p.has('HB') && !p.has('SH') && p.creditOf('BB').includes('LGB') && p.creditOf('HE') === '' && data.credit === '');
      // The terms' own words for each state (GetCapabilities, read 2026-12-26): with the year of the fetch where they ask for it, and the licence with its address.
      for (const [state, words] of Object.entries({ NI: 'LGLN (2031), CC BY 4.0', MV: '© GeoBasis-DE/M-V 2031', RP: '© GeoBasis-DE / LVermGeoRP (2031), dl-de/by-2-0', SN: 'GeoSN', BB: '© GeoBasis-DE/LGB, dl-de/by-2-0', HH: 'Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV)', TH: '© GDI-Th, CC BY 4.0', ST: '© GeoBasis-DE / LVermGeo ST, dl-de/by-2-0' })) assert.ok(p.creditOf(state, 2031).startsWith(words) && !/[{}]/.test(p.creditOf(state)), p.creditOf(state, 2031));
      // Mecklenburg-Vorpommern answers in zone 33 only, and Thuringia writes its names without umlauts and its parcel's number in one.
      asked.length = 0; const [x33, y33] = geo.tmFromWgs84(wgsAt[0], wgsAt[1], Object.assign({ falseN: 0 }, geo.TM_ZONES[25833])); const north = answer(`<wfs:member><Flurstueck gml:id="F2"><gemarkung>Musterdorf</gemarkung><flur>Flur 3</flur><flurstnr>195</flurstnr>${surface(x33 - 10, y33 - 10, 40, 30).replace('25832', '25833')}<flaeche>1200</flaeche></Flurstueck></wfs:member><wfs:member><Nutzung gml:id="N2">${surface(x33 - 10, y33 - 20, 40, 10)}<nutzart>Fliessgewaesser</nutzart></Nutzung></wfs:member>`);
      D.net.virtual('tests/alkis33', (/** @type {string} */ url) => { asked.push(url); return Promise.resolve({ kind: 'text', data: north }); }); p.setAddress('dataspatium-asset://tests/alkis33'); const mv = await p.fetchAround('MV', outline);
      assert.ok(asked.every((u) => /EPSG%3A%3A25833/.test(u) && !/25832/.test(u)) && mv.credit === '© GeoBasis-DE/M-V ' + new Date().getFullYear() && mv.parcels[0].label === 'Musterdorf, Flur 3, 195' && mv.uses[0].open && g.measure({ outline, samples: [[at[0] + 5, at[1] + 4]], facades: [], cell: 0.1 }, mv).why === null, JSON.stringify(mv.parcels[0]));
      // Berlin and Bremen have the parcels alone, in forms of their own: a facade that is too near is then for a person, and one far enough holds.
      const FORMS = { BE: `<alkis_flurstuecke:flurstuecke xmlns:alkis_flurstuecke="alkis_flurstuecke" gml:id="B1"><alkis_flurstuecke:afl>1200.0</alkis_flurstuecke:afl><alkis_flurstuecke:zae>551</alkis_flurstuecke:zae><alkis_flurstuecke:nen>7</alkis_flurstuecke:nen><alkis_flurstuecke:namgmk>Musterstadt</alkis_flurstuecke:namgmk><alkis_flurstuecke:fln>819</alkis_flurstuecke:fln>${surface(475020, 5524049, 70, 30).replace(/geometrie/g, 'alkis_flurstuecke:geom')}</alkis_flurstuecke:flurstuecke>`,
        HB: `<app:flurstuecke xmlns:app="http://www.deegree.org/app" gml:id="B2"><app:flaeche>1200.0</app:flaeche><app:gemarkung>Musterstadt</app:gemarkung><app:flur>819</app:flur><app:flstnrzae>551</app:flstnrzae><app:flstnrnen>7</app:flstnrnen>${surface(475020, 5524049, 70, 30).replace(/geometrie/g, 'app:geom')}</app:flurstuecke>` };
      for (const [state, type] of [['BE', 'alkis_flurstuecke:flurstuecke'], ['HB', 'app:flurstuecke']]) {
        asked.length = 0; D.net.virtual('tests/alkis-' + state, (/** @type {string} */ url) => { asked.push(url); return Promise.resolve({ kind: 'text', data: answer(`<wfs:member>${FORMS[state]}</wfs:member>`) }); }); p.setAddress('dataspatium-asset://tests/alkis-' + state);
        const land = await p.fetchAround(state, outline, { buildings: true }); assert.deepEqual([asked.length, new URL(asked[0]).searchParams.get('typeNames'), land.parcels[0].label, land.parcels[0].area, land.landless], [1, type, 'Musterstadt, Flur 819, 551/7', 1200, true]); assert.equal(land.credit.startsWith('Landesamt GeoInformation Bremen, CC BY 4.0'), state === 'HB');
        const side = (f, t, o) => ({ from: outline[f], to: outline[t], out: o, length: 10, bearing: 0, edge: { min: 6, mid: 6, max: 6 } }); const b = { outline, samples: [[at[0] + 5, at[1] + 4]], facades: [side(0, 1, [0, -1]), side(3, 2, [0, 1])], cell: 0.1, base: 0, top: 6, roofTop: 6, area: 80, storeys: [], z0: null };
        const near = g.measure(b, land); assert.ok(near.landless && near.facades[0].landless && near.facades[0].distance < 1.5 && near.facades[1].distance > 15, JSON.stringify(near)); const check = D.require('data/germany-check').check(b, { state: 'BE', zone: 'other', inner: true, boundary: near }); const x = check.findings.find((f) => f.check === 'distance');
        assert.deepEqual(x.lines.map((l) => [l.status, l.note]), [['unknown', 'landless'], ['ok', '']], JSON.stringify(x.lines)); assert.ok(check.findings.find((f) => f.check === 'around').assume.includes('around.landless')); const card = D.require('ui/kinds/germany-check-card'); assert.ok(!/germany\.|undefined|\{/.test(card.saidOf(x.lines[0]) + card.assumedOf(check.findings.find((f) => f.check === 'around'))));
      }
      let told = ''; try { await p.fetchAround('BY', outline); } catch (err) { told = String(err.message); } assert.equal(told, D.t('germany.err.noservice'));
    } finally { p.setAddress(''); consent.setAsker(null); }
    const has = D.require('ui/i18n').has;
    for (const key of ['ground.terrain', 'ground.model', 'ground.lowest', 'buried', 'sunk', 'nostate', 'city', 'low', 'storeys.older', 'zone.core', 'plot', 'side', 'exception', 'edition.old', 'edition.none', 'noheight', 'reference', 'wall', 'joined', 'slight', 'boundary.none', 'boundary.fetched', 'boundary.over', 'boundary.several', 'boundary.wing', 'zone.trade', 'zone.unknown', 'steep', 'plan', 'rooms', 'arrows', 'around.fetch', 'around.none', 'around.judge', 'edition.before', 'state.day']) assert.ok(has('germany.assume.' + key), key);
    return bbox.join();
  });

  test('germany-check: the card in Kontrollera, from a model without a place to one in its plan with the parcels fetched (P-2737)', async (assert) => {
    await ready(); const country = D.require('data/country'); const was = [country.choice(), country.stateChoice()]; const t = D.t; const made = []; const io = D.require('io/import'); const parcels = D.require('api/de-parcels'); const consent = D.require('platform/consent');
    const ui = { button: (o) => { const b = document.createElement('button'); b.textContent = o.label; for (const k of Object.keys(o)) if (k.startsWith('data-')) b.setAttribute(k, o[k]); b.onclick = o.onClick; return b; } };
    const text = D.require('tests/house-fixture').house({ windows: true }).text; const E = 475050; const N = 5524050;
    const ring = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((q) => (E + q[0]) + ' ' + (N + q[1])).join(' '); const poly = (...a) => `<gml:Polygon srsName="EPSG:25832"><gml:exterior><gml:LinearRing><gml:posList>${ring(...a)}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`;
    const open = async (ds, datasets) => {
      const el = D.require('ui/kinds/germany-check-card').card({ ui, shell: {}, store: { get: () => ({ datasets }), set: () => {} } }, ds); document.body.appendChild(el);
      const press = async (hook) => { /** @type {any} */ (el.querySelector(hook)).click(); const t0 = performance.now(); while (!el.querySelector('[data-germany-basis]') && !el.querySelector('[data-germany-error]') && performance.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 50));
        const error = el.querySelector('[data-germany-error]'); assert.ok(!error, error ? String(error.textContent) : ''); const said = String(el.textContent); assert.ok(!/germany\.|undefined|NaN|Infinity|[{}]/.test(said), said); return said; };
      const kept = async () => { await /** @type {any} */ (el).check.keep(); const v = D.require('data/ifc-validation'); return v.latestOf(await v.results(ds.id), 'germany-check'); };
      return { el, press, kept };
    };
    try {
      await country.set('SE'); assert.ok(!country.shows('card:germany-check')); await country.set('DE'); await country.setState('HE'); assert.ok(country.shows('card:germany-check') && !country.shows('card:norway-check'));
      const ds = await io.run(new File([text], 'haus.ifc'), { format: 'model' }, null, 'Haus'); made.push(ds); let c = await open(ds, []);
      try {
        assert.ok(c.el.querySelector('[data-germany-fetch]') && c.el.querySelectorAll('[data-germany-field]').length === 4); const said = await c.press('[data-germany-run]');
        assert.ok(/Oktober 2025/.test(said) && said.includes(D.require('data/rulesets').of('de-he-permit-hbo2025').read) && said.includes(t('germany.noplace')) && said.includes(t('germany.support')), said);
        assert.equal(c.el.querySelector('[data-germany-finding="distance"]').getAttribute('data-status'), 'unknown'); assert.ok(c.el.querySelectorAll('[data-germany-storey]').length === 2);
        assert.equal((await c.kept()).left, 1, 'without a plan the list says that something was not tried');
        const dates = D.require('data/rule-dates'); await dates.setDay(ds.id, '2024-05-01'); const run = await D.require('ui/kinds/germany-check-card').run(ds.id, {}); assert.ok(run.day === '2024-05-01' && run.findings.find((/** @type {any} */ f) => f.check === 'distance').assume.includes('edition.before')); await dates.setDay(ds.id, ''); assert.ok(c.el.querySelector('[data-germany-day] [data-rule-date]'), 'the day is asked for on the card');
      } finally { c.el.remove(); }
      // The same house twice in one model, two metres between them: each measured by itself, and against the other.
      const again = text.split('\n').filter((l) => /^#\d+=/.test(l) && Number((/^#(\d+)/.exec(l) || [])[1]) >= 14).join('\n').replace(/#(\d+)/g, (all, id) => (Number(id) >= 14 ? '#' + (Number(id) + 50000) : all)).replace(/'0House/g, "'1House").replace(/IFCLOCALPLACEMENT\(\$,/g, 'IFCLOCALPLACEMENT(#40003,');
      const pair = text.replace('ENDSEC;\nEND-ISO', `#40001=IFCCARTESIANPOINT((10.4,0.,0.));\n#40002=IFCAXIS2PLACEMENT3D(#40001,#2,#3);\n#40003=IFCLOCALPLACEMENT($,#40002);\n${again}\nENDSEC;\nEND-ISO`); const both = await io.run(new File([pair], 'zwei.ifc'), { format: 'model' }, null, 'Zwei'); made.push(both); c = await open(both, []);
      try { const said = await c.press('[data-germany-run]'); const line = c.el.querySelectorAll('[data-germany-apart]'); assert.ok(line.length === 1 && line[0].getAttribute('data-status') === 'fail' && said.includes(t('germany.houses', { n: 2 })) && c.el.querySelectorAll('[data-germany-facade]').length === 8 && c.el.querySelectorAll('[data-germany-house]').length === 2, said);
        assert.deepEqual(Array.from(new Set(Array.from(c.el.querySelectorAll('[data-germany-facade]'), (l) => Number(l.getAttribute('data-germany-facade'))))).sort((a, b) => a - b), [0, 90, 180, 270], 'a model without a place keeps its own bearings'); } finally { c.el.remove(); }
      // Placed at Musterstadt, in a plan for one storey, on a parcel that ends two metres east of the house.
      const ctx = (/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(text) || [])[1]; const placed = text.replace('ENDSEC;\nEND-ISO', `#90001=IFCPROJECTEDCRS('EPSG:25832',$,'ETRS89','DHHN2016','UTM','32N',$);\n#90002=IFCMAPCONVERSION(#${ctx},#90001,${E}.,${N}.,110.,1.,0.,1.);\nENDSEC;\nEND-ISO`); assert.ok(placed !== text, text.slice(-120));
      const x = (name, id, inner) => `<gml:featureMember><xplan:${name} gml:id="${id}">${inner}</xplan:${name}></gml:featureMember>`; const v2 = (name, value) => `<xplan:${name}>${value}</xplan:${name}>`;
      const plan = `<?xml version="1.0" encoding="UTF-8"?><xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/6/0" xmlns:gml="http://www.opengis.net/gml/3.2" gml:id="a">${x('BP_Plan', 'p', v2('name', 'Am Probeweg') + `<xplan:raeumlicherGeltungsbereich>${poly(-50, -50, 200, 200)}</xplan:raeumlicherGeltungsbereich>`)}${x('BP_BaugebietsTeilFlaeche', 'wa', v2('rechtscharakter', '1000') + `<xplan:position>${poly(-50, -50, 200, 200)}</xplan:position>` + v2('flaechenschluss', 'true') + v2('GRZ', '0.4') + v2('Z', '1') + v2('besondereArtDerBaulNutzung', '1200'))}</xplan:XPlanAuszug>`;
      const house = await io.run(new File([placed], 'haus2.ifc'), { format: 'model' }, null, 'Haus 2'); made.push(house); const bp = await io.run(new File([plan], 'plan.gml'), {}, null, null); made.push(bp); assert.equal(bp.kind, 'plan');
      const member = (inner) => `<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns="http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/2.0"><wfs:member>${inner}</wfs:member></wfs:FeatureCollection>`; const geometry = (...a) => `<geometrie>${poly(...a)}</geometrie>`;
      D.net.virtual('tests/alkis2', (/** @type {string} */ url) => Promise.resolve({ kind: 'text', data: /Nutzung/.test(url) ? member(`<Nutzung gml:id="N">${geometry(-20, -30, 80, 10)}<nutzart>Straßenverkehr</nutzart></Nutzung>`) : member(`<Flurstueck gml:id="F"><gemarkung>Musterstadt</gemarkung><flur>4</flur><flstnrzae>13</flstnrzae>${geometry(-20, -20, 29.5, 50)}<flaeche>1475</flaeche></Flurstueck>`) }));
      // The workspace's other house stands north of it, and the same house by another discipline is none beside it.
      const next = await io.run(new File([placed.replace(`${N}.,110.`, `${N + 14}.,110.`)], 'haus3.ifc'), { format: 'model' }, null, 'Haus 3'); made.push(next); c = await open(house, [house, next, Object.assign({}, house, { id: house.id + 'x', trashed: true })]);
      try { const told = await c.press('[data-germany-run]'); const lines = Array.from(c.el.querySelectorAll('[data-germany-beside]')); assert.deepEqual(lines.map((l) => l.getAttribute('data-germany-beside')), ['Haus 3'], told); assert.ok(told.includes(t('germany.check.between')), told); } finally { c.el.remove(); }
      consent.setAsker(async () => 'once'); parcels.setAddress('dataspatium-asset://tests/alkis2'); c = await open(house, [house, bp]);
      try {
        const said = await c.press('[data-germany-fetch]'); const use = c.el.querySelector('[data-germany-finding="use"]'); assert.ok(use && said.includes('Am Probeweg') && said.includes('Musterstadt, Flur 4, 13') && !c.el.querySelector('[data-germany-noplan]'), said);
        assert.equal(use.querySelector('[data-germany-line="storeys"]').getAttribute('data-status'), 'fail', said); assert.equal(use.querySelector('[data-germany-line="grz"]').getAttribute('data-status'), 'unknown');
        const sides = Array.from(c.el.querySelectorAll('[data-germany-facade]')).map((l) => [Number(l.getAttribute('data-germany-facade')), l.getAttribute('data-status')]); assert.equal(sides.length, 4); assert.deepEqual(sides.map((s) => s[1]).sort(), ['fail', 'ok', 'ok', 'ok'], said);
        assert.ok(Math.abs(sides.find((s) => s[1] === 'fail')[0] - 90) <= 1, 'the east side, from true north and not from the grid of SWEREF 99 TM, five degrees off here: ' + JSON.stringify(sides));
        assert.ok(!(await c.kept()).left, 'with a plan nothing is left out');
        // Hesse asks for no source; each of the others has its own on the card, kept with the answer, and in the answer of the command.
        assert.ok(!c.el.querySelector('[data-germany-credit]')); const cards = D.require('ui/kinds/germany-check-card');
        for (const state of ['NI', 'SN', 'BB', 'HH', 'RP', 'TH', 'ST', 'MV']) {
          await country.setState(state); const words = t('germany.parcels.credit', { credit: parcels.creditOf(state) }); const got = await D.require('data/commands').run('check.germany', { dataset: house.id, fetch: true }); assert.ok(got.ok && got.result.notes.includes(words), state + ': ' + JSON.stringify(got.result || got.error));
        }
        const last = await open(house, [house, bp]); const told = await last.press('[data-germany-fetch]'); await last.kept(); last.el.remove(); assert.ok(told.includes('GeoBasis-DE/M-V ' + new Date().getFullYear()), told); const again2 = D.require('ui/kinds/germany-check-card').card({ ui, shell: {}, store: { get: () => ({ datasets: [house, bp] }), set: () => {} } }, house); await again2.check.ready; assert.ok(again2.querySelector('[data-germany-credit]'), 'a kept answer has its source');
        assert.ok((await cards.run(house.id, { near: { why: 'none', labels: [], facades: [], credit: '© GeoBasis-DE/M-V 2025' } })).credit.includes('M-V 2025'), 'the year of the fetch, not of the reading'); await country.setState('HE');
        return said.slice(said.indexOf('Fastigheter'), said.indexOf('Fastigheter') + 700);
      } finally { c.el.remove(); }
    } finally { parcels.setAddress(''); consent.setAsker(null); for (const d of made) await D.require('data/datasets').remove(d.id, { permanent: true }).catch(() => {}); await country.set('DE'); await country.setState(was[1]); await country.set(was[0]); }
  }, 90000);
})();
