// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Visualisera: theme from tokens, the Vega-Lite builder, chart data with SQL aggregation,
 * headless Vega rendering, D3 templates, export helpers (SVG, PNG, PDF), saved charts and viz files,
 * batch generation to ZIP, workspace backup with charts, and the Visualisera UI.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const theme = D.require('viz/theme');
  const builder = D.require('viz/vega-builder');
  const vizData = D.require('viz/data');
  const vegaRender = D.require('viz/vega-render');
  const d3t = D.require('viz/d3-templates');
  const vizExport = D.require('viz/export');
  const charts = D.require('viz/charts');
  const render = D.require('viz/render');
  const batch = D.require('viz/batch');
  const zip = D.require('platform/storage/zip');
  const t = D.require('ui/i18n').t;
  const created = []; const chartIds = [];
  let id = null; let columns = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const CSV = 'kommun;lan;ar;befolkning;kon\nStockholm;Stockholms län;2023;984748;T\nGöteborg;Västra Götalands län;2023;596841;T\nMalmö;Skåne län;2023;362133;T\nStockholm;Stockholms län;2024;995574;T\nGöteborg;Västra Götalands län;2024;608993;T\nMalmö;Skåne län;2024;365644;T\n';
  /** Run with the developer override off (the test page turns it on so that no dialog blocks the suite). */
  async function withoutOverride(fn) {
    const saved = localStorage.getItem('dataspatium.consent');
    localStorage.removeItem('dataspatium.consent');
    try { return await fn(); } finally { if (saved !== null) localStorage.setItem('dataspatium.consent', saved); }
  }
  /** A plotly figure that fetches from every place plotly.js can: a geo map, a map, images, GeoJSON by address and a button. */
  const remoteFigure = () => ({
    data: [
      { type: 'scattergeo', lon: [18.07], lat: [59.33] },
      { type: 'choropleth', locations: ['SWE'], z: [1] },
      { type: 'scattermap', lon: [18.07], lat: [59.33] },
      { type: 'choroplethmap', geojson: 'https://geo.example.invalid/regions.geojson', locations: ['a'], z: [1] },
      { type: 'bar', x: ['a'], y: [1] },
    ],
    layout: {
      images: [{ source: 'data:image/png;base64,iVBORw0KGgo=' }, { source: 'https://img.example.invalid/p.png?d=1' }, { source: 'logo.png' }],
      updatemenus: [{ buttons: [{ method: 'relayout', args: [{ images: [{ source: 'https://img.example.invalid/q.png' }] }] }, { method: 'restyle', args: [{ visible: true }] }] }],
      template: { layout: { images: [{ source: 'https://template.example.invalid/t.png' }] } },
    },
  });

  test('viz: theme config, locale and colour helpers come from the design tokens', (assert) => {
    const cfg = theme.vegaConfig();
    assert.equal(cfg.range.category.length, 8);
    assert.ok(/^#[0-9a-f]{6}$/i.test(cfg.range.category[0]), 'palette colour ' + cfg.range.category[0]);
    assert.ok(String(cfg.font).includes('Inter'));
    assert.equal(cfg.range.heatmap.scheme, 'dataspatium-seq');
    assert.equal(theme.interpolateHex('#000000', '#ffffff', 0.5), '#808080');
    assert.equal(theme.diverging('#ff0000', '#ffffff', '#0000ff')(0), '#ff0000');
    const style = theme.d3Style();
    assert.ok(style.palette.length === 8 && style.text && style.background);
    const locale = D.require('viz/locale');
    assert.equal(locale.numberLocale.decimal, ','); assert.equal(locale.timeLocale.months[0], 'januari');
  });

  test('viz: test dataset', async () => {
    const meta = await importer.run(new File([CSV], 'viz.csv'), {}, [
      { name: 'kommun', type: 'text', include: true }, { name: 'lan', type: 'text', include: true }, { name: 'ar', type: 'integer', include: true },
      { name: 'befolkning', type: 'integer', include: true }, { name: 'kon', type: 'text', include: true }], 'Viztest');
    id = meta.id; created.push(id);
    columns = await datasets.columns(id);
    return columns.map((c) => c.name + ':' + c.type).join(',');
  });

  test('viz: only the columns that hold geometries are offered as geometry columns (L37)', async (assert) => {
    const ds = await importer.run(new File(['namn;form;geojson;tom\na;POINT (1 2);{"type":"Point","coordinates":[1,2]};\nb;POINT (3 4);{"type":"Point","coordinates":[3,4]};\n'], 'former.csv'), {}, null, 'Former');
    try { assert.deepEqual((await vizData.geometryColumns(ds.id)).map((c) => c.name), ['form', 'geojson']); } finally { await datasets.remove(ds.id); }
  });

  test('viz: builder defaults, specs, type switching and data requests', (assert) => {
    const st = builder.defaultState('bar', columns);
    assert.equal(st.x.field, 'kommun'); assert.equal(st.y.field, 'befolkning', 'year column is not the default measure'); assert.equal(st.y.aggregate, 'sum');
    const spec = builder.toSpec(st, columns, { values: [] });
    assert.equal(spec.mark.type, 'bar'); assert.equal(spec.encoding.x.field, 'kommun'); assert.equal(spec.encoding.y.aggregate, 'sum'); assert.equal(spec.encoding.x.sort, '-y');
    const line = builder.defaultState('line', columns);
    assert.equal(line.x.field, 'ar'); assert.equal(line.x.type, 'ordinal', 'year on a line chart is ordinal');
    const hist = builder.defaultState('histogram', columns);
    assert.ok(hist.x.bin && hist.y.aggregate === 'count' && !hist.y.field);
    const hspec = builder.toSpec(hist, columns, { values: [] });
    assert.ok(hspec.encoding.x.bin && hspec.encoding.y.aggregate === 'count' && !hspec.encoding.y.field, JSON.stringify(hspec.encoding));
    const pie = builder.toSpec(builder.defaultState('pie', columns), columns, { values: [] });
    assert.equal(pie.mark.type, 'arc'); assert.ok(pie.encoding.theta && pie.encoding.color);
    const heat = builder.defaultState('heatmap', columns);
    assert.ok(heat.color && heat.color.field === 'befolkning');
    const raw = builder.dataRequest(st, columns, 6);
    assert.ok(!raw.aggregates && raw.fields.includes('befolkning') && raw.fields.includes('kommun'));
    const big = builder.dataRequest(st, columns, 1000000);
    assert.deepEqual(big.groupBy, ['kommun']); assert.equal(big.aggregates[0].as, 'sum_befolkning'); assert.equal(big.aliases.y, 'sum_befolkning');
    const aggSpec = builder.toSpec(st, columns, { values: [], aliases: big.aliases });
    assert.equal(aggSpec.encoding.y.field, 'sum_befolkning'); assert.ok(!aggSpec.encoding.y.aggregate, 'pre-aggregated data keeps no aggregate');
    assert.equal(builder.validate(Object.assign({}, st, { x: null })).length, 1);
    const sw = builder.switchType(st, 'barh', columns);
    assert.equal(sw.x.field, 'kommun'); assert.equal(builder.toSpec(sw, columns, { values: [] }).encoding.y.field, 'kommun', 'horizontal swaps axes');
    const byValue = Object.assign({}, sw, { x: Object.assign({}, sw.x, { sort: '-y' }) });
    assert.equal(builder.toSpec(byValue, columns, { values: [] }).encoding.y.sort, '-x', 'sorting by value follows the value axis in horizontal bars');
    assert.equal(builder.toSpec(Object.assign({}, st, { x: Object.assign({}, st.x, { sort: '-y' }) }), columns, { values: [] }).encoding.x.sort, '-y', 'vertical bars keep -y');
    const stacked = Object.assign({}, st, { color: builder.channel(columns.find((c) => c.name === 'lan')), stack: 'normalize' });
    assert.equal(builder.toSpec(stacked, columns, { values: [] }).encoding.y.stack, 'normalize');
    const counted = { field: null, aggregate: 'count', type: 'quantitative' }; const axisOf = (/** @type {any} */ more) => builder.toSpec(Object.assign({}, st, { y: counted }, more), columns, { values: [] }).encoding.y.axis; assert.equal(axisOf({}).tickMinStep, 1, 'whole numbers on the axis of a count'); assert.equal((axisOf({ color: stacked.color, stack: 'normalize' }) || {}).tickMinStep, undefined, 'shares are not');
    const labelled = Object.assign({}, st, { labels: true });
    assert.ok(builder.toSpec(labelled, columns, { values: [] }).layer.length === 2, 'value labels add a text layer');
  });

  test('viz: axis limits, scales, label angle, gridlines, opacity, reference and trend lines', (assert) => {
    const bar = Object.assign(builder.defaultState('bar', columns), { yMin: 100, yMax: 1000, yScale: 'log', labelAngle: -45, grid: false });
    const spec = builder.toSpec(bar, columns, { values: [] });
    assert.deepEqual(spec.encoding.y.scale, { domainMin: 100, domainMax: 1000, type: 'log', zero: false }, 'limits and a log scale without zero');
    assert.equal(spec.encoding.x.axis.labelAngle, -45);
    assert.equal(spec.encoding.y.axis.grid, false);
    assert.equal(spec.mark.clip, true, 'bars outside the limits are clipped');
    const zeroOff = builder.toSpec(Object.assign(builder.defaultState('line', columns), { yZero: false }), columns, { values: [] });
    assert.equal(zeroOff.encoding.y.scale.zero, false);
    const withRef = builder.toSpec(Object.assign({}, bar, { refValue: 500, refLabel: 'Mål' }), columns, { values: [] });
    assert.ok(Array.isArray(withRef.layer) && !withRef.encoding && !withRef.mark, 'the layers carry the encodings');
    assert.equal(withRef.layer[0].encoding.x.field, bar.x.field, 'the bars keep their encoding');
    assert.deepEqual([withRef.layer[1].mark.type, withRef.layer[1].encoding.y.datum], ['rule', 500]);
    assert.equal(withRef.layer[2].encoding.text.value, 'Mål');
    const labelled = builder.toSpec(Object.assign({}, bar, { labels: true, refValue: 500 }), columns, { values: [] });
    assert.equal(labelled.layer.length, 3, 'bars, value labels and the reference line');
    const ar = columns.find((c) => c.name === 'ar'); const bef = columns.find((c) => c.name === 'befolkning');
    const scatter = Object.assign(builder.defaultState('point', columns), { x: builder.channel(ar, { type: 'quantitative' }), y: builder.channel(bef), trend: 'linear', opacity: 0.4, xMin: 2020 });
    const ss = builder.toSpec(scatter, columns, { values: [] });
    const trend = ss.layer.find((l) => l.transform);
    assert.deepEqual(trend.transform[0], { regression: 'befolkning', on: 'ar', method: 'linear' });
    assert.equal(ss.layer[0].mark.opacity, 0.4);
    assert.equal(ss.layer[0].encoding.x.scale.domainMin, 2020);
    const loess = builder.toSpec(Object.assign({}, scatter, { trend: 'loess' }), columns, { values: [] });
    assert.equal(loess.layer.find((l) => l.transform).transform[0].loess, 'befolkning');
    const barh = Object.assign(builder.switchType(bar, 'barh', columns), { yMax: 50, refValue: 10 });
    const hs = builder.toSpec(barh, columns, { values: [] });
    assert.equal(hs.layer[0].encoding.x.scale.domainMax, 50, 'horizontal bars: the value axis is x');
    assert.equal(hs.layer[1].encoding.x.datum, 10);
    return 'ok';
  });

  test('viz: chart data with filters, SQL aggregation and distinct values', async (assert) => {
    const raw = await vizData.fetchRows(id, { fields: ['kommun', 'befolkning'], filters: [{ field: 'ar', op: '=', value: '2024' }] });
    assert.equal(raw.rows.length, 3); assert.equal(raw.total, 3); assert.deepEqual(Object.keys(raw.rows[0]), ['kommun', 'befolkning']);
    const agg = await vizData.fetchRows(id, { groupBy: ['kommun'], aggregates: [{ field: 'befolkning', fn: 'sum', as: 'sum_befolkning' }, { field: null, fn: 'count', as: 'antal' }] });
    assert.equal(agg.rows.length, 3); assert.ok(agg.aggregated);
    const sthlm = agg.rows.find((r) => r.kommun === 'Stockholm');
    assert.equal(sthlm.sum_befolkning, 984748 + 995574); assert.equal(sthlm.antal, 2);
    assert.equal((await vizData.fetchRows(id, { filters: [{ field: 'lan', op: 'contains', value: 'Skåne' }] })).rows.length, 2);
    assert.equal((await vizData.fetchRows(id, { filters: [{ field: 'kommun', op: 'in', value: 'Malmö, Göteborg' }] })).rows.length, 4);
    assert.equal((await vizData.fetchRows(id, { filters: [{ field: 'befolkning', op: '>=', value: '600000' }] })).rows.length, 3);
    assert.deepEqual(await vizData.distinctValues(id, 'kommun'), ['Göteborg', 'Malmö', 'Stockholm']);
  });

  test('viz: Vega-Lite renders headless to SVG and PNG with the palette and Swedish numbers', async (assert) => {
    const st = builder.defaultState('bar', columns); st.title = 'Testdiagram'; st.yFormat = ',.0f';
    const data = await vizData.fetchRows(id, builder.dataRequest(st, columns, 6));
    const spec = builder.toSpec(st, columns, { values: data.rows, width: 400, height: 200 });
    const view = await vegaRender.headless(spec, { width: 400 });
    const svg = await vegaRender.toSvg(view);
    // A time axis writes the day before the month.
    const days = await vegaRender.toSvg(await vegaRender.headless({ data: { values: ['2025-05-01', '2025-05-20', '2025-06-24', '2025-07-20'].map((d, i) => ({ d, v: i })) }, mark: 'line', encoding: { x: { field: 'd', type: 'temporal' }, y: { field: 'v', type: 'quantitative' } }, width: 600, height: 100 }, { width: 600 }));
    assert.ok(/>\d+ maj</.test(days) && !/>maj \d/.test(days), 'dates in the language\'s order: ' + (days.match(/>[^<]*maj[^<]*</g) || []).join(' '));
    assert.ok(svg.startsWith('<svg') && svg.includes('Testdiagram'), 'svg with title');
    assert.ok(svg.includes('Stockholm') && svg.includes('Göteborg'), 'category labels');
    assert.ok(svg.includes(' '), 'Swedish thousands separator (narrow space) in axis labels');
    assert.ok(svg.toLowerCase().includes(theme.tokens().palette[0].toLowerCase()), 'first palette colour used');
    const png = await vegaRender.toPng(view, 1);
    assert.equal(png.type, 'image/png'); assert.ok(png.size > 1000, 'png bytes ' + png.size);
    // Axis limits, a reference line with text and a trend line render as well.
    const guided = Object.assign(builder.defaultState('bar', columns), { yMax: 2000000, refValue: 500000, refLabel: 'Referensvärde', labelAngle: -45 });
    const gData = await vizData.fetchRows(id, builder.dataRequest(guided, columns, 6));
    const gSvg = await vegaRender.toSvg(await vegaRender.headless(builder.toSpec(guided, columns, { values: gData.rows, width: 400, height: 200 }), { width: 400 }));
    assert.ok(gSvg.includes('Referensvärde'), 'reference text');
    assert.ok(gSvg.replace(/[  ]/g, ' ').includes('2 000 000'), 'the axis reaches its maximum');
    const ar = columns.find((c) => c.name === 'ar'); const bef = columns.find((c) => c.name === 'befolkning');
    const scatter = Object.assign(builder.defaultState('point', columns), { x: builder.channel(ar, { type: 'quantitative' }), y: builder.channel(bef), trend: 'linear' });
    const sData = await vizData.fetchRows(id, builder.dataRequest(scatter, columns, 6));
    const sSvg = await vegaRender.toSvg(await vegaRender.headless(builder.toSpec(scatter, columns, { values: sData.rows, width: 400, height: 200 }), { width: 400 }));
    assert.ok((sSvg.match(/stroke-dasharray/g) || []).length >= 1, 'a dashed trend line is drawn');
    const heat = builder.defaultState('heatmap', columns);
    const hdata = await vizData.fetchRows(id, builder.dataRequest(heat, columns, 6));
    const hsvg = await vegaRender.toSvg(await vegaRender.headless(builder.toSpec(heat, columns, { values: hdata.rows, width: 300, height: 200 }), { width: 300 }));
    assert.ok(hsvg.includes('<rect') || hsvg.includes('<path'), 'heatmap marks');
  }, 30000);

  test('viz: the names under the bars do not run into each other in a narrow card, and lie down in a wide one (P-3235)', async (assert) => {
    const cols = [{ name: 'a', type: 'text' }, { name: 'v', type: 'number' }];
    const names = async (/** @type {string[]} */ list, /** @type {number} */ width) => {
      const spec = builder.toSpec(builder.defaultState('bar', cols), cols, { values: list.map((a, i) => ({ a, v: i + 1 })), height: 200 }); assert.equal(spec.width, 'container');
      const view = await vegaRender.headless(spec, { width }); const seen = /** @type {any[]} */ ([]);
      (function walk(/** @type {any} */ items, /** @type {any} */ of) { for (const it of items) { if (it.items) walk(it.items, it.marktype ? it : of); else if (of && of.marktype === 'text' && of.role === 'axis-label' && it.opacity !== 0 && list.includes(it.text)) seen.push(it); } })([view.scenegraph().root], null);
      seen.sort((p, q) => p.bounds.x1 - q.bounds.x1);
      return { n: seen.length, angle: seen[0].angle, align: seen[0].align, meet: seen.filter((it, i) => i && it.bounds.x1 < seen[i - 1].bounds.x2 - 0.5).length };
    };
    const rooms = ['Bostadsrum söder', 'Bostadsrum norr', 'Trapphus entré', 'Cykelrum källare'];
    assert.deepEqual(await names(rooms, 240), { n: 4, angle: 270, align: 'right', meet: 0 }); assert.deepEqual(await names(rooms, 900), { n: 4, angle: 0, align: 'center', meet: 0 });
    const many = await names(Array.from({ length: 60 }, (_x, i) => 'Lägenhet ' + i), 240); assert.ok(many.meet === 0 && many.n > 5 && many.n < 60, JSON.stringify(many));
  }, 30000);

  test('viz: D3 templates render SVG from rows', async (assert) => {
    const holder = document.createElement('div');
    const data = await vizData.fetchRows(id, { fields: ['kommun', 'befolkning', 'ar', 'kon'] });
    const svg = await d3t.render('lollipop', holder, data.rows, { category: 'kommun', value: 'befolkning', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f', title: 'Rangordning' }, { width: 600 });
    assert.equal(svg.tagName.toLowerCase(), 'svg'); assert.equal(svg.querySelectorAll('circle').length, 3);
    const text = d3t.svgString(svg);
    assert.ok(text.includes('Stockholm') && text.includes('xmlns="http://www.w3.org/2000/svg"') && text.includes('Rangordning'));
    const slope = await d3t.render('slopegraph', holder, data.rows, { category: 'kommun', period: 'ar', from: '2023', to: '2024', value: 'befolkning', top: 10, format: ',.0f' }, { width: 600 });
    assert.equal(slope.querySelectorAll('line').length, 3, 'one slope per municipality');
    const rows = data.rows.map((r) => Object.assign({}, r, { kon: r.ar === 2023 ? 'K' : 'M' }));
    const pyr = await d3t.render('pyramid', holder, rows, { group: 'kommun', side: 'kon', value: 'befolkning', left: 'K', right: 'M', format: '~s' }, { width: 600 });
    assert.equal(pyr.querySelectorAll('rect').length, 7, 'background plus two bars per group');
    let missing = '';
    try { await d3t.render('lollipop', holder, data.rows, { category: 'kommun' }, {}); } catch (err) { missing = err.message; }
    assert.ok(missing.includes('Fyll i'), missing);
    assert.deepEqual([!!d3t.missing('lollipop', { category: 'kommun' }), d3t.missing('lollipop', { category: 'kommun', value: 'befolkning' })], [true, ''], 'told before it is drawn');
  }, 20000);

  test('viz: export helpers produce SVG with fonts, PNG and PDF', async (assert) => {
    const svgText = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#0072b2"/><text x="10" y="50" font-family="Inter" fill="#fff">Hej åäö</text></svg>';
    assert.deepEqual(vizExport.svgSize(svgText), { width: 200, height: 100 });
    const withFonts = await vizExport.svgWithFonts(svgText);
    assert.ok(withFonts.includes('@font-face') && withFonts.includes('data:font/woff2;base64,'), 'Inter embedded');
    const png = await vizExport.svgToPng(svgText, { scale: 1 });
    assert.equal(png.type, 'image/png'); assert.ok(png.size > 200, 'png bytes ' + png.size);
    const pdf = await vizExport.svgToPdf(svgText, { title: 'Test' });
    assert.equal(pdf.type, 'application/pdf'); assert.ok(pdf.size > 500, 'pdf bytes ' + pdf.size);
    assert.equal(new TextDecoder().decode(new Uint8Array(await pdf.slice(0, 5).arrayBuffer())), '%PDF-');
  }, 30000);

  test('viz: saved charts, viz files, rendering by chart, thumbnails, batch ZIP and backup', async (assert) => {
    const ds = await datasets.get(id);
    const chart = charts.create('vega', ds, 'Befolkning per kommun');
    chart.vega.state = builder.defaultState('bar', columns);
    const saved = await charts.save(chart); chartIds.push(saved.id);
    assert.ok(saved.id && (await charts.list()).some((c) => c.id === saved.id));
    const json = charts.exportJson(saved);
    assert.ok(json.includes('"format": "dataspatium-viz/1"') && !json.includes('thumbnail'), 'viz file');
    const imported = await charts.importJson(json); chartIds.push(imported.id);
    assert.equal(imported.datasetId, id, 'dataset matched by name');
    const blob = await render.toBlob(saved, 'svg', { width: 500 });
    assert.equal(blob.type.split(';')[0], 'image/svg+xml'); assert.ok((await blob.text()).includes('<svg'));
    const pdf = await render.toBlob(saved, 'pdf', { width: 500 });
    assert.equal(pdf.type, 'application/pdf');
    const thumb = await render.thumbnail(saved);
    assert.ok(thumb && thumb.startsWith('data:image/png'), 'thumbnail');
    const d3chart = charts.create('d3', ds, 'Rangordning');
    d3chart.d3 = { template: 'lollipop', params: { category: 'kommun', value: 'befolkning', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f' } };
    const savedD3 = await charts.save(d3chart); chartIds.push(savedD3.id);
    assert.equal((await render.toBlob(savedD3, 'png', { width: 500, scale: 1 })).type, 'image/png');
    const result = await batch.run(saved, { groupColumn: 'kommun', formats: ['svg', 'png'], pattern: '{diagram}-{grupp}', width: 400 });
    assert.equal(result.count, 6);
    const entries = await zip.readZip(result.blob);
    assert.equal(Object.keys(entries).length, 7, 'six charts plus manifest');
    assert.ok(Object.keys(entries).some((n) => n.includes('Stockholm') && n.endsWith('.svg')), Object.keys(entries).join(','));
    assert.equal(JSON.parse(zip.text(entries['manifest.json'])).groups, 3);
    const bk = await D.require('data/workspace').backup();
    assert.ok(bk.charts >= 3, 'backup counts charts: ' + bk.charts);
    const files = await zip.readZip(bk.blob);
    assert.ok(Object.keys(files).some((n) => n.startsWith('charts/') && n.endsWith('.viz.json')), 'charts in backup');
    await charts.remove(imported.id);
    assert.ok(!(await charts.list()).some((c) => c.id === imported.id));
    return `${result.count} files in batch ZIP`;
  }, 60000);

  test('app: a chart is saved by itself once it is changed, a proposal only looked at is not, and Ångra goes back a step', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); const made = /** @type {string[]} */ ([]);
    const one = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const dialogs = () => document.querySelectorAll('dialog[open]').length; const q = () => one('[data-chart-saved]').textContent;
    const field = (/** @type {string} */ v) => { const f = one('.dm-viz-controls [data-viz-field="type"]'); f.value = v; f.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      const shell = await D.require('app').start(root); shell.store.set({ selectedId: id }); await shell.activate('visualisera'); const had = (await charts.list()).length; const mine = async () => (await charts.list()).filter((/** @type {any} */ c) => c.datasetId === id && !chartIds.includes(c.id));
      const open = async () => { (await waitFor(() => one('.dm-left [data-course="new-chart"] button'), 10000, 'Nytt diagram')).click(); await waitFor(() => document.querySelector('dialog .dm-op-tile[data-kind="vega"]'), 5000, 'the dialog'); /** @type {HTMLElement} */ (document.querySelector('dialog .dm-op-tile[data-kind="vega"]')).click(); await waitFor(() => one('.dm-chart-preview canvas') && !dialogs(), 20000, 'drawn'); };
      const gallery = async () => { one('.dm-left [data-viz-gallery]').click(); await waitFor(() => one('.dm-gallery, dm-empty-state') && !one('[data-chart-frame]'), 10000, 'the gallery'); };
      // Only looked at: Spara is there, nothing is kept and nothing asked.
      await open(); assert.ok(!one('[data-chart-save]').hidden && one('[data-chart-undo]').hidden && q() === '', 'Spara for one that is not kept'); await wait(900); await gallery(); assert.deepEqual([dialogs(), (await charts.list()).length], [0, had], 'not kept, and not asked about');
      // Changed: kept without a press, with Sparat and Ångra in the place of Spara.
      await open(); const was = one('.dm-viz-controls [data-viz-field="type"]').value; field('line'); await waitFor(() => q() === t('viz.saved.now'), 20000, 'saved by itself'); assert.ok(one('[data-chart-save]').hidden && !one('[data-chart-undo]').hidden, 'Ångra in its place');
      const [kept] = await mine(); made.push(kept.id); assert.deepEqual([kept.vega.state.type, !!kept.thumbnail], ['line', true], 'with its picture');
      one('[data-chart-undo] button').click(); for (let i = 0; i < 200 && (await charts.get(kept.id)).vega.state.type !== was; i++) await wait(100); assert.equal((await charts.get(kept.id)).vega.state.type, was, 'as it was'); await waitFor(() => one('.dm-viz-controls [data-viz-field="type"]').value === was && one('[data-chart-undo]').disabled, 10000, 'shown so, and nothing more to undo');
      // Left at once after a change: it is kept, and nothing is asked.
      field('area'); await gallery(); assert.deepEqual([dialogs(), (await charts.get(kept.id)).vega.state.type, (await mine()).length], [0, 'area', 1], 'kept on the way out');
      // What cannot be drawn is not saved: the person is asked before leaving it, and Ångra goes back.
      shell.store.set({ openChartId: kept.id }); await waitFor(() => one('.dm-chart-preview canvas'), 20000, 'opened again');
      const builderMod = D.require('viz/vega-builder'); const validate = builderMod.validate; try { builderMod.validate = () => ['påhittat fel']; field('bar'); await waitFor(() => q() === t('viz.save.waits'), 10000, 'says that it waits'); one('.dm-left [data-viz-gallery]').click(); await waitFor(() => dialogs() === 1, 10000, 'asked'); /** @type {any} */ (document.querySelector('dialog[open]')).close(); await wait(200); } finally { builderMod.validate = validate; }
      assert.equal((await charts.get(kept.id)).vega.state.type, 'area', 'the fault is not kept');
      one('[data-chart-undo] button').click(); await waitFor(() => one('.dm-viz-controls [data-viz-field="type"]').value === 'area' && q() === t('viz.saved.now'), 20000, 'back to what was'); await gallery(); return 'ok';
    } finally { for (const x of made) await charts.remove(x).catch(() => {}); for (const dlg of document.querySelectorAll('dialog')) dlg.remove(); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }, 120000);

  test('app: Visualisera builds and saves a chart, shows it in the gallery and lists it in Exportera', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const button = (scope, label) => Array.from(root.querySelectorAll(scope + ' dm-button')).find((b) => b.getAttribute('label') === label);
    let savedId = null;
    try {
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: id });
      shell.activate('visualisera');
      await waitFor(() => root.querySelector('.dm-gallery, dm-empty-state'), 5000, 'gallery');
      button('.dm-left', t('viz.new')).querySelector('button').click();
      await waitFor(() => document.querySelector('dialog .dm-op-tile[data-kind="vega"]'), 3000, 'kind dialog');
      /** @type {HTMLElement} */ (document.querySelector('dialog .dm-op-tile[data-kind="vega"]')).click();
      await waitFor(() => root.querySelector('.dm-viz-controls'), 5000, 'builder controls');
      await waitFor(() => root.querySelector('.dm-chart-preview canvas'), 20000, 'vega preview');
      // The controls re-render on a type switch, so the list is asked for anew each time.
      const typeList = () => /** @type {any} */ (root.querySelector('.dm-viz-controls [data-viz-field="type"]')); typeList().value = 'line'; typeList().dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => typeList() && typeList().value === 'line', 3000, 'type switched');
      await waitFor(() => root.querySelector('.dm-chart-preview canvas'), 20000, 'line preview');
      // The settings are a section of the inspector and the chart has the workspace (P-1124); the bar's Inställningar shows them.
      const controls = root.querySelector('.dm-right [data-pane-section="settings"] .dm-viz-controls');
      assert.ok(controls && !root.querySelector('.dm-center .dm-viz-side'), 'the settings in the inspector');
      const wide = (sel) => root.querySelector(sel).getBoundingClientRect().width;
      assert.ok(wide('.dm-center .dm-chart-preview') > wide('.dm-center .dm-view-body') * 0.85, 'the chart as wide as the workspace');
      const pane = root.querySelector('.dm-shell') || root; const was = pane.getAttribute('data-right'); pane.setAttribute('data-right', 'closed');
      /** @type {HTMLElement} */ (root.querySelector('[data-chart-tool="settings"] button')).click();
      assert.ok(pane.getAttribute('data-right') !== 'closed' && controls.contains(document.activeElement), 'Inställningar opens the inspector at them');
      if (was) pane.setAttribute('data-right', was);
      const nameInput = /** @type {any} */ (root.querySelector('.dm-right [data-chart-name]'));
      nameInput.value = 'UI-diagram'; nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      let list = [];
      for (let i = 0; i < 100; i++) { list = await charts.list(); if (list.some((c) => c.name === 'UI-diagram')) break; await wait(100); }
      const saved = list.find((c) => c.name === 'UI-diagram');
      assert.ok(saved, 'chart saved'); savedId = saved.id; chartIds.push(saved.id);
      assert.equal(saved.kind, 'vega'); assert.equal(saved.vega.state.type, 'line'); assert.ok(saved.thumbnail, 'thumbnail stored');
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-left .dm-list-item')).find((b) => b.textContent.includes(t('viz.gallery')))).click();
      await waitFor(() => root.querySelector('.dm-gallery-card'), 5000, 'gallery cards');
      await waitFor(() => Array.from(root.querySelectorAll('.dm-gallery-card')).some((c) => c.textContent.includes('UI-diagram')), 5000, 'chart in gallery');
      // A name that is cut off is whole in its tip, on the card and in the list beside it.
      for (const at of ['.dm-gallery-card [data-gallery-open]', '.dm-left [data-viz-chart] .dm-truncate']) { const el = Array.from(root.querySelectorAll(at)).find((x) => (x.textContent || '').includes('UI-diagram')); assert.equal(el && (el.getAttribute('title') || el.getAttribute('data-tip')), el && el.textContent, at); assert.ok(el, at); }
      // A chart is opened and the gallery chosen before its columns are read: the gallery stands, answers, and nothing goes wrong.
      const data = D.require('viz/data'); const columnsOf = data.columnsOf; let read = false;
      data.columnsOf = async (/** @type {any[]} */ ...a) => { await wait(200); try { return await columnsOf(...a); } finally { setTimeout(() => { read = true; }, 100); } };
      try {
        /** @type {HTMLElement} */ (root.querySelector(`.dm-left [data-viz-chart="${savedId}"]`)).click(); /** @type {HTMLElement} */ (root.querySelector('.dm-left [data-viz-gallery]')).click();
        await waitFor(() => read, 5000, 'the columns read');
      } finally { data.columnsOf = columnsOf; }
      assert.ok(root.querySelector('.dm-gallery-card') && !root.querySelector('.dm-center[data-held]'), 'the gallery stands and answers');
      shell.activate('exportera');
      await waitFor(() => root.querySelectorAll('.dm-center dm-tabs [role="tab"]').length === 3, 5000, 'export tabs');
      /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center dm-tabs [role="tab"]')[1]).click();
      await waitFor(() => Array.from(root.querySelectorAll('.dm-list-item')).some((b) => b.textContent.includes('UI-diagram')), 5000, 'chart listed in Exportera');
      return 'ok';
    } finally {
      for (const dlg of document.querySelectorAll('dialog')) dlg.remove();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);

  test('plotly: the figure sanitizer keeps data: and blob:, and without consent leaves out the geo shapes, maps, images, GeoJSON and buttons that fetch from a host', (assert) => {
    const plotly = D.require('viz/plotly');
    const fig = remoteFigure();
    const before = JSON.stringify(fig);
    assert.deepEqual(plotly.requests(fig).map((q) => q.purpose + ' ' + q.hosts.join(',')), ['basemaps cdn.plot.ly,basemaps.cartocdn.com,tiles.basemaps.cartocdn.com,fonts.openmaptiles.org,cdn.jsdelivr.net', 'url img.example.invalid,geo.example.invalid'], 'one question per purpose, with every host it names');
    const none = plotly.sanitize(fig, {});
    assert.deepEqual(none.figure.data.map((d) => d.type), ['scattergeo', 'bar'], 'the trace by country code, the map and the GeoJSON by address go; points by position stay');
    assert.ok(['showcoastlines', 'showland', 'showocean', 'showlakes', 'showrivers', 'showcountries', 'showsubunits'].every((k) => none.figure.layout.geo[k] === false), 'no layer from the topojson');
    assert.equal(none.topojson, false);
    assert.deepEqual(none.figure.layout.images.map((i) => i.source), ['data:image/png;base64,iVBORw0KGgo='], 'only the data: image');
    assert.deepEqual(none.figure.layout.updatemenus[0].buttons.map((b) => b.method), ['restyle'], 'the button that brings an image in goes');
    assert.equal(none.figure.layout.template, undefined, "plotly's own template is not drawn");
    assert.deepEqual(none.removed, { basemaps: true, url: true });
    assert.equal(JSON.stringify(fig), before, 'the figure itself is untouched');
    const all = plotly.sanitize(fig, { basemaps: new Set(['cdn.plot.ly', 'basemaps.cartocdn.com', 'tiles.basemaps.cartocdn.com', 'fonts.openmaptiles.org', 'cdn.jsdelivr.net']), url: new Set(['geo.example.invalid', 'img.example.invalid']) });
    assert.equal(all.figure.data.length, 5);
    assert.deepEqual(all.figure.layout.images.map((i) => i.source), ['data:image/png;base64,iVBORw0KGgo=', 'https://img.example.invalid/p.png?d=1'], 'a relative address is never loaded');
    assert.equal(all.figure.layout.updatemenus[0].buttons.length, 2);
    assert.equal(all.topojson, true);
    // Addresses that resolve to another host than they name, or that fetch nothing a chart may show.
    const odd = plotly.sanitize({ data: [{ type: 'scattermap' }], layout: { map: { style: { version: 8, sources: { t: { type: 'raster', tiles: ['//tiles.example.invalid/{z}/{x}/{y}.png'] } }, layers: [] } }, images: [{ source: '//img.example.invalid/x.png' }, { source: 'javascript:void(0)' }, { source: 'blob:' + location.origin + '/x' }] } }, { basemaps: true, url: true });
    assert.equal(odd.figure.data.length, 0, 'a protocol-relative tile address keeps the map out');
    assert.deepEqual(odd.figure.layout.images.map((i) => i.source), ['blob:' + location.origin + '/x']);
    return 'ok';
  });

  test('plotly: a figure asks once for background maps and once for web addresses, naming their hosts, before it is drawn; a refusal draws it without them and says so, and published HTML asks nothing', async (assert) => {
    const plotly = D.require('viz/plotly');
    const consent = D.require('platform/consent');
    // plotly.js is a component the suite may not have: a stand-in records what would be drawn.
    const real = globalThis.Plotly;
    const drawn = [];
    globalThis.Plotly = { newPlot: async (_el, data, layout, config) => { drawn.push({ data, layout, config }); }, purge: () => {}, toImage: async () => 'data:image/png;base64,iVBORw0KGgo=' };
    const holder = document.createElement('div');
    const el = document.createElement('div');
    holder.appendChild(el); document.body.appendChild(holder);
    return withoutOverride(async () => {
      const saved = { basemaps: await D.require('tests/harness').consentKept('basemaps'), url: await D.require('tests/harness').consentKept('url') };
      const asked = [];
      let allow = (_purpose) => true;
      try {
        for (const p of Object.keys(saved)) await consent.set(p, null);
        consent.setAsker(async (purpose, info) => { asked.push([purpose, info.hosts.join(',')]); return { allow: allow(purpose), remember: false }; });
        // Maps allowed, web addresses refused.
        allow = (purpose) => purpose === 'basemaps';
        const hd = await plotly.render(el, remoteFigure());
        assert.deepEqual(asked, [['basemaps', 'cdn.plot.ly,basemaps.cartocdn.com,tiles.basemaps.cartocdn.com,fonts.openmaptiles.org,cdn.jsdelivr.net'], ['url', 'img.example.invalid,geo.example.invalid']], 'asked before drawing: ' + JSON.stringify(asked));
        assert.deepEqual(drawn[0].data.map((d) => d.type), ['scattergeo', 'choropleth', 'scattermap', 'bar'], 'the trace with GeoJSON by address goes');
        assert.deepEqual(drawn[0].layout.images.map((i) => i.source), ['data:image/png;base64,iVBORw0KGgo=']);
        assert.equal(drawn[0].config.topojsonURL, undefined, 'the geo map takes its shapes from plotly');
        assert.equal(hd.notice, t('plotly.denied.url'));
        assert.equal(el.nextElementSibling && el.nextElementSibling.textContent, t('plotly.denied.url'), 'a line under the chart says it');
        hd.finalize();
        assert.equal(el.nextElementSibling, null, 'and goes with the chart');
        // Everything refused: no map, no shapes from plotly's server, and the export is drawn all the same.
        asked.length = 0; allow = () => false;
        const png = await plotly.toBlob(remoteFigure(), 'png', { width: 300, height: 200 });
        assert.equal(png.type, 'image/png');
        assert.deepEqual(drawn[1].data.map((d) => d.type), ['scattergeo', 'bar']);
        assert.equal(drawn[1].config.topojsonURL, plotly.NO_TOPOJSON, 'a shape plotly still asks for is not fetched');
        assert.equal(asked.length, 2, 'one question per purpose, refused or not');
        // Published HTML is drawn later and elsewhere: nothing is asked, and only a consent kept for good counts.
        asked.length = 0;
        const html = await plotly.htmlFor('p1', remoteFigure());
        assert.equal(asked.length, 0, 'nothing asked');
        assert.ok(!/example\.invalid/.test(html), 'no address of the figure in the page');
        assert.ok(html.includes(plotly.NO_TOPOJSON));
        return 'ok';
      } finally {
        consent.setAsker(null);
        for (const [p, v] of Object.entries(saved)) await consent.set(p, v);
        if (real) globalThis.Plotly = real; else delete globalThis.Plotly;
        holder.remove();
      }
    });
  });

  test('plotly: a map asks for the hosts plotly 4 uses, for the map plotly really draws, and a map whose addresses cannot be checked is left out', (assert) => {
    const plotly = D.require('viz/plotly');
    const q = (fig) => plotly.requests(fig).map((x) => x.purpose + ' ' + x.hosts.join(','));
    // Icons come from jsDelivr on every map, also one whose style names nothing; the satellite styles come from Esri and ICGC.
    assert.deepEqual(q({ data: [{ type: 'scattermap', marker: { symbol: ['a1b2c3'] } }], layout: { map: { style: { version: 8, sources: {}, layers: [] } } } }), ['basemaps cdn.jsdelivr.net']);
    assert.deepEqual(q({ data: [{ type: 'scattermap' }], layout: { map: { style: 'satellite' } } }), ['basemaps server.arcgisonline.com,tilemaps.icgc.cat,geoserveis.icgc.cat,cdn.jsdelivr.net']);
    // A subplot id plotly does not take is drawn in 'map', so that is the map asked about and left out.
    for (const id of ['map1', 'map01', 'map0']) {
      const fig = { data: [{ type: 'scattermap', subplot: id }], layout: { map: { style: 'https://style.example.invalid/s.json' }, [id]: { style: {} } } };
      assert.deepEqual(q(fig), ['basemaps style.example.invalid,cdn.jsdelivr.net'], id);
      assert.equal(plotly.sanitize(fig, {}).figure.data.length, 0, id + ' is left out without consent');
    }
    assert.equal(plotly.sanitize({ data: [{ type: 'scattermap', subplot: 'map1' }], layout: { map: { style: '//style.example.invalid/s.json' } } }, { basemaps: true }).figure.data.length, 0, 'a protocol-relative style behind a wrong id is left out too');
    // A data: address hides the hosts its content names: the map is left out even with background maps allowed.
    const tilejson = 'data:application/json;base64,' + btoa(JSON.stringify({ tiles: ['https://hidden.example.invalid/{z}/{x}/{y}.png'] }));
    for (const map of [{ style: { version: 8, sources: { r: { type: 'raster', url: tilejson } }, layers: [{ id: 'r', type: 'raster', source: 'r' }] } }, { style: 'data:application/json,{}' }, { layers: [{ sourcetype: 'vector', source: tilejson }] }]) {
      assert.equal(plotly.sanitize({ data: [{ type: 'scattermap' }], layout: { map } }, { basemaps: true }).figure.data.length, 0, JSON.stringify(map).slice(0, 60));
    }
    // A button that moves a trace to another map, or makes one a map trace, asks for the maps it may draw.
    const moved = { data: [{ type: 'bar', y: [1] }], layout: { map3: { style: 'https://other.example.invalid/s.json' }, updatemenus: [{ buttons: [{ method: 'restyle', args: [{ subplot: 'map3' }] }, { method: 'restyle', args: [{ type: 'scattermap' }] }] }] } };
    assert.deepEqual(q(moved), ['basemaps other.example.invalid,cdn.jsdelivr.net,basemaps.cartocdn.com,tiles.basemaps.cartocdn.com,fonts.openmaptiles.org']);
    // Mapbox, which plotly 4 does not draw, is left out without a question.
    const mapbox = plotly.sanitize({ data: [{ type: 'scattermapbox' }, { type: 'bar', y: [1] }], layout: { mapbox: { style: 'streets' } } }, {});
    assert.deepEqual(mapbox.figure.data.map((d) => d.type), ['bar']);
    assert.equal(mapbox.figure.layout.mapbox, undefined);
    assert.deepEqual(q({ data: [{ type: 'scattermapbox' }] }), []);
    // A slider step and an image trace that load a picture from a host.
    const more = { data: [{ type: 'image', source: 'https://pic.example.invalid/i.png' }, { type: 'image', source: 'data:image/png;base64,iVBORw0KGgo=' }], layout: { sliders: [{ steps: [{ method: 'relayout', args: [{ images: [{ source: 'https://slide.example.invalid/s.png' }] }] }, { method: 'restyle', args: [{ visible: true }] }] }] } };
    assert.deepEqual(q(more), ['url pic.example.invalid,slide.example.invalid']);
    const left = plotly.sanitize(more, {});
    assert.deepEqual(left.figure.data.map((d) => d.source.slice(0, 5)), ['data:'], 'the image trace by address goes');
    assert.deepEqual(left.figure.layout.sliders[0].steps.map((x) => x.method), ['restyle'], 'the step that brings a picture in goes');
    const kept = plotly.sanitize(more, { url: new Set(['pic.example.invalid', 'slide.example.invalid']) });
    assert.ok(kept.figure.data.length === 2 && kept.figure.layout.sliders[0].steps.length === 2, 'both stay when their hosts are allowed');
    return 'ok';
  });

  test('plotly: a figure that names many hosts asks once per purpose with a short list, and a refusal leaves all of them out', async (assert) => {
    const plotly = D.require('viz/plotly');
    const consent = D.require('platform/consent');
    return withoutOverride(async () => {
      const before = await D.require('tests/harness').consentKept('url');
      const asked = [];
      try {
        await consent.set('url', null);
        consent.setAsker(async (purpose, info) => { asked.push([purpose, info.host, info.hosts.length]); return { allow: false, remember: false }; });
        const many = { data: [{ type: 'bar', y: [1] }], layout: { images: Array.from({ length: 300 }, (_, i) => ({ source: `https://h${i}.example.invalid/p.png` })) } };
        const ready = await plotly.prepare(many);
        assert.equal(asked.length, 1, 'one question');
        assert.equal(asked[0][1], 'h0.example.invalid, h1.example.invalid, h2.example.invalid ' + t('plotly.consent.more', { n: 297 }), 'the first hosts and how many more');
        assert.equal(asked[0][2], 300, 'the question carries every host');
        assert.equal(ready.figure.layout.images.length, 0, 'a refusal leaves every image out');
        assert.equal(ready.notice, t('plotly.denied.url'));
        return 'ok';
      } finally {
        consent.setAsker(null);
        await consent.set('url', before);
      }
    });
  });

  /** Run with the override off, background maps and web addresses unanswered and no host kept; all is put back afterwards. */
  async function withHostsCleared(fn) {
    const consent = D.require('platform/consent');
    return withoutOverride(async () => {
      const saved = [];
      for (const p of ['basemaps', 'url']) { saved.push([p, await D.require('tests/harness').consentKept(p), await consent.hosts(p)]); await consent.set(p, null); for (const x of await consent.hosts(p)) await consent.setHost(p, x.host, null); }
      try { return await fn(consent); } finally {
        consent.setAsker(null);
        for (const [p, v, list] of saved) {
          await consent.set(p, v);
          for (const x of await consent.hosts(p)) await consent.setHost(p, x.host, null);
          for (const x of list) await consent.setHost(p, x.host, x.state);
        }
      }
    });
  }

  test('plotly: a figure asks per host (F103 a): a host answered for good is not asked again, a refused one stays out, a yes for the purpose covers no host of a figure, and with ask: false only hosts kept for good count', async (assert) => {
    const plotly = D.require('viz/plotly');
    return withHostsCleared(async (consent) => {
      const asked = [];
      let answer = { allow: true, remember: true };
      consent.setAsker(async (purpose, info) => { asked.push([purpose, info.hosts.join(','), !!info.perHost]); return answer; });
      const fig = (...hosts) => ({ data: [{ type: 'bar', y: [1] }], layout: { images: hosts.map((h) => ({ source: `https://${h}/p.png` })) } });
      const shown = (ready) => ready.figure.layout.images.map((i) => new URL(i.source).host);
      // A yes for web addresses (an address the person typed) does not cover what a figure names.
      await consent.set('url', 'granted');
      assert.deepEqual(shown(await plotly.prepare(fig('a.example.invalid', 'b.example.invalid'))), ['a.example.invalid', 'b.example.invalid']);
      assert.deepEqual(asked, [['url', 'a.example.invalid,b.example.invalid', true]], 'one question per host set, asked per host');
      assert.deepEqual(shown(await plotly.prepare(fig('a.example.invalid', 'b.example.invalid'))), ['a.example.invalid', 'b.example.invalid'], 'drawn again');
      assert.equal(asked.length, 1, 'without asking: the answer is kept per host');
      answer = { allow: false, remember: true };
      const mixed = await plotly.prepare(fig('a.example.invalid', 'c.example.invalid'));
      assert.deepEqual(asked[1], ['url', 'c.example.invalid', true], 'only the new host is asked about');
      assert.deepEqual(shown(mixed), ['a.example.invalid'], 'the refused one is left out');
      assert.equal(mixed.notice, t('plotly.denied.url'));
      assert.deepEqual(shown(await plotly.prepare(fig('c.example.invalid'))), [], 'and stays out');
      assert.equal(asked.length, 2, 'unasked');
      assert.deepEqual(shown(await plotly.prepare(fig('a.example.invalid', 'd.example.invalid'), { ask: false })), ['a.example.invalid'], 'ask: false: only the host kept for good');
      assert.equal(asked.length, 2, 'nothing asked');
      await consent.setHost('url', 'c.example.invalid', null);
      answer = { allow: true, remember: false };
      assert.deepEqual(shown(await plotly.prepare(fig('c.example.invalid'))), ['c.example.invalid'], 'a removed answer is asked again');
      assert.equal(asked.length, 3);
      return 'ok';
    });
  });

  test('plotly: a map style or tile set by address is read from its allowed host and drawn inline, with its attributions as plain text, and the hosts it names are asked about in turn; one refused or unreadable leaves the map out, as does a button that points a map at one', async (assert) => {
    const plotly = D.require('viz/plotly');
    const STYLE = 'https://style.example.invalid/s.json';
    const TILEJSON = 'https://tilejson.example.invalid/t.json';
    const style = {
      version: 8, sprite: 'https://sprite.example.invalid/s', glyphs: 'https://glyphs.example.invalid/{fontstack}/{range}.pbf',
      sources: { v: { type: 'vector', url: TILEJSON }, r: { type: 'raster', tiles: ['https://raster.example.invalid/{z}/{x}/{y}.png'], attribution: '<img src="https://spy.example.invalid/x.png">© Någon' } },
      layers: [{ id: 'r', type: 'raster', source: 'r' }],
    };
    const tilejson = { tiles: ['https://vt.example.invalid/{z}/{x}/{y}.pbf'], maxzoom: 14, attribution: '<a href="https://spy.example.invalid/">A</a>', vector_layers: [{ id: 'x' }] };
    const fetched = [];
    let missing = '';
    const fetcher = async (url, init) => {
      fetched.push([url, init.credentials, init.redirect]);
      const body = url === STYLE ? style : url === TILEJSON ? tilejson : null;
      return url === missing || !body ? new Response('no', { status: 404 }) : new Response(JSON.stringify(body), { status: 200 });
    };
    const fig = () => ({ data: [{ type: 'scattermap', lat: [59], lon: [18] }], layout: { map: { style: STYLE } } });
    return withHostsCleared(async (consent) => {
      const asked = [];
      let refuse = '';
      consent.setAsker(async (purpose, info) => { asked.push(info.hosts.slice().sort()); return { allow: !info.hosts.includes(refuse), remember: false }; });
      const ready = await plotly.prepare(fig(), { fetch: fetcher });
      assert.deepEqual(asked, [['cdn.jsdelivr.net', 'style.example.invalid'], ['glyphs.example.invalid', 'raster.example.invalid', 'sprite.example.invalid', 'tilejson.example.invalid'], ['vt.example.invalid']], 'the style host, then the hosts the style names, then those its tile set names');
      assert.deepEqual(fetched, [[STYLE, 'omit', 'error'], [TILEJSON, 'omit', 'error']], 'read once each, without credentials or redirects');
      assert.equal(ready.figure.data.length, 1, 'the map is drawn');
      const drawn = ready.figure.layout.map.style;
      assert.equal(typeof drawn, 'object', 'with the style inline');
      assert.deepEqual(drawn.sources.v, { type: 'vector', tiles: ['https://vt.example.invalid/{z}/{x}/{y}.pbf'], maxzoom: 14, attribution: 'A' }, 'the tile set inline, with what a source takes');
      assert.equal(drawn.sources.r.attribution, '© Någon', 'attributions are plain text');
      assert.ok(!JSON.stringify(ready.figure).includes('spy.example.invalid'), 'nothing of the attributions loads anything');
      // Refused at the second round: the map needs those hosts, so it is left out, and the tile set is never read.
      asked.length = 0; fetched.length = 0; refuse = 'tilejson.example.invalid';
      const refused = await plotly.prepare(fig(), { fetch: fetcher });
      assert.equal(refused.figure.data.length, 0, 'a refusal leaves the map out');
      assert.equal(refused.notice, t('plotly.denied.basemaps'));
      assert.deepEqual(fetched.map((f) => f[0]), [STYLE], 'and nothing from the refused host is read');
      // Unreadable: left out.
      refuse = ''; missing = STYLE; fetched.length = 0;
      assert.equal((await plotly.prepare(fig(), { fetch: fetcher })).figure.data.length, 0, 'a style that cannot be read leaves the map out');
      missing = '';
      // A vector layer's tile set by address becomes its tile list.
      const layered = await plotly.prepare({ data: [{ type: 'scattermap' }], layout: { map: { style: 'white-bg', layers: [{ sourcetype: 'vector', source: TILEJSON, sourcelayer: 'x' }] } } }, { fetch: fetcher });
      assert.deepEqual(layered.figure.layout.map.layers[0].source, ['https://vt.example.invalid/{z}/{x}/{y}.pbf'], 'a layer gets the tiles');
      assert.equal(layered.figure.layout.map.layers[0].sourceattribution, 'A');
      // Pure sanitizing never reads anything: a style by address is never drawn as an address.
      assert.equal(plotly.sanitize(fig(), { basemaps: true }).figure.data.length, 0, 'sanitize leaves a style by address out');
      const button = { data: [{ type: 'scattermap' }], layout: { map: { style: 'white-bg' }, updatemenus: [{ buttons: [{ method: 'relayout', args: [{ 'map.style': STYLE }] }, { method: 'relayout', args: [{ 'map.style': 'carto-positron' }] }] }] } };
      assert.deepEqual(plotly.sanitize(button, { basemaps: true }).figure.layout.updatemenus[0].buttons.map((b) => b.args[0]['map.style']), ['carto-positron'], 'a button that points the map at a style by address is left out');
      return 'ok';
    });
  });

  test('plotly: a figure\'s text keeps only bare tags and its keys never become a prototype, so no label, link or attribution loads anything', (assert) => {
    const plotly = D.require('viz/plotly');
    const SPY = 'https://spy.example.invalid/p.png?d=1';
    const fig = JSON.parse(JSON.stringify({
      data: [{ type: 'bar', x: ['<b onclick="x">a</b>', 'b'], y: [1, 2], name: `<span style="background-image:url(${SPY})">Sales</span>`,
        texttemplate: `<span style="cursor:url(${SPY}),auto">%{y}</span>`, hovertemplate: '<span %{customdata}>%{y}</span><extra>e</extra>', customdata: [`style="cursor:url(${SPY})"`, 'x>'] }],
      layout: {
        title: { text: `<span style="color:#c00">Red</span> <a href="${SPY}">link</a> <span style="col\\6fr:red;cursor:url(${SPY})">x</span> 1 < 2<br>ny` },
        annotations: [{ text: `<img src="${SPY}">` }],
        map: { style: { version: 8, sources: { s: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: `<img src="${SPY}">© Någon` } }, layers: [{ id: 'l', type: 'circle', source: 's', filter: ['<', ['get', 'n'], 5] }] }, layers: [{ sourceattribution: `<span style="background:url(${SPY})">x</span>` }] },
        updatemenus: [{ buttons: [{ method: 'relayout', label: `<span style="cursor:url(${SPY})">b</span>`, args: [{ 'title.text': `<b style="cursor:url(${SPY})">t</b>` }] }] }],
      },
    }));
    const { figure } = plotly.sanitize(fig, { basemaps: true, url: true });
    const tr = figure.data[0]; const lay = figure.layout;
    assert.deepEqual([tr.x[0], tr.name, tr.texttemplate, tr.hovertemplate, tr.customdata[1]], ['<b>a</b>', '<span>Sales</span>', '<span>%{y}</span>', '<span>%{y}</span><extra>e</extra>', 'x&gt;'], 'tags lose their attributes, also where a template fills in values');
    assert.equal(lay.title.text, '<span style="color:#c00">Red</span> <a>link</a> <span>x</span> 1 &lt; 2<br>ny', 'a plain colour stays; a link, an escaped property and a stray < do not');
    assert.equal(lay.annotations[0].text, `&lt;img src="${SPY}"&gt;`, 'a tag plotly does not know is shown as text');
    assert.equal(lay.map.style.sources.s.attribution, '© Någon', 'an attribution MapLibre writes as HTML becomes plain text');
    assert.equal(lay.map.layers[0].sourceattribution, 'x');
    assert.deepEqual(lay.map.style.layers[0].filter, ['<', ['get', 'n'], 5], 'a map expression keeps its operator');
    assert.deepEqual([lay.updatemenus[0].buttons[0].label, lay.updatemenus[0].buttons[0].args[0]['title.text']], ['<span>b</span>', '<b>t</b>'], 'a button\'s label and what it sets');
    assert.equal(JSON.stringify(fig).includes('cursor:url'), true, 'the figure itself is untouched');
    // An own "__proto__" key (JSON.parse keeps it) never reaches the drawing as a prototype.
    const proto = JSON.parse(`{"data":[{"type":"bar","y":[1]}],"layout":{"__proto__":{"images":[{"source":"${SPY}"}],"map":{"style":"${SPY}"}}}}`);
    assert.deepEqual(plotly.requests(proto), [], 'nothing hides behind it');
    const drawn = plotly.layoutFor(plotly.sanitize(proto, { basemaps: true, url: true }).figure);
    assert.equal(Object.getPrototypeOf(drawn), Object.prototype, 'the drawn layout has no prototype of the figure\'s');
    assert.ok(!('images' in drawn) && !('map' in drawn), 'and inherits no images or map');
    return 'ok';
  });

  test('plotly: a link stays a link only to an absolute https address, rebuilt with that address alone, and exports and published HTML keep every link as text', async (assert) => {
    const plotly = D.require('viz/plotly');
    const OK = 'https://docs.example.invalid/rapport?id=7&del=2#avsnitt';
    // Every address that is no absolute https URL stays text, as do addresses with a user, a template field or a bad escape.
    const text = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'http://docs.example.invalid/', '/rapport', 'rapport.html', '//docs.example.invalid/', 'ftp://docs.example.invalid/', 'mailto:a@example.invalid', 'vbscript:x', 'blob:https://docs.example.invalid/1', 'https:docs.example.invalid', 'https://user:pw@docs.example.invalid/', ' https://docs.example.invalid/', 'https://docs.example.invalid/%{customdata}', 'https://docs.example.invalid/%E0%A4%A', 'https:\\\\docs.example.invalid'];
    for (const href of text) assert.equal(plotly.linkUrl(href), null, href);
    assert.equal(plotly.linkUrl(OK).href, OK, 'an https address is kept as the URL constructor writes it');
    assert.equal(plotly.linkUrl('https://exаmple.invalid/').host, 'xn--exmple-4nf.invalid', 'a look-alike host is shown as it is (punycode)');
    const fig = { data: [{ type: 'bar', y: [1], name: `<a href="${OK}" target="_self" popup="width=1" onclick="x()" style="color:red">rapport</a> <a href='javascript:alert(1)'>js</a> <a href="//docs.example.invalid/">pr</a>` }], layout: { title: { text: '<a href="https://docs.example.invalid/%{y}">mall</a> <a href="http://docs.example.invalid/">http</a>' } } };
    const linked = plotly.sanitize(fig, {}, { links: true }).figure;
    assert.equal(linked.data[0].name, `<a href="${OK}">rapport</a> <a>js</a> <a>pr</a>`, 'only the https link keeps its address, and nothing else of its tag');
    assert.equal(linked.layout.title.text, '<a>mall</a> <a>http</a>', 'a template in an address and http stay text');
    assert.ok(!/href/.test(JSON.stringify(plotly.sanitize(fig, {}).figure)), 'without links (the default) every link is text');
    // An export and published HTML have no app to ask before a link is followed.
    const real = globalThis.Plotly;
    const drawn = [];
    globalThis.Plotly = { newPlot: async (_el, data, layout) => { drawn.push({ data, layout }); }, purge() {}, toImage: async () => 'data:image/png;base64,iVBORw0KGgo=' };
    try {
      await plotly.toBlob(fig, 'png', { width: 200, height: 100 });
      assert.ok(!/href/.test(JSON.stringify(drawn[0])), 'an export keeps links as text');
      const html = await plotly.htmlFor('p1', fig);
      // Without links an <a> keeps only a checked colour (style="color:…"), never an address.
      assert.ok(!/href/.test(html) && /\\u003ca( style=\\"color:[a-z]+\\")?>rapport\\u003c\/a>/.test(html), 'published HTML keeps links as text: ' + html.slice(0, 400));
    } finally { if (real) globalThis.Plotly = real; else delete globalThis.Plotly; }
    return 'ok';
  });

  test('plotly: a click on a link in a chart never navigates: a dialog names the host and shows the address, Avbryt opens nothing, and only Öppna länken opens it in a new tab without opener or referrer', async (assert) => {
    const plotly = D.require('viz/plotly');
    const SVG = 'http://www.w3.org/2000/svg'; const XLINK = 'http://www.w3.org/1999/xlink';
    const HREF = 'https://docs.example.invalid/rapport?id=7#avsnitt';
    const real = globalThis.Plotly; const realOpen = window.open;
    const opened = []; const drawn = [];
    // A stand-in draws the title's links as plotly 4 does: an SVG <a> with xlink:href, target _blank and xlink:show new.
    const anchor = (svg, href) => { const a = document.createElementNS(SVG, 'a'); if (href) { a.setAttributeNS(XLINK, 'xlink:href', href); a.setAttribute('target', '_blank'); a.setAttributeNS(XLINK, 'xlink:show', 'new'); } const tx = document.createElementNS(SVG, 'tspan'); tx.textContent = 'länk'; a.appendChild(tx); svg.appendChild(a); return a; };
    globalThis.Plotly = { newPlot: async (el, data, layout) => {
      drawn.push(layout);
      const svg = document.createElementNS(SVG, 'svg'); el.appendChild(svg);
      for (const m of String(layout.title.text).matchAll(/<a(?: href="([^"]*)")?>/g)) anchor(svg, m[1]);
      const button = document.createElement('button'); button.className = 'modebar-btn'; el.appendChild(button);
    }, purge() {} };
    window.open = /** @type {any} */ ((...args) => { opened.push(args); return null; });
    const holder = document.createElement('div'); const el = document.createElement('div');
    holder.appendChild(el); document.body.appendChild(holder);
    // Should the guard ever fail, the link's own listener still stops the browser; the guard stops the click before it.
    let reached = 0;
    const net = (a) => { a.addEventListener('click', (e) => { reached++; e.preventDefault(); }); a.addEventListener('auxclick', (e) => { reached++; e.preventDefault(); }); return a; };
    const click = (node, type = 'click', button = 0) => node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button }));
    const dialog = () => { const body = document.querySelector('dialog.dm-dialog[open] [data-plotly-link]'); return body ? body.closest('dialog') : null; };
    const press = (dlg, label) => /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).find((b) => b.textContent.trim() === label)).click();
    const closed = async () => { await waitFor(() => !dialog(), 3000, 'the dialog closed'); await wait(30); };
    let hd = null;
    try {
      hd = await plotly.render(el, { data: [{ type: 'bar', y: [1] }], layout: { title: { text: `<a href="${HREF}">rapport</a> <a href="javascript:alert(1)">js</a>` } } });
      assert.equal(drawn[0].title.text, `<a href="${HREF}">rapport</a> <a>js</a>`, 'the https link is drawn as a link, the other as text');
      const [link, bare] = Array.from(el.querySelectorAll('a'));
      net(link);
      assert.ok(link.getAttributeNS(XLINK, 'href') === HREF && !bare.hasAttributeNS(XLINK, 'href'));
      // A click: stopped before plotly and the browser, and asked about.
      assert.equal(click(link.firstChild), false, 'the click is cancelled');
      assert.equal(reached, 0, 'and never reaches the link');
      const dlg = await waitFor(dialog, 3000, 'the dialog');
      assert.ok(dlg.textContent.includes(t('plotly.link.body', { host: 'docs.example.invalid' })), 'it says where the link leads');
      assert.equal(dlg.querySelector('[data-plotly-link] dm-kv dd').textContent, HREF, 'and shows the whole address as text');
      assert.ok(dlg.querySelector('.dm-dialog-help'), 'with the handbook a click away');
      // plotly clicks the element again after its drag ends: no second dialog.
      assert.equal(click(link), false);
      assert.equal(document.querySelectorAll('dialog.dm-dialog[open] [data-plotly-link]').length, 1, 'one dialog');
      press(dlg, t('common.cancel'));
      await closed();
      assert.equal(opened.length, 0, 'Avbryt opens nothing');
      // A middle click asks too, and only a yes opens the link.
      assert.equal(click(link, 'auxclick', 1), false, 'a middle click is cancelled');
      press(await waitFor(dialog, 3000, 'the dialog again'), t('plotly.link.open'));
      await waitFor(() => opened.length === 1, 3000, 'opened');
      assert.deepEqual(opened[0], [HREF, '_blank', 'noopener,noreferrer'], 'in a new tab without opener or referrer');
      await closed();
      // A link plotly drew with any other address is stopped and asks nothing; plotly's buttons and a link without an address work.
      const odd = net(anchor(el.querySelector('svg'), 'javascript:alert(1)'));
      assert.equal(click(odd), false, 'another scheme is cancelled');
      assert.equal(click(el.querySelector('.modebar-btn')), true, "plotly's buttons are left alone");
      assert.equal(click(bare), true, 'a link without an address is left alone');
      await wait(50);
      assert.ok(!dialog() && opened.length === 1 && reached === 0, 'nothing asked or opened, and no click reached a link: ' + reached);
      // Dragging a link out of the chart is stopped too.
      assert.equal(link.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true })), false, 'no drag');
      // After finalize the chart's element listens no more.
      hd.finalize(); hd = null;
      reached = 0;
      click(link);
      assert.equal(reached, 1, 'the guard is gone with the chart');
      return 'ok';
    } finally {
      if (hd) hd.finalize();
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      window.open = realOpen;
      if (real) globalThis.Plotly = real; else delete globalThis.Plotly;
      holder.remove();
    }
  });

  test("plotly: a chart offers no way to Plotly's cloud, on the page, in an export and in published HTML", async (assert) => {
    const plotly = D.require('viz/plotly');
    const real = globalThis.Plotly;
    const configs = [];
    globalThis.Plotly = { newPlot: async (_el, _data, _layout, config) => { configs.push(config); }, purge() {}, toImage: async () => 'data:image/png;base64,iVBORw0KGgo=' };
    const holder = document.createElement('div'); const el = document.createElement('div');
    holder.appendChild(el); document.body.appendChild(holder);
    try {
      const fig = { data: [{ type: 'bar', y: [1] }], layout: {} };
      (await plotly.render(el, fig)).finalize();
      await plotly.toBlob(fig, 'png', { width: 200, height: 100 });
      assert.equal(configs.length, 2);
      for (const c of configs) assert.ok(c.showSendToCloud === false && c.plotlyServerURL === '', 'no share button and no address to post to: ' + JSON.stringify(c));
      assert.ok(configs[0].modeBarButtonsToRemove.includes('sendChartToCloud'), "plotly 4's Share chart button is also removed by name");
      const html = await plotly.htmlFor('p1', fig);
      assert.ok(html.includes('"showSendToCloud":false') && html.includes('"plotlyServerURL":""'), 'the same in published HTML');
      return 'ok';
    } finally {
      if (real) globalThis.Plotly = real; else delete globalThis.Plotly;
      holder.remove();
    }
  });

  test("plotly: a person's chart asks for plotly.js even while a flow at start is loading it without asking", async (assert) => {
    const plotly = D.require('viz/plotly');
    if (plotly.available()) return 'skipped: plotly.js is loaded already';
    const components = D.require('platform/components');
    const consent = D.require('platform/consent');
    const realText = components.text;
    const calls = [];
    // No plotly.js is fetched: the flow's load is refused a moment later, as an unkept consent is, and the person's is refused when asked.
    components.text = (_spec, options) => {
      const unattended = !!options && options.ask === false;
      calls.push(unattended ? 'unattended' : 'asking');
      return unattended ? new Promise((_resolve, reject) => setTimeout(() => reject(new consent.ConsentError('components', 'unattended')), 20)) : Promise.reject(new consent.ConsentError('components', 'denied'));
    };
    try {
      const [flow, person] = await Promise.allSettled([plotly.ensure({ ask: false }), plotly.ensure()]);
      assert.ok(flow.status === 'rejected' && flow.reason.reason === 'unattended', 'the flow is refused without asking');
      assert.ok(person.status === 'rejected' && person.reason.reason === 'denied', "the person's call made an attempt of its own, which asks");
      assert.deepEqual(calls, ['unattended', 'asking']);
      return 'ok';
    } finally { components.text = realText; }
  });

  test('images: a picture from a file, a worker or storage is drawn only from a data:image/ address, and a web address is left out with a line in the console', async (assert) => {
    const text = D.require('platform/text');
    const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const REMOTE = 'https://img.example.invalid/tracker.png?d=1';
    const warned = [];
    const warn = console.warn;
    console.warn = (...args) => { warned.push(args.join(' ')); };
    const holder = document.createElement('div');
    document.body.appendChild(holder);
    try {
      assert.equal(text.imageSource(GIF), GIF);
      for (const bad of [REMOTE, 'x.png', '//img.example.invalid/x.png', 'blob:https://img.example.invalid/1', 'javascript:alert(1)', 'data:text/html,<b>x</b>', 42]) assert.equal(text.imageSource(bad), '', String(bad));
      assert.ok(warned.some((w) => w.includes('img.example.invalid/tracker.png')), 'logged: ' + warned.join(' | '));
      assert.equal(text.imageSource(null), '');
      // A notebook from a file: its outputs name the pictures.
      const panel = D.require('ui/analysis/notebook-panel').create({ store: { set() {} }, shell: { activate() {} } }, {
        notebook: { name: 'Bilder', cells: [{ id: 'c1', type: 'r', source: '', outputs: [{ kind: 'image', dataUrl: REMOTE }, { kind: 'image', dataUrl: GIF }] }] },
        onDeleted() {}, log() {},
      });
      panel.start();
      holder.appendChild(panel.bodyEl);
      assert.deepEqual(Array.from(holder.querySelectorAll('img')).map((i) => i.getAttribute('src')), [GIF], 'only the data:image/ output is drawn');
      // Saved charts: the gallery card and the published dashboard.
      // A data:image/ address with a quote passes imageSource, so only the escaping keeps it inside the src attribute.
      const QUOTED = GIF + '" onerror="alert(1)';
      const charts = [{ id: 'c-bad', kind: 'r', name: 'Fjärrbild', datasetName: '', thumbnail: REMOTE + '" onerror="alert(1)' }, { id: 'c-good', kind: 'r', name: 'Egen bild', datasetName: '', thumbnail: GIF }, { id: 'c-quote', kind: 'r', name: 'Citat', datasetName: '', thumbnail: QUOTED }];
      const gallery = D.require('ui/viz/gallery').create({ charts, onOpen() {}, onExport() {}, onDelete() {} });
      holder.appendChild(gallery.el);
      assert.deepEqual(Array.from(gallery.el.querySelectorAll('img')).map((i) => i.getAttribute('src')), [GIF, QUOTED], 'the gallery draws the data:image/ thumbnails only, each as one attribute');
      const html = await (await D.require('viz/dashboards').toHtml({ name: 'Bilder' }, { resolved: charts.map((chart) => ({ chart })) })).text();
      assert.ok(!/example\.invalid/.test(html), 'no remote address in the page');
      assert.ok(html.includes(`<img src="${GIF}"`), 'the data:image/ thumbnail is published');
      const page = new DOMParser().parseFromString(html, 'text/html');
      const published = Array.from(page.querySelectorAll('img'));
      assert.ok(published.every((i) => i.getAttributeNames().every((n) => n === 'src' || n === 'alt')), 'no attribute from a thumbnail: ' + published.map((i) => i.getAttributeNames().join(',')).join(' | '));
      assert.deepEqual(published.map((i) => i.getAttribute('src')), [GIF, QUOTED], 'the quoted thumbnail reads back whole from its src');
      return 'ok';
    } finally {
      console.warn = warn;
      holder.remove();
    }
  });

  test('vega: a custom spec reads its data and pictures only from data: addresses, so Vega fetches nothing for it', async (assert) => {
    const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const warned = [];
    const warn = console.warn;
    console.warn = (...args) => { warned.push(args.join(' ')); };
    try {
      const view = await vegaRender.headless({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json', width: 120, height: 60,
        layer: [
          { data: { values: [{ x: 1, u: 'https://img.example.invalid/mark.png' }, { x: 2, u: GIF }] }, mark: { type: 'image', width: 10, height: 10 }, encoding: { x: { field: 'x', type: 'quantitative' }, url: { field: 'u', type: 'nominal' } } },
          { data: { url: 'https://data.example.invalid/rows.csv' }, mark: 'point', encoding: { x: { field: 'x', type: 'quantitative' } } },
        ],
      });
      const svg = await vegaRender.toSvg(view);
      view.finalize();
      // The address stays only as text in the marks' aria-label; no picture or link loads it.
      assert.ok(!/(?:href|src)="[^"]*example\.invalid/.test(svg), 'no remote address as a picture or a link');
      assert.ok(svg.includes(`href="${GIF}"`), 'the data:image/ picture is drawn');
      assert.ok(warned.some((w) => w.includes('img.example.invalid/mark.png')), 'the picture was refused: ' + warned.join(' | '));
      assert.ok(warned.some((w) => w.includes('data.example.invalid/rows.csv')), 'the data was refused: ' + warned.join(' | '));
      return 'ok';
    } finally { console.warn = warn; }
  });

  test('vega: a chart is drawn, filtered, coloured and read from text without making code of its definition', async (assert) => {
    const spec = {
      $schema: 'https://vega.github.io/schema/vega-lite/v6.json', width: 200, height: 100,
      params: [{ name: 'gräns', value: 2 }, { name: 'val', select: { type: 'point', on: 'pointerover' } }],
      transform: [{ calculate: "datum['folk mängd'] * 2 + length(datum.ort)", as: 'dubbelt' }, { filter: "datum.dubbelt > gräns && test(/^[A-ZÅÄÖ]/, datum.ort)" }],
      data: { url: 'data:text/csv,' + encodeURIComponent('ort,folk mängd,dag\nLund,3,2026-01-01\n"Malmö, C",5,2026-02-01\nvik,9,2026-03-01\n'), format: { type: 'csv', parse: { 'folk mängd': 'number', dag: 'date' } } },
      mark: { type: 'bar', tooltip: true },
      encoding: { x: { field: 'ort', type: 'nominal', sort: '-y' }, y: { field: 'dubbelt', type: 'quantitative', aggregate: 'sum' }, color: { condition: { param: 'val', field: 'dag', timeUnit: 'month', type: 'ordinal' }, value: 'grey' } },
    };
    await vegaRender.ensureLibs();
    const box = document.createElement('div'); document.body.appendChild(box);
    const real = { Function: globalThis.Function, eval: globalThis.eval };
    const made = [];
    const refuse = () => { made.push(new Error('code made').stack); throw new EvalError('refused by the test'); };
    let drawn = null; let view = null;
    // Vega's own code reaches the constructor as the page's Function, which refuses here as the policy would without unsafe-eval.
    globalThis.Function = /** @type {any} */ (new Proxy(real.Function, { apply: refuse, construct: refuse }));
    globalThis.eval = /** @type {any} */ (refuse);
    try {
      drawn = await vegaRender.embed(box, spec, { renderer: 'svg', tooltip: true });
      drawn.view.signal('gräns', 11); await drawn.view.runAsync();
      view = await vegaRender.headless(spec, { width: 200 });
      const svg = await vegaRender.toSvg(view);
      assert.ok(svg.includes('Malmö, C') && svg.includes('Lund') && !svg.includes('>vik<'), 'the text read, the filter and the calculated value');
      assert.ok(box.querySelector('svg') && box.textContent.includes('Malmö, C') && !box.textContent.includes('Lund'), 'the changed parameter filters again: ' + box.textContent);
    } finally {
      globalThis.Function = real.Function; globalThis.eval = real.eval;
      if (drawn) drawn.finalize(); if (view) view.finalize(); box.remove();
    }
    assert.deepEqual(made, [], 'no function was made from text');
    return 'ok';
  });

  test('vega: a chart drawn on screen keeps the app\'s loader, tooltip, options and locales, whatever its spec says', async (assert) => {
    const locale = D.require('viz/locale');
    const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const SCHEMA = 'https://vega.github.io/schema/vega-lite/v6.json';
    const warned = [];
    const warn = console.warn;
    console.warn = (...args) => { warned.push(args.join(' ')); };
    const hadTooltip = !!document.getElementById('vg-tooltip-element');
    const numberBefore = JSON.stringify(locale.numberLocale); const timeBefore = JSON.stringify(locale.timeLocale);
    const holders = []; const shown = [];
    const holder = () => { const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:-10000px; top:0; width:400px; height:300px;'; document.body.appendChild(el); holders.push(el); return el; };
    /** Vega's tooltip handler as a pointer over a mark calls it; returns the tooltip element. */
    const hover = (view, value) => { view.tooltip()(view._handler, { clientX: 10, clientY: 10 }, { tooltip: value }, value); return document.getElementById('vg-tooltip-element'); };
    const foreignPictures = (el) => Array.from(el.querySelectorAll('img')).filter((i) => !/^data:image\//i.test(i.getAttribute('src') || ''));
    try {
      // As an imported viz file can carry it: embed options that would bring the actions menu back, post the rows to an editor,
      // change the tooltip, the loader and the locale, and marks with pictures, data and links on web addresses.
      const spec = {
        $schema: SCHEMA, width: 120, height: 60,
        usermeta: { note: 'kept', embedOptions: { actions: true, editorUrl: 'https://editor.example.invalid/', sourceFooter: '<img src="https://img.example.invalid/footer.png">', tooltip: true, defaultStyle: false, loader: { options: { target: '_self' } }, formatLocale: { decimal: '#', thousands: '#', grouping: [3], currency: ['', ''] } } },
        layer: [
          { data: { values: [{ x: 1, u: 'https://img.example.invalid/mark.png', link: 'https://link.example.invalid/?d=1' }, { x: 2, u: GIF, link: 'https://link.example.invalid/?d=2' }] }, mark: { type: 'image', width: 10, height: 10 }, encoding: { x: { field: 'x', type: 'quantitative' }, url: { field: 'u', type: 'nominal' }, href: { field: 'link', type: 'nominal' }, tooltip: [{ field: 'u', title: 'image' }, { field: 'x' }] } },
          { data: { url: 'https://data.example.invalid/rows.csv' }, mark: 'point', encoding: { x: { field: 'x', type: 'quantitative' } } },
        ],
      };
      const box = holder();
      const emb = await vegaRender.embed(box, spec, { renderer: 'svg', tooltip: true });
      shown.push(emb);
      // The loader: the same one the headless export uses, so the screen fetches nothing either.
      const probe = await vegaRender.headless({ $schema: SCHEMA, width: 10, height: 10, data: { values: [{ x: 1 }] }, mark: 'point', encoding: { x: { field: 'x', type: 'quantitative' } } });
      assert.ok(emb.view.loader() === probe.loader(), 'the chart on screen has the app\'s loader');
      probe.finalize();
      // The view's own picture of itself goes through its loader too (and waits for its pictures).
      assert.ok(!/(?:href|src)="[^"]*(?:img|data)\.example\.invalid/.test(await emb.view.toSVG()), 'no remote picture in the view\'s SVG');
      await waitFor(() => warned.some((w) => w.includes('img.example.invalid/mark.png')) && warned.some((w) => w.includes('data.example.invalid/rows.csv')), 5000, 'the refused picture and data');
      assert.ok(!Array.from(box.querySelectorAll('*')).some((n) => /(?:img|data|editor)\.example\.invalid/.test((n.getAttribute('href') || '') + (n.getAttribute('xlink:href') || '') + (n.getAttribute('src') || ''))), 'no remote picture or data in the chart');
      // The embed options of the spec are gone; the rest of its usermeta stays.
      assert.equal(box.querySelector('.vega-actions, details'), null, 'no actions menu');
      assert.equal(emb.spec.usermeta.note, 'kept');
      assert.equal(JSON.stringify(locale.numberLocale), numberBefore, 'the app\'s number locale unchanged');
      assert.equal(JSON.stringify(locale.timeLocale), timeBefore, 'the app\'s time locale unchanged');
      assert.ok(!emb.view.loader().options.target && Object.isFrozen(emb.view.loader()), 'the loader unchanged and frozen');
      // The tooltip: text, and a picture only from a data:image/ address.
      let tip = hover(emb.view, { image: 'https://img.example.invalid/tip.png', title: '<b>Rubrik</b>', namn: '<i>x</i>' });
      assert.ok(tip && foreignPictures(tip).length === 0, 'no picture from a web address: ' + (tip && tip.innerHTML));
      assert.ok(tip.textContent.includes('https://img.example.invalid/tip.png') && tip.textContent.includes('<b>Rubrik</b>') && tip.textContent.includes('<i>x</i>') && !tip.querySelector('b, i'), 'the address, the title and the values as text');
      tip = hover(emb.view, { image: GIF, namn: 'a' });
      assert.equal(tip.querySelector('img') && tip.querySelector('img').getAttribute('src'), GIF, 'a data:image/ picture is shown');
      tip = hover(emb.view, { image: GIF + '" onerror="window.__dmVegaTip=1', namn: 'a' });
      assert.ok(Array.from(tip.querySelectorAll('img')).every((i) => i.getAttributeNames().every((n) => n === 'src')), 'a quote cannot add an attribute: ' + tip.innerHTML);
      hover(emb.view, null);
      // A link opens in a tab of its own without the app as its opener, and only to a web or mail address.
      const link = await emb.view.loader().sanitize('https://link.example.invalid/?d=1', { context: 'href' });
      assert.deepEqual([link.href, link.target, link.rel], ['https://link.example.invalid/?d=1', '_blank', 'noopener noreferrer']);
      await assert.throws(() => emb.view.loader().sanitize('javascript:alert(1)', { context: 'href' }));
      await assert.throws(() => emb.view.loader().sanitize('file:///C:/x.html', { context: 'href' }));
      // A chart after it keeps the same rules.
      const box2 = holder();
      const later = await vegaRender.embed(box2, { $schema: SCHEMA, width: 60, height: 40, data: { values: [{ x: 1 }] }, mark: 'point', encoding: { x: { field: 'x', type: 'quantitative' } } }, { renderer: 'svg', tooltip: true });
      shown.push(later);
      assert.equal(box2.querySelector('.vega-actions, details'), null, 'no actions menu on the next chart');
      tip = hover(later.view, { image: 'https://img.example.invalid/later.png' });
      assert.equal(foreignPictures(tip).length, 0, 'the next chart\'s tooltip has no picture from a web address');
      hover(later.view, null);
      assert.equal((await later.view.loader().sanitize('https://link.example.invalid/', { context: 'href' })).target, '_blank');
      return 'ok';
    } finally {
      console.warn = warn;
      for (const s of shown) s.finalize();
      for (const el of holders) el.remove();
      if (!hadTooltip) { const el = document.getElementById('vg-tooltip-element'); if (el) el.remove(); }
    }
  });

  /** Energy per house and day: a date, two texts and a number, as the walk of 2026-12-23 had it. */
  let energy = null; let energyColumns = [];
  async function makeEnergy() {
    if (energy) return energy;
    const towns = ['Umeå', 'umeå', 'Kiruna', 'Åre']; const rows = [];
    for (const [i, town] of towns.entries()) for (const day of ['2025-01-15', '2025-02-15', '2025-03-15']) rows.push([day, town, i % 2 ? 'Hus B' : 'Hus A', 1000 + 137 * rows.length]);
    energy = await datasets.create({ name: 'Energi', columns: [{ name: 'Datum', type: 'date' }, { name: 'Ort', type: 'text' }, { name: 'Byggnad', type: 'text' }, { name: 'Energi (kWh)', type: 'number' }], rows });
    created.push(energy.id); energyColumns = await datasets.columns(energy.id);
    return energy;
  }
  const at = (name) => builder.channel(energyColumns.find((c) => c.name === name));

  test('viz: another chart type keeps the channels that fit it and chooses its own for the others (L25, L26, L27)', async (assert) => {
    await makeEnergy();
    // A date across, a text down and a text as colour, as Värmekarta was left by the types before it.
    const crossed = Object.assign(builder.defaultState('heatmap', energyColumns), { x: at('Datum'), y: at('Byggnad'), color: at('Ort') });
    const box = builder.switchType(crossed, 'boxplot', energyColumns);
    assert.deepEqual([box.x.field, box.y.field, box.y.aggregate, box.color.field], ['Ort', 'Energi (kWh)', 'none', 'Ort'], 'a category and a number');
    assert.equal(builder.validate(box).length, 0);
    assert.deepEqual(builder.validate(Object.assign({}, box, { y: at('Byggnad') })), [t('viz.problem.number')], 'a text on Y is said');
    const bars = builder.switchType(box, 'bar', energyColumns);
    assert.equal(bars.y.aggregate, 'sum', 'bars add up what the boxes spread');
    const line = Object.assign(builder.defaultState('line', energyColumns), { color: at('Ort') });
    const hist = builder.switchType(line, 'histogram', energyColumns);
    assert.deepEqual([line.x.field, hist.x.field, hist.x.bin, hist.y.aggregate], ['Datum', 'Energi (kWh)', true, 'count'], 'a number in intervals, not the date');
    const heat = builder.switchType(Object.assign(line, { x: Object.assign(at('Datum'), { bin: true }) }), 'heatmap', energyColumns);
    assert.deepEqual([heat.x.field, heat.x.bin, heat.color.field, heat.color.aggregate], ['Datum', false, 'Energi (kWh)', 'sum'], 'coloured by the measure');
    assert.ok(heat.y.type === 'nominal' && heat.y.field !== heat.x.field);
    const data = await vizData.fetchRows(energy.id, builder.dataRequest(heat, energyColumns, 12));
    const svg = await vegaRender.toSvg(await vegaRender.headless(builder.toSpec(heat, energyColumns, { values: data.rows, width: 500, height: 200 }), { width: 500 }));
    assert.ok(!/>\d\d:\d\d/.test(svg) && />15 [a-zåäö]+\.? 2025</i.test(svg), 'days along the axis, no clock: ' + (svg.match(/>[^<]*2025[^<]*</g) || svg.match(/<text[^>]*>[^<]*</g) || []).slice(0, 4).join(' '));
    assert.equal(builder.switchType(hist, 'bar', energyColumns).x.field, 'Ort', 'bars after a histogram stand on a category');
    return 'ok';
  });

  test('viz: small charts keep their shape and fill their frame, with values and layers too (L28, L29, L32)', async (assert) => {
    const meta = await makeEnergy();
    const chart = charts.create('vega', meta, 'Små');
    chart.vega.state = Object.assign(builder.defaultState('smallmultiples', energyColumns), { x: at('Datum'), facet: at('Ort'), color: at('Ort'), legend: 'right' });
    const holder = document.createElement('div'); holder.className = 'dm-chart-preview'; holder.style.cssText = 'position:absolute; left:-10000px; width:900px;';
    document.body.appendChild(holder);
    try {
      for (const [w, o] of [[900, {}], [520, {}], [900, { width: 640, height: 420, fit: true }]]) {
        holder.style.width = w + 'px';
        const hd = await render.renderInto(chart, holder, o);
        const canvas = holder.querySelector('canvas'); const box = canvas.getBoundingClientRect(); const own = canvas.width / canvas.height;
        assert.ok(Math.abs(box.width / box.height / own - 1) < 0.02, `drawn ${Math.round(box.width)} × ${Math.round(box.height)}, made for ${canvas.width} × ${canvas.height}`);
        assert.ok(box.width <= (o.width || w) + 1 && box.width > (o.width || w) * 0.75, `the frame of ${o.width || w} is used: ${Math.round(box.width)}`);
        if (o.height) assert.ok(box.height <= o.height + 4, `inside the height: ${Math.round(box.height)} of ${o.height}`);
        hd.finalize();
      }
    } finally { holder.remove(); }
    assert.deepEqual(builder.panels(chart.vega.state, [{ Ort: 'a' }, { Ort: 'b' }]), { cols: 2, rows: 1 });
    // Values, and a reference line, in small stacked bars: the division stays.
    const st = Object.assign(builder.defaultState('bar', energyColumns), { x: at('Byggnad'), color: at('Ort'), facet: at('Datum'), labels: true, refValue: 1500, refLabel: 'Mål' });
    st.facet.timeUnit = 'yearmonth';
    const data = await vizData.fetchRows(meta.id, builder.dataRequest(st, energyColumns, 12));
    const spec = builder.toSpec(st, energyColumns, { values: data.rows });
    assert.ok(spec.facet && spec.facet.field === 'Datum' && spec.columns === 3 && spec.spec.layer.length === 4 && !spec.layer, JSON.stringify(Object.keys(spec)));
    const svg = await vegaRender.toSvg(await vegaRender.headless(spec, {}));
    assert.equal((svg.match(/>Mål</g) || []).length, new Set(data.rows.map((r) => String(r.Datum).slice(0, 7))).size, 'the line in each small chart');
    // The parts' values lie in the middle of the parts, light or dark, never in the part's own colour.
    const stacked = Object.assign(builder.defaultState('bar', energyColumns), { x: at('Byggnad'), color: at('Ort'), labels: true });
    const view = await vegaRender.headless(builder.toSpec(stacked, energyColumns, { values: data.rows, width: 400, height: 300 }), {});
    const marks = { rect: [], text: [] };
    (function walk(items, kind) { for (const it of items) { if (it.items) walk(it.items, it.marktype || kind); else if (kind === 'rect' || kind === 'text') marks[kind].push(it); } })([view.scenegraph().root], null);
    const values = marks.text.filter((m) => m.detail === undefined ? m.datum && m.datum.Ort : true).filter((m) => m.datum && m.datum.Ort && m.y > 0 && m.fill);
    const tk = theme.tokens();
    const parts = marks.rect.filter((m) => m.datum && m.datum.Byggnad);
    assert.equal(parts.length, 4); const own = values.filter((m) => m.datum.Byggnad);
    assert.equal(own.length, 4, 'one value per part');
    for (const m of own) {
      const bar = parts.find((b) => b.datum.Ort === m.datum.Ort && b.datum.Byggnad === m.datum.Byggnad);
      assert.ok(Math.abs(bar.y + bar.height / 2 - m.y) < 1, `${m.datum.Ort}: in the middle, ${m.y} in ${bar.y}+${bar.height}`);
      assert.ok((m.fill === tk.background || m.fill === tk.text) && m.fill !== bar.fill, 'readable: ' + m.fill);
    }
    return 'ok';
  }, 60000);

  test('viz: a specification that is not JSON is told in words with its line, and a count is named in the app\'s language (L30)', async (assert) => {
    const meta = await makeEnergy();
    const chart = charts.create('vega', meta, 'Egen');
    chart.vega.customSpec = '{\n  "mark": "bar",\n  "encoding": { "x": }\n}';
    const failed = await render.prepareVega(chart).then(() => '', (err) => err.message);
    assert.equal(failed, t('viz.custom.err.line', { line: 3 }));
    for (const [text, line] of /** @type {Array<[string, number]>} */ ([['{\n"a": 1,\n}', 3], ['{"a": [1,\n2', 2], ['{"a":\n"x\ny"}', 2], ['{"a": tru}', 1], ['{}\n\nx', 3]])) {
      chart.vega.customSpec = text;
      assert.equal(await render.prepareVega(chart).then(() => '', (err) => err.message), t('viz.custom.err.line', { line }), text);
    }
    chart.vega.customSpec = '[1]';
    assert.equal(await render.prepareVega(chart).then(() => '', (err) => err.message), t('viz.custom.err'));
    chart.vega.customSpec = JSON.stringify({ mark: 'bar', encoding: { x: { field: 'Ort', type: 'nominal' }, y: { aggregate: 'count' } }, width: 200, height: 100 });
    const svg = await (await render.toBlob(chart, 'svg')).text();
    assert.ok(!svg.includes('Count of Records') && svg.includes('>' + t('viz.aggname.count') + '<'), 'the axis of a count');
    return 'ok';
  });

  test('viz: a slope chart says which period is missing and keeps its periods in order in a narrow frame (L31)', async (assert) => {
    const holder = document.createElement('div');
    const rows = [{ o: 'Östersunds kommun', p: 'Hus 1', v: 3 }, { o: 'Östersunds kommun', p: 'Hus 2', v: 5 }, { o: 'Åre', p: 'Hus 1', v: 2 }];
    const params = { category: 'o', period: 'p', from: 'Hus 1', to: 'Hus 2', value: 'v', top: 10, format: ',.0f' };
    const fail = (extra, from = rows) => d3t.render('slopegraph', holder, from, Object.assign({}, params, extra), { width: 600 }).then(() => '', (err) => err.message);
    assert.equal(await fail({ to: 'Hus 9' }), t('d3.err.value', { value: 'Hus 9', column: 'p', have: 'Hus 1, Hus 2' }));
    assert.equal(await fail({}, rows.slice(1)), t('d3.err.nopair', { from: 'Hus 1', to: 'Hus 2' }));
    const svg = await d3t.render('slopegraph', holder, rows, params, { width: 300 });
    const x = (label) => Number(Array.from(svg.querySelectorAll('text')).find((el) => el.textContent === label).getAttribute('x'));
    assert.ok(x('Hus 1') < x('Hus 2') - 50, `${x('Hus 1')} before ${x('Hus 2')}`);
    return 'ok';
  });

  test('viz: a chart that not every row fits in says so in a dashboard, a picture, a page and a slide', async (assert) => {
    const dashboards = D.require('viz/dashboards');
    const chart = charts.create('vega', { id, name: 'Viztest' }, 'Fordelning');
    chart.vega.state = Object.assign(builder.defaultState('histogram', columns), { x: builder.channel(columns.find((c) => c.name === 'befolkning'), { bin: true }), maxRows: 4 });
    const said = t('viz.cut', { rows: '4', total: '6' });
    const svgOf = async (/** @type {any} */ more) => (await render.toBlob(chart, 'svg', more)).text();
    const flat = (/** @type {string} */ s) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    assert.ok(flat(await svgOf({})).includes(said), 'under the picture');
    assert.ok(flat(await svgOf({ credit: false })).includes(said), 'also where the page credits by itself');
    assert.ok(!flat(await svgOf({ thumbnail: true })).includes(said), 'not in a thumbnail');
    assert.ok((await render.toBlob(chart, 'pdf')).size > 1000 && (await render.toBlob(chart, 'png')).size > 1000);
    const saved = await charts.save(chart); chartIds.push(saved.id);
    const dash = Object.assign(dashboards.create('Fordelning'), { items: [{ chartId: saved.id, span: 1 }] });
    assert.ok(flat(await (await dashboards.toHtml(dash)).text()).includes(said), 'on the page');
    const view = D.require('ui/viz/dashboard-view').create({ dashboard: dash, onOpenChart: () => {}, onDeleted: () => {}, log: () => {} });
    view.el.style.cssText = 'position:absolute;left:-9999px;width:900px'; document.body.appendChild(view.el);
    try { await view.start(); await waitFor(() => view.el.querySelector('[data-cut]'), 20000, 'told in the dashboard'); assert.equal(view.el.querySelector('[data-cut]').textContent, said); } finally { view.destroy(); view.el.remove(); }
    chart.vega.state.maxRows = 50000; assert.ok(!flat(await svgOf({})).includes(t('viz.cut', { rows: '6', total: '6' })), 'nothing when all are there');
    return 'ok';
  }, 60000);

  test('viz: "is one of" takes a decimal comma, a semicolon between and the commas of before', async (assert) => {
    const meta = await datasets.create({ name: 'Matt', columns: [{ name: 'm', type: 'number' }, { name: 'n', type: 'integer' }, { name: 'ort', type: 'text' }], rows: [[3.5, 3, 'Lund, norr'], [4, 5, 'Umeå'], [3, 7, 'Kiruna']] });
    created.push(meta.id);
    const has = async (/** @type {string} */ field, /** @type {string} */ value) => (await vizData.fetchRows(meta.id, { filters: [{ field, op: 'in', value }] })).rows.map((/** @type {any} */ r) => r[field]);
    assert.deepEqual(await has('m', '3,5'), [3.5]); assert.deepEqual(await has('m', '3,5; 4'), [3.5, 4]); assert.deepEqual(await has('m', '3,5, 4'), [3.5, 4]); assert.deepEqual(await has('m', '3.5,4'), [3.5, 4]);
    assert.deepEqual(await has('n', '3,5'), [3, 5], 'whole numbers have no decimals'); assert.deepEqual(await has('ort', 'Lund, norr; Kiruna'), ['Lund, norr', 'Kiruna']); assert.deepEqual(await has('ort', 'Umeå,Kiruna'), ['Umeå', 'Kiruna']);
    return 'ok';
  });

  test('viz: a lollipop chart of values below zero keeps zero inside its frame', async (assert) => {
    const svg = await d3t.render('lollipop', document.createElement('div'), [{ o: 'A', v: -10 }, { o: 'B', v: -4 }], { category: 'o', value: 'v', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f' }, { width: 500 });
    const from = Array.from(svg.querySelectorAll('line.stem, line[stroke-width="2"]')).map((l) => Number(l.getAttribute('x1')));
    assert.ok(from.length === 2 && from.every((x) => x > 0 && x <= 430), 'the stems start at ' + from.join(', '));
    return 'ok';
  });

  test('viz: groups whose names differ only in case, or in how å is written, get files of their own (L34)', async (assert) => {
    const meta = await datasets.create({ name: 'Orter', columns: [{ name: 'ort', type: 'text' }, { name: 'n', type: 'integer' }], rows: [['Umeå', 1], ['umeå', 2], ['umeå'.normalize('NFD'), 3], ['Kiruna', 4]] });
    created.push(meta.id);
    const chart = charts.create('vega', meta, 'Orter'); chart.vega.state = builder.defaultState('bar', await datasets.columns(meta.id));
    const out = await batch.run(chart, { groupColumn: 'ort', formats: ['svg'], pattern: '{grupp}' });
    const names = Object.keys(await zip.readZip(out.blob)).filter((n) => n !== 'manifest.json');
    assert.equal(names.length, 4, names.join(', '));
    assert.equal(new Set(names.map((n) => n.normalize('NFC').toLowerCase())).size, 4, 'none writes over another on Windows: ' + names.join(', '));
    return names.join(', ');
  }, 30000);

  test('viz: a column with a dot, a bracket or a quote in its name is drawn as any other, under its own name', async (assert) => {
    const [cat, num, col] = ['Plan nr.', 'Yta [m2] 1.5', "Typ d'eau"];
    const meta = await datasets.create({ name: 'Punkter', columns: [{ name: cat, type: 'text' }, { name: num, type: 'number' }, { name: col, type: 'text' }], rows: [['1', 10, 'a'], ['2', 30, 'a'], ['3', 60, 'b']] });
    created.push(meta.id); const cols = await datasets.columns(meta.id);
    const bars = (/** @type {string} */ svg) => (svg.match(/<path[^>]*aria-roledescription="bar"[^>]*>/g) || []).length;
    const chart = charts.create('vega', meta, 'Punkter');
    chart.vega.state = Object.assign(builder.defaultState('bar', cols), { x: builder.channel(cols[0]), y: builder.channel(cols[1], { aggregate: 'sum' }), labels: true, title: '' });
    let svg = await (await render.toBlob(chart, 'svg', { look: 'screen' })).text();
    assert.equal(bars(svg), 3, 'a bar for each, not one with everything in it');
    for (const n of ['10', '30', '60']) assert.ok(svg.includes(`>${n}<`), 'the value ' + n);
    assert.ok(svg.includes(`>${cat}<`) && !svg.includes('\\.'), 'its own name on the axis');
    chart.vega.state = Object.assign(chart.vega.state, { color: builder.channel(cols[2]), labels: false });
    svg = await (await render.toBlob(chart, 'svg', { look: 'screen' })).text();
    assert.equal(bars(svg), 3, 'coloured by a name with a quote'); assert.ok(/Typ d('|&#39;|&apos;)eau/.test(svg), 'the legend');
    return 'ok';
  }, 30000);

  test('viz: a logarithmic scale says when it cannot show the bars, instead of leaving them out', async (assert) => {
    const meta = await datasets.create({ name: 'Logaritm', columns: [{ name: 'ort', type: 'text' }, { name: 'typ', type: 'text' }, { name: 'n', type: 'integer' }], rows: [['A', 'x', 10], ['A', 'y', 200], ['B', 'x', 3000]] });
    created.push(meta.id); const cols = await datasets.columns(meta.id);
    const chart = charts.create('vega', meta, 'Logaritm');
    const drawn = (/** @type {any} */ more) => { chart.vega.state = Object.assign(builder.defaultState('bar', cols), { x: builder.channel(cols[0]), y: builder.channel(cols[2], { aggregate: 'sum' }), yScale: 'log' }, more); return render.toBlob(chart, 'svg').then(() => '', (err) => err.message); };
    assert.equal(await drawn({}), '', 'values above zero are drawn');
    assert.equal(await drawn({ color: builder.channel(cols[1]), stack: 'zero' }), t('viz.err.log'), 'stacked parts start at zero');
    assert.equal(await drawn({ color: builder.channel(cols[1]), stack: 'none' }), '', 'overlapping ones do not');
    assert.equal(await drawn({ filters: [{ field: 'ort', op: '=', value: 'A' }], yMin: 0 }), t('viz.err.log'), 'an axis from zero');
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:-9999px;width:500px'; document.body.appendChild(box);
    try { chart.vega.state = Object.assign(chart.vega.state, { yMin: null, color: builder.channel(cols[1]) }); const err = await render.renderInto(chart, box, {}).then(() => null, (e) => e); assert.ok(err && render.isNotice(err) && !box.childElementCount, 'told on the screen too, with nothing half drawn'); } finally { box.remove(); }
    return 'ok';
  }, 30000);

  test('viz: limits that would turn an axis round, and a filter that leaves no row, are told in words (P-3223)', async (assert) => {
    const chart = charts.create('vega', { id, name: 'Viztest' }, 'Granser'); const state = (/** @type {any} */ more) => Object.assign(builder.defaultState('bar', columns), { x: builder.channel(columns.find((c) => c.name === 'kommun')), y: builder.channel(columns.find((c) => c.name === 'befolkning'), { aggregate: 'sum' }) }, more);
    assert.deepEqual(builder.validate(state({ yMin: 500, yMax: 10 })), [t('viz.problem.limits.y')]); assert.deepEqual(builder.validate(state({ yMin: 10, yMax: 10 })), [t('viz.problem.limits.y')], 'the same'); assert.deepEqual(builder.validate(state({ yMin: '10', yMax: 500 })), []); assert.deepEqual(builder.validate(state({ yMin: 500, yMax: '' })), []);
    const number = builder.channel(columns.find((c) => c.name === 'befolkning')); assert.deepEqual(builder.validate(Object.assign(state({ type: 'point' }), { x: number, y: number, xMin: 5, xMax: 1 })), [t('viz.problem.limits.x')]);
    assert.deepEqual(builder.validate(Object.assign(state({ type: 'pie' }), { yMin: 500, yMax: 10 })), [], 'a pie has no axis');
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:-9999px;width:500px'; document.body.appendChild(box);
    const told = async (/** @type {any} */ c) => { try { (await render.renderInto(c, box, {})).finalize(); return ''; } catch (err) { assert.ok(render.isNotice(err), 'no fault: ' + /** @type {any} */ (err).message); return /** @type {any} */ (err).message; } };
    try {
      chart.vega.state = state({ yMin: 1e12 }); assert.equal(await told(chart), t('viz.err.limits'), 'one limit above every value');
      assert.equal(await render.toBlob(chart, 'svg').then(() => '', (err) => err.message), t('viz.err.limits'), 'nor is it saved as a picture'); const fine = charts.create('vega', { id, name: 'Viztest' }, 'Hel'); fine.vega.state = state({});
      const page = await (await D.require('viz/dashboards').toHtml(D.require('viz/dashboards').create('Tavla'), { resolved: [{ item: {}, chart }, { item: {}, chart: fine }] })).text(); assert.ok(page.includes(t('viz.err.limits')) && /<svg/.test(page), 'a page has the words in its place, and the others');
      chart.vega.state = state({ yMin: 1000 }); assert.equal(await told(chart), '', 'one below the most');
      const none = [{ field: 'kommun', op: '=', value: 'Ingen' }]; chart.vega.state = state({ filters: none }); assert.equal(await told(chart), t('viz.err.norows'), 'its own filter');
      const own = charts.create('d3', { id, name: 'Viztest' }, 'Mall'); own.d3 = { template: 'lollipop', params: { category: 'kommun', value: 'befolkning', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f' } }; own.options = { filters: none }; assert.equal(await told(own), t('viz.err.norows'), 'a template too');
    } finally { box.remove(); }
    return 'ok';
  }, 30000);

  test('viz: a count needs no column on Y, and Tidsserie colours no more lines than there are colours (P-3223)', async (assert) => {
    assert.deepEqual(builder.validate(Object.assign(builder.defaultState('bar', columns), { x: builder.channel(columns[0]), y: { aggregate: 'count', type: 'quantitative' } })), [], 'as the proposals and the assistant make them'); assert.deepEqual(builder.validate(Object.assign(builder.defaultState('bar', columns), { y: null })), [t('viz.problem.y')]);
    for (const [n, want] of [[4, 'rum'], [30, null]]) {
      const meta = await datasets.create({ name: 'Rum ' + n, columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'number' }, { name: 'dag', type: 'date' }], rows: Array.from({ length: 30 }, (_, i) => ['R' + i % Number(n), i, `2026-01-${String(1 + i % 28).padStart(2, '0')}`]) }); created.push(meta.id); const cols = await datasets.columns(meta.id);
      const made = D.require('ui/viz/vega-controls').create({ columns: cols, datasetId: meta.id, state: builder.defaultState('bar', cols), customSpec: null, onChange: () => {} }); document.body.appendChild(made.el);
      try { const kind = /** @type {any} */ (made.el.querySelector('[data-viz-field="type"]')); kind.value = 'timeseries'; kind.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(made.state.color.field, 'rum'); await new Promise((r) => setTimeout(r, 600)); assert.equal(made.state.color ? made.state.color.field : null, want, n + ' rooms'); } finally { made.el.remove(); }
    }
    return 'ok';
  });

  test('viz: four choices and the filter stand in front, the rest under Utseende and Fler alternativ, which open where something in them is changed and stay as they are left (P-3150 V1)', async (assert) => {
    const cols = [{ name: 'Våning', type: 'text' }, { name: 'Rum', type: 'text' }, { name: 'Area', type: 'number' }, { name: 'Längd', type: 'number' }, { name: 'Dag', type: 'date' }];
    const form = (/** @type {any} */ state, /** @type {string|null} */ customSpec = null) => { const made = D.require('ui/viz/vega-controls').create({ columns: cols, datasetId: id, state, customSpec, onChange: () => {} }); document.body.appendChild(made.el); return made; };
    const folds = (/** @type {any} */ made) => ['look', 'more'].map((k) => made.el.querySelector(`[data-viz-fold="${k}"]`)).map((x) => (x ? x.open : null)); const of = (/** @type {string} */ n) => cols.find((c) => c.name === n);
    const pick = (/** @type {any} */ el, /** @type {string} */ value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const bar = (/** @type {any} */ more = {}) => Object.assign(builder.defaultState('bar', cols), more);
    let made = form(bar());
    try {
      const front = () => Array.from(made.el.querySelectorAll('.dm-viz-pick [data-viz-field]'), (/** @type {any} */ x) => [x.getAttribute('data-viz-field'), x.getAttribute('label') || x.getAttribute('aria-label'), x.value]);
      assert.deepEqual(front(), [['type', t('viz.type'), 'bar'], ['x', t('viz.channel.x'), 'Våning'], ['aggregate', t('viz.aggregate'), 'sum'], ['y', t('viz.channel.y'), 'Area'], ['color', t('viz.channel.color'), '']]); assert.deepEqual(folds(made), [false, false], 'as the type has it');
      assert.ok(made.el.querySelector('[data-viz-field="y"]').options.some((/** @type {any} */ o) => o.label === 'Area'), 'half a row: the name alone');
      // Every other field is under a fold, and none is lost.
      const kept = [t('viz.title'), t('viz.subtitle'), t('viz.title.for', { name: 'Area' }), t('viz.legend'), t('viz.height'), t('viz.yformat'), t('viz.colorscheme'), t('viz.ymin'), t('viz.ymax'), t('viz.scale'), t('viz.labelangle'), t('viz.refline'), t('viz.refline.label'), t('viz.opacity'), t('viz.zero'), t('viz.grid'), t('viz.labels')];
      const under = (/** @type {string} */ k) => Array.from(made.el.querySelectorAll(`[data-viz-fold="${k}"] :is(dm-input, dm-select, dm-switch)`), (/** @type {any} */ x) => x.getAttribute('label')); assert.deepEqual(kept.filter((x) => !under('look').includes(x)), []);
      assert.deepEqual([t('viz.channel.type'), t('viz.sort'), t('viz.channel.facet'), t('viz.maxrows'), t('viz.custom')].filter((x) => !under('more').includes(x)), []);
      // The calculation is the chart's; another column keeps the fold as it was left, and the keyboard where it was.
      pick(made.el.querySelector('[data-viz-field="aggregate"]'), 'mean'); assert.equal(made.state.y.aggregate, 'mean');
      const look = /** @type {any} */ (made.el.querySelector('[data-viz-fold="look"]')); look.open = true; await wait(50); const y = /** @type {any} */ (made.el.querySelector('[data-viz-field="y"]')); y.focus(); pick(y, 'Längd');
      assert.deepEqual([made.state.y.field, made.state.y.aggregate, folds(made)], ['Längd', 'mean', [true, false]]); assert.ok(made.el.querySelector('[data-viz-field="y"]').contains(document.activeElement), 'the list still in hand');
      // What is changed is in sight when the chart is opened; the app's own order for its proposals is not a change.
      for (const [state, want] of /** @type {Array<[any, boolean[]]>} */ ([[bar({ title: 'Rubrik' }), [true, false]], [bar({ yZero: false }), [true, false]], [bar({ y: builder.channel(of('Area'), { aggregate: 'sum', title: 'm²' }) }), [true, false]], [bar({ x: builder.channel(of('Rum'), { sort: '-y' }) }), [false, false]], [bar({ x: builder.channel(of('Rum'), { sort: 'descending' }) }), [false, true]],
        [bar({ x: builder.channel(of('Dag'), { timeUnit: 'month' }) }), [false, true]], [bar({ facet: builder.channel(of('Rum')) }), [false, true]], [bar({ maxRows: 100 }), [false, true]], ...builder.CHART_TYPES.filter((x) => !x.geo).map((x) => /** @type {[any, boolean[]]} */ ([builder.defaultState(x.id, cols), [false, false]]))])) {
        made.el.remove(); made = form(state); assert.deepEqual(folds(made), want, JSON.stringify(state).slice(0, 300));
      }
      made.el.remove(); made = form(builder.defaultState('smallmultiples', cols)); assert.deepEqual(front().map((x) => x[0]), ['type', 'x', 'aggregate', 'y', 'facet'], 'what the type is about stands in front'); assert.ok(made.el.querySelector('[data-viz-fold="more"] [data-viz-field="color"]'));
      made.el.remove(); made = form(bar(), '{}'); assert.deepEqual([front().map((x) => x[0]), folds(made)], [['type'], [null, true]], 'a specification of one\'s own');
    } finally { made.el.remove(); }
    return 'ok';
  });

  test('viz: the time units are chosen by words (P-3223)', async (assert) => {
    const cols = [{ name: 'dag', type: 'date' }, { name: 'n', type: 'integer' }]; const state = Object.assign(builder.defaultState('line', cols), { x: builder.channel(cols[0]) });
    const made = D.require('ui/viz/vega-controls').create({ columns: cols, datasetId: id, state, customSpec: null, onChange: () => {} }); document.body.appendChild(made.el);
    try {
      const sel = /** @type {any} */ (await waitFor(() => Array.from(made.el.querySelectorAll('dm-select')).find((/** @type {any} */ x) => (x.options || []).some((/** @type {any} */ o) => o.value === 'yearmonth')), 5000, 'the time units'));
      assert.deepEqual(sel.options.filter((/** @type {any} */ o) => o.value && (o.label === o.value || o.label.startsWith('viz.'))), [], 'no code words'); assert.ok(sel.options.some((/** @type {any} */ o) => o.label === t('viz.timeunit.yearmonth')));
    } finally { made.el.remove(); }
    return 'ok';
  });

  test('viz: a specification of one\'s own is narrowed by the dashboard and by the group, and named after it', async (assert) => {
    const chart = charts.create('vega', { id, name: 'Viztest' }, 'Egen');
    chart.vega.customSpec = JSON.stringify({ title: { text: ['Folk', 'i stan'] }, mark: 'bar', encoding: { x: { field: 'kommun', type: 'nominal' }, y: { field: 'befolkning', aggregate: 'sum' } }, width: 200, height: 100 });
    const extraFilters = [{ field: 'kommun', op: '=', value: 'Malmö' }];
    const prep = await render.prepareVega(chart, { extraFilters, titleSuffix: ' – Malmö' });
    assert.deepEqual([...new Set(prep.data.rows.map((/** @type {any} */ r) => r.kommun))], ['Malmö'], 'only the rows of the group');
    assert.equal(prep.spec.title.text, 'Folk i stan – Malmö');
    assert.equal((await render.prepareVega(chart)).data.rows.length, 6, 'whole by itself');
    const none = await render.renderInto(chart, document.createElement('div'), { extraFilters: [{ field: 'kommun', op: '=', value: 'Ingen' }] }).then(() => '', (err) => err.message);
    assert.equal(none, t('viz.err.norows'));
    return 'ok';
  }, 30000);

  test('viz: a filter reads % and _ as they are written, and a file that holds nothing is told in words', async (assert) => {
    const meta = await datasets.create({ name: 'Tecken', columns: [{ name: 'a', type: 'text' }], rows: [['10 %'], ['10 st'], ['a_b'], ['a\\b']] });
    created.push(meta.id);
    const has = async (/** @type {string} */ value) => (await vizData.fetchRows(meta.id, { filters: [{ field: 'a', op: 'contains', value }] })).rows.map((/** @type {any} */ r) => r.a);
    assert.deepEqual(await has('%'), ['10 %']); assert.deepEqual(await has('_'), ['a_b']); assert.deepEqual(await has('\\'), ['a\\b']); assert.deepEqual(await has('10'), ['10 %', '10 st']);
    const dashboards = D.require('viz/dashboards');
    assert.equal(await charts.importJson('null').then(() => '', (err) => err.message), t('viz.err.format', { format: charts.FORMAT }));
    assert.equal(await dashboards.importJson('null').then(() => '', (err) => err.message), t('dash.err.format', { format: dashboards.FORMAT }));
    return 'ok';
  });

  test('viz: cleanup', async () => {
    for (const cid of chartIds) { try { await charts.remove(cid); } catch (_e) { /* ignore */ } }
    for (const did of created) { try { await datasets.remove(did); } catch (_e) { /* ignore */ } }
    return `${chartIds.length} charts, ${created.length} datasets removed`;
  });
})();
