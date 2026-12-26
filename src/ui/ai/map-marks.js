// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an AI has just changed on a map or in a plan (P-2840): the places of the new and changed rows outlined over the drawing, and of
 * the removed ones where they were, in the colours of a comparison and each with a line of its own (whole, dotted, dashed), so that
 * the colour is not needed to tell them apart. The marks are data/ai-marks'; the map draws them when it is drawn and when they change.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/ai/map-marks', ['data/ai-marks', 'data/datasets', 'data/geo', 'viz/leaflet'], (marks, datasets, geo, leaflet) => {
    /** More marks than this say nothing that the number of them does not say better. */
    const MOST = 5000;
    const DASH = /** @type {Record<string, number[]|undefined>} */ ({ added: undefined, changed: [2, 6], removed: [12, 8] });
    /** A comparison's colour for a kind of change. @param {string} kind */
    const colorOf = (kind) => getComputedStyle(document.documentElement).getPropertyValue('--dm-change-' + kind).trim() || '#888888';
    const q = (name) => '"' + String(name).replace(/"/g, '""') + '"';

    /** The places of rows, in WGS 84, from their geometry or their longitude and latitude. @param {string} id @param {any[]} rowids @returns {Promise<any[]>} */
    async function placesOf(id, rowids) {
      const handle = await datasets.ensureOpen(id);
      const geometry = leaflet.geometryColumn(handle.columns); const coords = geometry ? null : leaflet.coordinateColumns(handle.columns);
      if (!geometry && !coords) return [];
      const r = await handle.engine.exec(`select ${geometry ? q(geometry) : `${q(coords.lon)}, ${q(coords.lat)}`} from data where rowid in (${rowids.map(Number).filter(Number.isFinite).join(',')})`);
      const features = [];
      for (const row of r[0] ? r[0].values : []) {
        const shape = geometry ? geo.parseGeometry(row[0]) : (typeof row[0] === 'number' && typeof row[1] === 'number' ? { type: 'Point', coordinates: [row[0], row[1]] } : null);
        // Projected coordinates in the dataset are drawn in WGS 84, as the layer is.
        const place = shape && geo.isProjected([shape]) ? geo.toWgs84(shape, geo.crsOfMeta(handle.meta) || undefined) : shape;
        if (place) features.push(place);
      }
      return features;
    }

    /** @param {{handle: () => any, dataset: () => any}} o the map drawn (viz/ol-map, viz/ol-plan) and its dataset */
    function create(o) {
      let seq = 0; let layers = /** @type {any[]} */ ([]); let on = /** @type {any} */ (null);
      function clear() { for (const l of layers) on.map.removeLayer(l); layers = []; if (on) on.el.removeAttribute('data-ai-marks'); }
      async function drawn() {
        const my = ++seq; const hd = o.handle(); const ds = o.dataset();
        if (on && on !== hd) { layers = []; on = null; } clear();
        const m = ds && hd ? marks.showing(ds.id) : null; if (!m || m.by !== 'rows') return;
        const of = (kind) => Object.keys(m.kinds).filter((id) => m.kinds[id] === kind).slice(0, MOST);
        const asked = (kind) => m.shapes.filter((x) => x.kind === kind).map((x) => x.geometry);
        const places = m.shapes ? { added: asked('added'), changed: asked('changed'), removed: asked('removed') } : { added: await placesOf(ds.id, of('added')), changed: await placesOf(ds.id, of('changed')), removed: m.removed.map((x) => x.place).filter(Boolean).slice(0, MOST) };
        if (my !== seq || o.handle() !== hd) return;
        on = hd; const { ol, map } = hd; const format = new ol.format.GeoJSON();
        for (const [kind, shapes] of Object.entries(places)) {
          if (!shapes.length) continue;
          const features = []; for (const g of shapes) { try { features.push(new ol.Feature({ geometry: format.readGeometry(g, { dataProjection: 'EPSG:4326', featureProjection: hd.proj }) })); } catch (_e) { /* a shape that cannot be read is not marked */ } }
          const stroke = new ol.style.Stroke({ color: colorOf(kind), width: 4, lineDash: DASH[kind] });
          const layer = new ol.layer.Vector({ className: 'dm-ol-ai dm-ol-ai-' + kind, zIndex: 9999, source: new ol.source.Vector({ features }), style: new ol.style.Style({ stroke, image: new ol.style.Circle({ radius: 9, stroke }) }) });
          map.addLayer(layer); layers.push(layer);
        }
        // What is asked for is brought into view, as the person cannot move the map while the question stands.
        if (m.proposed && layers.length) { const e = ol.extent.createEmpty(); for (const l of layers) ol.extent.extend(e, l.getSource().getExtent()); if (!ol.extent.isEmpty(e) && !ol.extent.containsExtent(map.getView().calculateExtent(map.getSize()), ol.extent.buffer(e, 24 * map.getView().getResolution()))) map.getView().fit(e, { padding: [48, 48, 48, 48], maxZoom: 19, duration: 0 }); }
        hd.el.setAttribute('data-ai-marks', Object.entries(places).map(([k, x]) => k + ':' + x.length).join(' '));
      }
      const draw = () => { drawn().catch((err) => D.log('ai', 'marks on the map', err)); };
      const un = marks.subscribe((id) => { const ds = o.dataset(); if (ds && ds.id === id && o.handle()) draw(); });
      return { mapDrawn: draw, destroy() { seq++; un(); } };
    }
    return { create, placesOf, colorOf };
  });
})();
