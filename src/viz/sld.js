// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * OGC Styled Layer Descriptor (SLD 1.0 and Symbology Encoding 1.1, as GeoServer, QGIS and ArcGIS write them) read into a map
 * layer's style (viz/leaflet): the first rule's symbolizer as the layer's colour, line, opacity and point size; rules that tell
 * the features apart by one property become colours by category (PropertyIsEqualTo) or by range (PropertyIsBetween, or a
 * lower and an upper bound); a TextSymbolizer's Label as the layer's label. Everything else in the file (icons, dashes, scale
 * limits, other filters) is left out and named in `left`. Colours are kept only as #rrggbb, numbers only as numbers; nothing
 * is fetched (an ExternalGraphic is not read).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sld', [], () => {
    const kids = (el, name) => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
    const kid = (el, name) => kids(el, name)[0] || null;
    const deep = (el, name) => (el ? Array.from(el.getElementsByTagNameNS('*', name)) : []);
    const text = (el) => (el ? String(el.textContent || '').trim() : '');
    const HEX = /^#[0-9a-f]{6}$/i;
    const num = (v) => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) ? n : null; };

    /** The CssParameter / SvgParameter values of a Fill or Stroke: {name: value}. */
    function params(el) {
      const out = {};
      for (const p of kids(el, 'CssParameter').concat(kids(el, 'SvgParameter'))) out[String(p.getAttribute('name') || '')] = text(p);
      return out;
    }
    /** A symbolizer's style: colour, fill colour, line width, opacities and point radius, each only when the file gives it. */
    function styleOf(rule) {
      const st = {};
      const poly = deep(rule, 'PolygonSymbolizer')[0]; const line = deep(rule, 'LineSymbolizer')[0]; const point = deep(rule, 'PointSymbolizer')[0];
      const sym = poly || line || point;
      if (!sym) return null;
      const mark = point ? deep(point, 'Mark')[0] : null;
      const fill = params(kid(poly || mark, 'Fill'));
      const stroke = params(kid(poly || line || mark, 'Stroke'));
      if (HEX.test(fill.fill || '')) st.fillColor = fill.fill.toLowerCase();
      if (num(fill['fill-opacity']) !== null) st.fillOpacity = Math.max(0, Math.min(1, num(fill['fill-opacity'])));
      if (HEX.test(stroke.stroke || '')) st.color = stroke.stroke.toLowerCase();
      else if (st.fillColor) st.color = st.fillColor;
      if (num(stroke['stroke-width']) !== null) st.weight = Math.max(0, Math.min(50, num(stroke['stroke-width'])));
      if (num(stroke['stroke-opacity']) !== null) st.opacity = Math.max(0, Math.min(1, num(stroke['stroke-opacity'])));
      if (line && !poly) st.fillOpacity = 0;
      const size = point ? num(text(deep(point, 'Size')[0])) : null;
      if (size !== null) st.radius = Math.max(1, Math.min(100, size / 2));
      return st;
    }
    /** What a rule's filter says about one property: {column, equal} or {column, lower, upper}, else null. */
    function filterOf(rule) {
      const f = kid(rule, 'Filter');
      if (!f) return null;
      const eq = deep(f, 'PropertyIsEqualTo')[0];
      if (eq) return { column: text(deep(eq, 'PropertyName')[0] || deep(eq, 'ValueReference')[0]), equal: text(deep(eq, 'Literal')[0]) };
      const between = deep(f, 'PropertyIsBetween')[0];
      if (between) return { column: text(deep(between, 'PropertyName')[0] || deep(between, 'ValueReference')[0]), lower: num(text(deep(deep(between, 'LowerBoundary')[0], 'Literal')[0])), upper: num(text(deep(deep(between, 'UpperBoundary')[0], 'Literal')[0])) };
      const lo = deep(f, 'PropertyIsGreaterThanOrEqualTo')[0] || deep(f, 'PropertyIsGreaterThan')[0];
      const hi = deep(f, 'PropertyIsLessThan')[0] || deep(f, 'PropertyIsLessThanOrEqualTo')[0];
      if (lo || hi) {
        const col = text(deep(lo || hi, 'PropertyName')[0] || deep(lo || hi, 'ValueReference')[0]);
        return { column: col, lower: lo ? num(text(deep(lo, 'Literal')[0])) : null, upper: hi ? num(text(deep(hi, 'Literal')[0])) : null };
      }
      return { column: '', other: true };
    }

    /**
     * An SLD's style for a map layer: {name, style, colorBy (null for one style), label, left (what was not read)}. Throws when
     * the text is no SLD. @param {string} source the file's text
     */
    function parse(source) {
      const doc = new DOMParser().parseFromString(String(source || ''), 'application/xml');
      const root = doc.documentElement;
      if (doc.getElementsByTagName('parsererror').length || !root || !/^(StyledLayerDescriptor|FeatureTypeStyle|UserStyle)$/.test(root.localName)) throw new Error(D.t('map.sld.err'));
      const style = deep(root, 'UserStyle')[0] || root;
      const rules = deep(style, 'Rule').filter((r) => styleOf(r));
      if (!rules.length) throw new Error(D.t('map.sld.err.empty'));
      const left = new Set();
      if (deep(root, 'ExternalGraphic').length) left.add('ExternalGraphic');
      if (deep(root, 'MinScaleDenominator').length || deep(root, 'MaxScaleDenominator').length) left.add('ScaleDenominator');
      if (deep(root, 'CssParameter').concat(deep(root, 'SvgParameter')).some((p) => p.getAttribute('name') === 'stroke-dasharray')) left.add('stroke-dasharray');
      const label = text(deep(deep(root, 'TextSymbolizer')[0], 'PropertyName')[0] || deep(deep(root, 'TextSymbolizer')[0], 'ValueReference')[0]) || null;
      const name = text(kid(style, 'Title')) || text(kid(style, 'Name')) || text(deep(root, 'Name')[0]) || '';
      const filters = rules.map(filterOf);
      const first = styleOf(rules[0]);
      let colorBy = null;
      const columns = new Set(filters.filter(Boolean).map((f) => f.column));
      const color = (st) => st.fillColor || st.color || null;
      if (rules.length > 1 && filters.every((f) => f && !f.other) && columns.size === 1) {
        const column = Array.from(columns)[0];
        if (filters.every((f) => f.equal !== undefined)) {
          const values = {}; const labels = {};
          rules.forEach((r, i) => { const c = color(styleOf(r)); if (c) values[filters[i].equal] = c; labels[filters[i].equal] = text(kid(r, 'Title')) || filters[i].equal; });
          colorBy = { column, mode: 'category', values, labels };
        } else if (filters.every((f) => f.equal === undefined)) {
          colorBy = { column, mode: 'graduated', ranges: rules.map((r, i) => ({ lower: filters[i].lower === null ? -Infinity : filters[i].lower, upper: filters[i].upper === null ? Infinity : filters[i].upper, color: color(styleOf(r)), label: text(kid(r, 'Title')) || undefined })) };
        }
      }
      if (!colorBy && rules.length > 1) left.add('Rule');
      return { name, style: first, colorBy, label, left: Array.from(left) };
    }
    /**
     * A layer with the SLD's style applied (a copy; the layer's data, filters and name are kept). The label only when the column
     * is among `columns` (when given), so is the column a colour goes by.
     * @param {any} layer @param {ReturnType<typeof parse>} sld @param {string[]} [columns]
     */
    function apply(layer, sld, columns) {
      const has = (c) => !columns || columns.includes(c);
      const out = Object.assign({}, layer, { style: Object.assign({}, layer.style || {}, sld.style) });
      if (sld.colorBy && has(sld.colorBy.column)) out.colorBy = JSON.parse(JSON.stringify(sld.colorBy, (k, v) => (v === Infinity ? 1e308 : v === -Infinity ? -1e308 : v)));
      else out.colorBy = { column: null, mode: 'none' };
      if (sld.label && has(sld.label)) out.label = sld.label;
      return out;
    }
    return { parse, apply };
  });
})();
