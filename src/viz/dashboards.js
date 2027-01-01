// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dashboards: a named set of saved charts laid out in a grid, with shared filters on columns the charts'
 * datasets have in common. Records live in IndexedDB (table `dashboards`); the shareable
 * `*.dash.json` file embeds the chart definitions so that it is self-contained.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/dashboards', ['platform/storage/idb', 'viz/charts', 'data/datasets', 'viz/render', 'viz/pptx', 'viz/theme', 'platform/sync', 'platform/text', 'platform/tier', 'platform/page-policy', 'viz/svg-clean', 'viz/data', 'data/column-names', 'data/credit'], (idb, charts, datasets, render, pptx, theme, sync, text, tier, pagePolicy, svgClean, vizData, columnNames, credit) => {
    const FORMAT = 'dataspatium-dash/1';
    const FILTERABLE = ['text', 'integer', 'date', 'boolean'];
    const listeners = new Set();
    function notify(type, payload) { for (const fn of listeners) { try { fn(type, payload); } catch (err) { console.error(err); } } }
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    const newId = () => 'dash_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

    async function list() { return idb.listDashboards(); }
    async function get(id) { return idb.getDashboard(id); }

    /** New record: `columns` is the grid width (1-3), `items` the charts in order, `filters` the shared filter columns. */
    function create(name) { return { id: null, name: name || '', description: '', columns: 2, items: [], filters: [] }; }

    /**
     * Insert or update; returns the stored record. With `base`, the dashboard as the caller read it, the charts, filters and words another
     * tab has changed since stand where the caller changed nothing (P-2090). @param {any} dash @param {any} [base]
     */
    async function save(dash, base) {
      const now = new Date().toISOString();
      const mine = Object.assign({}, dash, {
        id: dash.id || newId(), createdAt: dash.createdAt || now, updatedAt: now,
        name: (dash.name || '').trim() || D.t('dash.untitled'),
        columns: Math.max(1, Math.min(3, Number(dash.columns) || 2)),
        items: (dash.items || []).map((it) => ({ chartId: it.chartId, span: Math.max(1, Math.min(3, Number(it.span) || 1)) })),
        filters: (dash.filters || []).map((f) => ({ column: f.column })),
      });
      const record = await idb.changeRecord('dashboards', mine.id, (was) => Object.assign({}, idb.together(was, mine, base, { items: (x) => String(x.chartId), filters: (x) => String(x.column) }), { id: mine.id, createdAt: mine.createdAt, updatedAt: now }));
      notify('saved', record);
      sync.broadcast('dashboards', 'saved', { id: record.id, name: record.name });
      return record;
    }
    async function remove(id) { await idb.deleteDashboard(id); notify('deleted', { id }); sync.broadcast('dashboards', 'deleted', { id }); }
    sync.on((msg) => { if (msg.kind === 'dashboards') notify('remote', msg.payload); });

    /** The dashboard's charts in order; charts that no longer exist are skipped. */
    async function resolveCharts(dash) {
      const out = [];
      for (const item of dash.items || []) {
        const chart = item.chartId ? await charts.get(item.chartId) : null;
        if (chart) out.push({ item, chart });
      }
      return out;
    }

    /** Which dataset of a chart is no longer in the workspace, in words; '' when all are. @param {any} chart @returns {Promise<string>} */
    async function goneFrom(chart) {
      const own = [chart.datasetId, chart.graph && chart.graph.datasetId, chart.model && chart.model.datasetId].filter(Boolean); const layers = ((chart.map && chart.map.layers) || []).map((/** @type {any} */ x) => x.datasetId).filter(Boolean);
      for (const id of new Set(own.concat(layers))) if (!(await datasets.get(id))) return own.includes(id) && chart.datasetName ? D.t('doc.err.dataset.gone', { name: chart.datasetName }) : D.t('err.dataset.gone');
      return '';
    }

    /** The table beside its dataset's own a chart reads, if any. @param {any} chart @returns {string} */
    const ownTable = (chart) => (chart.datasetId && chart.vega && chart.vega.table && chart.vega.table !== 'data' ? chart.vega.table : '');

    /** Columns (by name) present in every dataset the dashboard's charts use, with a filterable type. */
    async function sharedColumns(dash) {
      const resolved = await resolveCharts(dash);
      const ids = Array.from(new Set(resolved.map((r) => r.chart.datasetId).filter(Boolean)));
      if (!ids.length) return [];
      let shared = null;
      for (const id of ids) {
        let cols;
        try { const ds = await datasets.get(id); cols = (await datasets.columns(id)).map((c) => Object.assign({}, c, { label: columnNames.labelOf(c, ds) })); } catch (_err) { return []; }
        const names = new Map(cols.filter((c) => FILTERABLE.includes(c.type)).map((c) => [c.name, c]));
        shared = shared ? new Map(Array.from(shared).filter(([n]) => names.has(n))) : names;
      }
      // A chart of the areas or the properties of a model reads a table of its own: a filter on a column it lacks would do nothing there.
      for (const { chart } of resolved) if (shared && ownTable(chart)) { const names = new Set((await vizData.columnsOf(chart.datasetId, ownTable(chart))).map((c) => c.name)); shared = new Map(Array.from(shared).filter(([n]) => names.has(n))); }
      return shared ? Array.from(shared.values()).map((c) => ({ name: c.name, type: c.type, label: c.label || c.name })) : [];
    }

    /**
     * A column in the words of the table it stands in (Våning for vaning, G588), its type, and the datasets among the charts' own that have no such column, with the charts of a table of their own that lacks it.
     * @param {any[]} resolved resolveCharts' answer @param {string} name @param {any} [first] the dataset to read the words from
     * @returns {Promise<{label: string, type: string, without: Set<any>}>}
     */
    async function columnWords(resolved, name, first) {
      const out = { label: '', type: '', without: new Set() };
      for (const id of new Set([first, ...resolved.map((r) => r.chart.datasetId)].filter(Boolean))) {
        let ds; let c; try { ds = await datasets.get(id); c = (await datasets.columns(id)).find((x) => x.name === name); } catch (_err) { c = null; }
        if (!c) out.without.add(id); else if (!out.label) { out.label = columnNames.labelOf(c, ds); out.type = c.type; }
      }
      for (const { chart } of resolved) if (ownTable(chart) && !(await vizData.columnsOf(chart.datasetId, ownTable(chart)).catch(() => [])).some((c) => c.name === name)) out.without.add(chart.id);
      if (!out.label) out.label = name;
      return out;
    }

    /** The values a filter's list holds. */ const MOST_VALUES = 5000;
    /** What a shared filter can be set to: the column's values in every dataset of the charts, not only the first one's, and whether there are more. @param {any[]} resolved @param {string} column @returns {Promise<{values: any[], more: boolean}>} */
    async function filterValues(resolved, column) {
      const ids = Array.from(new Set(resolved.map((r) => r.chart.datasetId).filter(Boolean))); const all = new Set();
      for (const id of ids) { try { for (const v of await vizData.distinctValues(id, column, MOST_VALUES + 1)) all.add(v); } catch (_err) { /* a dataset that is gone has none */ } }
      const values = Array.from(all);
      const sorted = ids.length > 1 ? values.sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)))) : values;
      return { values: sorted.slice(0, MOST_VALUES), more: sorted.length > MOST_VALUES };
    }

    /** Filter values chosen in the filter bar -> extra filters for viz/render (empty values mean "all"). */
    function toExtraFilters(values) {
      return Object.entries(values || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([field, value]) => ({ field, op: '=', value }));
    }

    /** Shareable JSON with the chart definitions embedded (no ids, no thumbnails). */
    async function exportJson(dash) {
      const resolved = await resolveCharts(dash);
      const out = {
        format: FORMAT, name: dash.name, description: dash.description || '', columns: dash.columns || 2, filters: (dash.filters || []).map((f) => ({ column: f.column })),
        items: resolved.map(({ item, chart }) => ({ span: item.span || 1, chart: JSON.parse(charts.exportJson(chart)) })),
        created: dash.updatedAt || dash.createdAt || new Date().toISOString(), app: 'Dataspatium', version: D.version,
      };
      return JSON.stringify(out, null, 2) + '\n';
    }

    /**
     * Import a dashboard file. Charts are matched to existing ones by name, kind and dataset name;
     * missing ones are created from the embedded definitions.
     */
    async function importJson(text) {
      let obj;
      try { obj = JSON.parse(String(text).replace(/^﻿/, '')); } catch (_e) { throw new Error(D.t('err.invalid.json')); }
      if (!obj || obj.format !== FORMAT || !Array.isArray(obj.items)) throw new Error(D.t('dash.err.format', { format: FORMAT }));
      const existing = await charts.list();
      const items = [];
      for (const it of obj.items) {
        const c = (it && it.chart) || {};
        let match = existing.find((x) => x.name === c.name && x.kind === c.kind && x.datasetName === c.datasetName);
        if (!match) { match = await charts.importJson(JSON.stringify(c)); existing.push(match); }
        items.push({ chartId: match.id, span: (it && it.span) || 1 });
      }
      return save({ name: obj.name || D.t('dash.imported.name'), description: obj.description || '', columns: obj.columns || 2, items, filters: obj.filters || [] });
    }

    const esc = text.escapeHtml;
    /** The filters in words, a truth value as Yes or No as the filter bar has it. @param {any} dash @param {any[]} [extraFilters] */
    async function filtersText(dash, extraFilters) {
      if (!(extraFilters || []).length) return '';
      const resolved = await resolveCharts(dash); const out = [];
      for (const f of /** @type {any[]} */ (extraFilters)) { const c = await columnWords(resolved, f.field); out.push(`${c.label} = ${vizData.labelOf(f.value, c.type)}`); }
      return out.join(', ');
    }

    /**
     * Standalone HTML with every Vega and D3 chart as inline SVG (R charts as their saved thumbnail); a type of chart the tier in
     * effect hides (platform/tier) is left out of the page. The page has its content policy with it (platform/page-policy).
     * @param {any} dash
     * @param {{extraFilters?: any[], width?: number, generatedText?: string, filtersLabel?: string, resolved?: any[], after?: string, ask?: boolean}} [options] texts come from the caller (i18n lives in the UI); `resolved` draws these charts instead of the dashboard's, `after` is finished HTML; `ask: false` (a flow at start) fetches plotly.js only with a consent already kept
     */
    async function toHtml(dash, options = {}) {
      const resolved = options.resolved || await resolveCharts(dash);
      const tk = theme.tokens();
      const sections = [];
      const codeCharts = D.require('viz/code-charts');
      let plotlyUsed = false; let mapUsed = false;
      for (const { chart } of resolved) {
        if (!tier.shows('chart:' + chart.kind)) continue;
        let body = '';
        try {
          // Python charts with a plotly figure stay interactive (plotly.js inlined once); other code charts are their saved image.
          if (chart.kind === 'python' && chart.python && chart.python.plotly) { plotlyUsed = true; body = await D.require('viz/plotly').htmlFor('plotly-' + sections.length, chart.python.plotly, { width: options.width || 900 }); }
          // Maps stay interactive too: OpenLayers inlined once (B-122), the features as GeoJSON with their styles.
          // A detailed plan's map is an SVG picture (viz/plan-chart) and needs no OpenLayers on the page.
          else if (chart.kind === 'map') { mapUsed = mapUsed || !D.require('viz/leaflet').isPlan(chart.map); body = await D.require('viz/leaflet').htmlFor('map-' + sections.length, chart, { extraFilters: options.extraFilters }); }
          // Graph charts are drawn as inline SVG from the saved positions (no libraries in the page).
          else if (chart.kind === 'model') body = await D.require('viz/model-draw').htmlFor('model-' + sections.length, chart, { width: options.width || 900 });
          else if (chart.kind === 'graph') body = await D.require('viz/graph-draw').htmlFor('graph-' + sections.length, chart, { width: options.width || 900 });
          // A picture collection: its thumbnails embedded, filtered like the other charts.
          else if (chart.kind === 'pictures') body = await D.require('viz/pictures').htmlFor('pictures-' + sections.length, chart, { extraFilters: options.extraFilters });
          else if (codeCharts.isCode(chart.kind)) { const thumb = text.imageSource(chart.thumbnail); body = thumb ? `<img src="${esc(thumb)}" alt="${esc(chart.name)}">` : ''; }
          // A drawing in the page is cleaned as one a PDF is made from: its texts are data, and a kept chart may hold anything (P-1132).
          // One that cannot be shown as it is set says why in its place, and the others are there.
          else {
            const drawn = await render.toBlob(chart, 'svg', { width: options.width || 900, extraFilters: options.extraFilters, look: 'screen', credit: false, ai: options.ai, who: options.who }).catch((err) => { if (render.isNotice(err)) return err.message; throw err; });
            body = typeof drawn === 'string' ? `<p>${esc(drawn)}</p>` : svgClean.inline(await drawn.text());
          }
        } catch (err) { const words = await goneFrom(chart); if (!words) throw err; body = `<p>${esc(words)}</p>`; } // the others follow (P-3324)
        // A drawing of paths and texts is one picture to a reader who does not see it.
        if (/^(<div [^>]*>)?<svg\b/.test(body)) body = `<div role="img" aria-label="${esc(chart.name)}">${body}</div>`;
        // A map says itself whom to credit; beside any other chart it stands with the dataset's name (P-2487).
        const from = chart.datasetId || (chart.graph && chart.graph.datasetId); const who = chart.kind === 'map' || !from ? '' : credit.line(await datasets.get(from));
        sections.push(`<section><h2>${esc(chart.name)}</h2>${body}<p class="src">${[chart.datasetName, who].filter(Boolean).map(esc).join(' · ')}</p></section>`);
      }
      const plotlyScript = plotlyUsed ? `${pagePolicy.script(await D.require('viz/plotly').source({ ask: options.ask }))}\n` : '';
      const mapSrc = mapUsed ? await D.require('viz/leaflet').source() : null;
      const mapHead = mapSrc ? `<style>${mapSrc.css.replace(/<\/style/gi, '<\\/style')}${D.require('viz/leaflet').htmlCss()}</style>\n${pagePolicy.script(mapSrc.js)}\n` : '';
      const filt = await filtersText(dash, options.extraFilters);
      const meta = [options.generatedText || '', filt ? `${options.filtersLabel ? options.filtersLabel + ' ' : ''}${filt}` : ''].filter(Boolean).map(esc).join(' · ');
      const html = `<!doctype html>\n<html lang="${esc(D.require('ui/i18n').language())}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(dash.name)}</title>\n`
        + `<style>body{font-family:${tk.font};margin:32px;color:${tk.text};background:${tk.background}} h1{font-size:24px;margin:0 0 8px} h2{font-size:16px;margin:0 0 8px} section{break-inside:avoid;margin:0 0 32px;padding:16px;border:1px solid ${tk.border};border-radius:8px} svg,img{display:block;max-width:100%;height:auto;margin:0 auto} p{margin:4px 0} .src,.meta{color:${tk.muted};font-size:12px}</style></head>\n`
        + `<body>${plotlyScript}${mapHead}<h1>${esc(dash.name)}</h1>${dash.description ? `<p>${esc(dash.description)}</p>` : ''}${meta ? `<p class="meta">${meta}</p>` : ''}\n${sections.join('\n')}\n${options.after || ''}\n</body></html>\n`;
      return new Blob([pagePolicy.seal(html)], { type: 'text/html;charset=utf-8' });
    }

    /** A presentation with a title slide and one slide per chart. */
    async function toPptx(dash, options = {}) {
      const resolved = await resolveCharts(dash);
      const filt = await filtersText(dash, options.extraFilters);
      const subtitle = [dash.description || '', filt ? `${options.filtersLabel ? options.filtersLabel + ' ' : ''}${filt}` : ''].filter(Boolean).join(' · ');
      return pptx.fromCharts(resolved.map((r) => r.chart), { title: dash.name, subtitle, extraFilters: options.extraFilters, width: options.width, onProgress: options.onProgress });
    }

    return { list, get, create, save, remove, resolveCharts, sharedColumns, columnWords, filterValues, toExtraFilters, exportJson, importJson, toHtml, toPptx, filtersText, subscribe, FORMAT };
  });
})();
