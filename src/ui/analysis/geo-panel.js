// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Geo tab in Analysera, shown when the selected dataset has geometry or coordinates: measures, points in polygons,
 * nearest feature, buffers, overlays, dissolve and simplification (analysis/geo.js with Turf). Every result is a
 * table with a geometry column that can be saved as a dataset and opened as a map. The tools are the tier's (platform/tier,
 * the entries `geo:<tool>`): counting places per area is Dokument's, the others belong to BIM och GIS.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/geo-panel', ['ui/base', 'ui/basic', 'analysis/geo', 'data/datasets', 'viz/leaflet', 'data/boundaries', 'platform/tier', 'analysis/geo-tables', 'ui/analysis/tool-list', 'data/column-names'], (base, basic, geoAnalysis, datasets, leaflet, boundaries, tier, tables, toolList, colNames) => {
    const { h, t, i18n, replace } = base;
    const TOOLS = ['measure', 'points', 'nearest', 'buffer', 'overlay', 'dissolve', 'simplify', 'terrain'];
    /** The tools the tier in effect shows. */
    const shownTools = () => TOOLS.filter((id) => tier.shows('geo:' + id));
    const PREVIEW_ROWS = 2000;

    function plainInput(label, value, onChange, attrs = {}) {
      const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs)));
      el.value = String(value);
      el.addEventListener('change', () => onChange(el.value));
      return el;
    }

    /**
     * @param {any} ctx shell context (ui, services, store, shell)
     * @param {{rerenderRight?: () => void}} [options]
     */
    function create(ctx, options = {}) {
      const { ui, store, shell } = ctx;
      const s = { tool: 'measure', other: '', mode: 'count', valueColumn: '', countName: 'antal_punkter', radius: 500, op: 'intersect', column: '', tolerance: 100, cell: 2, interval: '' };
      /** @type {Map<string, any[]>} */ const colsCache = new Map();
      let mappable = []; let mappableFor = '';
      let fieldsEl = null; let resultEl = null; let seq = 0; let running = false; let last = null;
      /** The work Kör began: what says that it goes on, and for which content; let go by another tool or dataset. Apart from `seq`, which each drawing of the fields counts up. @type {{of: string, shows: any[]}|null} */ let work = null;

      const selected = () => { const st = store.get(); return st.datasets.find((d) => d.id === st.selectedId) || null; };
      async function columnsOf(id) { if (!colsCache.has(id)) colsCache.set(id, await datasets.columns(id).catch(() => [])); return colsCache.get(id); }
      /** Tables, picture collections with positions and plans can all be drawn, so they can all be counted. */
      const readable = (d) => d.kind === 'table' || !d.kind || d.kind === 'images' || d.kind === 'plan';
      async function usable(ds) { return !!ds && readable(ds) && leaflet.mappable(await columnsOf(ds.id)); }
      /** Every table with geometry, for the "other dataset" choices. */
      async function loadMappable() {
        const all = store.get().datasets.filter(readable);
        const key = all.map((d) => d.id + ':' + d.updatedAt).join('|');
        if (key === mappableFor) return mappable;
        const out = [];
        for (const d of all) { colsCache.delete(d.id); if (leaflet.mappable(await columnsOf(d.id))) out.push(d); }
        mappable = out; mappableFor = key;
        return out;
      }

      /** Whether a dataset has areas, which counting per area and an overlay need, by its first objects. @type {Map<string, boolean>} */
      const areaKnown = new Map();
      async function hasAreas(d) {
        const key = d.id + ':' + d.updatedAt;
        if (!areaKnown.has(key)) {
          const some = await geoAnalysis.featuresOfDataset(d.id, { maxRows: 25 }).catch(() => ({ features: [] }));
          areaKnown.set(key, some.features.some((/** @type {any} */ f) => f.geometry && /Polygon$/.test(f.geometry.type)));
        }
        return areaKnown.get(key);
      }
      /** A result of other choices than those on the page is taken away. */
      const stale = () => { if (last) { last = null; renderResult(); } };
      const select = (/** @type {any} */ label, /** @type {any} */ opts, /** @type {any} */ value, /** @type {any} */ onChange, attrs = {}) => basic.select(label, opts, value, (/** @type {any} */ v) => { onChange(v); stale(); }, attrs);
      const input = (/** @type {any} */ label, /** @type {any} */ value, /** @type {any} */ onChange, attrs = {}) => plainInput(label, value, (/** @type {any} */ v) => { onChange(v); stale(); }, attrs);

      function center() {
        const ds = selected();
        const head = h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('map', 20), t('geo.title'), ' ', ds ? h('dm-badge', { kind: 'accent', text: ds.name }) : null));
        const tabs = toolList.pick('geo');
        const tools = shownTools();
        // A tool the tier hides (the first open, or after the tier was lowered) gives way to the first it shows.
        if (!tools.includes(s.tool)) { s.tool = tools[0] || 'points'; last = null; work = null; }
        tabs.tabs = tools.map((id) => ({ id, label: t('geo.tool.' + id) }));
        tabs.active = s.tool;
        tabs.addEventListener('dm-change', (e) => { s.tool = /** @type {any} */ (e).detail.id; last = null; work = null; renderFields(); renderResult(); if (options.rerenderRight) options.rerenderRight(); });
        fieldsEl = h('div', { class: 'dm-stack-sm' });
        resultEl = h('div', { class: 'dm-tool-result dm-center-fill' });
        renderFields(); renderResult();
        return { head, body: [tabs, fieldsEl, resultEl] };
      }

      async function renderFields() {
        if (!fieldsEl) return;
        const my = ++seq;
        const ds = selected();
        const ok = await usable(ds);
        if (my !== seq || !fieldsEl) return;
        if (!ok) { replace(fieldsEl, h('dm-empty-state', { icon: 'map', heading: t('geo.no.dataset'), text: t('geo.intro') })); return; }
        const others = (await loadMappable()).filter((d) => d.id !== ds.id);
        const cols = await columnsOf(ds.id);
        const needsAreas = s.tool === 'points' || s.tool === 'overlay';
        const withAreas = [];
        if (needsAreas) for (const d of others) if (await hasAreas(d)) withAreas.push(d);
        if (my !== seq || !fieldsEl) return;
        const geometryName = leaflet.geometryColumn(cols);
        const read = colNames.readerOf(cols, ds); const names = cols.filter((c) => c.name !== geometryName).map((c) => ({ value: c.name, label: read(c.name) }));
        const nums = cols.filter((c) => (c.type === 'integer' || c.type === 'number') && c.name !== geometryName).map((c) => ({ value: c.name, label: read(c.name) }));
        const otherOpts = (needsAreas ? withAreas : others).map((d) => ({ value: d.id, label: d.name }));
        // Counting per area also works against the boundaries that come with the app, so nothing else is needed.
        const areaOpts = otherOpts.concat(boundaries.BASEMAPS.map((b) => ({ value: 'boundary:' + b.id, label: t(b.key) })));
        if (s.tool === 'points' && !areaOpts.some((o) => o.value === s.other)) s.other = areaOpts[0].value;
        else if (s.tool !== 'points' && !otherOpts.some((o) => o.value === s.other)) s.other = otherOpts[0] ? otherOpts[0].value : '';
        const parts = [];
        if (s.tool === 'points') {
          parts.push(select(t('geo.points.areas'), areaOpts, s.other, (v) => { s.other = v; }));
          parts.push(select(t('geo.points.mode'), [{ value: 'count', label: t('geo.points.count') }, { value: 'attach', label: t('geo.points.attach') }], s.mode, (v) => { s.mode = v; renderFields(); }));
          if (s.mode === 'count') {
            parts.push(select(t('geo.points.value'), [{ value: '', label: t('map.none') }].concat(nums), s.valueColumn, (v) => { s.valueColumn = v; }));
            parts.push(input(t('geo.points.countname'), s.countName, (v) => { s.countName = v.trim() || 'antal_punkter'; }));
          }
        } else if (s.tool === 'nearest') {
          parts.push(select(t('geo.nearest.to'), otherOpts, s.other, (v) => { s.other = v; }));
        } else if (s.tool === 'buffer') {
          parts.push(input(t('geo.buffer.radius'), s.radius, (v) => { s.radius = Math.max(1, Number(v) || 500); }, { type: 'number', min: '1', step: '50' }));
        } else if (s.tool === 'overlay') {
          parts.push(select(t('geo.overlay.other'), otherOpts, s.other, (v) => { s.other = v; }));
          parts.push(select(t('geo.overlay.op'), [{ value: 'intersect', label: t('geo.overlay.intersect') }, { value: 'difference', label: t('geo.overlay.difference') }], s.op, (v) => { s.op = v; }));
        } else if (s.tool === 'dissolve') {
          parts.push(select(t('geo.dissolve.column'), [{ value: '', label: t('geo.dissolve.all') }].concat(names), s.column, (v) => { s.column = v; }));
        } else if (s.tool === 'simplify') {
          parts.push(input(t('geo.simplify.tolerance'), s.tolerance, (v) => { s.tolerance = Math.max(1, Number(v) || 100); }, { type: 'number', min: '1', step: '10' }));
        } else if (s.tool === 'terrain') {
          parts.push(input(t('geo.terrain.cell'), s.cell, (v) => { s.cell = Math.max(1, Number(v) || 2); }, { type: 'number', min: '1', step: '1', 'data-terrain-cell': '' }));
          parts.push(input(t('geo.terrain.interval'), s.interval, (v) => { s.interval = v.trim(); }, { type: 'number', min: '0.1', step: '0.5', placeholder: t('geo.terrain.auto'), 'data-terrain-interval': '' }));
        }
        const needsOther = ['points', 'nearest', 'overlay'].includes(s.tool);
        parts.push(ui.button({ label: t('geo.run'), icon: 'play', variant: 'primary', loading: running, disabled: running || (needsOther && !s.other), title: t('geo.run.hint'), onClick: () => run() }));
        replace(fieldsEl, h('p', { class: 'dm-help', text: t('geo.hint.' + s.tool) }), needsOther && s.tool !== 'points' && !otherOpts.length ? h('p', { class: 'dm-help dm-small', text: t(needsAreas ? 'geo.no.areas' : 'geo.no.other') }) : null, h('div', { class: 'dm-tool-fields' }, parts));
      }

      async function run() {
        const ds = selected();
        if (!ds || running || !tier.shows('geo:' + s.tool)) return;
        running = true; renderFields();
        const progress = /** @type {any} */ (h('dm-progress', { value: '0', label: t('geo.running') }));
        const note = h('p', { class: 'dm-help', text: t('geo.running') });
        const mine = work = { of: contentKey(), shows: [progress, note] }; renderResult();
        const onProgress = (done, total) => { progress.setAttribute('value', String(Math.round(done / Math.max(1, total) * 100))); note.textContent = t('geo.progress', { done: i18n.formatNumber(done), total: i18n.formatNumber(total) }); };
        try {
          const out = await tables.geoTable(ds.id, s.tool, s, { onProgress });
          if (work !== mine) return;
          work = null;
          last = Object.assign(out, { contentKey: contentKey(), source: ds });
          renderResult();
        } catch (err) {
          if (work !== mine) return;
          work = null;
          if (resultEl) replace(resultEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          shell.log('Geo: ' + ((err && err.message) || err), 'error');
        } finally { running = false; renderFields(); }
      }

      /** The terrain model of the last run as a raster dataset (heights coloured and shaded, in Web Mercator), for the maps. */
      async function terrainRaster(out) {
        try {
          const terrain = D.require('analysis/terrain');
          const pic = await terrain.picture(out.grid);
          const raster = await D.ensure(['raster'], () => D.require('data/raster'));
          const meta = await raster.fromView(Object.assign({ grid: 3857 }, pic), {
            name: t('geo.terrain.raster.name', { name: out.source.name }), fileName: 'markhojd.png', preset: null, publisher: 'Lantmäteriet', license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
            attribution: t('geo.terrain.attribution'), source: { kind: 'terrain', table: t('geo.terrain.raster.name', { name: out.source.name }), cell: out.grid.cell, read: [out.source.id].filter(Boolean) },
          });
          const msg = t('geo.terrain.raster.done', { name: meta.name });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('geo.open.map'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
          return meta;
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); return null; }
      }

      function renderResult() {
        if (!resultEl) return;
        if (work) { replace(resultEl, ...work.shows); return; }
        if (!last) { replace(resultEl, h('p', { class: 'dm-help', text: t('geo.result.empty') })); return; }
        const out = last;
        const table = /** @type {any} */ (h('dm-table'));
        // What the tool worked out stands after the first column, in sight; the dataset made of it keeps the order.
        const before = new Set((out.sourceColumns || []).map((/** @type {any} */ c) => c.name));
        const listed = out.columns.filter((c) => c.name !== 'geometry');
        const shown = before.size && listed.length > 1 ? [listed[0], ...listed.slice(1).filter((c) => !before.has(c.name)), ...listed.slice(1).filter((c) => before.has(c.name))] : listed;
        const idxs = shown.map((c) => out.columns.indexOf(c));
        replace(resultEl,
          h('div', { class: 'dm-row' }, h('div', { class: 'dm-grow dm-stack-xs' }, h('span', { class: 'dm-help', text: out.note }),
            out.failed ? h('p', { class: 'dm-error dm-small', 'data-geo-failed': String(out.failed), text: t('geo.failed', { n: i18n.formatNumber(out.failed) }) }) : null),
            out.grid ? ui.button({ label: t('geo.terrain.raster'), icon: 'image', size: 'sm', title: t('geo.terrain.raster.hint'), 'data-terrain-raster': '', onClick: () => terrainRaster(out) }) : null,
            ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', disabled: !out.rows.length, title: t('geo.create.hint'), onClick: () => createDataset(out) })),
          h('div', { class: 'dm-table-wrap' }, table));
        requestAnimationFrame(() => { if (table.isConnected) table.setData({ columns: D.require('ui/table').fitWidths(shown.map((c) => ({ key: c.name, label: c.label || c.name, type: c.type })), out.rows.slice(0, 200).map((r) => idxs.map((i) => r[i]))), rowCount: Math.min(out.rows.length, PREVIEW_ROWS), rowProvider: async (start, count) => out.rows.slice(start, start + count).map((r) => idxs.map((i) => r[i])) }); });
      }
      async function createDataset(out) {
        const ds = out.source;
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: t('geo.dataset.default', { tool: t('geo.tool.' + s.tool), name: ds.name }) });
        if (!name) return;
        try {
          const meta = await datasets.create({ name, columns: out.columns.map((c) => ({ name: c.name, type: c.type, label: c.label || c.name })), rows: out.rows, description: t('geo.dataset.description', { tool: t('geo.tool.' + s.tool), name: ds.name }), source: { kind: 'derived', from: ds.id, tool: 'geo:' + s.tool, settings: { other: s.other, mode: s.mode, radius: s.radius, op: s.op, column: s.column, tolerance: s.tolerance } } });
          const msg = t('text.dataset.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) });
          shell.log(msg, 'ok');
          // Bearbeta opens it as a map from BIM och GIS (platform/tier), as a table below it.
          ui.toast.show(msg, { kind: 'ok', action: { label: t(tier.shows('view:map') ? 'geo.open.map' : 'analysera.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      /**
       * The inspector's sections (ui/pane-sections, B-154): the tool with its explanation inside, and the dataset.
       * @returns {Array<{id: string, title: string, content: any, tip?: string}>}
       */
      function inspector() {
        const ds = selected();
        return [
          { id: 'tool', title: t('geo.tool.' + s.tool), tip: t('geo.about.turf'), content: h('p', { class: 'dm-help dm-small', text: t('geo.about.' + s.tool) }) },
          { id: 'dataset', title: t('text.dataset'), content: h('p', { class: 'dm-help dm-small', 'data-pane-hint': ds ? null : '', text: ds ? t('geo.dataset.about', { name: ds.name, rows: i18n.formatNumber(ds.rowCount || 0) }) : t('shell.select.dataset') }) },
        ];
      }
      /** What the result on screen was computed from; a save of the same content must not clear it. */
      const contentKey = () => { const ds = selected(); return ds ? `${ds.id}#${datasets.contentMarker(ds.id)}` : ''; };
      function datasetChanged() { mappableFor = ''; if (!(last && last.contentKey === contentKey())) last = null; if (work && work.of !== contentKey()) work = null; if (fieldsEl) { renderFields(); renderResult(); } }
      function destroy() { seq++; work = null; fieldsEl = null; resultEl = null; }
      return { center, inspector, datasetChanged, destroy, state: s };
    }
    return { create, TOOLS };
  });
})();
