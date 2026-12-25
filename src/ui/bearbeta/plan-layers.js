// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The layers of a plan for its map and its list (ui/viz/layer-list): a comprehensive plan delivered as GeoPackages has one layer
 * per source layer, grouped per file (the rows' `lager` and `fil`); an older plan without them has one per theme, and a detailed
 * plan one per object type, in one group named after the dataset. A comprehensive plan's layers are listed in the legend's order
 * (BFS 2024:2) with the swatch of viz/op-symbols that most of their rows are drawn in; the map and the legend draw each row in its
 * own (B-95), a colour name it carries first (F108). A detailed plan's object types are drawn as on the plan map (dpSymbol), its
 * uses in Boverket's colours row by row (data/plan.boverketColor) with a legend entry per category and colour.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-layers', ['ui/base', 'data/plan', 'data/geo', 'ui/viz/layer-list', 'viz/theme', 'viz/op-symbols'], (base, plan, geo, layerList, theme, opSymbols) => {
    const { t, i18n } = base;
    /** Between a file's name and its layer's name in a layer's key. */
    const SEP = '::';
    /** The plan map's outlines of a detailed plan's object types other than use (as drawn before the layer list). */
    const OUTLINE_STYLES = {
      planomrade: { color: '#111111', weight: 3, dashArray: null, fillOpacity: 0 },
      egenskap: { color: '#1f6fb2', weight: 1.5, dashArray: '6 4', fillOpacity: 0 },
      administrativ: { color: '#8a3ffc', weight: 1.5, dashArray: '2 4', fillOpacity: 0 },
      overgang: { color: '#777c84', weight: 1.2, dashArray: '1 4', fillOpacity: 0 },
      annan: { color: '#4a4f57', weight: 1, dashArray: '4 4', fillOpacity: 0 },
    };

    /**
     * The key of a row's layer: the file and the source layer for a comprehensive plan that names them, else its theme, or the
     * object type of a detailed plan. @param {any} row @param {string} slag @returns {string}
     */
    function keyOf(row, slag) {
      if (slag === 'oversiktsplan' && row && row.lager) return `${row.fil || ''}${SEP}${row.lager}`;
      return slag === 'oversiktsplan' ? String((row && row.tema) || 'omrade') : String((row && row.objekttyp) || 'annan');
    }
    /** A theme's name in the language shown, or its key. @param {string} tema */
    const themeLabel = (tema) => (i18n.has('plan.theme.' + tema) ? t('plan.theme.' + tema) : String(tema || ''));
    /** The theme of a layer: its rows', or the one its table's name gives (innehall_op_<tema>_<geometry>). */
    function themeOf(rows, lager) {
      const tema = rows.find((r) => r.tema) ? rows.find((r) => r.tema).tema : '';
      if (tema) return String(tema);
      const m = /^innehall_op_(.+?)(?:_(?:polygon|line|point|linje|punkt))?$/i.exec(String(lager || ''));
      return m ? plan.themeKey(m[1]) : '';
    }
    const geometryOf = (row) => geo.parseGeometry(row.geometri);
    const fileName = (fil) => String(fil || '').split(/[\\/]/).pop() || String(fil || '');

    /**
     * The symbol a comprehensive plan's layer shows in the list: the one of viz/op-symbols that most of its rows are drawn in (the
     * map and the legend draw each row in its own), with its swatch painted as the map paints it.
     * @param {any[]} rows @param {string} mark
     */
    function opLayerSymbol(rows, mark, shown) {
      const count = new Map();
      let best = null;
      const of = shown ? opSymbols.shownSymbolOf : opSymbols.symbolOf;
      for (const r of rows) {
        const sym = of(r, mark);
        const n = (count.get(sym.key) || 0) + 1;
        count.set(sym.key, n);
        if (!best || n > best.n) best = { sym, n };
      }
      const sym = best ? best.sym : of({ tema: 'annan' }, mark);
      return { sym, symbol: { mark, color: sym.stroke, fill: sym.fill, fillOpacity: sym.fill ? 1 : 0, weight: sym.width, dash: sym.dash ? sym.dash.join(' ') : null, shape: sym.shape, edgeOnly: sym.edgeOnly } };
    }
    /** OpenLayers' styles of a comprehensive plan's rows drawn over another map, by symbol and pixel ratio. */
    const opStyles = new Map();
    const opSyms = new WeakMap();
    let patternCtx = null;
    /**
     * A comprehensive plan's row in the plan view's own symbol (viz/op-symbols: fill, hatch, dash, point shape), lighter as it lies
     * over another map; the drawing order by the symbol's group, land use lowest (ui/viz/layer-list's `rowStyle`).
     * @param {any} ol @param {any} row @param {any} feature
     */
    function opRowStyle(ol, row, feature, shown) {
      const g = feature.getGeometry(); const tp = g ? g.getType() : '';
      const mark = /Point/.test(tp) ? 'point' : /Line/.test(tp) ? 'line' : 'polygon';
      let kept = opSyms.get(row);
      if (!kept) { kept = {}; opSyms.set(row, kept); }
      const dark = !!shown && theme.isDark();
      const k = mark + (dark ? '|dark' : '');
      const sym = kept[k] || (kept[k] = dark ? opSymbols.shownSymbolOf(row, mark) : opSymbols.symbolOf(row, mark));
      const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
      const key = sym.key + '|' + ratio + '|' + dark;
      if (!opStyles.has(key)) {
        patternCtx = patternCtx || document.createElement('canvas').getContext('2d');
        const rank = (opSymbols.GROUPS.find((x) => x.id === sym.group) || { rank: 2 }).rank;
        const list = opSymbols.olStyles(ol, sym, { ctx: patternCtx, ratio, basemap: true });
        for (const st of list) st.setZIndex(rank);
        opStyles.set(key, list);
      }
      return opStyles.get(key);
    }
    /**
     * A detailed plan's object type drawn as on the plan map: uses filled with Boverket's colours, the rest as outlines, strokes
     * at full opacity and points in their stroke's colour (`planMap`), as the plan map was drawn before the layer list; dark in
     * their hue in the plan view in the dark theme (`shown`, B-118), on paper elsewhere.
     * @param {string} key the object type @param {boolean} [shown]
     */
    function dpSymbol(key, shown) {
      if (key === 'anvandning') return { mark: 'polygon', color: '#4a4f57', weight: 1, fill: null, fillOpacity: 0.6, planMap: true, byRow: (row) => { const c = plan.fillOf(row) || '#dadde1'; return shown ? theme.mapColour(c) : c; } };
      const o = OUTLINE_STYLES[key] || OUTLINE_STYLES.annan;
      return { color: shown ? theme.mapColour(o.color) : o.color, weight: o.weight, dash: o.dashArray, fill: null, fillOpacity: o.fillOpacity, planMap: true };
    }
    const RANK = { polygon: 0, line: 1, point: 2 };

    /** The name a row's colour stands for in a legend: its type or designation and what it says, else the colour's name. */
    function categoryOf(row, slag) {
      const words = slag === 'oversiktsplan' ? row.innehallstyp || row.namn : [row.beteckning, plan.shownTemplate(row.formulering)].filter(Boolean).join(' ');
      return String(words || row.farg || '–');
    }
    /**
     * Boverket's colours in a layer (F108): none leaves its symbol as it is; when all its rows have one it is drawn row by row
     * (keeping a symbol it brings, or a quiet outline with fills for areas, colours for lines and points); when only some have one
     * those rows are drawn in it and the rest as the layer (its outline, or its colour from the palette, which layer-list adds).
     * A layer with any gets a legend entry per category and colour (land use keeps its area per use), and its swatch shows the
     * first colours.
     * @param {any} layer @param {string} slag
     */
    function boverket(layer, slag) {
      const colored = [];
      for (const r of layer.rows) { const c = plan.boverketColor(r); if (c) colored.push([r, c]); }
      if (!colored.length) return;
      const all = colored.length === layer.rows.length;
      const colors = [];
      for (const [, c] of colored) { if (!colors.includes(c)) colors.push(c); if (colors.length >= 3) break; }
      const own = layer.symbol;
      const byRow = (own && own.byRow) || ((r) => plan.boverketColor(r));
      if (own) {
        // A symbol that fills shows the colours in its swatch; an outline stays an outline, its stroke coloured per row.
        layer.symbol = Object.assign({}, own, { byRow }, own.fillOpacity > 0 && layer.mark === 'polygon' ? { colors, fill: all ? colors[0] : own.fill } : {});
      } else if (all) {
        const tk = theme.tokens();
        const mark = layer.mark;
        layer.symbol = { mark, color: mark === 'line' ? colors[0] : tk.muted, weight: mark === 'line' ? 2.5 : 1, fill: mark === 'line' ? null : colors[0], fillOpacity: mark === 'polygon' ? 0.35 : 0.9, byRow, colors };
      } else {
        layer.symbol = { byRow, colors };
      }
      if (layer.categories) return;
      const seen = new Map();
      for (const [r, c] of colored) { const label = categoryOf(r, slag); const k = label + '\u0000' + c; if (!seen.has(k)) seen.set(k, { label, color: c }); }
      layer.categories = Array.from(seen.values());
    }

    /**
     * The plan's layers in drawing and list order, each with its rows (which carry `_i`, their place in `rows`), its count, its
     * mark and its symbol, with Boverket's colours wherever the rows have them.
     * @param {any[]} rows the plan's rows
     * @param {{slag: string, name: string, shown?: boolean}} options shown: the plan view's own list, in the colours it shows
     * @returns {any[]} the layers (ui/viz/layer-list's LayerInfo)
     */
    function of(rows, options) {
      const slag = options.slag === 'oversiktsplan' ? 'oversiktsplan' : 'detaljplan';
      const byKey = new Map();
      for (const r of rows || []) {
        const key = keyOf(r, slag);
        let l = byKey.get(key);
        if (!l) { l = { key, rows: [], fil: slag === 'oversiktsplan' && r.lager ? String(r.fil || '') : null, lager: slag === 'oversiktsplan' ? r.lager || '' : '' }; byKey.set(key, l); }
        l.rows.push(r);
      }
      /** @type {any[]} */
      let layers;
      if (slag === 'detaljplan') {
        const keys = plan.OBJECT_TYPES.filter((k) => byKey.has(k)).concat(Array.from(byKey.keys()).filter((k) => !plan.OBJECT_TYPES.includes(k)));
        layers = keys.map((k) => {
          const l = byKey.get(k);
          return { key: k, group: '', groupLabel: options.name, label: i18n.has('plan.type.' + k) ? t('plan.type.' + k) : k, count: l.rows.length, mark: layerList.markOfRows(l.rows, geometryOf), rows: l.rows, symbol: dpSymbol(k, options.shown) };
        });
      } else {
        layers = Array.from(byKey.values()).map((l) => {
          const tema = l.fil !== null ? themeOf(l.rows, l.lager) : l.key;
          const mark = layerList.markOfRows(l.rows, geometryOf);
          const own = opLayerSymbol(l.rows, mark, options.shown);
          return { key: l.key, group: l.fil !== null ? l.fil : '', groupLabel: l.fil !== null && l.fil ? fileName(l.fil) : options.name, label: (tema && themeLabel(tema)) || l.lager || l.key, title: l.lager || '', count: l.rows.length, mark, rows: l.rows, tema, opGroup: own.sym.group, rowStyle: (ol, row, feature) => opRowStyle(ol, row, feature, options.shown), symbol: own.symbol, swatch: () => opSymbols.swatch(own.sym, 24, 16) };
        });
        // Two layers of one file with the same theme (a theme's areas, lines and points) say which they are.
        const twice = layers.filter((l) => layers.some((x) => x !== l && x.group === l.group && x.label === l.label));
        for (const l of twice) l.label = `${l.label} (${t('layers.mark.' + l.mark)})`;
        // Files in the order they come; in each, the legend's order of BFS 2024:2 (viz/op-symbols), then areas, lines and points, by name.
        const files = Array.from(new Set(layers.map((l) => l.group)));
        layers.sort((a, b) => files.indexOf(a.group) - files.indexOf(b.group) || opSymbols.orderOf(a.opGroup) - opSymbols.orderOf(b.opGroup) || RANK[a.mark] - RANK[b.mark] || a.label.localeCompare(b.label, 'sv'));
      }
      if (slag === 'detaljplan') for (const l of layers) boverket(l, slag);
      return layers;
    }

    return { SEP, keyOf, themeLabel, dpSymbol, of };
  });
})();
