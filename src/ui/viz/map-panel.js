// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Map charts in Visualisera: layers from datasets with geometry or coordinates and from the bundled boundaries,
 * colours by category or class, labels, a background map after consent (OpenStreetMap, an orthophoto, an XYZ template,
 * a WMS or OGC API – Tiles), WMS and tile layers and rasters' pictures under the features, the saved view; the live map on the right
 * in OpenLayers (viz/ol-map) with a click showing a feature's attributes in the inspector. Export and thumbnails are drawn headless by
 * viz/leaflet (no tiles). Sweden's orthophoto is read for the map's view when the person chooses it or asks for the view,
 * never when a saved map view is opened; the image is not part of the map view, but it can be kept as a raster.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/map-panel', ['ui/base', 'ui/basic', 'viz/leaflet', 'viz/ol-map', 'data/datasets', 'data/boundaries', 'data/kinds', 'ui/viz/basemap-choice', 'ui/viz/tiles-dialog', 'platform/tier', 'ui/view-bar', 'viz/sld', 'platform/files', 'ui/viz/map-login', 'ui/overlays', 'ui/viz/map-start'], (base, basic, leaflet, olMap, datasets, boundaries, kinds, basemapChoice, tilesDialog, tier, viewBar, sld, files, mapLogin, overlays, mapStart) => {
    const { h, t, i18n, replace } = base;
    const MODES = ['none', 'category', 'graduated'];
    /** The choice for a layer coloured by an SLD file's own rules (viz/sld), which no column's name can be. */
    const RULES = '\u0000rules';
    /** A comprehensive plan's own symbols (viz/op-symbols), offered where a layer has them (a saved plan map, PLAN 23 b). */
    const OP_MODE = 'op';

    const select = basic.select;
    function toggle(label, checked, onChange) {
      const el = /** @type {any} */ (h('dm-switch', { label }));
      el.checked = checked;
      el.addEventListener('change', () => onChange(el.checked));
      return el;
    }
    function input(label, value, onChange, attrs = {}) {
      const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs)));
      el.value = value === null || value === undefined ? '' : String(value);
      el.addEventListener('change', () => onChange(el.value));
      return el;
    }
    const numeric = (c) => c.type === 'integer' || c.type === 'number';

    /**
     * @param {{chart: any, columns: any[], onChange: (def: any) => void, log: Function, onInspect?: () => void, onOpenDataset?: (meta: any) => void}} options
     *   onOpenDataset: opens a dataset made here (an orthophoto kept as a raster)
     */
    function create(options) {
      const { chart } = options;
      if (!chart.map) chart.map = leaflet.defaultMap(options.columns, { id: chart.datasetId, name: chart.datasetName, shortName: chart.datasetShort });
      const def = chart.map;
      /** The bar's tools of the map on its way: a plan's map turns, and has the size of its designations. */
      const comingTools = () => (leaflet.isPlan(def) ? viewBar.TURNS.concat('textSmaller', 'textLarger', 'deselect') : viewBar.MOVES.concat('deselect'));
      if (!def.custom) def.custom = { url: '', attribution: '' };
      if (!def.wms) def.wms = { url: '', layers: '', format: 'image/png', transparent: false, attribution: '' };
      const el = h('div', { class: 'dm-viz-layout' });
      const side = h('div', { class: 'dm-viz-side dm-stack' });
      const preview = h('div', { class: 'dm-chart-preview dm-map-preview', role: 'region', 'aria-label': chart.name || t('map.view') });
      const info = h('p', { class: 'dm-help' });
      // The view bar under the map (dm-view-bar, PLAN 19): pan, zoom and fit to all through viz/ol-map's adapter, and Avmarkera.
      preview.tabIndex = 0;
      preview.addEventListener('pointerdown', () => { if (document.activeElement !== preview) preview.focus({ preventScroll: true }); });
      const bar = viewBar.create({ coming: comingTools(), target: preview, label: t('viewbar.label'), state: () => ({ mode: '', chosen: selected ? 1 : 0 }) });
      const main = h('div', { class: 'dm-viz-main' }, preview, bar, info);
      replace(el, side, main);
      /** A map with nothing on it yet begins with Visa karta and the search for a place (ui/viz/map-start). */
      const startSearch = tier.shows('map.basemap') ? mapStart.search({ map: () => handle }) : null;
      if (startSearch) { startSearch.el.hidden = true; main.prepend(startSearch.el); }
      let handle = null; let seq = 0; let timer = 0; let selected = null; let legend = [];
      /** @type {Map<string, Promise<any[]>>} */
      const colsCache = new Map();
      const columnsOf = (id) => { if (!colsCache.has(id)) colsCache.set(id, datasets.columns(id).catch(() => [])); return colsCache.get(id); };
      let allDatasets = [];
      datasets.list().then((list) => { allDatasets = list; renderSide(); }).catch(() => {});
      /** @type {Array<{value: string, label: string}>} the orthophotos, after OpenStreetMap in the choice */
      let orthos = [];
      basemapChoice.options().then((list) => { orthos = list; renderSide(); }).catch(() => {});

      /** Sweden's orthophoto: read on the next drawing, because the person chose it. */
      let orthoLoad = false;
      const changed = (redraw = true) => { options.onChange(def); if (redraw) schedule(); };
      /** Sweden's orthophoto for the live map's view, and what the line under the map says about it. */
      async function drawOrtho(hd, load) {
        const status = await basemapChoice.drawView(hd, { load, redraw: () => { orthoLoad = true; draw(); } });
        const idle = basemapChoice.viewLabels(def.basemap).idle;
        const note = status === 'idle' ? idle : '';
        info.textContent = [info.textContent.split(' · ').filter((p) => p !== idle).join(' · '), note].filter(Boolean).join(' · ');
        return status;
      }
      /** The feature chosen outlined on the map, as in Bearbeta. */ let mark = /** @type {any} */ (null); let markOn = /** @type {any} */ (null);
      function outline() {
        if (mark && markOn === handle) mark.remove();
        mark = handle && handle.mark && selected && selected.geometry ? handle.mark([selected.geometry], { width: 4, fillOpacity: 0.15, radius: 9 }) : null; markOn = handle;
      }
      function schedule(delay = 300) { clearTimeout(timer); timer = setTimeout(draw, delay); }
      async function draw() {
        const my = ++seq;
        const was = handle && handle.map && !leaflet.isPlan(def) ? olMap.seen(handle) : null;
        if (handle) { handle.finalize(); handle = null; }
        bar.wait(comingTools());
        preview.replaceChildren();
        preview.classList.add('dm-rendering');
        try {
          // A detailed plan's map view in the plan view's own map and symbols (viz/plan-chart, PLAN 26 g).
          const hd = leaflet.isPlan(def) ? await (await leaflet.planChart()).create(preview, chart, { sized: true })
            : await olMap.create(preview, chart, { sized: true, onSelect: (sel) => { selected = sel; outline(); bar.sync(); if (options.onInspect) options.onInspect(); } });
          if (my !== seq) { hd.finalize(); return; }
          handle = hd; legend = hd.legend; outline();
          bar.actions = Object.assign({}, hd.adapter, { deselect: () => { selected = null; outline(); bar.sync(); if (options.onInspect) options.onInspect(); } });
          const parts = [t('viz.rows.used', { rows: i18n.formatNumber(hd.info.rows), total: i18n.formatNumber(hd.info.total) })];
          if (hd.info.truncated) parts.push(t('map.truncated', { n: i18n.formatNumber(Math.max(...def.layers.map((l) => l.maxRows || leaflet.MAX_ROWS))) }));
          if (hd.info.basemapDenied) parts.push(t('map.basemap.denied'));
          if (hd.info.basemapKey) { parts.push(basemapChoice.keyNotice(hd.info)); basemapChoice.notifyKey(hd.info, () => { orthoLoad = true; draw(); }); }
          if (hd.info.crsUnknown && hd.info.crsUnknown.length) parts.push(t('map.crs.unknown', { crs: hd.info.crsUnknown.join(', ') }));
          if (hd.info.rasterUnplaced && hd.info.rasterUnplaced.length) parts.push(t('raster.unplaced', { n: i18n.formatNumber(hd.info.rasterUnplaced.length) }));
          info.textContent = parts.join(' · ');
          if (hd.info.basemapView) { const load = orthoLoad; orthoLoad = false; await drawOrtho(hd, load); }
          const empty = !leaflet.isPlan(def) && !hd.ownExtent() && !hd.imagery.length && tier.shows('map.basemap');
          if (was && empty) olMap.show(hd, was);
          if (startSearch) startSearch.el.hidden = !empty;
          if (empty && (def.basemap === 'none' || hd.info.basemapDenied)) mapStart.button(hd, () => { def.basemap = 'osm'; renderSide(); changed(false); return draw(); });
          if (options.onInspect) options.onInspect();
        } catch (err) {
          if (my !== seq) return;
          replace(preview, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          options.log('Karta: ' + ((err && err.message) || err), 'error');
        } finally { preview.classList.remove('dm-rendering'); }
      }

      // ---- side: general settings, layers, add ----
      function renderSide() { replace(side, generalCard(), layersCard(), addCard()); }
      function generalCard() {
        // Background maps and imagery layers from services belong to the tier BIM och GIS (platform/tier); a map of the
        // workspace's own data stays in Dokument.
        const services = tier.shows('map.basemap');
        const items = [
          !services ? null : select(t('map.basemap'), leaflet.BASEMAPS.slice(0, 2).map((b) => ({ value: b, label: t('map.basemap.' + b) })).concat(orthos, leaflet.BASEMAPS.slice(2).map((b) => ({ value: b, label: t('map.basemap.' + b) }))), def.basemap || 'none', async (v) => {
            // An orthophoto that needs a key asks for it first; a cancelled key keeps the background map as it was.
            if (!(await basemapChoice.ensure(v))) { renderSide(); return; }
            // Tiles are picked from their service first; a cancelled dialog keeps the background map as it was.
            if (v === 'tiles' && !(def.tiles && def.tiles.template)) {
              const picked = await tilesDialog.open(def.tiles);
              if (!picked) { renderSide(); return; }
              def.tiles = picked;
            }
            def.basemap = v; orthoLoad = basemapChoice.isView(v); renderSide(); changed();
          }, { 'data-map-basemap': '' }),
        ].filter(Boolean);
        // Sweden's orthophoto covers the view it was read for; after a move the person reads it for the new view. The image shown
        // can be kept as a raster.
        if (services && basemapChoice.isView(def.basemap)) {
          items.push(h('div', { class: 'dm-row-wrap' },
            basic.button({ label: basemapChoice.viewLabels(def.basemap).label, icon: 'image', size: 'sm', title: basemapChoice.viewLabels(def.basemap).hint, 'data-map-ortho-load': '', onClick: () => { if (handle) drawOrtho(handle, true); } }),
            basemapChoice.viewLabels(def.basemap).keep ? basemapChoice.saveButton(() => handle, { size: 'sm', onOpen: options.onOpenDataset }) : null));
        }
        if (services && def.basemap === 'custom') {
          items.push(input(t('map.custom.url'), def.custom.url, (v) => { def.custom.url = v.trim(); changed(); }, { placeholder: 'https://…/{z}/{x}/{y}.png', help: t('map.custom.url.help') }));
          items.push(h('div', { class: 'dm-row-wrap' }, mapLogin.button(() => def.custom.url, () => changed())));
          items.push(input(t('map.custom.attribution'), def.custom.attribution, (v) => { def.custom.attribution = v.trim(); changed(); }));
        }
        if (services && def.basemap === 'wms') items.push(wmsFields(def.wms, () => changed()));
        if (services && def.basemap === 'tiles') items.push(tilesFields(def.tiles, (v) => { def.tiles = v; changed(); renderSide(); }));
        items.push(toggle(t('map.legend'), def.legend !== false, (v) => { def.legend = v; changed(); }));
        items.push(input(t('map.height'), def.height || 480, (v) => { def.height = Math.max(200, Number(v) || 480); changed(); }, { type: 'number', min: '200', max: '2000', step: '20' }));
        items.push(h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('map.view.save'), icon: 'save', size: 'sm', title: t('map.view.save.hint'), onClick: () => { if (handle) { def.view = handle.view(); changed(false); options.log(t('map.view.saved'), 'ok'); renderSide(); } } }),
          def.view ? basic.button({ label: t('map.view.reset'), title: t('tip.map.reset'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => { def.view = null; changed(); renderSide(); } }) : null,
          basic.button({ title: t('tip.map.fit'), label: t('map.fit'), icon: 'scan-line', size: 'sm', variant: 'ghost', onClick: () => { if (handle) handle.fit(); } })));
        return h('div', { class: 'dm-card dm-stack-sm' }, h('strong', { text: t('map.settings') }), items);
      }
      /** Fields of a WMS definition (background map or overlay): address, layer (typed or picked from the capabilities), format, transparency, attribution. */
      function wmsFields(w, onChange) {
        const picked = h('div');
        if (w.url && !w.layers) picked.appendChild(h('p', { class: 'dm-help dm-xs', 'data-map-wms-pick': '', text: t('map.wms.pick.first') }));
        const layersInput = input(t('map.wms.layers'), w.layers, (v) => { w.layers = v.trim(); const note = w.layers && picked.querySelector('[data-map-wms-pick]'); if (note) note.remove(); onChange(); }, { help: t('map.wms.layers.help') });
        const read = basic.button({ label: t('map.wms.read'), icon: 'refresh-cw', size: 'sm', variant: 'ghost', title: t('map.wms.read.hint'), 'data-map-wms-read': '', onClick: async () => {
          if (!w.url) return;
          read.setAttribute('loading', '');
          try {
            const list = await leaflet.wmsLayers(w.url, { openView: preview });
            const sel = select(t('map.wms.pick'), list.map((l) => ({ value: l.id, label: l.name !== l.id ? `${l.name} (${l.id})` : l.id })), list.some((l) => l.id === w.layers) ? w.layers : list[0].id, (v) => { w.layers = v; layersInput.value = v; onChange(); });
            replace(picked, sel);
            if (!w.layers) { w.layers = list[0].id; layersInput.value = w.layers; onChange(); if (!side.contains(read)) renderSide(); }
          } catch (err) {
            replace(picked, h('p', { class: 'dm-error dm-xs', text: String((err && err.message) || err) }));
            options.log('WMS: ' + ((err && err.message) || err), 'error');
          }
          read.removeAttribute('loading');
        } });
        return h('div', { class: 'dm-stack-sm dm-map-wms' },
          input(t('map.wms.url'), w.url, (v) => { w.url = v.trim(); onChange(); }, { placeholder: 'https://…/wms', help: t('map.wms.url.help') }),
          h('div', { class: 'dm-row-end' }, layersInput, read, mapLogin.button(() => w.url, () => onChange())),
          picked,
          h('div', { class: 'dm-row-wrap' },
            select(t('map.wms.format'), [{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }], w.format || 'image/png', (v) => { w.format = v; onChange(); }),
            toggle(t('map.wms.transparent'), !!w.transparent, (v) => { w.transparent = v; onChange(); })),
          input(t('map.custom.attribution'), w.attribution || '', (v) => { w.attribution = v.trim(); onChange(); }));
      }
      /** The chosen OGC API – Tiles source (service, collection, tile set) and the button that picks it again. */
      function tilesFields(tiles, onChange) {
        return h('div', { class: 'dm-row-end dm-map-tiles' },
          h('p', { class: 'dm-help dm-small dm-truncate', 'data-map-tiles-summary': '', text: tilesDialog.summary(tiles) || t('map.tiles.none') }),
          basic.button({ label: t('map.tiles.edit'), icon: 'pencil', size: 'sm', variant: 'ghost', title: t('map.tiles.edit.hint'), 'data-map-tiles-edit': '', onClick: async () => {
            const picked = await tilesDialog.open(tiles);
            if (picked) onChange(picked);
          } }));
      }
      function layersCard() {
        const body = h('div', { class: 'dm-stack-sm' });
        // A detailed plan's layers and symbols are the plan's own (viz/plan-chart); its two layers are not edited here.
        if (leaflet.isPlan(def)) return h('div', { class: 'dm-card dm-stack-sm' }, h('strong', { text: t('map.layers') }), h('p', { class: 'dm-help', text: t('map.layers.plan') }));
        // The topmost layer first in the list (Leaflet draws the array in order, so the last one is on top).
        const ordered = def.layers.slice().reverse();
        if (!ordered.length) body.appendChild(h('p', { class: 'dm-help', text: t('map.layers.none') }));
        for (const layer of ordered) body.appendChild(layerCard(layer));
        return h('div', { class: 'dm-card dm-stack-sm' }, h('strong', { text: t('map.layers') }), body);
      }
      /** A WMS layer just added without a layer of the service: its card stands open and the service's layers are read at once. */
      let fresh = /** @type {any} */ (null);
      function layerCard(layer) {
        const index = def.layers.indexOf(layer);
        const details = h('details', { class: 'dm-more dm-map-layer', open: def.layers.length <= 2 || layer === fresh ? true : null });
        // The swatch shows the layer's colour only when it is a colour: an imported chart can name anything there.
        const head = h('summary', null, h('span', { class: 'dm-map-layer-swatch', style: { background: leaflet.swatchColor(layer) } }), h('span', { class: 'dm-truncate', text: layer.name || layer.datasetName || layer.boundary }));
        const fields = h('div', { class: 'dm-stack-sm' });
        details.append(head, fields);
        fields.appendChild(h('div', { class: 'dm-row-wrap' },
          toggle(t('map.layer.visible'), layer.visible !== false, (v) => { layer.visible = v; changed(); }),
          basic.button({ label: t('map.layer.up'), icon: 'arrow-up', size: 'sm', variant: 'ghost', 'icon-only': true, disabled: index >= def.layers.length - 1, onClick: () => { def.layers.splice(index, 1); def.layers.splice(index + 1, 0, layer); changed(); renderSide(); } }),
          basic.button({ label: t('map.layer.down'), icon: 'arrow-down', size: 'sm', variant: 'ghost', 'icon-only': true, disabled: index <= 0, onClick: () => { def.layers.splice(index, 1); def.layers.splice(index - 1, 0, layer); changed(); renderSide(); } }),
          basic.button({ label: t('map.layer.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, onClick: () => { def.layers.splice(index, 1); changed(); renderSide(); } })));
        fields.appendChild(input(t('common.name'), layer.name, (v) => { layer.name = v.trim() || layer.datasetName || ''; changed(); renderSide(); }));
        const st = layer.style || (layer.style = {});
        // A raster's pictures: their opacity, set on the live map at once (no redraw), and where they lie.
        if (layer.kind === 'raster') {
          details.setAttribute('data-map-layer-raster', '');
          fields.appendChild(input(t('map.style.opacity'), st.opacity === undefined ? 1 : st.opacity, (v) => {
            const n = Number(v);
            st.opacity = v === '' || !Number.isFinite(n) ? 1 : Math.max(0, Math.min(1, n));
            if (handle) handle.setRasterOpacity(layer.id, st.opacity);
            changed(false);
          }, { type: 'number', min: '0', max: '1', step: '0.05' }));
          fields.appendChild(h('p', { class: 'dm-help dm-xs', text: t('map.layer.raster.note') }));
          return details;
        }
        // A layer from a service (WMS, tiles) keeps its name and visibility below BIM och GIS; reading the service needs the tier.
        if ((layer.kind === 'wms' || layer.kind === 'tiles') && !tier.shows('map.basemap')) return details;
        if (layer.kind === 'wms') {
          fields.appendChild(input(t('map.style.opacity'), st.opacity === undefined ? 0.8 : st.opacity, (v) => { st.opacity = Math.max(0, Math.min(1, Number(v))); changed(); }, { type: 'number', min: '0', max: '1', step: '0.05' }));
          fields.appendChild(wmsFields(layer.wms || (layer.wms = { url: '', layers: '', format: 'image/png', transparent: true, attribution: '' }), () => changed()));
          fields.appendChild(h('p', { class: 'dm-help dm-xs', text: t('map.layer.wms.note') }));
          return details;
        }
        if (layer.kind === 'tiles') {
          fields.appendChild(input(t('map.style.opacity'), st.opacity === undefined ? 1 : st.opacity, (v) => { st.opacity = Math.max(0, Math.min(1, Number(v))); changed(); }, { type: 'number', min: '0', max: '1', step: '0.05' }));
          fields.appendChild(tilesFields(layer.tiles, (v) => { layer.tiles = v; changed(); renderSide(); }));
          fields.appendChild(h('p', { class: 'dm-help dm-xs', text: t('map.layer.tiles.note') }));
          return details;
        }
        const styleRow = h('div', { class: 'dm-row-wrap' },
          input(t('map.style.color'), st.fillColor || st.color || '#2b6cb0', (v) => { st.fillColor = v; st.color = v; changed(); renderSide(); }, { type: 'color' }),
          input(t('map.style.fillopacity'), st.fillOpacity === undefined ? 0.45 : st.fillOpacity, (v) => { st.fillOpacity = Math.max(0, Math.min(1, Number(v))); changed(); }, { type: 'number', min: '0', max: '1', step: '0.05' }),
          input(t('map.style.weight'), st.weight === undefined ? 1.5 : st.weight, (v) => { st.weight = Math.max(0, Number(v) || 0); changed(); }, { type: 'number', min: '0', max: '10', step: '0.5' }),
          input(t('map.style.radius'), st.radius === undefined ? 6 : st.radius, (v) => { st.radius = Math.max(1, Number(v) || 6); changed(); }, { type: 'number', min: '1', max: '40', step: '1' }));
        fields.appendChild(styleRow);
        if (layer.kind === 'dataset') {
          const holder = h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-xs', text: t('common.loading') }));
          fields.appendChild(holder);
          const read = () => Promise.all([columnsOf(layer.datasetId), D.require('viz/data').geometryColumns(layer.datasetId)]);
          // Closed while it was read, as when another tab has saved it: read once more, as it is now.
          read().catch((err) => { if (err && err.code === 'ended') return read(); throw err; }).then(([cols, shapes]) => {
            if (!holder.isConnected) return;
            const names = cols.map((c) => ({ value: c.name, label: D.require('data/column-names').labelOf(c, allDatasets.find((d) => d.id === layer.datasetId)) }));
            const none = [{ value: '', label: t('map.none') }];
            const by = layer.colorBy || (layer.colorBy = { column: null, mode: 'none' });
            const parts = [];
            if (layer.geometry) parts.push(select(t('viz.channel.geometry'), names.filter((n) => n.value === layer.geometry || shapes.some((c) => c.name === n.value)), layer.geometry, (v) => { layer.geometry = v; changed(); }));
            else {
              const nums = names.filter((n) => numeric(cols.find((c) => c.name === n.value)));
              parts.push(h('div', { class: 'dm-row-wrap' }, select(t('viz.channel.longitude'), nums, layer.lon, (v) => { layer.lon = v; changed(); }), select(t('viz.channel.latitude'), nums, layer.lat, (v) => { layer.lat = v; changed(); })));
            }
            parts.push(h('div', { class: 'dm-row-wrap' },
              select(t('map.colorby'), none.concat(by.mode === 'rules' ? [{ value: RULES, label: t('map.colorby.rules') }] : [], names), by.mode === 'rules' ? RULES : by.column || '', (v) => { if (v === RULES) return; for (const k of ['rules', 'columns', 'values', 'labels', 'ranges']) delete by[k]; const was = cols.find((c) => c.name === by.column); by.column = v || null; const now = cols.find((c) => c.name === v); if (!now) by.mode = 'none'; else if (by.mode === 'none' || by.mode === 'rules' || !was || numeric(was) !== numeric(now)) by.mode = numeric(now) ? 'graduated' : 'category'; changed(); renderSide(); }),
              by.column ? select(t('map.colorby.mode'), MODES.filter((m) => m !== 'none').concat(by.mode === OP_MODE || cols.some((c) => c.name === 'tema') && cols.some((c) => c.name === 'innehallstyp') ? [OP_MODE] : []).map((m) => ({ value: m, label: t('map.colorby.' + m) })), by.mode === 'none' ? 'category' : by.mode, (v) => { by.mode = v; changed(); renderSide(); }) : null,
              by.column && by.mode === 'graduated' ? input(t('map.colorby.classes'), by.classes || 5, (v) => { by.classes = Math.max(2, Math.min(9, Number(v) || 5)); changed(); }, { type: 'number', min: '2', max: '9' }) : null));
            // A comprehensive plan's land uses by their designations too (P-1573), for greyscale and for who does not tell the colours apart.
            if (by.mode === OP_MODE) {
              const codes = /** @type {any} */ (h('dm-switch', { label: t('map.codes'), help: t('plan.labels.codes.help'), 'data-map-codes': '' })); codes.checked = !!layer.codes;
              codes.addEventListener('change', () => { layer.codes = codes.checked; changed(); }); parts.push(codes);
            }
            parts.push(select(t('map.label'), none.concat(names), layer.label || '', (v) => { layer.label = v || null; if (!v) layer.written = false; changed(); renderSide(); }));
            if (layer.label) {
              const beside = /** @type {any} */ (h('dm-switch', { label: t('map.label.written'), help: t('map.label.written.help'), 'data-map-written': '' })); beside.checked = !!layer.written;
              beside.addEventListener('change', () => { layer.written = beside.checked; changed(); }); parts.push(beside);
            }
            // A style from an SLD file (GeoServer, QGIS, ArcGIS): read here, nothing fetched; what it could not use is named.
            parts.push(h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('map.sld'), icon: 'folder-input', size: 'sm', title: t('map.sld.hint'), 'data-map-sld': '', onClick: async () => {
              const chosen = await files.pick({ accept: '.sld,.se,.xml' });
              if (!chosen[0]) return;
              try {
                const read = sld.parse(await chosen[0].text());
                Object.assign(layer, sld.apply(layer, read, cols.map((c) => c.name)));
                const left = sld.lacks(read, cols.map((c) => c.name));
                const said = t(sld.unusable(read, cols.map((c) => c.name)) ? 'map.sld.kept' : left.length ? 'map.sld.done.left' : 'map.sld.done', { name: chosen[0].name, left: left.join(', ') });
                options.log(said, left.length ? 'warn' : 'ok'); overlays.toast.show(said, left.length ? { kind: 'warn', timeout: 8000 } : { kind: 'ok' });
                changed(); renderSide();
              } catch (err) { const said = String((err && err.message) || err); options.log(said, 'error'); overlays.toast.show(said, { kind: 'error', timeout: 8000 }); }
            } })));
            parts.push(input(t('map.maxrows'), layer.maxRows || leaflet.MAX_ROWS, (v) => { layer.maxRows = Math.max(100, Number(v) || leaflet.MAX_ROWS); changed(); }, { type: 'number', min: '100', step: '1000' }));
            replace(holder, parts);
          }).catch(async (err) => {
            // The layer's dataset is gone, also when it went while it was read: told here, and the layer can still be taken away.
            const left = await datasets.get(layer.datasetId).catch(() => null);
            if (holder.isConnected) replace(holder, h('p', { class: 'dm-error dm-small', text: left && !(err && err.code === 'ended') ? String((err && err.message) || err) : t('err.dataset.gone') }));
          });
        } else {
          fields.appendChild(h('p', { class: 'dm-help dm-xs', text: t('map.layer.boundary.note') }));
        }
        return details;
      }
      function addCard() {
        const dsSel = /** @type {any} */ (h('dm-select', { label: t('map.add.dataset') }));
        // Tables, picture collections and plans give features; a raster gives its pictures.
        dsSel.options = allDatasets.filter((d) => { const profile = kinds.of(d); return !kinds.isCollection(d) || profile.files === 'pictures' || d.kind === 'plan' || profile.mapLayer === 'raster'; }).map((d) => ({ value: d.id, label: d.name }));
        dsSel.value = chart.datasetId && dsSel.options.some((o) => o.value === chart.datasetId) ? chart.datasetId : (dsSel.options[0] ? dsSel.options[0].value : '');
        const bSel = /** @type {any} */ (h('dm-select', { label: t('map.add.boundary') }));
        bSel.options = boundaries.BASEMAPS.map((b) => ({ value: b.id, label: t(b.key) }));
        bSel.value = boundaries.BASEMAPS[0].id;
        const wmsInput = /** @type {any} */ (h('dm-input', { label: t('map.add.wms'), placeholder: 'https://…/wms?layers=…', help: t('map.add.wms.help') }));
        const addWms = () => {
          const raw = wmsInput.value.trim();
          if (!raw) { wmsInput.focus(); return; }
          let layersParam = '';
          try { layersParam = new URL(raw).searchParams.get('layers') || ''; } catch (_e) { /* not an address; the layer card reports it */ }
          const layer = leaflet.wmsLayer({ url: raw, layers: layersParam, transparent: true }, layersParam || t('map.layer.wms'));
          def.layers.unshift(layer);
          fresh = layersParam ? null : layer;
          changed(); renderSide();
          // Nothing is drawn without a layer: the service's own are read, and the first is chosen, to be changed in the card.
          if (fresh) { const read = /** @type {any} */ (Array.from(side.querySelectorAll('.dm-map-layer')).pop()); if (read) read.querySelector('[data-map-wms-read]').click(); }
        };
        wmsInput.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') addWms(); });
        const addTiles = basic.button({ label: t('map.add.tiles'), icon: 'grid-2x2', size: 'sm', title: t('map.add.tiles.hint'), 'data-map-add-tiles': '', onClick: async () => {
          const picked = await tilesDialog.open(null);
          if (!picked) return;
          def.layers.unshift(leaflet.tilesLayer(picked, picked.title));
          changed(); renderSide();
        } });
        const services = tier.shows('map.basemap');
        return h('div', { class: 'dm-card dm-stack-sm' }, h('strong', { text: t('map.add') }),
          services ? h('div', { class: 'dm-row-end' }, wmsInput, basic.button({ title: t('tip.map.wms'), label: t('common.add'), icon: 'plus', size: 'sm', onClick: addWms })) : null,
          services ? h('div', { class: 'dm-row-wrap' }, addTiles) : null,
          h('div', { class: 'dm-row-end' }, dsSel, basic.button({ label: t('common.add'), icon: 'plus', size: 'sm', 'data-map-add-dataset': '', onClick: async () => {
            const ds = allDatasets.find((d) => d.id === dsSel.value);
            if (!ds) return;
            // A raster's pictures go under the features already there, as the service layers do (the list draws the last on top).
            if (kinds.of(ds).mapLayer === 'raster') { def.layers.unshift(leaflet.rasterLayer(ds)); changed(); renderSide(); return; }
            const cols = await columnsOf(ds.id);
            const layer = leaflet.layerFor(cols, ds, def.layers.length);
            if (!layer) { overlays.toast.show(t('map.err.nogeometry', { name: ds.name }), { kind: 'warn' }); return; }
            def.layers.push(layer); changed(); renderSide();
          } })),
          h('div', { class: 'dm-row-end' }, bSel, basic.button({ title: t('tip.map.boundary'), label: t('common.add'), icon: 'plus', size: 'sm', onClick: () => { const layer = leaflet.boundaryLayer(bSel.value); if (layer) { def.layers.unshift(layer); changed(); renderSide(); } } })));
      }

      /** Export; a group (batch) filters every layer that has the column. */
      async function exportBlob(format, opts = {}) {
        const extraFilters = opts.group ? [{ field: opts.group.column, op: '=', value: opts.group.value }] : undefined;
        return leaflet.toBlob(chart, format, { width: Number(opts.width) || 960, height: Number(opts.height) || Math.round((Number(opts.width) || 960) * 0.6), extraFilters, title: chart.name });
      }
      async function thumbnail() { return leaflet.thumbnail(chart).catch(() => chart.thumbnail || null); }
      /**
       * A layer's legend: its entries with their colour, or a comprehensive plan's in the order of BFS 2024:2 under their groups, each
       * with the swatch the plan view paints (viz/op-symbols).
       */
      function legendBlock(l) {
        const op = l.entries.some((e) => e.sym) ? leaflet.opSymbols() : null;
        const items = []; let group = null;
        for (const e of l.entries.slice(0, op ? 60 : 24)) {
          if (op && e.group && e.group !== group) { group = e.group; items.push(h('li', { class: 'dm-map-legend-group', 'data-map-legend-group': e.group }, h('strong', { class: 'dm-small', text: e.group }))); }
          items.push(h('li', { 'data-map-legend-entry': e.sym ? e.sym.key : null }, op && e.sym ? op.swatch(e.sym, 28, 14) : h('span', { class: 'dm-map-legend-swatch', style: { background: e.color } }), h('span', { class: 'dm-truncate', text: e.label })));
        }
        return h('div', { class: 'dm-map-legend-block' }, h('strong', { class: 'dm-small', text: l.name }), h('ul', { class: 'dm-map-legend-list' }, items));
      }
      /** The inspector: the legend and the clicked feature. */
      /**
       * The panel's sections in the inspector (ui/pane-sections, B-154): the legend (how the map is used in its tip, B-151) and the
       * feature chosen with its layer's name.
       * @returns {Array<{id: string, title: string, content: any, tip?: string}>}
       */
      function inspector() {
        const out = [];
        if (legend.length) out.push({ id: 'legend', title: t('map.legend'), tip: t('map.help'), content: legend.map((l) => legendBlock(l)) });
        if (selected) {
          const props = selected.properties || {};
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = Object.keys(props).slice(0, 40).map((k) => ({ label: k, value: props[k] === null || props[k] === undefined ? '' : String(props[k]) }));
          out.push({ id: 'selected', title: t('map.selected'), content: [selected.layer ? h('p', { class: 'dm-small', text: selected.layer.name }) : null, kv] });
        }
        return out;
      }

      renderSide();
      schedule(0);
      return { el, side, bar, exportBlob, thumbnail, inspector, destroy: () => { clearTimeout(timer); seq++; if (handle) handle.finalize(); }, redraw: () => schedule(0) };
    }
    return { create };
  });
})();
