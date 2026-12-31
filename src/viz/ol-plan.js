// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan's map in OpenLayers (B-90 step 1, PLAN 19): in Web Mercator or in the plan's own grid (viz/ol, proj4), with the background
 * map after consent, and the plan drawn as a paper plan map. A detailed plan's uses are filled with Boverket's colours (a use area
 * with several uses, BD, is one feature in its first use's colour, found from each of its rows), its property
 * areas carry prickmark, korsmark or ringmark, and its boundaries are the BFS 2020:6 line types where data/plan-geometry puts them
 * (a lower boundary never where a higher one lies), drawn by viz/plan-symbols' own functions, the ones the list of provisions
 * draws with; the designations are placed all or none with leader lines (viz/plan-labels, B-85, B-85.1), and *Zooma in för att se
 * planens beteckningar* when they do not fit. A comprehensive plan is drawn in the symbols of viz/op-symbols, the ones its legend
 * paints (land use filled, new use hatched, national interests and the other themes as hatched or dashed overlays, the boundary on
 * top, B-95), and its labels show where they fit (FU-3235). The map has the zoom buttons with *Anpassa till alla lager* beside them, a scale, the
 * attribution and a north arrow that turns with the map (a press turns north up again).
 *
 * The plan view talks to the handle only: choosing (a click, Shift-click, a rectangle), the layers shown, the designations, the
 * areas chosen and marked, shapes over the plan, and `adapter`, the callbacks of dm-view-bar. Large layers are drawn as
 * VectorImage. Nothing here asks for consent but the background map (viz/ol.basemap).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/ol-plan', ['viz/ol', 'viz/theme', 'data/geo', 'data/plan', 'data/plan-geometry', 'viz/plan-symbols', 'viz/plan-labels', 'viz/op-symbols', 'viz/word-break', 'ui/i18n'], (olMod, theme, geo, plan, pg, symbols, placer, opSymbols, wordBreak, i18n) => {
    /** The setting that keeps the designations' size between maps and sessions (A− and A+ in the view bar). */
    const TEXT_SETTING = 'plan.textScale';
    const { t } = i18n;
    /** Layers with more features than this are drawn as an image while the map moves (VectorImage). */
    const IMAGE_FROM = 1500;
    /** The closest a fit comes, in metres per pixel. */
    const FIT_RESOLUTION = 0.25;
    /** The z-index of the plan's own layers (as viz/ol-map's features), and of the marks, the choice, the designations and shapes. */
    const FEATURES_Z = 100;
    const TOP_Z = 10000;
    const { reduced, rgba, dashOf } = olMod;

    /**
     * Draw a plan in an element.
     * @param {HTMLElement} el
     * @param {{crs: number, rows: any[], slag: string, layers: any[], symbols: Map<string, any>, hidden: Set<string>,
     *   entryOf?: (row: any) => any, basemap?: any, tileFactory?: Function, labels?: boolean, codes?: boolean, labelText?: (row: any) => string,
     *   onPick?: (rows: any[], opts: {toggle?: boolean}) => void, onBox?: (rows: any[], add: boolean) => void, boxMode?: () => boolean,
     *   onMoved?: () => void, onFit?: () => void, hiddenCats?: Iterable<string>, basemapTone?: boolean, room?: number, home?: number[]|null,
     *   onPickBoundary?: (b: {type: string, coords: number[][]}) => boolean|void, building?: {ring: number[][], failed: boolean}|null,
     *   buildings?: Array<{ring: number[][], failed: boolean}>}} o `buildings` (or one `building`) the buildings checked against the
     *   plan (data/plan-check: their footprints in degrees), drawn as outlines above the plan, in the error colour when a check
     *   failed (P4); `onPickBoundary` a click on a boundary line (its type
     *   and its chain; false lets the click choose the area instead); `basemapTone` the
     *   background map toned down in grey (F512 a); `home` where an empty plan's map begins; `room` the first view's surroundings, times the plan's size (F514 a); `hiddenCats` a comprehensive plan's categories hidden
     *   (the legend's eyes); `onPick` gets `tap` for a click and `toggle` for Shift, Ctrl or a long press `onFit` is what the fit button and the view bar do (the plan view's fit, with
     *   the other datasets over the plan)
     */
    async function create(el, o) {
      const [ol] = await Promise.all([olMod.ensure(), symbols.ready()]);
      const proj = olMod.projection(o.crs) || ol.proj.get('EPSG:3857');
      const code = geo.crsCode(proj.getCode()) || 3857;
      const isDp = o.slag !== 'oversiktsplan';
      const tk = theme.tokens();
      const info = { basemapDenied: false, basemapProjection: false, basemapKey: '', basemapView: '' };
      const toMap = (p) => ol.proj.fromLonLat(p, proj);
      const format = new ol.format.GeoJSON();
      const readGeometry = (g) => { try { return format.readGeometry(g, { dataProjection: 'EPSG:4326', featureProjection: proj }); } catch (_e) { return null; } };
      const layerKey = (row) => { for (const l of o.layers) if (l.rows && l.rows.includes(row)) return l.key; return ''; };
      const keyByRow = new Map();
      for (const l of o.layers) for (const r of l.rows || []) keyByRow.set(r, l.key);
      /** Drawing order: a detailed plan's uses under its property areas, under its lines and points; a comprehensive plan by group. */
      const KIND_Z = { plan: 0, use: 1, prop: 2, sec: 2 };
      /** Within a comprehensive plan's group: the points over the lines over the areas. */
      const GEOM_Z = { polygon: 0, line: 1, point: 2 };
      const state = { labels: o.labels !== false, codes: !!o.codes, hidden: new Set(o.hidden || []), basemapShown: false, interactive: true, lineTypes: /** @type {string[]} */ ([]), placed: 0, candidates: 0, hiddenCats: new Set(o.hiddenCats || []) };

      // ---- the plan's features ---------------------------------------------------------------------------------
      const areaSource = new ol.source.Vector();
      const lineSource = new ol.source.Vector();
      const labelSource = new ol.source.Vector();
      const pickSource = new ol.source.Vector();
      const markSource = new ol.source.Vector();
      const shapeSource = new ol.source.Vector();
      /** A detailed plan's areas (data/plan-geometry) by row, for the boundaries and the designations. */
      let dpAreas = [];
      /** A detailed plan's areas by their id (a multipolygon's parts share it), for a click on a designation. */
      const areaById = new Map();
      const featureByRow = new Map();
      // Each feature's place among those of its zIndex: its row's place in the plan's order (`ordning`, which the list in the
      // inspector changes while editing; else the order of the rows), then the order it was added. The layer draws them in that
      // order (renderOrder), the last on top.
      const ordOf = (r) => { const v = r ? r.ordning : null; const n = v === null || v === undefined || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : Infinity; };
      const rankByRow = new Map(o.rows.map((r, i) => [r, i]).sort((a, b) => ordOf(a[0]) - ordOf(b[0]) || a[1] - b[1]).map((pair, k) => [pair[0], k]));
      let added = 0;
      const addFeature = (f, row) => { f.set('row', row); f.set('layer', keyByRow.get(row) || layerKey(row)); f.set('seq', (rankByRow.has(row) ? rankByRow.get(row) : o.rows.length) * 1e7 + added++); areaSource.addFeature(f); if (!featureByRow.has(row)) featureByRow.set(row, []); featureByRow.get(row).push(f); };
      if (isDp) {
        const { areas, lines } = pg.featuresOf(o.rows, toMap, o.entryOf);
        dpAreas = areas;
        for (const a of areas) { if (!areaById.has(a.id)) areaById.set(a.id, []); areaById.get(a.id).push(a); }
        const placed = new Set();
        // A use area with several uses (BD) is one feature, found from each of its rows; its first row is the one a click chooses.
        for (const a of areas) {
          const f = new ol.Feature({ geometry: new ol.geom.Polygon(a.rings) }); f.set('area', a); addFeature(f, a.row);
          for (const r of a.rows || [a.row]) { placed.add(r); if (r !== a.row) { if (!featureByRow.has(r)) featureByRow.set(r, []); featureByRow.get(r).push(f); } }
        }
        for (const l of lines) { const f = new ol.Feature({ geometry: l.kind === 'point' ? new ol.geom.Point(l.coords[0]) : new ol.geom.LineString(l.coords) }); f.set('symbol', l.symbol); f.set('text', l.height || ''); addFeature(f, l.row); placed.add(l.row); }
        // Objects without a boundary of BFS 2020:6 (övergång, annan) keep their outline.
        for (const r of o.rows) { if (placed.has(r)) continue; const g = readGeometry(geo.parseGeometry(r.geometri)); if (g) addFeature(new ol.Feature({ geometry: g }), r); }
      } else {
        for (const r of o.rows) { const g = readGeometry(geo.parseGeometry(r.geometri)); if (g) addFeature(new ol.Feature({ geometry: g }), r); }
      }
      /** A comprehensive plan's category of a row (viz/op-symbols' legend entry), kept per row. */
      const catKeys = new WeakMap();
      const catOf = (row) => { if (!catKeys.has(row)) catKeys.set(row, opSymbols.symbolOf(row).key); return catKeys.get(row); };
      /** Whether a feature shows: its layer shown, and for a comprehensive plan its category too (the legend's eye). */
      /** The plan area, which a rectangle never chooses (the list of what lies under a click or in it shows it, unticked). */
      const isBoundary = (r) => r.objekttyp === 'planomrade' || r.tema === 'plangeometri';
      const shown = (f) => !state.hidden.has(f.get('layer')) && (isDp || !state.hiddenCats.size || !state.hiddenCats.has(catOf(f.get('row'))));

      // ---- styles ----------------------------------------------------------------------------------------------
      const cache = new Map();
      const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
      /** The colours each style draws in ({fill, stroke}: the symbol's own, before any opacity), for `styleOf`. */
      const colours = new WeakMap();
      const noted = (style, fill, stroke) => { colours.set(style, { fill: fill || null, stroke: stroke || null }); return style; };
      const clear = new ol.style.Fill({ color: 'rgba(0,0,0,0)' });
      const patternCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
      /** The fill of a detailed plan's area: its use colour (lighter over a background map), its pattern, or clear (to be clicked). */
      function dpFill(a, ratio) {
        if (a.kind === 'use') { const c = theme.mapColour(plan.fillOf(a.row)); return cached('use:' + c + ':' + state.basemapShown, () => new ol.style.Fill({ color: state.basemapShown ? rgba(c, 0.6) : c })); }
        if (a.symbol && patternCtx) return cached('pat:' + a.symbol + ':' + ratio + ':' + theme.isDark(), () => new ol.style.Fill({ color: symbols.pattern(patternCtx, a.symbol, ratio) }));
        return clear;
      }
      const planEdge = new ol.style.Stroke({ color: 'rgba(0,0,0,0)', width: 8 });
      /** A line or point of a provision, drawn by its symbol's own function (or as an egenskapsgräns). */
      const symbolStyle = (sym, text) => cached('sym:' + sym + ':' + text, () => new ol.style.Style({ zIndex: 4, renderer: (coords, st) => {
        const ctx = st.context; const p = st.pixelRatio;
        if (Array.isArray(coords[0])) (symbols.SYMBOLS[sym] || symbols.PLAIN_LINE).draw(ctx, /** @type {any} */ (coords), p);
        else if (symbols.SYMBOLS[sym]) symbols.SYMBOLS[sym].draw(ctx, [/** @type {any} */ (coords)], p, text);
        else { ctx.save(); ctx.fillStyle = symbols.ink(); ctx.beginPath(); ctx.arc(coords[0], coords[1], 3 * p, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      }, hitDetectionRenderer: (coords, st) => { const ctx = st.context; ctx.beginPath(); if (Array.isArray(coords[0])) { ctx.moveTo(coords[0][0], coords[0][1]); for (const c of coords) ctx.lineTo(c[0], c[1]); ctx.lineWidth = 8; ctx.stroke(); } else { ctx.arc(coords[0], coords[1], 8, 0, Math.PI * 2); ctx.fill(); } } }));
      /** A layer symbol of ui/viz/layer-list as an OpenLayers style, in the row's own colour where it has one. */
      function layerStyle(sym, row, type, z) {
        const own = sym.byRow ? sym.byRow(row) : null;
        const key = ['sym', sym.color, sym.weight, sym.dash, sym.fill, sym.fillOpacity, sym.edgeOnly, own, type, z].join('|');
        return cached(key, () => withZ(z, (() => {
          const stroke = new ol.style.Stroke({ color: type === 'line' && own ? own : sym.color || tk.muted, width: sym.weight || 1, lineDash: dashOf(sym.dash) });
          if (type === 'point') { const c = own || sym.fill || sym.color || tk.accent; return noted(new ol.style.Style({ image: new ol.style.Circle({ radius: 6, fill: new ol.style.Fill({ color: c }), stroke: new ol.style.Stroke({ color: sym.planMap ? sym.color : tk.background, width: 1 }) }) }), c, sym.color); }
          if (type === 'line') return noted(new ol.style.Style({ stroke }), null, stroke.getColor());
          const fillColor = own || sym.fill;
          const filled = !(sym.edgeOnly || !(sym.fillOpacity > 0) || !fillColor);
          return noted(new ol.style.Style({ stroke, fill: filled ? new ol.style.Fill({ color: rgba(fillColor, sym.fillOpacity) }) : clear }), filled ? fillColor : null, stroke.getColor());
        })()));
      }
      /** A comprehensive plan's symbol per row (viz/op-symbols, the legend's), kept per row and mark. */
      const opSyms = new WeakMap();
      function opSymOf(row, type) {
        let m = opSyms.get(row);
        if (!m) { m = {}; opSyms.set(row, m); }
        const k = type + (theme.isDark() ? '|dark' : '');
        return m[k] || (m[k] = opSymbols.shownSymbolOf(row, type));
      }
      /**
       * A comprehensive plan's feature in its symbol: land use lowest, the overlays above in the order of their groups (groups of one
       * rank in the legend's order), the plan's boundary on top; within a group the points over the lines over the areas, and
       * then the plan's order (`ordning`, renderOrder); its hatch from the legend's own tile.
       */
      function opStyle(f, ratio) {
        const row = f.get('row');
        const sym = opSymOf(row, geomType(f));
        const zz = opSymbols.rankOf(row) * 10000 + opSymbols.orderOf(opSymbols.groupOf(row)) * 10 + (GEOM_Z[geomType(f)] || 0);
        return cached(['op', sym.key, sym.hatch, ratio, state.basemapShown, theme.isDark(), zz].join('|'), () => {
          const list = opSymbols.olStyles(ol, sym, { ctx: patternCtx, ratio, basemap: state.basemapShown }).map((st) => withZ(zz, st));
          noted(list[0], sym.fill, sym.stroke);
          return list;
        });
      }
      /** A style drawn at a place in the layer's order. */
      const withZ = (z, style) => { style.setZIndex(z); return style; };
      const geomType = (f) => { const g = f.getGeometry(); const tp = g ? g.getType() : ''; return /Point/.test(tp) ? 'point' : /Line/.test(tp) ? 'line' : 'polygon'; };
      function areaStyle(f, resolution) {
        if (!shown(f)) return null;
        const ratio = map ? map.getPixelRatio() : 1;
        const a = f.get('area');
        if (a) return a.kind === 'plan' ? cached('plan', () => withZ(0, noted(new ol.style.Style({ stroke: planEdge }), null, null))) : cached('area:' + a.kind + ':' + (a.kind === 'use' ? plan.fillOf(a.row) : a.symbol) + ':' + ratio + ':' + state.basemapShown + ':' + theme.isDark(), () => withZ(KIND_Z[a.kind] || 2, noted(new ol.style.Style({ fill: dpFill(a, ratio) }), a.kind === 'use' ? plan.fillOf(a.row) : a.symbol || null, null)));
        if (f.get('symbol') !== undefined) return symbolStyle(f.get('symbol') || '', f.get('text') || '');
        void resolution;
        if (!isDp) return opStyle(f, ratio);
        const sym = o.symbols.get(f.get('layer')) || { color: tk.muted, weight: 1, fillOpacity: 0 };
        // An object without a boundary of BFS 2020:6: an area over the property areas, a line or point with the provisions' lines.
        return layerStyle(sym, f.get('row'), geomType(f), geomType(f) === 'polygon' ? 3 : 4);
      }
      /** The boundary line types, each drawn by its own function from viz/plan-symbols (the list of provisions draws with it). */
      const lineStyle = (type) => cached('line:' + type, () => new ol.style.Style({ renderer: (coords, st) => symbols.LINE[type].draw(st.context, /** @type {any} */ (coords), st.pixelRatio) }));
      const blockStyle = (block, framed) => cached('block:' + Boolean(framed) + JSON.stringify(block), () => new ol.style.Style({ renderer: (c, st) => symbols.drawBlock(st.context, /** @type {any} */ (c)[0], /** @type {any} */ (c)[1], st.pixelRatio, block, -(st.rotation || 0), Boolean(framed)) }));
      const leaderStyle = cached('leader', () => new ol.style.Style({ renderer: (coords, st) => symbols.drawLeader(st.context, /** @type {any} */ (coords), st.pixelRatio) }));
      const pickStyle = new ol.style.Style({ stroke: new ol.style.Stroke({ color: tk.error, width: 4 }), image: new ol.style.Circle({ radius: 8, stroke: new ol.style.Stroke({ color: tk.error, width: 3 }), fill: clear }) });
      const markStyle = new ol.style.Style({ stroke: new ol.style.Stroke({ color: tk.accent, width: 4 }), fill: new ol.style.Fill({ color: rgba(tk.accent, 0.15) }), image: new ol.style.Circle({ radius: 9, stroke: new ol.style.Stroke({ color: tk.accent, width: 4 }), fill: new ol.style.Fill({ color: rgba(tk.accent, 0.2) }) }) });

      // ---- layers and the map ------------------------------------------------------------------------------------
      const big = areaSource.getFeatures().length > IMAGE_FROM;
      const Kind = big ? ol.layer.VectorImage : ol.layer.Vector;
      // The order as in viz/ol-map: the background map 0, the orthophoto 0.5, the other datasets' rasters from 3, the plan from 100,
      // the other datasets' features above it (`nextZ`), then the marks, the choice, the designations and the shapes.
      const areaLayer = new Kind({ className: 'dm-ol-areas', source: areaSource, style: areaStyle, zIndex: FEATURES_Z, renderOrder: (a, b) => (a.get('seq') || 0) - (b.get('seq') || 0) });
      const lineLayer = new Kind({ className: 'dm-ol-lines', source: lineSource, style: (f) => lineStyle(f.get('type')), zIndex: FEATURES_Z + 1 });
      const labelLayer = new ol.layer.Vector({ className: 'dm-ol-labels', source: labelSource, declutter: false, style: (f) => (f.get('leader') ? leaderStyle : blockStyle(f.get('block'), f.get('framed'))), zIndex: TOP_Z + 2 });
      /** A line chosen has an arrow at its end: what is offset, extended and turned counts from its direction (G633). @param {any} f */
      const pickedStyle = (f) => {
        const g = f.getGeometry(); const lines = f.get('dmDirected') ? (g.getType() === 'LineString' ? [g.getCoordinates()] : g.getType() === 'MultiLineString' ? g.getCoordinates() : []) : [];
        return [pickStyle].concat(lines.filter((c) => c.length > 1).map((c) => { const [a, b] = [c[c.length - 2], c[c.length - 1]];
          return new ol.style.Style({ geometry: new ol.geom.Point(b), image: new ol.style.RegularShape({ points: 3, radius: 11, rotation: Math.atan2(b[0] - a[0], b[1] - a[1]), rotateWithView: true, fill: new ol.style.Fill({ color: tk.error }), stroke: new ol.style.Stroke({ color: tk.background, width: 2 }) }) }); }));
      };
      const pickLayer = new ol.layer.Vector({ className: 'dm-ol-picked', source: pickSource, style: pickedStyle, zIndex: TOP_Z + 1 });
      const markLayer = new ol.layer.Vector({ className: 'dm-ol-marked', source: markSource, style: markStyle, zIndex: TOP_Z });
      const shapeLayer = new ol.layer.Vector({ className: 'dm-ol-shapes', source: shapeSource, zIndex: TOP_Z + 3 });
      // The building checked against the plan, its footprint as an outline over the plan (P4).
      const buildingSource = new ol.source.Vector();
      const buildingLayer = new ol.layer.Vector({ className: 'dm-ol-building', source: buildingSource, zIndex: TOP_Z - 1 });
      const outlines = (Array.isArray(o.buildings) ? o.buildings : o.building ? [o.building] : []).filter((b) => b && Array.isArray(b.ring) && b.ring.length >= 4);
      for (const b of outlines) {
        const g = readGeometry({ type: 'Polygon', coordinates: [b.ring] });
        if (!g) continue;
        const c = b.failed ? tk.error : tk.muted;
        const feat = new ol.Feature({ geometry: g });
        feat.setStyle(new ol.style.Style({ stroke: new ol.style.Stroke({ color: c, width: 2 }), fill: new ol.style.Fill({ color: rgba(c, 0.35) }) }));
        buildingSource.addFeature(feat);
      }
      if (buildingSource.getFeatures().length) {
        el.setAttribute('data-plan-building', outlines.some((b) => b.failed) ? 'fail' : 'ok');
        el.setAttribute('data-plan-buildings', String(buildingSource.getFeatures().length));
      }
      let z = FEATURES_Z + 1;
      const view = new ol.View({ projection: proj, center: [0, 0], resolution: 1, constrainResolution: false, enableRotation: true, maxResolution: code === 3857 ? 156543.03392804097 / 2 : 8192, minResolution: 0.05 });
      el.classList.add('dm-ol');
      el.tabIndex = 0;
      // Zoom, Anpassa till alla lager beside it, the north arrow, the scale and the attribution; the view bar answers the keys.
      const onFit = () => (o.onFit ? o.onFit() : fit());
      const ctl = olMod.controls(el, view, { fit: onFit, attr: 'plan' });
      const message = document.createElement('div');
      message.className = 'dm-ol-message'; message.setAttribute('role', 'status'); message.setAttribute('data-plan-labels-zoom', ''); message.textContent = t('plan.labels.zoom'); message.hidden = true;
      const layers = [areaLayer, lineLayer, buildingLayer, markLayer, pickLayer, labelLayer, shapeLayer];
      const map = olMod.trueAim(new ol.Map({ ...olMod.touchOptions(), target: el, layers, view, controls: ctl.controls, interactions: ol.interaction.defaults.defaults({ keyboard: false, altShiftDragRotate: true, pinchRotate: true }) }));
      el.appendChild(message);
      /** @type {any} */ (el)._dmMap = map;
      ctl.tipify();

      // The background map after consent, under the plan.
      let basemapLayer = null;
      if (o.basemap && o.basemap.basemap && o.basemap.basemap !== 'none') {
        basemapLayer = await olMod.basemap(o.basemap, { tileFactory: o.tileFactory, openView: el }, info, proj);
        if (basemapLayer) { basemapLayer.setZIndex(0); map.getLayers().insertAt(0, basemapLayer); state.basemapShown = true; }
        // A street map turns dark with the theme (B-118, --dm-plan-map-filter); an orthophoto or a WMS keeps its own look.
        el.toggleAttribute('data-plan-street-map', !!basemapLayer && o.basemap.basemap === 'osm');
        // A background map chosen for the person is toned down in grey under the plan, as on the plan sheet (F512 a).
        el.toggleAttribute('data-plan-basemap-tone', !!basemapLayer && !!o.basemapTone);
      }

      // ---- boundaries and designations ---------------------------------------------------------------------------
      let blocks = [];
      /** The boundaries and the blocks again from the areas that show (after the layers shown changed). */
      function rebuild() {
        lineSource.clear(true);
        if (!isDp) { blocks = []; state.lineTypes = []; return; }
        const visible = dpAreas.filter((a) => !state.hidden.has(keyByRow.get(a.row) || ''));
        const b = pg.boundaries(visible);
        state.lineTypes = b.types;
        lineSource.addFeatures(b.chains.map((c) => { const f = new ol.Feature({ geometry: new ol.geom.LineString(c.coords) }); f.set('type', c.type); return f; }));
        blocks = pg.labelBlocks(visible);
        el.setAttribute('data-plan-lines', b.types.join(' '));
      }
      rebuild();
      /** The designations for the view: a detailed plan's all or none (B-85), a comprehensive plan's where they fit (FU-3235). */
      function refreshLabels() {
        labelSource.clear(true);
        const size = map.getSize();
        // Not before the map has drawn a frame (no pixels yet), and never after it was taken down.
        if (!state.labels || !size || !size[0] || !map.getTargetElement() || map.getPixelFromCoordinate(view.getCenter()) === null) { message.hidden = true; el.setAttribute('data-plan-labels', '0/0'); return null; }
        const box = { w: size[0], h: size[1] };
        const ext = view.calculateExtent(size);
        const toPx = (c) => map.getPixelFromCoordinate(c);
        const feats = [];
        let res;
        if (isDp) {
          const near = blocks.filter((b) => ol.extent.intersects(b.box, ext));
          const cands = placer.candidates(near, toPx, box);
          res = placer.place(cands, box);
          if (res.ok) for (const p of res.placed) {
            feats.push(new ol.Feature({ geometry: new ol.geom.Point(map.getCoordinateFromPixel([(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2])), block: p.c.block, framed: Boolean(p.leader), areaId: p.c.id, ids: p.c.ids || [p.c.id] }));
            if (p.leader) feats.push(new ol.Feature({ geometry: new ol.geom.LineString(p.leader.map((q) => map.getCoordinateFromPixel(q))), leader: true }));
          }
          message.hidden = res.ok || !cands.length;
          state.candidates = cands.length; state.placed = res.ok ? res.placed.length : 0;
        } else {
          const placed = opLabels(ext, toPx, box);
          for (const p of placed.items) feats.push(new ol.Feature({ geometry: new ol.geom.Point(map.getCoordinateFromPixel(p.at)), block: p.block }));
          message.hidden = true;
          state.candidates = placed.total; state.placed = placed.items.length;
        }
        labelSource.addFeatures(feats);
        el.setAttribute('data-plan-labels', `${state.placed}/${state.candidates}`);
        el.toggleAttribute('data-plan-labels-hidden', !message.hidden);
        return res || null;
      }
      /** A text on `n` lines, broken between words so that the longest line is as short as it can be; null when it has fewer words. @param {string} text @param {number} n @returns {string[]|null} */
      function wrapped(text, n) {
        const words = text.split(/\s+/).filter(Boolean); if (words.length < n) return null;
        const best = (from, left) => {
          if (left === 1) { const line = words.slice(from).join(' '); return { w: line.length, lines: [line] }; }
          let out = null;
          for (let to = from + 1; to <= words.length - left + 1; to++) { const line = words.slice(from, to).join(' '); const rest = best(to, left - 1); const w = Math.max(line.length, rest.w); if (!out || w < out.w) out = { w, lines: [line].concat(rest.lines) }; }
          return out;
        };
        return best(0, n).lines;
      }
      /** The ways to write a row's label, the first that fits is taken: its text on one line, on two or three, with its longest word parted (P-1636), and a land use's designation (P-1573), which stands alone when the designations are chosen. */
      function labelBlocks(row, text) {
        const code = opSymbols.symbolOf(row).code;
        if (state.codes && code) return [{ rows: [code] }];
        return [{ rows: [text] }].concat([wrapped(text, 2), wrapped(text, 3), wordBreak.parted(text)].filter(Boolean).map((rows) => ({ rows: /** @type {string[]} */ (rows) })), code ? [{ rows: [code] }] : []);
      }
      /** A comprehensive plan's labels at their areas' poles where they fit inside, overlapping another by at most placer.TOL (B-97), the larger areas first. */
      function opLabels(ext, toPx, box) {
        const cands = [];
        for (const f of areaSource.getFeatures()) {
          if (!shown(f)) continue;
          const row = f.get('row');
          if (!row || row.tema === 'plangeometri' || row.objekttyp === 'planomrade') continue;
          const text = o.labelText ? o.labelText(row) : '';
          if (!text) continue;
          const g = f.getGeometry();
          if (!g || !ol.extent.intersects(g.getExtent(), ext)) continue;
          const tp = g.getType();
          let at = null; let px = null; let area = 0;
          if (tp === 'Polygon' || tp === 'MultiPolygon') {
            const polys = tp === 'Polygon' ? [g.getCoordinates()] : g.getCoordinates();
            const best = polys.reduce((m, rings) => { const a = Math.abs(pg.ringArea(rings[0])); return a > m.a ? { a, rings } : m; }, { a: 0, rings: null });
            if (!best.rings) continue;
            px = best.rings.map((r) => r.map(toPx)); area = Math.abs(pg.ringArea(px[0]));
            at = pg.pole(px, 1);
          } else if (tp === 'Point') at = toPx(g.getCoordinates());
          else if (tp === 'LineString') at = toPx(g.getCoordinateAt(0.5));
          if (!at || at[0] < 0 || at[1] < 0 || at[0] > box.w || at[1] > box.h) continue;
          cands.push({ blocks: labelBlocks(row, String(text)), at, px, area });
        }
        cands.sort((a, b) => b.area - a.area);
        const items = [];
        for (const c of cands) for (const block of c.blocks) {
          const l = symbols.layout(block);
          const b = { x0: c.at[0] - l.w / 2, y0: c.at[1] - l.h / 2, x1: c.at[0] + l.w / 2, y1: c.at[1] + l.h / 2 };
          if (c.px && !placer.boxInside(b, c.px)) continue;
          const over = (q) => { const ix = Math.min(b.x1, q.b.x1) - Math.max(b.x0, q.b.x0); const iy = Math.min(b.y1, q.b.y1) - Math.max(b.y0, q.b.y0); return ix > 0 && iy > 0 && ix * iy > placer.TOL * Math.min((b.x1 - b.x0) * (b.y1 - b.y0), (q.b.x1 - q.b.x0) * (q.b.y1 - q.b.y0)); };
          if (items.some(over)) continue;
          items.push({ b, at: c.at, block });
          break;
        }
        return { items, total: cands.length };
      }
      let frame = 0;
      const schedule = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; refreshLabels(); if (o.onMoved) o.onMoved(); }); };
      map.on('moveend', schedule);
      map.on('change:size', schedule);

      // ---- choosing ----------------------------------------------------------------------------------------------
      /**
       * The row of the topmost feature at a pixel that is not the plan area's inside (its edge can be clicked); a line or point
       * provision (an exit, a symbol) before the area it lies in. `areasToo` false: only a line or point.
       */
      function rowAt(pixel, areasToo = true) {
        let area = null; let line = null;
        map.forEachFeatureAtPixel(pixel, (f) => {
          const r = f.get('row'); if (!r) return false;
          const tp = f.getGeometry() ? f.getGeometry().getType() : '';
          if (tp === 'Polygon' || tp === 'MultiPolygon') { if (!area) area = r; return false; }
          line = r; return true;
        }, { layerFilter: (l) => l === areaLayer, hitTolerance: 3 });
        return line || (areasToo ? area : null);
      }
      /**
       * The provisions of the designation at a pixel: a use's (its area's uses), a property designation's (the rows of that
       * designation among the block's areas) or a height's; null where no designation is drawn.
       */
      function labelRowsAt(pixel) {
        const fs = labelSource.getFeatures();
        for (let i = fs.length - 1; i >= 0; i--) {
          const f = fs[i]; const block = f.get('block');
          if (!block || !f.get('ids')) continue;
          const c = map.getPixelFromCoordinate(/** @type {any} */ (f.getGeometry()).getCoordinates());
          if (!c) continue;
          const hit = symbols.hitBlock(block, pixel[0] - c[0], pixel[1] - c[1], Boolean(f.get('framed')));
          if (!hit) continue;
          const areas = f.get('ids').flatMap((id) => areaById.get(id) || []);
          let rows = [];
          if (hit.part === 'big') rows = (areaById.get(f.get('areaId')) || []).flatMap((a) => a.rows || [a.row]);
          else if (hit.part === 'height') rows = areas.filter((a) => a.block && a.block.height === hit.text).map((a) => a.row);
          else rows = areas.filter((a) => a.kind !== 'use' && String(a.code || '').split(/\s+/).includes(hit.text)).map((a) => a.row);
          if (!rows.length) rows = areas.map((a) => a.row);
          return Array.from(new Set(rows));
        }
        return null;
      }
      /** A feature's place on the map, highest on top: its style's zIndex, then the order it was added in. */
      function placeOf(f) {
        const st = areaStyle(f, view.getResolution());
        const z = Math.max(0, ...(Array.isArray(st) ? st : st ? [st] : []).map((x) => x.getZIndex() || 0));
        return [z, f.get('seq') || 0];
      }
      /** A row's highest place on the map ([zIndex, order]), or null when none of its features shows. @param {any} row */
      function placeOfRow(row) {
        const ps = (featureByRow.get(row) || []).filter(shown).map(placeOf);
        return ps.length ? ps.reduce((m, p) => (p[0] > m[0] || (p[0] === m[0] && p[1] > m[1]) ? p : m)) : null;
      }
      /**
       * A row's level on the map, which the list in the inspector heads and which its arrows never cross: a detailed plan's lines
       * and points, property areas, other areas, uses or plan area; a comprehensive plan's group (viz/op-symbols). Null when none of
       * its features shows. @param {any} row @returns {{key: string, z: number}|null}
       */
      function levelOfRow(row) {
        const fs = (featureByRow.get(row) || []).filter(shown);
        if (!fs.length) return null;
        const z = placeOfRow(row)[0];
        if (!isDp) return { key: 'op:' + opSymbols.groupOf(row), z };
        const key = z >= 4 || (z === 3 && !fs.some((f) => geomType(f) === 'polygon')) ? 'lines' : z === 3 ? 'other' : z === 2 ? 'prop' : z === 1 ? 'use' : 'plan';
        return { key, z };
      }
      /**
       * A row's place in the plan file's own order (`ordning`, then the order of the rows), the order a program that does not know
       * the plan's symbols draws it in, the last on top. @param {any} row @returns {number}
       */
      const fileRankOf = (row) => (rankByRow.has(row) ? rankByRow.get(row) : o.rows.length);
      /** Rows in the order the map draws them, the one on top first (a row on top by its highest feature). @param {any[]} rows */
      function topFirst(rows) {
        const key = new Map(rows.map((r) => [r, (featureByRow.get(r) || []).filter(shown).map(placeOf).reduce((m, p) => (p[0] > m[0] || (p[0] === m[0] && p[1] > m[1]) ? p : m), [-Infinity, -Infinity])]));
        return rows.slice().sort((a, b) => key.get(b)[0] - key.get(a)[0] || key.get(b)[1] - key.get(a)[1]);
      }
      const isArea = (f) => { const tp = f.getGeometry() ? f.getGeometry().getType() : ''; return tp === 'Polygon' || tp === 'MultiPolygon'; };
      /**
       * Every shown object at a point of the map (in the map's coordinates), the one on top first: the areas that cover it, the plan
       * area too, and the lines and points within a few pixels. What lies under Markera's click, listed in the inspector.
       * @param {number[]} coord
       */
      function itemsAt(coord) {
        const rows = new Set();
        const pixel = map.getPixelFromCoordinate(coord);
        if (pixel) map.forEachFeatureAtPixel(pixel, (f) => { const r = f.get('row'); if (r && shown(f) && !isArea(f)) rows.add(r); return false; }, { layerFilter: (l) => l === areaLayer, hitTolerance: 3 });
        for (const f of areaSource.getFeaturesAtCoordinate(coord)) { const r = f.get('row'); if (r && shown(f) && isArea(f)) rows.add(r); }
        return topFirst(Array.from(rows));
      }
      /** The boundary line at a pixel (data/plan-geometry boundaries): its type and its chain, or null. */
      function boundaryAt(pixel) {
        let hit = null;
        map.forEachFeatureAtPixel(pixel, (f) => { if (f.get('type')) { hit = { type: f.get('type'), coords: /** @type {any} */ (f.getGeometry()).getCoordinates() }; return true; } return false; }, { layerFilter: (l) => l === lineLayer, hitTolerance: 4 });
        return hit;
      }
      let noClickUntil = 0;
      // Clicks and tooltips through viz/ol's hub: the other datasets' features over the plan first (dmPick, dmLabel), else the plan's.
      const tip = olMod.hub(map, el, {
        active: () => state.interactive && Date.now() >= noClickUntil && !(o.menuTook && o.menuTook()),
        click: (e) => {
          if (!o.onPick) return;
          const oe = e.originalEvent || {};
          const toggle = !!(oe.shiftKey || oe.ctrlKey || oe.metaKey);
          // What lies on top is chosen: a designation (the provision it stands for), a line or point provision, a boundary line,
          // else the area.
          // Everything under the point is listed in the inspector, whatever the click chose.
          const stack = itemsAt(map.getCoordinateFromPixel(e.pixel));
          const labelled = labelRowsAt(e.pixel);
          if (labelled && labelled.length) { o.onPick(labelled, { toggle, tap: true, label: true, stack }); return; }
          const line = rowAt(e.pixel, false);
          if (line) { o.onPick([line], { toggle, tap: true, stack }); return; }
          const edge = !toggle && o.onPickBoundary ? boundaryAt(e.pixel) : null;
          // A boundary the view does not take (false: while the plan is edited) lets the click choose the area under it.
          if (edge && o.onPickBoundary(edge) !== false) return;
          const row = rowAt(e.pixel);
          if (row) o.onPick([row], { toggle, tap: true, stack });
        },
        hover: (pixel) => !!(labelRowsAt(pixel) || rowAt(pixel) || (o.onPickBoundary && boundaryAt(pixel))),
      });
      // A finger or a pen held still opens the map's menu where there is one (F879 a, G2): `menuTook` says whether the press was the menu's.
      // A long press on an area (about half a second, one finger or the mouse held still) adds it to the areas chosen or takes it
      // away, without a key: the way to choose several on a tablet. A second finger (a pinch) or a move of more than a few pixels
      // (a drag) cancels it, and the click that ends a long press chooses nothing more.
      const PRESS_MS = 500; const PRESS_SLOP = 6; const FINGER_SLOP = 10;
      const vp = map.getViewport();
      const pointers = new Set();
      let press = null;
      const cancelPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
      vp.addEventListener('pointerdown', (e) => {
        // A first finger starts afresh (a lift outside the map may never have reached it).
        if (e.isPrimary) pointers.clear();
        pointers.add(e.pointerId);
        cancelPress();
        if (pointers.size > 1 || !e.isPrimary || (e.pointerType === 'mouse' ? e.button !== 0 : !!o.menuTook) || !state.interactive || !o.onPick) return;
        const r = vp.getBoundingClientRect();
        const pixel = [e.clientX - r.left, e.clientY - r.top];
        press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
          const row = press ? rowAt(pixel) : null;
          press = null;
          if (!row) return;
          noClickUntil = Date.now() + 700;
          el.setAttribute('data-plan-long-press', String(Date.now()));
          o.onPick([row], { toggle: true, stack: itemsAt(map.getCoordinateFromPixel(pixel)) });
        }, PRESS_MS) };
      });
      vp.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (e.pointerType === 'touch' ? FINGER_SLOP : PRESS_SLOP)) cancelPress(); });
      const lift = (e) => { pointers.delete(e.pointerId); cancelPress(); };
      // A finger may be lifted outside the map: the document hears it (and lets go of it when the map is taken down).
      document.addEventListener('pointerup', lift);
      document.addEventListener('pointercancel', lift);
      vp.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') cancelPress(); });
      // The browser's own menu of a long touch (or a right click) is never shown over the plan map: a long press chooses.
      vp.addEventListener('contextmenu', (e) => e.preventDefault());
      // A rectangle: Shift and drag, or any drag after Markera område; it chooses every area that shows and meets it.
      const dragBox = new ol.interaction.DragBox({ className: 'dm-ol-dragbox', condition: (e) => state.interactive && ol.events.condition.primaryAction(e) && (ol.events.condition.shiftKeyOnly(e) || !!(o.boxMode && o.boxMode())) });
      let boxShift = false;
      dragBox.on('boxstart', (e) => { boxShift = !!(e.mapBrowserEvent && e.mapBrowserEvent.originalEvent && e.mapBrowserEvent.originalEvent.shiftKey); });
      dragBox.on('boxend', (e) => {
        noClickUntil = Date.now() + 400;
        const geom = dragBox.getGeometry();
        const add = boxShift || !!(e.mapBrowserEvent && e.mapBrowserEvent.originalEvent && e.mapBrowserEvent.originalEvent.shiftKey);
        // What it chooses, and what it lists in the inspector: the plan area as well.
        if (o.onBox) o.onBox(rowsIn(geom), add, rowsIn(geom, true));
      });
      map.addInteraction(dragBox);
      /**
       * The rows whose shown features meet a polygon (the rectangle, turned with the map), the one on top first; the plan area only
       * with `withPlan` (to list, never to choose). @param {any} geom @param {boolean} [withPlan]
       */
      function rowsIn(geom, withPlan = false) {
        const ext = geom.getExtent();
        const found = new Set();
        areaSource.forEachFeatureIntersectingExtent(ext, (f) => {
          const r = f.get('row');
          if (!r || (!withPlan && isBoundary(r)) || !shown(f)) return;
          const g = f.getGeometry();
          const coords = geom.getCoordinates()[0];
          if (coords.some((c) => g.intersectsCoordinate(c)) || g.intersectsExtent(ext) && intersects(g, geom)) found.add(r);
        });
        return topFirst(o.rows.filter((r) => found.has(r)));
      }
      /** Whether a geometry meets a polygon: one of its vertices inside it, or one of the polygon's corners inside the geometry. */
      function intersects(g, poly) {
        const flat = g.getFlatCoordinates(); const stride = g.getStride();
        for (let i = 0; i < flat.length; i += stride) if (poly.intersectsCoordinate([flat[i], flat[i + 1]])) return true;
        return poly.getCoordinates()[0].some((c) => g.intersectsCoordinate(c)) || segmentsCross(g, poly);
      }
      function segmentsCross(g, poly) {
        const ring = poly.getCoordinates()[0];
        const flat = g.getFlatCoordinates(); const stride = g.getStride();
        const cross = (a, b, c, d) => { const o1 = Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); const o2 = Math.sign((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])); const o3 = Math.sign((d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0])); const o4 = Math.sign((d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0])); return o1 !== o2 && o3 !== o4; };
        for (let i = 0; i + stride < flat.length; i += stride) {
          const a = [flat[i], flat[i + 1]]; const b = [flat[i + stride], flat[i + stride + 1]];
          for (let j = 0; j < ring.length - 1; j++) if (cross(a, b, ring[j], ring[j + 1])) return true;
        }
        return false;
      }

      // ---- what the view sets ------------------------------------------------------------------------------------
      /** The extent of what shows (or of everything), padded; null when there is nothing. */
      function extentOf(onlyShown = true) {
        const e = ol.extent.createEmpty();
        for (const f of areaSource.getFeatures()) if (!onlyShown || shown(f)) { const g = f.getGeometry(); if (g) ol.extent.extend(e, g.getExtent()); }
        return ol.extent.isEmpty(e) ? null : e;
      }
      /** The view as the app set it (a fit, the municipality): not a place the person has gone to, so the next drawing fits anew. @type {number[]|null} */
      let own = null;
      function ownView() { const c = view.getCenter(); own = c ? [c[0], c[1], view.getResolution()] : null; }
      /**
       * Fit the view to the plan (what shows, and any extent given), with `room` times its width and height around its centre
       * (1.3 as the plan sheet's surroundings, F514 a). @param {number[]|null} [extra] @param {number} [room]
       */
      function fit(extra, room) {
        let e = extentOf(true) || extentOf(false);
        if (extra) e = e ? ol.extent.extend(ol.extent.clone(e), extra) : extra;
        if (!e || !map.getSize()) return;
        if (room > 1) { const dx = (ol.extent.getWidth(e) * (room - 1)) / 2; const dy = (ol.extent.getHeight(e) * (room - 1)) / 2; e = [e[0] - dx, e[1] - dy, e[2] + dx, e[3] + dy]; }
        view.fit(e, { padding: [24, 24, 24, 24], minResolution: FIT_RESOLUTION, duration: 0 }); ownView();
      }
      function setHidden(hidden) { state.hidden = new Set(hidden || []); areaLayer.changed(); rebuild(); refreshLabels(); }
      /** The categories of a comprehensive plan hidden by the legend's eyes (keys of viz/op-symbols). @param {Iterable<string>} keys */
      function setHiddenCategories(keys) { state.hiddenCats = new Set(keys || []); areaLayer.changed(); refreshLabels(); }
      function setLabels(on) { state.labels = !!on; refreshLabels(); }
      /** A comprehensive plan's land uses by their designations instead of their names (P-1573). */
      function setCodes(on) { state.codes = !!on; refreshLabels(); }
      const geometriesOf = (rows) => Array.from(new Set(rows.flatMap((r) => featureByRow.get(r) || []))).map((f) => f.getGeometry()).filter(Boolean);
      /** The areas chosen, drawn with a heavy edge in the error colour above the others. @param {any[]} rows */
      function highlight(rows) {
        pickSource.clear(true);
        pickSource.addFeatures(geometriesOf(rows || []).map((g) => new ol.Feature({ geometry: g, dmDirected: true })));
        el.setAttribute('data-plan-picked', String((rows || []).length));
      }
      /** A boundary line chosen, drawn heavy in the error colour as the areas chosen are (after `highlight`). @param {number[][]|null} coords */
      function highlightBoundary(coords) {
        if (coords && coords.length > 1) pickSource.addFeature(new ol.Feature({ geometry: new ol.geom.LineString(coords) }));
        el.toggleAttribute('data-plan-boundary-picked', Boolean(coords));
      }
      /** Mark areas (a section's), above the layers whether they show or not; returns how many. @param {any[]} rows */
      function mark(rows) {
        markSource.clear(true);
        markSource.addFeatures(geometriesOf(rows || []).map((g) => new ol.Feature({ geometry: g.clone() })));
        const n = markSource.getFeatures().length;
        el.setAttribute('data-plan-marked', String(n));
        return n;
      }
      function fitMarks() { const e = markSource.getExtent(); if (!ol.extent.isEmpty(e) && map.getSize()) view.fit(e, { padding: [32, 32, 32, 32], minResolution: 0.4, duration: 0 }); }
      /** Zoom to rows (a search hit). */
      function zoomTo(rows) { const e = ol.extent.createEmpty(); for (const g of geometriesOf(rows)) ol.extent.extend(e, g.getExtent()); if (!ol.extent.isEmpty(e) && map.getSize()) view.fit(e, { padding: [48, 48, 48, 48], minResolution: 0.4, duration: 0 }); }
      /**
       * Shapes over the plan (the AI's preview, B-78): GeoJSON features in WGS 84 with a style per feature; none clears them.
       * @param {any[]} features @param {(f: any) => {color: string, weight?: number, fillOpacity?: number, dashArray?: string}} [styleOf]
       */
      function drawShapes(features, styleOf) {
        shapeSource.clear(true);
        for (const f of features || []) {
          const g = readGeometry(f.geometry);
          if (!g) continue;
          const s = styleOf ? styleOf(f) : { color: tk.accent };
          const feat = new ol.Feature({ geometry: g });
          feat.setStyle(new ol.style.Style({ stroke: new ol.style.Stroke({ color: s.color, width: s.weight || 3, lineDash: dashOf(s.dashArray) }), fill: new ol.style.Fill({ color: rgba(s.color, s.fillOpacity === undefined ? 0.15 : s.fillOpacity) }), image: new ol.style.Circle({ radius: 8, stroke: new ol.style.Stroke({ color: s.color, width: 3 }), fill: new ol.style.Fill({ color: rgba(s.color, 0.3) }) }) }));
          shapeSource.addFeature(feat);
        }
        const n = shapeSource.getFeatures().length;
        el.setAttribute('data-plan-shapes', String(n));
        return n;
      }
      function fitShapes() { const e = shapeSource.getExtent(); if (!ol.extent.isEmpty(e) && map.getSize()) view.fit(e, { padding: [24, 24, 24, 24], minResolution: 0.4, duration: 0 }); }

      // ---- the view bar's adapter (dm-view-bar): the only place that knows the library ----------------------------
      const animate = (opts) => view.animate(Object.assign({ duration: reduced() ? 0 : 200 }, opts));
      const panBy = (fx, fy) => { const s = map.getSize(); if (!s) return; const center = olMod.centerBy(view, s, fx, fy); if (center) animate({ center }); };
      const STEP = Math.PI / 12;
      const adapter = {
        panLeft: () => panBy(-1 / 3, 0), panRight: () => panBy(1 / 3, 0), panUp: () => panBy(0, -1 / 3), panDown: () => panBy(0, 1 / 3),
        zoomIn: () => animate({ zoom: view.getZoom() + 1 }), zoomOut: () => animate({ zoom: view.getZoom() - 1 }),
        fit: onFit, rotate: () => animate({ rotation: view.getRotation() + STEP }), rotateBack: () => animate({ rotation: view.getRotation() - STEP }),
        // The designations one step smaller or larger (they keep their size on the screen when the map zooms); kept for the next map.
        textSmaller: () => textSize(-1), textLarger: () => textSize(1),
      };
      /** Step the designations' size, place them again and keep the size in the browser. @param {number} dir */
      function textSize(dir) {
        const k = symbols.stepTextScale(dir);
        refreshLabels(); lineLayer.changed(); labelLayer.changed();
        el.setAttribute('data-plan-text', String(k));
        D.require('platform/storage/idb').setSetting(TEXT_SETTING, k).catch(() => {});
        return k;
      }
      // The size chosen before: the designations are placed again once it is read.
      D.require('platform/storage/idb').getSetting(TEXT_SETTING, 1).then((k) => {
        if (Number(k) === symbols.getTextScale() || !map.getTargetElement()) return;
        symbols.setTextScale(k); el.setAttribute('data-plan-text', String(symbols.getTextScale())); schedule(); lineLayer.changed(); labelLayer.changed();
      }).catch(() => {});

      // ---- the background map's needs (ui/viz/basemap-choice drawView) -------------------------------------------------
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
        const a = map.getPixelFromCoordinate(toMap([box[0], box[3]])); const b = map.getPixelFromCoordinate(toMap([box[2], box[1]]));
        return { w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
      }
      let image = null;
      /** An image read for the view (Sweden's orthophoto) under the plan; bounds [[lat, lon] north-west, [lat, lon] south-east]. */
      function showImage(url, bounds, attribution, alt) {
        if (image) map.removeLayer(image);
        const nw = toMap([bounds[0][1], bounds[0][0]]); const se = toMap([bounds[1][1], bounds[1][0]]);
        image = new ol.layer.Image({ className: 'dm-ol-ortho', zIndex: 0.5, source: new ol.source.ImageStatic({ url, imageExtent: [Math.min(nw[0], se[0]), Math.min(nw[1], se[1]), Math.max(nw[0], se[0]), Math.max(nw[1], se[1])], projection: proj, attributions: attribution ? [attribution] : undefined }) });
        image.set('alt', alt || '');
        map.getLayers().insertAt(basemapLayer ? 1 : 0, image);
        state.basemapShown = true; areaLayer.changed();
        return image;
      }

      const ready = new Promise((resolve) => { let done = false; const finish = () => { if (!done) { done = true; resolve(); } }; map.once('rendercomplete', finish); setTimeout(finish, 3000); });
      // Fitted once the map has a size; the designations are placed after the first drawing too, since moveend can come first (LD-104).
      // A plan without objects yet (a new detailed plan) opens over Sweden, ready to be drawn.
      // While the page settles around the map (a bar or a panel drawn after it), the first view is fitted again to the new size, as
      // long as nothing else has moved the map since, so that the plan keeps its surroundings (F514 a).
      let first = null;
      const firstFit = () => { fit(null, o.room); const c = view.getCenter(); first = c ? [c[0], c[1], view.getResolution()] : null; };
      const settle = () => { const c = view.getCenter(); if (first && c && c[0] === first[0] && c[1] === first[1] && view.getResolution() === first[2]) firstFit(); };
      if (!extentOf(false)) { view.setCenter(toMap(o.home || [15, 62])); view.setResolution(o.home ? 1200 : 2000); ownView(); } else if (map.getSize() && map.getSize()[0]) firstFit(); else map.once('change:size', firstFit);
      map.on('change:size', settle);
      ready.then(() => { refreshLabels(); setTimeout(() => map.un('change:size', settle), 1000); });
      const handle = {
        ol, map, view, el, proj, code, crs: code, info, state, areaSource, featureByRow, adapter, ready,
        get lineTypes() { return state.lineTypes; },
        get basemap() { return basemapLayer; },
        hasBasemap: (made) => !!(basemapLayer && basemapLayer.get('dmMade') === made),
        fit, setHidden, setHiddenCategories, setLabels, setCodes, refreshLabels, highlight, highlightBoundary, labelRowsAt, boundaryAt, itemsAt, topFirst, placeOfRow, levelOfRow, fileRankOf, mark, fitMarks, zoomTo, drawShapes, fitShapes, rowsIn, rowAt, extentOf,
        /** The boundaries and designations again from the areas as the map has them now (after Modify or Translate). */
        syncAreas: () => { for (const f of areaSource.getFeatures()) { const a = f.get('area'); if (a) a.rings = f.getGeometry().getCoordinates(); } rebuild(); refreshLabels(); },
        /** Whether a feature shows (its layer is not hidden). */
        isShown: (f) => shown(f),
        /** A feature chosen as a click on it chooses it (Shift adds or removes it). */
        clickFeature: (f, opts = {}) => { if (o.onPick && f && f.get('row')) o.onPick([f.get('row')], { toggle: !!opts.shift, tap: true, stack: opts.at ? itemsAt(opts.at) : undefined }); },
        /** The colours a feature is drawn in: {fill, stroke} (CSS colours, or null). */
        styleOf: (f) => { const st = areaStyle(f, view.getResolution()); const one = Array.isArray(st) ? st[0] : st; return (one && colours.get(one)) || { fill: null, stroke: null }; },
        /** The designations' features on the map (a block, where it is drawn, and the areas it stands for). */
        labelFeatures: () => labelSource.getFeatures().filter((f) => f.get('block')),
        /** The designations shown, as their text (the use, then the rows, then the height). */
        labelTexts: () => labelSource.getFeatures().filter((f) => f.get('block')).map((f) => { const b = f.get('block'); return [b.big, ...(b.rows || []), b.height].filter(Boolean).join(' '); }),
        /** The view, for the next drawing to keep: where the person has gone since the map fitted the plan, or null while it shows the fit. */
        ownView, viewMoved() {
          const c = view.getCenter(); const r = view.getResolution();
          if (!c || !r || [first, own].some((v) => v && c[0] === v[0] && c[1] === v[1] && r === v[2])) return null;
          return { code, empty: !extentOf(false), center: c.slice(), resolution: r };
        },
        /** The extent the view shows. */
        viewExtent: () => view.calculateExtent(map.getSize()),
        /** The extent of a row's features. */
        extentOfRow: (row) => { const e = ol.extent.createEmpty(); for (const g of geometriesOf([row])) ol.extent.extend(e, g.getExtent()); return e; },
        get markCount() { return markSource.getFeatures().length; },
        get interactive() { return state.interactive; },
        setInteractive(on) { state.interactive = !!on; dragBox.setActive(!!on); if (!on) tip.hide(); },
        /** A GeoJSON geometry in WGS 84 as an OpenLayers geometry in the map's projection, or null (ui/viz/map-overlays). */
        readGeometry: (g) => (g && g.type ? readGeometry(g) : null),
        /** The next z-index above the plan's own layers and the other datasets drawn, under the marks (ui/viz/map-overlays). */
        nextZ: () => ++z,
        viewBox, pixelsOf, showImage, alive: () => !!(map.getTargetElement() && el.isConnected),
        /** The view as Leaflet keeps one ({center: [lat, lon], zoom}) for a chart in Web Mercator. */
        viewLeaflet: () => { const c = ol.proj.toLonLat(view.getCenter(), proj); return { center: [Math.round(c[1] * 1e6) / 1e6, Math.round(c[0] * 1e6) / 1e6], zoom: Math.round(olMod.zoomOf(view.getResolution())) }; },
        toMap, toLonLat: (c) => ol.proj.toLonLat(c, proj),
        finalize() { cancelPress(); document.removeEventListener('pointerup', lift); document.removeEventListener('pointercancel', lift); if (frame) cancelAnimationFrame(frame); map.setTarget(undefined); el.classList.remove('dm-ol'); el.replaceChildren(); /** @type {any} */ (el)._dmPlan = null; },
      };
      // The handle on its element, for the tests (as the Leaflet maps carry theirs).
      /** @type {any} */ (el)._dmPlan = handle;
      return handle;
    }

    return { create, IMAGE_FROM };
  });
})();
