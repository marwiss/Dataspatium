// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The mass diagram under the masses of Vägkropp in Rita (ui/bearbeta/line-tools, P-1944): the curve with its line of balance, the
 * balance points and what is over or lacking, with the factor the person gave, and a button that keeps it as a dataset with a chart
 * in Visualisera. The reckoning is data/mass-haul's; the model is not changed and the diagram is not written to it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/mass-haul-view', ['ui/base', 'data/mass-haul', 'data/alignment'], (base, haul, alignment) => {
    const { h, t, i18n } = base; const NS = 'http://www.w3.org/2000/svg'; const [WIDTH, HEIGHT, PAD] = [640, 200, 10]; const LISTED = 12;
    const m3 = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: Math.abs(v) < 100 ? 1 : 0 });
    const station = (/** @type {number} */ v) => alignment.stationText(v, (/** @type {number} */ x) => i18n.formatNumber(x, { maximumFractionDigits: 0, useGrouping: false }));
    const factor = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 3 });

    /** The curve as a picture. @param {any} curve data/mass-haul's @returns {SVGElement} */
    function picture(curve) {
      const svg = document.createElementNS(NS, 'svg'); const make = (/** @type {string} */ tag, /** @type {Record<string, any>} */ at) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) el.setAttribute(k, String(v)); svg.append(el); };
      for (const [k, v] of Object.entries({ viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'dm-sketch', role: 'img', 'aria-label': `${t('road.haul.title')}. ${wordsOf(curve)}`, 'data-mass-haul': '' })) svg.setAttribute(k, v);
      const long = Math.max(curve.points[curve.points.length - 1].distance, 1e-6); const high = Math.max(curve.most - curve.least, 1e-6);
      const x = (/** @type {number} */ d) => (PAD + d / long * (WIDTH - 2 * PAD)).toFixed(1); const y = (/** @type {number} */ v) => (PAD + (curve.most - v) / high * (HEIGHT - 2 * PAD)).toFixed(1);
      make('line', { x1: PAD, x2: WIDTH - PAD, y1: y(0), y2: y(0), class: 'dm-sketch-axis' }); make('polyline', { points: curve.points.map((/** @type {any} */ p) => `${x(p.distance)},${y(p.mass)}`).join(' '), class: 'dm-sketch-line' });
      for (const b of curve.balance) make('circle', { cx: x(b.distance), cy: y(0), r: 4, class: 'dm-sketch-node' });
      return svg;
    }
    /** The diagram in a sentence or three. @param {any} curve */
    const wordsOf = (curve) => [curve.balance.length ? t('road.haul.balance', { n: curve.balance.length, list: curve.balance.slice(0, LISTED).map((/** @type {any} */ b) => station(b.station)).join(', ') + (curve.balance.length > LISTED ? ' …' : '') }) : t('road.haul.nobalance'),
      curve.rest > 0 ? t('road.haul.over', { v: m3(curve.rest) }) : curve.rest < 0 ? t('road.haul.lacking', { v: m3(-curve.rest) }) : t('road.haul.even'), t('road.haul.with', { v: factor(curve.factor) })].join(' ');
    /** The curve as a table, and what a chart of it needs. @param {any} curve @param {string} line the line's name */
    const chartOf = (curve, line) => ({ name: t('road.haul.name', { line }), description: wordsOf(curve), x: 'langd_m', y: 'massa_m3', xTitle: t('road.haul.axis.x'), yTitle: t('road.haul.axis.y', { v: factor(curve.factor) }), zero: t('road.haul.zero'),
      columns: [{ name: 'langd_m', type: 'number' }, { name: 'langdmatning', type: 'text' }, { name: 'massa_m3', type: 'number' }], rows: curve.points.map((/** @type {any} */ p) => [Math.round(p.distance * 1000) / 1000, station(p.station), Math.round(p.mass * 1000) / 1000]) });

    /** Keeps the curve: a dataset, and a line chart over it with the line of balance. @param {any} c chartOf's @param {string} modelId @returns {Promise<{dataset: any, chart: any}>} */
    async function keep(c, modelId) {
      const datasets = D.require('data/datasets'); const dataset = await datasets.create({ name: c.name, description: c.description, columns: c.columns, rows: c.rows, source: { kind: 'derived', beside: true, masses: { datasetId: modelId } } });
      return D.ensure(['draw'], async () => {
        const charts = D.require('viz/charts'); const builder = D.require('viz/vega-builder'); const cols = await datasets.columns(dataset.id); const col = (/** @type {string} */ name) => cols.find((/** @type {any} */ x) => x.name === name);
        const chart = charts.create('vega', dataset, c.name); const state = builder.defaultState('line', cols);
        chart.vega.state = Object.assign(state, { x: builder.channel(col(c.x), { title: c.xTitle }), y: builder.channel(col(c.y), { aggregate: 'none', title: c.yTitle }), color: null, points: false, refValue: 0, refLabel: c.zero }); chart.vega.type = 'line';
        return { dataset, chart: await charts.save(chart) };
      });
    }

    /**
     * What stands under the masses. @param {{got: any, factor: any, line: {name: string, line: any}, save?: (chart: any) => Promise<void>, attr: (name: string) => Record<string, string>}} o got: data/road-masses'
     * @returns {HTMLElement[]}
     */
    function fields(o) {
      if (!o.got || !(o.got.known > 0)) return [];
      if (!haul.fits(o.factor)) return [h('p', { class: 'dm-error dm-small', role: 'alert', ...o.attr('sweep.haul.error'), text: t('road.haul.err.factor', { a: factor(haul.FACTORS.least), b: factor(haul.FACTORS.most) }) })];
      const curve = haul.curveOf(o.got, o.factor, o.line.line.station); const save = o.save;
      return [h('div', { class: 'dm-stack-xs', ...o.attr('sweep.haul') }, h('strong', { class: 'dm-small', text: t('road.haul.title') }), picture(curve), h('p', { class: 'dm-help dm-xs', text: wordsOf(curve) }),
        save ? D.require('ui/basic').button({ label: t('road.haul.save'), icon: 'chart-line', size: 'sm', title: t('road.haul.save.tip'), ...o.attr('sweep.haul.save'), onClick: () => { void save(chartOf(curve, o.line.name)); } }) : null)];
    }
    return { fields, picture, wordsOf, chartOf, keep };
  });
})();
