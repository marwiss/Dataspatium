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
 *   `egenskap_punkt` with nollplan's cross. How areas meet decides the boundary (P-326): QGIS works it out from the other layers of
 *   the same file as it draws (geometry generators over `detaljplan`, `anvandning_yta`, `egenskap_yta` and `bestammelse`), so that a
 *   lower boundary is hidden under a higher one, sekundär egenskapsgräns and the two property boundaries together have their own
 *   lines, a shared edge is drawn once, and all of it follows what is drawn in QGIS. A layer missing from the project hides
 *   nothing. A designation's index stands below the line, and a height in its romb.
 * - Comprehensive plan (the ÖP model's tables, io/exporters/plan-delivery.planMap): per content table the symbols of its rows
 *   (fill, the hatch as QGIS line or point pattern fills with the tile's angle, spacing and width, the dashed edge, the point's
 *   shape), keyed on `innehallstyp_varde` and `anvandningsstatus` when a table has several; a table of another model gets the
 *   symbol most of its rows have. A row whose own colour (`farg`), which the model has no column for, or whose name gives it another
 *   symbol than its category has, gets it by its `objektidentitet` (P-326).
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
    const layer = (cls, map, sub, own) => `<layer class="${cls}" enabled="1" locked="0" pass="0">${props(map)}${own ? dataDefined(own) : ''}${sub || ''}</layer>`;
    /** Properties that an expression gives: {key: expression}. */
    const dataDefined = (own) => `<data_defined_properties><Option type="Map"><Option name="name" type="QString" value=""/><Option name="properties" type="Map">${Object.entries(own).map(([k, e]) => `<Option name="${xml(k)}" type="Map"><Option name="active" type="bool" value="true"/><Option name="expression" type="QString" value="${xml(e)}"/><Option name="type" type="int" value="3"/></Option>`).join('')}</Option><Option name="type" type="QString" value="collection"/></Option></data_defined_properties>`;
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
    const SHAPE = { circle: 'circle', square: 'square', triangle: 'triangle', diamond: 'diamond', plus: 'cross', x: 'cross2', tick: 'line' };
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
    /** The app's typeface, as QGIS names it. */
    const fontName = () => str(theme.tokens().font || 'sans-serif').split(',')[0].replace(/["']/g, '').trim() || 'Sans';
    /**
     * Labels of a field in the app's type at a size, bold or not, black with a white halo of 1.5 px, as the designations are drawn
     * (viz/plan-symbols: the halo 3 px wide, half each side); `field` is an expression, `at` one for the point they stand on.
     */
    function labels(field, size, bold, at) {
      const font = fontName();
      return `<labeling type="simple"><settings calloutType="simple">`
        + `<text-style fieldName="${xml(field)}" isExpression="1" fontFamily="${xml(font)}" fontSize="${num(size)}" fontSizeUnit="Pixel" fontWeight="${bold ? 75 : 50}" fontItalic="0" textColor="0,0,0,255" textOpacity="1" namedStyle="${bold ? 'Bold' : 'Regular'}">`
        + `<text-buffer bufferDraw="1" bufferSize="1.5" bufferSizeUnits="Pixel" bufferColor="255,255,255,230" bufferOpacity="1" bufferJoinStyle="128" bufferNoFill="1"/></text-style>`
        + (at ? `<placement placement="1" quadOffset="4" xOffset="0" yOffset="0" offsetUnits="Pixel" geometryGenerator="${xml(at)}" geometryGeneratorEnabled="1" geometryGeneratorType="PointGeometry" layerType="PolygonGeometry" priority="5"/>`
          : `<placement placement="0" centroidInside="1" centroidWhole="0" fitInPolygonOnly="0" priority="5"/>`)
        + `<rendering obstacle="1" drawLabels="1" displayAll="0" upsidedownLabels="0"/>`
        + `</settings></labeling>`;
    }
    /** The QML document of a style. */
    const document = (renderer, labeling) => `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'>\n<qgis version="3.34.0" styleCategories="Symbology|Labeling">${renderer}${labeling || ''}<blendMode>0</blendMode><layerOpacity>1</layerOpacity></qgis>\n`;

    // ---- a detailed plan --------------------------------------------------------------------------------------------------
    const INK = symbols.INK;
    const LINE = symbols.SPEC.line;
    /** A boundary line type of BFS 2020:6 as QGIS line layers: the dashed line, and the dots, plus signs or ticks along it. */
    function boundary(id) {
      const d = LINE[id];
      const out = [simpleLine(INK, d.width, d.dash)];
      if (d.dot) out.push(markerLine(d.dot.offset, d.dot.interval, simpleMarker('circle', d.dot.r * 2, INK, null, 0)));
      if (d.plus) out.push(markerLine(d.plus.offset, d.plus.interval, simpleMarker('plus', d.plus.len, INK, INK, d.width)));
      if (d.tick) out.push(markerLine(d.tick.offset, d.tick.interval, simpleMarker('tick', d.tick.len, INK, INK, d.width)));
      return out;
    }
    // ---- how areas meet: expressions over the file's other layers ---------------------------------------------------------
    /** Lines nearer than this many metres are the same line (the app nodes to a millimetre). */
    const NEAR = 0.01;
    /**
     * The boundaries of a layer's areas that meet the area drawn, together (itself left out in its own layer); NULL when the
     * project does not have the layer. They are found by place, so that a large plan draws quickly, and their geometry is asked of
     * the feature: while a layer is drawn, $geometry is the drawn feature's own also inside such a function. `filter` chooses among
     * them, each @element an array of its number, its id and its boundary (the function itself does not see the variables).
     * @param {string} name @param {string} [filter]
     */
    const linesOf = (name, filter) => {
      const found = `overlay_intersects(layer:=${quoted(name)}, expression:=array("fid", "objektidentitet", boundary(geometry(@feature))), cache:=true)`;
      return `try(collect_geometries(array_foreach(${filter ? `array_filter(${found}, ${filter})` : found}, array_get(@element, 2))), NULL)`;
    };
    /** The areas with a provision whose boundary is (or is not) a sekundär egenskapsgräns, as an array of their ids. @param {boolean} on */
    const areasWith = (on) => `try(aggregate(layer:='bestammelse', aggregate:='array_agg', expression:="yta", filter:="tabell" = 'egenskap_yta' AND to_string(coalesce("sekundarEgenskapsgrans", 0)) ${on ? 'IN' : 'NOT IN'} ('1', 'true')), NULL)`;
    /** An expression with those arrays and the area's own number at hand: @dm_sec, @dm_prim, @dm_fid. @param {string} expr */
    const withKinds = (expr) => `with_variable('dm_sec', ${areasWith(true)}, with_variable('dm_prim', ${areasWith(false)}, with_variable('dm_fid', "fid", ${expr})))`;
    /** Whether an area has the sekundär boundary, and whether it has the ordinary one (one without provisions has that). @param {string} id */
    const isSec = (id) => `coalesce(array_contains(@dm_sec, ${id}), false)`;
    const isProp = (id) => `(coalesce(array_contains(@dm_prim, ${id}), false) OR NOT ${isSec(id)})`;
    const MINE = '"objektidentitet"'; const ITS = 'array_get(@element, 1)';
    /** No lines: NULL or empty. */
    const none = (v) => `coalesce(length(${v}), 0) = 0`;
    /** What is left of the lines `expr` outside the lines `other`, or what lies on them. */
    const outside = (expr, other) => `with_variable('dm_o', ${other}, with_variable('dm_l', ${expr}, if(${none('@dm_o')} OR ${none('@dm_l')}, @dm_l, difference(@dm_l, buffer(@dm_o, ${NEAR})))))`;
    const on = (expr, other) => `with_variable('dm_o', ${other}, with_variable('dm_l', ${expr}, if(${none('@dm_o')} OR ${none('@dm_l')}, NULL, intersection(@dm_l, buffer(@dm_o, ${NEAR})))))`;
    /** The part of a line that no earlier area of the same layer draws, so that a shared edge has one dash and not two. */
    const once = (expr, name, filter) => outside(expr, linesOf(name, `array_get(@element, 0) < @dm_fid${filter ? ` AND ${filter}` : ''}`));
    const OWN = 'boundary($geometry)';
    /** A boundary drawn along a part of the area's edge. @param {string} id the line type @param {string} expr */
    const generated = (id, expr) => layer('GeometryGenerator', { SymbolType: 'Line', geometryModifier: expr, units: 'MapUnit' }, symbol('line', '@0@1', boundary(id)));
    /** A use's edge: the plan boundary hides it. */
    const useEdge = () => [generated('use', `with_variable('dm_fid', "fid", ${once(outside(OWN, linesOf('detaljplan')), 'anvandning_yta')})`)];
    /** A property area's edge: hidden under the plan's and the uses', and its line by whose boundaries lie there. */
    function propertyEdge() {
      const free = outside(outside(OWN, linesOf('detaljplan')), linesOf('anvandning_yta'));
      const sec = linesOf('egenskap_yta', isSec(ITS)); const prop = linesOf('egenskap_yta', isProp(ITS));
      return [
        generated('prop', withKinds(`if(${isProp(MINE)}, ${once(outside(free, sec), 'egenskap_yta', isProp(ITS))}, NULL)`)),
        generated('sec', withKinds(`if(${isSec(MINE)}, ${once(outside(free, prop), 'egenskap_yta', isSec(ITS))}, NULL)`)),
        generated('both', withKinds(`if(${isProp(MINE)}, ${once(on(free, sec), 'egenskap_yta', isProp(ITS))}, NULL)`)),
      ];
    }
    /** A designation as the plan map writes it: the digits after its letters below the line (data/plan-geometry.subscript). */
    const CODE = `if("beteckning" ~ '^[0-9]', "beteckning", replace("beteckning", map(${'₀₁₂₃₄₅₆₇₈₉'.split('').map((s, i) => `'${i}', '${s}'`).join(', ')})))`;
    /** The highest height above the zero plane of an area's provisions, +12,0; NULL without one. */
    const HEIGHT = (() => {
      // Sorted from the highest, so that an area's first place in the list has its highest height.
      const list = (what) => `try(aggregate(layer:='bestammelse', aggregate:='array_agg', expression:=${what}, filter:="hojdOverkant" IS NOT NULL, order_by:=-to_real("hojdOverkant")), array())`;
      return `with_variable('dm_h', array_find(${list('"yta"')}, "objektidentitet"), if(coalesce(@dm_h, -1) < 0, NULL, '+' || format_number(array_get(${list('to_real("hojdOverkant")')}, @dm_h), 1, 'sv', true)))`;
    })();
    /** The height in its romb at the area's inner point, under the designation where it has one. */
    function heightRomb() {
      const drop = `if(coalesce("beteckning", '') = '', '0,0', '0,${symbols.SPEC.romb.h / 2 + 7}')`;
      const there = { enabled: `(${HEIGHT}) IS NOT NULL` };
      const s = symbols.SPEC.romb;
      return layer('GeometryGenerator', { SymbolType: 'Marker', geometryModifier: 'point_on_surface($geometry)', units: 'MapUnit' }, symbol('marker', '@0@1', [
        layer('EllipseMarker', { symbol_name: 'diamond', symbol_width: num(s.pad * 4), symbol_width_unit: PX, symbol_height: num(s.h), symbol_height_unit: PX, size: num(s.h), size_unit: PX, color: rgba(symbols.PAPER), outline_color: rgba(INK), outline_style: 'solid', outline_width: '1', outline_width_unit: PX, offset: '0,0', offset_unit: PX, angle: '0' }, '',
          Object.assign({ width: `length(${HEIGHT}) * ${symbols.SIZE_ROW * 0.55} + ${s.pad}`, offset: drop }, there)),
        layer('FontMarker', { font: fontName(), chr: '+', size: num(symbols.SIZE_ROW), size_unit: PX, color: rgba(INK), outline_color: rgba(INK), outline_width: '0', offset: '0,0', offset_unit: PX, angle: '0', horizontal_anchor_point: '1', vertical_anchor_point: '1' }, '',
          Object.assign({ char: `coalesce(${HEIGHT}, '')`, offset: drop }, there)),
      ]));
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
      const useRules = Array.from(colours.entries()).filter(([name]) => name).map(([name, c]) => ({ label: name, filter: `"farg" = ${quoted(name)}`, layers: [simpleFill(c, null, 0)].concat(useEdge()) }));
      out.push({ layer: 'anvandning_yta', qml: document(ruled('fill', useRules, [simpleFill(catalog.COLORS.ljusgrå || '#dadde1', null, 0)].concat(useEdge())), labels(CODE, symbols.SIZE_BIG, true)) });
      // Property areas with the pattern the app draws them with: by the symbol the file names, or by their designation.
      const WORD = { prick: 'prickmark', kors: 'korsmark', ring: 'ringmark' };
      const byPattern = new Map();
      for (const r of rows) if (r.objekttyp === 'egenskap') { const pat = pg.patternOf(r, entry(r)); if (!pat) continue; if (!byPattern.has(pat)) byPattern.set(pat, new Set()); const k = str(r.beteckning).trim(); if (k) byPattern.get(pat).add(k); }
      const propRules = Array.from(byPattern.entries()).map(([pat, names]) => ({ label: WORD[pat], filter: [`"symbol" ILIKE ${quoted('%' + WORD[pat] + '%')}`].concat(Array.from(names).map((k) => `"beteckning" = ${quoted(k)}`)).join(' OR '), layers: [propertyPattern(pat)].concat(propertyEdge()) }));
      out.push({ layer: 'egenskap_yta', qml: document(ruled('fill', propRules, [simpleFill(null, null, 0)].concat(propertyEdge(), [heightRomb()])), labels(CODE, symbols.SIZE_ROW, false, 'point_on_surface($geometry)')) });
      // Lines: utfart and stängsel by their designation, any other line as an egenskapsgräns.
      const lineSym = new Map();
      for (const r of rows) if (r.objekttyp === 'egenskap') { const k = str(r.beteckning).trim(); const sym = pg.lineSymbolOf(r, entry(r)); if (k && (sym === 'utfart' || sym === 'stangsel') && !lineSym.has(k)) lineSym.set(k, sym); }
      const lineRules = Array.from(lineSym.entries()).map(([k, sym]) => ({ label: k, filter: `"beteckning" = ${quoted(k)}`, layers: circleLine(sym === 'stangsel') }));
      out.push({ layer: 'egenskap_linje', qml: document(ruled('line', lineRules, boundary('prop'))) });
      // Points: the cross of nollplan.
      const n = symbols.SPEC.nollplan;
      out.push({ layer: 'egenskap_punkt', qml: document(single('marker', [simpleMarker('x', n.half * 2, INK, INK, n.width)]), labels(`coalesce(${HEIGHT}, ${CODE})`, symbols.SIZE_ROW, false)) });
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
    const pairOf = (r) => JSON.stringify([str(r.innehallstyp), str(r.anvandningsstatus)]);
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
          e.pairs.add(pairOf(r));
        }
        const entries = Array.from(bySym.values()).sort((a, b) => b.count - a.count);
        let renderer;
        if (entries.length === 1 || !plan.isContentTable(table)) renderer = single(TYPE[mark], opLayers(entries[0].sym));
        else {
          const value = (field, v) => (v ? `"${field}" = ${quoted(v)}` : `("${field}" IS NULL OR "${field}" = '')`);
          // A category with several symbols (a row's own colour, or its name) is the symbol most of its rows have; the others are told
          // by their ids, and are left out of the category's rule.
          const taken = new Map();
          const named = entries.map((e) => ({ e, pairs: [], ids: [] }));
          for (const n of named) for (const p of n.e.pairs) if (!taken.has(p)) { taken.set(p, n); n.pairs.push(p); }
          for (const r of list) {
            const n = named.find((x) => x.e.sym.key === opSymbols.symbolOf(r, mark).key);
            const id = str(r.objektid).toLowerCase().replace(/[{}]/g, '').trim();
            if (n && id && taken.get(pairOf(r)) !== n) n.ids.push(id);
          }
          const idIn = (ids) => `regexp_replace(lower("objektidentitet"), '[{}]', '') IN (${ids.map(quoted).join(', ')})`;
          const apart = named.flatMap((n) => n.ids);
          const category = (p) => { const [typ, status] = JSON.parse(p); return `(${value('innehallstyp_varde', typ)} AND ${value('anvandningsstatus', status)})`; };
          const rules = named.map((n) => {
            const by = n.pairs.map(category).join(' OR ');
            const own = by && apart.length ? `(${by}) AND NOT coalesce(${idIn(apart)}, false)` : by;
            return { label: n.e.sym.label, filter: [own, n.ids.length ? idIn(n.ids) : ''].filter(Boolean).map((x, _i, all) => (all.length > 1 ? `(${x})` : x)).join(' OR '), layers: opLayers(n.e.sym) };
          }).filter((r) => r.filter);
          renderer = ruled(TYPE[mark], rules, opLayers(entries[0].sym));
        }
        out.push({ layer: table, qml: document(renderer) });
      }
      return out;
    }

    return { detailedPlan, comprehensivePlan, rgba, xml, quoted, HATCH };
  });
})();
