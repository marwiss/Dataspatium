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
 * `setDrawing` lays a drawing under the storey (PLAN 15 f, K5, data/underlays): a DXF's lines, snapped to as the plan's are, or a
 * picture or a PDF page as a raster on its four corners, each in a layer of its own under everything with its own opacity.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/ol-storey', ['viz/ol', 'viz/theme', 'viz/plan-snap'], (olMod, theme, planSnap) => {
    /** How far around the plan the view may move, in metres. */
    const EXTENT = 100000;
    /** How near (pixels) the pointer must be to an element to pick it. */
    const PICK = 5;
    /** How near (pixels) an axis or an edge is on the point, as an outline holding it is (the plan's pick, #8). */
    const ON = 2;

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
    /** The width (metres) a drafted element is drawn with when its step does not give one: a type's profile, which the core reads. */
    const NOMINAL = 0.1;
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    /** The site's steps (K5) drafted under every storey, in the project's plan. */
    const SITE_TOOLS = ['create_existing_building', 'create_property_line', 'cut_terrain'];
    /**
     * The footprint in the storey's plane of a create_element step with a shape (Balk, Pelare and the AI's own): a lying element
     * (along x) as the band its width x covers from `at` along its rotation for its depth; a standing one as its profile at `at`,
     * turned: a rectangle, a circle, an I section, a polygon's own outline, another section by its x by y box, and a type's profile
     * as a small square. Null when the step gives no place. @param {any} op @returns {number[][]|null}
     */
    function partOutline(op) {
      const sh = op && op.shape;
      if (!sh) return null;
      if (sh.profile === 'polygon') return Array.isArray(sh.outline) && sh.outline.length >= 3 ? sh.outline.map((p) => [Number(p[0]), Number(p[1])]) : null;
      if (!Array.isArray(op.at) || op.at.length < 2) return null;
      const a = (Number(op.rotation) || 0) * Math.PI / 180; const c = Math.cos(a); const sn = Math.sin(a);
      const place = (u, v) => [tidy(op.at[0] + c * u - sn * v), tidy(op.at[1] + sn * u + c * v)];
      const round = /^circle/.test(sh.profile) && Number(sh.radius) > 0;
      const x = round ? 2 * Number(sh.radius) : Number(sh.x) > 0 ? Number(sh.x) : NOMINAL;
      if (sh.along === 'x') {
        const d = Number(sh.depth);
        return d > 0 ? [place(0, -x / 2), place(d, -x / 2), place(d, x / 2), place(0, x / 2)] : null;
      }
      if (round) { const r = x / 2; return Array.from({ length: 24 }, (_, i) => place(r * Math.cos(i * Math.PI / 12), r * Math.sin(i * Math.PI / 12))); }
      const hx = x / 2; const hy = (Number(sh.y) > 0 ? Number(sh.y) : x) / 2;
      const tw = Number(sh.wall) / 2; const tf = Number(sh.flange);
      if (sh.profile === 'i' && tw > 0 && tf > 0 && tw < hx && 2 * tf < 2 * hy) {
        return [[-hx, -hy], [hx, -hy], [hx, -hy + tf], [tw, -hy + tf], [tw, hy - tf], [hx, hy - tf], [hx, hy], [-hx, hy], [-hx, hy - tf], [-tw, hy - tf], [-tw, -hy + tf], [-hx, -hy + tf]].map((p) => place(p[0], p[1]));
      }
      return [place(-hx, -hy), place(hx, -hy), place(hx, hy), place(-hx, hy)];
    }
    /** The band `width` wide centred on the line from a to b, as four corners; null for a line of no length. @param {number[]} a @param {number[]} b @param {number} width */
    function band(a, b, width) {
      const dx = Number(b[0]) - Number(a[0]); const dy = Number(b[1]) - Number(a[1]); const l = Math.hypot(dx, dy);
      if (!(l > 0)) return null;
      const n = [-dy / l * width / 2, dx / l * width / 2];
      return [[tidy(a[0] + n[0]), tidy(a[1] + n[1])], [tidy(b[0] + n[0]), tidy(b[1] + n[1])], [tidy(b[0] - n[0]), tidy(b[1] - n[1])], [tidy(a[0] - n[0]), tidy(a[1] - n[1])]];
    }
    /**
     * What a step of the change set draws in the plan before the core previews it (phase 2 b): a wall by its axis and thickness, a
     * slab by its outline, an element of create_element by its footprint (partOutline; a part of a whole is left out, since it is
     * placed in its whole), and each room of create_spaces given by a point as that point with its number, else its name. The
     * site's steps (K5: an existing building, a property line, a cut) lie in the project's plan, not on a storey: as a `site` item,
     * an outline or an open line, put into the storey's plane by `plane` (a view's toPlan; none keeps x and y as they are).
     * @param {any} op @param {(p: number[]) => number[]} [plane]
     * @returns {Array<{pts?: number[][], width?: number, outline?: number[][], line?: number[][], site?: boolean, part?: number[][], point?: number[], label?: string, ref: string|null}>}
     */
    function draftOf(op, plane) {
      if (!op) return [];
      const ref = op.ref || null;
      if (SITE_TOOLS.includes(op.tool)) {
        const flat = (pts) => pts.map((p) => { const q = [Number(p[0]) || 0, Number(p[1]) || 0, 0]; return plane ? plane(q) : [q[0], q[1]]; });
        if (Array.isArray(op.outline) && op.outline.length >= 3) return [{ outline: flat(op.outline), site: true, ref }];
        if (Array.isArray(op.points) && op.points.length >= 2) return [{ line: flat(op.points), site: true, ref }];
        return [];
      }
      if (op.tool === 'create_wall' && Array.isArray(op.start) && Array.isArray(op.end)) return [{ pts: [op.start, op.end], width: Number(op.thickness) || 0, ref }];
      if ((op.tool === 'create_slab' || op.tool === 'create_roof') && Array.isArray(op.outline)) return [{ outline: op.outline, ref }];
      // A straight stair from at to its end (core 1.38.0) as its flight's band, and a railing along a path as a band per run; a
      // turning stair and a railing along a stair wait for the core's preview, which alone knows their flights.
      if (op.tool === 'create_element' && op.stair && Array.isArray(op.at) && Array.isArray(op.stair.end)) { const b = band(op.at, op.stair.end, Number(op.stair.width) || 1); return b ? [{ part: b, ref }] : []; }
      if (op.tool === 'create_element' && op.railing && Array.isArray(op.railing.path)) {
        const w = Math.max(Number(op.railing.rail) || 0, 0.05); const p = op.railing.path;
        return p.slice(1).map((q, i) => band(p[i], q, w)).filter(Boolean).map((b) => ({ part: b, ref }));
      }
      if (op.tool === 'create_element' && !op.part_of) { const part = partOutline(op); return part ? [{ part, ref }] : []; }
      if (op.tool === 'create_spaces' && Array.isArray(op.rooms)) {
        return op.rooms.map((r, i) => (r && Array.isArray(r.at) ? { point: [Number(r.at[0]), Number(r.at[1])], label: String(r.number || r.name || ''), ref: (op.refs || [])[i] || null } : null)).filter(Boolean);
      }
      return [];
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
     * @param {{onSelect?: (id: number|null, how?: {whole: boolean, part: boolean, of?: {i: number, n: number}|null}) => void, onHandle?: (id: number, end: string) => void}} [options] onSelect: the
     *   element chosen by a click, `whole` when a part chosen was clicked again and its whole chosen, `part` when the one clicked is a
     *   part of a whole, `of` {i, n} when n elements lie under the click and Tab steps to the next (#7); onHandle: a click on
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
        // A covering (a floor, a ceiling, a cladding): its outline from its body, lighter than the slab or wall it lies on.
        covering: new ol.style.Style({ stroke: stroke(tk.muted, 1, [3, 3]), fill: new ol.style.Fill({ color: olMod.rgba(tk.border, 0.2) }) }),
        axis: new ol.style.Style({ stroke: stroke(tk.text, 1.5) }),
        chosen: new ol.style.Style({ stroke: stroke(tk.accent, 3), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.15) }) }),
        sketch: new ol.style.Style({ stroke: stroke(tk.accent, 2), image: new ol.style.Circle({ radius: 4, fill: new ol.style.Fill({ color: tk.accent }) }) }),
        draft: new ol.style.Style({ stroke: stroke(tk.accent, 1.5, [6, 4]), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.12) }) }),
        grid: new ol.style.Style({ stroke: stroke(tk.faint, 1, [10, 4, 2, 4]) }),
        guide: new ol.style.Style({ stroke: stroke(tk.accent, 1, [6, 4]) }),
        // A DXF drawing under the storey (K5): thin lines in a colour of their own.
        drawing: new ol.style.Style({ stroke: stroke(tk.underlayLine, 1) }),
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
      const feature = (geometry, item, kind) => { const ft = new ol.Feature({ geometry }); ft.set('dmId', item.id); ft.set('dmKind', kind); ft.set('dmType', item.type); if (item.whole !== undefined && item.whole !== null) ft.set('dmWhole', item.whole); if (typeof item.top === 'number') ft.set('dmTop', item.top); return ft; };
      const outlines = new ol.source.Vector({ features: (storey.outlines || []).map((o) => feature(new ol.geom.Polygon(o.rings), o, /Space/.test(o.type) ? 'space' : /Covering/.test(o.type) ? 'covering' : 'outline')) });
      const axes = new ol.source.Vector({ features: (storey.axes || []).map((a) => feature(new ol.geom.LineString(a.pts), a, 'axis')) });
      const sketch = new ol.source.Vector();
      /** The storey's grid lines (IfcGridAxis), by their tags: drawn under the elements, snapped to, measured from. */
      const grids = new ol.source.Vector({ features: (storey.grids || []).filter((g) => Array.isArray(g.pts) && g.pts.length >= 2).map((g) => { const ft = new ol.Feature(new ol.geom.LineString(g.pts)); ft.set('dmGrid', g.tag || ''); return ft; }) });
      /** The change set's walls not yet previewed, drawn in JS (phase 2 b). */
      const draft = new ol.source.Vector();
      /** The plan at the place, under everything (P1 b). */
      const underlay = new ol.source.Vector();
      /** The drawings under the storey (K5), a layer each by the key its holder gives. @type {Map<string, any>} */
      const drawings = new Map();
      /** What the holder of the view does when it goes (ui/bearbeta/plan-underlays). @type {Array<() => void>} */
      const gone = [];
      const chosen = new Set();
      /** The handles at the chosen element's ends (G7). */
      const handles = new ol.source.Vector();
      // A part is drawn chosen with its whole (an assembly chosen through a part, #4).
      const styleOf = (ft) => (chosen.has(ft.get('dmId')) || (ft.get('dmWhole') !== undefined && chosen.has(ft.get('dmWhole'))) ? styles.chosen : styles[ft.get('dmKind')] || styles.outline);
      /** A room of the change set: a dot at its point with its number or name beside it. */
      const roomStyle = (ft) => new ol.style.Style({ image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.35) }), stroke: stroke(tk.accent, 1.5) }),
        text: new ol.style.Text({ text: ft.get('dmLabel') || '', offsetY: -14, font: `600 12px ${tk.font}`, fill: new ol.style.Fill({ color: tk.text }), stroke: new ol.style.Stroke({ color: tk.background, width: 3 }), overflow: true }) });
      const layers = [new ol.layer.Vector({ source: outlines, style: styleOf, zIndex: 1 }), new ol.layer.Vector({ source: axes, style: styleOf, zIndex: 2 }),
        new ol.layer.Vector({ source: draft, style: (ft) => (ft.get('dmDraft') === 'space' ? roomStyle(ft) : styles.draft), zIndex: 3 }), new ol.layer.Vector({ source: sketch, style: styles.sketch, zIndex: 4 }),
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
      /** The elements under the last click and which of them is chosen, for Tab (#7); null after a click on one alone. */
      let cycle = /** @type {{hits: number[], i: number}|null} */ (null);
      /** The click after a handle pressed and let go where it was: the press grabbed it already. */
      let pressed = false;
      map.on('click', (e) => {
        if (pressed) { pressed = false; return; }
        if (tool) { tool.click(e.pixel[0], e.pixel[1], e.originalEvent); return; }
        const grabbed = handleAt(e.pixel[0], e.pixel[1]);
        if (grabbed && options.onHandle) { options.onHandle(grabbed.id, grabbed.end); return; }
        const hits = hitsAt(e.pixel[0], e.pixel[1]);
        let id = hits.length ? hits[0] : null;
        // A part chosen and clicked again: its whole is chosen (an IfcElementAssembly, a roof), as in Bonsai and Revit; a click on
        // the part once more chooses the part alone again.
        const whole = id !== null ? wholeOf(id) : null;
        const again = whole !== null && chosen.size === 1 && chosen.has(id);
        if (again) id = whole;
        // Tab chooses the next of the elements under the click (#7), as in Revit: a room under the slab and the beams above it.
        cycle = !again && hits.length > 1 ? { hits, i: 0 } : null;
        select(id !== null ? [id] : []);
        if (options.onSelect) options.onSelect(id, Object.assign({ whole: again, part: !again && whole !== null }, cycle ? { of: { i: 1, n: hits.length } } : {}));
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
      // The keys go to the tool in use; with none, Esc lets go of what is chosen, as the view bar's Avmarkera does in 3D.
      const onKey = (ev) => {
        if (tool) { if (tool.key) tool.key(ev); return; }
        if (ev.key === 'Tab' && cycle && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
          ev.preventDefault();
          const n = cycle.hits.length;
          cycle.i = (cycle.i + (ev.shiftKey ? n - 1 : 1)) % n;
          const id = cycle.hits[cycle.i];
          select([id]);
          if (options.onSelect) options.onSelect(id, { whole: false, part: false, of: { i: cycle.i + 1, n } });
          return;
        }
        if (ev.key === 'Escape' && chosen.size) { ev.preventDefault(); cycle = null; select([]); if (options.onSelect) options.onSelect(null); }
      };
      el.addEventListener('keydown', onKey);

      /** The ray straight down through a point of the map, in the model's own coordinates. */
      function rayIfc(x, y) {
        const q = map.getCoordinateFromPixel([x, y]);
        const p = toWorld(frame, q, 1000);
        return { origin: p, direction: [0, 0, -1] };
      }
      /**
       * The element under a point of the map (an axis before an outline), or null. With `accept` only an element whose IFC class
       * (as data/ifc-step names it, such as IfcWall) it takes counts, so that the hole tools find the wall and not the strip footing
       * under it. @param {number} x @param {number} y @param {(type: string) => boolean} [accept]
       */
      function pickAt(x, y, accept) {
        const hits = hitsAt(x, y, accept);
        return hits.length ? hits[0] : null;
      }
      /**
       * Every element under a point of the map, in the order a click takes them, and Tab steps through (#7): first those whose outline
       * holds the point or whose axis or edge runs within ON pixels of it, the smallest first (a beam before the slab it lies in, a
       * wall's band before the slab it stands on, a floor covering before its slab: in the overview too, where many edges lie within
       * PICK pixels, #8); then the elements whose edge or axis is within PICK pixels, the nearest first; last the rooms (IfcSpace)
       * that hold the point or whose edge is near, so that a room is reached under the slab and the beams above it.
       * @param {number} x @param {number} y @param {(type: string) => boolean} [accept] @returns {number[]}
       */
      function hitsAt(x, y, accept) {
        const q = map.getCoordinateFromPixel([x, y]);
        const res = view.getResolution() || 1;
        /** @type {Map<number, {d: number, space: boolean}>} */ const by = new Map();
        /** Each element's smallest outline near the point, its size in plan; an element drawn by its axis alone counts as none. */
        const area = new Map();
        // Only the features whose extent comes within PICK pixels of the point are measured, so that a pointer moved over a large
        // model stays light.
        const near = [q[0] - PICK * res, q[1] - PICK * res, q[0] + PICK * res, q[1] + PICK * res];
        for (const ft of outlines.getFeaturesInExtent(near)) { const id = ft.get('dmId'); const a = Math.abs(ft.getGeometry().getArea()); if (!area.has(id) || a < area.get(id)) area.set(id, a); }
        for (const src of [axes, outlines]) {
          for (const ft of src.getFeaturesInExtent(near)) {
            const id = ft.get('dmId');
            if (id === undefined || (accept && !accept(String(ft.get('dmType') || '')))) continue;
            const g = ft.getGeometry();
            const c = g.getClosestPoint(q);
            const d = src === outlines && g.intersectsCoordinate(q) ? 0 : Math.hypot(c[0] - q[0], c[1] - q[1]) / res;
            if (d > PICK) continue;
            const was = by.get(id);
            by.set(id, { d: was ? Math.min(was.d, d) : d, space: ft.get('dmKind') === 'space' });
          }
        }
        const rank = (h) => (h.space ? 2 : h.d <= ON ? 0 : 1);
        const size = (id) => area.get(id) || 0;
        return [...by.entries()].sort(([i, a], [j, b]) => rank(a) - rank(b) || (rank(a) === 1 ? a.d - b.d : 0) || size(i) - size(j) || a.d - b.d).map(([id]) => id);
      }
      /** The room (IfcSpace) whose outline holds a point of the map, by its STEP id; null when none does. @param {number} x @param {number} y @param {(type: string) => boolean} [accept] */
      function spaceAt(x, y, accept) {
        const q = map.getCoordinateFromPixel([x, y]);
        for (const ft of outlines.getFeatures()) {
          if (ft.get('dmKind') === 'space' && ft.get('dmId') !== undefined && (!accept || accept(String(ft.get('dmType') || ''))) && ft.getGeometry().intersectsCoordinate(q)) return ft.get('dmId');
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
        const sources = [[axes, 'axis'], [outlines, 'outline'], [draft, 'draft'], [grids, 'grid'], [underlay, 'underlay']];
        // A drawing's lines snap as the plan's do (K5), while the drawing shows.
        for (const layer of drawings.values()) if (layer.getVisible()) sources.push([layer.getSource(), 'underlay']);
        for (const [src, origin] of sources) {
          for (const ft of src.getFeaturesInExtent(box)) {
            const g = ft.getGeometry();
            if (g.getType() === 'Point' || ft.get('dmRaster')) continue;  // a drafted room's point, a raster's frame: no line to snap to
            const parts = g.getType() === 'Polygon' || g.getType() === 'MultiLineString' ? g.getCoordinates() : [g.getCoordinates()];
            const what = origin === 'outline' && ft.get('dmKind') === 'space' ? 'space' : origin;
            for (const pts of parts) for (let i = 0; i + 1 < pts.length; i++) lines.push([pts[i], pts[i + 1], what]);
          }
        }
        const best = planSnap.near(lines, q, reach, f, kinds, pick);
        return best ? Object.assign({ at: toWorld(frame, best.at, p[2] !== undefined ? p[2] - frame.origin[2] : 0), kind: best.kind }, best.from ? { from: best.from } : {}, best.count ? { count: best.count } : {}, best.base ? { base: toWorld(frame, best.base, p[2] !== undefined ? p[2] - frame.origin[2] : 0) } : {}) : null;
      }
      /**
       * The steps of the change set not yet previewed (phase 2 b and e, draftOf), in the storey's plane: a wall's axis and, when it
       * has a width, the band of that width along it, joined at its corners to the next wall's as the change set will join them
       * (viz/plan-snap `bands`, G6); a slab's outline; a beam's, a stud's or a column's footprint; a room's point with its number or
       * name. Their lines snap as the model's do, and a click on a wall's axis or band finds it by its step's ref (draftAt). The
       * site's steps (K5) come as `site` items: an outline (an existing building, a closed property line, a cut) or an open `line`
       * (a setback), drawn and snapped to as the others, never walls.
       * @param {Array<{pts?: number[][], width?: number, outline?: number[][], line?: number[][], site?: boolean, part?: number[][], point?: number[], label?: string, ref?: string|null}>} items
       */
      function setDraft(items) {
        draft.clear();
        const add = (geometry, item, kind, wall) => { const ft = new ol.Feature(geometry); ft.set('dmRef', item.ref || null); ft.set('dmDraft', kind); if (wall) ft.set('dmAxis', wall); if (item.site) ft.set('dmSite', true); draft.addFeature(ft); return ft; };
        const ring = (pts) => [pts.concat([pts[0]])];
        const walls = (items || []).filter((item) => Array.isArray(item.pts) && !item.site);
        // The bands with their corners joined as the walls' join will make them (G6).
        const rings = planSnap.bands(walls.map((item) => ({ pts: item.pts || [], width: Number(item.width) || 0 })));
        for (const item of items || []) {
          if (item.site) {
            if (Array.isArray(item.outline) && item.outline.length >= 3) add(new ol.geom.Polygon(ring(item.outline)), item, 'site', null);
            else if (Array.isArray(item.line) && item.line.length >= 2) add(new ol.geom.LineString(item.line), item, 'site', null);
            continue;
          }
          if (Array.isArray(item.outline) && item.outline.length >= 3) { add(new ol.geom.Polygon(ring(item.outline)), item, 'slab', null); continue; }
          if (Array.isArray(item.part) && item.part.length >= 3) { add(new ol.geom.Polygon(ring(item.part)), item, 'part', null); continue; }
          if (Array.isArray(item.point)) { add(new ol.geom.Point(item.point), item, 'space', null).set('dmLabel', item.label || ''); continue; }
          const [a, b] = item.pts || [];
          if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue;
          add(new ol.geom.LineString([a, b]), item, 'wall', [a, b]);
          const band = rings[walls.indexOf(item)];
          if (band) add(new ol.geom.Polygon([band]), item, 'band', [a, b]);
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
      /** A raster on its corners in the plan: the picture drawn by the affine map of its top left, top right and bottom left corners. */
      const rasterStyle = (image) => new ol.style.Style({
        renderer: (coords, state) => {
          const ring = coords[0]; const ctx = state.context;
          if (!ring || ring.length < 4 || !image.width || !image.height) return;
          const [bl, br, , tl] = ring;
          const tr = [tl[0] + br[0] - bl[0], tl[1] + br[1] - bl[1]];
          ctx.save();
          ctx.transform((tr[0] - tl[0]) / image.width, (tr[1] - tl[1]) / image.width, (bl[0] - tl[0]) / image.height, (bl[1] - tl[1]) / image.height, tl[0], tl[1]);
          ctx.drawImage(image, 0, 0);
          ctx.restore();
        },
        hitDetectionRenderer: () => {},
      });
      /**
       * Lays a drawing under the storey (K5, data/underlays), or puts a new one in place of the one with the same key: `lines` (a
       * DXF's polylines) or a raster `image` on its `corners` (lower left, lower right, upper right, upper left), in the storey's
       * plane in metres, with its opacity (0–1) and whether it shows. The lines snap as the plan's do; the raster is never snapped
       * to. @param {string} key @param {{lines?: number[][][], image?: any, corners?: number[][], opacity?: number, visible?: boolean}} d
       */
      function setDrawing(key, d) {
        dropDrawing(key);
        const source = new ol.source.Vector();
        if (d.image && Array.isArray(d.corners) && d.corners.length === 4) {
          const ft = new ol.Feature(new ol.geom.Polygon([d.corners.concat([d.corners[0]])]));
          ft.set('dmRaster', true);
          ft.setStyle(rasterStyle(d.image));
          source.addFeature(ft);
        }
        if (Array.isArray(d.lines)) source.addFeatures(d.lines.filter((l) => Array.isArray(l) && l.length >= 2).map((l) => new ol.Feature(new ol.geom.LineString(l))));
        // Under the plan at the place (−1): a raster would hide its areas otherwise.
        const layer = new ol.layer.Vector({ source, style: styles.drawing, zIndex: -2, opacity: d.opacity === undefined ? 1 : d.opacity, visible: d.visible !== false });
        layer.set('dmDrawing', key);
        drawings.set(key, layer);
        map.addLayer(layer);
      }
      /** Changes a drawing's opacity or whether it shows, without drawing it anew. @param {string} key @param {{opacity?: number, visible?: boolean}} d */
      function drawingStyle(key, d) {
        const layer = drawings.get(key);
        if (!layer) return;
        if (d.opacity !== undefined) layer.setOpacity(d.opacity);
        if (d.visible !== undefined) layer.setVisible(!!d.visible);
      }
      /** Takes a drawing away. @param {string} key */
      function dropDrawing(key) {
        const layer = drawings.get(key);
        if (!layer) return;
        map.removeLayer(layer);
        drawings.delete(key);
      }
      /** The drawings under the storey (tests): each one's key, lines, whether it is a raster, its extent, opacity and whether it shows. */
      const drawingsShown = () => Array.from(drawings.entries()).map(([key, layer]) => {
        const fts = layer.getSource().getFeatures();
        const raster = fts.find((ft) => ft.get('dmRaster'));
        return { key, lines: fts.filter((ft) => !ft.get('dmRaster')).length, raster: !!raster, extent: layer.getSource().getExtent().slice(), corners: raster ? raster.getGeometry().getCoordinates()[0].slice(0, 4) : null, opacity: layer.getOpacity(), visible: layer.getVisible() };
      });
      /** What to do when the view goes (its holder's own clean-up). @param {() => void} fn */
      const onDestroy = (fn) => { gone.push(fn); };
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
      /** The whole a part drawn in the plan is aggregated in (data/ifc-step's `whole`), by its STEP id; null for an element that is none. @param {number} id */
      function wholeOf(id) {
        for (const src of [axes, outlines]) for (const ft of src.getFeatures()) if (ft.get('dmId') === id && ft.get('dmWhole') !== undefined) return ft.get('dmWhole');
        return null;
      }
      /** A wall's top above the storey in metres, as data/ifc-step reads its body (#6), or null. @param {number} id */
      function topOf(id) {
        const ft = outlines.getFeatures().find((x) => x.get('dmId') === id && typeof x.get('dmTop') === 'number');
        return ft ? ft.get('dmTop') : null;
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
      const drafted = () => draft.getFeatures().filter((ft) => ft.get('dmDraft') === 'wall').length;
      /** How many slabs the draft shows. */
      const draftedSlabs = () => draft.getFeatures().filter((ft) => ft.get('dmDraft') === 'slab').length;
      /** How many of the site's steps the draft shows (K5). */
      const draftedSite = () => draft.getFeatures().filter((ft) => ft.get('dmDraft') === 'site').length;
      /** What the draft shows, by kind (wall, band, slab, part, space, site), and the rooms' labels. @returns {{counts: Record<string, number>, labels: string[]}} */
      const draftedKinds = () => {
        const counts = {}; const labels = [];
        for (const ft of draft.getFeatures()) { const k = ft.get('dmDraft'); counts[k] = (counts[k] || 0) + 1; if (k === 'space') labels.push(ft.get('dmLabel')); }
        return { counts, labels };
      };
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
      /** The elements drawn in the plan, by id, and the wholes their parts are aggregated in. */
      const drawn = () => new Set(axes.getFeatures().concat(outlines.getFeatures()).flatMap((ft) => (ft.get('dmWhole') !== undefined ? [ft.get('dmId'), ft.get('dmWhole')] : [ft.get('dmId')])));
      function destroy() {
        for (const fn of gone.splice(0)) { try { fn(); } catch (err) { D.log('ol-storey', err); } }
        el.removeEventListener('keydown', onKey); map.setTarget(null); delete /** @type {any} */ (el)._dmStorey;
      }
      const api = { map, frame, name: storey.name, rayIfc, pickAt, hitsAt, spaceAt, wholeOf, topOf, cornerNear, snapNear, setSketch, setDraft, drafted, draftedSlabs, draftedKinds, draftedSite, draftAt, axisOf, outlineOf, gridNear, setUnderlay, underlaid, setDrawing, drawingStyle, dropDrawing, drawingsShown, onDestroy, getCenter: () => view.getCenter(), setTool, select, handleAt, handlesShown, fit, pixelOf, screenOf, drawn, tool: () => tool, toPlan: (p) => toPlan(frame, p), toWorld: (q) => toWorld(frame, q), destroy };
      // The handle stays on the element, for the tests and the view that holds it.
      /** @type {any} */ (el)._dmStorey = api;
      return api;
    }
    return { create, frameOf, toPlan, toWorld, draftOf, partOutline, SITE_TOOLS };
  });
})();
