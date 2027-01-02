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
 * `setLinked` draws a linked model (P-11, data/plan-cut), faintly and in a layer of its own: a click chooses its elements and the
 * tools snap to its edges, but no tool takes one of them as the model's own. `setNorth` turns the view, never the plan's
 * coordinates (P-17): what is drawn, measured and snapped is in the storey's plane whichever north is up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/ol-storey', ['viz/ol', 'viz/theme', 'viz/plan-snap', 'viz/plan-track', 'viz/plan-marks', 'ui/i18n', 'platform/turns', 'data/devices', 'data/type-pieces', 'viz/sight'], (olMod, theme, planSnap, planTrack, marks, i18n, turns, devices, typePieces, sights) => {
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
    const SITE_TOOLS = ['create_existing_building', 'create_property_line', 'cut_terrain', 'create_geographic_element'];
    /** The footprint of a create_element step (data/type-pieces). */ const partOutline = typePieces.partOutline;
    /** The band `width` wide centred on the line from a to b, as four corners; null for a line of no length. @param {number[]} a @param {number[]} b @param {number} width */
    function band(a, b, width) {
      const dx = Number(b[0]) - Number(a[0]); const dy = Number(b[1]) - Number(a[1]); const l = Math.hypot(dx, dy);
      if (!(l > 0)) return null;
      const n = [-dy / l * width / 2, dx / l * width / 2];
      return [[tidy(a[0] + n[0]), tidy(a[1] + n[1])], [tidy(b[0] + n[0]), tidy(b[1] + n[1])], [tidy(b[0] - n[0]), tidy(b[1] - n[1])], [tidy(a[0] - n[0]), tidy(a[1] - n[1])]];
    }
    /** The ring `width` wide centred on a line of points. @param {number[][]} pts @param {number} width */
    function along(pts, width) {
      const side = (k) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [tidy(p[0] - (b[1] - a[1]) / l * k), tidy(p[1] + (b[0] - a[0]) / l * k)]; });
      return side(width / 2).concat(side(-width / 2).reverse());
    }
    /**
     * What a step of the change set draws in the plan before the core previews it (phase 2 b): a wall by its axis and thickness, a
     * slab by its outline, an element of create_element by its footprint (partOutline; a part of a whole is left out, since it is
     * placed in its whole), and each room of create_spaces given by a point as that point with its number, else its name. The
     * site's steps (K5: an existing building, a property line, a cut) lie in the project's plan, not on a storey: as a `site` item,
     * an outline or an open line, put into the storey's plane by `plane` (a view's toPlan; none keeps x and y as they are).
     * @param {any} op @param {(p: number[]) => number[]} [plane]
     * @returns {Array<{pts?: number[][], width?: number, outline?: number[][], line?: number[][], site?: boolean, grid?: boolean, circle?: number[], part?: number[][], bow?: any, ends?: number[][], point?: number[], label?: string, ref: string|null}>}
     */
    function draftOf(op, plane) {
      const arcs = () => D.require('data/arc-outline');
      if (!op) return [];
      const ref = op.ref || null;
      if (SITE_TOOLS.includes(op.tool)) {
        const flat = (pts) => pts.map((p) => { const q = [Number(p[0]) || 0, Number(p[1]) || 0, 0]; return plane ? plane(q) : [q[0], q[1]]; });
        if (Array.isArray(op.outline) && op.outline.length >= 3) return [op.outline].concat(op.further_outlines || []).map((r) => ({ outline: flat(arcs().chords(r)), site: true, ref }));
        if (op.tree && Array.isArray(op.tree.at)) { const [x, y] = op.tree.at; const r = (Number(op.tree.crown) || 1) / 2; return [{ outline: flat(Array.from({ length: 12 }, (_x, i) => [x + r * Math.cos(i * Math.PI / 6), y + r * Math.sin(i * Math.PI / 6)])), site: true, ref }]; }
        if (Array.isArray(op.path) && op.path.length >= 2) return [{ outline: flat(along(op.path.map((p) => [Number(p[0]) || 0, Number(p[1]) || 0]), Number(op.width) || 1)), site: true, ref }];
        if (op.triangles) return []; // a surface of many points waits for the preview
        if (Array.isArray(op.points) && op.points.length >= 2) return [{ line: flat(arcs().chords(op.points, false)), site: true, ref }];
        return [];
      }
      // A grid (Rutnät, core 1.47.0) by its axes in its container's plane, which its holder draws only on a storey it lies on.
      if (op.tool === 'create_grid') return planSnap.gridAxes(op).map((x) => Object.assign({ line: x.pts, grid: true, ref }, x.circle ? { circle: x.circle } : {}));
      // A curved wall (core 1.57.0) as the ring between its two arcs.
      if (op.tool === 'create_wall' && Array.isArray(op.through) && Array.isArray(op.start) && Array.isArray(op.end)) {
        const width = Number(op.thickness) || 0.2; const bow = arcs().circle(op.start, op.through, op.end);
        return [Object.assign({ part: along(planSnap.arcThrough(op.start, op.through, op.end), width), ref }, bow ? { bow, ends: [op.start, op.end], width } : {})];
      }
      if (op.tool === 'create_wall' && Array.isArray(op.start) && Array.isArray(op.end)) return [{ pts: [op.start, op.end], width: Number(op.thickness) || 0, ref }];
      // A roof by its faces (data/plan-moves' drawn), so that its ridge and a mansard's break are seen, else by its outline.
      if (op.tool === 'create_roof' && Array.isArray(op.faces) && op.faces.length) return op.faces.map((/** @type {number[][]} */ r) => ({ outline: r, ref, over: true }));
      if ((op.tool === 'create_slab' || op.tool === 'create_roof') && Array.isArray(op.outline)) return [Object.assign({ outline: arcs().chords(op.outline), ref }, op.tool === 'create_roof' ? { over: true } : {})];
      // A straight stair from at to its end (core 1.38.0) as its flight's band, and a railing along a path as a band per run; a
      // stair with a landing or winding steps and a railing along a stair wait for the core's preview, which alone knows their flights.
      if (op.tool === 'create_element' && op.stair && Array.isArray(op.at) && Array.isArray(op.stair.end)) { const b = band(op.at, op.stair.end, Number(op.stair.width) || 1); return b ? [{ part: b, ref }] : []; }
      // A spiral stair as the circle it stands in, round its centre.
      if (op.tool === 'create_element' && op.stair && op.stair.spiral && Array.isArray(op.at)) {
        const r = Number(op.stair.spiral.outer_radius) || (Number(op.stair.spiral.inner_radius) || 0) + (Number(op.stair.width) || 1);
        return [{ part: Array.from({ length: 36 }, (_x, i) => [op.at[0] + r * Math.cos(i * Math.PI / 18), op.at[1] + r * Math.sin(i * Math.PI / 18)]), ref }];
      }
      // A glazed façade from its start to its end as deep as its frame, and a ramp (with its landing) from its foot.
      if (op.tool === 'create_element' && op.curtain && Array.isArray(op.curtain.start) && Array.isArray(op.curtain.end)) { const b = band(op.curtain.start, op.curtain.end, 0.15); return b ? [{ part: b, ref }] : []; }
      if (op.tool === 'create_element' && op.ramp && Array.isArray(op.at)) {
        const l = (Number(op.ramp.length) || 0) + (Number(op.ramp.landing) || 0); const a = (Number(op.rotation) || 0) * Math.PI / 180;
        const b = band(op.at, [op.at[0] + l * Math.cos(a), op.at[1] + l * Math.sin(a)], Number(op.ramp.width) || 1.2);
        return b ? [{ part: b, ref }] : [];
      }
      if (op.tool === 'create_element' && op.railing && Array.isArray(op.railing.path)) {
        const w = Math.max(Number(op.railing.rail) || 0, 0.05); const p = arcs().chords(op.railing.path, false);
        // A handrail along a wall (core 1.83.0) lies beside its path, which is the wall's face.
        const wall = op.railing.wall; const off = wall ? ((Number.isFinite(Number(wall.distance)) && wall.distance !== null ? Number(wall.distance) : 0.05) + w / 2) * (wall.side === 'right' ? -1 : 1) : 0;
        const beside = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const n = [-(b[1] - a[1]) / l * off, (b[0] - a[0]) / l * off]; return [a, b].map((c) => [c[0] + n[0], c[1] + n[1]]); };
        return p.slice(1).map((q, i) => { const [a, b] = beside(p[i], q); return band(a, b, w); }).filter(Boolean).map((b) => ({ part: b, ref }));
      }
      // A reinforcing bar along its points (G271), each of those repeated beside it, up to as many as the tool shows; one over the other is one.
      if (op.tool === 'create_reinforcing_bar' && Array.isArray(op.path)) {
        const d = op.direction || [0, 0, 0]; const l = Math.hypot(d[0], d[1], d[2] || 0) || 1; const flat = Math.hypot(d[0], d[1]) / l > 1e-6; const w = Number(op.diameter) || 0.012;
        const line = op.path.filter((p, i) => !i || Math.hypot(p[0] - op.path[i - 1][0], p[1] - op.path[i - 1][1]) > 1e-6).map((p) => [Number(p[0]) || 0, Number(p[1]) || 0]);
        return Array.from({ length: flat ? Math.min(40, Number(op.count) || 1) : 1 }, (_x, i) => {
          const at = line.map((p) => [0, 1].map((k) => tidy(p[k] + d[k] / l * (Number(op.spacing) || 0) * i)));
          return { part: at.length > 1 ? along(at, w) : Array.from({ length: 12 }, (_y, j) => [at[0][0] + w / 2 * Math.cos(j * Math.PI / 6), at[0][1] + w / 2 * Math.sin(j * Math.PI / 6)]), ref };
        });
      }
      // A beam along a line of points, a band per stretch.
      if (op.tool === 'create_element' && op.shape && Array.isArray(op.shape.path)) {
        // A profile of one's own (core 1.64.0) lies as far to the left of its line as its corners say.
        const xs = op.shape.profile === 'polygon' && Array.isArray(op.shape.outline) ? op.shape.outline.map((c) => Number(c[0]) || 0) : null; const p = op.shape.path;
        const w = xs ? Math.max(...xs) - Math.min(...xs) : Number(op.shape.x) || 2 * Number(op.shape.radius) || NOMINAL; const off = xs ? (Math.max(...xs) + Math.min(...xs)) / 2 : 0;
        const side = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = l > 0 ? [-(b[1] - a[1]) / l * off, (b[0] - a[0]) / l * off] : [0, 0]; return [a, b].map((c) => [c[0] + n[0], c[1] + n[1]]); };
        return p.slice(1).map((q, i) => { const [a, b] = side(p[i], q); return band(a, b, w); }).filter(Boolean).map((b) => ({ part: b, ref }));
      }
      // A flat of another file (P-3340): its rooms' outlines, each with its number in its middle.
      if (op.tool === 'append_flat') return D.has('data/flat-source') ? D.require('data/flat-source').drawn(op, plane).flatMap((/** @type {any} */ x) => [{ outline: x.outline, ref: x.ref }, { point: planTrack.centreOf([x.outline]), label: x.label, ref: x.ref }].filter((/** @type {any} */ y) => y.outline || y.point)) : [];
      // A room copied (data/draft-moves) as one of create_spaces: its number in its middle.
      if (op.tool === 'create_element' && op.ifc_class === 'IfcSpace') { const ring = partOutline(op); const point = ring && planTrack.centreOf([ring]); return point ? [{ point, label: String(op.name || ''), ref }] : []; }
      if (op.tool === 'create_element' && !op.part_of) { const part = partOutline(op); return part ? [Object.assign({ part, ref }, planTrack.centred(op.class || op.ifc_class) ? { centre: planTrack.centreOf([part]) } : {}, markOf(op))] : []; }
      if (op.tool === 'create_spaces' && Array.isArray(op.rooms)) {
        return op.rooms.map((r, i) => (r && Array.isArray(r.at) ? { point: [Number(r.at[0]), Number(r.at[1])], label: String(r.number || r.name || ''), ref: (op.refs || [])[i] || null } : null)).filter(Boolean);
      }
      return [];
    }
    /** A step's symbol in plan (P-984) as an item of the draft has it: its name and its place, with a point out from the wall. @param {any} op */
    const markOf = (op) => { const m = devices.markOf(op); return m ? { symbol: m.symbol, mark: m.line } : {}; };
    /** A symbol's lines as wide as an outlet is seen in a view (P-984): 0.3 m, but never under 12 nor over 26 pixels. @param {string} symbol @param {number[]} at @param {number[]|null} out @param {number} res */
    const symbolLines = (symbol, at, out, res) => devices.linesOf(symbol, at, out, Math.min(26 * res, Math.max(12 * res, 0.3)));
    /** A point of the storey's plane in the world, z metres above the storey. */
    function toWorld(frame, q, z = 0) {
      const c = Math.cos(frame.angle); const s = Math.sin(frame.angle);
      return [frame.origin[0] + c * q[0] - s * q[1], frame.origin[1] + s * q[0] + c * q[1], frame.origin[2] + z];
    }

    /**
     * Draws one storey's plan into an element and gives the view's handle.
     * @param {HTMLElement} el an element with a size
     * @param {{name: string, elevation: number|null, frame: any, axes: any[], outlines: any[]}} storey one storey of data/ifc-step's `plan`
     * @param {{onSelect?: (id: number|null, how?: {whole: boolean, part: boolean, of?: {i: number, n: number}|null}) => void, onHandle?: (id: number, end: string) => void, onEdit?: (id: number) => boolean, below?: {axes?: any[], outlines?: any[]}, north?: {turn: number, tip: string}|null, within?: [number, number[], (number[]|null)?], northUp?: boolean, onNorth?: () => void, paper?: boolean, stop?: () => boolean}} [options] paper: squares of a metre under an empty storey; onSelect: the
     *   element chosen by a click, `whole` when a part chosen was clicked again and its whole chosen, `part` when the one clicked is a
     *   part of a whole, `of` {i, n} when n elements lie under the click and Tab steps to the next (#7); onHandle: a click on
     *   a handle at an end of the one element chosen (G7), which the tools take to move that end; below: another storey's axes and
     *   outlines in this storey's plane, drawn faintly, snapped to and fitted to while this one has nothing of its own; onEdit: a
     *   double click on the one element chosen, or Enter with it chosen (Redigera form, F604 a), true when its holder took it;
     *   within: what setWithin takes, so that the first picture is of the one opened alone (P-2682);
     *   north, northUp, onNorth: see setNorth, and what a press on the north arrow does; stop: true when the view is not wanted any
     *   more (another storey chosen), which ends the drawing, done in turns (P-893), with null
     */
    async function create(el, storey, options = {}) {
      const ol = await olMod.drawer();
      const stopped = () => !!(options.stop && options.stop());
      await turns.next();
      if (stopped()) return null;
      const tk = Object.assign({}, theme.tokens());
      const frame = frameOf(storey);
      const projection = new ol.proj.Projection({ code: 'DM-STOREY', units: 'm', extent: [-EXTENT, -EXTENT, EXTENT, EXTENT] });
      el.classList.add('dm-ol', 'dm-ol-storey');
      el.tabIndex = 0;

      const stroke = (color, width, dash) => new ol.style.Stroke({ color, width, lineDash: dash });
      const stylesOf = () => ({
        /** What a step takes away, until the preview is made without it. */ leaving: new ol.style.Style({ stroke: stroke(tk.error, 2, [6, 4]), fill: new ol.style.Fill({ color: olMod.rgba(tk.error, 0.08) }), zIndex: 6 }),
        outline: new ol.style.Style({ stroke: stroke(tk.muted, 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.border, 0.35) }) }),
        space: new ol.style.Style({ stroke: stroke(tk.faint, 1, [4, 4]) }),
        // A covering (a floor, a ceiling, a cladding): its outline from its body, lighter than the slab or wall it lies on.
        covering: new ol.style.Style({ stroke: stroke(tk.muted, 1, [3, 3]), fill: new ol.style.Fill({ color: olMod.rgba(tk.border, 0.2) }) }),
        axis: new ol.style.Style({ stroke: stroke(tk.text, 1.5) }),
        chosen: new ol.style.Style({ stroke: stroke(tk.accent, 3), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.15) }) }),
        sketch: new ol.style.Style({ stroke: stroke(tk.accent, 2), image: new ol.style.Circle({ radius: 4, fill: new ol.style.Fill({ color: tk.accent }) }) }),
        draft: new ol.style.Style({ stroke: stroke(tk.accent, 1.5, [6, 4]), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.12) }) }),
        grid: new ol.style.Style({ stroke: stroke(tk.faint, 1, [10, 4, 2, 4]) }),
        dimension: new ol.style.Style({ stroke: stroke(tk.text, 1), image: new ol.style.Circle({ radius: 2.5, fill: new ol.style.Fill({ color: tk.text }) }) }),
        guide: new ol.style.Style({ stroke: stroke(tk.accent, 1, [6, 4]) }),
        chosenLine: new ol.style.Style({ stroke: stroke(tk.accent, 3) }), 'plot.boundary': new ol.style.Style({ stroke: stroke(tk.text, 1.5, [12, 4, 2, 4]) }),
        'plot.setback': new ol.style.Style({ stroke: stroke(tk.muted, 1, [6, 4]) }), 'plot.easement': new ol.style.Style({ stroke: stroke(tk.muted, 1, [2, 4]) }), 'plot.line': new ol.style.Style({ stroke: stroke(tk.text, 1.5) }), 'plot.area': new ol.style.Style({ stroke: stroke(tk.text, 1.5) }), 'plot.building': new ol.style.Style({ stroke: stroke(tk.muted, 1.5) }),
        route: new ol.style.Style({ stroke: stroke(tk.accent, 2) }), routeOther: new ol.style.Style({ stroke: stroke(tk.muted, 1) }),
        // A DXF drawing under the storey (K5): thin lines in a colour of their own.
        drawing: new ol.style.Style({ stroke: stroke(tk.underlayLine, 1) }),
        // The handles at the ends of the element chosen (G7): small squares, as the CAD programs draw them.
        handle: new ol.style.Style({ image: new ol.style.RegularShape({ points: 4, radius: 7, angle: Math.PI / 4, fill: new ol.style.Fill({ color: tk.background }), stroke: stroke(tk.accent, 2) }) }),
        // Redigera form (F604 a): the middle of a side, dragged to make a corner, smaller and hollow.
        mid: new ol.style.Style({ image: new ol.style.Circle({ radius: 3, fill: new ol.style.Fill({ color: tk.background }), stroke: stroke(tk.accent, 1.5) }) }),
      }); const styles = stylesOf();
      // The plan as a plan drawing (G13): what is cut is filled between its outer lines, drawn as one line round what stands together and one
      // fill over it, so that walls joined in a corner read as one; doors, windows and what lies over the cut are lines.
      const cutAt = (/** @type {any} */ ft) => ft.get('dmCut') || ft.getGeometry();
      const mass = (/** @type {string} */ line, /** @type {string} */ fill) => [new ol.style.Style({ geometry: cutAt, stroke: stroke(line, 2.6), zIndex: 1 }), new ol.style.Style({ geometry: cutAt, stroke: stroke(fill, 0.6), fill: new ol.style.Fill({ color: fill }), zIndex: 2 })];
      /** The outline's sides one by one, so that the dashes of two roof faces meet on the side they share (viz/plan-marks). */
      const sidesAt = (/** @type {any} */ ft) => { const g = ft.getGeometry(); return g.getType() === 'Polygon' ? new ol.geom.MultiLineString(marks.sidesOf(g.getCoordinates())) : g; };
      const drawingOf = () => ({
        cut: mass(tk.text, theme.interpolateHex(tk.background, tk.text, 0.4)), draftCut: mass(tk.accent, theme.interpolateHex(tk.background, tk.accent, 0.3)),
        cutChosen: new ol.style.Style({ geometry: cutAt, stroke: stroke(tk.accent, 3), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.25) }), zIndex: 5 }),
        thin: new ol.style.Style({ stroke: stroke(tk.muted, 1, [8, 3, 2, 3]) }), slab: new ol.style.Style({ stroke: stroke(tk.muted, 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.border, 0.12) }), zIndex: 0 }),
        over: new ol.style.Style({ geometry: sidesAt, stroke: stroke(tk.muted, 1.2, [8, 5]), zIndex: 4 }), overChosen: new ol.style.Style({ geometry: sidesAt, stroke: stroke(tk.accent, 3, [8, 5]), zIndex: 5 }),
        symbol: new ol.style.Style({ stroke: stroke(tk.text, 1.2), zIndex: 3 }), unsure: new ol.style.Style({ stroke: stroke(tk.muted, 1, [4, 3]), zIndex: 3 }), symbolChosen: new ol.style.Style({ stroke: stroke(tk.accent, 2), zIndex: 5 }),
        drain: new ol.style.Style({ image: new ol.style.Circle({ radius: 5, stroke: stroke(tk.text, 1.2), fill: new ol.style.Fill({ color: tk.background }) }), zIndex: 3 }), drainChosen: new ol.style.Style({ image: new ol.style.Circle({ radius: 5, stroke: stroke(tk.accent, 2), fill: new ol.style.Fill({ color: tk.background }) }), zIndex: 5 }),
        hole: new ol.style.Style({ fill: new ol.style.Fill({ color: tk.background }), zIndex: 2.5 }),
        draftOver: new ol.style.Style({ geometry: sidesAt, stroke: stroke(tk.accent, 1.5, [8, 5]), zIndex: 4 }), draftSymbol: new ol.style.Style({ stroke: stroke(tk.accent, 1.5), zIndex: 4 }), draftUnsure: new ol.style.Style({ stroke: stroke(tk.accent, 1, [4, 3]), zIndex: 4 }),
        draftHole: new ol.style.Style({ stroke: stroke(tk.accent, 1), fill: new ol.style.Fill({ color: tk.background }), zIndex: 3 }),
      }); const drawing = drawingOf();
      /** The plan under the storey, by kind (data/plan-underlay.KINDS). */
      const underOf = () => ({
        boundary: new ol.style.Style({ stroke: stroke(tk.text, 2, [14, 4, 2, 4]) }),
        kvarter: new ol.style.Style({ stroke: stroke(olMod.rgba(tk.ok, 0.5), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.ok, 0.07) }) }),
        allman: new ol.style.Style({ stroke: stroke(olMod.rgba(tk.muted, 0.5), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.muted, 0.08) }) }),
        vatten: new ol.style.Style({ stroke: stroke(olMod.rgba(tk.accent, 0.5), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.08) }) }),
        prick: new ol.style.Style({ stroke: stroke(tk.warn, 1, [2, 3]), fill: new ol.style.Fill({ color: olMod.rgba(tk.warn, 0.14) }) }),
        overview: new ol.style.Style({ stroke: stroke(tk.faint, 1, [6, 6]), fill: new ol.style.Fill({ color: olMod.rgba(tk.faint, 0.05) }) }),
        // The workspace's map layers (P1 e, data/site-layers): property boundaries as lines, existing buildings as grey areas.
        parcel: new ol.style.Style({ stroke: stroke(tk.text, 1, [8, 3]) }),
        building: new ol.style.Style({ stroke: stroke(tk.muted, 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.muted, 0.22) }) }),
        marked: new ol.style.Style({ stroke: stroke(tk.accent, 3), fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.15) }), image: new ol.style.Circle({ radius: 7, stroke: stroke(tk.accent, 2) }) }),
        point: new ol.style.Style({ image: new ol.style.RegularShape({ points: 4, radius: 6, radius2: 0, angle: Math.PI / 4, stroke: stroke(tk.text, 1.5) }) }),
      }); const under = underOf();
      /** A linked model's elements (P-11): thin, and fainter than the model's own. */
      /** What lies outside the whole one is inside. */ const faintOf = () => new ol.style.Style({ stroke: stroke(olMod.rgba(tk.muted, 0.35), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.muted, 0.03) }) });
      const faintStyle = faintOf(); const linkedOf = () => new ol.style.Style({ stroke: stroke(olMod.rgba(tk.muted, 0.7), 1), fill: new ol.style.Fill({ color: olMod.rgba(tk.muted, 0.1) }) }); const linkedStyle = linkedOf();
      const feature = (geometry, item, kind) => { const ft = new ol.Feature({ geometry }); ft.set('dmId', item.id); ft.set('dmKind', kind); ft.set('dmType', item.type); if (item.whole !== undefined && item.whole !== null) ft.set('dmWhole', item.whole); if (typeof item.top === 'number') ft.set('dmTop', item.top); if (item.over) ft.set('dmOver', true); if (item.low) ft.set('dmLow', true); if (item.drains) { ft.set('dmDrains', item.drains); ft.set('dmOwn', geometry); } return ft; };
      const pace = turns.pace();
      /** A source of a storey's elements, made in turns: a large storey has thousands (P-893). @param {any[]} items @param {(item: any) => any} make */
      const sourceOf = async (items, make) => {
        const source = new ol.source.Vector();
        for (let i = 0; i < items.length && !stopped(); i += 200) { source.addFeatures(items.slice(i, i + 200).map(make)); if (pace.due()) await pace.rest(); }
        return source;
      };
      /** What the storey's walls are cut by and what stands in them, by the wall's id, as the file has it; setShaped gives other ones meanwhile. */
      const listed = (/** @type {any[]} */ list, /** @type {string} */ key) => { const m = new Map(); for (const x of list || []) { const k = x[key]; if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); } return m; };
      const lies = { axes: listed(storey.axes, 'id'), outlines: listed(storey.outlines, 'id'), voids: listed(storey.voids, 'wall') };
      const MASS = /^Ifc(Wall|Column)/;
      /** The outline of a wall as the plan's cut shows it, when it has openings there. @param {any} ft @param {any} o @param {any} at lies */
      const cutOut = (ft, o, at) => {
        const voids = MASS.test(o.type) ? at.voids.get(o.id) || o.voids : null; if (!voids) return ft;
        const got = o.rings.map((/** @type {number[][]} */ r) => marks.wallOf((at.axes.get(o.id) || [])[0] || o.axis || null, r, voids));
        ft.set('dmCut', new ol.geom.MultiPolygon(got.flatMap((/** @type {any} */ x) => x.rings.map((/** @type {number[][]} */ r) => [r])))); ft.set('dmHoles', got.flatMap((/** @type {any} */ x) => x.holes));
        return ft;
      };
      /** What goes on into this storey from another (P-971), by id, for the doors and windows that stand in it here (P-1242). @type {Map<number, any>} */ const beyond = new Map(((/** @type {any} */ (storey)).further || []).map((/** @type {any} */ o) => [o.id, o]));
      /** A door's or a window's lines. @param {any} f @param {any} at lies */
      const symbolOf = (f, at) => { const over = f.home ? beyond.get(f.wall) : null; if (over) return marks.symbolOf(f, { rings: (beyond.get(f.id) || { rings: [] }).rings, axis: over.axis || null, ring: over.rings[0] || null, voids: over.voids || [] }); return own(f, at); };
      const own = (/** @type {any} */ f, /** @type {any} */ at) => marks.symbolOf(f, { rings: (at.outlines.get(f.id) || []).flatMap((/** @type {any} */ o) => o.rings), axis: (at.axes.get(f.wall) || [])[0] || null, ring: ((at.outlines.get(f.wall) || [])[0] || { rings: [] }).rings[0] || null, voids: at.voids.get(f.wall) || [] });
      const symbols = await sourceOf((storey.fills || []).concat((/** @type {any} */ (storey)).furtherFills || []).map((f) => ({ f, got: symbolOf(f, lies) })).filter((x) => x.got.lines.length), (x) => { const ft = feature(new ol.geom.MultiLineString(x.got.lines), x.f, 'symbol'); if (x.got.unsure || (lies.outlines.get(x.f.wall) || []).some((/** @type {any} */ o) => o.over)) ft.set('dmUnsure', true); return ft; });
      const marked = new Set(symbols.getFeatures().map((ft) => ft.get('dmId')));
      // A stair's steps, the line walked and its arrow, pointing up (G352): over the flight's outline, chosen with it.
      symbols.addFeatures((/** @type {any} */ (storey).stairs || []).map((/** @type {any} */ x) => {
        const [p, q] = x.walk.slice(-2); const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; const u = [(q[0] - p[0]) / l * 0.15, (q[1] - p[1]) / l * 0.15];
        const head = [[q[0] - u[0] - u[1] * 0.6, q[1] - u[1] + u[0] * 0.6], q, [q[0] - u[0] + u[1] * 0.6, q[1] - u[1] - u[0] * 0.6]];
        const ft = feature(new ol.geom.MultiLineString(x.fronts.concat([x.walk, head])), x, 'symbol'); ft.set('dmStair', x.fronts.length); return ft;
      }));
      // What stands on another storey and belongs to this one too (P-971) is drawn and chosen as the storey's own, and says where it stands.
      /** @type {Map<number, {id: number, name: string}>} */ const homes = new Map(((/** @type {any} */ (storey)).further || []).concat((/** @type {any} */ (storey)).furtherFills || []).map((/** @type {any} */ o) => [o.id, o.home]));
      const outlines = await sourceOf((storey.outlines || []).concat((/** @type {any} */ (storey)).further || []), (o) => cutOut(feature(new ol.geom.Polygon(o.rings), o, /Space/.test(o.type) ? 'space' : /Covering/.test(o.type) ? 'covering' : 'outline'), o, lies));
      /** The storey an element drawn here stands on, when that is another. @param {number} id @returns {{id: number, name: string}|null} */
      const homeOf = (id) => homes.get(id) || null;
      /** The rooms' numbers, names and areas, written where they have room (G27). */
      const names = await sourceOf((storey.outlines || []).filter((o) => /^IfcSpace$/.test(o.type) && (o.name || o.called)), (o) => {
        const it = nameIn(o); const ft = feature(it.at, o, 'name'); ft.set('dmSize', it.size); ft.set('dmTexts', it.texts); ft.set('dmRoom', it.room);
        return ft;
      });
      /** Where a room's name stands, the room's size and what is written. @param {any} o */
      function nameIn(o) {
        const g = new ol.geom.Polygon(o.rings); const box = g.getExtent();
        const area = i18n.t('drawing.area', { area: i18n.formatNumber(Math.round(Math.abs(g.getArea()) * 10) / 10) }); const both = o.called && o.called !== o.name ? [o.name, o.called].filter(Boolean) : [o.name];
        return { room: g, at: new ol.geom.Point(g.getInteriorPoint().getCoordinates().slice(0, 2)), size: [box[2] - box[0], box[3] - box[1]], texts: [[both.join(' '), area], both.concat([area]), both, [both[0]]] };
      }
      const axes = await sourceOf(storey.axes || [], (a) => feature(new ol.geom.LineString(a.pts), a, 'axis'));
      await turns.next();
      if (stopped()) return null;
      /** The walls whose bodies the core cannot change in place (`fixed`), by id. */
      const fixed = new Set((storey.axes || []).filter((a) => a.fixed).map((a) => a.id));
      const sketch = new ol.source.Vector();
      const helpLines = new ol.source.Vector();
      const routes = new ol.source.Vector();
      /** Mät's dimensions, on a layer of their own that leaves out a label that would cover another (declutter). */
      const dims = new ol.source.Vector();
      /**
       * The storey's grid lines (IfcGridAxis), by their tags and their grid's id: drawn under the elements with their tags in bubbles
       * at both ends, snapped to, measured from, and picked by Rutnät to be edited (gridAt).
       */
      const gridLines = (storey.grids || []).filter((g) => Array.isArray(g.pts) && g.pts.length >= 2);
      const gridFeatures = (/** @type {any[]} */ list) => list.map((g) => {
        const ft = new ol.Feature(new ol.geom.LineString(g.pts)); ft.set('dmGrid', g.tag || ''); ft.set('dmGridId', g.id);
        // A circular axis (a radial grid) keeps its circle, so that a point snapped on it lies on the circle itself (viz/plan-snap).
        if (g.arc && Array.isArray(g.arc.center)) ft.set('dmCircle', [g.arc.center[0], g.arc.center[1], Number(g.arc.radius)]);
        return ft;
      });
      const grids = new ol.source.Vector({ features: gridFeatures(gridLines) });
      /** Each grid by its id: its GlobalId, name, plane in the storey's (at, angle) and axes ({tag, dir, pts}). @type {Map<any, any>} */
      const gridInfo = new Map();
      const readGrids = (/** @type {any[]} */ list) => { gridInfo.clear(); for (const g of list) {
        if (!gridInfo.has(g.id)) gridInfo.set(g.id, { id: g.id, guid: g.guid || '', name: g.name || '', at: Array.isArray(g.at) ? g.at : [0, 0], angle: Number(g.angle) || 0, axes: [] });
        gridInfo.get(g.id).axes.push(Object.assign({ tag: g.tag || '', dir: g.dir || '', pts: g.pts.map((p) => p.slice(0, 2)) }, g.arc ? { arc: g.arc } : {}));
      } };
      readGrids(gridLines);
      /** How large a grid's bubble is, its radius in pixels. */
      const BUBBLE = 10;
      const tagFont = `600 11px ${tk.font}`;
      const pen = document.createElement('canvas').getContext('2d'); if (pen) pen.font = tagFont;
      /** Half the width of a tag in pixels: the bubble's, or more for a text it does not hold. @param {string} tag */
      const halfTag = (tag) => Math.max(BUBBLE, pen ? pen.measureText(tag).width / 2 + 4 : BUBBLE);
      /**
       * A grid axis's tag at a point of the plan: in a bubble, or a long one (Bprsh1) in a box as wide as it is, so that the layer knows
       * its whole size when it leaves out a tag that would cover another. @param {string} tag @param {number[]} at
       */
      const bubble = (tag, at) => (halfTag(tag) > BUBBLE ? new ol.style.Style({ geometry: new ol.geom.Point(at), text: new ol.style.Text({ text: tag, font: tagFont, fill: new ol.style.Fill({ color: tk.text }), overflow: true,
        backgroundFill: new ol.style.Fill({ color: tk.background }), backgroundStroke: stroke(tk.muted, 1), padding: [3, 4, 3, 4] }) }) : new ol.style.Style({ geometry: new ol.geom.Point(at), image: new ol.style.Circle({ radius: BUBBLE, fill: new ol.style.Fill({ color: tk.background }), stroke: stroke(tk.muted, 1) }),
        text: new ol.style.Text({ text: tag, font: tagFont, fill: new ol.style.Fill({ color: tk.text }), overflow: true }) }));
      /** Between a tag at the view's edge and the edge itself (pixels). */
      const EDGE = 4;
      /** The first point along a line where a tag stands whole in the view, or null when the line never comes into it. @param {number[][]} line @param {string} tag */
      const seenFrom = (line, tag) => {
        const size = map.getSize(); const v = map.getView(); const c = v.getCenter(); const res = v.getResolution();
        if (!size || !c || !res) return line[0];
        const cos = Math.cos(v.getRotation()); const sin = Math.sin(v.getRotation()); const half = [size[0] / 2 - halfTag(tag) - EDGE, size[1] / 2 - BUBBLE - EDGE];
        const on = (p) => [((p[0] - c[0]) * cos + (p[1] - c[1]) * sin) / res, ((p[1] - c[1]) * cos - (p[0] - c[0]) * sin) / res];
        let p = on(line[0]);
        if (Math.abs(p[0]) <= half[0] && Math.abs(p[1]) <= half[1]) return line[0];
        for (let i = 1; i < line.length; i++) {
          const q = on(line[i]); let from = 0; let to = 1;
          for (const k of [0, 1]) {
            const d = q[k] - p[k];
            if (Math.abs(d) < 1e-9) { if (Math.abs(p[k]) > half[k]) to = -1; continue; }
            const f = (-half[k] - p[k]) / d; const g = (half[k] - p[k]) / d; from = Math.max(from, Math.min(f, g)); to = Math.min(to, Math.max(f, g));
          }
          if (to >= from) return [line[i - 1][0] + from * (line[i][0] - line[i - 1][0]), line[i - 1][1] + from * (line[i][1] - line[i - 1][1])];
          p = q;
        }
        return null;
      };
      /**
       * A grid line, and its tag in a bubble just beyond each end, as the drawings have it, along the line at its end (an arc's
       * tangent there); a full circle's once, outside it at its first point. When that place lies outside the view, the tag stands
       * where the line leaves the view (P-869), so that an axis is always known by its name. The layer leaves out a tag that would cover another.
       */
      const gridStyle = (ft, res) => {
        const tag = ft.get('dmGrid');
        const pts = ft.getGeometry().getCoordinates(); const n = pts.length - 1;
        if (!tag || n < 1) return styles.grid;
        const a = pts[0]; const b = pts[n];
        /** The point r beyond p, away from q: as far as the tag reaches along the line. */
        const beyond = (p, q) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); const r = ((l ? Math.abs(p[0] - q[0]) / l * (halfTag(tag) - BUBBLE) : 0) + BUBBLE + 1) * (res || 1); return l ? [p[0] + (p[0] - q[0]) / l * r, p[1] + (p[1] - q[1]) / l * r] : null; };
        const circle = ft.get('dmCircle');
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) {
          const out = circle ? beyond(a, circle) : null;
          const place = out && (seenFrom([out], tag) || seenFrom(pts, tag));
          return place ? [styles.grid, bubble(tag, place)] : styles.grid;
        }
        const start = beyond(a, pts[1]); const end = beyond(b, pts[n - 1]); const line = [start || a, ...pts.slice(1, n), end || b];
        const places = [start && seenFrom(line, tag), end && seenFrom(line.slice().reverse(), tag)].filter(Boolean);
        return [styles.grid, ...places.map((p) => bubble(tag, p))];
      };
      /**
       * The model's dimensions (IfcAnnotation DIMENSION, F623 a), as Mät draws a measurement: the line, and each stretch's length at
       * its middle; chosen by a click on its line (P-477), never snapped to.
       */
      const annotated = new ol.source.Vector({ features: (storey.dimensions || []).filter((d) => Array.isArray(d.pts) && d.pts.length >= 2).map((d) => { const ft = new ol.Feature(new ol.geom.LineString(d.pts)); ft.set('dmDimension', d.id); ft.set('dmId', d.id); ft.set('dmType', 'IfcAnnotation'); return ft; }) });
      // The plot's lines (its boundary, setback lines and easements) and the existing buildings' footprints, chosen by a click as a dimension is.
      annotated.addFeatures((storey.plot || []).map((/** @type {any} */ x) => { const ft = new ol.Feature(x.kind === 'sign' ? new ol.geom.Point(x.pts[0]) : x.kind === 'points' ? new ol.geom.MultiPoint(x.pts) : new ol.geom.LineString(x.pts)); if (x.kind === 'sign') { ft.set('dmSign', x.name); ft.set('dmId', x.id); ft.set('dmType', 'IfcSign'); return ft; } ft.set('dmPlot', x.kind); ft.set('dmId', x.id); if ((x.kind === 'line' || x.kind === 'area') && x.name) ft.set('dmLine', x.name); if (x.kind === 'points') ft.set('dmDots', x.name || ' '); ft.set('dmType', x.kind === 'building' ? 'IfcBuildingElementProxy' : 'IfcAnnotation'); if (x.kind === 'building') ft.set('dmHouse', x.name || ''); return ft; }));
      /** A dimension of the model: its line, and its stretches' lengths in boxes. @param {any} ft */
      const dimensionStyle = (/** @type {any} */ ft, /** @type {number} */ res) => {
        // A road sign's code in a box where it stands.
        if (ft.get('dmSign')) return labelStyle(ft.get('dmSign'), false, '', chosen.has(ft.get('dmId')));
        if (ft.get('dmDots')) {
          // Surveyed points: a dot each, and the name over the first.
          const on = chosen.has(ft.get('dmId')); const name = ft.get('dmDots').trim();
          const dots = new ol.style.Style({ image: new ol.style.Circle({ radius: on ? 5 : 3.5, declutterMode: 'none', fill: new ol.style.Fill({ color: on ? tk.accent : tk.text }), stroke: stroke(tk.background, 1) }) });
          return name ? [dots, new ol.style.Style({ geometry: new ol.geom.Point(ft.getGeometry().getFirstCoordinate()), text: new ol.style.Text({ text: name, font: `12px ${tk.font}`, offsetY: -12, fill: new ol.style.Fill({ color: tk.text }), stroke: new ol.style.Stroke({ color: tk.background, width: 3 }) }) })] : [dots];
        }
        if (ft.get('dmPlot')) {
          const line = chosen.has(ft.get('dmId')) ? styles.chosenLine : styles['plot.' + ft.get('dmPlot')];
          // The name of a line in space runs along it, where it has room.
          if (ft.get('dmLine')) return [line, new ol.style.Style({ text: new ol.style.Text({ text: ft.get('dmLine'), font: `12px ${tk.font}`, placement: 'line', textBaseline: 'bottom', fill: new ol.style.Fill({ color: tk.text }), stroke: new ol.style.Stroke({ color: tk.background, width: 3 }) }) })];
          if (!ft.get('dmHouse')) return line;
          // The building's name in the middle of its footprint, where it has room.
          const e = ft.getGeometry().getExtent();
          return [line, new ol.style.Style({ geometry: new ol.geom.Polygon([ft.getGeometry().getCoordinates()]), text: new ol.style.Text({ text: ft.get('dmHouse'), font: `12px ${tk.font}`, fill: new ol.style.Fill({ color: tk.muted }), overflow: (e[2] - e[0]) / view.getResolution() > 24 }) })];
        }
        const pts = ft.getGeometry().getCoordinates();
        const main = chosen.has(ft.get('dmId')) ? styles.chosen : styles.dimension; const out = [main];
        // A stroke across the line where each measure begins and ends, and thin lines from there to the wall (G393).
        let to = ft.get('dmWitness'); if (!to) {
          const e = ft.getGeometry().getExtent(); const rings = /** @type {number[][][]} */ ([]); outlines.forEachFeatureInExtent([e[0] - 3, e[1] - 3, e[2] + 3, e[3] + 3], (/** @type {any} */ o) => { if (MASS.test(o.get('dmType') || '')) rings.push(...o.getGeometry().getCoordinates()); });
          to = marks.witness(pts, rings); ft.set('dmWitness', to, true);
        }
        const k = 5 * (res || view.getResolution()); const ticks = pts.map((/** @type {number[]} */ p, /** @type {number} */ i) => { const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const n = [-(b[1] - a[1]) / l * k, (b[0] - a[0]) / l * k]; return [[p[0] - n[0], p[1] - n[1]], [p[0] + n[0], p[1] + n[1]]]; });
        out.push(new ol.style.Style({ geometry: new ol.geom.MultiLineString(ticks), stroke: stroke(chosen.has(ft.get('dmId')) ? tk.accent : tk.text, 1.5) }));
        if (to.length) out.push(new ol.style.Style({ geometry: new ol.geom.MultiLineString(to), stroke: stroke(tk.muted, 0.7) }));
        for (let i = 1; i < pts.length; i++) {
          const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          if (d < 1e-6) continue;
          const text = i18n.t('model.edit.measure.dim', { value: i18n.formatNumber(Math.round(d * 1000) / 1000) });
          out.push(new ol.style.Style({ geometry: new ol.geom.Point([(pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2]), text: new ol.style.Text({ text, font: `12px ${tk.font}`, fill: new ol.style.Fill({ color: tk.text }),
            backgroundFill: new ol.style.Fill({ color: tk.background }), backgroundStroke: stroke(tk.border, 1), padding: [1, 4, 1, 4], overflow: true }) }));
        }
        return out;
      };
      /** The change set's walls not yet previewed, drawn in JS (phase 2 b). */
      const draft = new ol.source.Vector();
      /** The plan at the place, under everything (P1 b). */
      const underlay = new ol.source.Vector();
      /** Another storey's axes and outlines drawn faintly under an empty one, to draw after and snap to (`options.below`). */
      const paleOf = (/** @type {any} */ shapes) => (shapes ? (shapes.outlines || []).map((/** @type {any} */ o) => new ol.Feature({ geometry: new ol.geom.Polygon(o.rings), dmFar: !!o.far })).concat((shapes.axes || []).map((/** @type {any} */ a) => new ol.Feature({ geometry: new ol.geom.LineString(a.pts), dmFar: !!a.far }))) : []);
      const below = new ol.source.Vector({ features: paleOf(options.below) });
      /** The storey below or above shown pale (P-985), or none. @param {{axes?: any[], outlines?: any[]}|null} shapes */
      function setPale(shapes) { below.clear(true); below.addFeatures(paleOf(shapes)); }
      /** The drawings under the storey (K5), a layer each by the key its holder gives. @type {Map<string, any>} */
      const drawings = new Map();
      /** The linked models under the storey (P-11), a layer each by its slot in the federation. @type {Map<number, any>} */
      const linked = new Map();
      /** What the holder of the view does when it goes (ui/bearbeta/plan-underlays). @type {Array<() => void>} */
      /** How many times the colours have been changed (recolour). */ let toned = 0;
      const gone = [];
      const chosen = new Set();
      /** @type {{click: Function, move?: Function, key?: Function, press?: Function, release?: Function}|null} */ let tool = null;
      /** The handles at the chosen element's ends (G7). */
      const handles = new ol.source.Vector();
      // A part is drawn chosen with its whole (an assembly chosen through a part, #4).
      /** The colours of a comparison (Jämför versioner): an element's colour by its id, drawn over its own style (setDiff). */
      const paint = new Map();
      const painted = new Map();
      /** A style in a comparison's colour: an axis as a thick line, an outline filled faintly. @param {string} color @param {string} kind */
      const paintStyle = (color, kind) => {
        const key = color + '|' + (kind === 'axis' ? 'axis' : 'area');
        if (!painted.has(key)) painted.set(key, kind === 'axis' ? new ol.style.Style({ stroke: stroke(color, 3) })
          : new ol.style.Style({ stroke: stroke(color, 2), fill: new ol.style.Fill({ color: olMod.rgba(color, 0.25) }) }));
        return painted.get(key);
      };
      /** The whole one is inside (ui/bearbeta/whole-mode) and what lies in it: the rest is drawn fainter than a linked model. */
      let within = /** @type {{id: number, ids: Set<number>, faint: Set<number>|null}|null} */ (null);
      /** How what lies outside it is drawn: faintly, or not at all when it is none of those that are to be (Objekt, P-2638). @param {any} ft */ const outsideStyle = (ft) => (away(ft) ? undefined : faintStyle);
      const away = (/** @type {any} */ ft) => !!within && !!within.faint && !within.ids.has(ft.get('dmId')) && !within.faint.has(ft.get('dmId'));
      /** Whether an element lies in a whole, at any level the holder knows. @param {number} id @param {number} whole */
      const liesIn = (id, whole) => wholeOf(id) === whole || (!!options.over && options.over(id).includes(whole));
      /** What the steps take away (delete_elements), before a preview shows the plan without it (G388). @type {Set<any>} */ let leaving = new Set();
      const goes = (/** @type {any} */ ft) => leaving.size > 0 && (leaving.has(ft.get('dmId')) || leaving.has(ft.get('dmWhole')));
      /** @param {any[]} ids as the steps name them: the file's ids or GlobalIds; the doors and windows of a wall go with it */
      function setLeaving(ids) {
        const named = new Set((ids || []).map(String)); const next = new Set();
        if (named.size) {
          const on = (/** @type {any} */ x) => named.has(String(x.id)) || (x.guid && named.has(String(x.guid)));
          const all = /** @type {any[]} */ ([]).concat(storey.outlines || [], storey.axes || [], storey.fills || [], storey.devices || []); for (const x of all) { if (on(x)) next.add(x.id); if (named.has(String(x.whole))) next.add(x.whole); }
          for (const f of storey.fills || []) if (next.has(f.wall)) next.add(f.id);
        }
        if (next.size === leaving.size && [...next].every((x) => leaving.has(x))) return;
        leaving = next; for (const src of [outlines, axes, symbols, deviceMarks]) src.changed();
      }
      const chosenPart = (ft) => ft.get('dmWhole') !== undefined && chosen.size > 0 && (chosen.has(ft.get('dmWhole')) || (!!options.over && options.over(ft.get('dmId')).some((x) => chosen.has(x))));
      const isChosen = (/** @type {any} */ ft) => chosen.has(ft.get('dmId')) || (ft.get('dmWhole') !== undefined && chosen.has(ft.get('dmWhole')));
      const styleOf = (/** @type {any} */ ft) => {
        const id = ft.get('dmId'); const kind = ft.get('dmKind'); const coloured = paint.has(id);
        // What lies outside the whole one is inside is drawn faintly, a wall and a floor too (G353).
        if (outside(ft) && !isChosen(ft) && (kind !== 'axis' || !lies.outlines.has(id))) return outsideStyle(ft);
        if (goes(ft)) return kind === 'axis' && lies.outlines.has(id) ? undefined : styles.leaving;
        // An axis is what the tools measure from: it shows while one works, and a wall with an outline is drawn by that.
        if (kind === 'axis' && lies.outlines.has(id)) return coloured ? plainStyle(ft) : tool ? drawing.thin : undefined;
        if (coloured || kind !== 'outline') return ft.get('dmOver') && !coloured ? (isChosen(ft) ? drawing.overChosen : drawing.over) : plainStyle(ft);
        if (ft.get('dmOver')) return isChosen(ft) ? drawing.overChosen : drawing.over;
        if (MASS.test(ft.get('dmType'))) return (isChosen(ft) ? drawing.cut.concat([drawing.cutChosen]) : drawing.cut).concat((ft.get('dmHoles') || []).length ? [holesStyle(ft)] : []);
        const flat = isChosen(ft) ? styles.chosen : marked.has(id) ? undefined : /^IfcSlab/.test(ft.get('dmType')) ? drawing.slab : styles.outline;
        return flat && ft.get('dmDrains') && ft.getGeometry() === ft.get('dmOwn') ? [flat, drainsStyle(ft)] : flat;
      };
      /** The openings of a bent wall, drawn over it. @param {any} ft */
      const holesStyle = (ft) => { const st = drawing.hole.clone(); st.setGeometry(new ol.geom.MultiPolygon(ft.get('dmHoles').map((/** @type {number[][]} */ r) => [r.concat([r[0]])]))); return st; };
      /** The drains a floor falls to (G436), as rings where they are; not while the floor is shown in another place than the file's. @param {any} ft */
      const drainsStyle = (ft) => { const st = (isChosen(ft) ? drawing.drainChosen : drawing.drain).clone(); st.setGeometry(new ol.geom.MultiPoint(ft.get('dmDrains'))); return st; };
      const outside = (/** @type {any} */ ft) => !!within && !within.ids.has(ft.get('dmId'));
      const symbolStyle = (/** @type {any} */ ft) => (goes(ft) ? styles.leaving : isChosen(ft) ? drawing.symbolChosen : outside(ft) ? outsideStyle(ft) : ft.get('dmUnsure') ? drawing.unsure : drawing.symbol);
      const nameFont = `12px ${tk.font}`; const nameWide = new Map();
      const wideOf = (/** @type {string} */ text) => { if (!nameWide.has(text)) { if (pen) pen.font = nameFont; nameWide.set(text, pen ? pen.measureText(text).width : text.length * 7); if (pen) pen.font = tagFont; } return nameWide.get(text); };
      /** What stands in a room and is not of the building itself: a name is written beside it. */
      const LOOSE = /^Ifc(?!Wall|Column|Slab|Space|Covering|Roof|Beam|Member|Plate|Curtain|Footing|Pile|Opening|Door|Window)/;
      /** What stands over the plan as its own elements, in its coordinates (setFigures). @type {number[][]} */ let figures = [];
      /** The measures written over the plan (ui/bearbeta/gap-marks), which a room's name moves out of the way of (G387). @param {number[][]} boxes [x0, y0, x1, y1] in pixels */
      function setFigures(boxes) {
        const now = boxes.map(([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => map.getCoordinateFromPixel(p))).filter((c) => c.every(Boolean)).map((c) => ol.extent.boundingExtent(c));
        const res = map.getView().getResolution() || 1; if (now.length === figures.length && now.every((b, i) => b.every((v, k) => Math.abs(v - figures[i][k]) < res))) return;
        figures = now; names.changed();
      }
      /**
       * How far a room's name moves (pixels, to the right and down) so as not to lie over a luminaire or furniture (P-1559): the nearest place within the
       * room that is clear, else none. @param {any} ft @param {number} w @param {number} d the text's size @param {number} res @returns {number[]}
       */
      function clearOf(ft, w, d, res) {
        const room = ft.get('dmRoom'); const c = ft.getGeometry().getCoordinates(); if (!room) return [0, 0];
        const around = room.getExtent(); const taken = [];
        outlines.forEachFeatureInExtent(around, (/** @type {any} */ o) => { if (LOOSE.test(o.get('dmType') || '')) taken.push(o.getGeometry().getExtent()); });
        deviceMarks.forEachFeatureInExtent(around, (/** @type {any} */ m) => { const [x, y] = m.get('dmMark')[0]; const r = Math.min(26 * res, Math.max(12 * res, 0.3)) / 2; taken.push([x - r, y - r, x + r, y + r]); });
        // A measure of what is marked stands where it is; the name moves out of its way (G387).
        dims.forEachFeatureInExtent(around, (/** @type {any} */ m) => { if (m.get('dmAside')) return; const [x, y] = m.getGeometry().getCoordinates(); const r = (wideOf(m.get('dmLabel')) * 0.55 + 6) * res; taken.push([x - r, y - 10 * res, x + r, y + 10 * res]); });
        for (const b of figures) if (ol.extent.intersects(around, b)) taken.push(b);
        if (!taken.length) return [0, 0];
        const boxAt = (/** @type {number} */ dx, /** @type {number} */ dy) => { const x = c[0] + dx * res; const y = c[1] - dy * res; const hw = (w / 2 + 3) * res; const hd = (d / 2 + 2) * res; return [x - hw, y - hd, x + hw, y + hd]; };
        const clear = (/** @type {number[]} */ b) => taken.every((x) => x[2] < b[0] || x[0] > b[2] || x[3] < b[1] || x[1] > b[3]);
        if (clear(boxAt(0, 0))) return [0, 0];
        const inside = (/** @type {number[]} */ b) => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].every((p) => room.intersectsCoordinate(p));
        const far = Math.max(around[2] - around[0], around[3] - around[1]) / res;
        for (let k = 8; k < Math.min(far, 400); k += 8) for (const [dx, dy] of [[0, -k], [0, k], [-k, 0], [k, 0]]) { const b = boxAt(dx, dy); if (clear(b) && inside(b)) return [dx, dy]; }
        return [0, 0];
      }
      /** A room's texts: as many of them as its size on the screen has room for. */
      const nameStyle = (/** @type {any} */ ft, /** @type {number} */ res) => {
        if (away(ft)) return undefined;
        const [w, d] = ft.get('dmSize').map((/** @type {number} */ v) => v / res); const lines = ft.get('dmTexts').find((/** @type {string[]} */ l) => l.length * 15 <= d && l.every((x) => wideOf(x) <= w - 6));
        if (!lines) return undefined;
        const [dx, dy] = clearOf(ft, Math.max(...lines.map(wideOf)), lines.length * 15, res);
        return new ol.style.Style({ text: new ol.style.Text(Object.assign({ text: lines.join('\n'), offsetX: dx, offsetY: dy, font: nameFont, fill: new ol.style.Fill({ color: tk.text }), overflow: true }, behind(ft))) });
      };
      /** What a room's name stands on: a drawing under it has the room's name too, so there the text gets a ground of its own (P-2974); else an edge. @param {any} ft */
      const behind = (ft) => {
        const c = ft.getGeometry().getCoordinates(); const over = Array.from(drawings.values()).some((l) => l.getVisible() && l.getOpacity() > 0 && ol.extent.containsCoordinate(l.getSource().getExtent(), c));
        return over ? { backgroundFill: new ol.style.Fill({ color: tk.background }), backgroundStroke: stroke(tk.border, 1), padding: [2, 4, 2, 4] } : { stroke: new ol.style.Stroke({ color: tk.background, width: 3 }) };
      };
      const plainStyle = (ft) => (chosen.has(ft.get('dmId')) || chosenPart(ft) ? styles.chosen
        : within && !within.ids.has(ft.get('dmId')) ? outsideStyle(ft)
        : paint.has(ft.get('dmId')) ? paintStyle(paint.get(ft.get('dmId')), ft.get('dmKind')) : styles[ft.get('dmKind')] || styles.outline);
      /** What a check found a fault in (setFaults): a thick broken line and a sign over its own drawing, so that it is found without the colour too. */
      const faults = new ol.source.Vector(); let faultIds = new Set(); const faultStyles = { of: -1, line: /** @type {any} */ (null), sign: /** @type {any} */ (null) };
      const faultStyle = (/** @type {any} */ ft) => {
        if (faultStyles.of !== toned) {
          Object.assign(faultStyles, { of: toned, line: new ol.style.Style({ stroke: stroke(tk.error, 4, [10, 6]), fill: new ol.style.Fill({ color: olMod.rgba(tk.error, 0.35) }) }),
            sign: new ol.style.Style({ geometry: (/** @type {any} */ f) => { const g = f.getGeometry(); return g.getInteriorPoint ? new ol.geom.Point(g.getInteriorPoint().getCoordinates().slice(0, 2)) : new ol.geom.Point(g.getCoordinateAt(0.5)); },
              image: new ol.style.Circle({ radius: 10, fill: new ol.style.Fill({ color: tk.error }), stroke: stroke(tk.background, 2) }), text: new ol.style.Text({ text: '!', font: `700 15px ${tk.font}`, fill: new ol.style.Fill({ color: tk.background }), overflow: true }) }) });
        }
        return ft.get('dmSign') ? [faultStyles.line, faultStyles.sign] : faultStyles.line;
      };
      /** Another version's elements drawn in (what it added), in their colour; neither picked nor snapped to. */
      const added = new ol.source.Vector();
      /** A room of the change set: a dot at its point with its number or name beside it. */
      const roomStyle = (ft) => new ol.style.Style({ image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: olMod.rgba(tk.accent, 0.35) }), stroke: stroke(tk.accent, 1.5) }),
        text: new ol.style.Text(Object.assign({ text: ft.get('dmLabel') || '', offsetY: -16, font: `600 12px ${tk.font}`, fill: new ol.style.Fill({ color: tk.text }), overflow: true }, behind(ft))) });
      /** The outlets', switches', luminaires' and detectors' symbols (P-984), each chosen with its element. */
      const placeOf = (/** @type {any} */ m) => (m.out ? [m.at, [m.at[0] + m.out[0], m.at[1] + m.out[1]]] : [m.at]);
      const deviceMarks = new ol.source.Vector({ features: devices.marksOf(storey).map((m) => { const ft = new ol.Feature(new ol.geom.Point(m.at)); ft.set('dmId', m.id); ft.set('dmSymbol', m.symbol); ft.set('dmMark', placeOf(m)); return ft; }) });
      const deviceStyle = (ft, res, color) => {
        const [at, to] = ft.get('dmMark'); const out = to ? [to[0] - at[0], to[1] - at[1]] : null;
        return new ol.style.Style({ geometry: new ol.geom.MultiLineString(symbolLines(ft.get('dmSymbol'), at, out, res)), stroke: stroke(color, 1.5) });
      };
      /** A step's element: a wall cut as the model's are, in the accent; an opening and its door or window over it; the rest dashed. */
      const draftStyle = (/** @type {any} */ ft) => {
        const kind = ft.get('dmDraft');
        if (kind === 'space') return roomStyle(ft);
        if (kind === 'band') return drawing.draftCut;
        if (kind === 'opening') return ft.get('dmUncut') ? undefined : drawing.draftHole;
        if (kind === 'symbol') return ft.get('dmUnsure') ? drawing.draftUnsure : drawing.draftSymbol;
        if (kind === 'wall' && ft.get('dmBand')) return tool ? drawing.thin : undefined;
        return ft.get('dmOver') ? drawing.draftOver : styles.draft;
      };
      const gridLayer = new ol.layer.Vector({ source: grids, style: gridStyle, declutter: true, zIndex: 0 });
      /** The grid's tags with where they stand in the view (pixels), for the tests: before the layer leaves out one that would cover another. */
      const gridTags = () => grids.getFeatures().flatMap((ft) => [gridStyle(ft, view.getResolution())].flat().slice(1).map((st) => ({ tag: ft.get('dmGrid'), at: map.getPixelFromCoordinate(st.getGeometry().getCoordinates()) })));
      /** The grid's lines and tags shown or not (Visning och filter); hidden, they are neither snapped to nor picked. @param {boolean} on */
      const showGrid = (on) => { gridLayer.setVisible(!!on); paperLayer.setVisible(!!on); };
      /**
       * The squares of an empty paper (`options.paper`, P-2391): metres, or the next of 5, 10, 50 … where a metre is too few pixels to be
       * seen, a little past the view's edges. They are neither snapped to nor picked, and stand for no IfcGrid.
       */
      const paperOf = () => new ol.style.Style({ stroke: stroke(olMod.rgba(tk.muted, 0.28), 1) }); const paperStyle = paperOf(); const paperLines = new ol.source.Vector(); const paperLayer = new ol.layer.Vector({ source: paperLines, style: paperStyle, zIndex: -2, updateWhileInteracting: false });
      function drawPaper() {
        const size = map.getSize(); if (!size || !size[0] || !size[1]) return;
        const res = view.getResolution(); let step = 1; for (let i = 0; step / res < 10; i++) step *= i % 2 ? 2 : 5;
        const ext = view.calculateExtent(size); const pad = [(ext[2] - ext[0]) / 2, (ext[3] - ext[1]) / 2];
        const [x0, y0, x1, y1] = [ext[0] - pad[0], ext[1] - pad[1], ext[2] + pad[0], ext[3] + pad[1]]; const lines = [];
        for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) lines.push([[x, y0], [x, y1]]);
        for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) lines.push([[x0, y], [x1, y]]);
        paperLines.clear(); paperLines.addFeature(new ol.Feature(new ol.geom.MultiLineString(lines)));
        el.setAttribute('data-storey-paper', String(step));
      }
      const layers = [new ol.layer.Vector({ source: outlines, style: styleOf, zIndex: 1 }), new ol.layer.Vector({ source: axes, style: styleOf, zIndex: 2 }),
        new ol.layer.Vector({ source: draft, style: (ft, res) => (ft.get('dmSymbol') ? [styles.draft, deviceStyle(ft, res, tk.accent)] : draftStyle(ft)), zIndex: 3 }), new ol.layer.Vector({ source: sketch, style: styles.sketch, zIndex: 4 }),
        paperLayer, gridLayer, new ol.layer.Vector({ source: deviceMarks, style: (ft, res) => (away(ft) ? undefined : deviceStyle(ft, res, goes(ft) ? tk.error : chosen.has(ft.get('dmId')) ? tk.accent : outside(ft) ? olMod.rgba(tk.muted, 0.35) : tk.text)), zIndex: 3 }),
        new ol.layer.Vector({ source: annotated, style: dimensionStyle, declutter: true, zIndex: 3 }),
        new ol.layer.Vector({ source: underlay, style: (ft) => under[ft.get('dmUnder')] || under.overview, zIndex: -1 }),
        new ol.layer.Vector({ source: below, style: under.overview, zIndex: -1 }),
        new ol.layer.Vector({ source: added, style: (ft) => paintStyle(ft.get('dmColor'), ft.get('dmKind')), zIndex: 4 }),
        new ol.layer.Vector({ source: faults, style: faultStyle, zIndex: 5 }),
        new ol.layer.Vector({ source: handles, style: styles.handle, zIndex: 5 }),
        new ol.layer.Vector({ source: helpLines, style: styles.guide, zIndex: 0 }),
        new ol.layer.Vector({ source: routes, style: (ft) => (ft.get('dmChosen') ? styles.route : styles.routeOther), zIndex: 3 }),
        new ol.layer.Vector({ source: dims, declutter: true, zIndex: 6 }),
        new ol.layer.Vector({ source: symbols, style: symbolStyle, zIndex: 2 }), new ol.layer.Vector({ source: names, style: nameStyle, declutter: true, zIndex: 3 })];

      const view = new ol.View({ projection, center: [0, 0], resolution: 0.05, constrainResolution: false, constrainRotation: false });
      const arrow = olMod.northButton('storey', '', () => { if (options.onNorth) options.onNorth(); });
      const map = olMod.trueAim(new ol.Map({ ...olMod.touchOptions(), target: el, view, layers, controls: [arrow.control], interactions: ol.interaction.defaults.defaults({ keyboard: false, altShiftDragRotate: false, pinchRotate: false }) }));
      /** @type {any} */ (el)._dmMap = map;
      // The grid's tags follow the view's edge (P-869).
      if (gridLines.length) map.on('moveend', () => gridLayer.changed());
      if (options.paper) { map.on('moveend', drawPaper); map.on('change:size', drawPaper); drawPaper(); }
      /** How far clockwise of straight up in the plan north lies, in radians, and whether north is up in the view. */
      let northTurn = 0; let northUp = false;
      /** How far the object that Objekt shows is turned in the storey's plan, in radians: its own x axis is level then (P-2638). */ let ownTurn = /** @type {number|null} */ (null);
      /**
       * Which north is up (P-17): `turn` how far clockwise of the plan's own up north lies, in radians, with the arrow's tip. `up` turns
       * the view so that north is up; else the storey's own axes are, as the building was drawn. The arrow always points north. Without a north it
       * points along the model's y axis, as its holder gives it, and `up` is not asked for.
       * @param {{turn: number, tip: string}|null|undefined} north @param {boolean} [up]
       */
      function setNorth(north, up) {
        northTurn = north ? Number(north.turn) || 0 : 0; northUp = !!up && !!north;
        view.setRotation(ownTurn !== null ? ownTurn : northUp ? -northTurn : 0);
        arrow.button.style.transform = `rotate(${northTurn + view.getRotation()}rad)`;
        arrow.button.setAttribute('data-tip', (north && north.tip) || ''); arrow.button.setAttribute('aria-label', (north && north.tip) || '');
        arrow.button.setAttribute('aria-pressed', String(northUp));
        arrow.button.hidden = !north;
        el.setAttribute('data-storey-rotation', String(Math.round(view.getRotation() * 18000 / Math.PI) / 100));
      }
      setNorth(options.north, options.northUp);
      /** The plan turned with the x axis of the object shown by itself, given in the model's coordinates; null: as the storey is. @param {{x: number[]}|null} own */
      function setOwnTurn(own) {
        const next = own && Math.hypot(own.x[0], own.x[1]) > 1e-6 ? Math.atan2(own.x[1], own.x[0]) - (Number(frame.angle) || 0) : null; if (next === ownTurn) return;
        ownTurn = next; const north = arrow.button.hidden ? null : { turn: northTurn, tip: String(arrow.button.getAttribute('data-tip') || '') }; setNorth(north, northUp);
      }
      /** The view has nothing to be fitted to yet; and the extent of the lines a tool shows before anything is drawn. */
      let bare = true; let standing = ol.extent.createEmpty();
      /** Where the view of an empty storey stands until someone moves it: at 0, 0, or where holdStill has put it since. */
      let unmoved = '0,0'; const untouched = () => (view.getResolution() === 0.05 && String(view.getCenter()) === unmoved) || (!drawsHere() && !!fitted && fitted === stands());
      /**
       * The room the north arrow takes, as a padding to its left and one below it, when one of the features lies under it: the plan's
       * corner would else be behind a button. @param {Array<any>} features @returns {number[][]|null}
       */
      function besideNorth(features) {
        const box = el.getBoundingClientRect(); const r = arrow.control.element.getBoundingClientRect(); const GAP = 8;
        const [w, h] = [box.right - r.left + GAP, r.bottom - box.top + GAP];
        if (arrow.button.hidden || !r.width || box.width < 4 * w || box.height < 4 * h) return null;
        // Reckoned from the view, which has not been drawn yet: drawing a large storey twice held the page (P-893).
        const size = map.getSize(); if (!size) return null;
        const c = view.getCenter(); const res = view.getResolution(); const cos = Math.cos(view.getRotation()); const sin = Math.sin(view.getRotation());
        const placeOf = (p) => { const x = (p[0] - size[0] / 2) * res; const y = (size[1] / 2 - p[1]) * res; return [c[0] + cos * x - sin * y, c[1] + sin * x + cos * y]; };
        const under = ol.extent.boundingExtent([[box.width - w, 0], [box.width, 0], [box.width, h], [box.width - w, h]].map(placeOf));
        return features.some((ft) => ft.getGeometry().intersectsExtent(under)) ? [[16, w, 16, 16], [h, 16, 16, 16]] : null;
      }
      /** Where the view stood when the whole storey was last fitted into it; '' when something else has been chosen to be in view. */
      let fitted = ''; /** Whether it was the drawings under an empty storey. */ let byDrawing = false; /** Whether it was the lines a tool shows on a storey with nothing at all. */ let byLines = false; /** Whether what stands round the storey was asked for too. */ let wide = false; /** The view's width then. */ let fittedWidth = 0;
      const stands = () => String([view.getCenter(), view.getResolution(), view.getRotation()]);
      /** Fits the view to the elements given, or to the whole storey when none of them is drawn in it. @param {Array<number>} [ids] @param {boolean} [around] @param {boolean} [later] the caller draws it, in a turn of its own (P-2682) */
      function fit(ids, around = false, later = false) {
        const only = ids && ids.length ? new Set(ids) : null;
        const extentOf = (wanted) => {
          const ext = ol.extent.createEmpty();
          for (const src of wanted ? [outlines, axes, ...linkedShown()] : [outlines, axes, draft]) for (const ft of src.getFeatures()) if (!wanted || wanted.has(ft.get('dmId'))) ol.extent.extend(ext, ft.getGeometry().getExtent());
          return ext;
        };
        let ext = only ? extentOf(only) : ol.extent.createEmpty();
        if (ol.extent.isEmpty(ext)) ext = extentOf(null);
        if (around && !only) for (const ft of annotated.getFeatures()) if (ft.get('dmPlot')) ol.extent.extend(ext, ft.getGeometry().getExtent());
        // What reaches far, such as a road past a house (`far`), only when it is all there is.
        if (ol.extent.isEmpty(ext) && below.getFeatures().length) { for (const ft of below.getFeatures()) if (!ft.get('dmFar')) ol.extent.extend(ext, ft.getGeometry().getExtent()); if (ol.extent.isEmpty(ext)) ext = below.getExtent(); }
        // A storey with nothing of its own and nothing under it: the linked models.
        if (ol.extent.isEmpty(ext)) for (const src of linkedShown()) ol.extent.extend(ext, src.getExtent());
        // Or the drawings laid under it, such as the one the model was made for.
        byDrawing = !only && ol.extent.isEmpty(ext);
        if (byDrawing) for (const layer of drawings.values()) if (layer.getVisible()) ol.extent.extend(ext, layer.getSource().getExtent());
        // A storey with nothing at all: the lines there are, such as a road's, once a tool shows them.
        byLines = !only && ol.extent.isEmpty(ext); if (byLines) ext = standing.slice();
        byLines = byLines && !ol.extent.isEmpty(ext); clearTimeout(refit);
        // The view may have been taken down while the caller waited (the model drawn anew).
        if (!map.getTargetElement()) return;
        // The room there is now, not what it was before a tab or a panel changed, which the map is told of a while later (P-2569).
        if (el.clientWidth && el.clientHeight) { map.updateSize(); clearTimeout(refit); }
        if (!ol.extent.isEmpty(ext)) {
          bare = false;
          const show = (padding) => { view.fit(ol.extent.buffer(ext, 1), { size: map.getSize(), padding }); return view.getResolution(); };
          show([16, 16, 16, 16]);
          const drawnIn = [outlines, axes, ...linkedShown(), below].flatMap((src) => src.getFeatures()).filter((ft) => ol.extent.containsExtent(ext, ft.getGeometry().getExtent()));
          // Beside the arrow or below it, whichever shows the plan larger.
          const room = besideNorth(drawnIn);
          if (room && show(room[0]) > show(room[1])) show(room[1]); else if (room) show(room[0]);
        }
        fitted = only ? '' : stands(); wide = !only && around; fittedWidth = (map.getSize() || [0])[0];
        if (!later) map.renderSync();
      }
      /** A tool in hand whose next click is meant for a place on the screen: the pointer is over the plan, or it has begun something there. */
      let over = false; let begun = false; const drawsHere = () => !!tool && (over || begun);
      for (const ev of ['pointerenter', 'pointermove']) el.addEventListener(ev, () => { over = true; }, { capture: true, passive: true }); el.addEventListener('pointerleave', () => { over = false; });
      let refit = 0;
      /** The whole storey is fitted anew once its size has settled, as long as nobody has moved it and no one draws in it. */
      function fitAgain() {
        clearTimeout(refit);
        if (!drawsHere() && fitted && fitted === stands()) refit = window.setTimeout(() => { if (map.getTargetElement() && !drawsHere() && fitted === stands()) fit(undefined, wide); }, 150);
      }
      // The first picture is a turn of its own, and until the view is whole no press on it goes to anyone.
      el.style.pointerEvents = 'none';
      await turns.next();
      if (options.within) setWithin(...options.within);
      if (!stopped()) { fit(undefined, false, true); await turns.next(); if (!stopped() && map.getTargetElement()) map.renderSync(); await turns.next(); }
      el.style.pointerEvents = '';
      if (stopped()) { map.setTarget(null); return null; }

      /** The elements under the last click and which of them is chosen, for Tab (#7); null after a click on one alone. */
      let cycle = /** @type {{hits: number[], i: number}|null} */ (null);
      /** The click after a handle pressed and let go where it was: the press grabbed it already. */
      let pressed = false;
      /**
       * Does something that changes the view's height, as the line that says what a tool wants when it comes and goes, and keeps the drawing
       * where it is on the screen, so that a click meant for a corner lands there (P-992). A larger change of the view's size otherwise happens about its middle (byRow).
       * An empty storey is held too: its first wall takes the line away that says it is empty, under the pointer that drew it.
       * @param {() => void} change
       */
      function holdStill(change) {
        settle(); held = true;
        try { const was = placeNow(); change(); const now = placeNow(); if (kept) stand(); else if (was && now) shift(was, now); place = now || place; } finally { held = false; ours = stands(); const size = map.getSize(); if (size && size[0]) { const other = size[0] !== width || size[1] !== height; [width, height] = size; if (byLines && other) fitAgain(); } }
      }
      /** Where the plan is on the screen: its middle, its size and the window's; null while it has none (its tab not open). */
      const placeNow = () => { map.updateSize(); const size = map.getSize(); const r = el.getBoundingClientRect(); return size && size[0] && size[1] ? { x: r.left + size[0] / 2, y: r.top + size[1] / 2, w: size[0], h: size[1], page: innerWidth + ' ' + innerHeight } : null; };
      /** Moves the view so that what was drawn round one middle stands where it did round another. @param {{x: number, y: number}} was @param {{x: number, y: number}} now */
      function shift(was, now) {
        const at = view.getCenter(); const k = view.getResolution(); if (!at || !k || (was.x === now.x && was.y === now.y)) return;
        const [right, up] = [(now.x - was.x) * k, (was.y - now.y) * k]; const turn = view.getRotation() || 0; const still = String(at) === unmoved; const whole = fitted === stands();
        view.setCenter([at[0] + right * Math.cos(turn) - up * Math.sin(turn), at[1] + right * Math.sin(turn) + up * Math.cos(turn)]);
        if (still) unmoved = String(view.getCenter()); if (whole) fitted = stands();
      }
      /**
       * Whether only a row over or under the plan has come, gone or grown between two places: the window and the width are the same and the
       * height has changed by less than a quarter, or in a low plan by no more than a few rows that come or go together (P-2175). The window, a panel, the bar between the views and a tool's whole dock keep the middle.
       */
      const ROWS = 96;
      const byRow = (/** @type {any} */ a, /** @type {any} */ b) => a.page === b.page && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.max(Math.abs(a.h - b.h), Math.abs(a.y - b.y)) < Math.max(ROWS, Math.min(a.h, b.h) / 4);
      /** The plan's place when it was last seen to. @type {any} */ let place = null;
      /** A row that came or went by itself, a note, a status or a field in the dock, never moves the plan under the pointer (P-1234). Out of sight it has no size, and what it stood by waits. */
      function settle() {
        const now = placeNow(); if (!now) return; const was = place; place = now; remember(was, now); stay(was, now); ours = stands();
      }
      /**
       * A row that has come or gone in this very turn, which the browser tells of only before it paints: seen to before the plan is drawn or pressed on,
       * so that the picture is never half a row beside what the person sees. @returns {boolean} whether the plan was moved for it
       */
      function rowsNow() { if (held) return false; const was = stands(); settle(); return stands() !== was; }
      /**
       * The part in view in each size the window has had since the person moved the view last, with the plan's height then. The rows about the
       * plan come late in one size and go at once in another, so a size that comes back has its own part again (P-3309).
       * @type {Map<string, {center: number[], resolution: number, height: number}>}
       */
      const parts = new Map(); /** Where the view stood when it was last seen to. */ let ours = '';
      function remember(/** @type {any} */ was, /** @type {any} */ now) {
        const at = stands(); if (at !== ours || fitted === at) parts.clear();
        if (!was || was.page === now.page || fitted === at) return;
        parts.set(was.page, { center: /** @type {number[]} */ (view.getCenter()), resolution: view.getResolution(), height: was.h });
        const own = parts.get(now.page); if (own) kept = Object.assign({ page: now.page, stands: at }, own);
      }
      function stay(/** @type {any} */ was, /** @type {any} */ now) {
        if (kept && kept.page === now.page && kept.stands === stands()) { stand(); return; } kept = null; if (!was || !byRow(was, now)) return;
        // The rows that come while the plan opens, before the pointer has been over it: the whole storey is fitted into what they left.
        if (unseen && !tool && now.h !== was.h && fitted && fitted === stands()) fit(); else shift(was, now);
      }
      /** Whether no pointer has been over the plan yet, so that nothing is pulled away from under one. */ let unseen = true;
      for (const ev of ['pointermove', 'pointerdown', 'wheel']) el.addEventListener(ev, () => { unseen = false; }, { capture: true, passive: true, once: true });
      place = placeNow();
      const rows = typeof ResizeObserver === 'function' ? new ResizeObserver(settle) : null; if (rows) { rows.observe(el); gone.push(() => rows.disconnect()); }
      /**
       * The part of the storey the view was left with in another mode, and the height the plan had then. The rows about the plan come back one
       * by one and on a slow machine in several turns, some of them larger than a row, so the part is reckoned anew from what was kept at each
       * new height, never from the height before (P-1898), until a pointer is over the plan or something else moves the view.
       * @type {{center: number[], resolution: number, height: number, page: string, stands: string}|null}
       */
      let kept = null;
      function stand() {
        const size = map.getSize(); if (!kept || !size || !size[1]) return;
        const down = (kept.height - size[1]) / 2 * kept.resolution; const turn = view.getRotation() || 0; const whole = !!kept.stands && fitted === stands(); const still = String(view.getCenter()) === unmoved;
        view.setCenter([kept.center[0] - down * Math.sin(turn), kept.center[1] + down * Math.cos(turn)]);
        kept.stands = stands(); if (whole) fitted = kept.stands; if (still) unmoved = String(view.getCenter());
      }
      const letGo = () => { kept = null; }; for (const ev of ['pointermove', 'pointerdown', 'wheel']) el.addEventListener(ev, letGo, { capture: true, passive: true });
      /**
       * Takes the place an earlier plan of the storey had on the screen, when only rows differ, or the part of the storey a view was left with.
       * @param {any} was that one's `placeNow` @param {{center: number[], resolution: number, height: number}|null} [left]
       * @param {boolean} [whole] whether the whole storey was in view there: then it stays so when the width changes
       * @param {Map<string, any>|null} [others] the parts in the window's other sizes, as `left` gave them
       */
      function standAs(was, left, whole = false, others = null) {
        unseen = false; const now = placeNow();
        if (left) { view.setResolution(left.resolution); view.setCenter(left.center); kept = Object.assign({ page: innerWidth + ' ' + innerHeight, stands: stands() }, left); stand(); } else if (was && now && byRow(was, now)) shift(was, now);
        if (whole) { fitted = stands(); if (kept) kept.stands = fitted; }
        place = now; parts.clear(); if (others) for (const [page, part] of others) parts.set(page, part); ours = stands();
      }
      /**
       * The part in view for the storey's next drawing, once the rows that have come or gone since the last one are seen to: the middle belongs
       * to the height it is given with. As long as the part is the one the view was left with (`own`), it is that one, with the height it had then (P-2094).
       * @returns {{center: number[], resolution: number, height: number, own: boolean, at: any, parts: Map<string, any>}} parts: those of the window's other sizes
       */
      function left() {
        settle(); const own = !!kept && kept.stands === stands(); const size = map.getSize(); const from = /** @type {any} */ (own ? kept : { center: view.getCenter(), height: size && size[1] ? size[1] : place ? place.h : 0 });
        return { center: from.center, resolution: view.getResolution(), height: from.height, own, at: placeNow(), parts: new Map(parts) };
      }
      /**
       * The window, a panel or the line between two views gives the storey another width: the whole of it stays in view as long as nobody
       * has moved it (P-1161), but not under a pointer that draws, whose next click is meant for a place on the screen. A storey of nothing but the
       * lines a tool shows is fitted to them at another height too: the tool's own rows come after them (P-2521).
       */
      let [width, height] = map.getSize() || [0, 0]; let held = false;
      map.on('change:size', () => {
        const size = map.getSize(); if (held || !size || !size[0] || !size[1] || (size[0] === width && !(byLines && size[1] !== height))) return;
        [width, height] = size; fitAgain();
      });
      map.on('click', (e) => {
        if (sight.took() || (options.menuTook && options.menuTook())) return; // a finger held still aimed (viz/sight), or opened the menu (ui/bearbeta/view-menu)
        if (pressed) { pressed = false; return; }
        if (rowsNow()) map.renderSync();
        if (tool) { tool.click(e.pixel[0], e.pixel[1], e.originalEvent); return; }
        const several = !!(options.many && options.many()); // Markera flera (F879 a): a finger has neither Ctrl nor Shift
        const grabbed = several ? null : handleAt(e.pixel[0], e.pixel[1], olMod.byTouch(e));
        if (grabbed && options.onHandle) { options.onHandle(grabbed.id, grabbed.end); return; }
        let hits = hitsAt(e.pixel[0], e.pixel[1], undefined, true);
        // Inside a whole its own parts come first.
        const own = within ? within.ids : null; if (own) hits = hits.filter((x) => own.has(x)).concat(hits.filter((x) => !own.has(x)));
        let id = hits.length ? hits[0] : null;
        // Ctrl or Shift adds what is clicked to the marked or takes it away, as in 3D and in Struktur (G351).
        const oe = e.originalEvent || {};
        if (oe.ctrlKey || oe.metaKey || oe.shiftKey || several) {
          cycle = null; if (id === null) return;
          select(chosen.has(id) ? [...chosen].filter((x) => x !== id) : [...chosen, id]);
          if (options.onSelect) options.onSelect(id, { whole: false, part: false, toggle: true });
          return;
        }
        // A part chosen and clicked again: its whole is chosen (an IfcElementAssembly, a roof), as in Bonsai and Revit; a click on
        // the part once more chooses the part alone again.
        const over = id !== null ? wholeOf(id) : null; const whole = within && over === within.id ? null : over;
        const again = whole !== null && chosen.size === 1 && chosen.has(id);
        if (again) id = whole;
        // Tab chooses the next of the elements under the click (#7), as in Revit: a room under the slab and the beams above it.
        cycle = !again && hits.length > 1 ? { hits, i: 0 } : null;
        select(id !== null ? [id] : []);
        if (options.onSelect) options.onSelect(id, Object.assign({ whole: again, part: !again && whole !== null }, cycle ? { of: { i: 1, n: hits.length } } : {}, id === null ? { at: [e.pixel[0], e.pixel[1]] } : {}));
      });
      map.on('pointermove', (e) => { if (tool && tool.move && !e.dragging) tool.move(e.pixel[0], e.pixel[1], e.originalEvent); });
      // A handle dragged with the mouse (G7): pressed with no tool in use, it is grabbed as a click grabs it; dragged, the tool follows the pointer with its
      // snapping and the temporary dimension; let go, the end goes where the pointer is. The map does not pan meanwhile (the listeners
      // answer false, so its interactions never see the press). A press let go where it was leaves the end grabbed, as a click does.
      // A tool that takes presses itself (Redigera form's corners, F604 a): the press is the tool's when it says so, and the drag and
      // the release go to it as a handle's do; elsewhere the map pans.
      // A second finger put down while one drags: the person zooms or moves the plan, so what was dragged is where it was (F878 a).
      /** @type {{moved: boolean, tool?: boolean, pointer?: number}|null} */ let drag = null;
      const sight = sights.attach(el, { surface: () => el, tool: () => (tool && !drag && tool.click && (!tool.aims || tool.aims()) ? tool : null) }); gone.push(sight.off);
      // Heard on the whole page: the second finger may come down beside the plan, on the tools or a panel.
      const giveUp = () => { const own = drag && drag.tool; drag = null; pressed = false; if (own) { if (tool && tool.drop) tool.drop(); } else if (options.onDrop) options.onDrop(); };
      const onOther = (/** @type {PointerEvent} */ ev) => { if (drag && ev.pointerType === 'touch' && ev.pointerId !== drag.pointer) giveUp(); };
      el.ownerDocument.addEventListener('pointerdown', onOther, true); gone.push(() => el.ownerDocument.removeEventListener('pointerdown', onOther, true));
      map.on('pointerdown', (e) => {
        if (e.originalEvent && e.originalEvent.button === 2) return true; // the menu's
        const pointer = e.originalEvent ? e.originalEvent.pointerId : undefined;
        if (tool && tool.press) {
          if (!tool.press(e.pixel[0], e.pixel[1], e.originalEvent)) return true;
          drag = { moved: false, tool: true, pointer };
          el.focus({ preventScroll: true });
          return false;
        }
        const grabbed = options.onHandle && !tool && !(options.many && options.many()) ? handleAt(e.pixel[0], e.pixel[1], olMod.byTouch(e)) : null;
        if (!grabbed) return true;
        options.onHandle(grabbed.id, grabbed.end);
        drag = { moved: false, pointer };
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
        const own = drag.tool;
        drag = null;
        pressed = !moved;
        if (own) { if (tool && tool.release) tool.release(e.pixel[0], e.pixel[1], e.originalEvent, moved); }
        else if (moved && tool) tool.click(e.pixel[0], e.pixel[1], e.originalEvent);
        return false;
      });
      // A double click on the one element chosen edits its shape (F604 a) where the holder takes it; the map does not zoom then.
      map.on('dblclick', (e) => {
        // A double click while a tool works gives the tool its point twice, which ends a line of walls; it does not zoom.
        if (tool) return false;
        if (!options.onEdit || chosen.size !== 1) return true;
        const id = [...chosen][0];
        // A whole chosen through its part is met through the parts, which have its shape.
        const hits = hitsAt(e.pixel[0], e.pixel[1]); const hit = hits.includes(id) ? id : hits.find((x) => liesIn(x, id));
        if (hit === undefined) return true;
        return options.onEdit(id, hit) ? false : true;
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
        else if (ev.key === 'Enter' && chosen.size === 1 && options.onEdit && options.onEdit([...chosen][0])) ev.preventDefault();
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
       * PICK pixels, #8), a door by the floor its leaf sweeps too, where no wall stands (P-1676); then the elements whose edge or axis is
       * within PICK pixels, the nearest first; last the rooms (IfcSpace)
       * that hold the point or whose edge is near, so that a room is reached under the slab and the beams above it.
       * The linked models' elements count only when asked for (`others`): a click chooses them, a tool takes only the model's own.
       * @param {number} x @param {number} y @param {(type: string) => boolean} [accept] @param {boolean} [others]
       * @param {boolean} [over] what lies above the cut, a roof or a loft drawn dashed, is under a point inside it too, not only at its edge @returns {number[]}
       */
      function hitsAt(x, y, accept, others, over) {
        const q = map.getCoordinateFromPixel([x, y]);
        const res = view.getResolution() || 1;
        /** @type {Map<number, {d: number, space: boolean}>} */ const by = new Map(); let inMass = false;
        /** Each element's smallest outline near the point, its size in plan; an element drawn by its axis alone counts as none. */
        const area = new Map();
        // Only the features whose extent comes within PICK pixels of the point are measured, so that a pointer moved over a large
        // model stays light.
        const near = [q[0] - PICK * res, q[1] - PICK * res, q[0] + PICK * res, q[1] + PICK * res];
        const areas = others ? [outlines, ...linkedShown()] : [outlines];
        for (const src of areas) for (const ft of src.getFeaturesInExtent(near)) { const g = ft.getGeometry(); if (g.getType() !== 'Polygon') continue; const id = ft.get('dmId'); const a = Math.abs(g.getArea()); if (!area.has(id) || a < area.get(id)) area.set(id, a); }
        for (const src of [axes, ...areas, annotated]) {
          for (const ft of src.getFeaturesInExtent(near)) {
            const id = ft.get('dmId');
            if (id === undefined || (accept && !accept(String(ft.get('dmType') || '')))) continue;
            const g = ft.getGeometry();
            const c = g.getClosestPoint(q);
            const d = g.getType() === 'Polygon' && (over || !ft.get('dmOver')) && g.intersectsCoordinate(q) ? 0 : Math.hypot(c[0] - q[0], c[1] - q[1]) / res;
            // An existing building is under a point inside its footprint too, after all that the storey itself holds there.
            const round = d > PICK && ft.get('dmPlot') === 'building' && new ol.geom.Polygon([g.getCoordinates()]).intersectsCoordinate(q);
            if (d > PICK && !round) continue;
            const was = by.get(id);
            by.set(id, { d: was ? Math.min(was.d, d) : d, space: ft.get('dmKind') === 'space', round });
            if (d === 0 && MASS.test(ft.get('dmType') || '')) inMass = true;
          }
        }
        if (!inMass) for (const ft of symbols.getFeaturesInExtent([q[0], q[1], q[0], q[1]])) {
          const id = ft.get('dmId'); const type = String(ft.get('dmType') || ''); const was = by.get(id);
          if (id === undefined || !marks.isDoor(type) || (accept && !accept(type)) || (was && was.d <= ON)) continue;
          const swept = marks.swingsOf(ft.getGeometry().getCoordinates()).find((x) => new ol.geom.Polygon([x.ring]).intersectsCoordinate(q));
          if (swept) { by.set(id, { d: 0, space: false }); area.set(id, swept.area); }
        }
        const rank = (h) => (h.round ? 3 : h.space ? 2 : h.d <= ON ? 0 : 1);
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
        const lines = linesNear(q, !kinds || kinds.ext !== false ? reach + planSnap.EXT_MAX : reach);
        const best = planSnap.near(lines, q, reach, f, kinds, pick);
        return best ? Object.assign({ at: toWorld(frame, best.at, p[2] !== undefined ? p[2] - frame.origin[2] : 0), kind: best.kind }, best.from ? { from: best.from } : {}, best.count ? { count: best.count } : {}, best.base ? { base: toWorld(frame, best.base, p[2] !== undefined ? p[2] - frame.origin[2] : 0) } : {}) : null;
      }
      /** The line drawn nearest a point of the storey's plane, as its two points there (P-541); null when none is within reach. @param {number[]} q @param {number} reach */
      const lineNear = (q, reach) => planSnap.lineNear(linesNear(q, reach), q, reach);
      /** The segments drawn within `wide` metres of a point, for the snapping. @param {number[]} q @param {number} wide */
      function linesNear(q, wide) {
        const box = [q[0] - wide, q[1] - wide, q[0] + wide, q[1] + wide];
        /** The lines near the point: every segment of an axis or an outline's ring. */
        const lines = [];
        const sources = [[axes, 'axis'], [outlines, 'outline'], [draft, 'draft'], ...(gridLayer.getVisible() ? [[grids, 'grid']] : []), [underlay, 'underlay'], [below, 'underlay']];
        for (const ft of helpLines.getFeatures()) lines.push(planSnap.guidePiece(ft.getGeometry().getCoordinates()));
        // A drawing's lines snap as the plan's do (K5), while the drawing shows.
        for (const layer of drawings.values()) if (layer.getVisible()) sources.push([layer.getSource(), 'underlay']);
        // The linked models' edges too (P-11), while they show.
        for (const src of linkedShown()) sources.push([src, 'underlay']);
        for (const [src, origin] of sources) {
          for (const ft of src.getFeaturesInExtent(box)) {
            const g = ft.getGeometry();
            // A map layer's point (a fixed point, a tree) is an end, with no line about it.
            if (ft.get('dmUnder') === 'point') { const p = g.getCoordinates(); lines.push([p, p, origin, { first: true }]); continue; }
            if (g.getType() === 'Point' || ft.get('dmRaster') || ft.get('dmDraft') === 'symbol') continue;  // a drafted room's point, a raster's frame: no line to snap to
            const parts = g.getType() === 'Polygon' || g.getType() === 'MultiLineString' ? g.getCoordinates() : [g.getCoordinates()];
            const what = origin !== 'outline' ? origin : ft.get('dmKind') === 'space' ? 'space' : planTrack.sourceOf(ft.get('dmType'));
            const from = lines.length;
            for (const pts of parts) lines.push(...planSnap.pieces(pts, what, ft.get('dmCircle') || null));
            // What lies under the floor gives way to what the plan's cut shows (G375).
            if (ft.get('dmLow')) for (let i = from; i < lines.length; i++) lines[i][4] = true;
            // The middle of a column, the model's or one drafted (P-540).
            const middle = ft.get('dmCentre') || (origin === 'outline' && planTrack.centred(ft.get('dmType')) ? planTrack.centreOf(parts) : null);
            if (middle) lines.push(planTrack.centrePiece(middle, 'column'));
          }
        }
        return lines;
      }
      /** The guide lines on the storey (P-541), each a stretch in its plane, dashed; never picked, fitted to or in a drawing. @param {number[][][]} list */
      /** The model's alignments in the storey's plane, the one chosen in the accent. A room's boundaries and an analysis model's parts come here too. @param {Array<{pts: number[][], chosen: boolean}>} list */
      function setRoutes(list) { routes.clear(); routes.addFeatures(list.map((r) => { const ft = new ol.Feature(new ol.geom.LineString(r.pts)); ft.set('dmChosen', r.chosen); return ft; })); }
      /** The view on a line of the storey's plane: other lines are drawn in the accent too, such as a support's cross (G423). @param {number[][]} pts */
      function fitRoute(pts) {
        const ext = ol.extent.boundingExtent(pts);
        if (pts.length && !ol.extent.isEmpty(ol.extent.buffer(ext, 0.5))) view.fit(ol.extent.buffer(ext, 1), { size: map.getSize(), padding: [16, 16, 16, 16] });
      }
      function setHelpLines(list) { helpLines.clear(); helpLines.addFeatures((list || []).map((pts) => new ol.Feature(new ol.geom.LineString(pts)))); }
      /**
       * The steps of the change set not yet previewed (phase 2 b and e, draftOf), in the storey's plane: a wall's axis and, when it
       * has a width, the band of that width along it, joined at its corners to the next wall's as the change set will join them
       * (viz/plan-snap `bands`, G6); a slab's outline; a beam's, a stud's or a column's footprint; a room's point with its number or
       * name. Their lines snap as the model's do, and a click on a wall's axis or band finds it by its step's ref (draftAt). The
       * site's steps (K5) come as `site` items: an outline (an existing building, a closed property line, a cut) or an open `line`
       * (a setback), drawn and snapped to as the others, never walls.
       * @param {Array<{pts?: number[][], width?: number, outline?: number[][], line?: number[][], site?: boolean, grid?: boolean, circle?: number[], part?: number[][], bow?: any, ends?: number[][], still?: boolean, low?: number, high?: number, point?: number[], label?: string, ref?: string|null}>} items still: a wall of the file, not drawn but met
       */
      function setDraft(items) {
        draft.clear();
        const add = (geometry, item, kind, wall) => { const ft = new ol.Feature(geometry); ft.set('dmRef', item.ref && !String(item.ref).includes('/') ? item.ref : null); ft.set('dmDraft', kind); if (wall) ft.set('dmAxis', wall); if (item.site) ft.set('dmSite', true); draft.addFeature(ft); return ft; };
        const ring = (pts) => [pts.concat([pts[0]])];
        const walls = (items || []).filter((item) => (Array.isArray(item.pts) || item.bow) && !item.site);
        // The bands with their corners joined as the walls' join will make them (G6).
        const rings = planSnap.bands(walls.map((item) => ({ pts: item.pts || item.ends || [], width: Number(item.width) || 0, bow: item.bow, still: item.still, low: item.low, high: item.high })));
        for (const item of items || []) {
          if (item.still) continue;
          // A grid of the change set (create_grid on this storey): its axes, dashed as the rest of the draft.
          if (item.grid) { if (Array.isArray(item.line) && item.line.length >= 2) { const ft = add(new ol.geom.LineString(item.line), item, 'grid', null); if (item.circle) ft.set('dmCircle', item.circle); } continue; }
          if (item.site) {
            if (Array.isArray(item.outline) && item.outline.length >= 3) add(new ol.geom.Polygon(ring(item.outline)), item, 'site', null);
            else if (Array.isArray(item.line) && item.line.length >= 2) add(new ol.geom.LineString(item.line), item, 'site', null);
            continue;
          }
          // An opening and what stands in it (viz/plan-marks openingOf), over the wall it is cut in.
          if (item.hole) {
            const at = item.hole; const ft = add(new ol.geom.Polygon(ring(at)), item, 'opening', null); if (!item.cut) ft.set('dmUncut', true);
            if (item.lines.length) { const s = add(new ol.geom.MultiLineString(item.lines), item, 'symbol', null); if (item.unsure || !item.cut) s.set('dmUnsure', true); }
            continue;
          }
          if (Array.isArray(item.outline) && item.outline.length >= 3) { const ft = add(new ol.geom.Polygon(ring(item.outline)), item, 'slab', null); if (item.over) ft.set('dmOver', true); continue; }
          if (Array.isArray(item.part) && item.part.length >= 3) { const ft = add(new ol.geom.Polygon(item.bow ? [rings[walls.indexOf(item)] || item.part] : ring(item.part)), item, 'part', null); if (item.centre) ft.set('dmCentre', item.centre); if (item.symbol) { ft.set('dmSymbol', item.symbol); ft.set('dmMark', item.mark); } continue; }
          if (Array.isArray(item.point)) { add(new ol.geom.Point(item.point), item, 'space', null).set('dmLabel', item.label || ''); continue; }
          const [a, b] = item.pts || [];
          if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue;
          const line = add(new ol.geom.LineString([a, b]), item, 'wall', [a, b]);
          const band = rings[walls.indexOf(item)]; if (band) line.set('dmBand', true);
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
          if (item.at) { const mark = new ol.Feature(new ol.geom.Point(toPlan(frame, item.at))); mark.set('dmUnder', item.kind); mark.set('dmLabel', item.label || ''); underlay.addFeature(mark); continue; }
          const line = item.kind === 'boundary' || !!item.line;
          const rings = (item.rings || []).filter((r) => Array.isArray(r) && r.length >= (line ? 2 : 3)).map((r) => r.map((p) => toPlan(frame, p)));
          if (!rings.length) continue;
          const geometry = line ? new ol.geom.MultiLineString(rings) : new ol.geom.Polygon(rings);
          const ft = new ol.Feature(geometry); ft.set('dmUnder', item.kind); ft.set('dmLabel', item.label || '');
          underlay.addFeature(ft);
        }
      }
      /**
       * A raster on its corners in the plan: the picture drawn by the affine map of its top left, top right and bottom left corners.
       * They come as a line, never as an area: OpenLayers turns an area's ring clockwise before it hands it on, and the picture was
       * then mirrored over its diagonal (G534).
       */
      const rasterStyle = (image) => new ol.style.Style({
        renderer: (coords, state) => {
          const ring = /** @type {any} */ (coords); const ctx = state.context;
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
       * The colours of the theme chosen now, in the plan as it stands (P-3091): nothing is made anew, so the view, the tool and what has been
       * pointed at stay. The styles keep who they are, since layers and features hold them, and take the new ones' strokes, fills and marks.
       */
      function recolour() {
        Object.assign(tk, theme.tokens()); toned++;
        const take = (/** @type {any} */ old, /** @type {any} */ now) => {
          if (Array.isArray(old)) old.forEach((x, i) => take(x, now[i])); else if (typeof old.setStroke === 'function') { old.setStroke(now.getStroke()); old.setFill(now.getFill()); old.setImage(now.getImage()); old.setText(now.getText()); } else for (const k of Object.keys(old)) take(old[k], now[k]);
        };
        take([styles, drawing, under, faintStyle, linkedStyle, paperStyle], [stylesOf(), drawingOf(), underOf(), faintOf(), linkedOf(), paperOf()]);
        map.getLayers().forEach((/** @type {any} */ x) => x.changed());
      }
      /**
       * Lays a drawing under the storey (K5, data/underlays), or puts a new one in place of the one with the same key: `lines` (a
       * DXF's polylines) or a raster `image` on its `corners` (lower left, lower right, upper right, upper left), in the storey's
       * plane in metres, with its opacity (0–1) and whether it shows. The lines snap as the plan's do; the raster is never snapped
       * to. @param {string} key @param {{lines?: number[][][], texts?: Array<{text: string, at: number[], size: number, turn: number, share: number}>, image?: any, corners?: number[][], opacity?: number, visible?: boolean}} d
       */
      function setDrawing(key, d) {
        dropDrawing(key);
        const source = new ol.source.Vector();
        if (d.image && Array.isArray(d.corners) && d.corners.length === 4) {
          const ft = new ol.Feature(new ol.geom.LineString(d.corners.concat([d.corners[0]])));
          ft.set('dmRaster', true);
          ft.setStyle(rasterStyle(d.image));
          source.addFeature(ft);
        }
        if (Array.isArray(d.lines)) source.addFeatures(d.lines.filter((l) => Array.isArray(l) && l.length >= 2).map((l) => new ol.Feature(new ol.geom.LineString(l))));
        // A DXF's texts, as high as they stand in the drawing; too small to read they are left out. Never snapped to.
        if (Array.isArray(d.texts)) source.addFeatures(d.texts.map((x) => {
          const ft = new ol.Feature(new ol.geom.Point(x.at)); ft.set('dmText', x.text); let last = ''; let style = /** @type {any} */ (null);
          ft.setStyle((/** @type {any} */ _ft, /** @type {number} */ res) => {
            const px = Math.round(x.size / res); if (px < 4 || px > 400) return undefined;
            if (px + ' ' + toned !== last) { last = px + ' ' + toned; style = new ol.style.Style({ text: new ol.style.Text({ text: x.text, font: `${px}px ${tk.font}`, rotation: -x.turn * Math.PI / 180, rotateWithView: true, textAlign: x.share === 0.5 ? 'center' : x.share ? 'right' : 'left', textBaseline: 'alphabetic', fill: new ol.style.Fill({ color: tk.underlayLine }), overflow: true }) }); }
            return style;
          });
          return ft;
        }));
        // Under the plan at the place (−1): a raster would hide its areas otherwise.
        const layer = new ol.layer.Vector({ source, style: styles.drawing, zIndex: -2, opacity: d.opacity === undefined ? 1 : d.opacity, visible: d.visible !== false });
        layer.set('dmDrawing', key);
        drawings.set(key, layer);
        map.addLayer(layer); names.changed(); draft.changed();
        // The drawings come after the first fit: an empty storey nobody has moved is fitted to them.
        if (!tool && layer.getVisible() && ((bare && untouched()) || (byDrawing && fitted === stands()))) fit();
      }
      /** Changes a drawing's opacity or whether it shows, without drawing it anew. @param {string} key @param {{opacity?: number, visible?: boolean}} d */
      function drawingStyle(key, d) {
        const layer = drawings.get(key);
        if (!layer) return;
        if (d.opacity !== undefined) layer.setOpacity(d.opacity);
        if (d.visible !== undefined) layer.setVisible(!!d.visible);
        names.changed(); draft.changed();
      }
      /** Takes a drawing away. @param {string} key */
      function dropDrawing(key) {
        const layer = drawings.get(key);
        if (!layer) return;
        map.removeLayer(layer);
        drawings.delete(key); names.changed(); draft.changed();
      }
      /** The linked models' sources that show. */
      function linkedShown() { return [...linked.values()].filter((l) => l.getVisible()).map((l) => l.getSource()); }
      /**
       * Draws a linked model under the storey's own elements (P-11): what data/plan-cut found of it, in the storey's plane, by its slot
       * in the federation; empty takes it away. The features come in turns, so that the page never stands still over a large model.
       * @param {number} slot @param {Array<{id: number, areas: number[][][][], lines: number[][][]}>} items by federated id
       * @param {() => boolean} [stop] true when the view has moved on @returns {Promise<void>}
       */
      async function setLinked(slot, items, stop) {
        const source = new ol.source.Vector();
        const one = (geometry, id) => { const ft = new ol.Feature({ geometry }); ft.set('dmId', id); ft.set('dmKind', 'linked'); return ft; };
        let from = performance.now(); let batch = [];
        for (const x of items || []) {
          for (const rings of x.areas) batch.push(one(new ol.geom.Polygon(rings), x.id));
          if (x.lines.length) batch.push(one(new ol.geom.MultiLineString(x.lines), x.id));
          if (batch.length < 200) continue;
          source.addFeatures(batch); batch = [];
          if (performance.now() - from > 10) { await new Promise((resolve) => setTimeout(resolve, 0)); if (stop && stop()) return; from = performance.now(); }
        }
        source.addFeatures(batch);
        const was = linked.get(slot);
        if (was) { map.removeLayer(was); linked.delete(slot); }
        if (!source.getFeatures().length) return;
        const layer = new ol.layer.Vector({ source, zIndex: 0, style: (ft) => (chosen.has(ft.get('dmId')) ? styles.chosen : linkedStyle) });
        layer.set('dmLinked', slot);
        linked.set(slot, layer);
        map.addLayer(layer);
      }
      /** Shows or hides a linked model drawn. @param {number} slot @param {boolean} on @returns {boolean} whether it is drawn */
      function showLinked(slot, on) { const layer = linked.get(slot); if (layer) layer.setVisible(!!on); return !!layer; }
      /** The linked models' elements that show, by federated id. @returns {Set<number>} */
      const linkedDrawn = () => new Set(linkedShown().flatMap((src) => src.getFeatures().map((ft) => ft.get('dmId'))));
      /** The drawings under the storey (tests): each one's key, lines, whether it is a raster, its extent, opacity and whether it shows. */
      const drawingsShown = () => Array.from(drawings.entries()).map(([key, layer]) => {
        const fts = layer.getSource().getFeatures();
        const raster = fts.find((ft) => ft.get('dmRaster'));
        return { key, lines: fts.filter((ft) => !ft.get('dmRaster') && !ft.get('dmText')).length, texts: fts.filter((ft) => ft.get('dmText')).map((ft) => ft.get('dmText')), raster: !!raster, extent: layer.getSource().getExtent().slice(), corners: raster ? raster.getGeometry().getCoordinates().slice(0, 4) : null, opacity: layer.getOpacity(), visible: layer.getVisible() };
      });
      /** What to do when the view goes (its holder's own clean-up). @param {() => void} fn */
      const onDestroy = (fn) => { gone.push(fn); };
      /** How many of the plan's areas and lines are drawn under the storey, by kind. @returns {Record<string, number>} */
      function underlaid() {
        const out = {};
        for (const ft of underlay.getFeatures()) out[ft.get('dmUnder')] = (out[ft.get('dmUnder')] || 0) + 1;
        return out;
      }
      /** The drafted wall under a point of the map, as its step's ref and axis in the storey's plane, or null; with `holes` the opening, door or window drafted there first (P-2014). @param {number} x @param {number} y @param {boolean} [holes] */
      function draftAt(x, y, holes) {
        let out = null;
        if (holes) map.forEachFeatureAtPixel([x, y], (ft) => { if (!/^(opening|symbol)$/.test(ft.get('dmDraft')) || !ft.get('dmRef') || ft.get('dmUncut')) return false; out = { ref: ft.get('dmRef'), pts: null }; return true; }, { hitTolerance: PICK, layerFilter: (l) => l.getSource() === draft });
        if (out) return out;
        map.forEachFeatureAtPixel([x, y], (ft) => { if (!ft.get('dmAxis') || !ft.get('dmRef')) return false; out = { ref: ft.get('dmRef'), pts: ft.get('dmAxis') }; return true; }, { hitTolerance: PICK, layerFilter: (l) => l.getSource() === draft });
        return out;
      }
      /** Whether any step not approved is drawn under a point of the map, for what a tool says of a click that took nothing. */
      const draftOn = (x, y) => !!map.forEachFeatureAtPixel([x, y], (ft) => !!ft.get('dmDraft'), { hitTolerance: PICK, layerFilter: (l) => l.getSource() === draft });
      /**
       * The grid line nearest a point in the model's own coordinates (phase 2 h): its tag and the distance at right angles to it, in
       * metres, or null when the storey has no grid. @param {number[]} p @returns {{tag: string, distance: number}|null}
       */
      function gridNear(p) {
        const q = toPlan(frame, p);
        let best = null;
        for (const ft of gridLayer.getVisible() ? grids.getFeatures() : []) {
          const pts = ft.getGeometry().getCoordinates();
          const a = pts[0]; const b = pts[pts.length - 1];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const circle = ft.get('dmCircle');
          if (!l && !circle) continue;
          // A circular axis: the distance to its circle; a straight one: across its line.
          const d = circle ? Math.abs(Math.hypot(q[0] - circle[0], q[1] - circle[1]) - circle[2]) : Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / l;
          if (!best || d < best.distance) best = { tag: ft.get('dmGrid'), distance: d };
        }
        return best;
      }
      /**
       * The grid whose line runs within PICK pixels of a point of the map (Rutnät's editing, PLAN 27 d): its id, GlobalId, name, plane
       * in the storey's (at, angle) and axes, with the tag of the line nearest; null when no grid line is near.
       * @param {number} x @param {number} y @returns {any}
       */
      function gridAt(x, y) {
        const q = map.getCoordinateFromPixel([x, y]); const res = view.getResolution() || 1;
        let best = null; let dist = PICK;
        for (const ft of gridLayer.getVisible() ? grids.getFeatures() : []) {
          const c = ft.getGeometry().getClosestPoint(q); const d = Math.hypot(c[0] - q[0], c[1] - q[1]) / res;
          if (d <= dist) { dist = d; best = ft; }
        }
        return best && gridInfo.has(best.get('dmGridId')) ? Object.assign({ tag: best.get('dmGrid') }, gridInfo.get(best.get('dmGridId'))) : null;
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
       * Whether an element's axis is of a wall whose body the core's tools cannot change in place (data/ifc-step `fixed`: a profile of
       * its own corners, as another program draws a wall): it gets no handles, and its ends, length and side are not offered.
       * @param {number} id
       */
      const fixedOf = (id) => fixed.has(id);
      /** The middle of the box round some elements as they are drawn, in the model's own coordinates [x, y, z]; null when none is. @param {any[]} ids @returns {number[]|null} */
      function middleOf(ids) {
        const wanted = new Set(ids.map(String)); const ext = ol.extent.createEmpty();
        for (const src of [outlines, axes]) for (const ft of src.getFeatures()) if (wanted.has(String(ft.get('dmId')))) ol.extent.extend(ext, ft.getGeometry().getExtent());
        return ol.extent.isEmpty(ext) ? null : toWorld(frame, ol.extent.getCenter(ext), 0);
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
      /** Whether some of the storey's own draft lies on the part of the plan that is on the screen. */
      const draftSeen = () => { const size = map.getSize(); if (!size) return false; const ext = view.calculateExtent(size); return draft.getFeatures().some((ft) => ft.get('dmDraft') !== 'site' && ft.getGeometry().intersectsExtent(ext)); };
      /** How many of the site's steps the draft shows (K5). */
      const draftedSite = () => draft.getFeatures().filter((ft) => ft.get('dmDraft') === 'site').length;
      /** What the draft shows, by kind (wall, band, slab, part, space, site), and the rooms' labels. @returns {{counts: Record<string, number>, labels: string[]}} */
      const draftedKinds = () => {
        const counts = {}; const labels = [];
        for (const ft of draft.getFeatures()) { const k = ft.get('dmDraft'); counts[k] = (counts[k] || 0) + 1; if (k === 'space') labels.push(ft.get('dmLabel')); }
        return { counts, labels };
      };
      /**
       * The tools' sketch, in the model's own coordinates, drawn in plan: its lines, its points, the extension snapped along, and
       * Redigera form's middles of the sides and the corner chosen (F604 a).
       * Mät's dimensions are its labels (`total` for the chain's sum).
       * @param {{lines?: number[][][], handles?: number[][], guides?: number[][][], mids?: number[][], chosen?: number[][], labels?: Array<{at: number[], text: string, total?: boolean, aside?: boolean}>}|null} sk `aside` a label at the pointer, whose own names stand to its right
       */
      function setSketch(sk) {
        begun = !!sk && (sk.handles || []).length > 0;
        const labelled = dims.getFeatures().length > 0; sketch.clear(); dims.clear();
        for (const line of (sk && sk.lines) || []) if (Array.isArray(line) && line.length >= 2) sketch.addFeature(new ol.Feature(new ol.geom.LineString(line.map((p) => toPlan(frame, p)))));
        // Lines without a point at the pointer are there already (a road's): an empty storey is fitted to them once, and at Visa allt.
        if (sk && !(sk.handles || []).length) { standing = ol.extent.createEmpty(); for (const ft of sketch.getFeatures()) ol.extent.extend(standing, ft.getGeometry().getExtent()); if (bare && !ol.extent.isEmpty(standing) && untouched()) fit(); }
        for (const p of (sk && sk.handles) || []) sketch.addFeature(new ol.Feature(new ol.geom.Point(toPlan(frame, p))));
        // The extension snapped along (G3), dashed.
        for (const line of (sk && sk.guides) || []) if (Array.isArray(line) && line.length >= 2) { const ft = new ol.Feature(new ol.geom.LineString(line.map((p) => toPlan(frame, p)))); ft.setStyle(styles.guide); sketch.addFeature(ft); }
        for (const [list, style] of [[sk && sk.mids, styles.mid], [sk && sk.chosen, styles.handle]]) {
          for (const p of list || []) { const ft = new ol.Feature(new ol.geom.Point(toPlan(frame, p))); ft.setStyle(style); sketch.addFeature(ft); }
        }
        // Mät's dimensions: a stretch's length at its middle, the chain's sum at its end, as a CAD program writes them in the drawing.
        for (const l of (sk && sk.labels) || []) {
          if (!l || !Array.isArray(l.at) || !l.text) continue;
          const ft = new ol.Feature(new ol.geom.Point(toPlan(frame, l.at)));
          ft.setStyle(labelStyle(String(l.text), !!l.total, l.aside ? (roomLeft(toPlan(frame, l.at), String(l.text)) ? 'left' : 'under') : ''));
          ft.set('dmLabel', String(l.text)); if (l.aside || l.total) ft.set('dmAside', true);
          dims.addFeature(ft);
        }
        if (labelled || dims.getFeatures().length) names.changed();
      }
      /** Whether a label left of the pointer is whole in the view, by a generous width a letter. @param {number[]} at @param {string} text */
      function roomLeft(at, text) { const px = map.getPixelFromCoordinate(at); return !px || px[0] > 22 + text.length * 7.5; }
      /**
       * A dimension's text in a box, the sum's edged in the accent. @param {string} text @param {boolean} total
       * @param {''|'left'|'under'} [aside] a label at the pointer: left of it, or under it to the right where the view ends at the left
       * @param {boolean} [marked] its element is chosen
       */
      function labelStyle(text, total, aside, marked = false) {
        return new ol.style.Style({ text: new ol.style.Text({ text, font: `600 12px ${tk.font}`, offsetY: total ? 14 : aside === 'under' ? 30 : 0, offsetX: total ? -10 : aside ? (aside === 'under' ? 14 : -14) : 0, textAlign: total || aside === 'left' ? 'right' : aside ? 'left' : undefined, fill: new ol.style.Fill({ color: total || marked ? tk.accent : tk.text }),
          backgroundFill: new ol.style.Fill({ color: tk.background }), backgroundStroke: stroke(total || marked ? tk.accent : tk.border, 1), padding: [1, 4, 1, 4], overflow: true }) });
      }
      /** The dimensions the sketch shows now, as text (tests). */
      const sketchLabels = () => dims.getFeatures().map((ft) => ft.get('dmLabel')).filter(Boolean);
      /** The model's elements and the change set's drawn faintly (Redigera form, F604 a), so that the outline edited stands out. @param {boolean} on */
      function dim(on) {
        for (const src of [outlines, axes, draft, symbols, deviceMarks, names]) { const layer = layers.find((l) => l.getSource() === src); if (layer) layer.setOpacity(on ? 0.35 : 1); }
        el.toggleAttribute('data-plan-dimmed', !!on);
      }
      /** Inside a whole: these drawn as they are and the rest faintly; null all. @param {number|null} id @param {number[]|null} ids */
      function setWithin(id, ids, faint = null) {
        within = id !== null && ids ? { id, ids: new Set(ids), faint: faint ? new Set(faint) : null } : null; el.toggleAttribute('data-plan-alone', !!within && !!within.faint);
        if (within) el.setAttribute('data-plan-within', String(outlines.getFeatures().concat(axes.getFeatures()).filter((ft) => within && within.ids.has(ft.get('dmId'))).length)); else el.removeAttribute('data-plan-within');
        outlines.changed(); axes.changed(); symbols.changed(); deviceMarks.changed(); names.changed();
      }
      /** An element's IFC class as the plan read it, or ''. @param {number} id */
      function typeOf(id) {
        for (const src of [axes, outlines, annotated]) for (const ft of src.getFeatures()) if (ft.get('dmId') === id && ft.get('dmType')) return String(ft.get('dmType'));
        return '';
      }
      /** The tool that takes the clicks instead of the selection, or null. */
      function setTool(t) { const was = !!tool; tool = t || null; el.style.cursor = tool ? 'crosshair' : ''; if (was !== !!tool) { axes.changed(); draft.changed(); } }
      /**
       * Takes elements out of the plan (a design alternative not shown, P-329), with the parts of a whole: neither drawn, picked nor
       * snapped to until another set is given. @param {Iterable<number>} ids
       */
      let takenOut = /** @type {Array<[any, any[]]>} */ ([]);
      function setHidden(ids) {
        const gone = new Set(ids);
        for (const [src, list] of takenOut) src.addFeatures(list);
        takenOut = [outlines, axes, annotated, symbols, deviceMarks, names].map((src) => { const list = gone.size ? src.getFeatures().filter((ft) => gone.has(ft.get('dmId')) || gone.has(ft.get('dmWhole'))) : []; for (const ft of list) src.removeFeature(ft); return [src, list]; });
      }
      /**
       * The walls the change set has moved or shaped, the rooms along them and what else it has moved, as they now lie, before the core previews them (data/wall-follow `shaped`), in the
       * place of the file's; nothing puts the file's back. @param {{axes: any[], outlines: any[], voids?: any[], fills?: any[], grids?: any[]}|null} now
       */
      function setShaped(now) {
        const over = (/** @type {Map<any, any[]>} */ m, /** @type {any[]} */ list, /** @type {string} */ key) => new Map([...m, ...listed(list, key)]);
        const at = now ? { axes: over(lies.axes, now.axes, 'id'), outlines: over(lies.outlines, now.outlines, 'id'), voids: over(lies.voids, now.voids || [], 'wall') } : lies;
        for (const [ft, g, cut, mark, name] of stood) { if (name) { ft.set('dmSize', name[0]); ft.set('dmTexts', name[1]); ft.set('dmRoom', name[2]); } ft.setGeometry(g); ft.set('dmCut', cut); if (mark) ft.set('dmMark', mark); }
        stood = [];
        // A grid's axes as the steps leave them: the next change of it is counted from there (P-1306).
        const lines = (now && now.grids) || null; if (lines !== gridNow) { gridNow = lines; const list = (lines || gridLines).filter((/** @type {any} */ g) => Array.isArray(g.pts) && g.pts.length >= 2); grids.clear(); grids.addFeatures(gridFeatures(list)); readGrids(list); }
        for (const [src, list, make] of /** @type {Array<[any, any[], (x: any) => any]>} */ ([[axes, (now && now.axes) || [], (x) => new ol.geom.LineString(x.pts)], [outlines, (now && now.outlines) || [], (x) => new ol.geom.Polygon(x.rings)]])) {
          if (!list.length) continue;
          const by = new Map(); for (const x of list) by.set(x.id, (by.get(x.id) || []).concat([x]));
          for (const ft of src.getFeatures().filter((f) => by.has(f.get('dmId')))) { const x = by.get(ft.get('dmId')).shift(); if (x) { stood.push([ft, ft.getGeometry(), ft.get('dmCut')]); ft.setGeometry(make(x)); if (src === outlines) cutOut(ft, x, at); } }
        }
        if (now && now.fills) for (const f of now.fills) for (const ft of symbols.getFeatures()) if (ft.get('dmId') === f.id) { stood.push([ft, ft.getGeometry(), undefined]); ft.setGeometry(new ol.geom.MultiLineString(symbolOf(f, at).lines)); }
        // A room's name and area go with it.
        const rooms = new Map(((now && now.outlines) || []).filter((/** @type {any} */ x) => /^IfcSpace$/.test(x.type)).map((/** @type {any} */ x) => [x.id, x]));
        if (rooms.size) for (const ft of names.getFeatures()) { const x = rooms.get(ft.get('dmId')); if (x) { stood.push([ft, ft.getGeometry(), undefined, undefined, [ft.get('dmSize'), ft.get('dmTexts'), ft.get('dmRoom')]]); const it = nameIn(x); ft.setGeometry(it.at); ft.set('dmSize', it.size); ft.set('dmTexts', it.texts); ft.set('dmRoom', it.room); } }
        // The outlets and switches nested in the walls stand against them where they are now (P-1157).
        const lifted = (now && now.devices) || [];
        if (lifted.length) {
          const gone = new Set(now.outlines.map((/** @type {any} */ x) => x.id)); const by = new Map(devices.marksOf({ devices: lifted, outlines: (storey.outlines || []).filter((/** @type {any} */ x) => !gone.has(x.id)).concat(now.outlines) }).map((m) => [m.id, m]));
          for (const ft of deviceMarks.getFeatures()) { const m = by.get(ft.get('dmId')); if (m) { stood.push([ft, ft.getGeometry(), undefined, ft.get('dmMark')]); ft.set('dmMark', placeOf(m)); ft.setGeometry(new ol.geom.Point(m.at)); } }
        }
        if (chosen.size) select([...chosen]);
      }
      /** The features setShaped has changed, with the file's own geometry. @type {Array<any[]>} */
      let stood = []; /** The grid axes setShaped gave last, or null for the file's. @type {any[]|null} */ let gridNow = null;
      /** Marks the chosen elements. @param {Array<number>} ids */
      function select(ids) {
        chosen.clear(); for (const id of ids || []) chosen.add(id); outlines.changed(); axes.changed(); annotated.changed(); symbols.changed(); deviceMarks.changed(); for (const l of linked.values()) l.changed();
        // One element with an axis chosen: a handle at each end (G7), when the view's holder takes them.
        handles.clear();
        const one = chosen.size === 1 ? [...chosen][0] : null;
        const axis = one !== null && options.onHandle && !fixed.has(one) ? axisOf(one) : null;
        if (axis && axis.length >= 2) {
          for (const [end, q] of [['start', axis[0]], ['end', axis[axis.length - 1]]]) {
            const ft = new ol.Feature(new ol.geom.Point(q)); ft.set('dmId', one); ft.set('dmEnd', end); handles.addFeature(ft);
          }
        }
      }
      /** The handle under a pixel, within ten pixels: the element and its end, or null. @param {number} x @param {number} y */
      function handleAt(x, y, finger) {
        // A target of 44 px for a finger.
        let best = null; let dist = finger ? 22 : 10;
        for (const ft of handles.getFeatures()) {
          const px = map.getPixelFromCoordinate(/** @type {any} */ (ft.getGeometry()).getCoordinates());
          const d = px ? Math.hypot(px[0] - x, px[1] - y) : Infinity;
          if (d <= dist) { dist = d; best = { id: ft.get('dmId'), end: ft.get('dmEnd') }; }
        }
        return best;
      }
      /** The handles shown, with their pixels (tests). */
      const handlesShown = () => { rowsNow(); map.renderSync(); return handles.getFeatures().map((ft) => ({ id: ft.get('dmId'), end: ft.get('dmEnd'), pixel: map.getPixelFromCoordinate(/** @type {any} */ (ft.getGeometry()).getCoordinates()) })); };
      /** Where a point of the storey's plane is on the element, in pixels (tests, exact input). @param {number[]} q */
      const pixelOf = (q) => { if (!map.getTargetElement()) return null; rowsNow(); map.renderSync(); return map.getPixelFromCoordinate(q); };
      /** Where a point in the model's own coordinates is on the map, in CSS pixels from its top left (the snap's mark). @param {number[]} p */
      const screenOf = (p) => map.getPixelFromCoordinate(toPlan(frame, p));
      /** The elements drawn in the plan, by id, and the wholes their parts are aggregated in. */
      const drawn = () => new Set(axes.getFeatures().concat(outlines.getFeatures()).flatMap((ft) => (ft.get('dmWhole') !== undefined ? [ft.get('dmId'), ft.get('dmWhole')] : [ft.get('dmId')])));
      /**
       * A comparison drawn in the plan (Jämför versioner): the elements of `colors` in their colour, and another version's elements
       * (`added`, already in this storey's plane) drawn in, each group in its colour. Null clears it. Returns the elements coloured
       * and drawn in.
       * @param {{colors?: Array<{color: string, ids: number[]}>, added?: Array<{color: string, axes?: Array<{id?: number, pts: number[][]}>, outlines?: Array<{id?: number, rings: number[][][]}>}>}|null} diff
       * @returns {{colored: number, added: number}}
       */
      function setDiff(diff) {
        paint.clear(); added.clear();
        for (const g of (diff && diff.colors) || []) for (const id of g.ids || []) paint.set(id, g.color);
        const ids = new Set();
        for (const g of (diff && diff.added) || []) {
          const one = (geometry, item, kind) => { const ft = new ol.Feature({ geometry }); ft.set('dmColor', g.color); ft.set('dmKind', kind); if (item.id !== undefined) { ft.set('dmAdded', item.id); ids.add(item.id); } added.addFeature(ft); };
          for (const o of g.outlines || []) one(new ol.geom.Polygon(o.rings), o, 'outline');
          for (const a of g.axes || []) one(new ol.geom.LineString(a.pts), a, 'axis');
        }
        outlines.changed(); axes.changed();
        const colored = new Set(axes.getFeatures().concat(outlines.getFeatures()).map((ft) => ft.get('dmId')).filter((id) => paint.has(id))).size;
        el.toggleAttribute('data-plan-diff', !!diff);
        map.renderSync();
        return { colored, added: ids.size };
      }
      /** Marks what a check found a fault in, by its outline and else by its axis, with one sign each. @param {number[]} ids none takes the marks away @returns {number} how many are marked */
      function setFaults(ids) {
        if (!ids.length && !faultIds.size) return 0;
        faultIds = new Set(ids); faults.clear(); const signed = new Set();
        for (const source of [outlines, axes]) {
          const had = new Set(signed);
          for (const ft of source.getFeatures()) {
            const whole = ft.get('dmWhole'); const id = faultIds.has(ft.get('dmId')) ? ft.get('dmId') : whole !== undefined && faultIds.has(whole) ? whole : null;
            if (id === null || had.has(id)) continue;
            const mark = new ol.Feature({ geometry: ft.getGeometry().clone() }); mark.set('dmSign', !signed.has(id)); signed.add(id); faults.addFeature(mark);
          }
        }
        el.setAttribute('data-plan-faults', String(signed.size)); return signed.size;
      }
      function destroy() {
        for (const fn of gone.splice(0)) { try { fn(); } catch (err) { D.log('ol-storey', err); } }
        el.removeEventListener('keydown', onKey); map.setTarget(null); delete /** @type {any} */ (el)._dmStorey;
      }
      /**
       * The plan as it stands, as a picture (a 2D canvas) that a view shows while the storey is drawn anew, instead of an empty view
       * (P-41); null before anything is drawn. @returns {HTMLCanvasElement|null}
       */
      function still() {
        const size = map.getSize(); if (!size || !size[0] || !size[1]) return null;
        map.renderSync();
        const ratio = window.devicePixelRatio || 1; const c = document.createElement('canvas');
        c.className = 'dm-model-still'; c.setAttribute('aria-hidden', 'true'); c.width = Math.round(size[0] * ratio); c.height = Math.round(size[1] * ratio);
        const g = c.getContext('2d'); if (!g) return null;
        for (const x of /** @type {HTMLCanvasElement[]} */ (Array.from(map.getViewport().querySelectorAll('.ol-layers canvas')))) {
          if (!x.width || !x.height) continue;
          const m = /^matrix\(([^)]*)\)$/.exec(x.style.transform); const v = m ? m[1].split(',').map(Number) : [size[0] / x.width, 0, 0, size[1] / x.height, 0, 0];
          g.setTransform(v[0] * ratio, v[1] * ratio, v[2] * ratio, v[3] * ratio, v[4] * ratio, v[5] * ratio);
          g.globalAlpha = x.parentElement && x.parentElement.style.opacity !== '' ? Number(x.parentElement.style.opacity) : 1;
          g.drawImage(x, 0, 0);
        }
        return c;
      }
      const api = { map, frame, still, name: storey.name, setOwnTurn, setHidden, setShaped, setLeaving, leavingIds: () => [...leaving], showGrid, drawnIds: () => Array.from(drawn()), setDiff, setFaults, setLinked, showLinked, linkedDrawn, setPale, holdStill, standAs, left, whole: () => !!fitted && fitted === stands(), fittedAt: () => fittedWidth,
        // Turned while the whole plan is in view, it is fitted into it anew.
        setNorth: (/** @type {any} */ north, /** @type {boolean} */ up) => { const whole = !!fitted && fitted === stands(); setNorth(north, up); if (whole) fit(); }, north: () => ({ turn: northTurn, up: northUp }), recolour, rayIfc, marked: () => [...chosen], middleOf, pickAt, hitsAt, spaceAt, wholeOf, topOf, cornerNear, snapNear, lineNear, setHelpLines, setRoutes, fitRoute, routesDrawn: () => routes.getFeatures().length, setSketch, setFigures, sketchLabels, setDraft, draftSeen, drafted, draftedSlabs, draftedKinds, draftedSite, draftAt, draftOn, axisOf, fixedOf, homeOf, outlineOf, typeOf, dim, setWithin, focus: () => el.focus({ preventScroll: true }), gridNear, setUnderlay, underlaid, setDrawing, drawingStyle, dropDrawing, drawingsShown, belowShown: () => below.getFeatures().length, dimensionsShown: () => annotated.getFeatures().length, gridAt, gridsOf: () => [...gridInfo.values()], gridTags, bubblesShown: () => grids.getFeatures().filter((ft) => ft.get('dmGrid')).reduce((n, ft) => { const c = ft.getGeometry().getCoordinates(); const a = c[0]; const b = c[c.length - 1]; return n + (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9 ? 1 : 2); }, 0), onDestroy, getCenter: () => view.getCenter(), setTool, select, handleAt, handlesShown, fit, pixelOf, screenOf, drawn, tool: () => tool, toPlan: (p) => toPlan(frame, p), toWorld: (q) => toWorld(frame, q), destroy };
      // The handle stays on the element, for the tests and the view that holds it.
      /** @type {any} */ (el)._dmStorey = api;
      return api;
    }
    return { create, frameOf, toPlan, toWorld, draftOf, partOutline, SITE_TOOLS };
  });
})();
