// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The mass diagram (data/mass-haul, ui/bearbeta/mass-haul-view, P-1944): as much cut as fill ends at zero, the balance points lie
 * where the curve comes back to it, the factor is the person's and told, and the curve becomes a dataset with a chart.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => D.ensure(['bearbeta'], () => ({ haul: D.require('data/mass-haul'), masses: D.require('data/road-masses') }));
  /** Sections every 10 m with the areas given. @param {Array<[number, number]>} areas cut and fill, m² */
  const roadOf = (areas) => { let cutSum = 0; let fillSum = 0; const sections = areas.map(([cut, fill], i) => { if (i) { cutSum += (areas[i - 1][0] + cut) / 2 * 10; fillSum += (areas[i - 1][1] + fill) / 2 * 10; } return { distance: i * 10, station: 1000 + i * 10, cut, fill, cutSum, fillSum }; }); return { length: (areas.length - 1) * 10, known: (areas.length - 1) * 10, cut: cutSum, fill: fillSum, sections }; };
  const EVEN = /** @type {Array<[number, number]>} */ ([[4, 0], [4, 0], [4, 0], [0, 4], [0, 4], [0, 4]]);

  test('mass haul: as much cut as fill ends at zero, and the balance points lie at their stations (P-1944)', async (assert) => {
    const { haul } = await load(); const at = (/** @type {any} */ c) => c.balance.map((/** @type {any} */ b) => [Math.round(b.distance * 1000) / 1000, Math.round(b.station * 1000) / 1000]);
    const even = haul.curveOf(roadOf(EVEN), 1); assert.deepEqual([even.rest, even.most, even.least, at(even)], [0, 80, 0, [[50, 1050]]]);
    const back = haul.curveOf(roadOf(EVEN.concat(EVEN.map(([a, b]) => /** @type {[number, number]} */ ([b, a])), [[4, 0]])), 1); assert.deepEqual([back.rest, at(back)], [0, [[50, 1050], [120, 1120]]], JSON.stringify(back.points));
    // With 0.8 m³ of fill from each m³ there is not enough: the curve passes zero between two sections, and fill is lacking.
    const less = haul.curveOf(roadOf(EVEN), 0.8); assert.deepEqual([Math.round(less.rest * 1000) / 1000, at(less)], [-20, [[45, 1045]]]); const more = haul.curveOf(roadOf(EVEN), 1.2); assert.deepEqual([Math.round(more.rest * 1000) / 1000, more.balance.length], [20, 0]);
    assert.deepEqual(at(haul.curveOf(roadOf(EVEN), 0.8, (/** @type {number} */ d) => 500 + d)), [[45, 545]], 'the line’s own stations');
    assert.deepEqual([0, 0.1, 0.2, 1, 3, 3.1, NaN, null].map(haul.fits), [false, false, true, true, true, false, false, false]); return 'ok';
  });

  test('mass haul: the diagram tells its balance points and its factor, refuses a factor that cannot be meant, and is kept as a chart (P-1944)', async (assert) => {
    await load(); const view = D.require('ui/bearbeta/mass-haul-view'); const { t, i18n } = D.require('ui/base'); const datasets = D.require('data/datasets'); const charts = D.require('viz/charts'); const got = roadOf(EVEN); let kept = /** @type {any} */ (null);
    const line = { name: 'Infart', line: { station: (/** @type {number} */ d) => 1000 + d } }; const of = (/** @type {any} */ factor, more = {}) => view.fields({ got, factor, line, attr: (/** @type {string} */ name) => ({ 'data-model-tools-build': name }), save: async (/** @type {any} */ c) => { kept = c; }, ...more });
    const box = of(0.8)[0]; const text = box.textContent || ''; assert.ok(box.querySelector('[data-mass-haul] polyline') && box.querySelectorAll('circle').length === 1, 'the curve and its balance point'); assert.ok(text.includes(t('road.haul.lacking', { v: '20' })) && text.includes('1/045') && text.includes(t('road.haul.with', { v: i18n.formatNumber(0.8) })), text);
    assert.ok(!/road\.haul\.|undefined|NaN/.test(text), text); assert.deepEqual([of(5).length, of(5)[0].getAttribute('role'), of(1, { got: Object.assign({}, got, { known: 0 }) }).length], [1, 'alert', 0]);
    const button = box.querySelector('[data-model-tools-build="sweep.haul.save"]'); /** @type {any} */ (button.querySelector('button') || button).click(); assert.ok(kept && kept.yTitle.includes(i18n.formatNumber(0.8)), 'the factor stands on the axis');
    const made = await view.keep(kept, 'none'); try { const chart = await charts.get(made.chart.id); assert.deepEqual([made.dataset.rowCount, chart.kind, chart.vega.type, chart.vega.state.refValue, chart.vega.state.y.title], [6, 'vega', 'line', 0, kept.yTitle]); } finally { await charts.remove(made.chart.id).catch(() => {}); await datasets.remove(made.dataset.id).catch(() => {}); }
    return 'ok';
  });
})();
