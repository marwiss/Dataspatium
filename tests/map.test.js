// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the map view (the map charts' rules in viz/leaflet, its export and published HTML with Leaflet, and the maps in
 * OpenLayers through viz/ol-map with its
 * guard against workers and lookups over the net), the Geo tools (analysis/geo with Turf), the QGIS project importer and the
 * views in Bearbeta, Visualisera and Analysera. Nothing here touches the net: background
 * maps are refused by a stubbed consent asker and verified not to be added.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, runPageScripts } = D.require('tests/harness');
  const olh = D.require('tests/ol-helpers');
  const datasets = D.require('data/datasets');
  const leaflet = D.require('viz/leaflet');
  const olMap = D.require('viz/ol-map');
  const geoAnalysis = D.require('analysis/geo');
  const qgis = D.require('io/importers/qgis');
  const charts = D.require('viz/charts');
  const consent = D.require('platform/consent');
  const t = D.require('ui/i18n').t;
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** A tab for the view or the table in Bearbeta's head (F506 a), by its text. */
  const viewTab = (text) => /** @type {HTMLElement} */ (Array.from(document.querySelectorAll('[data-view-tabs] [role="tab"]')).find((b) => b.textContent.trim() === text));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const square = (lon, lat, d) => ({ type: 'Polygon', coordinates: [[[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]]] });
  function host(width = 800, height = 500) {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute; left:-10000px; top:0; width:${width}px; height:${height}px;`;
    document.body.appendChild(el);
    return el;
  }
  /** The vector layer must really show on the page: as wide on screen as its own width, and with painted pixels. */
  async function assertLayerVisible(assert, canvas, label) {
    const width = canvas.getBoundingClientRect().width;
    // OpenLayers' canvas is as wide as its viewport (the map's box inside its border).
    const own = /** @type {HTMLElement} */ (canvas.closest('.ol-viewport')).getBoundingClientRect().width;
    assert.ok(Math.abs(width - own) < 1, `${label}: the vector layer is ${Math.round(width)} px wide on screen, its own width is ${own}`);
    const painted = () => { const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true; return false; };
    await waitFor(painted, 3000, `${label}: painted features`);
  }
  async function makeAreas() {
    const rows = [['Norr', 'A', 120, JSON.stringify(square(17.0, 60.0, 0.5))], ['Söder', 'B', 80, JSON.stringify(square(17.0, 59.4, 0.5))], ['Öst', 'A', 45, JSON.stringify(square(17.6, 59.7, 0.5))]];
    const meta = await datasets.create({ name: 'Testområden', columns: [{ name: 'namn', type: 'text' }, { name: 'klass', type: 'text' }, { name: 'varde', type: 'integer' }, { name: 'geometry', type: 'text' }], rows });
    created.push(meta.id);
    return meta;
  }
  async function makePoints() {
    const rows = [['P1', 17.1, 60.1, 10], ['P2', 17.2, 60.2, 20], ['P3', 17.1, 59.5, 5], ['P4', 18.5, 58.5, 1]];
    const meta = await datasets.create({ name: 'Testpunkter', columns: [{ name: 'id', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }, { name: 'antal', type: 'integer' }], rows });
    created.push(meta.id);
    return meta;
  }

  test('map: OpenLayers draws polygons by category and points over a boundary layer, with clicks, a scale and a legend', async (assert) => {
    const areas = await makeAreas(); const points = await makePoints();
    const areaCols = await datasets.columns(areas.id); const pointCols = await datasets.columns(points.id);
    assert.equal(leaflet.geometryColumn(areaCols), 'geometry'); assert.deepEqual(leaflet.coordinateColumns(pointCols), { lon: 'lon', lat: 'lat' });
    assert.ok(leaflet.mappable(areaCols) && leaflet.mappable(pointCols) && !leaflet.mappable([{ name: 'a', type: 'text' }]));
    const chart = charts.create('map', areas, 'Testkarta');
    chart.map = leaflet.defaultMap(areaCols, areas);
    chart.map.layers[0].colorBy = { column: 'klass', mode: 'category' };
    chart.map.layers[0].label = 'namn';
    chart.map.layers.push(Object.assign(leaflet.layerFor(pointCols, points, 1), { name: 'Punkter' }));
    chart.map.layers.unshift(leaflet.boundaryLayer('lan'));
    const el = host();
    const selected = [];
    try {
      const ol = await D.require('viz/ol').ensure();
      const hd = await olMap.create(el, chart, { onSelect: (sel) => selected.push(sel) });
      await hd.ready;
      assert.ok(/** @type {any} */ (el)._dmMap instanceof ol.Map && el.classList.contains('dm-ol-map'), 'the element became the map');
      await assertLayerVisible(assert, await waitFor(() => el.querySelector('.dm-ol-features canvas'), 3000, 'the vector layers'), 'create');
      assert.ok(!hd.basemap, 'no tiles without a background map');
      const scale = await waitFor(() => { const s = el.querySelector('.ol-scale-line-inner'); return s && s.textContent.trim() ? s : null; }, 3000, 'the scale');
      assert.ok(/\d\s*k?m$/.test(scale.textContent.trim()), 'a scale bar in metres: ' + scale.textContent);
      assert.equal(hd.info.rows, 3 + 4 + 21, 'three areas, four points and the 21 counties');
      assert.equal(hd.legend.length, 3);
      const areaLegend = hd.legend.find((l) => l.name === 'Testområden: klass');
      assert.deepEqual(areaLegend.entries.map((e) => e.label), ['A', 'B'], 'categories in order of appearance');
      assert.ok(areaLegend.entries[0].color !== areaLegend.entries[1].color, 'different colours');
      const z = hd.view().zoom;
      assert.ok(z >= 3 && z <= 14, 'fitted to the layers, zoom ' + z);
      // A click on a feature reports its attributes.
      const group = hd.groups.find((g) => g.layer.name === 'Testområden').group;
      olh.pick(group, olh.featuresOf(group).find((f) => f.get('dm').properties.namn === 'Norr'));
      assert.equal(selected.length, 1); assert.equal(selected[0].properties.namn, 'Norr'); assert.equal(selected[0].layer.name, 'Testområden');
      hd.map.getView().setZoom(z + 1);
      assert.deepEqual(hd.view().zoom, z + 1, 'view follows the map');
      hd.finalize();
      assert.ok(!el.querySelector('.ol-viewport'), 'finalize takes the map down');
    } finally { el.remove(); }
    return 'ok';
  }, 30000);

  test('map: export draws the layers headless to SVG and PNG, with the legend, and htmlFor inlines the features', async (assert) => {
    const areas = await makeAreas();
    const chart = charts.create('map', areas, 'Exportkarta');
    chart.map = leaflet.defaultMap(await datasets.columns(areas.id), areas);
    chart.map.layers[0].colorBy = { column: 'varde', mode: 'graduated', classes: 3 };
    const svg = await (await leaflet.toBlob(chart, 'svg', { width: 600, height: 400 })).text();
    assert.ok(/<svg[^>]*width="600"/.test(svg) && (svg.match(/<path /g) || []).length === 3, 'three polygons as paths');
    assert.ok(/<rect[^>]*rx="4"/.test(svg) && /<text/.test(svg), 'legend box with labels');
    // Few values in many classes: no class from a value to the same value.
    const labels = (await leaflet.prepare(Object.assign({}, chart, { map: Object.assign({}, chart.map, { layers: [Object.assign({}, chart.map.layers[0], { colorBy: { column: 'varde', mode: 'graduated', classes: 9 } })] }) }))).layers[0].legend.map((e) => e.label);
    assert.ok(labels.length && labels.every((l) => { const [lo, hi] = l.split(' – '); return lo !== hi; }), 'no empty class: ' + labels.join('; '));
    // A map per group keeps the whole map's colours and has the group's value as its heading.
    const whole = await leaflet.prepare(chart); const part = await leaflet.prepare(chart, { extraFilters: [{ field: 'namn', op: '=', value: 'Norr' }] });
    assert.equal(part.layers[0].features.length, 1, 'one area'); assert.deepEqual(part.layers[0].legend, whole.layers[0].legend, 'the same classes');
    assert.ok((await (await leaflet.toBlob(chart, 'svg', { width: 600, height: 400, titleSuffix: ' – A & B' })).text()).includes('>A &amp; B</text>'), 'the heading, escaped');
    const png = await leaflet.toBlob(chart, 'png', { width: 600, height: 400, scale: 1 });
    assert.ok(png.type === 'image/png' && png.size > 2000, 'png ' + png.size);
    const pdf = await leaflet.toBlob(chart, 'pdf', { width: 600, height: 400 });
    assert.ok(pdf.size > 1000, 'pdf ' + pdf.size);
    const thumb = await leaflet.thumbnail(chart);
    assert.ok(thumb && thumb.startsWith('data:image/png'), 'thumbnail data url');
    const html = await leaflet.htmlFor('m1', chart);
    const spec = olh.publishedSpec(html, 'm1');
    assert.ok(html.includes('function publishedMap(') && html.includes('"__style"') && spec.data[0].features.length === 3 && (html.match(/"Polygon"/g) || []).length === 3, 'features inline');
    assert.equal(spec.tiles.length, 0, 'no tile layer without a background map');
    chart.map.basemap = 'osm';
    assert.ok(olh.publishedSpec(await leaflet.htmlFor('m2', chart), 'm2').tiles[0].url.startsWith('https://tile.openstreetmap.org/'), 'OSM tiles referenced when chosen');
    const src = await leaflet.source();
    assert.ok(src.js.length > 1000000 && /var ol=/.test(src.js.slice(0, 200)) && /\.ol-zoom/.test(leaflet.htmlCss()), 'OpenLayers as text for publishing, with the rules for its controls');
    return `svg ${svg.length} chars, png ${png.size} bytes`;
  }, 30000);

  test('map: a background map needs consent for the purpose basemaps and is left out when refused', async (assert) => {
    const areas = await makeAreas();
    const chart = charts.create('map', areas, 'Samtyckeskarta');
    chart.map = leaflet.defaultMap(await datasets.columns(areas.id), areas);
    chart.map.basemap = 'osm';
    const asked = [];
    const key = 'dataspatium.consent';
    const before = localStorage.getItem(key);
    localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('basemaps');
    await consent.set('basemaps', null);
    consent.setAsker(async (purpose, info) => { asked.push({ purpose, host: info.host }); return { allow: false, remember: false }; });
    const el = host();
    try {
      const factory = (url, opts) => { throw new Error('tile layer must not be created: ' + url); };
      const hd = await olMap.create(el, chart, { tileFactory: factory });
      assert.deepEqual(asked, [{ purpose: 'basemaps', host: 'tile.openstreetmap.org' }], 'asked once for the OSM host');
      assert.ok(hd.info.basemapDenied, 'denied is reported');
      assert.ok(!hd.basemap, 'no tiles');
      hd.finalize();
      // With consent the (stubbed) tile layer is created; nothing is fetched because the factory is ours.
      consent.setAsker(async () => ({ allow: true, remember: false }));
      let made = null;
      const hd2 = await olMap.create(el, chart, { tileFactory: (url, opts) => { made = { url, opts }; return { addTo: () => {} }; } });
      assert.ok(made && made.url.includes('openstreetmap') && /OpenStreetMap/.test(made.opts.attribution), 'tile layer created after consent');
      assert.ok(!hd2.info.basemapDenied);
      hd2.finalize();
      chart.map.basemap = 'none';
      const hd3 = await olMap.create(el, chart, { tileFactory: factory });
      assert.ok(!hd3.info.basemapDenied, 'no question without a background map');
      hd3.finalize();
    } finally {
      consent.setAsker(null);
      await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null);
      if (before !== null) localStorage.setItem(key, before);
      el.remove();
    }
    return 'ok';
  }, 30000);

  test('map: a map that came as a file asks per host for its own WMS and tile addresses, and OpenStreetMap and the person\'s own maps per purpose (F115 b)', async (assert) => {
    const areas = await makeAreas();
    const own = charts.create('map', areas, 'Egen WMS-karta');
    own.map = leaflet.defaultMap(await datasets.columns(areas.id), areas);
    own.map.basemap = 'wms';
    own.map.wms = { url: 'https://wms.example.invalid/ows', layers: 'topo' };
    // The same map as a viz file from someone else: importJson marks it as received.
    const text = charts.exportJson(Object.assign({}, own, { name: 'Mottagen WMS-karta' }));
    const received = await charts.importJson(text);
    assert.equal(received.map.received, true, 'a map from a file is marked as received');
    const key = 'dataspatium.consent';
    const before = localStorage.getItem(key);
    localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('basemaps');
    const kept = await consent.hostState('basemaps', 'wms.example.invalid');
    const asked = [];
    const el = host();
    const made = [];
    const factory = (url) => { made.push(url); return { addTo: () => {} }; };
    try {
      await consent.set('basemaps', 'granted');
      await consent.setHost('basemaps', 'wms.example.invalid', null);
      consent.setAsker(async (purpose, info) => { asked.push({ purpose, host: info.host, perHost: !!info.perHost }); return { allow: false, remember: true }; });
      const mine = await olMap.create(el, own, { tileFactory: factory });
      assert.equal(asked.length, 0, 'the person\'s own WMS is covered by the purpose');
      assert.ok(made.length === 1 && !mine.info.basemapDenied, 'and drawn');
      mine.finalize();
      const theirs = await olMap.create(el, received, { tileFactory: factory });
      assert.deepEqual(asked, [{ purpose: 'basemaps', host: 'wms.example.invalid', perHost: true }], 'the received map asks for its host although the purpose is allowed');
      assert.ok(theirs.info.basemapDenied && made.length === 1, 'and leaves the background out when refused');
      theirs.finalize();
      assert.equal(await consent.hostState('basemaps', 'wms.example.invalid'), 'denied', 'the refusal is kept for that host');
      const again = await olMap.create(el, received, { tileFactory: factory });
      assert.equal(asked.length, 1, 'and not asked again');
      again.finalize();
      // OpenStreetMap is the app's own layer, also in a received map.
      const osm = Object.assign({}, received, { map: Object.assign({}, received.map, { basemap: 'osm' }) });
      const drawn = await olMap.create(el, osm, { tileFactory: factory });
      assert.equal(asked.length, 1, 'OpenStreetMap is covered by the purpose');
      assert.ok(!drawn.info.basemapDenied, 'and drawn');
      drawn.finalize();
    } finally {
      consent.setAsker(null);
      await consent.setHost('basemaps', 'wms.example.invalid', kept || null);
      await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null);
      if (before !== null) localStorage.setItem(key, before);
      el.remove();
      await charts.remove(received.id).catch(() => {});
    }
    return 'ok';
  }, 30000);

  /**
   * A published page in a frame with its scripts run in order. The test page's content policy, which a srcdoc frame inherits,
   * keeps inline scripts from running there, so the test runs them from blob: addresses (unless they ran by themselves).
   */
  async function publishedFrame(blob, fn) {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:absolute; left:-10000px; top:0; width:900px; height:700px;';
    frame.srcdoc = await blob.text();
    document.body.appendChild(frame);
    try {
      await new Promise((resolve) => { frame.onload = resolve; });
      const win = /** @type {any} */ (frame.contentWindow);
      if (!win.ol) await runPageScripts(frame);
      return await fn(frame.contentDocument, win);
    } finally { frame.remove(); }
  }

  test('map: a label from the data stays text, attributions are escaped and colours from a chart definition are colours, in the app, the export and published HTML', async (assert) => {
    const theme = D.require('viz/theme');
    const viewers = D.require('docgen/viewers');
    const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const LABEL = '<img src="https://img.example.invalid/label.png" onerror="window.__dmMapLabel=1"><style>body{display:none}</style>Plats A';
    const ATTRIBUTION = '<img src="https://img.example.invalid/attr.png" onerror="window.__dmMapAttr=1">';
    const ESCAPED = '&lt;img src=&quot;https://img.example.invalid/attr.png&quot; onerror=&quot;window.__dmMapAttr=1&quot;&gt;';
    // The colour checker itself: colours pass, anything that is more than a colour gives null.
    for (const ok of ['#0072b2', '#abc', '#0072b2cc', 'rgb(0, 114, 178)', 'rgba(0 114 178 / 50%)', 'hsl(200, 100%, 35%)', 'red', 'Transparent']) assert.ok(theme.cssColor(ok), 'a colour: ' + ok);
    for (const bad of ['url(https://img.example.invalid/x.png)', 'red;background:url(x)', '#123456"/><image href="x"/>', 'notacolour', 'rgb(1,2,3);x', 'expression(alert(1))', '', null, 42, { a: 1 }]) assert.equal(theme.cssColor(bad), null, 'not a colour: ' + String(bad));
    const meta = await datasets.create({ name: 'Märkta platser', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }, { name: 'v', type: 'integer' }], rows: [[LABEL, 17.1, 60.1, 3], ['B', 17.3, 60.2, 7]] });
    created.push(meta.id);
    const columns = await datasets.columns(meta.id);
    // A chart as an imported viz file can carry it (charts.importJson keeps the map definition as it is).
    const chart = charts.create('map', meta, 'Märkt karta');
    chart.map = leaflet.defaultMap(columns, meta);
    const layer = chart.map.layers[0];
    assert.equal(layer.label, 'namn', 'the name column is the label without anyone choosing it');
    Object.assign(layer.style, { color: '#123456"/><image href="https://img.example.invalid/svg.png"/><path d="', fillColor: 'url(https://img.example.invalid/fill.png)', weight: '1" onload="window.__dmMapW=1' });
    layer.colorBy = { column: 'v', mode: 'graduated', ranges: [{ lower: 0, upper: 5, color: 'red;background-image:url(https://img.example.invalid/legend.png)', label: 'låg' }, { lower: 5, upper: 10, color: '#c81e1e', label: 'hög' }] };
    chart.map.height = '300px;background:url(https://img.example.invalid/h.png)';
    chart.map.basemap = 'custom';
    chart.map.custom = { url: 'https://tiles.example.invalid/{z}/{x}/{y}.png', attribution: ATTRIBUTION };
    chart.map.layers.unshift(leaflet.wmsLayer({ url: 'https://wms.example.invalid/wms', layers: 'topo', attribution: ATTRIBUTION }, 'WMS'));
    assert.equal(leaflet.tileSource(chart.map).attribution, ESCAPED, 'the custom template\'s attribution is escaped');
    assert.equal(leaflet.wmsSource(chart.map.layers[0].wms).attribution, ESCAPED, 'a WMS attribution is escaped');
    assert.equal(leaflet.tileSource({ basemap: 'custom', custom: { url: 'file:///C:/t/{z}/{y}/{x}.png' } }), null, 'a template must be an http(s) address');
    const key = 'dataspatium.consent';
    const before = localStorage.getItem(key);
    localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('basemaps');
    await consent.set('basemaps', null);
    consent.setAsker(async () => ({ allow: true, remember: false }));
    const el = host(600, 400);
    try {
      const made = [];
      const hd = await olMap.create(el, chart, { tileFactory: (url, opts) => { made.push(opts.attribution); return null; } });
      assert.deepEqual(made, [ESCAPED, ESCAPED], 'the background map and the WMS layer get the escaped attribution');
      // OpenLayers writes an attribution as HTML: a layer the map's factory makes, from a data: picture so that nothing is
      // fetched, shows the escaped text as text.
      hd.map.addLayer(D.require('viz/ol').layerFactory(hd.proj, false)(GIF, { attribution: ESCAPED }));
      hd.map.renderSync();
      const credit = await waitFor(() => { const c = el.querySelector('.ol-attribution ul'); return c && c.textContent.includes('attr.png') ? c : null; }, 3000, 'the attribution');
      assert.ok(credit.textContent.includes('<img src="https://img.example.invalid/attr.png"'), 'the attribution is shown as text: ' + credit.textContent);
      assert.equal(credit.querySelector('img, [onerror]'), null, 'no element from the attribution');
      const group = hd.groups[0].group;
      const point = olh.featuresOf(group).find((f) => f.get('dm').properties.namn === LABEL);
      const at = [17.1, 60.1];
      hd.fitExtent(hd.toMap(at).concat(hd.toMap(at)), { maxZoom: 12 });
      hd.map.renderSync();
      olh.pointer({ handle: hd }, 'pointermove', at, { buttons: 0 });
      const tip = /** @type {HTMLElement} */ (await waitFor(() => { const x = el.querySelector('.dm-ol-tooltip'); return x && !x.hidden ? x : null; }, 3000, 'the tooltip'));
      assert.equal(tip.querySelector('img, style'), null, 'no element from the label');
      assert.equal(tip.textContent, LABEL, 'the label as text');
      const drawn = olh.colorsOf(group, point);
      assert.ok(theme.cssColor(drawn.stroke) && theme.cssColor(drawn.fill) && typeof drawn.width === 'number' && drawn.width > 0, 'the live layer is drawn in colours and numbers: ' + JSON.stringify(drawn));
      assert.ok(Array.from(hd.legend[0].entries).every((e) => theme.cssColor(e.color)), 'the legend in colours');
      hd.finalize();
      // The exported SVG: colours and numbers only, no element from a colour.
      const svg = await (await leaflet.toBlob(chart, 'svg', { width: 400, height: 240 })).text();
      assert.ok(!/example\.invalid|onload/.test(svg), 'nothing from the definition but colours in the SVG');
      const sdoc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      assert.equal(sdoc.querySelector('parsererror, image'), null, 'well formed, without a picture');
      const paints = Array.from(sdoc.querySelectorAll('path, circle, rect')).flatMap((n) => [n.getAttribute('fill'), n.getAttribute('stroke')]).filter((c) => c && c !== 'none');
      assert.ok(paints.length > 2 && paints.every((c) => theme.cssColor(c)), 'every paint a colour: ' + paints.join(' '));
      // Published HTML: the legend in colours, the height a number and the attributions escaped in the tile options.
      const html = await leaflet.htmlFor('m-marked', chart);
      const pdoc = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');
      const swatches = Array.from(pdoc.querySelectorAll('.dm-map-legend span'));
      assert.ok(swatches.length === 2 && swatches.every((s) => { const m = /^background:([^;]*);opacity:[\d.]+$/.exec(s.getAttribute('style') || ''); return m && theme.cssColor(m[1]); }), 'legend swatches: ' + swatches.map((s) => s.getAttribute('style')).join(' | '));
      assert.equal(pdoc.querySelector('.dm-map').getAttribute('style'), 'height:480px');
      assert.deepEqual(olh.publishedSpec(html, 'm-marked').tiles.map((x) => x.opts.attribution), [ESCAPED, ESCAPED], 'the published tile layers carry the escaped attribution');
      // The layer list in Visualisera: the swatch shows no url().
      const panelChart = Object.assign({}, chart, { map: Object.assign({}, chart.map, { basemap: 'none', layers: [layer] }) });
      const panel = D.require('ui/viz/map-panel').create({ chart: panelChart, columns, onChange() {}, log() {} });
      const swatch = /** @type {HTMLElement} */ (panel.el.querySelector('.dm-map-layer-swatch'));
      panel.destroy();
      assert.ok(swatch && !/url/i.test(swatch.getAttribute('style') || ''), 'the swatch: ' + (swatch && swatch.getAttribute('style')));
    } finally {
      consent.setAsker(null);
      await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null);
      if (before !== null) localStorage.setItem(key, before);
      el.remove();
    }
    // The dataset's own published page (Dela › Publicera): its OpenLayers map (B-122) shows the label as text.
    await publishedFrame(await viewers.pageFor(meta.id), async (page, win) => {
      const mapEl = /** @type {any} */ (page.querySelector('.dm-map'));
      const map = await waitFor(() => mapEl && mapEl.dmMap, 5000, 'the published map');
      map.renderSync();
      const marked = map.getLayers().getArray().filter((l) => l.getSource && l.getSource() && l.getSource().getFeatures).flatMap((l) => l.getSource().getFeatures()).find((f) => f.get('__label') === LABEL);
      assert.ok(marked, 'the label kept with its feature');
      const pixel = map.getPixelFromCoordinate(marked.getGeometry().getCoordinates());
      map.dispatchEvent({ type: 'pointermove', pixel, dragging: false });
      const tip = page.querySelector('.dm-map-tip');
      assert.ok(tip && !tip.hidden && tip.textContent === LABEL && !tip.querySelector('img, style'), 'the published tooltip is text: ' + (tip && tip.innerHTML));
      assert.ok(!win.__dmMapLabel, 'nothing from the label ran');
      return true;
    });
    return 'ok';
  }, 60000);

  test('map: a floating panel such as the AI assistant stays above a map under it, with its controls', async (assert) => {
    const overlays = D.require('ui/overlays');
    const meta = await datasets.create({ name: 'Under panelen', columns: [{ name: 'id', type: 'integer' }, { name: 'geometry', type: 'text' }], rows: [[1, JSON.stringify(square(17, 59, 1))]] });
    created.push(meta.id);
    const chart = charts.create('map', meta, 'Under panelen');
    chart.map = leaflet.defaultMap(await datasets.columns(meta.id), meta);
    // A map that fills the whole window, as the map view does in the centre, with the panel docked bottom right on top of it.
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed; inset:0;';
    document.body.appendChild(el);
    const panel = overlays.floating({});
    // A message of an earlier test lies over everything until its time is out; it is not what is tested here.
    for (const el2 of Array.from(document.querySelectorAll('.dm-toast'))) el2.remove();
    try {
      const hd = await olMap.create(el, chart, {});
      await hd.ready;
      panel.update({ title: 'Panel', body: [Object.assign(document.createElement('p'), { textContent: 'över kartan' })] });
      const box = panel.el.getBoundingClientRect();
      assert.ok(box.width > 0 && box.height > 0, 'the panel is drawn');
      const points = [[box.left + box.width / 2, box.top + box.height / 2], [box.right - 4, box.bottom - 4], [box.left + 4, box.top + 4]];
      for (const [x, y] of points) {
        const hit = document.elementFromPoint(x, y);
        assert.ok(hit && panel.el.contains(hit), `the panel is on top at ${Math.round(x)},${Math.round(y)}: ${hit && hit.className}`);
      }
      assert.equal(getComputedStyle(el).isolation, 'isolate', 'the map keeps its z-indexes inside');
      hd.finalize();
    } finally { panel.close(); el.remove(); }
    return 'ok';
  });

  test('map: a map taken down in the middle of a zoom animation throws nothing afterwards', async (assert) => {
    const meta = await datasets.create({ name: 'Mitt i zoomen', columns: [{ name: 'id', type: 'integer' }, { name: 'geometry', type: 'text' }], rows: [[1, JSON.stringify(square(17, 59, 1))]] });
    created.push(meta.id);
    const chart = charts.create('map', meta, 'Mitt i zoomen');
    chart.map = leaflet.defaultMap(await datasets.columns(meta.id), meta);
    const el = host(600, 400);
    const errors = [];
    const onError = (ev) => { errors.push(String((ev && (ev.message || (ev.error && ev.error.message))) || ev)); };
    window.addEventListener('error', onError);
    try {
      const hd = await olMap.create(el, chart, {});
      // An animated zoom, as the view bar starts, and the map taken down before it ends.
      hd.map.getView().animate({ zoom: hd.map.getView().getZoom() + 1, duration: 250 });
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      hd.finalize();
      await wait(400);
      assert.deepEqual(errors, [], 'nothing thrown after the map was taken down');
    } finally { window.removeEventListener('error', onError); el.remove(); }
    return 'ok';
  });

  test('map: 10 000 polygons render in under 5 seconds and pan without errors', async (assert) => {
    const rows = [];
    for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) rows.push([i * 100 + j, (i + j) % 7, JSON.stringify(square(11 + i * 0.1, 55 + j * 0.1, 0.09))]);
    const meta = await datasets.create({ name: 'Rutnät', columns: [{ name: 'id', type: 'integer' }, { name: 'klass', type: 'integer' }, { name: 'geometry', type: 'text' }], rows });
    created.push(meta.id);
    const chart = charts.create('map', meta, 'Rutnät');
    chart.map = leaflet.defaultMap(await datasets.columns(meta.id), meta);
    chart.map.layers[0].colorBy = { column: 'klass', mode: 'category' };
    const el = host(900, 700);
    try {
      const t0 = performance.now();
      const hd = await olMap.create(el, chart, {});
      hd.map.renderSync();
      const ms = performance.now() - t0;
      assert.equal(hd.info.rows, 10000);
      assert.ok(ms < 5000, `rendered in ${Math.round(ms)} ms`);
      const t1 = performance.now();
      const view = hd.map.getView();
      for (let k = 0; k < 10; k++) { const c = view.getCenter(); view.setCenter([c[0] + 20 * view.getResolution(), c[1] - 10 * view.getResolution()]); hd.map.renderSync(); }
      view.setZoom(view.getZoom() + 1); hd.map.renderSync();
      const pan = performance.now() - t1;
      assert.ok(pan < 3000, `ten pans and a zoom in ${Math.round(pan)} ms`);
      hd.finalize();
      return `render ${Math.round(ms)} ms, pan ${Math.round(pan)} ms`;
    } finally { el.remove(); }
  }, 60000, { serial: true });

  test('geo: measures, points in polygons, nearest, buffer, overlay, dissolve and simplify with Turf', async (assert) => {
    const areas = await makeAreas(); const points = await makePoints();
    await geoAnalysis.ensure();
    assert.ok(globalThis.turf && typeof globalThis.turf.area === 'function', 'turf loaded');
    const A = await geoAnalysis.featuresOfDataset(areas.id); const P = await geoAnalysis.featuresOfDataset(points.id);
    assert.equal(A.features.length, 3); assert.equal(P.features.length, 4); assert.equal(P.features[0].geometry.type, 'Point');
    const m = await geoAnalysis.measure(A);
    const col = (out, name) => out.columns.findIndex((c) => c.name === name);
    const area = m.rows[0][col(m, 'area_km2')];
    assert.ok(area > 1400 && area < 1700, 'half a degree square near 60°N is about 1 550 km²: ' + area);
    assert.ok(Math.abs(m.rows[0][col(m, 'mitt_lon')] - 17.25) < 0.01 && Math.abs(m.rows[0][col(m, 'mitt_lat')] - 60.25) < 0.01, 'centroid');
    assert.equal(m.rows[0][col(m, 'geometri_typ')], 'Polygon');
    const counts = await geoAnalysis.pointsInPolygons(P, A, { mode: 'count', valueColumn: 'antal' });
    assert.deepEqual(counts.rows.map((r) => [r[col(counts, 'namn')], r[col(counts, 'antal_punkter')], r[col(counts, 'summa_antal')]]), [['Norr', 2, 30], ['Söder', 1, 5], ['Öst', 0, 0]]);
    assert.equal(counts.matched, 3, 'P4 lies outside every area');
    const attached = await geoAnalysis.pointsInPolygons(P, A, { mode: 'attach' });
    assert.deepEqual(attached.rows.map((r) => [r[col(attached, 'id')], r[col(attached, 'namn')]]), [['P1', 'Norr'], ['P2', 'Norr'], ['P3', 'Söder'], ['P4', null]]);
    const near = await geoAnalysis.nearest(P, A);
    assert.equal(near.rows[3][col(near, 'narmaste_namn')], 'Söder');
    assert.ok(near.rows[3][col(near, 'avstand_km')] > 100 && near.rows[3][col(near, 'avstand_km')] < 200, 'P4 is 100–200 km from Söder: ' + near.rows[3][col(near, 'avstand_km')]);
    assert.equal(near.rows[0][col(near, 'avstand_km')] < 20, true, 'P1 is inside Norr, close to its centroid');
    // Points as what is nearest keep their columns, in the answer and in the features asked with.
    const toPoints = await geoAnalysis.nearest(A, P);
    assert.ok(toPoints.rows.every((r) => /^P\d$/.test(r[col(toPoints, 'narmaste_id')])), 'the nearest point is named: ' + toPoints.rows.map((r) => r[col(toPoints, 'narmaste_id')]).join(' '));
    assert.equal(P.features[0].properties.id, 'P1');
    // The kind of a shape that a map file gave follows the shape made of it.
    const told = (await geoAnalysis.buffer(Object.assign({}, P, { columns: P.columns.concat([{ name: 'geometry_type', type: 'text' }]), features: P.features.map((f) => Object.assign({}, f, { properties: Object.assign({ geometry_type: 'Point' }, f.properties) })) }), 1000));
    assert.equal(told.rows[0][col(told, 'geometry_type')], 'Polygon');
    const buf = await geoAnalysis.buffer(P, 1000);
    assert.equal(buf.rows.length, 4);
    assert.ok(Math.abs(buf.rows[0][col(buf, 'area_km2')] - Math.PI) < 0.2, 'a 1 km buffer is about 3.14 km²: ' + buf.rows[0][col(buf, 'area_km2')]);
    assert.equal(JSON.parse(buf.rows[0][col(buf, 'geometry')]).type, 'Polygon');
    const shifted = await datasets.create({ name: 'Förskjutna', columns: [{ name: 'zon', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['Z1', JSON.stringify(square(17.25, 60.25, 0.5))], ['Z2', JSON.stringify(square(20, 65, 0.5))]] });
    created.push(shifted.id);
    const B = await geoAnalysis.featuresOfDataset(shifted.id);
    const inter = await geoAnalysis.overlay(A, B, { op: 'intersect' });
    assert.equal(inter.rows.length, 1, 'one overlapping pair');
    assert.deepEqual([inter.rows[0][col(inter, 'namn')], inter.rows[0][col(inter, 'zon')]], ['Norr', 'Z1']);
    assert.ok(inter.rows[0][col(inter, 'area_km2')] > 300 && inter.rows[0][col(inter, 'area_km2')] < 450, 'a quarter of the square: ' + inter.rows[0][col(inter, 'area_km2')]);
    const diff = await geoAnalysis.overlay(A, B, { op: 'difference' });
    assert.equal(diff.rows.length, 3);
    assert.ok(diff.rows[0][col(diff, 'area_km2')] < area, 'Norr lost a corner');
    const dis = await geoAnalysis.dissolve(A, 'klass');
    assert.deepEqual(dis.rows.map((r) => [r[col(dis, 'klass')], r[col(dis, 'antal')]]), [['A', 2], ['B', 1]]);
    assert.equal(JSON.parse(dis.rows[0][col(dis, 'geometry')]).type, 'MultiPolygon', 'two separate squares stay a multipolygon');
    // An area whose shape cannot be worked with is counted, not left out in silence, nor given another's area.
    const bad = Object.assign({}, A, { features: A.features.concat([Object.assign({}, A.features[0], { bbox: [-180, -90, 180, 90], geometry: { type: 'Polygon', coordinates: [[[15, 59], null, [15.1, 59.1], [15, 59]]] } })]) });
    assert.equal((await geoAnalysis.dissolve(bad, null)).failed, 1, 'dissolve tells');
    assert.equal((await geoAnalysis.dissolve(bad, null)).rows.length, 0, 'and gives no wrong area');
    assert.equal((await geoAnalysis.overlay(bad, B, { op: 'difference' })).failed, 1, 'difference tells');
    assert.ok((await geoAnalysis.overlay(bad, B, { op: 'intersect' })).failed > 0, 'intersect tells');
    assert.equal(dis.failed + inter.failed + diff.failed, 0, 'and nothing is told when all went well');
    const all = await geoAnalysis.dissolve(A, null);
    assert.equal(all.rows.length, 1);
    const simp = await geoAnalysis.simplify(A, 1000);
    assert.ok(simp.rows[0][col(simp, 'punkter_efter')] <= simp.rows[0][col(simp, 'punkter_fore')], 'not more points after simplification');
    return `area ${Math.round(area)} km²`;
  }, 60000);

  test('geo: the measures of an API answer have every column once and open as a map', async (assert) => {
    // An API table holds the geometry in `geometri` with `geometri_typ` beside it (api/parsers.geojsonRecords).
    const meta = await datasets.create({ name: 'Svar från API', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri_typ', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Norr', 'Polygon', JSON.stringify(square(17.0, 60.0, 0.5))], ['Söder', 'Polygon', JSON.stringify(square(17.0, 59.4, 0.5))]] });
    created.push(meta.id);
    const src = await geoAnalysis.featuresOfDataset(meta.id);
    assert.equal(src.geometryColumn, 'geometri');
    const m = await geoAnalysis.measure(src);
    const names = m.columns.map((c) => c.name);
    assert.ok(!names.includes('geometri'), 'no empty source geometry column: ' + names.join(','));
    assert.equal(names.length, new Set(names).size, 'every column once: ' + names.join(','));
    assert.equal(m.rows[0].length, names.length, 'rows as wide as the columns');
    assert.equal(m.rows[0][names.indexOf('namn')], 'Norr');
    assert.equal(m.rows[0][names.indexOf('geometri_typ')], 'Polygon');
    assert.ok(m.rows[0][names.indexOf('area_km2')] > 1400, 'area: ' + m.rows[0][names.indexOf('area_km2')]);
    // Saved as a dataset the result opens as a map with the same objects.
    const saved = await datasets.create({ name: 'Mått av svaret', columns: m.columns, rows: m.rows });
    created.push(saved.id);
    const cols = await datasets.columns(saved.id);
    assert.equal(leaflet.geometryColumn(cols), 'geometry');
    const prepared = await leaflet.prepare({ kind: 'map', name: saved.name, datasetId: saved.id, map: leaflet.defaultMap(cols, saved), options: {} });
    assert.equal(prepared.rows, 2, 'both objects on the map');
    // Measuring that dataset again replaces the measures instead of doubling them.
    const again = (await geoAnalysis.measure(await geoAnalysis.featuresOfDataset(saved.id))).columns.map((c) => c.name);
    assert.equal(again.length, new Set(again).size, 'every column once the second time: ' + again.join(','));
    return 'ok';
  });

  test('qgis: a project gives the layers in tree order with single, categorized and graduated symbols, matches datasets by file name and becomes a map chart; .qgz is read', async (assert) => {
    const areas = await makeAreas();
    await datasets.updateMeta(areas.id, { source: { kind: 'file', fileName: 'omraden.gpkg', format: 'gpkg' }, importOptions: { table: 'omraden' } });
    const xml = `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'>
<qgis projectname="Testprojekt" version="3.34.6-Prizren">
  <title>Testprojekt</title>
  <projectCrs><spatialrefsys><authid>EPSG:3006</authid></spatialrefsys></projectCrs>
  <layer-tree-group>
    <layer-tree-layer id="punkter_1" name="Punkter" checked="Qt::Checked" source="./data/punkter.csv" providerKey="delimitedtext"/>
    <layer-tree-group name="Underlag" checked="Qt::Checked">
      <layer-tree-layer id="omraden_2" name="Områden" checked="Qt::Checked" source="./data/omraden.gpkg|layername=omraden" providerKey="ogr"/>
      <layer-tree-layer id="raster_3" name="Ortofoto" checked="Qt::Unchecked" source="./data/orto.tif" providerKey="gdal"/>
    </layer-tree-group>
  </layer-tree-group>
  <projectlayers>
    <maplayer geometry="Point" type="vector">
      <id>punkter_1</id><datasource>file:///C:/data/punkter.csv?delimiter=,&amp;xField=lon&amp;yField=lat</datasource><layername>Punkter</layername>
      <srs><spatialrefsys><authid>EPSG:4326</authid></spatialrefsys></srs><provider>delimitedtext</provider>
      <renderer-v2 type="graduatedSymbol" attr="antal" graduatedMethod="GraduatedColor">
        <ranges>
          <range render="true" symbol="0" lower="0.000" upper="10.000" label="0 - 10"/>
          <range render="true" symbol="1" lower="10.000" upper="20.000" label="10 - 20"/>
        </ranges>
        <symbols>
          <symbol type="marker" name="0" alpha="1"><layer class="SimpleMarker" enabled="1"><Option type="Map"><Option name="color" type="QString" value="255,255,178,255"/><Option name="outline_color" type="QString" value="35,35,35,255"/><Option name="size" type="QString" value="3"/></Option></layer></symbol>
          <symbol type="marker" name="1" alpha="1"><layer class="SimpleMarker" enabled="1"><Option type="Map"><Option name="color" type="QString" value="240,59,32,255,rgb:0.94,0.23,0.13,1"/><Option name="outline_color" type="QString" value="35,35,35,255"/><Option name="size" type="QString" value="3"/></Option></layer></symbol>
        </symbols>
      </renderer-v2>
    </maplayer>
    <maplayer geometry="Polygon" type="vector">
      <id>omraden_2</id><datasource>./data/omraden.gpkg|layername=omraden</datasource><layername>Områden</layername>
      <srs><spatialrefsys><authid>EPSG:3006</authid></spatialrefsys></srs><provider>ogr</provider>
      <renderer-v2 type="categorizedSymbol" attr="klass">
        <categories>
          <category render="true" symbol="0" value="A" label="Klass A" type="string"/>
          <category render="true" symbol="1" value="B" label="Klass B" type="string"/>
        </categories>
        <symbols>
          <symbol type="fill" name="0" alpha="1"><layer class="SimpleFill" enabled="1"><prop k="color" v="31,120,180,255"/><prop k="outline_color" v="35,35,35,255"/><prop k="outline_width" v="0.46"/><prop k="style" v="solid"/></layer></symbol>
          <symbol type="fill" name="1" alpha="0.5"><layer class="SimpleFill" enabled="1"><prop k="color" v="51,160,44,255"/><prop k="outline_style" v="no"/></layer></symbol>
        </symbols>
      </renderer-v2>
    </maplayer>
    <maplayer type="raster"><id>raster_3</id><datasource>./data/orto.tif</datasource><layername>Ortofoto</layername><provider>gdal</provider></maplayer>
  </projectlayers>
</qgis>`;
    const project = qgis.parseXml(xml);
    assert.equal(project.title, 'Testprojekt'); assert.equal(project.crs, 'EPSG:3006');
    assert.deepEqual(project.layers.map((l) => [l.name, l.type, l.visible, l.group]), [['Punkter', 'vector', true, ''], ['Områden', 'vector', true, 'Underlag'], ['Ortofoto', 'raster', false, 'Underlag']]);
    const omr = project.layers[1];
    assert.deepEqual([omr.source.file, omr.source.layer, omr.crs], ['omraden.gpkg', 'omraden', 'EPSG:3006']);
    assert.equal(omr.renderer.type, 'categorizedSymbol'); assert.equal(omr.renderer.attribute, 'klass');
    assert.deepEqual(omr.renderer.categories.map((c) => [c.value, c.label, c.style.fillColor, c.style.color]), [['A', 'Klass A', '#1f78b4', '#232323'], ['B', 'Klass B', '#33a02c', '#33a02c']]);
    assert.ok(Math.abs(omr.renderer.categories[0].style.weight - 1.7) < 0.1, 'outline 0.46 mm is about 1.7 px: ' + omr.renderer.categories[0].style.weight);
    assert.ok(omr.renderer.categories[1].style.noStroke && omr.renderer.categories[1].style.weight === 0 && omr.renderer.categories[1].style.fillOpacity === 0.5, 'no outline and half transparent');
    const pts = project.layers[0];
    assert.equal(pts.source.file, 'punkter.csv'); assert.equal(pts.source.params.xField, 'lon');
    assert.equal(pts.renderer.type, 'graduatedSymbol');
    assert.deepEqual(pts.renderer.ranges.map((r) => [r.lower, r.upper, r.label, r.style.fillColor]), [[0, 10, '0 - 10', '#ffffb2'], [10, 20, '10 - 20', '#f03b20']]);
    assert.ok(pts.renderer.ranges[0].style.radius > 4 && pts.renderer.ranges[0].style.radius < 7, 'a 3 mm marker is about 5.7 px across: ' + pts.renderer.ranges[0].style.radius);
    assert.equal(qgis.parseColor('12,34,56,128').hex, '#0c2238'); assert.ok(Math.abs(qgis.parseColor('12,34,56,128').alpha - 0.5) < 0.01); assert.equal(qgis.parseColor('x'), null);
    // Matching by file name; the points file is not there.
    const all = await datasets.list();
    const matches = qgis.matchDatasets(project, all);
    assert.equal(matches.get('omraden_2') && matches.get('omraden_2').id, areas.id, 'gpkg matched by file name');
    assert.ok(!matches.has('punkter_1'), 'csv not matched');
    const result = await qgis.toMapLayers(project, matches, (id) => datasets.columns(id));
    assert.equal(result.layers.length, 1); assert.deepEqual(result.missing.map((m) => [m.layer.name, m.reason]), [['Punkter', 'dataset'], ['Ortofoto', 'raster']]);
    const layer = result.layers[0];
    assert.equal(layer.name, 'Områden'); assert.equal(layer.colorBy.mode, 'category'); assert.deepEqual(layer.colorBy.values, { A: '#1f78b4', B: '#33a02c' });
    const el = host();
    try {
      const chart = charts.create('map', areas, 'QGIS'); chart.map = leaflet.defaultMap([], null); chart.map.layers = result.layers;
      const hd = await olMap.create(el, chart, {});
      assert.deepEqual(hd.legend[0].entries.map((e) => [e.label, e.color]), [['Klass A', '#1f78b4'], ['Klass B', '#33a02c']], 'QGIS colours and labels in the legend');
      hd.finalize();
    } finally { el.remove(); }
    // .qgz: the same project zipped.
    const zip = D.require('platform/storage/zip');
    const qgz = new File([await zip.createZip({ 'testprojekt.qgs': xml, 'testprojekt.qgd': new Uint8Array(0) })], 'testprojekt.qgz');
    assert.equal((await qgis.parseFile(qgz)).layers.length, 3, 'qgz read');
    assert.ok(qgis.detect(qgz) && qgis.detect(new File([''], 'x.qgs')) && !qgis.detect(new File([''], 'x.gpkg')));
    return 'ok';
  }, 30000);

  test('ui: a geodataset opens as a map in Bearbeta, gets the Geo tab in Analysera, edits as a map view in Visualisera, and a QGIS project dropped in Inhämta becomes a map view', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    let areas = null; let chartId = null; let projectChart = null; let imported = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      areas = await makeAreas();
      created.pop(); // removed here, not in cleanup
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === areas.id), 3000, 'dataset in store');
      const buttonByText = (text) => Array.from(root.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === text);
      // Bearbeta: the map by default, the table one click away and back.
      shell.activate('bearbeta');
      shell.store.set({ selectedId: areas.id });
      await assertLayerVisible(assert, await waitFor(() => root.querySelector('.dm-map-view.dm-ol .dm-ol-features canvas'), 8000, 'map in Bearbeta'), 'Bearbeta');
      assert.ok(viewTab(t('bearbeta.tab.table')), 'the Tabell tab');
      viewTab(t('bearbeta.tab.table')).click();
      await waitFor(() => root.querySelectorAll('dm-table .dm-tr').length === 3, 5000, 'three rows in the table');
      await waitFor(() => viewTab(t('bearbeta.tab.map')), 3000, 'the Karta tab in the table\'s head');
      viewTab(t('bearbeta.tab.map')).click();
      await waitFor(() => root.querySelector('.dm-map-view.dm-ol'), 8000, 'map again');
      // Analysera: the Geo tab, a measure run and its result table.
      shell.activate('analysera');
      const tabs = () => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).map((e) => e.textContent.trim());
      await waitFor(() => tabs().includes(t('analysera.tabs.geo')), 5000, 'Geo tab');
      /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((e) => e.textContent.trim() === t('analysera.tabs.geo'))).click();
      await waitFor(() => buttonByText(t('geo.run')), 5000, 'Run button');
      buttonByText(t('geo.run')).click();
      await waitFor(() => root.querySelectorAll('.dm-tool-result dm-table .dm-tr').length === 3, 15000, 'three measured rows');
      // Visualisera: a saved map chart opens in the map panel with its layer card and legend.
      const chart = charts.create('map', areas, 'UI-karta');
      chart.map = leaflet.defaultMap(await datasets.columns(areas.id), areas);
      chart.map.layers[0].colorBy = { column: 'klass', mode: 'category' };
      chartId = (await charts.save(chart)).id;
      shell.store.set({ openChartId: chartId });
      shell.activate('visualisera');
      await assertLayerVisible(assert, await waitFor(() => root.querySelector('.dm-map-preview.dm-ol .dm-ol-features canvas'), 8000, 'map in Visualisera'), 'Visualisera');
      assert.ok(root.querySelector('.dm-map-layer'), 'layer card');
      await waitFor(() => root.querySelectorAll('.dm-right .dm-map-legend-list li').length === 2, 5000, 'legend with two categories in the inspector');
      // Inhämta: a QGIS project with its data file becomes a map view.
      const geojson = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { namn: 'Zon 1', klass: 'A' }, geometry: square(16, 58, 0.3) }, { type: 'Feature', properties: { namn: 'Zon 2', klass: 'B' }, geometry: square(16.5, 58, 0.3) }] };
      const dataFile = new File([JSON.stringify(geojson)], 'zoner.geojson', { type: 'application/geo+json' });
      const xml = '<!DOCTYPE qgis PUBLIC \'http://mrcc.com/qgis.dtd\' \'SYSTEM\'><qgis projectname="Zoner" version="3.34.0"><title>Zoner</title><layer-tree-group><layer-tree-layer id="z1" name="Zoner" checked="Qt::Checked"/></layer-tree-group><projectlayers><maplayer geometry="Polygon" type="vector"><id>z1</id><datasource>./zoner.geojson</datasource><layername>Zoner</layername><provider>ogr</provider><renderer-v2 type="categorizedSymbol" attr="klass"><categories><category render="true" symbol="0" value="A" label="A"/><category render="true" symbol="1" value="B" label="B"/></categories><symbols><symbol type="fill" name="0"><layer class="SimpleFill"><prop k="color" v="200,30,30,255"/></layer></symbol><symbol type="fill" name="1"><layer class="SimpleFill"><prop k="color" v="30,30,200,255"/></layer></symbol></symbols></renderer-v2></maplayer></projectlayers></qgis>';
      const zip = D.require('platform/storage/zip');
      const qgz = new File([await zip.createZip({ 'zoner.qgs': xml })], 'zoner.qgz');
      shell.activate('inhamta');
      const dz = await waitFor(() => root.querySelector('dm-dropzone'), 5000, 'dropzone');
      dz.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [qgz, dataFile] }, bubbles: true }));
      await waitFor(() => buttonByText(t('import.project.create')), 8000, 'project step');
      assert.ok(Array.from(root.querySelectorAll('.dm-center .dm-list-item')).some((e) => e.textContent.includes('zoner.geojson')), 'the data file is listed as the layer source');
      buttonByText(t('import.project.create')).click();
      await waitFor(() => buttonByText(t('import.project.open')), 15000, 'map view created');
      projectChart = (await charts.list()).find((c) => c.name === 'Zoner');
      assert.ok(projectChart && projectChart.map.layers.length === 1 && projectChart.map.layers[0].colorBy.values.A === '#c81e1e', 'QGIS colours kept: ' + JSON.stringify(projectChart && projectChart.map.layers[0].colorBy));
      imported = shell.store.get().datasets.find((d) => d.source && d.source.fileName === 'zoner.geojson');
      assert.ok(imported, 'the data file was imported as a dataset');
      return 'ok';
    } finally {
      if (chartId) await charts.remove(chartId).catch(() => {});
      if (projectChart) await charts.remove(projectChart.id).catch(() => {});
      if (imported) await datasets.remove(imported.id).catch(() => {});
      if (areas) await datasets.remove(areas.id).catch(() => {});
      root.remove();
    }
  }, 120000);

  test('map aim: a press falls where OpenLayers has it on a scaled, zoomed, turned or finer map and in a pinch, and where the picture has it when the map has just been made lower', async (assert) => {
    const ol = await D.require('viz/ol').ensure(); const { trueAim } = D.require('viz/ol'); const own = ol.Map.prototype.getEventPixel;
    for (const [name, css, ratio, turn] of /** @type {Array<[string, string, number, number]>} */ ([['plain', '', 1, 0], ['whole and a half', 'width:600.5px; height:400.5px;', 1, 0], ['scaled', 'transform:scale(0.8); transform-origin:0 0;', 1, 0], ['scaled unevenly', 'transform:scale(1.25, 0.5); transform-origin:10px 20px;', 1, 0], ['zoomed', 'zoom:1.25;', 1, 0], ['turned', '', 1, 0.7], ['finer pixels', '', 2, 0], ['finer, scaled and turned', 'transform:scale(1.5); transform-origin:0 0;', 1.5, -0.4]])) {
      const el = document.createElement('div'); el.style.cssText = 'position:fixed; left:12px; top:9px; width:600px; height:400px; z-index:9000; background:white;' + css; document.body.appendChild(el);
      const map = trueAim(new ol.Map({ target: el, pixelRatio: ratio, layers: [], controls: [], view: new ol.View({ center: [1000, 2000], resolution: 2, rotation: turn, constrainResolution: false }), interactions: ol.interaction.defaults.defaults({ zoomDuration: 0 }) }));
      try {
        map.updateSize(); map.renderSync(); const vp = map.getViewport(); const r = vp.getBoundingClientRect(); const near = (/** @type {number[]} */ x, /** @type {number[]} */ y, d = 0.01) => Math.hypot(x[0] - y[0], x[1] - y[1]) <= d;
        const spot = (/** @type {number} */ fx, /** @type {number} */ fy) => ({ clientX: r.left + r.width * fx, clientY: r.top + r.height * fy });
        for (const at of [spot(0, 0), spot(0.3, 0.8), spot(1, 1)]) for (const ev of [at, new PointerEvent('pointerdown', at), { changedTouches: [at] }]) assert.ok(near(map.getEventPixel(ev), own.call(map, ev)), `${name}: ${map.getEventPixel(ev)} for ${own.call(map, ev)}`);
        // Two fingers drawn apart round their middle: what lies there stays there.
        const mid = spot(0.25, 0.75); const held = map.getEventCoordinate(mid); const was = map.getView().getResolution();
        const finger = (/** @type {string} */ type, /** @type {number} */ id, /** @type {number} */ dx) => (type === 'pointerup' ? document : vp).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, pointerId: id, pointerType: 'touch', isPrimary: id === 11, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: mid.clientX + dx, clientY: mid.clientY }));
        vp.setPointerCapture = () => {}; vp.releasePointerCapture = () => {};
        finger('pointerdown', 11, -20); finger('pointerdown', 12, 20); for (const d of [25, 30, 35, 40]) { finger('pointermove', 11, -d); finger('pointermove', 12, d); }
        map.renderSync(); const now = map.getEventCoordinate(mid); assert.ok(map.getView().getResolution() < was * 0.9, `${name}: the pinch came nearer: ${map.getView().getResolution()}`); assert.ok(Math.hypot(now[0] - held[0], now[1] - held[1]) < was * 3, `${name}: round the fingers: ${held} → ${now}`);
        finger('pointerup', 11, -40); finger('pointerup', 12, 40);
        // Lower in this moment, and nothing drawn since: the picture stands as it did, and so does what is pressed in it.
        const point = spot(0.5, 0.75); const seen = map.getEventPixel(point); el.style.height = '330px'; assert.ok(vp.getBoundingClientRect().height < r.height * 0.9, 'lower'); assert.ok(near(map.getEventPixel(point), seen, 0.6), `${name}: lower: ${map.getEventPixel(point)} for ${seen}, OpenLayers ${own.call(map, point)}`);
      } finally { map.setTarget(null); el.remove(); }
    }
    return 'ok';
  }, 60000);

  test('map view: Bearbeta draws its map in OpenLayers without a Blob worker or a lookup over the net, a large layer as VectorImage, a label as a text tooltip, a click in the inspector, the fit button beside the zoom and the view bar', async (assert) => {
    const LABEL = '<b>Plats</b> 7';
    const rows = Array.from({ length: 1600 }, (_, i) => [i === 7 ? LABEL : 'Plats ' + i, 16 + (i % 40) * 0.01, 59 + Math.floor(i / 40) * 0.01]);
    const meta = await datasets.create({ name: 'OL-karta i Bearbeta', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows });
    created.push(meta.id);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;';
    const right = document.createElement('div'); right.style.cssText = 'width:320px;';
    box.append(center, right); document.body.appendChild(box);
    const ol = await D.require('viz/ol').ensure();
    // Spies on what the build could do that the app never may (as tests/ol-plan.test.js for the plan map).
    const RealWorker = globalThis.Worker; const realFetch = globalThis.fetch; const realOpen = XMLHttpRequest.prototype.open;
    const workers = []; const requests = []; const fromOl = [];
    const inOl = () => /vendor\/ol\/ol\.js/.test(String(new Error().stack || ''));
    /** @type {any} */ (globalThis).Worker = class extends RealWorker { constructor(url, opts) { const own = inOl(); super(url, opts); if (own) workers.push(String(url)); } };
    globalThis.fetch = function (url) { requests.push(String(url)); if (inOl()) fromOl.push(String(url)); return realFetch.apply(this, arguments); };
    XMLHttpRequest.prototype.open = function (method, url) { requests.push(String(url)); if (inOl()) fromOl.push(String(url)); return realOpen.apply(this, arguments); };
    let view = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      view = D.require('ui/bearbeta/map-view').create(shell.ctx, { onTable() {}, tileFactory: () => ({}) });
      await view.render(await datasets.get(meta.id), { center, right });
      const hd = await waitFor(() => view.handle, 8000, 'the map');
      await hd.ready;
      const mapEl = /** @type {HTMLElement} */ (center.querySelector('.dm-view-frame > .dm-map-view.dm-ol'));
      assert.ok(mapEl && center.querySelector('.dm-view-frame > .dm-view-head .dm-view-title'), 'the head over the map, the map without margins');
      assert.ok(hd.map.getLayers().getArray().some((l) => l instanceof ol.layer.VectorImage), 'a VectorImage layer for 1 600 places');
      assert.ok(!hd.map.getLayers().getArray().some((l) => /WebGL/.test(l.constructor.name)), 'no WebGL layer');
      // The fit button beside the zoom, the north arrow, the scale; no rotation (F146 b).
      const fitBtn = mapEl.querySelector('.ol-control [data-map-fit]');
      assert.ok(fitBtn && fitBtn.getAttribute('data-tip') === t('map.fit.all') && !fitBtn.hasAttribute('title'), 'Anpassa till alla lager by the zoom, with the app\'s tip');
      assert.ok(mapEl.querySelector('[data-map-north]') && mapEl.querySelector('.ol-scale-line'), 'the north arrow and the scale');
      hd.map.getView().setRotation(1);
      assert.equal(hd.map.getView().getRotation(), 0, 'the map does not turn');
      // The view bar: pan and zoom, fit and Avmarkera; no rotation.
      const bar = /** @type {any} */ (center.querySelector('.dm-view-frame > dm-view-bar'));
      assert.ok(bar, 'the view bar at the bottom');
      const tools = Array.from(bar.querySelectorAll('[data-view-tool]')).map((b) => b.getAttribute('data-view-tool'));
      assert.ok(['panLeft', 'zoomIn', 'zoomOut', 'fit', 'deselect'].every((x) => tools.includes(x)) && !tools.includes('rotate'), 'its buttons: ' + tools.join(' '));
      const z0 = hd.map.getView().getZoom();
      bar.actions.zoomIn(); await waitFor(() => hd.map.getView().getZoom() > z0 + 0.5, 3000, 'zoomed in');
      fitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await waitFor(() => olh.inView(hd.map, hd.ownExtent()), 3000, 'fitted to all again');
      // The label as a tooltip, as text; a click shows the place in the inspector, and Avmarkera lets it go.
      const at = [16 + 7 * 0.01, 59];
      hd.fitExtent(hd.toMap(at).concat(hd.toMap(at)), { maxZoom: 14 });
      hd.map.renderSync();
      olh.pointer(view, 'pointermove', at, { buttons: 0 });
      const tip = /** @type {HTMLElement} */ (await waitFor(() => { const el = mapEl.querySelector('.dm-ol-tooltip'); return el && !el.hidden ? el : null; }, 3000, 'the tooltip'));
      assert.ok(tip.textContent === LABEL && !tip.querySelector('b'), 'the label as text: ' + tip.innerHTML);
      await olh.clickAt(view, at);
      await waitFor(() => right.querySelector('[data-pane-section="selected"] dm-kv'), 3000, 'the place in the inspector');
      assert.ok(right.textContent.includes(LABEL) && !right.querySelector('dm-kv b'), 'its values as text');
      bar.actions.deselect();
      // Let go, Fråga AI (P-537), the layer's facts, Mät (P-418) and the ground (P-438) are what the inspector has.
      await waitFor(() => !view.state.selected && !right.querySelector('[data-pane-section="selected"]') && right.querySelector('[data-pane-section="layer"] dm-kv') && right.querySelector('[data-map-ai-toggle]') && right.querySelector('[data-pane-section="measure"] [data-measure-mode="line"]') && right.querySelector('[data-pane-section="ground"] [data-ground-none]'), 3000, 'let go');
      // An arrow pressed before the map has drawn a frame, when it has no pixels to reckon from, moves it too (P-726).
      const pixels = hd.map.getCoordinateFromPixel; const c0 = hd.map.getView().getCenter()[0];
      hd.map.getCoordinateFromPixel = () => null;
      try { bar.actions.panRight(); await waitFor(() => hd.map.getView().getCenter()[0] > c0, 3000, 'moved without a frame'); } finally { hd.map.getCoordinateFromPixel = pixels; }
      hd.map.getView().cancelAnimations(); hd.fitExtent(hd.toMap(at).concat(hd.toMap(at)), { maxZoom: 14 }); hd.map.renderSync();
      // Mät in a map that is no plan: a point's coordinates in SWEREF 99 TM, in the map's words; Esc stops it and the map answers clicks again.
      view.measurer.start('point');
      assert.equal(hd.el.getAttribute('data-plan-measuring'), 'point');
      await olh.clickAt(view, at);
      const res = await waitFor(() => view.measurer.result, 3000, 'a point measured');
      const back = D.require('data/geo').wgs84ToSweref(at[0], at[1]);
      assert.ok(Math.abs(res.plan[0] - back[0]) < 40 && Math.abs(res.plan[1] - back[1]) < 40, 'where it was clicked: ' + res.plan);
      assert.ok(right.querySelector('[data-measure-method]').textContent === t('measure.method.point.map', { plan: 'SWEREF 99 TM' }), right.querySelector('[data-measure-method]').textContent);
      const kept = view.measurer.kept();
      assert.ok(kept.length === 1 && kept[0].geometry.type === 'Point' && /^N /.test(kept[0].text), JSON.stringify(kept));
      // The ground's section under it follows what is measured, through the view's own wiring (P-438).
      await waitFor(() => right.querySelector('[data-pane-section="ground"] [data-ground-save]'), 5000, 'the measurement in Mark, sikt och nät');
      bar.actions.deselect();
      assert.ok(!view.measurer.mode && !hd.el.hasAttribute('data-plan-measuring'), 'Esc stops it');
      view.measurer.start('point'); right.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assert.ok(!view.measurer.mode, 'also with the keys in the inspector');
      assert.equal(workers.length, 0, 'no worker made: ' + workers.join(', '));
      assert.ok(!requests.some((u) => /maptiler|epsg\.io|spatialreference|\/epsg\//i.test(u)), 'no lookup of a code: ' + requests.join(', '));
      assert.equal(fromOl.length, 0, 'no request from the code of OpenLayers: ' + fromOl.join(', '));
    } finally {
      globalThis.Worker = RealWorker; globalThis.fetch = realFetch; XMLHttpRequest.prototype.open = realOpen;
      if (view) view.destroy();
      box.remove(); root.remove();
    }
    return 'ok';
  }, 60000);

  test('map chart: Visualisera draws its map views in OpenLayers without a Blob worker or a lookup over the net, at the chart\'s height, with a click in the inspector, and the export stays headless', async (assert) => {
    const meta = await datasets.create({ name: 'OL-karta i Visualisera', columns: [{ name: 'namn', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['Ruta', JSON.stringify(square(17, 59, 0.5))]] });
    created.push(meta.id);
    const chart = charts.create('map', meta, 'OL-kartvy');
    chart.map = leaflet.defaultMap(await datasets.columns(meta.id), meta);
    chart.map.height = 300;
    const ol = await D.require('viz/ol').ensure();
    const RealWorker = globalThis.Worker; const realFetch = globalThis.fetch; const realOpen = XMLHttpRequest.prototype.open;
    const workers = []; const requests = [];
    const inOl = () => /vendor\/ol\/ol\.js/.test(String(new Error().stack || ''));
    /** @type {any} */ (globalThis).Worker = class extends RealWorker { constructor(url, opts) { const own = inOl(); super(url, opts); if (own) workers.push(String(url)); } };
    globalThis.fetch = function (url) { requests.push(String(url)); return realFetch.apply(this, arguments); };
    XMLHttpRequest.prototype.open = function (method, url) { requests.push(String(url)); return realOpen.apply(this, arguments); };
    const el = host(600, 400);
    el.style.height = '';
    const mount = document.createElement('div');
    mount.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
    document.body.appendChild(mount);
    let panel = null;
    try {
      // viz/render (the gallery, dashboards, presentations): an OpenLayers map at the chart's height, its export drawn headless.
      const picked = [];
      const hd = await D.require('viz/render').renderInto(chart, el, { onSelect: (sel) => picked.push(sel) });
      assert.ok(el._dmMap instanceof ol.Map && el.classList.contains('dm-ol'), 'an OpenLayers map');
      assert.equal(el.style.height, '300px', 'at the chart\'s height');
      assert.ok(hd.legend.length === 1 && hd.info.rows === 1, 'its legend and facts');
      const svg = await hd.svg();
      assert.ok(/<svg[^>]*width="600"/.test(svg) && /<path/.test(svg) && !/<image/.test(svg), 'the export is the layers, drawn headless');
      const layer = el._dmMap.getLayers().getArray().find((l) => l.getClassName && l.getClassName() === 'dm-ol-features');
      olh.pick(layer, olh.featuresOf(layer)[0]);
      assert.equal(picked.length === 1 && picked[0].properties.namn, 'Ruta', 'a click tells the chart\'s view');
      hd.finalize();
      assert.ok(!el._dmMap && !el.querySelector('.ol-viewport'), 'taken down');
      // The map panel: its live map in OpenLayers, at the chart's height.
      panel = D.require('ui/viz/map-panel').create({ chart, columns: await datasets.columns(meta.id), onChange() {}, log() {}, onInspect() {} });
      mount.appendChild(panel.el);
      const live = await waitFor(() => { const m = /** @type {any} */ (mount.querySelector('.dm-map-preview.dm-ol')); return m && m._dmMap ? m : null; }, 8000, 'the live map');
      assert.equal(live.style.height, '300px', 'the panel\'s map at the chart\'s height');
      await assertLayerVisible(assert, await waitFor(() => live.querySelector('.dm-ol-features canvas'), 5000, 'the features'), 'map panel');
      // The place of a new building (ui/bearbeta/site-map): in OpenLayers too, at its own height, fitted to the place.
      const site = D.require('ui/bearbeta/site-map').create({}, { tileFactory: () => { throw new Error('no tiles'); } });
      mount.appendChild(site.el);
      site.setDataset(meta.id);
      /** @type {HTMLDetailsElement} */ (site.el).open = true;
      await site.draw();
      const placed = await waitFor(() => site.handle, 8000, 'the place map');
      assert.ok(placed.map instanceof ol.Map && site.el.querySelector('[data-site-map-view]').style.height === '260px', 'the place map in OpenLayers');
      assert.ok(olh.inView(placed.map, placed.ownExtent()), 'fitted to the place');
      site.destroy();
      assert.equal(workers.length, 0, 'no worker made: ' + workers.join(', '));
      assert.ok(!requests.some((u) => /maptiler|epsg\.io|spatialreference|\/epsg\//i.test(u)), 'no lookup of a code: ' + requests.join(', '));
    } finally {
      globalThis.Worker = RealWorker; globalThis.fetch = realFetch; XMLHttpRequest.prototype.open = realOpen;
      if (panel) panel.destroy();
      el.remove(); mount.remove();
    }
    return 'ok';
  }, 60000);

  test('map measures: what was measured is drawn over a saved map with its value, on the live map, in the picture and on a published page, and only numbers and text are read (P-418)', async (assert) => {
    const mm = D.require('viz/map-measures');
    const line = { geometry: { type: 'LineString', coordinates: [[17, 60], [17.5, 60], [17.5, 60.1]] }, text: '35 km <b>' };
    const bad = [{ geometry: { type: 'LineString', coordinates: [[17, 'x"'], [17, 60]] }, text: 'a' }, { geometry: { type: 'constructor', coordinates: [1, 2] } }, null, { geometry: { type: 'Point', coordinates: [200, 0] } }];
    assert.deepEqual(mm.clean(bad.concat([line])), [line], 'the rest is left out');
    assert.deepEqual(mm.clean('x'), []);
    assert.deepEqual(mm.textAt({ type: 'LineString', coordinates: [[0, 0], [10, 0]] }), [5, 0], 'the middle of a line');
    const meta = await makeAreas();
    const chart = charts.create('map', meta, 'Mätt karta');
    chart.map = leaflet.defaultMap(await datasets.columns(meta.id), meta);
    chart.map.measures = bad.concat([line]);
    const prepared = await leaflet.prepare(chart);
    assert.deepEqual([prepared.layers.length, prepared.layers[prepared.layers.length - 1].features.length, prepared.rows], [2, 1, 3], 'a layer over the others, not counted among the rows');
    const svg = await (await leaflet.toBlob(chart, 'svg', { width: 600, height: 400 })).text();
    assert.ok(svg.includes('stroke-dasharray="6 4"') && svg.includes('35 km &lt;b&gt;') && !svg.includes('35 km <b>'), 'the picture has the line and its value as text');
    assert.ok((await leaflet.toBlob(chart, 'png', { width: 300, height: 200 })).size > 500);
    assert.ok((await leaflet.htmlFor('m1', chart)).includes('35 km \\u003cb>'), 'the published page has the value');
    const el = host();
    try {
      const hd = await D.require('viz/ol-map').create(el, chart, {});
      const g = hd.groups.find((x) => x.layer.kind === 'measures');
      const styles = g.group.getStyleFunction()(g.source.getFeatures()[0], 1);
      assert.ok(styles.length === 2 && styles[1].getText().getText() === '35 km <b>' && styles[0].getStroke().getLineDash().length === 2, 'dashed with its value');
      assert.ok(!g.group.get('dmPick'), 'a measure is not chosen');
      hd.finalize();
    } finally { el.remove(); }
    return 'ok';
  }, 30000);

  test('map chart: the legend follows the list of layers, a saved view is whole in the thumbnail, and a WMS address without a layer reads the service\'s (L21, L22, L24)', async (assert) => {
    const areas = await makeAreas(); const points = await makePoints();
    const chart = charts.create('map', areas, 'Två lager');
    chart.map = leaflet.defaultMap(await datasets.columns(areas.id), areas);
    chart.map.layers.push(leaflet.layerFor(await datasets.columns(points.id), points));
    const el = host(600, 600);
    let panel = null; const virtual = 'dataspatium-asset://tests/wms-pick';
    const reply = '<?xml version="1.0"?><WMS_Capabilities xmlns="http://www.opengis.net/wms" version="1.3.0"><Capability><Layer><Title>Rot</Title><Layer><Name>topo</Name><Title>Topografisk</Title></Layer></Layer></Capability></WMS_Capabilities>';
    D.net.virtual('tests/wms-pick', () => Promise.resolve({ kind: 'text', data: reply }));
    try {
      const hd = await D.require('viz/ol-map').create(el, chart, { noTiles: true });
      const top = chart.map.layers[chart.map.layers.length - 1].name;
      assert.equal(hd.legend[0].name, top, 'the topmost layer first');
      const svg = await (await leaflet.toBlob(chart, 'svg', { width: 600, height: 400 })).text();
      assert.ok(svg.indexOf('>Testpunkter<') < svg.indexOf('>Testområden<'), 'in the export too');
      assert.deepEqual(hd.view().size, [el.clientWidth, el.clientHeight]);
      hd.finalize();
      chart.map.view = { center: [59.75, 17.5], zoom: 8, size: [600, 600] };
      const small = await (await leaflet.toBlob(chart, 'svg', { width: 300, height: 300, thumbnail: true })).text();
      const whole = await (await leaflet.toBlob(chart, 'svg', { width: 600, height: 600, thumbnail: true })).text();
      const first = (s) => /<path[^>]* d="M\s*(-?[\d.]+)[ ,](-?[\d.]+)/.exec(s).slice(1).map(Number);
      const a = first(small); const b = first(whole);
      assert.ok(Math.abs(a[0] * 2 - b[0]) < 1 && Math.abs(a[1] * 2 - b[1]) < 1, `the same part of the map at half the size: ${a} and ${b}`);
      assert.ok(!small.includes('>Testpunkter<'), 'no legend over a thumbnail');
      chart.map.view = null;
      panel = D.require('ui/viz/map-panel').create({ chart, columns: await datasets.columns(areas.id), onChange() {}, log() {}, onInspect() {} });
      el.append(panel.el);
      const side = panel.side || panel.el; if (panel.side && !panel.el.contains(panel.side)) el.append(panel.side);
      const input = /** @type {any} */ (Array.from(side.querySelectorAll('dm-input')).find((x) => x.getAttribute('label') === t('map.add.wms')));
      input.value = virtual;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const wms = chart.map.layers.find((l) => l.kind === 'wms');
      assert.ok(wms && !wms.wms.layers, 'added without a layer');
      const card = Array.from(side.querySelectorAll('.dm-map-layer')).pop();
      assert.ok(card.hasAttribute('open') && card.querySelector('[data-map-wms-pick]'), 'its card stands open and says that a layer must be chosen');
      await waitFor(() => wms.wms.layers === 'topo', 8000, 'the service\'s layer chosen');
      return 'ok';
    } finally { if (panel) panel.destroy(); D.net.unvirtual('tests/wms-pick'); el.remove(); }
  }, 40000);

  test('map: the settings of a layer whose dataset is gone, or goes while it is read, say so (P-2291)', async (assert) => {
    const el = host(); const panels = []; const data = D.require('viz/data'); const real = data.geometryColumns;
    try {
      const make = async (name) => { const meta = await datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['a', 18.06, 59.33]] }); created.push(meta.id); return meta; };
      const open = async (meta) => { const chart = charts.create('map', meta, meta.name); const columns = await datasets.columns(meta.id); chart.map = leaflet.defaultMap(columns, meta); const panel = D.require('ui/viz/map-panel').create({ chart, columns, onChange() {}, log() {}, onInspect() {} }); panels.push(panel); el.append(panel.el, panel.side); return panel; };
      const told = (panel) => Array.from(panel.side.querySelectorAll('.dm-map-layer .dm-error'), (x) => x.textContent).join();
      // It goes in the middle of the reading.
      const going = await make('Försvinner'); const handle = await datasets.ensureOpen(going.id); const exec = handle.engine.exec; let asked = 0;
      handle.engine.exec = function (sql, params) { const got = exec.call(this, sql, params); if (/trim\(/.test(sql) && !asked++) datasets.remove(going.id); return got; };
      const first = await open(going); await waitFor(() => told(first) === t('err.dataset.gone'), 10000, 'the layer that went'); assert.ok(asked > 0);
      // Closed under the reading, and still there: read again.
      const closed = await make('Stängs'); let times = 0; data.geometryColumns = async (id) => { if (id === closed.id && !times++) throw Object.assign(new Error('SqliteEngine terminated'), { code: 'ended' }); return real(id); };
      const second = await open(closed); await waitFor(() => second.side.querySelector('.dm-map-layer dm-select'), 10000, 'the settings read again'); assert.deepEqual([told(second), times > 1], ['', true]);
      return 'ok';
    } finally { data.geometryColumns = real; for (const p of panels) p.destroy(); el.remove(); }
  }, 40000);

  test('map: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
