// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the OGC API – Tiles and WMTS client against simulated services (D.net.virtual): the landing page, /collections, the
 * tile set lists and /tileMatrixSets; templates in Web Mercator, vector tiles (Mapbox Vector Tiles) as OpenLayers' vector tile
 * layers (PLAN 0 d), the sets the map cannot draw (another grid) with their reasons, consent "basemaps" once per reading, tiles
 * as background and layer through the tile factory (never the net), and the dialog in a map view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ogc = D.require('api/ogc-tiles');
  const leaflet = D.require('viz/leaflet');
  const olMap = D.require('viz/ol-map');
  const consent = D.require('platform/consent');
  const t = D.require('ui/i18n').t;
  const B = 'dataspatium-asset://tests/geo/ogt/api';
  const P = '/geo/ogt/api';
  const REL = 'http://www.opengis.net/def/rel/ogc/1.0/';
  const URI = 'http://www.opengis.net/def/tilematrixset/OGC/1.0/';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const item = (href, type) => ({ rel: 'item', type, templated: true, href });
  /** The simulated service: path → JSON. */
  const ROUTES = {
    [P]: { title: 'Testgeodata', attribution: '<a href="https://x">© Testverket</a> &amp; co', links: [{ rel: 'self', href: B }, { rel: 'data', href: B + '/collections' }, { rel: REL + 'tiling-schemes', href: B + '/tileMatrixSets' }, { rel: REL + 'tilesets-map', href: B + '/map/tiles' }] },
    [P + '/collections']: { collections: [
      { id: 'orto', title: 'Ortofoto', links: [{ rel: REL + 'tilesets-map', href: P + '/collections/orto/map/tiles' }] },
      { id: 'vagar', title: 'Vägar', links: [{ rel: REL + 'tilesets-vector', href: B + '/collections/vagar/tiles' }] },
      { id: 'punkter', title: 'Punkter', links: [{ rel: 'items', href: B + '/collections/punkter/items' }] },
    ] },
    [P + '/map/tiles']: { tilesets: [{ title: 'Webbkarta', dataType: 'map', tileMatrixSetURI: URI + 'WebMercatorQuad', links: [{ rel: 'self', href: B + '/map/tiles/WebMercatorQuad' }, item(B + '/map/tiles/WebMercatorQuad/{tileMatrix}/{tileRow}/{tileCol}?f=png', 'image/png')] }] },
    [P + '/collections/orto/map/tiles']: { tilesets: [
      { title: 'SWEREF 99 TM', dataType: 'map', tileMatrixSetURI: URI + 'SWEREF99TM', crs: 'http://www.opengis.net/def/crs/EPSG/0/3006', links: [{ rel: 'self', href: B + '/collections/orto/map/tiles/SWEREF99TM' }] },
      { title: 'Webbkarta', dataType: 'map', tileMatrixSetId: 'WebMercatorQuad', links: [{ rel: 'self', href: B + '/collections/orto/map/tiles/WebMercatorQuad' }] },
      { title: 'Egen 3857', dataType: 'map', tileMatrixSetURI: B + '/tileMatrixSets/Egen3857', links: [{ rel: REL + 'tiling-scheme', href: B + '/tileMatrixSets/Egen3857' }, item(B + '/collections/orto/map/tiles/Egen3857/{tileMatrix}/{tileRow}/{tileCol}.jpg', 'image/jpeg')] },
    ] },
    [P + '/collections/orto/map/tiles/WebMercatorQuad']: { title: 'Ortofoto', attribution: 'Ortofoto © Testverket', tileMatrixSetLimits: [5, 8, 12].map((z) => ({ tileMatrix: String(z), minTileRow: 0, maxTileRow: 2 ** z - 1, minTileCol: 0, maxTileCol: 2 ** z - 1 })),
      links: [item(P + '/collections/orto/map/tiles/WebMercatorQuad/{tileMatrix}/{tileRow}/{tileCol}.png', 'image/png')] },
    [P + '/collections/orto/map/tiles/SWEREF99TM']: { links: [item(B + '/collections/orto/map/tiles/SWEREF99TM/{tileMatrix}/{tileRow}/{tileCol}.png', 'image/png')] },
    [P + '/tileMatrixSets/SWEREF99TM']: { id: 'SWEREF99TM', crs: 'http://www.opengis.net/def/crs/EPSG/0/3006', tileMatrices: [{ id: '0', scaleDenominator: 14628571.428, cellSize: 4096, pointOfOrigin: [-1200000, 8500000], tileWidth: 256, tileHeight: 256, matrixWidth: 3, matrixHeight: 5 }] },
    [P + '/tileMatrixSets/Egen3857']: { id: 'Egen3857', crs: 'http://www.opengis.net/def/crs/EPSG/0/3857', tileMatrices: [2, 3, 4].map((z) => ({ id: 'EPSG:3857:' + z, scaleDenominator: 559082264.0287178 / 2 ** z, pointOfOrigin: [-20037508.3427892, 20037508.3427892], cornerOfOrigin: 'topLeft', tileWidth: 256, tileHeight: 256, matrixWidth: 2 ** z, matrixHeight: 2 ** z })) },
    [P + '/collections/vagar/tiles']: { tilesets: [{ title: 'Vektor', dataType: 'vector', tileMatrixSetURI: URI + 'WebMercatorQuad', links: [item(B + '/collections/vagar/tiles/WebMercatorQuad/{tileMatrix}/{tileRow}/{tileCol}', 'application/vnd.mapbox-vector-tile')] }] },
  };
  const served = [];
  function serve() {
    D.net.virtual('tests/geo/ogt/', (url) => {
      served.push(url);
      const path = new URL(url).pathname.replace(/\/+$/, '');
      const body = ROUTES[path];
      return Promise.resolve(body ? { kind: 'text', data: JSON.stringify(body) } : { kind: 'text', data: '{"code":"NotFound"}', status: 404 });
    });
    D.net.virtual('tests/geo/ogt-empty/', () => Promise.resolve({ kind: 'text', data: JSON.stringify({ title: 'Tom', links: [] }) }));
  }
  /** Consent "basemaps" asked through a stub (the test page grants every purpose through localStorage otherwise). */
  async function withConsent(answer, fn) {
    const key = 'dataspatium.consent';
    const override = localStorage.getItem(key);
    localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('basemaps');
    await consent.set('basemaps', null);
    const asked = [];
    let allow = answer;
    consent.setAsker(async (purpose, info) => { asked.push(purpose + ':' + info.host); return { allow, remember: false }; });
    try { return await fn(asked, (v) => { allow = v; }); } finally {
      consent.setAsker(null);
      await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null);
      if (override !== null) localStorage.setItem(key, override);
    }
  }

  test('tiles: addresses, tile matrix sets and templates', async (assert) => {
    assert.deepEqual(ogc.landingOf('https://x.se/ogc/collections/orto/map/tiles/WebMercatorQuad?f=json'), { landing: 'https://x.se/ogc', collection: 'orto' });
    assert.deepEqual(ogc.landingOf('https://x.se/ogc/'), { landing: 'https://x.se/ogc', collection: '' });
    assert.deepEqual(ogc.landingOf('https://x.se/ogc/tileMatrixSets/WebMercatorQuad'), { landing: 'https://x.se/ogc', collection: '' });
    assert.deepEqual(ogc.landingOf('https://x.se/ogc/map/tiles'), { landing: 'https://x.se/ogc', collection: '' });
    assert.equal(ogc.resolveHref('/a/{tileMatrix}/{tileRow}/{tileCol}.png', 'https://x.se/ogc/collections'), 'https://x.se/a/{tileMatrix}/{tileRow}/{tileCol}.png', 'placeholders survive resolving');
    assert.ok(ogc.WEB_MERCATOR.test('WebMercatorQuad') && ogc.WEB_MERCATOR.test('GoogleMapsCompatible') && !ogc.WEB_MERCATOR.test('WorldCRS84Quad'));
    const egen = ROUTES[P + '/tileMatrixSets/Egen3857'];
    const levels = ogc.webMercatorLevels(egen);
    assert.deepEqual(Array.from(levels.entries()), [['EPSG:3857:2', 2], ['EPSG:3857:3', 3], ['EPSG:3857:4', 4]]);
    assert.equal(ogc.matrixPattern(levels), 'EPSG:3857:{z}');
    assert.equal(ogc.matrixPattern(new Map([['0', 0], ['1', 1]])), '{z}');
    assert.equal(ogc.matrixPattern(new Map([['a', 0], ['b', 1]])), null, 'names that are not zoom levels');
    assert.equal(ogc.webMercatorLevels(ROUTES[P + '/tileMatrixSets/SWEREF99TM']), null, 'SWEREF 99 TM is another grid');
    assert.equal(ogc.webMercatorLevels(Object.assign({}, egen, { tileMatrices: egen.tileMatrices.map((m) => Object.assign({}, m, { tileWidth: 512 })) })), null, '512-pixel tiles are another grid');
    assert.equal(ogc.webMercatorLevels(Object.assign({}, egen, { tileMatrices: egen.tileMatrices.map((m) => Object.assign({}, m, { cornerOfOrigin: 'bottomLeft' })) })), null);
    // Leaflet takes only http(s) addresses with {z}, {x} and {y}; the attribution is escaped (Leaflet shows it as HTML).
    assert.equal(leaflet.tilesSource({ template: 'javascript:alert(1)//{z}/{x}/{y}' }), null);
    assert.equal(leaflet.tilesSource({ template: 'https://x.se/{z}/{x}.png' }), null);
    const src = leaflet.tilesSource({ template: 'https://x.se/{z}/{y}/{x}.png', attribution: '<img src=x onerror=alert(1)>', minNativeZoom: 2, maxNativeZoom: 12 });
    assert.equal(src.url, 'https://x.se/{z}/{y}/{x}.png');
    assert.equal(src.attribution, '&lt;img src=x onerror=alert(1)&gt;');
    assert.deepEqual(src.native, { minNativeZoom: 2, maxNativeZoom: 12 });
    assert.ok(leaflet.BASEMAPS.includes('tiles'));
    return 'ok';
  });

  test('tiles: a service is read from its landing page after one consent, and its tile sets become Web Mercator templates or say why not', async (assert) => {
    serve();
    await withConsent(true, async (asked) => {
      const reader = ogc.client();
      served.length = 0;
      const service = await ogc.discover(B + '/collections/orto?f=json', reader);
      assert.equal(service.landing, B); assert.equal(service.collection, 'orto'); assert.equal(service.title, 'Testgeodata');
      assert.equal(service.attribution, '© Testverket & co', 'the attribution as plain text');
      assert.deepEqual(service.sources.map((s) => [s.key, s.title, s.kind]), [['map:', 'Testgeodata', 'map'], ['map:orto', 'Ortofoto', 'map'], ['vector:vagar', 'Vägar', 'vector']], 'the dataset first; a collection without tiles is left out');
      assert.equal(service.sources[1].url, B + '/collections/orto/map/tiles', 'a root-relative link resolved against the service');
      assert.equal(service.tileMatrixSets, B + '/tileMatrixSets');
      assert.ok(served.every((u) => new URL(u).searchParams.get('f') === 'json'), 'JSON asked for: ' + served.join(' '));
      // The collection's sets: Web Mercator first.
      const sets = await ogc.tilesets(service.sources[1], reader);
      assert.deepEqual(sets.map((s) => [s.id, s.webMercator]), [['WebMercatorQuad', true], ['SWEREF99TM', false], ['Egen3857', false]]);
      // WebMercatorQuad without a template in the list: its own document gives it, with the levels the service has.
      const web = await ogc.resolve(sets[0], service, reader);
      assert.equal(web.template, B + '/collections/orto/map/tiles/WebMercatorQuad/{z}/{y}/{x}.png');
      assert.deepEqual([web.minNativeZoom, web.maxNativeZoom, web.format, web.attribution], [5, 12, 'image/png', 'Ortofoto © Testverket']);
      // SWEREF 99 TM is read from /tileMatrixSets and refused; a set in Web Mercator's grid under another name is drawn.
      await assert.throws(() => ogc.resolve(sets[1], service, reader), new RegExp(t('map.tiles.err.tms', { tms: 'SWEREF99TM' }).slice(0, 20)));
      const own = await ogc.resolve(sets[2], service, reader);
      assert.equal(own.template, B + '/collections/orto/map/tiles/Egen3857/EPSG:3857:{z}/{y}/{x}.jpg');
      assert.deepEqual([own.minNativeZoom, own.maxNativeZoom, own.format, own.attribution], [2, 4, 'image/jpeg', '© Testverket & co']);
      // The dataset's own tiles keep their query string; vector tiles are drawn as vector tiles (PLAN 0 d).
      const whole = await ogc.resolve((await ogc.tilesets(service.sources[0], reader))[0], service, reader);
      assert.equal(whole.template, B + '/map/tiles/WebMercatorQuad/{z}/{y}/{x}?f=png');
      assert.deepEqual([whole.minNativeZoom, whole.maxNativeZoom], [0, 24]);
      const vector = await ogc.tilesets(service.sources[2], reader);
      const vt = await ogc.resolve(vector[0], service, reader);
      assert.deepEqual([vt.template, vt.format, vt.vector, vt.layers, vt.minNativeZoom, vt.maxNativeZoom], [B + '/collections/vagar/tiles/WebMercatorQuad/{z}/{y}/{x}', 'application/vnd.mapbox-vector-tile', true, [], 0, 24], 'a vector tile set');
      assert.deepEqual(asked, ['basemaps:tests'], 'asked once for the whole reading');
      // A service without tiles says so; a new reading asks again.
      await assert.throws(() => ogc.discover('dataspatium-asset://tests/geo/ogt-empty/api', ogc.client()), new RegExp(t('map.tiles.err.none')));
      assert.equal(asked.length, 2);
      await assert.throws(() => ogc.discover('ftp://x.se/ogc', ogc.client()));
    });
    await withConsent(false, async () => {
      served.length = 0;
      await assert.throws(() => ogc.discover(B, ogc.client()));
      assert.equal(served.length, 0, 'nothing read without consent');
    });
    return 'ok';
  }, 30000);

  /** A WMTS's capabilities: a layer with a REST template and one by KVP, Web Mercator (two levels named EPSG:3857:z) and SWEREF 99 TM. */
  const WMTS_CAPS = `<?xml version="1.0" encoding="UTF-8"?>
<Capabilities xmlns="http://www.opengis.net/wmts/1.0" xmlns:ows="http://www.opengis.net/ows/1.1" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.0.0">
  <ows:ServiceIdentification><ows:Title>Testkartor</ows:Title></ows:ServiceIdentification>
  <ows:ServiceProvider><ows:ProviderName>Testverket</ows:ProviderName></ows:ServiceProvider>
  <ows:OperationsMetadata><ows:Operation name="GetTile"><ows:DCP><ows:HTTP><ows:Get xlink:href="dataspatium-asset://tests/geo/wmts/service?"/></ows:HTTP></ows:DCP></ows:Operation></ows:OperationsMetadata>
  <Contents>
    <Layer><ows:Title>Topografisk</ows:Title><ows:Identifier>topo</ows:Identifier><Style isDefault="true"><ows:Identifier>default</ows:Identifier></Style>
      <Format>image/png</Format><TileMatrixSetLink><TileMatrixSet>3006</TileMatrixSet></TileMatrixSetLink><TileMatrixSetLink><TileMatrixSet>3857</TileMatrixSet></TileMatrixSetLink>
      <ResourceURL format="image/png" resourceType="tile" template="dataspatium-asset://tests/geo/wmts/rest/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png"/></Layer>
    <Layer><ows:Title>Ortofoto</ows:Title><ows:Identifier>orto</ows:Identifier><Style isDefault="true"><ows:Identifier>normal</ows:Identifier></Style>
      <Format>image/jpeg</Format><TileMatrixSetLink><TileMatrixSet>3857</TileMatrixSet><TileMatrixSetLimits><TileMatrixLimits><TileMatrix>EPSG:3857:3</TileMatrix></TileMatrixLimits></TileMatrixSetLimits></TileMatrixSetLink></Layer>
    <TileMatrixSet><ows:Identifier>3857</ows:Identifier><ows:SupportedCRS>urn:ogc:def:crs:EPSG::3857</ows:SupportedCRS>
      <TileMatrix><ows:Identifier>EPSG:3857:2</ows:Identifier><ScaleDenominator>139770566.00717944</ScaleDenominator><TopLeftCorner>-20037508.3427892 20037508.3427892</TopLeftCorner><TileWidth>256</TileWidth><TileHeight>256</TileHeight></TileMatrix>
      <TileMatrix><ows:Identifier>EPSG:3857:3</ows:Identifier><ScaleDenominator>69885283.00358972</ScaleDenominator><TopLeftCorner>-20037508.3427892 20037508.3427892</TopLeftCorner><TileWidth>256</TileWidth><TileHeight>256</TileHeight></TileMatrix>
    </TileMatrixSet>
    <TileMatrixSet><ows:Identifier>3006</ows:Identifier><ows:SupportedCRS>urn:ogc:def:crs:EPSG::3006</ows:SupportedCRS>
      <TileMatrix><ows:Identifier>0</ows:Identifier><ScaleDenominator>14628571.428</ScaleDenominator><TopLeftCorner>8500000 -1200000</TopLeftCorner><TileWidth>256</TileWidth><TileHeight>256</TileHeight></TileMatrix>
    </TileMatrixSet>
  </Contents>
</Capabilities>`;

  test('tiles: a service whose landing page ends with a slash is read with a sign-in, which follows no redirect (P-312)', async (assert) => {
    const at = 'https://cde.example/geo/1.0/projects/p-1'; const asked = /** @type {string[]} */ ([]); const rel = 'http://www.opengis.net/def/rel/ogc/1.0/tilesets-vector';
    const reader = (/** @type {Error|null} */ other) => ({ get: async (/** @type {string} */ url) => {
      asked.push(url.slice(at.length)); if (other) throw other; if (url === at) throw new TypeError('Failed to fetch');
      return url === at + '/' ? { title: 'Projektet', links: [{ rel: 'data', href: at + '/collections' }] } : { collections: [{ id: 'd.punkter', title: 'Punkter', links: [{ rel, href: at + '/collections/d.punkter/tiles' }] }] };
    } });
    const got = await ogc.discover(at + '/', reader(null)); assert.deepEqual(asked, ['', '/', '/collections']); assert.deepEqual(got.sources.map((/** @type {any} */ s) => [s.kind, s.id, s.url]), [['vector', 'd.punkter', at + '/collections/d.punkter/tiles']]);
    asked.length = 0; await assert.throws(() => ogc.discover(at, reader(new Error('403'))), /403/); assert.deepEqual(asked, [''], 'an answer is an answer');
    return 'ok';
  });

  test('tiles: a WMTS is read from its capabilities after one consent, its layers and tile matrix sets become the same templates (REST and KVP), and another grid says why not', async (assert) => {
    const asked = [];
    D.net.virtual('tests/geo/wmts/', (url) => { asked.push(url); return Promise.resolve(/request=getcapabilities/i.test(url) ? { kind: 'text', data: WMTS_CAPS } : { kind: 'text', data: 'nej', status: 404 }); });
    assert.ok(ogc.isWmts('https://x.se/wmts') && ogc.isWmts('https://x.se/a/WMTSCapabilities.xml') && !ogc.isWmts('https://x.se/ogcapi'), 'a WMTS address');
    assert.equal(ogc.wmtsCapabilities('https://x.se/wmts?request=GetMap&nyckel=1'), 'https://x.se/wmts?nyckel=1&SERVICE=WMTS&REQUEST=GetCapabilities&VERSION=1.0.0', 'the capabilities address keeps its own parameters');
    await withConsent(true, async (consents) => {
      const reader = ogc.client();
      const service = await ogc.discover('dataspatium-asset://tests/geo/wmts/service', reader);
      assert.deepEqual([service.title, service.attribution, service.sources.map((s) => [s.id, s.title])], ['Testkartor', 'Testverket', [['topo', 'Topografisk'], ['orto', 'Ortofoto']]], 'the layers as sources');
      const topo = await ogc.tilesets(service.sources[0], reader);
      assert.deepEqual(topo.map((x) => [x.id, x.webMercator]), [['3857', true], ['3006', false]], 'Web Mercator first');
      const rest = await ogc.resolve(topo[0], service, reader);
      assert.deepEqual([rest.template, rest.minNativeZoom, rest.maxNativeZoom, rest.format, rest.attribution], ['dataspatium-asset://tests/geo/wmts/rest/default/3857/EPSG:3857:{z}/{y}/{x}.png', 2, 3, 'image/png', 'Testverket'], 'the REST template');
      await assert.throws(() => ogc.resolve(topo[1], service, reader), new RegExp(t('map.tiles.err.tms', { tms: '3006' }).slice(0, 20)));
      const orto = await ogc.resolve((await ogc.tilesets(service.sources[1], reader))[0], service, reader);
      assert.equal(orto.template, 'dataspatium-asset://tests/geo/wmts/service?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=orto&STYLE=normal&TILEMATRIXSET=3857&FORMAT=image%2Fjpeg&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}', 'the KVP address');
      assert.deepEqual([orto.minNativeZoom, orto.maxNativeZoom], [3, 3], 'the levels the layer has');
      assert.ok(leaflet.tilesSource({ template: orto.template }), 'drawn as map tiles');
      assert.deepEqual([consents, asked.length], [['basemaps:tests'], 1], 'one consent and one reading');
    });
    return 'ok';
  }, 30000);

  test('sld: an SLD file\'s style for a map layer: one symbolizer, colours by category and by range, the label, and what was not read', async (assert) => {
    const sld = D.require('viz/sld');
    const wrap = (rules) => `<?xml version="1.0"?><StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc"><NamedLayer><Name>lager</Name><UserStyle><Title>Markanvändning</Title><FeatureTypeStyle>${rules}</FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>`;
    const poly = (fill, stroke, width) => `<PolygonSymbolizer><Fill><CssParameter name="fill">${fill}</CssParameter><CssParameter name="fill-opacity">0.6</CssParameter></Fill><Stroke><CssParameter name="stroke">${stroke}</CssParameter><CssParameter name="stroke-width">${width}</CssParameter></Stroke></PolygonSymbolizer>`;
    const eq = (v, fill) => `<Rule><Title>${v}</Title><ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>typ</ogc:PropertyName><ogc:Literal>${v}</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>${poly(fill, '#333333', 1)}</Rule>`;
    // One rule: the layer's style, and a label.
    const one = sld.parse(wrap(`<Rule>${poly('#FFCC00', '#996600', 2)}<TextSymbolizer><Label><ogc:PropertyName>namn</ogc:PropertyName></Label></TextSymbolizer></Rule>`));
    assert.deepEqual([one.name, one.style, one.colorBy, one.label, one.left], ['Markanvändning', { fillColor: '#ffcc00', fillOpacity: 0.6, color: '#996600', weight: 2 }, null, 'namn', []]);
    // Rules on one property's values: colours by category.
    const cat = sld.parse(wrap(eq('skog', '#228B22') + eq('åker', '#F5DEB3')));
    assert.deepEqual(cat.colorBy, { column: 'typ', mode: 'category', values: { skog: '#228b22', åker: '#f5deb3' }, labels: { skog: 'skog', åker: 'åker' } });
    // Ranges: between, and open at either end; a line has no fill; dashes and icons are named as not read.
    const range = (filter, color) => `<Rule><ogc:Filter>${filter}</ogc:Filter><LineSymbolizer><Stroke><CssParameter name="stroke">${color}</CssParameter><CssParameter name="stroke-dasharray">4 2</CssParameter></Stroke></LineSymbolizer></Rule>`;
    const lit = (op, v) => `<ogc:${op}><ogc:PropertyName>hastighet</ogc:PropertyName><ogc:Literal>${v}</ogc:Literal></ogc:${op}>`;
    const grad = sld.parse(wrap(range(lit('PropertyIsLessThan', 50), '#00FF00') + range('<ogc:PropertyIsBetween><ogc:PropertyName>hastighet</ogc:PropertyName><ogc:LowerBoundary><ogc:Literal>50</ogc:Literal></ogc:LowerBoundary><ogc:UpperBoundary><ogc:Literal>80</ogc:Literal></ogc:UpperBoundary></ogc:PropertyIsBetween>', '#FFFF00') + range(lit('PropertyIsGreaterThanOrEqualTo', 80), '#FF0000')));
    assert.deepEqual(grad.colorBy.ranges.map((r) => [r.lower, r.upper, r.color]), [[-Infinity, 50, '#00ff00'], [50, 80, '#ffff00'], [80, Infinity, '#ff0000']]);
    assert.deepEqual([grad.style.fillOpacity, grad.left], [0, ['stroke-dasharray']]);
    // Applied to a layer: a colour by a column the dataset lacks is left out; the bounds stay numbers.
    const layer = { kind: 'dataset', name: 'Vägar', style: { radius: 4 }, colorBy: { column: null, mode: 'none' } };
    const applied = sld.apply(layer, grad, ['hastighet', 'namn']);
    assert.ok(applied.colorBy.mode === 'graduated' && applied.colorBy.ranges[0].lower < -1e300 && applied.style.radius === 4 && applied.name === 'Vägar', JSON.stringify(applied.colorBy));
    assert.deepEqual(sld.apply(layer, cat, ['namn']).colorBy, { column: null, mode: 'none' }, 'no such column');
    // What could not be used, in words for the screen.
    assert.deepEqual(sld.lacks(cat, ['namn']), [t('map.sld.left.column', { name: 'typ' })], 'the column the dataset lacks');
    assert.deepEqual(sld.lacks(cat, ['typ']), []);
    const other = sld.parse(wrap(eq('skog', '#228B22') + `<Rule><ogc:Filter><ogc:PropertyIsEqualTo><ogc:Function name="area"><ogc:PropertyName>typ</ogc:PropertyName></ogc:Function><ogc:Literal>5</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>${poly('#FF0000', '#333333', 1)}</Rule>`));
    assert.deepEqual([other.colorBy, sld.lacks(other, ['typ'])], [null, [t('map.sld.left.Rule')]], 'a filter the app cannot try');
    // Rules that cannot be used leave the layer's colours as they were, never the first rule's on everything.
    const own = { style: { color: '#123456', radius: 4 }, colorBy: { column: 'namn', mode: 'category' } };
    for (const [x, columns] of [[other, ['typ']], [cat, ['namn']]]) { const kept = sld.apply(own, x, columns); assert.deepEqual([sld.unusable(x, columns), kept.style, kept.colorBy], [true, own.style, own.colorBy], 'the layer as it was'); }
    assert.ok(!sld.unusable(cat, ['typ']) && !sld.unusable(one, []), 'usable ones are used');
    assert.deepEqual(sld.lacks(grad, ['hastighet']), [t('map.sld.left.stroke-dasharray')]);
    await assert.throws(() => sld.parse('<html/>'), new RegExp(t('map.sld.err').slice(0, 15)));
    await assert.throws(() => sld.parse(wrap('<Rule><Title>tom</Title></Rule>')), new RegExp(t('map.sld.err.empty').slice(0, 15)));
    return 'ok';
  });

  test('sld: rules over several columns with And, Or, Not and ElseFilter colour the features they hold for (P-1836)', async (assert) => {
    const sld = D.require('viz/sld'); const leaflet = D.require('viz/leaflet');
    const wrap = (...sets) => `<StyledLayerDescriptor xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc"><NamedLayer><Name>x</Name><UserStyle>${sets.map((s) => `<FeatureTypeStyle>${s}</FeatureTypeStyle>`).join('')}</UserStyle></NamedLayer></StyledLayerDescriptor>`;
    const fill = (c) => `<PolygonSymbolizer><Fill><CssParameter name="fill">${c}</CssParameter></Fill></PolygonSymbolizer>`;
    const edge = (c) => `<LineSymbolizer><Stroke><CssParameter name="stroke">${c}</CssParameter></Stroke></LineSymbolizer>`;
    const rule = (title, filter, symbol) => `<Rule>${title ? `<Title>${title}</Title>` : ''}${filter && filter !== 'else' ? `<ogc:Filter>${filter}</ogc:Filter>` : filter ? '<ElseFilter/>' : ''}${symbol}</Rule>`;
    const is = (op, column, value, more = '') => `<ogc:PropertyIs${op}${more}><ogc:PropertyName>${column}</ogc:PropertyName><ogc:Literal>${value}</ogc:Literal></ogc:PropertyIs${op}>`;
    const both = (name, ...parts) => `<ogc:${name}>${parts.join('')}</ogc:${name}>`;
    const [red, green, blue, grey, black] = ['#ff0000', '#00ff00', '#0000ff', '#888888', '#000000'];
    const read = sld.parse(wrap(rule('Stor skog', both('And', is('EqualTo', 'typ', 'skog'), is('GreaterThan', 'area', 10)), fill(green))
      + rule('', both('Or', is('EqualTo', 'typ', 'sjö'), both('And', is('Like', 'namn', '%vik', ' wildCard="%" singleChar="_" escapeChar="!"'), both('Not', is('EqualTo', 'typ', 'skog')))), fill(blue))
      + rule('Övrigt', 'else', fill(grey)), rule('Kant', is('GreaterThanOrEqualTo', 'area', 100), edge(red))));
    assert.deepEqual([read.left, read.colorBy.mode, read.colorBy.columns, read.colorBy.rules.length], [[], 'rules', ['typ', 'area', 'namn'], 4]);
    // As the map's definition keeps it, after a save.
    const own = { name: 'Mark', style: { weight: 3 }, colorBy: { column: 'typ', mode: 'category' } };
    const layer = JSON.parse(JSON.stringify(sld.apply(own, read, ['typ', 'area', 'namn'])));
    const at = (typ, area, namn) => ({ properties: { typ, area, namn } });
    const drawn = (on, list) => { const got = leaflet.styling(on, list); return { of: list.map((f) => got.styleOf(f.properties)), legend: got.legend }; };
    const got = drawn(layer, [at('skog', 11, 'A'), at('skog', 9, 'Långvik'), at('sjö', 2, null), at('åker', 5, 'Sandvik'), at('åker', 100, 'B')]);
    assert.deepEqual(got.of.map((s) => s.fillColor), [green, grey, blue, blue, grey], 'And, Or, Not, a pattern and what is left');
    assert.deepEqual([got.of[4].color, got.of[0].color, got.of[4].weight, got.of[4].fillOpacity > 0], [red, green, 3, true], 'the second set draws its edge over the area\'s fill');
    assert.deepEqual(got.legend, [{ color: green, label: 'Stor skog' }, { color: blue, label: t('map.legend.rule', { n: 2 }) }, { color: grey, label: 'Övrigt' }, { color: red, label: 'Kant' }]);
    // A feature no rule holds for is told of; a lone rule with a filter is no style for everything; a missing column leaves the layer's own.
    const lone = drawn(sld.apply(own, sld.parse(wrap(rule('Skog', is('EqualTo', 'typ', 'skog'), fill(green)))), ['typ']), [at('skog', 1), at('åker', 1), at(null, 1)]);
    assert.ok(lone.of[0].fillColor === green && lone.of[1].fillColor !== green && lone.of[2].fillColor === lone.of[1].fillColor, JSON.stringify(lone.of));
    assert.equal(lone.legend[1].label, t('map.legend.norule'));
    assert.deepEqual([sld.unusable(read, ['typ']), sld.apply(own, read, ['typ']).colorBy, sld.lacks(read, ['typ'])], [true, own.colorBy, ['area', 'namn'].map((name) => t('map.sld.left.column', { name }))]);
    // Bounds as the file has them (QGIS: over 10, up to 20), and rules without a filter are one style.
    const range = (lo, hi, c) => rule('', both('And', is('GreaterThan', 'area', lo), is('LessThanOrEqualTo', 'area', hi)), fill(c));
    assert.deepEqual(drawn(sld.apply(own, sld.parse(wrap(range(0, 10, green) + range(10, 20, red))), ['area']), [at('', 10), at('', 10.5), at('', 20)]).of.map((s) => s.fillColor), [green, red, red]);
    const plain = sld.parse(wrap(rule('', '', fill(green)) + rule('', '', edge(black))));
    assert.deepEqual([plain.colorBy, plain.left, plain.style], [null, [], { fillColor: green, color: black }]);
    // An area without Fill has only its edge; the legend has the rules' titles; two columns held against each other (P-1852).
    const hollow = `<PolygonSymbolizer><Stroke><CssParameter name="stroke">${red}</CssParameter></Stroke></PolygonSymbolizer>`;
    assert.deepEqual(sld.parse(wrap(rule('', '', hollow))).style, { color: red, fillOpacity: 0 });
    const both2 = drawn(sld.apply(own, sld.parse(wrap(rule('', '', fill(green)), rule('Kant', is('EqualTo', 'typ', 'skog'), hollow))), ['typ']), [at('skog', 1)]).of[0];
    assert.ok(both2.fillColor === green && both2.fillOpacity > 0 && both2.color === red, 'an edge over an area leaves the fill: ' + JSON.stringify(both2));
    const titled = drawn(sld.apply(own, sld.parse(wrap(rule('Barrskog', is('EqualTo', 'typ', 'skog'), fill(green)) + rule('', is('EqualTo', 'typ', 'sjö'), fill(blue)))), ['typ']), [at('skog', 1), at('sjö', 1)]);
    assert.deepEqual(titled.legend, [{ color: green, label: 'Barrskog' }, { color: blue, label: 'sjö' }]);
    const two = (op) => `<ogc:PropertyIs${op}><ogc:PropertyName>area</ogc:PropertyName><ogc:PropertyName>krav</ogc:PropertyName></ogc:PropertyIs${op}>`;
    const versus = sld.parse(wrap(rule('Under', two('LessThan'), fill(red)) + rule('Lika', two('EqualTo'), fill(blue)) + rule('Mellan', '<ogc:PropertyIsBetween><ogc:PropertyName>area</ogc:PropertyName><ogc:LowerBoundary><ogc:PropertyName>krav</ogc:PropertyName></ogc:LowerBoundary><ogc:UpperBoundary><ogc:Literal>100</ogc:Literal></ogc:UpperBoundary></ogc:PropertyIsBetween>', edge(black)) + rule('Annars', 'else', fill(grey))));
    assert.deepEqual([versus.left, versus.colorBy.columns], [[], ['area', 'krav']]);
    const need = (area, krav) => ({ properties: { area, krav } });
    assert.deepEqual(drawn(sld.apply(own, versus, ['area', 'krav']), [need(9, 10), need(10, 10), need(10, 9.5), need(5, null)]).of.map((s) => [s.fillColor, s.color]), [[red, red], [blue, black], [black, black], [grey, grey]]);
    // The tests one by one: numbers as numbers, text as text, the empty, upper and lower case, a pattern's own signs.
    const m = (e, v) => leaflet.matches(Object.assign({ column: 'a' }, e), { a: v });
    assert.deepEqual([m({ op: 'lt', value: '9' }, 10), m({ op: 'lt', value: '9' }, '10'), m({ op: 'eq', value: '1.0' }, 1), m({ op: 'eq', value: '01' }, '1'), m({ op: 'ne', value: 'x' }, null), m({ op: 'null' }, ''), m({ op: 'eq', value: 'SKOG', nocase: true }, 'skog'), m({ op: 'eq', value: 'true' }, 1)], [false, false, true, false, false, true, true, true]);
    assert.deepEqual([m({ op: 'like', value: 'a*b*c' }, 'axxbyybzc'), m({ op: 'like', value: 'a?c' }, 'abbc'), m({ op: 'like', value: '100\\*' }, '100*'), m({ op: 'like', value: '100\\*' }, '1000'), m({ op: 'like', value: '*a'.repeat(30) + 'b' }, 'a'.repeat(5000)), m({ op: 'system' }, 1)], [true, false, true, false, false, false]);
    return 'ok';
  });

  test('tiles: map tiles as background and layer go through the tile factory after consent, only in Web Mercator', async (assert) => {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute; left:-10000px; top:0; width:600px; height:400px;';
    document.body.appendChild(el);
    try {
      await withConsent(true, async (asked, setAllow) => {
        const background = { url: B, collection: 'orto', tileset: 'WebMercatorQuad', template: B + '/collections/orto/map/tiles/WebMercatorQuad/{z}/{y}/{x}.png', minNativeZoom: 5, maxNativeZoom: 12, attribution: '<b>Test</b>' };
        const layer = leaflet.tilesLayer({ url: B, collection: 'orto', tileset: 'Egen3857', title: 'Egen', template: B + '/collections/orto/map/tiles/Egen3857/EPSG:3857:{z}/{y}/{x}.jpg', minNativeZoom: 2, maxNativeZoom: 4, attribution: '' });
        assert.equal(layer.kind, 'tiles'); assert.equal(layer.name, 'Egen');
        const chart = { kind: 'map', name: 'Rutor', map: { layers: [layer], basemap: 'tiles', tiles: background, custom: { url: '', attribution: '' }, legend: true, height: 400 } };
        const made = [];
        const factory = (url, opts) => { made.push({ url, opts }); return { addTo: () => {} }; };
        const hd = await olMap.create(el, chart, { tileFactory: factory });
        assert.deepEqual(made.map((m) => [m.url, m.opts.minNativeZoom, m.opts.maxNativeZoom, m.opts.opacity, m.opts.attribution, m.opts.layers]),
          [[background.template, 5, 12, undefined, '&lt;b&gt;Test&lt;/b&gt;', undefined], [layer.tiles.template, 2, 4, 1, '', undefined]], 'background first, then the layer, as plain tile layers');
        assert.equal(hd.legend.length, 0, 'no legend for tiles'); assert.equal(hd.imagery.length, 1);
        assert.ok(asked.length >= 1 && asked.every((a) => a === 'basemaps:tests'), asked.join(','));
        hd.finalize();
        // Published HTML carries both; the export draws no tiles.
        const html = await leaflet.htmlFor('m1', chart);
        const tiles = D.require('tests/ol-helpers').publishedSpec(html, 'm1').tiles;
        assert.ok(tiles.length === 2 && tiles.every((x) => !x.opts.layers), 'two tile layers in standalone HTML');
        assert.ok(html.includes('EPSG:3857:{z}/{y}/{x}.jpg') && html.includes('"maxNativeZoom":12'));
        assert.ok((await leaflet.toBlob(chart, 'svg', { width: 200, height: 120 })).size > 0);
        // In a grid of its own (SWEREF 99 TM) neither is drawn, and the map says so.
        made.length = 0;
        const grid = await olMap.create(el, Object.assign({}, chart, { map: Object.assign({}, chart.map, { crs: 3006 }) }), { tileFactory: factory });
        assert.equal(made.length, 0, 'no tiles in another grid'); assert.ok(grid.info.basemapProjection);
        grid.finalize();
        // Refused consent: nothing is created.
        setAllow(false);
        // In a map opened anew: the yes given once holds while the same map is open (B-314).
        const anew = /** @type {HTMLElement} */ (el.cloneNode(false)); el.replaceWith(anew);
        const denied = await olMap.create(anew, chart, { tileFactory: () => { throw new Error('must not be created'); } });
        assert.ok(denied.info.basemapDenied); assert.equal(denied.imagery.length, 0);
        denied.finalize(); anew.remove();
      });
    } finally { el.remove(); }
    return 'ok';
  }, 30000);

  /** Drive the dialog that is open: the address, Read service, then wait for the first drawable set. */
  async function readInDialog(address) {
    const dlg = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('[data-tiles-dialog]'), 5000, 'the dialog'));
    /** @type {any} */ (dlg.querySelector('[data-tiles-url]')).value = address;
    /** @type {HTMLElement} */ (dlg.querySelector('[data-tiles-read] button')).click();
    await waitFor(() => dlg.querySelector('[data-tiles-set]'), 5000, 'the tile sets');
    return dlg;
  }
  const noteOf = (dlg) => String(dlg.querySelector('[data-tiles-note]').textContent || '');
  const choose = (sel, value) => { sel.value = value; sel.dispatchEvent(new Event('change')); };
  const okButton = (dlg) => /** @type {HTMLElement} */ (Array.from(dlg.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button button')).pop());

  test('tiles: the dialog reads a service, picks a collection and a tile set, and explains the sets it cannot draw', async (assert) => {
    serve();
    const dialog = D.require('ui/viz/tiles-dialog');
    await withConsent(true, async () => {
      // An empty address and a service that never answers are told in words.
      const silent = dialog.open(null, { fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
      const dlg0 = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the dialog'));
      /** @type {HTMLElement} */ (dlg0.querySelector('[data-tiles-read] button')).click();
      await waitFor(() => noteOf(dlg0) === t('map.tiles.err.empty'), 5000, 'the address is asked for');
      dlg0.querySelector('[data-tiles-url]').value = 'https://ingen.exempel.se/ogcapi';
      /** @type {HTMLElement} */ (dlg0.querySelector('[data-tiles-read] button')).click();
      await waitFor(() => noteOf(dlg0) === t('map.tiles.err.reach'), 5000, 'no answer: ' + noteOf(dlg0));
      /** @type {HTMLElement} */ (Array.from(dlg0.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('common.cancel') || b.textContent.trim() === t('common.cancel')).querySelector('button')).click();
      assert.equal(await silent, null);
      const result = dialog.open(null);
      const dlg = await readInDialog(B + '/collections/orto');
      const ready = t('map.tiles.ready', { tms: 'WebMercatorQuad', min: 5, max: 12 });
      await waitFor(() => noteOf(dlg) === ready, 5000, 'the first set ready');
      const collection = /** @type {any} */ (dlg.querySelector('[data-tiles-collection]'));
      assert.equal(collection.value, '1', 'the collection the address named');
      assert.ok(collection.options[2].label.includes(t('map.tiles.vector')), 'vector tiles are marked');
      // Another grid says why it cannot be drawn; vector tiles are drawn (PLAN 0 d).
      choose(dlg.querySelector('[data-tiles-set]'), '1');
      await waitFor(() => noteOf(dlg).startsWith(t('map.tiles.err.tms', { tms: 'SWEREF99TM' }).slice(0, 20)), 5000, 'another grid');
      assert.ok(dlg.querySelector('[data-tiles-note]').classList.contains('dm-error'));
      choose(collection, '2');
      await waitFor(() => noteOf(dlg) === t('map.tiles.ready', { tms: 'WebMercatorQuad', min: 0, max: 24 }), 5000, 'vector tiles');
      choose(collection, '1');
      await waitFor(() => noteOf(dlg) === ready, 5000, 'back to the orthophoto');
      assert.equal(/** @type {any} */ (dlg.querySelector('[data-tiles-attribution]')).value, 'Ortofoto © Testverket', 'the service\'s attribution filled in');
      okButton(dlg).click();
      const def = await result;
      assert.deepEqual([def.url, def.collection, def.collectionTitle, def.serviceTitle, def.tileset, def.title, def.template, def.minNativeZoom, def.maxNativeZoom],
        [B, 'orto', 'Ortofoto', 'Testgeodata', 'WebMercatorQuad', 'Ortofoto', B + '/collections/orto/map/tiles/WebMercatorQuad/{z}/{y}/{x}.png', 5, 12]);
      assert.equal(dialog.summary(def), 'Testgeodata · Ortofoto · WebMercatorQuad');
      // Confirmed on vector tiles: a vector tile definition, without a source to sign in through.
      const again = dialog.open(null);
      const dlg2 = await readInDialog(B);
      choose(dlg2.querySelector('[data-tiles-collection]'), '2');
      await waitFor(() => noteOf(dlg2) === t('map.tiles.ready', { tms: 'WebMercatorQuad', min: 0, max: 24 }), 5000, 'vector tiles');
      okButton(dlg2).click();
      const vdef = await again;
      assert.deepEqual([vdef.collection, vdef.vector, vdef.layers, vdef.via, vdef.template], ['vagar', true, [], undefined, B + '/collections/vagar/tiles/WebMercatorQuad/{z}/{y}/{x}']);
      assert.equal(leaflet.tilesSource(vdef).vector.vector, true, 'drawn as vector tiles');
    });
    return 'ok';
  }, 30000);

  test('tiles: a map view in Visualisera adds map tiles as a layer from the dialog', async (assert) => {
    serve();
    const panel = D.require('ui/viz/map-panel');
    const mount = document.createElement('div');
    mount.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
    document.body.appendChild(mount);
    const chart = { kind: 'map', name: 'Rutkarta', map: { layers: [], basemap: 'none', custom: { url: '', attribution: '' }, legend: true, height: 300 } };
    let changes = 0;
    const made = panel.create({ chart, columns: [], onChange() { changes++; }, log() {}, onInspect() {} });
    mount.appendChild(made.el);
    try {
      await withConsent(true, async (asked, setAllow) => {
        const add = /** @type {HTMLElement} */ (await waitFor(() => mount.querySelector('[data-map-add-tiles] button'), 5000, 'the add button'));
        add.click();
        const dlg = await readInDialog(B + '/collections/orto');
        await waitFor(() => noteOf(dlg) === t('map.tiles.ready', { tms: 'WebMercatorQuad', min: 5, max: 12 }), 5000, 'ready');
        // The live map is refused its tiles: nothing is fetched by the test.
        setAllow(false);
        okButton(dlg).click();
        await waitFor(() => chart.map.layers.length === 1, 5000, 'the layer');
        const layer = chart.map.layers[0];
        assert.deepEqual([layer.kind, layer.name, layer.tiles.collection, layer.tiles.tileset], ['tiles', 'Ortofoto', 'orto', 'WebMercatorQuad']);
        assert.ok(changes > 0, 'the change is saved');
        const summary = await waitFor(() => mount.querySelector('[data-map-tiles-summary]'), 5000, 'the layer card');
        assert.equal(summary.textContent, 'Testgeodata · Ortofoto · WebMercatorQuad');
        assert.equal(mount.querySelector('[data-map-tiles-edit] button').getAttribute('data-tip'), t('map.tiles.edit.hint'), 'the edit button has a tip');
        assert.equal(mount.querySelector('[data-map-add-tiles] button').getAttribute('data-tip'), t('map.add.tiles.hint'));
        // The redrawn map asked for the layer's tiles and was refused; it is closed before consent is restored.
        await waitFor(() => made.el.textContent.includes(t('map.basemap.denied')), 5000, 'the refused tiles');
        made.destroy();
      });
    } finally { made.destroy(); mount.remove(); }
    return 'ok';
  }, 30000);

  test('tiles: vector tiles reach the map as OpenLayers vector tile layers: fetched tile by tile, an empty tile has no features, a thinned tile marks the layer, a refusal is told once, a received map never signs in, and published HTML leaves them out (PLAN 0 d)', async (assert) => {
    const logins = D.require('api/map-logins');
    const olv = D.require('viz/ol');
    const VT = 'dataspatium-asset://tests/geo/vt';
    const def = { url: VT, collection: 'vagar', tileset: 'WebMercatorQuad', title: 'Vägar', template: VT + '/{z}/{y}/{x}', minNativeZoom: 0, maxNativeZoom: 14, attribution: '', vector: true, layers: ['vagar'], via: 'cde-1' };
    assert.deepEqual(leaflet.tilesSource(def).vector, { vector: true, vectorLayers: ['vagar'], via: 'cde-1' }, 'the map\'s own definition signs in through its source');
    assert.deepEqual(leaflet.tilesSource(def, true).vector, { vector: true, vectorLayers: ['vagar'] }, 'one that came from outside never does');
    assert.equal(leaflet.tilesSource(Object.assign({}, def, { vector: 'yes' })).vector, undefined, 'only true makes vector tiles');
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute; left:-10000px; top:0; width:600px; height:400px;';
    document.body.appendChild(el);
    try {
      await withConsent(true, async () => {
        const layer = leaflet.tilesLayer(def);
        const chart = { kind: 'map', name: 'Vektor', map: { layers: [layer], basemap: 'none', custom: { url: '', attribution: '' }, legend: true, height: 300 } };
        const made = [];
        const factory = (url, opts) => { made.push({ url, opts }); return {}; };
        const hd = await olMap.create(el, chart, { tileFactory: factory });
        assert.deepEqual(made.map((m) => [m.url, m.opts.vector, m.opts.via, m.opts.vectorLayers, m.opts.maxNativeZoom]), [[def.template, true, 'cde-1', ['vagar'], 14]], 'the factory is told the vector tiles');
        hd.finalize();
        made.length = 0;
        const received = await olMap.create(el, Object.assign({}, chart, { map: Object.assign({}, chart.map, { received: true }) }), { tileFactory: factory });
        assert.ok(made.length === 1 && made[0].opts.vector === true && made[0].opts.via === undefined, 'a received map does not sign in');
        received.finalize();
        const html = await leaflet.htmlFor('v1', chart);
        assert.equal(D.require('tests/ol-helpers').publishedSpec(html, 'v1').tiles.length, 0, 'no vector tiles in published HTML');
      });
      // The real layer: OpenLayers' vector tile layer, its tiles fetched by the app.
      const ol = await olv.ensure();
      const proj = olv.projection(3857);
      const vt = olv.layerFactory(proj, false)(def.template, { vector: true, vectorLayers: ['vagar'], maxNativeZoom: 14, opacity: 0.8 });
      assert.ok(vt instanceof ol.layer.VectorTile && vt.get('dmVector') && vt.getOpacity() === 0.8, 'a vector tile layer');
      const asked = [];
      // One point in the middle of the tile, in the layer "vagar", as protobuf (Mapbox Vector Tile 2.1).
      const point = new Uint8Array([0x1a, 0x19, 0x78, 0x02, 0x0a, 0x05, 0x76, 0x61, 0x67, 0x61, 0x72, 0x12, 0x0b, 0x08, 0x01, 0x18, 0x01, 0x22, 0x05, 0x09, 0x80, 0x20, 0x80, 0x20, 0x28, 0x80, 0x20]);
      D.net.virtual('tests/geo/vt/', (url) => {
        asked.push(url);
        if (/\/1\/0\/0$/.test(url)) return Promise.resolve({ kind: 'text', data: '', headers: { 'OGC-Tile-Thinned': 'true' } });
        if (/\/1\/0\/1$/.test(url)) return Promise.resolve({ kind: 'binary', data: point.buffer });
        return Promise.resolve({ kind: 'text', data: 'no', status: 401 });
      });
      const stand = () => ({ features: null, state: null, setLoader(fn) { this.load = fn; }, setFeatures(f) { this.features = f; }, setState(s) { this.state = s; } });
      const load = vt.getSource().getTileLoadFunction();
      const good = stand();
      load(good, VT + '/1/0/0'); good.load([0, 0, 1, 1], 1, proj);
      await waitFor(() => good.features, 5000, 'the empty tile');
      assert.deepEqual([good.features, good.state, vt.get('dmThinned')], [[], null, true], 'an empty tile, and the thinned one marks the layer');
      const full = stand();
      load(full, VT + '/1/0/1'); full.load([0, 0, 4096, 4096], 1, proj);
      await waitFor(() => full.features, 5000, 'the tile with a point');
      assert.deepEqual(full.features.map((f) => [f.getGeometry().getType(), f.get('layer'), f.getId()]), [['Point', 'vagar', 1]], 'the point read by OpenLayers\' own reader');
      const told = [];
      const stop = logins.onRefused((host, status, via) => told.push([host, status, via || '']));
      try {
        const bad = [stand(), stand()];
        bad.forEach((tile, i) => { load(tile, VT + '/2/0/' + i); tile.load([0, 0, 1, 1], 1, proj); });
        await waitFor(() => bad.every((tile) => tile.state === 3), 5000, 'the refused tiles');
        assert.deepEqual(told, [['tests', 401, '']], 'a refusal is told once for the layer');
      } finally { stop(); }
      assert.deepEqual(asked, [VT + '/1/0/0', VT + '/1/0/1', VT + '/2/0/0', VT + '/2/0/1']);
    } finally { el.remove(); }
    return 'ok';
  }, 30000);
})();
