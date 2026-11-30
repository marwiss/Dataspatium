// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Layer styles for QGIS (QML) written from the app's own symbol definitions (F168 a), so that a plan opened in QGIS through the
 * bridge (data/geo-edit, *Öppna i QGIS*) looks as in the app and the two cannot drift: a detailed plan from viz/plan-symbols' SPEC
 * and data/plan-catalog's colours, a comprehensive plan from viz/op-symbols' symbols. One style per layer of the GeoPackage the
 * bridge opens, named as the layer.
 *
 * - Detailed plan (Rita Detaljplan's model, io/exporters/detaljplan.toGeoPackage): `detaljplan` with the plan boundary (its dash
 *   and the dots along it); `anvandning_yta` filled by `farg` (Boverket's colour names → the app's shades) with the use boundary's
 *   dash and the designation in bold 15 px; `egenskap_yta` with prickmark, korsmark or ringmark by `beteckning`, the property
 *   boundary's dash and the designation in 12 px; `egenskap_linje` with utfart and stängsel as circles along the line;
 *   `egenskap_punkt` with nollplan's cross. The boundary types that come from how areas meet (sekundär egenskapsgräns, the two
 *   property boundaries together, a lower boundary hidden under a higher one) cannot be told per layer and are left to the
 *   app; a designation's index is written on the line, not below it.
 * - Comprehensive plan (the ÖP model's tables, io/exporters/plan-delivery.planMap): per content table the symbols of its rows
 *   (fill, the hatch as QGIS line or point pattern fills with the tile's angle, spacing and width, the dashed edge, the point's
 *   shape), keyed on `innehallstyp_varde` and `anvandningsstatus` when a table has several; a table of another model gets the
 *   symbol most of its rows have.
 *
 * Units are screen pixels (QGIS "Pixel") everywhere, as the app draws: the map looks the same at every scale on the screen. All
 * text in the XML is escaped, and expressions quote values with doubled apostrophes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-qml', ['viz/plan-symbols', 'viz/op-symbols', 'data/plan-catalog', 'data/plan-geometry', 'data/plan', 'viz/theme'], (symbols, opSymbols, catalog, pg, plan, theme) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** Text for XML attributes and content. */
    const xml = (v) => str(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    /** A value in a QGIS expression: in apostrophes, an apostrophe doubled. */
    const quoted = (v) => "'" + str(v).replace(/'/g, "''") + "'";
    /** '#rrggbb' (or rgba()) as QGIS writes a colour: 'r,g,b,a'. */
    function rgba(color, alpha = 1) {
      const c = str(color).trim();
      const m = /^#([0-9a-f]{6})$/i.exec(c);
      if (m) { const n = parseInt(m[1], 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round(alpha * 255)}`; }
      const r = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c);
      if (r) return `${r[1]},${r[2]},${r[3]},${Math.round((r[4] === undefined ? 1 : Number(r[4])) * alpha * 255)}`;
      return '0,0,0,255';
    }
    const num = (v) => String(Math.round(Number(v) * 1000) / 1000);
    const dash = (list) => (list || []).map(num).join(';');
    /** A symbol layer's properties, written both as QGIS 3.26+ reads them (<Option>) and as older 3.x do (<prop>). */
    function props(map) {
      const entries = Object.entries(map).filter(([, v]) => v !== undefined && v !== null);
      return `<Option type="Map">${entries.map(([k, v]) => `<Option name="${xml(k)}" type="QString" value="${xml(v)}"/>`).join('')}</Option>`
        + entries.map(([k, v]) => `<prop k="${xml(k)}" v="${xml(v)}"/>`).join('');
    }
    /** A symbol layer, with a sub-symbol where it has one. */
    const layer = (cls, map, sub) => `<layer class="${cls}" enabled="1" locked="0" pass="0">${props(map)}${sub || ''}</layer>`;
    /** A symbol of a type (fill, line, marker) from its layers. */
    const symbol = (type, name, layers) => `<symbol type="${type}" name="${xml(name)}" alpha="1" clip_to_extent="1" force_rhr="0">${layers.join('')}</symbol>`;
    const PX = 'Pixel';

    // ---- pieces ---------------------------------------------------------------------------------------------------------
    /** A plain line: colour, width, dash (pixels). */
    const simpleLine = (color, width, dashes) => layer('SimpleLine', {
      line_color: rgba(color), line_width: num(width), line_width_unit: PX, line_style: 'solid', capstyle: 'flat', joinstyle: 'miter',
      use_custom_dash: dashes && dashes.length ? '1' : '0', customdash: dashes && dashes.length ? dash(dashes) : '5;2', customdash_unit: PX,
    });
    /** A simple fill (no edge when `edge` is null). */
    const simpleFill = (fill, edge, width, alpha = 1) => layer('SimpleFill', {
      color: fill ? rgba(fill, alpha) : '0,0,0,0', style: fill ? 'solid' : 'no', outline_color: edge ? rgba(edge) : '0,0,0,0', outline_style: edge ? 'solid' : 'no',
      outline_width: num(width || 0), outline_width_unit: PX, joinstyle: 'miter',
    });
    /** A marker of a shape: QGIS's names for the app's circle, square, triangle, diamond and cross. */
    const SHAPE = { circle: 'circle', square: 'square', triangle: 'triangle', diamond: 'diamond', plus: 'cross', x: 'cross2' };
    const simpleMarker = (shape, size, fill, edge, edgeWidth) => layer('SimpleMarker', {
      name: SHAPE[shape] || 'circle', size: num(size), size_unit: PX, color: fill ? rgba(fill) : '0,0,0,0', outline_color: edge ? rgba(edge) : '0,0,0,0',
      outline_style: edge ? 'solid' : 'no', outline_width: num(edgeWidth || 0), outline_width_unit: PX, angle: '0', scale_method: 'diameter',
    });
    /** Markers along a line: every `interval` pixels from `offset` in. */
    const markerLine = (offset, interval, marker) => layer('MarkerLine', {
      placement: 'interval', interval: num(interval), interval_unit: PX, offset_along_line: num(offset), offset_along_line_unit: PX, rotate: '1',
    }, symbol('marker', '@0@1', [marker]));
    /** Parallel lines at an angle (degrees, counter-clockwise from east), `distance` pixels apart, the line's colour and width. */
    const linePattern = (angle, distance, color, width) => layer('LinePatternFill', {
      angle: num(angle), distance: num(distance), distance_unit: PX, line_width: num(width), line_width_unit: PX, color: rgba(color), offset: '0', offset_unit: PX,
    }, symbol('line', '@0@1', [simpleLine(color, width, null)]));
    /** Markers in a grid `distance` pixels apart. */
    const pointPattern = (distance, marker) => layer('PointPatternFill', {
      distance_x: num(distance), distance_y: num(distance), distance_x_unit: PX, distance_y_unit: PX, displacement_x: '0', displacement_y: '0', offset_x: '0', offset_y: '0',
    }, symbol('marker', '@0@1', [marker]));

    // ---- renderers and labels -------------------------------------------------------------------------------------------
    /** One symbol for every feature. */
    const single = (type, layers) => `<renderer-v2 type="singleSymbol" symbollevels="0" enableorderby="0" forceraster="0"><symbols>${symbol(type, '0', layers)}</symbols></renderer-v2>`;
    /**
     * Rules: [{label, filter (a QGIS expression, '' for the rest), layers}], each a symbol of `type`; an ELSE rule last for features
     * no rule took, drawn with `rest`. @param {string} type @param {any[]} rules @param {string[]|null} rest
     */
    function ruled(type, rules, rest) {
      const all = rules.concat(rest ? [{ label: '', filter: 'ELSE', layers: rest }] : []);
      const rule = (r, i) => `<rule key="{dm-${i}}" symbol="${i}" label="${xml(r.label)}"${r.filter ? ` filter="${xml(r.filter)}"` : ''}/>`;
      return `<renderer-v2 type="RuleRenderer" symbollevels="0" enableorderby="0" forceraster="0"><rules key="{dm-root}">${all.map(rule).join('')}</rules>`
        + `<symbols>${all.map((r, i) => symbol(type, String(i), r.layers)).join('')}</symbols></renderer-v2>`;
    }
    /**
     * Labels of a field in the app's type at a size, bold or not, black with a white halo of 1.5 px, as the designations are drawn
     * (viz/plan-symbols: the halo 3 px wide, half each side).
     */
    function labels(field, size, bold) {
      const font = str(theme.tokens().font || 'sans-serif').split(',')[0].replace(/["']/g, '').trim() || 'Sans';
      return `<labeling type="simple"><settings calloutType="simple">`
        + `<text-style fieldName="${xml(field)}" isExpression="0" fontFamily="${xml(font)}" fontSize="${num(size)}" fontSizeUnit="Pixel" fontWeight="${bold ? 75 : 50}" fontItalic="0" textColor="0,0,0,255" textOpacity="1" namedStyle="${bold ? 'Bold' : 'Regular'}">`
        + `<text-buffer bufferDraw="1" bufferSize="1.5" bufferSizeUnits="Pixel" bufferColor="255,255,255,230" bufferOpacity="1" bufferJoinStyle="128" bufferNoFill="1"/></text-style>`
        + `<placement placement="0" centroidInside="1" centroidWhole="0" fitInPolygonOnly="0" priority="5"/><rendering obstacle="1" drawLabels="1" displayAll="0" upsidedownLabels="0"/>`
        + `</settings></labeling>`;
    }
    /** The QML document of a style. */
    const document = (renderer, labeling) => `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'>\n<qgis version="3.34.0" styleCategories="Symbology|Labeling">${renderer}${labeling || ''}<blendMode>0</blendMode><layerOpacity>1</layerOpacity></qgis>\n`;

    // ---- a detailed plan --------------------------------------------------------------------------------------------------
    const INK = symbols.INK;
    const LINE = symbols.SPEC.line;
    /** A boundary line type of BFS 2020:6 as QGIS line layers: the dashed line and the dots along it (planområdesgräns). */
    function boundary(id) {
      const d = LINE[id];
      const out = [simpleLine(INK, d.width, d.dash)];
      if (d.dot) out.push(markerLine(d.dot.offset, d.dot.interval, simpleMarker('circle', d.dot.r * 2, INK, null, 0)));
      return out;
    }
    /** A pattern of a property area (prickmark, korsmark, ringmark) as a QGIS point pattern with the tile's size. */
    function propertyPattern(kind) {
      const d = symbols.SPEC.pattern[kind];
      if (kind === 'prick') return pointPattern(d.size, simpleMarker('circle', d.r * 2, INK, null, 0));
      if (kind === 'kors') return pointPattern(d.size, simpleMarker('plus', d.arm * 2, INK, INK, d.width));
      return pointPattern(d.size, simpleMarker('circle', d.r * 2, null, INK, d.width));
    }
    /** utfart (open circles) or stängsel (filled circles) along a line, on the line itself. */
    function circleLine(filled) {
      const c = symbols.SPEC.circles;
      return [simpleLine(INK, c.line, null), markerLine(c.offset, c.interval, simpleMarker('circle', c.r * 2, filled ? INK : symbols.PAPER, INK, c.width))];
    }

    /**
     * The styles of a detailed plan's GeoPackage: [{layer, qml}] for its five layers.
     * @param {any[]} rows the plan's rows @param {(row: any) => any} [entryOf] the catalogue's entry of a row (its symbol)
     * @returns {Array<{layer: string, qml: string}>}
     */
    function detailedPlan(rows, entryOf) {
      const entry = entryOf || (() => null);
      const out = [];
      out.push({ layer: 'detaljplan', qml: document(single('fill', [simpleFill(null, null, 0)].concat(boundary('plan')))) });
      // Uses by their colour name, each filled with the app's shade, the use boundary around.
      const colours = new Map();
      for (const r of rows) if (r.objekttyp === 'anvandning') { const name = str(r.farg).trim(); const c = plan.fillOf(r); if (!colours.has(name)) colours.set(name, c); }
      const useRules = Array.from(colours.entries()).filter(([name]) => name).map(([name, c]) => ({ label: name, filter: `"farg" = ${quoted(name)}`, layers: [simpleFill(c, null, 0)].concat(boundary('use')) }));
      out.push({ layer: 'anvandning_yta', qml: document(ruled('fill', useRules, [simpleFill(catalog.COLORS.ljusgrå || '#dadde1', null, 0)].concat(boundary('use'))), labels('beteckning', symbols.SIZE_BIG, true)) });
      // Property areas with the pattern the app draws them with: by the symbol the file names, or by their designation.
      const WORD = { prick: 'prickmark', kors: 'korsmark', ring: 'ringmark' };
      const byPattern = new Map();
      for (const r of rows) if (r.objekttyp === 'egenskap') { const pat = pg.patternOf(r, entry(r)); if (!pat) continue; if (!byPattern.has(pat)) byPattern.set(pat, new Set()); const k = str(r.beteckning).trim(); if (k) byPattern.get(pat).add(k); }
      const propRules = Array.from(byPattern.entries()).map(([pat, names]) => ({ label: WORD[pat], filter: [`"symbol" ILIKE ${quoted('%' + WORD[pat] + '%')}`].concat(Array.from(names).map((k) => `"beteckning" = ${quoted(k)}`)).join(' OR '), layers: [propertyPattern(pat)].concat(boundary('prop')) }));
      out.push({ layer: 'egenskap_yta', qml: document(ruled('fill', propRules, [simpleFill(null, null, 0)].concat(boundary('prop'))), labels('beteckning', symbols.SIZE_ROW, false)) });
      // Lines: utfart and stängsel by their designation, any other line as an egenskapsgräns.
      const lineSym = new Map();
      for (const r of rows) if (r.objekttyp === 'egenskap') { const k = str(r.beteckning).trim(); const sym = pg.lineSymbolOf(r, entry(r)); if (k && (sym === 'utfart' || sym === 'stangsel') && !lineSym.has(k)) lineSym.set(k, sym); }
      const lineRules = Array.from(lineSym.entries()).map(([k, sym]) => ({ label: k, filter: `"beteckning" = ${quoted(k)}`, layers: circleLine(sym === 'stangsel') }));
      out.push({ layer: 'egenskap_linje', qml: document(ruled('line', lineRules, boundary('prop'))) });
      // Points: the cross of nollplan.
      const n = symbols.SPEC.nollplan;
      out.push({ layer: 'egenskap_punkt', qml: document(single('marker', [simpleMarker('x', n.half * 2, INK, INK, n.width)]), labels('beteckning', symbols.SIZE_ROW, false)) });
      return out;
    }

    // ---- a comprehensive plan --------------------------------------------------------------------------------------------
    /** The angle of each hatch in QGIS (degrees counter-clockwise from east) and the distance between its lines in the 8 px tile. */
    const HATCH = { fwd: [45], back: [135], cross: [45, 135], horiz: [0], vert: [90] };
    /** A comprehensive plan's symbol (viz/op-symbols) as QGIS symbol layers. */
    function opLayers(sym) {
      const tile = opSymbols.TILE;
      if (sym.mark === 'point') {
        const r = opSymbols.POINT_R;
        const size = sym.shape === 'square' ? r * 1.7 : sym.shape === 'diamond' ? r * 2.2 : r * 2;
        return [simpleMarker(sym.shape, size, sym.fill || sym.stroke, opSymbols.darken(sym.stroke, 0.4), 1)];
      }
      if (sym.mark === 'line') return [simpleLine(sym.stroke, sym.width, sym.dash)];
      const out = [simpleFill(sym.fill, null, 0)];
      const color = sym.hatchColor || sym.stroke;
      if (sym.hatch === 'dots') out.push(pointPattern(tile, simpleMarker('circle', 2.4, color, null, 0)));
      else if (sym.hatch) for (const a of HATCH[sym.hatch] || []) out.push(linePattern(a, a % 90 ? tile / Math.SQRT2 : tile, color, 1.1));
      // The edge: the land use's thin neutral line, or the theme's coloured (dashed) one.
      out.push(layer('SimpleLine', { line_color: rgba(sym.stroke), line_width: num(sym.width), line_width_unit: PX, use_custom_dash: sym.dash ? '1' : '0', customdash: sym.dash ? dash(sym.dash) : '5;2', customdash_unit: PX, capstyle: 'flat', joinstyle: 'miter' }));
      return out;
    }
    const TYPE = { polygon: 'fill', line: 'line', point: 'marker' };
    /**
     * The styles of a comprehensive plan's GeoPackage: [{layer, qml}] per table its rows go to (`tableOf(row)`). A table of the ÖP
     * model with several symbols gets a rule per symbol on its `innehallstyp_varde` and `anvandningsstatus`; any other table the
     * symbol most of its rows have. @param {any[]} rows @param {(row: any) => string} tableOf @returns {Array<{layer: string, qml: string}>}
     */
    function comprehensivePlan(rows, tableOf) {
      const byTable = new Map();
      for (const r of rows) {
        if (!r || !r.geometri || str(r.tema) === 'underlag') continue;
        const t = str(tableOf(r));
        if (!t) continue;
        if (!byTable.has(t)) byTable.set(t, []);
        byTable.get(t).push(r);
      }
      const out = [];
      for (const [table, list] of byTable) {
        const mark = /_(line|linje)$/i.test(table) ? 'line' : /_(point|punkt)$/i.test(table) ? 'point' : 'polygon';
        const bySym = new Map();
        for (const r of list) {
          const sym = opSymbols.symbolOf(r, mark);
          if (!bySym.has(sym.key)) bySym.set(sym.key, { sym, pairs: new Set(), count: 0 });
          const e = bySym.get(sym.key); e.count++;
          e.pairs.add(JSON.stringify([str(r.innehallstyp), str(r.anvandningsstatus)]));
        }
        const entries = Array.from(bySym.values()).sort((a, b) => b.count - a.count);
        let renderer;
        if (entries.length === 1 || !plan.isContentTable(table)) renderer = single(TYPE[mark], opLayers(entries[0].sym));
        else {
          const value = (field, v) => (v ? `"${field}" = ${quoted(v)}` : `("${field}" IS NULL OR "${field}" = '')`);
          const rules = entries.map((e) => ({ label: e.sym.label, filter: Array.from(e.pairs).map((p) => { const [typ, status] = JSON.parse(p); return `(${value('innehallstyp_varde', typ)} AND ${value('anvandningsstatus', status)})`; }).join(' OR '), layers: opLayers(e.sym) }));
          renderer = ruled(TYPE[mark], rules, opLayers(entries[0].sym));
        }
        out.push({ layer: table, qml: document(renderer) });
      }
      return out;
    }

    return { detailedPlan, comprehensivePlan, rgba, xml, quoted, HATCH };
  });
})();
