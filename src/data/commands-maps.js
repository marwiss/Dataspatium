// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The command that changes a saved map as its panel under Visualisera does (P-2852, ui/viz/map-panel): the layers' colours by a column,
 * their labels, order and look, the legend, the background map, and the part shown by its corners or by a centre and a scale. It
 * answers with what is drawn, the legend with its colours, so that whoever asked can tell the map from the answer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-maps', ['data/datasets', 'viz/charts'], (datasets, charts) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const say = (/** @type {string} */ k, /** @type {any} */ p) => t('commands.map.' + k, p);
    /** Web Mercator's metres per pixel at the equator at zoom 0, and the metres of a CSS pixel (96 to the inch). */
    const WORLD = 2 * Math.PI * 6378137 / 256; const DOT = 0.0254 / 96; const WIDTH = 800; const LEGEND = 60;
    const cosine = (/** @type {number} */ lat) => Math.cos(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
    const zoomOf = (/** @type {number} */ scale, /** @type {number} */ lat) => Math.log2(WORLD * cosine(lat) / (scale * DOT));
    const scaleOf = (/** @type {number} */ zoom, /** @type {number} */ lat) => Math.round(WORLD * cosine(lat) / Math.pow(2, zoom) / DOT);
    const northing = (/** @type {number} */ lat) => 6378137 * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));

    /** @param {{define: (what: any) => any, item: (type: string, ref: any, what: string) => Promise<any>}} own */
    function add({ define, item }) {
      /** The layer meant: by its id, its place from the top (1) or its name. @param {any[]} layers bottom first @param {any} ref */
      function layerOf(layers, ref) {
        const s = String(ref).trim(); const byId = layers.find((l) => l.id === s); if (byId) return byId;
        const named = layers.filter((l) => [l.name, l.datasetName].includes(s)); if (named.length === 1) return named[0];
        const at = !named.length && /^\d+$/.test(s) ? layers[layers.length - Number(s)] : null; if (at) return at;
        throw new Error(say(named.length ? 'err.which' : 'err.layer', { name: s, list: layers.slice().reverse().map((l, i) => `${i + 1} ${l.name || ''}`).join(', ') }));
      }
      const numeric = (/** @type {any} */ c) => c.type === 'integer' || c.type === 'number';
      /** Sets what is asked for on a layer of a dataset. @param {any} l @param {any} a */
      async function change(l, a) {
        if (a.name) l.name = a.name; if (typeof a.visible === 'boolean') l.visible = a.visible;
        const st = l.style = Object.assign({}, l.style); if (a.opacity !== null && a.opacity !== undefined) st[l.kind === 'dataset' || l.kind === 'boundary' ? 'fillOpacity' : 'opacity'] = a.opacity;
        const own = ['color', 'weight', 'radius', 'color_by', 'mode', 'classes', 'values', 'label', 'designations'].filter((k) => a[k] !== null && a[k] !== undefined); if (!own.length) return;
        if (l.kind !== 'dataset' && (l.kind !== 'boundary' || own.some((k) => !['color', 'weight', 'radius'].includes(k)))) throw new Error(say('err.picture', { name: l.name }));
        if (a.color) { st.color = a.color; st.fillColor = a.color; } if (typeof a.weight === 'number') st.weight = a.weight; if (typeof a.radius === 'number') st.radius = a.radius;
        if (l.kind !== 'dataset') return;
        const cols = await datasets.columns(l.datasetId); const column = (/** @type {string} */ n) => { const c = cols.find((x) => x.name === n); if (!c) throw new Error(D.require('data/check-answer').noColumn(n, cols.map((/** @type {any} */ x) => x.name))); return c; };
        if (typeof a.label === 'string') { l.label = a.label ? column(a.label).name : null; l.written = !!l.label; }
        if (a.color_by === '') { l.colorBy = { column: null, mode: 'none' }; l.codes = false; return; }
        const was = l.colorBy || {}; const by = Object.assign({}, was); const c = a.color_by ? column(a.color_by) : cols.find((x) => x.name === was.column) || null;
        if (a.color_by && a.color_by !== was.column) { for (const k of ['rules', 'columns', 'values', 'labels', 'ranges']) delete by[k]; by.column = a.color_by; by.mode = c && numeric(c) ? 'graduated' : 'category'; }
        if (a.mode === 'plan_symbols') { if (!cols.some((x) => x.name === 'tema') || !cols.some((x) => x.name === 'innehallstyp')) throw new Error(say('err.symbols', { name: l.name })); by.mode = 'op'; by.column = by.column || 'tema'; } else if (a.mode) by.mode = a.mode;
        if (typeof a.designations === 'boolean') { if (by.mode !== 'op') throw new Error(say('err.symbols', { name: l.name })); l.codes = a.designations; }
        if (a.mode || a.color_by || a.classes || a.values) {
          if (by.mode !== 'op' && !c) throw new Error(say('err.nocolumn')); if (by.mode === 'graduated' && c && !numeric(c)) throw new Error(say('err.number', { name: c.name }));
          if (a.classes) { if (by.mode !== 'graduated') throw new Error(say('err.classes')); by.classes = a.classes; delete by.ranges; }
          if (a.values && by.mode === 'category') {
            by.values = {}; by.labels = {};
            for (const v of a.values) { if (v.value === null || v.value === undefined) throw new Error(say('err.values')); if (v.color) by.values[String(v.value)] = v.color; if (v.label) by.labels[String(v.value)] = v.label; }
          } else if (a.values && by.mode === 'graduated') {
            by.ranges = a.values.map((/** @type {any} */ v) => { if (typeof v.from !== 'number' || typeof v.to !== 'number' || v.from > v.to) throw new Error(say('err.values')); return Object.assign({ lower: v.from, upper: v.to }, v.color ? { color: v.color } : {}, v.label ? { label: v.label } : {}); }).sort((/** @type {any} */ x, /** @type {any} */ y) => x.lower - y.lower);
          } else if (a.values) throw new Error(say('err.values'));
        }
        l.colorBy = by;
      }
      /** A position in degrees, given in a system or in WGS 84. @param {number[]} p easting (longitude) and northing (latitude) @param {any} crs */
      function degrees(p, crs) {
        const geo = D.require('data/geo'); if (crs && geo.crsUnknown(crs)) throw new Error(say('err.crs', { crs }));
        const projected = Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90; if (projected && !crs) throw new Error(say('err.degrees'));
        const g = geo.toWgs84({ type: 'Point', coordinates: p }, crs || undefined); if (!g || !g.coordinates.every(Number.isFinite)) throw new Error(say('err.crs', { crs })); return g.coordinates;
      }
      /** The view asked for: { center: [lat, lon], zoom, size } as the live map keeps it. @param {any} chart @param {any} map @param {any} a */
      async function viewOf(chart, map, a) {
        const height = Number(map.height) || 480;
        if (a.bounds) {
          if (a.scale || a.center) throw new Error(say('err.view')); const [w, s] = degrees(a.bounds.slice(0, 2), a.crs); const [e, n] = degrees(a.bounds.slice(2), a.crs); if (!(e > w && n > s)) throw new Error(say('err.bounds'));
          const top = northing(n); const low = northing(s); const mpp = Math.max(6378137 * (e - w) * Math.PI / 180 / WIDTH, (top - low) / height); const lat = Math.atan(Math.sinh((top + low) / 2 / 6378137)) * 180 / Math.PI;
          return { center: [lat, (w + e) / 2], zoom: Math.min(22, Math.log2(WORLD / mpp)), size: [WIDTH, height] };
        }
        let at = a.center ? degrees(a.center, a.crs).slice(0, 2).reverse() : map.view && map.view.center;
        if (!at) { const b = (await D.require('viz/leaflet').prepare(Object.assign({}, chart, { map }))).bounds; if (!b) throw new Error(say('err.empty')); at = [(b.minY + b.maxY) / 2, (b.minX + b.maxX) / 2]; }
        if (!a.scale && !(map.view && map.view.zoom)) throw new Error(say('err.scale'));
        return { center: at, zoom: a.scale ? Math.max(0, Math.min(22, zoomOf(a.scale, at[0]))) : map.view.zoom };
      }

      define({
        name: 'change_map',
        async run(/** @type {any} */ a) {
          const chart = await item('charts', a.chart, 'chart'); if (chart.kind !== 'map') throw new Error(t('commands.err.map.chart', { name: chart.name }));
          const leaflet = D.require('viz/leaflet'); const next = structuredClone(chart); const map = next.map = next.map || leaflet.defaultMap([], null); map.layers = map.layers || [];
          if (leaflet.isPlan(chart.map) && (a.layers || a.order)) throw new Error(say('err.plan', { name: chart.name }));
          if (a.name) next.name = a.name; if (a.basemap) map.basemap = a.basemap; if (typeof a.legend === 'boolean') map.legend = a.legend; if (a.height) map.height = a.height;
          // Every layer is found by what it is called now, before any of them gets another name.
          const wanted = (a.layers || []).map((/** @type {any} */ x) => ({ layer: layerOf(map.layers, x.layer), x })); const order = (a.order || []).map((/** @type {any} */ x) => layerOf(map.layers, x)); const gone = new Set();
          for (const { layer, x } of wanted) { if (x.remove) gone.add(layer); else await change(layer, x); }
          if (order.length) map.layers = map.layers.filter((/** @type {any} */ l) => !order.includes(l)).concat(Array.from(new Set(order)).reverse());
          map.layers = map.layers.filter((/** @type {any} */ l) => !gone.has(l));
          if (a.view) map.view = a.view.all ? null : await viewOf(next, map, a.view);
          const drawn = leaflet.isPlan(map) ? { layers: [] } : await D.require('viz/theme').onPaper(() => leaflet.prepare(next)); const saved = await charts.save(next, chart); const view = map.view && map.view.center ? map.view : null;
          return { id: saved.id, name: saved.name, basemap: map.basemap || 'none', legend: map.legend !== false, height: Number(map.height) || 480,
            view: view ? { center: [view.center[1], view.center[0]].map((v) => Math.round(v * 1e6) / 1e6), scale: scaleOf(view.zoom, view.center[0]) } : null,
            layers: map.layers.slice().reverse().map((/** @type {any} */ l) => {
              const d = drawn.layers.find((/** @type {any} */ x) => x.layer === l); const by = l.colorBy || {}; const legend = d ? d.legend : [];
              return { id: l.id || null, name: l.name || '', dataset: l.datasetId || null, visible: l.visible !== false, color_by: by.column || null, mode: by.mode === 'op' ? 'plan_symbols' : by.mode && by.mode !== 'none' ? by.mode : null, label: l.label || null,
                drawn: d ? d.features.length : null, rows: d ? d.total : null, legend: legend.slice(0, LEGEND).map((/** @type {any} */ x) => ({ color: typeof x.color === 'string' ? x.color : null, label: String(x.label || '') })), legend_count: legend.length };
            }) };
        },
      });
    }
    return { add };
  });
})();
