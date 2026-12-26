// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Placera på kartan (phase 3 c, B-106, the plan's E6): the model's place on the map as one step set_site in Ändringar. The person
 * chooses a projected system and gives the origin (a click on the map, or eastings and northings), its height and the rotation, as
 * an angle of the model's X axis from grid east or as the bearing of project north; the meridian convergence at the origin shows
 * how far grid north is from true north. Inpassning finds the rotation and the origin from two or more points measured on the site
 * (data/georef `fit`, the scale held at 1), with each point's residual. The checks of the georeference the model has (data/georef
 * `checks`) stand at the top. The model's extent is drawn on the map at the place given. Nothing is fetched until the person
 * chooses a background map and gives the consent for background maps (ui/viz/basemap-choice). Under the checks stands the place's
 * basis (prövningsgrund, PLAN 25 step 8 P1 a, ui/kinds/plan-basis-view) at the middle of the model's extent as it is placed, from
 * the workspace's plans, when the host gives them. Hämta ur planen (PLAN 25 step 8 P2, data/site-facts) adds the steps that write
 * what applies at the place on IFC's own places: the binding plan as a document reference on the IfcSite, its limits there in
 * Pset_SiteCommon, and the property from a property layer of the workspace in Pset_LandRegistration; each step stands in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/place-map', ['ui/base', 'ui/basic', 'data/georef', 'data/geo', 'viz/ol-map', 'ui/viz/basemap-choice', 'ui/kinds/plan-basis-view', 'data/country', 'ui/viz/map-start'], (base, basic, georef, geo, olMap, basemapChoice, basisView, country, mapStart) => {
    /** A compound code (a plan system with the country's heights) as its plan system: SWEREF 99 + RH 2000, ETRS89 / UTM + NN2000. */
    const planeOf = (code) => (code && code >= 5845 && code <= 5857 ? (code === 5845 ? 3006 : code - 5846 + 3007) : code && code >= 5971 && code <= 5976 ? code - 5971 + 25831 : code);
    const { h, t, i18n, replace } = base;
    const HEIGHT = 260;
    /** Close enough to see a house. */
    const FIT_ZOOM = 19;
    /** Sweden's orthophoto is read for a square of at least this many metres around the place. */
    const SITE_SIDE = 250;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    /** A number kept with a point, as the interface's language writes it. */
    const shown = (v) => (/^[-+]?\d+\.\d+$/.test(String(v)) ? String(v).replace('.', i18n.formatNumber(1.5, { maximumFractionDigits: 1 }).charAt(1)) : v);
    const fmt = (v, digits = 3) => i18n.formatNumber(Number(v), { maximumFractionDigits: digits });

    /**
     * @param {{datasetId: string, text: () => Promise<string>, bounds: () => ({min: number[], max: number[]}|null), add: (name: string, args: any) => any, onDone: (added: number) => void, tileFactory?: Function, datasets?: () => any[], onFetch?: () => void}} options
     *   text: the model's STEP text (its start); bounds: the model's extent in its own metres; add: a step into Ändringar ({error} when refused);
     *   datasets: the workspace's datasets, for the place's basis (none without them); onFetch: open the place where plans are fetched
     * @returns {{el: HTMLElement, state: any, setOrigin: (e: number, n: number) => void, apply: () => Promise<number>, fitPoints: () => any, destroy: () => void}}
     */
    function create(options) {
      const s = { loading: true, error: '', level: 0, findings: /** @type {any[]} */ ([]), crs: String(country.profile().crs.plan[0] || georef.SYSTEMS[0].value), values: { eastings: '', northings: '', height: '', rotation: '0' },
        pairs: [{ x: '', y: '', e: '', n: '' }, { x: '', y: '', e: '', n: '' }], fitted: /** @type {any} */ (null), fitError: '', fitOpen: false, basemap: 'none', orthos: [], note: '', adding: false, gone: false,
        fromPlan: /** @type {{busy: boolean, lines: string[], error: string, done: boolean}} */ ({ busy: false, lines: [], error: '', done: false }) };
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-place-map': '' });
      const mapEl = h('div', { 'aria-label': t('place.map'), 'data-place-map-view': '' });
      // The panel scrolls past the map: the wheel zooms it once it is chosen (clicked or tabbed to), or with Ctrl.
      mapEl.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey && !mapEl.contains(document.activeElement)) e.stopPropagation(); }, { capture: true, passive: true });
      let handle = null; let marks = null; let seq = 0; let bounds = null;
      /** Visa karta over the empty map (ui/viz/map-start), until the model stands on it. */ let start = /** @type {HTMLElement|null} */ (null);
      const search = mapStart.search({ map: () => handle, key: 'place' });
      const basis = options.datasets ? basisView.create({ modelId: options.datasetId, datasets: options.datasets, onFetch: options.onFetch }) : null;
      let basisAt = '';
      /** What the person has put in the fields, for ui/bearbeta/unsaved. */
      const given = () => ({ crs: s.crs, values: Object.assign({}, s.values), pairs: s.pairs.map((p) => Object.assign({}, p)), fitOpen: s.fitOpen });
      let release = () => {};
      const crsName = () => 'EPSG:' + s.crs;
      const num = (key) => numberOf(s.values[key]);
      const rotation = () => { const r = num('rotation'); return Number.isFinite(r) ? r : 0; };
      const place = () => (Number.isFinite(num('eastings')) && Number.isFinite(num('northings')) ? { eastings: num('eastings'), northings: num('northings'), rotation: rotation() } : null);

      async function load() {
        try {
          const text = await options.text();
          bounds = options.bounds();
          const got = georef.checks(text, { bounds });
          if (s.gone) return;
          s.level = got.level; s.findings = got.findings;
          const p = got.place;
          const code = p ? geo.crsCode(p.crs) : null;
          // A compound code (SWEREF 99 TM + RH 2000 and the zones, ETRS89 / UTM + NN2000) is offered as its plane system.
          const plane = planeOf(code);
          if (p && plane && georef.SYSTEMS.some((x) => x.value === String(plane))) {
            s.crs = String(plane);
            s.values = { eastings: String(p.eastings), northings: String(p.northings), height: p.height === null || p.height === undefined ? '' : String(p.height), rotation: String(Math.round(p.rotation * 1e6) / 1e6) };
          } else {
            const site = got.findings.find((f) => f.code === 'site');
            const en = site ? geo.fromWgs84(site.lon, site.lat, Number(s.crs)) : null;
            if (en) { s.values.eastings = String(Math.round(en[0] * 1000) / 1000); s.values.northings = String(Math.round(en[1] * 1000) / 1000); }
          }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.loading = false;
        const was = JSON.stringify([s.crs, s.values, s.pairs]);
        release = D.require('ui/bearbeta/unsaved').attach({ datasetId: options.datasetId, key: 'place', name: t('place.button'), el,
          read: () => (JSON.stringify([s.crs, s.values, s.pairs]) === was ? null : { was, now: given() }),
          write: (d, anyway) => {
            if (d.was !== was && !anyway) return JSON.stringify([d.now.crs, d.now.values, d.now.pairs]) === was ? null : false;
            Object.assign(s, d.now); if (anyway) { render(); placeBasis(); mark(); } return true;
          } });
        render();
        placeBasis();
        draw();
      }

      /** The origin where the person clicked or pointed, in the chosen system. @param {number} e @param {number} n */
      function setOrigin(e, n) {
        s.values.eastings = String(Math.round(e * 1000) / 1000); s.values.northings = String(Math.round(n * 1000) / 1000);
        render(); mark();
      }
      /** The place's basis at the middle of the model's extent (its origin without one), in SWEREF 99 TM, when the place has moved. */
      function placeBasis() {
        if (!basis) return;
        const p = place();
        const x = bounds ? (bounds.min[0] + bounds.max[0]) / 2 : 0; const y = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
        const m = p ? georef.toMap(p, x, y) : null;
        const ll = m ? georef.lonLatOf(crsName(), m[0], m[1]) : null;
        const tm = ll ? geo.wgs84ToSweref(ll[0], ll[1]) : null;
        const at = tm && Number.isFinite(tm[0]) && Number.isFinite(tm[1]) ? { e: tm[0], n: tm[1] } : null;
        const key = at ? `${Math.round(at.e)},${Math.round(at.n)}` : 'none';
        if (key === basisAt) return;
        basisAt = key;
        basis.update(at, bounds ? 'extent' : 'origin');
      }
      /** The model's extent and its origin on the map, at the place given. */
      function mark() {
        placeBasis();
        if (!handle) return;
        if (marks) { marks.remove(); marks = null; }
        const p = place();
        if (!p) return;
        if (start) start.remove();
        if (search) search.settle();
        const ll = (x, y) => { const m = georef.toMap(p, x, y); return georef.lonLatOf(crsName(), m[0], m[1]); };
        const shapes = [];
        const origin = ll(0, 0);
        if (origin) shapes.push({ type: 'Point', coordinates: origin });
        if (bounds) {
          const ring = [[bounds.min[0], bounds.min[1]], [bounds.max[0], bounds.min[1]], [bounds.max[0], bounds.max[1]], [bounds.min[0], bounds.max[1]], [bounds.min[0], bounds.min[1]]].map(([x, y]) => ll(x, y));
          if (ring.every(Boolean)) shapes.push({ type: 'Polygon', coordinates: [ring] });
        }
        marks = handle.mark(shapes, { width: 2, fillOpacity: 0.15, radius: 6 });
        if (marks.extent) handle.fitExtent(marks.extent, { pad: 0.5, maxZoom: FIT_ZOOM });
      }
      async function draw() {
        const my = ++seq;
        const was = handle ? olMap.seen(handle) : null;
        if (handle) { handle.finalize(); handle = null; marks = null; }
        mapEl.replaceChildren();
        try {
          const chart = { kind: 'map', name: '', map: { layers: [], basemap: s.basemap, custom: { url: '', attribution: '' }, legend: false, height: HEIGHT } };
          const hd = await olMap.create(mapEl, chart, { height: HEIGHT, fitMaxZoom: FIT_ZOOM, tileFactory: options.tileFactory });
          if (my !== seq || s.gone) { hd.finalize(); return; }
          handle = hd;
          hd.map.updateSize();
          hd.map.on('singleclick', (ev) => {
            const [lon, lat] = hd.toLonLat(ev.coordinate);
            const en = geo.fromWgs84(lon, lat, Number(s.crs));
            if (en) setOrigin(en[0], en[1]);
          });
          mark();
          if (was) olMap.show(hd, was);
          start = !place() && (s.basemap === 'none' || hd.info.basemapDenied) ? mapStart.button(hd, () => { s.basemap = 'osm'; return draw(); }) : null;
          if (search) search.settle();
          const [west, south, east, north] = hd.viewBox();
          s.orthos = await basemapChoice.options({ box: { minX: west, minY: south, maxX: east, maxY: north } });
          if (my !== seq) return;
          const notes = [];
          if (hd.info.basemapView) {
            await basemapChoice.drawView(hd, { load: true, minSide: SITE_SIDE, redraw: () => draw() });
            if (my !== seq) return;
          }
          // Refused, the map has no background: the choice says so, and the same one can be chosen again.
          if (hd.info.basemapDenied) { notes.push(t('map.basemap.denied')); s.basemap = 'none'; }
          if (hd.info.basemapKey) notes.push(basemapChoice.keyNotice(hd.info));
          s.note = notes.join(' ');
        } catch (err) { if (my === seq) s.note = String((err && err.message) || err); }
        if (my === seq) renderBar();
      }
      const bar = h('div', { class: 'dm-row-wrap' });
      const noteEl = h('p', { class: 'dm-help dm-xs', 'data-place-map-note': '' });
      function renderBar() {
        const choices = [{ value: 'none', label: t('map.basemap.none') }, { value: 'osm', label: t('map.basemap.osm') }].concat(s.orthos);
        replace(bar, basic.select(t('map.basemap'), choices, s.basemap, async (v) => {
          if (v !== 'none' && !(await basemapChoice.ensure(v))) { renderBar(); return; }
          s.basemap = v; draw();
        }, { inline: '', 'data-place-map-basemap': '' }));
        noteEl.textContent = s.note;
      }

      /** Inpassning of the pairs given: the result, or the reason none was found. */
      function fitPoints() {
        const pairs = s.pairs.map((p) => ({ x: numberOf(p.x), y: numberOf(p.y), e: numberOf(p.e), n: numberOf(p.n) }));
        s.fitted = georef.fit(pairs);
        s.fitError = s.fitted ? '' : t('place.fit.none');
        render();
        // Below what the inspector shows: the answer comes into view (P-1538).
        const told = el.querySelector('[data-place-map-fit-result], [data-place-map-fit-error]'); if (told) told.scrollIntoView({ block: 'nearest' });
        return s.fitted;
      }
      function useFit() {
        const f = s.fitted;
        if (!f) return;
        s.values.eastings = String(Math.round(f.eastings * 1000) / 1000); s.values.northings = String(Math.round(f.northings * 1000) / 1000);
        s.values.rotation = String(Math.round(f.rotation * 1e6) / 1e6);
        render(); mark();
      }

      /** The step set_site of what is given, or an error. @returns {{args?: any, error?: string}} */
      function stepOf() {
        const p = place();
        if (!p) return { error: t('place.err.origin') };
        for (const key of ['height', 'rotation']) if (String(s.values[key]).trim() && !Number.isFinite(num(key))) return { error: t('element.edit.err.number', { field: t('place.' + key) }) };
        const args = georef.siteArgs(crsName(), p, num('height'));
        return args ? { args } : { error: t('place.err.crs', { crs: crsName() }) };
      }
      /**
       * Hämta ur planen: what applies at the place given, written as steps on IFC's places (data/site-facts). The place is the one in
       * the fields, so the person may fetch before the model is placed. @returns {Promise<number>} the steps added
       */
      async function fromPlan() {
        const f = s.fromPlan;
        if (f.busy || s.loading) return 0;
        const p = place();
        if (!p) { f.error = t('place.err.origin'); render(); return 0; }
        f.busy = true; f.error = ''; f.lines = []; f.done = false; render();
        let added = 0; let had = 0;
        const waitsAlready = () => {
          const ops = options.ops ? options.ops() : []; const last = ops[ops.length - 1]; const key = (op) => JSON.stringify([op.tool, op.ids, op.pset]);
          const before = last && ops.slice(0, -1).filter((op) => key(op) === key(last)).pop();
          return !!before && JSON.stringify(before) === JSON.stringify(last);
        };
        try {
          const siteFacts = await D.ensure(['kontrollera'], () => D.require('data/site-facts'));
          const crs = crsName();
          const at = { toTM: (x, y) => { const m = georef.toMap(p, x, y); const ll = m ? georef.lonLatOf(crs, m[0], m[1]) : null; return ll ? geo.wgs84ToSweref(ll[0], ll[1]) : [NaN, NaN]; } };
          const middle = bounds ? [(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2] : [0, 0];
          const siteId = siteFacts.siteIdOf(await options.text());
          if (!siteId) throw new Error(t('place.fromplan.nosite'));
          const facts = await siteFacts.factsAt(options.datasetId, at, middle, options.datasets ? options.datasets() : []);
          const steps = siteFacts.stepsOf(facts, siteId);
          if (!steps.length) f.error = t(facts.plan ? 'place.fromplan.nolimits' : 'place.fromplan.none', { basis: t('planbasis.' + facts.basis) });
          for (const [tool, args] of steps) {
            const out = (await options.add(tool, args)) || {};
            if (out.error) { f.error = String(out.error); break; }
            // Fetched again: a step that says what the last of its sort on the site says already is taken back.
            if (waitsAlready()) { await options.add('manage_changeset', { action: 'remove_last' }); had++; continue; }
            added++;
            f.lines.push(String(out.description || tool).replace(siteId, t('place.fromplan.site')));
          }
          if (had && !added && !f.error) f.lines.push(t('place.fromplan.already', { n: had }));
          if (facts.land) f.lines.push(t('place.fromplan.land', { layer: facts.land.layer }));
          if (added && facts.basis === 'forslag') f.lines.push(t('place.fromplan.proposal'));
          f.done = added > 0;
        } catch (err) {
          f.error = String((err && err.message) || err);
        }
        f.busy = false;
        if (!s.gone) render();
        return added;
      }
      /** The step into Ändringar; closes when it is in. @returns {Promise<number>} */
      async function apply() {
        if (s.adding || s.loading) return 0;
        const got = stepOf();
        if (got.error) { s.error = got.error; render(); return 0; }
        s.adding = true; s.error = ''; render();
        const out = (await options.add('set_site', got.args)) || {};
        s.adding = false;
        if (out.error) { s.error = String(out.error); render(); return 0; }
        options.onDone(1);
        return 1;
      }

      const input = (key, attrs) => {
        const i = /** @type {any} */ (h('dm-input', Object.assign({ label: t('place.' + key), value: shown(s.values[key]), inline: '', inputmode: 'decimal', 'data-place-map-field': key }, attrs || {})));
        i.addEventListener('input', () => { s.values[key] = String(i.value || ''); });
        i.addEventListener('change', () => { render(); mark(); });
        return i;
      };
      function northLine() {
        const p = place();
        const gamma = p ? georef.convergence(crsName(), p.eastings, p.northings) : null;
        const grid = georef.bearingOf(rotation());
        if (gamma === null) return h('p', { class: 'dm-help dm-xs', 'data-place-map-north': '', text: t('place.north.grid', { grid: fmt(grid, 2) }) });
        return h('p', { class: 'dm-help dm-xs', 'data-place-map-north': '', text: t('place.north', { grid: fmt(grid, 2), true: fmt(((grid + gamma) % 360 + 360) % 360, 2), convergence: fmt(gamma, 3) }) });
      }
      /** Coordinates that are not where the system is used: east and north the wrong way round, another system's, or a slip of the hand. */
      function strayLine() {
        const p = place(); if (!p) return null;
        const at = georef.systemsAt(p.eastings, p.northings); if (at.some((x) => x.value === String(s.crs))) return null;
        const named = (list) => list.map((x) => (georef.SYSTEMS.find((y) => y.value === x.value) || { label: x.value }).label).slice(0, 3).join(', ');
        const crs = named([{ value: String(s.crs) }]);
        const code = georef.systemsAt(p.northings, p.eastings).some((x) => x.value === String(s.crs)) ? 'swapped' : at.length ? 'other' : 'outside';
        return h('p', { class: 'dm-warn dm-xs', role: 'status', 'data-place-map-stray': code, text: t('place.stray.' + code, { crs, fits: named(at) }) });
      }
      function findingLine(f) {
        const v = { crs: f.crs, eastings: fmt(f.eastings), northings: fmt(f.northings), rotation: fmt(f.rotation, 4), n: f.n, contexts: f.contexts, scale: f.scale, unit: f.unit, ppm: fmt(georef.perKm(f), 0), distance: fmt((f.distance || 0) / 1000, 1) };
        return h('li', { class: f.level === 'ok' ? 'dm-help dm-xs' : 'dm-warn dm-xs', 'data-place-map-check': f.code, text: t('place.check.' + f.code, v) });
      }
      function fitRows() {
        const cell = (p, key) => { const i = /** @type {any} */ (h('dm-input', { label: t('place.fit.' + key), value: p[key], inline: '', inputmode: 'decimal' })); i.addEventListener('input', () => { p[key] = String(i.value || ''); }); return i; };
        const rows = s.pairs.map((p, i) => h('div', { class: 'dm-field-rows', role: 'group', 'aria-label': t('place.fit.point', { n: i + 1 }), 'data-place-map-pair': String(i) }, h('strong', { class: 'dm-small', text: t('place.fit.point', { n: i + 1 }) }), h('div', { class: 'dm-row-wrap' }, cell(p, 'x'), cell(p, 'y'), cell(p, 'e'), cell(p, 'n'))));
        const f = s.fitted;
        return h('details', { class: 'dm-more', 'data-place-map-fit': '', open: f || s.fitError || s.fitOpen ? true : null, ontoggle: (e) => { if (e.target.isConnected) s.fitOpen = e.target.open; } }, h('summary', { text: t('place.fit') }),
          h('p', { class: 'dm-help dm-xs', text: t('place.fit.hint') }), ...rows,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('place.fit.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('place.fit.add.tip'), 'data-place-map-fit-add': '', onClick: () => { s.pairs.push({ x: '', y: '', e: '', n: '' }); render(); } }),
            basic.button({ label: t('place.fit.run'), icon: 'play', size: 'sm', title: t('place.fit.run.tip'), 'data-place-map-fit-run': '', onClick: () => fitPoints() }),
            f ? basic.button({ label: t('place.fit.use'), icon: 'check', size: 'sm', title: t('place.fit.use.tip'), 'data-place-map-fit-use': '', onClick: useFit }) : null),
          f ? h('p', { class: 'dm-help dm-xs', 'data-place-map-fit-result': '', text: t('place.fit.result', { rotation: fmt(f.rotation, 4), eastings: fmt(f.eastings), northings: fmt(f.northings), residuals: f.residuals.map((d) => fmt(d, 3)).join(' · '), rms: fmt(f.rms, 3), scale: fmt(f.scale, 6) }) }) : null,
          s.fitError ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-place-map-fit-error': '', text: s.fitError }) : null);
      }
      function fromPlanPart() {
        // Hämta ur planen reads Swedish detailed plans: it belongs to the Swedish package (data/country, B-131).
        if (!country.shows('place:from-plan')) return null;
        const f = s.fromPlan;
        return h('div', { class: 'dm-stack-xs', 'data-place-map-from-plan': '' },
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('place.fromplan'), icon: 'file-text', size: 'sm', variant: 'ghost', loading: f.busy, title: t('place.fromplan.tip'), 'data-place-map-from-plan-run': '', onClick: () => fromPlan() })),
          f.lines.length ? h('ul', { class: 'dm-stack-xs', 'data-place-map-from-plan-result': '' }, ...f.lines.map((line) => h('li', { class: 'dm-help dm-xs', text: line }))) : null,
          f.done ? h('p', { class: 'dm-help dm-xs', text: t('place.fromplan.done') }) : null,
          f.error ? h('p', { class: 'dm-warn dm-xs', 'data-place-map-from-plan-error': '', text: f.error }) : null);
      }
      function render() {
        if (s.gone) return;
        if (s.loading) { replace(el, h('p', { class: 'dm-help dm-xs', text: t('element.edit.loading') })); return; }
        // The national package's systems first (data/country, B-131), then the others, for a model placed elsewhere before.
        const own = country.profile().crs.plan.map(String);
        const systems = georef.SYSTEMS.filter((x) => own.includes(x.value)).concat(georef.SYSTEMS.filter((x) => !own.includes(x.value))).map((x) => ({ value: x.value, label: `${x.label} (EPSG:${x.value})` }));
        const bearing = /** @type {any} */ (h('dm-input', { label: t('place.bearing'), value: fmt(georef.bearingOf(rotation()), 6).replace(/\s/g, ''), inline: '', inputmode: 'decimal', title: t('place.bearing.tip'), 'data-place-map-field': 'bearing' }));
        bearing.addEventListener('change', () => { const b = numberOf(bearing.value); if (Number.isFinite(b)) { s.values.rotation = String(Math.round(georef.rotationOf(b) * 1e6) / 1e6); render(); mark(); } });
        replace(el,
          h('ul', { class: 'dm-stack-xs' }, ...s.findings.map(findingLine)),
          h('p', { class: 'dm-help dm-xs', 'data-place-map-level': String(s.level), text: 'LoGeoRef ' + s.level }),
          h('p', { class: 'dm-help dm-xs', text: t('place.hint') }),
          h('div', { class: 'dm-field-rows' }, basic.select(t('place.crs'), systems, s.crs, (v) => { s.crs = v; render(); mark(); }, { 'data-place-map-crs': '' })),
          bar, search && search.el, mapEl, noteEl,
          h('p', { class: 'dm-help dm-xs', text: t('place.map.click') }),
          h('div', { class: 'dm-field-rows' }, h('div', { class: 'dm-row-wrap' },
            input('eastings'), input('northings'), input('height', { title: t('place.height.tip') }), input('rotation', { title: t('place.rotation.tip') }), bearing)),
          strayLine(), northLine(),
          fitRows(),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-place-map-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('element.edit.add'), icon: 'plus', size: 'sm', loading: s.adding, title: t('place.add.tip'), 'data-place-map-add': '', onClick: () => apply() }),
            basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('place.cancel.tip'), 'data-place-map-cancel': '', onClick: () => options.onDone(0) })),
          // What applies at the place has something to say first when there is a place.
          basis && place() ? basis.el : null,
          basis && place() ? fromPlanPart() : null);
        renderBar();
        if (handle) handle.refresh();
      }
      render();
      load();
      return { el, state: s, setOrigin, apply, fitPoints, fromPlan, destroy: () => { s.gone = true; seq++; release(); if (handle) { handle.finalize(); handle = null; } } };
    }
    return { create };
  });
})();
