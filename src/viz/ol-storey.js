// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A storey of an IFC model in plan (spike for phase 2 a, B-106): the axes and outlines of data/ifc-step's `plan` drawn in
 * OpenLayers in the storey's own plane, in metres (a local projection, no background map), with the view's handle the modelling
 * tools take (ui/bearbeta/model-tools): `rayIfc`, `pickAt`, `cornerNear`, `setSketch`, `setTool` and `select`, in the model's own
 * coordinates as viz/model-draw gives them. A click goes to the tool as in the 3D view, so the same tools model in plan.
 *
 * The ray of a point of the plan comes straight down through the storey's plane, so the tools find the point where the click was.
 * A corner is a point of the element's axis or outline (in plan, not the body's vertices). `snapNear` gives the tools more to snap
 * to in plan (phase 2 c): the ends, crossings and middles of the axes and outlines, the foot of a perpendicular and a point on a line.
 * `setUnderlay` draws the plan at the place under the elements (PLAN 25 step 8 P1 b, data/plan-underlay): the plan's boundary, its
 * uses, prickmark, or the comprehensive plan's areas; their edges snap as the elements' do, but they are never picked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/ol-storey', ['viz/ol', 'viz/theme'], (olMod, theme) => {
    /** How far around the plan the view may move, in metres. */
    const EXTENT = 100000;
    /** How near (pixels) the pointer must be to an element to pick it. */
    const PICK = 5;

    /** The storey's plane as data/ifc-step gives it: origin [x, y, z] and the angle of its X axis, in metres and radians. */
    const frameOf = (storey) => {
      const f = storey && storey.frame;
      return f && Array.isArray(f.origin) ? { origin: f.origin.map(Number), angle: Number(f.angle) || 0 } : { origin: [0, 0, Number(storey && storey.elevation) || 0], angle: 0 };
    };
    /** A point of the world [x, y, z] in the storey's plane [x, y]. */
    function toPlan(frame, p) {
      const dx = p[0] - frame.origin[0]; const dy = p[1] - frame.origin[1];
      const c = Math.cos(frame.angle); const s = Math.sin(frame.angle);
      return [c * dx + s * dy, -s * dx + c * dy];
    }
    /** A point of the storey's plane in the world, z metres above the storey. */
    function toWorld(frame, q, z = 0) {
      const c = Math.cos(frame.angle); const s = Math.sin(frame.angle);
      return [frame.origin[0] + c * q[0] - s * q[1], frame.origin[1] + s * q[0] + c * q[1], frame.origin[2] + z];
    }

    /**
     * Draws one storey's plan into an element and gives the view's handle.
     * @param {HTMLElement} el an element with a size
     * @param {{name: string, elevation: number|null, frame: any, axes: any[], outlines: any[]}} storey one storey of data/ifc-step's `plan`
     * @param {{onSelect?: (id: number|null) => void}} [options]
     */
    async function create(el, storey, options = {}) {
      const ol = await olMod.ensure();
      const tk = theme.tokens();
      const frame = frameOf(storey);
      const projection = new ol.proj.Projection({ code: 'DM-STOREY', units: 'm', extent: [-EXTENT, -EXTENT, EXTENT, EXTENT] });
      el.classList.add('dm-ol', 'dm-ol-storey');
      el.tabIndex = 0;

      const stroke = (color, width, dash) => new ol.style.Stroke({ color, width, lineDash: dash });
      const styles = {
        outline: new ol.style.Style({ stroke: stroke(tk.muted, 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.border, 0.35) }) }),
        space: new ol.style.Style({ stroke: stroke(tk.faint, 1, [4, 4]) }),
        axis: new ol.style.Style({ stroke: stroke(tk.text, 1.5) }),
        chosen: new ol.style.Style({ stroke: stroke(tk.accent, 3), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.15) }) }),
        sketch: new ol.style.Style({ stroke: stroke(tk.accent, 2), image: new ol.style.Circle({ radius: 4, fill: new ol.style.Fill({ color: tk.accent }) }) }),
        draft: new ol.style.Style({ stroke: stroke(tk.accent, 1.5, [6, 4]), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.12) }) }),
        grid: new ol.style.Style({ stroke: stroke(tk.faint, 1, [10, 4, 2, 4]) }),
      };
      /** The plan under the storey, by kind (data/plan-underlay.KINDS). */
      const under = {
        boundary: new ol.style.Style({ stroke: stroke(tk.text, 2, [14, 4, 2, 4]) }),
        kvarter: new ol.style.Style({ stroke: stroke(olMod.rgba(tk.ok, 0.5), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.ok, 0.07) }) }),
        allman: new ol.style.Style({ stroke: stroke(olMod.rgba(tk.muted, 0.5), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.muted, 0.08) }) }),
        vatten: new ol.style.Style({ stroke: stroke(olMod.rgba(tk.accent, 0.5), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.08) }) }),
        prick: new ol.style.Style({ stroke: stroke(tk.warn, 1, [2, 3]), fill: new ol.style.Fill({ color: olMod.rgba(tk.warn, 0.14) }) }),
        overview: new ol.style.Style({ stroke: stroke(tk.faint, 1, [6, 6]), fill: new ol.style.Fill({ color: olMod.rgba(tk.faint, 0.05) }) }),
        // The workspace's map layers (P1 e, data/site-layers): property boundaries as lines, existing buildings as grey areas.
        parcel: new ol.style.Style({ stroke: stroke(tk.text, 1, [8, 3]) }),
        building: new ol.style.Style({ stroke: stroke(tk.muted, 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.muted, 0.22) }) }),
      };
      const feature = (geometry, item, kind) => { const ft = new ol.Feature({ geometry }); ft.set('dmId', item.id); ft.set('dmKind', kind); ft.set('dmType', item.type); return ft; };
      const outlines = new ol.source.Vector({ features: (storey.outlines || []).map((o) => feature(new ol.geom.Polygon(o.rings), o, /Space/.test(o.type) ? 'space' : 'outline')) });
      const axes = new ol.source.Vector({ features: (storey.axes || []).map((a) => feature(new ol.geom.LineString(a.pts), a, 'axis')) });
      const sketch = new ol.source.Vector();
      /** The storey's grid lines (IfcGridAxis), by their tags: drawn under the elements, snapped to, measured from. */
      const grids = new ol.source.Vector({ features: (storey.grids || []).filter((g) => Array.isArray(g.pts) && g.pts.length >= 2).map((g) => { const ft = new ol.Feature(new ol.geom.LineString(g.pts)); ft.set('dmGrid', g.tag || ''); return ft; }) });
      /** The change set's walls not yet previewed, drawn in JS (phase 2 b). */
      const draft = new ol.source.Vector();
      /** The plan at the place, under everything (P1 b). */
      const underlay = new ol.source.Vector();
      const chosen = new Set();
      const styleOf = (ft) => (chosen.has(ft.get('dmId')) ? styles.chosen : styles[ft.get('dmKind')] || styles.outline);
      const layers = [new ol.layer.Vector({ source: outlines, style: styleOf, zIndex: 1 }), new ol.layer.Vector({ source: axes, style: styleOf, zIndex: 2 }),
        new ol.layer.Vector({ source: draft, style: styles.draft, zIndex: 3 }), new ol.layer.Vector({ source: sketch, style: styles.sketch, zIndex: 4 }),
        new ol.layer.Vector({ source: grids, style: styles.grid, zIndex: 0 }),
        new ol.layer.Vector({ source: underlay, style: (ft) => under[ft.get('dmUnder')] || under.overview, zIndex: -1 })];

      const view = new ol.View({ projection, center: [0, 0], resolution: 0.05, constrainResolution: false, enableRotation: false });
      const map = new ol.Map({ target: el, view, layers, controls: [], interactions: ol.interaction.defaults.defaults({ keyboard: false, altShiftDragRotate: false, pinchRotate: false }) });
      /** @type {any} */ (el)._dmMap = map;
      /** Fits the view to the elements given, or to the whole storey when none of them is drawn in it. @param {Array<number>} [ids] */
      function fit(ids) {
        const only = ids && ids.length ? new Set(ids) : null;
        const extentOf = (wanted) => {
          const ext = ol.extent.createEmpty();
          for (const src of [outlines, axes]) for (const ft of src.getFeatures()) if (!wanted || wanted.has(ft.get('dmId'))) ol.extent.extend(ext, ft.getGeometry().getExtent());
          return ext;
        };
        let ext = only ? extentOf(only) : ol.extent.createEmpty();
        if (ol.extent.isEmpty(ext)) ext = extentOf(null);
        if (!ol.extent.isEmpty(ext)) view.fit(ol.extent.buffer(ext, 1), { size: map.getSize(), padding: [16, 16, 16, 16] });
        map.renderSync();
      }
      fit();

      /** @type {{click: Function, move?: Function, key?: Function}|null} */ let tool = null;
      map.on('click', (e) => {
        if (tool) { tool.click(e.pixel[0], e.pixel[1], e.originalEvent); return; }
        const id = pickAt(e.pixel[0], e.pixel[1]);
        select(id ? [id] : []);
        if (options.onSelect) options.onSelect(id);
      });
      map.on('pointermove', (e) => { if (tool && tool.move && !e.dragging) tool.move(e.pixel[0], e.pixel[1], e.originalEvent); });
      const onKey = (ev) => { if (tool && tool.key) tool.key(ev); };
      el.addEventListener('keydown', onKey);

      /** The ray straight down through a point of the map, in the model's own coordinates. */
      function rayIfc(x, y) {
        const q = map.getCoordinateFromPixel([x, y]);
        const p = toWorld(frame, q, 1000);
        return { origin: p, direction: [0, 0, -1] };
      }
      /** The element under a point of the map (an axis before an outline), or null. */
      function pickAt(x, y) {
        let id = null;
        map.forEachFeatureAtPixel([x, y], (ft) => { if (ft.get('dmId') === undefined) return false; id = ft.get('dmId'); return true; }, { hitTolerance: PICK, layerFilter: (l) => l.getSource() !== sketch && l.getSource() !== draft });
        return id;
      }
      /** The point of an element's axis or outline nearest a point in the model's own coordinates, within reach metres; null when none is. */
      function cornerNear(id, p, reach) {
        const q = toPlan(frame, p);
        let best = reach * reach; let out = null;
        for (const src of [axes, outlines]) {
          for (const ft of src.getFeatures()) {
            if (ft.get('dmId') !== id) continue;
            const flat = ft.getGeometry().getFlatCoordinates();
            for (let i = 0; i + 1 < flat.length; i += 2) {
              const d = (flat[i] - q[0]) ** 2 + (flat[i + 1] - q[1]) ** 2;
              if (d <= best) { best = d; out = [flat[i], flat[i + 1]]; }
            }
          }
        }
        return out ? toWorld(frame, out, p[2] !== undefined ? p[2] - frame.origin[2] : 0) : null;
      }
      /**
       * Where a point snaps to the axes and outlines near it (phase 2 c): an end of an axis or a corner of an outline, where two of
       * their lines cross, the middle of a line, the foot of the perpendicular from `from` and, last, the nearest point on a line;
       * the first of these kinds within reach, the nearest of that kind. Points in the model's own coordinates.
       * @param {number[]} p @param {number} reach metres @param {number[]|null} [from]
       * @returns {{at: number[], kind: 'end'|'cross'|'mid'|'perp'|'on'}|null}
       */
      function snapNear(p, reach, from) {
        const q = toPlan(frame, p);
        const f = from ? toPlan(frame, from) : null;
        const box = [q[0] - reach, q[1] - reach, q[0] + reach, q[1] + reach];
        /** The lines near the point: every segment of an axis or an outline's ring. */
        const lines = [];
        for (const src of [axes, outlines, draft, grids, underlay]) {
          for (const ft of src.getFeaturesInExtent(box)) {
            const g = ft.getGeometry();
            const parts = g.getType() === 'Polygon' || g.getType() === 'MultiLineString' ? g.getCoordinates() : [g.getCoordinates()];
            for (const pts of parts) for (let i = 0; i + 1 < pts.length; i++) lines.push([pts[i], pts[i + 1]]);
          }
        }
        const RANK = { end: 0, cross: 1, mid: 2, perp: 3, on: 4 };
        let best = null;
        const offer = (at, kind) => {
          const d = Math.hypot(at[0] - q[0], at[1] - q[1]);
          if (d > reach) return;
          if (!best || RANK[kind] < RANK[best.kind] || (RANK[kind] === RANK[best.kind] && d < best.d)) best = { at, kind, d };
        };
        /** The parameter along a→b of the point nearest c, not clamped. */
        const along = (a, b, c) => { const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy; return l2 ? ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / l2 : 0; };
        const at = (a, b, k) => [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
        const near = lines.filter(([a, b]) => { const k = Math.min(1, Math.max(0, along(a, b, q))); const c = at(a, b, k); return Math.hypot(c[0] - q[0], c[1] - q[1]) <= reach; });
        for (const [a, b] of near) {
          offer(a, 'end'); offer(b, 'end');
          offer(at(a, b, 0.5), 'mid');
          if (f) { const k = along(a, b, f); if (k >= 0 && k <= 1) offer(at(a, b, k), 'perp'); }
          offer(at(a, b, Math.min(1, Math.max(0, along(a, b, q)))), 'on');
        }
        for (let i = 0; i < near.length; i++) {
          for (let j = i + 1; j < near.length; j++) {
            const [a, b] = near[i]; const [c, d] = near[j];
            const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
            if (Math.abs(den) < 1e-12) continue;
            const k = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
            const m = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
            if (k >= -1e-9 && k <= 1 + 1e-9 && m >= -1e-9 && m <= 1 + 1e-9) offer(at(a, b, k), 'cross');
          }
        }
        return best ? { at: toWorld(frame, best.at, p[2] !== undefined ? p[2] - frame.origin[2] : 0), kind: best.kind } : null;
      }
      /**
       * The walls and slabs of the change set not yet previewed (phase 2 b and e), in the storey's plane: a wall's axis and, when it
       * has a width, the band of that width along it; a slab's outline. Their lines snap as the model's do, and a click on a wall's
       * axis or band finds it by its step's ref (draftAt).
       * @param {Array<{pts?: number[][], width?: number, outline?: number[][], ref?: string|null}>} items
       */
      function setDraft(items) {
        draft.clear();
        const add = (geometry, item, wall) => { const ft = new ol.Feature(geometry); ft.set('dmRef', item.ref || null); if (wall) ft.set('dmAxis', wall); draft.addFeature(ft); };
        for (const item of items || []) {
          if (Array.isArray(item.outline) && item.outline.length >= 3) { add(new ol.geom.Polygon([item.outline.concat([item.outline[0]])]), item, null); continue; }
          const [a, b] = item.pts || [];
          if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue;
          add(new ol.geom.LineString([a, b]), item, [a, b]);
          const w = Number(item.width) / 2;
          if (!(w > 0)) continue;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const n = [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w];
          add(new ol.geom.Polygon([[[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]], [a[0] + n[0], a[1] + n[1]]]]), item, [a, b]);
        }
      }
      /**
       * The plan at the place under the storey (P1 b): each item's rings in the model's own coordinates, drawn in the storey's plane
       * by its kind; a boundary as its line alone. Empty takes it away.
       * @param {Array<{kind: string, rings: number[][][], label?: string}>} items
       */
      function setUnderlay(items) {
        underlay.clear();
        for (const item of items || []) {
          const line = item.kind === 'boundary' || !!item.line;
          const rings = (item.rings || []).filter((r) => Array.isArray(r) && r.length >= (line ? 2 : 3)).map((r) => r.map((p) => toPlan(frame, p)));
          if (!rings.length) continue;
          const geometry = line ? new ol.geom.MultiLineString(rings) : new ol.geom.Polygon(rings);
          const ft = new ol.Feature(geometry); ft.set('dmUnder', item.kind); ft.set('dmLabel', item.label || '');
          underlay.addFeature(ft);
        }
      }
      /** How many of the plan's areas and lines are drawn under the storey, by kind. @returns {Record<string, number>} */
      function underlaid() {
        const out = {};
        for (const ft of underlay.getFeatures()) out[ft.get('dmUnder')] = (out[ft.get('dmUnder')] || 0) + 1;
        return out;
      }
      /** The drafted wall under a point of the map, as its step's ref and axis in the storey's plane, or null. */
      function draftAt(x, y) {
        let out = null;
        map.forEachFeatureAtPixel([x, y], (ft) => { if (!ft.get('dmAxis') || !ft.get('dmRef')) return false; out = { ref: ft.get('dmRef'), pts: ft.get('dmAxis') }; return true; }, { hitTolerance: PICK, layerFilter: (l) => l.getSource() === draft });
        return out;
      }
      /**
       * The grid line nearest a point in the model's own coordinates (phase 2 h): its tag and the distance at right angles to it, in
       * metres, or null when the storey has no grid. @param {number[]} p @returns {{tag: string, distance: number}|null}
       */
      function gridNear(p) {
        const q = toPlan(frame, p);
        let best = null;
        for (const ft of grids.getFeatures()) {
          const pts = ft.getGeometry().getCoordinates();
          const a = pts[0]; const b = pts[pts.length - 1];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!l) continue;
          const d = Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / l;
          if (!best || d < best.distance) best = { tag: ft.get('dmGrid'), distance: d };
        }
        return best;
      }
      /** An element's axis in the storey's plane, from its start to its end, or null when it has none drawn. @param {number} id */
      function axisOf(id) {
        const ft = axes.getFeatures().find((f) => f.get('dmId') === id);
        return ft ? ft.getGeometry().getCoordinates() : null;
      }
      /** How many walls the draft shows. */
      const drafted = () => draft.getFeatures().filter((ft) => ft.getGeometry().getType() === 'LineString').length;
      /** How many slabs the draft shows. */
      const draftedSlabs = () => draft.getFeatures().filter((ft) => !ft.get('dmAxis')).length;
      /** The tools' sketch, in the model's own coordinates, drawn in plan. @param {{lines?: number[][][], handles?: number[][]}|null} sk */
      function setSketch(sk) {
        sketch.clear();
        for (const line of (sk && sk.lines) || []) if (Array.isArray(line) && line.length >= 2) sketch.addFeature(new ol.Feature(new ol.geom.LineString(line.map((p) => toPlan(frame, p)))));
        for (const p of (sk && sk.handles) || []) sketch.addFeature(new ol.Feature(new ol.geom.Point(toPlan(frame, p))));
      }
      /** The tool that takes the clicks instead of the selection, or null. */
      function setTool(t) { tool = t || null; el.style.cursor = tool ? 'crosshair' : ''; }
      /** Marks the chosen elements. @param {Array<number>} ids */
      function select(ids) { chosen.clear(); for (const id of ids || []) chosen.add(id); outlines.changed(); axes.changed(); }
      /** Where a point of the storey's plane is on the element, in pixels (tests, exact input). @param {number[]} q */
      const pixelOf = (q) => { map.renderSync(); return map.getPixelFromCoordinate(q); };
      /** The elements drawn in the plan, by id. */
      const drawn = () => new Set(axes.getFeatures().concat(outlines.getFeatures()).map((ft) => ft.get('dmId')));
      function destroy() { el.removeEventListener('keydown', onKey); map.setTarget(null); delete /** @type {any} */ (el)._dmStorey; }
      const api = { map, frame, name: storey.name, rayIfc, pickAt, cornerNear, snapNear, setSketch, setDraft, drafted, draftedSlabs, draftAt, axisOf, gridNear, setUnderlay, underlaid, setTool, select, fit, pixelOf, drawn, tool: () => tool, toPlan: (p) => toPlan(frame, p), toWorld: (q) => toWorld(frame, q), destroy };
      // The handle stays on the element, for the tests and the view that holds it.
      /** @type {any} */ (el)._dmStorey = api;
      return api;
    }
    return { create, toPlan, toWorld };
  });
})();
