// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Modelling with the mouse in the 3D view of an IFC model (AD, B-107), or on a storey in plan (viz/ol-storey, phase 2 a): create
 * walls, move, copy, turn and mirror elements (the marked ones, when the one clicked is among them; fas 4), drag a wall's end in plan,
 * split, merge, flip, align and extend walls and put footings under them (K1, PLAN.md item 15 b), give rooms floors and ceilings and walls cladding (K4), cut openings in slabs, bound rooms with separation lines, make rooms into spaces, place beams, studs and columns, make a type of an element and delete one, and on the site (K5) lay the ground from the terrain model, cut it under a building, add and copy buildings, existing buildings with their roofs and the plot's lines, shape the ground round a level, with snapping to the grid, to the points already drawn, to the corners of the
 * element under the pointer in 3D and in plan to the ends, crossings and middles of the axes and outlines, the foot of a
 * perpendicular and a point on a line (phase 2 c), and Shift to keep a line at a multiple of 45°. Every click becomes a step of the same change set the AI fills (ai/write-tools: create_wall,
 * transform_elements, copy_elements, rotate_elements, mirror_elements, edit_element, split_wall, merge_walls, align_walls, extend_walls, create_footings, create_coverings, create_slab_opening, create_separation_line, create_spaces, create_element, define_type_from_element, delete_elements, create_terrain, cut_terrain, create_building, copy_building, create_existing_building, create_property_line), shown, previewed, approved or proposed in the panel Ändra med AI, so a change made by hand
 * and one made by the AI are the same thing in the model, in the recipe and on the server.
 *
 * Coordinates: the 3D view gives a ray in the model's own coordinates (viz/model-draw `rayIfc`); it meets the storey's plane at
 * the storey's height, and the point is turned into the storey's plane (its origin and the angle of its X axis, data/ifc-step's
 * `frame`), where the write tools take x and y.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-tools', ['ui/base', 'ui/basic', 'ui/icons', 'data/terrain-source'], (base, basic, icons, terrainSource) => {
    const { h, t, i18n, replace } = base;
    /** The tools, in the order of their buttons. */
    const TOOLS = ['wall', 'slab', 'roof', 'stair', 'railing', 'door', 'window', 'recess', 'move', 'copy', 'array', 'rotate', 'mirror', 'ends', 'split', 'merge', 'flip', 'align', 'extend', 'footing', 'covering', 'slabhole', 'separator', 'space', 'beam', 'column', 'assembly', 'totype', 'delete', 'terrain', 'cutterrain', 'building', 'copybuilding', 'existing', 'propertyline', 'measure'];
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
    /**
     * The menus over the view in named sections (B-139, the second round, F579 a), as Revit's Architecture tab, That Open's palette
     * (Architecture, Structure, Modify) and Archicad's Toolbox group them: Bygg (walls and openings, slabs and roofs, stairs and
     * railings, the frame, rooms and coverings, the site), Ändra (move and copy, the wall tools, type, class, properties and status,
     * phases, delete) and Mät alone. Each section is [key, names]; a name in ACTIONS opens a panel of the model view, not a tool.
     */
    const MENUS = [
      ['build', [['walls', ['wall', 'door', 'window', 'recess']], ['slabs', ['slab', 'slabhole', 'roof']], ['stairs', ['stair', 'railing']],
        ['frame', ['column', 'beam', 'footing']], ['rooms', ['space', 'separator', 'covering']], ['site', SITE]]],
      ['modify', [['transform', ['move', 'copy', 'rotate', 'mirror', 'array']], ['walls', ['ends', 'split', 'merge', 'flip', 'align', 'extend']],
        ['info', ['totype', 'assembly', 'batch']], ['phases', ['phases']], ['delete', ['delete']]]],
      ['measure', [['measure', ['measure']]]],
    ];
    /**
     * The panels of the model view the menus open beside the tools (options.actions): Ändra de markerade (their class, properties and
     * status, ui/bearbeta/elements-batch) and Faser (ui/bearbeta/phases-panel).
     */
    const ACTIONS = ['batch', 'phases'];
    /** The tools in their menus, without the sections and the panels: the strip's buttons and the command palette (G9). */
    const GROUPS = MENUS.map(([group, sections]) => [group, sections.flatMap(([, names]) => names.filter((n) => !ACTIONS.includes(n)))]);
    /**
     * The tools that need a wall's axis, which only the plan has: in 3D their menu item opens the storey in plan (options.actions.plan),
     * or says that they work in plan, so that no tool looks ready where it is not.
     */
    const PLAN_ONLY = ['door', 'window', 'recess', 'ends', 'split', 'flip'];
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
    /** The icons of the groups' menus. */
    const GROUP_ICONS = { build: 'building-2', modify: 'pencil', measure: 'scan-line' };
    /** The icons of the panels in Ändra's menu. */
    const ACTION_ICONS = { batch: 'list-checks', phases: 'list-ordered' };
    /** Their names and tips, the model view's own buttons' (Ändra de markerade, Faser). */
    const ACTION_TEXTS = { batch: ['model.batch.open', 'model.batch.open.tip'], phases: ['model.phases.button', 'model.phases.button.hint'] };
    /** The tools whose points snap and can be given exactly once an element is picked (or straight away). */
    const POINTED = ['wall', 'slab', 'roof', 'stair', 'railing', 'slabhole', 'separator', 'beam', 'column', 'measure', 'move', 'copy', 'array', 'rotate', 'mirror', 'ends', 'split', 'cutterrain', 'building', 'copybuilding', 'existing', 'propertyline'];
    /** Each tool's icon, from the app's icon bundle. */
    const ICONS = { wall: 'ruler', slab: 'square-dashed', roof: 'chevron-up', stair: 'trending-up', railing: 'spline', door: 'panel-left', window: 'square', recess: 'panel-bottom', move: 'arrow-right-left', copy: 'copy', array: 'repeat', assembly: 'grid-2x2', rotate: 'rotate-cw', mirror: 'align-center-vertical', ends: 'grip-vertical', split: 'scissors', merge: 'combine', flip: 'arrow-up-down', align: 'columns-3', extend: 'arrow-up', footing: 'rows-3', covering: 'layers', slabhole: 'circle-dot', separator: 'minus', space: 'box', beam: 'move-horizontal', column: 'database', totype: 'package', delete: 'trash-2', terrain: 'chart-area', cutterrain: 'scissors', building: 'building-2', copybuilding: 'clipboard-paste', existing: 'history', propertyline: 'route', measure: 'scan-line' };
    /** A door's and a window's size and sill to start from, in metres (the write tools' defaults for a door). */
    const OPENINGS = { door: { width: 0.9, height: 2.1, sill: 0 }, window: { width: 1.2, height: 1.2, sill: 0.9 }, recess: { width: 1, height: 1, sill: 0.5 } };
    /**
     * Whether an element of an IFC class takes Dörr's, Fönster's and Urtag's hole: a wall (IfcWall and its subclasses, as the core's
     * create_opening takes them), never a footing or a slab along its axis. @param {string} type
     */
    const isHost = (type) => /^IfcWall/i.test(String(type || ''));
    /**
     * The values of IFC's IfcElementAssemblyTypeEnum offered for an assembly in a building (Sammansättning, K3); USERDEFINED takes the
     * name typed as its ObjectType.
     */
    const ASSEMBLY_TYPES = ['BEAM_GRID', 'BRACED_FRAME', 'GIRDER', 'REINFORCEMENT_UNIT', 'RIGID_FRAME', 'SLAB_FIELD', 'TRUSS', 'USERDEFINED'];
    /** The tools that create an element, and the IFC class each creates (phase 2 g): Klassifikation goes on that element. */
    const CLASSES = { wall: 'IfcWall', slab: 'IfcSlab', roof: 'IfcRoof', stair: 'IfcStair', railing: 'IfcRailing', door: 'IfcDoor', window: 'IfcWindow', beam: 'IfcBeam', column: 'IfcColumn' };
    /**
     * Trappa's ways (core 1.38.0): straight from the first click to the second (stair.end), or turning a quarter or a half to the left
     * or the right over a landing, rising from the first click toward the second (rotation).
     */
    const STAIR_TURNS = ['straight', 'left', 'right', 'backleft', 'backright'];
    /** Trappa's railing (core 1.38.0): none, or one along the stair on its left, its right or both sides (create_element part_of). */
    const STAIR_RAILS = ['none', 'left', 'right', 'both'];
    /** Räcke's PredefinedType values (IfcRailingTypeEnum): a guard rail, a handrail or a balustrade. */
    const RAILING_KINDS = ['GUARDRAIL', 'HANDRAIL', 'BALUSTRADE'];
    /** Tak's shapes over an outline drawn (core 1.38.0: flat and shed over any outline, gable and hip over a convex one). */
    const ROOF_SHAPES = ['gable', 'hip', 'shed', 'flat'];
    /** Tak's direction (a gable's ridge, a shed's fall) and Bjälklag's slope's: the core's own, pointed out by two clicks, or typed. */
    const ROOF_DIRS = ['auto', 'pick', 'angle'];
    /** Bjälklag's slope (core 1.38.0): level, at an angle in degrees, or rising metres across the outline. */
    const SLOPES = ['none', 'angle', 'rise'];
    /**
     * Balk's classes and the PredefinedType values offered for each (create_element, IFC4's IfcBeamTypeEnum and IfcMemberTypeEnum):
     * a beam, a joist (such as an I-joist) or a lintel; a stud, a rafter or a purlin. None given is NOTDEFINED, or the type's.
     */
    const BEAM_KINDS = { IfcBeam: ['BEAM', 'JOIST', 'LINTEL'], IfcMember: ['STUD', 'RAFTER', 'PURLIN'] };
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
    /** The statuses of renovation in IFC's common sets (Pset_*Common.Status): the catalogue's, through the write tools. */
    const statuses = () => (D.has('ai/write-tools') ? D.require('ai/write-tools').STATUSES : []);
    /** How near (metres) a point must be to snap when the view cannot say how much a pixel is. */
    const REACH = 0.25;
    /** How near (CSS pixels) the pointer must be to snap, as in the CAD programs (B-139): the reach in metres follows the zoom. */
    const REACH_PX = 10;
    /** The kinds of snapping a person can turn on and off (Fästning), in the order of their buttons; `point` (drawn) follows `end`. */
    const SNAP_KINDS = ['end', 'cross', 'mid', 'perp', 'on', 'ext', 'grid'];
    /** Where the choices of Fästning are kept between sessions (a preference of the interface, as the theme). */
    const SNAP_KEY = 'dataspatium.snap';
    /** Fästning as it was left: on or off (F3) and the kinds that count; all on the first time. */
    function snapPrefs() {
      const out = { on: true, kinds: Object.fromEntries(SNAP_KINDS.map((k) => [k, true])) };
      try {
        const v = JSON.parse(globalThis.localStorage ? localStorage.getItem(SNAP_KEY) || 'null' : 'null');
        if (v && typeof v === 'object') { out.on = v.on !== false; for (const k of SNAP_KINDS) if (v.kinds && v.kinds[k] === false) out.kinds[k] = false; }
      } catch (_e) { /* a preference that cannot be read is the default */ }
      return out;
    }
    /** @param {{on: boolean, kinds: Record<string, boolean>}} prefs */
    function keepSnapPrefs(prefs) { try { if (globalThis.localStorage) localStorage.setItem(SNAP_KEY, JSON.stringify(prefs)); } catch (_e) { /* not kept: private mode */ } }
    /** The grid steps to choose from, in metres. */
    const GRIDS = [0.05, 0.1, 0.5, 1];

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
    const RANK = { end: 0, cross: 1, mid: 2, perp: 3, on: 4, ext: 5 };
    /** The targets that win over the 45° Shift keeps: the points themselves, not the points found along a line. */
    const FIRM = new Set(['end', 'cross', 'mid']);
    /**
     * Where a point of a storey's plane snaps: to a point near it (drawn, or a corner of an element), else to a target the plan
     * gives (an end, a crossing, a middle, the foot of a perpendicular, a point on a line, a line's extension at a grid step from its
     * end; with Shift only the first three), else,
     * with `from` and `ortho`, along a multiple of 45° from `from` at a length on the grid, else to the grid. `reach` is how near
     * (metres; REACH when not given). With `off` (Fästning off, F3) only Shift's angle counts, and the point is kept to the
     * millimetre; with the grid turned off (`kinds.grid` false) a point that snaps to nothing is free, to the millimetre.
     * @param {number[]} q @param {{grid: number, points?: number[][], targets?: Array<{at: number[], kind: string}>, from?: number[]|null, ortho?: boolean, reach?: number, off?: boolean, kinds?: Record<string, boolean>}} o
     * @returns {{at: number[], kind: string, from?: string}} `from`: what a target lies on ('outline', 'grid' …), when it says
     */
    function snap(q, o) {
      const reach = o.reach > 0 ? o.reach : REACH;
      const free = () => ({ at: [tidy(round(q[0], 0.001)), tidy(round(q[1], 0.001))], kind: 'free' });
      const wants = (k) => !o.kinds || o.kinds[k] !== false;
      let best = reach * reach; let near = null;
      if (!o.off && wants('end')) for (const p of o.points || []) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d <= best) { best = d; near = p; } }
      if (near) return { at: [tidy(near[0]), tidy(near[1])], kind: 'point' };
      const dist = (p) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      const targets = (o.off ? [] : o.targets || []).filter((x) => x && RANK[x.kind] !== undefined && wants(x.kind) && dist(x.at) <= reach && (!(o.from && o.ortho) || FIRM.has(x.kind)))
        .sort((a, b) => RANK[a.kind] - RANK[b.kind] || dist(a.at) - dist(b.at));
      const onGrid = !o.off && wants('grid');
      if (targets.length) {
        const t0 = targets[0]; let at = t0.at;
        // On an extension the distance from its end keeps to the grid step, as a length typed along the guide would (G3).
        if (t0.kind === 'ext' && t0.base && onGrid && o.grid > 0) {
          const dx = at[0] - t0.base[0]; const dy = at[1] - t0.base[1]; const l = Math.hypot(dx, dy);
          const r = round(l, o.grid);
          if (l > 0 && r > 0) at = [t0.base[0] + dx * r / l, t0.base[1] + dy * r / l];
        }
        return Object.assign({ at: [tidy(at[0]), tidy(at[1])], kind: t0.kind }, t0.from ? { from: t0.from } : {}, t0.base ? { base: t0.base } : {});
      }
      const grid = onGrid ? (o.grid > 0 ? o.grid : 0.1) : 0.001;
      if (o.from && o.ortho) {
        const dx = q[0] - o.from[0]; const dy = q[1] - o.from[1];
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const length = round(Math.hypot(dx, dy), grid);
        return { at: [tidy(o.from[0] + length * Math.cos(angle)), tidy(o.from[1] + length * Math.sin(angle))], kind: 'angle' };
      }
      if (!onGrid) return free();
      return { at: [tidy(round(q[0], grid)), tidy(round(q[1], grid))], kind: 'grid' };
    }

    /** Fastighetsgräns's kinds (create_property_line): the plot's boundary and a setback line (Byggnadslinje). */
    const PLOT_KINDS = ['boundary', 'setback'];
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
     * @param {{handle: () => any, storeys: () => any[], add: (name: string, args: any) => any, onChange?: () => void, onStorey?: (name: string) => void, onTool?: (tool: string) => void, types?: () => Array<{ref: string, kind: string, name: string|null, width?: number|null, predefined?: string|null}>, datasetId?: () => string|null, marked?: () => Array<number|string>, setMarked?: (ids: Array<number|string>) => void, onFetch?: () => void, overlay?: () => HTMLElement|null, planOf?: (storey: string) => any, placement?: () => Promise<any>, extent?: () => ({min: number[], max: number[]}|null), terrains?: () => Array<{id: number|string, name: string|null}>, ops?: () => any[], buildings?: () => string[], footprints?: () => number[][][], datasets?: () => any[], actions?: {plan?: (storey: string) => any, batch?: () => void, phases?: () => void}}} options
     *   handle: the view's handle now (viz/model-draw in 3D, viz/ol-storey in plan), storeys: the model's storeys, add: puts a step in
     *   the change set and answers write-tools' result, onStorey: the storey chosen in the bar, by its key (storeyKey; the plan view follows it), types: the
     *   types the change set defines, as {ref, kind, name, width} (Typ offers those of the tool's kind), overlay: the element over
     *   the view where the snap's mark is drawn, planOf: a storey's plan as data/ifc-step reads it, by its key, for snapping in 3D, setMarked: the
     *   marked narrowed to those on the storey shown, when a tool is chosen or the storey changes; the site's tools (K5): placement:
     *   the model's place on the map (data/plan-check `placementOf`, null when it has none), extent: the buildings' box in the
     *   project's coordinates, terrains: the model's terrains (IfcGeographicElement) by id and name, ops: the change set's steps (its
     *   terrains and buildings), buildings: the names of the model's buildings (IfcBuilding), footprints: the footprints of the
     *   model's existing buildings in the project's plan, which Skär terrängen's Behåll takes beside the change set's own, datasets:
     *   the workspace's datasets' records (Terräng's Källa Datamängd lists those with a surface, points or a terrain,
     *   data/terrain-source); actions: what the menus open in the model view (the second round): `plan` shows a storey in plan by
     *   its key (a tool that needs the plan, chosen in 3D), `batch` Ändra de markerade and `phases` Faser; onTool: a tool chosen
     *   or let go, or Ny våning's form opened or closed (the view moves the options into the inspector and folds its sections)
     */
    function create(options) {
      const s = { tool: '', storey: '', grid: 0.1, snapped: '', outline: /** @type {number[][]} */ ([]), slabThickness: 0.25, bottom: 0, types: { wall: '', slab: '', roof: '', railing: '', door: '', window: '', footing: '', covering: '', beam: '', column: '' }, space: { number: '', name: t('model.edit.space.name.default'), height: '' }, beam: { cls: 'IfcBeam', predefined: '', profile: 'rectangle', x: 0.045, y: 0.22, wall: 0.01, flange: 0.038, section: '', z: 0, name: '' }, column: { cls: 'IfcColumn', profile: 'rectangle', x: 0.3, y: 0.3, radius: 0.15, wall: 0.0065, flange: 0.01, section: '', rotation: 0, height: 3, name: '' }, covering: { kind: 'FLOORING', thickness: 0.02, height: 0, side: '', name: '', face: 'top', base: '', top: '' }, slabhole: { depth: 0, side: 'top' }, copyAngle: 0, typeName: '', openings: JSON.parse(JSON.stringify(OPENINGS)), recess: { depth: 0.1, side: 'left' }, array: { count: 3 }, assembly: { name: '', type: '', object_type: '', type_name: '' }, cls: { system: '', code: '', name: '' }, clsOpen: false, moreOpen: false, typesOpen: false, templatesOpen: false, makerOpen: false, storeyOpen: false, newStorey: { name: '', elevation: 0, building: '' }, props: { load_bearing: '', status: '', partition: '' }, propsOpen: false, measure: /** @type {number[][]} */ ([]), kept: /** @type {number[][][]} */ ([]), made: /** @type {Array<{description: string, start: number[]|null, end: number[]|null}>} */ ([]), exact: false, exactValues: /** @type {Record<string, string>} */ ({}), thickness: 0.2, height: 3, side: 'right', footing: { width: 0.6, depth: 0.4 }, chain: /** @type {number[][]} */ ([]), drawn: /** @type {number[][]} */ ([]), picked: /** @type {number|null} */ (null), group: /** @type {Array<number|string>} */ ([]), ref: /** @type {number[]|null} */ (null), axis: /** @type {number[][]|null} */ (null), end: '', base: /** @type {number[]|null} */ (null), hover: /** @type {number[]|null} */ (null), typed: '', line: 'centre', guide: /** @type {number[][]|null} */ (null), pick: 0, pointer: /** @type {{x: number, y: number, ev: any}|null} */ (null), error: '',
        // The site's tools (K5): Terräng's area and cell, Skär terrängen's terrain, outline and level, Ny byggnad's and Befintlig
        // byggnad's fields, and Fastighetsgräns's kind and names; numbers that may be left empty are kept as their text.
        // Skär terrängen's slope or band round the level, the outline it ends at (Inom: '', a boundary's ref or 'drawn') and the
        // outlines whose ground stays (Behåll), in the project's plan, and which of them the next outline drawn or picked gives.
        terrain: { margin: 30, width: '', cell: 1, busy: false, note: '', from: 'heights', source: '' },
        cut: { id: '', from: 'draw', level: '', shape: 'none', slope: 0.33, margin: 2, within: '', withinRing: /** @type {number[][]|null} */ (null), keep: /** @type {number[][][]} */ ([]), drawing: '' },
        building: { name: '', elevation: 0, rotation: 0 }, copy: { id: '', name: '', elevation: 0, rotation: 0, mirror: false },
        existing: { name: '', height: 6, top: '', base: '', status: 'EXISTING', own: true, roof: 'flat', eaves: '', ridge: 'long' }, plot: { kind: 'boundary', land_id: '', name: '' },
        // Trappa, Räcke and Tak (core 1.38.0), Bjälklag's slope, and an outline closed that waits for its direction's two clicks
        // (Tak's Peka ut, Bjälklag's slope): {tool, outline}; the first click is s.base.
        stair: { turn: 'straight', width: 1, rise: '', max: 0.18, landing: '', rail: 'none', railHeight: 0.9, inset: 0.05, name: '' },
        railing: { predefined: 'GUARDRAIL', height: 1.1, rail: 0.05, spacing: 1.2, panel: '', name: '' },
        roof: { shape: 'gable', pitch: 30, overhang: 0.4, thickness: 0.25, base: '', dir: 'auto', direction: 0, name: '' },
        slope: { kind: 'none', angle: 2, rise: 0.1, dir: 'pick', direction: 0 },
        aim: /** @type {{tool: string, outline: number[][]}|null} */ (null),
        // The length and the angle locked with Enter (That Open's padlock, G5): the next point lies that far from the last, the
        // pointer or the click giving only the way; `field` is what the digits typed fill, the length or (after Tab) the angle.
        lock: /** @type {{length: number|null, angle: number|null}} */ ({ length: null, angle: null }), field: 'length' };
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
      const promptEl = h('div', { class: 'dm-model-hint-line', 'data-model-tools-prompt': '' });
      const libraryEl = h('div', { class: 'dm-stack-sm', 'data-model-tools-library': '' });
      /** Whether the line is in the view's pane (mount) and the strip in the view bar, or all is in `el`. */
      let mounted = false;
      /** The steps Ångra took back that Gör om can make again, each a group made together ({name, args}), the last taken first. */
      const redone = /** @type {Array<Array<{name: string, args: any}>>} */ ([]);
      /** The first element of the tools that matches, wherever it is drawn. @param {string} sel @returns {any} */
      const find = (sel) => el.querySelector(sel) || (mounted ? strip.querySelector(sel) || optionsEl.querySelector(sel) || promptEl.querySelector(sel) || libraryEl.querySelector(sel) : null);
      /** Fästning: on or off (F3) and the kinds that count, kept between sessions. */
      const snapping = snapPrefs();
      /**
       * The snap's mark over the view (B-139): a sign of the kind at the point snapped to and its name beside it, as the CAD programs
       * show it, so that a person sees what the click will take before clicking.
       */
      const mark = h('div', { class: 'dm-snap-mark', 'data-model-snap-mark': '', hidden: true, 'aria-hidden': 'true' }, h('span', { class: 'dm-snap-mark-sign' }), h('span', { class: 'dm-snap-mark-name' }), h('span', { class: 'dm-snap-mark-dim', hidden: true }));
      /** The segments of the storey's plan for snapping in 3D, read once per storey. @type {{storey: string, segments: number[][][]}|null} */
      let planSegments = null;
      const storeys = () => (options.storeys() || []).filter((x) => x && x.name);
      /** A storey as the tools and the steps name it: building/storey where storeys of two buildings share its name (K5). */
      const keyOf = (x) => storeyKey(x, storeys());
      const storey = () => { const list = storeys(); return list.find((x) => keyOf(x) === s.storey) || list.find((x) => x.name === s.storey) || list[0] || null; };
      /** The storey the steps go on, by the name the core takes (storeyKey). */
      const storeyArg = () => (storey() ? keyOf(storey()) : null);
      const frame = () => frameOf(storey());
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
        const name = storey() ? keyOf(storey()) : '';
        if (view && view.drawn && view.name === name) return view.drawn();
        const plan = options.planOf ? options.planOf(name) : null;
        if (!plan) return null;
        const out = new Set();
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
        return here ? marked.filter((id) => typeof id === 'string' || here.has(id) || here.has(Number(id))) : marked.slice();
      }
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
      /** The storey's segments for snapping in 3D (options.planOf: the plan data/ifc-step reads), in the storey's plane. */
      function segmentsNow() {
        const name = storey() ? keyOf(storey()) : '';
        if (planSegments && planSegments.storey === name) return planSegments.segments;
        const plan = options.planOf ? options.planOf(name) : null;
        if (!plan || !D.has('viz/plan-snap')) return [];
        planSegments = { storey: name, segments: D.require('viz/plan-snap').segmentsOf(plan) };
        return planSegments.segments;
      }
      /** The point of the storey's plane under a point of the canvas, snapped; null when the plane is not under it. */
      function pointAt(x, y, ev) {
        const view = options.handle();
        if (!view || !view.rayIfc) return null;
        const f = frame();
        const hit = onPlane(view.rayIfc(x, y), f.origin[2]);
        if (!hit) return null;
        const reach = reachAt(view, x, y, f.origin[2]);
        const points = s.drawn.concat(s.chain, s.measure, s.outline);
        const from = lastPoint();
        const targets = [];
        const kinds = snapping.kinds;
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
        // A candidate Tab chose wins over the points drawn, which only the first look takes.
        const out = /** @type {any} */ (snap(toStorey(f, hit), { grid: s.grid, points: s.pick && targets.length ? [] : points, targets, from, ortho: !!(ev && ev.shiftKey), reach, off: !snapping.on, kinds }));
        if (s.pick && count > 1 && out.kind !== 'point' && targets.length && out.at[0] === tidy(targets[0].at[0]) && out.at[1] === tidy(targets[0].at[1])) out.of = { i: s.pick % count + 1, n: count };
        // A length or an angle locked (G5): the point snapped gives only the way (or, with the angle alone, how far along it).
        const held = lockedAt(out.at);
        if (held) { out.at = held; out.kind = 'locked'; delete out.of; delete out.from; }
        // An extension's dashed line from the end it runs from (G3), drawn with the sketch.
        s.guide = out.kind === 'ext' && out.base ? [out.base, out.at] : null;
        showSnap(out.kind);
        showMark(view, out, x, y, ev);
        return out.at;
      }
      /** What the last point snapped to, under the tools while one is chosen. @param {string} kind */
      function showSnap(kind) {
        s.snapped = kind || '';
        const line = find('[data-model-tools-snap]');
        if (!line) return;
        line.setAttribute('data-model-tools-snap', s.snapped);
        line.textContent = s.snapped ? t('model.edit.snap.' + s.snapped) : '';
      }
      /**
       * The mark at the point snapped to, over the view: its sign and name by the kind, placed where the point is on the canvas
       * (`screenOf`), else at the pointer. Hidden with no tool, no overlay, or the point free.
       * With more candidates than one (Tab, G3) the name says which of them it is.
       * @param {any} view @param {{at: number[], kind: string, from?: string, of?: {i: number, n: number}}|null} out @param {number} x @param {number} y @param {any} [ev]
       */
      function showMark(view, out, x, y, ev) {
        const host = options.overlay ? options.overlay() : null;
        if (!host || !out || !s.tool) { mark.hidden = true; return; }
        if (mark.parentElement !== host) host.appendChild(mark);
        const target = ev && ev.target && ev.target.getBoundingClientRect ? ev.target : null;
        const box = host.getBoundingClientRect();
        const at = target ? target.getBoundingClientRect() : box;
        const px = view && view.screenOf ? view.screenOf(fromStorey(frame(), out.at)) : null;
        const sx = px && Number.isFinite(px[0]) ? px[0] : x; const sy = px && Number.isFinite(px[1]) ? px[1] : y;
        mark.style.left = `${Math.round(at.left - box.left + sx)}px`;
        mark.style.top = `${Math.round(at.top - box.top + sy)}px`;
        mark.setAttribute('data-model-snap-mark', out.kind);
        mark.setAttribute('data-model-snap-on', out.from || '');
        /** @type {HTMLElement} */ (mark.querySelector('.dm-snap-mark-name')).textContent = out.of ? t('model.edit.snap.cycle', { name: snapName(out), i: out.of.i, n: out.of.n }) : snapName(out);
        showDim(out.at);
        mark.hidden = false;
      }
      /**
       * The name of what a point snapped to, as at the pointer of the CAD programs (B-139): a corner or a face of an element's outline
       * (a wall's faces), a grid line, else the kind. @param {{kind: string, from?: string}} out
       */
      function snapName(out) {
        if (out.from === 'outline' && out.kind === 'end') return t('model.edit.snap.kind.corner');
        if (out.from === 'outline' && out.kind === 'on') return t('model.edit.snap.kind.face');
        if (out.from === 'grid' && out.kind === 'on') return t('model.edit.snap.kind.gridline');
        return t('model.edit.snap.kind.' + out.kind);
      }
      /**
       * The length and the angle from the last point to the point at the pointer, beside the mark (the temporary dimension of the CAD
       * programs, G5), or the length being typed; nothing without a last point. @param {number[]|null} at
       */
      function showDim(at) {
        const dim = /** @type {HTMLElement} */ (mark.querySelector('.dm-snap-mark-dim'));
        const from = dimFrom();
        if (!from || !at) { dim.textContent = ''; dim.hidden = true; return; }
        const length = Math.hypot(at[0] - from[0], at[1] - from[1]);
        let angle = Math.atan2(at[1] - from[1], at[0] - from[0]) * 180 / Math.PI;
        if (angle < 0) angle += 360;
        const shown = { length: i18n.formatNumber(Math.round(length * 1000) / 1000), angle: i18n.formatNumber(Math.round(angle * 10) / 10) };
        // The field being typed in shows its digits where its value stands (That Open: the length becomes a field at the rubber band).
        if (s.typed !== '') shown[s.field] = s.typed + '|';
        const locked = locking();
        dim.replaceChildren(...(locked ? [icons.icon('lock', 12)] : []), document.createTextNode(t('model.edit.dim', shown)));
        dim.setAttribute('data-model-snap-typed', s.typed !== '' ? 'true' : locked ? 'locked' : 'false');
        dim.hidden = false;
      }
      /** Whether a length or an angle is locked (G5). */
      const locking = () => s.lock.length !== null || s.lock.angle !== null;
      /** Lets go of the length and the angle locked and of the digits typed. */
      function unlock() { s.lock = { length: null, angle: null }; s.field = 'length'; s.typed = ''; }
      /**
       * Where a point lies with the length or the angle locked (G5): from the last point (dimFrom), along the locked angle or toward
       * the point given, at the locked length or as far along the locked angle as the point given reaches; null with nothing locked.
       * @param {number[]} q @returns {number[]|null}
       */
      function lockedAt(q) {
        const from = dimFrom();
        if (!from || !locking()) return null;
        let u;
        if (s.lock.angle !== null) { const a = s.lock.angle * Math.PI / 180; u = [Math.cos(a), Math.sin(a)]; } else {
          const d = Math.hypot(q[0] - from[0], q[1] - from[1]);
          u = d > 1e-9 ? [(q[0] - from[0]) / d, (q[1] - from[1]) / d] : [1, 0];
        }
        const length = s.lock.length !== null ? s.lock.length : Math.max(0, (q[0] - from[0]) * u[0] + (q[1] - from[1]) * u[1]);
        return [tidy(from[0] + u[0] * length), tidy(from[1] + u[1] * length)];
      }
      /**
       * A length typed while a tool has a last point (G5, That Open's padlock): the digits and a decimal comma or point gather in the
       * field at the rubber band, Backspace takes one back, Enter locks the length (the lock shows beside it) and the next click or
       * the pointer gives only the way, Enter again places the point toward the pointer; Tab goes over to the angle, in degrees
       * counter-clockwise from the storey's X axis, and back; Backspace with nothing typed lets go of the lock, Esc of the digits.
       * True when the key was the length's. @param {KeyboardEvent} ev
       */
      function typeLength(ev) {
        if (!POINTED.includes(s.tool) || !dimFrom() || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
        const k = ev.key;
        const typing = s.typed !== '';
        /** The digits typed into the field they fill; false (with the error said) when they are no number for it. */
        const commit = () => {
          if (!typing) return true;
          const v = numberOf(s.typed);
          s.typed = '';
          if (s.field === 'length' ? !(v > 0) : !Number.isFinite(v)) { s.error = t('model.edit.exact.err.number'); return false; }
          s.error = '';
          s.lock[s.field] = s.field === 'angle' ? ((v % 360) + 360) % 360 : v;
          return true;
        };
        if (/^[0-9]$/.test(k) || ((k === ',' || k === '.') && !/[.,]/.test(s.typed)) || (k === '-' && !typing && s.field === 'angle')) s.typed += k;
        else if (k === 'Backspace' && typing) s.typed = s.typed.slice(0, -1);
        else if (k === 'Backspace' && locking()) unlock();
        else if (k === 'Escape' && typing) s.typed = '';
        else if (k === 'Escape' && locking()) unlock();
        else if (k === 'Tab' && !ev.shiftKey && (typing || locking())) { commit(); s.field = s.field === 'length' ? 'angle' : 'length'; }
        else if (k === 'Enter' && typing) commit();
        else if (k === 'Enter' && locking()) {
          const from = /** @type {number[]} */ (dimFrom());
          place(/** @type {number[]} */ (lockedAt(s.hover && (s.hover[0] !== from[0] || s.hover[1] !== from[1]) ? s.hover : [from[0] + 1, from[1]])));
          return stop(ev);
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
        if ((s.tool === 'wall' && s.line === 'centre') || s.tool === 'separator') {
          if (s.chain.length > 1) { undo(); return stop(ev); }
          if (s.chain.length === 1) { s.chain = []; drawSketch(); render(); return stop(ev); }
          return false;
        }
        const list = s.outline.length ? s.outline : s.measure.length && s.tool === 'measure' ? s.measure : s.chain.length ? s.chain : null;
        if (list) { list.pop(); drawSketch(); render(); return stop(ev); }
        if (s.tool === 'rotate' && s.ref) { s.ref = null; drawSketch(); render(); return stop(ev); }
        if (s.base && (s.aim || ['beam', 'stair', ...TRANSFORMS].includes(s.tool))) { s.base = null; drawSketch(); render(); return stop(ev); }
        return false;
      }
      const hideMark = () => { mark.hidden = true; };
      /** Fästning on or off (F3), kept for the next session. */
      function toggleSnapping() { snapping.on = !snapping.on; keepSnapPrefs(snapping); render(); }
      /** One kind of Fästning on or off. @param {string} kind */
      function toggleKind(kind) { snapping.kinds[kind] = !snapping.kinds[kind]; keepSnapPrefs(snapping); render(); }
      /** The sketch over the model: the chain of walls, the line to the pointer and the handles. */
      function drawSketch() {
        const view = options.handle();
        if (!view || !view.setSketch) return;
        const f = frame();
        const w = (q) => fromStorey(f, q, 0.01);
        const lines = []; const handles = [];
        if (s.chain.length) {
          lines.push(s.chain.map(w));
          if (s.hover) lines.push([w(s.chain[s.chain.length - 1]), w(s.hover)]);
          for (const q of s.chain) handles.push(w(q));
        }
        if (s.ref && s.base) { handles.push(w(s.ref)); lines.push([w(s.base), w(s.ref)]); }  // Vrid: the line turned from
        if (s.axis) for (const q of [s.axis[0], s.axis[s.axis.length - 1]]) handles.push(w(q));  // Ändpunkter: the wall's ends
        if (s.base) {
          handles.push(w(s.base));
          if (s.hover && s.tool === 'mirror') { const d = [s.hover[0] - s.base[0], s.hover[1] - s.base[1]]; lines.push([w([s.base[0] - d[0], s.base[1] - d[1]]), w([s.hover[0] + d[0], s.hover[1] + d[1]])]); }
          else if (s.hover) lines.push([w(s.base), w(s.hover)]);
        }
        if (s.aim) lines.push(s.aim.outline.concat([s.aim.outline[0]]).map(w));  // the outline whose direction is pointed out
        if (s.outline.length) {
          lines.push(s.outline.map(w));
          if (s.hover) lines.push([w(s.outline[s.outline.length - 1]), w(s.hover), w(s.outline[0])]);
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
        if (s.hover) handles.push(w(s.hover));
        view.setSketch({ lines, handles, guides: s.hover && s.guide ? [[w(s.guide[0]), w(s.guide[1])]] : [] });
        showMeasure();
      }
      /**
       * Mät (phase 2 h): the last stretch (to the pointer while it moves), the chain's length with it, and the stretch's ΔX and ΔY in
       * the storey's plane; nothing goes into the change set. @returns {{segment: number, total: number, dx: number, dy: number}|null}
       */
      function measured() {
        const pts = s.hover && s.measure.length ? s.measure.concat([s.hover]) : s.measure;
        if (pts.length < 2) return null;
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const a = pts[pts.length - 2]; const b = pts[pts.length - 1];
        return { segment: Math.hypot(b[0] - a[0], b[1] - a[1]), total, dx: b[0] - a[0], dy: b[1] - a[1] };
      }
      const mm = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000);
      /** The measurement under the tools, without drawing the bar anew. */
      function showMeasure() {
        const line = find('[data-model-tools-measure]');
        if (!line) return;
        const m = measured();
        // The last point's distance to the nearest grid line (stomlinje), where the plan has a grid.
        const view = options.handle();
        const p = s.hover || s.measure[s.measure.length - 1];
        const g = p && view && view.gridNear ? view.gridNear(fromStorey(frame(), p)) : null;
        line.textContent = [m ? t('model.edit.measure.result', { segment: mm(m.segment), total: mm(m.total), dx: mm(m.dx), dy: mm(m.dy) }) : '',
          g ? t('model.edit.measure.grid', { distance: mm(g.distance), tag: g.tag || '–' }) : ''].filter(Boolean).join(' · ');
      }
      /**
       * A step in the change set; an error the write tools give is shown in the bar. An element created gets the class given under
       * Klassifikation in a step of its own right after, IFC's own classification (set_classification), which Ångra steg takes back
       * with it.
       */
      /** An error of the write tools in the app's language where ai/core-words knows it (loaded with the AI). @param {string} text */
      const wordsOf = (text) => (D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(text) : text);
      function add(name, args) {
        const out = options.add(name, args) || {};
        s.error = out.error ? wordsOf(String(out.error)) : '';
        lastRef = out.error ? null : out.ref || null;
        if (!out.error && redone.length) {
          // A new step lets go of what Gör om had, and its button stands off at once.
          redone.length = 0;
          const btn = strip.querySelector('[data-model-tools-redo]');
          if (btn) btn.setAttribute('disabled', '');
        }
        if (!out.error && out.description) s.made.push({ description: String(out.description), start: CHAINED.includes(name) ? args.start : null, end: CHAINED.includes(name) ? args.end : null, name, args });
        if (!out.error && out.ref && /^create_/.test(name) && CLASSES[s.tool] && s.cls.system.trim() && s.cls.name.trim()) {
          const cls = { ids: [out.ref], system: s.cls.system.trim(), code: s.cls.code.trim() || null, name: s.cls.name.trim() };
          const c = options.add('set_classification', cls) || {};
          if (c.error) s.error = wordsOf(String(c.error));
          else if (c.description) s.made.push({ description: String(c.description), start: null, end: null, classifies: true, name: 'set_classification', args: cls });
        }
        if (options.onChange) options.onChange();
        return !out.error;
      }
      /**
       * Ångra steg (phase 2 f): the last step of the change set goes, whoever made it. When it was a wall of the chain being drawn,
       * the chain goes back to that wall's start, so the next click draws it anew.
       */
      function undo() {
        const out = options.add('manage_changeset', { action: 'remove_last' }) || {};
        if (out.error) { s.error = String(out.error); render(); return; }
        if (!out.removed) { s.error = t('model.edit.undo.none'); render(); return; }
        s.error = '';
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
        // A step made here can be made again (Gör om); one the AI or Python made cannot, and then nothing is kept.
        if (mine && gone.every((x) => x.name)) redone.push(gone.reverse().map((x) => ({ name: x.name, args: x.args })));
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
        if (!group) { s.error = t('model.edit.redo.none'); render(); return; }
        s.error = '';
        for (const step of group) {
          const out = options.add(step.name, step.args) || {};
          if (out.error) { s.error = wordsOf(String(out.error)); redone.length = 0; break; }
          if (out.description) s.made.push({ description: String(out.description), start: CHAINED.includes(step.name) ? step.args.start : null, end: CHAINED.includes(step.name) ? step.args.end : null, classifies: step.name === 'set_classification', name: step.name, args: step.args });
        }
        if (options.onChange) options.onChange();
        drawSketch();
        render();
      }
      const tool = {
        /** @param {number} x @param {number} y @param {MouseEvent} ev */
        click(x, y, ev) {
          const view = options.handle();
          if (s.tool === 'delete') {
            const id = view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) add('delete_elements', { ids: [id], confirm: true });
            render();
            return;
          }
          if (s.tool === 'assembly' || s.tool === 'covering') {
            // Sammansättning (K3) and Beklädnad (K4): each click takes an element in or out; the options row makes the whole or the coverings.
            // A floor or a ceiling goes in a room, so in plan the room under the pointer comes before the slab it stands on.
            const room = s.tool === 'covering' && (s.covering.kind === 'FLOORING' || s.covering.kind === 'CEILING') && view && view.spaceAt ? view.spaceAt(x, y) : null;
            const id = room !== null && room !== undefined ? room : view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) s.group = s.group.some((m) => String(m) === String(id)) ? s.group.filter((m) => String(m) !== String(id)) : s.group.concat([id]);
            if (view && view.select) view.select(s.group);
            render();
            return;
          }
          if (TRANSFORMS.includes(s.tool) && s.picked === null) {
            const id = view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) {
              // The marked elements go together when the one clicked is among them; else the one clicked alone.
              const marked = markedHere();
              // A part whose whole is marked (chosen through the part in plan): the whole goes, with its parts (copy_elements and
              // transform_elements take an assembly's parts along).
              const whole = view.wholeOf ? view.wholeOf(id) : null;
              s.picked = id;
              s.group = whole !== null && marked.some((m) => String(m) === String(whole)) ? marked.slice()
                : marked.length > 1 && marked.some((m) => String(m) === String(id)) ? marked.slice() : [id];
              if (view.select) view.select(s.group);
            }
            render();
            return;
          }
          if ((s.tool === 'slabhole' || s.tool === 'totype') && s.picked === null) {
            // Bjälklagshål and Typ ur element (core 1.33.0): first the slab or the element, then the outline or the type's name.
            const id = view && view.pickAt ? view.pickAt(x, y) : null;
            if (id) { s.picked = id; s.error = ''; if (view.select) view.select([id]); }
            drawSketch(); render();
            return;
          }
          if (s.tool === 'totype' || s.tool === 'terrain') return;
          if (s.tool === 'cutterrain' && cutClick(view, x, y)) { drawSketch(); render(); return; }
          if (s.tool === 'ends' && s.picked === null) {
            if (!view || !view.axisOf) { s.error = t('model.edit.ends.plan'); render(); return; }
            const id = view.pickAt ? view.pickAt(x, y) : null;
            const axis = id ? view.axisOf(id) : null;
            if (!axis || axis.length < 2) { s.error = id ? t('model.edit.ends.nowall') : ''; render(); return; }
            s.picked = id; s.axis = axis.map((q) => q.slice(0, 2)); s.error = '';
            if (view.select) view.select([id]);
            drawSketch(); render();
            return;
          }
          if (WALLS.includes(s.tool) && !(s.tool === 'split' && s.picked !== null)) { wallClick(view, x, y); drawSketch(); render(); return; }
          if (s.tool === 'door' || s.tool === 'window' || s.tool === 'recess') { opening(view, x, y); render(); return; }
          if (s.tool === 'space') { spaceClick(view, x, y); render(); return; }
          const q = pointAt(x, y, ev);
          if (!q) return;
          s.pick = 0;
          place(q);
        },
        /** @param {number} x @param {number} y @param {MouseEvent} ev */
        move(x, y, ev) { s.hover = pointAt(x, y, ev); drawSketch(); },
        /** Esc ends the chain of walls or lets go of the element to move; Ctrl+Z takes the last step back. @param {KeyboardEvent} ev */
        key(ev) {
          if (typeLength(ev) || dropPoint(ev)) return;
          if (ev.key === 'Tab' && !ev.shiftKey && s.tool && s.pointer && s.hover) {
            // Tab (G3): the next candidate within reach of the pointer, as in Revit and Archicad.
            ev.preventDefault();
            s.pick += 1;
            s.hover = pointAt(s.pointer.x, s.pointer.y, s.pointer.ev);
            drawSketch();
            return;
          }
          if (ev.key === 'Escape') { ev.preventDefault(); if (s.tool === 'measure') s.measure = []; finish(); }
          else if (ev.key === 'Enter' && s.tool === 'propertyline' && s.chain.length >= 2) { ev.preventDefault(); plotLine(false); drawSketch(); render(); }
          else if (ev.key === 'Enter' && s.tool === 'railing' && s.chain.length >= 2) { ev.preventDefault(); railingLine(false); drawSketch(); render(); }
          else if (ev.key === 'F3') { ev.preventDefault(); toggleSnapping(); }
          else if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && String(ev.key).toLowerCase() === 'z') { ev.preventDefault(); undo(); }
          else if ((ev.ctrlKey || ev.metaKey) && (String(ev.key).toLowerCase() === 'y' || (ev.shiftKey && String(ev.key).toLowerCase() === 'z'))) { ev.preventDefault(); redo(); }
        },
      };
      /**
       * A point of the storey's plane, from a click or given exactly: the next corner of the chain of walls (a wall from the last), or
       * the point to move from and then to. @param {number[]} q
       */
      function place(q) {
        const view = options.handle();
        // A length or an angle locked holds for this point only (G5).
        unlock();
        if (s.tool === 'wall' && s.line !== 'centre') {
          // Along a face (G4): the points are the face's; the walls go in when the chain ends, their axes found from all of them.
          const last = s.chain[s.chain.length - 1];
          const first = s.chain[0];
          if (first && s.chain.length >= 3 && first[0] === q[0] && first[1] === q[1]) { faceWalls(true); s.chain = []; }
          else if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (s.tool === 'wall') {
          const last = s.chain[s.chain.length - 1];
          if (last && (last[0] !== q[0] || last[1] !== q[1])) {
            const type = s.types.wall;
            const args = Object.assign({ storey: storeyArg(), start: last, end: q, thickness: type ? null : s.thickness, height: s.height, base: s.bottom || null, type: type || null }, propsArgs(true));
            if (!add('create_wall', args)) { render(); return; }
            s.drawn.push(last);
          }
          if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (s.tool === 'separator') {
          // Rumsgräns (core 1.33.0): a chain of lines that bound rooms where no wall stands, as Revit's room separation lines.
          const last = s.chain[s.chain.length - 1];
          if (last && (last[0] !== q[0] || last[1] !== q[1])) {
            if (!add('create_separation_line', { storey: storeyArg(), start: last, end: q, name: null })) { render(); return; }
            s.drawn.push(last);
          }
          if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (s.tool === 'slabhole') {
          // Bjälklagshål: the outline in the storey's plane, closed on its first corner; through the slab, or a recess of a depth.
          const first = s.outline[0];
          if (first && s.outline.length >= 3 && first[0] === q[0] && first[1] === q[1]) {
            const h = s.slabhole;
            if (add('create_slab_opening', { slab_id: s.picked, outline: s.outline.slice(), depth: h.depth > 0 ? h.depth : null, side: h.depth > 0 ? h.side : null, name: null })) {
              s.drawn.push(...s.outline); letGo(view);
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
            const missing = s.tool === 'cutterrain' ? (chosenTerrain() ? '' : t('model.edit.cutterrain.choose')) : existingMissing();
            if (missing) { s.error = missing; render(); return; }
            if (s.tool === 'cutterrain' ? cutTerrain(s.outline) : existingBuilding(s.outline)) s.drawn.push(...s.outline);
            s.outline = [];
          } else {
            const last = s.outline[s.outline.length - 1];
            if (!last || last[0] !== q[0] || last[1] !== q[1]) s.outline.push(q);
          }
        } else if (s.tool === 'building') {
          // Ny byggnad: the click is the building's origin in the project's plan.
          const b = s.building; const name = b.name.trim();
          if (!name) s.error = t('model.edit.building.noname');
          else if (name.includes('/')) s.error = t('model.edit.building.slash');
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
          const first = s.chain[0]; const last = s.chain[s.chain.length - 1];
          if (first && s.chain.length >= 3 && first[0] === q[0] && first[1] === q[1]) plotLine(true);
          else if (last && s.chain.length >= 2 && last[0] === q[0] && last[1] === q[1]) plotLine(false);
          else if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (s.tool === 'beam') {
          // Balk: its start and its end, one beam each two clicks, so that a row of studs goes quickly; a failed step keeps the start.
          if (!s.base) s.base = q;
          else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
            if (add('create_element', beamArgs(s.base, q))) { s.drawn.push(s.base, q); s.base = null; }
          }
        } else if (s.tool === 'column') {
          if (add('create_element', columnArgs(q))) s.drawn.push(q);
        } else if (s.tool === 'measure') {
          s.measure.push(q);
        } else if ((s.tool === 'slab' || s.tool === 'roof') && s.aim) {
          // The direction of a sloping slab or a roof (core 1.38.0), by two clicks after its outline: a slab rises from the first
          // (where its top lies at the storey) toward the second; a gable's ridge or a shed's fall runs from the first to the second.
          if (!s.base) s.base = q;
          else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
            const direction = tidy(Math.atan2(q[1] - s.base[1], q[0] - s.base[0]) * 180 / Math.PI);
            const outline = s.aim.outline;
            if (s.tool === 'slab' ? add('create_slab', slabArgs(outline, direction, s.base)) : add('create_roof', roofArgs(outline, direction))) s.drawn.push(...outline);
            s.aim = null; s.base = null;
          }
        } else if (s.tool === 'slab' || s.tool === 'roof') {
          // The first corner again closes the outline and makes the slab or the roof, or waits for its direction's two clicks.
          const first = s.outline[0];
          if (first && s.outline.length >= 3 && first[0] === q[0] && first[1] === q[1]) {
            const outline = s.outline.slice();
            if (aims()) s.aim = { tool: s.tool, outline };
            else if (s.tool === 'slab' ? add('create_slab', slabArgs(outline, null, null)) : add('create_roof', roofArgs(outline, s.roof.dir === 'angle' && dirOf() ? s.roof.direction : null))) s.drawn.push(...outline);
            s.outline = [];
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
        } else if (s.tool === 'railing') {
          // Räcke: a path of points; the first again closes it round, the last again (a double click), Enter or Klar ends it open.
          const first = s.chain[0]; const last = s.chain[s.chain.length - 1];
          if (first && s.chain.length >= 3 && first[0] === q[0] && first[1] === q[1]) railingLine(true);
          else if (last && s.chain.length >= 2 && last[0] === q[0] && last[1] === q[1]) railingLine(false);
          else if (!last || last[0] !== q[0] || last[1] !== q[1]) s.chain.push(q);
        } else if (TRANSFORMS.includes(s.tool)) {
          if (s.picked === null) return;
          const ids = s.group.length ? s.group.slice() : [s.picked];
          if (!s.base) s.base = q;
          else if (s.tool === 'rotate' && !s.ref) { if (q[0] !== s.base[0] || q[1] !== s.base[1]) s.ref = q; }
          else {
            if (s.tool === 'move' || s.tool === 'copy') {
              const d = [q[0] - s.base[0], q[1] - s.base[1]];
              // Kopiera with Vinkel (core 1.33.0): the copy turned about the point it is taken from, then moved.
              const turned = s.tool === 'copy' && s.copyAngle ? { angle: s.copyAngle, about: s.base } : {};
              if (d[0] || d[1] || s.tool === 'copy') add(s.tool === 'move' ? 'transform_elements' : 'copy_elements', Object.assign({ ids, dx: tidy(d[0]), dy: tidy(d[1]), dz: 0 }, turned));
            } else if (s.tool === 'array') {
              // Upprepa (K3): the two points give the step between the copies, the options the number in the row, the original included.
              const d = [q[0] - s.base[0], q[1] - s.base[1]];
              // A step of nothing keeps the element and the first point, so that the second can be given again.
              if (!d[0] && !d[1]) { s.error = t('model.edit.array.zero'); render(); return; }
              add('array_elements', { ids, count: s.array.count, dx: tidy(d[0]), dy: tidy(d[1]), dz: 0, assembly: null });
            } else if (s.tool === 'rotate') {
              const angle = turnOf(s.base, /** @type {number[]} */ (s.ref), q);
              if (angle) add('rotate_elements', { ids, angle, about: s.base });
            } else if (q[0] !== s.base[0] || q[1] !== s.base[1]) {
              add('mirror_elements', { ids, start: s.base, end: q });
            }
            letGo(view);
          }
        } else if (s.tool === 'split') {
          // Dela: the point's place along the wall, from its start.
          if (s.picked === null || !s.axis) return;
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
            if (q[0] !== s.base[0] || q[1] !== s.base[1]) add('edit_element', { id: s.picked, [s.end]: q });
            letGo(view);
          }
        }
        drawSketch();
        render();
      }
      /**
       * A click of a wall tool (K1): Grundsula and Vänd act on the wall clicked (Grundsula on the marked ones when it is among them);
       * Dela takes the wall and then a point on it; Slå ihop the wall that stays and then the other; Justera the wall to align with
       * and then the walls to move; Förläng the walls and then the slab above them. The core checks what was clicked.
       * @param {any} view @param {number} x @param {number} y
       */
      function wallClick(view, x, y) {
        const id = view && view.pickAt ? view.pickAt(x, y) : null;
        if (!id) return;
        s.error = '';
        const marked = markedHere();
        const group = marked.length > 1 && marked.some((m) => String(m) === String(id)) ? marked.slice() : [id];
        if (s.tool === 'footing') { const type = s.types.footing || null; add('create_footings', { ids: group, width: type ? null : s.footing.width, depth: type ? null : s.footing.depth, name: null, type }); return; }
        if (s.tool === 'flip' || s.tool === 'split') {
          // Vänd is a mirror across the wall's own axis, so that it runs the other way with its layers on the other side.
          if (!view.axisOf) { s.error = t('model.edit.walls.plan'); return; }
          const axis = view.axisOf(id);
          if (!axis || axis.length < 2) { s.error = t('model.edit.walls.nowall'); return; }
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
        if (s.tool === 'merge') add('merge_walls', { ids: [s.picked, id] });
        else if (s.tool === 'align') {
          const ids = group.filter((x) => String(x) !== String(s.picked));
          if (ids.length) add('align_walls', { ids, to: s.picked, side: s.side });
        } else if (s.tool === 'extend') add('extend_walls', { ids: s.group.slice(), to: id });
        letGo(view);
      }
      /** The line under the wall tools: what to click next. */
      function wallHint() {
        if (s.tool === 'footing' || s.tool === 'flip') return `model.edit.${s.tool}.pick`;
        return s.picked === null ? `model.edit.${s.tool}.pick` : `model.edit.${s.tool}.second`;
      }
      /** Lets go of the elements picked and the points given for them. @param {any} view */
      function letGo(view) {
        s.picked = null; s.group = []; s.base = null; s.ref = null; s.axis = null; s.end = '';
        if (view && view.select) view.select([]);
      }
      /** The last point given: the end of the chain of walls, or the point to move, copy, turn or mirror from. */
      /**
       * Where the temporary dimension and a typed length count from (G5, G7): the end that stays while Ändpunkter drags the other, so
       * that the dimension is the wall's new length, as Revit shows it; else the last point.
       */
      function dimFrom() {
        if (s.tool === 'ends' && s.end && s.axis) return s.end === 'start' ? s.axis[s.axis.length - 1] : s.axis[0];
        return lastPoint();
      }
      function lastPoint() { return s.tool === 'wall' || s.tool === 'separator' || s.tool === 'propertyline' || s.tool === 'railing' ? s.chain[s.chain.length - 1] || null : TRANSFORMS.includes(s.tool) || s.tool === 'ends' || s.tool === 'beam' || s.tool === 'stair' || s.aim ? s.base : s.tool === 'measure' ? s.measure[s.measure.length - 1] || null : s.tool === 'slab' || s.tool === 'roof' || s.tool === 'slabhole' || s.tool === 'cutterrain' || s.tool === 'existing' ? s.outline[s.outline.length - 1] || null : null; }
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
          const out = names.map((n) => numberOf(els[n].value));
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
          place([tidy(from[0] + v[0] * Math.cos(a)), tidy(from[1] + v[0] * Math.sin(a))]);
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
       * Dörr or Fönster (phase 2 e): a click on a wall in plan, the model's (by its axis) or one drafted in the change set (by its
       * ref), cuts an opening there, centred on the click along the wall and on the grid, filled with a door or a window of the size
       * given. The 3D view has no axes, so there the tool asks for the plan.
       * @param {any} view @param {number} x @param {number} y
       */
      function opening(view, x, y) {
        if (!view || !view.axisOf) { s.error = t('model.edit.opening.plan'); return; }
        // Only a wall takes the hole (create_opening's wall_id), so a footing or a slab along the wall's axis is passed over.
        const id = view.pickAt ? view.pickAt(x, y, isHost) : null;
        const drafted = id ? null : view.draftAt ? view.draftAt(x, y) : null;
        const axis = id ? view.axisOf(id) : drafted ? drafted.pts : null;
        if (!axis || axis.length < 2) { s.error = t('model.edit.opening.nowall'); return; }
        const f = frame();
        const hit = onPlane(view.rayIfc(x, y), f.origin[2]);
        if (!hit) return;
        const q = toStorey(f, hit);
        const a = axis[0]; const b = axis[axis.length - 1];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // A door or window type gives the size; the sill is the tool's.
        const typed = typesOf(s.tool).find((x) => x.ref === s.types[s.tool]) || null;
        const o = s.openings[s.tool];
        const width = typed && typed.width > 0 ? typed.width : o.width;
        if (!(length >= width)) { s.error = t('model.edit.opening.narrow'); return; }
        const k = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / length;
        let offset = Math.min(length - width, Math.max(0, round(k - width / 2, s.grid > 0 ? s.grid : 0.1)));
        // Urtag (K3): a recess of the depth given into the wall from the side given, left empty (IfcOpeningElement RECESS); its start
        // along the wall exactly as typed, else centred on the click on the grid, and its name when given.
        if (s.tool === 'recess') {
          const typedAt = String(recessAt.at).trim() === '' ? NaN : numberOf(recessAt.at);
          if (Number.isFinite(typedAt)) {
            // Within the wall's body, which reaches past its axis's ends where it is joined at a corner (#5): the core's own bound.
            const [lo, hi] = bodySpan(id && view.outlineOf ? view.outlineOf(id) : null, a, b, length);
            const m = (v) => i18n.formatNumber(Math.round(v * 10000) / 10000);
            if (typedAt < lo - 1e-9 || typedAt + o.width > hi + 1e-9) { s.error = t('model.edit.recess.at.outside', { from: m(lo), to: m(hi) }); return; }
            offset = typedAt;
          }
          add('create_opening', { wall_id: id || drafted.ref, offset: tidy(offset), sill: o.sill, width: o.width, height: o.height, fill: null, depth: s.recess.depth, side: s.recess.side, name: recessAt.name.trim() || null });
          return;
        }
        add('create_opening', Object.assign({ wall_id: id || drafted.ref, offset: tidy(offset), sill: o.sill, fill: s.tool }, typed ? { type: typed.ref, width: null, height: null } : { width: o.width, height: o.height }));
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
        if (add('create_spaces', { storey: storeyArg(), rooms: [{ at, index: null, name, long_name: null, number: number || null, room_type: null }], height })) r.number = nextNumber(number);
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
        if (o.profile === 'circle') out.radius = o.radius;
        else { out.x = o.x; out.y = o.y; }
        if (o.profile === 'i') Object.assign(out, { wall: o.wall, flange: o.flange, section: o.section.trim() || null });
        return out;
      }
      /** Balk's step from its start to its end: lying from the start in the line's direction, as long as the line, z above the storey. */
      function beamArgs(a, b) {
        const o = s.beam;
        return { storey: storeyArg(), ifc_class: o.cls, predefined_type: o.predefined || null, type: typable() ? s.types.beam || null : null, name: o.name.trim() || null, at: a, z: o.z,
          rotation: tidy(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI), shape: partShape('beam', Math.hypot(b[0] - a[0], b[1] - a[1]), 'x') };
      }
      /**
       * Pelare's step at a point: a column, or a standing stud (IfcMember STUD), standing from the storey, turned the degrees given,
       * as high as given. @param {number[]} q
       */
      function columnArgs(q) {
        const o = s.column;
        const stud = o.cls === 'IfcMember';
        return { storey: storeyArg(), ifc_class: o.cls, predefined_type: stud ? 'STUD' : null, type: stud ? null : s.types.column || null, name: o.name.trim() || null, at: q, z: 0, rotation: o.rotation, shape: partShape('column', o.height, 'z') };
      }
      /** Whether Tak's or Bjälklag's outline closed waits for two clicks that give its direction (Peka ut). */
      function aims() {
        if (s.tool === 'roof') return dirOf() && s.roof.dir === 'pick';
        return s.tool === 'slab' && s.slope.kind !== 'none' && s.slope.dir === 'pick';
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
        const args = Object.assign({ storey: storeyArg(), outline, thickness: type ? null : s.slabThickness, type: type || null }, propsArgs(false));
        const sl = s.slope;
        if (sl.kind !== 'none') args.slope = { direction: direction !== null ? direction : sl.direction, angle: sl.kind === 'angle' ? sl.angle : null, rise: sl.kind === 'rise' ? sl.rise : null, at: at || null };
        return args;
      }
      /**
       * Tak's step over its outline (core 1.38.0): the shape, pitch, overhang, thickness or type, eaves height (empty: on the walls)
       * and, for a gable or shed roof, its direction in degrees, or null for the core's own (a gable's ridge along the longest side).
       * @param {number[][]} outline @param {number|null} direction
       */
      function roofArgs(outline, direction) {
        const r = s.roof; const type = typable() ? s.types.roof : '';
        const base = String(r.base).trim() === '' ? null : numberOf(r.base);
        return Object.assign({ storey: storeyArg(), shape: r.shape, outline, pitch: r.shape === 'flat' ? null : r.pitch, overhang: r.overhang, thickness: type ? null : r.thickness, ridge: null,
          base: Number.isFinite(base) ? base : null, name: r.name.trim() || null, type: type || null, direction: dirOf() ? direction : null });
      }
      /**
       * Trappa's step from a to b (core 1.38.0), and its railing: a straight stair rises from a to b (stair.end), its treads sharing
       * the run; a turning one rises from a toward b, a quarter or a half turn to the side chosen. The risers are found from the rise
       * (empty: up to the storey above), none higher than Högsta steg. A railing chosen follows the stair as its part, one step after
       * it, which Ångra steg takes back with the stair. @param {number[]} a @param {number[]} b
       */
      function stair(a, b) {
        const o = s.stair;
        const turn = o.turn === 'straight' ? null : /left/.test(o.turn) ? 'left' : 'right';
        const rise = String(o.rise).trim() === '' ? null : numberOf(o.rise);
        const landing = String(o.landing).trim() === '' ? null : numberOf(o.landing);
        const args = { storey: storeyArg(), ifc_class: 'IfcStair', predefined_type: null, type: null, name: o.name.trim() || null, at: a, z: 0,
          rotation: turn ? tidy(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) : null, shape: null,
          stair: { risers: null, riser_height: null, tread_length: null, width: o.width, thickness: null, landing: Number.isFinite(landing) && landing > 0 ? landing : null, turn, first: null,
            angle: /^back/.test(o.turn) ? 180 : null, rise: Number.isFinite(rise) && rise > 0 ? rise : null, max_riser: o.max, end: turn ? null : b }, part_of: null, host: null };
        if (!add('create_element', args)) return false;
        const whole = lastRef;
        if (o.rail !== 'none' && whole) {
          const out = options.add('create_element', { storey: null, ifc_class: 'IfcRailing', predefined_type: 'HANDRAIL', type: null, name: null, at: null, z: null, rotation: null, shape: null, stair: null,
            railing: { path: null, height: o.railHeight, rail: 0.04, spacing: null, panel: null, sides: o.rail, inset: o.inset }, part_of: whole, host: null }) || {};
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
        const path = closed ? s.chain.concat([s.chain[0]]) : s.chain.slice();
        const panel = String(o.panel).trim() === '' ? null : numberOf(o.panel);
        if (add('create_element', { storey: storeyArg(), ifc_class: 'IfcRailing', predefined_type: o.predefined || null, type: typable() ? s.types.railing || null : null, name: o.name.trim() || null, at: null, z: 0, rotation: null, shape: null, stair: null,
          railing: { path, height: o.height, rail: o.rail, spacing: o.spacing, panel: Number.isFinite(panel) && panel > 0 ? panel : null }, part_of: null, host: null })) s.drawn.push(...s.chain);
        s.chain = [];
      }
      /** Ends the chain of walls, or lets go of the element to move; the tool stays chosen. A measurement is kept, drawn. */
      /**
       * The walls of a chain drawn along a face (G4, Placeringslinje as in Revit, Archicad and CadCraft): each wall's axis is its face
       * moved half its thickness to the other side, and where two faces meet the axes meet where their moved lines cross, so that the
       * core joins them (join_walls); a closed chain meets itself at the first point. The steps are create_wall's, on the axis.
       * @param {boolean} closed
       */
      function faceWalls(closed) {
        const pts = closed ? s.chain.concat([s.chain[0]]) : s.chain.slice();
        if (pts.length < 2) return;
        const typed = typesOf('wall').find((x) => x.ref === s.types.wall) || null;
        const t = typed && typed.width > 0 ? typed.width : s.thickness;
        // The line drawn is the wall's left face: the axis lies half the thickness to its right; the right face: to its left.
        const axes = axisOfFace(pts, (s.line === 'left' ? 1 : -1) * t / 2, closed);
        const type = s.types.wall;
        for (let i = 0; i + 1 < axes.length; i++) {
          const args = Object.assign({ storey: storeyArg(), start: axes[i], end: axes[i + 1], thickness: type ? null : s.thickness, height: s.height, base: s.bottom || null, type: type || null }, propsArgs(true));
          if (!add('create_wall', args)) break;
        }
        s.drawn.push(...pts);
      }
      function finish() {
        if (s.tool === 'wall' && s.line !== 'centre' && s.chain.length >= 2) faceWalls(false);
        if (s.tool === 'propertyline' && s.chain.length >= 2) plotLine(false);
        if (s.tool === 'railing' && s.chain.length >= 2) railingLine(false);
        if (s.chain.length) s.drawn.push(s.chain[s.chain.length - 1]);
        if (s.measure.length >= 2) { const f = frame(); s.kept.push(s.measure.map((q) => fromStorey(f, q))); }
        s.chain = []; s.picked = null; s.group = []; s.ref = null; s.axis = null; s.end = ''; s.base = null; s.hover = null; s.snapped = ''; s.measure = []; s.outline = [];
        s.cut.drawing = ''; s.aim = null;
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
        const chains = s.kept.concat(s.measure.length >= 2 ? [s.measure.map((q) => fromStorey(f, q))] : []);
        const out = [];
        for (const chain of chains) for (let i = 1; i < chain.length; i++) out.push({ start: chain[i - 1].slice(), end: chain[i].slice() });
        return out;
      }
      /** Chooses a tool, or none ('') to give the clicks back to the selection. @param {string} name */
      function use(name) {
        const next = TOOLS.includes(name) && name !== s.tool ? name : '';
        finish();
        if (next !== 'measure') s.kept = [];
        s.tool = next; s.error = '';
        if (!next) hideMark();
        // What is marked on another storey stays behind, so that a tool never takes it along unseen (the prompt says so).
        keepToStorey();
        // Sammansättning starts from the elements marked, as the other tools that take several do.
        if (next === 'assembly' || next === 'covering') s.group = markedHere();
        const view = options.handle();
        if (view && view.setTool) view.setTool(next ? tool : null);
        if ((next === 'assembly' || next === 'covering') && view && view.select) view.select(s.group);
        render();
        if (options.onTool) options.onTool(s.tool);
      }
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
      /** Gives the 3D view the tool again after it was drawn anew (a preview, a filter). */
      function attach() { const view = options.handle(); if (view && view.setTool) view.setTool(s.tool ? tool : null); drawSketch(); }
      /** Upprepa's number of elements in the row, the original included: a whole number from 2 to 200 (the core's max_array). */
      function countField() {
        const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.array.count'), type: 'number', step: '1', min: '2', max: '200', value: String(s.array.count), inline: '', title: t('model.edit.array.count.tip'), 'data-model-tools-array-count': '' }));
        input.addEventListener('change', () => { const v = Number(input.value); if (Number.isInteger(v) && v >= 2 && v <= 200) s.array.count = v; else input.value = String(s.array.count); });
        return input;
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
        const n = s.group.length;
        return [
          h('span', { class: 'dm-help dm-xs', 'data-model-tools-assembly-parts': String(n), text: t('model.edit.assembly.parts', { n }) }),
          text('name', { 'data-model-tools-assembly-name': '' }),
          basic.select(t('model.edit.assembly.type'), [{ value: '', label: t('model.edit.assembly.type.none') }].concat(ASSEMBLY_TYPES.map((v) => ({ value: v, label: t('model.edit.assembly.type.' + v) }))), a.type, (v) => { a.type = v; render(); }, { inline: '', title: t('model.edit.assembly.type.tip'), 'data-model-tools-assembly-type': '' }),
          a.type === 'USERDEFINED' ? text('object_type', { 'data-model-tools-assembly-object-type': '' }) : null,
          text('type_name', { title: t('model.edit.assembly.type_name.tip'), 'data-model-tools-assembly-type-name': '' }),
          basic.button({ label: t('model.edit.assembly.make'), icon: 'grid-2x2', size: 'sm', disabled: n ? null : '', title: t('model.edit.assembly.make.tip'), 'data-model-tools-assembly-make': '', onClick: () => {
            const ids = s.group.slice();
            if (add('create_assembly', { ids, name: a.name.trim() || null, predefined_type: a.type || null, object_type: a.type === 'USERDEFINED' ? a.object_type.trim() || null : null, type_name: a.type_name.trim() || null })) { const view = options.handle(); letGo(view); }
            render();
          } }),
          basic.button({ label: t('model.edit.assembly.remove'), icon: 'x', size: 'sm', variant: 'ghost', disabled: n ? null : '', title: t('model.edit.assembly.remove.tip'), 'data-model-tools-assembly-remove': '', onClick: () => {
            if (add('remove_assembly', { ids: s.group.slice() })) { const view = options.handle(); letGo(view); }
            render();
          } }),
        ].filter(Boolean);
      }
      /**
       * Beklädnad's fields (K4): the kind (a room's floor or ceiling, a wall's cladding), the type of covering or a thickness, a
       * ceiling's height above the floor (zero: under the slab above), the side a cladding goes on (none: away from the rooms), a
       * name, and Lägg på for the spaces or walls taken (create_coverings, one covering each).
       * @returns {HTMLElement[]}
       */
      function coveringFields() {
        const c = s.covering;
        const n = s.group.length;
        // Only the covering types of the kind chosen (their PredefinedType), and those that say none (NOTDEFINED), are offered.
        const list = typesOf('covering').filter((x) => !x.predefined || x.predefined === 'NOTDEFINED' || x.predefined === c.kind);
        const typed = list.find((x) => x.ref === s.types.covering) || null;
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.covering.name'), value: c.name, inline: '', 'data-model-tools-covering-name': '' }));
        /** A cladding's lower or upper level in metres above the storey; empty for the wall's own (core 1.33.0). @param {'base'|'top'} key */
        const level = (key) => {
          const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.covering.' + key), type: 'number', step: '0.05', value: c[key], inline: '', title: t('model.edit.covering.' + key + '.tip'), 'data-model-tools-covering-level': key }));
          input.addEventListener('change', () => { const v = String(input.value || '').trim(); if (!v || Number.isFinite(Number(v))) c[key] = v; else input.value = c[key]; });
          return input;
        };
        name.addEventListener('input', () => { c.name = String(name.value || ''); });
        return [
          h('span', { class: 'dm-help dm-xs', 'data-model-tools-covering-hosts': String(n), text: t('model.edit.covering.hosts', { n }) }),
          basic.select(t('model.edit.covering.kind'), COVERING_KINDS.map((v) => ({ value: v, label: t('model.edit.covering.kind.' + v) })), c.kind, (v) => { c.kind = v; render(); }, { inline: '', title: t('model.edit.covering.kind.tip'), 'data-model-tools-covering-kind': '' }),
          list.length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(list.map((x) => ({ value: x.ref, label: typeLabel(x) }))), typed ? typed.ref : '', (v) => { s.types.covering = v; delete lost.covering; render(); }, { inline: '', 'data-model-tools-type': '' }) : null,
          typed ? null : num(t('model.edit.thickness'), c.thickness, { 'data-model-tools-covering-thickness': '' }, (v) => { c.thickness = v; }),
          c.kind === 'CEILING' ? num(t('model.edit.covering.height'), c.height, { 'data-model-tools-covering-height': '', title: t('model.edit.covering.height.tip') }, (v) => { c.height = v; }, true) : null,
          ON_SLAB.includes(c.kind) ? basic.select(t('model.edit.covering.face'), ['top', 'bottom'].map((v) => ({ value: v, label: t('model.edit.covering.face.' + v) })), c.face, (v) => { c.face = v; }, { inline: '', title: t('model.edit.covering.face.tip'), 'data-model-tools-covering-face': '' }) : null,
          c.kind === 'CLADDING' ? level('base') : null,
          c.kind === 'CLADDING' ? level('top') : null,
          c.kind === 'CLADDING' ? basic.select(t('model.edit.covering.side'), ['', 'left', 'right'].map((v) => ({ value: v, label: t('model.edit.covering.side.' + (v || 'auto')) })), c.side, (v) => { c.side = v; }, { inline: '', title: t('model.edit.covering.side.tip'), 'data-model-tools-covering-side': '' }) : null,
          name,
          basic.button({ label: t('model.edit.covering.make'), icon: 'layers', size: 'sm', disabled: n ? null : '', title: t('model.edit.covering.make.tip'), 'data-model-tools-covering-make': '', onClick: () => {
            const type = typed ? typed.ref : null;
            const args = { ids: s.group.slice(), predefined_type: c.kind, type, thickness: type ? null : c.thickness, height: c.kind === 'CEILING' && c.height > 0 ? c.height : null,
              side: c.kind === 'CLADDING' && c.side ? c.side : ON_SLAB.includes(c.kind) ? c.face : null, name: c.name.trim() || null };
            // A cladding between two levels (core 1.33.0); the fields go only when given, so that a step without them stays as before.
            if (c.kind === 'CLADDING' && c.base !== '') args.base = Number(c.base);
            if (c.kind === 'CLADDING' && c.top !== '') args.top = Number(c.top);
            // Överkant above a wall's top is refused here, as the core would refuse it at the preview (#6).
            const over = args.top !== undefined ? s.group.map((id) => wallTop(id)).find((crown) => crown !== null && args.top > crown + 1e-6) : undefined;
            if (over !== undefined) { s.error = t('model.edit.covering.top.above', { top: mm(args.top), crown: mm(over) }); render(); return; }
            if (add('create_coverings', args)) { const view = options.handle(); letGo(view); }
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
      /** Kopiera's Vinkel in degrees, of either sign: the copy turns about the point it is taken from (copy_elements angle, about). */
      function angleField() {
        const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.copy.angle'), type: 'number', step: '15', value: String(s.copyAngle), inline: '', title: t('model.edit.copy.angle.tip'), 'data-model-tools-copy-angle': '' }));
        input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v)) s.copyAngle = ((v % 360) + 360) % 360 === 0 ? 0 : v; else input.value = String(s.copyAngle); });
        return input;
      }
      /** Typ ur element's name and button (define_type_from_element): the element picked becomes a type with its shape and material. */
      function typeFields() {
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.totype.typename'), value: s.typeName, inline: '', 'data-model-tools-totype-name': '' }));
        name.addEventListener('input', () => { s.typeName = String(name.value || ''); });
        return [name, basic.button({ label: t('model.edit.totype.make'), icon: 'package', size: 'sm', disabled: s.picked !== null ? null : '', title: t('model.edit.totype.make.tip'), 'data-model-tools-totype-make': '', onClick: () => {
          if (s.picked === null) return;
          if (!s.typeName.trim()) { s.error = t('model.typemaker.noname'); render(); return; }
          if (add('define_type_from_element', { id: s.picked, name: s.typeName.trim() })) { s.typeName = ''; letGo(options.handle()); }
          render();
        } })];
      }
      // ---- the site (Plats, K5) -------------------------------------------------------------------------------------------
      /** The change set's steps (its terrains and buildings). */
      const opsNow = () => (options.ops ? options.ops() || [] : []);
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
      const boundariesNow = () => opsNow().filter((op) => op && op.tool === 'create_property_line' && op.ref && Array.isArray(op.outline) && op.kind !== 'setback');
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
        return add('cut_terrain', args);
      }
      /** What Befintlig byggnad lacks before its outline closes: a name, without a slash when it is a building of its own. */
      function existingMissing() {
        const name = s.existing.name.trim();
        if (!name) return t('model.edit.existing.noname');
        if (s.existing.own && name.includes('/')) return t('model.edit.building.slash');
        if (s.existing.roof !== 'flat' && !Number.isFinite(numberOf(s.existing.eaves))) return t('model.edit.existing.noeaves');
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
        if (!add('copy_building', { id: from.value, name, at: world(q), elevation: c.elevation, rotation: c.rotation, mirror: c.mirror })) return false;
        c.name = '';
        return true;
      }
      /** create_property_line of the points clicked: closed round the plot (outline) or open (points). @param {boolean} closed */
      function plotLine(closed) {
        const pts = s.chain.map(world);
        const p = s.plot;
        if (add('create_property_line', { outline: closed ? pts : null, points: closed ? null : pts, kind: p.kind, name: p.name.trim() || null, land_id: p.land_id.trim() || null })) s.drawn.push(...s.chain);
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
          const grid = await heights.grid(box, { cell: tr.cell, ask: true });
          if (grid.nx * grid.ny > most) { s.error = t('model.edit.terrain.big', { n: i18n.formatNumber(grid.nx * grid.ny), most: i18n.formatNumber(most), cell: i18n.formatNumber(tr.cell * 2) }); return; }
          const args = terrainArgs(grid, place, fromTM);
          if (!args) { s.error = t('model.edit.terrain.none'); return; }
          add('create_terrain', args);
        } catch (err) {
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
      const optionalNumber = (label, obj, key, attr) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, inputmode: 'decimal', value: obj[key], inline: '' }, attr)));
        input.addEventListener('change', () => { const v = String(input.value || '').trim(); if (!v || Number.isFinite(numberOf(v))) { obj[key] = v; input.error = ''; } else input.error = t('model.edit.exact.err.number'); });
        return input;
      };
      /** The options of the site's tools (K5). @returns {Array<HTMLElement|null>} */
      function siteFields() {
        if (s.tool === 'terrain') {
          const tr = s.terrain;
          const cell = /** @type {any} */ (h('dm-input', { label: t('model.edit.terrain.cell'), type: 'number', step: '0.5', min: '0.5', value: String(tr.cell), inline: '', title: t('model.edit.terrain.cell.tip'), 'data-model-tools-terrain-cell': '' }));
          cell.addEventListener('change', () => { const v = Number(cell.value); if (Number.isFinite(v) && v >= 0.5 && v <= 100) tr.cell = v; else cell.value = String(tr.cell); });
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
          const label = (x) => (x.name ? `${x.name} (${x.planned ? x.id : '#' + x.id})` : x.planned ? x.id : '#' + x.id);
          return [list.length ? basic.select(t('model.edit.cutterrain.terrain'), (list.length > 1 ? [{ value: '', label: t('model.edit.cutterrain.terrain.none') }] : []).concat(list.map((x) => ({ value: String(x.id), label: label(x) }))), chosen ? String(chosen.id) : '', (v) => { s.cut.id = v; render(); }, { inline: '', 'data-model-tools-cut-terrain': '' })
            : h('span', { class: 'dm-help dm-xs', 'data-model-tools-cut-terrain': '', text: t('model.edit.cutterrain.none') }),
          basic.select(t('model.edit.cutterrain.from'), ['draw', 'pick'].map((v) => ({ value: v, label: t('model.edit.cutterrain.from.' + v) })), s.cut.from, (v) => { s.outline = []; s.cut.from = v; drawSketch(); render(); }, { inline: '', title: t('model.edit.cutterrain.from.tip'), 'data-model-tools-cut-from': '' }),
          optionalNumber(t('model.edit.cutterrain.level'), s.cut, 'level', { title: t('model.edit.cutterrain.level.tip'), 'data-model-tools-cut-level': '' }),
          ...cutBandFields()];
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
          return [basic.select(t('model.edit.propertyline.kind'), PLOT_KINDS.map((v) => ({ value: v, label: t('model.edit.propertyline.kind.' + v) })), p.kind, (v) => { p.kind = v; }, { inline: '', 'data-model-tools-plot-kind': '' }),
            textField(t('model.edit.propertyline.land_id'), p, 'land_id', { title: t('model.edit.propertyline.land_id.tip'), 'data-model-tools-plot-land': '' }),
            textField(t('model.edit.propertyline.name'), p, 'name', { 'data-model-tools-plot-name': '' })];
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
        if (s.tool === 'propertyline') return s.chain.length >= 3 ? 'model.edit.propertyline.close' : s.chain.length ? 'model.edit.propertyline.next' : 'model.edit.propertyline.first';
        if (s.tool === 'cutterrain') {
          if (!terrainsNow().length) return 'model.edit.cutterrain.none';
          if (!chosenTerrain()) return 'model.edit.cutterrain.choose';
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
        return [
          basic.select(t('model.edit.part.profile'), PROFILES[kind].map((v) => ({ value: v, label: t('model.edit.part.profile.' + v) })), o.profile, (v) => { o.profile = v; render(); }, Object.assign({ inline: '' }, attr('profile', true))),
          ...(o.profile === 'circle' ? [num(t('model.edit.part.radius'), o.radius, attr('radius'), (v) => { o.radius = v; })]
            : [num(t('model.edit.part.x'), o.x, attr('x', true), (v) => { o.x = v; }), num(t('model.edit.part.y'), o.y, attr('y', true), (v) => { o.y = v; })]),
          ...(o.profile === 'i' ? [num(t('model.edit.part.wall'), o.wall, Object.assign({ step: '0.001' }, attr('wall', true)), (v) => { o.wall = v; }),
            num(t('model.edit.part.flange'), o.flange, Object.assign({ step: '0.001' }, attr('flange', true)), (v) => { o.flange = v; }),
            textField(t('model.edit.part.section'), o, 'section', attr('section', true))] : []),
        ];
      }
      /** Balk's fields: the class (a beam or a stud), its PredefinedType, the profile, the height of its centre line above the storey and its name. */
      function beamFields() {
        const o = s.beam;
        return [
          basic.select(t('model.edit.beam.class'), Object.keys(BEAM_KINDS).map((v) => ({ value: v, label: t('model.edit.beam.class.' + v) })), o.cls, (v) => { o.cls = v; o.predefined = ''; render(); }, { inline: '', title: t('model.edit.beam.class.tip'), 'data-model-tools-beam': 'cls' }),
          basic.select(t('model.edit.part.predefined'), [{ value: '', label: t('model.edit.part.predefined.none') }].concat(BEAM_KINDS[o.cls].map((v) => ({ value: v, label: t('model.edit.part.predefined.' + v) }))), o.predefined, (v) => { o.predefined = v; }, { inline: '', title: t('model.edit.part.predefined.tip'), 'data-model-tools-beam': 'predefined' }),
          ...profileFields('beam'),
          num(t('model.edit.beam.z'), o.z, { 'data-model-tools-beam': 'z', title: t('model.edit.beam.z.tip') }, (v) => { o.z = v; }, 'signed'),
          textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-beam': 'name' }),
        ];
      }
      /** Pelare's fields: the class (a column or a standing stud), the profile, its turn in degrees, its height and its name. */
      function columnFields() {
        const o = s.column;
        return [
          basic.select(t('model.edit.column.class'), Object.keys(COLUMN_CLASSES).map((v) => ({ value: v, label: t('model.edit.column.class.' + v) })), o.cls, (v) => { Object.assign(o, { cls: v, profile: 'rectangle' }, COLUMN_CLASSES[v]); render(); }, { inline: '', title: t('model.edit.column.class.tip'), 'data-model-tools-column': 'cls' }),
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
        return [kind,
          o.kind === 'angle' ? num(t('model.edit.slope.angle'), o.angle, { step: '0.5', 'data-model-tools-slope': 'angle', title: t('model.edit.slope.angle.tip') }, (v) => { o.angle = v; })
            : num(t('model.edit.slope.rise'), o.rise, { step: '0.01', 'data-model-tools-slope': 'rise', title: t('model.edit.slope.rise.tip') }, (v) => { o.rise = v; }),
          basic.select(t('model.edit.direction'), ['pick', 'angle'].map((v) => ({ value: v, label: t('model.edit.direction.' + v) })), o.dir, (v) => { o.dir = v; s.aim = null; s.base = null; render(); }, { inline: '', title: t('model.edit.slope.direction.tip'), 'data-model-tools-slope': 'dir' }),
          o.dir === 'angle' ? num(t('model.edit.direction.degrees'), o.direction, { step: '15', 'data-model-tools-slope': 'direction', title: t('model.edit.slope.degrees.tip') }, (v) => { o.direction = v; }, 'signed') : null];
      }
      /**
       * Tak's fields (core 1.38.0): its shape, pitch, overhang, thickness (without a type), eaves height above the storey (empty: on
       * the walls) and, for a gable or shed roof, its direction: the core's own, pointed out or typed; and its name. @param {boolean} typed
       */
      function roofFields(typed) {
        const r = s.roof;
        return [
          basic.select(t('model.edit.roof.shape'), ROOF_SHAPES.map((v) => ({ value: v, label: t('model.edit.roof.shape.' + v) })), r.shape, (v) => { r.shape = v; if (v === 'shed' && r.pitch === 30) r.pitch = 10; s.aim = null; s.base = null; render(); }, { inline: '', title: t('model.edit.roof.shape.tip'), 'data-model-tools-roof': 'shape' }),
          r.shape !== 'flat' ? num(t('model.edit.roof.pitch'), r.pitch, { step: '5', 'data-model-tools-roof': 'pitch', title: t('model.edit.roof.pitch.tip') }, (v) => { if (v <= 75) r.pitch = v; }) : null,
          num(t('model.edit.roof.overhang'), r.overhang, { 'data-model-tools-roof': 'overhang', title: t('model.edit.roof.overhang.tip') }, (v) => { r.overhang = v; }, true),
          typed ? null : num(t('model.edit.thickness'), r.thickness, { 'data-model-tools-roof': 'thickness' }, (v) => { r.thickness = v; }),
          optionalNumber(t('model.edit.roof.base'), r, 'base', { title: t('model.edit.roof.base.tip'), 'data-model-tools-roof': 'base' }),
          dirOf() ? basic.select(t('model.edit.direction'), ROOF_DIRS.map((v) => ({ value: v, label: t('model.edit.direction.' + v) })), r.dir, (v) => { r.dir = v; s.aim = null; s.base = null; render(); }, { inline: '', title: t('model.edit.roof.direction.tip.' + r.shape), 'data-model-tools-roof': 'dir' }) : null,
          dirOf() && r.dir === 'angle' ? num(t('model.edit.direction.degrees'), r.direction, { step: '15', 'data-model-tools-roof': 'direction', title: t('model.edit.roof.degrees.tip') }, (v) => { r.direction = v; }, 'signed') : null,
          textField(t('model.edit.part.name'), r, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-roof': 'name' }),
        ];
      }
      /**
       * Trappa's fields (core 1.38.0): straight or turning, its width, its rise (empty: up to the storey above), the highest riser it
       * may have, a landing at the top, a railing along it on one or both sides with its height and inset, and its name.
       */
      function stairFields() {
        const o = s.stair;
        return [
          basic.select(t('model.edit.stair.turn'), STAIR_TURNS.map((v) => ({ value: v, label: t('model.edit.stair.turn.' + v) })), o.turn, (v) => { o.turn = v; render(); }, { inline: '', title: t('model.edit.stair.turn.tip'), 'data-model-tools-stair': 'turn' }),
          num(t('model.edit.stair.width'), o.width, { 'data-model-tools-stair': 'width' }, (v) => { o.width = v; }),
          optionalNumber(t('model.edit.stair.rise'), o, 'rise', { title: t('model.edit.stair.rise.tip'), 'data-model-tools-stair': 'rise' }),
          num(t('model.edit.stair.max'), o.max, { step: '0.005', 'data-model-tools-stair': 'max', title: t('model.edit.stair.max.tip') }, (v) => { o.max = v; }),
          optionalNumber(t('model.edit.stair.landing'), o, 'landing', { title: t('model.edit.stair.landing.tip'), 'data-model-tools-stair': 'landing' }),
          basic.select(t('model.edit.stair.rail'), STAIR_RAILS.map((v) => ({ value: v, label: t('model.edit.stair.rail.' + v) })), o.rail, (v) => { o.rail = v; render(); }, { inline: '', title: t('model.edit.stair.rail.tip'), 'data-model-tools-stair': 'rail' }),
          o.rail !== 'none' ? num(t('model.edit.stair.railheight'), o.railHeight, { 'data-model-tools-stair': 'railheight', title: t('model.edit.stair.railheight.tip') }, (v) => { o.railHeight = v; }) : null,
          o.rail !== 'none' ? num(t('model.edit.stair.inset'), o.inset, { step: '0.01', 'data-model-tools-stair': 'inset', title: t('model.edit.stair.inset.tip') }, (v) => { o.inset = v; }, true) : null,
          textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-stair': 'name' }),
        ];
      }
      /** Räcke's fields: its kind, height, the rail's width, the most between posts, a panel's thickness (empty: none) and its name. */
      function railingFields() {
        const o = s.railing;
        return [
          basic.select(t('model.edit.part.predefined'), RAILING_KINDS.map((v) => ({ value: v, label: t('model.edit.railing.kind.' + v) })), o.predefined, (v) => { o.predefined = v; }, { inline: '', title: t('model.edit.part.predefined.tip'), 'data-model-tools-railing': 'predefined' }),
          num(t('model.edit.height'), o.height, { 'data-model-tools-railing': 'height', title: t('model.edit.railing.height.tip') }, (v) => { o.height = v; }),
          num(t('model.edit.railing.rail'), o.rail, { step: '0.01', 'data-model-tools-railing': 'rail', title: t('model.edit.railing.rail.tip') }, (v) => { o.rail = v; }),
          num(t('model.edit.railing.spacing'), o.spacing, { step: '0.1', 'data-model-tools-railing': 'spacing', title: t('model.edit.railing.spacing.tip') }, (v) => { o.spacing = v; }),
          optionalNumber(t('model.edit.railing.panel'), o, 'panel', { title: t('model.edit.railing.panel.tip'), 'data-model-tools-railing': 'panel' }),
          textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-railing': 'name' }),
        ];
      }
      /** Rum's fields: the number (optional, counting up), the name and the height (empty: up to the next storey). */
      function spaceFields() {
        const r = s.space;
        const height = /** @type {any} */ (h('dm-input', { label: t('model.edit.space.height'), type: 'number', step: '0.05', min: '0.01', value: r.height, inline: '', title: t('model.edit.space.height.tip'), 'data-model-tools-space': 'height' }));
        height.addEventListener('change', () => { const v = String(height.value || '').trim(); if (!v || numberOf(v) > 0) r.height = v; else height.value = r.height; });
        return [
          textField(t('model.edit.space.number'), r, 'number', { title: t('model.edit.space.number.tip'), 'data-model-tools-space': 'number' }),
          textField(t('model.edit.space.name'), r, 'name', { title: t('model.edit.space.name.tip'), 'data-model-tools-space': 'name' }),
          height,
        ];
      }
      /** A number field in metres: above zero, from zero with zero true, or of either sign with zero 'signed' (a wall's base). */
      const num = (label, value, attr, onSet, zero = /** @type {boolean|string} */ (false)) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, type: 'number', step: '0.05', value: String(value), inline: '' }, zero === 'signed' ? {} : { min: zero ? '0' : '0.01' }, attr)));
        input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v) && (zero === 'signed' || v > 0 || (zero && v === 0))) onSet(v); });
        return input;
      };
      /**
       * Egenskaper of a wall or a slab created (ahead of the inspector in phase 3 a): load-bearing and status, which the core writes in IFC's own common set
       * (Pset_WallCommon, Pset_SlabCommon), and for a wall partition (PredefinedType PARTITIONING, not load-bearing); none given
       * is left out. @param {boolean} wall
       */
      function propsArgs(wall) {
        const out = {};
        if (s.props.load_bearing) out.load_bearing = s.props.load_bearing === 'true';
        if (s.props.status) out.status = s.props.status;
        if (wall && s.props.partition === 'true') out.partition = true;
        return out;
      }
      /** The selects of Egenskaper for the tool. */
      const propsRow = () => {
        const choose = (key, opts) => basic.select(t('model.edit.props.' + key), opts, s.props[key], (v) => { s.props[key] = v; }, { inline: '', 'data-model-tools-prop': key });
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
      /** Typer (fas 4): the panel of the libraries' types, made the first time it opens and kept, since it reads the files. */
      let types = null;
      function typesPanel() {
        if (!D.has('ui/bearbeta/type-library-panel')) return null;
        if (!types) types = D.require('ui/bearbeta/type-library-panel').create({ datasetId: options.datasetId, marked: () => (options.marked ? options.marked() : []), types: options.types, onFetch: options.onFetch, add: (name, args) => add(name, args) });
        else types.render();
        return types.el;
      }
      /**
       * Ny typ (K1, F574 a): a type of the change set made by hand (ui/bearbeta/type-maker), made the first time it opens and kept; the
       * type made is chosen under Typ for its tool.
       */
      let maker = null;
      function makerPanel() {
        if (!D.has('ui/bearbeta/type-maker')) return null;
        if (!maker) {
          maker = D.require('ui/bearbeta/type-maker').create({ kind: () => (s.tool === 'footing' || CLASSES[s.tool] ? s.tool : 'wall'),
            add: (name, args) => { const out = options.add(name, args) || {}; if (!out.error && options.onChange) options.onChange(); return out; },
            onMade: (kind, ref) => { if (kind in s.types) s.types[kind] = ref; render(); } });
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
      /**
       * Ny våning (K1, F574 a): a storey of the change set (create_storeys_and_grid), named and at an elevation in metres; the tools
       * model on it at once, since the storeys list the change set's own after the model's.
       */
      function addStorey() {
        const name = s.newStorey.name.trim();
        if (!name) { s.error = t('model.edit.storey.noname'); render(); return; }
        // The building the storey goes into, when the model or the change set has more than one (K5); none: the first. A name is
        // refused only where that building has a storey of it already: storeys of two buildings may share one (building/storey).
        const list = buildingsNow();
        const into = list.find((x) => x.value === s.newStorey.building);
        const first = options.buildings && (options.buildings() || []).length ? list[0].label : '';
        const target = into && into.value ? (opsNow().find((op) => op && (op.tool === 'create_building' || op.tool === 'copy_building') && op.ref === into.value) || { name: into.value }).name : first;
        const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
        if (storeys().some((x) => same(x.name, name) && same(x.building || first, target))) { s.error = t('model.edit.storey.twin', { name }); render(); return; }
        if (add('create_storeys_and_grid', Object.assign({ storeys: [{ name, elevation: s.newStorey.elevation }], grid: null }, into && into.value ? { building: into.value } : {}))) {
          finish();
          const made = storeys().find((x) => x.planned && x.name === name && same(x.building || first, target));
          s.storey = made ? keyOf(made) : name; s.storeyOpen = false; s.newStorey = { name: '', elevation: 0, building: s.newStorey.building };
        }
        render();
      }
      const storeyRow = () => {
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.storey.name'), value: s.newStorey.name, inline: '', 'data-model-tools-storey-name': '' }));
        name.addEventListener('change', () => { s.newStorey.name = String(name.value || ''); });
        const buildings = buildingsNow();
        return h('div', { class: 'dm-stack-sm', 'data-model-tools-storey-form': '' },
          h('div', { class: 'dm-row' }, h('h4', { class: 'dm-grow', title: t('model.edit.storey.new.tip'), text: t('model.edit.storey.new') }),
            basic.button({ label: t('common.close'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.storey.close.tip'), 'data-model-tools-storey-new': '', onClick: () => toggleStoreyForm() })),
          h('div', { class: 'dm-row-wrap' }, name,
          buildings.length > 1 ? basic.select(t('model.edit.storey.building'), buildings, buildings.some((x) => x.value === s.newStorey.building) ? s.newStorey.building : '', (v) => { s.newStorey.building = v; }, { inline: '', title: t('model.edit.storey.building.tip'), 'data-model-tools-storey-building': '' }) : null,
          num(t('model.edit.storey.elevation'), s.newStorey.elevation, { 'data-model-tools-storey-elevation': '', title: t('model.edit.storey.elevation.tip') }, (v) => { s.newStorey.elevation = v; }, 'signed'),
          basic.button({ label: t('model.edit.storey.add'), icon: 'plus', size: 'sm', title: t('model.edit.storey.add.tip'), 'data-model-tools-storey-add': '', onClick: addStorey })));
      };
      /** Ny våning's form opened or closed (the storey menu's last item), in the inspector over the tool's options. */
      function toggleStoreyForm() { s.storeyOpen = !s.storeyOpen; render(); if (options.onTool) options.onTool(s.tool); }
      /** A storey chosen in the storey menu: the chain ends, the marked on other storeys go, and the plan follows. @param {string} v */
      function chooseStorey(v) { finish(); s.storey = v; keepToStorey(); render(); if (options.onStorey && storey() && !storey().planned) options.onStorey(keyOf(/** @type {any} */ (storey()))); }
      /**
       * The storey in the view bar (F585 d): a menu of the model's storeys and the change set's own, the one modelled on ticked, and
       * Ny våning; its value (`data-model-tools-storey`) is the storey's key.
       */
      function storeyMenu() {
        const list = storeys();
        const now = storey() ? keyOf(storey()) : s.storey;
        const label = list.length ? t('model.edit.storey.now', { name: now }) : t('model.edit.nostorey.short');
        const btn = /** @type {any} */ (h('dm-menu-button', { label, icon: 'layers', 'icon-only': true, size: 'sm', variant: 'ghost', title: label, 'data-model-tools-storey': now || '', 'data-bar-overflow': '' }));
        btn.items = () => list.map((x) => ({ id: keyOf(x), label: x.planned ? t('model.edit.storey.planned', { name: keyOf(x) }) : keyOf(x), icon: 'layers', checked: keyOf(x) === now, onSelect: () => chooseStorey(keyOf(x)) }))
          .concat(list.length ? [{ separator: true, label: '' }] : [], [{ id: 'new', label: t('model.edit.storey.new'), icon: 'plus', tip: t('model.edit.storey.new.tip'), checked: s.storeyOpen, onSelect: toggleStoreyForm }]);
        return btn;
      }
      /** The change set's types of a kind (define_type steps), for Typ: wall, slab, door or window. @param {string} kind */
      const typesOf = (kind) => (options.types ? options.types() : []).filter((x) => x && x.kind === kind && x.ref);
      /** A type under Typ: a type of the change set with its ref, a type of the model (`model`, its ref a GlobalId) by its name. @param {any} x */
      const typeLabel = (x) => (x.model ? x.name || x.ref : x.name ? `${x.name} (${x.ref})` : x.ref);
      /** The name of a chosen type whose step left the change set, by tool: once approved, the model's type of that name is chosen. */
      const lost = /** @type {Record<string, string>} */ ({});
      /** The name of the type chosen for each tool, as long as it is listed. */
      const named = /** @type {Record<string, string>} */ ({});
      /** The footing types whose rectangle gives the footings their width and depth (or a library's, which the wheel checks). */
      const footingTypes = () => typesOf('footing').filter((x) => x.profile === 'rectangle' || x.profile === undefined);
      /**
       * Fästning (B-139): on or off (F3), and the kinds that count, as the snap switches of the CAD programs; the reach is REACH_PX
       * pixels whatever the zoom.
       */
      function snapRow() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.edit.snap.title'), icon: 'magnet', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(snapping.on), title: t('model.edit.snap.toggle.tip'), 'data-model-tools-snapping': snapping.on ? 'on' : 'off', 'data-bar-overflow': '' }));
        btn.items = snapItems;
        return btn;
      }
      /** The items of Fästning: all on or off (F3), then each kind, ticked when it counts. */
      function snapItems() {
        return [{ id: 'toggle', label: t(snapping.on ? 'model.edit.snapping.off' : 'model.edit.snapping.on'), icon: 'magnet', hint: t('model.edit.snap.toggle.tip'), onSelect: toggleSnapping }, { separator: true, label: '' }]
          .concat(SNAP_KINDS.map((k) => ({ id: k, label: t('model.edit.snap.kind.' + k), icon: snapping.kinds[k] ? 'check' : 'minus', hint: t('model.edit.snap.kind.' + k + '.tip'), disabled: !snapping.on, onSelect: () => toggleKind(k) })));
      }
      /**
       * The keys that count at the step the tool is at (the card's line under the step, That Open's "Esc to finish"): typing a
       * length, the lock, a chain, an outline, a path, a second point, a measurement, the first point; '' for none.
       */
      function keysKey() {
        if (!s.tool) return '';
        if (s.typed !== '') return 'model.edit.keys.typing.' + s.field;
        if (locking()) return 'model.edit.keys.locked';
        if (s.tool === 'measure') return s.measure.length ? 'model.edit.keys.measure' : 'model.edit.keys.first';
        if ((s.tool === 'wall' || s.tool === 'separator') && s.chain.length) return 'model.edit.keys.chain';
        if ((s.tool === 'railing' || s.tool === 'propertyline') && s.chain.length) return 'model.edit.keys.path';
        if (s.outline.length) return 'model.edit.keys.outline';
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
        if (st && s.tool !== 'measure' && !SITE.includes(s.tool)) out.push(`${t('model.edit.storey')} ${keyOf(st)}`);
        const type = (kind, thickness) => { const n = typable() || kind === 'covering' || kind === 'footing' ? typeNamed(kind) : null; out.push(n ? `${t('model.edit.type')} ${n}` : thickness); };
        switch (s.tool) {
          case 'wall': out.push(t('model.edit.line.' + s.line)); type('wall', choice('model.edit.thickness', s.thickness)); out.push(choice('model.edit.height', s.height)); if (s.bottom) out.push(choice('model.edit.base', s.bottom)); break;
          case 'slab': type('slab', choice('model.edit.thickness', s.slabThickness)); out.push(`${t('model.edit.slope')} ${t('model.edit.slope.kind.' + s.slope.kind).toLowerCase()}`); break;
          case 'roof': out.push(`${t('model.edit.roof.shape')} ${t('model.edit.roof.shape.' + s.roof.shape).toLowerCase()}`); if (s.roof.shape !== 'flat') out.push(choice('model.edit.roof.pitch', s.roof.pitch)); type('roof', choice('model.edit.thickness', s.roof.thickness)); break;
          case 'stair': out.push(t('model.edit.stair.turn.' + s.stair.turn)); out.push(choice('model.edit.stair.width', s.stair.width)); if (s.stair.rail !== 'none') out.push(t('model.edit.stair.rail.' + s.stair.rail)); break;
          case 'railing': out.push(t('model.edit.railing.kind.' + s.railing.predefined)); out.push(choice('model.edit.height', s.railing.height)); break;
          case 'door': case 'window': case 'recess': {
            const o = s.openings[s.tool]; const n = s.tool !== 'recess' ? typeNamed(s.tool) : null;
            out.push(n ? `${t('model.edit.type')} ${n}` : `${i18n.formatNumber(o.width)} × ${i18n.formatNumber(o.height)} m`); out.push(choice('model.edit.opening.sill', o.sill));
            if (s.tool === 'recess') out.push(choice('model.edit.recess.depth', s.recess.depth));
            break;
          }
          case 'beam': out.push(t('model.edit.beam.class.' + s.beam.cls)); out.push(profileType('beam') ? `${t('model.edit.type')} ${typeNamed('beam')}` : t('model.edit.part.profile.' + s.beam.profile)); break;
          case 'column': out.push(t('model.edit.column.class.' + s.column.cls)); out.push(profileType('column') ? `${t('model.edit.type')} ${typeNamed('column')}` : t('model.edit.part.profile.' + s.column.profile)); out.push(choice('model.edit.height', s.column.height)); break;
          case 'footing': type('footing', choice('model.edit.footing.width', s.footing.width)); break;
          case 'covering': out.push(t('model.edit.covering.kind.' + s.covering.kind)); type('covering', choice('model.edit.thickness', s.covering.thickness)); break;
          case 'space': out.push([s.space.number.trim(), s.space.name.trim()].filter(Boolean).join(' ')); break;
          case 'array': out.push(choice('model.edit.array.count', s.array.count)); break;
          case 'copy': if (s.copyAngle) out.push(choice('model.edit.copy.angle', s.copyAngle)); break;
          case 'align': out.push(t('model.edit.align.side.' + s.side)); break;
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
        promptEl.hidden = mounted && !s.tool && !s.error;
        replace(promptEl, h('div', Object.assign({ class: 'dm-model-hint', 'data-model-tools-card': s.tool || 'none', role: 'status', 'aria-live': 'polite' }, picked.length ? { 'data-tip': picked.join(' · ') } : {}),
          s.tool ? h('span', { class: 'dm-model-hint-tool' }, icons.icon(ICONS[s.tool], 14), h('strong', { text: t('model.edit.tool.' + s.tool) })) : null,
          locking() ? h('span', { class: 'dm-model-hint-lock', 'data-model-tools-lock': s.lock.length !== null ? 'length' : 'angle' }, icons.icon('lock', 12), document.createTextNode(lockText())) : null,
          h('span', { class: 'dm-model-hint-step', 'data-model-tools-hint': s.tool || 'none', 'data-model-tools-step': step, text: t(step) }),
          keys ? h('span', { class: 'dm-help', 'data-model-tools-keys': keys, text: t(keys) }) : null,
          picked.length ? h('span', { hidden: true, 'data-model-tools-choices': '', text: picked.join(' · ') }) : null,
          POINTED.includes(s.tool) ? h('span', { class: 'dm-model-hint-typed', 'data-model-tools-typed': '', text: s.typed !== '' ? t('model.edit.typed.hint.' + s.field, { value: s.typed }) : '' }) : null,
          s.tool === 'measure' ? h('span', { class: 'dm-model-hint-measure', 'data-model-tools-measure': '', 'aria-live': 'polite' }) : null,
          s.tool === 'terrain' && s.terrain.note ? h('span', { class: 'dm-warn', 'data-model-tools-terrain-note': '', text: s.terrain.note }) : null,
          dropped > 0 ? h('span', { class: 'dm-help', 'data-model-tools-dropped': String(dropped), text: t('model.edit.marked.dropped', { n: dropped }) }) : null,
          s.error ? h('span', { class: 'dm-error', 'data-model-tools-error': '', text: s.error }) : null,
          POINTED.includes(s.tool) ? h('span', { class: 'dm-model-hint-snap', 'data-model-tools-snap': s.snapped, text: s.snapped ? t('model.edit.snap.' + s.snapped) : '' }) : null));
        showMeasure();
      }
      /** The lock beside the tool's name: the length and the angle locked. */
      function lockText() {
        return [s.lock.length !== null ? `${i18n.formatNumber(s.lock.length)} m` : '', s.lock.angle !== null ? `${i18n.formatNumber(s.lock.angle)}°` : ''].filter(Boolean).join(' · ');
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
        const acts = options.actions || {};
        if (ACTIONS.includes(name)) {
          const few = name === 'batch' && markedHere().length < 2;
          const off = !acts[name] || few;
          const [label, tip] = ACTION_TEXTS[name];
          return { id: name, label: t(label), icon: ACTION_ICONS[name], hint: t(few && acts[name] ? 'model.edit.action.batch.few' : tip), disabled: off, onSelect: off ? undefined : () => acts[name]() };
        }
        const flat = PLAN_ONLY.includes(name) && inPlan() === false;
        const opens = flat && !!acts.plan && !!storey();
        return { id: name, label: t('model.edit.tool.' + name), icon: s.tool === name ? 'check' : ICONS[name],
          hint: flat ? t(opens ? 'model.edit.planonly.open' : 'model.edit.planonly') : t('model.edit.tool.' + name + '.tip'), disabled: flat && !opens,
          onSelect: flat && !opens ? undefined : () => { if (opens) acts.plan(keyOf(/** @type {any} */ (storey()))); use(name); } };
      }
      /** The key of the text of the step the tool is at now: what to click next (the card's middle line). */
      function stepKey() {
        const hint = SITE.includes(s.tool) ? siteHint() : s.tool === 'array' && s.picked !== null ? (s.base ? 'model.edit.array.to' : 'model.edit.array.from') : s.tool === 'wall' ? (s.line !== 'centre' ? (s.chain.length ? 'model.edit.wall.face.next' : 'model.edit.wall.face.first') : s.chain.length ? 'model.edit.wall.next' : 'model.edit.wall.first') : s.tool === 'move' || s.tool === 'copy' || s.tool === 'array' ? (s.picked === null ? `model.edit.${s.tool}.pick` : s.base ? 'model.edit.move.to' : 'model.edit.move.from') : s.tool === 'rotate' ? (s.picked === null ? 'model.edit.rotate.pick' : !s.base ? 'model.edit.rotate.centre' : !s.ref ? 'model.edit.rotate.from' : 'model.edit.rotate.to') : s.tool === 'mirror' ? (s.picked === null ? 'model.edit.mirror.pick' : s.base ? 'model.edit.mirror.second' : 'model.edit.mirror.first') : s.tool === 'ends' ? (s.picked === null ? 'model.edit.ends.pick' : s.end ? 'model.edit.ends.to' : 'model.edit.ends.which') : WALLS.includes(s.tool) ? wallHint() : s.tool === 'delete' ? 'model.edit.delete.pick' : s.tool === 'measure' ? (s.measure.length ? 'model.edit.measure.next' : 'model.edit.measure.first') : s.tool === 'slab' ? (s.aim ? (s.base ? 'model.edit.slope.aim.second' : 'model.edit.slope.aim.first') : s.outline.length >= 3 ? 'model.edit.slab.close' : s.outline.length ? 'model.edit.slab.next' : 'model.edit.slab.first')
          : s.tool === 'roof' ? (s.aim ? (s.base ? 'model.edit.roof.aim.second' : 'model.edit.roof.aim.first') : s.outline.length >= 3 ? 'model.edit.roof.close' : s.outline.length ? 'model.edit.slab.next' : 'model.edit.roof.first')
          : s.tool === 'stair' ? (s.base ? (s.stair.turn === 'straight' ? 'model.edit.stair.second' : 'model.edit.stair.toward') : 'model.edit.stair.first')
          : s.tool === 'railing' ? (s.chain.length >= 3 ? 'model.edit.railing.close' : s.chain.length ? 'model.edit.railing.next' : 'model.edit.railing.first') : s.tool === 'door' || s.tool === 'window' || s.tool === 'recess' ? 'model.edit.opening.pick' : s.tool === 'assembly' ? 'model.edit.assembly.pick' : s.tool === 'covering' ? 'model.edit.covering.pick.' + (s.covering.kind === 'CLADDING' ? 'wall' : ON_SLAB.includes(s.covering.kind) ? 'slab' : 'space')
          : s.tool === 'slabhole' ? (s.picked === null ? 'model.edit.slabhole.pick' : s.outline.length >= 3 ? 'model.edit.slab.close' : s.outline.length ? 'model.edit.slab.next' : 'model.edit.slab.first')
          : s.tool === 'separator' ? (s.chain.length ? 'model.edit.separator.next' : 'model.edit.separator.first')
          : s.tool === 'totype' ? (s.picked === null ? 'model.edit.totype.pick' : 'model.edit.totype.name')
          : s.tool === 'space' ? 'model.edit.space.pick' : s.tool === 'beam' ? (s.base ? 'model.edit.beam.second' : 'model.edit.beam.first') : s.tool === 'column' ? 'model.edit.column.pick' : 'model.edit.none';
        // Urtag at a position typed says that the position counts, not the click.
        return s.tool === 'recess' && String(recessAt.at).trim() !== '' ? 'model.edit.recess.pick.at' : hint;
      }
      function render() {
        const list = storeys();
        if (!s.storey && list.length) s.storey = keyOf(list[0]);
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
        const toolButton = (name) => basic.button({ label: t('model.edit.tool.' + name), icon: ICONS[name], 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(s.tool === name), title: t('model.edit.tool.' + name + '.tip'), 'data-model-tool': name, 'data-bar-overflow': '', onClick: () => use(name) });
        const toggle = (key, label, icon, tip, attr, onClick) => basic.button({ label: t(label), icon, size: 'sm', variant: 'ghost', pressed: String(!!s[key]), title: t(tip), [attr]: '', onClick: onClick || (() => { s[key] = !s[key]; render(); }) });
        // The tools in the view bar (F585 d, the third round): Bygg and Ändra as menus in named sections, Mät, the tool chosen,
        // Fästning, Klar while a chain or a choice waits, Ångra and Gör om, and the storey; all as symbols with their names in the tips.
        const groupButton = (group, sections) => {
          const names = sections.flatMap(([, list]) => list);
          const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.edit.group.' + group), icon: GROUP_ICONS[group], 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(names.includes(s.tool)), title: t('model.edit.group.' + group + '.tip'), 'data-model-tools-group': group }));
          btn.items = () => sections.flatMap(([key, list]) => [{ id: 'section:' + key, separator: true, label: t(`model.edit.section.${group}.${key}`) }].concat(list.map(menuItem)));
          return btn;
        };
        const waiting = s.chain.length || s.picked !== null || s.measure.length || s.outline.length || ((s.tool === 'beam' || s.tool === 'stair') && s.base) || s.aim;
        replace(strip,
          h('div', { class: 'dm-model-tools-group', role: 'group', 'aria-label': t('model.edit.tools') },
            ...MENUS.map(([group, sections]) => (sections.length > 1 ? groupButton(group, sections) : toolButton(sections[0][1][0]))),
            s.tool && s.tool !== 'measure' ? basic.button({ label: t('model.edit.tool.' + s.tool), icon: ICONS[s.tool], 'icon-only': true, size: 'sm', pressed: 'true', title: t('model.edit.tool.chosen.tip', { tool: t('model.edit.tool.' + s.tool) }), 'data-model-tool': s.tool, 'data-bar-overflow': '', onClick: () => use(s.tool) }) : null,
            snapRow(),
            waiting ? basic.button({ label: t('model.edit.finish'), icon: 'check', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.finish.tip'), 'data-model-tools-finish': '', 'data-bar-overflow': '', onClick: finish }) : null),
          h('div', { class: 'dm-model-tools-group', role: 'group', 'aria-label': t('model.edit.history') },
            basic.button({ label: t('model.edit.undo'), icon: 'undo-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.undo.tip'), 'data-model-tools-undo': '', 'data-bar-overflow': '', onClick: undo }),
            basic.button({ label: t('model.edit.redo'), icon: 'redo-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.redo.tip'), disabled: redone.length ? null : '', 'data-model-tools-redo': '', 'data-bar-overflow': '', onClick: redo }),
            storeyMenu()));
        // The tool's own options in the inspector (F585 d): what it makes and how, the choices used most first and the rest under
        // Fler alternativ (a wall's base, the grid, exact input, its properties and class).
        const wall = s.tool === 'wall';
        const primary = s.tool ? [
          typable() && typesOf(s.tool).length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(typesOf(s.tool).map((x) => ({ value: x.ref, label: typeLabel(x) }))), typed, (v) => { s.types[s.tool] = v; delete lost[s.tool]; render(); }, { inline: '', 'data-model-tools-type': '' }) : null,
          wall && !typed ? num(t('model.edit.thickness'), s.thickness, { 'data-model-tools-thickness': '' }, (v) => { s.thickness = v; }) : null,
          s.tool === 'slab' && !typed ? num(t('model.edit.thickness'), s.slabThickness, { 'data-model-tools-slab-thickness': '' }, (v) => { s.slabThickness = v; }) : null,
          wall ? num(t('model.edit.height'), s.height, { 'data-model-tools-height': '' }, (v) => { s.height = v; }) : null,
          wall ? basic.select(t('model.edit.line'), LINES.map((v) => ({ value: v, label: t('model.edit.line.' + v) })), s.line, (v) => { finish(); s.line = v; render(); }, { inline: '', title: t('model.edit.line.tip'), 'data-model-tools-line': '' }) : null,
          ...(s.tool === 'slab' ? slopeFields() : []),
          ...(s.tool === 'roof' ? roofFields(!!typed) : []),
          ...(s.tool === 'stair' ? stairFields() : []),
          ...(s.tool === 'railing' ? railingFields() : []),
          ...(s.tool === 'door' || s.tool === 'window' || s.tool === 'recess' ? (typed ? ['sill'] : ['width', 'height', 'sill']).map((key) => num(t('model.edit.opening.' + key), s.openings[s.tool][key], { 'data-model-tools-opening': key }, (v) => { s.openings[s.tool][key] = v; }, key === 'sill')) : []),
          s.tool === 'recess' ? num(t('model.edit.recess.depth'), s.recess.depth, { 'data-model-tools-recess-depth': '', title: t('model.edit.recess.depth.tip') }, (v) => { s.recess.depth = v; }) : null,
          s.tool === 'recess' ? basic.select(t('model.edit.recess.side'), ['left', 'right'].map((v) => ({ value: v, label: t('model.edit.recess.side.' + v) })), s.recess.side, (v) => { s.recess.side = v; }, { inline: '', title: t('model.edit.recess.side.tip'), 'data-model-tools-recess-side': '' }) : null,
          s.tool === 'recess' ? recessAtField() : null,
          s.tool === 'recess' ? textField(t('model.edit.recess.name'), recessAt, 'name', { title: t('model.edit.recess.name.tip'), 'data-model-tools-recess-name': '' }) : null,
          s.tool === 'array' ? countField() : null,
          ...(s.tool === 'assembly' ? assemblyFields() : []),
          ...(s.tool === 'covering' ? coveringFields() : []),
          s.tool === 'slabhole' ? num(t('model.edit.slabhole.depth'), s.slabhole.depth, { 'data-model-tools-slabhole-depth': '', title: t('model.edit.slabhole.depth.tip') }, (v) => { s.slabhole.depth = v; render(); }, true) : null,
          s.tool === 'slabhole' && s.slabhole.depth > 0 ? basic.select(t('model.edit.covering.face'), ['top', 'bottom'].map((v) => ({ value: v, label: t('model.edit.covering.face.' + v) })), s.slabhole.side, (v) => { s.slabhole.side = v; }, { inline: '', title: t('model.edit.slabhole.side.tip'), 'data-model-tools-slabhole-side': '' }) : null,
          s.tool === 'copy' ? angleField() : null,
          ...(s.tool === 'totype' ? typeFields() : []),
          ...(s.tool === 'space' ? spaceFields() : []),
          ...(s.tool === 'beam' ? beamFields() : []),
          ...(s.tool === 'column' ? columnFields() : []),
          ...(SITE.includes(s.tool) ? siteFields() : []),
          s.tool === 'align' ? basic.select(t('model.edit.align.side'), ['left', 'centre', 'right'].map((v) => ({ value: v, label: t('model.edit.align.side.' + v) })), s.side, (v) => { s.side = v; }, { inline: '', 'data-model-tools-side': '' }) : null,
          s.tool === 'footing' && footingTypes().length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(footingTypes().map((x) => ({ value: x.ref, label: typeLabel(x) }))), s.types.footing, (v) => { s.types.footing = v; delete lost.footing; render(); }, { inline: '', 'data-model-tools-type': '' }) : null,
          ...(s.tool === 'footing' && !s.types.footing ? ['width', 'depth'].map((key) => num(t('model.edit.footing.' + key), s.footing[key], { 'data-model-tools-footing': key }, (v) => { s.footing[key] = v; })) : []),
        ].filter(Boolean) : [];
        const exact = s.exact && POINTED.includes(s.tool) && (!(TRANSFORMS.includes(s.tool) || s.tool === 'ends' || s.tool === 'split') || s.picked !== null);
        const more = s.tool ? [
          wall ? num(t('model.edit.base'), s.bottom, { 'data-model-tools-base': '', title: t('model.edit.base.tip') }, (v) => { s.bottom = v; }, 'signed') : null,
          list.length ? basic.select(t('model.edit.grid'), GRIDS.map((g) => ({ value: String(g), label: i18n.formatNumber(g) + ' m' })), String(s.grid), (v) => { s.grid = Number(v) || 0.1; }, { inline: '', 'data-model-tools-grid': '' }) : null,
          POINTED.includes(s.tool) ? toggle('exact', 'model.edit.exact', 'ruler', 'model.edit.exact.tip', 'data-model-tools-exact-toggle', () => { s.exact = !s.exact; if (s.exact) s.moreOpen = true; render(); }) : null,
          exact ? exactRow() : null,
          s.tool === 'wall' || s.tool === 'slab' ? toggle('propsOpen', 'model.edit.props', 'list', 'model.edit.props.tip', 'data-model-tools-props-toggle') : null,
          (s.tool === 'wall' || s.tool === 'slab') && s.propsOpen ? propsRow() : null,
          CLASSES[s.tool] ? toggle('clsOpen', 'model.edit.class', 'tag', 'model.edit.class.tip', 'data-model-tools-class-toggle') : null,
          CLASSES[s.tool] && s.clsOpen ? h('div', { class: 'dm-model-tool-fields' }, clsField('system'), clsField('code'), clsField('name')) : null,
        ].filter(Boolean) : [];
        optionsEl.hidden = !s.tool;
        let moreEl = null;
        if (more.length) {
          moreEl = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-model-tools-more': '', open: s.moreOpen ? true : null }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-model-tool-fields' }, ...more)));
          moreEl.addEventListener('toggle', () => { s.moreOpen = moreEl.open; });
        }
        replace(optionsEl, s.tool ? h('div', { class: 'dm-model-tool-fields', 'data-model-tools-fields': s.tool }, ...primary) : null, moreEl);
        explain(optionsEl);
        // The line at the bottom of the view (F585 d): the tool, what to do now, the keys that count, the lock and the length.
        showCard();
        // The tool's head in the inspector: what it makes on which storey ("Ny vägg · Plan 1"), and the IFC class it creates.
        const st = storey();
        const heading = s.tool ? h('h4', { class: 'dm-model-tool-heading', 'data-model-tools-heading': s.tool, title: t('model.edit.tool.' + s.tool + '.tip'),
          text: [t(CLASSES[s.tool] ? 'model.edit.new.' + s.tool : 'model.edit.tool.' + s.tool), st && s.tool !== 'measure' && !SITE.includes(s.tool) ? keyOf(st) : ''].filter(Boolean).join(' · ') }) : null;
        const creates = CLASSES[s.tool] ? h('p', { class: 'dm-help dm-xs', 'data-model-tools-creates': classNow(), text: createsText() }) : null;
        // The model's types, the types made and the templates, wherever the view puts them (the inspector's Klass och egenskaper).
        replace(libraryEl,
          h('div', { class: 'dm-row-wrap' },
            options.types ? toggle('makerOpen', 'model.typemaker.open', 'layers', 'model.typemaker.open.tip', 'data-model-tools-maker-toggle') : null,
            options.datasetId ? toggle('typesOpen', 'model.types.open', 'package', 'model.types.open.tip', 'data-model-tools-types-toggle') : null,
            toggle('templatesOpen', 'model.psettemplate.open', 'list-checks', 'model.psettemplate.open.tip', 'data-model-tools-templates-toggle', () => { s.templatesOpen = !s.templatesOpen; if (s.templatesOpen && templates) void templates.load(); render(); })),
          s.makerOpen ? makerPanel() : null,
          s.typesOpen ? typesPanel() : null,
          s.templatesOpen ? templatesPanel() : null);
        const storeyForm = s.storeyOpen ? storeyRow() : null;
        // Mounted, the strip is the view bar's and the line the view's; else all in one (a test, a page without the view's pane).
        if (mounted) replace(el, heading, creates, optionsEl, storeyForm);
        else replace(el, strip, heading, creates, optionsEl, promptEl, storeyForm, libraryEl);
        showMeasure();
      }
      /** Models on the storey given (the one the plan view shows); the chain drawn on another storey ends. @param {string} name */
      function setStorey(name) { if (!name || name === s.storey || (storey() && keyOf(storey()) === name && s.storey)) return; finish(); s.storey = name; keepToStorey(); render(); }
      /** The storey's plan was read anew (another version, a preview): its segments are read again for snapping in 3D. */
      function replanned() { planSegments = null; }
      /**
       * Puts the line that says what to do next at the bottom of the view's pane (F585 d); the view bar takes the strip and the
       * inspector `el` and `library`. @param {HTMLElement} pane
       */
      function mount(pane) {
        if (!pane) return;
        mounted = true;
        // Just above the view's bar while it lies in the pane; at the pane's foot when the bar went to the shell's tool row.
        pane.insertBefore(promptEl, pane.querySelector(':scope > dm-view-bar'));
        render();
      }
      function destroy() { const view = options.handle(); if (view && view.setTool) view.setTool(null); mark.remove(); if (mounted) { promptEl.remove(); strip.remove(); } }
      render();
      return { el, strip, options: optionsEl, prompt: promptEl, library: libraryEl, find, mount, state: s, use, grab, finish, attach, destroy, tool, render, setStorey, replanned, undo, redo, measureLines, snapping, toggleSnapping, toggleKind, menuItem, storeyMenu,
        /** Whether the tools have something for the inspector's top: a tool chosen, or Ny våning's form. */
        active: () => !!s.tool || s.storeyOpen };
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
      for (const op of ops || []) {
        if (!op || op.tool !== 'create_storeys_and_grid') continue;
        // A storey of a building the change set makes (K5) lies in that building's plane: at its place, turned with it.
        const b = op.building !== undefined && op.building !== null ? (ops || []).find((x) => x && (x.tool === 'create_building' || x.tool === 'copy_building') && (x.ref === op.building || x.name === op.building)) : null;
        // The building by its name: the change set's own, a building of the model named, or the first (`first`, when known).
        const into = b ? b.name : typeof op.building === 'string' && !/^new-\d+$/.test(op.building) ? op.building : first || '';
        for (const x of op.storeys || []) {
          if (!x || !x.name || out.some((y) => y && y.name === x.name && home(y) === String(into).trim().toLowerCase())) continue;
          const elevation = Number(x.elevation) || 0;
          const frame = b ? { origin: [Number(b.at && b.at[0]) || 0, Number(b.at && b.at[1]) || 0, (Number(b.elevation) || 0) + elevation], angle: (Number(b.rotation) || 0) * Math.PI / 180 } : null;
          out.push(Object.assign({ name: x.name, elevation, planned: true }, frame ? { frame } : {}, into ? { building: into } : {}));
        }
      }
      return out;
    }

    return { create, withPlanned, storeyKey, bodySpan, snap, axisOfFace, terrainArgs, terrainArea, LINES, MENUS, GROUPS, ACTIONS, PLAN_ONLY, SITE, ICONS, onPlane, frameOf, toStorey, fromStorey, turnOf, TOOLS, REACH, REACH_PX, RANK, CLASSES, SNAP_KINDS, SNAP_KEY };
  });
})();
