// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the floor area against the building right in Denmark, Finland, Åland, the Faroes and Greenland (P-147, P-1668, P-1715, data/floor-area-check, ui/kinds/floor-area-card):
 * the gross area without a rule of height, basements and attics as the laws count them, the free area of garages, the walls over 250 mm,
 * what is told and what is left to judge, and the card with a model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const mod = (name) => D.ensure(['draw', 'kontrollera'], () => D.require(name));
  const near = (assert, got, want, by, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= by, `${what}: ${got}, expected ${want} ± ${by}`);
  const box = (x, y, z, X, Y, Z) => ({ pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
  const outer = () => [box(-0.3, -0.3, 0, 10.3, 0, 2.5), box(-0.3, 5, 0, 10.3, 5.3, 2.5), box(-0.3, 0, 0, 0, 5, 2.5), box(10, 0, 0, 10.3, 5, 2.5)].map((b) => Object.assign(b, { external: true }));
  /** What analysis/area-measure gives of a storey. */
  const storey = (name, floor, more = {}) => Object.assign({ name, floor, top: floor + 2.5, elevation: floor, full: 100, tall: 100, thick: 0, voids: 0 }, more);
  const room = (name, on, use, area) => ({ name, longName: '', storey: on, use, measured: area, low: 0 });
  const model = (storeys, rooms = [], more = {}) => Object.assign({ storeys, rooms, withoutShape: 0, empty: [] }, more);

  test('floor area: the gross area to the outer walls\' outside without the 1.90 m rule, at 1.50 m, and past 250 mm of wall (P-147)', async (assert) => {
    const { dataspatiumAreaCore } = await mod('analysis/area-core');
    const run = (body, gross) => dataspatiumAreaCore({ cells: 200000, gross, storeys: [{ name: 'Plan', rooms: [Object.assign({ id: 1, warm: true, use: 'BOA', unit: '' }, body)], walls: outer(), stairs: [] }] }).storeys[0];
    const low = run(box(0, 0, 0, 10, 5, 1.8), true);
    assert.equal(low.bra, 0, 'nothing by the Swedish standard\'s height'); near(assert, low.full, 59.36, 0.7, 'all of it here'); near(assert, low.tall, 59.36, 0.7, 'over 1.50 m');
    near(assert, low.thick, 1.61, 0.7, 'the outer 0.05 m of a wall of 0.30 m'); near(assert, low.top, 1.8, 0.01, 'the ceiling');
    const slope = { pos: [0, 0, 0, 10, 0, 0, 10, 5, 0, 0, 5, 0, 10, 5, 3, 0, 5, 3], ix: [0, 2, 1, 0, 3, 2, 0, 1, 4, 0, 4, 5, 1, 2, 4, 0, 5, 3, 3, 5, 4, 3, 4, 2] };
    const attic = run(slope, true); near(assert, attic.full, 59.36, 0.7, 'the whole attic'); near(assert, attic.tall, 29.7, 1, 'the half from 1.50 m');
    assert.ok(!('full' in run(slope, false)), 'only when asked for');
    return 'ok';
  });

  test('floor area: Denmark\'s ratio, basement, attic and garage by BR18 §§ 170 and 455 (P-147)', async (assert) => {
    const { check, RATIOS } = await mod('data/floor-area-check');
    assert.deepEqual(RATIOS, { etage: 60, row: 40, semi: 40, detached: 30, summer: 15, other: 45 }, 'BR18 § 170 stk. 2');
    const two = model([storey('Stue', 0), storey('1. sal', 3)]);
    const say = (got, facts, ground) => { const r = check(got, 'DK', facts, ground); return [r.status, r.low, r.high]; };
    assert.deepEqual(say(two, { plot: 1000 }), ['ok', 200, 200]);
    assert.deepEqual(check(two, 'DK', { plot: 1000 }).ratio, { low: 20, high: 20 }, 'the ratio in per cent');
    assert.equal(say(two, { plot: 500 })[0], 'whole', '40 % for a detached house is weighed as a whole, not refused');
    assert.equal(say(two, { plot: 500, kind: 'etage' })[0], 'ok', '40 % for flats');
    assert.equal(say(two, { plot: 500, limit: 35 })[0], 'fail', 'over the local plan\'s own limit');
    assert.equal(say(two, {})[0], 'plot', 'no plot, no answer'); assert.equal(say(model([]), { plot: 500 })[0], 'none');
    assert.equal(say(two, { plot: 667 })[0], 'judge', 'within the measure\'s own margin nothing is said');
    // The basement by the ground: 1.25 m under its ceiling (at −0.3).
    const cellar = model([storey('Kælder', -2.8), storey('Stue', 0)], [room('Kælderrum', 'Kælder', '', 80)]);
    assert.deepEqual(say(cellar, { plot: 500 }, { min: -0.5, max: -0.2 }), ['ok', 100, 100], 'under the ground it does not count');
    assert.deepEqual(say(cellar, { plot: 500 }, { min: -2.6, max: -2 }), ['whole', 200, 200], 'free of the ground it does');
    assert.deepEqual(say(cellar, { plot: 500 }, { min: -2, max: -0.5 }), ['judge', 100, 200], 'on a slope a person says how much');
    assert.deepEqual(say(cellar, { plot: 500 }), ['judge', 100, 200], 'and without a ground');
    // The attic: at 1.50 m, and only when it can be used.
    const attic = model([storey('Stue', 0), storey('Tagetage', 3, { tall: 60 })], [room('Værelse', 'Tagetage', 'BOA', 55)]);
    assert.deepEqual(say(attic, { plot: 1000 }), ['ok', 160, 200]); assert.deepEqual(check(attic, 'DK', { plot: 1000 }).storeys[1].why, ['attic']);
    assert.deepEqual(say(Object.assign({}, attic, { rooms: [] }), { plot: 550 }), ['judge', 100, 200], 'an attic nobody has said is used');
    // The garage: 50 m² a dwelling may be left out, also in another building on the plot.
    const garage = model([storey('Stue', 0)], [room('Garage', 'Stue', 'BIA', 40)]);
    assert.deepEqual(say(garage, { plot: 300 }), ['judge', 60, 100]); assert.equal(check(garage, 'DK', { plot: 300 }).small, 40);
    assert.deepEqual(say(garage, { plot: 1000, others: 30 }), ['ok', 80, 130]);
    assert.equal(say(model([storey('Stue', 0)], [], { withoutShape: 1 }), { plot: 1000 })[0], 'judge', 'a room without a shape may count too');
    assert.deepEqual([say(model([storey('Stue', 0)], [], { empty: ['1. sal'] }), { plot: 1000 })[0], say(model([storey('Stue', 0), storey('1. sal', 3, { full: null })]), { plot: 1000 })[0]], ['judge', 'judge'], 'a storey that is not measured is no reason to say yes');
    return 'ok';
  });

  test('floor area: Finland\'s and Åland\'s by the plan, the main use, and the walls over 250 mm (P-147)', async (assert) => {
    const { check, QUOTES } = await mod('data/floor-area-check');
    const house = model([storey('Källare', -2.8), storey('Plan 1', 0, { thick: 4 })], [room('Bastu', 'Källare', 'BIA', 40), room('Allrum', 'Källare', 'BOA', 30)]);
    const say = (code, facts, ground, got = house) => { const r = check(got, code, facts, ground); return [r.status, r.low, r.high, r.limit]; };
    assert.deepEqual(say('FI', {}), ['limit', 130, 200, null], 'the Finnish act has no limit of its own');
    assert.deepEqual(say('FI', { limit: 210 }), ['ok', 130, 200, 210]);
    assert.deepEqual(say('FI', { limit: 150 }), ['judge', 130, 200, 150], 'the basement\'s other rooms');
    assert.deepEqual(say('FI', { limit: 120 }), ['fail', 130, 200, 120]);
    assert.equal(say('FI', { limit: 126 })[0], 'judge', 'the walls over 250 mm may exceed it');
    assert.equal(say('FI', { limit: 150 }, { min: -2.8, max: -2.2 })[1], 200, 'a storey mainly above ground counts whole');
    assert.deepEqual(say('AX', { plot: 1500 }), ['ok', 130, 200, 225], '15 % of the plot (PBF 20 §)');
    assert.equal(say('AX', { plot: 700 })[0], 'fail'); assert.equal(say('AX', {})[0], 'plot'); assert.equal(say('AX', { limit: 300 })[0], 'ok', 'the plan\'s own needs no plot');
    assert.deepEqual([say('AX', { plot: 1500 }, { min: -2, max: -1.6 })[1], say('AX', { plot: 1500 }, { min: -2, max: -1.4 })[1]], [200, 130], 'the floor above more than 1.5 m over the ground');
    assert.ok(Object.values(QUOTES).flat().every((q) => q.url.startsWith('https://') && Object.values(q.text).every((x) => x.length > 40)), 'the law\'s words with their address');
    return 'ok';
  });

  test('floor area: the Faroese ratio with its basement, and the heights, storeys and distances of BK17 kap. 2.2 (P-1668)', async (assert) => {
    const { check, rightOf, storeysOf } = await mod('data/floor-area-check'); const say = (got, facts, ground) => { const r = check(got, 'FO', facts, ground); return [r.status, r.low, r.high]; };
    const two = model([storey('1. hædd', 0), storey('2. hædd', 3)]);
    assert.deepEqual([say(two, { plot: 700 })[0], say(two, { plot: 600 })[0], say(two, { plot: 600, kind: 'row' })[0], say(two, { plot: 600, limit: 20 })[0], say(two, {})[0]], ['ok', 'whole', 'ok', 'fail', 'plot'], '30 % and 40 %, or the by-law\'s own');
    assert.deepEqual(say(model([storey('Kjallari', -2.5), storey('1. hædd', 0.5)]), { plot: 700 }, { min: 0.4, max: 0.4 }), ['ok', 200, 200], 'a basement under the ground counts whole');
    const house = (wall, gable, roof) => ({ ring: [], outline: [], base: 0, z0: null, roofTop: roof, top: roof, facades: [{ bearing: 0, edge: { min: wall, max: wall, mid: wall } }, { bearing: 90, edge: { min: wall, max: gable, mid: (wall + gable) / 2 } }] });
    const right = (b, kind, got = two) => rightOf(b, kind, storeysOf(got, 'FO', null), null); const states = (r) => r.measures.map((m) => m.status).join(' ');
    assert.equal(states(right(house(5.5, 5.5, 8.5), 'detached')), 'ok ok ok'); assert.equal(states(right(house(5.5, 8.5, 9.5), 'detached')), 'judge whole ok', 'a gable is for a person');
    assert.deepEqual([states(right(house(6.5, 6.5, 8), 'row')), states(right(house(2.8, 2.8, 5), 'summer')), right(house(2.8, 2.8, 5), 'row').facades.length], ['whole ok ok', 'ok ok whole', 0], 'a holiday home has one storey');
    assert.deepEqual(right(house(5.5, 8.4, 8.5), 'detached').facades.map((f) => f.needs), [2.5, 3.5], '2.4 times the distance, and never under 2.5 m');
    return 'ok';
  });

  test('floor area: Greenland\'s area by BR06 3.1, and the height and storeys that cannot be refused by 2.4 (P-1715)', async (assert) => {
    const { check, rightOf, storeysOf } = await mod('data/floor-area-check'); const say = (got, facts, ground) => { const r = check(got, 'GL', facts, ground); return [r.status, r.low, r.high]; };
    const two = model([storey('Stue', 0), storey('1. sal', 3)]); assert.deepEqual([say(two, {}), say(two, { limit: 210 }), say(two, { limit: 150 })[0]], [['limit', 200, 200], ['ok', 200, 200], 'fail'], 'no ratio in the act, only the plan\'s own');
    const cellar = model([storey('Kælder', -2.8), storey('Stue', 0)], [room('Garage', 'Kælder', '', 40)]);
    assert.deepEqual([say(cellar, { limit: 500 }, { min: -0.5, max: -0.2 }), say(cellar, { limit: 500 }, { min: -2.6, max: -2 }), say(cellar, { limit: 500 })], [['ok', 100, 100], ['ok', 160, 200], ['ok', 100, 200]], 'the basement by its ground, and a garage in it is not counted');
    const garage = model([storey('Stue', 0)], [room('Garage', 'Stue', 'BIA', 40)]); assert.deepEqual([say(garage, { limit: 300 }), say(garage, { limit: 300, kind: 'etage', homes: 3 })], [['ok', 85, 100], ['ok', 70, 100]], 'a quarter of the other area, or 10 m² a dwelling');
    const attic = model([storey('Stue', 0), storey('Tagetage', 3, { tall: 60 })], [room('Værelse', 'Tagetage', 'BOA', 55)]); assert.deepEqual(say(attic, { limit: 300 }), ['ok', 160, 200], 'at 1.5 m');
    const house = (wall, roof) => ({ ring: [], outline: [], base: 0, z0: null, roofTop: roof, top: roof, facades: [{ bearing: 0, edge: { min: wall, max: wall, mid: wall } }] }); const right = (b, got = two) => rightOf(b, 'other', storeysOf(got, 'GL', null), null, 'GL').measures.map((m) => [m.what, m.status].join(' '));
    assert.deepEqual([right(house(5.5, 7.2)), right(house(5.5, 8)), right(house(3, 5), model([storey('Stue', 0), storey('1. sal', 3), storey('2. sal', 6)]))], [['top ok', 'storeys ok'], ['top whole', 'storeys ok'], ['top ok', 'storeys whole']], 'over 7.5 m or two storeys the municipality judges');
    // Wholly under the ground: its storeys are no basements, and no height passes (G658).
    const got = check(two, 'DK', { plot: 1000 }, { min: 20, max: 21, buried: 12 }); assert.deepEqual([got.buried, got.low, got.high], [12, 200, 200]);
    const deep = rightOf(Object.assign(house(5.5, 7.2), { buried: 12 }), 'other', storeysOf(two, 'GL', null), null, 'GL'); assert.deepEqual([deep.ground, deep.measures[0].status, deep.measures[0].value], ['buried', 'judge', null]);
    // Its walls under it and the roof over: neither the basements nor the heights are told (P-2319).
    const low = check(two, 'DK', { plot: 1000 }, { min: 6, max: 6.2, buried: null, sunk: true }); assert.deepEqual([low.sunk, low.low, low.high], [true, 200, 200]);
    const half = rightOf(Object.assign(house(5.5, 7.2), { sunk: true }), 'other', storeysOf(two, 'GL', null), null, 'GL'); assert.deepEqual([half.ground, half.measures[0].status, half.measures[0].value], ['sunk', 'judge', null]);
    return 'ok';
  });

  test('floor area: the card measures a model on the press and answers by the package (P-147)', async (assert) => {
    const cards = await mod('ui/kinds/floor-area-card'); const { read } = D.require('data/floor-area-check');
    const datasets = D.require('data/datasets'); const root = document.createElement('div'); document.body.appendChild(root); let ds = null;
    try {
      ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus i Norden');
      const show = (code) => { root.replaceChildren(cards.card({ ui: D.require('ui/basic'), shell: { log() {} } }, ds, code)); return /** @type {HTMLElement} */ (root.firstElementChild); };
      const set = (el, name, value) => { const f = /** @type {any} */ (el.querySelector(`[data-floor-field="${name}"]`)); f.value = value; f.dispatchEvent(new Event('change', { bubbles: true })); };
      const press = async (el) => { const b = /** @type {HTMLElement} */ (el.querySelector('[data-floor-run] button') || el.querySelector('[data-floor-run]')); b.click(); await waitFor(() => el.querySelector('[data-floor-status], [data-floor-error]'), 60000, 'the answer'); const e = el.querySelector('[data-floor-error]'); if (e) throw new Error(e.textContent || ''); return el.querySelector('[data-floor-status]').getAttribute('data-floor-status'); };
      const dk = show('DK'); await wait(100); set(dk, 'plot', '400');
      assert.equal(await press(dk), 'ok', 'two storeys of 45.4 m² on 400 m²');
      assert.deepEqual([dk.querySelectorAll('[data-floor-storey]').length, dk.querySelectorAll('[data-floor-law] q[lang="da"]').length], [2, 3], 'the storeys and the Danish text');
      set(dk, 'plot', '200'); assert.equal(await press(dk), 'whole', 'over § 170');
      await waitFor(async () => (await read(ds.id, 'DK')).plot === 200, 3000, 'the plot kept');
      assert.equal((await read(ds.id, 'FI')).plot, null, 'each package its own');
      const fi = show('FI'); await wait(100); assert.ok(!fi.querySelector('[data-floor-field="plot"]'), 'no plot is needed in Finland');
      assert.equal(await press(fi), 'limit'); set(fi, 'limit', '80'); assert.equal(await press(fi), 'fail');
      const fo = show('FO'); await wait(100); set(fo, 'plot', '400'); assert.equal(await press(fo), 'ok');
      assert.deepEqual([fo.querySelectorAll('[data-floor-measure]').length, fo.querySelectorAll('[data-floor-law] q[lang="fo"]').length, fo.querySelectorAll('[data-floor-facade]').length > 0, /floorarea\./.test(fo.textContent || '')], [3, 4, true, false], 'the heights, the storeys and the distances, and the Faroese text');
      const gl = show('GL'); await wait(100); assert.ok(!gl.querySelector('[data-floor-field="plot"]')); assert.equal(await press(gl), 'limit'); set(gl, 'limit', '300'); assert.equal(await press(gl), 'ok');
      assert.deepEqual([gl.querySelectorAll('[data-floor-measure]').length, gl.querySelectorAll('[data-floor-facade]').length, gl.querySelectorAll('[data-floor-law] q[lang="da"]').length, /floorarea\./.test(gl.textContent || '')], [2, 0, 4, false], 'the height and the storeys, and the Danish text');
    } finally { root.remove(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
