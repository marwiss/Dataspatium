// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A storey of an IFC model in plan (spike for phase 2 a, B-106): the axes and outlines of data/ifc-step's `plan` drawn in
 * OpenLayers in the storey's own plane, in metres (a local projection, no background map), with the view's handle the modelling
 * tools take (ui/bearbeta/model-tools): `rayIfc`, `pickAt`, `cornerNear`, `setSketch`, `setTool` and `select`, in the model's own
 * coordinates as viz/model-draw gives them. A click goes to the tool as in the 3D view, so the same tools model in plan.
 *
 * The ray of a point of the plan comes straight down through the storey's plane, so the tools find the point where the click was.
 * A corner is a point of the element's axis or outline (in plan, not the body's vertices).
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
      };
      const feature = (geometry, item, kind) => { const ft = new ol.Feature({ geometry }); ft.set('dmId', item.id); ft.set('dmKind', kind); ft.set('dmType', item.type); return ft; };
      const outlines = new ol.source.Vector({ features: (storey.outlines || []).map((o) => feature(new ol.geom.Polygon(o.rings), o, /Space/.test(o.type) ? 'space' : 'outline')) });
      const axes = new ol.source.Vector({ features: (storey.axes || []).map((a) => feature(new ol.geom.LineString(a.pts), a, 'axis')) });
      const sketch = new ol.source.Vector();
      const chosen = new Set();
      const styleOf = (ft) => (chosen.has(ft.get('dmId')) ? styles.chosen : styles[ft.get('dmKind')] || styles.outline);
      const layers = [new ol.layer.Vector({ source: outlines, style: styleOf, zIndex: 1 }), new ol.layer.Vector({ source: axes, style: styleOf, zIndex: 2 }),
        new ol.layer.Vector({ source: sketch, style: styles.sketch, zIndex: 3 })];

      const view = new ol.View({ projection, center: [0, 0], resolution: 0.05, constrainResolution: false, enableRotation: false });
      const map = new ol.Map({ target: el, view, layers, controls: [], interactions: ol.interaction.defaults.defaults({ keyboard: false, altShiftDragRotate: false, pinchRotate: false }) });
      /** @type {any} */ (el)._dmMap = map;
      function fit() {
        const ext = ol.extent.createEmpty();
        for (const src of [outlines, axes]) if (src.getFeatures().length) ol.extent.extend(ext, src.getExtent());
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
        map.forEachFeatureAtPixel([x, y], (ft) => { if (ft.get('dmId') === undefined) return false; id = ft.get('dmId'); return true; }, { hitTolerance: PICK, layerFilter: (l) => l.getSource() !== sketch });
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
      function destroy() { el.removeEventListener('keydown', onKey); map.setTarget(null); }
      return { map, frame, rayIfc, pickAt, cornerNear, setSketch, setTool, select, fit, pixelOf, tool: () => tool, toPlan: (p) => toPlan(frame, p), toWorld: (q) => toWorld(frame, q), destroy };
    }
    return { create, toPlan, toWorld };
  });
})();
