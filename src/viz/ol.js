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
  D.define('viz/ol', ['data/geo', 'viz/leaflet', 'api/map-logins', 'platform/turns', 'viz/sight'], (geo, leaflet, logins, turns, sight) => {
    const VENDOR = 'vendor/ol/ol.js';
    /** The grids' extents: Lantmäteriet's tile grid for SWEREF 99 TM, the local zones' usual extents, the Nordic grids'. */
    const EXTENTS = { 3006: [-1200000, 4700000, 2600000, 8500000], 3067: [-548576, 6291456, 1548576, 8388608], 3057: [0, 0, 1000000, 1000000], 5325: [1200000, -200000, 2200000, 800000], 8088: [2200000, -200000, 3200000, 800000], 5316: [0, 600000, 400000, 1100000] };
    const ZONE_EXTENT = [-500000, 6000000, 800000, 7700000];
    const UTM_EXTENT = [166021, 0, 833978, 9329005];
    /** @type {Promise<any>|null} */ let loading = null; /** @type {Promise<any>|null} */ let drawing = null;

    /**
     * OpenLayers without the maps' grids, for a drawing in a plane of its own (viz/ol-storey): registering them holds the page some
     * 50 ms (P-899). A map asks for `ensure`, also after this. @returns {Promise<any>} ol
     */
    function drawer() {
      const g = /** @type {any} */ (globalThis);
      if (!drawing) {
        drawing = Promise.resolve(g.ol && g.ol.Map ? null : D.assets.loadVendorScript(VENDOR)).then(() => {
          if (!g.ol || !g.ol.Map) throw new Error(D.t('map.err.load.ol'));
          keepSymbols(g.ol);
          return g.ol;
        });
        drawing.catch(() => { drawing = null; });
      }
      return drawing;
    }
    /** Load OpenLayers and proj4 (vendored classic scripts) once, with the grids registered. @returns {Promise<any>} ol */
    function ensure() {
      const g = /** @type {any} */ (globalThis);
      if (g.ol && g.ol.Map && g.proj4 && g.ol.proj.proj4.isRegistered && g.ol.proj.proj4.isRegistered()) return Promise.resolve(g.ol);
      if (!loading) {
        loading = Promise.resolve()
          .then(() => (g.proj4 ? null : D.assets.loadVendorScript('vendor/proj4/proj4.js')))
          .then(drawer)
          // The grids are registered in a turn of their own: that takes as long as the script itself (P-893).
          .then(() => turns.next())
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
     * A point's symbol is drawn on a canvas, which OpenLayers 10 then has copied to a bitmap without minding whether the browser
     * can: Safari sometimes refuses (InvalidStateError), and the error was nobody's (P-878). The canvas itself is as good, and
     * stays the symbol then. @param {any} ol
     */
    function keepSymbols(ol) {
      const g = /** @type {any} */ (globalThis); const shape = ol.style.RegularShape.prototype; const own = shape.getImage;
      if (typeof g.createImageBitmap !== 'function') return;
      shape.getImage = function getImage(/** @type {number} */ ratio) {
        const copy = g.createImageBitmap;
        g.createImageBitmap = (/** @type {any} */ canvas) => copy.call(g, canvas).catch(() => canvas);
        try { return own.call(this, ratio); } finally { g.createImageBitmap = copy; }
      };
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
        p.setExtent(EXTENTS[code] || (code >= 3007 && code <= 3018 ? ZONE_EXTENT : code === 25829 || (code >= 25832 && code <= 25835) || (code >= 32632 && code <= 32635) ? UTM_EXTENT : EXTENTS[3006]));
      }
      return p;
    }
    /** The parameters viz/leaflet's layer options carry that are not a WMS request's own. */
    const OWN = new Set(['attribution', 'maxZoom', 'maxNativeZoom', 'minNativeZoom', 'layers', 'format', 'transparent', 'version', 'opacity', 'dmkey', 'pane', 'zIndex', 'subdomains', 'vector', 'vectorLayers', 'via']);
    /**
     * A factory for viz/leaflet's background layers that makes OpenLayers layers in a projection: a WMS as one image per view
     * (in a grid of its own with WMS 1.1.1, x before y, as the Leaflet maps ask), tiles from a template in Web Mercator, or in the
     * app's tile grid for a projected grid (as viz/leaflet's gridCrs). Attributions are viz/leaflet's escaped HTML. A host with a
     * login (api/map-logins, PLAN 27 b) gets its pictures fetched with it; the others load as OpenLayers loads them. Vector tiles
     * (`opts.vector`, Mapbox Vector Tiles, PLAN 0 d) become a vector tile layer in Web Mercator (vectorTiles).
     * @param {any} proj the view's projection @param {boolean} grid whether it is a grid of its own (not Web Mercator)
     * @param {string} [crossOrigin] 'anonymous' for a picture read back from its canvas (the 3D view's ground, viz/plan-3d); the
     *   same addresses, asked with CORS, so that a service without it gives no picture instead of a tainted canvas
     */
    function layerFactory(proj, grid, crossOrigin) {
      const ol = /** @type {any} */ (globalThis).ol;
      return (url, opts) => {
        const attributions = opts.attribution ? [String(opts.attribution)] : undefined;
        const opacity = typeof opts.opacity === 'number' ? opts.opacity : 1;
        if (opts.vector) return vectorTiles(url, opts, attributions, opacity);
        if (opts.layers) {
          const params = { LAYERS: opts.layers, FORMAT: opts.format || 'image/png', TRANSPARENT: !!opts.transparent, VERSION: opts.version || '1.3.0' };
          for (const [k, v] of Object.entries(opts)) if (!OWN.has(k) && v !== undefined && v !== null) params[k] = v;
          return new ol.layer.Image({ className: 'dm-ol-basemap', opacity, source: new ol.source.ImageWMS({ url, params, projection: proj, attributions, ratio: 1, crossOrigin, imageLoadFunction: logins.loader() }) });
        }
        let template = String(url).replace(/\{s\}/g, 'a').replace(/\{r\}/g, '');
        if (opts.dmkey) template = template.replace('{dmkey}', opts.dmkey);
        const native = { maxZoom: opts.maxNativeZoom || opts.maxZoom || 19, minZoom: opts.minNativeZoom || 0 };
        const source = grid
          ? new ol.source.XYZ({ url: template, projection: proj, attributions, crossOrigin, tileLoadFunction: logins.loader(), tileGrid: new ol.tilegrid.TileGrid({ origin: leaflet.GRID_ORIGIN, resolutions: leaflet.GRID_RESOLUTIONS.slice(0, native.maxZoom + 1), tileSize: 256 }) })
          : new ol.source.XYZ({ url: template, attributions, crossOrigin, tileLoadFunction: logins.loader(), maxZoom: native.maxZoom, minZoom: native.minZoom });
        return new ol.layer.Tile({ className: 'dm-ol-basemap', opacity, source });
      };
    }
    /** OpenLayers' state of a tile that failed (ol/TileState ERROR). */
    const TILE_ERROR = 3;
    /**
     * Vector tiles (Mapbox Vector Tiles) in Web Mercator as an OpenLayers vector tile layer (PLAN 0 d), drawn in the app's colours:
     * lines and outlines in the accent colour, areas lightly filled, points as small circles. Each tile is fetched with fetch: with
     * the host's login (api/map-logins.fetchWith), or with an OpenCDE source's token when the tiles sign in through it (`opts.via`,
     * api/map-logins.fetchVia, only on that source's server). An empty tile (204) has no features; a refused or failed one is left
     * empty, and a refusal (401, 403) is told to those who listen, as for pictures. A tile that holds fewer objects than its part of
     * the layer (`OGC-Tile-Thinned: true`) marks the layer (`dmThinned`).
     * @param {string} url {z}/{x}/{y} template @param {any} opts @param {string[]|undefined} attributions @param {number} opacity
     */
    function vectorTiles(url, opts, attributions, opacity) {
      const ol = /** @type {any} */ (globalThis).ol;
      const tk = D.require('viz/theme').tokens();
      const stroke = new ol.style.Stroke({ color: tk.accent, width: 1.5 });
      const style = new ol.style.Style({ stroke, fill: new ol.style.Fill({ color: rgba(tk.accent, 0.15) }), image: new ol.style.Circle({ radius: 4, stroke, fill: new ol.style.Fill({ color: rgba(tk.accent, 0.4) }) }) });
      const get = opts.via ? (u) => logins.fetchVia(opts.via, u, { headers: { Accept: MVT } }) : (u) => logins.fetchWith(u, { headers: { Accept: MVT } });
      let layer = null; let told = false;
      const format = new ol.format.MVT();
      const source = new ol.source.VectorTile({
        format, url, attributions, maxZoom: opts.maxNativeZoom || opts.maxZoom || 19, minZoom: opts.minNativeZoom || 0,
        tileLoadFunction: (tile, src) => {
          tile.setLoader((extent, _resolution, projection) => {
            get(src).then(async (res) => {
              if (res.status === 204) { tile.setFeatures([]); return; }
              if (!res.ok) {
                if ((res.status === 401 || res.status === 403) && !told) { told = true; logins.refused(src, res.status, opts.via); }
                throw new Error('HTTP ' + res.status);
              }
              if (layer && res.headers.get('OGC-Tile-Thinned') === 'true') layer.set('dmThinned', true);
              tile.setFeatures(format.readFeatures(await res.arrayBuffer(), { extent, featureProjection: projection }));
            }).catch((err) => {
              // Not signed in to the source (or no longer): said once, as a refusal.
              if (opts.via && err && err.kind === 'auth' && !told) { told = true; logins.refused(src, 401, opts.via); }
              tile.setState(TILE_ERROR);
            });
          });
        },
      });
      layer = new ol.layer.VectorTile({ className: 'dm-ol-vectortiles', opacity, source, style, declutter: false });
      layer.set('dmVector', true);
      return layer;
    }
    const MVT = 'application/vnd.mapbox-vector-tile';
    /**
     * The background map of a map definition as an OpenLayers layer, after consent "basemaps" (viz/leaflet's rules: the tier,
     * OpenStreetMap and tiles in Web Mercator only, an orthophoto in its grids, a missing key, a refusal), or null; `info` gets
     * viz/leaflet's flags (basemapDenied, basemapProjection, basemapKey, basemapView). `options.tileFactory` (tests) is told every
     * layer the map would make and fetches nothing: the layer then has no source, and keeps what the factory gave as `dmMade`.
     * @param {any} def the map definition {basemap, wms, tiles, custom} @param {{tileFactory?: Function, noTiles?: boolean, crossOrigin?: string}} options
     * @param {any} info @param {any} proj the view's projection
     */
    async function basemap(def, options, info, proj) {
      const { code, factory } = factoryFor(options, proj);
      return leaflet.basemapLayer(def, Object.assign({}, options, { tileFactory: factory }), info, code === 3857 ? 0 : code);
    }
    /** The factory of `layerFactory`, or the tests' factory behind an empty layer that keeps what it gave (`dmMade`). */
    function factoryFor(options, proj) {
      const ol = /** @type {any} */ (globalThis).ol;
      const code = geo.crsCode(proj.getCode()) || 3857;
      const factory = options.tileFactory
        ? (url, opts) => { const made = options.tileFactory(url, opts); const layer = new ol.layer.Image({ className: 'dm-ol-basemap' }); layer.set('dmMade', made); layer.set('dmUrl', url); return layer; }
        : layerFactory(proj, code !== 3857, options.crossOrigin);
      return { code, factory };
    }
    /**
     * The WMS and OGC API – Tiles layers of a definition (`kind` wms or tiles) as OpenLayers layers, after consent for each, by
     * viz/leaflet's rules (a refusal sets info.basemapDenied, tiles in a grid of its own info.basemapProjection).
     * @param {any} def @param {{tileFactory?: Function, noTiles?: boolean}} options @param {any} info @param {any} proj
     * @returns {Promise<Array<{layer: any, tiles: any}>>}
     */
    async function imagery(def, options, info, proj) {
      const { code, factory } = factoryFor(options, proj);
      return leaflet.overlayLayers(def, Object.assign({}, options, { tileFactory: factory }), info, code === 3857 ? 0 : code);
    }
    /**
     * A maker of a raster's pictures for viz/leaflet.rasterImages: each file's preview (in Web Mercator) as a static image at its
     * place, under the features; in a grid of its own (a plan's) OpenLayers warps the picture to it (P-546). Its extent in the map's
     * projection is kept as `dmExtent`. Nothing is fetched (the address is the dataset's own file).
     * @param {any} proj the view's projection @returns {(url: string, bounds: number[][], o: any) => any}
     */
    function imageMaker(proj) {
      const ol = /** @type {any} */ (globalThis).ol;
      return (url, bounds, o) => {
        const a = ol.proj.fromLonLat([bounds[0][1], bounds[0][0]]); const b = ol.proj.fromLonLat([bounds[1][1], bounds[1][0]]);
        const extent = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
        const layer = new ol.layer.Image({ className: 'dm-ol-raster', opacity: o.opacity, zIndex: o.zIndex, source: new ol.source.ImageStatic({ url, imageExtent: extent, projection: 'EPSG:3857', attributions: o.attribution ? [o.attribution] : undefined }) });
        layer.set('dmExtent', ol.proj.transformExtent(extent, 'EPSG:3857', proj, 8)); layer.set('alt', o.alt || '');
        return layer;
      };
    }

    // ---- fingers -----------------------------------------------------------------------------------------------------
    /** Whether a map event came from a finger. @param {any} e a MapBrowserEvent */
    const byTouch = (e) => !!e && !!e.originalEvent && e.originalEvent.pointerType === 'touch';
    /** The options of a map where the finger is what points: it rolls some pixels in a tap, which is then no drag. */
    /**
     * Where on the map a press fell, from the map's corner and in its own pixels, as the picture on the screen has them. OpenLayers stretches the
     * place to the size it last heard of: a row that came under the map a moment ago, not yet drawn, then moved the press to another element.
     * A map shown scaled (a CSS transform) is still reckoned with. @template T @param {T} map @returns {T}
     */
    function trueAim(map) {
      const m = /** @type {any} */ (map);
      m.getEventPixel = (/** @type {any} */ ev) => { const el = m.getViewport(); const r = el.getBoundingClientRect(); const at = 'changedTouches' in ev ? ev.changedTouches[0] : ev; return [(at.clientX - r.left) * (r.width ? el.offsetWidth / r.width : 1), (at.clientY - r.top) * (r.height ? el.offsetHeight / r.height : 1)]; };
      return map;
    }
    const touchOptions = () => { try { return matchMedia('(pointer: coarse)').matches ? { moveTolerance: 8 } : {}; } catch (_e) { return {}; } };
    /** When the last finger or button was lifted, by the event's own clock. */
    let lifted = 0;
    window.addEventListener('pointerup', (e) => { lifted = e.timeStamp; }, { capture: true, passive: true });
    /**
     * When a shape's edit (ol.interaction.Modify) takes a corner away: a click with Alt, or a finger held on the corner half a second
     * (OpenLayers gives the click a while after the finger is lifted, with the press as its own event). Measured from the press to the
     * lifting by the events' own times: a slow page must not make a quick tap long.
     * @param {any} ol @returns {(e: any) => boolean}
     */
    /**
     * A layer that shows the corners of features whose shape is edited, so that they are seen before the pointer is near; it follows
     * the features' geometries. @param {any} ol @param {any[]} features @param {any} style whose image marks a corner
     */
    function cornerMarks(ol, features, style) {
      const points = (/** @type {any} */ g) => { const out = []; const walk = (/** @type {any} */ x) => { if (typeof x[0] === 'number') out.push(x); else x.forEach(walk); }; walk(g.getCoordinates()); return new ol.geom.MultiPoint(out); };
      const marks = new ol.style.Style({ image: style.getImage(), geometry: (/** @type {any} */ f) => points(f.getGeometry()) });
      return new ol.layer.Vector({ source: new ol.source.Vector({ features: features.map((f) => new ol.Feature({ geometry: f.getGeometry() })) }), style: marks });
    }
    const dropsCorner = (ol) => (e) => (byTouch(e) ? e.type === 'singleclick' && lifted - e.originalEvent.timeStamp >= 500
      : ol.events.condition.altKeyOnly(e) && ol.events.condition.singleClick(e));

    // ---- the controls every map has ----------------------------------------------------------------------------------
    const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_e) { return false; } };
    /**
     * The controls of the app's maps (F145 a, F146): zoom with *Anpassa till alla lager* beside it, a north arrow that turns with
     * the map (a press turns north up again; with north up already it says so and is off), a metric scale and the attribution; the view bar answers the keys. `attr` names the
     * test attributes (`data-<attr>-fit`, `data-<attr>-north`, `data-<attr>-rotation`). `tipify()` turns OpenLayers' titles into
     * the app's tips once the map holds the controls.
     * @param {HTMLElement} el the map's element @param {any} view @param {{fit: () => void, attr: string}} o
     */
    function controls(el, view, o) {
      const ol = /** @type {any} */ (globalThis).ol;
      const t = D.t;
      const zoom = new ol.control.Zoom({ zoomInLabel: '+', zoomOutLabel: '−', zoomInTipLabel: t('viewbar.zoomIn'), zoomOutTipLabel: t('viewbar.zoomOut') });
      const fitButton = button('dm-ol-fit', t('map.fit.all'), 'data-' + o.attr + '-fit', svgIcon('M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4'));
      fitButton.addEventListener('click', () => o.fit());
      const { control: northControl, button: north } = northButton(o.attr, t('map.north'), () => { if (north.getAttribute('aria-disabled') !== 'true') view.animate({ rotation: 0, duration: reduced() ? 0 : 250 }); });
      const list = [zoom, new ol.control.Control({ element: wrap('dm-ol-fit-wrap ol-unselectable ol-control', fitButton) }), northControl, new ol.control.ScaleLine({ units: 'metric' }), new ol.control.Attribution({ collapsible: false })];
      const turn = () => {
        // Off for the ear and the hand but still in the tab order, so that the focus stays on the arrow as the map has turned.
        const up = Math.abs(Math.sin(view.getRotation() / 2)) < 1e-6; const tip = t(up ? 'map.north.up' : 'map.north');
        if (up) north.setAttribute('aria-disabled', 'true'); else north.removeAttribute('aria-disabled');
        north.setAttribute('data-tip', tip); north.setAttribute('aria-label', tip);
        north.style.transform = `rotate(${view.getRotation()}rad)`; el.setAttribute('data-' + o.attr + '-rotation', String(Math.round((view.getRotation() * 180) / Math.PI)));
      };
      view.on('change:rotation', turn); turn();
      // OpenLayers' tips are the browser's titles; the app's are data-tip (ui/tooltip).
      const tipify = () => { for (const b of el.querySelectorAll('.ol-control button[title]')) { b.setAttribute('data-tip', b.getAttribute('title') || ''); b.setAttribute('aria-label', b.getAttribute('title') || ''); b.removeAttribute('title'); } };
      return { controls: list, north, fitButton, tipify };
    }
    /**
     * The north arrow as a control of its own (the maps' above, and a storey's plan, viz/ol-storey); its holder turns the button.
     * @param {string} attr names the test attribute `data-<attr>-north` @param {string} tip @param {() => void} press
     * @returns {{control: any, button: HTMLButtonElement}}
     */
    function northButton(attr, tip, press) {
      const ol = /** @type {any} */ (globalThis).ol;
      const b = button('dm-ol-north', tip, 'data-' + attr + '-north', northArrow());
      b.addEventListener('click', () => press());
      return { control: new ol.control.Control({ element: wrap('dm-ol-north-wrap ol-unselectable ol-control', b) }), button: b };
    }
    /** A control's button with the app's tip. */
    function button(cls, tip, attr, child) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.setAttribute('aria-label', tip); b.setAttribute('data-tip', tip); b.setAttribute(attr, '');
      b.appendChild(child);
      return b;
    }
    /** A wrapper element for a control. */
    function wrap(cls, child) { const d = document.createElement('div'); d.className = cls; d.appendChild(child); return d; }
    const SVG = 'http://www.w3.org/2000/svg';
    /** A small stroked icon in the style of the app's icons (24 px grid). @param {string} d */
    function svgIcon(d) {
      const s = document.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
      const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
      s.appendChild(p); return s;
    }
    /** The north arrow: an arrowhead with N, in the text's colour. */
    function northArrow() {
      const s = document.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 24 36'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
      const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', 'M12 2 L20 28 L12 22 L4 28 Z'); p.setAttribute('fill', 'currentColor');
      const n = document.createElementNS(SVG, 'text'); n.setAttribute('x', '12'); n.setAttribute('y', '35'); n.setAttribute('font-size', '8'); n.setAttribute('text-anchor', 'middle'); n.setAttribute('fill', 'currentColor'); n.textContent = 'N';
      s.append(p, n); return s;
    }
    /** '#rrggbb' with an opacity as rgba(); another colour as it is. */
    function rgba(hex, alpha) {
      const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
      if (!m) return String(hex || 'transparent');
      const n = parseInt(m[1], 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
    }
    /** A dash pattern ('8 4') as OpenLayers' lineDash, or undefined. */
    const dashOf = (d) => (d ? String(d).split(/[\s,]+/).map(Number).filter((x) => x >= 0) : undefined);
    /**
     * A feature drawn as chosen: its own style with a heavy edge in the accent colour, above the rest of its layer. Returns the
     * function that gives it its style back.
     * @param {any} feature @param {any} layer its layer @param {number} resolution
     */
    function emphasize(feature, layer, resolution) {
      const ol = /** @type {any} */ (globalThis).ol;
      const color = D.require('viz/theme').tokens().accent;
      const fn = layer && layer.getStyleFunction ? layer.getStyleFunction() : null;
      const own = fn ? fn(feature, resolution) : null;
      const base = Array.isArray(own) ? own[0] : own;
      const st = base ? base.clone() : new ol.style.Style();
      st.setStroke(new ol.style.Stroke({ color, width: 4 }));
      if (/Point/.test(feature.getGeometry() ? feature.getGeometry().getType() : '')) st.setImage(new ol.style.Circle({ radius: 8, stroke: new ol.style.Stroke({ color, width: 3 }), fill: new ol.style.Fill({ color: rgba(color, 0.3) }) }));
      st.setZIndex(1000);
      feature.setStyle(st);
      return () => feature.setStyle(undefined);
    }
    /**
     * The one place a map's clicks and tooltips go through (viz/ol-map, viz/ol-plan): a layer that carries
     * `dmPick(feature, event, layer)` is clicked, the topmost first; one that carries `dmLabel(feature)` shows that text as a
     * tooltip (as text, never as markup). A click that meets no such layer goes to `click`, and `hover` says whether the map's
     * own features under the pointer can be clicked (the pointer cursor). Nothing happens while `active()` says no.
     * @param {any} map @param {HTMLElement} el the map's element
     * @param {{active: () => boolean, click?: (e: any) => void, hover?: (pixel: number[]) => boolean}} o
     * @returns {{hide: () => void}}
     */
    function hub(map, el, o) {
      const tip = document.createElement('div');
      tip.className = 'dm-ol-tooltip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
      el.appendChild(tip);
      const aim = sight.overMap(map, el); map.on('change:target', () => { if (!map.getTarget()) aim.off(); }); // a finger held while something is drawn (F879 a)
      map.on('singleclick', (e) => {
        if (!o.active()) return;
        let hit = false;
        map.forEachFeatureAtPixel(e.pixel, (f, layer) => { const pick = layer && layer.get('dmPick'); if (!pick) return false; hit = true; pick(f, e, layer); return true; }, { hitTolerance: byTouch(e) ? 10 : 3 });
        if (!hit && o.click) o.click(e);
      });
      map.on('pointermove', (e) => {
        if (e.dragging || !o.active()) { tip.hidden = true; return; }
        let label = ''; let pick = false;
        map.forEachFeatureAtPixel(e.pixel, (f, layer) => {
          if (!layer) return false;
          if (layer.get('dmPick')) pick = true;
          const fn = layer.get('dmLabel');
          label = fn ? fn(f) : '';
          return !!label || pick;
        }, { hitTolerance: 3 });
        if (!pick && o.hover) pick = !!o.hover(e.pixel);
        el.style.cursor = pick ? 'pointer' : '';
        tip.textContent = label;
        tip.hidden = !label;
        if (label) { tip.style.left = e.pixel[0] + 'px'; tip.style.top = e.pixel[1] + 'px'; }
      });
      map.getViewport().addEventListener('pointerleave', () => { tip.hidden = true; });
      return { hide: () => { tip.hidden = true; } };
    }
    /** Web Mercator's zoom of a resolution (metres per pixel at the equator), for a view kept as Leaflet keeps it. */
    const zoomOf = (resolution) => Math.log2(156543.03392804097 / resolution);
    /**
     * The view's centre moved by a share of the map's size (P-726), from the view itself: the map's own pixels are those of the last
     * frame drawn, and there are none before the first, so that a key pressed then did nothing.
     * @param {any} view @param {number[]} size the map's, in pixels @param {number} fx shares to the right @param {number} fy shares down @returns {number[]|null}
     */
    function centerBy(view, size, fx, fy) {
      const c = view.getCenter(); const r = view.getResolution();
      return c && r ? [c[0] + fx * size[0] * r, c[1] - fy * size[1] * r] : null;
    }
    return { trueAim, centerBy, VENDOR, EXTENTS, ensure, drawer, projection, layerFactory, basemap, imagery, imageMaker, controls, northButton, rgba, dashOf, emphasize, hub, reduced, zoomOf, byTouch, touchOptions, dropsCorner, cornerMarks };
  });
})();
