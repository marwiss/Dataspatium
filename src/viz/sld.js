// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * OGC Styled Layer Descriptor (SLD 1.0 and Symbology Encoding 1.1, as GeoServer, QGIS and ArcGIS write them) read into a map
 * layer's style (viz/leaflet): the first rule's symbolizer as the layer's colour, line, opacity and point size; rules that tell
 * the features apart by one property become colours by category (PropertyIsEqualTo) or by range (PropertyIsBetween, or a
 * lower and an upper bound); other rules (several properties, And, Or, Not, ElseFilter, a pattern) are kept as they stand and
 * tried per feature (colorBy mode 'rules', viz/leaflet matches); a TextSymbolizer's Label as the layer's label. Everything else in
 * the file (icons, dashes, scale limits, filters with functions or places) is left out and named in `left`. Colours are kept only
 * as #rrggbb, numbers only as numbers; nothing is fetched (an ExternalGraphic is not read).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sld', ['viz/leaflet'], ({ overlayStyle }) => {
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
      // No Fill in the file is no fill: a line, and an area or a mark that has only its edge.
      if ((line && !poly) || ((poly || mark) && !kid(poly || mark, 'Fill'))) st.fillOpacity = 0;
      const size = point ? num(text(deep(point, 'Size')[0])) : null;
      if (size !== null) st.radius = Math.max(1, Math.min(100, size / 2));
      return st;
    }
    /** The comparisons of a filter with a property and a value, by their short names. */
    const COMPARE = { PropertyIsEqualTo: 'eq', PropertyIsNotEqualTo: 'ne', PropertyIsLessThan: 'lt', PropertyIsLessThanOrEqualTo: 'le', PropertyIsGreaterThan: 'gt', PropertyIsGreaterThanOrEqualTo: 'ge' };
    /** The same comparison read from the other side (50 < width is width > 50). */
    const TURNED = { eq: 'eq', ne: 'ne', lt: 'gt', le: 'ge', gt: 'lt', ge: 'le' };
    const DEEPEST = 40;
    const property = (el) => text(kid(el, 'PropertyName') || kid(el, 'ValueReference'));
    /** A bound or an operand that is a plain value; null for a function or an expression. */
    const literal = (el) => { const l = kid(el, 'Literal'); return l && !l.children.length ? text(l) : null; };
    /** What a comparison holds the property against: {value}, or {other} for another column; null for a function or an expression. */
    const operand = (el) => { const value = literal(el); if (value !== null) return { value }; const other = property(el); return other ? { other } : null; };
    /** A pattern of PropertyIsLike with * for any text, ? for one character and \\ before a character that stands for itself. */
    function pattern(el, value) {
      const any = el.getAttribute('wildCard') || '*'; const one = el.getAttribute('singleChar') || '?'; const esc = el.getAttribute('escapeChar') || el.getAttribute('escape') || '\\';
      let out = '';
      const plain = (c) => (/[*?\\]/.test(c) ? '\\' + c : c);
      for (let i = 0; i < value.length;) {
        if (value.startsWith(esc, i) && i + esc.length < value.length) { i += esc.length; out += plain(value[i]); i++; } else if (value.startsWith(any, i)) { out += '*'; i += any.length; } else if (value.startsWith(one, i)) { out += '?'; i += one.length; } else { out += plain(value[i]); i++; }
      }
      return out;
    }
    /**
     * A filter's expression as plain data that a map's definition can keep: {op: 'and'|'or'|'not', of: [...]}, {op, column, value}
     * or {op, column, other} (another column);
     * null when any part of it is something the app cannot try (a function, a place, an object's id).
     * @param {Element} el @param {number} [depth] @returns {any}
     */
    function expression(el, depth = 0) {
      const name = el.localName;
      if (depth > DEEPEST) return null;
      if (name === 'And' || name === 'Or' || name === 'Not') {
        const of = Array.from(el.children).map((c) => expression(c, depth + 1));
        return !of.length || of.includes(null) || (name === 'Not' && of.length > 1) ? null : { op: name.toLowerCase(), of };
      }
      const column = property(el);
      if (!column) return null;
      if (COMPARE[name]) {
        if (el.children.length !== 2) return null;
        const names = kids(el, 'PropertyName').concat(kids(el, 'ValueReference')); const value = literal(el);
        const against = value !== null ? { value } : names.length === 2 && text(names[1]) ? { other: text(names[1]) } : null;
        if (!against) return null;
        const op = el.children[0].localName === 'Literal' ? TURNED[COMPARE[name]] : COMPARE[name];
        return Object.assign({ op, column }, against, el.getAttribute('matchCase') === 'false' ? { nocase: true } : {});
      }
      if (name === 'PropertyIsBetween') {
        const lower = operand(kid(el, 'LowerBoundary')); const upper = operand(kid(el, 'UpperBoundary'));
        if (!lower || !upper) return null;
        if (lower.other || upper.other) return { op: 'and', of: [Object.assign({ op: 'ge', column }, lower), Object.assign({ op: 'le', column }, upper)] };
        return { op: 'between', column, value: lower.value, upper: upper.value };
      }
      if (name === 'PropertyIsLike') { const value = literal(el); return value === null ? null : Object.assign({ op: 'like', column, value: pattern(el, value) }, el.getAttribute('matchCase') === 'false' ? { nocase: true } : {}); }
      return name === 'PropertyIsNull' || name === 'PropertyIsNil' ? { op: 'null', column } : null;
    }
    /** A rule's filter: null without one, {else: true} for ElseFilter, {when} for an expression, {unread: true} for one that cannot be tried. */
    function filterOf(rule) {
      if (kid(rule, 'ElseFilter')) return { else: true };
      const f = kid(rule, 'Filter');
      if (!f) return null;
      const when = f.children.length === 1 ? expression(f.children[0]) : null;
      return when ? { when } : { unread: true };
    }
    /**
     * What an expression says about one property alone: {column, equal} or {column, lower, upper, above, to}, else null (also
     * for text bounds). `above`: not the lower bound itself; `to`: the upper one too. @param {any} e @returns {any}
     */
    function simpleOf(e) {
      if (!e || e.nocase || e.other || (e.of && e.of.some((x) => x.other))) return null;
      if (e.op === 'eq') return { column: e.column, equal: e.value };
      const out = { column: e.column, lower: null, upper: null, above: false, to: false };
      const bound = (x) => {
        const n = num(x.value);
        if (n === null) return false;
        if (x.op === 'between') { if (num(x.upper) === null) return false; out.lower = n; out.upper = num(x.upper); return true; }
        if (x.op === 'ge' || x.op === 'gt') { if (out.lower !== null) return false; out.lower = n; out.above = x.op === 'gt'; return true; }
        if (x.op === 'lt' || x.op === 'le') { if (out.upper !== null) return false; out.upper = n; out.to = x.op === 'le'; return true; }
        return false;
      };
      if (e.op !== 'and') return bound(e) ? out : null;
      if (e.of.length !== 2 || e.of.some((x) => x.of || x.op === 'between' || x.column !== e.of[0].column)) return null;
      out.column = e.of[0].column;
      return e.of.every(bound) ? out : null;
    }
    /** The columns an expression asks about. @param {any} e @returns {string[]} */
    const columnsOf = (e) => (e.of ? e.of.flatMap(columnsOf) : [e.column].concat(e.other || []));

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
      const titleOf = (r) => text(kid(r, 'Title')) || text(kid(kid(r, 'Description'), 'Title')) || text(kid(r, 'Name')) || undefined;
      let first = styleOf(rules[0]);
      let colorBy = null;
      const color = (st) => st.fillColor || st.color || null;
      const simple = filters.map((f) => simpleOf(f && f.when));
      if (filters.some((f) => f && f.unread)) left.add('Rule');
      // The classes take their lower bound and not their upper, so rules the other way round (QGIS: > 10 and <= 20) are kept as rules.
      // Rules for everything alone (an area in one, its edge in the next) are one style.
      else if (filters.every((f) => !f)) { for (const r of rules.slice(1)) first = overlayStyle(first, styleOf(r)); } else if (rules.length > 1 && simple.every((f) => f && f.column === simple[0].column) && (simple.every((f) => f.equal !== undefined) || simple.every((f, i) => f.equal === undefined && !f.above && (!f.to || i === rules.length - 1)))) {
        const column = simple[0].column;
        if (simple[0].equal !== undefined) {
          const values = {}; const labels = {};
          rules.forEach((r, i) => { const c = color(styleOf(r)); if (c) values[simple[i].equal] = c; labels[simple[i].equal] = text(kid(r, 'Title')) || simple[i].equal; });
          colorBy = { column, mode: 'category', values, labels };
        } else {
          colorBy = { column, mode: 'graduated', ranges: rules.map((r, i) => ({ lower: simple[i].lower === null ? -Infinity : simple[i].lower, upper: simple[i].upper === null ? Infinity : simple[i].upper, color: color(styleOf(r)), label: text(kid(r, 'Title')) || undefined })) };
        }
      } else {
        // Each rule with its own filter and style; ElseFilter counts among the rules of its own FeatureTypeStyle.
        const sets = Array.from(new Set(rules.map((r) => r.parentNode)));
        colorBy = {
          column: null, mode: 'rules', columns: Array.from(new Set(filters.flatMap((f) => (f && f.when ? columnsOf(f.when) : [])))),
          rules: rules.map((r, i) => Object.assign({ set: sets.indexOf(r.parentNode), style: styleOf(r) }, filters[i], titleOf(r) ? { label: titleOf(r) } : {})),
        };
        first = {};
      }
      return { name, style: first, colorBy, label, left: Array.from(left) };
    }
    /**
     * A layer with the SLD's style applied (a copy; the layer's data, filters and name are kept). The label only when the column
     * is among `columns` (when given), so is the column a colour goes by. Rules that cannot be used leave the layer's own colours: the
     * first rule's on everything would say something the file does not (`unusable`).
     * @param {any} layer @param {ReturnType<typeof parse>} sld @param {string[]} [columns]
     */
    function apply(layer, sld, columns) {
      const has = (c) => !columns || columns.includes(c);
      const out = Object.assign({}, layer, unusable(sld, columns) ? {} : { style: Object.assign({}, layer.style || {}, sld.style) });
      if (unusable(sld, columns)) out.colorBy = layer.colorBy || { column: null, mode: 'none' };
      else if (sld.colorBy) out.colorBy = JSON.parse(JSON.stringify(sld.colorBy, (k, v) => (v === Infinity ? 1e308 : v === -Infinity ? -1e308 : v)));
      else out.colorBy = { column: null, mode: 'none' };
      if (sld.label && has(sld.label)) out.label = sld.label;
      return out;
    }
    /** Whether the file's rules cannot be used on the layer: a filter cannot be tried, or asks about a column the dataset lacks. @param {ReturnType<typeof parse>} sld @param {string[]} [columns] @returns {boolean} */
    function unusable(sld, columns) { return sld.left.includes('Rule') || !!(columns && asked(sld).some((c) => !columns.includes(c))); }
    /** The columns the style's colours go by. @param {ReturnType<typeof parse>} sld @returns {string[]} */
    function asked(sld) { return !sld.colorBy ? [] : sld.colorBy.mode === 'rules' ? sld.colorBy.columns : [sld.colorBy.column]; }
    /** What a style could not give the layer, in words: what the file held and was not read, and the columns the dataset lacks. @param {ReturnType<typeof parse>} sld @param {string[]} columns @returns {string[]} */
    function lacks(sld, columns) {
      const lost = Array.from(new Set(asked(sld).concat(sld.label || []).filter((c) => c && !columns.includes(c))));
      return sld.left.map((x) => D.t('map.sld.left.' + x)).concat(lost.map((name) => D.t('map.sld.left.column', { name })));
    }
    return { parse, apply, lacks, unusable };
  });
})();
