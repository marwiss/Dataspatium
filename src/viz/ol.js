// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * OpenLayers for the app's maps (B-90: the maps move from Leaflet in steps, the plan map first): the vendored classic build
 * (vendor/ol/ol.js, global `ol`, BSD-2-Clause) and proj4 loaded on first use, the app's own grids registered with proj4 from the
 * same parameters as data/geo's conversion, and the background maps of viz/leaflet (OpenStreetMap, OGC API – Tiles, a WMS, an
 * orthophoto in the grids its service offers) as OpenLayers layers, after the same consent. The build also holds Blob workers
 * (WebGL, the Raster source) and lookups of coordinate systems over the net (spatialreference.org, MapTiler); the app uses neither:
 * the lookups are switched off here, no WebGL layer or Raster source is made, and tests/ol-plan.test.js guards both. There is no ol.css in dist/: the controls get the
 * app's own rules with tokens (ui/shell/shell.css, `.dm-ol`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/ol', ['data/geo', 'viz/leaflet'], (geo, leaflet) => {
    const VENDOR = 'vendor/ol/ol.js';
    /** The grids' extents: Lantmäteriet's tile grid for SWEREF 99 TM, the local zones' usual extents, the Nordic grids'. */
    const EXTENTS = { 3006: [-1200000, 4700000, 2600000, 8500000], 3067: [-548576, 6291456, 1548576, 8388608], 3057: [0, 0, 1000000, 1000000] };
    const ZONE_EXTENT = [-500000, 6000000, 800000, 7700000];
    const UTM_EXTENT = [166021, 0, 833978, 9329005];
    /** @type {Promise<any>|null} */ let loading = null;

    /** Load OpenLayers and proj4 (vendored classic scripts) once. @returns {Promise<any>} ol */
    function ensure() {
      const g = /** @type {any} */ (globalThis);
      if (g.ol && g.ol.Map && g.proj4 && g.ol.proj.proj4.isRegistered && g.ol.proj.proj4.isRegistered()) return Promise.resolve(g.ol);
      if (!loading) {
        loading = Promise.resolve()
          .then(() => (g.proj4 ? null : D.assets.loadVendorScript('vendor/proj4/proj4.js')))
          .then(() => (g.ol && g.ol.Map ? null : D.assets.loadVendorScript(VENDOR)))
          .then(() => {
            if (!g.ol || !g.ol.Map || !g.proj4) throw new Error(D.t('map.err.load.ol'));
            // No lookup of a code over the net: a grid the app does not know is not drawn in.
            // OpenLayers 10 looks codes up at spatialreference.org (setProjectionCodeLookup) and, before, at MapTiler (setEPSGLookup).
            const refuse = () => Promise.reject(new Error('no projection lookup'));
            if (g.ol.proj.proj4.setProjectionCodeLookup) g.ol.proj.proj4.setProjectionCodeLookup(refuse);
            if (g.ol.proj.proj4.setEPSGLookup) g.ol.proj.proj4.setEPSGLookup(refuse);
            g.ol.proj.proj4.register(g.proj4);
            return g.ol;
          })
          .catch((err) => { loading = null; throw err; });
      }
      return loading;
    }
    /**
     * The OpenLayers projection of a grid the app reads (an EPSG code, 3857 for Web Mercator), registered with proj4 from data/geo's
     * parameters; null for a system the app cannot convert. Needs `ensure()` first.
     * @param {number|string} crs @returns {any}
     */
    function projection(crs) {
      const ol = /** @type {any} */ (globalThis).ol;
      const code = geo.crsCode(crs) || 3857;
      if (code === 3857) return ol.proj.get('EPSG:3857');
      const name = 'EPSG:' + code;
      let p = ol.proj.get(name);
      if (!p || !p.getExtent()) {
        const def = geo.proj4Def(code);
        if (!def) return null;
        const proj4 = /** @type {any} */ (globalThis).proj4;
        if (!proj4.defs(name)) proj4.defs(name, def);
        ol.proj.proj4.register(proj4);
        p = ol.proj.get(name);
        if (!p) return null;
        p.setExtent(EXTENTS[code] || (code >= 3007 && code <= 3018 ? ZONE_EXTENT : (code >= 25832 && code <= 25835) || (code >= 32632 && code <= 32635) ? UTM_EXTENT : EXTENTS[3006]));
      }
      return p;
    }
    /** The parameters viz/leaflet's layer options carry that are not a WMS request's own. */
    const OWN = new Set(['attribution', 'maxZoom', 'maxNativeZoom', 'minNativeZoom', 'layers', 'format', 'transparent', 'version', 'opacity', 'dmkey', 'pane', 'zIndex', 'subdomains']);
    /**
     * A factory for viz/leaflet's background layers that makes OpenLayers layers in a projection: a WMS as one image per view
     * (in a grid of its own with WMS 1.1.1, x before y, as the Leaflet maps ask), tiles from a template in Web Mercator, or in the
     * app's tile grid for a projected grid (as viz/leaflet's gridCrs). Attributions are viz/leaflet's escaped HTML.
     * @param {any} proj the view's projection @param {boolean} grid whether it is a grid of its own (not Web Mercator)
     */
    function layerFactory(proj, grid) {
      const ol = /** @type {any} */ (globalThis).ol;
      return (url, opts) => {
        const attributions = opts.attribution ? [String(opts.attribution)] : undefined;
        const opacity = typeof opts.opacity === 'number' ? opts.opacity : 1;
        if (opts.layers) {
          const params = { LAYERS: opts.layers, FORMAT: opts.format || 'image/png', TRANSPARENT: !!opts.transparent, VERSION: opts.version || '1.3.0' };
          for (const [k, v] of Object.entries(opts)) if (!OWN.has(k) && v !== undefined && v !== null) params[k] = v;
          return new ol.layer.Image({ className: 'dm-ol-basemap', opacity, source: new ol.source.ImageWMS({ url, params, projection: proj, attributions, ratio: 1 }) });
        }
        let template = String(url).replace(/\{s\}/g, 'a').replace(/\{r\}/g, '');
        if (opts.dmkey) template = template.replace('{dmkey}', opts.dmkey);
        const native = { maxZoom: opts.maxNativeZoom || opts.maxZoom || 19, minZoom: opts.minNativeZoom || 0 };
        const source = grid
          ? new ol.source.XYZ({ url: template, projection: proj, attributions, tileGrid: new ol.tilegrid.TileGrid({ origin: leaflet.GRID_ORIGIN, resolutions: leaflet.GRID_RESOLUTIONS.slice(0, native.maxZoom + 1), tileSize: 256 }) })
          : new ol.source.XYZ({ url: template, attributions, maxZoom: native.maxZoom, minZoom: native.minZoom });
        return new ol.layer.Tile({ className: 'dm-ol-basemap', opacity, source });
      };
    }
    /**
     * The background map of a map definition as an OpenLayers layer, after consent "basemaps" (viz/leaflet's rules: the tier,
     * OpenStreetMap and tiles in Web Mercator only, an orthophoto in its grids, a missing key, a refusal), or null; `info` gets
     * viz/leaflet's flags (basemapDenied, basemapProjection, basemapKey, basemapView). `options.tileFactory` (tests) is told every
     * layer the map would make and fetches nothing: the layer then has no source, and keeps what the factory gave as `dmMade`.
     * @param {any} def the map definition {basemap, wms, tiles, custom} @param {{tileFactory?: Function, noTiles?: boolean}} options
     * @param {any} info @param {any} proj the view's projection
     */
    async function basemap(def, options, info, proj) {
      const ol = /** @type {any} */ (globalThis).ol;
      const code = geo.crsCode(proj.getCode()) || 3857;
      const grid = code !== 3857;
      const make = layerFactory(proj, grid);
      const factory = options.tileFactory
        ? (url, opts) => { const made = options.tileFactory(url, opts); const layer = new ol.layer.Image({ className: 'dm-ol-basemap' }); layer.set('dmMade', made); layer.set('dmUrl', url); return layer; }
        : make;
      return leaflet.basemapLayer(def, Object.assign({}, options, { tileFactory: factory }), info, grid ? code : 0);
    }
    /** Web Mercator's zoom of a resolution (metres per pixel at the equator), for a view kept as Leaflet keeps it. */
    const zoomOf = (resolution) => Math.log2(156543.03392804097 / resolution);
    return { VENDOR, EXTENTS, ensure, projection, layerFactory, basemap, zoomOf };
  });
})();
