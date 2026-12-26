// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A map chart (viz/leaflet's definition `chart.map`) drawn live in OpenLayers (B-90 step 2): the map views of Bearbeta, for
 * geodata (ui/bearbeta/map-view) and for the kind `layers` (ui/bearbeta/layers-view), Visualisera's map views (ui/viz/map-panel,
 * and viz/render for the gallery, dashboards and presentations) and the small maps elsewhere (the place of a new building,
 * Geodataportalen's WMS). The layers are read and styled by viz/leaflet
 * (`prepare`: features in WGS 84, colours from the tokens), drawn in Web Mercator or in a grid the app reads (`def.crs`), over the
 * background map, the service layers (WMS, OGC API – Tiles) and a raster's pictures, each after the consent viz/leaflet asks
 * (viz/ol). Large layers are VectorImage. The map has viz/ol's controls (zoom with *Anpassa till alla lager*, the north arrow, the
 * scale, the attribution), no rotation (F146 b) and an adapter for dm-view-bar.
 *
 * Clicks and tooltips go through one place: a layer that carries `dmPick(feature, event, layer)` is clicked, one that carries
 * `dmLabel(feature)` shows that text as a tooltip (as text, never as markup); the map's own layers, the views' layers and the other
 * datasets drawn over the map (ui/viz/map-overlays) use the same. Export, thumbnails and published HTML stay with viz/leaflet: the
 * handle's `svg` and `png` draw the layers headless there, without tiles.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/ol-map', ['viz/ol', 'viz/leaflet', 'data/geo', 'viz/map-measures', 'platform/text'], (olMod, leaflet, geo, measures, text) => {
    /** Layers with more features than this are drawn as an image while the map moves (VectorImage). */
    const IMAGE_FROM = 1500;
    /** The z-index of the map's own feature layers; the background map is 0, the service layers 1, the rasters 2 and up (the other datasets' from 3). */
    const FEATURES_Z = 100;
    /** Web Mercator's resolution at zoom 0: the view's zoom levels are then Leaflet's, which saved views and `fitMaxZoom` use. */
    const MERCATOR_MAX = 156543.03392804097;
    const { rgba } = olMod;

    /**
     * An OpenLayers style per style that viz/leaflet's styling gives ({color, fillColor, weight, opacity, fillOpacity, radius}),
     * kept in `cache`: the stroke and fill of lines and areas and a circle for points.
     */
    function styleFrom(ol, s, cache) {
      const key = [s.color, s.fillColor, s.weight, s.opacity, s.fillOpacity, s.radius, s.dashArray || ''].join('|');
      let st = cache.get(key);
      if (!st) {
        const stroke = new ol.style.Stroke({ color: rgba(s.color, s.opacity), width: s.weight, lineDash: s.dashArray ? String(s.dashArray).split(/\s+/).map(Number).filter((x) => x >= 0) : undefined });
        st = new ol.style.Style({ stroke, fill: new ol.style.Fill({ color: rgba(s.fillColor || s.color, s.fillOpacity) }),
          image: new ol.style.Circle({ radius: s.radius, stroke, fill: new ol.style.Fill({ color: rgba(s.fillColor || s.color, Math.max(0.6, s.fillOpacity)) }) }) });
        cache.set(key, st);
      }
      return st;
    }

    /**
     * Draw a map chart into an element.
     * @param {HTMLElement} el
     * @param {any} chart a chart of kind map
     * @param {{interactive?: boolean, extraFilters?: any[], onSelect?: (sel: {layer: any, properties: any, geometry: any}) => void,
     *   onFit?: () => void, tileFactory?: Function, noTiles?: boolean, fitMaxZoom?: number, height?: number|string, sized?: boolean}} [options]
     *   `onFit` is what the fit button and the view bar do (the view's fit, with the datasets over the map); `fitMaxZoom` the closest
     *   a fit comes (Web Mercator's zoom); `height` the element's height in pixels, else the definition's when `sized` (a chart in
     *   Visualisera), else the element's own (a map view that fills its place)
     */
    async function create(el, chart, options = {}) {
      const ol = await olMod.ensure();
      const def = chart.map || {};
      const proj = (def.crs && olMod.projection(def.crs)) || ol.proj.get('EPSG:3857');
      const code = geo.crsCode(proj.getCode()) || 3857;
      const grid = code !== 3857;
      const prepared = await leaflet.prepare(chart, options);
      const interactive = options.interactive !== false;
      const info = { rows: prepared.rows, layers: prepared.layers.length, total: prepared.layers.reduce((n, l) => n + l.total, 0), truncated: prepared.layers.some((l) => l.truncated), basemapDenied: false, basemapProjection: false, basemapKey: '', basemapView: '', crsUnknown: Array.from(new Set(prepared.layers.map((l) => l.crsUnknown).filter(Boolean))), rasters: 0, rasterUnplaced: [] };
      const format = new ol.format.GeoJSON();
      /** A GeoJSON geometry in WGS 84 as an OpenLayers geometry in the map's projection, or null. */
      const readGeometry = (g) => { try { return g && g.type ? format.readGeometry(g, { dataProjection: 'EPSG:4326', featureProjection: proj }) : null; } catch (_e) { return null; } };
      const toMap = (p) => ol.proj.fromLonLat(p, proj);
      const state = { interactive };

      el.classList.add('dm-ol', 'dm-ol-map');
      el.tabIndex = 0;
      if (options.height) el.style.height = leaflet.heightOf(options.height) + 'px';
      else if (options.sized && def.height) el.style.height = leaflet.heightOf(def.height) + 'px';
      const view = new ol.View({ projection: proj, center: toMap([15, 62]), resolution: grid ? 2048 : 9783.94, constrainResolution: false, enableRotation: false, maxResolution: grid ? 8192 : MERCATOR_MAX, minResolution: 0.05 });
      /** What the map was last fitted to by its marks: all there is on a map without layers of its own (a model's place, a site's ring). @type {{extent: number[], o: any}|null} */
      let shown = null;
      const onFit = () => (options.onFit ? options.onFit() : shown && !ownExtent() ? handle.fitExtent(shown.extent, shown.o) : fit());
      const ctl = olMod.controls(el, view, { fit: onFit, attr: 'map' });
      const map = olMod.trueAim(new ol.Map({ ...olMod.touchOptions(), target: el, view, controls: interactive ? ctl.controls : [new ol.control.Attribution({ collapsible: false })],
        interactions: interactive ? ol.interaction.defaults.defaults({ keyboard: false, altShiftDragRotate: false, pinchRotate: false }) : [] }));
      /** @type {any} */ (el)._dmMap = map;
      ctl.tipify();

      // ---- what lies under the features: the background map, the service layers, a raster's pictures ----
      // The map's own element stands for the open map: a one-time yes to a host holds there through its redraws (platform/consent).
      const asking = Object.assign({ openView: el }, options);
      const basemapLayer = def.basemap && def.basemap !== 'none' ? await olMod.basemap(def, asking, info, proj) : null;
      if (basemapLayer) { basemapLayer.setZIndex(0); map.addLayer(basemapLayer); }
      const imagery = await olMod.imagery(def, asking, info, proj);
      for (const o of imagery) { o.tiles.setZIndex(1); map.addLayer(o.tiles); }
      const rasters = await leaflet.rasterImages(olMod.imageMaker(proj), def, info);
      for (const r of rasters) for (const image of r.images) map.addLayer(image);
      info.rasters = rasters.reduce((n, r) => n + r.images.length, 0);
      el.setAttribute('data-map-rasters', String(info.rasters));

      // ---- the features ----
      const cache = new Map();
      /**
       * A feature's style: a comprehensive plan's in the plan view's own symbols (viz/op-symbols: fill, hatch, dash, shape, drawn
       * land use first and the boundary last, lighter over a background map), any other from styleOf's colours and numbers.
       */
      const patternCtx = document.createElement('canvas').getContext('2d');
      const featureStyle = (s, f, codes) => {
        const op = s.opSym ? leaflet.opSymbols() : null;
        if (!op) return s.text ? [styleFrom(ol, s, cache), measures.olText(ol, f, s.text)] : styleFrom(ol, s, cache);
        const ratio = map.getPixelRatio ? map.getPixelRatio() : 1;
        const key = ['op', s.opSym.key, s.opSym.hatch, ratio, !!basemapLayer, !!codes].join('|');
        let st = cache.get(key);
        if (!st) {
          const rank = (op.GROUPS.find((g) => g.id === s.opSym.group) || { rank: 2 }).rank;
          st = op.olStyles(ol, s.opSym, { ctx: patternCtx, ratio, basemap: !!basemapLayer });
          // The land uses' designations (P-1573): black on white as in the exports, only where they have room in their area.
          if (codes && s.opSym.code) st = st.concat(new ol.style.Style({ text: new ol.style.Text({ text: s.opSym.code, font: 'bold 12px Arial, Helvetica, sans-serif', fill: new ol.style.Fill({ color: '#000000' }), stroke: new ol.style.Stroke({ color: '#ffffff', width: 3 }) }) }));
          for (const x of st) x.setZIndex(rank);
          cache.set(key, st);
        }
        return st;
      };
      const groups = []; const labels = /** @type {any[]} */ ([]);
      prepared.layers.forEach((item, i) => {
        // Whom the dataset's source asks to credit, beside the background map's; shown as HTML, so escaped (P-2474).
        const source = new ol.source.Vector({ attributions: item.credit ? [text.escapeHtml(item.credit)] : undefined });
        let type = '';
        const feats = [];
        for (const f of item.features) {
          const g = readGeometry(f.geometry);
          if (!g) continue;
          const feature = new ol.Feature({ geometry: g });
          feature.set('dm', { layer: item.layer, properties: f.properties || {}, geometry: f.geometry });
          feats.push(feature);
          if (!type) type = f.geometry.type;
        }
        source.addFeatures(feats);
        const Kind = feats.length > IMAGE_FROM ? ol.layer.VectorImage : ol.layer.Vector;
        const layer = new Kind({ className: 'dm-ol-features', source, zIndex: FEATURES_Z + i, style: (f) => featureStyle(item.styleOf(f.get('dm').properties, f.get('dm').geometry), f, !!item.layer.codes) });
        if (item.layer.label) layer.set('dmLabel', (f) => { const v = f.get('dm').properties[item.layer.label]; return v === null || v === undefined ? '' : String(v); });
        if (options.onSelect && item.layer.kind !== 'measures') layer.set('dmPick', (f) => { const d = f.get('dm'); options.onSelect({ layer: d.layer, properties: d.properties, geometry: d.geometry }); });
        map.addLayer(layer);
        // The labels written beside the objects, over every layer; one that would lie on another waits for a closer look.
        if (item.layer.written && item.layer.label) {
          const tk = D.require('viz/theme').tokens(); const names = new Map(); const said = (/** @type {any} */ f) => leaflet.writtenOf(item, f.get('dm'));
          labels.push(new ol.layer.Vector({ className: 'dm-ol-labels', source, declutter: true, zIndex: FEATURES_Z + prepared.layers.length + i, style: (/** @type {any} */ f) => {
            const s = said(f); if (!s) return undefined; const point = /Point/.test(f.getGeometry().getType()); const key = point + s;
            if (!names.has(key)) names.set(key, new ol.style.Style({ text: new ol.style.Text({ text: s, font: `600 12px ${tk.font}`, overflow: true, offsetX: point ? 12 : 0, textAlign: point ? 'left' : 'center', fill: new ol.style.Fill({ color: tk.text }), stroke: new ol.style.Stroke({ color: tk.background, width: 3 }) }) }));
            return names.get(key);
          } }));
        }
        groups.push({ layer: item.layer, group: layer, source, legend: item.legend, count: feats.length, type });
      });
      for (const l of labels) map.addLayer(l);
      let z = FEATURES_Z + groups.length * 2;

      // ---- clicks and tooltips ----
      const tip = olMod.hub(map, el, { active: () => state.interactive });

      // ---- the view ----
      const valid = (e) => Array.isArray(e) && e.length === 4 && e.every(Number.isFinite) && !ol.extent.isEmpty(e);
      /** The map's own place: its features that show, else its rasters' pictures; null when it has none. */
      function ownExtent() {
        const e = ol.extent.createEmpty();
        for (const g of groups) if (g.group.getVisible() && g.count) ol.extent.extend(e, g.source.getExtent());
        if (ol.extent.isEmpty(e)) for (const r of rasters) for (const image of r.images) ol.extent.extend(e, image.get('dmExtent'));
        return ol.extent.isEmpty(e) ? null : e;
      }
      /**
       * Fit the map to its own place and to `more` (an extent in the map's coordinates: other datasets over it); a saved view in
       * Web Mercator is kept instead. Waits for a size when the map has none yet. @param {number[]|null} [more]
       */
      function fit(more) {
        const size = map.getSize();
        if (!size || !size[0] || !size[1]) { map.once('change:size', () => fit(more)); return; }
        // A zoom or pan under way would move the view on after the fit.
        view.cancelAnimations();
        if (!grid && def.view && Array.isArray(def.view.center) && def.view.zoom) { view.setCenter(toMap([Number(def.view.center[1]), Number(def.view.center[0])])); view.setZoom(Number(def.view.zoom)); return; }
        let e = ownExtent();
        if (valid(more)) e = e ? ol.extent.extend(ol.extent.clone(e), /** @type {any} */ (more)) : more;
        // A lone point keeps its surroundings; something with an extent of its own, however small (a plot, a house), may fill the map.
        const extended = e && Math.max(ol.extent.getWidth(e), ol.extent.getHeight(e)) > 1;
        const maxZoom = options.fitMaxZoom || (extended ? (grid ? 16 : 19) : grid ? 12 : 14);
        if (e) view.fit(e, Object.assign({ padding: [16, 16, 16, 16], duration: 0 }, grid ? { minResolution: leaflet.GRID_RESOLUTIONS[maxZoom] || 0.125 } : { maxZoom }));
        else { view.setCenter(toMap([15, 62])); view.setResolution(grid ? 2048 : 9783.94); }
        fitted = { more, at: where() };
      }
      /** @type {{more: any, at: string}|null} */
      let fitted = null;
      const where = () => `${view.getCenter()} ${view.getResolution()}`;
      fit();
      // A map that has got another size (its card found its place, a panel was folded) and still stands as it was fitted is fitted again.
      map.on('change:size', () => { if (fitted && fitted.at === where()) fit(fitted.more); });

      // ---- the view bar's adapter (dm-view-bar): the only place that knows the library ----
      const animate = (o) => view.animate(Object.assign({ duration: olMod.reduced() ? 0 : 200 }, o));
      const panBy = (fx, fy) => { const s = map.getSize(); if (!s) return; const center = olMod.centerBy(view, s, fx, fy); if (center) animate({ center }); };
      const adapter = {
        panLeft: () => panBy(-1 / 3, 0), panRight: () => panBy(1 / 3, 0), panUp: () => panBy(0, -1 / 3), panDown: () => panBy(0, 1 / 3),
        zoomIn: () => animate({ zoom: view.getZoom() + 1 }), zoomOut: () => animate({ zoom: view.getZoom() - 1 }), fit: onFit,
      };

      // ---- the background map's needs (ui/viz/basemap-choice drawView) ----
      /** The view's box in degrees [west, south, east, north], widened to `minSide` metres a side. */
      function viewBox(minSide = 0) {
        const e = ol.proj.transformExtent(view.calculateExtent(map.getSize()), proj, 'EPSG:4326');
        let box = [e[0], e[1], e[2], e[3]];
        if (minSide > 0) {
          const lat = (box[1] + box[3]) / 2; const lon = (box[0] + box[2]) / 2;
          const dLat = minSide / 2 / 111320; const dLon = minSide / 2 / (111320 * Math.cos((lat * Math.PI) / 180));
          box = [Math.min(box[0], lon - dLon), Math.min(box[1], lat - dLat), Math.max(box[2], lon + dLon), Math.max(box[3], lat + dLat)];
        }
        return box;
      }
      /** The size in screen pixels of a box in degrees. */
      function pixelsOf(box) {
        if (!map.getPixelFromCoordinate(view.getCenter())) map.renderSync();
        const a = map.getPixelFromCoordinate(toMap([box[0], box[3]])) || [0, 0]; const b = map.getPixelFromCoordinate(toMap([box[2], box[1]])) || [0, 0];
        return { w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
      }
      let image = null;
      /** An image read for the view (Sweden's orthophoto) under the features; bounds [[lat, lon] north-west, [lat, lon] south-east]. */
      function showImage(url, bounds, attribution, alt) {
        if (image) map.removeLayer(image);
        const nw = toMap([bounds[0][1], bounds[0][0]]); const se = toMap([bounds[1][1], bounds[1][0]]);
        image = new ol.layer.Image({ className: 'dm-ol-ortho', zIndex: 0.5, source: new ol.source.ImageStatic({ url, imageExtent: [Math.min(nw[0], se[0]), Math.min(nw[1], se[1]), Math.max(nw[0], se[0]), Math.max(nw[1], se[1])], projection: proj, attributions: attribution ? [attribution] : undefined }) });
        image.set('alt', alt || '');
        map.addLayer(image);
        return image;
      }

      const ready = new Promise((resolve) => { let done = false; const finish = () => { if (!done) { done = true; resolve(undefined); } }; map.once('rendercomplete', finish); setTimeout(finish, 3000); });
      const legend = leaflet.legendOrder(prepared.layers.filter((l) => l.layer.visible !== false)).map((l) => ({ name: l.legend.length > 1 ? leaflet.legendHead(l.layer) : l.layer.name, entries: l.legend }));
      const handle = {
        kind: 'map', ol, map, view, el, proj, code, crs: code, info, groups, legend, imagery, rasters, adapter, ready, readGeometry, toMap,
        toLonLat: (c) => ol.proj.toLonLat(c, proj),
        get basemap() { return basemapLayer; },
        /** Whether the background map is the one a test's tileFactory made. */
        hasBasemap: (made) => !!(basemapLayer && basemapLayer.get('dmMade') === made),
        fit, ownExtent, viewBox, pixelsOf, showImage,
        alive: () => !!(map.getTargetElement() && el.isConnected),
        /** The next z-index above everything drawn, for a layer laid over the map (another dataset, a mark). */
        nextZ: () => ++z,
        /**
         * Shapes laid over everything in the accent colour, not clickable (rows chosen elsewhere, a search hit): GeoJSON geometries
         * in WGS 84. Returns the layer with its extent (null without shapes) and remove().
         * @param {any[]} geometries @param {{width?: number, fillOpacity?: number, radius?: number, color?: string, dash?: number[]}} [o]
         *   `color` another colour than the accent's, `dash` a dashed line
         */
        mark(geometries, o = {}) {
          const color = o.color || D.require('viz/theme').tokens().accent;
          const feats = (geometries || []).map(readGeometry).filter(Boolean).map((g) => new ol.Feature({ geometry: g }));
          const stroke = new ol.style.Stroke({ color, width: o.width || 3, lineDash: o.dash });
          const fill = new ol.style.Fill({ color: rgba(color, o.fillOpacity === undefined ? 0.2 : o.fillOpacity) });
          const layer = new ol.layer.Vector({ className: 'dm-ol-marked', zIndex: 10000, source: new ol.source.Vector({ features: feats }), style: new ol.style.Style({ stroke, fill, image: new ol.style.Circle({ radius: o.radius || 8, stroke, fill: new ol.style.Fill({ color: rgba(color, 0.2) }) }) }) });
          map.addLayer(layer);
          const extent = feats.length ? layer.getSource().getExtent() : null;
          return { layer, extent, count: feats.length, remove: () => map.removeLayer(layer) };
        },
        /**
         * Fit the view to an extent widened by `pad` (a share of its larger side), coming no closer than `maxZoom`.
         * @param {number[]} extent @param {{pad?: number, maxZoom?: number}} [o]
         */
        fitExtent(extent, o = {}) {
          if (!valid(extent) || !map.getSize()) return;
          view.cancelAnimations(); shown = { extent: extent.slice(), o };
          const side = Math.max(ol.extent.getWidth(extent), ol.extent.getHeight(extent));
          view.fit(ol.extent.buffer(extent, side * (o.pad || 0)), Object.assign({ padding: [16, 16, 16, 16], duration: 0 }, grid ? {} : { maxZoom: o.maxZoom || 15 }));
        },
        /** Clicks and tooltips on or off (off while a shape is drawn or edited). @param {boolean} on */
        setInteractive(on) { state.interactive = !!on; if (!on) tip.hide(); },
        refresh: () => map.updateSize(),
        /**
         * The opacity of a raster layer's pictures, at once and without drawing the map again; the caller keeps it in the
         * definition. @param {string} layerId @param {number} value 0 to 1 @returns {number} the pictures changed
         */
        setRasterOpacity(layerId, value) {
          const v = Number(value);
          if (value === null || value === undefined || !Number.isFinite(v)) return 0;
          let n = 0;
          for (const r of rasters) if (r.layer.id === layerId) for (const im of r.images) { im.setOpacity(Math.max(0, Math.min(1, v))); n++; }
          return n;
        },
        /** The view as Leaflet keeps one ({center: [lat, lon], zoom}), for a chart saved from the map. */
        /** The layers as SVG or PNG at the element's size, drawn headless by viz/leaflet (no tiles). */
        svg: async () => leaflet.drawSvg(prepared, def, { width: el.clientWidth || 800, height: el.clientHeight || 480 }),
        png: async (scale = 2) => leaflet.drawPng(prepared, def, { width: el.clientWidth || 800, height: el.clientHeight || 480, scale }),
        view: () => { const c = ol.proj.toLonLat(view.getCenter(), proj); return { center: [Math.round(c[1] * 1e5) / 1e5, Math.round(c[0] * 1e5) / 1e5], zoom: Math.round(grid ? Math.log2(8192 / view.getResolution()) : view.getZoom()), size: [el.clientWidth || 800, el.clientHeight || 480] }; },
        finalize() { map.setTarget(undefined); el.classList.remove('dm-ol', 'dm-ol-map'); el.replaceChildren(); el.style.cursor = ''; /** @type {any} */ (el)._dmMap = null; },
      };
      return handle;
    }
    /** The part of a map in view, for the next drawing of it to `show` (P-994), or null. @param {any} handle @returns {{code: string, center: number[], resolution: number}|null} */
    function seen(handle) {
      const view = handle.map.getView(); const center = view.getCenter(); const resolution = view.getResolution();
      return center && resolution ? { code: view.getProjection().getCode(), center: center.slice(), resolution } : null;
    }
    /** The part of the map that was `seen`, in place of the whole of it; a map in another projection keeps its fit. @param {any} handle @param {any} was */
    function show(handle, was) {
      const view = handle.map.getView(); const size = handle.map.getSize();
      if (!was || view.getProjection().getCode() !== was.code) return;
      // A map without a size fits itself when it gets one; this comes after that.
      if (!size || !size[0] || !size[1]) { handle.map.once('change:size', () => show(handle, was)); return; }
      view.cancelAnimations(); view.setCenter(was.center); view.setResolution(was.resolution);
    }
    return { create, seen, show, IMAGE_FROM };
  });
})();
