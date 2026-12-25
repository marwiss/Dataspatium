// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the energy performance number and the specific electric power by BFS 2026:9 (P-387, analysis/energy-number): the limits'
 * tables, the weights, a building of two categories, what is missing and never judged, and the view in Analysera's Energi.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const mod = (name) => D.ensure(['draw'], () => D.require(name));
  const r2 = (v) => Math.round(v * 100) / 100;

  test('energy number: the limits and weights of BFS 2026:9 (P-387)', async (assert) => {
    const e = await mod('analysis/energy-number');
    assert.deepEqual([e.limitOf(1, 'house', 89, 1.2), e.limitOf(1, 'house', 90, 1), e.limitOf(1, 'house', 130, 1), e.limitOf(2, 'multi', 1000, 0.8), e.limitOf(3, 'office', 500, 1)].map(r2), [116, 95, 90, 62.2, 93], 'Etal\'s limits');
    assert.deepEqual([e.powerLimitOf('house', 100, 1), e.powerLimitOf('house', 130, 1), e.powerLimitOf('multi', 90, 1.5)].map(r2), [34.4, 29, 28], 'Pel\'s limits: a small house has 130/Atemp');
    const house = { parts: [{ category: 'house', area: 150 }], table: 1, fgeo: 1, energy: { el: '6 000', heat: '' }, power: '3,9', typical: true };
    const got = e.evaluate(house);
    assert.deepEqual([r2(got.etal), got.limit, got.verdict, r2(got.pel), got.powerLimit, got.powerVerdict], [72, 90, 'within', 26, 29, 'within'], '6000 · 1.8 / 150 and 3.9 kW / 150');
    assert.deepEqual(got.blank, ['heat', 'cool', 'bio', 'fossil'], 'the carriers not told');
    assert.equal(e.evaluate(Object.assign({}, house, { energy: { el: 9000 } })).verdict, 'over', '108 over 90');
    assert.equal(e.evaluate(Object.assign({}, house, { energy: { el: 100, fossil: 10 } })).verdict, 'fossil', 'no fossil fuel on site in a new building');
    assert.equal(e.evaluate(Object.assign({}, house, { parts: [{ category: 'house', area: 49 }] })).verdict, 'exempt', 'under 50 m²');
    const mixed = e.evaluate({ parts: [{ category: 'multi', area: 900 }, { category: 'other', area: 100 }], table: 1, fgeo: 1, energy: { heat: 60000 }, power: null, typical: true });
    assert.deepEqual([r2(mixed.etal), r2(mixed.limit), mixed.powerVerdict], [42, 71.9, 'missing'], 'the limit weighted by Atemp: 0.9 · 75 + 0.1 · 44');
    return 'ok';
  });

  test('energy number: solar technology for large premises from the day of BFS 2026:13 (P-368)', async (assert) => {
    const e = await mod('analysis/energy-number'); const parts = (...list) => list.map(([category, area]) => ({ category, area }));
    const at = (day, list, table = 1) => { const got = e.solarOf({ parts: parts(...list), table }, day); return got ? got.state + ' ' + got.area : ''; };
    const big = [['office', 1600]];
    assert.deepEqual([at('2026-12-31', big), at('2027-01-01', big), at('2027-09-30', big), at('2027-10-01', big)], ['', 'may 1600', 'may 1600', 'must 1600'], 'nothing in December, a choice to October');
    assert.deepEqual([at('2027-10-01', [['office', 1500]]), at('2027-10-01', [['office', 1500.5]]), at('2027-10-01', [['multi', 9000], ['retail', 900]]), at('2027-10-01', [['retail', 900], ['office', 700]])], ['', 'must 1500.5', '', 'must 1600'], 'over 1 500 m² of premises; dwellings are none');
    assert.deepEqual([at('2027-10-01', big, 2), at('2027-10-01', big, 3)], ['must 1600', ''], 'new buildings only');
    return 'ok';
  });

  test('energy number: nothing is judged while an input is missing (P-387)', async (assert) => {
    const e = await mod('analysis/energy-number');
    const base = { parts: [{ category: 'house', area: 150 }], table: 1, fgeo: 1, energy: { el: 100 }, power: 1, typical: true };
    assert.deepEqual(e.evaluate(Object.assign({}, base, { fgeo: null })).missing, ['fgeo']);
    assert.deepEqual(e.evaluate(Object.assign({}, base, { typical: false })).missing, ['typical']);
    assert.deepEqual(e.evaluate(Object.assign({}, base, { parts: [], energy: {} })).missing, ['atemp', 'energy']);
    for (const lack of [{ fgeo: null }, { typical: false }, { energy: {} }, { parts: [] }]) assert.equal(e.evaluate(Object.assign({}, base, lack)).verdict, 'missing');
    assert.deepEqual([e.num('1 234,5'), e.num(''), e.num('-1'), e.num('x')], [1234.5, null, null, null], 'the numbers as written');
    return 'ok';
  });

  test('energy number: the municipalities\' Fgeo, the design temperatures, and the view in Analysera (P-387)', async (assert) => {
    const e = await mod('analysis/energy-number');
    const tables = await e.tables();
    assert.deepEqual([Object.keys(tables.fgeo).length, tables.fgeo.Stockholm, tables.fgeo['Gällivare'], tables.fgeo['Övertorneå']], [290, 1, 1.8, 1.6], 'every municipality');
    assert.deepEqual([tables.dvut.length, tables.dvut.find((r) => r[0] === 'Abisko')[3]], [310, -24.7], 'every place, from one day');
    const datasets = D.require('data/datasets');
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2, spaces: true });
    let ds = null; const root = document.createElement('div');
    try {
      ds = await D.require('io/import').run(new File([text], 'etal.ifc'), { format: 'model' }, null, 'Etalhuset');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
      document.body.appendChild(root);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy' } });
      shell.activate('analysera');
      const pick = /** @type {any} */ (await waitFor(() => root.querySelector('[data-energy-by]'), 30000, 'Visa'));
      pick.value = 'number'; pick.dispatchEvent(new Event('change'));
      const put = async (name, value) => { const el = /** @type {any} */ (await waitFor(() => root.querySelector(`[data-energy-${name}]`), 30000, name)); el.value = value; (el.control || el).dispatchEvent(new Event('change', { bubbles: true })); };
      await put('atemp', '150'); await put('municipality', 'Stockholm'); await put('carrier-el', '6000');
      await waitFor(() => root.textContent.includes(t('energy.n.missing.typical')), 30000, 'not judged before the use is said to be typical');
      const typical = /** @type {any} */ (root.querySelector('[data-energy-typical]')); typical.checked = true; typical.dispatchEvent(new Event('change'));
      await waitFor(() => root.textContent.includes(t('energy.n.verdict.within', { etal: D.require('ui/i18n').formatNumber(72), limit: D.require('ui/i18n').formatNumber(90) })), 30000, 'Etal 72 within 90');
      assert.equal((await e.kept(ds.id)).municipality, 'Stockholm', 'kept for the model');
    } finally { root.remove(); if (ds) { await e.keep(ds.id, undefined).catch(() => {}); await datasets.remove(ds.id).catch(() => {}); } }
    return 'ok';
  }, 180000);
})();
