// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan's map view (PLAN 26 g, B-123): a map chart made from a detailed plan (viz/plan-map) is drawn with the plan view's
 * own symbols, as the plan sheet draws it, and not as plain fills and outlines. Visualisera shows it in the plan view's map
 * (viz/ol-plan, with the plan's layers from ui/bearbeta/plan-layers and the chart's background map); the export, the thumbnails,
 * the documents and the published pages draw it as a picture (viz/plan-sheet picture) with a scale bar, a north arrow and, when
 * the legend is on and there is room, the list of provisions beside the map. viz/leaflet and the map panel send a plan chart here
 * (leaflet.isPlan). Nothing here reads the network but the chart's background map in the live view, which asks as every map does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-chart', ['viz/plan-sheet', 'data/datasets', 'viz/export', 'viz/ol-plan', 'viz/leaflet', 'platform/tier', 'platform/text', 'viz/map-measures'], (sheets, datasets, vizExport, olPlan, leaflet, tier, text, measures) => {
    /** The rows and facts of the chart's plan, for the picture. @param {any} chart */
    async function inputOf(chart) {
      const id = planOf(chart);
      const meta = id ? await datasets.get(id) : null;
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      const cols = await datasets.columns(id);
      const rows = (await datasets.allRows(id)).map((r) => Object.fromEntries(cols.map((c, i) => [c.name, r[i]])));
      return { meta, input: await sheets.inputOf(meta, rows) };
    }
    /** The dataset of a detailed plan's chart, or null. @param {any} chart @returns {string|null} */
    function planOf(chart) {
      const def = (chart && chart.map) || {};
      if (!leaflet.isPlan(def)) return null;
      const layer = (def.layers || []).find((l) => l && l.datasetId);
      return layer ? layer.datasetId : null;
    }
    /**
     * The chart as a picture: SVG text and its size in CSS pixels.
     * @param {any} chart @param {{width?: number, height?: number, list?: boolean}} [size]
     */
    async function pictureOf(chart, size = {}) {
      const { input } = await inputOf(chart);
      const def = chart.map || {};
      const width = Number(size.width) || 960;
      return sheets.picture(input, { width, height: Number(size.height) || Math.round(width * 0.6), list: size.list !== undefined ? size.list : def.legend !== false, idPrefix: size.idPrefix, over: (toMm) => measures.paper(def, toMm) });
    }
    /**
     * Export without showing the map: svg, png or pdf of the plan in its symbols (no background map).
     * @param {any} chart @param {'svg'|'png'|'pdf'} format @param {{width?: number, height?: number, scale?: number, title?: string}} [options]
     */
    async function toBlob(chart, format, options = {}) {
      const p = await pictureOf(chart, { width: options.width, height: options.height });
      if (format === 'svg') return vizExport.svgBlob(p.svg);
      if (format === 'png') return vizExport.svgToPng(p.svg, { scale: options.scale || 2, background: '#ffffff' });
      if (format === 'pdf') return sheets.toPdf({ pages: [p.svg], width: p.mm.width, height: p.mm.height }, { title: options.title || chart.name, alt: D.t('viz.pdf.alt', { name: options.title || chart.name }) });
      throw new Error(D.t('err.unknown.format', { format }));
    }
    /**
     * Markup for a published page (dashboards, Dela › Publicera): the picture as inline SVG, which needs no script. Every text in
     * it is escaped by viz/svg-context.
     * @param {string} id @param {any} chart @param {{width?: number}} [options]
     */
    async function htmlFor(id, chart, options = {}) {
      const p = await pictureOf(chart, { width: Number(options.width) || 960, idPrefix: id });
      const svg = D.require('viz/svg-clean').inline(p.svg).replace(/^<svg /, '<svg class="dm-plan-picture" style="max-width:100%;height:auto" ');
      return `<div class="dm-map-wrap" id="${text.escapeHtml(id)}">${svg}</div>`;
    }
    /**
     * The live map in Visualisera: the plan view's map (viz/ol-plan) in Web Mercator with the plan's layers, the designations and
     * the chart's background map, at the chart's saved view or fitted to the plan. The handle answers as viz/ol-map's does
     * (info, legend, adapter, svg, png, finalize).
     * @param {HTMLElement} el @param {any} chart @param {{height?: number, sized?: boolean, tileFactory?: Function}} [options]
     */
    async function create(el, chart, options = {}) {
      if (!D.has('ui/bearbeta/plan-layers')) await D.loadGroup('bearbeta');
      const planLayers = D.require('ui/bearbeta/plan-layers');
      const layerList = D.require('ui/viz/layer-list');
      const def = chart.map || {};
      const { meta, input } = await inputOf(chart);
      const rows = input.rows;
      const layers = planLayers.of(rows, { slag: 'detaljplan', name: meta.name, shown: true });
      el.style.height = leaflet.heightOf(options.height || def.height) + 'px';
      const basemap = tier.shows('map.basemap') && def.basemap && def.basemap !== 'none' ? { basemap: def.basemap, wms: def.wms, tiles: def.tiles, custom: def.custom || { url: '', attribution: '' } } : null;
      const hd = await olPlan.create(el, { crs: 3857, rows, slag: 'detaljplan', layers, symbols: layerList.symbols(layers), hidden: new Set(), entryOf: input.entryOf, basemap, tileFactory: options.tileFactory, labels: true, labelText: (row) => row.beteckning });
      // The chart's saved view (Web Mercator zoom levels), else the plan fitted as ol-plan does.
      const v = def.view;
      if (v && Array.isArray(v.center) && Number(v.zoom) > 0) { hd.view.setCenter(hd.toMap([Number(v.center[1]), Number(v.center[0])])); hd.view.setResolution(156543.03392804097 / Math.pow(2, Number(v.zoom))); }
      measures.overlay(hd, def);
      const size = () => ({ width: el.clientWidth || 800, height: el.clientHeight || 480 });
      return {
        kind: 'map', plan: true, map: hd.map, view: hd.view, el, info: { rows: rows.length, total: rows.length, truncated: false, basemapDenied: hd.info.basemapDenied, basemapKey: hd.info.basemapKey, basemapView: '' }, legend: [], adapter: hd.adapter, ready: hd.ready,
        fit: () => hd.fit(), viewLeaflet: () => hd.viewLeaflet(), labelTexts: () => hd.labelTexts(),
        svg: async () => (await pictureOf(chart, size())).svg,
        png: async (scale = 2) => vizExport.svgToPng((await pictureOf(chart, size())).svg, { scale, background: '#ffffff' }),
        finalize: () => hd.finalize(),
      };
    }
    return { inputOf, planOf, pictureOf, toBlob, htmlFor, create };
  });
})();
