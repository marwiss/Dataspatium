// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Modelling with the mouse in the 3D view of an IFC model (AD, B-107), or on a storey in plan (viz/ol-storey, phase 2 a): create
 * walls, move, copy, turn and mirror elements (the marked ones, when the one clicked is among them; fas 4), drag a wall's end in plan,
 * split, merge, flip, align and extend walls and put footings under them (K1, PLAN.md item 15 b), give rooms floors and ceilings and walls cladding (K4), cut openings in slabs, bound rooms with separation lines, make rooms into spaces, place beams, studs and columns, set out grids and change them (Rutnät, PLAN 27 d), make a type of an element and delete one, and on the site (K5) lay the ground from the terrain model, cut it under a building, add and copy buildings, existing buildings with their roofs and the plot's lines, shape the ground round a level, with snapping to the grid, to the points already drawn, to the corners of the
 * element under the pointer in 3D and in plan to the ends, crossings and middles of the axes and outlines, the foot of a
 * perpendicular and a point on a line (phase 2 c), and Shift to keep a line at a multiple of 45°. Every click becomes a step of the same change set the AI fills (ai/write-tools: create_wall,
 * transform_elements, copy_elements, rotate_elements, mirror_elements, edit_element, split_wall, merge_walls, align_walls, extend_walls, create_footings, create_coverings, create_slab_opening, create_separation_line, create_spaces, create_element, define_type_from_element, delete_elements, create_terrain, cut_terrain, create_building, copy_building, create_existing_building, create_property_line, create_grid, edit_grid), shown, previewed, approved or proposed in the panel Ändra med AI, so a change made by hand
 * and one made by the AI are the same thing in the model, in the recipe and on the server.
 *
 * Coordinates: the 3D view gives a ray in the model's own coordinates (viz/model-draw `rayIfc`); it meets the storey's plane at
 * the storey's height, and the point is turned into the storey's plane (its origin and the angle of its X axis, data/ifc-step's
 * `frame`), where the write tools take x and y.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-tools', ['ui/base', 'ui/basic', 'ui/icons', 'data/terrain-source', 'platform/storage/idb', 'ai/write-tools', 'viz/plan-snap', 'viz/plan-track', 'ui/bearbeta/grid-drag', 'ui/bearbeta/build-tools', 'ui/bearbeta/form-tools', 'ui/bearbeta/help-lines', 'ui/bearbeta/wall-gap', 'ui/bearbeta/wall-moves', 'ui/bearbeta/roof-gables', 'ui/bearbeta/ready-sizes', 'data/steel-sections', 'ui/bearbeta/stair-parts', 'data/measure-text', 'ui/bearbeta/measure-input', 'ui/view-bar', 'ui/bearbeta/gap-marks', 'ui/bearbeta/near-row', 'ui/bearbeta/beam-level', 'ui/bearbeta/tool-order', 'ui/bearbeta/roof-ridge', 'ui/bearbeta/edge-round', 'ui/bearbeta/setback-tool', 'data/roof-faces', 'ui/bearbeta/wall-rail', 'data/plan-lines', 'data/run-line', 'data/arc-outline', 'data/draw-status', 'ui/bearbeta/rebuild-holes', 'data/arc-slide', 'ui/bearbeta/type-place'], (base, basic, icons, terrainSource, idb, writeTools, planSnap, planTrack, gridDrags, buildTools, formTools, helpTools, wallGap, wallMoves, roofGables, readySizes, steel, stairParts, measureText, measureInput, viewBar, gapMarks, nearRow, beamLevel, toolOrder, roofRidge, edgeRound, setbackTool, roofShapes, wallRail, planLines, runLine, arcs, drawStatus, rebuildHoles, arcSlide, typePlace) => {
    const { h, t, i18n, replace } = base;
    /** The tools, in the order of their buttons (Redigera form, `shape`, is no tool of the menus: only a slab chosen offers it, F604 a). */
    const TOOLS = ['wall', 'slab', 'roof', 'stair', 'railing', 'door', 'window', 'recess', 'move', 'copy', 'array', 'rotate', 'mirror', 'ends', 'split', 'merge', 'flip', 'align', 'extend', 'footing', 'covering', 'slabhole', 'separator', 'space', 'beam', 'column', 'grid', 'assembly', 'totype', 'delete', 'terrain', 'cutterrain', 'building', 'copybuilding', 'existing', 'propertyline', 'measure', ...Object.keys(buildTools.TOOLS), ...formTools.TOOLS, ...helpTools.TOOLS];
    /**
     * The site's tools (Plats, K5, core 1.34.0): the ground from the terrain model, the ground cut under an outline, a building of
     * its own, a building copied (core 1.35.0), a building that stands already and the plot's lines. Their points are the project's:
     * the storey's plane turned back into the world (fromStorey), x and y.
     */
    const SITE = ['terrain', 'cutterrain', 'building', 'copybuilding', 'existing', 'propertyline'];
    /** Skär terrängen's ground round the level (core 1.35.0): none (to the next triangle's edge), a slope or a band of a width. */
    const CUT_SHAPES = ['none', 'slope', 'margin'];
    /** Befintlig byggnad's roofs (core 1.35.0): flat (the volume as before), a gable roof or a hipped one. */
    const ROOFS = ['flat', 'gable', 'hip'];
    /** The wall tools (K1, PLAN.md item 15 b): they take walls by clicks, and Dela then a point on the wall. */
    const WALLS = ['split', 'merge', 'flip', 'align', 'extend', 'footing'];
    /** The tools that take elements and then points (fas 4): pick, then the points of the move, the copy, the turn or the line. */
    const TRANSFORMS = ['move', 'copy', 'array', 'rotate', 'mirror'];
    /** Those that take a door or a window along its wall only (P-2014, P-2036). */
    const RAILED = ['move', 'copy', 'array'];
    /** The tools that take what is chosen as if it had been clicked first (applyOwn). */
    const TAKING = [...TRANSFORMS, 'ends', 'split', 'extend', 'merge', 'align', 'clip', 'totype', 'slabhole', 'reseat', 'turn', 'footing', 'framing', 'refit', 'insulate', 'layerparts'];
    /** What is cut in a wall. */
    const HOSTED = ['door', 'window', 'recess'];
    /**
     * The menus over the view in named sections (B-139, F579 a, B-246), ordered by ui/bearbeta/tool-order: Bygg by what one builds,
     * Ändra by what it changes, and Mät alone. Each section is [key, names]; a name in ACTIONS opens a panel of the model view, not a
     * tool. A tool whose operation the core's catalogue lacks is in no menu.
     */
    const MENUS = toolOrder.menus(formTools.MISSING); toolOrder.lacks(formTools.MISSING);
    /**
     * The panels of the model view the menus open beside the tools (options.actions): Ändra de markerade (their class, properties and
     * status, ui/bearbeta/elements-batch), Faser (ui/bearbeta/phases-panel) and Element av valfri klass (ui/bearbeta/any-class).
     */
    const ACTIONS = ['batch', 'phases', 'anyclass'];
    /** The tools in their menus, without the sections and the panels: the strip's buttons and the command palette (G9). */
    const GROUPS = MENUS.map(([group, sections]) => [group, sections.flatMap(([, names]) => names.filter((n) => !ACTIONS.includes(n)))]);
    /** What Dela splits along a line (split_slab). @param {any} type */
    const isSlab = (type) => /^IfcSlab/i.test(String(type || ''));
    /**
     * The tools that need a wall's axis, which only the plan has: in 3D their menu item opens the storey in plan (options.actions.plan),
     * or says that they work in plan, so that no tool looks ready where it is not.
     */
    const PLAN_ONLY = ['door', 'window', 'recess', 'ends', 'split', 'flip', 'reseat'];
    /** A wall's line drawn (Placeringslinje, G4): its axis, or its face on the left or the right of the way it is drawn. */
    const LINES = ['centre', 'left', 'right'];
    /**
     * The axis of a chain of walls drawn along a face: each segment moved `d` metres to its right (negative: its left), and each inner
     * point where the moved lines of its two segments cross (the point moved along its segment's normal when they run straight on);
     * a closed chain's first and last point where its last and first segments' lines cross. @param {number[][]} pts @param {number} d
     * @param {boolean} closed @returns {number[][]}
     */
    function axisOfFace(pts, d, closed) {
      const n = pts.length;
      const seg = (i) => { const a = pts[i]; const b = pts[i + 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const r = [u[1], -u[0]]; return { a: [a[0] + r[0] * d, a[1] + r[1] * d], u }; };
      const meet = (p, q) => {
        const den = p.u[0] * q.u[1] - p.u[1] * q.u[0];
        if (Math.abs(den) < 1e-9) return null;
        const k = ((q.a[0] - p.a[0]) * q.u[1] - (q.a[1] - p.a[1]) * q.u[0]) / den;
        return [p.a[0] + k * p.u[0], p.a[1] + k * p.u[1]];
      };
      const segs = []; for (let i = 0; i + 1 < n; i++) segs.push(seg(i));
      const out = [];
      for (let i = 0; i < n; i++) {
        const before = i > 0 ? segs[i - 1] : closed ? segs[segs.length - 1] : null;
        const after = i < segs.length ? segs[i] : closed ? segs[0] : null;
        let p = before && after ? meet(before, after) : null;
        if (!p) { const sg = after || before; p = [pts[i][0] + sg.u[1] * d, pts[i][1] - sg.u[0] * d]; }
        out.push([tidy(p[0]), tidy(p[1])]);
      }
      return out;
    }
    /**
     * Where a wall's body runs along its axis, in metres from the axis's start: its outline in plan projected on the axis (a joined
     * wall's body reaches past the axis's ends to the corner), else the axis itself. @param {number[][]|null} ring @param {number[]} a
     * @param {number[]} b @param {number} length @returns {number[]}
     */
    function bodySpan(ring, a, b, length) {
      if (!ring || ring.length < 3 || !(length > 0)) return [0, length];
      const along = ring.map((p) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length);
      return [tidy(Math.min(...along)), tidy(Math.max(...along))];
    }
    /** How thick a straight wall's body is, from its outline in plan; NaN when that does not say. @param {number[][]|null} ring @param {number[]} a @param {number[]} b @param {number} length */
    function bodyThick(ring, a, b, length) {
      if (!ring || ring.length < 3 || !(length > 0)) return NaN;
      const across = ring.map((p) => ((p[1] - a[1]) * (b[0] - a[0]) - (p[0] - a[0]) * (b[1] - a[1])) / length);
      return tidy(Math.max(...across) - Math.min(...across));
    }
    /** The icons of the groups' menus. */
    const GROUP_ICONS = { build: 'building-2', modify: 'pencil', measure: 'ruler' };
    /** The icons of the panels in the menus. */
    const ACTION_ICONS = { batch: 'square-pen', phases: 'list-ordered', anyclass: 'shapes' };
    /** Their names and tips, the model view's own buttons' (Ändra de markerade, Faser). */
    const ACTION_TEXTS = { batch: ['model.batch.open', 'model.batch.open.tip'], phases: ['model.phases.button', 'model.phases.button.hint'], anyclass: ['anyclass.title', 'anyclass.button.hint'] };
    /** The tools whose points snap and can be given exactly once an element is picked (or straight away). */
    /** The setting that keeps the tools' types per model: {datasetId: {wall: name, slab: name, …}}. */
    const TYPES_SETTING = 'model.tools.types';
    /** The tools a click gives an element or a room, wherever on it: nothing is snapped for them. */
    const TAKEN_WHOLE = ['merge', 'flip', 'align', 'extend', 'footing', 'covering', 'space', 'assembly', 'delete', 'totype'];
    const POINTED = [...buildTools.LINED, ...buildTools.OUTLINED, ...buildTools.PATHS, ...buildTools.PLACED, ...helpTools.TOOLS, 'wall', 'slab', 'roof', 'stair', 'railing', 'slabhole', 'separator', 'beam', 'column', 'grid', 'measure', 'move', 'copy', 'array', 'rotate', 'mirror', 'ends', 'split', 'cutterrain', 'building', 'copybuilding', 'existing', 'propertyline'];
    /** Each tool's icon, from the app's icon bundle; the view bar's own beside them (Markera i rektangel, Rotera, Anpassa) mean the view and stand for no tool, and no two tools share one. */
    const ICONS = { wall: 'table', slab: 'hard-drive', roof: 'house', stair: 'trending-up', railing: 'spline', door: 'panel-left', window: 'square', recess: 'panel-bottom', move: 'arrow-right-left', copy: 'copy', array: 'repeat', assembly: 'grid-2x2', rotate: 'refresh-cw', mirror: 'align-center-vertical', ends: 'unfold-horizontal', split: 'scissors', merge: 'combine', flip: 'arrow-up-down', align: 'columns-3', extend: 'arrow-up', footing: 'rows-3', covering: 'layers', slabhole: 'circle-dot', separator: 'panel-right', space: 'box', beam: 'move-horizontal', column: 'database', grid: 'layout-grid', totype: 'package', delete: 'trash-2', shape: 'pen-tool', terrain: 'chart-area', cutterrain: 'arrow-down', building: 'building-2', copybuilding: 'clipboard-paste', existing: 'history', propertyline: 'route', measure: 'ruler', ...buildTools.ICONS, ...formTools.ICONS, ...helpTools.ICONS };
    /** A door's and a window's size and sill to start from, in metres (the write tools' defaults for a door). */
    const OPENINGS = { door: { width: 0.9, height: 2.1, sill: 0, operation: 'SINGLE_SWING_LEFT' }, window: { width: 1.2, height: 1.2, sill: 0.9 }, recess: { width: 1, height: 1, sill: 0.5 } };
    /**
     * Whether an element of an IFC class takes Dörr's, Fönster's and Urtag's hole: a wall (IfcWall and its subclasses, as the core's
     * create_opening takes them), never a footing or a slab along its axis. @param {string} type
     */
    const isHost = (type) => /^IfcWall/i.test(String(type || ''));
    /** A roof, whose outline Redigera form takes from the core's reading (P-71). @param {string} type */
    const isRoof = (type) => /^IfcRoof$/i.test(String(type || ''));
    /**
     * Whether Redigera form takes an element (F604 a): a slab of its own (not a roof's slab, which is part of its roof) whose outline
     * the plan holds, since the core's edit_element takes a slab's outline. @param {{type?: string, outline?: number[][]|null, whole?: boolean}|null} one
     */
    const shapeable = (one) => !!one && /^IfcSlab/i.test(String(one.type || '')) && !one.whole && Array.isArray(one.outline) && one.outline.length >= 3;
    /**
     * Whether Redigera form in plan asks what the element's body is (P-1009, data/shape-edit planRing): anything else with an outline there,
     * but walls (Ändpunkter), rooms, stairs, roofs and what stands in walls, which have ways of their own. @param {{type?: string, outline?: number[][]|null}|null} one
     */
    const cornered = (one) => !!one && !/^Ifc(Wall|Slab|Roof|Space|Stair|Ramp|Door|Window|Opening|CurtainWall|Railing|Annotation|Grid|Alignment|Site|GeographicElement)/i.test(String(one.type || '')) && Array.isArray(one.outline) && one.outline.length >= 3;
    /**
     * The tools an element chosen alone gets in the strip (F604 a, as Revit's contextual tab "Ändra | Väggar"; ui/bearbeta/tool-order):
     * the most used of its class first, the rest under Fler alternativ. In 3D Redigera form's handles are tried on any element (P-72,
     * `form`), in plan a slab's and a roof's outline is edited (P-71).
     * @param {{type?: string, outline?: number[][]|null, whole?: boolean, form?: boolean, points?: number[][]|null}|null} one
     */
    const orderOf = (one) => toolOrder.forOne(one, !!one && (!!one.form || isRoof(String(one.type || '')) || shapeable(one) || cornered(one)));
    /** The first of them. @param {any} one @returns {string[]} */
    const ownTools = (one) => orderOf(one).first;
    /**
     * The values of IFC's IfcElementAssemblyTypeEnum offered for an assembly in a building (Sammansättning, K3); USERDEFINED takes the
     * name typed as its ObjectType.
     */
    const ASSEMBLY_TYPES = ['BEAM_GRID', 'BRACED_FRAME', 'GIRDER', 'REINFORCEMENT_UNIT', 'RIGID_FRAME', 'SLAB_FIELD', 'TRUSS', 'USERDEFINED'];
    /** The tools that are drawn with the measures as they are: on a phone their fields are one row until they are asked for (R3). */
    const BY_MEASURES = ['wall', 'slab', 'roof', 'stair', 'railing', 'door', 'window', 'recess', 'beam', 'column', 'footing', 'slabhole', 'covering'];
    /** The tools that create an element, and the IFC class each creates (phase 2 g): Klassifikation goes on that element. */
    const CLASSES = { wall: 'IfcWall', slab: 'IfcSlab', roof: 'IfcRoof', stair: 'IfcStair', railing: 'IfcRailing', door: 'IfcDoor', window: 'IfcWindow', beam: 'IfcBeam', column: 'IfcColumn', ...buildTools.CLASSES };
    /**
     * Trappa's ways (core 1.38.0): straight from the first click to the second (stair.end), or turning a quarter or a half to the left
     * or the right over a landing, rising from the first click toward the second (rotation).
     */
    const STAIR_TURNS = ['straight', 'left', 'right', 'backleft', 'backright', 'spiralleft', 'spiralright'];
    /** Trappa's railing (core 1.38.0): none, or one along the stair on its left, its right or both sides (create_element part_of). */
    const STAIR_RAILS = ['none', 'left', 'right', 'both'];
    /** How its rails end at the stair's foot and top (core 1.90.0): cut straight, down to the floor or in to the wall. */
    const RAIL_ENDS = ['open', 'floor', 'wall'];
    /** Räcke's PredefinedType values (IfcRailingTypeEnum): a guard rail, a handrail or a balustrade. */
    const RAILING_KINDS = ['GUARDRAIL', 'HANDRAIL', 'BALUSTRADE'];
    /** Tak's shapes over an outline drawn (core 1.82.0: any shape over any outline, but a gable roof over inner corners and a gambrel roof over right angles only). */
    const ROOF_SHAPES = ['gable', 'hip', 'shed', 'flat', 'gambrel', 'mansard'];
    /** The shapes with a steep lower face and a gentler upper one. */
    const BROKEN_ROOFS = ['gambrel', 'mansard'];
    /** Tak's direction (a gable's ridge, a shed's fall) and Bjälklag's slope's: the core's own, pointed out by two clicks, or typed. */
    const ROOF_DIRS = ['auto', 'pick', 'angle'];
    /** Bjälklag's slope (core 1.38.0): level, at an angle in degrees, rising metres across the outline, or falling to drains (core 1.57.0). */
    const SLOPES = ['none', 'angle', 'rise', 'drains'];
    /**
     * Balk's classes and the PredefinedType values offered for each (create_element, IFC4's IfcBeamTypeEnum and IfcMemberTypeEnum):
     * a beam, a joist (such as an I-joist) or a lintel; a stud, a rafter or a purlin. None given is NOTDEFINED, or the type's.
     */
    const BEAM_KINDS = { IfcBeam: ['BEAM', 'JOIST', 'LINTEL'], IfcMember: ['STUD', 'RAFTER', 'PURLIN'] };
    /**
     * Rutnät's ways (PLAN 27 d, core 1.47.0), as Bonsai, Revit and Archicad offer them: a system of bays placed by one click (its A1),
     * a radial grid of circles and lines placed by one click (its centre, catalogue 1.43.0), axis by axis with two clicks each, or a
     * grid of the plan changed (edit_grid).
     */
    const GRID_WAYS = ['system', 'radial', 'axes', 'edit'];
    /** Where a grid lies (create_grid's container): the storey modelled on, its building, or the site. */
    const GRID_WHERE = ['storey', 'building', 'site'];
    /** An axis's direction: by its angle (nearer the y axis U, else V), U or V; on a grid with circles also a circle about their centre. */
    const GRID_DIRS = ['auto', 'u', 'v'];
    const GRID_DIRS_ARC = ['auto', 'u', 'v', 'arc'];
    /** The profiles Balk and Pelare offer (create_element's shape): a rectangle, a circle for a column, and IFC's I section. */
    const PROFILES = { beam: ['rectangle', 'i'], column: ['rectangle', 'circle', 'i'] };
    /** Pelare's classes: a column, or a standing stud (IfcMember STUD), each with the section it starts from when chosen, in metres. */
    const COLUMN_CLASSES = { IfcColumn: { x: 0.3, y: 0.3 }, IfcMember: { x: 0.045, y: 0.095 } };
    /** The next room number: the digits it ends in counted up by one, as wide as they were (101 → 102, A09 → A10); else the same. */
    const nextNumber = (v) => { const m = /^(.*?)(\d+)$/.exec(String(v)); return m ? m[1] + String(Number(m[2]) + 1).padStart(m[2].length, '0') : String(v); };
    /**
     * Beklädnad's kinds (K4, create_coverings): IFC's IfcCoveringTypeEnum values a room's floor and ceiling and a wall's cladding
     * take; FLOORING and CEILING go on spaces, CLADDING on walls.
     */
    const COVERING_KINDS = ['FLOORING', 'CEILING', 'CLADDING', 'INSULATION', 'MEMBRANE'];
    /** The kinds of Beklädnad that go on a slab (core 1.33.0): insulation and membranes, on its top or its underside. */
    const ON_SLAB = ['INSULATION', 'MEMBRANE'];
    /** The steps of a chain of points (Vägg, Rumsgräns), which Ångra steg takes back to the point before. */
    const CHAINED = ['create_wall', 'create_separation_line'];
    /** The steps whose elements become parts of the whole one is inside. */
    const MADE_PARTS = ['create_wall', 'create_slab', 'create_roof', 'create_element', 'create_elements', 'create_footings'];
    /** The statuses of renovation in IFC's common sets (Pset_*Common.Status): the catalogue's, through the write tools. */
    const statuses = () => (D.has('ai/write-tools') ? D.require('ai/write-tools').STATUSES : []);
    /** How near (metres) a point must be to snap when the view cannot say how much a pixel is. */
    const REACH = 0.25;
    /** How near (CSS pixels) the pointer must be to snap, as in the CAD programs (B-139): the reach in metres follows the zoom. */
    const REACH_PX = 10;
    /** The kinds of snapping a person can turn on and off (Fästning), in the order of their buttons; `point` (drawn) follows `end`. */
    const SNAP_KINDS = ['end', 'centre', 'cross', 'mid', 'perp', 'on', 'ext', 'track', 'grid'];
    /** What Mät never snaps to (P-2502): points found from other lines and even steps are places where nothing is, and the length would be theirs. */
    const NOT_MEASURED = { ext: false, track: false, grid: false };
    /** Where the choices of Fästning are kept between sessions (a preference of the interface, as the theme). */
    const SNAP_KEY = 'dataspatium.snap';
    /** Fästning as it was left: on or off (F3) and the kinds that count; all on the first time. */
    function snapPrefs() {
      const out = { on: true, ortho: false, kinds: Object.fromEntries(SNAP_KINDS.map((k) => [k, true])) };
      try {
        const v = JSON.parse(globalThis.localStorage ? localStorage.getItem(SNAP_KEY) || 'null' : 'null');
        if (v && typeof v === 'object') { out.on = v.on !== false; out.ortho = v.ortho === true; for (const k of SNAP_KINDS) if (v.kinds && v.kinds[k] === false) out.kinds[k] = false; }
      } catch (_e) { /* a preference that cannot be read is the default */ }
      return out;
    }
    /** @param {{on: boolean, kinds: Record<string, boolean>}} prefs */
    function keepSnapPrefs(prefs) { try { if (globalThis.localStorage) localStorage.setItem(SNAP_KEY, JSON.stringify(prefs)); } catch (_e) { /* not kept: private mode */ } }
    /** The joint of the corners in a chain of walls: the core's own, mitred, butted with the one drawn before or the new one through, or none. */
    const CORNERS = ['auto', 'mitre', 'before', 'new', 'none'];
    /** The grid steps to choose from, in metres. */
    const GRIDS = [0.05, 0.1, 0.5, 1];

    /** The tools whose elements may lie in a road, a railway, a bridge, a harbour or a part of one instead of on a storey (P-763): those
     *  that end in create_element, and since core 1.105.0 in create_wall, create_slab or create_roof (P-2082). */
    const FACILITY = ['wall', 'slab', 'roof', 'beam', 'column', 'railing', 'stair', 'ramp', 'curtain_wall', 'portal', 'trim', 'fitout', 'pipe', 'sweep', 'boreholes'];
    /** A storey's plan (data/ifc-step) as seen from another plane: its points moved, and the heights of its openings. @param {any} plan @param {any} from @param {any} to */
    function planFrom(plan, from, to) {
      const same = Math.abs(from.angle - to.angle) < 1e-9 && from.origin.every((v, i) => Math.abs(v - to.origin[i]) < 1e-9);
      if (!plan || same) return plan;
      const at = (p) => toStorey(to, fromStorey(from, p)); const up = from.origin[2] - to.origin[2];
      const line = (x) => Object.assign({}, x, { pts: x.pts.map(at) }, x.arc ? { arc: Object.assign({}, x.arc, { center: at(x.arc.center) }) } : {});
      return Object.assign({}, plan, { axes: (plan.axes || []).map(line), grids: (plan.grids || []).map(line), outlines: (plan.outlines || []).map((x) => Object.assign({}, x, { rings: (x.rings || []).map((r) => r.map(at)) })),
        voids: (plan.voids || []).map((v) => Object.assign({}, v, { ring: v.ring.map(at), low: v.low + up, high: v.high + up })) });
    }

    /** The storey's plane: its origin in the world and the angle of its X axis; a storey without one lies at its elevation. */
    function frameOf(storey) {
      const f = storey && storey.frame;
      if (f && Array.isArray(f.origin) && f.origin.length === 3) return { origin: f.origin.map(Number), angle: Number(f.angle) || 0 };
      return { origin: [0, 0, storey && Number.isFinite(storey.elevation) ? storey.elevation : 0], angle: 0 };
    }
    /** A point of the world [x, y, z] in a storey's plane [x, y]. */
    function toStorey(frame, p) {
      const dx = p[0] - frame.origin[0]; const dy = p[1] - frame.origin[1];
      const cos = Math.cos(frame.angle); const sin = Math.sin(frame.angle);
      return [cos * dx + sin * dy, -sin * dx + cos * dy];
    }
    /** A point of a storey's plane [x, y] in the world [x, y, z], at z metres above the storey. */
    function fromStorey(frame, q, z = 0) {
      const cos = Math.cos(frame.angle); const sin = Math.sin(frame.angle);
      return [frame.origin[0] + cos * q[0] - sin * q[1], frame.origin[1] + sin * q[0] + cos * q[1], frame.origin[2] + z];
    }
    /** Where a ray {origin, direction} meets the horizontal plane at height z; null when it runs along it or away from it. */
    function onPlane(ray, z) {
      const dz = ray.direction[2];
      if (!ray || Math.abs(dz) < 1e-9) return null;
      const k = (z - ray.origin[2]) / dz;
      if (!(k > 0)) return null;
      return [ray.origin[0] + k * ray.direction[0], ray.origin[1] + k * ray.direction[1], z];
    }
    const round = (v, step) => Math.round(v / step) * step;
    /** A number written with a decimal comma or point and spaces between the thousands; NaN when it is none. */
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    /** The middle of a side. @param {number[]} a @param {number[]} b */
    const midOf = (a, b) => [tidy((a[0] + b[0]) / 2), tidy((a[1] + b[1]) / 2)];
    /**
     * The angle (degrees, counter-clockwise, in (-180, 180], to a hundredth) that turns the line from a centre through one point to
     * the line through another (Vrid, fas 4); 0 when either point is the centre. @param {number[]} c @param {number[]} a @param {number[]} b
     */
    function turnOf(c, a, b) {
      if ((a[0] === c[0] && a[1] === c[1]) || (b[0] === c[0] && b[1] === c[1])) return 0;
      let d = (Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0])) * 180 / Math.PI;
      while (d <= -180) d += 360;
      while (d > 180) d -= 360;
      return Math.round(d * 100) / 100;
    }
    /** The order the targets of the plan view win in (viz/ol-storey `snapNear`): an end, a crossing, a middle, a foot, on a line. */
    const RANK = planSnap.RANK;
    /** The targets that win over the 45° Shift keeps: the points themselves, not the points found along a line. */
    const FIRM = new Set(['end', 'centre', 'cross', 'mid', 'track']);
    /**
     * Where a point of a storey's plane snaps: to a point near it (drawn, or a corner of an element), else to a target the plan
     * gives (an end, a crossing, a middle, the foot of a perpendicular, a point on a line, a line's extension at a grid step from its
     * end; with Shift only the first three), else,
     * with `from` and `ortho`, along a multiple of 45° from `from` at a length on the grid, else to the grid. `reach` is how near
     * (metres; REACH when not given). With `off` (Fästning off, F3) only Shift's angle counts, and the point is kept to the
     * millimetre; with the grid turned off (`kinds.grid` false) a point that snaps to nothing is free, to the millimetre.
     * `points` are those of the line being drawn, which its corner is closed on; `drawn` those of the steps made before, which count as
     * ends do, so that the nearest wins. On the very corner of a wall that corner wins over the point of its axis (G14), but
     * not where both lie under the same pixel, as a thin beam's do (G227).
     * @param {number[]} q @param {{grid: number, points?: number[][], drawn?: number[][], targets?: Array<{at: number[], kind: string}>, from?: number[]|null, ortho?: boolean|number, reach?: number, off?: boolean, kinds?: Record<string, boolean>}} o `ortho`: true for Shift's 45°, or the degrees
     * @returns {{at: number[], kind: string, from?: string}} `from`: what a target lies on ('outline', 'grid' …), when it says
     */
    function snap(q, o) {
      const reach = o.reach > 0 ? o.reach : REACH;
      const free = () => ({ at: [tidy(round(q[0], 0.001)), tidy(round(q[1], 0.001))], kind: 'free' });
      const wants = (k) => !o.kinds || o.kinds[k] !== false;
      const dist = (p) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      const closest = (list) => { let near = null; if (!o.off && wants('end')) for (const p of list || []) if (dist(p) <= (near ? dist(near) : reach)) near = p; return near; };
      const corner = Math.min(Infinity, ...(o.off ? [] : o.targets || []).filter((x) => x && x.kind === 'end' && wants('end')).map((x) => dist(x.at)));
      const own = closest(o.points); const old = closest(o.drawn);
      const near = own && !(corner <= reach / 4 && dist(own) > reach / 2) ? own : old && dist(old) <= corner + reach / 8 ? old : null;
      if (near) return { at: [tidy(near[0]), tidy(near[1])], kind: 'point' };
      const targets = (o.off ? [] : o.targets || []).filter((x) => x && RANK[x.kind] !== undefined && wants(x.kind) && (x.kind === 'track' || dist(x.at) <= reach) && (!(o.from && o.ortho) || FIRM.has(x.kind)))
        .sort((a, b) => RANK[a.kind] - RANK[b.kind] || dist(a.at) - dist(b.at));
      const onGrid = !o.off && wants('grid');
      if (targets.length) {
        const t0 = targets[0]; let at = t0.at;
        // On an extension the distance from its end keeps to the grid step, as a length typed along the guide would (G3).
        if ((t0.kind === 'ext' || (t0.kind === 'track' && !t0.fixed)) && t0.base && onGrid && o.grid > 0) {
          const dx = at[0] - t0.base[0]; const dy = at[1] - t0.base[1]; const l = Math.hypot(dx, dy);
          const r = round(l, o.grid);
          if (l > 0 && r > 0) at = [t0.base[0] + dx * r / l, t0.base[1] + dy * r / l];
        }
        return Object.assign({ at: [tidy(at[0]), tidy(at[1])], kind: t0.kind }, t0.from ? { from: t0.from } : {}, t0.base ? { base: t0.base } : {}, t0.bases ? { bases: t0.bases } : {});
      }
      const grid = onGrid ? (o.grid > 0 ? o.grid : 0.1) : 0.001;
      if (o.from && o.ortho) {
        const dx = q[0] - o.from[0]; const dy = q[1] - o.from[1];
        const step = (o.ortho === true ? 45 : Number(o.ortho)) * Math.PI / 180; const angle = Math.round(Math.atan2(dy, dx) / step) * step;
        const length = round(Math.hypot(dx, dy), grid);
        return { at: [tidy(o.from[0] + length * Math.cos(angle)), tidy(o.from[1] + length * Math.sin(angle))], kind: o.ortho === 90 ? 'ortho' : 'angle' };
      }
      if (!onGrid) return free();
      return { at: [tidy(round(q[0], grid)), tidy(round(q[1], grid))], kind: 'grid' };
    }

    /** Fastighetsgräns's kinds (create_property_line): the plot's boundary, a setback line (Byggnadslinje) and an easement (ui/bearbeta/setback-tool). */
    const PLOT_KINDS = ['boundary', 'setback', 'easement'];
    /** The most points a terrain may have (the core's max_terrain_points). */
    const terrainMost = () => (D.has('ai/model-ops') ? Number(D.require('ai/model-ops').LIMITS.max_terrain_points) || 100000 : 100000);
    /** The most triangles a terrain may have (the core's max_terrain_triangles). */
    const terrainMostTriangles = () => (D.has('ai/model-ops') ? Number(D.require('ai/model-ops').LIMITS.max_terrain_triangles) || 200000 : 200000);
    /** The terrain model's heights as create_terrain's arguments in the project's coordinates (data/terrain-source gridArgs). */
    const terrainArgs = terrainSource.gridArgs;
    /**
     * The area Terräng reads, in the project's coordinates [west, south, east, north]: the buildings' extent with a margin around
     * it, or a square of a width given about its middle; about the origin when the extent is not known.
     * @param {{min: number[], max: number[]}|null} extent @param {number} margin @param {number|null} width
     */
    function terrainArea(extent, margin, width) {
      const lo = extent && extent.min ? extent.min : [0, 0]; const hi = extent && extent.max ? extent.max : [0, 0];
      if (width > 0) { const cx = (lo[0] + hi[0]) / 2; const cy = (lo[1] + hi[1]) / 2; return [cx - width / 2, cy - width / 2, cx + width / 2, cy + width / 2]; }
      const m = Math.max(0, Number(margin) || 0);
      return [lo[0] - m, lo[1] - m, hi[0] + m, hi[1] + m];
    }

    /**
     * The modelling tools for one model view: their symbols in the view bar (`strip`), the tool's options in the inspector (`el`),
     * the line at the bottom of the view (`prompt`, mount) and the types and templates (`library`).
     * @param {{handle: () => any, storeys: () => any[], add: (name: string, args: any) => any, onChange?: () => void, onStorey?: (name: string) => void, onTool?: (tool: string) => void, types?: () => Array<{ref: string, kind: string, name: string|null, width?: number|null, predefined?: string|null}>, datasetId?: () => string|null, marked?: () => Array<number|string>, setMarked?: (ids: Array<number|string>) => void, onFetch?: () => void, overlay?: () => HTMLElement|null, planOf?: (storey: string) => any, placement?: () => Promise<any>, extent?: () => ({min: number[], max: number[]}|null), terrains?: () => Array<{id: number|string, name: string|null}>, stairs?: () => Array<{id: number|string, name: string|null, typ: string}>, schema?: () => string, ops?: () => any[], buildings?: () => string[], site?: () => string|null, footprints?: () => number[][][], datasets?: () => any[], actions?: {plan?: (storey: string) => any, batch?: () => void, phases?: () => void}, chosen?: () => ({id: number|string, type?: string, storey?: string|null, axis?: number[][]|null, outline?: number[][]|null, whole?: boolean}|null)}} options
     *   handle: the view's handle now (viz/model-draw in 3D, viz/ol-storey in plan), storeys: the model's storeys, add: puts a step in
     *   the change set and answers write-tools' result, onStorey: the storey chosen in the bar, by its key (storeyKey; the plan view follows it), types: the
     *   types the change set defines, as {ref, kind, name, width} (Typ offers those of the tool's kind), overlay: the element over
     *   the view where the snap's mark is drawn, planOf: a storey's plan as data/ifc-step reads it, by its key, for snapping in 3D, setMarked: the
     *   marked narrowed to those on the storey shown, when a tool is chosen or the storey changes; the site's tools (K5): placement:
     *   the model's place on the map (data/plan-check `placementOf`, null when it has none), siteKnown: answers when the model's terrains are read, extent: the buildings' box in the
     *   project's coordinates, terrains: the model's terrains (IfcGeographicElement) by id and name, stairs: its stairs and ramps, schema: the file's IFC version, ops: the change set's steps (its
     *   terrains and buildings), buildings: the names of the model's buildings (IfcBuilding), site: the model's site's name (Rutnät on the site), footprints: the footprints of the
     *   model's existing buildings in the project's plan, which Skär terrängen's Behåll takes beside the change set's own, datasets:
     *   the workspace's datasets' records (Terräng's Källa Datamängd lists those with a surface, points or a terrain,
     *   data/terrain-source); actions: what the menus open in the model view (the second round): `plan` shows a storey in plan by
     *   its key (a tool that needs the plan, chosen in 3D), `batch` Ändra de markerade and `phases` Faser; onTool: a tool chosen
     *   or let go, or Ny våning's form opened or closed (the view moves the options into the inspector and folds its sections);
     *   chosen: the one element chosen (none with several), its IFC class, its storey's key, its axis and outline in the storey's
     *   plane where the plan holds them and whether it is a part of a whole, whose own tools the strip then shows first (F604 a)
     */
    function create(options) {
      const s = { tool: '', under: /** @type {any[]} */ ([]), taken: '', split: { whole: false, drain: false }, host: /** @type {any} */ (null), storey: '', grid: 0.1, snapped: '', outline: /** @type {number[][]} */ ([]), slabThickness: 0.25, bottom: 0, types: { wall: '', slab: '', roof: '', railing: '', door: '', window: '', footing: '', covering: '', beam: '', column: '', curtain_wall: '' }, space: { number: '', name: t('model.edit.space.name.default'), height: '' }, beam: { cls: 'IfcBeam', predefined: '', profile: 'rectangle', x: 0.045, y: 0.22, wall: 0.01, flange: 0.038, section: '', ready: '', z: 0, level: 'middle', name: '' }, column: { cls: 'IfcColumn', profile: 'rectangle', x: 0.3, y: 0.3, radius: 0.15, wall: 0.0065, flange: 0.01, section: '', ready: '', rotation: 0, height: 3, name: '' }, covering: { kind: 'FLOORING', on: 'wall', thickness: 0.02, height: 0, side: '', name: '', face: 'top', base: '', top: '' }, slabhole: { depth: 0, side: 'top', reach: '', diameter: 0.2 }, copyAngle: 0, dimension: /** @type {any} */ (null), typeName: '', typeAsked: false, openings: JSON.parse(JSON.stringify(OPENINGS)), recess: { depth: 0.1, side: 'left', round: '', diameter: 0.2 }, array: { count: 3, by: 'step', most: 1 }, offset: 0.1, assembly: { name: '', type: '', object_type: '', type_name: '' }, cls: { system: '', code: '', name: '' }, clsOpen: false, moreOpen: false, typesOpen: false, tablesOpen: false, templatesOpen: false, makerOpen: false, storeyOpen: false, storeyError: '', newStorey: { name: '', elevation: /** @type {number|null} */ (null), building: '' }, props: { load_bearing: '', status: '', partition: '' }, propsOpen: false, measure: /** @type {number[][]} */ ([]), kept: /** @type {number[][][]} */ ([]), written: /** @type {Map<number[][], 'step'|'model'>} */ (new Map()), measureIn: 'plan', measure3: /** @type {number[][]} */ ([]), hover3: /** @type {{at: number[], kind: string}|null} */ (null), made: /** @type {Array<{description: string, start: number[]|null, end: number[]|null}>} */ ([]), exact: false, exactValues: /** @type {Record<string, string>} */ ({}), thickness: 0.2, height: 3, side: 'right', footing: { width: 0.6, depth: 0.4, below: /** @type {number|null} */ (null) }, chain: /** @type {number[][]} */ ([]), drawn: /** @type {number[][]} */ ([]), picked: /** @type {number|null} */ (null), group: /** @type {Array<number|string>} */ ([]), ref: /** @type {number[]|null} */ (null), axis: /** @type {number[][]|null} */ (null), end: '', base: /** @type {number[]|null} */ (null), hover: /** @type {number[]|null} */ (null), typed: '', line: 'centre', guide: /** @type {number[][]|null} */ (null), pick: 0, pointer: /** @type {{x: number, y: number, ev: any}|null} */ (null), error: '',
        // The site's tools (K5): Terräng's area and cell, Skär terrängen's terrain, outline and level, Ny byggnad's and Befintlig
        // byggnad's fields, and Fastighetsgräns's kind and names; numbers that may be left empty are kept as their text.
        // Skär terrängen's slope or band round the level, the outline it ends at (Inom: '', a boundary's ref or 'drawn') and the
        // outlines whose ground stays (Behåll), in the project's plan, and which of them the next outline drawn or picked gives.
        terrain: { margin: 30, width: '', cell: 1, busy: false, note: '', from: 'heights', source: '' },
        cut: { id: '', from: 'draw', level: '', earthworks: false, shape: 'none', slope: 0.33, margin: 2, within: '', withinRing: /** @type {number[][]|null} */ (null), keep: /** @type {number[][][]} */ ([]), drawing: '' },
        building: { name: '', elevation: 0, rotation: 0 }, copyStoreys: /** @type {string[]} */ ([]), copy: { id: '', name: '', elevation: 0, rotation: 0, mirror: false },
        existing: { name: '', height: 6, top: '', base: '', status: 'EXISTING', own: true, roof: 'flat', eaves: '', ridge: 'long' }, plot: { kind: 'boundary', land_id: '', name: '' },
        // Trappa, Räcke and Tak (core 1.38.0), Bjälklag's slope, and an outline closed that waits for its direction's two clicks
        // (Tak's Peka ut, Bjälklag's slope): {tool, outline}; the first click is s.base.
        stair: { turn: 'straight', line: 'centre', width: 1, rise: '', max: 0.18, landing: '', rail: 'none', railHeight: 0.9, inset: 0.05, railStart: 'open', railEnd: 'open', name: '' },
        railing: { predefined: 'GUARDRAIL', height: 1.1, rail: 0.05, spacing: 1.2, panel: '', name: '' },
        roof: { shape: 'gable', by: 'pitch', top: '', found: 0, pitch: 30, overhang: 0.4, thickness: 0.25, base: '', dir: 'auto', direction: 0, lower: 60, break: '', ridge: 'auto', name: '', raise: false },
        slope: { kind: 'none', angle: 2, rise: 0.1, dir: 'pick', direction: 0, fall: 1, underside: 'level' },
        aim: /** @type {{tool: string, outline: number[][], drains?: number[][]}|null} */ (null),
        // Vägg's lean in degrees and whether it is drawn as an arc (its start, its end and a point on it), and Balk along a line of points (core 1.57.0).
        lean: 0, bend: 'straight', corner: 'auto', beamWay: 'line',
        // The sides of an outline drawn next, straight or arcs, and the marked wall that Vägg's become like (catalogue 1.73.0).
        sides: 'straight', like: /** @type {{id: any, name: string, thickness: number}|null} */ (null),
        // Rutnät (PLAN 27 d): the way, the name ('' for the next free one), where it lies and the other storeys it is referenced on,
        // a system's bays, spacings and turn, the direction of the next axis and the axes drawn one by one ({name, dir, pts}); and the
        // grid of the plan being changed: its id, GlobalId, name and plane in the storey's, and its axes as rows to change.
        gridDraw: { way: 'system', name: '', where: 'storey', also: /** @type {string[]} */ ([]), x_count: 4, x_spacing: 6, y_count: 3, y_spacing: 6, rotation: 0, dir: 'auto', axes: /** @type {Array<{name: string, dir: string, pts: number[][]}>} */ ([]),
          r_count: 3, r_spacing: 4, a_count: 8, a_step: 45, arc_start: '', arc_end: '', inner: '', outer: '' },
        gridEdit: /** @type {{grid: {id: any, guid: string, name: string, at: number[], angle: number}, rows: Array<{tag: string, name: string, dir: string, pts: number[][], dx: number, dy: number, remove: boolean, added: boolean, arc?: any}>}|null} */ (null),
        // The length and the angle locked with Enter (That Open's padlock, G5): the next point lies that far from the last, the
        // pointer or the click giving only the way; `field` is what the digits typed fill, the length or (after Tab) the angle.
        lock: /** @type {{length: number|null, angle: number|null}} */ ({ length: null, angle: null }), field: 'length',
        // The element chosen alone whose own tool is at work (F604 a): the tool started from the strip with it taken already, and
        // the strip goes back to its own tools when the step is made, with the element still chosen.
        ctx: /** @type {number|string|null} */ (null),
        // Redigera form (F604 a): the slab whose outline is edited, its corners now and as they were, the corner chosen, the corner
        // dragged and the outlines before each change (Ctrl+Z); `pending` the slab to edit once the plan the 3D view opened shows.
        shape: /** @type {{id: number|string, ring: number[][], from: string, sel: number, drag: {i: number, added: boolean}|null, past: number[][][]}|null} */ (null),
        pending: /** @type {number|string|null} */ (null), pendingType: '', asked: 0 };
      /** Urtag's start along the wall, as typed (empty: where clicked), and its name. */
      const recessAt = { at: '', name: '' };
      /** How many marked elements on other storeys the last tool chosen or storey changed let go of, for the prompt. */
      let dropped = 0;
      const el = h('div', { class: 'dm-stack-sm', 'data-model-tools': '' });
      /**
       * The tools as symbols for the view bar (F585 d), the options of the tool chosen for the inspector, the line at the bottom of
       * the view that says what to do next, and the types and templates (`library`) for the inspector's Klass och egenskaper.
       */
      const strip = h('div', { class: 'dm-model-tools-strip', 'data-model-tools-strip': '' });
      const optionsEl = h('div', { class: 'dm-model-tool-options dm-stack-sm', 'data-model-tools-options': '' });
      const promptEl = viewBar.keepClear(h('div', { class: 'dm-model-hint-line', 'data-model-tools-prompt': '' }));
      const libraryEl = h('div', { class: 'dm-stack-sm', 'data-model-tools-library': '' });
      /** The row of what is chosen or in hand, at the view's foot, where a finger points or the window is narrow (F878 a). */
      const near = nearRow.create({ changed: () => { if (mounted) render(); } });
      /** Whether the line is in the view's pane (mount) and the strip in the view bar, or all is in `el`. */
      let mounted = false;
      /** The steps Ångra took back that Gör om can make again, each a group made together ({name, args}), the last taken first. */
      const redone = /** @type {Array<Array<{name: string, args: any, apart?: boolean, app?: any}>>} */ ([]);
      /** The first element of the tools that matches, wherever it is drawn. @param {string} sel @returns {any} */
      const find = (sel) => el.querySelector(sel) || (mounted ? strip.querySelector(sel) || near.el.querySelector(sel) || optionsEl.querySelector(sel) || promptEl.querySelector(sel) || libraryEl.querySelector(sel) : null);
      /** Fästning: on or off (F3) and the kinds that count, kept between sessions. */
      const snapping = snapPrefs();
      /**
       * The snap's mark over the view (B-139): a sign of the kind at the point snapped to and its name beside it, as the CAD programs
       * show it, so that a person sees what the click will take before clicking.
       */
      const mark = h('div', { class: 'dm-snap-mark', 'data-model-snap-mark': '', hidden: true, 'aria-hidden': 'true' }, h('span', { class: 'dm-snap-mark-sign' }), h('span', { class: 'dm-snap-mark-name' }), h('span', { class: 'dm-snap-mark-dim', hidden: true }));
      /** The measures of the wall, door or window chosen, written in the view while no tool takes its clicks (P-910). */
      const gapsInView = gapMarks.create({ view: () => options.handle(), one: () => { const one = s.tool || s.shape || (options.byItself && options.byItself()) ? null : chosenOne(); return one && !one.formOn ? one : null; }, num: measureText.metres, shapeOf: options.shapeOf,
        plan: (one) => (options.planOf ? options.planOf(one.storey || (storey() ? keyOf(storey()) : '')) : null), ops: () => (options.pending ? options.pending() : []), world: (one, q) => fromStorey(frameFor(one.storey), q, 0.01),
        standing: (plan) => wallMover.standing(plan), move: (ids, d) => { const ok = wallMover.move(ids, d); render(); return ok; },
        add: (name, args, was) => { const ok = add(name, args, was); render(); return ok; } });
      /**
       * The mark in the view. A view that changes size (the window, a panel) hides it, since its point is elsewhere then; the next
       * move of the pointer shows it again. @param {HTMLElement} host
       */
      function putMark(host) {
        if (mark.parentElement === host) return;
        host.appendChild(mark);
        if (markSize) markSize.disconnect();
        let size = `${host.clientWidth}x${host.clientHeight}`;
        markSize = new ResizeObserver(() => {
          const now = `${host.clientWidth}x${host.clientHeight}`;
          if (now !== size) { size = now; mark.hidden = true; }
        });
        markSize.observe(host);
      }
      /** @type {ResizeObserver|null} */
      let markSize = null;
      /** The segments of the storey's plan for snapping in 3D, read once per storey. @type {{storey: string, segments: number[][][]}|null} */
      let planSegments = null;
      /** The corners snapped to last, which tracking starts from (P-540). */
      const seen = planTrack.memory();
      // With storeys in more than one building (K5's neighbours), the model's buildings in their order, each with its storeys from
      // the lowest: a storey of the first building is the one modelled on first (startStorey), not a neighbour's of the same height.
      const storeys = () => byBuilding((options.storeys() || []).filter((x) => x && x.name), options.buildings ? options.buildings() || [] : []);
      /** A storey as the tools and the steps name it: building/storey where storeys of two buildings share its name (K5). */
      const keyOf = (x) => storeyKey(x, storeys());
      const storey = () => { const list = storeys(); return list.find((x) => keyOf(x) === s.storey) || list.find((x) => x.name === s.storey) || startStorey(list); };
      /** The storey the steps go on, by the name the core takes (storeyKey). */
      const storeyArg = () => (storey() ? keyOf(storey()) : null);
      /** The model's roads, railways, bridges and harbours and their parts that say where they lie (options.facilities). */
      const facilities = () => (options.facilities ? options.facilities() || [] : []).filter((x) => x && x.guid && x.frame);
      /** The facility the tool's elements lie in: the one chosen, or in a model without storeys its first; null on a storey. */
      const facility = () => { if (!FACILITY.includes(s.tool)) return null; const list = facilities(); return list.find((x) => x.guid === s.facility) || (storeys().length ? null : list[0] || null); };
      /** Where a create_element step's element lies: the facility's GlobalId, or the storey. */
      const homeArg = () => { const x = facility(); return x ? x.guid : storeyArg(); };
      /** The facility whose own plan shows (its handle goes by the GlobalId), or null. */
      const shownHome = () => { const view = options.handle(); return view && view.drawn && view.name ? facilities().find((x) => x.guid === view.name) || null : null; };
      /** The key of the storey, or of the facility shown or drawn in, as the storey menu says it. */
      const storeyNow = () => { const at = shownHome() || facility(); return at ? at.guid : storey() ? keyOf(storey()) : s.storey; };
      const shownPlan = () => { const view = options.handle(); return !!(view && view.drawn); };
      /** The storey or the facility whose plan shows, as the storey menu's button says it; '' in 3D, where all of them show. */
      const planName = () => (!shownPlan() ? '' : shownHome() ? placeName(shownHome()) : String(options.handle().name || ''));
      /** The plane drawn in, by name: points drawn in one say nothing in another. */
      const planeKey = () => homeArg() || '';
      const frame = () => frameOf(facility() || storey());
      /** The storey's plan in the plane drawn in. @param {any} plan */
      const inPlane = (plan) => (facility() ? planFrom(plan, frameOf(storey()), frame()) : plan);
      /** The ref of the last step made here (Ny byggnad's building, for Ny våning). @type {string|null} */
      let lastRef = null;
      /** A point of the storey's plane in the project's coordinates [x, y], as the site's steps take them (K5). @param {number[]} q */
      const world = (q) => { const p = fromStorey(frame(), q); return [tidy(p[0]), tidy(p[1])]; };

      /**
       * How near, in metres on the storey's plane, REACH_PX pixels are at a point of the canvas: the reach follows the zoom, as in the
       * CAD programs; REACH when the view cannot say.
       */
      function reachAt(view, x, y, z) {
        const a = onPlane(view.rayIfc(x, y), z); const b = onPlane(view.rayIfc(x + REACH_PX, y), z);
        const d = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : NaN;
        return Number.isFinite(d) && d > 0 ? Math.min(5, Math.max(0.002, d)) : REACH;
      }
      /**
       * The elements on the storey the tools model on, by id: in plan those it draws (and the wholes of their parts), in 3D those of
       * the storey's plan as data/ifc-step reads it; null when neither can say, and then every element counts.
       * @returns {Set<any>|null}
       */
      function onStorey() {
        const view = options.handle();
        const at = shownHome(); const name = at ? at.guid : storey() ? keyOf(storey()) : '';
        const plan = options.planOf ? options.planOf(name) : null; const dims = ((plan && plan.dimensions) || []).map((x) => x.id);
        if (view && view.drawn && view.name === name) return new Set([...view.drawn(), ...dims]);
        if (!plan) return null;
        const out = new Set(dims);
        for (const x of [...(plan.axes || []), ...(plan.outlines || []), ...(plan.fills || [])]) { out.add(x.id); if (x.whole !== undefined && x.whole !== null) out.add(x.whole); }
        return out;
      }
      /**
       * The marked elements on the storey shown: one marked on another storey is left out, since the core refuses a step across
       * storeys (Sammansättning, Grundsula); a step of the change set (a ref) stays, as it was drawn on its storey.
       */
      function markedHere() {
        const marked = options.marked ? options.marked() || [] : [];
        const here = onStorey();
        // An assembly has no drawing of its own on the storey: Sammansättning takes it as it is marked (G528).
        const whole = (id) => s.tool === 'assembly' && !!options.isAssembly && options.isAssembly(id);
        return here ? marked.filter((id) => typeof id === 'string' || here.has(id) || here.has(Number(id)) || whole(id)) : marked.slice();
      }
      /**
       * What Sammansättning has taken after a click on an element (G528): the assembly it is a part of comes first, so that Lös upp has a
       * whole to dissolve; another click takes the part itself in its place, and one more nothing. @param {any} id @returns {any[]}
       */
      function takePart(id) {
        const has = (x) => s.group.some((m) => String(m) === String(x)); const without = (x) => s.group.filter((m) => String(m) !== String(x));
        if (has(id)) return without(id);
        const whole = options.assemblyOf ? options.assemblyOf(id) : null;
        return whole === null ? s.group.concat([id]) : has(whole) ? without(whole).concat([id]) : s.group.concat([whole]);
      }
      /** What has been marked elsewhere, as in Struktur, while Sammansättning is in hand: that is what it has taken (G528). */
      function follow() { if (s.tool === 'assembly') s.group = markedHere(); render(); }
      /**
       * When a tool is chosen or the storey changes: the marked on other storeys are let go of (options.setMarked), and the prompt
       * says how many; nothing marked elsewhere, nothing said.
       */
      function keepToStorey() {
        const marked = options.marked ? options.marked() || [] : [];
        const here = markedHere();
        dropped = marked.length - here.length;
        if (dropped > 0 && options.setMarked) options.setMarked(here);
      }
      /** The storey's segments for snapping in 3D (options.planOf: the plan data/ifc-step reads), in the storey's plane; the grid's as 3D draws it (options.gridOn). */
      function segmentsNow() {
        const name = storey() ? keyOf(storey()) : '';
        const own = helpLines.segments().map((ends) => planSnap.guidePiece(facility() ? ends.map((p) => toStorey(frame(), fromStorey(frameOf(storey()), p))) : ends));
        const key = `${name}|${planeKey()}`;
        if (planSegments && planSegments.storey === key) return planSegments.segments.concat(own);
        const plan = options.planOf ? options.planOf(name) : null;
        if (!plan || !D.has('viz/plan-snap')) return own;
        planSegments = { storey: key, segments: D.require('viz/plan-snap').segmentsOf(inPlane(Object.assign({}, plan, { grids: (plan.grids || []).filter((g) => !g.away && (!options.gridOn || options.gridOn())) }))) };
        return planSegments.segments.concat(own);
      }
      /** The step each point of `drawn` was given in: a point goes with its step, whoever takes that back. @type {WeakMap<any, any>} */
      const ties = new WeakMap();
      /** The points of the steps made here that still stand (G14). */
      function drawnNow() {
        const top = s.made[s.made.length - 1];
        s.drawn = s.drawn.filter((p) => { if (!ties.has(p)) { if (!top) return true; ties.set(p, top); } return s.made.includes(ties.get(p)); });
        return s.drawn;
      }
      /** Whether a point is one of a step made here; the end of a line given up is not. @param {number[]} q */
      const isMade = (q) => { const holds = (v) => Array.isArray(v) ? (typeof v[0] === 'number' ? v[0] === q[0] && v[1] === q[1] : v.some(holds)) : !!v && typeof v === 'object' && Object.values(v).some(holds); return s.made.some((m) => holds(m.args) || holds(m.end)); };
      /** The point of the storey's plane under a point of the canvas, snapped; null when the plane is not under it. */
      function pointAt(x, y, ev) {
        const view = options.handle();
        if (!view || !view.rayIfc) return null;
        const f = frame();
        const hit = onPlane(view.rayIfc(x, y), f.origin[2]);
        if (!hit) return null;
        const reach = reachAt(view, x, y, f.origin[2]);
        const points = (onPath() ? onPath().points() : []).concat(s.chain, s.measure, s.outline.map((p) => (p.length > 2 ? p.slice(0, 2) : p)), s.tool === 'grid' ? s.gridDraw.axes.flatMap((a) => a.pts) : []);
        const from = lastPoint();
        const targets = [];
        const kinds = s.tool === 'measure' ? Object.assign({}, snapping.kinds, NOT_MEASURED) : snapping.kinds;
        // Tab (G3) goes on to the next candidate while the pointer stays; a move of more than a few pixels starts from the first again.
        if (s.pick && s.pointer && Math.hypot(x - s.pointer.x, y - s.pointer.y) > 3) s.pick = 0;
        s.pointer = { x, y, ev };
        let count = 0;
        if (snapping.on && view.snapNear) {
          // In plan: the ends, crossings and middles of the axes and outlines near the pointer, a foot from the last point, a line.
          const near = view.snapNear(hit, reach, from ? fromStorey(f, from) : null, kinds, s.pick);
          if (near) { count = near.count || 1; targets.push(Object.assign({ at: toStorey(f, near.at), kind: near.kind }, near.from ? { from: near.from } : {}, near.base ? { base: toStorey(f, near.base) } : {})); }
        } else if (snapping.on) {
          // In 3D: the same targets from the storey's plan (its axes and the outlines of its elements), and the corner of the element
          // under the pointer.
          const segs = segmentsNow();
          const near = segs.length ? D.require('viz/plan-snap').near(segs, toStorey(f, hit), reach, from, kinds, s.pick) : null;
          if (near) { count = near.count || 1; targets.push(near); }
          const id = view.pickAt ? view.pickAt(x, y) : null;
          const corner = id && view.cornerNear && kinds.end && !s.pick ? view.cornerNear(id, hit, reach) : null;
          if (corner) points.push(toStorey(f, corner));
        }
        // Ortho (F8) keeps the line along the storey's axes, Shift at a multiple of 45°; with nothing else near, a point in line with a
        // corner drawn or passed is found from it (tracking).
        const ortho = ev && ev.shiftKey ? 45 : snapping.ortho && !boxing() ? 90 : 0;
        const here = planeKey();
        if (snapping.on && kinds.track && !targets.some((x) => !(from && ortho) || FIRM.has(x.kind))) { const found = planTrack.track(points.concat(drawnNow(), seen.of(here)), toStorey(f, hit), reach / 2, { from, step: ortho }); if (found) targets.push(found); }
        // A candidate Tab chose wins over the points drawn, which only the first look takes.
        const out = /** @type {any} */ (snap(toStorey(f, hit), { grid: s.grid, points: s.pick && targets.length ? [] : points, drawn: s.pick && targets.length ? [] : drawnNow(), targets, from, ortho, reach, off: !snapping.on, kinds }));
        if (s.pick && count > 1 && out.kind !== 'point' && targets.length && out.at[0] === tidy(targets[0].at[0]) && out.at[1] === tidy(targets[0].at[1])) out.of = { i: s.pick % count + 1, n: count };
        // A door or a window goes along its wall only (P-2014): the point snapped gives how far.
        const onWall = railedAt(out.at); if (onWall && (onWall[0] !== out.at[0] || onWall[1] !== out.at[1])) { out.at = onWall; out.kind = 'rail'; delete out.of; delete out.from; }
        // A length or an angle locked (G5): the point snapped gives only the way (or, with the angle alone, how far along it).
        const held = lockedAt(out.at);
        if (held) { out.at = held; out.kind = 'locked'; delete out.of; delete out.from; }
        // An extension's dashed line from the end it runs from (G3), drawn with the sketch.
        s.guide = out.bases ? out.bases.map((b) => [b, out.at]) : out.kind === 'ext' && out.base ? [[out.base, out.at]] : null;
        if (planTrack.CORNERS.has(out.kind)) seen.see(here, out.at);
        showSnap(out.kind);
        showMark(view, out, x, y, ev);
        return out.at;
      }
      /** A facility's name, or its class when it has none. @param {any} x */
      const placeName = (x) => String(x.name || x.type || x.guid);
      /** Hör till (P-763): the storey, or a road, a railway, a bridge, a harbour or a part of one, for the tools that can lie there; null for others. */
      function homeField() {
        const list = FACILITY.includes(s.tool) ? facilities() : [];
        if (!list.length) return null;
        const twin = (x) => list.some((y) => y !== x && placeName(y) === placeName(x)); const now = facility();
        const items = (storeys().length ? [{ value: '', label: t('model.edit.home.storey') }] : []).concat(list.map((x) => ({ value: x.guid, label: twin(x) ? `${placeName(x)} (${x.type})` : placeName(x) })));
        return basic.select(t('model.edit.home'), items, now ? now.guid : '', (v) => { finish(); s.facility = v; s.drawn = []; s.base = null; s.error = ''; drawSketch(); render(); followHome(); }, { inline: '', title: t('model.edit.home.tip'), 'data-model-tools-home': '' });
      }
      /** Whether Beklädnad goes in rooms: floors and ceilings, and a cladding on a room's walls (core 1.60.0). */
      const inRoom = () => s.covering.kind === 'FLOORING' || s.covering.kind === 'CEILING' || (s.covering.kind === 'CLADDING' && s.covering.on === 'room');
      /** What Beklädnad's kind goes on (G433): the word of its texts, and the classes. @returns {[string, RegExp]} */
      const coverHost = () => (inRoom() ? [s.covering.kind === 'CLADDING' ? 'room' : 'space', /^IfcSpace$/i] : s.covering.kind === 'CLADDING' ? ['wall', /^IfcWall/i] : ['slab', s.covering.kind === 'INSULATION' ? /^Ifc(Slab|Pipe|Duct|Flow)/i : /^IfcSlab/i]);
      /** Whether the kind goes on an element; one whose class the view cannot say is taken, and the core says. @param {any} id */
      const coverable = (id) => { const cls = classOfMoved(id); return !cls || coverHost()[1].test(cls); };
      /** Whether Mät takes its points on the elements in 3D (F622 a): chosen, and the view can find them. @param {any} view */
      const inSpace = (view) => s.tool === 'measure' && s.measureIn === 'space' && !!(view && view.snapIn3d);
      /** Whether what is measured now lies in space: not when the view shown is a plan, nor when the plan beside took the points. */
      const spaced = () => inSpace(options.handle()) && !s.measure.length;
      /**
       * Mät i 3D: what the pointer's point is on (a corner, an edge or a face of the element), under the tools and at the mark.
       * @param {any} view @param {number} x @param {number} y @param {any} [ev]
       */
      function showSnap3(view, x, y, ev) {
        const hit = s.hover3;
        const line = find('[data-model-tools-snap]');
        s.snapped = hit ? hit.kind + '3' : '';
        if (line) { line.setAttribute('data-model-tools-snap', s.snapped); line.textContent = hit ? t('model.edit.snap.' + hit.kind + '3') : ''; }
        const host = options.overlay ? options.overlay() : null;
        if (!host || !hit) { hideMark(); return; }
        putMark(host);
        const target = ev && ev.target && ev.target.getBoundingClientRect ? ev.target : null;
        const box = host.getBoundingClientRect(); const at = target ? target.getBoundingClientRect() : box;
        const px = view.screenOf ? view.screenOf(hit.at) : null;
        mark.style.left = `${Math.round(at.left - box.left + (px && Number.isFinite(px[0]) ? px[0] : x))}px`;
        mark.style.top = `${Math.round(at.top - box.top + (px && Number.isFinite(px[1]) ? px[1] : y))}px`;
        mark.setAttribute('data-model-snap-mark', hit.kind === 'corner' ? 'end' : hit.kind === 'edge' ? 'on' : 'free');
        mark.setAttribute('data-model-snap-on', 'element');
        const name = /** @type {HTMLElement} */ (mark.querySelector('.dm-snap-mark-name')); name.hidden = false; name.textContent = t('model.edit.snap.kind.' + hit.kind);
        const dim = /** @type {HTMLElement} */ (mark.querySelector('.dm-snap-mark-dim')); dim.textContent = ''; dim.hidden = true;
        mark.hidden = false;
      }
      /** What the last point snapped to, under the tools while one is chosen. @param {string} kind */
      function showSnap(kind) {
        s.snapped = kind || '';
        const line = find('[data-model-tools-snap]');
        if (!line) return;
        line.setAttribute('data-model-tools-snap', s.snapped);
        line.textContent = snapText();
      }
      /** What the point snapped to, in words. */
      const snapText = () => (!s.snapped ? '' : s.snapped === 'free' && s.tool === 'measure' ? t('model.edit.snap.free.measure') : t('model.edit.snap.' + s.snapped));
      /**
       * The mark at the point snapped to, over the view: its sign and name by the kind, placed where the point is on the canvas
       * (`screenOf`), else at the pointer. Hidden with no tool, no overlay, or the point free.
       * With more candidates than one (Tab, G3) the name says which of them it is.
       * @param {any} view @param {{at: number[], kind: string, from?: string, of?: {i: number, n: number}}|null} out @param {number} x @param {number} y @param {any} [ev]
       */
      function showMark(view, out, x, y, ev) {
        const host = options.overlay ? options.overlay() : null;
        if (!host || !out || !s.tool) { mark.hidden = true; return; }
        putMark(host);
        const target = ev && ev.target && ev.target.getBoundingClientRect ? ev.target : null;
        const box = host.getBoundingClientRect();
        const at = target ? target.getBoundingClientRect() : box;
        const px = view && view.screenOf ? view.screenOf(fromStorey(frame(), out.at)) : null;
        const sx = px && Number.isFinite(px[0]) ? px[0] : x; const sy = px && Number.isFinite(px[1]) ? px[1] : y;
        mark.style.left = `${Math.round(at.left - box.left + sx)}px`;
        mark.style.top = `${Math.round(at.top - box.top + sy)}px`;
        s.markOn = [at.left, at.top];
        mark.setAttribute('data-model-snap-mark', out.kind);
        mark.setAttribute('data-model-snap-on', out.from || '');
        // Locked, the padlock beside the measure says it: the word does not stand there too (G28).
        const name = /** @type {HTMLElement} */ (mark.querySelector('.dm-snap-mark-name')); name.hidden = out.kind === 'locked';
        name.textContent = name.hidden ? '' : out.of ? t('model.edit.snap.cycle', { name: snapName(out), i: out.of.i, n: out.of.n }) : snapName(out);
        showDim(out.at);
        mark.hidden = false;
        // At the view's right edge the names stand to the left of the point, or they would be cut off.
        mark.removeAttribute('data-left');
        const widest = Math.max(...Array.from(mark.querySelectorAll('.dm-snap-mark-name, .dm-snap-mark-dim'), (x) => x.getBoundingClientRect().right));
        mark.toggleAttribute('data-left', widest > Math.min(at.right, box.right));
      }
      /** The mark's name over the point and not under it where a label of the sketch stands (a station at the line under the pointer). @param {any} view @param {Array<{at: number[], text: string, aside?: boolean}>} labels */
      function clearName(view, labels) {
        mark.removeAttribute('data-up'); if (mark.hidden || !s.markOn || !view.screenOf) return;
        const name = mark.querySelector('.dm-snap-mark-name').getBoundingClientRect(); if (!name.width) return;
        const covered = labels.some((l) => { const p = l.aside ? null : view.screenOf(l.at); if (!p || !Number.isFinite(p[0])) return false; const [x, y] = [p[0] + s.markOn[0], p[1] + s.markOn[1]]; const wide = l.text.length * 4 + 6; return x + wide > name.left && x - wide < name.right && y + 11 > name.top && y - 11 < name.bottom; });
        mark.toggleAttribute('data-up', covered);
      }
      /**
       * The name of what a point snapped to, as at the pointer of the CAD programs (B-139): a corner or a face of an element's outline
       * (a wall's faces), a grid line, else the kind. @param {{kind: string, from?: string}} out
       */
      function snapName(out) {
        if (out.from === 'outline' && out.kind === 'end') return t('model.edit.snap.kind.corner');
        if (out.from === 'opening' && (out.kind === 'end' || out.kind === 'on')) return t('model.edit.snap.kind.opening');
        if (out.from === 'outline' && out.kind === 'on') return t('model.edit.snap.kind.face');
        if (out.from === 'guide' && out.kind === 'on') return t('model.edit.tool.guideline');
        if (out.from === 'grid' && out.kind === 'on') return t('model.edit.snap.kind.gridline');
        if (out.from === 'grid' && out.kind === 'cross') return t('model.edit.snap.kind.gridcross');
        return t('model.edit.snap.kind.' + out.kind);
      }
      /**
       * The length and the angle from the last point to the point at the pointer, beside the mark (the temporary dimension of the CAD
       * programs, G5), or the length being typed; nothing without a last point. @param {number[]|null} at
       */
      function showDim(at) {
        const dim = /** @type {HTMLElement} */ (mark.querySelector('.dm-snap-mark-dim'));
        const from = dimFrom();
        if (!from || !at) { dim.textContent = ''; dim.setAttribute('data-model-snap-typed', 'false'); dim.hidden = true; return; }
        const bent = s.typed === '' && !locking() ? curveTo(from, at) : null; const box = boxing();
        const length = bent ? bent.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - bent[i][0], p[1] - bent[i][1]), 0) : Math.hypot(at[0] - from[0], at[1] - from[1]);
        let angle = turning() ? turnOf(from, s.ref, at) : Math.atan2(at[1] - from[1], at[0] - from[0]) * 180 / Math.PI;
        if (angle < 0 && !turning()) angle += 360;
        const shown = { length: i18n.formatNumber(Math.round(length * 1000) / 1000), angle: i18n.formatNumber(Math.round(angle * 10) / 10) };
        if (box) { shown.length = i18n.formatNumber(tidy(Math.abs(at[0] - from[0]))); shown.angle = i18n.formatNumber(tidy(Math.abs(at[1] - from[1]))); }
        // The field being typed in shows its digits where its value stands (That Open: the length becomes a field at the rubber band).
        if (s.typed !== '') shown[s.field] = s.typed + '|';
        const locked = locking();
        dim.replaceChildren(...(locked ? [icons.icon('lock', 12)] : []), document.createTextNode(t(turning() ? 'model.edit.dim.turn' : box ? 'model.edit.dim.box' : bent ? 'model.edit.dim.along' : 'model.edit.dim', shown)));
        dim.setAttribute('data-model-snap-typed', s.typed !== '' ? 'true' : locked ? 'locked' : 'false');
        dim.hidden = false;
      }
      /** Whether a length or an angle is locked (G5). */
      const locking = () => s.lock.length !== null || s.lock.angle !== null;
      /** Whether Vägg's rectangle waits for its opposite corner: then the two fields are its sides along the storey's X and Y (P-980). */
      const boxing = () => s.tool === 'wall' && s.bend === 'rectangle' && s.chain.length === 1;
      /** Whether Vrid waits for its last point: then what is typed is the angle to turn by, counter-clockwise, and the length says nothing. */
      const turning = () => s.tool === 'rotate' && !!s.base && !!s.ref;
      /** The way Vrid turns from, in degrees; 0 for every other tool, whose angles count from the storey's X axis. */
      const turnedFrom = () => (turning() ? Math.atan2(s.ref[1] - s.base[1], s.ref[0] - s.base[0]) * 180 / Math.PI : 0);
      /** Lets go of the length and the angle locked and of the digits typed. */
      function unlock() { s.lock = { length: null, angle: null }; s.field = turning() ? 'angle' : 'length'; s.typed = ''; }
      /** The way what Flytta, Kopiera or Upprepa has taken can go once its first point is given: along the wall of a door or a window; null for what goes freely. @returns {number[]|null} */
      const railNow = () => (RAILED.includes(s.tool) && s.base && Array.isArray(s.rail) ? s.rail : null);
      /** The point along that wall nearest one given; null when what is taken goes freely. @param {number[]} q @returns {number[]|null} */
      function railedAt(q) {
        const rail = railNow(); if (!rail) return null;
        const d = wallMover.railed(rail, [q[0] - s.base[0], q[1] - s.base[1]]); return [tidy(s.base[0] + d[0]), tidy(s.base[1] + d[1])];
      }
      /**
       * Where a point lies with the length or the angle locked (G5): from the last point (dimFrom), along the locked angle or toward
       * the point given, at the locked length or as far along the locked angle as the point given reaches; null with nothing locked.
       * @param {number[]} q @returns {number[]|null}
       */
      function lockedAt(q) {
        const from = dimFrom();
        if (!from || !locking()) return null;
        if (boxing()) { const side = (i, v) => tidy(from[i] + (v === null ? q[i] - from[i] : q[i] < from[i] ? -v : v)); return [side(0, s.lock.length), side(1, s.lock.angle)]; }
        let u; const rail = railNow();
        // Along a door's wall the angle, as the pointer, says only which way.
        if (rail) { const a = s.lock.angle * Math.PI / 180; const w = s.lock.angle !== null ? [Math.cos(a), Math.sin(a)] : [q[0] - from[0], q[1] - from[1]]; const back = w[0] * rail[0] + w[1] * rail[1] < -1e-9; const l = s.lock.length !== null ? s.lock.length : Math.abs(wallMover.runOf(rail, [q[0] - from[0], q[1] - from[1]])); return rail.map((v, i) => tidy(from[i] + v * (back ? -l : l))); }
        const cut = s.tool === 'split' && s.axis ? s.axis[from === s.axis[0] ? s.axis.length - 1 : 0] : null;
        if (cut) { const l = Math.hypot(cut[0] - from[0], cut[1] - from[1]) || 1; u = [(cut[0] - from[0]) / l, (cut[1] - from[1]) / l]; } else if (s.lock.angle !== null) { const a = (s.lock.angle + turnedFrom()) * Math.PI / 180; u = [Math.cos(a), Math.sin(a)]; } else {
          const d = Math.hypot(q[0] - from[0], q[1] - from[1]);
          u = d > 1e-9 ? [(q[0] - from[0]) / d, (q[1] - from[1]) / d] : [1, 0];
        }
        const length = s.lock.length !== null ? s.lock.length : turning() ? Math.hypot(s.ref[0] - from[0], s.ref[1] - from[1]) : Math.max(0, (q[0] - from[0]) * u[0] + (q[1] - from[1]) * u[1]);
        return [tidy(from[0] + u[0] * length), tidy(from[1] + u[1] * length)];
      }
      /**
       * A length typed while a tool has a last point (G5, That Open's padlock): the digits and a decimal comma or point gather in the
       * field at the rubber band, Backspace takes one back and Enter places the point that far toward the pointer (P-980; with the
       * pointer still at the last point the length is locked, and Enter again places it); Tab locks the length, shown by its lock, so
       * that a click gives only the way, and goes over to the angle, in degrees counter-clockwise from the storey's X axis, and back; Backspace with nothing typed lets go of the lock, Esc of the digits.
       * True when the key was the length's. @param {KeyboardEvent} ev
       */
      function typeLength(ev) {
        if (!POINTED.includes(s.tool) || !dimFrom() || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
        const k = ev.key;
        const typing = s.typed !== '';
        /** The digits typed into the field they fill; false (with the error said) when they are no number for it. */
        const commit = () => {
          if (!typing) return true;
          const metres = s.field === 'length' || boxing(); const v = metres ? measureText.metres(s.typed) : measureText.number(s.typed);
          s.typed = '';
          if (metres ? !(v > 0) : !Number.isFinite(v)) { s.error = t('model.edit.exact.err.number'); return false; }
          s.error = '';
          s.lock[s.field] = !metres ? ((v % 360) + 360) % 360 : v;
          return true;
        };
        // A sum, and a length's unit, once a digit stands (P-539: 2,4+0,6 or 2400 mm).
        const more = typing && (/^[-+*/]$/.test(k) || ((s.field === 'length' || boxing()) && /^[mcd]$/i.test(k)));
        if (/^[0-9]$/.test(k) || ((k === ',' || k === '.') && !/[.,]\d*$/.test(s.typed)) || (k === '-' && !typing && s.field === 'angle' && !boxing()) || more) s.typed += k.toLowerCase();
        else if (k === 'Backspace' && typing) s.typed = s.typed.slice(0, -1);
        else if (k === 'Backspace' && locking()) unlock();
        else if (k === 'Escape' && typing) s.typed = '';
        else if (k === 'Escape' && locking()) unlock();
        else if (k === 'Tab' && !ev.shiftKey && (typing || locking())) { commit(); s.field = turning() || (s.field === 'length' && !(s.tool === 'split' && s.axis)) ? 'angle' : 'length'; }
        else if (k === 'Enter' && (typing || locking())) {
          const from = /** @type {number[]} */ (dimFrom()); const aimed = !!s.hover && (s.hover[0] !== from[0] || s.hover[1] !== from[1]);
          if (commit() && (aimed || !typing || (s.tool === 'split' && !!s.axis))) { place(/** @type {number[]} */ (lockedAt(aimed ? s.hover : [from[0] + 1, from[1] + (boxing() ? 1 : 0)]))); return stop(ev); }
        } else return false;
        // The point at the pointer follows the lock at once, without waiting for the pointer to move.
        if (s.pointer) s.hover = pointAt(s.pointer.x, s.pointer.y, s.pointer.ev);
        else if (s.hover) s.hover = lockedAt(s.hover) || s.hover;
        drawSketch();
        showDim(s.hover);
        showCard();
        return stop(ev);
      }
      /** A key the tools took: the view's own keys (1–7 choose standard views) never see it. @param {KeyboardEvent} ev */
      function stop(ev) { ev.preventDefault(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); return true; }
      /**
       * Backspace with nothing typed and nothing locked (Archicad): the last point given goes. A chain of walls or room bounds takes
       * its last step back (Ångra steg), an outline, a path or a measurement its last corner, a tool of two points its first one.
       * True when there was a point to take. @param {KeyboardEvent} ev
       */
      function dropPoint(ev) {
        if (ev.key !== 'Backspace' || ev.ctrlKey || ev.metaKey || ev.altKey || !s.tool) return false;
        if ((s.tool === 'wall' || s.outline.length || s.tool === 'propertyline') && s.base) { s.base = null; drawSketch(); render(); return stop(ev); }
        if (s.aim && s.aim.drains && s.aim.drains.length) { s.aim.drains.pop(); drawSketch(); render(); return stop(ev); }
        if ((s.tool === 'wall' && s.line === 'centre') || s.tool === 'separator') {
          if (s.chain.length > 1) { undo(); return stop(ev); }
          if (s.chain.length === 1) { s.chain = []; drawSketch(); render(); return stop(ev); }
          return false;
        }
        if (s.tool === 'grid') {
          // Rutnät: an axis's start, else the last axis drawn (or added to the grid being changed).
          const rows = s.gridEdit ? s.gridEdit.rows : s.gridDraw.axes;
          const i = s.gridEdit ? rows.map((r) => !!r.added).lastIndexOf(true) : rows.length - 1;
          if (s.base) s.base = null; else if (i >= 0) rows.splice(i, 1); else return false;
          drawSketch(); render(); return stop(ev);
        }
        const list = s.outline.length ? s.outline : s.measure.length && s.tool === 'measure' ? s.measure : s.chain.length ? s.chain : null;
        if (list) { popped(list); drawSketch(); render(); return stop(ev); }
        if (s.tool === 'rotate' && s.ref) { s.ref = null; drawSketch(); render(); return stop(ev); }
        if (s.base && (s.aim || ['beam', 'stair', ...buildTools.LINED, ...TRANSFORMS].includes(s.tool))) { s.base = null; drawSketch(); render(); return stop(ev); }
        return false;
      }
      /**
       * Ångra steg pressed while an outline, a path or a measurement is being drawn takes its last point back, as Backspace does: a
       * tablet has no Backspace, and the step before the drawing is not what the person means. True when there was a point to take.
       */
      function dropLastPoint() {
        const list = s.outline.length ? s.outline : s.tool === 'measure' && s.measure.length ? s.measure : (alongLine() || ['railing', 'propertyline'].includes(s.tool)) && s.chain.length ? s.chain : null;
        if (!list) return false;
        if ((s.outline.length || s.tool === 'propertyline') && s.base) s.base = null; else popped(list);
        s.error = ''; drawSketch(); render();
        return true;
      }
      /** A list of points without its last one; the side that went to it is no arc any more. @param {number[][]} list */
      function popped(list) { list.pop(); const p = list[list.length - 1]; if (p && p.length > 2 && (list === s.outline || s.tool === 'propertyline')) list[list.length - 1] = p.slice(0, 2); }
      const hideMark = () => { mark.hidden = true; };
      /** Fästning on or off (F3), kept for the next session. */
      function toggleSnapping() { snapping.on = !snapping.on; keepSnapPrefs(snapping); render(); }
      /** Ortho on or off (F8), kept likewise. */
      function toggleOrtho() { snapping.ortho = !snapping.ortho; keepSnapPrefs(snapping); if (s.pointer && s.hover) { s.hover = pointAt(s.pointer.x, s.pointer.y, s.pointer.ev); drawSketch(); } render(); }
      /** One kind of Fästning on or off. @param {string} kind */
      function toggleKind(kind) { snapping.kinds[kind] = !snapping.kinds[kind]; keepSnapPrefs(snapping); render(); }
      /** The sketch over the model: the chain of walls, the line to the pointer and the handles. */
      function drawSketch() {
        const view = options.handle();
        if (!view || !view.setSketch) return;
        const f = frame();
        const w = (q) => fromStorey(f, q, 0.01);
        const lines = []; const handles = [];
        if (s.tool === 'propertyline' && s.chain.length && (s.base || arcs.curved(s.chain))) {
          lines.push(arcs.chords(s.chain, false).map(w)); const last = s.chain[s.chain.length - 1];
          if (s.base) lines.push((s.hover ? arcs.points(last, s.hover, s.base) : [last, s.base]).map(w)); else if (s.hover) lines.push([w(last), w(s.hover)]);
          for (const q of s.chain) handles.push(w(q));
        } else if (s.chain.length && onPath() && onPath().dots) {
          for (const q of onPath().dots()) handles.push(fromStorey(f, q, q[2]));  // each point at its own height; the tool's own sketch says how they go together
        } else if (s.chain.length) {
          // Along a curved wall the tool's own sketch shows the way; the straight line between the points is not drawn there.
          const pts = s.hover && !(onPath() && onPath().proposed()) ? s.chain.concat([s.hover]) : s.chain; let run = [pts[0]];
          for (let i = 1; i < pts.length; i++) { if (curveTo(pts[i - 1], pts[i])) { if (run.length > 1) lines.push(run.map(w)); run = []; } run.push(pts[i]); }
          if (run.length > 1 || pts.length === 1) lines.push(run.map(w));
          for (const q of s.chain) handles.push(w(q));
          if (boxing() && s.hover) { lines.length = 0; const ring = boxOf(s.chain[0], s.hover); lines.push(ring.concat([ring[0]]).map(w)); }
        }
        if (s.ref && s.base) { handles.push(w(s.ref)); lines.push([w(s.base), w(s.ref)]); }  // Vrid: the line turned from
        if (s.axis) for (const q of [s.axis[0], s.axis[s.axis.length - 1]]) handles.push(w(q));  // Ändpunkter: the wall's ends
        const bowed = cornersNow().length && s.base ? cornersNow()[cornersNow().length - 1] : null;
        if (s.base) {
          handles.push(w(s.base));
          if (s.hover && s.tool === 'mirror') { const d = [s.hover[0] - s.base[0], s.hover[1] - s.base[1]]; lines.push([w([s.base[0] - d[0], s.base[1] - d[1]]), w([s.hover[0] + d[0], s.hover[1] + d[1]])]); }
          else if (s.hover && !bowed && !(s.tool === 'split' && s.ref)) lines.push([w(s.base), w(s.hover)]);
        }
        if (s.aim) { const ring = arcs.chords(s.aim.outline); lines.push(ring.concat([ring[0]]).map(w)); }  // the outline whose direction is pointed out
        if (s.aim && s.aim.drains) for (const q of s.aim.drains) handles.push(w(q));
        if (s.outline.length) {
          lines.push(arcs.chords(s.outline, false).map(w));
          // The arc by the pointer to the end clicked, as the side will be.
          if (bowed && s.base) lines.push((s.hover ? arcs.points(bowed, s.hover, s.base) : [bowed, s.base]).map(w));
          else if (s.hover) lines.push([w(s.outline[s.outline.length - 1]), w(s.hover), w(s.outline[0])]);
          for (const q of s.outline) handles.push(w(q));
        }
        // Skär terrängen's Inom and Behåll (core 1.35.0), closed, so that a person sees what bounds the band before cutting.
        if (s.tool === 'cutterrain' && s.cut.shape !== 'none') {
          const ring = withinRing();
          for (const r of (ring ? [ring] : []).concat(s.cut.keep)) lines.push(r.concat([r[0]]).map((p) => w(toStorey(f, p))));
        }
        // Measurements finished with Klar stay drawn, in the model's own coordinates, until another tool is chosen.
        for (const chain of s.kept) { lines.push(chain.map((p) => [p[0], p[1], p[2] + 0.01])); for (const p of chain) handles.push([p[0], p[1], p[2] + 0.01]); }
        if (s.measure.length) {
          lines.push(s.measure.map(w));
          if (s.hover) lines.push([w(s.measure[s.measure.length - 1]), w(s.hover)]);
          for (const q of s.measure) handles.push(w(q));
        }
        if (s.measure3.length) {
          // Mät i 3D: the chain in the model's own coordinates, to the pointer's point on the element.
          lines.push(s.measure3.map((p) => p.slice()));
          if (s.hover3) lines.push([s.measure3[s.measure3.length - 1].slice(), s.hover3.at.slice()]);
          for (const p of s.measure3) handles.push(p.slice());
        }
        if (s.hover3 && s.tool === 'measure' && s.measureIn === 'space') handles.push(s.hover3.at.slice());
        if (s.hover) handles.push(w(s.hover));
        // Mät's dimensions in the drawing: each stretch's length at its middle and, with more than one, the chain's sum at its end.
        const labels = [];
        if (s.tool === 'measure') {
          const live = measurePoints();
          const chain = live.length >= 2 ? [spaced() ? live : live.map(w)] : [];
          for (const c of s.kept.concat(chain)) labels.push(...dimsOf(c));
        }
        // Rutnät: the axes as they will be (a system at the pointer, those drawn, a grid's changed), each tagged at its start.
        if (s.tool === 'grid') for (const x of gridSketch()) { lines.push(x.pts.map(w)); labels.push({ at: w(x.pts[0]), text: x.name }); }
        for (const x of extra.sketch().concat(stairSketch(), forms.sketch(), setbacks.sketch(), handrail.sketch())) { const at = x.high ? (p) => fromStorey(f, p, p[2]) : w; lines.push(x.pts.map(at)); if (x.label) labels.push({ at: at(x.at), text: x.label, aside: !!s.hover && Math.hypot(x.at[0] - s.hover[0], x.at[1] - s.hover[1]) < 1e-6 }); }  // Glasfasad's fields, Ramp's outline
        // Redigera form (F604 a): the outline as it is now, a handle at each corner, a smaller one in the middle of each side (dragged,
        // a corner) and the corner chosen as the wall's handles are drawn.
        const mids = []; const chosen = [];
        if (s.tool === 'shape' && s.shape) {
          const r = s.shape.ring;
          for (const { ring } of s.shape.rings) { lines.push(ring.concat([ring[0]]).map(w)); ring.forEach((q, i) => { handles.push(w(q)); mids.push(w(midOf(q, ring[(i + 1) % ring.length]))); }); }
          for (const hole of s.shape.voids) lines.push(hole.concat([hole[0]]).map(w));
          if (s.shape.sel >= 0 && r[s.shape.sel]) chosen.push(w(r[s.shape.sel]));
        }
        view.setSketch({ lines, handles, guides: s.hover && s.guide ? s.guide.map((g) => g.map(w)).concat(helpLines.sketch().map((g) => g.map(w))) : helpLines.sketch().map((g) => g.map(w)), mids, chosen, labels });
        clearName(view, labels);
        showMeasure();
      }
      /**
       * Mät (phase 2 h): the last stretch (to the pointer while it moves), the chain's length with it, and the stretch's ΔX and ΔY in
       * the storey's plane; nothing goes into the change set. @returns {{segment: number, total: number, dx: number, dy: number}|null}
       */
      function measured() {
        const pts = measurePoints();
        if (pts.length < 2) return null;
        if (spaced()) {
          // Mät i 3D (F622 a): the stretch in space, its length in plan, the height between its ends and its slope.
          const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
          let sum = 0;
          for (let i = 1; i < pts.length; i++) sum += len(pts[i - 1], pts[i]);
          const a = pts[pts.length - 2]; const b = pts[pts.length - 1];
          const plan = Math.hypot(b[0] - a[0], b[1] - a[1]); const dz = (b[2] || 0) - (a[2] || 0);
          return { segment: len(a, b), total: sum, dx: b[0] - a[0], dy: b[1] - a[1], plan, dz, slope: plan > 1e-9 ? Math.atan2(Math.abs(dz), plan) * 180 / Math.PI : (Math.abs(dz) > 1e-9 ? 90 : 0) };
        }
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const a = pts[pts.length - 2]; const b = pts[pts.length - 1];
        return { segment: Math.hypot(b[0] - a[0], b[1] - a[1]), total, dx: b[0] - a[0], dy: b[1] - a[1] };
      }
      const mm = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000);
      /**
       * The points measured, with the pointer's as the last while it is elsewhere than the last point clicked (just after a click it
       * lies on it, and the stretch would read 0). @returns {number[][]}
       */
      function measurePoints() {
        if (spaced()) {
          const end = s.measure3[s.measure3.length - 1]; const h3 = s.hover3 && s.hover3.at;
          const away3 = h3 && end && Math.hypot(h3[0] - end[0], h3[1] - end[1], (h3[2] || 0) - (end[2] || 0)) > 1e-9;
          return away3 ? s.measure3.concat([h3]) : s.measure3;
        }
        const last = s.measure[s.measure.length - 1];
        const away = s.hover && last && Math.hypot(s.hover[0] - last[0], s.hover[1] - last[1]) > 1e-9;
        return away ? s.measure.concat([s.hover]) : s.measure;
      }
      /**
       * A chain's dimensions in the model's own coordinates: each stretch's length at its middle and, with two stretches or more,
       * the sum at its end. @param {number[][]} chain @returns {Array<{at: number[], text: string, total?: boolean}>}
       */
      function dimsOf(chain) {
        const out = []; let sum = 0;
        for (let i = 1; i < chain.length; i++) {
          const a = chain[i - 1]; const b = chain[i];
          const d = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
          sum += d;
          if (d > 1e-6) out.push({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ((a[2] || 0) + (b[2] || 0)) / 2], text: t('model.edit.measure.dim', { value: mm(d) }) });
        }
        if (chain.length > 2) out.push({ at: chain[chain.length - 1].slice(), text: t('model.edit.measure.sum', { value: mm(sum) }), total: true });
        return out;
      }
      /** The measurement under the tools and in the inspector, without drawing the bar anew. */
      function showMeasure() {
        const line = find('[data-model-tools-measure]');
        const table = /** @type {any} */ (find('[data-model-tools-measure-table]'));
        const short = /** @type {any} */ (find('[data-model-tools-measure-short]'));
        if (!line && !table) return;
        const m = measured();
        if (short) short.items = [{ label: t('model.edit.measure.segment'), value: m ? t('model.edit.measure.dim', { value: mm(m.segment) }) : '–' }];
        // The last point's distance to the nearest grid line (stomlinje), where the plan has a grid.
        const view = options.handle();
        const p = s.hover || s.measure[s.measure.length - 1];
        const g = p && !spaced() && view && view.gridNear ? view.gridNear(fromStorey(frame(), p)) : null;
        const deg = (v) => i18n.formatNumber(Math.round(v * 10) / 10);
        if (line) {
          // The line has room for the stretch and the chain, as the drawing writes them; the rest stands in the inspector, and in the tip.
          const say = (/** @type {string} */ key, /** @type {number} */ v) => t(key, { value: mm(v) }); const grid = g ? t('model.edit.measure.grid', { distance: mm(g.distance), tag: g.tag || '–' }) : '';
          line.textContent = !m ? grid : [say('model.edit.measure.dim', m.segment), spaced() ? `ΔZ ${say('model.edit.measure.dim', m.dz)}` : '', Math.abs(m.total - m.segment) > 5e-4 ? say('model.edit.measure.sum', m.total) : ''].filter(Boolean).join(' · ');
          const all = !m ? '' : spaced() ? t('model.edit.measure.result3', { segment: mm(m.segment), plan: mm(m.plan), dz: mm(m.dz), slope: deg(m.slope) }) : [t('model.edit.measure.result', { segment: mm(m.segment), total: mm(m.total), dx: mm(m.dx), dy: mm(m.dy) }), grid].filter(Boolean).join(' · ');
          if (all) line.setAttribute('data-tip', all); else line.removeAttribute('data-tip');
        }
        if (table) {
          const metres = (v) => t('model.edit.measure.dim', { value: mm(v) });
          table.items = spaced() ? [
            { label: t('model.edit.measure.segment'), value: m ? metres(m.segment) : '–' },
            { label: t('model.edit.measure.total'), value: m ? metres(m.total) : '–' },
            { label: t('model.edit.measure.plan'), value: m ? metres(m.plan) : '–' },
            { label: 'ΔZ', value: m ? metres(m.dz) : '–' },
            { label: t('model.edit.measure.slope'), value: m ? t('model.edit.measure.degrees', { value: deg(m.slope) }) : '–' },
          ] : [
            { label: t('model.edit.measure.segment'), value: m ? metres(m.segment) : '–' },
            { label: t('model.edit.measure.total'), value: m ? metres(m.total) : '–' },
            { label: 'ΔX', value: m ? metres(m.dx) : '–' },
            { label: 'ΔY', value: m ? metres(m.dy) : '–' },
            g ? { label: t('model.edit.measure.gridline', { tag: g.tag || '–' }), value: metres(g.distance) } : null,
          ].filter(Boolean);
          table.setAttribute('data-model-tools-measure-table', m ? 'measured' : 'empty');
        }
      }
      /** What a small window has of Mät under the tool's own Fler alternativ. @type {HTMLElement[]} */ let measureRest = [];
      /**
       * Mät's own part of the inspector: the measurement as it is now (the stretch, the chain, ΔX and ΔY, the distance to a grid
       * line), Behåll that keeps it drawn (as Klar does) and Rensa that lets go of all. @returns {HTMLElement[]}
       */
      function measureFields() {
        measureRest = [];
        const table = h('dm-kv', { 'data-model-tools-measure-table': 'empty' });
        const kept = s.kept.length;
        const view = options.handle();
        // I planen or I 3D (F622 a): in 3D only where the view can find a point on an element (the 3D view, not the plan).
        const where = view && view.snapIn3d ? basic.select(t('model.edit.measure.in'), [{ value: 'plan', label: t('model.edit.measure.in.plan') }, { value: 'space', label: t('model.edit.measure.in.space') }], s.measureIn,
          (v) => { s.measureIn = v === 'space' ? 'space' : 'plan'; s.measure = []; s.measure3 = []; s.hover = null; s.hover3 = null; hideMark(); drawSketch(); render(); },
          { inline: '', title: t('model.edit.measure.in.tip'), 'data-model-measure-in': '' }) : null;
        const taking = s.measure.length + s.measure3.length;
        // On a tablet or a phone the panel lies over what is measured: the stretch alone, with the rest under Fler alternativ (P-2398).
        const small = matchMedia('(pointer: coarse), (max-width: 1099px)').matches;
        const short = small ? h('dm-kv', { 'data-model-tools-measure-short': '' }) : null;
        const buttons = h('div', { class: 'dm-row-wrap' },
          s.measure.length >= 2 || s.measure3.length >= 2 ? basic.button({ label: t('model.edit.measure.keep'), icon: 'check', size: 'sm', title: t('model.edit.measure.keep.tip'), 'data-model-measure-keep': '', onClick: () => finish() }) : null,
          kept || taking ? basic.button({ label: t('model.edit.measure.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.edit.measure.clear.tip'), 'data-model-measure-clear': '', onClick: clearMeasures }) : null);
        const keeps = kept ? h('p', { class: 'dm-help dm-xs', 'data-model-measure-kept': String(kept), text: t('model.edit.measure.kept', { n: kept }) }) : null;
        if (!small) return [where, table, buttons, keeps, ...dimensionFields()].filter(Boolean);
        measureRest = [h('div', { class: 'dm-stack-sm', 'data-model-tools-measure-more': '' }, where, table, ...dimensionFields())];
        return [short, buttons, keeps].filter(Boolean);
      }
      /** A measurement's points as its step has them. @param {number[][]} chain */
      const dimensionPoints = (chain) => chain.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6));
      /**
       * A measurement whose step was taken back or rejected is not in the model, and can be added again (P-1626); one whose step has been
       * approved is. `written` holds which. The steps are let go as they are approved, before `approved` is told.
       */
      function checkWritten() {
        if (!options.ops) return;
        const waits = new Set((options.ops() || []).filter((op) => op.tool === 'create_dimension').map((op) => JSON.stringify(op.points)));
        for (const [chain, how] of s.written) if (how === 'step' && !waits.has(JSON.stringify(dimensionPoints(chain)))) { if (options.approving && options.approving()) s.written.set(chain, 'model'); else s.written.delete(chain); }
      }
      /** The change set has been approved: the measurements added by it are in the model. */
      function approved() { for (const chain of s.written.keys()) s.written.set(chain, 'model'); }
      /** The measurements not yet written into the model: those kept and the one being taken, in the model's own coordinates. */
      function unwritten() {
        const f = frame();
        const now = s.measure.length >= 2 ? [s.measure.map((q) => fromStorey(f, q))] : s.measure3.length >= 2 ? [s.measure3.map((p) => p.slice())] : [];
        return s.kept.filter((c) => !s.written.has(c)).concat(now);
      }
      /**
       * Lägg in i modellen (F623 a, core 1.47.0): every measurement not yet written becomes a dimension in the model, an IfcAnnotation
       * DIMENSION on the storey (create_dimension), a step of the change set; the measurement stays drawn in the view.
       * @returns {Array<HTMLElement|null>}
       */
      function dimensionFields() {
        if (typeof writeTools.has !== 'function' || !writeTools.has('create_dimension')) return [];
        checkWritten(); const chains = unwritten();
        const written = s.written.size;
        return [chains.length === 1 && storeyArg() ? textField(t('model.edit.measure.name'), Object.assign(s, { measureName: s.measureName || '' }), 'measureName', { title: t('model.edit.measure.name.new'), 'data-model-measure-name': '' }) : null,
          chains.length && storeyArg() ? basic.button({ label: t('model.edit.measure.write'), icon: 'plus', size: 'sm', title: t('model.edit.measure.write.tip'), 'data-model-measure-write': String(chains.length), onClick: writeDimensions }) : null,
          written ? h('p', { class: 'dm-help dm-xs', 'data-model-measure-written': String(written), text: t('model.edit.measure.written', { n: written }) }) : null];
      }
      /** The name of a dimension chosen in the view (P-477), changed as one step. @param {any} one */
      function dimensionName(one) {
        const input = /** @type {any} */ (h('dm-input', { label: t(one.points ? 'model.edit.survey.name' : one.line ? 'model.edit.spaceline.name' : one.plot ? 'model.edit.propertyline.name' : 'model.edit.measure.name'), value: one.name || '', inline: '', title: t(one.points ? 'model.edit.survey.one.tip' : one.line ? 'model.edit.spaceline.name.tip' : one.plot ? 'model.edit.propertyline.name.tip' : 'model.edit.measure.name.tip'), 'data-model-dimension-name': '' }));
        input.addEventListener('change', () => { const name = String(input.value || '').trim(); if (name && name !== one.name && add('edit_element', { id: one.id, name })) { one.name = name; render(); } });
        return input;
      }
      /** A dimension of the model once more, moved by d in the storey's plane and turned as Kopiera's Vinkel says (P-651): the core copies no annotation. */
      function copyDimension(dim, d) {
        const f = frame(); const a = (s.copyAngle || 0) * Math.PI / 180; const [bx, by] = s.base;
        const points = dim.points.map((p) => { const [x, y] = toStorey(f, p); const w = fromStorey(f, [bx + d[0] + (x - bx) * Math.cos(a) - (y - by) * Math.sin(a), by + d[1] + (x - bx) * Math.sin(a) + (y - by) * Math.cos(a)]); return [tidy(w[0]), tidy(w[1]), p[2] || 0]; });
        add('create_dimension', { container: dim.storey || storeyArg(), points, name: dim.name || null, description: null });
      }
      /** Writes the measurements not yet written as dimensions on the storey, each one step; one refused stops the rest. */
      function writeDimensions() {
        if (s.measure.length >= 2 || s.measure3.length >= 2) finish();
        const container = storeyArg(); const one = unwritten().length === 1;
        for (const chain of s.kept.filter((c) => !s.written.has(c))) {
          const points = dimensionPoints(chain);
          if (!add('create_dimension', { container, points, name: one ? (s.measureName || '').trim() || null : null, description: null })) break;
          s.written.set(chain, 'step'); s.measureName = '';
        }
        render();
      }
      /** Lets go of the measurement being taken and those kept. */
      function clearMeasures() {
        s.measure = []; s.kept = []; s.measure3 = []; s.hover3 = null; s.written = new Map();
        const view = options.handle();
        if (view && view.setSketch) view.setSketch(null);
        drawSketch();
        render();
      }
      /**
       * A step in the change set; an error the write tools give is shown in the bar. An element created gets the class given under
       * Klassifikation in a step of its own right after, IFC's own classification (set_classification), which Ångra steg takes back
       * with it.
       */
      /** An error of the write tools in the app's language where ai/core-words knows it (loaded with the AI). @param {string} text */
      const wordsOf = (text) => (D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(text) : text);
      /** The step clicked while the tools were still loading, made once they have come (the latest click only). */
      let queued = null;
      /** True while Ångra steg waits for the tools. */
      let undoWaits = false;
      /** The refs of the last step's copies. @type {string[]} */
      let lastRefs = [];
      /** The step refused for its number of copies, offered as several as long as its error stands (P-894). @type {{name: string, args: any, said: string}|null} */
      let tooMany = null;
      /** What draw-status needs to know: the status chosen for what is drawn, the file's version and what an element is. */
      const drawnAs = () => ({ status: options.drawnAs ? options.drawnAs.now() : s.props.status, schema: options.schema ? String(options.schema() || '') : '', typeOf: (/** @type {any} */ id) => drawStatus.classOf(id, options.ops ? options.ops() : [], classOfMoved) });
      /** The pieces of wall that go with doors and windows put in, moved or demolished in a wall that stands already (P-2546, ui/bearbeta/rebuild-holes). */
      const rebuild = rebuildHoles.create({ facts: () => (options.openingFacts ? options.openingFacts() : null), ops: () => (options.ops ? options.ops() : options.pending ? options.pending() : []), status: () => drawnAs().status, schema: () => drawnAs().schema,
        has: (tool) => D.has('ai/write-tools') && D.require('ai/write-tools').has(tool), typeOf: (id) => drawnAs().typeOf(id), types: () => typesOf('wall').map((/** @type {any} */ x) => ({ value: String(x.ref), label: typeLabel(x) })) });
      let rebuilding = false;
      /** A step of a door or a window and those of the pieces, one change; what was done is said, since a moved one is another element. @param {{steps: any[], say: string}} got */
      function addRebuilt(got) {
        const at = s.made.length; rebuilding = true; let ok = false; try { ok = addAll(got.steps); } finally { rebuilding = false; }
        if (!ok) return false;
        const main = s.made.slice(at).find((x) => /^(create_opening|copy_elements)$/.test(x.name)); lastRef = main ? main.ref : null; lastRefs = main ? main.refs : [];
        D.require('ui/overlays').toast.show(t('rebuild.said.' + got.say), { kind: got.say === 'moved.close' ? 'warn' : 'info', timeout: 20000 }); return true;
      }
      /** What was done before the file had said what stands in its openings (P-2943), in turn; null when nothing waits. @type {Array<() => any>|null} */
      let early = null;
      /** Whether these steps wait for the openings to be read; `again` does them then. @param {Array<[string, any]>} steps @param {() => any} again */
      function waits(steps, again) {
        if (early) { early.push(again); return true; }
        const wait = !rebuilding && !queued && options.openingsWait && steps.some(([name, args]) => rebuild.undecided(name, args)) ? options.openingsWait() : null; if (!wait) return false;
        early = [again]; wait.then((same) => { const all = early || []; early = null; if (!same) return; for (const one of all) one(); drawSketch(); render(); }); return true;
      }
      /** @param {string} name @param {any} given @param {any} [was] where an opening that is moved was @returns {boolean} */
      function add(name, given, was) {
        if (waits([[name, given]], () => add(name, given, was))) return false;
        // In a curved wall a door or a window goes along the arc, as move_opening says how far, so that it is drawn there before the core has laid it (P-2562, data/arc-slide).
        const bent = queued || !/^(transform|copy|array)_elements$/.test(name) ? null : arcSlide.stepsFor(name, given, wallMover.reading);
        if (bent) { if ('error' in bent) { s.error = t('model.edit.arc.' + bent.error); render(); return false; } return addAll(bent.steps); }
        const more = rebuilding || queued ? null : rebuild.stepsFor(name, given, was); if (more) return addRebuilt(more);
        const args = drawStatus.stepArgs(name, given, drawnAs());
        const out = options.add(name, args) || {};
        if (out.pending && typeof out.pending.then === 'function') {
          const first = !queued;
          queued = { name, args };
          s.error = String(out.error || '');
          if (first) {
            out.pending.then(() => {
              const q = queued;
              queued = null;
              if (q) { s.error = ''; if (q.again) q.again(); else if (q.list) addAll(q.list); else add(q.name, q.args); drawSketch(); render(); }
            }, () => { queued = null; });
          }
          return false;
        }
        s.error = out.error ? wordsOf(String(out.error)) : '';
        lastRef = out.error ? null : out.ref || null; lastRefs = out.error ? [] : out.refs || [];
        tooMany = out.error && /^at most \d+ copies in one step/.test(String(out.error)) ? { name, args, said: s.error } : null;
        if (!out.error && redone.length) {
          // A new step lets go of what Gör om had, and its button stands off at once.
          redone.length = 0;
          const btn = strip.querySelector('[data-model-tools-redo]');
          if (btn) btn.setAttribute('disabled', '');
        }
        if (!out.error && out.description) s.made.push({ description: String(out.description), start: CHAINED.includes(name) ? args.start : null, end: CHAINED.includes(name) ? args.end : null, name, args, ref: out.ref || null, refs: out.refs || [] });
        if (!out.error && out.ref && /^create_/.test(name) && CLASSES[s.tool] && s.cls.system.trim() && s.cls.name.trim()) {
          const cls = { ids: [out.ref], system: s.cls.system.trim(), code: s.cls.code.trim() || null, name: s.cls.name.trim() };
          const c = options.add('set_classification', cls) || {};
          if (c.error) s.error = wordsOf(String(c.error));
          else if (c.description) s.made.push({ description: String(c.description), start: null, end: null, classifies: true, name: 'set_classification', args: cls });
        }
        // The status chosen for what is drawn (P-2545), in a step of its own where the step above has no field for it.
        const standing = drawStatus.follow(name, args, out, drawnAs());
        if (standing) {
          const c = options.add('set_status', standing) || {};
          if (c.error) s.error = wordsOf(String(c.error));
          else if (c.description) s.made.push({ description: String(c.description), start: null, end: null, classifies: true, name: 'set_status', args: standing });
        }
        // Inside a whole (ui/bearbeta/whole-mode) what is drawn becomes parts of it, in the same change, so that Ångra takes both.
        const whole = !out.error && MADE_PARTS.includes(name) && !['part_of', 'nested_in', 'host'].some((k) => args && args[k]) && options.within ? options.within() : null;
        if (whole !== null) {
          const part = { whole, ids: out.refs && out.refs.length ? out.refs : [out.ref], move: null };
          const p = options.add('add_to_assembly', part) || {};
          if (p.error) s.error = wordsOf(String(p.error));
          else if (p.description) s.made.push({ description: String(p.description), start: null, end: null, classifies: true, name: 'add_to_assembly', args: part });
        }
        if (options.onChange) options.onChange();
        return !out.error;
      }
      /**
       * Several steps that are one change (Form's measures and handles, P-72): all or none, and Ångra steg takes them back together.
       * A step's `args` may be a function of the refs the steps before it answered with, in their order (null where none).
       * @param {Array<{tool: string, args: any}>} list @returns {boolean}
       */
      function addAll(list) {
        if (waits(list.map((/** @type {any} */ x) => [x.tool, typeof x.args === 'function' ? null : x.args]), () => addAll(list))) return false;
        const held = s.made.length; const refs = [];
        for (const [i, step] of list.entries()) {
          const at = s.made.length;
          if (!add(step.tool, typeof step.args === 'function' ? step.args(refs, lastRefs) : step.args, step.was)) {
            const err = s.error;
            // A step kept until the tools have loaded would come alone: all of them are made then, or none.
            if (queued && !i) { queued.list = list; return false; }
            queued = null;
            for (let k = Math.max(i, s.made.length - held); k > 0; k--) options.add('manage_changeset', { action: 'remove_last' });
            s.made.length = held; s.error = err; tooMany = null; render();
            return false;
          }
          refs.push(lastRef);
          // The step itself, whatever followed it (its class, its status).
          if (i && s.made[at]) s.made[at].classifies = true;
        }
        render();
        return true;
      }
      /** The class of an element that is moved: that of the step that makes it, the plan's, or what the file says, since the 3D view knows no classes (P-2424). @param {any} id */
      function classOfMoved(id) {
        const made = (options.ops ? options.ops() : []).find((/** @type {any} */ op) => op.ref === id);
        if (made) return made.ifc_class || (made.tool === 'create_fitting' ? 'IfcFlowFitting' : '');
        const view = options.handle(); return String((view && view.typeOf && view.typeOf(id)) || (options.typeOf && options.typeOf(id)) || '');
      }
      /** A wall moved takes the walls joined to it along, and a pipe what it is connected to (ui/bearbeta/wall-moves, G17). */
      const wallMover = wallMoves.create({ add, addAll, render: () => render(), say: (text) => { s.error = text; }, ops: () => (options.pending ? options.pending() : options.ops ? options.ops() : []), all: () => (options.ops ? options.ops() : options.pending ? options.pending() : []), typeOf: classOfMoved,
        plans: () => { const one = options.planOf && !facility() ? chosenOne() : null; const list = storeys(); const first = [storey(), one && list.find((x) => keyOf(x) === one.storey)].filter(Boolean);
          return (options.planOf && !facility() ? first.concat(list.filter((x) => !first.includes(x))) : []).map((x) => ({ key: keyOf(x), names: [keyOf(x), x.name], plan: options.planOf(keyOf(x)) })); } });
      /** The storeys with what is read of each, for what works on the steps' walls. */
      const levels = () => (options.planOf ? storeys() : []).map((x) => ({ key: keyOf(x), names: [keyOf(x), x.name], plan: options.planOf(keyOf(x)), elevation: Number(x.elevation) || 0 }));
      /** The gable walls below a roof just made are offered to be brought up to it (ui/bearbeta/roof-gables, G29). */
      const gables = roofGables.create({ add, render: () => { drawSketch(); render(); }, ops: () => (options.pending ? options.pending() : options.ops ? options.ops() : []),
        plans: () => (facility() ? [] : levels()), raises: () => s.roof.raise, along: alongRoof });
      /** A step taken back with the roof just made, when nothing has been made since. @param {string} name @param {any} args */
      function alongRoof(name, args) {
        const n = s.made.length; let k = n - 1; while (k > 0 && s.made[k].classifies) k--;
        const ok = add(name, args); if (ok && k >= 0 && s.made.length > n && s.made[k].name === 'create_roof') s.made[n].classifies = true;
        return ok;
      }
      const addRoof = (args) => { const ok = add('create_roof', args); if (ok) gables.made(lastRef); return ok; };
      /** The refused step's copies in as many steps as they take, in the same change: Ångra takes them all. */
      const inParts = () => (tooMany && s.error === tooMany.said && D.has('ai/many-steps') ? D.require('ai/many-steps').parts(tooMany.name, tooMany.args) : null);
      function addParts() {
        const list = inParts();
        if (!list || !tooMany) return;
        const { name } = tooMany;
        if (addAll(list.map((part) => ({ tool: name, args: (_refs, before) => part(before) })))) { letGo(options.handle()); drawSketch(); render(); }
      }
      /**
       * Hörn (P-436): the joint of two walls drawn after each other, a join_walls step of the same change as the last of them, so that Ångra
       * takes both. Automatiskt leaves the corner to the core (join_walls at the end of apply); walls in line have no corner.
       * @param {any} a the wall that comes to the corner, as s.made holds it @param {any} b the one that goes on from it @param {boolean} [older] b is the older
       */
      function joinCorner(a, b, older = false) {
        if (s.corner === 'auto' || s.corner === 'none' || s.bend === 'arc' || !a || !b || a === b || !a.ref || !b.ref) return;
        const way = (w) => { const d = [w.end[0] - w.start[0], w.end[1] - w.start[1]]; const l = Math.hypot(d[0], d[1]) || 1; return [d[0] / l, d[1] / l]; };
        const [u, v] = [way(a), way(b)];
        if (Math.abs(u[0] * v[0] + u[1] * v[1]) >= 0.98) return;
        // The first of ids runs through in a butt joint: the wall drawn before the other, or the new one.
        const flip = (s.corner === 'new') !== older;
        const ok = add('join_walls', { ids: flip ? [b.ref, a.ref] : [a.ref, b.ref], join: s.corner === 'mitre' ? s.corner : 'butt', ends: flip ? ['start', 'end'] : ['end', 'start'] });
        if (ok && s.made.length) s.made[s.made.length - 1].classifies = true;
      }
      /**
       * Hörn as Ingen fog: the wall just made is kept apart from every wall it meets on the storey, those of the model as well as those drawn
       * before it, for the core would join it to them at the end of the change (join_walls none, P-436). @param {any} mine as s.made holds it
       */
      function keepFree(mine) {
        if (s.corner !== 'none' || s.bend === 'arc' || !mine || !mine.ref) return;
        const near = wallWidth() / 2 + 0.05;
        const plan = options.planOf && storey() ? options.planOf(keyOf(storey())) : null;
        const others = s.made.filter((m) => m !== mine && m.name === 'create_wall' && m.ref && m.start && m.end && !m.args.through && m.args.storey === mine.args.storey).map((m) => ({ id: m.ref, a: m.start, b: m.end }))
          .concat(plan ? inPlane(plan).axes.filter((x) => /^IfcWall/i.test(x.type) && !x.arc && x.pts.length === 2).map((x) => ({ id: x.id, a: x.pts[0], b: x.pts[1] })) : []);
        const toLine = (q, a, b) => { const d = [b[0] - a[0], b[1] - a[1]]; const l = d[0] * d[0] + d[1] * d[1]; const u = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / l)) : 0; return Math.hypot(q[0] - a[0] - d[0] * u, q[1] - a[1] - d[1] * u); };
        const way = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }; const u = way(mine.start, mine.end);
        for (const o of others) {
          const v = way(o.a, o.b);
          if (Math.abs(u[0] * v[0] + u[1] * v[1]) >= 0.98 || Math.min(toLine(mine.start, o.a, o.b), toLine(mine.end, o.a, o.b), toLine(o.a, mine.start, mine.end), toLine(o.b, mine.start, mine.end)) > near) continue;
          if (add('join_walls', { ids: [mine.ref, o.id], join: 'none', ends: null }) && s.made.length) s.made[s.made.length - 1].classifies = true;
        }
      }
      /** The last wall made here with an end (or a start) at a point, for its corner. @param {'start'|'end'} key @param {number[]} p */
      const wallMade = (key, p) => s.made.filter((m) => m.name === 'create_wall' && m[key] && m[key][0] === p[0] && m[key][1] === p[1]).pop() || null;
      /** Trappa's and Ramp's flights, boards and stringers, and a stair's opening (ui/bearbeta/stair-parts). */
      const flights = stairParts.create({ s, add, addAll, storey, storeys, storeyArg: homeArg, facility, isFacility: (v) => facilities().some((x) => x.guid === v), ops: () => (options.ops ? options.ops() || [] : []), stairs: () => (options.stairs ? options.stairs() || [] : []), num: (...a) => num(.../** @type {any} */ (a)),
        optionalNumber: (...a) => optionalNumber(.../** @type {any} */ (a)), render: () => { drawSketch(); render(); } });
      /** Glasfasad, Takkupa and Ramp (ui/bearbeta/build-tools), on these tools' state, fields, snapping and undo. */
      const extra = buildTools.create({ inFrame: (f, p) => toStorey(f, p).concat(p[2] - f.origin[2]), s, add, options, flights, storey, storeys, keyOf, storeyArg: homeArg, inPlane, addAll, toModel: (p) => fromStorey(frame(), p, p[2]), fromModel: (p) => toStorey(frame(), p).concat(p[2] - frame().origin[2]), num: (...a) => num(.../** @type {any} */ (a)), counted: measureInput.counted, textField: (...a) => textField(.../** @type {any} */ (a)),
        optionalNumber: (...a) => optionalNumber(.../** @type {any} */ (a)), render: () => { drawSketch(); render(); }, inStorey: (p) => toStorey(frame(), p),
        planPoint: (view, x, y) => { const hit = view && view.rayIfc ? onPlane(view.rayIfc(x, y), frame().origin[2]) : null; return hit ? toStorey(frame(), hit) : null; } });
      /** Byggnadslinje from the property boundary, and Servitut (P-983). */
      const setbacks = setbackTool.create({ s, options, plot: s.plot, addAll, world, toStorey: (p) => toStorey(frame(), p), inPlane, storey, keyOf, storeyArg: homeArg, optionalNumber: (...a) => optionalNumber(.../** @type {any} */ (a)), render: () => render(), draw: () => drawSketch(), card: () => showCard() });
      /** The tool in use that follows points until it is ended (ui/bearbeta/build-tools PATHS), null for another. */
      const onPath = () => extra.paths[s.tool] || null;
      /** The points along a curved wall between two of a path's, where the tool follows one (List och sockel, Svep längs linje). @param {number[]} a @param {number[]} b @returns {number[][]|null} */
      const curveTo = (a, b) => { const path = onPath() || (handrail.on() ? handrail : null); return path && path.curve && (a[0] !== b[0] || a[1] !== b[1]) ? path.curve(a, b) : null; };
      /** Räcke's handrail on a wall (P-966). */
      const handrail = wallRail.create({ s, addAll, options, storey, keyOf, storeyArg: homeArg, inPlane, num: (...a) => num(.../** @type {any} */ (a)), optionalNumber: (...a) => optionalNumber(.../** @type {any} */ (a)), render: () => { drawSketch(); render(); } });
      /** Hörn och fogar, Beskär and Markhöjd (ui/bearbeta/form-tools), likewise. */
      const forms = formTools.create({ s, add, addAll, view: () => options.handle(), nameOf: (id) => (options.nameOf ? options.nameOf(id) : Promise.resolve('')), typeOf: (id) => (options.typeOf ? options.typeOf(id) : ''), buildingTaken: (name) => buildingTaken(name), missed: (view, x, y) => missed(view, x, y), above: (view, x, y) => aboveAt(view, x, y), terrains: () => terrainsNow(), storeyArg, levels: () => levels().map((x, i) => Object.assign(x, { name: x.names[1] || x.key, frame: frameOf(storeys()[i]) })), schema: () => (options.schema ? options.schema() : ''), runs: () => (options.runs ? options.runs() : null), ops: () => (options.pending || options.ops || (() => []))() || [], allOps: () => (options.ops || options.pending || (() => []))() || [], pieceTypes: () => (options.pieceTypes ? options.pieceTypes() : []), fromModel: (p) => toStorey(frame(), p).concat(p[2] - frame().origin[2]), parameters: options.parameters, volume: options.volume, textField: (...a) => textField(.../** @type {any} */ (a)), world, letGo, wallAt, openingOf: (id) => (options.openingOf ? options.openingOf(id) : Promise.resolve(null)), shapeOf: (id) => (options.shapeOf ? options.shapeOf(id) : Promise.resolve(null)), partsOf: options.partsOf, partsAtHand: options.partsAtHand, optionalNumber: (...a) => optionalNumber(.../** @type {any} */ (a)), datasetId: () => (options.datasetId ? options.datasetId() : null), marked: markedHere, num: (...a) => num(.../** @type {any} */ (a)), render: () => { drawSketch(); render(); },
        axes: () => { const read = options.planOf && storey() ? options.planOf(keyOf(storey())) : null; return (read && read.axes) || []; },
        outlines: () => { const read = options.planOf && storey() ? options.planOf(keyOf(storey())) : null; return (read && read.outlines) || []; },
        planPoint: (view, x, y) => { const hit = view && view.rayIfc ? onPlane(view.rayIfc(x, y), frame().origin[2]) : null; return hit ? toStorey(frame(), hit) : null; } });
      /** Hjälplinje (P-541, ui/bearbeta/help-lines), whose lines every tool snaps to; none of them is a step. */
      const helpLines = helpTools.create({ s, handle: options.handle, datasetId: () => (options.datasetId ? options.datasetId() : null), storey: () => (storey() ? keyOf(storey()) : ''), num: (...a) => num(.../** @type {any} */ (a)), optionalNumber: (...a) => optionalNumber(.../** @type {any} */ (a)),
        render: () => { drawSketch(); render(); }, planPoint: (view, x, y) => { const hit = view && view.rayIfc ? onPlane(view.rayIfc(x, y), frame().origin[2]) : null; return hit ? toStorey(frame(), hit) : null; },
        lineNear: (q, x, y) => { const view = options.handle(); const reach = reachAt(view, x, y, frame().origin[2]); return view.lineNear ? view.lineNear(q, reach) : planSnap.lineNear(segmentsNow(), q, reach); } });
      /**
       * Ta bort: at once, or when the element holds what would lose its container, after `options.contents` has asked what becomes
       * of it (ui/bearbeta/delete-contents; null: nothing to delete). @param {number|string} id @param {(ok: boolean) => void} [then] ok: whether it goes; one marked as demolished instead stays, and stays chosen
       */
      function remove(id, then) {
        if (waits([['remove', { ids: [id] }]], () => remove(id, then))) return;
        if (rebuild.closed([id]).length) { rebuild.askDrop([id]).then((go) => { if (go) removeKnown(id, then); else if (then) then(false); }).catch((err) => { s.error = String((err && err.message) || err); render(); }); return; }
        if (!rebuild.mayDemolish([id])) { removeKnown(id, then); return; }
        rebuild.askDemolish([id]).then((how) => { if (how === 'delete') { removeKnown(id, then); return; } if (how) addAll(how.steps); if (then) then(false); render(); }).catch((err) => { s.error = String((err && err.message) || err); render(); });
      }
      /** Ta bort of what is not to be demolished: the diary's say first. @param {number|string} id @param {(ok: boolean) => void} [then] */
      function removeKnown(id, then) {
        const known = options.history ? options.history([id]) : null; if (!known) { removeNow(id, then); return; }
        known.then((how) => { if (how === 'delete') removeNow(id, then); else { if (how === 'mark') add('set_status', { ids: [id], status: 'DEMOLISH' }); if (then) then(false); render(); } }).catch((err) => { s.error = String((err && err.message) || err); render(); });
      }
      /** Ta bort once the diary has had its say (`options.history`, ui/bearbeta/log-section: elements with events can be marked instead). @param {number|string} id @param {(ok: boolean) => void} [then] */
      function removeNow(id, then) {
        const go = (more) => { const ok = !!more && add('delete_elements', Object.assign({ ids: [id], confirm: true }, more)); if (then) then(ok); };
        const asked = options.contents ? options.contents(id) : null;
        if (!asked) {
          const holes = options.holes ? options.holes([id]) : null; if (!holes) { go({}); return; }
          holes.then((more) => { if (el.isConnected || then) go(more && (more.length ? { ids: [id, ...more] } : {})); }).catch((err) => { s.error = String((err && err.message) || err); }).then(render);
          return;
        }
        asked.then((more) => { if (el.isConnected || then) go(more); }).catch((err) => { s.error = String((err && err.message) || err); }).then(render);
      }
      /** That there is nothing to undo stands until the person does something else (G581). */ let saidNone = 0;
      function sayNone() {
        const words = t('model.edit.undo.none'); const mine = ++saidNone; s.error = words;
        const gone = () => { off(); setTimeout(() => { if (mine === saidNone && s.error === words) { s.error = ''; render(); } }, 0); };
        const off = () => { for (const ev of ['click', 'keydown']) document.removeEventListener(ev, gone, true); };
        // The press that asked is still on its way.
        setTimeout(() => { for (const ev of ['click', 'keydown']) document.addEventListener(ev, gone, true); }, 0);
      }
      /**
       * Ångra steg (phase 2 f): the last step of the change set goes, whoever made it. When it was a wall of the chain being drawn,
       * the chain goes back to that wall's start, so the next click draws it anew.
       */
      function undo() {
        const out = options.add('manage_changeset', { action: 'remove_last' }) || {};
        // Asked for while the tools were loading: said, and done once they have come (one press only).
        if (out.pending && typeof out.pending.then === 'function') {
          s.error = String(out.error || ''); render();
          if (!undoWaits) { undoWaits = true; out.pending.then(() => { undoWaits = false; s.error = ''; undo(); }, () => { undoWaits = false; }); }
          return;
        }
        if (out.error) { s.error = String(out.error); render(); return; }
        if (!out.removed) {
          // Past the change set: the step approved last, and Gör om takes it before the steps undone earlier.
          if (options.past && options.past('undo')) { redone.push([]); s.error = ''; } else sayNone();
          render(); return;
        }
        s.error = ''; drawnNow(); seen.clear();
        const top = s.made[s.made.length - 1];
        let mine = null;
        /** The steps of this group taken back, the last first, for Gör om. */
        const gone = [];
        if (top && top.description === out.removed) {
          mine = s.made.pop();
          gone.push(mine);
          while (mine && mine.classifies) {
            // The class (or a stair's railing) went; the element it was given with goes too.
            const again = options.add('manage_changeset', { action: 'remove_last' }) || {};
            const made = s.made[s.made.length - 1];
            mine = !again.error && made && made.description === again.removed ? s.made.pop() : null;
            if (mine) gone.push(mine);
          }
        }
        // A step made here can be made again (Gör om); one the AI made cannot, and then nothing is kept.
        if (mine && gone.every((x) => x.name)) redone.push(gone.reverse().map((x) => ({ name: x.name, args: x.args })));
        // A step the app laid by itself for the person (En våning per sida, a drawing's parts) as it was given (P-1882).
        else if (!mine && out.again) redone.push([Object.assign({ apart: true }, out.again)]);
        else redone.length = 0;
        const last = s.chain[s.chain.length - 1];
        if (mine && mine.end && last && last[0] === mine.end[0] && last[1] === mine.end[1]) {
          s.chain.pop();
          const i = s.drawn.findIndex((p) => p === mine.start);
          if (i >= 0) s.drawn.splice(i, 1);
          if (!s.chain.length) s.chain.push(mine.start);
        }
        if (options.onChange) options.onChange();
        drawSketch();
        render();
      }
      /** Gör om: the steps Ångra took back last made again, in their order (Ctrl+Y or Ctrl+Shift+Z). */
      function redo() {
        const group = redone.pop();
        if (!group || !group.length) { s.error = options.past && options.past('redo') ? '' : t('model.edit.redo.none'); render(); return; }
        s.error = '';
        for (const [i, step] of group.entries()) {
          const out = options.add(step.name, step.args, step.app) || {};
          if (out.error) { s.error = wordsOf(String(out.error)); redone.length = 0; break; }
          if (out.description && !step.apart) s.made.push({ description: String(out.description), start: CHAINED.includes(step.name) ? step.args.start : null, end: CHAINED.includes(step.name) ? step.args.end : null, classifies: i > 0, name: step.name, args: step.args, ref: out.ref || null });
          // The chain goes on from the end of the wall made again, as undo took it back to the start.
          const last = s.chain[s.chain.length - 1]; const { start, end } = step.args || {};
          if (out.description && CHAINED.includes(step.name) && start && end && last && last[0] === start[0] && last[1] === start[1]) {
            s.drawn.push(start.slice());
            if (s.chain.length >= 3 && s.chain[0][0] === end[0] && s.chain[0][1] === end[1]) s.chain = []; else s.chain.push(end);
          }
        }
        if (options.onChange) options.onChange();
        drawSketch();
        render();
      }
      /** The fields that hold the axes' moves, each writing what its row says while the axis is dragged. @type {Array<() => void>} */
      let gridMoves = [];
      /** Ändra ett rutnät's axes dragged with the mouse in plan (P-69, ui/bearbeta/grid-drag). */
      const gridDrag = gridDrags.create({ rows: () => (s.gridEdit ? s.gridEdit.rows : null), take: (x, y) => { pickGrid(options.handle(), x, y); drawSketch(); render(); },
        free: (x, y) => { const v = options.handle(); const f = frame(); const hit = v && v.rayIfc ? onPlane(v.rayIfc(x, y), f.origin[2]) : null; return hit ? { at: toStorey(f, hit).slice(0, 2), reach: reachAt(v, x, y, f.origin[2]) } : null; },
        point: pointAt, moved: () => { drawSketch(); for (const show of gridMoves) show(); }, done: () => { drawSketch(); render(); }, click: (x, y, ev) => tool.click(x, y, ev) });
      const tool = {
        /** @param {number} x @param {number} y @param {MouseEvent} ev */
        click(x, y, ev) {
          const view = options.handle();
          // Redigera form: a click beside the corners lets go of the corner chosen; nothing else of the model answers (F604 a).
          if (s.tool === 'shape') { if (s.shape) { s.shape.sel = -1; drawSketch(); render(); } return; }
          if (s.tool === 'delete') {
            const id = view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) remove(id); else s.error = missed(view, x, y);
            render();
            return;
          }
          if (s.tool === 'assembly' || s.tool === 'covering') {
            // Sammansättning (K3) and Beklädnad (K4): each click takes an element in or out; the options row makes the whole or the coverings.
            // A floor or a ceiling goes in a room, so in plan the room under the pointer comes before the slab it stands on.
            const room = s.tool === 'covering' && inRoom() && view && view.spaceAt ? view.spaceAt(x, y) : null;
            const id = room !== null && room !== undefined ? room : view && view.pickAt ? view.pickAt(x, y) : null;
            if (id && s.tool === 'covering' && !coverable(id) && !s.group.some((m) => String(m) === String(id))) { s.error = t('model.edit.covering.not.' + coverHost()[0]); render(); return; }
            if (id) s.group = s.tool === 'assembly' ? takePart(id) : s.group.some((m) => String(m) === String(id)) ? s.group.filter((m) => String(m) !== String(id)) : s.group.concat([id]);
            s.error = id ? '' : missed(view, x, y);
            if (view && view.select) view.select(s.group);
            render();
            return;
          }
          // A wall drafted in the change set lies over the model and is taken by its step's ref (G17).
          const draftWall = (TRANSFORMS.includes(s.tool) || s.tool === 'ends') && s.picked === null && view && view.draftAt ? view.draftAt(x, y, RAILED.includes(s.tool)) : null;
          if (TRANSFORMS.includes(s.tool) && s.picked === null) {
            const id = draftWall ? draftWall.ref : view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) {
              // The marked elements go together when the one clicked is among them; else the one clicked alone.
              const marked = markedHere();
              // A part whose whole is marked (chosen through the part in plan): the whole goes, with its parts (copy_elements and
              // transform_elements take an assembly's parts along).
              const whole = view.wholeOf ? view.wholeOf(id) : options.wholeOf ? options.wholeOf(id) : null;
              s.picked = id; s.error = '';
              s.group = whole !== null && marked.some((m) => String(m) === String(whole)) ? marked.slice()
                : marked.length > 1 && marked.some((m) => String(m) === String(id)) ? marked.slice() : [id];
              if (view.select) view.select(s.group);
            } else s.error = missed(view, x, y);
            render();
            return;
          }
          if ((s.tool === 'slabhole' || s.tool === 'totype') && s.picked === null) {
            // Bjälklagshål and Gör till typ (core 1.33.0): first the slab or the element, then the outline or the type's name.
            // In plan a loft, a roof and the slab on the ground lie over each other: only what takes a hole counts, and Tab goes through them.
            const under = s.tool === 'slabhole' && view && view.hitsAt ? view.hitsAt(x, y, (type) => /^Ifc(Slab|Roof|Plate|Covering)/.test(type), false, true) : [];
            const id = under.length ? under[0] : view && view.pickAt ? view.pickAt(x, y) : null;
            s.under = under; tell(id);
            if (id && s.tool === 'slabhole' && flights.overStair()) { if (flights.hole(id)) letGo(view); drawSketch(); render(); return; }
            if (id) { s.picked = id; s.error = ''; if (view.select) view.select([id]); } else s.error = missed(view, x, y);
            drawSketch(); render();
            return;
          }
          if (s.tool === 'totype' || s.tool === 'terrain' || s.tool === 'boreholes') return;
          // Ändra ett rutnät: the click takes the grid whose line it is on, until one is taken.
          if (s.tool === 'grid' && s.gridDraw.way === 'edit' && !s.gridEdit) { pickGrid(view, x, y); drawSketch(); render(); return; }
          if (s.tool === 'cutterrain' && cutClick(view, x, y)) { drawSketch(); render(); return; }
          if (s.tool === 'ends' && s.picked === null) {
            if (!view || !view.axisOf) { s.error = t('model.edit.ends.plan'); render(); return; }
            const id = draftWall ? draftWall.ref : view.pickAt ? view.pickAt(x, y) : null;
            const axis = draftWall ? draftWall.pts : id ? view.axisOf(id) : null;
            if (!axis || axis.length < 2) { s.error = id ? t('model.edit.ends.nowall') : missed(view, x, y); render(); return; }
            if (view.fixedOf && view.fixedOf(id)) { s.error = t('model.edit.fixed'); render(); return; }
            s.picked = id; s.axis = axis.map((q) => q.slice(0, 2)); s.error = '';
            if (view.select) view.select([id]);
            drawSketch(); render();
            return;
          }
          if (WALLS.includes(s.tool) && !(s.tool === 'split' && s.picked !== null)) { wallClick(view, x, y); drawSketch(); render(); return; }
          if (s.tool === 'door' || s.tool === 'window' || s.tool === 'recess') { opening(view, x, y); render(); return; }
          if (s.tool === 'space') { spaceClick(view, x, y); render(); return; }
          if (s.tool === 'dormer') { extra.dormer(view, x, y); render(); return; }
          if (s.tool === 'walldims') { extra.wallDims.click(view, x, y); drawSketch(); render(); return; }
          if (s.tool === 'devices') { extra.devices.click(view, x, y); drawSketch(); render(); return; }
          if (forms.is(s.tool)) { forms.click(view, x, y); drawSketch(); render(); return; }
          if (inSpace(view)) {
            // Mät i 3D (F622 a): the point on the element under the pointer, at a corner or an edge near it, in the model's coordinates.
            const hit = view.snapIn3d(x, y, { snap: snapping.on && !(ev && ev.altKey) });
            if (hit) { s.measure = []; s.measure3.push(hit.at); s.hover3 = hit; }
            drawSketch(); render();
            return;
          }
          if (helpLines.is(s.tool) && helpLines.click(view, x, y)) { drawSketch(); render(); return; }
          const q = pointAt(x, y, ev);
          if (!q) return;
          s.pick = 0;
          place(q);
        },
        /** @param {number} x @param {number} y @param {MouseEvent} ev */
        move(x, y, ev) {
          if (s.tool === 'shape') { shapeMove(x, y, ev); return; }
          if (gridDrag.dragging()) { gridDrag.move(x, y, ev); return; }
          const view = options.handle();
          if (inSpace(view)) { s.hover3 = view.snapIn3d(x, y, { snap: snapping.on && !(ev && ev.altKey) }); showSnap3(view, x, y, ev); drawSketch(); return; }
          // A tool that takes what lies under the pointer has no point to snap: a mark beside it would point at something else.
          if (TAKEN_WHOLE.includes(s.tool)) { s.hover = null; hideMark(); return; }
          s.hover = pointAt(x, y, ev); drawSketch();
        },
        /**
         * A press on the view (the plan's pointerdown): Redigera form takes it when it is on a corner or the middle of a side, which
         * the drag then moves; true when taken, so that the map does not pan. @param {number} x @param {number} y
         */
        press(x, y) { return s.tool === 'shape' ? shapePress(x, y) : s.tool === 'grid' && s.gridDraw.way === 'edit' && !s.base && overGrid(x, y) ? gridDrag.press(x, y) : false; },
        /** The press taken let go, after a drag (`moved`) or where it was. @param {number} x @param {number} y @param {any} ev @param {boolean} moved */
        release(x, y, ev, moved) { if (s.tool === 'shape') shapeRelease(x, y, ev, moved); else gridDrag.release(x, y, ev, moved); },
        /** The press taken is given up: a second finger came down, which moves the view. */
        drop() { if (s.tool === 'shape') shapeBack(); else gridDrag.cancel(); },
        /** Whether a finger held still aims with the tool (viz/sight): not where it drags a corner or a grid's line. */
        aims: () => s.tool !== 'shape' && !gridDrag.dragging(),
        /** The pointer is gone from the view, as a finger is once lifted: nothing is shown at it. */
        leave() { s.hover = null; s.hover3 = null; hideMark(); drawSketch(); },
        /** Esc ends the chain of walls or lets go of the element to move, and leaves the tool when nothing is begun; Ctrl+Z takes the last step back. @param {KeyboardEvent} ev */
        key(ev) {
          if (s.tool === 'shape') { shapeKey(ev); return; }
          if (ev.key === 'Escape' && gridDrag.cancel()) { ev.preventDefault(); return; }
          // A tool started from the element's own tools (F604 a): Esc goes back to them, the element still chosen.
          if (ev.key === 'Escape' && s.ctx !== null && !s.typed && !locking()) { ev.preventDefault(); back(s.ctx, true); return; }
          if (typeLength(ev) || helpLines.key(ev) || dropPoint(ev)) return;
          if (onPath() && onPath().key && onPath().key(ev)) { ev.preventDefault(); drawSketch(); render(); return; }
          if (ev.key === 'Tab' && s.tool === 'slabhole' && s.picked !== null && !s.outline.length && s.under.length > 1) {
            ev.preventDefault();
            const at = s.under.findIndex((x) => String(x) === String(s.picked)); const n = s.under.length;
            s.picked = s.under[(at + (ev.shiftKey ? n - 1 : 1)) % n]; tell(s.picked);
            const view = options.handle(); if (view && view.select) view.select([s.picked]);
            render(); return;
          }
          if (ev.key === 'Tab' && !ev.shiftKey && s.tool && s.pointer && s.hover) {
            // Tab (G3): the next candidate within reach of the pointer, as in Revit and Archicad.
            ev.preventDefault();
            s.pick += 1;
            s.hover = pointAt(s.pointer.x, s.pointer.y, s.pointer.ev);
            drawSketch();
            return;
          }
          // Rutnät: Esc lets go of an axis's start first, as Revit's does; Enter writes the axes drawn.
          if (ev.key === 'Escape' && s.tool === 'grid' && s.base) { ev.preventDefault(); s.base = null; drawSketch(); render(); return; }
          if (ev.key === 'Enter' && s.tool === 'grid' && s.gridDraw.way === 'axes' && s.gridDraw.axes.length && !s.base) { ev.preventDefault(); writeGridAxes(); drawSketch(); render(); return; }
          if (ev.key === 'Escape' && !underWay()) { ev.preventDefault(); use(''); return; }
          if (ev.key === 'Escape') { ev.preventDefault(); if (s.tool === 'measure') { s.measure = []; s.measure3 = []; } finish(); }
          else if (ev.key === 'Enter' && outlineHeld()) { ev.preventDefault(); closeOutline(); }
          else if (ev.key === 'Enter' && s.tool === 'propertyline' && s.chain.length >= 2) { ev.preventDefault(); plotLine(false); drawSketch(); render(); }
          else if (ev.key === 'Enter' && s.tool === 'railing' && s.chain.length >= 2) { ev.preventDefault(); railingLine(false); drawSketch(); render(); }
          else if (ev.key === 'Enter' && (alongLine() ? s.chain.length >= 2 : s.aim && s.aim.drains && s.aim.drains.length)) { ev.preventDefault(); if (s.aim) drained(); else beamLine(); drawSketch(); render(); }
          else if (ev.key === 'F3') { ev.preventDefault(); toggleSnapping(); }
          else if (ev.key === 'F8') { ev.preventDefault(); toggleOrtho(); }
          else if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && String(ev.key).toLowerCase() === 'z') { ev.preventDefault(); undo(); }
          else if ((ev.ctrlKey || ev.metaKey) && (String(ev.key).toLowerCase() === 'y' || (ev.shiftKey && String(ev.key).toLowerCase() === 'z'))) { ev.preventDefault(); redo(); }
        },
      };
      /** The name of what was taken, for the tool's line; read once it is taken. @param {any} id */
      function tell(id) {
        s.taken = ''; if (!id || !options.datasetId) return;
        D.require('data/element-names').read(options.datasetId(), [id]).then((found) => { const x = found.get(id); if (!x || s.picked !== id) return; s.taken = x.name || x.type || ''; render(); }).catch(() => {});
      }
      /** What the tool's line says of the slab taken: its name, and that Tab goes on to the next one under the click. */
      const takenText = () => (s.tool !== 'slabhole' || s.picked === null || !s.taken ? '' : s.under.length > 1
        ? t('model.edit.taken.of', { name: s.taken, i: s.under.findIndex((x) => String(x) === String(s.picked)) + 1, n: s.under.length }) : s.taken);
      /** Whether an outline has corners enough to close: Klar and Enter close it, as a click on its first corner does, and Esc drops it. */
      const outlineHeld = () => s.outline.length >= 3 && !s.aim && !s.base;
      /** The outline closed by a straight side, also while the sides drawn are arcs. */
      const closeOutline = () => { const { sides } = s; s.sides = 'straight'; place(s.outline[0].slice()); s.sides = sides; if (sides !== 'straight') render(); };
      /**
       * A point of the storey's plane, from a click or given exactly: the next corner of the chain of walls (a wall from the last), or
       * the point to move from and then to. @param {number[]} q
       */
      function place(q) {
        // A length or an angle locked holds for this point only (G5), and the text at the pointer says so at once (G28).
        const held = locking() || s.typed !== '';
        unlock(); placed(q);
        if (!held) { showDim(s.hover); return; }
        if (s.pointer && s.tool) { s.hover = pointAt(s.pointer.x, s.pointer.y, s.pointer.ev); drawSketch(); } else hideMark();
      }
      /** The corners of a rectangle along the storey's axes, from one and its opposite. @param {number[]} a @param {number[]} b */
      const boxOf = (a, b) => [a, [b[0], a[1]], b, [a[0], b[1]]];
      /** Vägg's rectangle (P-980): four walls from two corners, as the chain draws them, and one press of Ångra takes them back. @param {number[]} q */
      function box(q) {
        const from = s.chain[0]; if (tidy(Math.abs(q[0] - from[0])) === 0 || tidy(Math.abs(q[1] - from[1])) === 0) { s.error = t('model.edit.wall.box.flat'); render(); return; }
        const held = s.made.length; const corners = boxOf(from, q); s.bend = 'straight';
        try { for (const c of corners.slice(1).concat([from])) { placed(c); if (queued || s.error) break; } } finally { s.bend = 'rectangle'; }
        // The first step waits for the tools to load: the whole rectangle is drawn then.
        if (queued && s.made.length === held) queued.again = () => { s.chain = [from]; box(q); };
        for (const x of s.made.slice(held + 1)) x.classifies = true;
        s.chain = []; drawSketch(); render();
      }
      /** Whether an outline may have arcs with the tool chosen: a slab, a hole in one, and a flat or a shed roof (catalogue 1.73.0), a room and a line of the plot (1.86.0). */
      const bows = () => s.tool === 'slab' || (s.tool === 'slabhole' && !flights.overStair() && !flights.roundHole()) || (s.tool === 'roof' && ['flat', 'shed'].includes(s.roof.shape))
        || s.tool === 'roomoutline' || (s.tool === 'propertyline' && !setbacks.derived() && !setbacks.easement());
      /** The corners given so far: the outline's, or Fastighetsgräns's line. */
      const cornersNow = () => (s.tool === 'propertyline' ? s.chain : s.outline);
      /** Whether a point closes the outline: its first corner, once it has the corners it needs. @param {number[]} first @param {number[]} q */
      const closes = (first, q) => !!first && s.outline.length >= 3 && first[0] === q[0] && first[1] === q[1];
      /**
       * A click while the outline's next side is an arc: its end first, then a point it goes by, which puts the arc on the corner before.
       * @param {number[]} q @returns {''|'on'|'closed'} '' when the click is a corner as others, closed when the arc came back to the first corner
       */
      function bowTo(q) {
        const line = cornersNow(); const last = line[line.length - 1]; if (!last || !(s.base || (s.sides === 'arc' && bows()))) return '';
        const same = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] === b[0] && a[1] === b[1];
        if (!s.base && last.length > 2 && line.length >= 3 && same(line[0], q)) return 'closed';  // closed by an arc already, and refused then
        if (!s.base) { if (!same(last, q)) s.base = q; return 'on'; }
        if (same(last, q) || same(s.base, q)) return 'on';
        const end = s.base; s.base = null; const first = line[0]; const ring = same(first, end);
        // An arc back to the first corner closes the outline, once that has three corners.
        if (ring && line.length < 3) { s.error = t('model.edit.side.few'); return 'on'; }
        line[line.length - 1] = [last[0], last[1], q[0], q[1]];
        if (!ring) line.push(end);
        return ring ? 'closed' : 'on';
      }
      /** @param {number[]} q */
      function placed(q) {
        const view = options.handle();
        if (boxing()) { box(q); return; }
        if (s.tool === 'wall' && s.line !== 'centre') {
          // Along a face (G4): the points are the face's; the walls go in when the chain ends, their axes found from all of them.
          const last = s.chain[s.chain.length - 1];
          const first = s.chain[0];
          if (first && s.chain.length >= 3 && first[0] === q[0] && first[1] === q[1]) { faceWalls(true); s.chain = []; }
          else if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (s.tool === 'wall') {
          const last = s.chain[s.chain.length - 1];
          const arc = s.bend === 'arc';
          if (last && last[0] === q[0] && last[1] === q[1]) return;
          // An arc (core 1.57.0): its end waits for a point on it, the third click.
          if (last && arc && !s.base) { s.base = q; drawSketch(); render(); return; }
          const end = arc && s.base ? s.base : q;
          if (last) {
            const args = Object.assign(wallArgs(last, end),
              arc ? { through: q } : s.lean ? { slant: s.lean } : {});
            if (!add('create_wall', args)) { render(); return; }
            s.drawn.push(last);
            const mine = wallMade('start', last);
            if (s.chain.length >= 2) joinCorner(wallMade('end', last), mine);
            if (s.chain.length >= 3 && s.chain[0][0] === end[0] && s.chain[0][1] === end[1]) joinCorner(mine, wallMade('start', s.chain[0]), true);
            keepFree(mine);
          }
          s.base = null;
          // Back at the first point the walls form a ring, and the chain ends there as an outline does (B-168): the next click begins another.
          const first = s.chain[0];
          if (last && s.chain.length >= 3 && first[0] === end[0] && first[1] === end[1]) s.chain = []; else s.chain.push(end);
        } else if (s.tool === 'separator') {
          // Rumsgräns (core 1.33.0): a chain of lines that bound rooms where no wall stands, as Revit's room separation lines.
          const last = s.chain[s.chain.length - 1];
          if (last && (last[0] !== q[0] || last[1] !== q[1])) {
            if (!add('create_separation_line', { storey: storeyArg(), start: last, end: q, name: null })) { render(); return; }
            s.drawn.push(last);
          }
          if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (s.tool === 'slabhole') {
          // Bjälklagshål: the outline in the storey's plane, closed on its first corner; through the slab, or a recess of a depth. A round one
          // is one click, its centre (core 1.87.0).
          if (flights.roundHole()) {
            const h = s.slabhole; const d = h.diameter;
            if (add('create_slab_opening', { slab_id: s.picked, outline: null, at: q.slice(0, 2), diameter: d, depth: h.depth > 0 ? h.depth : null, side: h.depth > 0 ? h.side : null, name: null })) {
              if (!(h.depth > 0) && h.reach) { s.outline = Array.from({ length: 24 }, (_, i) => [q[0] + Math.cos(i * Math.PI / 12) * d / 2, q[1] + Math.sin(i * Math.PI / 12) * d / 2]); shaft(h.reach, d); s.outline = []; }
              letGo(view);
            }
            drawSketch(); render(); return;
          }
          const first = s.outline[0];
          const bow = bowTo(q); if (bow === 'on') { drawSketch(); render(); return; }
          if (bow === 'closed' || closes(first, q)) {
            const h = s.slabhole;
            if (add('create_slab_opening', { slab_id: s.picked, outline: s.outline.slice(), depth: h.depth > 0 ? h.depth : null, side: h.depth > 0 ? h.side : null, name: null })) {
              if (!(h.depth > 0) && h.reach) shaft(h.reach);
              s.drawn.push(...s.outline.map((p) => p.slice(0, 2))); letGo(view);
            }
            s.outline = [];
          } else {
            const last = s.outline[s.outline.length - 1];
            if (!last || last[0] !== q[0] || last[1] !== q[1]) s.outline.push(q);
          }
        } else if (s.tool === 'cutterrain' || s.tool === 'existing') {
          // Skär terrängen and Befintlig byggnad: an outline closed on its first corner, as a slab's; what is missing keeps it.
          const first = s.outline[0];
          if (first && s.outline.length >= 3 && first[0] === q[0] && first[1] === q[1]) {
            // Skär terrängen's Inom or Behåll being drawn (core 1.35.0): the outline is kept for the cut, not cut.
            if (s.tool === 'cutterrain' && s.cut.drawing) { boundOutline(s.outline); s.outline = []; drawSketch(); render(); return; }
            const missing = s.tool === 'cutterrain' ? cutMissing() : existingMissing();
            if (missing) { s.error = missing; render(); return; }
            // Refused (it crosses itself, say) it keeps its corners, so that Backspace takes back the last (G322).
            const made = s.tool === 'cutterrain' ? cutTerrain(s.outline) : existingBuilding(s.outline);
            if (made) s.drawn.push(...s.outline);
            if (made || queued) s.outline = [];
          } else {
            const last = s.outline[s.outline.length - 1];
            if (!last || last[0] !== q[0] || last[1] !== q[1]) s.outline.push(q);
            // Said with the first corner, not when the whole outline stands (G428).
            if (s.tool === 'cutterrain' && !s.cut.drawing && s.outline.length === 1) s.error = cutMissing();
          }
        } else if (s.tool === 'building') {
          // Ny byggnad: the click is the building's origin in the project's plan.
          const b = s.building; const name = b.name.trim();
          if (!name) s.error = t('model.edit.building.noname');
          else if (name.includes('/')) s.error = t('model.edit.building.slash');
          else if (buildingTaken(name)) s.error = buildingTaken(name);
          else if (add('create_building', { name, long_name: null, description: null, at: world(q), elevation: b.elevation, rotation: b.rotation })) {
            s.drawn.push(q); b.name = '';
            // Ny våning goes into the new building, until another is chosen.
            if (lastRef) s.newStorey.building = lastRef;
          }
        } else if (s.tool === 'copybuilding') {
          // Kopiera byggnad (core 1.35.0): the click is the copy's origin in the project's plan.
          if (copyBuilding(q)) s.drawn.push(q);
        } else if (s.tool === 'propertyline') {
          // Fastighetsgräns: the first point again closes the line round the plot; the last again (a double click) ends it open.
          const first = s.chain[0]; const last = s.chain[s.chain.length - 1]; const no = setbacks.refused();
          if (no) { s.error = no; render(); return; }
          const bow = last && !s.base && last[0] === q[0] && last[1] === q[1] ? '' : bowTo(q); if (bow === 'on') { drawSketch(); render(); return; }
          if (bow === 'closed' || (first && s.chain.length >= 3 && first[0] === q[0] && first[1] === q[1] && !setbacks.easement())) plotLine(true);
          else if (last && s.chain.length >= 2 && last[0] === q[0] && last[1] === q[1]) plotLine(false);
          else if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (onPath() || buildTools.PLACED.includes(s.tool)) {
          extra.place(q);
        } else if (alongLine()) {
          // Balk along a line of points: the last again (a double click), Enter or Klar ends it.
          const last = s.chain[s.chain.length - 1];
          if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q); else if (s.chain.length >= 2) beamLine();
        } else if (s.tool === 'beam') {
          // Balk: its start and its end, one beam each two clicks, so that a row of studs goes quickly; a failed step keeps the start.
          if (!s.base) s.base = q;
          else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
            if (add('create_element', beamArgs(s.base, q))) { s.drawn.push(s.base, q); s.base = null; }
          }
        } else if (s.tool === 'column') {
          if (add('create_element', columnArgs(q))) s.drawn.push(q);
        } else if (s.tool === 'grid') {
          // Rutnät: a system's A1 at the click; else an axis's start and then its end (a new axis of the grid being changed).
          if (s.gridDraw.way === 'system') gridSystem(q);
          else if (s.gridDraw.way === 'radial') gridRadial(q);
          else if (s.gridEdit && s.gridDraw.dir === 'arc' && gridArcOf()) gridArcAt(q);
          else if (s.gridDraw.way === 'axes' || s.gridEdit) {
            if (!s.base) s.base = q;
            else if (q[0] !== s.base[0] || q[1] !== s.base[1]) { gridAxis(s.base, q); s.base = null; }
          }
        } else if (s.tool === 'measure') {
          s.measure3 = []; s.hover3 = null; s.measure.push(q);
        } else if (s.aim && s.aim.drains) {
          // Bjälklag's drains, one click each inside the outline closed; the last again, Enter or Klar makes the slab.
          const last = s.aim.drains[s.aim.drains.length - 1];
          if (!last || last[0] !== q[0] || last[1] !== q[1]) s.aim.drains.push(q); else drained();
        } else if ((s.tool === 'slab' || s.tool === 'roof') && s.aim) {
          // The direction of a sloping slab or a roof (core 1.38.0), by two clicks after its outline: a slab rises from the first
          // (where its top lies at the storey) toward the second; a gable's ridge or a shed's fall runs from the first to the second.
          if (!s.base) s.base = q;
          else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
            const direction = tidy(Math.atan2(q[1] - s.base[1], q[0] - s.base[0]) * 180 / Math.PI);
            const outline = s.aim.outline;
            // A ridge's height that does not go with the outline keeps it, for the height to be put right and the direction shown again.
            const roof = s.tool === 'roof' ? roofArgs(outline, direction, s.aim.eaves) : null; if (s.tool === 'roof' && !roof) { s.base = null; render(); return; }
            if (roof ? addRoof(roof) : add('create_slab', slabArgs(outline, direction, s.base))) s.drawn.push(...outline.map((p) => p.slice(0, 2)));
            s.aim = null; s.base = null;
          }
        } else if (s.tool === 'slab' || s.tool === 'roof') {
          // The first corner again closes the outline and makes the slab or the roof, or waits for its direction's two clicks.
          const first = s.outline[0];
          const bow = bowTo(q); if (bow === 'on') { drawSketch(); render(); return; }
          if (bow === 'closed' || closes(first, q)) {
            const outline = s.outline.slice();
            if (outlined(outline) !== false) s.outline = [];
          } else {
            const last = s.outline[s.outline.length - 1];
            if (!last || last[0] !== q[0] || last[1] !== q[1]) s.outline.push(q);
          }
        } else if (s.tool === 'stair') {
          // Trappa (core 1.38.0): the foot of its first riser and then its top (straight), or the way it rises (turning).
          if (!s.base) s.base = q;
          else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
            if (stair(s.base, q)) { s.drawn.push(s.base, q); s.base = null; }
          }
        } else if (helpLines.is(s.tool)) {
          helpLines.place(q);
        } else if (buildTools.LINED.includes(s.tool) || buildTools.OUTLINED.includes(s.tool)) {
          const bow = buildTools.OUTLINED.includes(s.tool) ? bowTo(q) : ''; if (bow === 'on') { drawSketch(); render(); return; }
          extra.place(bow === 'closed' ? s.outline[0].slice(0, 2) : q);
        } else if (s.tool === 'railing') {
          // Räcke: a path of points; the first again closes it round, the last again (a double click), Enter or Klar ends it open.
          const first = s.chain[0]; const last = s.chain[s.chain.length - 1];
          if (first && s.chain.length >= 3 && first[0] === q[0] && first[1] === q[1]) railingLine(true);
          else if (last && s.chain.length >= 2 && last[0] === q[0] && last[1] === q[1]) railingLine(false);
          else if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (TRANSFORMS.includes(s.tool)) {
          if (s.picked === null) return;
          const ids = s.group.length ? s.group.slice() : [s.picked];
          const goes = RAILED.includes(s.tool); const dimension = !!s.dimension && s.ctx === s.dimension.id;
          if (!s.base && goes) {
            // A door or a window goes along its wall, as when it is pasted (P-2014).
            const rail = dimension ? null : wallMover.railOf(ids); s.rail = rail;
            if (rail === 'walls') { s.error = t('model.menu.paste.fill.walls'); render(); return; }
          }
          if (goes && !dimension && s.rail && s.tool === 'copy' && copyTo().length) { s.error = t('model.menu.paste.fill.storey'); render(); return; }
          q = railedAt(q) || q;
          if (!s.base) { s.base = q; if (s.tool === 'copy' && !s.dimension) copied = { of: modelId(), ids, base: q.slice(0, 2), storey: storeyArg() }; }
          else if (s.tool !== 'array' && q[0] === s.base[0] && q[1] === s.base[1] && !(s.tool === 'copy' && (s.copyAngle || copyTo().length))) {
            // The same point again: what is taken and the first point stay, and the line says what is missing.
            s.error = t('model.edit.same');
          } else if (s.tool === 'rotate' && !s.ref) { s.ref = q; s.error = ''; s.field = 'angle'; }
          else if (s.tool === 'rotate' && !turnOf(s.base, /** @type {number[]} */ (s.ref), q)) s.error = t('model.edit.same');
          else {
            s.error = '';
            if (s.tool === 'move' || s.tool === 'copy') {
              const d = [q[0] - s.base[0], q[1] - s.base[1]];
              // Kopiera with Vinkel (core 1.33.0): the copy turned about the point it is taken from, then moved.
              const turned = Object.assign(s.tool === 'copy' && s.copyAngle ? { angle: s.copyAngle, about: s.base } : {}, s.tool === 'copy' && copyTo().length ? { storeys: copyTo() } : {});
              const dim = s.tool === 'copy' && s.dimension && s.ctx === s.dimension.id ? s.dimension : null;
              if (dim) { if (d[0] || d[1] || s.copyAngle) copyDimension(dim, d); } else if (s.tool === 'move') { if (d[0] || d[1]) wallMover.move(ids, d); } else add('copy_elements', Object.assign({ ids, dx: tidy(d[0]), dy: tidy(d[1]), dz: 0 }, turned));
            } else if (s.tool === 'array') {
              // Upprepa (K3): the two points give the step between the copies, the options the number in the row, the original included.
              const d = [q[0] - s.base[0], q[1] - s.base[1]];
              // A step of nothing keeps the element and the first point, so that the second can be given again.
              if (!d[0] && !d[1]) { s.error = t('model.edit.array.zero'); render(); return; }
              const row = planLines.spread(d, s.array);
              if ('error' in row) { s.error = t('model.edit.array.many'); render(); return; }
              add('array_elements', { ids, count: row.count, dx: row.d[0], dy: row.d[1], dz: 0, assembly: null });
            } else if (s.tool === 'rotate') {
              const angle = turnOf(s.base, /** @type {number[]} */ (s.ref), q);
              if (angle) wallMover.turn(ids, angle, s.base);
            } else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
              add('mirror_elements', { ids, start: s.base, end: q });
            }
            letGo(view);
          }
        } else if (s.tool === 'split') {
          // Dela: the point's place along the wall, from its start.
          if (s.picked === null) return;
          // A slab along the line between two points (P-969); the core carries it on to the slab's edges, and a line refused is drawn anew.
          if (!s.axis) {
            if (!s.base) { s.base = q; s.ref = null; }  // Esc lets the first point go, and the line's end with it
            else if (s.split.drain && !s.ref) { if (q[0] !== s.base[0] || q[1] !== s.base[1]) s.ref = q; }  // the drain's place is next (core 1.79.0)
            else if (s.ref || q[0] !== s.base[0] || q[1] !== s.base[1]) {
              const line = [s.base, s.ref || q];
              if (add('split_slab', Object.assign({ id: s.picked, line }, s.split.whole ? { across: 'whole' } : {}, s.ref ? { drains: [q] } : {}))) { s.drawn.push(...line); letGo(view); } else { s.base = null; s.ref = null; }
            }
            drawSketch(); render(); return;
          }
          const a = s.axis[0]; const b = s.axis[s.axis.length - 1];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const at = l ? ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l : 0;
          if (at > 0 && at < l) add('split_wall', { id: s.picked, at: tidy(at) });
          else s.error = t('model.edit.split.outside');
          letGo(view);
        } else if (s.tool === 'ends') {
          if (s.picked === null || !s.axis) return;
          if (!s.end) {
            // The end nearer the click is the one to drag.
            const a = s.axis[0]; const b = s.axis[s.axis.length - 1];
            s.end = Math.hypot(q[0] - a[0], q[1] - a[1]) <= Math.hypot(q[0] - b[0], q[1] - b[1]) ? 'start' : 'end';
            s.base = s.end === 'start' ? a : b;
          } else {
            if (q[0] !== s.base[0] || q[1] !== s.base[1]) wallMover.drag(s.picked, s.end, q);
            letGo(view);
          }
        }
        drawSketch();
        render();
      }
      /** Why a click that was to take an element took none: nothing is there, or what is there is a step not approved yet. @param {any} view @param {number} x @param {number} y */
      const missed = (view, x, y) => t(view && ((view.draftOn && view.draftOn(x, y)) || (view.draftAt && view.draftAt(x, y))) ? 'model.edit.miss.draft' : 'model.edit.miss');
      /**
       * A click of a wall tool (K1): Grundsula and Vänd act on the wall clicked (Grundsula on the marked ones when it is among them);
       * Dela takes the wall and then a point on it; Slå ihop the wall that stays and then the other; Justera the wall to align with
       * and then the walls to move; Förläng the walls and then the slab above them. The core checks what was clicked.
       * @param {any} view @param {number} x @param {number} y
       */
      function wallClick(view, x, y) {
        const id = s.tool === 'extend' && s.picked !== null ? aboveAt(view, x, y) : view && view.pickAt ? view.pickAt(x, y) : null;
        if (!id) { s.error = missed(view, x, y); return; }
        s.error = '';
        const marked = markedHere();
        const group = marked.length > 1 && marked.some((m) => String(m) === String(id)) ? marked.slice() : [id];
        if (s.tool === 'footing') { footings(group); return; }
        if (s.tool === 'flip' || s.tool === 'split') {
          if (s.tool === 'split' && view.typeOf && isSlab(view.typeOf(id))) { s.picked = id; s.axis = null; if (view.select) view.select([id]); return; }
          // Vänd is a mirror across the wall's own axis, so that it runs the other way with its layers on the other side.
          if (!view.axisOf) { s.error = t('model.edit.walls.plan'); return; }
          const axis = view.axisOf(id);
          if (!axis || axis.length < 2) { s.error = t(s.tool === 'split' ? 'model.edit.split.none' : 'model.edit.walls.nowall'); return; }
          if (view.fixedOf && view.fixedOf(id)) { s.error = t('model.edit.fixed'); return; }
          const ends = [axis[0].slice(0, 2), axis[axis.length - 1].slice(0, 2)];
          if (s.tool === 'flip') { add('mirror_elements', { ids: [id], start: ends[0], end: ends[1] }); return; }
          s.picked = id; s.axis = ends;
          if (view.select) view.select([id]);
          return;
        }
        if (s.picked === null) {
          s.picked = id; s.group = s.tool === 'extend' ? group : [id];
          if (view.select) view.select(s.group);
          return;
        }
        if (s.tool === 'merge') { if (!merge(view, s.picked, id)) return; }
        else if (s.tool === 'align') {
          const ids = group.filter((x) => String(x) !== String(s.picked));
          if (!ids.length) { s.error = t('model.edit.align.same'); return; }
          const turned = (/** @type {any} */ x) => { const a = view.axisOf ? view.axisOf(x) : null; return a && a.length >= 2 ? Math.atan2(a[a.length - 1][1] - a[0][1], a[a.length - 1][0] - a[0][0]) : null; };
          const way = turned(s.picked);
          if (way !== null && ids.some((x) => { const own = turned(x); return own !== null && Math.abs(Math.sin(own - way)) > 1e-3; })) { s.error = t('model.edit.align.parallel'); return; }
          add('align_walls', { ids, to: s.picked, side: s.side });
        } else if (s.tool === 'extend' && s.group.some((x) => String(x) === String(id))) { s.error = t('model.edit.extend.wall'); return; } else if (s.tool === 'extend') add('extend_walls', { ids: s.group.slice(), to: id });
        letGo(view);
      }
      /**
       * Slå ihop (P-1518): two walls on one line that meet end to end. What the plan shows to be impossible is said at once, with the
       * first wall still taken, and a wall that runs the other way is turned round first, as Vänd does it, or the core refuses it.
       * @param {any} view @param {any} a the wall that stays @param {any} b @returns {boolean} whether the tool is done with the walls
       */
      function merge(view, a, b) {
        const no = (/** @type {string} */ key) => { s.error = t(key); return false; };
        if (String(a) === String(b)) return no('model.edit.merge.same');
        const line = (/** @type {any} */ id) => { const x = view && view.axisOf ? view.axisOf(id) : null; return x && x.length >= 2 ? [x[0].slice(0, 2), x[x.length - 1].slice(0, 2)] : null; };
        const [p, q] = [line(a), line(b)]; const steps = [];
        if (p && q) {
          const long = (/** @type {number[][]} */ x) => Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]) || 1; const l = long(p); const m = long(q);
          const u = [(p[1][0] - p[0][0]) / l, (p[1][1] - p[0][1]) / l]; const off = (/** @type {number[]} */ c) => Math.abs((c[0] - p[0][0]) * u[1] - (c[1] - p[0][1]) * u[0]);
          const along = (/** @type {number[]} */ c) => (c[0] - p[0][0]) * u[0] + (c[1] - p[0][1]) * u[1]; const same = ((q[1][0] - q[0][0]) * u[0] + (q[1][1] - q[0][1]) * u[1]) / m;
          if (off(q[0]) > 0.001 || off(q[1]) > 0.001) return no('model.edit.merge.line');
          const [low, high] = [Math.min(along(q[0]), along(q[1])), Math.max(along(q[0]), along(q[1]))];
          if (Math.abs(low - l) > 0.001 && Math.abs(high) > 0.001) return no('model.edit.merge.apart');
          if (same < 0) steps.push({ tool: 'mirror_elements', args: { ids: [b], start: q[0], end: q[1] } });
        }
        steps.push({ tool: 'merge_walls', args: { ids: [a, b] } });
        if (steps.length > 1) addAll(steps); else add(steps[0].tool, steps[0].args);
        return true;
      }
      /** What Förläng takes the walls up to: in plan the roof over the point clicked, or else the slab, which lie there though only their edges are drawn. @param {any} view @param {number} x @param {number} y */
      function aboveAt(view, x, y) {
        const over = view && view.hitsAt ? view.hitsAt(x, y, (/** @type {string} */ type) => /^Ifc(Slab|Roof)/i.test(type), false, true) : []; const whole = (/** @type {any} */ id) => { const w = view.wholeOf ? view.wholeOf(id) : null; return w === null || w === undefined ? null : w; };
        const roof = over.find((/** @type {any} */ id) => isRoof(view.typeOf ? view.typeOf(id) : '')) || over.map(whole).find((/** @type {any} */ id) => id !== null);
        return roof || over[0] || (view && view.pickAt ? view.pickAt(x, y) : null);
      }
      /** Grundsula under walls, of the type or the size chosen. @param {any[]} ids */
      function footings(ids) { const type = s.types.footing || null; add('create_footings', { ids, width: type ? null : s.footing.width, depth: type ? null : s.footing.depth, name: null, type, below: s.footing.below }); }
      /**
       * A tool that has no place to ask for acts at once on what is marked, and its choices stay: Grundsula, Regelstomme and
       * Passa in ytskikt (P-1010); Flytta öppning takes the opening, and Vänd dörr has buttons for it. False for another tool. @param {any[]} ids
       */
      function actsOn(ids) { if (s.tool !== 'footing') return forms.take(ids); footings(ids.slice()); return true; }
      /** The line under the wall tools: what to click next. */
      function wallHint() {
        if (s.tool === 'footing' || s.tool === 'flip') return `model.edit.${s.tool}.pick`;
        if (s.tool === 'split' && s.picked !== null && !s.axis) return s.base && s.ref ? 'model.edit.split.slab.drain' : s.base ? 'model.edit.split.slab.second' : 'model.edit.split.slab.first';
        return s.picked === null ? `model.edit.${s.tool}.pick` : `model.edit.${s.tool}.second`;
      }
      /**
       * Lets go of the elements picked and the points given for them. A tool started from the element's own tools (F604 a) is done
       * with its step: the strip goes back to the element's tools with the element still chosen, as Revit's Modify tab does.
       * @param {any} view
       */
      function letGo(view) {
        const own = s.ctx;
        s.picked = null; s.group = []; s.base = null; s.ref = null; s.axis = null; s.end = '';
        if (own !== null) back(own, true);
        else {
          if (view && view.select) view.select([]);
          // What was marked before the tool is not left marked in the inspector alone.
          if (options.setMarked && options.marked && (options.marked() || []).length) options.setMarked([]);
        }
      }
      /** The step is made of the elements taken: they are no longer chosen in the view either, or the tool would start from them the next time it is chosen (P-853). */
      function letDone() { const own = s.ctx; letGo(options.handle()); if (own === null && options.setMarked) options.setMarked([]); }
      /** How many elements the tool at work has taken for its step. */
      const taken = () => (s.tool ? Math.max(s.group.length, s.picked === null ? 0 : 1) : 0);
      /** Lets go of the elements taken, for the view's Avmarkera; the tool stays. */
      function release() { if (!taken()) return; letGo(options.handle()); s.error = ''; drawSketch(); render(); }
      let toldTaken = 0;
      /** The end of the wall Dela measures from. @type {number[]|null} */ let cutFrom = null;
      /** The last point given: the end of the chain of walls, or the point to move, copy, turn or mirror from. */
      /**
       * Where the temporary dimension and a typed length count from (G5, G7): the end that stays while Ändpunkter drags the other, so
       * that the dimension is the wall's new length, as Revit shows it; else the last point.
       */
      function dimFrom() {
        // Dela: from the end of the wall nearer the pointer, the same one while a length is typed.
        if (s.tool === 'split' && s.axis && !s.end) {
          const a = s.axis[0]; const b = s.axis[s.axis.length - 1]; const q = s.hover;
          if (s.typed === '' && !locking()) cutFrom = q && Math.hypot(q[0] - b[0], q[1] - b[1]) < Math.hypot(q[0] - a[0], q[1] - a[1]) ? b : a;
          return cutFrom;
        }
        if (s.tool === 'ends' && s.end && s.axis) return s.end === 'start' ? s.axis[s.axis.length - 1] : s.axis[0];
        return lastPoint();
      }
      function lastPoint() {
        // Redigera form: the corner before the one dragged, so that the dimension is the side's length and Shift keeps its angle.
        if (s.tool === 'shape') { const sh = s.shape; return sh && sh.drag ? sh.ring[(sh.drag.i + sh.ring.length - 1) % sh.ring.length] : null; }
        return s.tool === 'wall' || alongLine() || s.tool === 'separator' || s.tool === 'propertyline' || s.tool === 'railing' ? s.chain[s.chain.length - 1] || null : TRANSFORMS.includes(s.tool) || s.tool === 'ends' || s.tool === 'split' || s.tool === 'beam' || s.tool === 'stair' || s.tool === 'grid' || s.tool === 'guideline' || buildTools.LINED.includes(s.tool) || s.aim ? s.base : s.tool === 'measure' ? s.measure[s.measure.length - 1] || null : s.tool === 'slab' || s.tool === 'roof' || s.tool === 'slabhole' || s.tool === 'cutterrain' || s.tool === 'existing' || buildTools.OUTLINED.includes(s.tool) ? (s.outline.length ? s.outline[s.outline.length - 1].slice(0, 2) : null) : null;
      }
      /**
       * Exakt inmatning (phase 2 d): a point as X and Y in the storey's plane, or as a length and an angle from the last point,
       * counter-clockwise from the storey's X axis; Enter in a field gives it. The values stay while the bar is drawn again.
       */
      function exactRow() {
        const field = (name) => {
          const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.exact.' + name), inputmode: 'decimal', inline: '', 'data-model-tools-exact-field': name, value: s.exactValues[name] || '' }));
          input.addEventListener('input', () => { s.exactValues[name] = input.value; input.error = ''; });
          return input;
        };
        const els = { x: field('x'), y: field('y'), length: field('length'), angle: field('angle') };
        /** The numbers of fields, or null with the faulty ones marked. */
        const read = (...names) => {
          const out = names.map((n) => (n === 'angle' ? measureText.number(els[n].value) : measureText.metres(els[n].value)));
          names.forEach((n, i) => { els[n].error = Number.isFinite(out[i]) ? '' : t('model.edit.exact.err.number'); });
          return out.every(Number.isFinite) ? out : null;
        };
        const point = () => { const v = read('x', 'y'); if (v) place([tidy(v[0]), tidy(v[1])]); };
        const polar = () => {
          const v = read('length', 'angle');
          if (!v) return;
          const from = lastPoint();
          if (!from) { s.error = t('model.edit.exact.err.first'); render(); return; }
          const a = (v[1] * Math.PI) / 180;
          // Along a door's wall the length is measured along it and the angle says which way.
          const rail = railNow(); const back = !!rail && Math.cos(a) * rail[0] + Math.sin(a) * rail[1] < -1e-9;
          place((rail ? rail.map((x) => (back ? -x : x)) : [Math.cos(a), Math.sin(a)]).map((x, i) => tidy(from[i] + v[0] * x)));
        };
        const enter = (fn) => (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); fn(); } };
        els.x.addEventListener('keydown', enter(point)); els.y.addEventListener('keydown', enter(point));
        els.length.addEventListener('keydown', enter(polar)); els.angle.addEventListener('keydown', enter(polar));
        return h('div', { class: 'dm-stack-sm', 'data-model-tools-exact': '' },
          h('div', { class: 'dm-row-wrap' }, els.x, els.y, basic.button({ label: t('model.edit.exact.point'), icon: 'map-pin', size: 'sm', title: t('model.edit.exact.point.tip'), 'data-model-tools-exact-point': '', onClick: point })),
          h('div', { class: 'dm-row-wrap' }, els.length, els.angle, basic.button({ label: t('model.edit.exact.polar'), icon: 'trending-up', size: 'sm', title: t('model.edit.exact.polar.tip'), 'data-model-tools-exact-polar': '', onClick: polar })),
          h('p', { class: 'dm-help dm-xs', text: t('model.edit.exact.plane') }));
      }
      /**
       * The wall under a click in plan, the model's (by its axis) or one drafted in the change set (by its ref), and how far along its
       * axis from its start the click is, an arc followed as it is drawn; null, with why, where there is none.
       * @param {any} view @param {number} x @param {number} y @returns {{id: any, ref: any, a: number[], b: number[], length: number, k: number}|null}
       */
      function wallAt(view, x, y) {
        if (!view || !view.axisOf) { s.error = t('model.edit.opening.plan'); return null; }
        // Only a wall takes the hole (create_opening's wall_id), so a footing or a slab along the wall's axis is passed over.
        const hitId = view.pickAt ? view.pickAt(x, y, isHost) : null;
        const drafted = hitId ? null : view.draftAt ? view.draftAt(x, y) : null;
        const id = hitId || (!drafted && s.host !== null && view.axisOf(s.host) ? s.host : null);
        const axis = id ? view.axisOf(id) : drafted ? drafted.pts : null;
        if (!axis || axis.length < 2) { s.error = t('model.edit.opening.nowall'); return null; }
        const f = frame();
        const hit = onPlane(view.rayIfc(x, y), f.origin[2]);
        if (!hit) return null;
        const q = toStorey(f, hit);
        let length = 0; let k = 0; let near = Infinity;
        for (let i = 1; i < axis.length; i++) {
          const [p, r] = [axis[i - 1], axis[i]]; const l = Math.hypot(r[0] - p[0], r[1] - p[1]);
          if (!(l > 0)) continue;
          let along = ((q[0] - p[0]) * (r[0] - p[0]) + (q[1] - p[1]) * (r[1] - p[1])) / l;
          // Past the axis's ends the wall goes on straight, as a joined wall's body does.
          if (i > 1) along = Math.max(0, along);
          if (i < axis.length - 1) along = Math.min(l, along);
          const d = Math.hypot(p[0] + (r[0] - p[0]) * along / l - q[0], p[1] + (r[1] - p[1]) * along / l - q[1]);
          if (d < near) { near = d; k = length + along; }
          length += l;
        }
        return { id, ref: id || (drafted && drafted.ref), a: axis[0], b: axis[axis.length - 1], length, k, straight: axis.length === 2 };
      }
      /**
       * Dörr or Fönster (phase 2 e): a click on a wall in plan, the model's (by its axis) or one drafted in the change set (by its
       * ref), cuts an opening there, centred on the click along the wall and on the grid, filled with a door or a window of the size
       * given. The 3D view has no axes, so there the tool asks for the plan.
       * @param {any} view @param {number} x @param {number} y
       */
      /** How an untyped door opens as chosen; nothing in IFC2X3, where only a type says it. */
      const opens = () => (/^IFC2X3/i.test(String(options.schema ? options.schema() || '' : '')) ? '' : s.openings.door.operation);
      function opening(view, x, y) {
        const wall = wallAt(view, x, y);
        if (!wall) return;
        const { id, a, b, length, k } = wall;
        // A door or window type gives the size; the sill is the tool's.
        const typed = typesOf(s.tool).find((x) => x.ref === s.types[s.tool]) || null;
        const o = s.openings[s.tool];
        const ring = s.tool === 'recess' && s.recess.round ? s.recess.diameter : null;
        const width = ring || (typed && typed.width > 0 ? typed.width : o.width);
        if (!(length >= width)) { s.error = t('model.edit.opening.narrow'); return; }
        let offset = Math.min(length - width, Math.max(0, round(k - width / 2, s.grid > 0 ? s.grid : 0.1)));
        // Urtag (K3): a recess of the depth given into the wall from the side given, left empty (IfcOpeningElement RECESS); its start
        // along the wall exactly as typed, else centred on the click on the grid, and its name when given. A depth of 0 goes through the
        // wall, and a round one (core 1.87.0) has a diameter: offset and sill are where the square around the circle starts.
        if (s.tool === 'recess') {
          const typedAt = String(recessAt.at).trim() === '' ? NaN : numberOf(recessAt.at);
          // The bottom of a recess is inside the wall; what goes through it is an opening.
          const thick = wall.straight ? bodyThick(id && view.outlineOf ? view.outlineOf(id) : null, a, b, length) : NaN;
          if (s.recess.depth >= thick - 0.001) { s.error = t('model.edit.recess.deep', { depth: i18n.formatNumber(s.recess.depth), thickness: i18n.formatNumber(thick) }); return; }
          if (Number.isFinite(typedAt)) {
            // Within the wall's body, which reaches past its axis's ends where it is joined at a corner (#5): the core's own bound.
            const [lo, hi] = bodySpan(id && view.outlineOf ? view.outlineOf(id) : null, a, b, length);
            const m = (v) => i18n.formatNumber(Math.round(v * 10000) / 10000);
            if (typedAt < lo - 1e-9 || typedAt + width > hi + 1e-9) { s.error = t('model.edit.recess.at.outside', { from: m(lo), to: m(hi) }); return; }
            offset = typedAt;
          }
          add('create_opening', Object.assign({ wall_id: wall.ref, offset: tidy(offset), sill: o.sill, width: ring ? null : o.width, height: ring ? null : o.height, fill: null, name: recessAt.name.trim() || null },
            ring ? { diameter: ring } : {}, s.recess.depth > 0 ? { depth: s.recess.depth, side: s.recess.side } : {}));
          return;
        }
        add('create_opening', Object.assign({ wall_id: wall.ref, offset: tidy(offset), sill: o.sill, fill: s.tool }, typed ? { type: typed.ref, width: typed.bare ? o.width : null, height: typed.bare ? o.height : null } : Object.assign({ width: o.width, height: o.height }, s.tool === 'door' && opens() ? { operation: opens() } : {})));
      }
      /**
       * Rum: a click inside a room in plan makes it a space (create_spaces) with the number, the name and the height given; the number,
       * when it ends in digits, counts up after each room, so that a row of rooms is numbered by clicking them in turn. The point is
       * the click's, not snapped, since a room is found by a point inside it; a room the model has a space in already is refused.
       * @param {any} view @param {number} x @param {number} y
       */
      function spaceClick(view, x, y) {
        const f = frame();
        const hit = view && view.rayIfc ? onPlane(view.rayIfc(x, y), f.origin[2]) : null;
        if (!hit) return;
        const r = s.space;
        const name = r.name.trim();
        if (!name) { s.error = t('model.edit.space.noname'); return; }
        const room = view.spaceAt ? view.spaceAt(x, y) : null;
        if (room !== null && room !== undefined) { s.error = t('model.edit.space.taken'); return; }
        const q = toStorey(f, hit);
        const at = [tidy(round(q[0], 0.001)), tidy(round(q[1], 0.001))];
        const number = r.number.trim();
        const height = r.height.trim() === '' ? null : numberOf(r.height);
        if (add('create_spaces', { storey: storeyArg(), rooms: [Object.assign({ at, index: null, name, long_name: null, number: number || null, room_type: null }, r.external ? { external: true } : {})], height })) r.number = nextNumber(number);
      }
      /** Whether the tool's element takes a type: a column (IfcColumn), a beam (IfcBeam); define_type makes none for a stud (IfcMember). */
      const typable = () => !!CLASSES[s.tool] && classNow() === CLASSES[s.tool];
      /** The IFC class the tool creates: Balk's and Pelare's own choice (IfcMember for a stud), else the tool's. */
      const classNow = () => (s.tool === 'beam' || s.tool === 'column' ? s[s.tool].cls : CLASSES[s.tool]);
      /** The type chosen for Balk or Pelare when it gives the profile (define_type profile): then the element takes it, IFC's own way. */
      const profileType = (kind) => { const x = typable() ? typesOf(kind).find((y) => y.ref === s.types[kind]) : null; return x && x.profile ? x : null; };
      /**
       * create_element's shape for Balk or Pelare, every key given: the type's profile, or a rectangle (x by y), a circle (radius) or
       * an I section (x the flanges' width, y the depth, wall the web, flange the flanges, section its designation), extruded depth
       * metres along z (standing) or x (lying, from `at` in the direction of rotation). @param {'beam'|'column'} kind
       * @param {number} depth @param {'x'|'z'} along
       */
      function partShape(kind, depth, along) {
        const o = s[kind];
        const out = { profile: o.profile, x: null, y: null, radius: null, outline: null, wall: null, flange: null, fillet: null, section: null, depth: tidy(depth), along };
        if (profileType(kind)) { out.profile = 'type'; return out; }
        if (o.ready) return Object.assign(out, steel.profileOf(o.ready));
        if (o.profile === 'circle') out.radius = o.radius;
        else { out.x = o.x; out.y = o.y; }
        if (o.profile === 'i') Object.assign(out, { wall: o.wall, flange: o.flange, section: o.section.trim() || null });
        return out;
      }
      /** The profile Balk has now: the type's, or the one of its fields. */
      const beamShape = () => { const type = profileType('beam'); return type ? type.sizes : partShape('beam', 0, 'x'); };
      /** Balk's step from its start to its end: lying from the start in the line's direction, as long as the line, z above the storey. */
      function beamArgs(a, b) {
        const o = s.beam; const held = beamLevel.heldBy(o.level, beamShape()); const z = tidy(o.z);
        if (o.rise) {
          // One end higher (P-821): along a line of two points at their own heights (create_element's shape.path), the profile at right angles to it.
          return { storey: homeArg(), ifc_class: o.cls, predefined_type: o.predefined || null, type: typable() ? s.types.beam || null : null, name: o.name.trim() || null, at: null, z: null, rotation: null,
            shape: Object.assign(partShape('beam', 0, 'x'), { depth: null, along: null, path: [[a[0], a[1], z], [b[0], b[1], tidy(z + o.rise)]] }, held ? { line: held } : {}) };
        }
        return { storey: homeArg(), ifc_class: o.cls, predefined_type: o.predefined || null, type: typable() ? s.types.beam || null : null, name: o.name.trim() || null, at: a, z,
          rotation: tidy(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI), shape: Object.assign(partShape('beam', Math.hypot(b[0] - a[0], b[1] - a[1]), 'x'), held ? { line: held } : {}) };
      }
      /**
       * Pelare's step at a point: a column, or a standing stud (IfcMember STUD), standing from the storey, turned the degrees given,
       * as high as given. @param {number[]} q
       */
      function columnArgs(q) {
        const o = s.column;
        const stud = o.cls === 'IfcMember';
        return { storey: homeArg(), ifc_class: o.cls, predefined_type: stud ? 'STUD' : null, type: stud ? null : s.types.column || null, name: o.name.trim() || null, at: q, z: 0, rotation: o.rotation, shape: partShape('column', o.height, 'z') };
      }
      /** Whether Balk follows a line of points instead of running between two clicks (core 1.57.0). */
      const alongLine = () => !!onPath() || (s.tool === 'beam' && s.beamWay === 'path');
      /** Balk's step along the points drawn (create_element's shape.path), at its height; a step refused keeps them. */
      function beamLine() {
        if (onPath()) { onPath().end(); if (s.error) render(); return; }
        const o = s.beam; const held = beamLevel.heldBy(o.level, beamShape()); const shape = Object.assign(partShape('beam', 0, 'x'), { depth: null, along: null, path: s.chain.map((q) => [q[0], q[1], tidy(o.z)]) }, held ? { line: held } : {});
        if (!add('create_element', { storey: homeArg(), ifc_class: o.cls, predefined_type: o.predefined || null, type: typable() ? s.types.beam || null : null, name: o.name.trim() || null, at: null, z: null, rotation: null, shape })) return;
        s.drawn.push(...s.chain); s.chain = [];
      }
      /** Bjälklag's step with its drains; a step refused keeps them. */
      function drained() {
        if (!s.aim || !add('create_slab', slabArgs(s.aim.outline, null, null))) return;
        s.drawn.push(...s.aim.outline); s.aim = null; s.base = null;
      }
      /** Whether Tak's or Bjälklag's outline closed waits for two clicks that give its direction (Peka ut). */
      function aims(outline = null) {
        // Over inner corners a gable roof has a ridge along each wing and no direction (P-1107).
        if (s.tool === 'roof') return dirOf() && s.roof.dir === 'pick' && !(s.roof.shape === 'gable' && outline && !roofShapes.isConvex(outline));
        return s.tool === 'slab' && s.slope.kind !== 'none' && (s.slope.dir === 'pick' || s.slope.kind === 'drains');
      }
      /** Tak's or Bjälklag's step over an outline closed, or the outline kept until its direction's two clicks; false when the ridge's height does not go with it. @param {number[][]} outline @param {number|null} [eaves] a roof's, when the walls marked say it */
      function outlined(outline, eaves = /** @type {number|null} */ (null)) {
        if (aims(outline)) s.aim = Object.assign({ tool: s.tool, outline, eaves }, s.tool === 'slab' && s.slope.kind === 'drains' ? { drains: [] } : {});
        else {
          const roof = s.tool === 'roof' ? roofArgs(outline, s.roof.dir === 'angle' && dirOf() ? s.roof.direction : null, eaves) : null; if (s.tool === 'roof' && !roof) return false;
          if (roof ? addRoof(roof) : add('create_slab', slabArgs(outline, null, null))) s.drawn.push(...outline.map((p) => p.slice(0, 2)));
        }
        return true;
      }
      /** Whether Tak's shape takes a direction: a gable's ridge or the way a shed roof falls (core 1.38.0). */
      const dirOf = () => s.roof.shape === 'gable' || s.roof.shape === 'shed';
      /**
       * Bjälklag's step over its outline: its thickness or type and Egenskaper, and with a slope (core 1.38.0) its direction in
       * degrees (the clicks' or the one typed), its angle or rise, and where its top lies at the storey (the first click, else the
       * outline's lowest corner). @param {number[][]} outline @param {number|null} direction @param {number[]|null} at
       */
      function slabArgs(outline, direction, at) {
        const type = s.types.slab;
        const args = Object.assign({ storey: homeArg(), outline, thickness: type ? null : s.slabThickness, type: type || null }, propsArgs(false));
        const sl = s.slope;
        if (sl.kind === 'drains') args.falls = { drains: (s.aim && s.aim.drains || []).slice(), fall: sl.fall, depth: null, underside: sl.underside };
        else if (sl.kind !== 'none') args.slope = { direction: direction !== null ? direction : sl.direction, angle: sl.kind === 'angle' ? sl.angle : null, rise: sl.kind === 'rise' ? sl.rise : null, at: at || null };
        return args;
      }
      /**
       * Tak's step over its outline (core 1.38.0): the shape, pitch, overhang, thickness or type, eaves height (empty: on the walls)
       * and, for a gable or shed roof, its direction in degrees, or null for the core's own (a gable's ridge along the longest side);
       * a gambrel or mansard roof also the pitch of its lower face and where it breaks (empty: the core's third), a gambrel its ridge.
       * With the ridge's height given instead of the pitch (P-963) the pitch is found, or s.error says why not and the answer is null.
       * @param {number[][]} outline @param {number|null} direction @param {number|null} [eaves] where they lie when none is typed; null leaves them to the core
       */
      function roofArgs(outline, direction, eaves = null) {
        const r = s.roof; const type = typable() ? s.types.roof : '';
        const base = String(r.base).trim() === '' ? eaves : numberOf(r.base);
        const broken = BROKEN_ROOFS.includes(r.shape); const at = String(r.break).trim() === '' ? null : numberOf(r.break);
        // Over inner corners every wing has a ridge of its own, so neither ridge nor direction is told.
        const corners = roofShapes.tidyRing(outline); const no = edgeRound.roofNo(r.shape, corners); const wings = !roofShapes.convex(corners);
        if (no) { s.error = t('edgeround.err.roof.' + no); return null; }
        const args = Object.assign({ storey: homeArg(), shape: r.shape, outline, pitch: r.shape === 'flat' ? null : r.pitch, overhang: r.overhang, thickness: type ? null : r.thickness, ridge: r.shape === 'gambrel' && r.ridge !== 'auto' && !wings ? r.ridge : null,
          base: Number.isFinite(base) ? base : null, name: r.name.trim() || null, type: type || null, direction: dirOf() && !(r.shape === 'gable' && wings) ? direction : null },
          broken ? { lower_pitch: r.lower, break: Number.isFinite(at) ? at : null } : null);
        if (!roofRidge.on(r)) return args;
        const st = facility() ? null : storey();
        const got = roofRidge.settle(args, { ridge: numberOf(r.top), thickness: roofRidge.thicknessOf(typesOf('roof').find((x) => x.ref === type), options.ops ? options.ops() || [] : []), eaves: () => (st ? roofRidge.eavesOf(options.planOf ? options.planOf(keyOf(st)) : null, options.pending ? options.pending() || [] : [], keyOf(st)) : null) });
        if (got.error) { s.error = got.error; return null; }
        r.found = got.pitch; return got.args;
      }
      /** The shallowest step a straight stair may be drawn with, in metres: less is nothing to stand on, and the clicks lie too near. */
      const LEAST_GOING = 0.1;
      /**
       * The steps of a straight stair from a to b as the core counts them: the risers shared over the rise, the treads over the run.
       * Null when nothing says how high it goes, with no storey above and nothing typed. @param {number[]} a @param {number[]} b
       */
      function stepsOf(a, b) {
        const typed = numberOf(s.stair.rise); const rise = typed > 0 ? typed : flights.up();
        if (!(rise > 0)) return null;
        const run = tidy(Math.hypot(b[0] - a[0], b[1] - a[1])); const landing = numberOf(s.stair.landing);
        const risers = Math.max(2, Math.ceil(rise / s.stair.max - 1e-6)); const treads = Math.max(1, risers - (landing > 0 ? 2 : 1));
        return { rise, run, risers, riser: rise / risers, going: (run - (landing > 0 ? landing : 0)) / treads };
      }
      /** Where the stair's own middle runs when a side of it was drawn (G223): half its width in from that side, seen upward. @param {number[]} a @param {number[]} b @returns {number[][]} */
      function stairMiddle(a, b) {
        const run = Math.hypot(b[0] - a[0], b[1] - a[1]); const side = { left: -1, right: 1 }[s.stair.line] || 0;
        if (!side || !(run > 1e-6) || flights.spiral()) return [a, b];
        const k = side * s.stair.width / 2; const [dx, dy] = [-(b[1] - a[1]) / run * k, (b[0] - a[0]) / run * k];
        return [a, b].map((p) => [tidy(p[0] + dx), tidy(p[1] + dy)]);
      }
      /** The straight stair between its foot and the pointer: how wide it is, and what its steps become. @returns {any[]} */
      function stairSketch() {
        if (s.tool !== 'stair' || s.stair.turn !== 'straight' || !s.base || !s.hover || flights.spiral()) return [];
        const [a, b] = stairMiddle(s.base, s.hover); const run = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(run > 1e-6)) return [];
        const u = [(b[0] - a[0]) / run, (b[1] - a[1]) / run]; const at = (l, k) => [a[0] + u[0] * l - u[1] * k, a[1] + u[1] * l + u[0] * k]; const half = s.stair.width / 2;
        const as = facility() || flights.on('stair') ? null : stepsOf(a, b);
        return [{ pts: [at(0, -half), at(run, -half), at(run, half), at(0, half), at(0, -half)], at: at(run / 2, half + 0.3), label: as ? t('model.edit.stair.label', { n: as.risers, riser: i18n.formatNumber(as.riser, { maximumFractionDigits: 3 }), going: i18n.formatNumber(Math.max(0, as.going), { maximumFractionDigits: 2 }) }) : '' }];
      }
      /**
       * Trappa's step from a to b (core 1.38.0), and its railing: a straight stair rises from a to b (stair.end), its treads sharing
       * the run; a turning one rises from a toward b, a quarter or a half turn to the side chosen. The risers are found from the rise
       * (empty: up to the storey above), none higher than Högsta steg. A railing chosen follows the stair as its part, one step after
       * it, which Ångra steg takes back with the stair. @param {number[]} a @param {number[]} b
       */
      function stair(a, b) {
        const o = s.stair; [a, b] = stairMiddle(a, b);
        if (o.turn === 'straight' && !facility() && !flights.on('stair')) {
          const as = stepsOf(a, b);
          if (!as) { s.error = t('model.edit.stair.nostorey'); return false; }
          if (as.going < LEAST_GOING) { s.error = t('model.edit.stair.steep', { rise: mm(as.rise), length: mm(as.run), going: mm(as.going) }); return false; }
        }
        const turn = o.turn === 'straight' ? null : /left/.test(o.turn) ? 'left' : 'right';
        const rise = String(o.rise).trim() === '' ? null : numberOf(o.rise);
        const landing = String(o.landing).trim() === '' ? null : numberOf(o.landing);
        if (facility() && !flights.on('stair') && !(rise > 0)) { s.error = t('model.edit.stair.norise'); return false; }
        const args = { storey: homeArg(), ifc_class: 'IfcStair', predefined_type: null, type: null, name: o.name.trim() || null, at: a, z: 0,
          rotation: turn ? tidy(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) : null, shape: null,
          stair: { risers: null, riser_height: null, tread_length: null, width: o.width, thickness: null, landing: Number.isFinite(landing) && landing > 0 ? landing : null, turn, first: null,
            angle: /^back/.test(o.turn) ? 180 : null, rise: Number.isFinite(rise) && rise > 0 ? rise : null, max_riser: o.max, end: turn ? null : b }, part_of: null, host: null };
        flights.build(args.stair);
        if (!flights.turn(args, a, b)) return false;
        if (flights.on('stair')) return flights.flight('stair', a, b, args);
        if (!add('create_element', args)) return false;
        const whole = lastRef;
        if (o.rail !== 'none' && whole) {
          const out = options.add('create_element', { storey: null, ifc_class: 'IfcRailing', predefined_type: 'HANDRAIL', type: null, name: null, at: null, z: null, rotation: null, shape: null, stair: null,
            railing: Object.assign({ path: null, height: o.railHeight, rail: 0.04, spacing: null, panel: null, sides: o.rail, inset: o.inset }, o.railStart === 'open' ? {} : { start: o.railStart }, o.railEnd === 'open' ? {} : { end: o.railEnd }), part_of: whole, host: null }) || {};
          if (out.error) s.error = String(out.error);
          else if (out.description) s.made.push({ description: String(out.description), start: null, end: null, classifies: true });
          if (options.onChange) options.onChange();
        }
        return true;
      }
      /**
       * Räcke's step along the path drawn (create_element's railing, core 1.12.0): the rail at its height, posts at most the spacing
       * apart and a panel when given; closed round when it ends on its first point. @param {boolean} closed
       */
      function railingLine(closed) {
        const o = s.railing;
        // On a wall: refused, the points stay for another try.
        if (handrail.on()) { if (handrail.end(closed, o.name.trim())) { s.drawn.push(...s.chain); s.chain = []; } return; }
        const path = closed ? s.chain.concat([s.chain[0]]) : s.chain.slice();
        const panel = String(o.panel).trim() === '' ? null : numberOf(o.panel);
        if (add('create_element', { storey: homeArg(), ifc_class: 'IfcRailing', predefined_type: o.predefined || null, type: typable() ? s.types.railing || null : null, name: o.name.trim() || null, at: null, z: 0, rotation: null, shape: null, stair: null,
          railing: { path, height: o.height, rail: o.rail, spacing: o.spacing, panel: Number.isFinite(panel) && panel > 0 ? panel : null }, part_of: null, host: null })) s.drawn.push(...s.chain);
        s.chain = [];
      }
      // ---- Rutnät (PLAN 27 d, core 1.47.0) ----------------------------------------------------------------------------------
      /** A vector of the storey's plane in a grid's turned by `angle` radians against it. @param {number[]} d @param {number} angle */
      const turned = (d, angle) => { const c = Math.cos(-angle); const sn = Math.sin(-angle); return [tidy(c * d[0] - sn * d[1]), tidy(sn * d[0] + c * d[1])]; };
      /**
       * The axes as they will be, in the storey's plane, for the sketch: a system's at the pointer, those drawn one by one, or the grid
       * being changed with its moves, without those removed and with those added. @returns {Array<{name: string, pts: number[][]}>}
       */
      function gridSketch() {
        const g = s.gridDraw; const e = s.gridEdit;
        if (e) return e.rows.filter((r) => !r.remove).map((r) => ({ name: r.name, pts: r.pts.map((p) => [p[0] + (r.dx || 0), p[1] + (r.dy || 0)]) }));
        if (g.way === 'axes') return g.axes;
        if (!s.hover) return [];
        if (g.way === 'radial') { const radial = gridRadialOf(false); return radial ? planSnap.gridAxes({ radial, origin: s.hover, rotation: g.rotation }).map((x) => ({ name: x.tag, pts: x.pts })) : []; }
        if (g.way !== 'system') return [];
        return planSnap.gridAxes({ rectangular: g, origin: s.hover, rotation: g.rotation }).map((x) => ({ name: x.tag, pts: x.pts }));
      }
      /** The names of the grids the model and the change set have, in lower case, so that a new one gets a name of its own. */
      function gridNames() {
        const out = new Set();
        const put = (n) => { if (n) out.add(String(n).trim().toLowerCase()); };
        const view = options.handle();
        if (view && view.gridsOf) for (const g of view.gridsOf()) put(g.name);
        if (options.planOf) for (const x of storeys()) { const p = options.planOf(keyOf(x)); for (const g of (p && p.grids) || []) put(g.name); }
        for (const op of opsNow()) if (op && op.tool === 'create_grid') put(op.name);
        return out;
      }
      /** Rutnät, or Rutnät 2, 3 … where the name is taken. */
      function gridDefault() {
        const base = t('model.edit.grid.name.default'); const used = gridNames();
        let name = base;
        for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
        return name;
      }
      /**
       * create_grid's container: the storey modelled on, its building (the change set's own by its ref) or the site (the model's by its
       * name, else the change set's create_site); null when there is none.
       */
      function gridContainer() {
        const where = s.gridDraw.where;
        if (where === 'storey') return storeyArg();
        const ops = opsNow();
        if (where === 'building') {
          const st = storey(); const name = (st && st.building) || (options.buildings ? (options.buildings() || [])[0] : null) || null;
          const made = name ? ops.find((op) => op && (op.tool === 'create_building' || op.tool === 'copy_building') && op.name === name && op.ref) : null;
          return made ? made.ref : name;
        }
        const site = options.site ? options.site() : null;
        const made = ops.find((op) => op && op.tool === 'create_site' && op.ref);
        return site || (made ? made.ref : null);
      }
      /** The other storeys a grid on a storey is referenced on (create_grid's storeys), or null. */
      function gridStoreys() {
        const here = storeyArg();
        const keys = storeys().map(keyOf);
        const also = s.gridDraw.where === 'storey' ? s.gridDraw.also.filter((k) => k !== here && keys.includes(k)) : [];
        return also.length ? also : null;
      }
      /** The arguments every create_grid shares: its name, container and storeys; null with the error said when it has no container. */
      function gridHead() {
        const container = gridContainer();
        if (!container) { s.error = t('model.edit.grid.nowhere.' + s.gridDraw.where); return null; }
        return { name: s.gridDraw.name.trim() || gridDefault(), container, storeys: gridStoreys() };
      }
      /**
       * Rutnät's System: one create_grid of x_count by y_count bays, its A1 at the point given and turned as given; on the site in the
       * project's plan, the storey's turn added. @param {number[]} q
       */
      function gridSystem(q) {
        const g = s.gridDraw; const head = gridHead();
        if (!head) return;
        const site = g.where === 'site';
        const args = Object.assign(head, { rectangular: { x_spacing: g.x_spacing, x_count: g.x_count, y_spacing: g.y_spacing, y_count: g.y_count }, u_axes: null, v_axes: null,
          origin: site ? world(q) : q, rotation: tidy(g.rotation + (site ? frame().angle * 180 / Math.PI : 0)) });
        if (add('create_grid', args)) { s.drawn.push(q); g.name = ''; }
      }
      /**
       * Radiellt's radial (catalogue 1.43.0): r_count circles r_spacing metres apart, the first r_spacing from the centre; a_count lines
       * a_step degrees apart from the arcs' start (0° for full circles); the arcs from arc_start to arc_end degrees, both empty for full
       * circles; inner and outer as given (empty: null). null when the values do not hold, with the error said when `say`.
       * @param {boolean} say
       */
      function gridRadialOf(say) {
        const g = s.gridDraw;
        const opt = (v) => { const x = String(v === null || v === undefined ? '' : v).trim(); return x ? numberOf(x) : null; };
        const start = opt(g.arc_start); const end = opt(g.arc_end); const inner = opt(g.inner); const outer = opt(g.outer);
        const wrong = (key) => { if (say) s.error = t(key); return null; };
        if ([start, end, inner, outer].some((v) => v !== null && !Number.isFinite(v))) return wrong('model.edit.exact.err.number');
        if ((start === null) !== (end === null)) return wrong('model.edit.grid.radial.both');
        if (start !== null && !(end > start && end - start < 360)) return wrong('model.edit.grid.radial.extent');
        const radii = Array.from({ length: g.r_count }, (_, i) => tidy((i + 1) * g.r_spacing));
        const angles = Array.from({ length: g.a_count }, (_, i) => tidy((start || 0) + i * g.a_step));
        if (angles[angles.length - 1] - angles[0] >= 360) return wrong('model.edit.grid.radial.turn');
        if (start !== null && angles[angles.length - 1] > end + 1e-9) return wrong('model.edit.grid.radial.outside');
        if ((inner !== null && inner < 0) || (outer !== null && !(outer > (inner || 0)))) return wrong('model.edit.grid.radial.reach');
        return { center: null, radii, angles, start_angle: start, end_angle: end, inner, outer };
      }
      /**
       * Rutnät's Radiellt (catalogue 1.43.0): one create_grid of circles and lines about the point given, its x turned as given; on the
       * site in the project's plan, the storey's turn added. @param {number[]} q
       */
      function gridRadial(q) {
        const g = s.gridDraw; const radial = gridRadialOf(true);
        if (!radial) return;
        const head = gridHead();
        if (!head) return;
        const site = g.where === 'site';
        const args = Object.assign(head, { rectangular: null, radial, u_axes: null, v_axes: null,
          origin: site ? world(q) : q, rotation: tidy(g.rotation + (site ? frame().angle * 180 / Math.PI : 0)) });
        if (add('create_grid', args)) { s.drawn.push(q); g.name = ''; }
      }
      /**
       * An axis from a to b, drawn one by one or added to the grid being changed: its direction the one chosen, or by its angle in the
       * grid's plane (nearer the y axis U, else V), and the next tag of that direction no axis has (A … Z, AA …; 1, 2 …).
       * @param {number[]} a @param {number[]} b
       */
      function gridAxis(a, b) {
        const e = s.gridEdit;
        const d = turned([b[0] - a[0], b[1] - a[1]], e ? e.grid.angle : 0);
        const dir = s.gridDraw.dir !== 'auto' ? s.gridDraw.dir : Math.abs(d[1]) >= Math.abs(d[0]) ? 'u' : 'v';
        const name = gridNextTag(dir, e ? e.rows : s.gridDraw.axes);
        if (e) e.rows.push({ tag: name, name, dir, pts: [a, b], dx: 0, dy: 0, remove: false, added: true });
        else s.gridDraw.axes.push({ name, dir, pts: [a, b] });
        s.error = '';
      }
      /** The next tag of a direction that none of the rows kept has (A … Z, AA …; 1, 2 …). @param {string} dir @param {any[]} rows */
      function gridNextTag(dir, rows) {
        const used = new Set(rows.filter((r) => !r.remove).map((r) => r.name.trim()));
        let n = 0;
        while (used.has(planSnap.gridTag(dir, n))) n++;
        return planSnap.gridTag(dir, n);
      }
      /** The first circle of the grid being changed (a radial grid's), whose centre and extent a new circle takes; null without one. */
      const gridArcOf = () => { const r = s.gridEdit ? s.gridEdit.rows.find((x) => x.arc && !x.added) : null; return r ? r.arc : null; };
      /**
       * A circle's points in the storey's plane for the grid being changed: about its centre there (the grid's own turned and moved
       * into the storey's), its extent's degrees turned by the grid's. @param {any} arc {own, radius, start_angle, end_angle}
       */
      function gridArcPoints(arc) {
        const e = s.gridEdit; const c = Math.cos(e.grid.angle); const sn = Math.sin(e.grid.angle);
        const o = arc.own || [0, 0]; const turn = e.grid.angle * 180 / Math.PI;
        const center = [e.grid.at[0] + c * o[0] - sn * o[1], e.grid.at[1] + sn * o[0] + c * o[1]];
        return planSnap.arcPoints(center, arc.radius, arc.start_angle === null ? null : arc.start_angle + turn, arc.end_angle === null ? null : arc.end_angle + turn)
          .map((p) => [tidy(p[0]), tidy(p[1])]);
      }
      /**
       * Ändra ett rutnät with Riktning Cirkel: a new U axis, a circle about the grid's circles' centre through the point clicked, over
       * their extent; its radius can be typed after. @param {number[]} q
       */
      function gridArcAt(q) {
        const e = s.gridEdit; const tpl = gridArcOf();
        if (!e || !tpl) return;
        const radius = tidy(Math.hypot(q[0] - tpl.center[0], q[1] - tpl.center[1]));
        if (!(radius >= 0.01)) { s.error = t('model.edit.grid.arc.centre'); return; }
        const arc = { own: (tpl.own || [0, 0]).slice(), radius, start_angle: tpl.start_angle, end_angle: tpl.end_angle };
        const name = gridNextTag('u', e.rows);
        e.rows.push({ tag: name, name, dir: 'u', pts: gridArcPoints(arc), dx: 0, dy: 0, remove: false, added: true, arc });
        s.error = '';
      }
      /** A tag of the axes given that is empty or used twice, as the error to say; '' when all are fine. @param {string[]} tags */
      function tagsWrong(tags) {
        if (tags.some((x) => !x)) return t('model.edit.grid.notag');
        const twin = tags.find((x, i) => tags.indexOf(x) !== i);
        return twin ? t('model.edit.grid.twin', { tag: twin }) : '';
      }
      /**
       * Klar of Axel för axel: one create_grid of the axes drawn, U and V each at least one; on the site in the project's plan. True
       * when it went in.
       */
      function writeGridAxes() {
        const g = s.gridDraw;
        const u = g.axes.filter((a) => a.dir === 'u'); const v = g.axes.filter((a) => a.dir === 'v');
        if (!u.length || !v.length) { s.error = t('model.edit.grid.needboth'); return false; }
        const wrong = tagsWrong(g.axes.map((a) => a.name.trim()));
        if (wrong) { s.error = wrong; return false; }
        const head = gridHead();
        if (!head) return false;
        const at = g.where === 'site' ? world : (p) => p.slice();
        const axis = (a) => ({ tag: a.name.trim(), start: at(a.pts[0]), end: at(a.pts[1]) });
        if (!add('create_grid', Object.assign(head, { rectangular: null, u_axes: u.map(axis), v_axes: v.map(axis), origin: null, rotation: null }))) return false;
        s.drawn.push(...g.axes.flatMap((a) => a.pts)); g.axes = []; g.name = '';
        return true;
      }
      /** Whether a press may take an axis: a grid is being changed, or one is under the pointer in plan. @param {number} x @param {number} y */
      const overGrid = (x, y) => { const v = options.handle(); return !!s.gridEdit || !!(v && v.gridAt && v.gridAt(x, y)); };
      /**
       * Ändra ett rutnät for a grid chosen in Struktur (P-513): the tool with that grid of the plan taken, or waiting for a click where
       * the storey shown has none of it. @param {number} id the grid's STEP id @param {string} [guid] its GlobalId
       */
      function editGrid(id, guid) {
        if (s.tool !== 'grid') use('grid');
        s.gridDraw.way = 'edit'; s.gridEdit = null; s.base = null;
        const v = options.handle();
        const g = v && v.gridsOf ? v.gridsOf().find((x) => x.id === id || (!!guid && x.guid === guid)) : null;
        if (g) takeGrid(g);
        drawSketch(); render();
        return !!g;
      }
      /** Ändra ett rutnät: the grid whose line is at the point of the plan is taken, its axes as rows to change. @param {any} view @param {number} x @param {number} y */
      function pickGrid(view, x, y) {
        if (!view || !view.gridAt) { s.error = t('model.edit.grid.edit.plan'); return; }
        const g = view.gridAt(x, y);
        if (!g) { s.error = t('model.edit.grid.edit.none'); return; }
        takeGrid(g);
      }
      /** A grid of the plan taken, its axes as rows. @param {any} g as viz/ol-storey gives it */
      function takeGrid(g) {
        s.error = '';
        s.gridEdit = { grid: { id: g.id, guid: g.guid || '', name: g.name || '', at: (g.at || [0, 0]).slice(), angle: Number(g.angle) || 0 },
          rows: g.axes.map((a) => Object.assign({ tag: a.tag, name: a.tag, dir: a.dir || '', pts: a.pts.map((p) => p.slice(0, 2)), dx: 0, dy: 0, remove: false, added: false }, a.arc ? { arc: a.arc } : {})) };
        if (s.gridDraw.dir === 'arc' && !gridArcOf()) s.gridDraw.dir = 'auto';
      }
      /**
       * Verkställ: one edit_grid of the changes in order: the axes removed and moved (dx, dy in the storey's plane, turned into the
       * grid's), then those renamed, then those added (their ends in the grid's plane); by the grid's GlobalId, else its id.
       */
      function applyGridEdit() {
        const e = s.gridEdit;
        if (!e) return;
        const kept = e.rows.filter((r) => !r.remove);
        const wrong = tagsWrong(kept.map((r) => r.name.trim()));
        if (wrong) { s.error = wrong; render(); return; }
        const changes = [];
        for (const r of e.rows) {
          if (r.added) continue;
          if (r.remove) changes.push({ remove: r.tag });
          else if (r.dx || r.dy) changes.push({ tag: r.tag, move: turned([r.dx || 0, r.dy || 0], e.grid.angle) });
        }
        for (const r of kept) if (!r.added && r.name.trim() !== r.tag) changes.push({ tag: r.tag, rename: r.name.trim() });
        const local = (p) => turned([p[0] - e.grid.at[0], p[1] - e.grid.at[1]], e.grid.angle);
        for (const r of kept) {
          if (!r.added) continue;
          if (r.arc) changes.push({ add: 'u', tag: r.name.trim(), arc: { center: r.arc.own.slice(), radius: r.arc.radius, start_angle: r.arc.start_angle, end_angle: r.arc.end_angle } });
          else changes.push({ add: r.dir, tag: r.name.trim(), start: local(r.pts[0]), end: local(r.pts[1]) });
        }
        if (!changes.length) { s.error = t('model.edit.grid.edit.nochange'); render(); return; }
        // The axes that cross a moved one still reach it (G374).
        if (add('edit_grid', Object.assign({ grid: e.grid.guid || e.grid.id, changes }, changes.some((c) => 'move' in c) ? { extend: true } : {}))) { s.gridEdit = null; s.base = null; }
        drawSketch(); render();
      }
      /**
       * Rutnät's fields: the way; for a new grid its name, where it lies, a system's bays, spacings and turn, or the direction of the
       * next axis and the axes drawn, each renamed or taken away; for a grid being changed its axes, each renamed, moved or removed,
       * and Verkställ. @returns {Array<HTMLElement|null>}
       */
      function gridFields() {
        const g = s.gridDraw; const e = s.gridEdit;
        const way = basic.select(t('model.edit.grid.way'), GRID_WAYS.map((v) => ({ value: v, label: t('model.edit.grid.way.' + v) })), g.way, (v) => { g.way = v; g.axes = []; s.gridEdit = null; s.base = null; s.error = ''; drawSketch(); render(); }, { inline: '', title: t('model.edit.grid.way.tip'), 'data-model-tools-grid-way': '' });
        const dirs = e && gridArcOf() ? GRID_DIRS_ARC : GRID_DIRS;
        if (!dirs.includes(g.dir)) g.dir = 'auto';
        const dir = basic.select(t('model.edit.grid.dir'), dirs.map((v) => ({ value: v, label: t('model.edit.grid.dir.' + v) })), g.dir, (v) => { g.dir = v; s.base = null; render(); }, { inline: '', title: t(e && gridArcOf() ? 'model.edit.grid.dir.arc.tip' : 'model.edit.grid.dir.tip'), 'data-model-tools-grid-dir': '' });
        /**
         * An axis's row: its tag (the name given), a circle's radius (typed for a new one), its move in the storey's plane, and Ta bort.
         * @param {any} r @param {any[]} rows @param {number} i
         */
        gridMoves = [];
        /** *Rutnät 1*, but not *Rutnät Rutnät* where the name says it. */
        const gridTitle = (g) => { const name = g.name || '#' + g.id; return name.toLowerCase().includes(t('model.edit.grid.editing', { name: '' }).trim().toLowerCase()) ? name : t('model.edit.grid.editing', { name }); };
        const row = (r, rows, i) => {
          const tag = /** @type {any} */ (h('dm-input', { label: t(r.arc ? 'model.edit.grid.axis.arc' : 'model.edit.grid.axis', { dir: String(r.dir || '').toUpperCase(), r: i18n.formatNumber(r.arc ? r.arc.radius : 0) }), value: r.name, inline: '', title: t('model.edit.grid.axis.tip'), 'data-model-tools-grid-tag': r.tag || '' }));
          tag.addEventListener('input', () => { r.name = String(tag.value || ''); drawSketch(); });
          const move = (key) => {
            const el = num(t('model.edit.grid.' + key), r[key], { step: '0.1', title: t('model.edit.grid.move.tip'), ['data-model-tools-grid-' + key]: r.tag || '' }, (v) => { r[key] = v; drawSketch(); }, 'signed');
            gridMoves.push(() => { const said = measureInput.written(r[key]); if (el.value !== said) el.value = said; });
            return el;
          };
          const radius = () => num(t('model.edit.grid.radius'), r.arc.radius, { step: '0.5', title: t('model.edit.grid.radius.tip'), 'data-model-tools-grid-radius': r.tag || '' }, (v) => { r.arc.radius = tidy(v); r.pts = gridArcPoints(r.arc); drawSketch(); render(); });
          const gone = !!r.remove;
          return h('div', { class: 'dm-row-wrap dm-field-set', 'data-model-tools-grid-row': r.tag || r.name, 'data-model-tools-grid-removed': gone ? '' : null }, tag,
            basic.button({ label: t(gone ? 'model.edit.grid.axis.keep' : 'model.edit.grid.axis.remove'), icon: gone ? 'undo-2' : 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(gone),
              title: t(gone ? 'model.edit.grid.axis.keep.tip' : 'model.edit.grid.axis.remove.tip'), 'data-model-tools-grid-remove': r.tag || r.name,
              onClick: () => { if (e && !r.added) r.remove = !r.remove; else rows.splice(i, 1); drawSketch(); render(); } }),
            e && r.added && r.arc ? radius() : null,
            e && !r.added && !gone ? h('div', { class: 'dm-field-pair' }, move('dx'), move('dy')) : null);
        };
        if (g.way === 'edit') {
          if (!e) return [way];
          return [way, h('p', { class: 'dm-help dm-xs', 'data-model-tools-grid-editing': e.grid.name || String(e.grid.id), text: gridTitle(e.grid) }),
            ...e.rows.map((r, i) => row(r, e.rows, i)), dir,
            h('div', { class: 'dm-row-wrap' },
              basic.button({ label: t('model.edit.grid.apply'), icon: 'check', size: 'sm', title: t('model.edit.grid.apply.tip'), 'data-model-tools-grid-apply': '', onClick: applyGridEdit }),
              basic.button({ label: t('model.edit.grid.release'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.edit.grid.release.tip'), 'data-model-tools-grid-release': '', onClick: () => { s.gridEdit = null; s.base = null; s.error = ''; drawSketch(); render(); } }))];
        }
        if (!g.name) g.name = gridDefault();
        const head = [way, textField(t('model.edit.grid.name'), g, 'name', { title: t('model.edit.grid.name.tip'), 'data-model-tools-grid-name': '' }),
          basic.select(t('model.edit.grid.where'), GRID_WHERE.map((v) => ({ value: v, label: t('model.edit.grid.where.' + v) })), g.where, (v) => { g.where = v; render(); }, { inline: '', title: t('model.edit.grid.where.tip'), 'data-model-tools-grid-where': '' })];
        if (g.way === 'system') {
          const count = (key) => measureInput.counted(t('model.edit.grid.' + key), g[key], { min: '1', max: '100', title: t('model.edit.grid.count.tip'), ['data-model-tools-grid-' + key]: '' }, (v) => { g[key] = v; drawSketch(); });
          const spacing = (key) => num(t('model.edit.grid.' + key), g[key], { step: '0.3', title: t('model.edit.grid.spacing.tip'), ['data-model-tools-grid-' + key]: '' }, (v) => { g[key] = v; drawSketch(); });
          return [...head, count('x_count'), spacing('x_spacing'), count('y_count'), spacing('y_spacing'),
            num(t('model.edit.grid.rotation'), g.rotation, { step: '15', title: t('model.edit.grid.rotation.tip'), 'data-model-tools-grid-rotation': '' }, (v) => { g.rotation = v; drawSketch(); }, 'signed')];
        }
        if (g.way === 'radial') {
          // At most 100 circles and lines, within the catalogue's max_grid_axes (101) as System's bays are.
          const most = 100;
          const count = (key) => { const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.grid.' + key), type: 'number', step: '1', min: '1', max: String(most), value: String(g[key]), inline: '', title: t('model.edit.grid.' + key + '.tip', { n: most }), ['data-model-tools-grid-' + key]: '' }));
            input.addEventListener('change', () => { const v = Number(input.value); if (Number.isInteger(v) && v >= 1 && v <= most) g[key] = v; else input.value = String(g[key]); drawSketch(); }); return input; };
          const optional = (key) => { const input = optionalNumber(t('model.edit.grid.' + key), g, key, { title: t('model.edit.grid.' + key + '.tip'), ['data-model-tools-grid-' + key]: '' }); input.addEventListener('change', () => drawSketch()); return input; };
          return [...head, count('r_count'), num(t('model.edit.grid.r_spacing'), g.r_spacing, { step: '0.5', title: t('model.edit.grid.r_spacing.tip'), 'data-model-tools-grid-r_spacing': '' }, (v) => { g.r_spacing = v; drawSketch(); }),
            count('a_count'), num(t('model.edit.grid.a_step'), g.a_step, { step: '15', title: t('model.edit.grid.a_step.tip'), 'data-model-tools-grid-a_step': '' }, (v) => { g.a_step = v; drawSketch(); }),
            optional('arc_start'), optional('arc_end'),
            num(t('model.edit.grid.rotation'), g.rotation, { step: '15', title: t('model.edit.grid.rotation.radial.tip'), 'data-model-tools-grid-rotation': '' }, (v) => { g.rotation = v; drawSketch(); }, 'signed')];
        }
        return [...head, dir, h('span', { class: 'dm-help dm-xs', 'data-model-tools-grid-axes': String(g.axes.length), text: t('model.edit.grid.axes', { n: g.axes.length }) }),
          ...g.axes.map((r, i) => row(r, g.axes, i)),
          g.axes.length ? basic.button({ label: t('model.edit.grid.make'), icon: 'check', size: 'sm', title: t('model.edit.grid.make.tip'), 'data-model-tools-grid-make': '', onClick: () => { writeGridAxes(); drawSketch(); render(); } }) : null];
      }
      /** Radiellt's lines' reach under Fler alternativ: from inner to outer metres from the centre (empty: the centre, the outer circle). */
      function gridReach() {
        if (s.tool !== 'grid' || s.gridDraw.way !== 'radial') return [];
        const g = s.gridDraw;
        return ['inner', 'outer'].map((key) => { const input = optionalNumber(t('model.edit.grid.' + key), g, key, { title: t('model.edit.grid.' + key + '.tip'), ['data-model-tools-grid-' + key]: '' }); input.addEventListener('change', () => drawSketch()); return input; });
      }
      /** Rutnät's other storeys under Fler alternativ: a grid on a storey referenced on each one switched on too (create_grid's storeys). */
      function gridAlso() {
        if (s.tool !== 'grid' || s.gridDraw.way === 'edit' || s.gridDraw.where !== 'storey') return [];
        const here = storeyArg();
        const others = storeys().map(keyOf).filter((k) => k && k !== here);
        if (!others.length) return [];
        return [h('span', { class: 'dm-help dm-xs', title: t('model.edit.grid.also.tip'), text: t('model.edit.grid.also') }), ...others.map((k) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: k, title: t('model.edit.grid.also.tip'), 'data-model-tools-grid-also': k }));
          sw.checked = s.gridDraw.also.includes(k);
          sw.addEventListener('change', () => { s.gridDraw.also = s.gridDraw.also.filter((x) => x !== k).concat(sw.checked ? [k] : []); });
          return sw;
        })];
      }
      /** What to do next with Rutnät, under the view. */
      function gridStep() {
        const g = s.gridDraw;
        if (g.way === 'system') return 'model.edit.grid.origin';
        if (g.way === 'radial') return 'model.edit.grid.centre';
        if (g.way === 'edit' && !s.gridEdit) return 'model.edit.grid.edit.pick';
        if (s.gridEdit && g.dir === 'arc' && gridArcOf()) return 'model.edit.grid.edit.arc';
        if (s.base) return 'model.edit.grid.axis.end';
        return g.way === 'edit' ? 'model.edit.grid.edit.add' : g.axes.length ? 'model.edit.grid.axis.next' : 'model.edit.grid.axis.start';
      }
      /** Ends the chain of walls, or lets go of the element to move; the tool stays chosen. A measurement is kept, drawn. */
      /**
       * The walls of a chain drawn along a face (G4, Placeringslinje as in Revit, Archicad and CadCraft): each wall's axis is its face
       * moved half its thickness to the other side, and where two faces meet the axes meet where their moved lines cross, so that the
       * core joins them (join_walls); a closed chain meets itself at the first point. The steps are create_wall's, on the axis.
       * @param {boolean} closed
       */
      /** How thick Vägg's walls become: the marked wall's, the type's or the thickness typed. */
      function wallWidth() { if (s.like) return s.like.thickness; const typed = typesOf('wall').find((x) => x.ref === s.types.wall); return typed && typed.width > 0 ? typed.width : s.thickness; }
      /** A wall of Vägg's choices, or like the marked one (create_wall's like, whose thickness is told for the drafts). @param {number[]} start @param {number[]} end */
      const wallArgs = (start, end) => Object.assign({ storey: homeArg(), start, end }, s.like ? { like: s.like.id, thickness: s.like.thickness, height: s.height, base: s.bottom || 0, type: null }
        : { thickness: s.types.wall ? null : s.thickness, height: s.height, base: s.bottom || null, type: s.types.wall || null }, propsArgs(true));
      /** A wall's height where the roof cuts it lowest: a gable wall's at the eaves, not at its tip (G404). @param {any} id @param {number} height the body's */
      function eavesHeight(id, height) {
        const st = storey(); const plan = options.planOf && st ? options.planOf(keyOf(st)) : null; if (!plan) return height;
        const own = (/** @type {any[]} */ list) => (list || []).find((x) => String(x.id) === String(id) || (x.guid && x.guid === id)); const axis = own(plan.axes);
        return roofShapes.lowEnd(own(plan.outlines), axis ? axis.pts : [], height);
      }
      /** Som den markerade: the wall whose measures and properties the next walls get; pressed again they are chosen here. @param {any} one the marked wall */
      async function likeMarked(one) {
        s.error = '';
        if (s.like && s.like.id === one.id) { s.like = null; render(); return; }
        const p = await Promise.resolve(options.parameters(one.id)).catch(() => null);
        if (s.tool !== 'wall') return;
        if (!p || p.kind !== 'wall' || !(p.thickness > 0) || !(p.height > 0)) s.error = t('model.edit.wall.like.unread');
        else { s.like = { id: one.id, name: p.name || '#' + one.id, thickness: p.thickness }; s.height = Math.round(eavesHeight(one.id, p.height) * 1000) / 1000; s.bottom = p.base || 0; s.lean = p.slant || 0; }
        render();
      }
      /** Its button, while a wall is marked or chosen for it. */
      function likeButton() {
        const one = options.parameters ? chosenOne() : null; const wall = one && /^IfcWall/i.test(String(one.type)) ? one : null; const at = s.like && (!wall || wall.id === s.like.id) ? s.like : wall;
        if (!at) return null;
        return basic.button({ label: at.name ? t('model.edit.wall.like', { name: at.name }) : t('model.edit.wall.like.marked'), icon: 'copy', size: 'sm', title: t('model.edit.wall.like.tip'), pressed: String(!!s.like && s.like.id === at.id), 'data-model-tools-like': '', onClick: () => { void likeMarked(at); } });
      }
      function faceWalls(closed) {
        const pts = closed ? s.chain.concat([s.chain[0]]) : s.chain.slice();
        if (pts.length < 2) return;
        const t = wallWidth();
        // The line drawn is the wall's left face: the axis lies half the thickness to its right; the right face: to its left.
        const axes = axisOfFace(pts, (s.line === 'left' ? 1 : -1) * t / 2, closed);
        for (let i = 0; i + 1 < axes.length; i++) {
          if (!add('create_wall', wallArgs(axes[i], axes[i + 1]))) break;
          const mine = wallMade('start', axes[i]);
          if (i) joinCorner(wallMade('end', axes[i]), mine);
          if (closed && i > 1 && i + 2 === axes.length) joinCorner(mine, wallMade('start', axes[0]), true);
          keepFree(mine);
        }
        s.drawn.push(...pts);
      }
      function finish() {
        // Redigera form ends with what was made (the plan drawn anew, another storey, another tool): its step goes in, and the plan
        // gives its clicks back to the selection.
        if (s.shape || s.tool === 'shape') {
          leaveShape();
          s.tool = '';
          const v = options.handle();
          if (v && v.setTool) v.setTool(null);
          if (options.onTool) options.onTool('');
        }
        if (s.tool === 'wall' && s.line !== 'centre' && s.chain.length >= 2) faceWalls(false);
        if (s.tool === 'propertyline' && s.chain.length >= 2) plotLine(false);
        if (s.tool === 'railing' && s.chain.length >= 2) railingLine(false);
        if (onPath()) onPath().leave();
        if (alongLine() && s.chain.length >= 2) beamLine();
        if (s.aim && s.aim.drains && s.aim.drains.length) drained();
        // Rutnät: the axes drawn one by one are written (Klar); a grid being changed is let go of when no new axis is begun.
        if (s.tool === 'grid' && s.gridDraw.way === 'axes' && s.gridDraw.axes.length) writeGridAxes();
        else if (s.tool === 'grid' && !s.base) s.gridEdit = null;
        if (s.chain.length) { const last = s.chain[s.chain.length - 1]; if (isMade(last)) s.drawn.push(last.slice()); else seen.clear(); }
        if (s.measure.length >= 2) { const f = frame(); s.kept.push(s.measure.map((q) => fromStorey(f, q))); }
        if (s.measure3.length >= 2) s.kept.push(s.measure3.map((p) => p.slice()));
        s.measure3 = []; s.hover3 = null;
        // Let go of in the middle: the view shows what is marked again, as the inspector does, and not what the tool had taken.
        if (s.ctx === null && (s.picked !== null || s.group.length) && options.remark) options.remark();
        s.chain = []; s.picked = null; s.group = []; s.ref = null; s.axis = null; s.end = ''; s.base = null; s.hover = null; s.snapped = ''; s.measure = []; s.outline = [];
        s.cut.drawing = ''; s.aim = null; s.ctx = null; helpLines.reset();
        unlock();
        hideMark();
        const view = options.handle();
        if (view && view.setSketch) { if (s.kept.length) drawSketch(); else view.setSketch(null); }
        render();
      }
      /**
       * The measurements as stretches in the model's own coordinates (Z up, metres), those kept and the one being taken, for a saved
       * view (BCF lines, PLAN 25 T1). @returns {Array<{start: number[], end: number[]}>}
       */
      function measureLines() {
        const f = frame();
        const chains = s.kept.concat(s.measure.length >= 2 ? [s.measure.map((q) => fromStorey(f, q))] : [], s.measure3.length >= 2 ? [s.measure3.map((p) => p.slice())] : []);
        const out = [];
        for (const chain of chains) for (let i = 1; i < chain.length; i++) out.push({ start: chain[i - 1].slice(), end: chain[i].slice() });
        return out;
      }
      /** Whether the tool has begun something that Esc ends first; with nothing begun, Esc leaves the tool (as Revit's second Esc). */
      function underWay() {
        return !!(s.chain.length || s.base || s.picked || s.group.length || s.measure.length || s.measure3.length || s.kept.length || s.outline.length || s.typed || s.aim || s.axis || s.ref || s.end || locking());
      }
      /** Chooses a tool, or none ('') to give the clicks back to the selection. The one in hand is put down, and with `again` it begins anew instead. @param {string} name @param {boolean} [again] */
      function use(name, again = false) {
        const only = options.only ? options.only() : null;
        const next = TOOLS.includes(name) && (again || name !== s.tool) && (!only || only.includes(name)) ? name : '';
        finish();
        s.pending = null; const was = planeKey();
        // On the elements where the view can find them: a roof's corner pressed in 3D would else be measured down on the storey's floor (P-1538).
        if (next === 'measure' && next !== s.tool) { const seen = options.handle(); s.measureIn = only || (seen && seen.snapIn3d) ? 'space' : 'plan'; }
        if (next !== 'measure') { s.kept = []; s.written = new Map(); s.measure3 = []; s.measureIn = 'plan'; }
        if (next !== 'grid') { s.gridDraw.axes = []; s.gridEdit = null; }
        // Objekt asked for the type at hand (typeOf): the tool is put down when it is made.
        s.typeAsked = false;
        s.tool = next; s.error = ''; if (next !== 'wall') s.like = null;
        // Dörr, Fönster and Urtag go in the wall marked wherever the click is, unless it is on another wall (P-1010).
        const host = HOSTED.includes(next) ? chosenOne() : null; s.host = host && isHost(host.type) ? host.id : null;
        if (planeKey() !== was) s.drawn = [];
        if (!next) hideMark(); else D.require('ui/overlays').toast.clearReminders();
        // What is marked on another storey stays behind, so that a tool never takes it along unseen (the prompt says so).
        keepToStorey();
        // Sammansättning starts from the elements marked, as the other tools that take several do.
        if (next === 'assembly' && options.readWholes) options.readWholes();
        if (next === 'assembly' || next === 'covering') s.group = markedHere();
        if (next === 'covering') s.group = s.group.filter(coverable);
        const view = options.handle();
        if (view && view.setTool) view.setTool(next ? tool : null);
        if ((next === 'assembly' || next === 'covering') && view && view.select) view.select(s.group);
        render();
        if (options.onTool) options.onTool(s.tool);
      }
      /** A tool the person takes in hand with a press of their own, told to the view (`onHand`); one taken up again when the model is opened is not. @param {string} name @param {boolean} [again] */
      function inHand(name, again = false) { use(name, again); if (name && s.tool === name && !['measure', 'walldims'].includes(name) && options.onHand) options.onHand(name); }
      /**
       * A handle grabbed at an end of a wall in plan (G7): Ändpunkter with that wall and that end taken, so that the next point given,
       * snapped, typed or clicked, is the end's new place, as in Revit's and CadCraft's handles.
       * @param {number} id @param {number[][]|null} axis the wall's axis in the storey's plane @param {string} end 'start' or 'end'
       * @returns {boolean}
       */
      function grab(id, axis, end) {
        if (!axis || axis.length < 2 || (end !== 'start' && end !== 'end')) return false;
        finish();
        s.tool = 'ends'; s.kept = []; s.error = '';
        s.picked = id; s.axis = axis.map((q) => q.slice(0, 2)); s.end = end;
        s.base = end === 'start' ? s.axis[0] : s.axis[s.axis.length - 1];
        const view = options.handle();
        if (view && view.setTool) view.setTool(tool);
        if (view && view.select) view.select([id]);
        drawSketch();
        render();
        if (options.onTool) options.onTool(s.tool);
        return true;
      }
      /** Several marked, as the view says (options.several): their ids, IFC classes and the storey they share; null otherwise. */
      function chosenMany() {
        const many = options.several ? options.several() : null;
        return many && many.ids.length > 1 ? many : null;
      }
      /** The element chosen alone, as the view says (options.chosen): its id, IFC class, storey, axis and outline; null otherwise. */
      function chosenOne() {
        const one = options.chosen ? options.chosen() : null;
        return one && one.id !== null && one.id !== undefined ? one : null;
      }
      /**
       * Back to the element's own tools (F604 a) after a tool started from them, or from Redigera form: what was made goes in, the
       * tool is let go, and the element stays chosen (`kept`) or nothing does (after Ta bort); an error stays said.
       * @param {any} id the element, or the list of several @param {boolean} kept
       */
      function back(id, kept) {
        const ids = [].concat(id);
        finish();
        const err = s.error;
        use('');
        s.error = err;
        const view = options.handle();
        if (options.setMarked) options.setMarked(kept ? ids : []);
        else if (view && view.select) view.select(kept ? ids : []);
        render();
      }
      /**
       * One of the element's own tools, chosen from the strip (F604 a) with the element taken already, so that it goes straight on to
       * its points (Flytta: from where; Ändpunkter: which end; Förläng: the slab); Vänd and Ta bort act at once, and Redigera form
       * edits the slab's outline. A tool that cannot take it so (Dörr in a wall, Rumsgräns in a room) starts as from its menu.
       * Pressed again, the strip goes back to the element's tools. @param {string} name @param {any} one
       */
      function applyOwn(name, one) {
        if (s.tool === name) { back(one.id, true); return; }
        if (name === 'shape') { if (one.form && !isRoof(one.type) && (options.actions || {}).form) options.actions.form(); else editShape(one.id, one); return; }
        if (one.storey) setStorey(one.storey);
        if (name === 'delete') { remove(one.id, (ok) => back(one.id, !ok)); return; }
        if (name === 'flip') {
          // Vänd: a mirror across the wall's own axis, as the menu's tool makes it from a click.
          const a = one.axis;
          add('mirror_elements', { ids: [one.id], start: a[0].slice(0, 2), end: a[a.length - 1].slice(0, 2) });
          back(one.id, true);
          return;
        }
        if (name === 'slabhole' && /^IfcStair/i.test(one.type)) Object.assign(flights.state.hole, { by: 'stair', stair: String(one.id) });
        if (!takes(name) || (name === 'slabhole' && /^IfcStair/i.test(one.type))) { coverFor([one.type]); const item = menuItem(name); if (item.onSelect) item.onSelect(); return; }
        inHand(name);
        if (s.tool !== name) return;
        s.ctx = one.id; s.error = '';
        if (actsOn([one.id])) { drawSketch(); render(); return; }
        s.picked = one.id;
        s.dimension = one.points ? one : null;
        s.group = ['extend', 'clip'].includes(name) || TRANSFORMS.includes(name) ? [one.id] : [];
        if ((name === 'ends' || name === 'split') && one.axis) s.axis = one.axis.map((q) => q.slice(0, 2));
        const view = options.handle();
        if (view && view.select) view.select([one.id]);
        drawSketch(); render();
      }
      /** Whether a tool takes the elements chosen as if they had been clicked first; Hörn och fogar and Rördelar not where the place of the click counts. @param {string} name */
      const takes = (name) => (name === 'join' ? forms.state.join !== 'tee' && forms.state.ends !== 'click' : name === 'fitting' ? !D.require('ui/bearbeta/run-tools').PLACED.includes(forms.state.fitting.kind) : TAKING.includes(name));
      /** Beklädnad opens with a kind that the classes chosen take: a floor in a room, a cladding on a wall, insulation on a slab. @param {string[]} types */
      function coverFor(types) {
        const of = [[/^IfcSpace$/i, ['FLOORING', 'CEILING']], [/^IfcWall/i, ['CLADDING']], [/^IfcSlab/i, ON_SLAB]].find(([re]) => types.every((x) => /** @type {RegExp} */ (re).test(x)));
        if (of && !of[1].includes(s.covering.kind)) s.covering.kind = of[1][0];
      }
      /** Ta bort for several: one step for those that hold nothing, and one for each that asks what becomes of what it holds; cancelled, none goes. @param {any[]} ids */
      async function removeMany(ids) {
        if (waits([['remove', { ids }]], () => removeMany(ids))) return;
        if (rebuild.closed(ids).length && !(await rebuild.askDrop(ids))) return;
        if (rebuild.mayDemolish(ids)) { const how = await rebuild.askDemolish(ids); if (how !== 'delete') { if (how) addAll(how.steps); render(); return; } }
        const known = options.history ? options.history(ids) : null; const how = known ? await known : 'delete'; if (!how) return;
        if (how === 'mark') { add('set_status', { ids, status: 'DEMOLISH' }); render(); return; }
        const plain = []; const steps = [];
        for (const id of ids) {
          const asked = options.contents ? options.contents(id, ids) : null; const more = asked ? await asked : {};
          if (!more) return;
          if (Object.keys(more).length) steps.push({ tool: 'delete_elements', args: Object.assign({ ids: [id], confirm: true }, more) }); else plain.push(id);
        }
        const asking = plain.length && options.holes ? options.holes(plain) : null; const holes = asking ? await asking : []; if (!holes) return;
        if (plain.length) steps.unshift({ tool: 'delete_elements', args: { ids: plain.concat(holes), confirm: true } });
        back(ids, !addAll(steps));
      }
      /** One of the tools of several marked, with all of them taken where the tool can. @param {string} name @param {any} many */
      function applyMany(name, many) {
        if (s.tool === name) { back(many.ids, true); return; }
        // The panel changes all that is marked, whatever storey they are on.
        if (name === 'batch') { options.actions.batch(); return; }
        if (many.storey) setStorey(many.storey);
        if (name === 'delete') { void removeMany(many.ids).catch((err) => { s.error = String((err && err.message) || err); render(); }); return; }
        if (!['extend', 'clip', 'turn', 'footing', 'refit', 'insulate', 'layerparts', ...TRANSFORMS].includes(name)) { coverFor(many.types); const item = menuItem(name); if (item.onSelect) item.onSelect(); else if (item.disabled) { s.error = item.hint; render(); } return; }
        inHand(name);
        if (s.tool !== name) return;
        // Those marked on another storey were left behind (keepToStorey).
        const ids = options.marked ? markedHere() : many.ids;
        if (!ids.length) return;
        s.ctx = ids; s.error = '';
        if (actsOn(ids)) { drawSketch(); render(); return; }
        s.picked = ids[0]; s.group = ids.slice();
        const view = options.handle();
        if (view && view.select) view.select(ids);
        drawSketch(); render();
      }
      /**
       * What a tool of the element chosen does now: greyed with the reason, as its menu does it (one that needs the plan or an axis
       * nobody has read opens the storey in plan), or with the element taken. @param {string} name @param {any} one
       * @returns {{off: boolean, hint: string, run: () => void}}
       */
      function ownAct(name, one) {
        // A wall another program drew (data/ifc-step `fixed`): the core changes its place, never its ends, length or side.
        if (one.fixed && ['ends', 'split', 'flip', 'extend', 'merge', 'join'].includes(name)) return { off: true, hint: t('model.edit.fixed'), run: () => {} };
        const byMenu = PLAN_ONLY.includes(name) && (['ends', 'split', 'flip'].includes(name) ? !one.axis && !(name === 'split' && isSlab(one.type) && inPlan() !== false) : name !== 'reseat' || inPlan() === false);
        const item = byMenu ? menuItem(name) : null;
        return { off: !!(item && item.disabled), hint: item ? item.hint : t('model.edit.tool.' + name + '.tip'), run: () => { if (!item) applyOwn(name, one); else if (item.onSelect) item.onSelect(); } };
      }
      /** Delete in the view: the bin of what is chosen, one or several; false when nothing is, or a tool or a form is at work. @returns {boolean} */
      function removeChosen() {
        if (s.tool || s.shape) return false;
        const many = chosenMany(); if (many) { applyMany('delete', many); return true; }
        const one = chosenOne(); if (!one || one.formOn) return false;
        applyOwn('delete', one); return true;
      }
      /** The same with Redigera form's own words, and why it is off where the outline has no plan to be edited in. @param {string} name @param {any} one */
      function ownLook(name, one) {
        const act = ownAct(name, one); if (name !== 'shape') return act;
        const view = options.handle(); const outline = !one.form || isRoof(one.type);
        const off = outline && !(view && view.outlineOf) && !((options.actions || {}).plan && one.storey);
        return Object.assign(act, { off: act.off || off, hint: !outline ? t('model.shape.tool.tip') : off ? t('model.edit.shape.plan') : act.hint });
      }
      /**
       * The tools of what is chosen for the view's own menu (P-1833): the strip's first ones, and the rest that it has under Fler alternativ.
       * @returns {{label: string, first: any[], rest: any[]}|null}
       */
      function chosenItems() {
        const one = chosenOne(); const many = one ? null : chosenMany(); if (!one && !many) return null;
        const order = one ? orderOf(one) : toolOrder.forMany(many.types);
        const item = (/** @type {string} */ n) => {
          if (many) return Object.assign(manyItem(n, many), n === 'delete' ? { danger: true } : {});
          const act = ownLook(n, one); return Object.assign(menuItem(n), { hint: act.hint, disabled: act.off, onSelect: act.off ? undefined : act.run }, n === 'delete' ? { danger: true } : {});
        };
        return { label: one ? t('model.edit.own', { name: String(one.type || '') }) : t('model.edit.own.many', { n: many.ids.length }), first: order.first.map(item), rest: order.rest.map(item) };
      }
      /** What Kopiera or Ctrl+C took last and the point it was taken from, for Klistra in. @type {{of: any, ids: any[], base: number[], storey: string|null}|null} */ let copied = null;
      /**
       * Ctrl+C: takes for Klistra in what Kopiera would take, by its middle, or by the point under the pointer when nothing of it is drawn.
       * @param {{x: number, y: number}} at @returns {number} how many were taken
       */
      function copyChosen(at) {
        const got = s.tool || s.shape ? null : chosenItems(); const can = got && got.first.concat(got.rest).find((x) => x.id === 'copy'); if (!can || can.disabled) return 0;
        const one = chosenOne(); const many = one ? null : chosenMany(); if (one && one.points) return 0;
        // Those marked on several storeys: the ones on the storey worked on, as with the tool.
        const home = (one || many).storey || null; const ids = one ? [one.id] : home || !options.marked ? many.ids.slice() : markedHere(); if (!ids.length) return 0;
        const floor = (home && storeys().find((x) => keyOf(x) === home)) || storey(); const f = frameOf(floor); const view = options.handle();
        const p = (options.middle ? options.middle(ids) : null) || (view && view.rayIfc ? onPlane(view.rayIfc(at.x, at.y), f.origin[2]) : null); if (!p) return 0;
        copied = { of: modelId(), ids, base: toStorey(f, p), storey: floor ? keyOf(floor) : null };
        return ids.length;
      }
      /** Klistra in at a point of the view (P-1833): what Kopiera took last once more, with the point it was taken from there, on the storey worked on. @param {number} x @param {number} y @returns {any} */
      function pasteItem(x, y) {
        const item = { id: 'paste', label: t('model.menu.paste'), icon: 'copy' };
        const refs = new Set(((options.ops ? options.ops() : null) || []).flatMap((/** @type {any} */ o) => [o.ref].concat(o.refs || [])).filter(Boolean));
        const from = copied && copied.of === modelId() ? copied : null; if (!from || from.ids.some((id) => typeof id === 'string' && /^new-/.test(id) && !refs.has(id))) return Object.assign(item, { disabled: true, hint: t('model.menu.paste.none') });
        const view = options.handle(); const f = frame(); const hit = view && view.rayIfc ? onPlane(view.rayIfc(x, y), f.origin[2]) : null;
        if (!hit) return Object.assign(item, { disabled: true, hint: t('model.menu.paste.where') });
        const q = toStorey(f, hit); const to = storeyArg(); const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000; const away = !!to && !!from.storey && to !== from.storey;
        let d = [mm(q[0] - from.base[0]) + 0, mm(q[1] - from.base[1]) + 0]; const rail = wallMover.railOf(from.ids);
        if (rail) {
          if (away) return Object.assign(item, { disabled: true, hint: t('model.menu.paste.fill.storey') });
          // A door stays in its wall: only the way along it counts, so that the pointer need not be on the wall's line.
          if (rail !== 'arc') {
          if (rail === 'walls') return Object.assign(item, { disabled: true, hint: t('model.menu.paste.fill.walls') });
          d = wallMover.railed(rail, [q[0] - from.base[0], q[1] - from.base[1]]);
          }
        }
        return Object.assign(item, { hint: t('model.menu.paste.tip'), onSelect: () => {
          s.error = ''; add('copy_elements', Object.assign({ ids: from.ids.slice(), dx: d[0], dy: d[1], dz: 0 }, away ? { storeys: [to] } : {}));
          drawSketch(); render();
        } });
      }
      /** A button of the element's own tools in the strip; Redigera form stands greyed where neither the plan nor a way to open it is. @param {string} name @param {any} one */
      function ownButton(name, one) {
        const act = ownLook(name, one);
        return basic.button({ label: t('model.edit.tool.' + name), icon: ICONS[name], 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(s.tool === name),
          title: act.hint, disabled: act.off ? '' : null,
          'data-model-own-tool': name, 'data-bar-overflow': '', ...toolOrder.wayAttrs(name), onClick: act.run });
      }
      /** A button of the tools of several marked. @param {string} name @param {any} many */
      function manyButton(name, many) {
        const x = manyItem(name, many);
        return basic.button({ label: x.label, icon: ACTIONS.includes(name) ? ACTION_ICONS[name] : ICONS[name], 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(s.tool === name), title: x.hint, disabled: x.disabled ? '' : null, 'data-model-own-tool': name, 'data-bar-overflow': '', onClick: x.onSelect });
      }
      /** A tool of Bygg or Ändra as the menu gives it: one that takes elements starts from those marked, as from the strip. @param {string} name @returns {any} */
      function listItem(name) {
        const item = listed(name); const keys = item.keys ? ` (${item.keys})` : '';
        // Where only the names stand, the letters that choose the tool are told by its tip, also when the element chosen has words of its own (F876 a).
        return keys && !String(item.hint || '').endsWith(keys) ? Object.assign(item, { hint: (item.hint || item.label) + keys }) : item;
      }
      /** @param {string} name @returns {any} */
      function listed(name) {
        if (s.tool || ![...TRANSFORMS, 'ends', 'split', 'extend', 'clip'].includes(name)) return menuItem(name);
        const many = chosenMany(); if (many) return ['ends', 'split'].includes(name) ? menuItem(name) : manyItem(name, many);
        const one = chosenOne(); const order = one ? orderOf(one) : null;
        return one && order && [...order.first, ...(order.rest || [])].includes(name) ? ownItem(name, one) : menuItem(name);
      }
      /** The same tools as items of Fler alternativ. @param {string} name @param {any} one @returns {any} */
      const ownItem = (name, one) => { const act = ownAct(name, one); return Object.assign(menuItem(name), { hint: act.hint, disabled: act.off, onSelect: act.off ? undefined : act.run }); };
      /** @param {string} name @param {any} many @returns {any} */
      function manyItem(name, many) {
        // The menu's Ändra de markerade counts those on the storey worked on; here several are marked already.
        const item = menuItem(name); const off = item.disabled && !(name === 'batch' && (options.actions || {}).batch);
        return Object.assign(item, { disabled: off, hint: name === 'batch' && !off ? t(ACTION_TEXTS.batch[1]) : item.hint, onSelect: off ? undefined : () => applyMany(name, many) });
      }
      /**
       * Redigera form (F604 a) for a slab and for what else stands on an outline of its own (P-1009), in plan: only its outline's corners answer, dragged; the middle of a side dragged becomes a
       * corner, a corner chosen goes with Delete, and the rest of the model is dimmed; Esc, Enter or Klar leaves, and an outline changed
       * becomes one edit_element step. In 3D the storey opens in plan first (options.actions.plan), and the editing starts when it
       * shows. True when it started or waits for the plan. @param {number|string} id @param {any} [one] the element as `chosen` gives it
       * @returns {boolean}
       */
      function editShape(id, one) {
        const view = options.handle();
        const acts = options.actions || {};
        if (!view || !view.outlineOf) {
          if (acts.plan && one && one.storey) { finish(); s.pending = id; s.pendingType = String(one.type || ''); acts.plan(one.storey); return true; }
          s.error = t('model.edit.shape.plan'); render();
          return false;
        }
        const ring = view.outlineOf(id);
        const type = (view.typeOf && view.typeOf(id)) || (one && one.type) || '';
        if (isRoof(type) && options.parameters) { readRoof(id, view).catch((err) => { s.error = String((err && err.message) || err); render(); }); return true; }
        if (options.shapeOf && cornered({ type, outline: ring })) { readCorners(id, view).catch((err) => { s.error = String((err && err.message) || err); render(); }); return true; }
        if (!shapeable({ type, outline: ring, whole: view.wholeOf ? view.wholeOf(id) !== null && view.wholeOf(id) !== undefined : false })) { s.error = t('model.edit.shape.none'); render(); return false; }
        startShape(id, /** @type {number[][]} */ (ring), null);
        return true;
      }
      /**
       * A roof's outline without its overhang, and the pitch of each side where they differ, as the core reads them (edit_element's own
       * reading) or as the last step of the change set left them; then its corners are edited as a slab's are. @param {number|string} id @param {any} view
       */
      async function readRoof(id, view) {
        const turn = ++s.asked;
        s.error = t('model.edit.shape.reading'); render();
        const p = (await options.parameters(id)) || {};
        // Something else was started, or the plan drawn anew, while the roof was read.
        if (turn !== s.asked || options.handle() !== view || s.tool) { if (turn === s.asked) { s.error = ''; render(); } return; }
        const step = (options.ops ? options.ops() || [] : []).filter((op) => op.tool === 'edit_element' && String(op.id) === String(id) && op.outline).pop() || {};
        const ring = step.outline || p.outline;
        if (!Array.isArray(ring) || ring.length < 3) { s.error = t('model.edit.shape.roof'); render(); return; }
        const sides = Array.isArray(step.pitches) ? step.pitches : Array.isArray(p.pitches) && p.pitches.length === ring.length ? p.pitches : null;
        // A gable roof over other corners than it had is one with a pitch per side: its gables keep standing.
        const gable = !sides && !step.outline && p.shape === 'gable' ? (await D.ensure(['ai'], () => D.require('ui/bearbeta/measure-fields'))).pitchesOf(p) : null;
        startShape(id, ring, sides || gable, !!sides);
      }
      /** The corners of what is neither slab nor roof, from how its body is made; one without corners of its own says why (P-1009). @param {number|string} id @param {any} view */
      async function readCorners(id, view) {
        const turn = ++s.asked;
        s.error = t('model.edit.shape.reading.form'); render();
        const facts = await options.shapeOf(id);
        if (turn !== s.asked || options.handle() !== view || s.tool) { if (turn === s.asked) { s.error = ''; render(); } return; }
        const ops = (options.pending ? options.pending() : options.ops ? options.ops() : []) || [];
        // One that a step of the change set draws is not in the file.
        const got = facts ? D.require('data/shape-edit').planRing(facts, ops) : { ring: null, why: ops.length ? 'pending' : 'none' };
        if (!got.ring) { s.error = t('model.edit.shape.cannot', { why: t('model.shape.why.' + got.why) }); render(); return; }
        startShape(id, got.ring, null);
        if (s.shape && s.shape.id === id) { s.shape.voids = got.voids || []; drawSketch(); }
      }
      /**
       * Redigera form with an outline. @param {number|string} id @param {number[][]} ring @param {Array<number|null>|null} pitches a roof's, per side
       * @param {boolean} [varied] the pitches go with any new outline, not only with one of other corners
       */
      function startShape(id, ring, pitches, varied) {
        const view = options.handle();
        // Any tool is let go first (Redigera form of another slab with its step); then the plan's clicks and presses are the outline's.
        use('');
        const corners = ring.map((q) => [tidy(q[0]), tidy(q[1])]);
        s.tool = 'shape'; s.error = ''; s.kept = [];
        const own = { id, ring: corners, from: JSON.stringify(corners) };
        // rings: the outline and the slab's openings, once they are read (P-1381); ring: the one whose corner was taken last, at `on`.
        const sh = s.shape = { id, ring: corners, rings: [own], on: 0, n: corners.length, pitches: pitches ? pitches.slice() : null, varied: !!varied, sel: -1, drag: null, past: [], voids: [] };
        if (view.setTool) view.setTool(tool);
        if (view.dim) view.dim(true);
        if (view.select) view.select([id]);
        if (view.focus) view.focus();
        drawSketch(); render();
        if (options.onTool) options.onTool(s.tool);
        if (!pitches && options.shapeOf && isSlab(String((view.typeOf && view.typeOf(id)) || ''))) readHoles(sh).catch((err) => D.log('model-tools', 'the openings were not read', err));
      }
      /** The openings of the slab whose form is edited, as the change set leaves them, their corners shown with its own. @param {any} sh */
      async function readHoles(sh) {
        const facts = await options.shapeOf(sh.id); if (!facts || s.shape !== sh) return;
        const state = D.require('data/shape-edit').stateOf(facts, (options.pending ? options.pending() : options.ops ? options.ops() : []) || []);
        if (state.kind !== 'slab') return;
        sh.voids = state.voids || []; if (sh.voids.length) drawSketch();
        if (!(state.holes || []).length) return;
        for (const x of state.holes) { const ring = x.outline.map((q) => [tidy(q[0]), tidy(q[1])]); sh.rings.push({ id: x.id, ring, from: JSON.stringify(ring) }); }
        drawSketch(); render();
      }
      /** The ring whose corners are edited: the outline, or one of the openings. @param {any} sh @param {number} on */
      const ringOn = (sh, on) => { sh.on = on; sh.ring = sh.rings[on].ring; };
      /** The outline as it is, kept for Ctrl+Z. */
      const keepShape = (sh) => sh.past.push({ on: sh.on, ring: sh.ring.map((q) => q.slice()), pitches: sh.pitches && sh.pitches.slice() });
      /** Takes the last change back when a hole of the body's own profile, which keeps its place, would lie outside the outline or at its edge, and says so (P-2469). @param {any} sh */
      function heldIn(sh) {
        if (sh.on || !sh.voids.length || D.require('data/shape-sides').holds(sh.ring, sh.voids)) return;
        const was = sh.past.pop(); if (was) { sh.rings[was.on].ring = was.ring; ringOn(sh, was.on); sh.pitches = was.pitches; }
        sh.sel = -1; s.error = t('model.shape.refused.hole');
      }
      /** A corner taken out: the side before it goes on to the next corner with its own pitch. */
      const dropCorner = (sh, i) => { sh.ring.splice(i, 1); if (sh.pitches && !sh.on) sh.pitches.splice(i, 1); };
      /** Leaves Redigera form: an outline changed becomes one edit_element step, its corners in the storey's plane, and so does each opening's, taken back together. */
      function leaveShape() {
        const sh = s.shape;
        if (!sh) return;
        s.shape = null;
        const view = options.handle();
        if (view && view.dim) view.dim(false);
        let made = 0;
        for (const x of sh.rings) {
          const ring = x.ring.map((q) => [tidy(q[0]), tidy(q[1])]);
          if (JSON.stringify(ring) === x.from) continue;
          if (!add('edit_element', Object.assign({ id: x.id, outline: ring }, x === sh.rings[0] && sh.pitches && (sh.varied || ring.length !== sh.n) ? { pitches: sh.pitches } : {}))) return;
          if (made++ && s.made.length) s.made[s.made.length - 1].classifies = true;
        }
      }
      /** Where a point of the storey's plane is on the view, in pixels, or null. @param {any} view @param {number[]} q */
      function pixelAt(view, q) {
        const px = view && view.screenOf ? view.screenOf(fromStorey(frame(), q)) : null;
        return px && Number.isFinite(px[0]) && Number.isFinite(px[1]) ? px : null;
      }
      /**
       * The corner, else the middle of a side, within REACH_PX pixels of a point of the view, as {on, i, mid}, on being its ring; null with neither.
       * @param {number} x @param {number} y
       */
      function shapeAt(x, y) {
        const sh = s.shape; const view = options.handle();
        if (!sh) return null;
        const nearest = (mid) => {
          let best = null; let dist = REACH_PX;
          sh.rings.forEach(({ ring }, on) => ring.forEach((p, i) => { const px = pixelAt(view, mid ? midOf(p, ring[(i + 1) % ring.length]) : p); const d = px ? Math.hypot(px[0] - x, px[1] - y) : Infinity; if (d <= dist) { dist = d; best = { on, i, mid }; } }));
          return best;
        };
        return nearest(false) || nearest(true);
      }
      /** A press on a corner takes it; on the middle of a side, a new corner there. True when taken. @param {number} x @param {number} y */
      function shapePress(x, y) {
        const sh = s.shape; const at = shapeAt(x, y);
        if (!sh || !at) return false;
        ringOn(sh, at.on); keepShape(sh);
        let i = at.i;
        if (at.mid) { i = at.i + 1; if (sh.pitches && !sh.on) sh.pitches.splice(i, 0, sh.pitches[at.i]); sh.ring.splice(i, 0, midOf(sh.ring[at.i], sh.ring[(at.i + 1) % sh.ring.length])); }
        sh.sel = i; sh.drag = { i, added: at.mid };
        s.error = '';
        drawSketch(); render();
        return true;
      }
      /** The corner dragged follows the pointer, snapped as the tools snap. @param {number} x @param {number} y @param {any} ev */
      function shapeMove(x, y, ev) {
        const sh = s.shape;
        if (!sh || !sh.drag) return;
        const q = pointAt(x, y, ev);
        if (q) sh.ring[sh.drag.i] = q;
        drawSketch();
      }
      /**
       * The corner let go: where the pointer is after a drag (on its neighbour, the two are one), else it stays chosen; the middle of
       * a side pressed and let go where it was adds no corner. @param {number} x @param {number} y @param {any} ev @param {boolean} moved
       */
      function shapeRelease(x, y, ev, moved) {
        const sh = s.shape;
        if (!sh || !sh.drag) return;
        const d = sh.drag;
        if (moved) {
          const q = pointAt(x, y, ev);
          if (q) sh.ring[d.i] = q;
          const n = sh.ring.length; const p = sh.ring[(d.i + n - 1) % n]; const r = sh.ring[(d.i + 1) % n]; const c = sh.ring[d.i];
          if (n > 3 && ((p[0] === c[0] && p[1] === c[1]) || (r[0] === c[0] && r[1] === c[1]))) { dropCorner(sh, d.i); sh.sel = -1; }
          heldIn(sh);
        } else {
          sh.past.pop();
          if (d.added) { dropCorner(sh, d.i); sh.sel = -1; }
        }
        sh.drag = null;
        hideMark(); s.guide = null;
        drawSketch(); render();
      }
      /** Takes away the corner chosen (Delete, or its button), keeping three at least. */
      function removeCorner() {
        const sh = s.shape;
        if (!sh) return;
        if (sh.sel < 0) s.error = t('model.edit.shape.choose');
        else if (sh.ring.length <= 3) s.error = t('model.edit.shape.three');
        else { keepShape(sh); dropCorner(sh, sh.sel); sh.sel = -1; s.error = ''; heldIn(sh); }
        drawSketch(); render();
      }
      /** Every side of the outline, or of the opening whose corner was taken last, out or in by the distance typed (P-973). */
      function offsetSides() {
        const sh = s.shape; if (!sh) return;
        const ring = planLines.parallel(sh.ring, s.offset);
        if (!ring) { s.error = t('model.edit.shape.offset.no'); render(); return; }
        keepShape(sh); ring.forEach((q, i) => { sh.ring[i] = q; }); s.error = ''; heldIn(sh); drawSketch(); render();
      }
      const offsetFields = () => [num(t('model.edit.shape.offset'), s.offset, { title: t('model.edit.shape.offset.tip'), 'data-model-shape-offset': '' }, (v) => { s.offset = v; }, 'signed'),
        basic.button({ label: t('model.edit.shape.offset.go'), icon: 'check', size: 'sm', title: t('model.edit.shape.offset.go.tip'), 'data-model-shape-offset-go': '', onClick: offsetSides })];
      /** The last change of the outline taken back; a corner being dragged is where it was (Ctrl+Z, Ångra, and a second finger put down while one drags). */
      function shapeBack() {
        const sh = s.shape; if (!sh) return;
        const was = sh.past.pop(); sh.drag = null; hideMark(); s.guide = null;
        if (was) { sh.rings[was.on].ring = was.ring; ringOn(sh, was.on); sh.pitches = was.pitches; sh.sel = -1; }
        drawSketch(); render();
      }
      /**
       * The keys of Redigera form: Delete or Backspace takes the corner chosen away, Ctrl+Z takes the last change of the outline back,
       * F3 turns snapping off and on, and Esc or Enter leaves. @param {KeyboardEvent} ev
       */
      function shapeKey(ev) {
        const sh = s.shape;
        if (!sh) return;
        const k = ev.key;
        if ((k === 'Delete' || k === 'Backspace') && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { stop(ev); removeCorner(); }
        else if (k === 'Escape' || k === 'Enter') { stop(ev); back(sh.id, true); }
        else if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && String(k).toLowerCase() === 'z') {
          stop(ev); shapeBack();
        } else if (k === 'F3') { ev.preventDefault(); toggleSnapping(); } else if (k === 'F8') { ev.preventDefault(); toggleOrtho(); }
      }
      /** Gives the 3D view the tool again after it was drawn anew (a preview, a filter); Redigera form asked for in 3D starts in plan. */
      function attach() {
        const view = options.handle();
        // The storey menu says where one is: a road's plan may have come or gone with the view.
        const menu = strip.querySelector('[data-model-tools-storey]');
        if (menu && (menu.getAttribute('data-model-tools-storey') !== (storeyNow() || '') || (menu.getAttribute('short') || '') !== planName())) render();
        // Without a tool of its own, a pointer that something else holds in the view (a place being pointed out) is left to it.
        if (view && view.setTool && (s.tool || !view.tool || view.tool() === tool)) view.setTool(s.tool ? tool : null);
        helpLines.recall(); helpLines.show();
        drawSketch(); gapsInView.sync();
        // A plan drawn anew keeps what the tool has taken marked.
        if (s.tool && s.pending === null && s.picked !== null && view && view.select) view.select(s.group.length ? s.group : [s.picked]);
        if (s.pending !== null && view && view.outlineOf) { const id = s.pending; s.pending = null; editShape(id, { type: s.pendingType }); }
      }
      /** Upprepa's number of elements in the row, the original included: a whole number from 2 to 200 (the core's max_array). */
      function countField() {
        return measureInput.counted(t('model.edit.array.count'), s.array.count, { min: '2', max: '200', title: t('model.edit.array.count.tip'), 'data-model-tools-array-count': '' }, (v) => { s.array.count = v; });
      }
      /** Upprepa's fields: what the two points are, and the number in the row, or the greatest distance that gives it (P-973). */
      function rowFields() {
        const a = s.array; const by = a.by || 'step';
        return [basic.select(t('model.edit.array.by'), ['step', 'span', 'most'].map((v) => ({ value: v, label: t('model.edit.array.by.' + v) })), by, (v) => { a.by = v; if (!a.most) a.most = 1; render(); }, { inline: '', title: t('model.edit.array.by.tip'), 'data-model-tools-array-by': '' }),
          by === 'most' ? num(t('model.edit.array.most'), a.most, { title: t('model.edit.array.most.tip'), 'data-model-tools-array-most': '' }, (v) => { a.most = v; }) : countField()];
      }
      /** What else can be done with the parts and wholes taken (ui/bearbeta/whole-mode): out, up a level, to another whole, a group in it … */
      function moreWholes() {
        const list = options.wholes && s.group.length ? options.wholes(s.group.slice(), () => { letDone(); render(); }) : [];
        if (!list.length) return null;
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.whole.more'), icon: 'pencil', size: 'sm', title: t('model.whole.more.tip'), 'data-model-tools-assembly-more': '' }));
        btn.items = () => list;
        return btn;
      }
      /**
       * Sammansättning's fields (K3): the whole's name, its kind from IFC's IfcElementAssemblyTypeEnum (USERDEFINED with a name of its
       * own), the name of its type, and Skapa and Lös upp for the elements taken (create_assembly, remove_assembly).
       * @returns {HTMLElement[]}
       */
      function assemblyFields() {
        const a = s.assembly;
        const text = (key, attr) => {
          const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('model.edit.assembly.' + key), value: a[key], inline: '' }, attr)));
          input.addEventListener('input', () => { a[key] = String(input.value || ''); });
          return input;
        };
        // A road's courses become a pavement, which IFC has a class of its own for (create_pavement, core 1.111.0).
        const courses = s.group.length > 0 && s.group.every((id) => /^IfcCourse$/i.test(classOfMoved(id)));
        // One that lies in a whole already is refused by the core: the button says so before it is tried, and Ändra helheten stands beside it (G749).
        const held = courses && !!options.wholeOf && s.group.some((id) => { const w = options.wholeOf(id); return w !== null && w !== undefined; });
        const n = s.group.length; const whole = !options.isAssembly || s.group.every((id) => options.isAssembly(id));
        return [
          h('span', { class: 'dm-help dm-xs', 'data-model-tools-assembly-parts': String(n), text: t('model.edit.assembly.parts', { n }) }),
          text('name', { 'data-model-tools-assembly-name': '' }),
          ...(courses ? [
            basic.select(t('model.edit.sweep.pavement'), ['FLEXIBLE', 'RIGID', 'NOTDEFINED'].map((v) => ({ value: v, label: t('model.edit.sweep.pavement.' + v) })), a.pavement || 'NOTDEFINED', (v) => { a.pavement = v; render(); }, { inline: '', title: t('model.edit.sweep.pavement.tip'), 'data-model-tools-assembly-pavement': '' }),
            basic.button({ label: t('model.edit.assembly.courses'), icon: 'layers', size: 'sm', disabled: held ? '' : null, title: t(held ? 'model.edit.assembly.courses.held' : 'model.edit.assembly.courses.tip'), 'data-model-tools-assembly-courses': '', onClick: () => {
              if (add('create_pavement', { ids: s.group.slice(), name: a.name.trim() || t('model.edit.sweep.pavement.name'), kind: a.pavement || 'NOTDEFINED', object_type: null, description: null })) letDone();
              render();
            } }), moreWholes(), held ? h('p', { class: 'dm-help dm-small', 'data-model-tools-assembly-held': '', text: t('model.edit.assembly.courses.held') }) : null].filter(Boolean) : [
          basic.select(t('model.edit.assembly.type'), [{ value: '', label: t('model.edit.assembly.type.none') }].concat(ASSEMBLY_TYPES.map((v) => ({ value: v, label: t('model.edit.assembly.type.' + v) }))), a.type, (v) => { a.type = v; render(); }, { inline: '', title: t('model.edit.assembly.type.tip'), 'data-model-tools-assembly-type': '' }),
          a.type === 'USERDEFINED' ? text('object_type', { 'data-model-tools-assembly-object-type': '' }) : null,
          text('type_name', { title: t('model.edit.assembly.type_name.tip'), 'data-model-tools-assembly-type-name': '' }),
          basic.button({ label: t('model.edit.assembly.make'), icon: 'grid-2x2', size: 'sm', disabled: n ? null : '', title: t('model.edit.assembly.make.tip'), 'data-model-tools-assembly-make': '', onClick: () => {
            const ids = s.group.slice();
            if (add('create_assembly', { ids, name: a.name.trim() || null, predefined_type: a.type || null, object_type: a.type === 'USERDEFINED' ? a.object_type.trim() || null : null, type_name: a.type_name.trim() || null })) letDone();
            render();
          } }),
          basic.button({ label: t('model.edit.assembly.remove'), icon: 'x', size: 'sm', variant: 'ghost', disabled: n && whole ? null : '', title: t(n && !whole ? 'model.edit.assembly.remove.none' : 'model.edit.assembly.remove.tip'), 'data-model-tools-assembly-remove': '', onClick: () => {
            if (add('remove_assembly', { ids: s.group.slice() })) letDone();
            render();
          } }),
          moreWholes()]),
        ].filter(Boolean);
      }
      /**
       * Beklädnad's fields (K4): the kind (a room's floor or ceiling, a wall's cladding), the type of covering or a thickness, a
       * ceiling's height above the floor (zero: under the slab above), the side a cladding goes on (none: away from the rooms), a
       * name, and Lägg på for the spaces or walls taken (create_coverings, one covering each).
       * @returns {HTMLElement[]}
       */
      function coveringFields() {
        /** The kind goes on something else now: what was taken for the other one is let go of. */
        const keepCoverable = () => { const left = s.group.filter(coverable); if (left.length === s.group.length) return; s.group = left; const view = options.handle(); if (view && view.select) view.select(left); };
        const c = s.covering;
        const n = s.group.length;
        // Only the covering types of the kind chosen (their PredefinedType), and those that say none (NOTDEFINED), are offered.
        const list = typesOf('covering').filter((x) => !x.predefined || x.predefined === 'NOTDEFINED' || x.predefined === c.kind);
        const typed = list.find((x) => x.ref === s.types.covering) || null;
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.covering.name'), value: c.name, inline: '', 'data-model-tools-covering-name': '' }));
        /** A cladding's lower or upper level in metres above the storey; empty for the wall's own (core 1.33.0). @param {'base'|'top'} key */
        const level = (key) => optionalNumber(t('model.edit.covering.' + key), c, key, { title: t('model.edit.covering.' + key + '.tip'), 'data-model-tools-covering-level': key });
        name.addEventListener('input', () => { c.name = String(name.value || ''); });
        return [
          h('span', { class: 'dm-help dm-xs', 'data-model-tools-covering-hosts': String(n), text: t('model.edit.covering.hosts', { n }) }),
          basic.select(t('model.edit.covering.kind'), COVERING_KINDS.map((v) => ({ value: v, label: t('model.edit.covering.kind.' + v) })), c.kind, (v) => { c.kind = v; s.error = ''; keepCoverable(); render(); }, { inline: '', title: t('model.edit.covering.kind.tip'), 'data-model-tools-covering-kind': '' }),
          c.kind === 'CLADDING' ? basic.select(t('model.edit.covering.on'), ['wall', 'room'].map((v) => ({ value: v, label: t('model.edit.covering.on.' + v) })), c.on, (v) => { c.on = v; letGo(options.handle()); render(); }, { inline: '', title: t('model.edit.covering.on.tip'), 'data-model-tools-covering-on': '' }) : null,
          list.length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(list.map((x) => ({ value: x.ref, label: typeLabel(x) }))), typed ? typed.ref : '', (v) => { s.types.covering = v; delete lost.covering; render(); }, { inline: '', 'data-model-tools-type': '' }) : null,
          typed ? null : num(t('model.edit.thickness'), c.thickness, { 'data-model-tools-covering-thickness': '' }, (v) => { c.thickness = v; }),
          c.kind === 'CEILING' ? num(t('model.edit.covering.height'), c.height, { 'data-model-tools-covering-height': '', title: t('model.edit.covering.height.tip') }, (v) => { c.height = v; }, true) : null,
          ON_SLAB.includes(c.kind) ? basic.select(t('model.edit.covering.face'), ['top', 'bottom'].map((v) => ({ value: v, label: t('model.edit.covering.face.' + v) })), c.face, (v) => { c.face = v; }, { inline: '', title: t('model.edit.covering.face.tip'), 'data-model-tools-covering-face': '' }) : null,
          c.kind === 'CLADDING' ? level('base') : null,
          c.kind === 'CLADDING' ? level('top') : null,
          c.kind === 'CLADDING' && !inRoom() ? basic.select(t('model.edit.covering.side'), ['', 'left', 'right'].map((v) => ({ value: v, label: t('model.edit.covering.side.' + (v || 'auto')) })), c.side, (v) => { c.side = v; }, { inline: '', title: t('model.edit.covering.side.tip'), 'data-model-tools-covering-side': '' }) : null,
          name,
          basic.button({ label: t('model.edit.covering.make'), icon: 'layers', size: 'sm', disabled: n ? null : '', title: t('model.edit.covering.make.tip'), 'data-model-tools-covering-make': '', onClick: () => {
            const type = typed ? typed.ref : null;
            const args = { ids: s.group.slice(), predefined_type: c.kind, type, thickness: type ? null : c.thickness, height: c.kind === 'CEILING' && c.height > 0 ? c.height : null,
              side: c.kind === 'CLADDING' && c.side && !inRoom() ? c.side : ON_SLAB.includes(c.kind) ? c.face : null, name: c.name.trim() || null };
            // A cladding between two levels (core 1.33.0); the fields go only when given, so that a step without them stays as before.
            if (c.kind === 'CLADDING' && c.base !== '') args.base = numberOf(c.base);
            if (c.kind === 'CLADDING' && c.top !== '') args.top = numberOf(c.top);
            // Överkant above a wall's top is refused here, as the core would refuse it at the preview (#6).
            const over = args.top !== undefined && !inRoom() ? s.group.map((id) => wallTop(id)).find((crown) => crown !== null && args.top > crown + 1e-6) : undefined;
            if (over !== undefined) { s.error = t('model.edit.covering.top.above', { top: mm(args.top), crown: mm(over) }); render(); return; }
            if (add('create_coverings', args)) letDone();
            render();
          } }),
        ].filter(Boolean);
      }
      /**
       * A wall's top above its storey in metres (#6): the plan's (its body, data/ifc-step), a wall of the change set's by its base and
       * height, else the plan read for the storey; null when none says.
       * @param {number|string} id @returns {number|null}
       */
      function wallTop(id) {
        const view = options.handle();
        const seen = view && view.topOf ? view.topOf(id) : null;
        if (typeof seen === 'number') return seen;
        const op = opsNow().find((x) => x && x.tool === 'create_wall' && x.ref === id);
        if (op && Number(op.height) > 0) return (Number(op.base) || 0) + Number(op.height);
        const plan = options.planOf && storey() ? options.planOf(keyOf(storey())) : null;
        const o = plan ? (plan.outlines || []).find((x) => String(x.id) === String(id) && typeof x.top === 'number') : null;
        return o ? o.top : null;
      }
      /**
       * Urtag's start along the wall, in metres from the wall's start, taken exactly as typed (no grid); empty puts the recess where the
       * wall is clicked. A value that is no number is refused and the field shows the one kept; one below zero starts in the body a joined
       * wall reaches past its axis's start with (#5).
       */
      function recessAtField() {
        const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.recess.at'), inputmode: 'decimal', value: recessAt.at, inline: '', title: t('model.edit.recess.at.tip'), 'data-model-tools-recess-at': '' }));
        input.addEventListener('change', () => { const v = String(input.value || '').trim(); if (!v || Number.isFinite(numberOf(v))) { recessAt.at = v; render(); } else input.value = recessAt.at; });
        return input;
      }
      /** Dela a slab (core 1.79.0): what reaches across the line kept whole, and a drain for the part that has none. */
      function splitFields() {
        return ['whole', 'drain'].map((k) => {
          const el = /** @type {any} */ (h('dm-switch', { label: t('model.edit.split.' + k), title: t(`model.edit.split.${k}.tip`), [`data-model-tools-split-${k}`]: '' }));
          el.checked = s.split[k];
          el.addEventListener('change', () => { s.split[k] = !!el.checked; if (k === 'drain') s.ref = null; drawSketch(); render(); });
          return el;
        });
      }
      /** Kopiera's Vinkel in degrees, of either sign: the copy turns about the point it is taken from (copy_elements angle, about). */
      function angleField() {
        return num(t('model.edit.copy.angle'), s.copyAngle, { step: '15', title: t('model.edit.copy.angle.tip'), 'data-model-tools-copy-angle': '' },
          (v) => { s.copyAngle = ((v % 360) + 360) % 360 === 0 ? 0 : v; }, 'signed');
      }
      /** The storeys Kopiera copies to: those ticked that the model has, the one drawn on left out. @returns {string[]} */
      function copyTo() { return s.dimension && s.ctx === s.dimension.id ? [] : storeys().map(keyOf).filter((k) => s.copyStoreys.includes(k) && k !== storeyArg()); }
      /** Kopiera's Till våningar (core 1.67.0): a tick per storey, and with an element picked a button that copies it to the same place in each. */
      function copyStoreysField() {
        const list = storeys().filter((x) => keyOf(x) !== storeyArg());
        if (!list.length) return null;
        const ids = s.group.length ? s.group.slice() : s.picked !== null ? [s.picked] : markedHere();
        return h('fieldset', { class: 'dm-stack-xs', 'data-model-tools-copy-storeys': '', 'data-tip': t('model.edit.copy.storeys.tip') },
          h('legend', { class: 'dm-small', text: t('model.edit.copy.storeys') }),
          h('div', { class: 'dm-row-wrap' }, list.map((x) => {
            const k = keyOf(x); const tick = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', checked: s.copyStoreys.includes(k) ? true : null, 'data-model-tools-copy-storey': k }));
            tick.addEventListener('change', () => { s.copyStoreys = s.copyStoreys.filter((y) => y !== k).concat(tick.checked ? [k] : []); render(); });
            return h('label', { class: 'dm-check' }, tick, h('span', { text: k }));
          })),
          copyTo().length ? basic.button({ label: t('model.edit.copy.storeys.do'), icon: 'copy', size: 'sm', disabled: ids.length ? null : '', title: t(ids.length ? 'model.edit.copy.storeys.do.tip' : 'model.edit.copy.storeys.pick'), 'data-model-tools-copy-storeys-do': '',
            onClick: () => { if (wallMover.railOf(ids)) { s.error = t('model.menu.paste.fill.storey'); render(); return; } if (add('copy_elements', { ids, dx: 0, dy: 0, dz: 0, storeys: copyTo() })) { letGo(options.handle()); drawSketch(); } render(); } }) : null);
      }
      /** Whose names Gör till typ may not take (P-1321). @type {any} */
      let twins = null;
      /** Gör till typ's name and button (define_type_from_element): the element picked becomes a type with its shape and material, a whole one of its parts (P-2635). */
      function typeFields() {
        if (!twins) { twins = D.require('ui/bearbeta/type-twin').create(options, () => { if (s.tool === 'totype') render(); }); void twins.load(); }
        const view = options.handle(); const names = twins; if (s.picked !== null) void names.loadClass(s.picked, (view && view.typeOf && view.typeOf(s.picked)) || '');
        const taken = () => s.picked !== null && names.taken(names.classOf(s.picked), s.typeName);
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.totype.typename'), value: s.typeName, inline: '', 'data-model-tools-totype-name': '' }));
        name.addEventListener('input', () => { s.typeName = String(name.value || ''); name.error = taken() ? t('model.typemaker.edit.twin') : ''; });
        if (taken()) name.error = t('model.typemaker.edit.twin');
        return [name, basic.button({ label: t('model.edit.totype.make'), icon: 'package', size: 'sm', disabled: s.picked !== null ? null : '', title: t('model.edit.totype.make.tip'), 'data-model-tools-totype-make': '', onClick: () => {
          if (s.picked === null) return;
          if (!s.typeName.trim()) { s.error = t('model.typemaker.noname'); render(); return; }
          if (taken()) { name.focus(); return; }
          if (add('define_type_from_element', { id: s.picked, name: s.typeName.trim() })) { s.typeName = ''; const asked = s.typeAsked; letGo(options.handle()); if (asked) { use('totype'); return; } }
          render();
        } })];
      }
      // ---- the site (Plats, K5) -------------------------------------------------------------------------------------------
      /** The change set's steps (its terrains and buildings). */
      const opsNow = () => (options.ops ? D.require('ai/many-steps').each(options.ops()) : []);
      /** The terrains Skär terrängen can cut: the model's (IfcGeographicElement) and the change set's own (create_terrain refs). */
      const terrainsNow = () => (options.terrains ? options.terrains() || [] : []).map((x) => ({ id: x.id, name: x.name || null, planned: false }))
        .concat(opsNow().filter((op) => op && op.tool === 'create_terrain' && op.ref).map((op) => ({ id: op.ref, name: op.name || null, planned: true })));
      /** The terrain to cut: the one chosen, or the only one there is; null when there is none, or several and none chosen. */
      function chosenTerrain() {
        const list = terrainsNow();
        return list.find((x) => String(x.id) === s.cut.id) || (list.length === 1 ? list[0] : null);
      }
      /**
       * The buildings Ny våning can put a storey in (K5): the model's by name, the first as '' (create_storeys_and_grid's default),
       * then the change set's own by their refs. @returns {Array<{value: string, label: string}>}
       */
      function buildingsNow() {
        const model = (options.buildings ? options.buildings() || [] : []).filter(Boolean).map((name, i) => ({ value: i === 0 ? '' : String(name), label: String(name) }));
        if (!model.length) model.push({ value: '', label: t('model.edit.storey.building.first') });
        return model.concat(opsNow().filter((op) => op && (op.tool === 'create_building' || op.tool === 'copy_building') && op.ref).map((op) => ({ value: String(op.ref), label: t('model.edit.storey.planned', { name: op.name }) })));
      }
      /**
       * A click of Skär terrängen that is not a corner: a terrain clicked (in 3D) while none is chosen is chosen; with Kontur Ta från
       * element the element clicked gives its footprint, its outline in plan (viz/ol-storey `outlineOf`), and the cut is made. True
       * when the click was taken. @param {any} view @param {number} x @param {number} y
       */
      function cutClick(view, x, y) {
        const id = view && view.pickAt ? view.pickAt(x, y) : null;
        if (id !== null && id !== undefined && !chosenTerrain() && !s.outline.length && !s.cut.drawing) {
          const hit = terrainsNow().find((tr) => String(tr.id) === String(id));
          if (hit) { s.cut.id = String(hit.id); s.error = ''; return true; }
        }
        if (s.cut.from !== 'pick') return false;
        if (id === null || id === undefined) return true;
        if (!chosenTerrain() && !s.cut.drawing) { s.error = t('model.edit.cutterrain.choose'); return true; }
        if (!view.outlineOf) { s.error = t('model.edit.cutterrain.plan'); return true; }
        const ring = view.outlineOf(id);
        if (!ring || ring.length < 3) { s.error = t('model.edit.cutterrain.noshape'); return true; }
        if (s.cut.drawing) boundOutline(ring.map((q) => [q[0], q[1]]));
        else cutTerrain(ring.map((q) => [q[0], q[1]]));
        return true;
      }
      /**
       * An outline drawn or picked for Inom or Behåll (core 1.35.0), in the storey's plane: kept in the project's plan, Inom's as the
       * drawn one chosen, Behåll's beside the others; the next outline is a cut again. @param {number[][]} outline
       */
      function boundOutline(outline) {
        const ring = outline.map(world);
        if (s.cut.drawing === 'within') { s.cut.withinRing = ring; s.cut.within = 'drawn'; } else if (s.cut.keep.length < keepMost()) s.cut.keep.push(ring);
        s.cut.drawing = ''; s.error = '';
      }
      /** The most outlines Behåll takes (the core's max_keep). */
      const keepMost = () => (D.has('ai/model-ops') ? Number(D.require('ai/model-ops').LIMITS.max_keep) || 100 : 100);
      /** The plot's boundaries the change set draws (create_property_line, closed, kind boundary), for Inom. */
      const boundariesNow = () => setbackTool.boundariesOf(opsNow());
      /** Inom's outline in the project's plan: the one drawn, or a boundary of the change set by its ref; null for none. @returns {number[][]|null} */
      function withinRing() {
        if (s.cut.within === 'drawn') return s.cut.withinRing;
        const b = s.cut.within ? boundariesNow().find((op) => op.ref === s.cut.within) : null;
        return b ? b.outline.map((p) => [Number(p[0]), Number(p[1])]) : null;
      }
      /**
       * Behåll's Befintliga byggnader: the footprints of the existing buildings, the change set's (create_existing_building with an
       * outline) and the model's (options.footprints), each once, added to the outlines whose ground stays.
       */
      function keepExisting() {
        const key = (r) => JSON.stringify(r.map((p) => [tidy(p[0]), tidy(p[1])]));
        const have = new Set(s.cut.keep.map(key));
        const rings = opsNow().filter((op) => op && op.tool === 'create_existing_building' && Array.isArray(op.outline) && op.outline.length >= 3).map((op) => op.outline)
          .concat(options.footprints ? options.footprints() || [] : []);
        let added = 0;
        for (const r of rings) {
          const ring = r.map((p) => [tidy(Number(p[0])), tidy(Number(p[1]))]);
          if (ring.length < 3 || have.has(key(ring)) || s.cut.keep.length >= keepMost()) continue;
          have.add(key(ring)); s.cut.keep.push(ring); added++;
        }
        s.error = added || s.cut.keep.length ? '' : t('model.edit.cutterrain.keep.none');
        drawSketch(); render();
      }
      /** Whether the cut's volumes can be kept in the model (core 1.60.0): a level to cut and fill to, in an IFC 4.3 file. */
      const earthworksHere = () => Number.isFinite(numberOf(s.cut.level)) && /^IFC4X3/i.test(String(options.schema ? options.schema() || '' : ''));
      /** Schakt och fyllning: the volumes cut and filled to the level, kept in the model as earthworks. */
      function earthworksField() {
        const el = /** @type {any} */ (h('dm-switch', { label: t('model.edit.cutterrain.earthworks'), title: t('model.edit.cutterrain.earthworks.tip'), 'data-model-tools-cut-earthworks': '' }));
        el.checked = s.cut.earthworks;
        el.addEventListener('change', () => { s.cut.earthworks = !!el.checked; });
        return el;
      }
      /** What Skär terrängen lacks before its outline is taken: a terrain, and the level a slope or a band goes round. */
      const cutMissing = () => (!chosenTerrain() ? t('model.edit.cutterrain.choose') : s.cut.shape !== 'none' && !Number.isFinite(numberOf(s.cut.level)) ? t('model.edit.cutterrain.needlevel') : '');
      /** cut_terrain under an outline in the storey's plane: the ground taken away, or laid flat at Nivå. @param {number[][]} outline */
      function cutTerrain(outline) {
        const target = chosenTerrain();
        if (!target) { s.error = t('model.edit.cutterrain.choose'); return false; }
        const level = numberOf(s.cut.level);
        const args = { id: target.id, outline: outline.map(world), level: Number.isFinite(level) ? level : null };
        // A slope or a band round the level (core 1.35.0), with Inom and Behåll; without one the step keeps its earlier form.
        if (s.cut.shape !== 'none') {
          if (!Number.isFinite(level)) { s.error = t('model.edit.cutterrain.needlevel'); return false; }
          args[s.cut.shape] = s.cut.shape === 'slope' ? s.cut.slope : s.cut.margin;
          const ring = withinRing();
          if (ring) args.within = ring;
          if (s.cut.keep.length) args.keep = s.cut.keep.map((r) => r.map((p) => p.slice()));
        }
        if (s.cut.earthworks && earthworksHere()) args.earthworks = true;
        return add('cut_terrain', args);
      }
      /** What Befintlig byggnad lacks before its outline closes: a name, without a slash when it is a building of its own. */
      /** What to say when a building has the name already, in the model or among the steps; '' when it is free. @param {string} name */
      function buildingTaken(name) {
        const same = (/** @type {any} */ x) => String(x || '').trim().toLowerCase() === name.trim().toLowerCase();
        if ((options.buildings ? options.buildings() || [] : []).some(same)) return t('core.err.building.taken', { name: name.trim() });
        return opsNow().some((op) => op && ((op.tool === 'create_existing_building' && op.building !== false) || ['create_building', 'copy_building'].includes(op.tool)) && same(op.name)) ? t('core.err.twice.name', { name: name.trim() }) : '';
      }
      function existingMissing() {
        const name = s.existing.name.trim();
        if (!name) return t('model.edit.existing.noname');
        if (s.existing.own && name.includes('/')) return t('model.edit.building.slash');
        const taken = s.existing.own ? buildingTaken(name) : ''; if (taken) return taken;
        if (s.existing.roof === 'flat') return '';
        const eaves = numberOf(s.existing.eaves); if (!Number.isFinite(eaves)) return t('model.edit.existing.noeaves');
        // Without Underkant the building stands on the terrain, whose height the core reads; a model without one has it at nought.
        const base = numberOf(s.existing.base); const low = Number.isFinite(base) ? base : terrainsNow().length ? NaN : 0;
        const top = numberOf(s.existing.top); const high = Number.isFinite(top) ? top : low + s.existing.height; const metres = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000);
        if (Number.isFinite(low) && Number.isFinite(high) && !(eaves - low >= 0.1 - 1e-9 && high - eaves >= 0.1 - 1e-9)) return t('core.err.eaves.between', { value: metres(eaves), low: metres(low), high: metres(high), least: metres(0.1) });
        return '';
      }
      /**
       * create_existing_building of an outline in the storey's plane: Höjd, or Överkant when it is given; Underkant empty is the
       * terrain's (null); the status and whether it is a building of its own. @param {number[][]} outline
       */
      function existingBuilding(outline) {
        const e = s.existing;
        const top = numberOf(e.top); const base = numberOf(e.base);
        const args = { name: e.name.trim(), outline: outline.map(world), base: Number.isFinite(base) ? base : null,
          height: Number.isFinite(top) ? null : e.height, top: Number.isFinite(top) ? top : null, status: e.status || null, building: !!e.own };
        // Tak (core 1.35.0): a gable or hip roof from the eaves to the top; a flat one is the volume as before, without roof.
        if (e.roof !== 'flat') args.roof = { shape: e.roof, eaves: numberOf(e.eaves), ridge_along: e.roof === 'gable' ? e.ridge : null };
        return add('create_existing_building', args);
      }
      /**
       * The buildings Kopiera byggnad can copy (core 1.35.0): the model's by name and the change set's own (create_building and
       * copy_building) by their refs. @returns {Array<{value: string, label: string}>}
       */
      function copyable() {
        return (options.buildings ? options.buildings() || [] : []).filter(Boolean).map((name) => ({ value: String(name), label: String(name) }))
          .concat(opsNow().filter((op) => op && (op.tool === 'create_building' || op.tool === 'copy_building') && op.ref).map((op) => ({ value: String(op.ref), label: t('model.edit.storey.planned', { name: op.name }) })));
      }
      /** The building Kopiera byggnad copies: the one chosen, or the first there is. */
      function copySource() {
        const list = copyable();
        return list.find((x) => x.value === s.copy.id) || list[0] || null;
      }
      /** copy_building of the building chosen to the point clicked, with its name, elevation, turn and mirror. @param {number[]} q */
      function copyBuilding(q) {
        const c = s.copy; const name = c.name.trim(); const from = copySource();
        if (!from) { s.error = t('model.edit.copybuilding.none'); return false; }
        if (!name) { s.error = t('model.edit.building.noname'); return false; }
        if (name.includes('/')) { s.error = t('model.edit.building.slash'); return false; }
        const taken = buildingTaken(name); if (taken) { s.error = taken; return false; }
        if (!add('copy_building', { id: from.value, name, at: world(q), elevation: c.elevation, rotation: c.rotation, mirror: c.mirror })) return false;
        c.name = '';
        return true;
      }
      /** create_property_line of the points clicked: closed round the plot (outline) or open (points). @param {boolean} closed */
      function plotLine(closed) {
        const pts = arcs.mapped(s.chain, world); s.base = null;
        const p = s.plot;
        if (setbacks.easement() ? setbacks.strip(s.chain) : setbacks.again() ? setbacks.redraw({ outline: closed ? pts : null, points: closed ? null : pts }) : add('create_property_line', { outline: closed ? pts : null, points: closed ? null : pts, kind: p.kind, name: p.name.trim() || null, land_id: p.land_id.trim() || null })) s.drawn.push(...s.chain.map((q) => q.slice(0, 2)));
        s.chain = [];
      }
      /**
       * Hämta ur höjdmodellen (Terräng, K5): the terrain model's heights (api/heights `grid`, which asks for its consent and key on
       * this press) over the buildings and the margin, or the width given, carried into the project by the model's map conversion
       * (terrainArgs) and made create_terrain. A model without one is told to be placed on the map first; an area of more points than
       * the core takes is told before anything is fetched, with the cell that would do.
       */
      async function fetchTerrain() {
        const tr = s.terrain;
        if (tr.busy) return;
        s.error = ''; tr.note = '';
        tr.busy = true; render();
        try {
          const place = options.placement ? await options.placement() : null;
          if (!place || (place.from !== 'map' && place.from !== 'site') || typeof place.toTM !== 'function') { s.error = t('model.edit.terrain.noplace'); return; }
          // Only IfcSite's latitude and longitude (no map conversion): its reference point is the project's origin, turned by the
          // model's TrueNorth when it has one, and RefElevation its zero; the place is approximate, which the prompt says.
          if (place.from === 'site') tr.note = t('model.edit.terrain.approx');
          const [planUnderlay, geo] = await D.ensure(['kontrollera'], () => [D.require('data/plan-underlay'), D.require('data/geo')]);
          const fromTM = planUnderlay.fromTMOf(place);
          if (!fromTM) { s.error = t('model.edit.terrain.noplace'); return; }
          // A terrain approved just now is told from the buildings only when the model's site has been read.
          if (options.siteKnown) await options.siteKnown();
          const width = numberOf(tr.width);
          const area = terrainArea(options.extent ? options.extent() : null, tr.margin, width > 0 ? width : null);
          const corners = [[area[0], area[1]], [area[2], area[1]], [area[2], area[3]], [area[0], area[3]]].map((c) => place.toTM(c[0], c[1]));
          const e0 = Math.min(...corners.map((c) => c[0])); const e1 = Math.max(...corners.map((c) => c[0]));
          const n0 = Math.min(...corners.map((c) => c[1])); const n1 = Math.max(...corners.map((c) => c[1]));
          const most = terrainMost();
          const count = (Math.ceil((e1 - e0) / tr.cell) + 1) * (Math.ceil((n1 - n0) / tr.cell) + 1);
          if (count > most) {
            const cell = Math.ceil(Math.sqrt(((e1 - e0) * (n1 - n0)) / (most * 0.9)) * 10) / 10;
            s.error = t('model.edit.terrain.big', { n: i18n.formatNumber(count), most: i18n.formatNumber(most), cell: i18n.formatNumber(Math.max(cell, tr.cell + 0.5)) });
            return;
          }
          const ll = [[e0, n0], [e1, n0], [e1, n1], [e0, n1]].map((c) => geo.swerefToWgs84(c[0], c[1]));
          const box = [Math.min(...ll.map((c) => c[0])), Math.min(...ll.map((c) => c[1])), Math.max(...ll.map((c) => c[0])), Math.max(...ll.map((c) => c[1]))];
          const heights = await D.ensure(['api'], () => D.require('api/heights'));
          const grid = await D.require('ui/viz/basemap-choice').withHeightKey(() => heights.grid(box, { cell: tr.cell, ask: true }));
          if (grid.nx * grid.ny > most) { s.error = t('model.edit.terrain.big', { n: i18n.formatNumber(grid.nx * grid.ny), most: i18n.formatNumber(most), cell: i18n.formatNumber(tr.cell * 2) }); return; }
          const args = terrainArgs(grid, place, fromTM);
          if (!args) { s.error = t('model.edit.terrain.none'); return; }
          add('create_terrain', args);
        } catch (err) {
          // The key asked for here (P-2101) and let go of: nothing to say.
          if (err && err.code === 'nokey') return;
          s.error = String((err && err.message) || err);
          D.log('model-tools', err);
        } finally { tr.busy = false; render(); }
      }
      /** The datasets Terräng's Källa Datamängd can read (data/terrain-source candidates), the model's own left out. */
      const terrainSources = () => terrainSource.candidates(options.datasets ? options.datasets() || [] : [], options.datasetId ? options.datasetId() : null);
      /** The dataset chosen, or the first there is; null when there is none. */
      function chosenSource() { const list = terrainSources(); return list.find((x) => x.id === s.terrain.source) || list[0] || null; }
      /** A text of data/terrain-source's ({key, params}), its numbers in the app's language. @param {{key: string, params?: Record<string, any>}} x */
      const worded = (x) => t(x.key, Object.fromEntries(Object.entries(x.params || {}).map(([k, v]) => [k, typeof v === 'number' ? i18n.formatNumber(v) : v])));
      /**
       * Hämta ur datamängden (Terräng, K5): the terrain of the dataset chosen, read without the net (data/terrain-source terrainFrom)
       * over the buildings and the margin, or the width given (all of it when the buildings' extent is not known), and made
       * create_terrain. What was done to it (local coordinates, the ground only, a grid of the cell) is told beside it, and what stops
       * it (a dataset in a system and a model off the map, too many points with the cell that would do) as the error.
       */
      async function takeTerrain() {
        const tr = s.terrain;
        if (tr.busy) return;
        const chosen = chosenSource();
        s.error = ''; tr.note = '';
        if (!chosen) { s.error = t('model.edit.terrain.nodata'); render(); return; }
        const record = (options.datasets ? options.datasets() || [] : []).find((x) => String(x.id) === chosen.id);
        tr.busy = true; render();
        try {
          await D.ensure(['kontrollera']);
          const place = options.placement ? await options.placement() : null;
          const width = numberOf(tr.width);
          const extent = options.extent ? options.extent() : null;
          const area = extent || width > 0 ? terrainArea(extent, tr.margin, width > 0 ? width : null) : null;
          const got = await terrainSource.terrainFrom(record, { place, cell: tr.cell, area, most: terrainMost(), mostTriangles: terrainMostTriangles() });
          tr.note = got.notes.map(worded).join(' ');
          add('create_terrain', got.args);
        } catch (err) {
          s.error = err && err.key ? worded(err) : String((err && err.message) || err);
          if (!(err && err.key)) D.log('model-tools', err);
        } finally { tr.busy = false; render(); }
      }
      /** A text field of the tool's options, kept as it is typed so that the focus stays. @param {string} label @param {any} obj @param {string} key @param {object} attr */
      const textField = (label, obj, key, attr) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: obj[key], inline: '' }, attr)));
        input.addEventListener('input', () => { obj[key] = String(input.value || ''); });
        return input;
      };
      /** A number that may be left empty (Nivå, Överkant, Underkant, Bredd), kept as typed when it is a number or empty. */
      const optionalNumber = (label, obj, key, attr, holds = /** @type {(v: number) => boolean} */ (() => true)) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, inputmode: 'decimal', value: String(obj[key]).replace('.', i18n.formatNumber(0.5).charAt(1)), inline: '' }, attr)));
        input.addEventListener('change', () => { const v = measureText.settled(input.value); if (!v || (Number.isFinite(numberOf(v)) && holds(numberOf(v)))) { if (v !== String(input.value || '').trim()) input.value = v; obj[key] = v; input.error = ''; } else measureInput.refuse(input, label, t('model.edit.exact.err.number'), obj[key]); });
        measureInput.arrows(input, (v) => (String(v || '').trim() ? numberOf(measureText.settled(v)) : 0), { step: 0.05 });
        return input;
      };
      /** A stair's height: once it is written, a word on its missing is taken away (G358). @param {any} o */
      const riseField = (o) => {
        const input = optionalNumber(t('model.edit.stair.rise'), o, 'rise', { title: t('model.edit.stair.rise.tip'), 'data-model-tools-stair': 'rise' });
        input.addEventListener('change', () => { if (o.rise && [t('model.edit.stair.nostorey'), t('model.edit.stair.norise')].includes(s.error)) { s.error = ''; render(); } });
        return input;
      };
      /** The options of the site's tools (K5). @returns {Array<HTMLElement|null>} */
      function siteFields() {
        if (s.tool === 'terrain') {
          const tr = s.terrain;
          const cell = num(t('model.edit.terrain.cell'), tr.cell, { step: '0.5', min: '0.5', max: '100', title: t('model.edit.terrain.cell.tip'), 'data-model-tools-terrain-cell': '' },
            (v) => { if (v < 0.5 || v > 100) return false; tr.cell = v; return true; });
          const fromSet = tr.from === 'dataset';
          const list = fromSet ? terrainSources() : [];
          const chosen = fromSet ? chosenSource() : null;
          return [basic.select(t('model.edit.terrain.from'), ['heights', 'dataset'].map((v) => ({ value: v, label: t('model.edit.terrain.from.' + v) })), tr.from, (v) => { tr.from = v; tr.note = ''; s.error = ''; render(); }, { inline: '', title: t('model.edit.terrain.from.tip'), 'data-model-tools-terrain-from': '' }),
            fromSet && list.length ? basic.select(t('model.edit.terrain.dataset'), list.map((x) => ({ value: x.id, label: `${x.name} (${t('model.edit.terrain.kind.' + x.kind)})` })), chosen ? chosen.id : '', (v) => { tr.source = v; tr.note = ''; render(); }, { inline: '', title: t('model.edit.terrain.dataset.tip'), 'data-model-tools-terrain-source': '' }) : null,
            num(t('model.edit.terrain.margin'), tr.margin, { 'data-model-tools-terrain-margin': '', title: t('model.edit.terrain.margin.tip') }, (v) => { tr.margin = v; }, true),
            optionalNumber(t('model.edit.terrain.width'), tr, 'width', { title: t('model.edit.terrain.width.tip'), 'data-model-tools-terrain-width': '' }),
            cell,
            fromSet ? basic.button({ label: t(tr.busy ? 'model.edit.terrain.reading' : 'model.edit.terrain.take'), icon: 'chart-area', size: 'sm', disabled: tr.busy || !list.length ? '' : null, title: t('model.edit.terrain.take.tip'), 'data-model-tools-terrain-take': '', onClick: () => { void takeTerrain(); } })
              : basic.button({ label: t(tr.busy ? 'model.edit.terrain.busy' : 'model.edit.terrain.fetch'), icon: 'chart-area', size: 'sm', disabled: tr.busy ? '' : null, title: t('model.edit.terrain.fetch.tip'), 'data-model-tools-terrain-fetch': '', onClick: () => { void fetchTerrain(); } })];
        }
        if (s.tool === 'cutterrain') {
          const list = terrainsNow();
          const chosen = chosenTerrain();
          // A level given brings what is kept of the volumes to it.
          const levelled = optionalNumber(t('model.edit.cutterrain.level'), s.cut, 'level', { title: t('model.edit.cutterrain.level.tip'), 'data-model-tools-cut-level': '' });
          levelled.addEventListener('change', () => { if (!levelled.error) render(); });
          const label = (x) => (x.name ? `${x.name} (${x.planned ? x.id : '#' + x.id})` : x.planned ? x.id : '#' + x.id);
          return [list.length ? basic.select(t('model.edit.cutterrain.terrain'), (list.length > 1 ? [{ value: '', label: t('model.edit.cutterrain.terrain.none') }] : []).concat(list.map((x) => ({ value: String(x.id), label: label(x) }))), chosen ? String(chosen.id) : '', (v) => { s.cut.id = v; render(); }, { inline: '', 'data-model-tools-cut-terrain': '' })
            : h('span', { class: 'dm-help dm-xs', 'data-model-tools-cut-terrain': '', text: t('model.edit.cutterrain.none') }),
          basic.select(t('model.edit.cutterrain.from'), ['draw', 'pick'].map((v) => ({ value: v, label: t('model.edit.cutterrain.from.' + v) })), s.cut.from, (v) => { s.outline = []; s.cut.from = v; drawSketch(); render(); }, { inline: '', title: t('model.edit.cutterrain.from.tip'), 'data-model-tools-cut-from': '' }),
          levelled,
          ...(earthworksHere() ? [earthworksField()] : []), ...cutBandFields()];
        }
        if (s.tool === 'building') {
          const b = s.building;
          return [textField(t('model.edit.building.name'), b, 'name', { 'data-model-tools-building-name': '' }),
            num(t('model.edit.building.elevation'), b.elevation, { 'data-model-tools-building-elevation': '', title: t('model.edit.building.elevation.tip') }, (v) => { b.elevation = v; }, 'signed'),
            num(t('model.edit.building.rotation'), b.rotation, { step: '5', 'data-model-tools-building-rotation': '', title: t('model.edit.building.rotation.tip') }, (v) => { b.rotation = v; }, 'signed')];
        }
        if (s.tool === 'copybuilding') {
          const c = s.copy; const list = copyable(); const from = copySource();
          const mirror = /** @type {any} */ (h('dm-switch', { label: t('model.edit.copybuilding.mirror'), title: t('model.edit.copybuilding.mirror.tip'), 'data-model-tools-copy-mirror': '' }));
          mirror.checked = c.mirror;
          mirror.addEventListener('change', () => { c.mirror = !!mirror.checked; });
          return [list.length ? basic.select(t('model.edit.copybuilding.from'), list, from ? from.value : '', (v) => { c.id = v; }, { inline: '', title: t('model.edit.copybuilding.from.tip'), 'data-model-tools-copy-from': '' })
            : h('span', { class: 'dm-help dm-xs', 'data-model-tools-copy-from': '', text: t('model.edit.copybuilding.none') }),
            textField(t('model.edit.building.name'), c, 'name', { title: t('model.edit.copybuilding.name.tip'), 'data-model-tools-copy-name': '' }),
            num(t('model.edit.building.elevation'), c.elevation, { 'data-model-tools-copy-elevation': '', title: t('model.edit.building.elevation.tip') }, (v) => { c.elevation = v; }, 'signed'),
            num(t('model.edit.building.rotation'), c.rotation, { step: '5', 'data-model-tools-copy-rotation': '', title: t('model.edit.building.rotation.tip') }, (v) => { c.rotation = v; }, 'signed'),
            mirror];
        }
        if (s.tool === 'existing') {
          const e = s.existing;
          const own = /** @type {any} */ (h('dm-switch', { label: t('model.edit.existing.own'), title: t('model.edit.existing.own.tip'), 'data-model-tools-existing-own': '' }));
          own.checked = e.own;
          own.addEventListener('change', () => { e.own = !!own.checked; });
          return [textField(t('model.edit.existing.name'), e, 'name', { 'data-model-tools-existing-name': '' }),
            num(t('model.edit.height'), e.height, { 'data-model-tools-existing-height': '', title: t('model.edit.existing.height.tip') }, (v) => { e.height = v; }),
            optionalNumber(t('model.edit.existing.top'), e, 'top', { title: t('model.edit.existing.top.tip'), 'data-model-tools-existing-top': '' }),
            optionalNumber(t('model.edit.existing.base'), e, 'base', { title: t('model.edit.existing.base.tip'), 'data-model-tools-existing-base': '' }),
            basic.select(t('model.edit.props.status'), statuses().map((v) => ({ value: v, label: t('model.edit.props.status.' + v) })), e.status, (v) => { e.status = v; }, { inline: '', 'data-model-tools-existing-status': '' }),
            own,
            // Tak (core 1.35.0): flat, or a gable or hip roof whose eaves the map gives and whose ridge is the top.
            basic.select(t('model.edit.existing.roof'), ROOFS.map((v) => ({ value: v, label: t('model.edit.existing.roof.' + v) })), e.roof, (v) => { e.roof = v; render(); }, { inline: '', title: t('model.edit.existing.roof.tip'), 'data-model-tools-existing-roof': '' }),
            e.roof !== 'flat' ? optionalNumber(t('model.edit.existing.eaves'), e, 'eaves', { title: t('model.edit.existing.eaves.tip'), 'data-model-tools-existing-eaves': '' }) : null,
            e.roof === 'gable' ? basic.select(t('model.edit.existing.ridge'), ['long', 'short'].map((v) => ({ value: v, label: t('model.edit.existing.ridge.' + v) })), e.ridge, (v) => { e.ridge = v; }, { inline: '', title: t('model.edit.existing.ridge.tip'), 'data-model-tools-existing-ridge': '' }) : null];
        }
        if (s.tool === 'propertyline') {
          const p = s.plot;
          return [basic.select(t('model.edit.propertyline.kind'), PLOT_KINDS.map((v) => ({ value: v, label: t('model.edit.propertyline.kind.' + v) })), p.kind, (v) => { p.kind = v; s.chain = []; s.base = null; s.error = ''; drawSketch(); render(); }, { inline: '', 'data-model-tools-plot-kind': '' }),
            setbacks.derived() || setbacks.easement() || setbacks.again() ? null : textField(t('model.edit.propertyline.land_id'), p, 'land_id', { title: t('model.edit.propertyline.land_id.tip'), 'data-model-tools-plot-land': '' }),
            textField(t('model.edit.propertyline.name'), p, 'name', { 'data-model-tools-plot-name': '' }), ...setbacks.fields()];
        }
        return [];
      }
      /**
       * Skär terrängen's ground round the level (core 1.35.0): Runt om (none, a slope or a band), its gradient or width, and with one
       * Inom (the whole terrain, a boundary of the change set or an outline drawn) and Behåll (the existing buildings' footprints and
       * outlines drawn or picked, whose ground stays). @returns {Array<HTMLElement|null>}
       */
      function cutBandFields() {
        const c = s.cut;
        const shape = basic.select(t('model.edit.cutterrain.shape'), CUT_SHAPES.map((v) => ({ value: v, label: t('model.edit.cutterrain.shape.' + v) })), c.shape, (v) => { c.shape = v; c.drawing = ''; drawSketch(); render(); }, { inline: '', title: t('model.edit.cutterrain.shape.tip'), 'data-model-tools-cut-shape': '' });
        if (c.shape === 'none') return [shape];
        const drawButton = (what, icon) => basic.button({ label: t('model.edit.cutterrain.draw.' + what), icon, size: 'sm', variant: 'ghost', pressed: String(c.drawing === what), title: t('model.edit.cutterrain.draw.' + what + '.tip'), ['data-model-tools-cut-draw-' + what]: '',
          onClick: () => { c.drawing = c.drawing === what ? '' : what; s.outline = []; s.error = ''; drawSketch(); render(); } });
        const within = [{ value: '', label: t('model.edit.cutterrain.within.none') }]
          .concat(boundariesNow().map((op) => ({ value: String(op.ref), label: t('model.edit.cutterrain.within.plot', { name: op.name || op.land_id || op.ref }) })))
          .concat(c.withinRing ? [{ value: 'drawn', label: t('model.edit.cutterrain.within.drawn', { n: c.withinRing.length }) }] : []);
        return [shape,
          c.shape === 'slope' ? num(t('model.edit.cutterrain.slope'), c.slope, { step: '0.01', 'data-model-tools-cut-slope': '', title: t('model.edit.cutterrain.slope.tip') }, (v) => { c.slope = v; })
            : num(t('model.edit.cutterrain.margin'), c.margin, { step: '0.5', 'data-model-tools-cut-margin': '', title: t('model.edit.cutterrain.margin.tip') }, (v) => { c.margin = v; }),
          basic.select(t('model.edit.cutterrain.within'), within, within.some((x) => x.value === c.within) ? c.within : '', (v) => { c.within = v; drawSketch(); }, { inline: '', title: t('model.edit.cutterrain.within.tip'), 'data-model-tools-cut-within': '' }),
          drawButton('within', 'pen-tool'),
          h('span', { class: 'dm-help dm-xs', 'data-model-tools-cut-keep': String(c.keep.length), text: t('model.edit.cutterrain.keep', { n: c.keep.length }) }),
          basic.button({ label: t('model.edit.cutterrain.keep.existing'), icon: 'history', size: 'sm', variant: 'ghost', title: t('model.edit.cutterrain.keep.existing.tip'), 'data-model-tools-cut-keep-existing': '', onClick: keepExisting }),
          drawButton('keep', 'pen-tool'),
          c.keep.length ? basic.button({ label: t('model.edit.cutterrain.keep.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.edit.cutterrain.keep.clear.tip'), 'data-model-tools-cut-keep-clear': '', onClick: () => { c.keep = []; drawSketch(); render(); } }) : null];
      }
      /** What to do next with a site's tool, under the view. */
      function siteHint() {
        if (s.tool === 'terrain') {
          if (s.terrain.from !== 'dataset') return 'model.edit.terrain.hint';
          const chosen = chosenSource();
          return !chosen ? 'model.edit.terrain.nodata' : chosen.kind === 'ifc' ? 'model.edit.terrain.hint.ifc' : chosen.crs ? 'model.edit.terrain.hint.dataset' : 'model.edit.terrain.hint.local';
        }
        if (s.tool === 'building') return 'model.edit.building.at';
        if (s.tool === 'copybuilding') return copyable().length ? 'model.edit.copybuilding.at' : 'model.edit.copybuilding.none';
        if (s.tool === 'cutterrain' && s.cut.drawing) return s.cut.from === 'pick' ? 'model.edit.cutterrain.pick.' + s.cut.drawing : s.outline.length >= 3 ? 'model.edit.cutterrain.close.' + s.cut.drawing : s.outline.length ? 'model.edit.site.next' : 'model.edit.cutterrain.first.' + s.cut.drawing;
        if (s.tool === 'propertyline' && setbacks.hint()) return setbacks.hint();
        if (s.tool === 'propertyline') return s.chain.length >= 3 && !setbacks.easement() ? 'model.edit.propertyline.close' : s.chain.length ? 'model.edit.propertyline.next' : 'model.edit.propertyline.first';
        if (s.tool === 'cutterrain') {
          if (!terrainsNow().length) return 'model.edit.cutterrain.none';
          if (!chosenTerrain()) return 'model.edit.cutterrain.choose';
          // Said before anything is drawn, not first when the outline closes (G428).
          if (s.cut.shape !== 'none' && !s.outline.length && !Number.isFinite(numberOf(s.cut.level))) return 'model.edit.cutterrain.needlevel';
          if (s.cut.from === 'pick') return 'model.edit.cutterrain.pick';
        }
        return s.outline.length >= 3 ? `model.edit.${s.tool}.close` : s.outline.length ? 'model.edit.site.next' : 'model.edit.site.first';
      }
      /**
       * The profile of Balk or Pelare (create_element's shape): its kind, and its sizes in metres; the web and the flanges and the
       * designation only for an I section. A type that gives the profile hides them. @param {'beam'|'column'} kind
       */
      function profileFields(kind) {
        const o = s[kind];
        const attr = (key, more) => Object.assign({ ['data-model-tools-' + kind]: key }, more ? { title: t('model.edit.part.' + key + '.tip') } : {});
        if (profileType(kind)) return [h('span', { class: 'dm-help dm-xs', 'data-model-tools-profile-from-type': '', text: t('model.edit.part.fromtype') })];
        const ready = readySizes.fields(o.ready || '', (v) => { o.ready = v; render(); });
        if (o.ready) return ready;
        return [...ready,
          basic.select(t('model.edit.part.profile'), PROFILES[kind].map((v) => ({ value: v, label: t('model.edit.part.profile.' + v) })), o.profile, (v) => { o.profile = v; render(); }, Object.assign({ inline: '' }, attr('profile', true))),
          ...(o.profile === 'circle' ? [num(t('model.edit.part.radius'), o.radius, attr('radius'), (v) => { o.radius = v; })]
            : [num(t('model.edit.part.x'), o.x, attr('x', true), (v) => { o.x = v; }), num(t('model.edit.part.y'), o.y, attr('y', true), (v) => { o.y = v; })]),
          ...(o.profile === 'i' ? [num(t('model.edit.part.wall'), o.wall, Object.assign({ step: '0.001' }, attr('wall', true)), (v) => { o.wall = v; }),
            num(t('model.edit.part.flange'), o.flange, Object.assign({ step: '0.001' }, attr('flange', true)), (v) => { o.flange = v; }),
            textField(t('model.edit.part.section'), o, 'section', attr('section', true))] : []),
        ];
      }
      /** Balk's fields: the class (a beam or a stud), its PredefinedType, the profile, its height above the storey, to its top, middle or underside, and its name. */
      function beamFields() {
        const o = s.beam;
        return [
          basic.select(t('model.edit.beam.class'), Object.keys(BEAM_KINDS).map((v) => ({ value: v, label: t('model.edit.beam.class.' + v) })), o.cls, (v) => { o.cls = v; o.predefined = ''; render(); }, { inline: '', title: t('model.edit.beam.class.tip'), 'data-model-tools-beam': 'cls' }),
          basic.select(t('model.edit.part.predefined'), [{ value: '', label: t('model.edit.part.predefined.none') }].concat(BEAM_KINDS[o.cls].map((v) => ({ value: v, label: t('model.edit.part.predefined.' + v) }))), o.predefined, (v) => { o.predefined = v; }, { inline: '', title: t('model.edit.part.predefined.tip'), 'data-model-tools-beam': 'predefined' }),
          ...profileFields('beam'),
          basic.select(t('model.edit.beam.way'), ['line', 'path'].map((v) => ({ value: v, label: t('model.edit.beam.way.' + v) })), s.beamWay, (v) => { s.beamWay = v; s.base = null; s.chain = []; drawSketch(); render(); }, { inline: '', title: t('model.edit.beam.way.tip'), 'data-model-tools-beam': 'way' }),
          num(t('model.edit.beam.z'), o.z, { 'data-model-tools-beam': 'z', title: t('model.edit.beam.z.tip') }, (v) => { o.z = v; }, 'signed'), beamLevel.field(o, beamShape(), render),
          s.beamWay === 'line' ? num(t('model.edit.beam.rise'), o.rise || 0, { 'data-model-tools-beam': 'rise', title: t('model.edit.beam.rise.tip') }, (v) => { o.rise = v; }, 'signed') : null,
          textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-beam': 'name' }),
        ];
      }
      /** Pelare's fields: the class (a column or a standing stud), the profile, its turn in degrees, its height and its name. */
      function columnFields() {
        const o = s.column;
        return [
          basic.select(t('model.edit.column.class'), Object.keys(COLUMN_CLASSES).map((v) => ({ value: v, label: t('model.edit.column.class.' + v) })), o.cls, (v) => { Object.assign(o, { cls: v, profile: 'rectangle', ready: '' }, COLUMN_CLASSES[v]); render(); }, { inline: '', title: t('model.edit.column.class.tip'), 'data-model-tools-column': 'cls' }),
          ...profileFields('column'),
          num(t('model.edit.column.rotation'), o.rotation, { step: '15', 'data-model-tools-column': 'rotation', title: t('model.edit.column.rotation.tip') }, (v) => { o.rotation = v; }, 'signed'),
          num(t('model.edit.height'), o.height, { 'data-model-tools-column': 'height' }, (v) => { o.height = v; }),
          textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-column': 'name' }),
        ];
      }
      /**
       * Bjälklag's slope (core 1.38.0): level, an angle in degrees or a rise in metres across the outline, and its direction pointed
       * out by two clicks after the outline (from where its top lies at the storey toward where it rises) or typed in degrees.
       */
      function slopeFields() {
        const o = s.slope;
        const kind = basic.select(t('model.edit.slope'), SLOPES.map((v) => ({ value: v, label: t('model.edit.slope.kind.' + v) })), o.kind, (v) => { o.kind = v; s.aim = null; s.base = null; render(); }, { inline: '', title: t('model.edit.slope.tip'), 'data-model-tools-slope': 'kind' });
        if (o.kind === 'none') return [kind];
        if (o.kind === 'drains') return [kind, num(t('model.edit.slope.fall'), o.fall, { step: '0.5', 'data-model-tools-slope': 'fall', title: t('model.edit.slope.fall.tip') }, (v) => { o.fall = v; }),
          basic.select(t('model.edit.slope.underside'), ['level', 'parallel'].map((v) => ({ value: v, label: t('model.edit.slope.underside.' + v) })), o.underside, (v) => { o.underside = v; }, { inline: '', title: t('model.edit.slope.underside.tip'), 'data-model-tools-slope': 'underside' })];
        return [kind,
          o.kind === 'angle' ? num(t('model.edit.slope.angle'), o.angle, { step: '0.5', 'data-model-tools-slope': 'angle', title: t('model.edit.slope.angle.tip') }, (v) => { o.angle = v; })
            : num(t('model.edit.slope.rise'), o.rise, { step: '0.01', 'data-model-tools-slope': 'rise', title: t('model.edit.slope.rise.tip') }, (v) => { o.rise = v; }),
          basic.select(t('model.edit.direction'), ['pick', 'angle'].map((v) => ({ value: v, label: t('model.edit.direction.' + v) })), o.dir, (v) => { o.dir = v; s.aim = null; s.base = null; render(); }, { inline: '', title: t('model.edit.slope.direction.tip'), 'data-model-tools-slope': 'dir' }),
          o.dir === 'angle' ? num(t('model.edit.direction.degrees'), o.direction, { step: '15', 'data-model-tools-slope': 'direction', title: t('model.edit.slope.degrees.tip') }, (v) => { o.direction = v; }, 'signed') : null];
      }
      /**
       * Tak's fields (core 1.38.0): its shape, pitch, overhang, thickness (without a type), eaves height above the storey (empty: on
       * the walls) and, for a gable or shed roof, its direction: the core's own, pointed out or typed; for a gambrel or mansard roof the
       * lower face's pitch and the break, for a gambrel its ridge; and its name. @param {boolean} typed
       */
      function roofFields(typed) {
        const r = s.roof; const broken = BROKEN_ROOFS.includes(r.shape);
        return [
          basic.select(t('model.edit.roof.shape'), ROOF_SHAPES.map((v) => ({ value: v, label: t('model.edit.roof.shape.' + v) })), r.shape, (v) => { r.shape = v; if (v === 'shed' && r.pitch === 30) r.pitch = 10; if (BROKEN_ROOFS.includes(v) && (r.pitch === 30 || r.pitch >= r.lower)) r.pitch = Math.min(25, r.lower - 5); s.aim = null; s.base = null; render(); }, { inline: '', title: t('model.edit.roof.shape.tip'), 'data-model-tools-roof': 'shape' }),
          ...(r.shape !== 'flat' ? roofRidge.fields(r, { render, number: (label, key, attr) => optionalNumber(label, r, key, attr), pitch: () => num(t(broken ? 'model.edit.roof.upper' : 'model.edit.roof.pitch'), r.pitch, { step: '5', 'data-model-tools-roof': 'pitch', title: t(broken ? 'model.edit.roof.upper.tip' : 'model.edit.roof.pitch.tip') }, (v) => { if (v <= 75) r.pitch = v; }) }) : []),
          broken ? num(t('model.edit.roof.lower'), r.lower, { step: '5', 'data-model-tools-roof': 'lower', title: t('model.edit.roof.lower.tip') }, (v) => { if (v <= 85) r.lower = v; }) : null,
          broken ? optionalNumber(t('model.edit.roof.break'), r, 'break', { title: t('model.edit.roof.break.tip'), 'data-model-tools-roof': 'break' }) : null,
          r.shape === 'gambrel' ? basic.select(t('model.edit.roof.ridge'), ['auto', 'x', 'y'].map((v) => ({ value: v, label: t('model.edit.roof.ridge.' + v) })), r.ridge, (v) => { r.ridge = v; }, { inline: '', title: t('model.edit.roof.ridge.tip'), 'data-model-tools-roof': 'ridge' }) : null,
          num(t('model.edit.roof.overhang'), r.overhang, { 'data-model-tools-roof': 'overhang', title: t('model.edit.roof.overhang.tip') }, (v) => { r.overhang = v; }, true),
          typed ? null : num(t('model.edit.thickness'), r.thickness, { 'data-model-tools-roof': 'thickness' }, (v) => { r.thickness = v; }),
          optionalNumber(t('model.edit.roof.base'), r, 'base', { title: t('model.edit.roof.base.tip'), 'data-model-tools-roof': 'base' }),
          dirOf() ? basic.select(t('model.edit.direction'), ROOF_DIRS.map((v) => ({ value: v, label: t('model.edit.direction.' + v) })), r.dir, (v) => { r.dir = v; s.aim = null; s.base = null; render(); }, { inline: '', title: t('model.edit.roof.direction.tip.' + r.shape), 'data-model-tools-roof': 'dir' }) : null,
          dirOf() && r.dir === 'angle' ? num(t('model.edit.direction.degrees'), r.direction, { step: '15', 'data-model-tools-roof': 'direction', title: t('model.edit.roof.degrees.tip') }, (v) => { r.direction = v; }, 'signed') : null,
          r.shape !== 'flat' ? raiseField(r) : null,
          textField(t('model.edit.part.name'), r, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-roof': 'name' }),
        ];
      }
      /**
       * Whether the walls that end below a new roof go up to it in the same change (P-1107). @param {any} r Tak's own values
       */
      function raiseField(r) {
        const el = /** @type {any} */ (h('dm-switch', { label: t('model.edit.roof.raise'), title: t('model.edit.roof.raise.tip'), 'data-model-tools-roof': 'raise' }));
        el.checked = r.raise; el.addEventListener('change', () => { r.raise = !!el.checked; }); return el;
      }
      /**
       * Trappa's fields (core 1.38.0): straight or turning, its width, its rise (empty: up to the storey above), the highest riser it
       * may have, a landing at the top, a railing along it on one or both sides with its height and inset, and its name.
       */
      function stairFields() {
        const o = s.stair;
        const one = !flights.on('stair');
        return [
          ...flights.partFields('stair'),
          one && basic.select(t('model.edit.stair.turn'), STAIR_TURNS.map((v) => ({ value: v, label: t('model.edit.stair.turn.' + v) })), o.turn, (v) => { o.turn = v; render(); }, { inline: '', title: t('model.edit.stair.turn.tip'), 'data-model-tools-stair': 'turn' }),
          ...flights.turnFields(),
          !flights.spiral() && basic.select(t('model.edit.line'), ['centre', 'left', 'right'].map((v) => ({ value: v, label: t(v === 'centre' ? 'model.edit.line.centre' : 'model.edit.stair.line.' + v) })), o.line, (v) => { o.line = v; render(); }, { inline: '', title: t('model.edit.stair.line.tip'), 'data-model-tools-stair': 'line' }),
          num(t('model.edit.stair.width'), o.width, { 'data-model-tools-stair': 'width' }, (v) => { o.width = v; }),
          riseField(o),
          num(t('model.edit.stair.max'), o.max, { step: '0.005', 'data-model-tools-stair': 'max', title: t('model.edit.stair.max.tip') }, (v) => { o.max = v; }),
          optionalNumber(t('model.edit.stair.landing'), o, 'landing', { title: t('model.edit.stair.landing.tip'), 'data-model-tools-stair': 'landing' }),
          ...flights.buildFields(),
          one && basic.select(t('model.edit.stair.rail'), STAIR_RAILS.map((v) => ({ value: v, label: t('model.edit.stair.rail.' + v) })), o.rail, (v) => { o.rail = v; render(); }, { inline: '', title: t('model.edit.stair.rail.tip'), 'data-model-tools-stair': 'rail' }),
          one && o.rail !== 'none' ? num(t('model.edit.stair.railheight'), o.railHeight, { 'data-model-tools-stair': 'railheight', title: t('model.edit.stair.railheight.tip') }, (v) => { o.railHeight = v; }) : null,
          one && o.rail !== 'none' ? num(t('model.edit.stair.inset'), o.inset, { step: '0.01', 'data-model-tools-stair': 'inset', title: t('model.edit.stair.inset.tip') }, (v) => { o.inset = v; }, true) : null,
          ...(one && o.rail !== 'none' ? ['railStart', 'railEnd'].map((key) => basic.select(t('model.edit.stair.' + key.toLowerCase()), RAIL_ENDS.map((v) => ({ value: v, label: t('model.edit.railing.wall.ends.' + v) })), o[key], (v) => { o[key] = v; }, { inline: '', title: t(`model.edit.stair.${key.toLowerCase()}.tip`), 'data-model-tools-stair': key.toLowerCase() })) : []),
          textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-stair': 'name' }),
        ].filter(Boolean);
      }
      /** Räcke's fields: its kind, height, the rail's width, the most between posts, a panel's thickness (empty: none) and its name. */
      function railingFields() {
        const o = s.railing;
        const name = () => textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-railing': 'name' });
        if (handrail.on()) return [handrail.where(), ...handrail.fields(), name()];
        return [
          handrail.where(),
          basic.select(t('model.edit.part.predefined'), RAILING_KINDS.map((v) => ({ value: v, label: t('model.edit.railing.kind.' + v) })), o.predefined, (v) => { o.predefined = v; }, { inline: '', title: t('model.edit.part.predefined.tip'), 'data-model-tools-railing': 'predefined' }),
          num(t('model.edit.height'), o.height, { 'data-model-tools-railing': 'height', title: t('model.edit.railing.height.tip') }, (v) => { o.height = v; }),
          num(t('model.edit.railing.rail'), o.rail, { step: '0.01', 'data-model-tools-railing': 'rail', title: t('model.edit.railing.rail.tip') }, (v) => { o.rail = v; }),
          num(t('model.edit.railing.spacing'), o.spacing, { step: '0.1', 'data-model-tools-railing': 'spacing', title: t('model.edit.railing.spacing.tip') }, (v) => { o.spacing = v; }),
          optionalNumber(t('model.edit.railing.panel'), o, 'panel', { title: t('model.edit.railing.panel.tip'), 'data-model-tools-railing': 'panel' }),
          name(),
        ];
      }
      /** Rum's fields: the number (optional, counting up), the name, the height (empty: up to the next storey) and whether it is an outdoor area. */
      function spaceFields() {
        const r = s.space;
        const height = optionalNumber(t('model.edit.space.height'), r, 'height', { title: t('model.edit.space.height.tip'), 'data-model-tools-space': 'height' }, (v) => v > 0);
        return [
          textField(t('model.edit.space.number'), r, 'number', { title: t('model.edit.space.number.tip'), 'data-model-tools-space': 'number' }),
          textField(t('model.edit.space.name'), r, 'name', { title: t('model.edit.space.name.tip'), 'data-model-tools-space': 'name' }),
          height,
          basic.select(t('model.edit.space.external'), ['false', 'true'].map((v) => ({ value: v, label: t('model.edit.space.external.' + v) })), String(!!r.external), (v) => { r.external = v === 'true'; }, { inline: '', title: t('model.edit.space.external.tip'), 'data-model-tools-space': 'external' }),
        ];
      }
      /** A number field in metres: above zero, from zero with zero true, or of either sign with zero 'signed' (a wall's base). */
      const num = (label, value, attr, onSet, zero = /** @type {boolean|string} */ (false)) => measureInput.field(label, value, attr, onSet, { zero });
      /**
       * Egenskaper of a wall or a slab created (ahead of the inspector in phase 3 a): load-bearing and status, which the core writes in IFC's own common set
       * (Pset_WallCommon, Pset_SlabCommon), and for a wall partition (PredefinedType PARTITIONING, not load-bearing); none given
       * is left out. @param {boolean} wall
       */
      function propsArgs(wall) {
        const out = {};
        if (s.props.load_bearing) out.load_bearing = s.props.load_bearing === 'true';
        const now = drawnAs(); if (now.status && drawStatus.offered(now.schema)) out.status = now.status;
        if (wall && s.props.partition === 'true') out.partition = true;
        return out;
      }
      /** The selects of Egenskaper for the tool. */
      const propsRow = () => {
        const choose = (key, opts) => basic.select(t('model.edit.props.' + key), opts, key === 'status' ? drawnAs().status : s.props[key], (v) => { if (key === 'status') chooseStatus(v); else s.props[key] = v; }, { inline: '', 'data-model-tools-prop': key });
        const unset = { value: '', label: t('model.edit.props.unset') };
        return h('div', { class: 'dm-row-wrap' },
          choose('load_bearing', [unset, { value: 'true', label: t('model.edit.props.yes') }, { value: 'false', label: t('model.edit.props.no') }]),
          choose('status', [unset].concat(statuses().map((v) => ({ value: v, label: t('model.edit.props.status.' + v) })))),
          s.tool === 'wall' ? choose('partition', [{ value: '', label: t('model.edit.props.no') }, { value: 'true', label: t('model.edit.props.yes') }]) : null);
      };
      /** A text field of Klassificering. @param {'system'|'code'|'name'} key */
      const clsField = (key) => {
        const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.class.' + key), value: s.cls[key], inline: '', 'data-model-tools-class': key }));
        // Only the line naming the class changes, so the focus stays in the fields.
        input.addEventListener('change', () => { s.cls[key] = String(input.value || ''); const line = find('[data-model-tools-creates]'); if (line) line.textContent = createsText(); });
        return input;
      };
      /** What the tool creates: its IFC class and, when given, the class it gets. */
      const createsText = () => {
        const name = [s.cls.code.trim(), s.cls.name.trim()].filter(Boolean).join(' ');
        return s.cls.system.trim() && s.cls.name.trim() ? t('model.edit.class.with', { cls: classNow(), name, system: s.cls.system.trim() }) : t('model.edit.class.creates', { cls: classNow() });
      };
      /** The panels of Klass och egenskaper, one open at a time (G308). */
      const PANELS = ['makerOpen', 'typesOpen', 'tablesOpen', 'templatesOpen'];
      const panelTo = (/** @type {string} */ key) => { for (const k of PANELS) s[k] = k === key && !s[k]; };
      /** The panel just opened is seen: its head under the buttons, scrolled into view when it lies out of sight. */
      const showPanel = () => { const at = PANELS.some((k) => s[k]) && libraryEl.isConnected ? /** @type {any} */ (libraryEl) : null; if (at && at.getBoundingClientRect().height) requestAnimationFrame(() => at.scrollIntoView({ block: at.offsetHeight > innerHeight / 2 ? 'start' : 'nearest' })); };
      const openPanel = (/** @type {string} */ key) => { panelTo(key); render(); if (options.onTool) options.onTool(s.tool); showPanel(); };
      /** The model has changed (its steps approved, say): what the panels read of it is read again (G305). */
      const unModel = D.require('data/datasets').subscribe((type, x) => {
        if (type !== 'updated' || !x || !options.datasetId || x.id !== options.datasetId()) return;
        if (types) void types.load(); if (templates) { templates.state.note = ''; void templates.load(); }
      });
      /** Typer (fas 4): the panel of the libraries' types, made the first time it opens and kept, since it reads the files. */
      let types = null;
      function typesPanel() {
        if (!D.has('ui/bearbeta/type-library-panel')) return null;
        if (!types) types = D.require('ui/bearbeta/type-library-panel').create({ datasetId: options.datasetId, marked: () => (options.marked ? options.marked() : []), types: options.types, ask: options.askUpdate, onFetch: options.onFetch, onShare: options.onShareLibrary, onFacts: options.onLibraryFacts, onNewer: options.onLibraryNewer, add: (name, args) => add(name, args) });
        else types.render();
        return types.el;
      }
      /**
       * Ny typ (K1, F574 a): a type of the change set made by hand (ui/bearbeta/type-maker), made the first time it opens and kept; the
       * type made is chosen under Typ for its tool.
       */
      let maker = null;
      /** Redigera typ opened on a type of the model, as Objekt asks for it (P-2638); without one, Ny typ. @param {string|null} id type-maker's id of it */
      function openType(id) {
        if (!s.makerOpen) openPanel('makerOpen');
        if (!maker) return;
        if (id === null) { maker.state.mode = 'new'; maker.render(); } else { maker.state.chosen = id; maker.openEdit(); }
        showPanel();
      }
      /** Gör till typ on an object given, as Objekt asks for it (P-2635), with a name to begin with. @param {number|string} id @param {string} name */
      function typeOf(id, name) {
        if (s.tool !== 'totype') use('totype');
        s.typeAsked = true; s.picked = id; s.error = ''; s.typeName = name; const view = options.handle(); if (view && view.select) view.select([id]);
        render();
      }
      /** The tool that sets out a type: Placera typ for one with a shape or parts, a wall's own for doors and windows, and a line's for layers and profiles; null when none does. */
      const placingTool = (/** @type {any} */ type) => { const kind = type.kind === 'roof' ? 'slab' : String(type.kind || ''); return kind === 'door' || kind === 'window' ? kind : type.placed && typePlace.loose(type) ? 'placetype' : !type.placed && kind in s.types && TOOLS.includes(kind) ? kind : null; };
      /** The tool that sets out a type, with that type chosen; false when none takes it. @param {{ref: string, kind?: string|null, cls: string, placed: boolean}} type `placed`: it has a shape or parts to set out by a click */
      function placeType(type) {
        const name = placingTool(type); if (!name) return false;
        if (name === 'placetype') extra.placeType.choose(type.ref); else s.types[name] = String(type.ref);
        if (s.tool !== name) use(name); else render();
        return true;
      }
      function makerPanel() {
        if (!D.has('ui/bearbeta/type-maker')) return null;
        if (!maker) {
          // Redigera typ in the same form lists the model's layered types (datasetId) and the change set's (ops), gap 51.
          maker = D.require('ui/bearbeta/type-maker').create({ kind: () => (s.tool === 'pipe' ? extra.pipe.typeKind() : s.tool === 'footing' || CLASSES[s.tool] ? s.tool : 'wall'), datasetId: options.datasetId, ops: options.ops, schema: options.schema,
            add: (name, args, more) => {
              const out = options.add(name, args) || {};
              // A step that belongs to the one before (a role kept, P-519) goes with it when Ångra steg takes it back.
              if (!out.error && out.description) s.made.push({ description: String(out.description), start: null, end: null, classifies: !!(more && more.follows), name, args });
              if (!out.error && options.onChange) options.onChange();
              return out;
            },
            onMade: (kind, ref) => { if (kind in s.types) s.types[kind] = ref; extra.pipe.take(kind, ref); render(); void keepTypes(); } });
        } else maker.render();
        return maker.el;
      }
      /**
       * Egenskapsmallar: property set templates of the project's own (ui/bearbeta/pset-template-panel, define_pset_template), made
       * the first time it opens and kept; the model's templates are read again each time it opens.
       */
      let templates = null;
      function templatesPanel() {
        if (!D.has('ui/bearbeta/pset-template-panel')) return null;
        if (!templates) {
          templates = D.require('ui/bearbeta/pset-template-panel').create({ datasetId: options.datasetId,
            add: (name, args) => { const out = options.add(name, args) || {}; if (!out.error && options.onChange) options.onChange(); return out; } });
        } else templates.render();
        return templates.el;
      }
      /** Bjälklagshål through the slabs above, below or both too (P-122, data/shaft): an opening each, and what was left alone said. */
      function shaft(reach, diameter = 0) {
        const got = D.require('data/shaft').through({ storeys: storeys().map((x) => ({ key: keyOf(x), elevation: x.elevation, building: x.building, frame: x.frame, plan: options.planOf ? options.planOf(keyOf(x)) : null })), ops: opsNow(), from: storey() ? keyOf(storey()) : '', slab: s.picked, outline: s.outline, reach });
        const done = got.steps.map((args) => (diameter ? Object.assign({}, args, { outline: null, diameter, at: [0, 1].map((k) => tidy(args.outline.reduce((sum, p) => sum + p[k], 0) / args.outline.length)) }) : args)).filter((args) => add('create_slab_opening', args)).length;
        if (got.part.length || got.unread.length) s.error = [t('model.edit.slabhole.through.done', { n: done + 1 }), got.part.length ? t('model.edit.slabhole.through.part', { storeys: got.part.join(', ') }) : '', got.unread.length ? t('model.edit.slabhole.through.unread', { storeys: got.unread.join(', ') }) : ''].filter(Boolean).join(' ');
      }
      /** Klasstabeller: the person's own classification tables and a class for the marked elements (ui/bearbeta/class-table-panel, P-112). */
      let classTables = null;
      function classTablesPanel() {
        if (!D.has('ui/bearbeta/class-table-panel')) return null;
        if (!classTables) classTables = D.require('ui/bearbeta/class-table-panel').create({ marked: () => (options.marked ? options.marked() || [] : []),
          add: (name, args) => { const out = options.add(name, args) || {}; if (!out.error && options.onChange) options.onChange(); return out; } });
        else classTables.render();
        return classTables.el;
      }
      /**
       * Ny våning (K1, F574 a): a storey of the change set (create_storeys_and_grid), named and at an elevation in metres; the tools
       * model on it at once, since the storeys list the change set's own after the model's.
       */
      const sameName = (/** @type {any} */ a, /** @type {any} */ b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
      /** The building Ny våning's storey goes into, and the storeys it has already. */
      function storeyHome() {
        const list = buildingsNow(); const into = list.find((x) => x.value === s.newStorey.building);
        const first = options.buildings && (options.buildings() || []).length ? list[0].label : '';
        const target = into && into.value ? (opsNow().find((op) => op && (op.tool === 'create_building' || op.tool === 'copy_building') && op.ref === into.value) || { name: into.value }).name : first;
        const inIt = (/** @type {any} */ x) => sameName(x.building || first, target);
        return { into, inIt, own: storeys().filter(inIt) };
      }
      /** Ny våning's elevation: the one typed, else that of the building's top storey and as much again as it lies over the one below, 3 m over a storey alone; 0 in a building without any (G395). */
      function elevationNow() {
        if (s.newStorey.elevation !== null) return s.newStorey.elevation;
        const at = [...new Set(storeyHome().own.map((x) => Number(x.elevation)).filter(Number.isFinite).map(tidy))].sort((a, b) => b - a);
        const step = at.length > 1 ? at[0] - at[1] : 0; return at.length ? tidy(at[0] + (step >= 2 && step <= 8 ? step : 3)) : 0;
      }
      function addStorey() {
        const name = s.newStorey.name.trim();
        if (!name) { s.storeyError = t('model.edit.storey.noname'); render(); return; }
        // The building the storey goes into, when the model or the change set has more than one (K5); none: the first. A name is
        // refused only where that building has a storey of it already: storeys of two buildings may share one (building/storey).
        const { into, inIt, own } = storeyHome(); const same = sameName; const elevation = elevationNow();
        if (own.some((x) => same(x.name, name))) { s.storeyError = t('model.edit.storey.twin', { name }); render(); return; }
        // A model with a site and no building gets one with a name in the person's language: the storeys' own step would call it Building (G692).
        let home = into && into.value ? into.value : '';
        if (!home && options.unbuilt && options.unbuilt() && homeless(opsNow())) {
          if (!add('create_building', { name: t('newmodel.building') })) { render(); return; }
          home = lastRef ? String(lastRef) : ''; s.newStorey.building = home;
        }
        if (add('create_storeys_and_grid', Object.assign({ storeys: [{ name, elevation }], grid: null }, home ? { building: home } : {}))) {
          finish();
          const made = storeys().find((x) => x.planned && x.name === name && (inIt(x) || !own.length));
          s.storey = made ? keyOf(made) : name; s.storeyOpen = false; s.storeyError = ''; s.newStorey = { name: '', elevation: null, building: s.newStorey.building };
          D.require('ui/overlays').toast.show(t('model.edit.storey.moved', { name }), { kind: 'info' });
        }
        render();
        // The plan shown turns to it at once (P-1881).
        if (!s.storeyOpen) { followHome(); focusStorey(); }
      }
      const storeyRow = () => {
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.storey.name'), value: s.newStorey.name, inline: '', 'data-model-tools-storey-name': '' }));
        if (s.storeyError) name.error = s.storeyError;
        name.addEventListener('change', () => { s.newStorey.name = String(name.value || ''); s.storeyError = ''; name.error = ''; });
        const buildings = buildingsNow();
        return h('div', { class: 'dm-stack-sm dm-field-rows', 'data-model-tools-storey-form': '' },
          h('div', { class: 'dm-row-wrap' }, name,
          buildings.length > 1 ? basic.select(t('model.edit.storey.building'), buildings, buildings.some((x) => x.value === s.newStorey.building) ? s.newStorey.building : '', (v) => { s.newStorey.building = v; s.storeyError = ''; render(); }, { inline: '', title: t('model.edit.storey.building.tip'), 'data-model-tools-storey-building': '' }) : null,
          num(t('model.edit.storey.elevation'), elevationNow(), { 'data-model-tools-storey-elevation': '', title: t('model.edit.storey.elevation.tip') }, (v) => { s.newStorey.elevation = v; }, 'signed'),
          basic.button({ label: t('model.edit.storey.add'), icon: 'plus', size: 'sm', title: t('model.edit.storey.add.tip'), 'data-model-tools-storey-add': '', onClick: addStorey }),
          basic.button({ label: t('common.close'), size: 'sm', variant: 'ghost', title: t('model.edit.storey.close.tip'), 'data-model-tools-storey-new': '', onClick: () => toggleStoreyForm() })));
      };
      /** Ny våning's form opened or closed (the storey menu's last item), in the inspector over the tool's options. */
      function toggleStoreyForm() { s.storeyOpen = !s.storeyOpen; s.storeyError = ''; if (!s.storeyOpen) s.newStorey.elevation = null; render(); if (options.onTool) options.onTool(s.tool); if (!s.storeyOpen) focusStorey(); }
      /** The form of Ny våning is gone: the storey's button, which opened it and names the storey now, has the focus. */
      function focusStorey() { const b = /** @type {HTMLElement|null} */ (strip.querySelector('[data-model-tools-storey] button')); if (b) b.focus({ preventScroll: true }); }
      /** A storey chosen in the storey menu: the chain ends, the marked on other storeys go, and the plan follows. @param {string} v */
      function chooseStorey(v) {
        finish(); s.storeyError = '';
        if (facilities().some((x) => x.guid === v)) { s.facility = v; render(); followHome(); return; }
        s.storey = v; s.facility = ''; keepToStorey(); render();
        if (options.onStorey && storey()) options.onStorey(keyOf(/** @type {any} */ (storey())));
      }
      /** The plan shown follows to the facility or the storey that the tool's elements lie in. */
      function followHome() {
        const v = facilities().some((x) => x.guid === s.facility) ? s.facility : storey() ? keyOf(storey()) : '';
        if (options.onStorey && v) options.onStorey(v);
      }
      /**
       * The storey in the view bar (F585 d): a menu of the model's storeys and the change set's own, the one modelled on ticked, and
       * Ny våning; its value (`data-model-tools-storey`) is the storey's key. In 2D the button says whose plan shows, where there is room.
       */
      function storeyMenu() {
        const list = storeys();
        const at = shownHome() || facility(); const now = storeyNow();
        // The roads and bridges have plans of their own (P-763): offered where a plan shows, and for the tools whose elements lie there.
        // Asked for as the menu opens, since a plan can have come or gone since the button was drawn.
        const homesNow = () => (shownHome() || shownPlan() || !storeys().length || FACILITY.includes(s.tool) ? facilities() : []);
        const label = at ? t('model.edit.home.now', { name: placeName(at) }) : list.length ? t('model.edit.storey.now', { name: now }) : t('model.edit.nostorey.short');
        const btn = /** @type {any} */ (h('dm-menu-button', { label, icon: 'layers', 'icon-only': true, size: 'sm', variant: 'ghost', title: label, short: planName() || null, 'data-bar-whole': planName() ? '' : null, 'data-model-tools-storey': now || '', 'data-bar-overflow': '' }));
        // The storeys as they are when the menu opens: a step may have made some since the button was drawn (En våning per sida).
        btn.items = () => { const homes = homesNow(); const now = storeyNow(); const list = storeys(); const twin = (x) => homes.some((y) => y !== x && placeName(y) === placeName(x)); return list.map((x) => ({ id: keyOf(x), label: x.planned ? t('model.edit.storey.planned', { name: keyOf(x) }) : keyOf(x), icon: 'layers', checked: keyOf(x) === now, onSelect: () => chooseStorey(keyOf(x)) }))
          .concat(homes.length && list.length ? [{ separator: true, label: '' }] : [], homes.map((x) => ({ id: x.guid, label: twin(x) ? `${placeName(x)} (${x.type})` : placeName(x), icon: 'route', checked: x.guid === now, onSelect: () => chooseStorey(x.guid) })))
          .concat(options.pale && options.pale.on() && (options.pale.now() || options.pale.name('below') || options.pale.name('above')) ? [{ separator: true, label: '' }].concat(['below', 'above'].flatMap((way) => { const name = options.pale.name(way); const on = options.pale.now() === way;
            return !name && !on ? [] : { id: 'pale-' + way, label: t(`model.edit.storey.pale.${way}`) + (name ? `: ${name}` : ''), icon: 'layers', tip: t('model.edit.storey.pale.tip'), checked: on, onSelect: () => options.pale.set(on ? '' : way) }; })) : [])
          .concat(options.looks && options.looks() ? [] : [{ separator: true, label: '' }].slice(list.length || homes.length ? 0 : 1), newStorey('new')); };
        return btn;
      }
      /** Ny våning as a menu's item, in the storey's menu and in Lägg till under Bjälklag och tak (R4); none where the model is only looked at. @param {string} id */
      function newStorey(id) { return options.looks && options.looks() ? [] : [{ id, label: t('model.edit.storey.new'), icon: 'plus', tip: t('model.edit.storey.new.tip'), checked: s.storeyOpen, onSelect: toggleStoreyForm }]; }
      /** The status everything drawn from now on gets (P-2545), kept with the model; '' for none. @param {string} v */
      function chooseStatus(v) {
        s.props.status = v; if (options.drawnAs) options.drawnAs.set(v);
        render();
      }
      /**
       * Status in the view bar beside the storey (P-2545): what is drawn is new, existing, to be demolished or temporary, or nothing is said of it.
       * The button says which as long as one is chosen. An IFC2X3 file has no such property, and there it is not offered; nor where the view
       * only looks, as nothing is drawn there (G770).
       */
      function statusMenu() {
        if ((options.looks && options.looks()) || (options.schema && !drawStatus.offered(options.schema() || ''))) return null;
        const now = drawnAs().status; const label = now ? t('model.edit.drawstatus.now', { status: t('model.edit.props.status.' + now) }) : t('model.edit.drawstatus');
        const btn = /** @type {any} */ (h('dm-menu-button', { label, icon: 'draw-status', 'icon-only': true, size: 'sm', variant: 'ghost', title: D.has('ui/bearbeta/model-keys') ? D.require('ui/bearbeta/model-keys').withKeys('drawstatus', t(now ? 'model.edit.drawstatus.now.tip' : 'model.edit.drawstatus.tip', now ? { status: t('model.edit.props.status.' + now) } : {})) : label,
          short: now ? t('model.edit.props.status.' + now) : null, pressed: now ? 'true' : null, 'data-model-tools-drawstatus': now, 'data-bar-overflow': '' }));
        btn.items = statusItems;
        return btn;
      }
      const statusItems = () => { const now = drawnAs().status; return [{ id: 'none', label: t('model.edit.drawstatus.none'), checked: !now, onSelect: () => chooseStatus('') }].concat(drawStatus.STATUSES.map((v) => ({ id: v, label: t('model.edit.props.status.' + v), hint: t('model.edit.drawstatus.' + v + '.tip') + (v === 'NEW' && rebuild.offered() ? ' ' + t('rebuild.hint') : ''), checked: v === now, onSelect: () => chooseStatus(v) }))); };
      /** Whether the tool in hand makes anything: the prompt says the status what it makes gets. */
      const makesParts = () => !!s.tool && toolOrder.makes(s.tool);
      /** The change set's types of a kind (define_type steps), for Typ: wall, slab, door or window. @param {string} kind */
      const typesOf = (kind) => (options.types ? options.types() : []).filter((x) => x && x.kind === kind && x.ref);
      /** A type under Typ: a type of the change set with its ref, a type of the model (`model`, its ref a GlobalId) by its name. @param {any} x */
      const typeLabel = (x) => (x.model ? x.name || x.ref : x.name ? `${x.name} (${x.ref})` : x.ref);
      /** The name of a chosen type whose step left the change set, by tool: once approved, the model's type of that name is chosen. */
      const lost = /** @type {Record<string, string>} */ ({});
      /** The type whose drawn size Dörr and Fönster have been given. */ const drawnFor = /** @type {Record<string, string>} */ ({});
      /** The name of the type chosen for each tool, as long as it is listed. */
      const named = /** @type {Record<string, string>} */ ({});
      /**
       * The types chosen for the tools are kept per model in the browser (TYPES_SETTING), by name, so that the model opened again
       * draws with the same wall, slab and door types, as the CAD programs keep the last type used; a name the model no longer
       * has is let go.
       */
      const modelId = () => (options.datasetId ? options.datasetId() : null);
      let keptFor = '';
      async function recallTypes() {
        const id = modelId();
        if (!id || keptFor === id) return;
        keptFor = id;
        const all = await idb.getSetting(TYPES_SETTING, {}).catch(() => ({}));
        const mine = (all && all[id]) || {};
        let any = false;
        for (const kind of Object.keys(s.types)) if (!s.types[kind] && !lost[kind] && typeof mine[kind] === 'string' && mine[kind]) { lost[kind] = mine[kind]; any = true; }
        if (any) render();
      }
      async function keepTypes() {
        const id = modelId();
        if (!id) return;
        const mine = {};
        for (const kind of Object.keys(s.types)) if (named[kind] && s.types[kind]) mine[kind] = named[kind]; else if (!s.types[kind] && lost[kind]) mine[kind] = lost[kind];
        await idb.changeSetting(TYPES_SETTING, {}, (all) => Object.assign({}, all, { [id]: mine })).catch(() => {});
      }
      /** The footing types whose rectangle gives the footings their width and depth (or a library's, which the wheel checks). */
      const footingTypes = () => typesOf('footing').filter((x) => x.profile === 'rectangle' || x.profile === undefined);
      /**
       * Fästning (B-139): on or off (F3), and the kinds that count, as the snap switches of the CAD programs; the reach is REACH_PX
       * pixels whatever the zoom.
       */
      function snapRow() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.edit.snap.title'), icon: 'magnet', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(snapping.on), title: t('model.edit.snap.toggle.tip'), 'data-model-tools-snapping': snapping.on ? 'on' : 'off', 'data-bar-overflow': '', 'data-bar-last': '' }));
        btn.items = snapItems;
        return btn;
      }
      /** The items of Fästning: all on or off (F3), then each kind, ticked when it counts. */
      function snapItems() {
        return [{ id: 'toggle', label: t(snapping.on ? 'model.edit.snapping.off' : 'model.edit.snapping.on'), icon: 'magnet', hint: t('model.edit.snap.toggle.tip'), onSelect: toggleSnapping },
          { id: 'ortho', label: t('model.edit.ortho'), checked: snapping.ortho, hint: t('model.edit.ortho.tip'), onSelect: toggleOrtho }, { separator: true, label: '' }]
          .concat(SNAP_KINDS.map((k) => ({ id: k, label: t('model.edit.snap.kind.' + k), checked: !!snapping.kinds[k], hint: t('model.edit.snap.kind.' + k + '.tip'), disabled: !snapping.on || (s.tool === 'measure' && k in NOT_MEASURED), onSelect: () => toggleKind(k) })));
      }
      /**
       * The keys that count at the step the tool is at (the card's line under the step, That Open's "Esc to finish"): typing a
       * length, the lock, a chain, an outline, a path, a second point, a measurement, the first point; '' for none.
       */
      function keysKey() {
        if (!s.tool) return '';
        if (s.tool === 'shape') return 'model.edit.keys.shape';
        if (s.typed !== '' && turning()) return 'model.edit.keys.typing.turn';
        if (s.typed !== '') return boxing() ? 'model.edit.keys.typing.side' : 'model.edit.keys.typing.' + s.field;
        if (locking()) return 'model.edit.keys.locked';
        if (s.tool === 'measure') return s.measure.length ? 'model.edit.keys.measure' : 'model.edit.keys.first';
        if ((s.tool === 'wall' || s.tool === 'separator') && s.chain.length) return 'model.edit.keys.chain';
        if ((s.tool === 'railing' || s.tool === 'propertyline' || alongLine()) && s.chain.length) return 'model.edit.keys.path';
        if (s.outline.length) return 'model.edit.keys.outline';
        if (s.tool === 'grid' && s.gridDraw.way === 'axes' && s.gridDraw.axes.length && !s.base) return 'model.edit.keys.grid';
        if (s.tool === 'grid' && s.gridDraw.way === 'edit' && !s.gridEdit) return '';
        if (turning()) return 'model.edit.keys.turn';
        if (s.tool === 'split' && s.axis) return 'model.edit.keys.split';
        if (dimFrom()) return 'model.edit.keys.second';
        if (s.picked !== null || s.group.length) return 'model.edit.keys.picked';
        return POINTED.includes(s.tool) && !(TRANSFORMS.includes(s.tool) || ['ends', 'split', 'slabhole'].includes(s.tool)) ? 'model.edit.keys.first' : '';
      }
      /**
       * A choice of the tool as the card shows it under the step: its field's label with the unit moved after the value ("Höjd 3 m").
       * @param {string} key the label's text key @param {string|number} value
       */
      function choice(key, value) {
        const m = /^(.*?)\s*\(([^)]+)\)$/.exec(t(key));
        const v = typeof value === 'number' ? i18n.formatNumber(value) : String(value);
        return m ? `${m[1]} ${v}${m[2] === '°' ? '' : ' '}${m[2]}` : `${t(key)} ${v}`;
      }
      /** The type chosen for a tool, by its name, or null. @param {string} kind */
      const typeNamed = (kind) => { const x = typesOf(kind).find((y) => y.ref === s.types[kind]); return x ? typeLabel(x) : null; };
      /**
       * The choices that shape what the tool makes, shortly, for the card (That Open's mode, way and type under the step): the
       * storey, then the tool's own (a wall's placement line, type or thickness and height, a slab's slope, a roof's shape …).
       * @returns {string[]}
       */
      function choices() {
        const out = [];
        const st = storey();
        const at = facility();
        if (at) out.push(`${t('model.edit.home')} ${placeName(at)}`); else if (st && s.tool !== 'measure' && !SITE.includes(s.tool)) out.push(`${t('model.edit.storey')} ${keyOf(st)}`);
        const type = (kind, thickness) => { const n = typable() || kind === 'covering' || kind === 'footing' ? typeNamed(kind) : null; out.push(n ? `${t('model.edit.type')} ${n}` : thickness); };
        switch (s.tool) {
          case 'wall': out.push(t('model.edit.line.' + s.line)); if (s.like) out.push(t('model.edit.wall.like', { name: s.like.name })); else type('wall', choice('model.edit.thickness', s.thickness)); out.push(choice('model.edit.height', s.height)); if (s.bottom) out.push(choice('model.edit.base', s.bottom)); break;
          case 'slab': type('slab', choice('model.edit.thickness', s.slabThickness)); out.push(`${t('model.edit.slope')} ${D.inline(t('model.edit.slope.kind.' + s.slope.kind))}`); break;
          case 'roof': out.push(`${t('model.edit.roof.shape')} ${D.inline(t('model.edit.roof.shape.' + s.roof.shape))}`); if (roofRidge.on(s.roof)) { if (Number.isFinite(numberOf(s.roof.top))) out.push(choice('model.edit.roof.top', numberOf(s.roof.top))); } else if (s.roof.shape !== 'flat') out.push(choice('model.edit.roof.pitch', s.roof.pitch)); type('roof', choice('model.edit.thickness', s.roof.thickness)); break;
          case 'stair': out.push(...(flights.on('stair') ? [] : [t('model.edit.stair.turn.' + s.stair.turn)]), ...flights.choices('stair')); out.push(choice('model.edit.stair.width', s.stair.width)); if (s.stair.rail !== 'none' && !flights.on('stair')) out.push(t('model.edit.stair.rail.' + s.stair.rail)); break;
          case 'railing': if (handrail.on()) { out.push(t('model.edit.railing.wall.at.wall'), choice('model.edit.height', s.railing.wall.height)); break; } out.push(t('model.edit.railing.kind.' + s.railing.predefined)); out.push(choice('model.edit.height', s.railing.height)); break;
          case 'door': case 'window': case 'recess': {
            const o = s.openings[s.tool]; const n = s.tool !== 'recess' ? typeNamed(s.tool) : null;
            out.push(n ? `${t('model.edit.type')} ${n}` : s.tool === 'recess' && s.recess.round ? `Ø ${i18n.formatNumber(s.recess.diameter)} m` : `${i18n.formatNumber(o.width)} × ${i18n.formatNumber(o.height)} m`); out.push(choice('model.edit.opening.sill', o.sill));
            if (s.tool === 'recess') out.push(s.recess.depth > 0 ? choice('model.edit.recess.depth', s.recess.depth) : t('model.edit.recess.through'));
            break;
          }
          case 'beam': out.push(t('model.edit.beam.class.' + s.beam.cls)); out.push(profileType('beam') ? `${t('model.edit.type')} ${typeNamed('beam')}` : s.beam.ready || t('model.edit.part.profile.' + s.beam.profile)); break;
          case 'column': out.push(t('model.edit.column.class.' + s.column.cls)); out.push(profileType('column') ? `${t('model.edit.type')} ${typeNamed('column')}` : s.column.ready || t('model.edit.part.profile.' + s.column.profile)); out.push(choice('model.edit.height', s.column.height)); break;
          case 'footing': type('footing', choice('model.edit.footing.width', s.footing.width)); break;
          case 'covering': out.push(t('model.edit.covering.kind.' + s.covering.kind)); type('covering', choice('model.edit.thickness', s.covering.thickness)); break;
          case 'space': out.push([s.space.number.trim(), s.space.name.trim()].filter(Boolean).join(' ')); break;
          case 'array': out.push(s.array.by === 'most' ? choice('model.edit.array.most', s.array.most) : choice('model.edit.array.count', s.array.count)); break;
          case 'copy': if (s.copyAngle) out.push(choice('model.edit.copy.angle', s.copyAngle)); out.push(...copyTo()); break;
          case 'align': out.push(t('model.edit.align.side.' + s.side)); break;
          case 'grid': out.push(t('model.edit.grid.way.' + s.gridDraw.way)); if (s.gridDraw.way === 'system') out.push(t('model.edit.grid.bays', { x: s.gridDraw.x_count, y: s.gridDraw.y_count })); if (s.gridDraw.way === 'radial') out.push(t('model.edit.grid.rings', { r: s.gridDraw.r_count, a: s.gridDraw.a_count })); break;
          case 'curtain_wall': type('curtain_wall', ''); // falls through
          case 'join': case 'clip': case 'ground': case 'repair': case 'reseat': case 'turn': case 'refit': case 'symbols': case 'fitting': case 'framing': case 'stirrups': case 'insulate': case 'servicespace': case 'layerparts': out.push(...forms.choices()); break;
          case 'guideline': out.push(...helpLines.choices()); break;
          case 'ramp': case 'dormer': case 'portal': case 'pipe': case 'trim': case 'fitout': case 'rebar': case 'roomoutline': case 'copyin': case 'placetype': case 'alignment': case 'sweep': case 'along': case 'swept': case 'spaceline': case 'survey': case 'roadmark': case 'sleepers': case 'turnout': case 'splitalong': case 'lineredraw': case 'roadsign': case 'junction': case 'analysis': case 'house': case 'flat': case 'flatin': case 'walldims': case 'devices': out.push(...extra.choices(choice)); break;
          default: break;
        }
        return out.filter(Boolean);
      }
      /**
       * The line at the bottom of the view (F585 d, That Open's status line): the tool's icon and name, the lock, the step it is at,
       * the keys that count now, what is typed, the measure, an error and, at the end, what the point snapped to; the choices made
       * are its tip. With no tool it shows only an error. Drawn alone as a key or the pointer changes the step, so a field keeps
       * its focus.
       */
      function showCard() {
        const step = stepKey();
        const keys = keysKey();
        const picked = choices();
        // In the view the line shows only while a tool works or something went wrong; the choices stand in the inspector (and its tip).
        const quiet = mounted && !s.tool && !s.error; const inView = mounted && !(quiet && promptEl.hidden) ? options.handle() : null;
        // The line comes, goes and grows with an error on more rows than one: the plan stays where it is under the pointer.
        if (inView && inView.holdStill) inView.holdStill(() => { promptEl.hidden = quiet; writeCard(step, keys, picked); }); else { promptEl.hidden = quiet; writeCard(step, keys, picked); }
        showMeasure();
      }
      /** What the line says. @param {string} step @param {string} keys @param {string[]} picked */
      function writeCard(step, keys, picked) {
        const split = inParts();
        // What the tool can never do in this model is said at once, in place of what to press.
        const bar = extra.is(s.tool) ? extra.barred() : ''; const next = bar || t(step); if (bar) keys = '';
        replace(promptEl, h('div', Object.assign({ class: 'dm-model-hint', 'data-model-tools-card': s.tool || 'none', role: 'status', 'aria-live': 'polite' }, picked.length ? { 'data-tip': picked.join(' · ') } : {}),
          s.tool ? h('span', { class: 'dm-model-hint-tool' }, icons.icon(ICONS[s.tool], 14), h('strong', { text: t('model.edit.tool.' + s.tool) })) : null,
          locking() ? h('span', { class: 'dm-model-hint-lock', 'data-model-tools-lock': s.lock.length !== null ? 'length' : 'angle' }, icons.icon('lock', 12), document.createTextNode(lockText())) : null,
          h('span', { class: 'dm-model-hint-step', 'data-model-tools-hint': s.tool || 'none', 'data-model-tools-step': step, 'data-tip': [next, ...picked].filter(Boolean).join(' · ') || null, /* A refusal that says the same stands alone (G483). */ hidden: s.error && s.error === next ? true : null, text: next }),
          makesParts() && drawnAs().status && (!options.schema || drawStatus.offered(options.schema() || '')) ? h('span', { class: 'dm-model-hint-lock', 'data-model-tools-drawn-as': drawnAs().status, 'data-tip': t('model.edit.drawstatus.now.tip', { status: t('model.edit.props.status.' + drawnAs().status) }) }, icons.icon('draw-status', 12), document.createTextNode(t('model.edit.props.status.' + drawnAs().status))) : null,
          keys ? h('span', { class: 'dm-help', 'data-model-tools-keys': keys, 'data-tip': t(keys), text: t(keys) }) : null,
          takenText() ? h('span', { 'data-model-tools-taken': String(s.picked), text: takenText() }) : null,
          picked.length ? h('span', { hidden: true, 'data-model-tools-choices': '', text: picked.join(' · ') }) : null,
          POINTED.includes(s.tool) ? h('span', { class: 'dm-model-hint-typed', 'data-model-tools-typed': '', text: s.typed !== '' ? t('model.edit.typed.hint.' + (boxing() ? 'side' : s.field), { value: s.typed }) : '' }) : null,
          s.tool === 'measure' ? h('span', { class: 'dm-model-hint-measure', 'data-model-tools-measure': '', 'aria-live': 'polite' }) : null,
          s.tool === 'terrain' && s.terrain.note ? h('span', { class: 'dm-warn', 'data-model-tools-terrain-note': '', text: s.terrain.note }) : null,
          dropped > 0 ? h('span', { class: 'dm-help', 'data-model-tools-dropped': String(dropped), text: t('model.edit.marked.dropped', { n: dropped }) }) : null,
          s.error ? h('span', { class: 'dm-error', 'data-model-tools-error': '', text: s.error }) : null,
          split ? basic.button({ label: t('model.edit.copies.split', { n: split.length }), icon: 'repeat', size: 'sm', title: t('model.edit.copies.split.tip'), 'data-model-tools-split': '', onClick: addParts }) : null,
          POINTED.includes(s.tool) ? h('span', { class: 'dm-model-hint-snap', 'data-model-tools-snap': s.snapped, text: snapText() }) : null));
      }
      /** The lock beside the tool's name: the length and the angle locked. */
      function lockText() {
        return [s.lock.length !== null ? `${i18n.formatNumber(s.lock.length)} m` : '', s.lock.angle !== null ? `${i18n.formatNumber(s.lock.angle)}${boxing() ? ' m' : '°'}` : ''].filter(Boolean).join(boxing() ? ' × ' : ' · ');
      }
      /**
       * What each field of the tool's options is for, as its tip (B-151: no running text in the inspector): the field's own tip, else
       * its text `model.edit.help.<attribute>[.<value>]` by its first data-model-tools attribute. @param {HTMLElement} root
       */
      function explain(root) {
        for (const f of /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('dm-input[inline], dm-select[inline]')))) {
          if (f.hasAttribute('title')) continue;
          const a = Array.from(f.attributes).find((x) => x.name.startsWith('data-model-tools-'));
          const key = a ? `model.edit.help.${a.name.slice('data-model-tools-'.length)}${a.value ? '.' + a.value : ''}` : '';
          if (key && i18n.has(key)) f.setAttribute('title', t(key));
        }
      }
      /** Whether the view shows a plan (it has walls' axes), false in 3D, null with no view. */
      const inPlan = () => { const view = options.handle(); return view ? !!view.axisOf : null; };
      /**
       * An item of a menu: a tool (ticked when chosen), or a panel of the model view (ACTIONS). A tool that needs the plan opens the
       * storey in plan first when chosen in 3D, or stands greyed with what it needs, as does Ändra de markerade with fewer than two
       * marked and a panel the view does not offer. @param {string} name @returns {any}
       */
      function menuItem(name) {
        const item = Object.assign(plainItem(name), { words: D.require('ui/find-words').of('tool', name) });
        return D.has('ui/bearbeta/model-keys') ? Object.assign(item, { hint: D.require('ui/bearbeta/model-keys').withKeys(name, item.hint), keys: D.require('ui/bearbeta/model-keys').KEYS[name] }) : item;
      }
      function plainItem(name) {
        const acts = options.actions || {};
        if (name === 'drawstatus') {
          const btn = /** @type {any} */ (strip.querySelector('[data-model-tools-drawstatus]'));
          return { id: name, label: t('model.edit.drawstatus'), icon: 'draw-status', hint: t('model.edit.drawstatus.tip'), disabled: !btn,
            onSelect: btn ? () => D.require('ui/menu').open({ items: statusItems(), anchor: btn.offsetWidth ? btn : strip.closest('dm-view-bar') || strip, label: t('model.edit.drawstatus') }) : undefined };
        }
        if (ACTIONS.includes(name)) {
          const few = name === 'batch' && (options.marked ? options.marked() || [] : []).length < 2;
          const off = !acts[name] || few;
          const [label, tip] = ACTION_TEXTS[name];
          return { id: name, label: t(label), icon: ACTION_ICONS[name], hint: t(few && acts[name] ? 'model.edit.action.batch.few' : tip), disabled: off, onSelect: off ? undefined : () => acts[name]() };
        }
        const { flat, opens } = planFor(name);
        return { id: name, label: t('model.edit.tool.' + name), icon: s.tool === name ? 'check' : ICONS[name],
          hint: flat ? t(opens ? 'model.edit.planonly.open' : 'model.edit.planonly') : t('model.edit.tool.' + name + '.tip'), disabled: flat && !opens,
          onSelect: flat && !opens ? undefined : () => { take(name); if (s.tool === 'boreholes') void extra.boreholes.open(); } };
      }
      /** Whether a tool works in plan alone and 3D is shown (`flat`), and whether the storey's plan opens with it. @param {string} name */
      function planFor(name) {
        const acts = options.actions || {}; const flat = PLAN_ONLY.includes(name) && inPlan() === false;
        // A model with nothing drawn yet has no 3D view to point in either: its first wall is drawn in the storey's plan.
        return { flat, opens: (flat || (!!acts.nothing && acts.nothing())) && !!acts.plan && !!storey() };
      }
      /** A tool taken in hand from a menu or the command palette, with the storey's plan opened where the tool needs it. The one in hand already stays there and begins anew (R5). @param {string} name */
      function take(name) {
        const elsewhere = awaitsPlan(name);
        if (planFor(name).opens) options.actions.plan(keyOf(/** @type {any} */ (storey())));
        // In hand already, and brought to 3D: the plan is what was missing, and what was begun goes on there (P-3186).
        if (!elsewhere || s.tool !== name) inHand(name, true);
      }
      /** Whether the storey's plan opens for a tool and is not what is shown. @param {string} name */
      function awaitsPlan(name) { return inPlan() === false && planFor(name).opens; }
      /** The key of the text of the step the tool is at now: what to click next (the card's middle line). */
      function stepKey() {
        if (s.tool === 'shape') return 'model.edit.shape.step';
        if (extra.is(s.tool)) return extra.step();
        if (forms.is(s.tool)) return forms.step();
        if (helpLines.is(s.tool)) return helpLines.step();
        if (s.tool === 'wall' && s.base) return 'model.edit.wall.through';
        if ((s.outline.length || s.tool === 'propertyline') && s.base) return 'model.edit.side.by';
        if (s.tool === 'wall' && s.bend === 'rectangle') return s.chain.length ? 'model.edit.wall.box.second' : 'model.edit.wall.box.first';
        if (alongLine()) return s.chain.length >= 2 ? 'model.edit.beam.path.end' : s.chain.length ? 'model.edit.beam.path.next' : 'model.edit.beam.first';
        if (s.aim && s.aim.drains) return s.aim.drains.length ? 'model.edit.slab.drain.next' : 'model.edit.slab.drain.first';
        const hint = SITE.includes(s.tool) ? siteHint() : s.tool === 'array' && s.picked !== null ? (s.base ? (['span', 'most'].includes(s.array.by) ? 'model.edit.array.last' : 'model.edit.array.to') : 'model.edit.array.from') : s.tool === 'wall' ? (s.line !== 'centre' ? (s.chain.length ? 'model.edit.wall.face.next' : 'model.edit.wall.face.first') : s.chain.length ? 'model.edit.wall.next' : 'model.edit.wall.first') : s.tool === 'move' || s.tool === 'copy' || s.tool === 'array' ? (s.picked === null ? `model.edit.${s.tool}.pick` : s.base ? 'model.edit.move.to' : 'model.edit.move.from') : s.tool === 'rotate' ? (s.picked === null ? 'model.edit.rotate.pick' : !s.base ? 'model.edit.rotate.centre' : !s.ref ? 'model.edit.rotate.from' : 'model.edit.rotate.to') : s.tool === 'mirror' ? (s.picked === null ? 'model.edit.mirror.pick' : s.base ? 'model.edit.mirror.second' : 'model.edit.mirror.first') : s.tool === 'ends' ? (s.picked === null ? 'model.edit.ends.pick' : s.end ? 'model.edit.ends.to' : 'model.edit.ends.which') : WALLS.includes(s.tool) ? wallHint() : s.tool === 'delete' ? 'model.edit.delete.pick' : s.tool === 'measure' ? ((s.measureIn === 'space' ? s.measure3 : s.measure).length ? 'model.edit.measure.next' : 'model.edit.measure.first') : s.tool === 'slab' ? (s.aim ? (s.base ? 'model.edit.slope.aim.second' : 'model.edit.slope.aim.first') : s.outline.length >= 3 ? 'model.edit.slab.close' : s.outline.length ? 'model.edit.slab.next' : 'model.edit.slab.first')
          : s.tool === 'roof' ? (s.aim ? (s.base ? 'model.edit.roof.aim.second' : 'model.edit.roof.aim.first') : s.outline.length >= 3 ? 'model.edit.roof.close' : s.outline.length ? 'model.edit.slab.next' : 'model.edit.roof.first')
          : s.tool === 'stair' && flights.spiral() ? (s.base ? 'model.edit.stair.foot' : 'model.edit.stair.centre') : s.tool === 'stair' ? (s.base ? (s.stair.turn === 'straight' ? 'model.edit.stair.second' : 'model.edit.stair.toward') : 'model.edit.stair.first')
          : s.tool === 'railing' ? (s.chain.length >= 3 ? 'model.edit.railing.close' : s.chain.length ? 'model.edit.railing.next' : 'model.edit.railing.first') : HOSTED.includes(s.tool) ? (s.host !== null ? 'model.edit.opening.at' : 'model.edit.opening.pick') : s.tool === 'assembly' ? 'model.edit.assembly.pick' : s.tool === 'covering' ? 'model.edit.covering.pick.' + coverHost()[0]
          : s.tool === 'slabhole' ? (s.picked === null ? (flights.overStair() ? 'model.edit.slabhole.over' : 'model.edit.slabhole.pick') : flights.roundHole() ? 'model.edit.slabhole.centre' : s.outline.length >= 3 ? 'model.edit.slabhole.close' : s.outline.length ? 'model.edit.slab.next' : 'model.edit.slabhole.first')
          : s.tool === 'separator' ? (s.chain.length ? 'model.edit.separator.next' : 'model.edit.separator.first')
          : s.tool === 'totype' ? (s.picked === null ? 'model.edit.totype.pick' : 'model.edit.totype.name')
          : s.tool === 'space' ? 'model.edit.space.pick' : s.tool === 'beam' ? (s.base ? 'model.edit.beam.second' : 'model.edit.beam.first') : s.tool === 'column' ? 'model.edit.column.pick' : s.tool === 'grid' ? gridStep() : 'model.edit.none';
        // Urtag at a position typed says that the position counts, not the click.
        return s.tool === 'recess' && String(recessAt.at).trim() !== '' ? 'model.edit.recess.pick.at' : hint;
      }
      /** The tool's line in the pane again, over the row, when it does not share it. */
      function lineApart() { if (mounted && near.el.parentElement && promptEl.nextElementSibling !== near.el) stillView(() => near.el.before(promptEl)); }
      /** What changes the view's height leaves the plan where it is under the finger. @param {() => void} change */
      function stillView(change) { const view = options.handle(); if (view && view.holdStill) view.holdStill(change); else change(); }
      /**
       * The row of what is chosen or in hand (F878 a), with a button for what Esc does: a finger has no Esc.
       * @param {{only: any, sh: any, in3d: boolean, inHand: boolean, ownGroup: HTMLElement|null, groupOf: any, done: any}} o
       */
      function showNear(o) {
        if (!o.inHand) lineApart();
        const out = (/** @type {string} */ label, /** @type {string} */ tip, /** @type {() => void} */ onClick, more = {}) => basic.button(Object.assign({ label, icon: 'x', size: 'sm', variant: 'ghost', title: tip, 'data-near-out': '', onClick }, more));
        if (o.sh || o.in3d) {
          const parts = /** @type {any[]} */ (Array.from(/** @type {HTMLElement} */ (o.ownGroup).children));
          near.show({ label: t('model.edit.tool.shape'), mark: 'shape', own: 'shape', tools: parts.slice(0, -1), last: parts.slice(-1) }, stillView); return;
        }
        if (o.inHand) {
          // Beside a plan the row takes its height from the drawing: with room enough the tool's line of what to do stands in it, and the two are one.
          // The long word of what was let go of needs the width: in a narrow pane it would fold into many rows, over the foot of the tool's card.
          const pane = near.el.parentElement; const note = pane && pane.clientWidth >= (dropped > 0 ? 600 : 340) && getComputedStyle(near.el).position !== 'absolute' ? promptEl : null;
          const from = s.ctx;
          near.show({ label: t('model.edit.tool.' + s.tool), mark: 'tool', first: [from !== null ? out(t('common.cancel'), t('model.near.cancel.tip'), () => back(from, true)) : out(t('model.near.leave'), t('model.near.leave.tip'), () => use(''), ['measure', 'walldims'].includes(s.tool) ? {} : { 'data-model-tool': s.tool })],
            note, tools: [snapRow()], last: [from === null ? o.done : null] }, stillView); if (!note) lineApart(); return;
        }
        const g = o.only ? null : o.groupOf; if (!g || !g.order.first.length) { near.show(null, stillView); return; }
        const letAll = () => { const bar = /** @type {any} */ (strip.closest('dm-view-bar')); if (!(bar && bar.run('deselect')) && options.setMarked) options.setMarked([]); };
        near.show({ label: g.label, mark: 'chosen', own: g.mark, first: [out(t('viewbar.deselect'), t('viewbar.deselect'), letAll)], tools: g.order.first.map(g.button).concat(g.after || []), rest: () => g.order.rest.map(g.item) }, stillView);
      }
      function render() {
        void recallTypes();
        const list = storeys();
        if (!s.storey && list.length) s.storey = keyOf(startStorey(list));
        for (const kind of Object.keys(s.types)) {
          const list = typesOf(kind);
          const chosen = list.find((x) => x.ref === s.types[kind]);
          if (chosen) { if (chosen.name) named[kind] = chosen.name; continue; }
          // Its step was taken back, or approved: then the model's type of the same name takes its place once the model is read.
          if (s.types[kind]) { if (named[kind]) lost[kind] = named[kind]; s.types[kind] = ''; }
          const same = lost[kind] ? list.find((x) => x.model && x.name === lost[kind]) : null;
          if (same) { s.types[kind] = same.ref; delete lost[kind]; }
        }
        const typed = typable() ? s.types[s.tool] : '';
        // A door or window type nothing in the model has gives no size: the core takes the one written here (P-1375).
        const bareType = typed ? typesOf(s.tool).find((x) => x.ref === typed && x.bare) : null; const bare = !!bareType;
        // The size its shape is drawn with, once for each choice of it, to be changed where another is wanted (P-1414).
        if (!bareType) drawnFor[s.tool] = ''; else if (bareType.drawn && drawnFor[s.tool] !== typed) { drawnFor[s.tool] = typed; Object.assign(s.openings[s.tool], { width: bareType.drawn.width, height: bareType.drawn.height }); }
        const toolButton = (name) => basic.button({ label: t('model.edit.tool.' + name), icon: ICONS[name], 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(s.tool === name), title: t('model.edit.tool.' + name + '.tip'), 'data-model-tool': name, 'data-bar-overflow': '', 'data-bar-part': ['measure', 'walldims'].includes(name) ? 'measure' : null, onClick: () => inHand(name) });
        const toggle = (key, label, icon, tip, attr, onClick) => basic.button({ label: t(label), icon, size: 'sm', variant: 'ghost', pressed: String(!!s[key]), title: t(tip), [attr]: '', onClick: onClick || (() => { s[key] = !s[key]; render(); if (options.onTool) options.onTool(s.tool); }) });
        // The tools in the view bar (F585 d, the third round): Bygg and Ändra as menus in named sections, Mät, the tool chosen,
        // Fästning, Klar while a chain or a choice waits, Ångra and Gör om, and the storey; all as symbols with their names in the tips.
        const groupButton = (group, sections) => {
          const names = sections.flatMap(([, list]) => list);
          const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.edit.group.' + group), short: t('model.edit.group.' + group), 'data-word-first': '', 'names-only': sections.length > 1 ? '' : null, tabbed: group === 'build' ? '' : null, find: names.length > 12 ? t('model.edit.group.find') : null, icon: GROUP_ICONS[group], 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(names.includes(s.tool)), title: t('model.edit.group.' + group + '.tip'), 'data-model-tools-group': group }));
          const under = (/** @type {string} */ key) => (/** @type {any} */ x) => (group === 'build' ? Object.assign(x, { tab: toolOrder.tabOf(key) }) : x);
          btn.items = () => sections.flatMap(([key, list]) => [{ id: 'section:' + key, separator: true, label: t(`model.edit.section.${group}.${key}`) }].concat(list.map((n) => (n === 'delete' ? Object.assign(listItem(n), { apart: true }) : listItem(n))), group === 'build' && key === 'slabs' ? newStorey('storey').map((x) => Object.assign(x, { hint: x.tip })) : []).map(under(key)));
          if (group === 'build') btn.tabs = () => ({ open: toolOrder.opensOn(options.classes ? options.classes() : []), list: ['building', 'land'].filter((x) => sections.some(([key]) => toolOrder.tabOf(key) === x)).map((id) => ({ id, label: t('model.edit.tab.' + id) })) });
          return btn;
        };
        const waiting = s.ctx !== null || s.chain.length || s.picked !== null || s.measure.length || s.outline.length || ((s.tool === 'beam' || s.tool === 'stair' || s.tool === 'grid' || extra.is(s.tool)) && s.base) || (s.tool === 'grid' && s.gridDraw.way === 'axes' && s.gridDraw.axes.length) || s.aim;
        // The element chosen alone puts its own tools first (F604 a, Revit's "Ändra | Väggar"): no global object and edit modes as
        // Bonsai's, the strip follows what is chosen, and Bygg and Ändra keep the rest. Redigera form shows only its own buttons.
        const sh = s.tool === 'shape' ? s.shape : null;
        const one = !sh && (!s.tool || s.ctx !== null) ? chosenOne() : null;
        const many = !sh && !one && (!s.tool || Array.isArray(s.ctx)) ? chosenMany() : null;
        // Redigera form in 3D (P-72): the way out stands where the way in was, as in plan.
        const in3d = !!one && !s.tool && !!one.formOn && !isRoof(String(one.type || ''));
        const leave = () => { if (s.shape) back(s.shape.id, true); };
        // Where a finger points or the window is narrow, what is chosen or in hand has a row of its own at the view's foot, and Ångra never folds (F878 a).
        const apart = mounted && near.on(); const holding = !!s.tool && !sh;
        const groupOf = many ? { order: toolOrder.forMany(many.types), label: t('model.edit.own.many', { n: many.ids.length }), mark: 'many', button: (n) => manyButton(n, many), item: (n) => manyItem(n, many) }
          : one ? { order: orderOf(one), label: t('model.edit.own', { name: String(one.type || '') }), mark: String(one.type || ''), button: (n) => ownButton(n, one), item: (n) => ownItem(n, one), after: [
            ...(one && !s.tool && options.planOf && !(options.byItself && options.byItself()) ? wallGap.fields({ one, plan: wallMover.standing(options.planOf(one.storey || (storey() ? keyOf(storey()) : ''))), ops: [], view: options.handle(), num: measureText.metres, redraw: drawSketch,
              world: (q) => fromStorey(frameFor(one.storey), q, 0.01), move: (args) => { const ok = wallMover.move(args.ids, [args.dx, args.dy]); render(); return ok; } }) : []), one && !s.tool && ((isHost(one.type) && one.axis) || runLine.isFlow(one.type)) ? wallMover.button() : null, /^IfcAnnotation$/i.test(String(one.type || '')) ? dimensionName(one) : null] } : null;
        const ownGroup = sh ? toolOrder.inside({ name: 'shape', icon: ICONS.shape, tip: t('model.edit.shape.leave.tip'), done: t('model.edit.shape.done.tip'), leave, doneAttrs: { 'data-model-shape-done': '' }, buttons: [
          basic.button({ label: t('model.edit.shape.remove'), icon: 'minus', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.shape.remove.tip'), disabled: sh.sel >= 0 && sh.ring.length > 3 ? null : '', 'data-model-shape-remove': '', onClick: removeCorner }),
          snapRow()] })
          : in3d ? toolOrder.inside({ name: 'shape', icon: ICONS.shape, tip: t('model.shape.leave.tip'), done: t('model.shape.leave.tip'), leave: () => (options.actions || {}).form(), buttons: [snapRow()] })
          : groupOf && !apart ? toolOrder.group(groupOf) : null;
        const only = options.only ? options.only() : null;
        const done = waiting ? basic.button({ label: t('model.edit.finish'), icon: 'check', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.finish.tip'), 'data-model-tools-finish': '', 'data-bar-overflow': '', onClick: () => { if (s.ctx !== null) back(s.ctx, true); else if (onPath() && onPath().proposed()) { beamLine(); drawSketch(); render(); } else if (outlineHeld()) closeOutline(); else finish(); } }) : null;
        if (apart) showNear({ only, sh, in3d, inHand: holding, ownGroup, groupOf, done }); else { lineApart(); near.show(null, stillView); }
        replace(strip, only || apart ? null : ownGroup, !apart && (sh || in3d) ? null :
          h('div', { class: 'dm-model-tools-group', role: 'group', 'aria-label': t('model.edit.tools') },
            ...(only ? only.map(toolButton) : MENUS.flatMap(([group, sections]) => (sections.length > 1 ? [groupButton(group, sections)] : sections[0][1].map(toolButton)))),
            apart ? null : s.tool && !['measure', 'walldims'].includes(s.tool) && s.ctx === null ? basic.button({ label: t('model.edit.tool.' + s.tool), icon: ICONS[s.tool], 'icon-only': true, size: 'sm', pressed: 'true', title: t('model.edit.tool.chosen.tip', { tool: t('model.edit.tool.' + s.tool) }), 'data-model-tool': s.tool, 'data-bar-overflow': '', onClick: () => use(s.tool) }) : null,
            apart && (holding || sh || in3d) ? null : snapRow(),
            apart ? null : done),
          sh && !apart ? null : h('div', { class: 'dm-model-tools-group', role: 'group', 'aria-label': t('model.edit.history') },
            basic.button({ label: t('model.edit.undo'), icon: 'undo-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.undo.tip'), 'data-model-tools-undo': '', 'data-bar-overflow': apart ? null : '', onClick: () => { if (s.tool === 'shape') shapeBack(); else if (!dropLastPoint()) undo(); } }),
            basic.button({ label: t('model.edit.redo'), icon: 'redo-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.redo.tip'), disabled: redone.length || (options.past && options.past('redo', true)) ? null : '', 'data-model-tools-redo': '', 'data-bar-overflow': '', onClick: redo }),
            storeyMenu(), statusMenu()));
        // The bar measures at once: another choice may be as wide as the one before, and its Fler alternativ holds these tools now.
        const barOf = /** @type {any} */ (strip.closest('dm-view-bar')); if (barOf && barOf.fitSides) barOf.fitSides();
        // The tool's own options in the inspector (F585 d): what it makes and how, the choices used most first and the rest under
        // Fler alternativ (a wall's base, the grid, exact input, its properties and class).
        const wall = s.tool === 'wall';
        const primary = s.tool ? [
          wall ? likeButton() : null,
          typable() && typesOf(s.tool).length && !(wall && s.like) ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(typesOf(s.tool).map((x) => ({ value: x.ref, label: typeLabel(x) }))), typed, (v) => { s.types[s.tool] = v; delete lost[s.tool]; render(); void keepTypes(); }, { inline: '', 'data-model-tools-type': '' }) : null,
          wall && !typed && !s.like ? num(t('model.edit.thickness'), s.thickness, { 'data-model-tools-thickness': '' }, (v) => { s.thickness = v; }) : null,
          s.tool === 'slab' && !typed ? num(t('model.edit.thickness'), s.slabThickness, { 'data-model-tools-slab-thickness': '' }, (v) => { s.slabThickness = v; }) : null,
          wall ? num(t('model.edit.height'), s.height, { 'data-model-tools-height': '' }, (v) => { s.height = v; }) : null,
          wall ? basic.select(t('model.edit.line'), LINES.map((v) => ({ value: v, label: t('model.edit.line.' + v) })), s.line, (v) => { finish(); s.line = v; render(); }, { inline: '', title: t('model.edit.line.tip'), 'data-model-tools-line': '' }) : null,
          wall ? basic.select(t('model.edit.wall.bend'), (s.line === 'centre' ? ['straight', 'arc', 'rectangle'] : ['straight', 'rectangle']).map((v) => ({ value: v, label: t('model.edit.wall.bend.' + v) })), s.line !== 'centre' && s.bend === 'arc' ? 'straight' : s.bend, (v) => { finish(); s.bend = v; render(); }, { inline: '', title: t('model.edit.wall.bend.tip'), 'data-model-tools-bend': '' }) : null,
          wall && s.bend !== 'arc' ? basic.select(t('model.edit.wall.corner'), CORNERS.map((v) => ({ value: v, label: t('model.edit.wall.corner.' + v) })), s.corner, (v) => { s.corner = v; render(); }, { inline: '', title: t('model.edit.wall.corner.tip'), 'data-model-tools-corner': '' }) : null,
          bows() ? basic.select(t('model.edit.side'), ['straight', 'arc'].map((v) => ({ value: v, label: t('model.edit.side.' + v) })), s.sides, (v) => { s.sides = v; s.base = null; drawSketch(); render(); }, { inline: '', title: t('model.edit.side.tip'), 'data-model-tools-sides': '' }) : null,
          ...(s.tool === 'slab' ? slopeFields().concat(extra.edges.slabFields((ring) => { s.outline = []; outlined(ring); drawSketch(); })) : []),
          s.tool === 'roof' ? gables.field() : null,
          ...(s.tool === 'roof' ? roofFields(!!typed).concat(extra.edges.roofFields((ring, eaves) => {
            s.aim = null; s.base = null; s.outline = []; const own = String(s.roof.base).trim() !== ''; const laid = outlined(ring, own ? null : eaves); drawSketch();
            if (laid && !own && eaves !== null) D.require('ui/overlays').toast.show(t('edgeround.roof.eaves', { m: i18n.formatNumber(eaves, { maximumFractionDigits: 3 }) }), { kind: 'info' });
          })) : []),
          ...(extra.is(s.tool) ? extra.fields() : []),
          ...(forms.is(s.tool) ? forms.fields(options.handle()) : []),
          ...(helpLines.is(s.tool) ? helpLines.fields() : []),
          ...(s.tool === 'stair' ? stairFields() : []),
          ...(s.tool === 'railing' ? railingFields() : []),
          s.tool === 'recess' ? basic.select(t('model.edit.recess.shape'), ['', 'round'].map((v) => ({ value: v, label: t('model.edit.recess.shape.' + (v || 'square')) })), s.recess.round, (v) => { s.recess.round = v; render(); }, { inline: '', title: t('model.edit.recess.shape.tip'), 'data-model-tools-recess-shape': '' }) : null,
          s.tool === 'recess' && s.recess.round ? num(t('model.edit.recess.diameter'), s.recess.diameter, { 'data-model-tools-recess-diameter': '', title: t('model.edit.recess.diameter.tip') }, (v) => { s.recess.diameter = v; }) : null,
          ...(s.tool === 'door' || s.tool === 'window' || s.tool === 'recess' ? ((typed && !bare) || (s.tool === 'recess' && s.recess.round) ? ['sill'] : ['width', 'height', 'sill']).map((key) => num(t('model.edit.opening.' + key), s.openings[s.tool][key], { 'data-model-tools-opening': key }, (v) => { s.openings[s.tool][key] = v; }, key === 'sill')) : []),
          s.tool === 'door' && !typed && !/^IFC2X3/i.test(String(options.schema ? options.schema() || '' : '')) ? basic.select(t('model.edit.opening.operation'), [''].concat(writeTools.DOOR_OPERATIONS.filter((/** @type {string} */ v) => v !== 'NOTDEFINED')).map((v) => ({ value: v, label: t(v ? 'model.typemaker.operation.' + v : 'model.edit.opening.operation.none') })), s.openings.door.operation, (v) => { s.openings.door.operation = v; }, { inline: '', title: t('model.edit.opening.operation.tip'), 'data-model-tools-operation': '' }) : null,
          bare ? h('p', { class: 'dm-help dm-small', 'data-model-tools-bare': '', text: t(bareType && bareType.drawn ? 'model.edit.opening.drawn' : 'model.edit.opening.bare') }) : null,
          s.tool === 'recess' ? num(t('model.edit.recess.depth'), s.recess.depth, { 'data-model-tools-recess-depth': '', title: t('model.edit.recess.depth.tip') }, (v) => { s.recess.depth = v; render(); }, true) : null,
          s.tool === 'recess' && s.recess.depth > 0 ? basic.select(t('model.edit.recess.side'), ['left', 'right'].map((v) => ({ value: v, label: t('model.edit.recess.side.' + v) })), s.recess.side, (v) => { s.recess.side = v; }, { inline: '', title: t('model.edit.recess.side.tip'), 'data-model-tools-recess-side': '' }) : null,
          s.tool === 'recess' ? recessAtField() : null,
          s.tool === 'recess' ? textField(t('model.edit.recess.name'), recessAt, 'name', { title: t('model.edit.recess.name.tip'), 'data-model-tools-recess-name': '' }) : null,
          ...(s.tool === 'array' ? rowFields() : []),
          s.tool === 'ends' || (s.tool === 'move' && !(s.dimension && s.ctx === s.dimension.id)) || (s.tool === 'rotate' && s.picked !== null && wallMover.flowing(s.group.length ? s.group : [s.picked])) ? wallMover.field() : null,
          homeField(),
          ...(s.tool === 'measure' ? measureFields() : []),
          ...(s.tool === 'assembly' ? assemblyFields() : []),
          ...(s.tool === 'covering' ? coveringFields() : []),
          ...(s.tool === 'slabhole' ? flights.holeFields() : []),
          s.tool === 'slabhole' && flights.roundHole() ? num(t('model.edit.recess.diameter'), s.slabhole.diameter, { 'data-model-tools-slabhole-diameter': '', title: t('model.edit.slabhole.diameter.tip') }, (v) => { s.slabhole.diameter = v; }) : null,
          s.tool === 'slabhole' && !flights.overStair() ? num(t('model.edit.slabhole.depth'), s.slabhole.depth, { 'data-model-tools-slabhole-depth': '', title: t('model.edit.slabhole.depth.tip') }, (v) => { s.slabhole.depth = v; render(); }, true) : null,
          s.tool === 'slabhole' && !flights.overStair() && !(s.slabhole.depth > 0) && storeys().length > 1 ? basic.select(t('model.edit.slabhole.through'), ['', 'up', 'down', 'all'].map((v) => ({ value: v, label: t('model.edit.slabhole.through.' + (v || 'one')) })), s.slabhole.reach, (v) => { s.slabhole.reach = v; render(); }, { inline: '', title: t('model.edit.slabhole.through.tip'), 'data-model-tools-slabhole-through': '' }) : null,
          s.tool === 'slabhole' && !flights.overStair() && s.slabhole.depth > 0 ? basic.select(t('model.edit.covering.face'), ['top', 'bottom'].map((v) => ({ value: v, label: t('model.edit.covering.face.' + v) })), s.slabhole.side, (v) => { s.slabhole.side = v; }, { inline: '', title: t('model.edit.slabhole.side.tip'), 'data-model-tools-slabhole-side': '' }) : null,
          ...(s.tool === 'copy' ? [angleField(), copyStoreysField()] : []),
          ...(s.tool === 'split' && s.picked !== null && !s.axis ? splitFields() : []),
          ...(s.tool === 'totype' ? typeFields() : []),
          ...(s.tool === 'space' ? spaceFields() : []),
          ...(s.tool === 'shape' && s.shape ? offsetFields() : []),
          ...(s.tool === 'beam' ? beamFields() : []),
          ...(s.tool === 'column' ? columnFields() : []),
          ...(s.tool === 'grid' ? gridFields() : []),
          ...(SITE.includes(s.tool) ? siteFields() : []),
          s.tool === 'align' ? basic.select(t('model.edit.align.side'), ['left', 'centre', 'right'].map((v) => ({ value: v, label: t('model.edit.align.side.' + v) })), s.side, (v) => { s.side = v; }, { inline: '', 'data-model-tools-side': '' }) : null,
          s.tool === 'footing' && footingTypes().length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(footingTypes().map((x) => ({ value: x.ref, label: typeLabel(x) }))), s.types.footing, (v) => { s.types.footing = v; delete lost.footing; render(); }, { inline: '', 'data-model-tools-type': '' }) : null,
          ...(s.tool === 'footing' && !s.types.footing ? ['width', 'depth'].map((key) => num(t('model.edit.footing.' + key), s.footing[key], Object.assign({ 'data-model-tools-footing': key }, key === 'depth' ? { title: t('model.edit.footing.depth.tip') } : {}), (v) => { s.footing[key] = v; })) : []),
          s.tool === 'footing' ? measureInput.field(t('model.edit.footing.below'), s.footing.below, { 'data-model-tools-footing': 'below', placeholder: t('model.edit.footing.below.auto'), title: t('model.edit.footing.below.tip') }, (v) => { s.footing.below = v; }, { zero: true, empty: true }) : null,
        ].filter(Boolean) : [];
        const exact = s.exact && POINTED.includes(s.tool) && (!(TRANSFORMS.includes(s.tool) || s.tool === 'ends' || s.tool === 'split') || s.picked !== null);
        const more = s.tool ? [
          ...(s.tool === 'measure' ? measureRest : []),
          wall ? num(t('model.edit.base'), s.bottom, { 'data-model-tools-base': '', title: t('model.edit.base.tip') }, (v) => { s.bottom = v; }, 'signed') : null,
          wall && s.line === 'centre' && s.bend !== 'arc' ? num(t('model.edit.wall.lean'), s.lean, { step: '1', 'data-model-tools-lean': '', title: t('model.edit.wall.lean.tip') }, (v) => { s.lean = v; }, 'signed') : null,
          ...(wall ? extra.edges.wallFields(wallWidth, wallArgs) : []),
          ...extra.more(),
          ...(forms.is(s.tool) ? forms.more() : []),
          list.length ? basic.select(t('model.edit.grid'), GRIDS.map((g) => ({ value: String(g), label: i18n.formatNumber(g) + ' m' })), String(s.grid), (v) => { s.grid = Number(v) || 0.1; }, { inline: '', 'data-model-tools-grid': '' }) : null,
          POINTED.includes(s.tool) ? toggle('exact', 'model.edit.exact', 'ruler', 'model.edit.exact.tip', 'data-model-tools-exact-toggle', () => { s.exact = !s.exact; if (s.exact) s.moreOpen = true; render(); }) : null,
          exact ? exactRow() : null,
          s.tool === 'wall' || s.tool === 'slab' ? toggle('propsOpen', 'model.edit.props', 'list', 'model.edit.props.tip', 'data-model-tools-props-toggle') : null,
          (s.tool === 'wall' || s.tool === 'slab') && s.propsOpen ? propsRow() : null,
          CLASSES[s.tool] ? toggle('clsOpen', 'model.edit.class', 'tag', 'model.edit.class.tip', 'data-model-tools-class-toggle') : null,
          CLASSES[s.tool] && s.clsOpen ? h('div', { class: 'dm-model-tool-fields' }, clsField('system'), clsField('code'), clsField('name')) : null,
          ...gridReach(),
          ...gridAlso(),
        ].filter(Boolean) : [];
        optionsEl.hidden = !s.tool;
        // Fler alternativ opened a moment ago stays open, also before its own word of it has come (G320).
        const wasMore = /** @type {HTMLDetailsElement|null} */ (optionsEl.querySelector('details[data-model-tools-more]')); if (wasMore && wasMore.open) s.moreOpen = true;
        let moreEl = null;
        if (more.length) {
          moreEl = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-model-tools-more': '', open: s.moreOpen ? true : null }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-model-tool-fields' }, ...more)));
          moreEl.addEventListener('toggle', () => { s.moreOpen = moreEl.open; });
        }
        replace(optionsEl, s.tool ? h('div', { class: 'dm-model-tool-fields', 'data-model-tools-fields': s.tool }, ...primary) : null, moreEl);
        explain(optionsEl);
        // The line at the bottom of the view (F585 d): the tool, what to do now, the keys that count, the lock and the length.
        showCard();
        // The tool's head: what it makes on which storey ("Ny vägg · Plan 1"), and the IFC class it creates. Mounted in a view, the
        // head is the heading of the inspector's section (B-154, `title`); else a heading of its own.
        const head = title();
        const heading = head && s.tool && !mounted ? h('h4', { class: 'dm-model-tool-heading', 'data-model-tools-heading': s.tool, title: head.tip, text: head.text }) : null;
        if (mounted && options.onTitle) options.onTitle(head);
        const creates = CLASSES[s.tool] ? h('p', { class: 'dm-help dm-xs', 'data-model-tools-creates': classNow(), text: createsText() }) : null;
        // The model's types, the types made and the templates, wherever the view puts them (the inspector's Klass och egenskaper).
        // Where the model is only looked at (Bearbeta beside Rita) the templates alone: they are about properties, not form.
        const looks = !!options.looks && options.looks();
        replace(libraryEl,
          h('div', { class: 'dm-row-wrap' },
            options.types && !looks ? toggle('makerOpen', 'model.typemaker.open', 'layers', 'model.typemaker.open.tip', 'data-model-tools-maker-toggle', () => openPanel('makerOpen')) : null,
            options.datasetId && !looks ? toggle('typesOpen', 'model.types.open', 'package', 'model.types.open.tip', 'data-model-tools-types-toggle', () => openPanel('typesOpen')) : null,
            options.datasetId && !looks ? toggle('tablesOpen', 'classtable.open', 'table', 'classtable.open.tip', 'data-model-tools-classtables-toggle', () => openPanel('tablesOpen')) : null,
            toggle('templatesOpen', 'model.psettemplate.open', 'list-checks', 'model.psettemplate.open.tip', 'data-model-tools-templates-toggle', () => { panelTo('templatesOpen'); if (s.templatesOpen && templates) void templates.load(); render(); if (options.onTool) options.onTool(s.tool); showPanel(); })),
          s.makerOpen && !looks ? makerPanel() : null,
          s.typesOpen && !looks ? typesPanel() : null,
          s.tablesOpen && !looks ? classTablesPanel() : null,
          s.templatesOpen ? templatesPanel() : null);
        const storeyForm = s.storeyOpen ? storeyRow() : null;
        // Mounted, the strip is the view bar's and the line the view's; else all in one (a test, a page without the view's pane).
        if (mounted) replace(el, heading, creates, optionsEl, storeyForm);
        else replace(el, strip, heading, creates, optionsEl, promptEl, storeyForm, libraryEl);
        showMeasure();
        gapsInView.sync();
        // The view bar's Avmarkera answers for what the tool has taken too.
        if (taken() !== toldTaken) { toldTaken = taken(); if (options.onTaken) options.onTaken(); }
      }
      /**
       * The tool's head, for the inspector's section: what it makes on which storey and its tip (Ny våning while its form is
       * open); null with neither.
       * @returns {{text: string, tip: string, tool: string}|null}
       */
      function title() {
        if (!s.tool) return s.storeyOpen ? { tool: 'storey', tip: t('model.edit.storey.new.tip'), text: t('model.edit.storey.new') } : null;
        const st = storey();
        return { tool: s.tool, tip: t('model.edit.tool.' + s.tool + '.tip'), text: [extra.named() || t(CLASSES[s.tool] ? 'model.edit.new.' + s.tool : 'model.edit.tool.' + s.tool), facility() ? placeName(facility()) : st && s.tool !== 'measure' && !SITE.includes(s.tool) ? keyOf(st) : ''].filter(Boolean).join(' · ') };
      }
      /** Models on the storey given (the one the plan view shows); the chain drawn on another storey ends. @param {string} name */
      function setStorey(name) {
        if (facilities().some((x) => x.guid === name)) { if (s.facility !== name) { finish(); s.facility = name; } keepToStorey(); render(); return; }
        if (name) s.facility = '';
        if (!name || name === s.storey || (storey() && keyOf(storey()) === name && s.storey)) return; finish(); s.storey = name; helpLines.show(); keepToStorey(); render();
      }
      /** The storey's plan was read anew (another version, a preview): its segments are read again for snapping in 3D. */
      function replanned() { planSegments = null; }
      /**
       * Before the other of two views beside each other is worked in (P-814): a line begun goes on there, its points being the
       * storey's own; what holds on to the view it was taken in is let go.
       */
      function leaveView() { if (s.shape || s.gridEdit || ['shape', 'measure'].includes(s.tool) || PLAN_ONLY.includes(s.tool)) finish(); }
      /**
       * Puts the line that says what to do next at the bottom of the view's pane (F585 d); the view bar takes the strip and the
       * inspector `el` and `library`. @param {HTMLElement} pane
       */
      function mount(pane) {
        if (!pane) return;
        mounted = true;
        // Just above the view's bar while it lies in the pane; at the pane's foot when the bar went to the shell's tool row.
        for (const x of [promptEl, near.el]) pane.insertBefore(x, pane.querySelector(':scope > dm-view-bar'));
        render();
      }
      /**
       * F3 and F8 also from a field of the tool's form or a button (G376), as the tool's line says; the view's own keys come with the
       * view, which has taken them already. A dialog keeps its keys.
       */
      function anyField(/** @type {KeyboardEvent} */ ev) {
        if ((ev.key !== 'F3' && ev.key !== 'F8') || !s.tool || ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || !(el.isConnected || strip.isConnected)) return;
        const from = /** @type {any} */ (ev.target); if (from && from.closest && from.closest('dialog, [role="dialog"]')) return;
        ev.preventDefault();
        // What is written in the field is kept: it is taken in before the form is drawn anew, and the cursor stays.
        const field = from && from.closest ? from.closest('dm-input') : null; const at = field && field.closest('[data-model-tools]') ? [...el.querySelectorAll('dm-input')].indexOf(field) : -1;
        if (field) field.dispatchEvent(new Event('change', { bubbles: true }));
        if (ev.key === 'F3') toggleSnapping(); else toggleOrtho();
        const next = at < 0 ? null : /** @type {any} */ (el.querySelectorAll('dm-input')[at]); if (next && next !== document.activeElement && !next.contains(document.activeElement)) (next.control || next).focus();
      }
      document.addEventListener('keydown', anyField);
      /**
       * The tools are let go. With `stay` their strip stands in the row, doing nothing, until the next model's row takes its place all
       * at once: taken out here, the row stood without Bygg and Ändra while the next model was read, and the focus with it (P-1924).
       * @param {boolean} [stay]
       */
      function destroy(stay = false) {
        const off = (/** @type {any} */ e) => { if (e.type === 'keydown' && !['Enter', ' ', 'ArrowDown'].includes(e.key)) return; e.stopImmediatePropagation(); e.preventDefault(); };
        if (stay) for (const type of ['click', 'keydown']) strip.addEventListener(type, off, true);
        const view = options.handle(); if (view && view.setTool) view.setTool(null); gapsInView.destroy(); unModel(); document.removeEventListener('keydown', anyField); mark.remove(); if (markSize) markSize.disconnect(); near.destroy(); if (mounted) { promptEl.remove(); if (!stay) strip.remove(); }
      }
      /** Where a storey named as the steps name it, also building/storey when its name is the only one (G277), lies (none, or none so named: the first), and whether a step is half made. */
      const frameFor = (name) => { const list = storeys(); const one = (options.sitesRead ? options.sitesRead() : []).find((x) => x.guid === name) || facilities().find((x) => x.guid === name) || list.find((x) => keyOf(x) === name) || list.find((x) => x.name === name || (x.building && `${x.building}/${x.name}` === name)); return frameOf(one || list[0] || facilities()[0] || null); };
      const midway = () => !!(gapsInView.typing() || s.chain.length || s.picked !== null || s.outline.length || s.measure.length || s.base || s.aim || s.shape);
      /** The tools' own choices and fields, which stay as they were filled in through a change of mode (P-1062). */
      const FIELDS = ['grid', 'slabThickness', 'bottom', 'types', 'space', 'beam', 'column', 'covering', 'slabhole', 'copyAngle', 'typeName', 'openings', 'recess', 'array', 'offset', 'assembly', 'cls', 'clsOpen', 'moreOpen', 'storeyOpen', 'newStorey', 'props', 'propsOpen', 'measureIn', 'exact', 'exactValues', 'thickness', 'height', 'side', 'footing', 'line', 'terrain', 'cut', 'building', 'copyStoreys', 'copy', 'existing', 'plot', 'stair', 'railing', 'roof', 'slope', 'lean', 'bend', 'corner', 'beamWay', 'gridDraw', 'storey', 'facility'];
      /** What a step half made has of its own: points in the storey's plane, which hold in the same storey drawn anew. */
      const POINTS = ['chain', 'outline', 'base', 'aim', 'measure', 'measure3', 'made', 'drawn'];
      const copyOf = (keys) => JSON.parse(JSON.stringify(Object.fromEntries(keys.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]))));
      /**
       * What the tools hold as the view is left for another mode: the fields, the points of a step half made when they stand on their
       * own, and in `lost` the tool's name when something of it cannot come along (an element taken with an end or a point of it, a
       * form changed, digits typed, the measurements kept).
       * @returns {{tool: string, fields: any, points: any, lost: string}}
       */
      function half() {
        const own = s.picked === null && !s.axis && !s.ref && !s.shape && !s.gridEdit && s.ctx === null;
        const begun = !!(s.chain.length || s.outline.length || s.base || s.aim || s.measure.length || s.measure3.length);
        const held = (!own && (begun || s.ref || s.gridEdit || (s.shape && s.shape.past.length))) || s.typed || s.kept.length || gapsInView.typing() || (onPath() && onPath().points().length);
        const fields = copyOf(FIELDS); if (fields.terrain) fields.terrain.busy = false;
        return { tool: s.tool, fields, points: own && begun ? copyOf(POINTS) : null, lost: held && s.tool ? t('model.edit.tool.' + s.tool) : '' };
      }
      /** The fields as they were left, before the tool is chosen. Filled into the objects there are: a tool of its own file holds on to its part of them. @param {any} fields */
      function refill(fields) {
        const plain = (/** @type {any} */ x) => !!x && typeof x === 'object' && !Array.isArray(x);
        for (const [k, v] of Object.entries(JSON.parse(JSON.stringify(fields)))) { if (plain(v) && plain(s[k])) Object.assign(s[k], v); else s[k] = v; }
        render();
      }
      /** The points of the step half made, once the view they lie in is drawn. @param {any} points */
      function takeUp(points) { Object.assign(s, JSON.parse(JSON.stringify(points))); drawSketch(); render(); }
      render();
      /**
       * Steps of the change set given other values there (P-999): what the tools hold of them follows, so that Ångra steg and Gör om
       * know them; the points drawn for them and a chain begun from them are let go. @param {any[]} was @param {any[]} now
       */
      function swapped(was, now) {
        const words = D.require('ai/write-tools').describe; let end = s.made.length;
        for (let i = was.length - 1; i >= 0; i--) {
          const said = words(was[i]); let k = end - 1; while (k >= 0 && s.made[k].description !== said) k--;
          if (k < 0 || !now[i]) continue;
          const mine = s.made[k]; end = k; s.drawn = s.drawn.filter((p) => ties.get(p) !== mine);
          const args = Object.assign({}, now[i]); for (const key of ['tool', 'ref', 'refs', 'app']) delete args[key];
          Object.assign(mine, { description: words(now[i]), args }, mine.start ? { start: now[i].start, end: now[i].end } : {});
        }
        s.chain = []; redone.length = 0; seen.clear(); drawSketch(); render();
      }
      /**
       * Steps taken out of the change set from its list: Ångra steg and Gör om forget them, and know the rest by their new refs.
       * @param {any[]} was @param {any[]} now @param {number[]} gone the places in `was` of those taken out @param {(ref: string) => string} moved
       * @returns {() => void} takes it back, when the steps come back
       */
      function stepsGone(was, now, gone, moved) {
        // The points of the steps are tied to them while they still stand.
        drawnNow();
        const { describe: words, throughRefs } = D.require('ai/write-tools'); const had = s.made.slice(); const before = had.map((m) => Object.assign({}, m));
        let end = s.made.length; let at = now.length; const out = new Set();
        for (let i = was.length - 1; i >= 0; i--) {
          const lost = gone.includes(i); if (!lost) at--;
          const said = words(was[i]); let k = end - 1; while (k >= 0 && s.made[k].description !== said) k--;
          if (k < 0) continue;
          end = k;
          if (lost) { out.add(s.made[k]); continue; }
          Object.assign(s.made[k], { description: words(now[at]), args: throughRefs(s.made[k].args, moved) }, s.made[k].ref ? { ref: moved(s.made[k].ref) } : {});
        }
        s.made = s.made.filter((m) => !out.has(m)); const begin = () => { s.chain = []; redone.length = 0; seen.clear(); s.error = ''; drawnNow(); drawSketch(); render(); };
        begin();
        return () => { had.forEach((m, i) => Object.assign(m, before[i])); s.made = had; begin(); };
      }
      return { take, awaitsPlan, draws: () => BY_MEASURES.includes(s.tool), newStorey() { if (!s.storeyOpen) toggleStoreyForm(); }, rebuild, openType, typeOf, placeType, placingTool, addAll, half, swapped, approved, stepsGone, refill, takeUp, frameFor, levels, lineDraft: (op, plane) => extra.lines.draftOf(op, plane), analysisDraft: (plane, low, high) => extra.paths.analysis.draft(plane, low, high), home: () => homeArg() || '', midway, el, strip, options: optionsEl, prompt: promptEl, near: near.el, library: libraryEl, find, mount, title, state: s, use, taken, release, grab, editGrid, editShape, finish, attach, destroy, tool, render, follow, setStorey, replanned, leaveView, addAll, undo, redo, measureLines, snapping, toggleSnapping, toggleOrtho, toggleKind, menuItem, chosenItems, copyChosen, pasteItem, removeChosen, storeyMenu,
        /** Whether the tools have something for the inspector's top: a tool chosen, or Ny våning's form. */
        active: () => !!s.tool || s.storeyOpen };
    }
    /**
     * Storeys grouped by building, in the order of `buildings` (those of no building named there after, as they came), each group
     * in the order given (by elevation); a list within one building is returned as it is.
     * @param {any[]} list @param {string[]} buildings @returns {any[]}
     */
    function byBuilding(list, buildings) {
      const homes = new Set(list.map((x) => String(x.building || '')));
      if (homes.size < 2) return list;
      const rank = (x) => { const i = (buildings || []).indexOf(String(x.building || '')); return i < 0 ? (buildings || []).length : i; };
      return list.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((p) => p[0]);
    }
    /**
     * The storey a model is begun on, until the person chooses one: the lowest of the first building with parts of it, not one for sea
     * level or another height that holds none (`empty`); in a building with nothing yet the lowest at or above its zero.
     * @param {any[]} list the storeys in their order (byBuilding) @returns {any}
     */
    function startStorey(list) {
      if (!list.length) return null;
      const mine = list.filter((x) => String(x.building || '') === String(list[0].building || ''));
      return mine.find((x) => !x.empty && !x.planned) || mine.find((x) => (Number(x.elevation) || 0) > -1e-6) || list[0];
    }
    /**
     * How the steps name a storey (K5): its name, or building/storey where a storey of another building has the same name, as the
     * core asks then (a storey without a building known keeps its name). @param {any} x @param {any[]} list
     */
    function storeyKey(x, list) {
      if (!x) return '';
      const name = String(x.name || '');
      const twin = x.building && (list || []).some((y) => y && y !== x && String(y.name || '').trim().toLowerCase() === name.trim().toLowerCase() && String(y.building || '') !== String(x.building));
      return twin ? `${x.building}/${name}` : name;
    }
    /**
     * The model's storeys and then the change set's own (create_storeys_and_grid steps), marked planned, so that the tools model on
     * a storey the change set makes before it is approved (K1, F574 a).
     * Each planned storey carries the name of its building (K5): the change set's, one of the model's named, or `first`.
     * @param {any[]} list the model's storeys @param {any[]} ops the change set's steps @param {string} [first] the model's first building's name
     * @returns {any[]}
     */
    function withPlanned(list, ops, first) {
      const out = list.slice();
      const home = (x) => String((x && x.building) || first || '').trim().toLowerCase();
      // In a building of the model: the plane of a storey it has, at the new one's height, since the core lays both in the building's.
      const beside = (into, elevation) => {
        const x = list.find((y) => y && y.frame && Array.isArray(y.frame.origin) && Number.isFinite(y.elevation) && home(y) === String(into).trim().toLowerCase()); if (!x) return null;
        const [e, n, z] = x.frame.origin.map(Number); return { origin: [e, n, Math.round((z + elevation - x.elevation) * 1e6) / 1e6], angle: Number(x.frame.angle) || 0 };
      };
      for (const op of ops || []) {
        if (!op || op.tool !== 'create_storeys_and_grid') continue;
        // A storey of a building the change set makes (K5) lies in that building's plane: at its place, turned with it.
        const b = op.building !== undefined && op.building !== null ? (ops || []).find((x) => x && (x.tool === 'create_building' || x.tool === 'copy_building') && (x.ref === op.building || x.name === op.building)) : null;
        // The building by its name: the change set's own, a building of the model named, or the first (`first`, when known).
        const into = b ? b.name : typeof op.building === 'string' && !/^new-\d+$/.test(op.building) ? op.building : first || '';
        for (const x of op.storeys || []) {
          if (!x || !x.name || out.some((y) => y && y.name === x.name && home(y) === String(into).trim().toLowerCase())) continue;
          const elevation = Number(x.elevation) || 0;
          const frame = b ? { origin: [Number(b.at && b.at[0]) || 0, Number(b.at && b.at[1]) || 0, (Number(b.elevation) || 0) + elevation], angle: (Number(b.rotation) || 0) * Math.PI / 180 } : beside(into, elevation);
          out.push(Object.assign({ name: x.name, elevation, planned: true }, frame ? { frame } : {}, into ? { building: into } : {}));
        }
      }
      return out;
    }

    /** Whether no step makes a building, itself or for its storeys, which the core would call Building (G692, P-2201). @param {any[]} ops */
    const homeless = (ops) => !ops.some((op) => op && (op.tool === 'create_building' || op.tool === 'copy_building' || op.tool === 'create_storeys_and_grid' || (op.tool === 'create_spatial' && op.ifc_class === 'IfcBuilding')));

    return { create, homeless, withPlanned, startStorey, storeyKey, bodySpan, snap, axisOfFace, ownTools, orderOf, isRoof, shapeable, cornered, terrainArgs, terrainArea, LINES, MENUS, GROUPS, ACTIONS, PLAN_ONLY, SITE, FACILITY, planFrom, ICONS, ACTION_ICONS, onPlane, frameOf, toStorey, fromStorey, turnOf, TOOLS, REACH, REACH_PX, RANK, CLASSES, SNAP_KINDS, SNAP_KEY, snapPrefs };
  });
})();
