// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Platsmodell ur kartan (PLAN 17 h item 8, B-202 = F626 c), a form of Hantera's Ny datamängd: the person marks an area on the map
 * (a rectangle or a polygon drawn in OpenLayers) and gets the site as IFC. The form shows the area, the terrain points it takes at
 * the cell chosen (1, 2 or 5 m) against the core's limit, and the coordinate system the place gets (data/site-model: the local
 * SWEREF 99 zone with RH 2000, the origin at the area's middle in whole metres). By default a new site model is made (a model
 * of its own, IFC4, with a project and a site and no building, data/ifc-new), whose map conversion and terrain then stand as two
 * steps in Ändringar in Bearbeta for the person to approve; or the terrain goes into a model of the workspace already placed on
 * the map (a model not placed is told so, with Placera på kartan offered). The heights come from Lantmäteriet's terrain model
 * (api/heights `grid`), which asks for its consent and the Geotorget key on the person's press, here (P-2101), as Modellera's Terräng does.
 * Nothing is fetched before that press, and no background map before the person chooses one (ui/viz/basemap-choice) or presses
 * Visa karta in the empty map; a place is searched by its name on a press of its own (ui/viz/map-start). The layers
 * beside the terrain (P-27: buildings, property boundaries, roads, water, land cover, trees) are datasets of the workspace, chosen in
 * ui/datasets/site-parts-form and made into steps by data/site-parts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/site-from-map', ['ui/base', 'ui/basic', 'data/site-model', 'data/geo', 'data/model', 'viz/ol-map', 'viz/ol', 'viz/theme', 'ui/viz/basemap-choice', 'data/site-parts', 'ui/datasets/site-parts-form', 'data/plan-underlay', 'ui/viz/map-start'], (base, basic, siteModel, geo, model, olMap, olMod, theme, basemapChoice, siteParts, partsForm, planUnderlay, mapStart) => {
    const { h, t, i18n, replace, keepText, forgetText } = base;
    /** The name typed is kept while the app is open: the form is made anew when the person has been in another mode. */
    const NAME = 'sitemodel.name';
    const HEIGHT = 360;
    /** Close enough to see a plot. */
    const FIT_ZOOM = 18;
    /** Sweden, where the map starts before an area is marked. */
    const START = { center: [62.5, 16.5], zoom: 4 };
    /** An area farther than this from the model it goes into is told of, in metres. */
    const FAR = 1000;
    const fmt = (v, digits = 0) => i18n.formatNumber(Number(v), { maximumFractionDigits: digits });

    /**
     * The form, its map drawn once and kept while the form lives.
     * @param {{datasets: () => any[], onCreated?: (meta: any) => Promise<any>, open: (id: string, extra?: any) => void, said?: (text: string) => void, tileFactory?: Function}} options
     *   datasets: the workspace's datasets (the models offered); onCreated: the new model's record into its folder (answers the
     *   record); open: a model opened in Bearbeta with what the store is given (openModelAi, openModelPlace); said: a message of success
     * @returns {{el: HTMLElement, state: any, setArea: (ring: number[][]|null) => void, plan: () => any, parts: any, make: () => Promise<string|null>, refresh: () => void, destroy: () => void}}
     */
    function create(options) {
      const s = { ring: /** @type {number[][]|null} */ (null), cell: 1, target: 'new', modelId: '', name: '', placeName: '', kommunkod: '', placing: /** @type {Promise<void>|null} */ (null), basemap: 'none', orthos: [], note: '',
        drawing: '', busy: '', error: '', notPlaced: '', outside: false, placed: /** @type {Record<string, string>} */ ({}), gone: false };
      const el = h('div', { class: 'dm-stack', 'data-site-from-map': '' });
      const mapEl = h('div', { 'aria-label': t('sitemodel.map'), 'data-site-from-map-view': '' });
      const bar = h('div', { class: 'dm-row-wrap' });
      const tools = h('div', { class: 'dm-row-wrap', 'data-site-from-map-tools': '' });
      const noteEl = h('p', { class: 'dm-help dm-xs', 'data-site-from-map-note': '' });
      const body = h('div', { class: 'dm-stack' });
      const parts = partsForm.create({ datasets: options.datasets, onChange: () => render() });
      let handle = null; let marks = null; let drawing = null; let seq = 0;
      /** Visa karta over the empty map (ui/viz/map-start), until an area is drawn. */ let start = /** @type {HTMLElement|null} */ (null);
      const search = mapStart.search({ map: () => handle, key: 'site' });

      /** Places of the models read. @type {Record<string, any>} */ const places = {};
      const plan = () => (s.ring ? siteModel.planOf(s.ring, s.cell, s.kommunkod) : null);
      const models = () => (options.datasets() || []).filter((m) => model.isModel(m) && !model.isDxf(m));
      const chosenModel = () => { const list = models(); return list.find((m) => m.id === s.modelId) || list[0] || null; };
      /** The default name of a new site model: the municipality, else the latitude and longitude of the origin. */
      const defaultName = (p) => (s.placeName ? t('sitemodel.name.place', { place: s.placeName }) : p ? t('sitemodel.name.at', { lat: fmt(p.latitude, 4), lon: fmt(p.longitude, 4) }) : t('sitemodel.name.none'));

      /** What a terrain with too many points is told: the cell that would do, or a smaller area when none offered would. */
      const tooMany = (p) => t('sitemodel.err.many', { n: fmt(p.points), most: fmt(p.most) }) + ' ' + (p.fits > siteModel.COARSEST ? t('sitemodel.err.smaller') : t('sitemodel.err.cell', { cell: fmt(p.fits, 1) }));
      /** How far the area is from the model the terrain goes into, when that is more than FAR; else 0. @param {any} p */
      function farAway(p) {
        const m = s.target === 'existing' ? chosenModel() : null;
        const far = m && p ? siteModel.distanceTo(places[m.id], p) : null;
        return far !== null && far > FAR ? far : 0;
      }
      /** The map to the model chosen, unless an area by it is marked already. */
      function goToModel() {
        const m = s.target === 'existing' ? chosenModel() : null;
        if (!handle || !m || !places[m.id] || (s.ring && !farAway(plan()))) return;
        const at = places[m.id].toTM(0, 0); const ll = geo.swerefToWgs84(at[0], at[1], 3006);
        if (!ll.every(Number.isFinite)) return;
        const c = handle.ol.proj.fromLonLat(ll, handle.map.getView().getProjection());
        handle.fitExtent([c[0] - 200, c[1] - 200, c[0] + 200, c[1] + 200], { maxZoom: FIT_ZOOM });
      }

      /** The area marked, as a ring of [lon, lat]; null clears it. @param {number[][]|null} ring */
      function setArea(ring) {
        s.ring = ring && ring.length >= 3 ? ring.map((p) => [Number(p[0]), Number(p[1])]) : null;
        s.error = ''; s.placeName = ''; s.kommunkod = ''; s.outside = false;
        // A coarse cell was offered for the area before.
        if (!siteModel.CELLS.includes(s.cell)) s.cell = siteModel.CELLS[0];
        const p = plan();
        const marked = s.ring;
        // The municipality names the model and says its zone (P-1448).
        s.placing = p ? siteModel.municipalityAt(p.longitude, p.latitude).then((m) => { if (!s.gone && s.ring === marked) { s.placeName = m ? m.name : ''; s.kommunkod = m ? m.code : ''; s.outside = !m; render(); } }) : null;
        render(); mark();
      }
      /** The area on the map. */
      function mark() {
        if (!handle) return;
        if (marks) { marks.remove(); marks = null; }
        if (!s.ring) return;
        if (start) start.remove();
        const closed = s.ring.concat([s.ring[0]]);
        marks = handle.mark([{ type: 'Polygon', coordinates: [closed] }], { width: 2, fillOpacity: 0.15 });
        if (marks.extent) handle.fitExtent(marks.extent, { pad: 0.3, maxZoom: FIT_ZOOM });
      }
      /** The sketch's style: the accent colour. */
      function accent(ol) {
        const color = theme.tokens().accent;
        return new ol.style.Style({ stroke: new ol.style.Stroke({ color, width: 2 }), fill: new ol.style.Fill({ color: olMod.rgba(color, 0.15) }), image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: olMod.rgba(color, 0.4) }), stroke: new ol.style.Stroke({ color, width: 2 }) }) });
      }
      /** Drawing a rectangle ('box') or a polygon ('polygon') on the map; the area drawn replaces the one before. @param {string} kind */
      function startDraw(kind) {
        if (!handle) return;
        stopDraw();
        if (start) start.remove();
        const ol = handle.ol;
        const source = new ol.source.Vector();
        const layer = new ol.layer.Vector({ source, style: accent(ol), zIndex: handle.nextZ() });
        const draw = kind === 'box' && ol.interaction.Draw.createBox
          ? new ol.interaction.Draw({ source, type: 'Circle', geometryFunction: ol.interaction.Draw.createBox(), style: accent(ol) })
          : new ol.interaction.Draw({ source, type: 'Polygon', style: accent(ol) });
        draw.on('drawend', (e) => {
          const ring = e.feature.getGeometry().getCoordinates()[0].map((c) => handle.toLonLat(c));
          // After Draw's own handling of the event, so that its layer can be left behind.
          setTimeout(() => { stopDraw(); setArea(ring); }, 0);
        });
        handle.map.addLayer(layer);
        handle.map.addInteraction(draw);
        drawing = { draw, layer };
        s.drawing = kind;
        handle.setInteractive(false);
        renderTools();
      }
      function stopDraw() {
        if (drawing && handle) { handle.map.removeInteraction(drawing.draw); handle.map.removeLayer(drawing.layer); }
        drawing = null; s.drawing = '';
        if (handle) handle.setInteractive(true);
        renderTools();
      }
      function renderTools() {
        const tool = (kind, icon) => basic.button({ label: t('sitemodel.draw.' + kind), icon, size: 'sm', variant: 'ghost', pressed: String(s.drawing === kind), title: t('sitemodel.draw.' + kind + '.tip'), ['data-site-from-map-draw']: kind,
          onClick: () => { if (s.drawing === kind) stopDraw(); else startDraw(kind); } });
        replace(tools, tool('box', 'square-dashed'), tool('polygon', 'spline'),
          s.ring ? basic.button({ label: t('sitemodel.draw.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('sitemodel.draw.clear.tip'), 'data-site-from-map-clear': '', onClick: () => setArea(null) }) : null,
          h('span', { class: 'dm-help dm-xs', text: t(s.drawing ? 'sitemodel.draw.' + s.drawing + '.hint' : s.ring ? 'sitemodel.draw.again' : 'sitemodel.draw.hint') }));
      }

      async function drawMap() {
        const my = ++seq;
        stopDraw();
        const was = handle ? olMap.seen(handle) : null;
        if (handle) { handle.finalize(); handle = null; marks = null; }
        mapEl.replaceChildren();
        try {
          const chart = { kind: 'map', name: '', map: { layers: [], basemap: s.basemap, custom: { url: '', attribution: '' }, legend: false, height: HEIGHT, view: START } };
          const hd = await olMap.create(mapEl, chart, { height: HEIGHT, fitMaxZoom: FIT_ZOOM, tileFactory: options.tileFactory });
          if (my !== seq || s.gone) { hd.finalize(); return; }
          handle = hd;
          hd.map.updateSize();
          mark();
          if (!s.ring) goToModel();
          // Another background map under the same part of the map.
          if (was) olMap.show(hd, was);
          start = !s.ring && (s.basemap === 'none' || hd.info.basemapDenied) ? mapStart.button(hd, () => { s.basemap = 'osm'; return drawMap(); }) : null;
          renderTools();
          const [west, south, east, north] = hd.viewBox();
          s.orthos = await basemapChoice.options({ box: { minX: west, minY: south, maxX: east, maxY: north } });
          if (my !== seq) return;
          const notes = [];
          if (hd.info.basemapView) {
            await basemapChoice.drawView(hd, { load: true, redraw: () => drawMap() });
            if (my !== seq) return;
          }
          if (hd.info.basemapDenied) notes.push(t('map.basemap.denied'));
          if (hd.info.basemapKey) notes.push(basemapChoice.keyNotice(hd.info));
          s.note = notes.join(' ');
        } catch (err) { if (my === seq) s.note = String((err && err.message) || err); }
        if (my === seq) renderBar();
      }
      function renderBar() {
        const choices = [{ value: 'none', label: t('map.basemap.none') }, { value: 'osm', label: t('map.basemap.osm') }].concat(s.orthos);
        replace(bar, basic.select(t('map.basemap'), choices, s.basemap, async (v) => {
          if (v !== 'none' && !(await basemapChoice.ensure(v))) { renderBar(); return; }
          s.basemap = v; drawMap();
        }, { inline: '', 'data-site-from-map-basemap': '' }));
        noteEl.textContent = s.note;
      }

      /** Whether a model is placed on the map: 'map', 'site' (only IfcSite's latitude and longitude) or 'none'. @param {string} id */
      async function placementOf(id) {
        const [planCheck] = await D.ensure(['kontrollera'], () => [D.require('data/plan-check')]);
        return planCheck.placeOf(id);
      }
      /**
       * The steps with the layers chosen after them, and what came of each; the terrain's step is left out when the terrain is off.
       * @param {Array<{tool: string, args: any}>} steps the last of them create_terrain @param {any} p the plan
       * @param {(e: number, n: number) => number[]} fromTM @param {number|null|undefined} z0 the height above the sea of the project's zero
       * @param {string} [file] the header, site, roads and buildings of the model the layers go into (data/model-links spatialOf)
       */
      async function withLayers(steps, p, fromTM, z0, file = '') {
        const terrain = steps[steps.length - 1];
        const head = parts.state.terrain ? steps : steps.slice(0, -1);
        const layers = parts.layers();
        if (!layers.length) return { steps: head, said: '' };
        s.busy = 'layers'; render();
        const day = D.require('ui/i18n').formatDate();
        const got = await siteParts.stepsOf({ layers, terrain: terrain.args, area: p.ring, fromTM, schema: (/FILE_SCHEMA\s*\(\s*\(\s*'(IFC\w*?)(?:_ADD\d|_TC\d)*'/i.exec(file) || ['', 'IFC4'])[1].toUpperCase(),
          names: siteParts.buildingNames(file), ...siteParts.roadsIn(file), before: head.length, refs: parts.state.terrain ? 1 : 0, height: parts.state.height, width: parts.state.width, z0,
          terrainSource: parts.state.terrain ? { name: t('sitemodel.source.terrain'), description: [t('sitemodel.source.by', { by: 'Lantmäteriet' }), t('sitemodel.source.licence', { licence: 'CC BY 4.0' }), t('sitemodel.source.day', { day })].join(' ') } : null });
        if (!head.length && !got.steps.length) throw new Error(t('sitemodel.err.nolayers'));
        return { steps: head.concat(got.steps), said: partsForm.said(got.layers) };
      }
      /** The model chosen's placement, read once and kept, and the form drawn again. */
      function checkPlaced() {
        const m = chosenModel();
        if (!m || s.placed[m.id]) return;
        s.placed[m.id] = 'reading';
        placementOf(m.id).then((place) => { s.placed[m.id] = place ? place.from : 'none'; places[m.id] = place; if (!s.gone) { render(); goToModel(); } }, (err) => { s.placed[m.id] = 'none'; D.log('site-from-map', err); });
      }

      /**
       * Skapa platsmodell / Lägg till terrängen: the heights over the area (consent and key asked now), then a new site model with its
       * steps, or the terrain step for the model chosen, opened in Bearbeta with the steps in Ändringar. Answers the model's id.
       * @returns {Promise<string|null>}
       */
      async function make() {
        if (s.busy) return null;
        s.busy = 'place';
        // The zone of the municipality, should the button be pressed before it is known.
        try { await s.placing; } finally { s.busy = ''; }
        const p = plan();
        s.error = ''; s.notPlaced = '';
        if (!p) { s.error = t('sitemodel.err.area'); render(); return null; }
        if (p.over) { s.error = tooMany(p); render(); return null; }
        const existing = s.target === 'existing' ? chosenModel() : null;
        if (!parts.state.terrain && !parts.layers().length && existing) { s.error = t('sitemodel.err.nothing'); render(); return null; }
        if (s.target === 'existing' && !existing) { s.error = t('sitemodel.err.nomodel'); render(); return null; }
        try {
          let place = null;
          if (existing) {
            place = await placementOf(existing.id);
            if (!place || place.from !== 'map') { s.notPlaced = existing.id; s.error = t('sitemodel.err.noplace', { name: existing.name }); return null; }
          }
          s.busy = 'heights'; render();
          const heights = await D.ensure(['api'], () => D.require('api/heights'));
          const grid = await D.require('ui/viz/basemap-choice').withHeightKey(() => heights.grid(p.box, { cell: p.used, ask: true }));
          if (existing) {
            const into = siteModel.terrainInto(grid, p, place, t('sitemodel.terrain'));
            const got = await withLayers(into, p, /** @type {any} */ (planUnderlay.fromTMOf(place)), place.z0, await D.require('data/model-links').spatialOf(existing.id));
            if (got.said && options.said) options.said(got.said);
            // No longer busy before Bearbeta opens: Hantera keeps a form's page while the form makes its dataset (new-dataset claims).
            s.busy = '';
            options.open(existing.id, { openModelAi: { datasetId: existing.id, mode: 'change', steps: got.steps } });
            return existing.id;
          }
          const name = String(s.name || '').trim() || defaultName(p);
          const built = siteModel.stepsOf(grid, p, { terrain: t('sitemodel.terrain') });
          const got = await withLayers(built.steps, p, siteModel.fromTMOf(p), built.elevation);
          s.busy = 'model'; render();
          const ifcNew = await D.ensure(['model-new'], () => D.require('data/ifc-new'));
          const res = await ifcNew.create({ name, schema: 'IFC4', project: name, site: s.placeName || name, siteOnly: true });
          const meta = options.onCreated ? await options.onCreated(res.dataset) : res.dataset;
          forgetText(NAME);
          if (options.said) options.said(t('sitemodel.done', { name: meta.name, crs: geo.crsText(p.crs), elevation: fmt(built.elevation) }) + (got.said ? ' ' + got.said : ''));
          s.busy = '';
          options.open(meta.id, { openModelAi: { datasetId: meta.id, mode: 'change', steps: got.steps } });
          return meta.id;
        } catch (err) {
          if (err && err.code === 'nokey') return null;
          s.error = String((err && err.message) || err);
          D.log('site-from-map', err);
          return null;
        } finally { s.busy = ''; if (!s.gone) render(); }
      }

      function facts(p) {
        if (!p) return h('p', { class: 'dm-help dm-xs', 'data-site-from-map-facts': '', text: t('sitemodel.noarea') });
        const lines = [h('p', { class: 'dm-help dm-xs', 'data-site-from-map-facts': String(p.points), text: t('sitemodel.facts', { area: fmt(p.area), ha: fmt(p.area / 10000, 2), points: fmt(p.points), cell: fmt(p.used, 2), most: fmt(p.most) }) })];
        if (p.used > p.cell) lines.push(h('p', { class: 'dm-help dm-xs', 'data-site-from-map-coarse': '', text: t('sitemodel.coarse', { cell: fmt(p.used, 2) }) }));
        if (p.over) lines.push(h('p', { class: 'dm-warn dm-xs', 'data-site-from-map-over': '', text: tooMany(p) }));
        if (s.outside && parts.state.terrain) lines.push(h('p', { class: 'dm-warn dm-xs', 'data-site-from-map-outside': '', text: t('sitemodel.outside') }));
        if (s.target === 'new') lines.push(h('p', { class: 'dm-help dm-xs', 'data-site-from-map-crs': p.crs, text: t('sitemodel.crs', { crs: geo.crsText(p.crs), e: fmt(p.eastings), n: fmt(p.northings) }) + (p.municipal ? ' ' + t('sitemodel.crs.kommun', { kommun: s.placeName }) : '') }));
        return h('div', { class: 'dm-stack-xs' }, ...lines);
      }
      /** The cells to choose among: with the one that would do when none of the usual ones does. @param {any} p */
      function cells(p) {
        const more = [s.cell].concat(p && p.over && p.fits <= siteModel.COARSEST ? [p.fits] : []).filter((c) => !siteModel.CELLS.includes(c));
        return siteModel.CELLS.concat(Array.from(new Set(more)).sort((a, b) => a - b));
      }
      function targetPart() {
        const list = models();
        const fields = [basic.select(t('sitemodel.target'), ['new', 'existing'].map((v) => ({ value: v, label: t('sitemodel.target.' + v) })), s.target, (v) => { s.target = v; s.error = ''; s.notPlaced = ''; setTimeout(goToModel, 0); render(); }, { inline: '', title: t('sitemodel.target.tip'), 'data-site-from-map-target': '' })];
        if (s.target === 'new') {
          const name = keepText(NAME, h('dm-input', { label: t('sitemodel.name'), placeholder: defaultName(plan()), inline: '', 'data-site-from-map-name': '' }));
          s.name = String(name.value || '');
          name.addEventListener('input', () => { s.name = String(name.value || ''); });
          fields.push(name);
        } else if (list.length) {
          const m = chosenModel();
          fields.push(basic.select(t('sitemodel.model'), list.map((x) => ({ value: x.id, label: x.name })), m ? m.id : '', (v) => { s.modelId = v; s.error = ''; s.notPlaced = ''; render(); goToModel(); }, { inline: '', 'data-site-from-map-model': '' }));
        }
        const row = h('div', { class: 'dm-row-wrap' }, ...fields,
          basic.select(t('sitemodel.cell'), cells(plan()).map((c) => ({ value: String(c), label: t('sitemodel.cell.m', { n: c }) })), String(s.cell), (v) => { s.cell = Number(v) || 1; render(); }, { inline: '', title: t('sitemodel.cell.tip'), 'data-site-from-map-cell': '' }));
        if (s.target !== 'existing') return [row];
        if (!list.length) return [row, h('p', { class: 'dm-help dm-xs', 'data-site-from-map-nomodel': '', text: t('sitemodel.err.nomodel') })];
        checkPlaced();
        const m = chosenModel();
        const how = m ? s.placed[m.id] : '';
        const far = farAway(plan());
        if (m && far) return [row, h('p', { class: 'dm-warn dm-xs', 'data-site-from-map-far': String(Math.round(far)), text: t('sitemodel.far', { name: m.name, km: fmt(far / 1000, 1) }) })];
        return [row, how && how !== 'reading' ? h('p', { class: how === 'map' ? 'dm-help dm-xs' : 'dm-warn dm-xs', 'data-site-from-map-placed': how, text: t('sitemodel.placed.' + (how === 'map' ? 'map' : 'none'), { name: m.name }) }) : null];
      }
      function render() {
        if (s.gone) return;
        const p = plan();
        const label = s.busy ? t('sitemodel.busy.' + s.busy) : t(s.target === 'existing' ? 'sitemodel.add' : 'sitemodel.create');
        const offerPlace = s.notPlaced || (s.target === 'existing' && chosenModel() && s.placed[chosenModel().id] && !['map', 'reading'].includes(s.placed[chosenModel().id]) ? chosenModel().id : '');
        replace(body,
          facts(p),
          ...targetPart(),
          parts.el,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-site-from-map-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label, icon: s.target === 'existing' ? 'chart-area' : 'map', variant: 'primary', loading: !!s.busy, disabled: !p || p.over || s.busy ? '' : null, title: t(s.target === 'existing' ? 'sitemodel.add.tip' : 'sitemodel.create.tip'), 'data-site-from-map-make': '', onClick: () => { void make(); } }),
            offerPlace ? basic.button({ label: t('place.button'), icon: 'map-pin', title: t('sitemodel.place.tip'), 'data-site-from-map-place': '', onClick: () => options.open(offerPlace, { openModelPlace: { datasetId: offerPlace } }) }) : null),
          h('p', { class: 'dm-help dm-xs', text: t('sitemodel.heights') }));
        renderTools();
      }
      replace(el, h('p', { class: 'dm-help', text: t('sitemodel.lead') }), bar, search && search.el, tools, mapEl, noteEl, body);
      parts.refresh();
      render();
      renderBar();
      drawMap();
      const api = { el, state: s, setArea, plan, make, parts, refresh: () => { parts.refresh(); render(); if (handle) handle.refresh(); },
        destroy: () => { s.gone = true; seq++; stopDraw(); if (handle) { handle.finalize(); handle = null; } } };
      // The form on its element, as a map's on its own (viz/ol-map _dmMap): a test sets the area there without drawing.
      /** @type {any} */ (el)._dmSiteForm = api;
      return api;
    }
    return { create };
  });
})();
