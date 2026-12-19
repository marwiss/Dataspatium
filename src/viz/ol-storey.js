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
  D.define('viz/ol-storey', ['viz/ol', 'viz/theme', 'viz/plan-snap'], (olMod, theme, planSnap) => {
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
     * @param {{onSelect?: (id: number|null) => void, onHandle?: (id: number, end: string) => void}} [options] onHandle: a click on
     *   a handle at an end of the one element chosen (G7), which the tools take to move that end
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
        guide: new ol.style.Style({ stroke: stroke(tk.accent, 1, [6, 4]) }),
        // The handles at the ends of the element chosen (G7): small squares, as the CAD programs draw them.
        handle: new ol.style.Style({ image: new ol.style.RegularShape({ points: 4, radius: 7, angle: Math.PI / 4, fill: new ol.style.Fill({ color: tk.background }), stroke: stroke(tk.accent, 2) }) }),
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
      /** The handles at the chosen element's ends (G7). */
      const handles = new ol.source.Vector();
      const styleOf = (ft) => (chosen.has(ft.get('dmId')) ? styles.chosen : styles[ft.get('dmKind')] || styles.outline);
      const layers = [new ol.layer.Vector({ source: outlines, style: styleOf, zIndex: 1 }), new ol.layer.Vector({ source: axes, style: styleOf, zIndex: 2 }),
        new ol.layer.Vector({ source: draft, style: styles.draft, zIndex: 3 }), new ol.layer.Vector({ source: sketch, style: styles.sketch, zIndex: 4 }),
        new ol.layer.Vector({ source: grids, style: styles.grid, zIndex: 0 }),
        new ol.layer.Vector({ source: underlay, style: (ft) => under[ft.get('dmUnder')] || under.overview, zIndex: -1 }),
        new ol.layer.Vector({ source: handles, style: styles.handle, zIndex: 5 })];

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
      /** The click after a handle pressed and let go where it was: the press grabbed it already. */
      let pressed = false;
      map.on('click', (e) => {
        if (pressed) { pressed = false; return; }
        if (tool) { tool.click(e.pixel[0], e.pixel[1], e.originalEvent); return; }
        const grabbed = handleAt(e.pixel[0], e.pixel[1]);
        if (grabbed && options.onHandle) { options.onHandle(grabbed.id, grabbed.end); return; }
        const id = pickAt(e.pixel[0], e.pixel[1]);
        select(id ? [id] : []);
        if (options.onSelect) options.onSelect(id);
      });
      map.on('pointermove', (e) => { if (tool && tool.move && !e.dragging) tool.move(e.pixel[0], e.pixel[1], e.originalEvent); });
      // A handle dragged with the mouse (G7): pressed with no tool in use, it is grabbed as a click grabs it; dragged, the tool follows the pointer with its
      // snapping and the temporary dimension; let go, the end goes where the pointer is. The map does not pan meanwhile (the listeners
      // answer false, so its interactions never see the press). A press let go where it was leaves the end grabbed, as a click does.
      /** @type {{moved: boolean}|null} */ let drag = null;
      map.on('pointerdown', (e) => {
        const grabbed = options.onHandle && !tool ? handleAt(e.pixel[0], e.pixel[1]) : null;
        if (!grabbed) return true;
        options.onHandle(grabbed.id, grabbed.end);
        drag = { moved: false };
        return false;
      });
      map.on('pointerdrag', (e) => {
        if (!drag) return true;
        drag.moved = true;
        if (tool && tool.move) tool.move(e.pixel[0], e.pixel[1], e.originalEvent);
        return false;
      });
      map.on('pointerup', (e) => {
        if (!drag) return true;
        const moved = drag.moved;
        drag = null;
        pressed = !moved;
        if (moved && tool) tool.click(e.pixel[0], e.pixel[1], e.originalEvent);
        return false;
      });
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
        // A room is drawn by its edge only, so a click inside it, away from the elements, picks the room (as Revit's rooms; K4).
        return id !== null ? id : spaceAt(x, y);
      }
      /** The room (IfcSpace) whose outline holds a point of the map, by its STEP id; null when none does. */
      function spaceAt(x, y) {
        const q = map.getCoordinateFromPixel([x, y]);
        for (const ft of outlines.getFeatures()) {
          if (ft.get('dmKind') === 'space' && ft.get('dmId') !== undefined && ft.getGeometry().intersectsCoordinate(q)) return ft.get('dmId');
        }
        return null;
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
       * the first of these kinds within reach, the nearest of that kind (viz/plan-snap); only the kinds asked for count. Points in the
       * model's own coordinates. With `pick` the pick-th candidate instead, and how many there are (Tab, G3).
       * @param {number[]} p @param {number} reach metres @param {number[]|null} [from] @param {Record<string, boolean>|null} [kinds] @param {number} [pick]
       * @returns {{at: number[], kind: 'end'|'cross'|'mid'|'perp'|'on', from?: string, count?: number}|null}
       */
      function snapNear(p, reach, from, kinds, pick) {
        const q = toPlan(frame, p);
        const f = from ? toPlan(frame, from) : null;
        // Wide enough for the extensions of lines that end within EXT_MAX of the point (G3) when those count.
        const wide = !kinds || kinds.ext !== false ? reach + planSnap.EXT_MAX : reach;
        const box = [q[0] - wide, q[1] - wide, q[0] + wide, q[1] + wide];
        /** The lines near the point: every segment of an axis or an outline's ring. */
        const lines = [];
        for (const [src, origin] of [[axes, 'axis'], [outlines, 'outline'], [draft, 'draft'], [grids, 'grid'], [underlay, 'underlay']]) {
          for (const ft of src.getFeaturesInExtent(box)) {
            const g = ft.getGeometry();
            const parts = g.getType() === 'Polygon' || g.getType() === 'MultiLineString' ? g.getCoordinates() : [g.getCoordinates()];
            const what = origin === 'outline' && ft.get('dmKind') === 'space' ? 'space' : origin;
            for (const pts of parts) for (let i = 0; i + 1 < pts.length; i++) lines.push([pts[i], pts[i + 1], what]);
          }
        }
        const best = planSnap.near(lines, q, reach, f, kinds, pick);
        return best ? Object.assign({ at: toWorld(frame, best.at, p[2] !== undefined ? p[2] - frame.origin[2] : 0), kind: best.kind }, best.from ? { from: best.from } : {}, best.count ? { count: best.count } : {}, best.base ? { base: toWorld(frame, best.base, p[2] !== undefined ? p[2] - frame.origin[2] : 0) } : {}) : null;
      }
      /**
       * The walls and slabs of the change set not yet previewed (phase 2 b and e), in the storey's plane: a wall's axis and, when it
       * has a width, the band of that width along it, joined at its corners to the next wall's as the change set will join them
       * (viz/plan-snap `bands`, G6); a slab's outline. Their lines snap as the model's do, and a click on a wall's
       * axis or band finds it by its step's ref (draftAt). The site's steps (K5) come as `site` items: an outline (an existing
       * building, a closed property line, a cut) or an open `line` (a setback), drawn and snapped to as the others, never walls.
       * @param {Array<{pts?: number[][], width?: number, outline?: number[][], line?: number[][], site?: boolean, ref?: string|null}>} items
       */
      function setDraft(items) {
        draft.clear();
        const add = (geometry, item, wall) => { const ft = new ol.Feature(geometry); ft.set('dmRef', item.ref || null); if (wall) ft.set('dmAxis', wall); if (item.site) ft.set('dmSite', true); draft.addFeature(ft); };
        const walls = (items || []).filter((item) => !(Array.isArray(item.outline) && item.outline.length >= 3) && !item.site);
        // The bands with their corners joined as the walls' join will make them (G6).
        const rings = planSnap.bands(walls.map((item) => ({ pts: item.pts || [], width: Number(item.width) || 0 })));
        for (const item of items || []) {
          if (Array.isArray(item.outline) && item.outline.length >= 3) { add(new ol.geom.Polygon([item.outline.concat([item.outline[0]])]), item, null); continue; }
          if (item.site) { if (Array.isArray(item.line) && item.line.length >= 2) add(new ol.geom.LineString(item.line), item, null); continue; }
          const [a, b] = item.pts || [];
          if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue;
          add(new ol.geom.LineString([a, b]), item, [a, b]);
          const ring = rings[walls.indexOf(item)];
          if (ring) add(new ol.geom.Polygon([ring]), item, [a, b]);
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
      /**
       * An element's footprint in the storey's plane: the outer ring of its largest outline, without the closing corner (Skär
       * terrängen's Ta från element, K5); null when it has none drawn. @param {number} id @returns {number[][]|null}
       */
      function outlineOf(id) {
        let best = null; let area = -1;
        for (const ft of outlines.getFeatures()) {
          if (ft.get('dmId') !== id) continue;
          const g = ft.getGeometry();
          const a = g.getArea ? g.getArea() : 0;
          if (a > area) { area = a; best = g.getCoordinates()[0] || null; }
        }
        if (!best) return null;
        const ring = best.map((p) => [p[0], p[1]]);
        if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
        return ring.length >= 3 ? ring : null;
      }
      /** How many walls the draft shows. */
      const drafted = () => draft.getFeatures().filter((ft) => ft.getGeometry().getType() === 'LineString' && !ft.get('dmSite')).length;
      /** How many slabs the draft shows. */
      const draftedSlabs = () => draft.getFeatures().filter((ft) => !ft.get('dmAxis') && !ft.get('dmSite')).length;
      /** How many of the site's steps the draft shows (K5). */
      const draftedSite = () => draft.getFeatures().filter((ft) => ft.get('dmSite')).length;
      /** The tools' sketch, in the model's own coordinates, drawn in plan. @param {{lines?: number[][][], handles?: number[][], guides?: number[][][]}|null} sk */
      function setSketch(sk) {
        sketch.clear();
        for (const line of (sk && sk.lines) || []) if (Array.isArray(line) && line.length >= 2) sketch.addFeature(new ol.Feature(new ol.geom.LineString(line.map((p) => toPlan(frame, p)))));
        for (const p of (sk && sk.handles) || []) sketch.addFeature(new ol.Feature(new ol.geom.Point(toPlan(frame, p))));
        // The extension snapped along (G3), dashed.
        for (const line of (sk && sk.guides) || []) if (Array.isArray(line) && line.length >= 2) { const ft = new ol.Feature(new ol.geom.LineString(line.map((p) => toPlan(frame, p)))); ft.setStyle(styles.guide); sketch.addFeature(ft); }
      }
      /** The tool that takes the clicks instead of the selection, or null. */
      function setTool(t) { tool = t || null; el.style.cursor = tool ? 'crosshair' : ''; }
      /** Marks the chosen elements. @param {Array<number>} ids */
      function select(ids) {
        chosen.clear(); for (const id of ids || []) chosen.add(id); outlines.changed(); axes.changed();
        // One element with an axis chosen: a handle at each end (G7), when the view's holder takes them.
        handles.clear();
        const one = chosen.size === 1 ? [...chosen][0] : null;
        const axis = one !== null && options.onHandle ? axisOf(one) : null;
        if (axis && axis.length >= 2) {
          for (const [end, q] of [['start', axis[0]], ['end', axis[axis.length - 1]]]) {
            const ft = new ol.Feature(new ol.geom.Point(q)); ft.set('dmId', one); ft.set('dmEnd', end); handles.addFeature(ft);
          }
        }
      }
      /** The handle under a pixel, within ten pixels: the element and its end, or null. @param {number} x @param {number} y */
      function handleAt(x, y) {
        let best = null; let dist = 10;
        for (const ft of handles.getFeatures()) {
          const px = map.getPixelFromCoordinate(/** @type {any} */ (ft.getGeometry()).getCoordinates());
          const d = px ? Math.hypot(px[0] - x, px[1] - y) : Infinity;
          if (d <= dist) { dist = d; best = { id: ft.get('dmId'), end: ft.get('dmEnd') }; }
        }
        return best;
      }
      /** The handles shown, with their pixels (tests). */
      const handlesShown = () => { map.renderSync(); return handles.getFeatures().map((ft) => ({ id: ft.get('dmId'), end: ft.get('dmEnd'), pixel: map.getPixelFromCoordinate(/** @type {any} */ (ft.getGeometry()).getCoordinates()) })); };
      /** Where a point of the storey's plane is on the element, in pixels (tests, exact input). @param {number[]} q */
      const pixelOf = (q) => { map.renderSync(); return map.getPixelFromCoordinate(q); };
      /** Where a point in the model's own coordinates is on the map, in CSS pixels from its top left (the snap's mark). @param {number[]} p */
      const screenOf = (p) => map.getPixelFromCoordinate(toPlan(frame, p));
      /** The elements drawn in the plan, by id. */
      const drawn = () => new Set(axes.getFeatures().concat(outlines.getFeatures()).map((ft) => ft.get('dmId')));
      function destroy() { el.removeEventListener('keydown', onKey); map.setTarget(null); delete /** @type {any} */ (el)._dmStorey; }
      const api = { map, frame, name: storey.name, rayIfc, pickAt, spaceAt, cornerNear, snapNear, setSketch, setDraft, drafted, draftedSlabs, draftedSite, draftAt, axisOf, outlineOf, gridNear, setUnderlay, underlaid, setTool, select, handleAt, handlesShown, fit, pixelOf, screenOf, drawn, tool: () => tool, toPlan: (p) => toPlan(frame, p), toWorld: (q) => toWorld(frame, q), destroy };
      // The handle stays on the element, for the tests and the view that holds it.
      /** @type {any} */ (el)._dmStorey = api;
      return api;
    }
    return { create, toPlan, toWorld };
  });
})();
