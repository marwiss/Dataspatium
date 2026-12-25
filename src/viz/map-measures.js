// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Measurements kept with a saved map (P-418): what *Mät* has drawn when a map view is saved for Visualisera stands in the map's
 * definition as `measures`, a list of {geometry: GeoJSON in WGS 84, text}. They are drawn over the map's own layers, dashed in the
 * accent colour with the value beside them, on the live map, in the exported picture, on a plan's own map and on a published page
 * (where the value is the shape's tooltip). A definition may come from a file, so only numbers and one short text are read from it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/map-measures', ['viz/theme', 'platform/text'], (theme, text) => {
    /** At most this many shapes, points in all and characters of a value are kept or read. */
    const MAX = 100; const MAX_POINTS = 20000; const MAX_TEXT = 60;
    const DEPTH = { Point: 0, LineString: 1, Polygon: 2 };
    /** The shapes of a list that are points, lines or polygons of finite degrees, each with its text cut. @param {any} list @returns {{geometry: any, text: string}[]} */
    function clean(list) {
      let left = MAX_POINTS;
      const point = (c) => (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90 && left-- > 0 ? [c[0], c[1]] : null);
      const read = (c, depth) => {
        if (!depth) return point(c);
        const out = Array.isArray(c) ? c.map((x) => read(x, depth - 1)) : [];
        return out.length && out.every(Boolean) ? out : null;
      };
      return (Array.isArray(list) ? list : []).slice(0, MAX).map((m) => {
        const type = m && m.geometry && Object.prototype.hasOwnProperty.call(DEPTH, m.geometry.type) ? m.geometry.type : '';
        const coordinates = type ? read(m.geometry.coordinates, DEPTH[/** @type {'Point'} */ (type)]) : null;
        return coordinates ? { geometry: { type, coordinates }, text: String(m.text || '').slice(0, MAX_TEXT) } : null;
      }).filter(Boolean);
    }
    /** Where a shape's value stands, in the shape's own coordinates: the middle of a line, the mean of an area's corners, the point. @param {any} g @returns {number[]} */
    function textAt(g) {
      if (g.type === 'Point') return g.coordinates;
      if (g.type === 'Polygon') { const r = g.coordinates[0].slice(0, -1); const n = r.length || 1; return r.length ? [r.reduce((s, p) => s + p[0], 0) / n, r.reduce((s, p) => s + p[1], 0) / n] : g.coordinates[0][0]; }
      const c = g.coordinates; const lengths = c.slice(1).map((p, i) => Math.hypot(p[0] - c[i][0], p[1] - c[i][1]));
      let half = lengths.reduce((s, l) => s + l, 0) / 2;
      for (let i = 0; i < lengths.length; i++) { if (half <= lengths[i] && lengths[i] > 0) { const k = half / lengths[i]; return [c[i][0] + k * (c[i + 1][0] - c[i][0]), c[i][1] + k * (c[i + 1][1] - c[i][1])]; } half -= lengths[i]; }
      return c[0];
    }
    /** The style of a measured shape in viz/leaflet's terms, with its value. */
    const styleOf = (value) => { const color = theme.tokens().accent; return { color, fillColor: color, weight: 2, opacity: 1, fillOpacity: 0, radius: 4, dashArray: '6 4', text: value || '' }; };
    /**
     * The measurements of a map's definition as a layer viz/leaflet's prepare gives beside the others, or null without any. It has no
     * legend and is left out of the rows counted. @param {any} def
     */
    function itemOf(def) {
      const list = clean(def && def.measures);
      if (!list.length) return null;
      return { layer: { id: 'measures', kind: 'measures', name: D.t('measure.title'), label: 'text', visible: true }, features: list.map((m) => ({ type: 'Feature', geometry: m.geometry, properties: { text: m.text } })),
        styleOf: (props) => styleOf(props.text), legend: [], truncated: false, total: 0, crsUnknown: '' };
    }
    /** The value as SVG text at a point of the picture, on the background's colour. @param {string} value @param {number[]} at */
    function svgText(value, at) {
      const tk = theme.tokens();
      return `<text x="${Math.round(at[0] * 10) / 10}" y="${Math.round((at[1] - 8) * 10) / 10}" text-anchor="middle" font-size="12" font-weight="600" font-family="${text.escapeHtml(tk.font)}" fill="${text.escapeHtml(tk.accent)}" stroke="${text.escapeHtml(tk.background)}" stroke-width="3" paint-order="stroke">${text.escapeHtml(value)}</text>`;
    }
    /** The value on a canvas, as svgText. @param {any} ctx @param {string} value @param {number[]} at */
    function canvasText(ctx, value, at) {
      const tk = theme.tokens();
      ctx.save();
      ctx.font = `600 12px ${tk.font}`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = tk.background; ctx.fillStyle = tk.accent;
      ctx.strokeText(value, at[0], at[1] - 8); ctx.fillText(value, at[0], at[1] - 8);
      ctx.restore();
    }
    /** An OpenLayers style of the value alone, at its place. @param {any} ol @param {any} feature @param {string} value */
    function olText(ol, feature, value) {
      const tk = theme.tokens(); const g = feature.getGeometry();
      return new ol.style.Style({ geometry: new ol.geom.Point(textAt({ type: g.getType(), coordinates: g.getCoordinates() })),
        text: new ol.style.Text({ text: value, offsetY: -12, font: `600 12px ${tk.font}`, fill: new ol.style.Fill({ color: tk.accent }), stroke: new ol.style.Stroke({ color: tk.background, width: 3 }) }) });
    }
    /** The measurements laid over a live map that is not viz/ol-map's (a plan's own, viz/plan-chart). @param {any} hd its handle @param {any} def @returns {number} how many */
    function overlay(hd, def) {
      const list = clean(def && def.measures);
      if (!list.length) return 0;
      const ol = hd.ol; const color = theme.tokens().accent; const format = new ol.format.GeoJSON();
      const features = list.map((m) => new ol.Feature({ geometry: format.readGeometry(m.geometry, { dataProjection: 'EPSG:4326', featureProjection: hd.map.getView().getProjection() }), text: m.text }));
      const stroke = new ol.style.Stroke({ color, width: 2, lineDash: [6, 4] });
      const own = new ol.style.Style({ stroke, image: new ol.style.Circle({ radius: 4, fill: new ol.style.Fill({ color }) }) });
      hd.map.addLayer(new ol.layer.Vector({ className: 'dm-ol-measures', source: new ol.source.Vector({ features }), zIndex: hd.nextZ(), style: (f) => (f.get('text') ? [own, olText(ol, f, f.get('text'))] : own) }));
      return features.length;
    }
    /**
     * The measurements as SVG in a plan's picture in millimetres (viz/plan-sheet picture).
     * @param {any} def @param {(ll: number[]) => number[]} toMm degrees to the picture @returns {string}
     */
    function paper(def, toMm) {
      const color = text.escapeHtml(theme.tokens().accent);
      const at = (c) => toMm(c).map((v) => Math.round(v * 100) / 100);
      return clean(def && def.measures).map((m) => {
        const g = m.geometry; const p = at(textAt(g));
        const line = (c) => c.map(at).map((q) => q.join(' ')).join('L');
        const d = g.type === 'LineString' ? 'M' + line(g.coordinates) : g.type === 'Polygon' ? g.coordinates.map((r) => 'M' + line(r) + 'Z').join('') : '';
        return (d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="0.5" stroke-dasharray="1.5 1"/>` : `<circle cx="${p[0]}" cy="${p[1]}" r="1" fill="${color}"/>`)
          + (m.text ? `<text x="${p[0]}" y="${Math.round((p[1] - 1.5) * 100) / 100}" text-anchor="middle" font-size="3" fill="${color}" stroke="#ffffff" stroke-width="0.8" paint-order="stroke">${text.escapeHtml(m.text)}</text>` : '');
      }).join('');
    }
    return { MAX, clean, paper, textAt, itemOf, svgText, canvasText, olText, overlay };
  });
})();
