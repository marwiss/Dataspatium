// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One entry point to render any saved chart (Vega-Lite, D3 template, R or Python script) on screen or to
 * SVG/PNG/PDF blobs. Used by Visualisera, Exportera and the batch runner. Code charts (viz/code-charts) are
 * exported headless through their engines; on screen they are drawn by their panels.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/render', ['viz/vega-builder', 'viz/vega-render', 'viz/d3-templates', 'viz/data', 'viz/export', 'viz/theme', 'data/boundaries', 'data/datasets', 'viz/leaflet', 'viz/ol-map', 'viz/graph-draw', 'viz/model-draw', 'platform/tier', 'viz/pictures', 'data/credit'], (builder, vegaRender, d3t, vizData, vizExport, theme, basemaps, datasets, leaflet, olMap, graphDraw, modelDraw, tier, pictures, credit) => {
    /** Data for a Vega chart: rows plus the spec built for them. */
    async function prepareVega(chart, options = {}) {
      const meta = await datasets.get(chart.datasetId);
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      const v = chart.vega || {};
      const columns = await vizData.columnsOf(chart.datasetId, v.table);
      if (v.customSpec) {
        const spec = ownSpec(v.customSpec);
        const fields = v.state ? undefined : [];
        const data = await vizData.fetchRows(chart.datasetId, { table: v.table, fields, filters: ((v.state && v.state.filters) || []).concat(options.extraFilters || []), listId: v.state && v.state.listId, limit: (v.state && v.state.maxRows) || 50000 });
        spec.data = { values: data.rows };
        if (options.width !== undefined && spec.width === 'container') spec.width = options.width;
        if (options.titleSuffix) addTitle(spec, options.titleSuffix);
        return { spec, data, columns, meta };
      }
      const state = Object.assign({}, v.state || builder.defaultState(v.type || 'bar', columns), options.extraFilters ? { filters: ((v.state && v.state.filters) || []).concat(options.extraFilters) } : {});
      const request = builder.dataRequest(state, columns, meta.rowCount || 0);
      if (state.listId) request.listId = state.listId;
      if (v.table) request.table = v.table;
      const data = await vizData.fetchRows(chart.datasetId, request);
      // Point maps draw over bundled county or municipality boundaries.
      const basemapId = builder.basemapOf(state);
      const basemap = basemapId ? await basemaps.features(basemapId) : undefined;
      const spec = builder.toSpec(state, columns, { values: data.rows, aliases: request.aliases, width: options.width, height: options.height, basemap });
      // A chart with a frame of its own height keeps its axes and labels inside it; facets size themselves.
      if (options.marked) markValue(spec, options.marked);
      if (options.fit && !builder.panels(state, data.rows) && Number(spec.width) && Number(spec.height)) spec.autosize = { type: 'fit', contains: 'padding' };
      if (options.titleSuffix) addTitle(spec, options.titleSuffix);
      return { spec, data, columns, meta, state };
    }

    /** What a chart of a group is of, last in its title. */
    function addTitle(spec, suffix) {
      const was = spec.title;
      if (!was) spec.title = suffix.replace(/^\s*[–-]\s*/, '');
      else if (typeof was === 'string') spec.title = was + suffix;
      else spec.title = Object.assign({}, was, { text: [].concat(was.text || '').join(' ') + suffix });
    }

    /** Where a text stops being JSON: the browsers tell it each in its own way, and not always. @param {string} text @returns {number} */
    function wrongAt(text) {
      let at = 0;
      const next = () => { while (/[ \t\r\n]/.test(text[at] || '')) at++; return text[at]; };
      const token = (/** @type {RegExp} */ re) => { next(); re.lastIndex = at; const m = re.exec(text); if (m) at = re.lastIndex; return !!m; };
      const string = () => token(/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y);
      const value = () => {
        const open = next(); const close = open === '{' ? '}' : ']';
        if (open !== '{' && open !== '[') return string() || token(/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y);
        at++;
        if (next() === close) { at++; return true; }
        for (;;) {
          if (open === '{' && !(string() && token(/:/y))) return false;
          if (!value()) return false;
          if (next() === close) { at++; return true; }
          if (!token(/,/y)) return false;
        }
      };
      if (value()) next();
      return Math.min(at, text.trimEnd().length);
    }
    /** A specification written by hand; one that is not JSON is told with the line it breaks on. @param {string} text */
    function ownSpec(text) {
      let spec = null;
      try { spec = JSON.parse(text); } catch (_err) { throw new Error(D.t('viz.custom.err.line', { line: text.slice(0, wrongAt(text)).split('\n').length })); }
      if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error(D.t('viz.custom.err'));
      return spec;
    }
    /** The value chosen in a dashboard stands out in the chart it was chosen in: the other marks are faint. */
    function markValue(spec, marked) {
      const one = spec.spec || spec; const first = one.layer ? one.layer[0] : one;
      if (!first.mark || !['bar', 'arc', 'rect', 'point', 'circle'].includes(first.mark.type)) return;
      first.encoding = Object.assign({}, first.encoding, { opacity: { condition: { test: `datum[${JSON.stringify(marked.column)}] === ${JSON.stringify(marked.value)}`, value: 1 }, value: 0.3 } });
    }
    /** What is said of a chart that not every row fits in, '' when all are there. @param {any} data its rows, or what renderInto tells of them @returns {string} */
    function cutText(data) {
      const rows = data ? (Array.isArray(data.rows) ? data.rows.length : Number(data.rows)) : 0; const count = D.require('ui/i18n').formatNumber;
      return data && data.truncated && !data.aggregated && data.total > rows ? D.t('viz.cut', { rows: count(rows), total: count(data.total) }) : '';
    }
    /** A chart that the choices leave without rows says so, instead of an empty frame. */
    function someRows(prep, options, own) {
      if (((options.extraFilters && options.extraFilters.length) || (own && own.length)) && !prep.data.rows.length) throw Object.assign(new Error(D.t('viz.err.norows')), { name: 'NoRowsError' });
    }
    /** Whether an error only tells how things stand (a type the tier hides, a choice without rows) and is no fault. @param {any} err */
    const isNotice = (err) => !!err && (err.name === 'TierError' || err.name === 'NoRowsError' || err.name === 'LogScaleError' || err.name === 'LimitsError');
    /** A logarithm has no zero: stacked bars, and sums of zero or less, would vanish without a word. @param {any} view @param {any} prep */
    function logHolds(view, prep) {
      if (!prep.state || prep.state.yScale !== 'log' || !prep.data.rows.length) return;
      for (const axis of ['x', 'y']) {
        let scale = null; try { scale = view.scale(axis); } catch (_err) { /* the chart has no such axis */ }
        if (scale && scale.type === 'log' && scale.domain().some((/** @type {any} */ v) => !(v > 0))) throw Object.assign(new Error(D.t('viz.err.log')), { name: 'LogScaleError' });
      }
    }
    /** One limit alone may lie beyond every value, which turns the axis round. @param {any} view @param {any} prep */
    function limitsHold(view, prep) {
      if (!prep.state || !prep.data.rows.length || !['yMin', 'yMax', 'xMin', 'xMax'].some((key) => builder.isNum(prep.state[key]))) return;
      for (const axis of ['x', 'y']) {
        let scale = null; try { scale = view.scale(axis); } catch (_err) { /* the chart has no such axis */ }
        const ends = scale && ['linear', 'log', 'sqrt', 'pow'].includes(scale.type) ? scale.domain() : null;
        if (ends && ends[0] > ends[ends.length - 1]) throw Object.assign(new Error(D.t('viz.err.limits')), { name: 'LimitsError' });
      }
    }
    /**
     * Small charts fill the frame they stand in and never more: their titles, axes and legend are known only once drawn, so
     * what is over or lacking is measured and shared between them, and the chart is drawn once more.
     */
    async function fitPanels(emb, prep, container, options, embed) {
      const grid = prep.state && builder.panels(prep.state, prep.data.rows);
      for (let pass = 0; grid && pass < 2; pass++) {
        const canvas = container.querySelector('canvas'); const style = getComputedStyle(container);
        const room = options.width || (container.clientWidth ? container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) : 0);
        const one = prep.spec.spec || prep.spec;
        if (!canvas || !room) break;
        let dw = Math.floor((room - parseFloat(canvas.style.width)) / grid.cols);
        if (dw > 0 && prep.state.width > 0) dw = 0;
        const dh = options.height ? Math.floor((options.height - parseFloat(canvas.style.height)) / grid.rows) : 0;
        const width = Math.max(80, one.width + (dw || 0)); const height = Math.max(60, one.height + (dh || 0));
        if (Math.abs(width - one.width) <= 2 && Math.abs(height - one.height) <= 2) break;
        one.width = width; one.height = height;
        emb.finalize(); container.replaceChildren();
        emb = await embed();
      }
      return emb;
    }

    async function prepareD3(chart, options = {}) {
      const meta = await datasets.get(chart.datasetId);
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      const params = Object.assign({}, (chart.d3 && chart.d3.params) || {});
      const tpl = d3t.get(chart.d3 && chart.d3.template);
      if (!tpl) throw new Error(D.t('d3.err.unknown.short'));
      const fields = tpl.params.filter((p) => p.type === 'column' && params[p.name]).map((p) => params[p.name]);
      const data = await vizData.fetchRows(chart.datasetId, { fields, filters: ((chart.options && chart.options.filters) || []).concat(options.extraFilters || []), limit: (chart.options && chart.options.maxRows) || 200000 });
      if (options.titleSuffix) params.title = (params.title || chart.name || '') + options.titleSuffix;
      return { data, params, tpl, meta };
    }

    /**
     * Render into a container. Returns handles for export. A type of chart the tier in effect hides (platform/tier, `chart:<kind>`:
     * the map view, the 3D model, the height profile) is refused in the notice's words, here and in toBlob.
     * @returns {Promise<{kind: string, svg: () => Promise<string>, png: (scale?: number) => Promise<Blob>, finalize: Function, info: any}>}
     */
    async function renderInto(chart, container, options = {}) {
      tier.guard('chart:' + chart.kind);
      if (chart.kind === 'vega') {
        const prep = await prepareVega(chart, options);
        someRows(prep, options, prep.state && [...(prep.state.filters || []).filter((f) => f && f.field), ...(prep.state.listId ? [prep.state.listId] : [])]);
        container.replaceChildren();
        const embed = async () => {
          const made = await vegaRender.embed(container, prep.spec, { renderer: 'canvas', tooltip: true, transparent: false });
          try { logHolds(made.view, prep); limitsHold(made.view, prep); } catch (err) { made.finalize(); container.replaceChildren(); throw err; }
          return made;
        };
        const emb = await fitPanels(await embed(), prep, container, options, embed);
        // A click on a mark says which row it stands for, for filters across the charts of a dashboard.
        if (options.onPick) emb.view.addEventListener('click', (_event, item) => { if (item && item.datum) options.onPick(item.datum); });
        return {
          kind: 'vega', info: { rows: prep.data.rows.length, total: prep.data.total, truncated: prep.data.truncated, aggregated: prep.data.aggregated, spec: prep.spec },
          svg: async () => { const view = await vegaRender.headless(prep.spec, { width: container.clientWidth ? container.clientWidth - 24 : 640 }); return vegaRender.toSvg(view); },
          png: async (scale = 2) => vegaRender.toPng(emb.view, scale),
          finalize: emb.finalize,
        };
      }
      if (chart.kind === 'd3') {
        const prep = await prepareD3(chart, options);
        someRows(prep, options, ((chart.options && chart.options.filters) || []).filter((f) => f && f.field));
        const svg = await d3t.render(prep.tpl.id, container, prep.data.rows, prep.params, { width: options.width || Math.max(320, (container.clientWidth || 740) - 24), height: options.height });
        const text = () => d3t.svgString(svg);
        return { kind: 'd3', info: { rows: prep.data.rows.length, total: prep.data.total, truncated: prep.data.truncated }, svg: async () => text(), png: async (scale = 2) => vizExport.svgToPng(text(), { scale }), finalize: () => {} };
      }
      if (chart.kind === 'map') {
        // An interactive map in OpenLayers (viz/ol-map); its export functions draw the layers headless (viz/leaflet).
        container.replaceChildren();
        // A detailed plan's map view in the plan view's own map and symbols (viz/plan-chart, PLAN 26 g).
        const hd = leaflet.isPlan(chart.map) ? await (await leaflet.planChart()).create(container, chart, { height: options.height, sized: true })
          : await olMap.create(container, chart, { height: options.height, sized: true, extraFilters: options.extraFilters, onSelect: options.onSelect });
        return { kind: 'map', info: hd.info, svg: hd.svg, png: hd.png, finalize: hd.finalize, map: hd.map, legend: hd.legend };
      }
      if (chart.kind === 'graph') {
        // An interactive graph drawing (Cytoscape or sigma); export draws an SVG from the positions.
        container.replaceChildren();
        if (!chart.graph) throw new Error(D.t('viz.err.rkind', { kind: chart.kind }));
        // A box of its own size: the drawing's own layers would otherwise make the card they stand in grow.
        const box = document.createElement('div'); box.className = 'dm-graph-box';
        if (options.height) box.style.height = options.height + 'px';
        container.appendChild(box);
        const hd = await graphDraw.render(box, chart.graph, { onSelect: options.onSelect });
        return { kind: 'graph', info: hd.info, svg: hd.svg, png: hd.png, finalize: hd.destroy, legend: hd.legend };
      }
      if (chart.kind === 'model') {
        // A saved picture of a building model or drawing: the interactive model where WebGL exists; export goes through viz/model-draw.
        container.replaceChildren();
        const blob = await modelDraw.toBlob(chart, 'png', { width: options.width || 800, height: options.height || 500 });
        const url = URL.createObjectURL(blob);
        const img = document.createElement('img');
        img.alt = chart.name || ''; img.src = url; img.className = 'dm-model-picture';
        container.appendChild(img);
        return { kind: 'model', info: {}, svg: async () => (await modelDraw.toBlob(chart, 'svg', {})).text(), png: async () => modelDraw.toBlob(chart, 'png', {}), finalize: () => URL.revokeObjectURL(url) };
      }
      if (chart.kind === 'pictures') return pictures.render(container, chart, { extraFilters: options.extraFilters, onSelect: options.onSelect });
      throw new Error(D.t('viz.err.rkind', { kind: chart.kind }));
    }

    /**
     * Whom a chart's datasets ask to credit, as one line, '' for none and for a map, which says it itself. The code of a chart in R or
     * Python may read others than the chart's own (P-2536). @param {any} chart @returns {Promise<string>}
     */
    async function creditOf(chart) {
      if (chart.kind === 'map') return '';
      const code = D.require('viz/code-charts'); const own = chart.datasetId || (chart.graph && chart.graph.datasetId);
      const ids = Array.from(new Set([own, ...(code.isCode(chart.kind) ? await code.reads(chart) : [])].filter(Boolean)));
      return credit.lines(await Promise.all(ids.map((id) => datasets.get(id)))).join('; ');
    }
    /**
     * A chart's picture with whom its dataset's source asks to credit in a strip below it (P-2487). A map says it on the map, a thumbnail
     * and a page that writes it beside the chart (`credit: false`) do without, and a model's sheet keeps the size of its paper. A chart that
     * not every row fits in says so there too, always but in a thumbnail (`told.cut`, which drawBlob writes).
     * @param {any} chart @param {string} format svg, png or pdf @param {any} options `width` of the drawing, `scale` a PNG's pixels to one of the drawing's @param {(format: string) => Promise<Blob>} draw
     */
    async function credited(chart, format, options, draw) {
      const strip = !options.thumbnail && chart.kind !== 'model' && ['svg', 'png', 'pdf'].includes(format);
      const who = strip && options.credit !== false ? await creditOf(chart) : '';
      const first = who ? null : await draw(format); const cut = () => (options.told && options.told.cut) || '';
      if (first && (!strip || !cut())) return first;
      const all = () => [cut(), who].filter(Boolean).join(' · ');
      if (format === 'png') {
        const png = first || await draw('png'); const words = all(); if (!D.require('viz/code-charts').isCode(chart.kind)) return vizExport.creditPng(png, words, theme.tokens(), options.scale || 2);
        // R and matplotlib draw with 150 points to an inch and plotly twice the size asked for: the picture itself says which.
        const img = await createImageBitmap(png); const k = img.width / (Number(options.width) || 960); img.close(); return vizExport.creditPng(png, words, theme.tokens(), k);
      }
      const svgText = await (first && format === 'svg' ? first : await draw('svg')).text(); const words = all();
      if (format === 'svg') return vizExport.svgBlob(vizExport.creditSvg(svgText, words, theme.tokens()));
      // The fonts written into a file of its own are the PDF's own already.
      return vizExport.svgToPdf(vizExport.creditSvg(svgText.replace(/<style>@font-face[^<]*<\/style>/, ''), words, theme.tokens()), { title: chart.name });
    }
    /**
     * Export a chart to a blob without showing it. A picture that is saved goes into a report or a slide, so it is drawn in the light
     * theme whatever the screen has (F692 a, P-2405); `look: 'screen'` keeps the screen's theme, as a thumbnail does.
     * @param {any} chart @param {string} format @param {any} [options] @returns {Promise<Blob>}
     */
    const toBlob = (chart, format, options = {}) => {
      const own = Object.assign({}, options, { told: {} }); const draw = () => credited(chart, format, own, (as) => drawBlob(chart, as, own));
      return options.thumbnail || options.look === 'screen' ? draw() : theme.onPaper(draw);
    };
    async function drawBlob(chart, format, options = {}) {
      tier.guard('chart:' + chart.kind);
      const width = options.width || 800;
      let svgText;
      if (chart.kind === 'vega') {
        const prep = await prepareVega(chart, Object.assign({}, options, { width }));
        const view = await vegaRender.headless(prep.spec, { width });
        logHolds(view, prep); limitsHold(view, prep); if (options.told) options.told.cut = cutText(prep.data);
        if (format === 'png') return vegaRender.toPng(view, options.scale || 2);
        svgText = await vegaRender.toSvg(view);
      } else if (chart.kind === 'd3') {
        const prep = await prepareD3(chart, options); if (options.told) options.told.cut = cutText(prep.data);
        const holder = document.createElement('div');
        const svg = await d3t.render(prep.tpl.id, holder, prep.data.rows, prep.params, { width, height: options.height });
        svgText = d3t.svgString(svg);
        if (format === 'png') return vizExport.svgToPng(svgText, { scale: options.scale || 2 });
      } else if (D.require('viz/code-charts').isCode(chart.kind)) {
        // R and Python charts run their script in the engine and export through it (plotly figures via plotly.js).
        return D.require('viz/code-charts').toBlob(chart, format, Object.assign({}, options, { width }));
      } else if (chart.kind === 'map') {
        return leaflet.toBlob(chart, format, Object.assign({}, options, { width, title: chart.name }));
      } else if (chart.kind === 'graph') {
        return graphDraw.toBlob(chart, format, Object.assign({}, options, { width }));
      } else if (chart.kind === 'model') {
        return modelDraw.toBlob(chart, format, Object.assign({}, options, { width }));
      } else if (chart.kind === 'pictures') {
        return pictures.toBlob(chart, format, Object.assign({}, options, { width }));
      } else {
        throw new Error(D.t('viz.err.rkind', { kind: chart.kind }));
      }
      if (format === 'svg') return vizExport.svgBlob(await vizExport.svgWithFonts(svgText));
      if (format === 'pdf') return vizExport.svgToPdf(svgText, { title: chart.name });
      throw new Error(D.t('err.unknown.format', { format }));
    }

    /** Small PNG data URL for lists and the gallery. */
    async function thumbnail(chart) {
      try {
        const blob = await toBlob(chart, 'png', { width: 480, height: 270, scale: 1, thumbnail: true });
        return await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => resolve(null); r.readAsDataURL(blob); });
      } catch (_err) { return null; }
    }

    return { credited, creditOf, prepareVega, prepareD3, renderInto, toBlob, thumbnail, isNotice, cutText, theme };
  });
})();
