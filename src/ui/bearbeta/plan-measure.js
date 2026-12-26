// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Mät* in the plan view's inspector (PLAN 29 b, F531 b, M1): length (segments, sum, straight distance, direction), area (with
 * perimeter), angle, the perpendicular distance from a point to an edge, and a point's coordinates in the plan's system. The points
 * are clicked in the map, snapped to the corners, edges and edge midpoints of the plan and the layers shown over it, and the value
 * stands as a short label in the map. The numbers come from the measuring kernel (data/measure): in the plan's own local zone, or
 * in the local zone for the place when the plan is in SWEREF 99 TM (F536 a), and the result says how and in what it was measured.
 * Shift locks the direction (ui/bearbeta/draw-lock), points can be written (ui/bearbeta/measure-exact) and a line's or area's corners
 * kept as a table (P-418). Under the tools the objects chosen are measured (M2): one object's area, perimeter or length, the shortest distance between two
 * drawn in the map, the sum for more, and with none chosen the plan's areas per use.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-measure', ['ui/base', 'ui/basic', 'data/measure', 'data/geo', 'viz/theme', 'ui/bearbeta/draw-lock', 'ui/bearbeta/snap-points', 'ui/bearbeta/measure-exact'], (base, basic, measure, geo, theme, drawLock, snapPoints, measureExact) => {
    const { h, t, i18n } = base;
    /** The modes, in their order in the inspector, with OpenLayers' type of the shape clicked. */
    const MODES = [
      { id: 'line', icon: 'ruler', type: 'LineString' },
      { id: 'area', icon: 'square-dashed', type: 'Polygon' },
      { id: 'angle', icon: 'chevron-left', type: 'LineString', max: 3 },
      { id: 'perpendicular', icon: 'arrow-up-down', type: 'Point' },
      { id: 'point', icon: 'map-pin', type: 'Point' },
    ];
    const SNAP_PX = 10;

    /**
     * The measuring tool of one plan view.
     * @param {any} ctx the mode's context (ui, shell)
     * @param {{handle: () => any, grid: () => any, snapSources?: () => any[], before?: () => void, changed?: () => void, measured?: () => void, hintLine?: boolean, name?: () => string, map?: boolean, pixel?: () => number|null}} api the
     *   map's handle, the plan's grid code, the layers over the plan to snap to, what stops the other tools before measuring starts,
     *   what hears that measuring started, stopped or moved a step, what hears that the result changed (`measured`), and whether the view's hint line says what to do next; `map` for a
     *   map view that is no plan (its words say the map instead), and `pixel` the ground size in metres of a pixel of the picture measured in
     */
    function create(ctx, api) {
      const { ui } = ctx;
      const tx = measure.texts(i18n.formatNumber);
      /** The mode at work, the result shown and the clicks of a perpendicular distance (the point, then the edge). */
      const st = { mode: '', result: /** @type {any} */ (null), point: /** @type {number[]|null} */ (null), done: /** @type {any} */ (null) };
      /** On the map: the layer with the shape measured, Draw, the snaps; the block in the inspector and its result. */
      let tools = /** @type {any} */ (null); let el = /** @type {HTMLElement|null} */ (null); let resultEl = /** @type {HTMLElement|null} */ (null);
      const exact = measureExact.create(ctx, { grid: () => planCrs(), mode: () => st.mode, add: addExact, finish: finishExact, last: () => { const c = drawLock.fixed(tools && tools.sketch); return c.length ? toLL(c[c.length - 1]) : null; } });

      const toLL = (c) => api.handle().toLonLat(c);
      const planCrs = () => (api.grid ? api.grid() : 3006);
      /** A text in the words of the view: a plan's, or a map's of its own (`.map`). */
      const say = (key, params) => t(api.map ? key + '.map' : key, params);
      /** The sources of the shapes drawn: a plan's areas, or the layers of a map (viz/ol-map) that show; the layers over them. */
      const sourcesOf = (hd) => (hd.areaSource ? [hd.areaSource] : (hd.groups || []).filter((g) => g.source && g.group.getVisible() && g.layer.kind !== 'measures').map((g) => g.source)).concat(api.snapSources ? api.snapSources() || [] : []);

      /** The value that stands in the map for a result. @param {any} r */
      function label(r) {
        if (!r) return '';
        if (r.kind === 'line') return tx.length(r.length, true);
        if (r.kind === 'area') return tx.area(r.area);
        if (r.kind === 'angle') return tx.angle(r.angle);
        if (r.kind === 'perpendicular') return tx.length(r.distance, true);
        if (r.kind === 'point') return `N ${tx.coord(r.plan[1])}  E ${tx.coord(r.plan[0])}`;
        return '';
      }
      /** The result's rows as label and value, in the order shown and copied. @param {any} r @returns {{label: string, value: string}[]} */
      function rows(r) {
        if (!r) return [];
        const dir = (d) => tx.angle(d);
        if (r.kind === 'line') {
          return [{ label: t('measure.length'), value: tx.length(r.length, true) },
            r.segments.length > 1 ? { label: t('measure.segments'), value: r.segments.map((s, i) => `${tx.length(s, true)} (${dir(r.directions[i])})`).join('; ') } : null,
            r.segments.length > 1 ? { label: t('measure.straight'), value: tx.length(r.straight, true) } : null,
            r.segments.length === 1 ? { label: t('measure.direction'), value: dir(r.directions[0]) } : null].filter(Boolean);
        }
        if (r.kind === 'area') return [{ label: t('measure.area'), value: tx.area(r.area) }, { label: t('measure.perimeter'), value: tx.length(r.perimeter, true) }, { label: t('measure.vertices'), value: i18n.formatNumber(r.vertices) }];
        if (r.kind === 'angle') return [{ label: t('measure.angle'), value: tx.angle(r.angle) }, { label: t('measure.legs'), value: r.legs.map((l) => tx.length(l, true)).join('; ') }];
        if (r.kind === 'perpendicular') return [{ label: t('measure.distance'), value: tx.length(r.distance, true) }, { label: t('measure.edge'), value: tx.length(r.edge, true) }];
        if (r.kind === 'point') {
          const sys = r.planLabel;
          return [{ label: t('measure.north', { system: sys }), value: tx.coord(r.plan[1]) }, { label: t('measure.east', { system: sys }), value: tx.coord(r.plan[0]) },
            { label: t('measure.latlon'), value: `${i18n.formatNumber(r.lat, { maximumFractionDigits: 7, minimumFractionDigits: 7 })}, ${i18n.formatNumber(r.lon, { maximumFractionDigits: 7, minimumFractionDigits: 7 })}` },
            { label: t('measure.convergence'), value: i18n.formatNumber(r.convergence, { maximumFractionDigits: 4, minimumFractionDigits: 4 }) + '°' }];
        }
        return [];
      }
      /** How the result was measured and what it rests on (PLAN 29 d). @param {any} r @returns {string} */
      function method(r) {
        if (!r) return '';
        const g = r.grid;
        const plan = geo.crsLabel(g.planCode || 3006);
        if (r.kind === 'point') return say('measure.method.point', { plan });
        if (!g.code) return g.planCode && g.planCode !== 3006 && !api.map ? t('measure.method.tm.plan', { grid: g.label, plan }) : t('measure.method.tm', { grid: g.label });
        return g.own ? say('measure.method.own', { grid: g.label }) : api.map ? t('measure.method.local.map', { grid: g.label }) : t('measure.method.local', { grid: g.label, plan });
      }

      /** The block's result part, written again as the shape changes. */
      function showResult() {
        if (api.measured) api.measured();
        if (!resultEl) return;
        const r = st.result;
        if (!r) {
          // In a view with a hint line, what to do next stands there (`hint`), and the block shows only the result.
          if (api.hintLine) { resultEl.replaceChildren(); if (api.changed) api.changed(); return; }
          resultEl.replaceChildren(h('p', { class: 'dm-help dm-small', 'data-measure-hint': '', text: hint() }));
          return;
        }
        const kv = /** @type {any} */ (h('dm-kv', { 'data-measure-result': r.kind }));
        kv.items = rows(r);
        const notes = [];
        if (r.kind === 'perpendicular' && !r.onSegment) notes.push(h('p', { class: 'dm-help dm-small', 'data-measure-outside': '', text: t('measure.outside') }));
        notes.push(h('p', { class: 'dm-help dm-small', 'data-measure-method': '', text: method(r) }));
        const pixel = api.pixel ? api.pixel() : null;
        if (pixel) notes.push(h('p', { class: 'dm-help dm-small', 'data-measure-pixel': '', text: t('measure.pixel', { size: pixel >= 1 ? tx.length(pixel, true) : i18n.formatNumber(pixel * 100, { maximumFractionDigits: 1 }) + ' cm' }) }));
        notes.push(h('p', { class: 'dm-help dm-small', text: say('measure.basis') }));
        base.replace(resultEl, kv, ...notes, h('div', { class: 'dm-row-wrap' },
          ...(st.done ? [basic.button({ label: t('api.save.table'), icon: 'table', size: 'sm', title: t('measure.table.hint'), 'data-measure-table': '', onClick: () => saveCorners().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) })] : []),
          basic.button({ label: t('common.copy'), icon: 'copy', size: 'sm', title: t('measure.copy.hint'), 'data-measure-copy': '', onClick: copy }),
          basic.button({ label: t('measure.clear'), icon: 'x', size: 'sm', title: t('measure.clear.hint'), 'data-measure-clear': '', onClick: clear })));
      }
      /** What to do next while measuring: the mode's step, or how to start. @returns {string} */
      function hint() { return st.mode ? t(st.mode === 'perpendicular' && st.point ? 'measure.perpendicular.edge' : 'measure.mode.' + st.mode + '.hint') : say('measure.start'); }
      /** The result as text, a row per line and the method last. */
      function text() { return rows(st.result).map((r) => `${r.label}: ${r.value}`).concat([method(st.result)]).join('\n'); }
      async function copy() {
        try { await navigator.clipboard.writeText(text()); ui.toast.show(t('measure.copied'), { kind: 'ok' }); } catch (_e) { ui.toast.show(text(), { timeout: 9000 }); }
      }

      /** The corners of the line or area measured as a table of their own (ui/bearbeta/measure-exact). */
      async function saveCorners() {
        if (!st.done) return null;
        // The coordinates are in the layer's system, the lengths and directions in the one measured in: the columns say which.
        const g = st.result.grid; const plan = geo.crsLabel(g.planCode || 3006); const label = { n_m: t('measure.north', { system: plan }), e_m: t('measure.east', { system: plan }), langd_m: `${t('measure.length')} (${g.label})`, riktning_grader: `${t('measure.direction')} (${g.label})` };
        const made = await D.require('data/datasets').create({ name: t('measure.table.name', { plan: api.name ? api.name() : '' }).trim(), columns: measureExact.COLUMNS.map((c) => Object.assign({}, c, { label: label[c.name] })), rows: measureExact.tableOf(st.done, planCrs()),
          source: { kind: 'derived', read: api.origin ? api.origin() : [] }, description: text() });
        ui.toast.show(t('text.dataset.created', { name: made.name, rows: i18n.formatNumber(made.rowCount) }), { kind: 'ok' });
        return made;
      }

      /** The style of what is measured: the accent line and points, the value as a short label. */
      function style(ol) {
        const color = theme.tokens().accent; const bg = theme.tokens().background;
        return (feature) => {
          const g = feature.getGeometry(); const tp = g ? g.getType() : '';
          const value = feature.get('label') || '';
          const at = tp === 'Polygon' ? new ol.geom.Point(g.getInteriorPoint().getCoordinates().slice(0, 2)) : tp === 'LineString' ? new ol.geom.Point(feature.get('labelAt') || g.getLastCoordinate()) : g;
          return [new ol.style.Style({ stroke: new ol.style.Stroke({ color, width: 2, lineDash: [6, 4] }), fill: new ol.style.Fill({ color: 'rgba(0,0,0,0)' }), image: new ol.style.Circle({ radius: 4, fill: new ol.style.Fill({ color }), stroke: new ol.style.Stroke({ color: bg, width: 1 }) }) }),
            value ? new ol.style.Style({ geometry: at, text: new ol.style.Text({ text: value, offsetY: -14, font: `600 12px ${theme.tokens().font}`, fill: new ol.style.Fill({ color }), stroke: new ol.style.Stroke({ color: bg, width: 3 }), overflow: true }) }) : null].filter(Boolean);
        };
      }
      /** The edge under a click: the nearest segment of the plan and the layers over it within the snap tolerance. @param {number[]} c */
      function edgeAt(c) {
        const hd = api.handle(); const map = hd.map;
        const tol = SNAP_PX * map.getView().getResolution();
        const ext = [c[0] - tol, c[1] - tol, c[0] + tol, c[1] + tol];
        let best = null; let bestD = tol;
        const seg = (a, b) => {
          const dx = b[0] - a[0]; const dy = b[1] - a[1]; const L = dx * dx + dy * dy;
          const u = L ? Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L)) : 0;
          const d = Math.hypot(a[0] + u * dx - c[0], a[1] + u * dy - c[1]);
          if (d <= bestD) { bestD = d; best = [a, b]; }
        };
        const chain = (cs) => { for (let i = 0; i < cs.length - 1; i++) seg(cs[i], cs[i + 1]); };
        for (const s of sourcesOf(hd)) {
          s.forEachFeatureIntersectingExtent(ext, (f) => {
            const g = f.getGeometry(); const tp = g ? g.getType() : ''; const cs = g ? g.getCoordinates() : null;
            if (tp === 'Polygon' || tp === 'MultiLineString') cs.forEach(chain);
            else if (tp === 'MultiPolygon') cs.forEach((p) => p.forEach(chain));
            else if (tp === 'LineString') chain(cs);
          });
        }
        return best;
      }

      /** The result of a shape on the map (in the map's coordinates), or null while it has too few points. @param {string} kind @param {any} coords */
      function resultOf(kind, coords) {
        const grid = planCrs();
        if (kind === 'line') return coords.length > 1 ? measure.measure({ kind, coords: coords.map(toLL), planCrs: grid }) : null;
        if (kind === 'area') { const ring = coords[0] || []; return ring.length > 3 ? measure.measure({ kind, coords: [ring.map(toLL)], planCrs: grid }) : null; }
        if (kind === 'angle') return coords.length === 3 ? measure.measure({ kind, coords: coords.map(toLL), planCrs: grid }) : null;
        if (kind === 'point') return measure.measure({ kind, coords: toLL(coords), planCrs: grid });
        return null;
      }

      /** The snaps to what is drawn now. @param {any} hd */
      function snapsFor(hd) {
        const sources = sourcesOf(hd);
        return sources.map((s) => new hd.ol.interaction.Snap({ source: s, pixelTolerance: SNAP_PX })).concat([snapPoints.create(hd.ol, hd.map, sources, SNAP_PX, 'midpoints'), drawLock.enter(hd.ol, { sketch: () => (tools ? tools.sketch : null), finish: () => tools.draw.finishDrawing() })]);
      }
      /** What is drawn has changed while a mode is at work (P-1074): the snaps follow, last again; the shape being measured stays. */
      function resnap() {
        const hd = api.handle();
        if (!hd || !tools || !tools.draw || tools.map !== hd.map) return;
        for (const s of tools.snaps) tools.map.removeInteraction(s);
        tools.snaps = snapsFor(hd);
        for (const s of tools.snaps) tools.map.addInteraction(s);
      }
      /** Start measuring in a mode: Draw on the map with the snaps, the plan's own clicks off. @param {string} mode */
      function start(mode) {
        const hd = api.handle();
        if (!hd) return;
        if (api.before) api.before();
        drop();
        const ol = hd.ol; const map = hd.map;
        const def = MODES.find((m) => m.id === mode);
        st.mode = mode; st.result = null; st.point = null; st.done = null;
        document.addEventListener('keydown', onEsc);
        const source = new ol.source.Vector();
        const layer = new ol.layer.Vector({ source, style: style(ol), zIndex: hd.nextZ() });
        const draw = new ol.interaction.Draw({ source, type: def.type, maxPoints: def.max, style: style(ol), condition: (e) => !e.originalEvent.altKey && !e.originalEvent.ctrlKey && !e.originalEvent.metaKey, freehandCondition: () => false });
        draw.on('drawstart', (e) => {
          source.clear(); st.result = null; st.done = null;
          const f = e.feature; const g = f.getGeometry(); tools.sketch = g;
          const update = () => {
            const c = g.getCoordinates();
            // The sketch's last point follows the pointer: a line shows its value there, an angle at its vertex.
            const r = mode === 'angle' ? (c.length >= 3 ? resultOf('angle', c.slice(0, 3)) : null) : resultOf(mode, c);
            if (mode === 'angle' && c.length >= 2) f.set('labelAt', c[1]);
            f.set('label', label(r)); st.result = r; showResult();
          };
          if (def.type !== 'Point') { g.on('change', update); }
        });
        draw.on('drawabort', () => { if (tools) tools.sketch = null; });
        draw.on('drawend', (e) => ended(e.feature));
        /** A shape ended, by the pointer or by a point written. @param {any} f */
        const ended = (f) => {
          const c = f.getGeometry().getCoordinates(); tools.sketch = null;
          if (mode === 'perpendicular') {
            if (!st.point) { st.point = c; f.set('label', ''); showResult(); return; }
            const edge = edgeAt(c);
            if (!edge) { ui.toast.show(say('measure.perpendicular.none'), { kind: 'warn' }); setTimeout(() => source.removeFeature(f), 0); return; }
            const p = st.point; const [a, b] = edge;
            const r = measure.measure({ kind: 'perpendicular', coords: [toLL(p), toLL(a), toLL(b)], planCrs: planCrs() });
            // The line drawn from the point to its foot on the edge (or the edge's extension), in the map's coordinates.
            const dx = b[0] - a[0]; const dy = b[1] - a[1]; const L = dx * dx + dy * dy;
            const u = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
            const foot = [a[0] + u * dx, a[1] + u * dy];
            setTimeout(() => {
              source.clear();
              const line = new ol.Feature(new ol.geom.LineString([p, foot]));
              line.set('label', label(r)); line.set('labelAt', [(p[0] + foot[0]) / 2, (p[1] + foot[1]) / 2]);
              source.addFeatures([line, new ol.Feature(new ol.geom.LineString([a, b]))]);
            }, 0);
            st.result = r; st.point = null; showResult();
            return;
          }
          const r = mode === 'angle' ? resultOf('angle', c.slice(0, 3)) : resultOf(mode, c);
          if (mode === 'angle' && c.length >= 2) f.set('labelAt', c[1]);
          f.set('label', label(r)); st.result = r; st.done = r && (mode === 'line' || mode === 'area') ? featuresGeoJson([f]) : null; showResult();
          if (mode === 'point') setTimeout(() => { for (const o of source.getFeatures()) if (o !== f) source.removeFeature(o); }, 0);
        };
        const lock = drawLock.interaction(ol, { sketch: () => (tools ? tools.sketch : null), sources: () => sourcesOf(hd) });
        const snaps = snapsFor(hd);
        map.addLayer(layer);
        map.addInteraction(draw);
        map.addInteraction(lock);
        for (const s of snaps) map.addInteraction(s);
        tools = { map, layer, draw, lock, snaps, source, ended, max: def.max || 0, sketch: null };
        hd.setInteractive(false);
        hd.el.setAttribute('data-plan-measuring', mode);
        render();
        if (api.changed) api.changed();
      }
      /** A point written (ui/bearbeta/measure-exact): the next corner, or the point itself. @param {number[]} ll */
      function addExact(ll) {
        if (!tools || !tools.draw) return;
        const ol = api.handle().ol; const c = api.handle().toMap(ll);
        const corners = drawLock.fixed(tools.sketch);
        const whole = st.mode === 'point' || st.mode === 'perpendicular' ? new ol.geom.Point(c) : tools.max && corners.length === tools.max - 1 ? new ol.geom.LineString(corners.concat([c])) : null;
        if (!whole) { drawLock.append(tools.map, tools.draw, c); show(c); return; }
        if (tools.sketch) tools.draw.abortDrawing();
        const f = new ol.Feature(whole);
        tools.source.clear(); tools.source.addFeature(f); tools.ended(f); show(c);
      }
      /** The map moved to a point written outside what it shows. @param {number[]} c */
      function show(c) {
        const view = api.handle().map.getView();
        if (!api.handle().ol.extent.containsCoordinate(view.calculateExtent(api.handle().map.getSize() || [1000, 1000]), c)) view.setCenter(c);
      }
      /** *Avsluta formen*: the line or the area ends at its last corner. */
      function finishExact() {
        const n = drawLock.fixed(tools && tools.sketch).length;
        if (n < (st.mode === 'area' ? 3 : 2)) throw new Error(t('measure.exact.err.few'));
        tools.draw.finishDrawing();
      }
      /** Take Draw and the snaps off the map; the shape measured stays until the next one or *Rensa*. */
      /** Esc also with the keys elsewhere than in the map, as on the tool's own button; a dialog, a field and the map take it themselves. */
      function onEsc(ev) {
        if (ev.key !== 'Escape' || ev.defaultPrevented || document.querySelector('dialog[open], .dm-menu')) return;
        const hd = api.handle(); const at = /** @type {any} */ (ev.target);
        if (!hd || !hd.el.isConnected || hd.el.contains(at) || (at.closest && at.closest('input, textarea, select'))) return;
        if (escape()) ev.preventDefault();
      }
      function stopTools() {
        document.removeEventListener('keydown', onEsc);
        if (!tools || !tools.draw) return;
        tools.map.removeInteraction(tools.draw); tools.map.removeInteraction(tools.lock);
        for (const s of tools.snaps) tools.map.removeInteraction(s);
        tools.draw = null; tools.snaps = []; tools.sketch = null;
        const hd = api.handle();
        if (hd) { hd.setInteractive(true); hd.el.removeAttribute('data-plan-measuring'); }
      }
      /** Stop measuring: the tools off, the shape and the result kept. */
      function stop() { stopTools(); st.mode = ''; st.point = null; render(); if (api.changed) api.changed(); }
      /** *Rensa*: the shape and the result away; the mode stays. */
      function clear() { if (tools) { if (tools.sketch) tools.draw.abortDrawing(); tools.source.clear(); } st.result = null; st.point = null; st.done = null; showResult(); }
      /** Everything off the map. */
      function drop() { stopTools(); if (tools) tools.map.removeLayer(tools.layer); tools = null; st.mode = ''; st.result = null; st.point = null; st.done = null; }
      /** Esc: a perpendicular's first point, then the mode; false when nothing was at work. */
      function escape() {
        if (st.point) { st.point = null; if (tools) tools.source.clear(); showResult(); return true; }
        if (st.mode) { stop(); return true; }
        return false;
      }


      // ---- The objects chosen (PLAN 29 c, M2): one object's measures, the shortest distance between two, the areas per use.
      /** The line of the shortest distance between two objects, on its own layer of the map it was drawn on. */
      let near = /** @type {any} */ (null);
      /** Each row's shape, kept while its features are unchanged. */
      let shapes = new WeakMap();
      /** The areas per use and per property provision, counted on *Ytor per användning* and kept until the plan's rows change. */
      let uses = /** @type {any} */ (null);
      /** A row's shape as GeoJSON in WGS 84, from its features on the map. @param {any} row */
      function geoJsonOf(row) {
        const hd = api.handle();
        return featuresGeoJson(hd ? hd.featureByRow.get(row) || [] : []);
      }
      /** Features of the map as one GeoJSON geometry in WGS 84, or null. @param {any[]} fs */
      function featuresGeoJson(fs) {
        const hd = api.handle();
        if (!hd || !fs.length) return null;
        const fmt = new hd.ol.format.GeoJSON();
        const opt = { featureProjection: hd.map.getView().getProjection(), dataProjection: 'EPSG:4326' };
        const gs = fs.map((f) => f.getGeometry()).filter(Boolean).map((g) => fmt.writeGeometryObject(g, opt));
        return gs.length === 1 ? gs[0] : gs.length ? { type: 'GeometryCollection', geometries: gs } : null;
      }
      /** A row's measures (data/measure shape), or null. @param {any} row */
      function shapeOf(row) {
        const hd = api.handle();
        const rev = (hd ? hd.featureByRow.get(row) || [] : []).map((f) => f.getRevision() + ':' + (f.getGeometry() ? f.getGeometry().getRevision() : '')).join(',');
        const had = shapes.get(row);
        if (had && had.rev === rev && had.grid === planCrs()) return had.shape;
        const g = geoJsonOf(row);
        const sh = g ? measure.shape(g, planCrs()) : null;
        shapes.set(row, { rev, grid: planCrs(), shape: sh });
        return sh;
      }
      /** The shortest-distance line drawn, or taken away with no ends. @param {number[]|null} from @param {number[]} [to] @param {string} [value] */
      function nearLine(from, to, value) {
        const hd = api.handle();
        if (near && (!hd || near.map !== hd.map)) { near.map.removeLayer(near.layer); near = null; }
        if (!from || !hd) { if (near) near.source.clear(); return; }
        const ol = hd.ol;
        if (!near) { const source = new ol.source.Vector(); const layer = new ol.layer.Vector({ source, style: style(ol), zIndex: hd.nextZ() }); hd.map.addLayer(layer); near = { map: hd.map, layer, source }; }
        near.source.clear();
        const a = hd.toMap(from); const b = hd.toMap(to);
        const f = new ol.Feature(new ol.geom.LineString([a, b]));
        f.set('label', value || ''); f.set('labelAt', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        near.source.addFeature(f);
      }
      /** A part of the block: a heading, the values and how they were measured. */
      function part(kind, heading, items, r) {
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = items.filter(Boolean);
        return h('div', { class: 'dm-stack-sm', 'data-measure-objects': kind }, h('p', { class: 'dm-label', text: heading }), kv,
          r ? h('p', { class: 'dm-help dm-small', 'data-measure-objects-method': '', text: method(r) }) : null);
      }
      /** The rows of one shape's measures, the ones it has. @param {any} sh */
      function shapeRows(sh) {
        return [sh.area > 0 ? { label: t('measure.area'), value: tx.area(sh.area) } : null,
          sh.perimeter > 0 ? { label: t('measure.perimeter'), value: tx.length(sh.perimeter, true) } : null,
          sh.length > 0 ? { label: t('measure.length'), value: tx.length(sh.length, true) } : null,
          sh.vertices ? { label: t('measure.vertices'), value: i18n.formatNumber(sh.vertices) } : null,
          sh.holes ? { label: t('measure.holes'), value: i18n.formatNumber(sh.holes) } : null,
          sh.parts > 1 ? { label: t('measure.parts'), value: i18n.formatNumber(sh.parts) } : null];
      }
      /**
       * What the objects chosen measure, under the tools: one object's area, perimeter or length; the shortest distance between two,
       * drawn in the map; the sum of the areas of more; with none chosen, the plan's areas per use on *Ytor per användning*, and
       * per property provision when the plan has them.
       * With one chosen and a feature chosen beside it on another dataset over the plan (`other`, Shift-click), the shortest
       * distance to that, with its position uncertainty: a distance within it is unknown (PLAN 29 d, as Pröva mot detaljplanen).
       * `others` says that datasets are shown over the plan, for the line on how to choose one.
       * @param {{chosen: any[], rows: any[], useOf: (r: any) => string|null, propOf?: (r: any) => string|null, isBoundary?: (r: any) => boolean,
       *   other?: {feature: any, name: string, loading?: boolean, accuracy: number|null, accuracyText: string|null}|null, others?: boolean}} o
       * @returns {HTMLElement|null}
       */
      function objects(o) {
        const hd = api.handle();
        if (!hd) { nearLine(null); return null; }
        const chosen = (o.chosen || []).filter((r) => (hd.featureByRow.get(r) || []).length);
        if (chosen.length === 1 && o.other) return toOther(chosen[0], o.other);
        if (chosen.length === 2) {
          const r = measure.nearest(geoJsonOf(chosen[0]), geoJsonOf(chosen[1]), planCrs());
          if (!r) { nearLine(null); return h('p', { class: 'dm-help dm-small', 'data-measure-objects': 'far', text: t('measure.objects.far') }); }
          nearLine(r.distance > 0 ? r.from : null, r.to, tx.length(r.distance, true));
          return part('two', t('measure.objects.two'), [{ label: t('measure.distance'), value: tx.length(r.distance, true) },
            r.distance > 0 ? null : { label: '', value: t('measure.objects.zero') }], { kind: 'line', grid: r.grid });
        }
        nearLine(null);
        if (chosen.length === 1) {
          const sh = shapeOf(chosen[0]);
          return sh ? h('div', { class: 'dm-stack-sm' }, part('one', t('measure.objects.one'), shapeRows(sh), { kind: 'area', grid: sh.grid }),
            o.others ? h('p', { class: 'dm-help dm-small', 'data-measure-other-hint': '', text: t('measure.objects.toOther.hint') }) : null) : null;
        }
        if (chosen.length > 2) {
          const all = chosen.map(shapeOf).filter(Boolean);
          const sum = (k) => all.reduce((n, sh) => n + sh[k], 0);
          return all.length ? part('many', t('measure.objects.many', { n: all.length }), [sum('area') > 0 ? { label: t('measure.area'), value: tx.area(sum('area')) } : null,
            sum('length') > 0 ? { label: t('measure.length'), value: tx.length(sum('length'), true) } : null], { kind: 'area', grid: all[0].grid }) : null;
        }
        // None chosen: the areas per use, counted on request (a large plan has many corners).
        if (uses && uses.rows !== o.rows) uses = null;
        const wrap = h('div', { class: 'dm-stack-sm', 'data-measure-uses': '' });
        const fill = () => {
          if (!uses || !uses.list) {
            base.replace(wrap, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('measure.objects.uses'), icon: 'chart-pie', size: 'sm', title: t('measure.objects.uses.hint'), 'data-measure-uses-count': '',
              disabled: !!(uses && uses.busy), onClick: () => count(o).then(fill).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) })));
            return;
          }
          const L = uses.list;
          const items = listOf(L.groups);
          if (L.plan > 0) items.push({ label: t('measure.objects.plan'), value: tx.area(L.plan) });
          const how = L.grid ? { kind: 'area', grid: L.grid } : null;
          // Property areas overlap the uses and each other, so they are summed on their own, under the uses.
          base.replace(wrap, ...[L.groups.length || L.plan > 0 ? part('uses', t('measure.objects.uses'), items, L.props.length ? null : how)
            : h('p', { class: 'dm-help dm-small', text: t('measure.objects.uses.none') }),
          L.props.length ? part('props', t('measure.objects.props'), listOf(L.props), how) : null,
          L.groups.length || L.props.length ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('api.save.table'), icon: 'table', size: 'sm', title: t('measure.objects.table.hint'), 'data-measure-uses-table': '',
            onClick: () => saveUses(L).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) })) : null].filter(Boolean));
        };
        fill();
        return wrap;
      }
      /**
       * The shortest distance from a chosen object to a feature on another dataset, drawn in the map, with the feature's position
       * uncertainty; within it the distance is unknown, never passed or failed. @param {any} row @param {any} other
       */
      function toOther(row, other) {
        const r = measure.nearest(geoJsonOf(row), featuresGeoJson([other.feature]), planCrs());
        if (!r) { nearLine(null); return h('p', { class: 'dm-help dm-small', 'data-measure-objects': 'far', text: t('measure.objects.far') }); }
        // A border that means to follow the other's (a use along a property boundary): how far it departs, drawn where it does the most.
        const dev = measure.deviation(geoJsonOf(row), featuresGeoJson([other.feature]), planCrs());
        if (r.distance > 0 || !dev || !dev.max) nearLine(r.distance > 0 ? r.from : null, r.to, tx.length(r.distance, true));
        else nearLine(dev.from, dev.to, tx.length(dev.max, true));
        const unknown = other.accuracy !== null && r.distance <= other.accuracy;
        const items = [{ label: t('measure.distance'), value: tx.length(r.distance, true) },
          r.distance > 0 ? null : { label: '', value: t('measure.objects.zero') },
          dev ? { label: t('measure.objects.deviation'), value: tx.length(dev.max, true) } : null,
          dev ? { label: t('measure.objects.deviation.on'), value: t('measure.objects.deviation.of', { n: i18n.formatNumber(dev.on), total: i18n.formatNumber(dev.corners) }) } : null,
          other.accuracy !== null ? { label: t('measure.objects.accuracy'), value: t('measure.objects.accuracy.upTo', { m: i18n.formatNumber(other.accuracy) }) }
            : other.accuracyText ? { label: t('measure.objects.accuracy'), value: other.accuracyText } : null];
        const out = part('other', t('measure.objects.toOther', { name: other.name }), items, { kind: 'line', grid: r.grid });
        out.setAttribute('data-measure-unknown', unknown ? 'true' : 'false');
        const note = unknown ? t('measure.objects.unknown') : other.accuracy === null && !other.accuracyText && !other.loading ? t('measure.objects.noAccuracy') : '';
        if (note) out.append(h('p', { class: unknown ? 'dm-warn dm-small' : 'dm-help dm-small', 'data-measure-accuracy-note': '', text: note }));
        return out;
      }
      /**
       * The areas per use and per property provision as a table of their own (P-418), every group, with its share of the plan area;
       * Exportera makes it a CSV or a workbook. @param {any} L
       */
      async function saveUses(L) {
        const share = (a) => (L.plan > 0 ? Math.round((a / L.plan) * 1000) / 10 : null);
        const rowsFor = (key, list) => list.map((g) => [t(key), g.use, g.n, Math.round(g.area * 10) / 10, share(g.area)]);
        const rows = rowsFor('measure.objects.uses', L.groups).concat(rowsFor('measure.objects.props', L.props), L.plan > 0 ? [[t('measure.objects.plan'), t('measure.objects.plan'), 1, Math.round(L.plan * 10) / 10, 100]] : []);
        const made = await D.require('data/datasets').create({ name: t('measure.objects.table.name', { plan: api.name ? api.name() : '' }).trim(), rows, source: { kind: 'derived', read: api.origin ? api.origin() : [] },
          columns: [{ name: 'slag', type: 'text' }, { name: 'namn', type: 'text' }, { name: 'antal', type: 'number' }, { name: 'area_m2', type: 'number' }, { name: 'andel_procent', type: 'number' }],
          description: L.grid ? method({ kind: 'area', grid: L.grid }) : '' });
        ui.toast.show(t('text.dataset.created', { name: made.name, rows: i18n.formatNumber(made.rowCount) }), { kind: 'ok' });
        return made;
      }
      /** The rows of a list of groups, the largest 15 and the rest as one. @param {{use: string, area: number, n: number}[]} groups */
      function listOf(groups) {
        const items = groups.slice(0, 15).map((g) => ({ label: g.n > 1 ? `${g.use} (${i18n.formatNumber(g.n)})` : g.use, value: tx.area(g.area) }));
        const rest = groups.slice(15);
        if (rest.length) items.push({ label: t('measure.objects.other', { n: rest.length }), value: tx.area(rest.reduce((n, g) => n + g.area, 0)) });
        return items;
      }
      /**
       * The areas per use and per property provision, in runs that leave the page free between them.
       * @param {{rows: any[], useOf: (r: any) => string|null, propOf?: (r: any) => string|null, isBoundary?: (r: any) => boolean}} o
       */
      async function count(o) {
        uses = { rows: o.rows, busy: true, list: null };
        const by = new Map(); const byProp = new Map(); let plan = 0; let grid = null; let t0 = performance.now();
        const add = (m, key, area) => { const g = m.get(key) || { use: key, area: 0, n: 0 }; g.area += area; g.n += 1; m.set(key, g); };
        for (const r of o.rows) {
          const boundary = o.isBoundary && o.isBoundary(r);
          const use = boundary ? null : o.useOf(r);
          const prop = boundary || use || !o.propOf ? null : o.propOf(r);
          if (!boundary && !use && !prop) continue;
          const sh = shapeOf(r);
          if (!sh || !(sh.area > 0)) continue;
          if (!grid) grid = sh.grid;
          if (boundary) plan += sh.area;
          else if (use) add(by, use, sh.area);
          else add(byProp, prop, sh.area);
          if (performance.now() - t0 > 30) { await new Promise((res) => setTimeout(res, 0)); t0 = performance.now(); }
        }
        const sorted = (m) => Array.from(m.values()).sort((a, b) => b.area - a.area);
        if (uses && uses.rows === o.rows) uses = { rows: o.rows, busy: false, list: { groups: sorted(by), props: sorted(byProp), plan, grid } };
      }

      /** What is measured in the map now, for a map saved from the view (viz/map-measures): each shape in WGS 84 with its value. @returns {{geometry: any, text: string}[]} */
      function kept() {
        if (!tools || !st.result) return [];
        return tools.source.getFeatures().map((f) => ({ geometry: featuresGeoJson([f]), text: String(f.get('label') || '') })).filter((m) => m.geometry);
      }

      /** The modes' buttons and the result, built again in place. */
      function render() {
        if (!el) return;
        const modes = h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('measure.title') }, MODES.map((m) => basic.button({
          label: t('measure.mode.' + m.id), icon: m.icon, size: 'sm', pressed: String(st.mode === m.id), title: t('measure.mode.' + m.id + '.hint'), 'data-measure-mode': m.id,
          disabled: !api.handle(), onClick: () => (st.mode === m.id ? stop() : start(m.id)),
        })));
        resultEl = h('div', { class: 'dm-stack-sm', 'data-measure-out': '' });
        exact.render();
        base.replace(el, modes, exact.el, resultEl);
        showResult();
      }
      /** The block for the inspector, the same element each time the inspector is built. @returns {HTMLElement} */
      function block() {
        if (!el) { el = h('div', { class: 'dm-stack-sm', 'data-plan-measure-tool': '' }); render(); }
        return el;
      }
      /** A new map: what was measured on the old one is gone. */
      function mapDrawn() { drop(); nearLine(null); shapes = new WeakMap(); uses = null; render(); }
      function destroy() { drop(); if (near) near.map.removeLayer(near.layer); near = null; el = null; resultEl = null; }

      return { block, objects, kept, start, stop, clear, escape, mapDrawn, resnap, destroy, hint, get mode() { return st.mode; }, get result() { return st.result; }, text };
    }

    return { create, MODES };
  });
})();
