// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Mät* in the plan view's inspector (PLAN 29 b, F531 b, M1): length (segments, sum, straight distance, direction), area (with
 * perimeter), angle, the perpendicular distance from a point to an edge, and a point's coordinates in the plan's system. The points
 * are clicked in the map, snapped to the corners, edges and edge midpoints of the plan and the layers shown over it, and the value
 * stands as a short label in the map. The numbers come from the measuring kernel (data/measure): in the plan's own local zone, or
 * in the local zone for the place when the plan is in SWEREF 99 TM (F536 a), and the result says how and in what it was measured.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-measure', ['ui/base', 'ui/basic', 'data/measure', 'data/geo', 'viz/theme'], (base, basic, measure, geo, theme) => {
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
     * @param {{handle: () => any, grid: () => any, snapSources?: () => any[], before?: () => void}} api the map's handle, the plan's
     *   grid code, the layers over the plan to snap to, and what stops the other tools before measuring starts
     */
    function create(ctx, api) {
      const { ui } = ctx;
      const tx = measure.texts(i18n.formatNumber);
      /** The mode at work, the result shown and the clicks of a perpendicular distance (the point, then the edge). */
      const st = { mode: '', result: /** @type {any} */ (null), point: /** @type {number[]|null} */ (null) };
      /** On the map: the layer with the shape measured, Draw, the snaps; the block in the inspector and its result. */
      let tools = /** @type {any} */ (null); let el = /** @type {HTMLElement|null} */ (null); let resultEl = /** @type {HTMLElement|null} */ (null);

      const toLL = (c) => api.handle().toLonLat(c);
      const planCrs = () => (api.grid ? api.grid() : 3006);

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
        if (r.kind === 'point') return t('measure.method.point', { plan });
        if (!g.code) return t('measure.method.tm', { grid: g.label });
        return g.own ? t('measure.method.own', { grid: g.label }) : t('measure.method.local', { grid: g.label, plan });
      }

      /** The block's result part, written again as the shape changes. */
      function showResult() {
        if (!resultEl) return;
        const r = st.result;
        if (!r) {
          const hint = st.mode ? t(st.mode === 'perpendicular' && st.point ? 'measure.perpendicular.edge' : 'measure.mode.' + st.mode + '.hint') : t('measure.start');
          resultEl.replaceChildren(h('p', { class: 'dm-help dm-small', 'data-measure-hint': '', text: hint }));
          return;
        }
        const kv = /** @type {any} */ (h('dm-kv', { 'data-measure-result': r.kind }));
        kv.items = rows(r);
        const notes = [];
        if (r.kind === 'perpendicular' && !r.onSegment) notes.push(h('p', { class: 'dm-help dm-small', 'data-measure-outside': '', text: t('measure.outside') }));
        notes.push(h('p', { class: 'dm-help dm-small', 'data-measure-method': '', text: method(r) }));
        notes.push(h('p', { class: 'dm-help dm-small', text: t('measure.basis') }));
        resultEl.replaceChildren(kv, ...notes, h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('common.copy'), icon: 'copy', size: 'sm', title: t('measure.copy.hint'), 'data-measure-copy': '', onClick: copy }),
          basic.button({ label: t('measure.clear'), icon: 'x', size: 'sm', title: t('measure.clear.hint'), 'data-measure-clear': '', onClick: clear })));
      }
      /** The result as text, a row per line and the method last. */
      function text() { return rows(st.result).map((r) => `${r.label}: ${r.value}`).concat([method(st.result)]).join('\n'); }
      async function copy() {
        try { await navigator.clipboard.writeText(text()); ui.toast.show(t('measure.copied'), { kind: 'ok' }); } catch (_e) { ui.toast.show(text(), { timeout: 9000 }); }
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
      /** The midpoints of the edges in view, to snap to (corners and edges come from Snap itself). @param {any[]} sources */
      function midpoints(ol, map, sources) {
        const ext = map.getView().calculateExtent(map.getSize() || [1000, 1000]);
        const pts = [];
        const chain = (c) => { for (let i = 0; i < c.length - 1; i++) pts.push([(c[i][0] + c[i + 1][0]) / 2, (c[i][1] + c[i + 1][1]) / 2]); };
        for (const s of sources) {
          for (const f of s.getFeaturesInExtent(ext)) {
            const g = f.getGeometry(); const tp = g ? g.getType() : ''; const c = g ? g.getCoordinates() : null;
            if (tp === 'Polygon' || tp === 'MultiLineString') c.forEach(chain);
            else if (tp === 'MultiPolygon') c.forEach((poly) => poly.forEach(chain));
            else if (tp === 'LineString') chain(c);
            if (pts.length > 20000) break;
          }
        }
        return new ol.source.Vector({ features: pts.filter((p) => ol.extent.containsCoordinate(ext, p)).map((p) => new ol.Feature(new ol.geom.Point(p))) });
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
        for (const s of [hd.areaSource].concat(api.snapSources ? api.snapSources() || [] : [])) {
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

      /** Start measuring in a mode: Draw on the map with the snaps, the plan's own clicks off. @param {string} mode */
      function start(mode) {
        const hd = api.handle();
        if (!hd) return;
        if (api.before) api.before();
        drop();
        const ol = hd.ol; const map = hd.map;
        const def = MODES.find((m) => m.id === mode);
        st.mode = mode; st.result = null; st.point = null;
        const source = new ol.source.Vector();
        const layer = new ol.layer.Vector({ source, style: style(ol), zIndex: hd.nextZ() });
        const draw = new ol.interaction.Draw({ source, type: def.type, maxPoints: def.max, style: style(ol), condition: (e) => !e.originalEvent.altKey && !e.originalEvent.ctrlKey && !e.originalEvent.metaKey, freehandCondition: () => false });
        draw.on('drawstart', (e) => {
          source.clear(); st.result = null;
          const f = e.feature; const g = f.getGeometry();
          const update = () => {
            const c = g.getCoordinates();
            // The sketch's last point follows the pointer: a line shows its value there, an angle at its vertex.
            const r = mode === 'angle' ? (c.length >= 3 ? resultOf('angle', c.slice(0, 3)) : null) : resultOf(mode, c);
            if (mode === 'angle' && c.length >= 2) f.set('labelAt', c[1]);
            f.set('label', label(r)); st.result = r; showResult();
          };
          if (def.type !== 'Point') { g.on('change', update); }
        });
        draw.on('drawend', (e) => {
          const f = e.feature; const g = f.getGeometry(); const c = g.getCoordinates();
          if (mode === 'perpendicular') {
            if (!st.point) { st.point = c; f.set('label', ''); showResult(); return; }
            const edge = edgeAt(c);
            if (!edge) { ui.toast.show(t('measure.perpendicular.none'), { kind: 'warn' }); setTimeout(() => source.removeFeature(f), 0); return; }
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
          f.set('label', label(r)); st.result = r; showResult();
          if (mode === 'point') setTimeout(() => { for (const o of source.getFeatures()) if (o !== f) source.removeFeature(o); }, 0);
        });
        const sources = [hd.areaSource].concat(api.snapSources ? api.snapSources() || [] : []);
        const snaps = sources.concat([midpoints(ol, map, sources)]).map((s) => new ol.interaction.Snap({ source: s, pixelTolerance: SNAP_PX }));
        map.addLayer(layer);
        map.addInteraction(draw);
        for (const s of snaps) map.addInteraction(s);
        tools = { map, layer, draw, snaps, source };
        hd.setInteractive(false);
        hd.el.setAttribute('data-plan-measuring', mode);
        render();
      }
      /** Take Draw and the snaps off the map; the shape measured stays until the next one or *Rensa*. */
      function stopTools() {
        if (!tools || !tools.draw) return;
        tools.map.removeInteraction(tools.draw);
        for (const s of tools.snaps) tools.map.removeInteraction(s);
        tools.draw = null; tools.snaps = [];
        const hd = api.handle();
        if (hd) { hd.setInteractive(true); hd.el.removeAttribute('data-plan-measuring'); }
      }
      /** Stop measuring: the tools off, the shape and the result kept. */
      function stop() { stopTools(); st.mode = ''; st.point = null; render(); }
      /** *Rensa*: the shape and the result away; the mode stays. */
      function clear() { if (tools) tools.source.clear(); st.result = null; st.point = null; showResult(); }
      /** Everything off the map. */
      function drop() { stopTools(); if (tools) tools.map.removeLayer(tools.layer); tools = null; st.mode = ''; st.result = null; st.point = null; }
      /** Esc: a perpendicular's first point, then the mode; false when nothing was at work. */
      function escape() {
        if (st.point) { st.point = null; if (tools) tools.source.clear(); showResult(); return true; }
        if (st.mode) { stop(); return true; }
        return false;
      }

      /** The modes' buttons and the result, built again in place. */
      function render() {
        if (!el) return;
        const modes = h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('measure.title') }, MODES.map((m) => basic.button({
          label: t('measure.mode.' + m.id), icon: m.icon, size: 'sm', 'aria-pressed': st.mode === m.id ? 'true' : 'false', title: t('measure.mode.' + m.id + '.hint'), 'data-measure-mode': m.id,
          disabled: !api.handle(), onClick: () => (st.mode === m.id ? stop() : start(m.id)),
        })));
        resultEl = h('div', { class: 'dm-stack-sm', 'data-measure-out': '' });
        el.replaceChildren(modes, resultEl);
        showResult();
      }
      /** The block for the inspector, the same element each time the inspector is built. @returns {HTMLElement} */
      function block() {
        if (!el) { el = h('div', { class: 'dm-stack-sm', 'data-plan-measure-tool': '' }); render(); }
        return el;
      }
      /** A new map: what was measured on the old one is gone. */
      function mapDrawn() { drop(); render(); }
      function destroy() { drop(); el = null; resultEl = null; }

      return { block, start, stop, clear, escape, mapDrawn, destroy, get mode() { return st.mode; }, get result() { return st.result; }, text };
    }

    return { create, MODES };
  });
})();
