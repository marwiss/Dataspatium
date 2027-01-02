// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Vega-Lite builder: chart types with sensible defaults, a builder state (channels, filters, labels,
 * size) and the translation of that state into a Vega-Lite specification. Also decides when the data
 * can be aggregated in SQL instead of in the browser.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/vega-builder', ['viz/locale', 'viz/theme', 'data/geo'], (locale, theme, geo) => {
    const SCHEMA = 'https://vega.github.io/schema/vega-lite/v6.json';
    const AGGREGATES = ['none', 'sum', 'mean', 'median', 'min', 'max', 'count', 'distinct'];
    const TIME_UNITS = ['', 'year', 'yearmonth', 'yearquarter', 'month', 'yearmonthdate', 'day', 'hours'];
    const CHART_TYPES = [
      { id: 'bar', label: D.t('viz.charttype.bar'), icon: 'chart-column', mark: 'bar', channels: ['x', 'y', 'color', 'facet'], x: 'category', y: 'measure', aggregate: 'sum' },
      { id: 'barh', label: D.t('viz.charttype.barh'), icon: 'chart-bar-big', mark: 'bar', horizontal: true, channels: ['x', 'y', 'color', 'facet'], x: 'category', y: 'measure', aggregate: 'sum' },
      { id: 'line', label: D.t('viz.charttype.line'), icon: 'chart-line', mark: 'line', channels: ['x', 'y', 'color', 'facet'], x: 'time', y: 'measure', aggregate: 'sum' },
      { id: 'timeseries', label: D.t('viz.charttype.timeseries'), icon: 'trending-up', mark: 'line', channels: ['x', 'y', 'color', 'facet'], x: 'time', y: 'measure', aggregate: 'sum' },
      { id: 'smallmultiples', label: D.t('viz.charttype.smallmultiples'), icon: 'layout-grid', mark: 'line', channels: ['x', 'y', 'color', 'facet'], x: 'time', y: 'measure', aggregate: 'sum' },
      { id: 'area', label: D.t('viz.charttype.area'), icon: 'chart-area', mark: 'area', channels: ['x', 'y', 'color', 'facet'], x: 'time', y: 'measure', aggregate: 'sum' },
      { id: 'point', label: D.t('viz.charttype.point'), icon: 'chart-scatter', mark: 'point', channels: ['x', 'y', 'color', 'size', 'facet'], x: 'measure', y: 'measure', aggregate: 'none' },
      { id: 'histogram', label: D.t('viz.charttype.histogram'), icon: 'chart-column', mark: 'bar', channels: ['x', 'color', 'facet'], x: 'measure', y: 'count', aggregate: 'count' },
      { id: 'heatmap', label: D.t('viz.charttype.heatmap'), icon: 'grid-2x2', mark: 'rect', channels: ['x', 'y', 'color'], x: 'category', y: 'category', aggregate: 'sum' },
      { id: 'boxplot', label: D.t('viz.charttype.boxplot'), icon: 'chart-candlestick', mark: 'boxplot', channels: ['x', 'y', 'color'], x: 'category', y: 'measure', aggregate: 'none' },
      { id: 'pie', label: D.t('viz.charttype.pie'), icon: 'chart-pie', mark: 'arc', channels: ['x', 'y'], x: 'category', y: 'measure', aggregate: 'sum' },
      // Choropleth map: x holds the geometry column (GeoJSON or WKT text), y a label, color the value.
      { id: 'map', label: D.t('viz.charttype.map'), icon: 'globe', mark: 'geoshape', geo: true, channels: ['x', 'y', 'color'], x: 'geometry', y: 'label', aggregate: 'none' },
      // Point map: x/y hold longitude/latitude (or SWEREF 99 TM metres), size and color values, facet a
      // label for the tooltip; drawn over the bundled county or municipality boundaries (state.basemap).
      { id: 'pointmap', label: D.t('viz.charttype.pointmap'), icon: 'map-pin', mark: 'circle', geo: true, points: true, channels: ['x', 'y', 'color', 'size', 'facet'], x: 'longitude', y: 'latitude', aggregate: 'none' },
    ];
    // Longitude span within which the SWEREF 99 TM-like transverse Mercator about 15°E looks right.
    const TM_LON_RANGE = [-25, 55];

    function fieldType(column) {
      if (!column) return 'nominal';
      if (column.type === 'integer' || column.type === 'number') return 'quantitative';
      if (column.type === 'date' || column.type === 'datetime') return 'temporal';
      return 'nominal';
    }
    function typeOf(id) { return CHART_TYPES.find((c) => c.id === id) || CHART_TYPES[0]; }
    function channel(column, overrides) { return column ? Object.assign({ field: column.name, type: fieldType(column), aggregate: 'none', bin: false, timeUnit: '', sort: '', title: '', format: '' }, overrides || {}) : null; }

    /** Pick a first column of a kind: category (text/boolean), measure (numeric), time (date), geometry, label, longitude, latitude, any. */
    function pick(columns, kind, used = []) {
      const free = columns.filter((c) => !used.includes(c.name));
      const by = (pred) => free.find(pred) || columns.find(pred) || null;
      const numeric = (c) => c.type === 'integer' || c.type === 'number';
      const yearLike = (c) => /^(ar|år|year|period|manad|månad|vecka|kvartal|jahr|baujahr|monat|woche|quartal|zeitraum)$/i.test(c.name);
      const idLike = (c) => /^(fid|id|rowid|objectid|gid|ogc_fid)$/i.test(c.name);
      const codeLike = (c) => /kod$|code$|_id$|^id$|nr\.?$|nummer$|schlüssel$/i.test(c.name);
      if (kind === 'measure') return by((c) => numeric(c) && !yearLike(c) && !idLike(c)) || by((c) => numeric(c) && !yearLike(c)) || by(numeric);
      if (kind === 'time') return by((c) => c.type === 'date' || c.type === 'datetime') || by((c) => /^(ar|år|year|tid|period|manad|månad|jahr|zeit|monat|zeitraum|datum)$/i.test(c.name)) || by((c) => c.type === 'text');
      if (kind === 'category') return by((c) => c.type === 'text' || c.type === 'boolean') || by((c) => c.type === 'integer');
      if (kind === 'geometry') return by((c) => c.type === 'text' && /^(geometry|geom|wkt|shape|the_geom|geometri)$/i.test(c.name)) || by((c) => c.type === 'text' && /geom|wkt/i.test(c.name));
      // Labels: a name column first (kommun before kommunkod), then any text column that is not a code or geometry.
      if (kind === 'label') return by((c) => c.type === 'text' && /^(namn|name|kommun|kommunnamn|lan|län|lansnamn|länsnamn|region|regionnamn|omrade|område|station|stationsnamn|plats|ort|bezeichnung|gemeinde|gemeindename|kreis|landkreis|bundesland|stadt|gebiet|standort)$/i.test(c.name)) || by((c) => c.type === 'text' && !codeLike(c) && /namn|name|kommun|region|lan|län|omrade|område|station|plats|ort|bezeichnung|gemeinde|kreis|bundesland|stadt|gebiet/i.test(c.name)) || by((c) => c.type === 'text' && !codeLike(c) && !/geom|wkt|shape/i.test(c.name)) || by((c) => c.type === 'text' && !/geom|wkt|shape/i.test(c.name));
      if (kind === 'longitude') return by((c) => numeric(c) && /^(lon|long|lng|longitude|longitud|x|e|east|easting|ost|öst|x_koord|xkoord|lon_wgs84|longitude_wgs84|längengrad|ostwert|rechtswert)$/i.test(c.name)) || by((c) => numeric(c) && /lon|long|east|(?<!\p{L})[öo]st/iu.test(c.name) && !/lat/i.test(c.name));
      if (kind === 'latitude') return by((c) => numeric(c) && /^(lat|latitude|latitud|y|n|north|northing|nord|y_koord|ykoord|lat_wgs84|latitude_wgs84|breitengrad|nordwert|hochwert)$/i.test(c.name)) || by((c) => numeric(c) && /lat|north|nord/i.test(c.name));
      return free[0] || columns[0] || null;
    }

    /** Fresh builder state for a chart type and a dataset's columns. */
    function defaultState(typeId, columns) {
      const type = typeOf(typeId);
      const x = pick(columns, type.x);
      const state = {
        type: type.id, x: channel(x), y: null, color: null, size: null, facet: null, facetColumns: 3,
        stack: 'zero', labels: false, points: false, interpolate: 'linear', title: '', subtitle: '', width: 0, height: 360, legend: 'right', colorScheme: 'auto', maxRows: 50000, filters: [], yFormat: '', xFormat: '',
      };
      if (type.geo) {
        if (type.points) {
          const y = pick(columns, 'latitude', x ? [x.name] : []);
          state.y = channel(y);
          const used = [x && x.name, y && y.name].filter(Boolean);
          const size = pick(columns, 'measure', used);
          state.size = size && !used.includes(size.name) ? channel(size, { aggregate: 'none' }) : null;
          state.facet = channel(pick(columns, 'label'));
          state.basemap = 'lan';
          state.height = 480;
          return state;
        }
        state.y = channel(pick(columns, 'label', x ? [x.name] : []));
        state.color = channel(pick(columns, 'measure'), { aggregate: 'none' });
        state.height = 480;
        return state;
      }
      if (type.y === 'count') state.y = { field: null, type: 'quantitative', aggregate: 'count', bin: false, timeUnit: '', sort: '', title: '', format: '' };
      else state.y = channel(pick(columns, type.y, x ? [x.name] : []), { aggregate: type.aggregate });
      if (type.id === 'histogram' && state.x) { state.x.bin = true; }
      if (type.id === 'heatmap') { state.y = channel(pick(columns, 'category', x ? [x.name] : [])); state.color = channel(pick(columns, 'measure'), { aggregate: 'sum' }); }
      if ((type.id === 'line' || type.id === 'timeseries' || type.id === 'smallmultiples') && state.x && state.x.type === 'quantitative' && /^(ar|år|year|jahr|baujahr)$/i.test(state.x.field)) state.x.type = 'ordinal';
      // Time series: one line per series, or one small chart per series with room for a line each.
      if (type.id === 'timeseries') { state.points = true; state.color = channel(pick(columns, 'category', [state.x && state.x.field, state.y && state.y.field].filter(Boolean))); }
      if (type.id === 'smallmultiples') { state.facet = channel(pick(columns, 'category', [state.x && state.x.field, state.y && state.y.field].filter(Boolean))); state.height = 160; state.facetColumns = 3; state.legend = 'none'; }
      return state;
    }

    /**
     * Whether a channel says something in another chart type: a histogram counts a number, a box plot spreads a number over a
     * category, a heatmap crosses two categories or dates and colours by a measure, and the rest measure a number on Y.
     */
    function fits(to, key, ch) {
      const number = ch.type === 'quantitative';
      if (key === 'x') return to.id === 'histogram' ? number : to.id === 'boxplot' ? ch.type === 'nominal' || ch.type === 'ordinal' : to.id !== 'heatmap' || !number;
      if (key === 'y') return to.id === 'heatmap' ? !number : number || isAggregated(ch);
      if (key === 'color') return to.id === 'heatmap' ? number : !number || to.mark === 'bar' && to.id !== 'histogram' || to.mark === 'point' || !!to.geo;
      return true;
    }
    /** Change chart type while keeping the channels that fit it; the others get the new type's own choice. */
    function switchType(state, typeId, columns) {
      const next = defaultState(typeId, columns);
      const from = typeOf(state.type); const to = typeOf(typeId);
      for (const key of ['x', 'y', 'color', 'facet', 'size']) {
        // Maps give x, y and facet other meanings (geometry, coordinates, label), so those start fresh.
        if ((from.geo || to.geo) && from.id !== to.id && (key === 'x' || key === 'y' || key === 'facet')) continue;
        const ch = state[key];
        if (!ch || !to.channels.includes(key) || !columns.some((c) => c.name === ch.field) || !fits(to, key, ch)) continue;
        // A histogram's intervals are its own: another type starts from its own category, and points from the number itself.
        if (key === 'x' && from.id === 'histogram' && from.id !== to.id && to.mark !== 'point') continue;
        next[key] = Object.assign({}, ch);
        if (from.id === to.id) continue;
        if (key === 'x') next.x.bin = false;
        if (key === 'y' && to.aggregate === 'none') next.y.aggregate = 'none';
        else if (key === 'y' && from.aggregate === 'none' && !isAggregated(ch)) next.y.aggregate = to.aggregate;
        if (key === 'color' && to.id === 'heatmap' && !isAggregated(ch)) next.color.aggregate = 'sum';
      }
      if (to.id === 'heatmap' && next.x && next.y && next.x.field === next.y.field) next.y = channel(pick(columns, 'category', [next.x.field]));
      if (typeId === 'histogram') { next.y = { field: null, type: 'quantitative', aggregate: 'count', bin: false, timeUnit: '', sort: '', title: '', format: '' }; if (next.x) next.x.bin = true; }
      for (const key of ['title', 'subtitle', 'filters', 'width', 'height', 'legend', 'maxRows', 'stack']) next[key] = state[key];
      return next;
    }

    /**
     * The calculation a column gets as a channel: the one chosen for the number it had before, else the chart type's own (a sum over
     * the bars) for a value and none for the rest. What a text had, none, says nothing about a number (G586).
     * @param {string} typeId @param {string} key @param {any} col @param {any} [was] the channel before
     */
    function aggregateFor(typeId, key, col, was) {
      const type = typeOf(typeId);
      if (fieldType(col) !== 'quantitative') return 'none';
      if (was && was.type === 'quantitative' && was.aggregate) return was.aggregate;
      return key === 'y' || (key === 'color' && type.id === 'heatmap') ? type.aggregate || 'none' : 'none';
    }
    function isAggregated(ch) { return !!(ch && ch.aggregate && ch.aggregate !== 'none'); }
    function needsRawRows(state) {
      const type = typeOf(state.type);
      if (type.geo) return true;
      if (type.mark === 'boxplot' || type.mark === 'point') return true;
      const chans = ['x', 'y', 'color', 'size', 'facet'].map((k) => state[k]).filter(Boolean);
      if (chans.some((c) => c.bin || c.timeUnit)) return true;
      if (chans.some((c) => c.aggregate === 'median')) return true;
      const measures = chans.filter((c) => c.type === 'quantitative' && c.field);
      return !measures.length || measures.some((c) => !isAggregated(c));
    }

    /** The name of a count beside the columns, none of theirs. @param {any[]} columns */
    const countName = (columns) => { let name = 'antal'; while ((columns || []).some((c) => c.name === name)) name = '_' + name; return name; };

    /**
     * Data request for viz/data. Aggregates in SQL when the chart only needs aggregated measures and
     * the dataset is larger than maxRows.
     */
    function dataRequest(state, columns, total) {
      const fields = Array.from(new Set(['x', 'y', 'color', 'size', 'facet'].map((k) => state[k] && state[k].field).filter(Boolean)));
      const base = { filters: state.filters || [], limit: state.maxRows || 50000 };
      if (total <= (state.maxRows || 50000) || needsRawRows(state)) return Object.assign(base, { fields });
      const groupBy = []; const aggregates = []; const aliases = {};
      for (const key of ['x', 'y', 'color', 'size', 'facet']) {
        const ch = state[key];
        if (!ch) continue;
        if (isAggregated(ch)) { const as = ch.aggregate === 'count' && !ch.field ? countName(columns) : `${ch.aggregate}_${ch.field}`; aggregates.push({ field: ch.field, fn: ch.aggregate, as }); aliases[key] = as; }
        else if (ch.field && !groupBy.includes(ch.field)) groupBy.push(ch.field);
      }
      return Object.assign(base, { groupBy, aggregates, aliases });
    }

    /**
     * The grid of small charts a state draws over its rows, or null: how many stand beside each other and in how many rows.
     * @param {any} state @param {any[]} [rows] @returns {{cols: number, rows: number}|null}
     */
    function panels(state, rows) {
      if (!state || !state.facet || !state.facet.field || typeOf(state.type).geo || !typeOf(state.type).channels.includes('facet')) return null;
      const wanted = Math.max(1, Number(state.facetColumns) || 3);
      const n = rows && rows.length ? new Set(rows.map((r) => r[state.facet.field])).size : wanted;
      const cols = Math.min(wanted, n);
      return { cols, rows: Math.ceil(n / cols) };
    }
    /** The size of one small chart in a grid: a share of the frame the whole picture has, else its own size. viz/render measures and corrects it. */
    function panelSize(state, grid, data) {
      const legend = state.color && state.legend !== 'none' && (state.legend || 'right') === 'right' ? 110 : 0;
      return {
        width: data.width !== undefined ? Math.max(80, Math.floor((data.width - 70 - legend) / grid.cols) - 20) : (state.width > 0 ? state.width : 260),
        height: data.height !== undefined ? Math.max(60, Math.floor((data.height - 60) / grid.rows) - 45) : (state.height || 360),
      };
    }
    /** Layers in small charts: Vega-Lite takes the division outside the layers, and drops it without a word inside them. */
    function layeredPanels(spec, enc) {
      const { facet, ...shared } = enc; const { columns, ...field } = facet;
      const strip = (l) => { if (!l.encoding || !l.encoding.facet) return l; const { facet: _f, ...rest } = l.encoding; return Object.assign({}, l, { encoding: rest }); };
      spec.spec = { width: spec.width, height: spec.height, layer: spec.layer.map(strip) };
      if (spec.encoding) spec.spec.encoding = shared;
      spec.facet = field; spec.columns = columns;
      for (const k of ['width', 'height', 'layer', 'encoding']) delete spec[k];
      return spec;
    }

    /** A column's name as a field in Vega-Lite, where a dot, a bracket or a quote in it otherwise leads into the value (Pop. 2024, Yta [m2]). @param {any} name */
    const path = (name) => String(name).replace(/[\\.[\]'"]/g, '\\$&');
    /** The column's name again. @param {any} field */
    const plain = (field) => String(field).replace(/\\([\\.[\]'"])/g, '$1');
    function encode(ch, options = {}) {
      if (!ch) return null;
      const out = { type: ch.type };
      if (ch.field) out.field = path(ch.field);
      if (options.alias) { out.field = path(options.alias); }
      else if (isAggregated(ch)) out.aggregate = ch.aggregate === 'mean' ? 'mean' : ch.aggregate;
      if (ch.aggregate === 'count' && !ch.field && !options.alias) { delete out.field; out.aggregate = 'count'; }
      if (ch.bin) out.bin = typeof ch.bin === 'object' ? ch.bin : { maxbins: 30 };
      if (ch.timeUnit && ch.type === 'temporal') out.timeUnit = ch.timeUnit;
      if (ch.sort) out.sort = ch.sort;
      // Swedish axis titles instead of Vega-Lite's "Sum of x" / "x (binned)".
      const title = ch.title || (isAggregated(ch) ? aggregateTitle(ch) : (ch.bin || path(ch.field) !== String(ch.field) ? ch.field : undefined));
      if (title) out.title = title;
      if (ch.format) out.axis = Object.assign(out.axis || {}, { format: ch.format });
      return out;
    }
    function aggregateTitle(ch) {
      const names = Object.fromEntries(['sum', 'mean', 'median', 'min', 'max', 'count', 'distinct'].map((a) => [a, D.t('viz.aggname.' + a)]));
      return ch.field ? `${names[ch.aggregate] || ch.aggregate} ${ch.field}` : (names[ch.aggregate] || ch.aggregate);
    }

    /**
     * Projection for longitude/latitude data: transverse Mercator when the data lies within Europe, about the
     * central meridian of the national grid where the data lies (9°E as UTM 32 in Denmark, 15°E as SWEREF 99 TM
     * and UTM 33 in Sweden and Norway, 27°E as TM35FIN in Finland), Mercator elsewhere.
     * @param {{minX: number, maxX: number}|null} b bounds of the data in degrees
     */
    function lonLatProjection(b) {
      if (b && (b.minX < TM_LON_RANGE[0] || b.maxX > TM_LON_RANGE[1])) return { type: 'mercator' };
      const mid = b ? (b.minX + b.maxX) / 2 : 15;
      return { type: 'transverseMercator', rotate: [mid < 11 ? -9 : mid > 21 ? -27 : -15, 0, 0] };
    }

    /** Id of the bundled boundary layer a state draws under its points, or null. */
    function basemapOf(state) {
      const type = typeOf(state && state.type);
      return type.points && state.basemap && state.basemap !== 'none' ? state.basemap : null;
    }

    /**
     * Geometry as a GeoJSON Feature. Vega fits the projection with its geojson transform, which expects
     * Feature objects; bare geometries draw but leave the fit empty (every path becomes NaN).
     */
    function feature(geometry) { return geometry && geometry.type === 'Feature' ? geometry : { type: 'Feature', properties: {}, geometry }; }

    /** Layered spec for a point map: bundled boundaries underneath, one circle per row on top. */
    function pointMapSpec(state, data, spec) {
      const tokens = theme.tokens();
      const lonField = state.x && state.x.field; const latField = state.y && state.y.field;
      const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
      let values = null; let b = null;
      if (data.values) {
        const rows = lonField && latField ? data.values.filter((r) => Number.isFinite(num(r[lonField])) && Number.isFinite(num(r[latField]))) : [];
        // Metres (SWEREF 99 TM) become degrees so that the points and the boundaries share one projection.
        const projected = rows.some((r) => Math.abs(num(r[lonField])) > 180 || Math.abs(num(r[latField])) > 90);
        values = rows.map((r) => { let lon = num(r[lonField]); let lat = num(r[latField]); if (projected) [lon, lat] = geo.swerefToWgs84(lon, lat); return Object.assign({}, r, { __lon: lon, __lat: lat }); });
        b = geo.bounds(values.map((v) => ({ coordinates: [v.__lon, v.__lat] })));
      }
      const layers = [];
      const basemap = data.basemap || [];
      if (basemap.length) layers.push({ data: { values: basemap.map((f) => ({ geometry: feature(f.geometry), namn: f.name })) }, mark: { type: 'geoshape', fill: tokens.grid, stroke: tokens.background, strokeWidth: 0.8 }, encoding: { shape: { field: 'geometry', type: 'geojson' }, tooltip: [{ field: 'namn', type: 'nominal', title: D.t('viz.tooltip.area') }] } });
      const enc = { longitude: { field: '__lon', type: 'quantitative' }, latitude: { field: '__lat', type: 'quantitative' } };
      const legend = state.legend === 'none' ? null : { orient: state.legend || 'right' };
      const numberFormat = state.yFormat ? { format: state.yFormat } : {};
      if (state.size && state.size.field) enc.size = { field: path(state.size.field), type: 'quantitative', title: state.size.title || state.size.field, scale: { range: [16, 900], zero: true }, legend: legend ? Object.assign({}, legend, numberFormat) : null };
      if (state.color && state.color.field) {
        const color = { field: path(state.color.field), type: state.color.type, title: state.color.title || state.color.field, legend: legend ? Object.assign({}, legend, state.color.type === 'quantitative' ? numberFormat : {}) : null };
        if (color.type === 'quantitative' || state.colorScheme === 'sequential') color.scale = { scheme: 'dataspatium-seq' };
        if (state.colorScheme === 'diverging') color.scale = { scheme: 'dataspatium-div' };
        enc.color = color;
      }
      const tips = [];
      if (state.facet && state.facet.field) tips.push({ field: path(state.facet.field), type: 'nominal', title: state.facet.title || state.facet.field });
      for (const key of ['color', 'size']) {
        const ch = state[key];
        if (ch && ch.field && !tips.some((tp) => tp.field === path(ch.field))) tips.push(Object.assign({ field: path(ch.field), type: ch.type, title: ch.title || ch.field }, ch.type === 'quantitative' ? numberFormat : {}));
      }
      if (tips.length) enc.tooltip = tips;
      const pointLayer = { mark: { type: 'circle', opacity: 0.85, stroke: tokens.background, strokeWidth: 0.5, size: 60 }, encoding: enc };
      if (values) pointLayer.data = { values };
      else pointLayer.transform = [{ calculate: `toNumber(datum[${JSON.stringify(lonField || '')}])`, as: '__lon' }, { calculate: `toNumber(datum[${JSON.stringify(latField || '')}])`, as: '__lat' }];
      layers.push(pointLayer);
      spec.layer = layers;
      if (values) delete spec.data;
      spec.height = data.height !== undefined ? data.height : (state.height || 480);
      spec.projection = lonLatProjection(b);
      return spec;
    }

    /**
     * Vega-Lite spec from a builder state.
     * @param {any} state @param {Array<{name: string, type: string}>} columns
     * @param {{values?: any[], name?: string, aliases?: Record<string, string>, width?: number, height?: number, basemap?: any[]}} [data]
     */
    function toSpec(state, columns, data = {}) {
      const type = typeOf(state.type);
      const aliases = data.aliases || {};
      const spec = { $schema: SCHEMA, data: data.values ? { values: data.values } : { name: data.name || 'table' }, width: data.width !== undefined ? data.width : (state.width > 0 ? state.width : 'container'), height: data.height !== undefined ? data.height : (state.height || 360) };
      if (state.title) spec.title = state.subtitle ? { text: state.title, subtitle: state.subtitle } : state.title;
      const enc = {};
      if (type.geo && type.points) return pointMapSpec(state, data, spec);
      if (type.geo) {
        // Geometry arrives as GeoJSON or WKT text; parse it into Features and let Vega-Lite draw them with
        // geoshape. Projected coordinates (SWEREF99 TM metres) are drawn as-is, longitude/latitude through
        // a transverse Mercator.
        const geomField = state.x && state.x.field;
        const geometries = geomField ? (data.values || []).map((row) => geo.parseGeometry(row[geomField])) : [];
        const values = geomField ? (data.values || []).map((row, i) => Object.assign({}, row, { [geomField]: geometries[i] ? feature(geometries[i]) : null })).filter((row) => row[geomField]) : (data.values || []);
        spec.data = data.values ? { values } : { name: data.name || 'table' };
        spec.height = data.height !== undefined ? data.height : (state.height || 480);
        spec.projection = geo.isProjected(geometries) ? { type: 'identity', reflectY: true } : lonLatProjection(geo.bounds(geometries));
        spec.mark = { type: 'geoshape', stroke: theme.tokens().background, strokeWidth: 0.6 };
        if (geomField) enc.shape = { field: path(geomField), type: 'geojson' };
        if (state.color && state.color.field) {
          const color = encode(state.color, { alias: aliases.color });
          color.scale = { scheme: state.colorScheme === 'diverging' ? 'dataspatium-div' : 'dataspatium-seq' };
          color.legend = state.legend === 'none' ? null : Object.assign({ orient: state.legend || 'right' }, state.yFormat ? { format: state.yFormat } : {});
          enc.color = color;
        }
        const tips = [];
        if (state.y && state.y.field) tips.push({ field: path(state.y.field), type: 'nominal', title: state.y.title || state.y.field });
        if (state.color && state.color.field) tips.push(Object.assign({ field: path(state.color.field), type: state.color.type, title: state.color.title || state.color.field }, state.yFormat ? { format: state.yFormat } : {}));
        if (tips.length) enc.tooltip = tips;
        spec.encoding = enc;
        return spec;
      }
      const grid = panels(state, data.values);
      if (grid) Object.assign(spec, panelSize(state, grid, data));
      const x = encode(state.x, { alias: aliases.x }); const y = encode(state.y, { alias: aliases.y });
      // A heatmap's dates are cells beside each other, one per day when no other step is chosen.
      if (type.id === 'heatmap') for (const e of [x, y]) if (e && e.type === 'temporal') { e.type = 'ordinal'; if (!e.timeUnit) { e.timeUnit = 'yearmonthdate'; e.axis = Object.assign({ format: '%-d %b %Y' }, e.axis || {}); } if (!e.title) e.title = e.field; }
      if (type.id === 'pie') {
        spec.mark = { type: 'arc', innerRadius: state.donut ? 60 : 0 };
        if (y) enc.theta = Object.assign(y, { stack: true });
        if (x) enc.color = Object.assign(x, { legend: { title: state.x.title || state.x.field } });
        if (state.labels && y) spec.layer = undefined;
      } else {
        const markDef = { type: type.mark };
        if (type.mark === 'line') { markDef.interpolate = state.interpolate || 'linear'; if (state.points) markDef.point = true; }
        if (type.mark === 'area') { markDef.interpolate = state.interpolate || 'linear'; markDef.line = true; }
        if (type.mark === 'boxplot') markDef.extent = 'min-max';
        spec.mark = markDef;
        const horizontal = !!type.horizontal;
        if (x) {
          if (x.type === 'nominal' && !x.sort && (type.mark === 'bar') && y && isAggregated(state.y)) x.sort = horizontal ? '-x' : '-y';
          // "By value" names the value axis, which is x once a horizontal chart has swapped the axes.
          else if (horizontal && (x.sort === '-y' || x.sort === 'y')) x.sort = x.sort === '-y' ? '-x' : 'x';
          enc[horizontal ? 'y' : 'x'] = x;
        }
        if (y) {
          if ((type.mark === 'bar' || type.mark === 'area') && state.color && state.stack) y.stack = state.stack === 'normalize' ? 'normalize' : (state.stack === 'none' ? null : 'zero');
          if (state.y.aggregate === 'count' && y.stack !== 'normalize') y.axis = Object.assign({ tickMinStep: 1 }, y.axis || {}); // no half elements on the axis
          if (state.yFormat) y.axis = Object.assign(y.axis || {}, { format: state.yFormat });
          enc[horizontal ? 'x' : 'y'] = y;
        }
        if (state.xFormat && x) x.axis = Object.assign(x.axis || {}, { format: state.xFormat });
        if (state.color) {
          const color = encode(state.color, { alias: aliases.color });
          if (color.type === 'quantitative' || state.colorScheme === 'sequential') color.scale = { scheme: 'dataspatium-seq' };
          if (state.colorScheme === 'diverging') color.scale = { scheme: 'dataspatium-div' };
          if (state.legend === 'none') color.legend = null;
          enc.color = color;
        }
        if (state.size && type.channels.includes('size')) enc.size = encode(state.size, { alias: aliases.size });
        if (state.facet && type.channels.includes('facet')) { enc.facet = Object.assign(encode(state.facet, { alias: aliases.facet }), { columns: state.facetColumns || 3 }); }
        applyAxes(state, type, enc, markDef, horizontal);
        if (!horizontal && !grid && !isNum(state.labelAngle)) lieDown(enc.x, data.values, spec.width);
        if (state.labels && type.mark === 'bar' && y) {
          const text = Object.assign({}, y); delete text.axis; delete text.stack; delete text.scale;
          spec.layer = [{ mark: markDef }, labelLayer(state, enc, horizontal, Object.assign(text, { format: state.yFormat || ',.0f' }))];
          delete spec.mark;
        }
        // Reference and trend lines are layers of their own; the chart's encoding then moves into its layers.
        const extras = guideLayers(state, type, enc, horizontal);
        if (extras.length) {
          spec.layer = (spec.layer || [{ mark: markDef }]).map((l) => Object.assign({}, l, { encoding: Object.assign({}, enc, l.encoding || {}) })).concat(extras);
          delete spec.mark;
          return enc.facet ? layeredPanels(spec, enc) : spec;
        }
      }
      spec.encoding = enc;
      return enc.facet && spec.layer ? layeredPanels(spec, enc) : spec;
    }
    /**
     * The values as text: over a bar in the text colour, and in the middle of each part of a stacked bar, light or dark by what
     * is read best on the part's own colour.
     */
    function labelLayer(state, enc, horizontal, text) {
      const tokens = theme.tokens(); const value = horizontal ? 'x' : 'y'; const category = enc[horizontal ? 'y' : 'x'];
      const color = enc.color && enc.color.type !== 'quantitative' ? enc.color.field : null;
      const encoding = { text: { condition: Object.assign({ test: labelFits(value, category, text) }, text), value: '' }, color: { value: tokens.text } };
      if (color) encoding.detail = { field: color, type: 'nominal' };
      // Rows that are not calculated stand over each other in a bar that is not stacked: only a bar of one row has a number.
      const parts = color && enc[value].stack && !(category && category.field === color); const alone = !parts && !text.aggregate && category && category.field && ['nominal', 'ordinal'].includes(category.type) && !category.bin;
      const rows = alone ? { transform: [{ joinaggregate: [{ op: 'count', as: '__bar_rows' }], groupby: [...new Set([category.field, color, enc.facet && enc.facet.field].filter(Boolean))] }] } : {};
      if (alone) encoding.text.condition.test = `datum.__bar_rows < 2 && ${encoding.text.condition.test}`;
      if (parts) {
        const fill = `scale('color', datum[${JSON.stringify(plain(color))}])`; const [a, b] = [JSON.stringify(tokens.background), JSON.stringify(tokens.text)];
        encoding.color = { value: { expr: `contrast(${fill}, ${a}) > contrast(${fill}, ${b}) ? ${a} : ${b}` } };
        encoding[value] = Object.assign({}, enc[value], { bandPosition: 0.5 });
        return { mark: { type: 'text', align: 'center', baseline: 'middle' }, encoding };
      }
      return { ...rows, mark: { type: 'text', align: horizontal ? 'left' : 'center', baseline: horizontal ? 'middle' : 'bottom', dx: horizontal ? 4 : 0, dy: horizontal ? 0 : -4 }, encoding };
    }

    /**
     * Whether a bar's value has room (G586): a number no wider than its bar and the gap beside it, and in a bar of several parts no
     * larger than its own part, so that sixty rows in one bar are not sixty numbers over each other. A scale without bands is not asked.
     */
    function labelFits(value, category, text) {
      const axis = value === 'x' ? 'y' : 'x'; const band = category && ['nominal', 'ordinal'].includes(category.type) && !category.bin;
      const name = text.aggregate === 'count' && !text.field ? '__count' : (text.aggregate ? text.aggregate + '_' : '') + plain(text.field);
      const at = (/** @type {string} */ s) => `datum[${JSON.stringify(name + s)}]`; const wide = `6 * length(format(${at('')}, ${JSON.stringify(text.format)}))`;
      const part = `abs(scale('${value}', ${at('_end')}) - scale('${value}', ${at('_start')}))`;
      const tests = [`!(isValid(${at('_end')}) && ${part} < ${value === 'x' ? wide : 12})`];
      if (band) tests.push(value === 'x' ? `!(bandwidth('${axis}') > 0 && bandwidth('${axis}') < 9)` : `!(bandwidth('${axis}') > 0 && ${wide} > bandwidth('${axis}') * 1.25)`);
      return tests.join(' && ');
    }

    const isNum = (v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v));
    /** Vega-Lite stands the names under a chart on end, however few they are: they lie down when all have room beside each other.
     * A chart as wide as its card asks by the width it is drawn in, and of names that meet even on end some are left out (P-3235). */
    function lieDown(x, rows, width) {
      if (!x || !x.field || x.bin || x.timeUnit || !['nominal', 'ordinal'].includes(x.type) || !rows || !rows.length) return;
      const names = new Set(rows.map((r) => String(r[plain(x.field)]))); const longest = Array.from(names).reduce((n, s) => Math.max(n, s.length), 0);
      const needs = Math.ceil(names.size * (longest * 6.5 + 10)); const lies = (down, up) => ({ expr: `width >= ${needs} ? ${down} : ${up}` }); // Vega-Lite gives no alignment of its own at an angle that is asked for.
      const angle = !Number(width) ? { labelAngle: lies(0, 270), labelAlign: lies("'center'", "'right'") } : needs <= Number(width) ? { labelAngle: 0 } : {};
      x.axis = Object.assign({ labelOverlap: 'greedy' }, angle, x.axis || {});
    }
    /**
     * Axis settings from the builder: limits (domainMin/domainMax), scale type, zero baseline, label angle,
     * gridlines and mark opacity. Values outside the limits are clipped.
     */
    function applyAxes(state, type, enc, markDef, horizontal) {
      const valueEnc = enc[horizontal ? 'x' : 'y']; const catEnc = enc[horizontal ? 'y' : 'x'];
      const scale = (e, extra) => { e.scale = Object.assign(e.scale || {}, extra); };
      const axis = (e, extra) => { e.axis = Object.assign(e.axis || {}, extra); };
      let clip = false;
      if (valueEnc && valueEnc.type === 'quantitative') {
        if (isNum(state.yMin)) { scale(valueEnc, { domainMin: Number(state.yMin) }); clip = true; }
        if (isNum(state.yMax)) { scale(valueEnc, { domainMax: Number(state.yMax) }); clip = true; }
        if (state.yScale === 'log' || state.yScale === 'sqrt') scale(valueEnc, { type: state.yScale });
        if (state.yZero === false || state.yScale === 'log') scale(valueEnc, { zero: false });
      }
      if (catEnc && catEnc.type === 'quantitative') {
        if (isNum(state.xMin)) { scale(catEnc, { domainMin: Number(state.xMin) }); clip = true; }
        if (isNum(state.xMax)) { scale(catEnc, { domainMax: Number(state.xMax) }); clip = true; }
      }
      if (catEnc && isNum(state.labelAngle)) axis(catEnc, { labelAngle: Number(state.labelAngle) });
      if (state.grid === false) { if (valueEnc) axis(valueEnc, { grid: false }); if (catEnc) axis(catEnc, { grid: false }); }
      if (clip) markDef.clip = true;
      if (isNum(state.opacity) && ['point', 'circle', 'area', 'bar'].includes(type.mark)) markDef.opacity = Math.max(0.05, Math.min(1, Number(state.opacity)));
    }

    /** A reference line at a value (with its text) and a trend line (linear regression or loess) for points and lines. */
    function guideLayers(state, type, enc, horizontal) {
      const out = [];
      const valueEnc = enc[horizontal ? 'x' : 'y']; const catEnc = enc[horizontal ? 'y' : 'x'];
      if (!valueEnc) return out;
      const tokens = theme.tokens();
      if (isNum(state.refValue)) {
        const at = { [horizontal ? 'x' : 'y']: { datum: Number(state.refValue) } };
        // The rows as one, or the line and its text are drawn once for every row, on top of each other.
        const once = [{ aggregate: [{ op: 'count', as: '_n' }], groupby: [] }];
        out.push({ transform: once, mark: { type: 'rule', color: tokens.text, strokeDash: [5, 4], strokeWidth: 1.5 }, encoding: at });
        if (state.refLabel) {
          out.push({
            transform: once,
            mark: { type: 'text', color: tokens.text, align: horizontal ? 'left' : 'right', baseline: 'bottom', dx: horizontal ? 4 : -4, dy: -4 },
            encoding: Object.assign({ text: { value: String(state.refLabel) } }, horizontal ? { y: { value: 0 } } : { x: { value: 'width' } }, at),
          });
        }
      }
      if (state.trend && state.trend !== 'none' && (type.mark === 'point' || type.mark === 'line') && catEnc && catEnc.type === 'quantitative' && catEnc.field && valueEnc.field && !valueEnc.aggregate) {
        const transform = state.trend === 'loess' ? { loess: valueEnc.field, on: catEnc.field } : { regression: valueEnc.field, on: catEnc.field, method: 'linear' };
        if (path(plain(catEnc.field)) !== plain(catEnc.field) || path(plain(valueEnc.field)) !== plain(valueEnc.field)) transform.as = [plain(catEnc.field), plain(valueEnc.field)];
        const groupColor = enc.color && enc.color.field && enc.color.type !== 'quantitative';
        if (groupColor) transform.groupby = [enc.color.field];
        out.push({
          mark: { type: 'line', strokeDash: [6, 3], strokeWidth: 2, color: groupColor ? undefined : tokens.text },
          transform: [transform],
          encoding: Object.assign({ x: { field: catEnc.field, type: 'quantitative' }, y: { field: valueEnc.field, type: 'quantitative' } }, groupColor ? { color: { field: enc.color.field, type: enc.color.type } } : {}),
        });
      }
      return out;
    }

    /** True when the first coordinate cannot be longitude/latitude (projected metres, e.g. SWEREF99 TM). */
    function isProjected(values, field) { return geo.isProjected((values || []).map((row) => { const g = row && field ? row[field] : null; return g && g.type === 'Feature' ? g.geometry : g; })); }

    /** Problems in the state the user should fix before rendering. */
    function validate(state) {
      const type = typeOf(state.type);
      const problems = [];
      if (type.geo) {
        if (type.points) {
          if (!state.x || !state.x.field || !state.y || !state.y.field) problems.push(D.t('viz.problem.lonlat'));
          return problems;
        }
        if (!state.x || !state.x.field) problems.push(D.t('viz.problem.geometry'));
        if (!state.color || !state.color.field) problems.push(D.t('viz.problem.value'));
        return problems;
      }
      if (!state.x || !state.x.field) problems.push(D.t('viz.problem.x'));
      // A count needs no column: how many rows each value has.
      if (type.y !== 'count' && (!state.y || (!state.y.field && state.y.aggregate !== 'count'))) problems.push(D.t('viz.problem.y'));
      if (type.id === 'boxplot' && state.y && state.y.field && state.y.type !== 'quantitative') problems.push(D.t('viz.problem.number'));
      if (type.id === 'heatmap' && (!state.color || !state.color.field)) problems.push(D.t('viz.problem.color'));
      // The least above the most would turn the axis round (applyAxes sets them on an axis of numbers only).
      const wrong = (ch, low, high) => !!ch && ch.type === 'quantitative' && isNum(low) && isNum(high) && Number(low) >= Number(high);
      if (type.mark !== 'arc' && wrong(state.y, state.yMin, state.yMax)) problems.push(D.t('viz.problem.limits.y'));
      if (wrong(state.x, state.xMin, state.xMax)) problems.push(D.t('viz.problem.limits.x'));
      return problems;
    }

    return { CHART_TYPES, AGGREGATES, TIME_UNITS, NUMBER_FORMATS: locale.NUMBER_FORMATS, fieldType, typeOf, channel, defaultState, switchType, panels, toSpec, dataRequest, needsRawRows, validate, aggregateFor, isAggregated, isNum, isProjected, lonLatProjection, basemapOf, feature };
  });
})();
