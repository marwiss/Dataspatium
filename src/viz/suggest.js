// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Charts that fit a dataset, ready to be drawn: a line for a series, bars for what can be counted, a map for places, the
 * network of a graph. Visualisera shows them as real pictures, and document templates use the same charts for their tags.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/suggest', ['data/datasets', 'data/kinds', 'data/facets', 'viz/charts', 'viz/vega-builder', 'viz/leaflet', 'platform/tier', 'viz/theme'], (datasets, kinds, facets, charts, builder, leaflet, tier, theme) => {
    /** The map view with layers belongs to BIM och GIS (platform/tier); the Vega maps of the chart builder stay. */
    const maps = () => tier.shows('chart:map');
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const MAX_CATEGORIES = 30;
    const YEAR_NAME = /^(år|ar|aar|årtal|year|jahr|baujahr|vuosi)$/i;
    const isNumber = (c) => c.type === 'number' || c.type === 'integer';
    const t = (key, params) => D.t(key, params);

    function vegaChart(ds, name, type, columns, build) {
      const chart = charts.create('vega', ds, name);
      const state = builder.defaultState(type, columns);
      build(state);
      chart.vega.type = type;
      chart.vega.state = state;
      return chart;
    }
    /**
     * Whether a number has one value at most per value of the columns given: then nothing is summed, and the chart says so (P-2374).
     * @param {any} handle @param {any[]} by @param {any} value @returns {Promise<boolean>}
     */
    async function oneEach(handle, by, value) {
      const r = await handle.engine.exec(`select 1 from data where ${q(value.name)} is not null group by ${by.map((c) => q(c.name)).join(', ')} having count(*) > 1 limit 1`);
      return !(r[0] && r[0].values.length);
    }
    /** How many values a column has. @param {any} handle @param {string} name @returns {Promise<number>} */
    async function valuesOf(handle, name) { return Number((await handle.engine.exec(`select count(distinct ${q(name)}) from data`))[0].values[0][0]); }
    /** Bars per value of a column: the sum of a number when one is given (`each`: its only value), otherwise a count. */
    function bars(ds, name, columns, x, y, table, each = false) {
      const chart = vegaChart(ds, name, 'bar', columns, (state) => {
        state.x = builder.channel(x, each ? { sort: '-y' } : {});
        state.y = y ? builder.channel(y, { aggregate: each ? 'none' : 'sum' }) : { aggregate: 'count', type: 'quantitative' };
      });
      if (table) chart.vega.table = table;
      return chart;
    }
    const named = (columns, name) => columns.find((c) => c.name === name);
    /**
     * A dataset's own picture: a map, a network or a model. Document templates ask for these by name.
     * @param {any} ds @param {'map'|'graph'|'model'} kind @returns {Promise<any>}
     */
    async function ownChart(ds, kind) {
      const chart = charts.create(kind, ds, `${ds.name}: ${t('viz.kind.badge.' + kind)}`);
      if (kind === 'map') chart.map = leaflet.defaultMap(await datasets.columns(ds.id), ds);
      if (kind === 'graph') chart.graph = D.require('viz/graph-draw').defaultDef(ds);
      return chart;
    }
    /** The first text column that groups the rows, not one where every row has its own value. */
    async function categoryOf(handle, columns) {
      for (const c of columns.filter((x) => x.type === 'text')) {
        if (c.name === leaflet.geometryColumn(columns)) continue;
        const n = await valuesOf(handle, c.name);
        if (n >= 2 && n <= MAX_CATEGORIES) return c;
      }
      return null;
    }
    /** The numbers that say an amount: a column of years, which its name and its values both say, is nothing to add up or spread. */
    async function amountsOf(handle, columns) {
      const out = [];
      for (const c of columns.filter(isNumber)) {
        if (c.type === 'integer' && YEAR_NAME.test(c.name)) {
          const [low, high] = (await handle.engine.exec(`select min(${q(c.name)}), max(${q(c.name)}) from data`))[0].values[0].map(Number);
          if (low >= 1800 && high <= 2100) continue;
        }
        out.push(c);
      }
      return out;
    }
    /** What fits a table: follows what the data can be used as. */
    async function forTable(ds, handle, columns) {
      const out = [];
      const found = (await facets.detect(ds.id)).filter((f) => f.on);
      const series = found.find((f) => f.id === 'timeseries');
      const numbers = await amountsOf(handle, columns);
      if (series) {
        const period = named(columns, series.columns[0]);
        const value = numbers.find((c) => c.name !== period.name);
        if (value) {
          const chart = vegaChart(ds, `${ds.name}: ${value.name}`, 'timeseries', columns, (state) => { state.x = builder.channel(period); state.y = builder.channel(value, { aggregate: 'sum' }); });
          // More lines than there are colours tell nothing apart: one line, of them all.
          if (chart.vega.state.color && await valuesOf(handle, chart.vega.state.color.field) > theme.tokens().palette.length) chart.vega.state.color = null;
          const lines = chart.vega.state.color ? named(columns, chart.vega.state.color.field) : null;
          if (await oneEach(handle, lines ? [period, lines] : [period], value)) chart.vega.state.y.aggregate = 'none';
          out.push({ key: 'viz.suggest.series', params: { value: value.name }, chart });
        }
      }
      if (maps() && found.some((f) => f.id === 'spatial')) out.push({ key: 'viz.suggest.map', params: {}, chart: await ownChart(ds, 'map') });
      const category = await categoryOf(handle, columns);
      const value = numbers.find((c) => !series || c.name !== series.columns[0]);
      if (found.some((f) => f.id === 'bcf')) {
        // Issues from a CDE: the state of things first.
        for (const name of ['topic_status', 'topic_type', 'assigned_to']) { const c = named(columns, name); if (c) out.push({ key: 'viz.suggest.bcf.' + name, params: {}, chart: bars(ds, `${ds.name}: ${t('viz.suggest.bcf.' + name)}`, columns, c, null) }); }
      }
      const each = !!(category && value) && await oneEach(handle, [category], value);
      if (category) out.push({ key: each ? 'viz.suggest.each' : value ? 'viz.suggest.sum' : 'viz.suggest.count', params: { value: value ? value.name : '', by: category.name }, chart: bars(ds, `${ds.name}: ${category.name}`, columns, category, value, undefined, each) });
      if (numbers.length >= 2 && !series) out.push({ key: 'viz.suggest.scatter', params: { x: numbers[0].name, y: numbers[1].name }, chart: vegaChart(ds, `${ds.name}: ${numbers[0].name}, ${numbers[1].name}`, 'point', columns, (state) => { state.x = builder.channel(numbers[0]); state.y = builder.channel(numbers[1]); }) });
      if (value && !series) out.push({ key: 'viz.suggest.histogram', params: { value: value.name }, chart: vegaChart(ds, `${ds.name}: ${value.name}`, 'histogram', columns, (state) => { state.x = builder.channel(value, { bin: true }); }) });
      return out;
    }
    /**
     * Whether bars have anything to show: a table always stands there in a model or a graph, also when nothing is written in it (X1).
     * @param {any} handle @param {{by?: string, value?: string, table?: string}} of without a value the rows are counted @returns {Promise<boolean>}
     */
    async function drawable(handle, { by, value, table = 'data' }) {
      const r = await handle.engine.exec(`select 1 from ${q(table)}${value ? ` where ${q(by)} is not null and ${q(value)} <> 0` : ''} limit 1`);
      return !!(r[0] && r[0].values.length);
    }
    /** What fits the kinds that are more than a table. */
    async function forKind(ds, handle, columns) {
      const col = (name) => named(columns, name);
      const out = [];
      switch (kinds.of(ds)) {
        case kinds.PROFILES.document:
          if (await drawable(handle, { by: 'dokument', value: 'tecken' })) out.push({ key: 'viz.suggest.documents', params: {}, chart: bars(ds, `${ds.name}: ${t('document.characters')}`, columns, col('dokument'), col('tecken')) });
          break;
        case kinds.PROFILES.images:
          if (maps() && await facets.has(ds.id, 'spatial')) out.push({ key: 'viz.suggest.map', params: {}, chart: await ownChart(ds, 'map') });
          if (await drawable(handle, {})) out.push({ key: 'viz.suggest.cameras', params: {}, chart: bars(ds, `${ds.name}: ${t('gallery.camera')}`, columns, col('kamera'), null) });
          break;
        case kinds.PROFILES.plan:
          if (maps()) out.push({ key: 'viz.suggest.map', params: {}, chart: await ownChart(ds, 'map') });
          break;
        // A raster's own map: its pictures with the outlines of its files (viz/leaflet.defaultMap).
        case kinds.PROFILES.raster:
          if (maps()) out.push({ key: 'viz.suggest.map', params: {}, chart: await ownChart(ds, 'map') });
          break;
        case kinds.PROFILES.graph:
        case kinds.PROFILES.ifcx: {
          out.push({ key: 'viz.suggest.graph', params: {}, chart: await ownChart(ds, 'graph') });
          const edges = await D.require('viz/data').columnsOf(ds.id, '_edges');
          if (await drawable(handle, { table: '_edges' })) out.push({ key: 'viz.suggest.edges', params: {}, chart: bars(ds, `${ds.name}: ${t('viz.table._edges')}`, edges, named(edges, 'typ'), null, '_edges') });
          break;
        }
        case kinds.PROFILES.model:
          if (kinds.isDxf(ds)) {
            if (await drawable(handle, {})) out.push({ key: 'viz.suggest.layers', params: {}, chart: bars(ds, `${ds.name}: ${t('model.col.lager')}`, columns, col('lager'), null) });
            break;
          }
          if (kinds.shown(ds)) out.push({ key: 'viz.suggest.model', params: {}, chart: await ownChart(ds, 'model') });
          if (await drawable(handle, {})) out.push({ key: 'viz.suggest.types', params: {}, chart: bars(ds, `${ds.name}: ${t('model.col.typ')}`, columns, col('typ'), null) });
          {
            const amounts = await D.require('viz/data').columnsOf(ds.id, '_quantities');
            if (named(amounts, 'varde') && await drawable(handle, { by: 'namn', value: 'varde', table: '_quantities' })) out.push({ key: 'viz.suggest.quantities', params: {}, chart: bars(ds, `${ds.name}: ${t('viz.table._quantities')}`, amounts, named(amounts, 'namn'), named(amounts, 'varde'), '_quantities') });
          }
          break;
        default: break;
      }
      return out;
    }
    /**
     * Charts that fit the dataset, the most telling first.
     * @param {any} ds @returns {Promise<Array<{key: string, params: any, chart: any}>>}
     */
    async function forDataset(ds) {
      const handle = await datasets.ensureOpen(ds.id);
      const columns = await datasets.columns(ds.id);
      return kinds.isCollection(ds) ? forKind(ds, handle, columns) : forTable(ds, handle, columns);
    }
    /**
     * The picture of a suggestion as SVG text, or null for what takes too long to draw just to choose it.
     * @param {any} chart @returns {Promise<string|null>}
     */
    async function preview(chart) {
      if (chart.kind === 'model') return null;
      const blob = await D.require('viz/render').toBlob(chart, 'svg', { width: 320, height: 200, look: 'screen' });
      return blob.text();
    }

    /**
     * The board Ärendeläge for a table of issues: status, type, who has them, priority and the month they came, as saved
     * charts in a dashboard with shared filters on status, type and assignee.
     * @param {any} ds the issue table @returns {Promise<any>} the saved dashboard
     */
    async function issueBoard(ds) {
      const columns = await datasets.columns(ds.id);
      const made = [];
      for (const name of ['topic_status', 'topic_type', 'assigned_to', 'priority']) {
        const c = named(columns, name);
        if (c) made.push(bars(ds, `${ds.name}: ${t('viz.suggest.bcf.' + name)}`, columns, c));
      }
      const created = named(columns, 'creation_date');
      if (created) {
        made.push(vegaChart(ds, `${ds.name}: ${t('viz.suggest.bcf.months')}`, 'bar', columns, (state) => {
          state.x = Object.assign(builder.channel(created), { type: 'temporal', timeUnit: 'yearmonth' });
          state.y = { field: null, type: 'quantitative', aggregate: 'count', bin: false, timeUnit: '', sort: '', title: '', format: '' };
        }));
      }
      const dashboards = D.require('viz/dashboards');
      const dash = dashboards.create(t('viz.board.issues.name', { name: ds.name }));
      dash.description = t('viz.board.issues.description');
      for (const chart of made) { const saved = await charts.save(chart); dash.items.push({ chartId: saved.id, span: 1 }); }
      dash.filters = ['topic_status', 'topic_type', 'assigned_to'].filter((n) => named(columns, n)).map((column) => ({ column }));
      return dashboards.save(dash);
    }

    return { forDataset, ownChart, preview, issueBoard };
  });
})();
