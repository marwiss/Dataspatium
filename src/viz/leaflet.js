// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Map charts and their rules (the live maps draw with OpenLayers through viz/ol-map, B-90): a chart of kind "map" is a list of layers, each a dataset
 * with a geometry column (GeoJSON or WKT text) or longitude/latitude columns, or one of the bundled boundary sets,
 * drawn with the app's palette (one colour, by category or graduated) over an optional background map, and pictures from a
 * WMS or an OGC API – Tiles service as background or as layers under the features. Tiles come
 * from the net only after consent for the purpose "basemaps"; without a background map nothing leaves the browser. The
 * orthophotos (viz/orthophotos) are background maps too, each with its provider's attribution and, where asked, a key; Sweden's,
 * read from files for a view, is drawn by ui/viz/basemap-choice once the map is there (`info.basemapView`). A raster (the kind
 * raster, B-64) is a layer of its own: each file's preview from the dataset's `_files`, at its place above the
 * background maps and the service layers and under the features, with its attribution; nothing is fetched for it.
 * Export (SVG, PNG, PDF) is drawn headless in Web Mercator by this module, without tiles or rasters; published HTML gets OpenLayers
 * (vendored, BSD-2-Clause) inlined and the features as GeoJSON with their styles (B-122). The background maps, the service layers and
 * the rasters are made through a factory that viz/ol gives (`tileFactory`, `make`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/leaflet', ['viz/theme', 'viz/export', 'viz/data', 'data/datasets', 'data/geo', 'data/boundaries', 'platform/consent', 'viz/orthophotos', 'platform/tier', 'data/dataset-files', 'api/map-logins', 'viz/map-measures', 'data/credit'], (theme, vizExport, vizData, datasets, geo, boundaries, consent, orthophotos, tier, dsFiles, logins, measures, credit) => {
    const BASEMAPS = ['none', 'osm', 'custom', 'wms', 'tiles'];
    const WMS_DEFAULTS = { url: '', layers: '', format: 'image/png', transparent: false, attribution: '', version: '1.3.0' };
    const OSM = { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attributionKey: 'map.attribution.osm', maxZoom: 19 };
    const DEFAULT_VIEW = { center: [62, 15], zoom: 4 };
    const MAX_ROWS = 50000;
    const GEOMETRY_NAMES = /^(geometry|geom|wkt|shape|the_geom|geometri)$/i;
    const LON_NAMES = /^(lon|long|lng|longitude|longitud|x|e|east|easting|ost|öst|x_koord|xkoord|lon_wgs84|longitude_wgs84|längengrad|ostwert|rechtswert)$/i;
    const LAT_NAMES = /^(lat|latitude|latitud|y|n|north|northing|nord|y_koord|ykoord|lat_wgs84|latitude_wgs84|breitengrad|nordwert|hochwert)$/i;
    /** Words in a column name that mean a coordinate: `ost_koord` does, `kostnad` does not. */
    const LON_TOKENS = new Set(['lon', 'long', 'lng', 'longitude', 'longitud', 'east', 'easting', 'ost', 'öst', 'längengrad', 'ostwert', 'rechtswert']);
    const LAT_TOKENS = new Set(['lat', 'latitude', 'latitud', 'north', 'northing', 'nord', 'norr', 'breitengrad', 'nordwert', 'hochwert']);
    const hasToken = (name, set) => String(name).replace(/([a-zåäöüßæø])([A-ZÅÄÖÜÆØ])/g, '$1 $2').toLowerCase().split(/[^a-zåäöüßæø0-9]+/).some((word) => set.has(word));
    const newId = () => 'ly_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    // ---- grids and the published page's library ------------------------------------------------------------
    /** Zoom levels of a map in a projected grid: 8192 metres per pixel down to an eighth of a metre, one level per halving. */
    const GRID_RESOLUTIONS = Array.from({ length: 17 }, (_, i) => 8192 / 2 ** i);
    /** The grid's origin (top left), west and north of every coordinate in the Nordic grids the app reads. */
    const GRID_ORIGIN = [-5000000, 10000000];
    /**
     * The map library's script as text for standalone HTML (Publicera): OpenLayers' classic build (B-122). It has no stylesheet;
     * the page's maps get htmlCss().
     */
    async function source() {
      return { js: await D.assets.loadText('ol/ol-inline.js'), css: '' };
    }

    // ---- definitions -------------------------------------------------------------------------------------
    const numeric = (c) => c.type === 'integer' || c.type === 'number';
    /** Name of the geometry column of a table, or null. */
    function geometryColumn(columns) {
      const text = columns.filter((c) => c.type === 'text');
      const exact = text.find((c) => GEOMETRY_NAMES.test(c.name));
      return exact ? exact.name : ((text.find((c) => /geom|wkt/i.test(c.name)) || {}).name || null);
    }
    /** Longitude and latitude columns of a table, or null. */
    function coordinateColumns(columns) {
      const nums = columns.filter(numeric);
      const lon = nums.find((c) => LON_NAMES.test(c.name)) || nums.find((c) => hasToken(c.name, LON_TOKENS) && !hasToken(c.name, LAT_TOKENS));
      const lat = nums.find((c) => LAT_NAMES.test(c.name)) || nums.find((c) => hasToken(c.name, LAT_TOKENS));
      return lon && lat && lon !== lat ? { lon: lon.name, lat: lat.name } : null;
    }
    /**
     * Whether a table can really be drawn. The names only promise something; the values decide. A geometry column must hold
     * a geometry, and coordinates must lie in degrees or in the range of a projected system. Columns called only x and y
     * count as coordinates when they are projected, because small numbers under those names are usually something else.
     * @param {string} id @returns {Promise<boolean>}
     */
    async function drawable(id) {
      const handle = await datasets.ensureOpen(id);
      const said = handle.meta.facets ? handle.meta.facets.spatial : undefined;
      if (said === false) return false;
      if (said === true && mappable(handle.columns)) return true;
      return drawableByValues(handle);
    }
    /** What the values say, whatever the user has decided. @param {any} handle @returns {Promise<boolean>} */
    async function drawableByValues(handle) {
      const columns = handle.columns;
      // Only a table without rows is taken by its names: one with rows and no place in any of them has nothing to draw (L53).
      const bare = async () => { const r = await handle.engine.exec('select exists(select 1 from data)'); return !Number(r[0].values[0][0]); };
      const q = (c) => '"' + String(c).replace(/"/g, '""') + '"';
      const named = geometryColumn(columns);
      if (named) {
        const r = await handle.engine.exec(`select ${q(named)} from data where ${q(named)} is not null and ${q(named)} != '' limit 1`);
        const value = r[0] && r[0].values[0] ? r[0].values[0][0] : null;
        if (value === null ? await bare() : geo.parseGeometry(value)) return true;
      }
      const coords = coordinateColumns(columns);
      if (!coords) return false;
      const r = await handle.engine.exec(`select min(${q(coords.lon)}), max(${q(coords.lon)}), min(${q(coords.lat)}), max(${q(coords.lat)}), count(${q(coords.lon)}) from data`);
      const [lonMin, lonMax, latMin, latMax, n] = r[0] ? r[0].values[0] : [null, null, null, null, 0];
      if (!n) return (await bare()) && mapDefault(columns);
      const projected = lonMin >= 1e4 && lonMax <= 2e6 && latMin >= 1e6 && latMax <= 1e7;
      const degrees = lonMin >= -180 && lonMax <= 180 && latMin >= -90 && latMax <= 90;
      const onlyLetters = /^[xyen]$/i.test(coords.lon) || /^[xyen]$/i.test(coords.lat);
      return projected || (degrees && !onlyLetters);
    }
    /** True when a table can be drawn on a map (geometry or coordinate columns). */
    function mappable(columns) { return !!(geometryColumn(columns) || coordinateColumns(columns)); }
    function labelColumn(columns, exclude = []) {
      const text = columns.filter((c) => c.type === 'text' && !exclude.includes(c.name) && !GEOMETRY_NAMES.test(c.name));
      return (text.find((c) => /namn|name|kommun|lan|region|titel|title|plats|ort/i.test(c.name) && !/kod|code|nr|nummer/i.test(c.name)) || text[0] || {}).name || null;
    }
    /**
     * A layer for a dataset, or null when it has no geometry.
     * @param {any[]} columns @param {{id: string, name: string, shortName?: string}} dataset @param {number} [index] position for the palette
     */
    function layerFor(columns, dataset, index = 0) {
      const geometry = geometryColumn(columns);
      const coords = geometry ? null : coordinateColumns(columns);
      if (!geometry && !coords) return null;
      const tk = theme.tokens();
      return {
        id: newId(), kind: 'dataset', datasetId: dataset.id, datasetName: dataset.name, datasetShort: dataset.shortName || '', name: dataset.name,
        geometry, lon: coords ? coords.lon : null, lat: coords ? coords.lat : null,
        style: { color: tk.palette[index % tk.palette.length], weight: geometry ? 1.5 : 1, fillOpacity: 0.45, opacity: 0.9, radius: 6 },
        colorBy: { column: null, mode: 'none' }, label: labelColumn(columns, [geometry].filter(Boolean)), popup: [], filters: [], listId: null, visible: true, maxRows: MAX_ROWS,
      };
    }
    /** A layer with one of the bundled boundary sets (data/boundaries). */
    function boundaryLayer(id) {
      const def = boundaries.get(id);
      if (!def) return null;
      const tk = theme.tokens();
      return { id: newId(), kind: 'boundary', boundary: id, name: D.t(def.key), style: { color: tk.muted, weight: 1, fillOpacity: 0.04, opacity: 0.8, radius: 4 }, colorBy: { column: null, mode: 'none' }, label: 'namn', popup: ['namn', 'kod'], visible: true };
    }
    /**
     * An overlay of images from a WMS service (OGC Web Map Service), drawn under the features after consent
     * "basemaps". It has no features: nothing to click, no legend, and it is left out of SVG/PNG/PDF export.
     * @param {{url: string, layers?: string, format?: string, transparent?: boolean, attribution?: string}} wms @param {string} [name]
     */
    function wmsLayer(wms, name) {
      const w = Object.assign({}, WMS_DEFAULTS, { transparent: true }, wms || {});
      w.url = wmsUrl(w.url);
      return { id: newId(), kind: 'wms', name: name || w.layers || 'WMS', wms: w, style: { opacity: 0.8 }, visible: true };
    }
    /**
     * An overlay of raster tiles from an OGC API – Tiles service (api/ogc-tiles resolves the service into the address
     * template), drawn under the features after consent "basemaps" like a WMS layer, in Web Mercator only.
     * @param {{template: string, url?: string, collection?: string, title?: string, attribution?: string}} tiles @param {string} [name]
     */
    function tilesLayer(tiles, name) {
      return { id: newId(), kind: 'tiles', name: name || tiles.title || tiles.collection || 'OGC API – Tiles', tiles: Object.assign({}, tiles), style: { opacity: 1 }, visible: true };
    }
    /** True for the layers of pictures from a service (WMS, OGC API – Tiles): no features, no legend, no export. */
    const imagery = (layer) => layer.kind === 'wms' || layer.kind === 'tiles';
    /**
     * A layer with a raster's pictures (the kind raster, data/raster): each file's preview in Web Mercator at its place, in the
     * map above the background maps and the service layers and under the features. Like a WMS layer it has no features:
     * nothing to click, no legend, and it is left out of SVG/PNG/PDF export, thumbnails and published HTML. Nothing is fetched.
     * @param {{id: string, name: string, shortName?: string}} dataset
     */
    function rasterLayer(dataset) {
      return { id: newId(), kind: 'raster', datasetId: dataset.id, datasetName: dataset.name, datasetShort: dataset.shortName || '', name: dataset.name, style: { opacity: 1 }, visible: true };
    }
    /**
     * Default map definition for a dataset: its one layer, no background map, fit to the layers. A raster gets its pictures and,
     * above them, the outlines of its files (unfilled, named by file).
     */
    function defaultMap(columns, dataset) {
      const rest = { basemap: 'none', custom: { url: '', attribution: '' }, wms: Object.assign({}, WMS_DEFAULTS), view: null, legend: true, height: 480 };
      // data/kinds comes later in the start list than this module, so it is asked for when a map is made.
      if (dataset && D.require('data/kinds').of(dataset).mapLayer === 'raster') {
        const outline = Array.isArray(columns) && columns.some((c) => c.name === 'geometri') ? layerFor(columns, dataset, 0) : null;
        if (outline) { Object.assign(outline, { geometry: 'geometri', lon: null, lat: null, label: 'fil' }); Object.assign(outline.style, { fillOpacity: 0, weight: 1 }); }
        return Object.assign({ layers: [rasterLayer(dataset)].concat(outline ? [outline] : []) }, rest);
      }
      const layer = dataset ? layerFor(columns, dataset, 0) : null;
      return Object.assign({ layers: layer ? [layer] : [] }, rest);
    }

    // ---- colours -------------------------------------------------------------------------------------------
    const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()); return m ? '#' + m[1].toLowerCase() : null; };
    const lerp = (a, b, t) => {
      const pa = hex(a) || '#dbe9f6'; const pb = hex(b) || '#08306b';
      const ch = (i) => Math.round(parseInt(pa.slice(1 + i * 2, 3 + i * 2), 16) * (1 - t) + parseInt(pb.slice(1 + i * 2, 3 + i * 2), 16) * t);
      return '#' + [ch(0), ch(1), ch(2)].map((v) => v.toString(16).padStart(2, '0')).join('');
    };
    const fmt = (v) => (typeof v === 'number' ? D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 2 }) : String(v));
    /** A number from a definition, held within lo and hi, or the fallback when it is not a number. */
    const numberIn = (v, lo, hi, fallback) => {
      const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
    };
    /** A map's height in pixels from a definition or an option: a number, never text that reaches a style attribute. */
    const heightOf = (v) => Math.round(numberIn(v, 50, 4000, 480));
    /** The colour of a layer's swatch in the layer list: its fill, else its line, when that is a colour; '' otherwise. */
    const swatchColor = (layer) => { const st = (layer && layer.style) || {}; return theme.cssColor(st.fillColor) || theme.cssColor(st.color) || ''; };
    /**
     * Style function and legend for a layer over its features. Colours from the definition are kept only when they are colours
     * (theme.cssColor), and weights, opacities and radii only as numbers: an imported chart could otherwise put a url() into the
     * page's CSS, an element into the exported SVG or markup into published HTML.
     * @returns {{styleOf: (props: any) => any, legend: Array<{color: string, label: string}>}}
     */
    function styling(layer, features, all = null) {
      const tk = theme.tokens();
      const raw = layer.style && typeof layer.style === 'object' ? layer.style : {};
      const st = {
        color: theme.cssColor(raw.color) || tk.palette[0], fillColor: theme.cssColor(raw.fillColor),
        weight: numberIn(raw.weight, 0, 50, 1.5), opacity: numberIn(raw.opacity, 0, 1, 0.9), fillOpacity: numberIn(raw.fillOpacity, 0, 1, 0.45), radius: numberIn(raw.radius, 0, 100, 6),
      };
      const base = (fill) => ({ color: st.color, fillColor: fill || st.fillColor || st.color, weight: st.weight, opacity: st.opacity, fillOpacity: st.fillOpacity, radius: st.radius });
      const by = layer.colorBy || {};
      if (by.mode === 'op' && D.has('viz/op-symbols')) return opStyling(features);
      if (by.mode === 'rules') return ruleStyling(by, features, base(null), tk);
      if (!by.column || by.mode === 'none' || !by.mode) return { styleOf: () => base(null), legend: [{ color: st.fillColor || st.color, label: layer.name || '' }] };
      const values = all || features.map((f) => (f.properties || {})[by.column]);
      if (by.mode === 'graduated') {
        const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
        let ranges = Array.isArray(by.ranges) && by.ranges.length ? by.ranges.map((r) => Object.assign({}, r, { color: theme.cssColor(r && r.color) })) : null;
        if (!ranges) {
          const classes = Math.max(2, Math.min(9, Number(by.classes) || 5));
          ranges = [];
          if (nums.length) {
            for (let i = 0; i < classes; i++) {
              const lower = nums[Math.floor(i * (nums.length - 1) / classes)]; const upper = nums[Math.floor((i + 1) * (nums.length - 1) / classes)];
              // Few or repeated values give a class from a value to the same value: nothing falls in it, so it is left out.
              if (lower === upper && nums[0] !== nums[nums.length - 1]) continue;
              if (ranges.length && ranges[ranges.length - 1].upper === upper) continue;
              ranges.push({ lower, upper });
            }
          }
        }
        ranges.forEach((r, i) => { if (!r.color) r.color = lerp(tk.sequential[0], tk.sequential[1], ranges.length === 1 ? 1 : i / (ranges.length - 1)); if (!r.label) r.label = `${fmt(r.lower)} – ${fmt(r.upper)}`; });
        const colorFor = (v) => { if (typeof v !== 'number') return null; const r = ranges.find((x, i) => v >= x.lower && (v < x.upper || (i === ranges.length - 1 && v <= x.upper))) || (v > ranges[ranges.length - 1].upper ? ranges[ranges.length - 1] : null); return r ? r.color : null; };
        return { styleOf: (props) => { const c = colorFor(props[by.column]); return Object.assign(base(c || tk.grid), c ? {} : { fillOpacity: Math.min(st.fillOpacity, 0.2) }); }, legend: ranges.map((r) => ({ color: r.color, label: r.label })).concat(ranges.length && values.some((v) => colorFor(v) === null) ? [{ color: tk.grid, label: D.t('map.legend.novalue') }] : []) };
      }
      // Categories in order of appearance, with fixed colours (QGIS) where given and the palette otherwise.
      const fixed = by.values && typeof by.values === 'object' ? by.values : {};
      // The titles an SLD or QGIS file gives its values (viz/sld, io/importers/qgis).
      const named = (k) => (by.labels && Object.prototype.hasOwnProperty.call(by.labels, k) && typeof by.labels[k] === 'string' ? by.labels[k].trim() : '');
      const order = []; const colors = new Map();
      for (const v of values) { const k = v === null || v === undefined ? '' : String(v); if (!colors.has(k)) { order.push(k); colors.set(k, hex(fixed[k]) || tk.palette[order.length - 1 - 0] || tk.palette[(order.length - 1) % tk.palette.length]); } }
      order.forEach((k, i) => { if (!hex(fixed[k])) colors.set(k, tk.palette[i % tk.palette.length]); });
      return { styleOf: (props) => { const v = props[by.column]; return base(colors.get(v === null || v === undefined ? '' : String(v)) || tk.grid); }, legend: order.map((k) => ({ color: colors.get(k), label: named(k) || (k === '' ? D.t('map.legend.empty') : k) })) };
    }

    /**
     * Whether a text fits a pattern with * for any text, ? for one character and \ before one that stands for itself. No regular
     * expression, so that a pattern out of a file cannot make the test slow.
     */
    function like(value, wanted) {
      const parts = []; const v = Array.from(value);
      for (let i = 0, w = Array.from(wanted); i < w.length; i++) parts.push(w[i] === '\\' && i + 1 < w.length ? { c: w[++i] } : w[i] === '*' ? { any: true } : w[i] === '?' ? { one: true } : { c: w[i] });
      let i = 0; let p = 0; let star = -1; let from = 0;
      while (i < v.length) {
        if (p < parts.length && !parts[p].any && (parts[p].one || parts[p].c === v[i])) { i++; p++; } else if (p < parts.length && parts[p].any) { star = p++; from = i; } else if (star >= 0) { p = star + 1; i = ++from; } else return false;
      }
      while (p < parts.length && parts[p].any) p++;
      return p === parts.length;
    }
    /**
     * Whether a feature's properties fulfil an expression of an SLD's filter (viz/sld): a number is compared as a number, everything
     * else as text, and an empty value fulfils only the test for being empty. An expression of no known form is never fulfilled.
     * @param {any} e @param {any} props @returns {boolean}
     */
    function matches(e, props) {
      if (!e || typeof e !== 'object') return false;
      if (e.op === 'and') return Array.isArray(e.of) && e.of.every((x) => matches(x, props));
      if (e.op === 'or') return Array.isArray(e.of) && e.of.some((x) => matches(x, props));
      if (e.op === 'not') return Array.isArray(e.of) && !matches(e.of[0], props);
      const v = props[e.column]; const empty = v === null || v === undefined || v === '';
      if (e.op === 'null') return empty;
      const against = e.other === undefined ? e.value : props[e.other];
      if (empty || against === null || against === undefined || (e.other !== undefined && against === '')) return false;
      const order = (value) => {
        const wanted = String(value); const truth = /^(true|false)$/i.test(wanted) ? Number(/^true$/i.test(wanted)) : NaN;
        const n = typeof v !== 'string' && !Number.isNaN(truth) ? truth : wanted.trim() === '' ? NaN : Number(wanted);
        if (Number.isFinite(n) && (typeof v !== 'string' || (e.op !== 'eq' && e.op !== 'ne' && v.trim() !== '' && Number.isFinite(Number(v))))) return Number(v) - n;
        const [a, b] = e.nocase ? [String(v).toLowerCase(), wanted.toLowerCase()] : [String(v), wanted];
        return a < b ? -1 : a > b ? 1 : 0;
      };
      switch (e.op) {
        case 'eq': return order(against) === 0;
        case 'ne': return order(against) !== 0;
        case 'lt': return order(against) < 0;
        case 'le': return order(against) <= 0;
        case 'gt': return order(against) > 0;
        case 'ge': return order(against) >= 0;
        case 'between': return order(e.value) >= 0 && order(e.upper) <= 0;
        case 'like': return e.nocase ? like(String(v).toLowerCase(), String(e.value).toLowerCase()) : like(String(v), String(e.value));
        default: return false;
      }
    }
    /**
     * One rule's style drawn over another's: what it gives wins, but a line has no fill to take the other's away with.
     * @param {any} under @param {any} over
     */
    function overlayStyle(under, over) {
      const out = Object.assign({}, under, over);
      if (over.fillOpacity === 0 && !over.fillColor) { if (under.fillOpacity === undefined) delete out.fillOpacity; else out.fillOpacity = under.fillOpacity; if (!under.fillColor && under.color) out.fillColor = under.color; }
      if (under.fillOpacity === 0 && !under.fillColor && over.fillColor && over.fillOpacity === undefined) delete out.fillOpacity;
      return out;
    }
    /**
     * A layer by an SLD's rules (colorBy mode 'rules', viz/sld): each feature with the styles of the rules it fulfils, the later over
     * the earlier as they are drawn, ElseFilter's when it fulfils no other in its set; a feature of no rule is faint and grey, as the
     * values outside the classes are.
     */
    function ruleStyling(by, features, plain, tk) {
      const rules = (Array.isArray(by.rules) ? by.rules : []).filter((r) => r && typeof r === 'object').map((r, i) => {
        const own = r.style && typeof r.style === 'object' ? r.style : {}; const style = {};
        for (const k of ['color', 'fillColor']) { const c = theme.cssColor(own[k]); if (c) style[k] = c; }
        for (const [k, most] of [['weight', 50], ['opacity', 1], ['fillOpacity', 1], ['radius', 100]]) if (own[k] !== undefined) style[k] = numberIn(own[k], 0, most, plain[k]);
        return { when: r.when, else: !!r.else, set: r.set || 0, style, label: r.label ? String(r.label) : D.t('map.legend.rule', { n: i + 1 }) };
      });
      const faint = Object.assign({}, plain, { color: tk.grid, fillColor: tk.grid, fillOpacity: Math.min(plain.fillOpacity, 0.2) });
      const drawnFor = (props) => {
        const met = rules.filter((r) => !r.else && (!r.when || matches(r.when, props || {})));
        return rules.filter((r) => (r.else ? !met.some((x) => x.set === r.set) : met.includes(r)));
      };
      const styleOf = (props) => {
        const drawn = drawnFor(props);
        if (!drawn.length) return faint;
        const sum = drawn.map((r) => r.style).reduce(overlayStyle);
        return Object.assign({}, plain, sum.color ? { fillColor: sum.color } : {}, sum);
      };
      const legend = rules.map((r) => ({ color: r.style.fillColor || r.style.color || plain.fillColor, label: r.label }));
      if (features.some((f) => !drawnFor(f.properties).length)) legend.push({ color: tk.grid, label: D.t('map.legend.norule') });
      return { styleOf, legend };
    }

    /** viz/op-symbols once the group plan is loaded (prepare loads it for a layer that needs it), else null. */
    const opSymbols = () => (D.has('viz/op-symbols') ? D.require('viz/op-symbols') : null);
    /** The columns a comprehensive plan's symbols read (viz/op-symbols), fetched with a layer coloured by them. */
    const OP_FIELDS = ['tema', 'innehallstyp', 'anvandningsstatus', 'farg', 'lager', 'egenskaper', 'namn', 'geometrityp'];
    /** A feature's properties as a plan row, with its geometry's type for its mark. */
    const opRow = (props, geometry) => Object.assign({}, props, { geometrityp: geometry && geometry.type ? geometry.type : (props && props.geometrityp) || '' });
    /**
     * A comprehensive plan's layer in the plan view's own symbols (B-95, PLAN 23 b; colorBy mode 'op'): each feature's fill,
     * hatch, dash, edge and point shape from viz/op-symbols, and the legend in the order of BFS 2024:2 with the group of each entry
     * and its symbol, so that a saved, exported or published plan map looks like the plan view. `styleOf(props, geometry)` gives
     * `opSym` (the symbol) beside the usual numbers; a renderer that cannot hatch draws `fillColor` and the dash instead.
     * @param {any[]} features
     */
    function opStyling(features) {
      const op = D.require('viz/op-symbols');
      const kept = new WeakMap();
      const symOf = (props, geometry) => { let sym = kept.get(props); if (!sym) { sym = op.symbolOf(opRow(props, geometry)); kept.set(props, sym); } return sym; };
      for (const f of features) symOf(f.properties || {}, f.geometry);
      const groups = op.legend(features.map((f) => opRow(f.properties || {}, f.geometry)));
      const legend = groups.flatMap((g) => g.entries.map((e) => ({ color: e.sym.fill || e.sym.stroke, label: e.label, group: g.label, sym: e.sym, count: e.rows.length })));
      return {
        styleOf: (props, geometry) => {
          const sym = symOf(props || {}, geometry);
          return { color: sym.stroke, fillColor: sym.fill || sym.stroke, weight: sym.width, opacity: 1, fillOpacity: sym.fill ? 1 : 0, radius: op.POINT_R, dashArray: sym.dash ? sym.dash.join(' ') : null, hatch: sym.hatch, hatchColor: sym.hatchColor, shape: sym.shape, opSym: sym };
        },
        legend,
      };
    }

    // ---- data ----------------------------------------------------------------------------------------------
    /**
     * Features of a layer as GeoJSON (WGS 84), with the row's other columns as properties.
     * @returns {Promise<{features: any[], total: number, truncated: boolean, columns: string[]}>}
     */
    async function featuresOf(layer, options = {}) {
      if (layer.kind === 'boundary') {
        const feats = await boundaries.features(layer.boundary);
        return { features: feats.map((f) => ({ type: 'Feature', geometry: f.geometry, properties: Object.assign({ namn: f.name, kod: f.code }, f.props) })), total: feats.length, truncated: false, columns: ['namn', 'kod'] };
      }
      const meta = await datasets.get(layer.datasetId);
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      const columns = await datasets.columns(layer.datasetId);
      const names = new Set(columns.map((c) => c.name));
      const popup = Array.isArray(layer.popup) && layer.popup.length ? layer.popup : columns.filter((c) => c.name !== layer.geometry).map((c) => c.name).slice(0, 12);
      const fields = Array.from(new Set([layer.geometry, layer.lon, layer.lat, layer.label, layer.colorBy && layer.colorBy.column].concat(popup, layer.colorBy && layer.colorBy.mode === 'op' ? OP_FIELDS : [], layer.colorBy && layer.colorBy.mode === 'rules' && Array.isArray(layer.colorBy.columns) ? layer.colorBy.columns : []).filter((n) => n && names.has(n))));
      // Shared filters (dashboards, batch groups) apply to the layers that have the column.
      const extra = (options.extraFilters || []).filter((f) => f && names.has(f.field));
      const data = await vizData.fetchRows(layer.datasetId, { fields, filters: (layer.filters || []).concat(extra), listId: layer.listId || undefined, limit: layer.maxRows || MAX_ROWS, rowid: !!layer.withRowid });
      const features = [];
      for (const row of data.rows) {
        let geometry = null;
        if (layer.geometry) geometry = geo.parseGeometry(row[layer.geometry]);
        else if (typeof row[layer.lon] === 'number' && typeof row[layer.lat] === 'number') geometry = { type: 'Point', coordinates: [row[layer.lon], row[layer.lat]] };
        if (!geometry || !geometry.type) continue;
        const properties = {};
        for (const k of Object.keys(row)) if (k !== layer.geometry) properties[k] = row[k];
        features.push({ type: 'Feature', geometry, properties });
      }
      // Metres become degrees in the dataset's own system (SWEREF 99 TM when the file named none), so that every layer shares
      // one projection. A system the app cannot convert leaves the layer without features and is named in `crsUnknown`.
      const crs = geo.crsOfMeta(meta);
      const projected = features.length && geo.isProjected(features.map((f) => f.geometry));
      if (projected) for (const f of features) f.geometry = geo.toWgs84(f.geometry, crs || undefined);
      const placed = projected ? features.filter((f) => f.geometry) : features;
      return { features: placed, total: data.total, truncated: data.truncated, read: data.rows.length, columns: fields, crsUnknown: projected && geo.crsUnknown(crs) ? crs : '' };
    }
    /**
     * The values a layer's colours are worked out from when a shared filter (a dashboard, a batch group) shows a part of it: all of
     * the layer's own, so that a colour means the same in every part. Null when the layer is shown whole or has no such colours.
     */
    async function scaleValues(layer, options) {
      const by = layer.colorBy || {};
      if (!(options.extraFilters || []).length || layer.kind === 'boundary' || !by.column || !['category', 'graduated'].includes(by.mode) || by.ranges) return null;
      const data = await vizData.fetchRows(layer.datasetId, { fields: [by.column], filters: layer.filters || [], listId: layer.listId || undefined, limit: layer.maxRows || MAX_ROWS });
      return data.rows.map((r) => r[by.column]);
    }
    /**
     * Everything needed to draw or export a map: per visible layer its features, style function and legend.
     * @returns {Promise<{layers: Array<{layer: any, features: any[], styleOf: Function, legend: any[], truncated: boolean, total: number}>, rows: number, bounds: any}>}
     */
    async function prepare(chart, options = {}) {
      const def = chart.map || {};
      const out = []; let rows = 0;
      // A comprehensive plan in its own symbols needs them (the group plan, loaded the first time).
      if ((def.layers || []).some((l) => l && l.colorBy && l.colorBy.mode === 'op') && !D.has('viz/op-symbols')) await D.loadGroup('plan');
      for (const layer of def.layers || []) {
        // Pictures from services and rasters have no features: they are drawn on the live map only.
        if (layer.visible === false || imagery(layer) || layer.kind === 'raster') continue;
        const data = await featuresOf(layer, options);
        // A plan's land use under its overlays, the boundary on top, as in the plan view.
        if (layer.colorBy && layer.colorBy.mode === 'op' && D.has('viz/op-symbols')) { const op = D.require('viz/op-symbols'); data.features.sort((a, b) => op.rankOf(a.properties || {}) - op.rankOf(b.properties || {})); }
        const st = styling(layer, data.features, await scaleValues(layer, options));
        out.push({ layer, features: data.features, styleOf: st.styleOf, legend: st.legend, truncated: data.truncated, total: data.total, read: data.read || 0, crsUnknown: data.crsUnknown || '', credit: layer.datasetId ? credit.line(await datasets.get(layer.datasetId)) : '' });
        rows += data.features.length;
      }
      // What Mät had drawn when the map was saved, over everything (viz/map-measures).
      const measured = measures.itemOf(def);
      if (measured) out.push(measured);
      return { layers: out, rows, bounds: geo.bounds(out.flatMap((l) => l.features.map((f) => f.geometry))) };
    }

    // ---- tiles ---------------------------------------------------------------------------------------------
    /**
     * Tile source of a definition, or null: OSM, the user's own XYZ template, a WMS or OGC API – Tiles (consent "basemaps" in every
     * case). A template must be an http(s) address with {x} and {y}; its attribution, like every attribution from a definition,
     * is escaped, because OpenLayers shows attributions as HTML.
     */
    function tileSource(def) {
      if (!def || def.basemap === 'osm') return { url: OSM.url, attribution: D.t(OSM.attributionKey), maxZoom: OSM.maxZoom };
      if (def.basemap === 'custom' && def.custom && /^https?:\/\/[^/?#\s]+\S*(?:\{x\}\S*\{y\}|\{y\}\S*\{x\})/i.test(def.custom.url || '')) return { url: def.custom.url, attribution: escAttr(def.custom.attribution), maxZoom: 19 };
      if (def.basemap === 'wms') return wmsSource(def.wms);
      if (def.basemap === 'tiles') return tilesSource(def.tiles, received(def));
      return null;
    }
    const escAttr = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    /**
     * Tile parameters of an OGC API – Tiles definition {template, attribution, minNativeZoom, maxNativeZoom}, or null when the
     * template is not an http(s) address with {z}, {x} and {y}. The attribution is the service's text, escaped: OpenLayers shows
     * attributions as HTML. Vector tiles (`vector`, PLAN 0 d) carry their layers' names and, for a CDE project's geodata, the
     * OpenCDE source they sign in through (`via`); a definition that came from outside (`received`) never signs in.
     * @param {any} tl @param {boolean} [received]
     */
    function tilesSource(tl, received) {
      const url = String((tl && tl.template) || '');
      if (!/^(https?|dataspatium-asset):\/\//i.test(url) || !/\{z\}/.test(url) || !/\{x\}/.test(url) || !/\{y\}/.test(url)) return null;
      const native = {};
      for (const k of ['minNativeZoom', 'maxNativeZoom']) if (Number.isInteger(tl[k])) native[k] = tl[k];
      const out = { url, attribution: escAttr(tl.attribution), maxZoom: 19, native };
      if (tl.vector === true) {
        out.vector = { vector: true, vectorLayers: Array.isArray(tl.layers) ? tl.layers.map(String) : [] };
        if (!received && typeof tl.via === 'string' && tl.via) out.vector.via = tl.via;
      }
      return out;
    }
    /** The tile source of an overlay layer (WMS or OGC API – Tiles), or null. */
    const overlaySource = (layer, received) => (layer.kind === 'tiles' ? tilesSource(layer.tiles, received) : wmsSource(layer.wms));
    /** A WMS address without request parameters (capabilities links are often pasted whole); other parameters stay. */
    function wmsUrl(input) {
      const s = String(input || '').trim();
      try {
        const u = new URL(s);
        for (const k of Array.from(u.searchParams.keys())) if (/^(service|request|version|layers|styles|format|transparent|crs|srs|bbox|width|height)$/i.test(k)) u.searchParams.delete(k);
        u.hash = '';
        return u.toString().replace(/\?$/, '');
      } catch (_e) { return s; }
    }
    /**
     * Tile parameters of a WMS definition {url, layers, format, transparent, version, attribution}, or null when the
     * address or the layer list is missing. The result's `wms` holds the GetMap parameters; the attribution is escaped (OpenLayers
     * in the app and on a published page shows it as HTML).
     */
    function wmsSource(w) {
      if (!w || !/^(https?|dataspatium-asset):\/\//i.test(String(w.url || '')) || !String(w.layers || '').trim()) return null;
      return { url: wmsUrl(w.url), attribution: escAttr(w.attribution), maxZoom: 19, wms: { layers: String(w.layers).trim(), format: w.format || 'image/png', transparent: !!w.transparent, version: w.version || '1.3.0' } };
    }
    /**
     * Whether a map definition came from outside (a viz file, a bundle, a workspace or GitHub: viz/charts.importJson marks it): its
     * own image addresses were chosen by content, so they are asked about per host (decision F115 b).
     */
    const received = (def) => !!(def && def.received === true);
    const hostOf = (url) => { try { return new URL(String(url).replace(/\{[sxyzr-]+\}/g, '0')).host; } catch (_e) { return String(url); } };
    /** The map's factory of layers (viz/ol.layerFactory, or a test's): nothing is made without one. */
    const factoryOf = (options) => { if (typeof options.tileFactory !== 'function') throw new Error('viz/leaflet: no tileFactory'); return options.tileFactory; };
    const tileOptions = (src, extra) => Object.assign({ attribution: src.attribution, maxZoom: src.maxZoom || 19 }, src.wms || {}, src.native || {}, src.vector || {}, extra || {});
    /**
     * The tile layer after consent, or null when there is none or consent was refused (info.basemapDenied is set). On a map in a
     * grid of its own only a WMS can be the background, requested in that grid with WMS 1.1.1 (x before y, whatever the system's
     * axis order); OpenStreetMap and XYZ templates exist in Web Mercator only (info.basemapProjection is set).
     */
    async function tileLayer(def, options, info, grid) {
      // Background maps from services belong to the tier BIM och GIS (platform/tier); below it a map draws its own features only.
      if (!def || !def.basemap || def.basemap === 'none' || options.noTiles || !tier.shows('map.basemap')) return null;
      if (orthophotos.isPreset(def.basemap)) return presetLayer(def.basemap, options, info, grid);
      const src = tileSource(def);
      if (!src) return null;
      if (grid && !src.wms) { info.basemapProjection = true; return null; }
      // OpenStreetMap is the app's own layer; a template, WMS or tile set in a map that came from outside is asked per host (F115 b).
      try { await consent.require('basemaps', { host: hostOf(src.url), url: src.url, perHost: received(def) && def.basemap !== 'osm', openView: options.openView }); } catch (err) {
        if (err && err.name === 'ConsentError') { info.basemapDenied = true; return null; }
        throw err;
      }
      const factory = factoryOf(options);
      return factory(src.url, tileOptions(src, grid ? { version: '1.1.1' } : null));
    }
    /**
     * The tile layer of an orthophoto preset in the map's grid (an EPSG code, 0 for Web Mercator), or null: a grid the service
     * does not offer sets info.basemapProjection, a missing key sets info.basemapKey (nothing is contacted then), and a refused
     * consent sets info.basemapDenied. The key goes into the image addresses only, never into the consent's address.
     */
    async function presetLayer(id, options, info, grid) {
      const preset = await orthophotos.get(id);
      if (!preset) return null;
      const src = orthophotos.sourceFor(preset, grid || 3857);
      if (!src) { info.basemapProjection = true; return null; }
      // Sweden's orthophoto has no tiles: it is read for the map's view on the person's action (ui/viz/basemap-choice), so the map
      // only says so here, and nothing is contacted.
      if (orthophotos.isView(preset)) { info.basemapView = preset.id; if (!orthophotos.ready(preset)) info.basemapKey = preset.id; return null; }
      const key = orthophotos.keyOf(preset);
      if (preset.key && !key) { info.basemapKey = preset.id; return null; }
      try { await consent.require('basemaps', { host: hostOf(src.url), url: src.url, label: `${preset.name} · ${preset.publisher} · ${preset.license.name}`, openView: options.openView }); } catch (err) {
        if (err && err.name === 'ConsentError') { info.basemapDenied = true; return null; }
        throw err;
      }
      const factory = factoryOf(options);
      const opts = { attribution: orthophotos.attributionHtml(preset), maxZoom: preset.maxZoom || 19 };
      if (src.maxNativeZoom) opts.maxNativeZoom = src.maxNativeZoom;
      if (src.service === 'wms') {
        Object.assign(opts, { layers: src.layers, format: src.format || 'image/png', transparent: false, version: grid ? '1.1.1' : '1.3.0' });
        if (key) opts[preset.key.param] = key;
        return factory(src.url, opts);
      }
      // An XYZ template takes the key as a parameter that viz/ol fills in.
      if (key) opts.dmkey = encodeURIComponent(key);
      return factory(key ? src.url + (src.url.includes('?') ? '&' : '?') + encodeURIComponent(preset.key.param) + '={dmkey}' : src.url, opts);
    }
    /**
     * The visible WMS and OGC API – Tiles overlay layers of a definition as tile layers, after consent for each (refusals set
     * info.basemapDenied). In a grid of its own only WMS layers are drawn; tiles exist in Web Mercator only (info.basemapProjection).
     */
    async function overlayLayers(def, options, info, grid) {
      const out = [];
      if (!def || options.noTiles || !tier.shows('map.basemap')) return out;
      for (const layer of def.layers || []) {
        if (!imagery(layer) || layer.visible === false) continue;
        const src = overlaySource(layer, received(def));
        if (!src) continue;
        if (grid && !src.wms) { info.basemapProjection = true; continue; }
        try { await consent.require('basemaps', { host: hostOf(src.url), url: src.url, perHost: received(def), openView: options.openView }); } catch (err) {
          if (err && err.name === 'ConsentError') { info.basemapDenied = true; continue; }
          throw err;
        }
        const factory = factoryOf(options);
        out.push({ layer, tiles: factory(src.url, tileOptions(src, Object.assign({ opacity: layer.style && layer.style.opacity !== undefined ? layer.style.opacity : 0.8 }, grid ? { version: '1.1.1' } : {}))) });
      }
      return out;
    }

    // ---- rasters ----------------------------------------------------------------------------------------------
    /** An opacity between 0 and 1, or the fallback for anything that is not a number. */
    const opacityOf = (v, fallback = 1) => { const n = Number(v); return v === null || v === undefined || v === '' || !Number.isFinite(n) ? fallback : Math.max(0, Math.min(1, n)); };
    /**
     * A raster's attribution as HTML for a map's attribution control (OpenLayers shows it as HTML): the text from the file or the
     * provider, escaped, and the licence's name, linked when its address is https.
     * @param {{attribution?: string|null, license?: {name?: string, url?: string}|null}} raster `_meta.raster`
     */
    function rasterAttribution(raster) {
      const lic = raster.license && raster.license.name ? escAttr(raster.license.name) : '';
      const url = raster.license && /^https:\/\//i.test(String(raster.license.url || '')) ? String(raster.license.url) : '';
      const licence = lic && url ? `<a href="${escAttr(url)}" target="_blank" rel="noopener noreferrer">${lic}</a>` : lic;
      const text = raster.attribution ? escAttr(raster.attribution) : '';
      return text && licence ? `${text} (${licence})` : text || licence;
    }
    /**
     * The pictures of a definition's visible raster layers as image overlays, not yet on the map: every file of the dataset's
     * `_meta.raster` that its table still lists and that has a place, its preview read from the dataset's own file (an object URL;
     * nothing is fetched and no consent is asked). The `i`-th raster layer of the list lies at z-index `zBase` + i (2
     * by default), above the background maps and the service layers (all at 1); a raster drawn over another dataset's map
     * (ui/viz/map-overlays) starts higher. Files without a place are named in `info.rasterUnplaced`; a tier
     * below BIM och GIS (platform/tier, `kind:raster`) draws none. `make(url, bounds, opts)` makes
     * the picture's layer (bounds [[lat, lon], [lat, lon]], opts {zIndex, opacity, alt, attribution}): viz/ol.imageMaker.
     * @param {any} make @param {any} def @param {any} info @param {number} [zBase]
     * @returns {Promise<Array<{layer: any, images: any[]}>>}
     */
    async function rasterImages(make, def, info, zBase = 2) {
      const out = [];
      const layers = (def.layers || []).filter((l) => l.kind === 'raster');
      if (!layers.some((l) => l.visible !== false)) return out;
      if (!tier.shows('kind:raster')) return out;
      const unplaced = new Set();
      for (const [i, layer] of layers.entries()) {
        if (layer.visible === false) continue;
        const meta = layer.datasetId ? await datasets.get(layer.datasetId).catch(() => null) : null;
        const raster = meta && meta.raster && typeof meta.raster === 'object' ? meta.raster : null;
        if (!raster) continue;
        const attribution = rasterAttribution(raster);
        const opacity = opacityOf(layer.style && layer.style.opacity);
        // The table is the list of files: a row removed there takes its picture off the map.
        const names = await dsFiles.listed(meta.id).catch(() => null);
        const images = [];
        for (const file of Array.isArray(raster.files) ? raster.files : []) {
          if (names && file && !names.has(String(file.name))) continue;
          const bounds = file && file.preview && Array.isArray(file.preview.bounds) && file.preview.bounds.length === 2 ? file.preview.bounds : null;
          if (!bounds) { if (file && file.name) unplaced.add(String(file.name)); continue; }
          const url = await dsFiles.url(meta.id, file.name, 'preview').catch(() => null);
          if (!url) continue;
          images.push(make(url, bounds, { zIndex: zBase + i, opacity, alt: String(file.name), attribution }));
        }
        out.push({ layer, images });
      }
      info.rasterUnplaced = Array.from(unplaced);
      return out;
    }
    /**
     * The named layers of a WMS service from its capabilities, after consent "basemaps": [{id, name, abstract}]. With `perHost`
     * (an address from content, such as a catalogue post) consent is asked for its host (F102 a, F103 a).
     * @param {string} url the service address (a GetCapabilities link works too) @param {{perHost?: boolean, openView?: object}} [options] openView: the open map's element (platform/consent)
     */
    async function wmsLayers(url, options = {}) {
      const base = wmsUrl(url);
      if (!/^(https?|dataspatium-asset):\/\//i.test(base)) throw new Error(D.t('families.err.url', { field: D.t('map.wms.url') }));
      await consent.require('basemaps', { host: hostOf(base), url: base, perHost: !!options.perHost, openView: options.openView });
      // A host with a login (api/map-logins) gets it, only over https and never across a redirect.
      const res = await logins.fetchWith(base + (base.includes('?') ? '&' : '?') + 'service=WMS&request=GetCapabilities', { headers: { Accept: 'application/xml, text/xml, */*;q=0.5' } })
        .catch((cause) => { if (!(cause instanceof TypeError)) throw cause; throw Object.assign(new Error(D.t('map.wms.err.silent', { host: hostOf(base) || base })), { cause, kind: 'network' }); });
      if ((res.status === 401 || res.status === 403) && logins.hostOf(base)) throw Object.assign(new Error(D.t(logins.get(logins.hostOf(base)) ? 'map.login.refused' : 'map.login.needed', { host: logins.hostOf(base) })), { host: logins.hostOf(base), login: true });
      if (!res.ok) throw new Error(D.t('geodata.err.http', { status: res.status }));
      const doc = new DOMParser().parseFromString(await res.text(), 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error(D.t('import.err.notxml'));
      const kid = (el, name) => { const k = Array.from(el.children).find((c) => c.localName === name); return k ? String(k.textContent || '').trim() : ''; };
      // The systems a layer can be drawn in: its own CRS (1.3.0) or SRS (1.1.1) and those of the layers around it.
      const systemsOf = (el) => {
        const out = new Set();
        for (let at = el; at && at.localName === 'Layer'; at = at.parentElement) {
          for (const c of Array.from(at.children)) if (c.localName === 'CRS' || c.localName === 'SRS') String(c.textContent || '').split(/\s+/).filter(Boolean).forEach((x) => out.add(x.toUpperCase()));
        }
        return Array.from(out);
      };
      const out = [];
      for (const el of Array.from(doc.getElementsByTagNameNS('*', 'Layer'))) {
        const id = kid(el, 'Name');
        if (id) out.push({ id, name: kid(el, 'Title') || id, abstract: kid(el, 'Abstract'), crs: systemsOf(el) });
      }
      if (!out.length) throw new Error(D.t('geodata.err.nolayers'));
      return out;
    }

    // ---- live map -----------------------------------------------------------------------------------------

    // ---- headless drawing (Web Mercator, no tiles) --------------------------------------------------------
    const R = 6378137;
    const project = (lon, lat) => { const la = Math.max(-85.05, Math.min(85.05, lat)); return [R * lon * Math.PI / 180, -R * Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360))]; };
    /** Pixel transform for the prepared layers (or the saved view) inside width × height with padding. */
    function transform(prepared, def, width, height) {
      let b = prepared.bounds;
      if (def.view && def.view.center && def.view.zoom) {
        // The saved view: metres per pixel at that zoom, centred.
        const mpp = 2 * Math.PI * R / (256 * Math.pow(2, def.view.zoom));
        const c = project(def.view.center[1], def.view.center[0]);
        // The part of the map that was in view when it was saved, whole in a picture of another size.
        const size = Array.isArray(def.view.size) && def.view.size.length === 2 && def.view.size.every((v) => Number(v) > 0) ? def.view.size.map(Number) : null;
        const s = (size ? Math.min(width / size[0], height / size[1]) : 1) / mpp;
        return { s, tx: width / 2 - c[0] * s, ty: height / 2 - c[1] * s };
      }
      if (!b) b = { minX: 5, minY: 54, maxX: 25, maxY: 70 };
      const p1 = project(b.minX, b.maxY); const p2 = project(b.maxX, b.minY);
      const pad = 16;
      const dx = Math.max(1, p2[0] - p1[0]); const dy = Math.max(1, p2[1] - p1[1]);
      const s = Math.min((width - 2 * pad) / dx, (height - 2 * pad) / dy);
      // By the middle, so that a single place stands in the middle too.
      return { s, tx: width / 2 - (p1[0] + p2[0]) / 2 * s, ty: height / 2 - (p1[1] + p2[1]) / 2 * s };
    }
    /** Walk a geometry into drawing commands: rings (closed), lines and points in pixel coordinates. */
    function shapes(geometry, tr) {
      const px = tr.to ? (c) => tr.to(c) : (c) => { const p = project(c[0], c[1]); return [p[0] * tr.s + tr.tx, p[1] * tr.s + tr.ty]; };
      const out = { rings: [], lines: [], points: [] };
      const visit = (g) => {
        if (!g) return;
        switch (g.type) {
          case 'Point': out.points.push(px(g.coordinates)); break;
          case 'MultiPoint': for (const c of g.coordinates) out.points.push(px(c)); break;
          case 'LineString': out.lines.push(g.coordinates.map(px)); break;
          case 'MultiLineString': for (const l of g.coordinates) out.lines.push(l.map(px)); break;
          case 'Polygon': out.rings.push(g.coordinates.map((ring) => ring.map(px))); break;
          case 'MultiPolygon': for (const poly of g.coordinates) out.rings.push(poly.map((ring) => ring.map(px))); break;
          case 'GeometryCollection': for (const gg of g.geometries || []) visit(gg); break;
          default: break;
        }
      };
      visit(geometry);
      return out;
    }
    const num = (v) => (Math.round(v * 10) / 10).toString();
    /** Where a measured shape's value stands in the picture (viz/map-measures). */
    const valueAt = (geometry, tr) => shapes({ type: 'Point', coordinates: measures.textAt(geometry) }, tr).points[0];
    /**
     * A comprehensive plan's legend swatch as SVG at sx, sy (22 × 12): an area's fill, hatch and dashed edge, a line, or a point's
     * shape, as the plan view paints it; a hatch's <pattern> goes into `defs` with an id from `prefix`.
     * @param {any} op viz/op-symbols @param {any} sym @param {number} sx @param {number} sy @param {string[]} defs @param {string} prefix
     */
    function opSwatchSvg(op, sym, sx, sy, defs, prefix) {
      const dash = sym.dash ? ` stroke-dasharray="${sym.dash.join(' ')}"` : '';
      if (sym.mark === 'line') return `<line x1="${sx}" y1="${sy + 6}" x2="${sx + 22}" y2="${sy + 6}" stroke="${escAttr(sym.stroke)}" stroke-width="${Math.min(4, sym.width)}"${dash}/>`;
      if (sym.mark === 'point') return op.svgShape(sym.shape, sx + 11, sy + 6, 5, `fill="${escAttr(sym.fill || sym.stroke)}" stroke="${escAttr(op.darken(sym.stroke, 0.4))}" stroke-width="1"`);
      let out = `<rect x="${sx}" y="${sy}" width="22" height="12" fill="${sym.fill ? escAttr(sym.fill) : 'none'}" stroke="${escAttr(sym.stroke)}" stroke-width="${Math.min(2.5, Math.max(0.8, sym.width))}"${dash}/>`;
      if (sym.hatch) { const id = prefix + defs.length; defs.push(op.svgPattern(id, sym.hatch, sym.hatchColor || sym.stroke)); out += `<rect x="${sx}" y="${sy}" width="22" height="12" fill="url(#${id})"/>`; }
      return out;
    }
    /** The layers in the legend's order: the topmost first, as in the list of layers; a comprehensive plan's symbols keep the plan's own order. */
    const legendOrder = (layers) => (layers.some((l) => l.legend[0] && l.legend[0].sym) ? layers : layers.slice().reverse());
    /** What a layer's legend is of: its name, and the column its colours stand for. @param {any} layer */
    const legendHead = (layer) => { const by = layer.colorBy || {}; return ['category', 'graduated'].includes(by.mode) && by.column ? [layer.name, by.column].filter(Boolean).join(': ') : String(layer.name || ''); };
    /** How strongly a layer's areas and points are filled, so that the legend has the colour the map shows; a line is drawn in full. @param {any} l prepare's layer */
    const seenOf = (l) => { const kind = (((l.features || [])[0] || {}).geometry || {}).type || ''; const fill = numberIn((l.layer.style || {}).fillOpacity, 0, 1, 0.45); return /Line/.test(kind) ? 1 : /Point/.test(kind) ? Math.max(0.6, fill) : Math.max(0.15, fill); };
    /** A legend's entries: a layer's own (under what its colours stand for, or a comprehensive plan's group headings), or the layer's name. */
    const legendEntries = (prepared) => legendOrder(prepared.layers).flatMap((l) => (l.legend.length > 1 || (l.legend[0] && l.legend[0].sym) ? (l.layer.codes ? l.legend.map((e) => (e.sym && e.sym.code ? Object.assign({ code: e.sym.code }, e) : e)) : l.legend.map((e) => (e.sym ? e : Object.assign({ group: legendHead(l.layer), seen: seenOf(l) }, e)))) : l.legend.map((e) => Object.assign({ seen: seenOf(l) }, e, { label: e.label || l.layer.name }))));
    /**
     * The legend as SVG in the top right corner: entries with their swatch, and for a comprehensive plan the groups as headings
     * and each swatch with its fill, hatch and dash (its own <defs>, so that the PNG can draw it alone).
     */
    function legendSvg(prepared, def, width, tk) {
      if (def.legend === false) return '';
      const rows = [];
      let group = null;
      for (const e of legendEntries(prepared)) {
        if (e.group && e.group !== group) { group = e.group; rows.push({ head: e.group }); } else if (!e.group && group) { group = null; rows.push({ head: ' ' }); }
        rows.push(e);
        if (rows.length >= 32) break;
      }
      if (!rows.length) return '';
      const op = rows.some((e) => e.sym) && D.has('viz/op-symbols') ? D.require('viz/op-symbols') : null;
      const lineH = 18; const boxW = Math.min(300, 40 + Math.max(...rows.map((e) => String(e.head || e.label).length)) * 7); const boxH = rows.length * lineH + 12;
      const x = width - boxW - 12; const y = 12;
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const cut = (s) => (s.length > 38 ? s.slice(0, 37) + '…' : s);
      const defs = [];
      const swatch = (e, sx, sy) => (!e.sym || !op ? `<rect x="${sx}" y="${sy}" width="12" height="12" rx="2" fill="${escAttr(e.color)}" fill-opacity="${num(e.seen === undefined ? 1 : e.seen)}" stroke="${tk.border}"/>` : opSwatchSvg(op, e.sym, sx, sy, defs, 'dmlh') + (e.code ? codeSvg(e.code, [sx + 11, sy + 6]) : ''));
      const body = rows.map((e, i) => {
        const ry = y + 8 + i * lineH;
        if (e.head) return `<text x="${x + 8}" y="${ry + 10}" font-weight="bold">${esc(cut(e.head))}</text>`;
        const sx = x + (op ? 14 : 8);
        return swatch(e, sx, ry) + `<text x="${sx + (e.sym && op ? 30 : 18)}" y="${ry + 10}">${esc(cut(String(e.label)))}</text>`;
      }).join('');
      return `<g font-family="${esc(tk.font)}" font-size="12" fill="${tk.text}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="4" fill="${tk.background}" fill-opacity="0.92" stroke="${tk.border}"/>`
        + body + '</g>';
    }
    /** A land use's designation (viz/op-symbols CODES) centred at a place, black on white as on paper; two texts, as the PDF draws no stroke under a text. */
    function codeSvg(code, at) {
      const a = `x="${num(at[0])}" y="${num(at[1] + 3.5)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="bold"`;
      return `<text ${a} fill="#ffffff" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round">${escAttr(code)}</text><text ${a} fill="#000000">${escAttr(code)}</text>`;
    }
    /** The designations of a plan's land use areas, for a layer that shows them (`codes`, P-1573): one in the largest part of each area where it has room. */
    function codesSvg(prepared, tr) {
      const out = [];
      for (const item of prepared.layers.filter((l) => l.layer.codes)) {
        const pg = D.require('data/plan-geometry'); const placer = D.require('viz/plan-labels');
        for (const f of item.features) {
          const s = item.styleOf(f.properties || {}, f.geometry); const code = s.opSym && s.opSym.code; if (!code) continue;
          const best = shapes(f.geometry, tr).rings.reduce((m, rings) => { const a = Math.abs(pg.ringArea(rings[0])); return a > m.a ? { a, rings } : m; }, { a: 0, rings: null });
          const at = best.rings ? pg.pole(best.rings, 1) : null;
          if (at && placer.boxInside({ x0: at[0] - 8, y0: at[1] - 6, x1: at[0] + 8, y1: at[1] + 6 }, best.rings)) out.push(codeSvg(code, at));
        }
      }
      return out.join('');
    }
    /** The group's value as a heading in the upper left corner of a map made per group, '' without one. */
    function headingSvg(heading, tk) {
      if (!heading) return '';
      const text = heading.length > 60 ? heading.slice(0, 59) + '…' : heading;
      return `<g font-family="${escAttr(tk.font)}" font-size="16" font-weight="bold"><rect x="12" y="12" width="${24 + text.length * 9}" height="30" rx="4" fill="${tk.background}" fill-opacity="0.92"/><text x="22" y="33" fill="${tk.text}">${escAttr(text)}</text></g>`;
    }
    /** The layers that not every row fits in, and whom their sources ask to credit, at the bottom of a picture (P-2474), '' without any; a thumbnail has no room for it. */
    function creditSvg(prepared, width, height, tk) {
      const lines = vizExport.creditLines(cutsOf(prepared).concat(creditsOf(prepared)).join(' · '), width);
      if (!lines.length) return '';
      const w = Math.min(width, 12 + Math.max(...lines.map((l) => l.length)) * 5.6); const h = 6 + lines.length * 13;
      return `<g data-credit="" font-family="${escAttr(tk.font)}" font-size="10" fill="${tk.text}"><rect x="${num(width - w)}" y="${num(height - h)}" width="${num(w)}" height="${h}" fill="${tk.background}" fill-opacity="0.85"/>`
        + lines.map((l, i) => `<text x="${num(width - 6)}" y="${num(height - h + 12 + i * 13)}" text-anchor="end">${escAttr(l)}</text>`).join('') + '</g>';
    }
    /** What is said of a layer that not every row fits in, '' for a whole one; `several` layers are told apart by name. @param {any} item prepare's layer @param {boolean} several @returns {string} */
    const cutOf = (item, several) => { const n = D.require('ui/i18n').formatNumber; return item.truncated ? (several && item.layer.name ? item.layer.name + ': ' : '') + D.t('viz.cut', { rows: n(item.read), total: n(item.total) }) : ''; };
    const cutsOf = (prepared) => prepared.layers.map((l) => cutOf(l, prepared.layers.length > 1)).filter(Boolean);
    /** The layers' credits, each once. @returns {string[]} */
    const creditsOf = (prepared) => Array.from(new Set(prepared.layers.map((l) => l.credit).filter(Boolean)));
    /** A written label's text, cut to a line. @param {any} item prepare's layer @param {any} f @returns {string} */
    const writtenOf = (item, f) => { const v = item.layer.written && item.layer.label ? (f.properties || {})[item.layer.label] : null; const s = v === null || v === undefined ? '' : typeof v === 'number' ? D.require('ui/i18n').formatNumber(v) : String(v).replace(/\s+/g, ' ').trim(); return s.length > 40 ? s.slice(0, 39) + '…' : s; };
    /**
     * The labels written beside the objects (a layer's `written`): in an area where it is widest, beside a point, on the middle of a line. The topmost
     * layer first, and a label that would lie on another is left out.
     */
    function labelsSvg(prepared, tr, tk, size) {
      const out = []; const taken = /** @type {number[][]} */ ([]);
      for (const item of prepared.layers.slice().reverse()) {
        if (!item.layer.written || !item.layer.label) continue;
        const pg = D.require('data/plan-geometry');
        for (const f of item.features) {
          const s = writtenOf(item, f); if (!s) continue; const sh = shapes(f.geometry, tr); const w = s.length * 6.4 + 6;
          const best = sh.rings.reduce((m, rings) => { const a = Math.abs(pg.ringArea(rings[0])); return a > m.a ? { a, rings } : m; }, { a: 0, rings: /** @type {any} */ (null) });
          const line = sh.lines.reduce((m, l) => (l.length > m.length ? l : m), []);
          const at = best.rings ? pg.pole(best.rings, 1) : line.length ? [0, 1].map((k) => (line[Math.floor((line.length - 1) / 2)][k] + line[Math.ceil((line.length - 1) / 2)][k]) / 2) : sh.points.length ? [sh.points[0][0] + w / 2 + (Number((item.layer.style || {}).radius) || 6), sh.points[0][1]] : null;
          if (!at) continue; const box = [at[0] - w / 2, at[1] - 8, at[0] + w / 2, at[1] + 8];
          if (box[2] < 0 || box[3] < 0 || box[0] > size[0] || box[1] > size[1] || taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
          taken.push(box); const a = `x="${num(at[0])}" y="${num(at[1] + 4)}" text-anchor="middle"`;
          out.push(`<text ${a} fill="${tk.background}" stroke="${tk.background}" stroke-width="3" stroke-linejoin="round">${escAttr(s)}</text><text ${a} fill="${tk.text}">${escAttr(s)}</text>`);
        }
      }
      return out.length ? `<g font-family="${escAttr(tk.font)}" font-size="12" font-weight="600">${out.join('')}</g>` : '';
    }
    /** The layers as an SVG document (no tiles); `size.to` places [lon, lat] on it when it is not drawn in Web Mercator (viz/map-picture). */
    function drawSvg(prepared, def, size) {
      const tk = theme.tokens();
      const width = size.width || 800; const height = size.height || 480;
      const tr = size.to ? { to: size.to } : transform(prepared, def, width, height);
      const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`, `<rect width="${width}" height="${height}" fill="${size.to ? '#ffffff' : tk.background}"/>`];
      // A comprehensive plan's hatches as patterns, one per kind and colour (viz/op-symbols draws the same lines on a canvas).
      const op = D.has('viz/op-symbols') ? D.require('viz/op-symbols') : null;
      const patterns = new Map();
      const patternOf = (kind, color) => { const k = kind + color; if (!patterns.has(k)) patterns.set(k, { id: 'dmh' + patterns.size, kind, color }); return patterns.get(k).id; };
      for (const item of prepared.layers) {
        for (const f of item.features) {
          const s = item.styleOf(f.properties || {}, f.geometry);
          const sh = shapes(f.geometry, tr);
          // styling() gives colours and numbers only; the attributes are escaped as well, so that nothing else can enter.
          const fill = escAttr(s.fillColor); const stroke = escAttr(s.color);
          const a = { fo: Number(s.fillOpacity), o: Number(s.opacity), w: Number(s.weight), r: Number(s.radius) };
          const dash = s.dashArray ? ` stroke-dasharray="${escAttr(String(s.dashArray).replace(/[^0-9. ]/g, ''))}"` : '';
          const hatch = s.hatch && op ? patternOf(s.hatch, s.hatchColor || s.color) : '';
          for (const poly of sh.rings) {
            const d = poly.map((ring) => 'M' + ring.map((p) => num(p[0]) + ' ' + num(p[1])).join('L') + 'Z').join('');
            parts.push(`<path d="${d}" fill="${a.fo > 0 ? fill : 'none'}" fill-opacity="${a.fo}" stroke="${hatch ? 'none' : stroke}" stroke-opacity="${a.o}" stroke-width="${a.w}"${dash} fill-rule="evenodd"/>`);
            if (hatch) parts.push(`<path d="${d}" fill="url(#${hatch})" stroke="${stroke}" stroke-opacity="${a.o}" stroke-width="${a.w}"${dash} fill-rule="evenodd"/>`);
          }
          for (const line of sh.lines) parts.push(`<path d="M${line.map((p) => num(p[0]) + ' ' + num(p[1])).join('L')}" fill="none" stroke="${stroke}" stroke-opacity="${a.o}" stroke-width="${a.w}"${dash}/>`);
          for (const p of sh.points) {
            if (s.opSym && op) parts.push(op.svgShape(s.shape, p[0], p[1], a.r, `fill="${fill}" stroke="${escAttr(op.darken(s.color, 0.4))}" stroke-width="1"`));
            else parts.push(`<circle cx="${num(p[0])}" cy="${num(p[1])}" r="${a.r}" fill="${fill}" fill-opacity="${Math.max(0.6, a.fo)}" stroke="${stroke}" stroke-width="${a.w}"/>`);
          }
          if (s.text) parts.push(measures.svgText(s.text, valueAt(f.geometry, tr)));
        }
      }
      if (patterns.size) parts.splice(1, 0, `<defs>${Array.from(patterns.values()).map((x) => op.svgPattern(x.id, x.kind, x.color)).join('')}</defs>`);
      parts.push(codesSvg(prepared, tr), size.thumbnail ? '' : labelsSvg(prepared, tr, tk, [width, height]), legendSvg(prepared, def, width, tk), headingSvg(size.heading, tk), size.thumbnail ? '' : creditSvg(prepared, width, height, tk), '</svg>');
      return parts.join('\n');
    }
    /** The layers drawn on a canvas as PNG (no tiles). */
    async function drawPng(prepared, def, size) {
      const tk = theme.tokens();
      const width = size.width || 800; const height = size.height || 480; const scale = size.scale || 2;
      const canvas = document.createElement('canvas'); canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d'); ctx.scale(scale, scale);
      ctx.fillStyle = tk.background; ctx.fillRect(0, 0, width, height);
      const tr = transform(prepared, def, width, height);
      const alpha = (color, a) => { const h6 = hex(color); return h6 ? h6 + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0') : color; };
      for (const item of prepared.layers) {
        for (const f of item.features) {
          const s = item.styleOf(f.properties || {}, f.geometry);
          const sh = shapes(f.geometry, tr);
          const op = s.opSym && D.has('viz/op-symbols') ? D.require('viz/op-symbols') : null;
          ctx.lineWidth = s.weight; ctx.strokeStyle = alpha(s.color, s.opacity);
          ctx.setLineDash(s.dashArray ? String(s.dashArray).split(/\s+/).map(Number).filter((x) => x >= 0) : []);
          for (const poly of sh.rings) {
            ctx.beginPath();
            for (const ring of poly) { ring.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }
            if (s.fillOpacity > 0) { ctx.fillStyle = alpha(s.fillColor, s.fillOpacity); ctx.fill('evenodd'); }
            // A comprehensive plan's hatch from the plan view's own tile, scaled with the canvas.
            const pat = op && s.hatch ? op.pattern(ctx, s.hatch, s.hatchColor || s.color, 1) : null;
            if (pat) { ctx.fillStyle = pat; ctx.fill('evenodd'); }
            ctx.stroke();
          }
          for (const line of sh.lines) { ctx.beginPath(); line.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); }
          ctx.setLineDash([]);
          for (const p of sh.points) {
            if (op) { op.shapePath(ctx, s.shape, p[0], p[1], s.radius); ctx.fillStyle = s.fillColor; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = op.darken(s.color, 0.4); ctx.stroke(); continue; }
            ctx.beginPath(); ctx.arc(p[0], p[1], s.radius, 0, Math.PI * 2); ctx.fillStyle = alpha(s.fillColor, Math.max(0.6, s.fillOpacity)); ctx.fill(); ctx.stroke();
          }
          if (s.text) measures.canvasText(ctx, s.text, valueAt(f.geometry, tr));
        }
      }
      const over = codesSvg(prepared, tr) + (size.thumbnail ? '' : labelsSvg(prepared, tr, tk, [width, height])) + legendSvg(prepared, def, width, tk) + headingSvg(size.heading, tk) + (size.thumbnail ? '' : creditSvg(prepared, width, height, tk));
      if (over) await drawSvgOn(ctx, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${over}</svg>`, width, height);
      return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG failed'))), 'image/png'));
    }
    function drawSvgOn(ctx, svgText, width, height) {
      return new Promise((resolve) => {
        const img = new Image();
        const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
        img.onload = () => { try { ctx.drawImage(img, 0, 0, width, height); } catch (_e) { /* ignore */ } URL.revokeObjectURL(url); resolve(undefined); };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(undefined); };
        img.src = url;
      });
    }
    /**
     * Export without showing the map: svg, png or pdf of the layers (background tiles are not included).
     * @param {any} chart @param {'svg'|'png'|'pdf'} format @param {{width?: number, height?: number, scale?: number, extraFilters?: any[], title?: string, titleSuffix?: string}} [options] titleSuffix: the group's value, as a heading
     */
    async function toBlob(chart, format, options = {}) {
      if (isPlan(chart.map)) return (await planChart()).toBlob(chart, format, options);
      const prepared = await prepare(chart, options);
      const width = Number(options.width) || 800; const height = Number(options.height) || Math.round(width * 0.6);
      const heading = String(options.titleSuffix || '').replace(/^\s*–\s*/, '');
      // A thumbnail has no room for the legend.
      const def = options.thumbnail ? Object.assign({}, chart.map, { legend: false }) : chart.map || {};
      if (format === 'png') return drawPng(prepared, def, { width, height, heading, scale: options.scale || 2, thumbnail: options.thumbnail });
      const svg = drawSvg(prepared, def, { width, height, heading, thumbnail: options.thumbnail });
      if (format === 'svg') return vizExport.svgBlob(await vizExport.svgWithFonts(svg));
      if (format === 'pdf') return vizExport.svgToPdf(svg, { title: options.title || chart.name });
      throw new Error(D.t('err.unknown.format', { format }));
    }

    /**
     * Whether a map is a detailed plan's map view (viz/plan-map, also one saved before it was marked: the uses and the outlines of
     * one plan), drawn in the plan view's symbols by viz/plan-chart (PLAN 26 g). A map with another dataset's layer added is drawn
     * here, as layers. @param {any} def a chart's `map`
     */
    function isPlan(def) {
      const own = ((def && def.layers) || []).filter((l) => l && !imagery(l));
      if (own.length !== 2 || own.some((l) => l.kind !== 'dataset' || l.datasetId !== own[0].datasetId)) return false;
      if (def.plan === 'detaljplan') return true;
      const f = own.map((l) => (l.filters || [])[0] || {});
      return f[0].field === 'objekttyp' && f[0].op === '=' && f[0].value === 'anvandning' && f[1].field === 'objekttyp' && f[1].op === '!=' && f[1].value === 'anvandning';
    }
    /** viz/plan-chart, loaded the first time (the group plan). */
    async function planChart() {
      if (!D.has('viz/plan-chart')) await D.loadGroup('plan');
      return D.require('viz/plan-chart');
    }

    /** Small PNG data URL for lists and the gallery (null when the map cannot be drawn). */
    async function thumbnail(chart) {
      try {
        const blob = await toBlob(chart, 'png', { width: 480, height: 270, scale: 1, thumbnail: true });
        return await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => resolve(null); r.readAsDataURL(blob); });
      } catch (_err) { return null; }
    }

    // ---- standalone HTML (Publicera) -----------------------------------------------------------------------
    /**
     * Markup for one map in standalone HTML (B-122): the map's data as JSON beside it (`<id>-spec`: the features with their
     * computed styles and labels, the background layers and the view) and a script that draws it with OpenLayers, which the page
     * includes once before it (source()). Tiles are referenced when the chart has a background map.
     */
    async function htmlFor(id, chart, options = {}) {
      if (isPlan(chart.map)) return (await planChart()).htmlFor(id, chart, options);
      const prepared = await prepare(chart, options);
      const def = chart.map || {};
      const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
      const data = prepared.layers.map((item) => ({
        type: 'FeatureCollection', credit: escAttr([cutOf(item, prepared.layers.length > 1), item.credit].filter(Boolean).join(' · ')),
        features: item.features.flatMap((f) => {
          const label = item.layer.label ? (f.properties || {})[item.layer.label] : null;
          const text = label === null || label === undefined ? '' : String(label);
          return publishedStyles(item.styleOf(f.properties || {}, f.geometry), !!def.basemap && def.basemap !== 'none', item.layer.codes).map((st, i, all) => ({ type: 'Feature', geometry: f.geometry, properties: { __style: st, __label: i === all.length - 1 ? text : '', __written: i === all.length - 1 ? writtenOf(item, f) : '' } }));
        }),
      }));
      const op = opSymbols();
      const hatches = data.some((fc) => fc.features.some((f) => f.properties.__style.hatch));
      // Background maps and imagery from services belong to the tier BIM och GIS (platform/tier), as on screen (tileLayer, overlayLayers).
      const services = tier.shows('map.basemap');
      // Vector tiles are drawn by the app's own map only: the page has neither their reader's styles nor a sign-in (PLAN 0 d).
      const own = services && def.basemap && def.basemap !== 'none' ? (orthophotos.isPreset(def.basemap) ? await publishedPreset(def.basemap) : tileSource(def)) : null;
      const src = own && !own.vector ? own : null;
      const overlays = services ? (def.layers || []).filter((l) => imagery(l) && l.visible !== false).map((l) => ({ src: overlaySource(l), opacity: l.style && l.style.opacity !== undefined ? l.style.opacity : 0.8 })).filter((o) => o.src && !o.src.vector) : [];
      const tiles = (src ? [{ url: src.url, opts: tileOptions(src) }] : []).concat(overlays.map((o) => ({ url: o.src.url, opts: tileOptions(o.src, { opacity: o.opacity }) })));
      const view = def.view && def.view.center && def.view.zoom ? { center: def.view.center, zoom: def.view.zoom } : { fallback: DEFAULT_VIEW };
      const legend = def.legend === false ? '' : publishedLegend(prepared, id);
      // A comprehensive plan's hatches: the plan view's own tile (viz/op-symbols drawTile) as its source. No data in the code.
      const tile = hatches && op ? op.drawTile.toString() : 'null';
      return `<div class="dm-map-wrap"><div id="${escAttr(id)}" class="dm-map" style="height:${heightOf(options.height || def.height)}px"></div>${legend}</div>`
        + `<script type="application/json" id="${escAttr(id)}-spec">${json({ data, tiles, view })}</script>`
        + D.require('platform/page-policy').script(`(${publishedMap.toString()})(${json(id)},${tile},${op ? op.TILE : 8});`, tiles.map((x) => String(x.url)));
    }
    /**
     * The published page's map (B-122): OpenLayers in Web Mercator with the background layers, the features in their styles and
     * their labels as tooltips, always as text. Standalone without outer references: the page carries its source and calls it with
     * the map's id; the data are the JSON beside the map (`<id>-spec`). `dt` is viz/op-symbols' drawTile for a comprehensive plan's
     * hatches (or null) and `tile` its tile's side. The map is kept on its element as `dmMap`.
     * @param {string} id @param {any} dt @param {number} tile
     */
    function publishedMap(id, dt, tile) {
      const O = /** @type {any} */ (window).ol;
      const el = /** @type {any} */ (document.getElementById(id));
      const specEl = document.getElementById(id + '-spec');
      if (!O || !el || !specEl) return;
      const spec = JSON.parse(specEl.textContent || '{}');
      const R = window.devicePixelRatio || 1; const pats = {}; const styles = {};
      const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
      const rgba = (c, a) => { const m = /^#([0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return String(c || 'transparent'); const n = parseInt(m[1], 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
      const pat = (k, c) => {
        const key = k + c;
        if (pats[key]) return pats[key];
        const s = Math.max(2, Math.round(tile * R)); const t = document.createElement('canvas'); t.width = s; t.height = s;
        dt(t.getContext('2d'), k, c, s, R);
        // Without memory for a canvas (Safari) the colour alone, thin: the map goes on drawing.
        let made = null; try { made = /** @type {any} */ (t.getContext('2d')).createPattern(t, 'repeat'); } catch (_e) { /* the colour */ }
        return (pats[key] = made || rgba(c, 0.35));
      };
      const styleOf = (s) => {
        const key = JSON.stringify(s);
        if (styles[key]) return styles[key];
        const stroke = s.stroke === false ? undefined : new O.style.Stroke({ color: rgba(s.color, num(s.opacity, 1)), width: num(s.weight, 3), lineDash: s.dashArray ? String(s.dashArray).split(/[\s,]+/).map(Number) : undefined });
        const fill = new O.style.Fill({ color: s.hatch && dt ? pat(s.hatch, s.hatchColor) : rgba(s.fillColor || s.color, num(s.fillOpacity, 0.2)) });
        const r = num(s.radius, 10); const shape = s.shape;
        // A plan's point shapes as the app's map draws them (viz/op-symbols olStyles).
        const image = shape && shape !== 'circle'
          ? new O.style.RegularShape({ points: shape === 'triangle' ? 3 : 4, radius: shape === 'square' ? r * 1.2 : shape === 'diamond' ? r * 1.1 : r, angle: shape === 'square' ? Math.PI / 4 : 0, fill, stroke })
          : new O.style.Circle({ radius: r, fill, stroke });
        const text = s.code ? new O.style.Text({ text: String(s.code), font: 'bold 12px Arial, Helvetica, sans-serif', fill: new O.style.Fill({ color: '#000000' }), stroke: new O.style.Stroke({ color: '#ffffff', width: 3 }) }) : undefined;
        return (styles[key] = new O.style.Style({ stroke, fill, image, text }));
      };
      const layers = (spec.tiles || []).map((t) => {
        const o = t.opts || {}; const attributions = o.attribution ? [String(o.attribution)] : undefined; const opacity = num(o.opacity, 1);
        if (o.layers) return new O.layer.Image({ opacity, source: new O.source.ImageWMS({ url: t.url, params: { LAYERS: o.layers, FORMAT: o.format || 'image/png', TRANSPARENT: !!o.transparent, VERSION: o.version || '1.3.0' }, attributions, ratio: 1 }) });
        return new O.layer.Tile({ opacity, source: new O.source.XYZ({ url: String(t.url).replace(/\{s\}/g, 'a').replace(/\{r\}/g, ''), attributions, maxZoom: o.maxNativeZoom || o.maxZoom || 19, minZoom: o.minNativeZoom || 0 }) });
      });
      const written = /** @type {any[]} */ ([]); const format = new O.format.GeoJSON(); const extent = O.extent.createEmpty();
      for (const fc of spec.data || []) {
        const source = new O.source.Vector({ features: format.readFeatures(fc, { featureProjection: 'EPSG:3857' }), attributions: fc.credit ? [String(fc.credit)] : undefined });
        if (source.getFeatures().length) O.extent.extend(extent, source.getExtent());
        layers.push(new O.layer.Vector({ source, style: (f) => styleOf(f.get('__style') || {}) }));
        if (source.getFeatures().some((f) => f.get('__written'))) written.push(new O.layer.Vector({ source, declutter: true, style: (f) => (f.get('__written') ? new O.style.Style({ text: new O.style.Text({ text: String(f.get('__written')), font: '600 12px Arial, Helvetica, sans-serif', overflow: true, offsetX: /Point/.test(f.getGeometry().getType()) ? 12 : 0, textAlign: /Point/.test(f.getGeometry().getType()) ? 'left' : 'center', fill: new O.style.Fill({ color: '#1a1a1a' }), stroke: new O.style.Stroke({ color: '#ffffff', width: 3 }) }) }) : undefined) }));
      }
      layers.push(...written);
      const map = new O.Map({ target: el, layers, controls: O.control.defaults.defaults({ rotate: false, attributionOptions: { collapsible: false } }), view: new O.View({ center: [0, 0], zoom: 2, maxZoom: 20 }) });
      const v = map.getView(); const at = spec.view || {};
      const place = (c, z) => { v.setCenter(O.proj.fromLonLat([c[1], c[0]])); v.setZoom(z); };
      if (at.center) place(at.center, at.zoom);
      else if (!O.extent.isEmpty(extent)) v.fit(extent, { size: map.getSize() || [el.clientWidth || 600, el.clientHeight || 400], padding: [16, 16, 16, 16], maxZoom: 14 });
      else place(at.fallback.center, at.fallback.zoom);
      // A label is the dataset's value: it is shown as text, never as markup.
      const tip = document.createElement('div');
      tip.className = 'dm-map-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
      el.appendChild(tip);
      map.on('pointermove', (e) => {
        if (e.dragging) return;
        const f = map.forEachFeatureAtPixel(e.pixel, (x) => (x.get('__label') ? x : null), { hitTolerance: 3 });
        if (!f) { tip.hidden = true; return; }
        tip.textContent = String(f.get('__label'));
        tip.style.left = e.pixel[0] + 12 + 'px'; tip.style.top = e.pixel[1] + 12 + 'px';
        tip.hidden = false;
      });
      el.addEventListener('mouseleave', () => { tip.hidden = true; });
      el.dmMap = map;
    }
    /**
     * A feature's styles in published HTML, as numbers, colours and names only (the page's script turns `hatch` into the plan view's
     * own pattern): one style, or for a comprehensive plan's hatched area two, the fill under (not clicked) and the hatch with the
     * edge over it, as viz/op-symbols draws it in the app. A fill is lighter over a background map, as in the app.
     * @param {any} s styleOf's answer @param {boolean} tiles a background map under the features @param {boolean} [codes] the land uses' designations written in them @returns {any[]}
     */
    function publishedStyles(s, tiles, codes) {
      const out = { color: s.color, fillColor: s.fillColor, weight: s.weight, opacity: s.opacity, fillOpacity: s.fillOpacity, radius: s.radius };
      if (!s.opSym) return [s.dashArray ? Object.assign(out, { dashArray: String(s.dashArray).replace(/[^0-9. ]/g, '') }) : out];
      const op = opSymbols();
      const color = (c) => (/^#[0-9a-f]{6}$/i.test(String(c)) ? c : '#000000');
      if (s.dashArray) out.dashArray = String(s.dashArray).replace(/[^0-9. ]/g, '');
      if (s.fillOpacity > 0 && tiles) out.fillOpacity = op ? op.fillOpacity(true) : 0.65;
      if (s.opSym.mark === 'point') return [Object.assign(out, { shape: String(s.shape || 'circle').replace(/[^a-z]/g, ''), color: color(op ? op.darken(s.color, 0.4) : s.color), weight: 1, fillOpacity: 1, dashArray: null })];
      if (codes && s.opSym.code) out.code = String(s.opSym.code).replace(/[^\p{L}]/gu, '');
      if (!s.hatch || s.opSym.mark !== 'polygon') return [out];
      const hatch = Object.assign({}, out, { hatch: String(s.hatch).replace(/[^a-z]/g, ''), hatchColor: color(s.hatchColor || s.color), fillOpacity: 1 });
      if (!(s.fillOpacity > 0)) return [hatch];
      return [Object.assign({}, out, { stroke: false, under: true, code: undefined }), hatch];
    }
    /** The legend in published HTML: entries with the exports' swatches (hatch, dash, shape) and a comprehensive plan's groups as headings. */
    function publishedLegend(prepared, mapId) {
      const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const op = opSymbols();
      const prefix = 'dmph' + String(mapId || '').replace(/[^\w-]/g, '') + '-';
      const out = []; let group = null; let n = 0;
      for (const e of legendEntries(prepared)) {
        if (n++ >= 32) break;
        if (e.group && e.group !== group) { group = e.group; out.push(`<h6>${esc(e.group)}</h6>`); } else if (!e.group && group) { group = null; out.push('<h6>&#160;</h6>'); }
        if (e.sym && op) {
          const defs = [];
          const body = opSwatchSvg(op, e.sym, 1, 1, defs, prefix + n + '-') + (e.code ? codeSvg(e.code, [12, 7]) : '');
          out.push(`<div><svg width="24" height="14" viewBox="0 0 24 14" aria-hidden="true">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body}</svg>${esc(e.label)}</div>`);
        } else out.push(`<div><span style="background:${escAttr(e.color)};opacity:${num(e.seen === undefined ? 1 : e.seen)}"></span>${esc(e.label)}</div>`);
      }
      return `<div class="dm-map-legend">${out.join('')}</div>`;
    }
    /**
     * The tile source of an orthophoto in published HTML (Web Mercator), or null for one that needs a key: a key is the
     * person's own and never leaves the app in a page that others read.
     */
    async function publishedPreset(id) {
      const preset = await orthophotos.get(id).catch(() => null);
      const s = preset && !preset.key ? orthophotos.sourceFor(preset, 3857) : null;
      if (!s) return null;
      return Object.assign({ url: s.url, attribution: orthophotos.attributionHtml(preset), maxZoom: preset.maxZoom || 19 }, s.service === 'wms' ? { wms: { layers: s.layers, format: s.format || 'image/png', transparent: false, version: '1.3.0' } } : {});
    }
    /** CSS for maps in standalone HTML: the map, its legend, its tooltip and OpenLayers' controls (the library has no stylesheet). */
    function htmlCss() {
      return '.dm-map{position:relative;width:100%;border-radius:6px;overflow:hidden}'
        + '.dm-map .ol-zoom{position:absolute;left:8px;top:8px;display:flex;flex-direction:column;gap:2px}.dm-map .ol-zoom button{width:28px;height:28px;font-size:18px;line-height:1;border:1px solid rgba(0,0,0,.3);border-radius:4px;background:#fff;color:#222;cursor:pointer;padding:0}'
        + '.dm-map .ol-attribution{position:absolute;right:0;bottom:0;max-width:calc(100% - 16px);background:rgba(255,255,255,.85);font-size:11px;padding:1px 6px;border-top-left-radius:4px}.dm-map .ol-attribution ul{list-style:none;margin:0;padding:0;display:inline}.dm-map .ol-attribution li{display:inline}.dm-map .ol-attribution li+li:before{content:" · "}.dm-map .ol-attribution button{display:none}'
        + '.dm-map-tip{position:absolute;z-index:900;pointer-events:none;background:#fff;color:#222;border:1px solid rgba(0,0,0,.2);border-radius:3px;padding:2px 6px;font-size:12px;white-space:nowrap}'
        + '.dm-map-wrap{position:relative}.dm-map-legend{position:absolute;right:12px;top:12px;z-index:800;background:rgba(255,255,255,.92);color:#1a1a1a;padding:6px 10px;border-radius:4px;font-size:12px;box-shadow:0 1px 4px rgba(0,0,0,.2)}.dm-map-legend div{display:flex;align-items:center;gap:6px;line-height:18px}.dm-map-legend span{display:inline-block;width:12px;height:12px;border-radius:2px;border:1px solid rgba(0,0,0,.2)}.dm-map-legend h6{margin:6px 0 2px;font-size:12px}.dm-map-legend svg{flex:none}';
    }

    /**
     * SVG of an in-memory table (rows as arrays, as api/runner returns them) with a geometry or coordinate column, for
     * previews before the table is saved; null when the table has no geometry. No tiles, no legend.
     * @param {{columns: string[], rows: any[][], types?: Record<string, string>}} table
     * @param {{width?: number, height?: number, limit?: number}} [size]
     */
    function tableSvg(table, size = {}) {
      if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows) || !table.rows.length) return null;
      const sample = table.rows[0];
      const columns = table.columns.map((name, i) => ({ name, type: (table.types && table.types[name]) || (typeof sample[i] === 'number' ? 'number' : 'text') }));
      const geometry = geometryColumn(columns);
      const coords = geometry ? null : coordinateColumns(columns);
      if (!geometry && !coords) return null;
      const gi = geometry ? table.columns.indexOf(geometry) : -1;
      const li = coords ? table.columns.indexOf(coords.lon) : -1; const ai = coords ? table.columns.indexOf(coords.lat) : -1;
      const features = [];
      for (const row of table.rows.slice(0, size.limit || 5000)) {
        let g = null;
        if (gi >= 0) g = geo.parseGeometry(row[gi]);
        else if (typeof row[li] === 'number' && typeof row[ai] === 'number') g = { type: 'Point', coordinates: [row[li], row[ai]] };
        if (g && g.type) features.push({ type: 'Feature', geometry: g, properties: {} });
      }
      if (!features.length) return null;
      if (geo.isProjected(features.map((f) => f.geometry))) for (const f of features) f.geometry = geo.toWgs84(f.geometry);
      const layer = { name: '', style: { color: theme.tokens().palette[0], weight: 1, fillOpacity: 0.4, opacity: 0.9, radius: 3 }, colorBy: { mode: 'none' } };
      const st = styling(layer, features);
      const prepared = { layers: [{ layer, features, styleOf: st.styleOf, legend: [], truncated: false, total: features.length }], rows: features.length, bounds: geo.bounds(features.map((f) => f.geometry)) };
      return drawSvg(prepared, { legend: false }, { width: size.width || 640, height: size.height || 300 });
    }

    /** True when a table should open as a map by default: a geometry column, or columns clearly named longitude and latitude. */
    function mapDefault(columns) {
      if (geometryColumn(columns)) return true;
      const nums = columns.filter(numeric);
      return nums.some((c) => /^(lon|long|lng|longitude|longitud|lon_wgs84|longitude_wgs84)$/i.test(c.name)) && nums.some((c) => /^(lat|latitude|latitud|lat_wgs84|latitude_wgs84)$/i.test(c.name));
    }

    return { legendOrder, legendHead, writtenOf, BASEMAPS, OSM, MAX_ROWS, isPlan, planChart, GRID_RESOLUTIONS, GRID_ORIGIN, basemapLayer: tileLayer, overlayLayers, source, geometryColumn, coordinateColumns, labelColumn, mappable, mapDefault, drawable, drawableByValues, layerFor, boundaryLayer, wmsLayer, wmsSource, wmsLayers, tilesLayer, tilesSource, rasterLayer, rasterAttribution, rasterImages, defaultMap, styling, overlayStyle, matches, swatchColor, featuresOf, prepare, opStyling, opSymbols, opSwatchSvg, codeSvg, publishedStyles, tileSource, toBlob, thumbnail, drawSvg, drawPng, heightOf, tableSvg, htmlFor, htmlCss, project };
  });
})();
