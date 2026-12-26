// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lines of roads and railways for ai/write-tools (core 1.62.0, P-82 and P-83): create_alignment and edit_alignment by their design
 * parameters, set_stationing, set_line_events (where the crossfall and the width change, and the road's edges), create_surface_feature (a marking on a road), create_pavement (a road's courses as one), create_surface_layer (a course or a kerb under a surface of triangles) and edit_surface_layer (another surface or thickness for one), mark_junction (where a junction lies on its lines), split_along (what is swept along a line cut into stretches), place_along, a profile swept along an alignment (create_element's shape.alignment) and
 * compute_space_boundaries; since core 1.65.0 grade_terrain, the ground formed along an alignment or a path. An alignment is named by its name, ref, id or GlobalId. A call is checked as far as it can be without the
 * model: what the segments may hold, and that profile and cant end where the line does; the rest is the core's to check.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-lines', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    const { LIMITS } = catalogue;
    const PLAN = ['line', 'arc', 'clothoid', 'bloss', 'cosine', 'sine', 'helmert', 'viennese'];
    const PROFILE = ['gradient', 'parabola', 'arc'];
    const CANT = ['constant', 'linear', 'bloss', 'cosine', 'sine', 'helmert', 'viennese'];
    const FOLLOWS = ['plan', 'profile', 'cant'];
    /** IfcPavementTypeEnum in IFC 4.3. */
    const PAVEMENTS = ['FLEXIBLE', 'RIGID', 'USERDEFINED', 'NOTDEFINED'];
    /** IfcSurfaceFeatureTypeEnum in IFC 4.3. */
    const FEATURES = ['DEFECT', 'HATCHMARKING', 'LINEMARKING', 'MARK', 'NONSKIDSURFACING', 'PAVEMENTSURFACEMARKING', 'RUMBLESTRIP', 'SYMBOLMARKING', 'TAG', 'TRANSVERSERUMBLESTRIP', 'TREATMENT', 'USERDEFINED', 'NOTDEFINED'];
    /** The fields of these steps that name an element, beside write-tools' own. */
    const NAMING = ['alignment', 'part'];
    /** What is made of parts, so that no surface is its shape, and the most lines a junction is marked on (the core's MAX_JUNCTION_LINES). */
    const WHOLES = ['IfcStair', 'IfcRamp', 'IfcCurtainWall', 'IfcPavement']; const JUNCTION_LINES = 20;

    /** @param {any} h ai/write-tools' helpers: given, finite, number, point, text, idOrRef, idList, stepOf, fmt */
    function create(h) {
      const { given, finite, number, point, corner, text, fmt } = h;
      const t = (k, p) => D.t(k, p);
      const put = (op, more) => { for (const [k, v] of Object.entries(more)) if (v !== null && v !== undefined) op[k] = v; return op; };
      const plain = (v, where) => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${where} must be an object`); return v; };
      function own(v, keys, where) { const other = Object.keys(v).filter((k) => !keys.includes(k)); if (other.length) throw new Error(`${where} has no ${other.join(', ')}; it takes ${keys.join(', ')}`); }

      /** The alignment a step names. @param {any} cs @param {any} v @param {string} key */
      function line(cs, v, key) {
        if (!given(v)) throw new Error(`${key} is required: the alignment's name, ref, id or GlobalId`);
        if (Number.isInteger(v) && v > 0) return v;
        const name = String(v).trim();
        if (!name) throw new Error(`${key} is required: the alignment's name, ref, id or GlobalId`);
        if (!/^new-\d+$/.test(name)) return name;
        const made = h.stepOf(cs, h.idOrRef(cs, name, key));
        if (made && made.tool !== 'create_alignment') throw new Error(`${key} must name an alignment; ${name} is made by ${made.tool}`);
        return name;
      }
      /** A segment's length; null only for the last of the profile or the cant. */
      function lengthOf(g, where, open) {
        if (!given(g.length) && open) return null;
        if (!finite(g.length) || g.length < 0.001 || g.length > LIMITS.max_alignment_length) throw new Error(`${where}: length must be 0.001 to ${LIMITS.max_alignment_length} m${open ? ', or null for the rest of the line' : ''}`);
        return g.length;
      }
      /** A surface of triangles as the core's top_surface takes it: seen from above none stands upright and none folds back over the next. @param {any} v */
      function surface(v) {
        if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => k !== 'points' && k !== 'triangles') || !Array.isArray(v.points) || !Array.isArray(v.triangles)) throw new Error('surface must be {points: [[x, y, z]], triangles: [[i, j, k]]}');
        if (v.points.length < 3 || !v.triangles.length) throw new Error('a surface needs at least three points and one triangle');
        if (v.points.length > LIMITS.max_mesh_points || v.triangles.length > LIMITS.max_mesh_triangles) throw new Error(`a surface has at most ${LIMITS.max_mesh_points} points and ${LIMITS.max_mesh_triangles} triangles`);
        const points = v.points.map((/** @type {any} */ p) => { if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error('each point of the surface must be [x, y, z] in metres'); return p.slice(); });
        const key = new Map(); const merged = points.map((/** @type {number[]} */ p) => { const k = p.map((c) => Math.round(c * 1e6)).join(','); if (!key.has(k)) key.set(k, key.size); return key.get(k); }); const ways = new Set();
        const triangles = v.triangles.map((/** @type {any} */ tri) => {
          if (!Array.isArray(tri) || tri.length !== 3 || !tri.every((i) => Number.isInteger(i) && i >= 0 && i < points.length)) throw new Error(`each triangle must be [i, j, k], three indices of points from 0 to ${points.length - 1}`);
          const [p, q, r] = tri.map((i) => points[i]); const turn = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
          if (Math.abs(turn) < 1e-8) throw new Error(`triangle [${tri.join(', ')}] of the surface has no area seen from above`);
          const m = (turn > 0 ? tri : [tri[0], tri[2], tri[1]]).map((i) => merged[i]);
          for (let k = 0; k < 3; k++) { const way = `${m[k]}-${m[(k + 1) % 3]}`; if (ways.has(way)) throw new Error(`the surface folds back over itself, or more than two triangles meet, at triangle [${tri.join(', ')}]`); ways.add(way); }
          return tri.slice();
        });
        return { points, triangles };
      }
      /** A surface feature's faces: rings of corners [x, y, z]. @param {any} v */
      function faces(v) {
        if (!Array.isArray(v) || !v.length || v.length > LIMITS.max_feature_faces) throw new Error(`faces is a list of 1 to ${LIMITS.max_feature_faces} faces, each a list of corners [x, y, z] in metres`);
        return v.map((/** @type {any} */ f, /** @type {number} */ i) => {
          if (!Array.isArray(f) || f.length < 3 || f.length > LIMITS.max_outline) throw new Error(`face ${i + 1} must be 3 to ${LIMITS.max_outline} corners [x, y, z] in metres`);
          return f.map((/** @type {any} */ p) => { if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error(`face ${i + 1} must have corners [x, y, z] in metres`); return p.slice(); });
        });
      }
      /** The ground across a line for grade_terrain: points [x, y] apart across it. @param {any} v @param {string} what */
      function ground(v, what) {
        if (!(Array.isArray(v) && v.length >= 2 && v.length <= LIMITS.max_terrain_section && v.every((/** @type {any} */ p) => Array.isArray(p) && p.length === 2 && p.every(finite)))) throw new Error(`${what} must be 2 to ${LIMITS.max_terrain_section} points [x, y], metres to the left of the line and over it`);
        const across = v.map((/** @type {number[]} */ p) => p[0]).sort((/** @type {number} */ x, /** @type {number} */ y) => x - y);
        if (across.some((/** @type {number} */ x, /** @type {number} */ i) => i && x - across[i - 1] < 0.01)) throw new Error(`the points of ${what} lie at least 0.01 m apart across the line: the ground has one height at each place`);
        return v.map((/** @type {number[]} */ p) => p.slice());
      }
      /** grade_terrain's sections (catalogue 1.103.0): the ground at each distance, as many points in each. @param {any} a the step */
      function grounds(a) {
        if (given(a.from) || given(a.to)) throw new Error('the first and the last of sections say where the stretch begins and ends; leave from and to null');
        if (!Array.isArray(a.sections) || a.sections.length < 2 || a.sections.length > LIMITS.max_cross_sections) throw new Error(`sections must be 2 to ${LIMITS.max_cross_sections} of {distance, outline}`);
        let before = -Infinity; let count = 0;
        return a.sections.map((/** @type {any} */ x, /** @type {number} */ i) => {
          const where = `sections[${i}]`; plain(x, where); own(x, ['distance', 'outline'], where);
          if (!finite(x.distance) || x.distance < 0) throw new Error(`${where}.distance is required: metres along the line from its start`);
          if (x.distance - before < 0.01) throw new Error(`${where} lies at ${fmt(x.distance)} m: each section must lie at least 0.01 m further along the line than the one before`);
          before = x.distance; const outline = ground(x.outline, `${where}.outline`); count = count || outline.length;
          if (outline.length !== count) throw new Error(`${where} has ${outline.length} points and the first one ${count}: every section needs as many`);
          return { distance: x.distance, outline };
        });
      }
      function list(v, key, kinds, most, one) {
        if (!Array.isArray(v)) throw new Error(`${key} must be a list of segments`);
        if (v.length > most) throw new Error(`an alignment takes at most ${most} segments in ${key}`);
        return v.map((g, i) => {
          const where = `${key} segment ${i + 1}`; plain(g, where);
          const type = String(g.type || '').trim().toLowerCase();
          if (!kinds.includes(type)) throw new Error(`${where}: type must be ${kinds.join(', ')}`);
          return one(g, type, where, i === v.length - 1);
        });
      }
      const plan = (v) => list(v, 'horizontal', PLAN, LIMITS.max_alignment_segments, (g, type, where) => {
        own(g, ['type', 'length', 'start_radius', 'end_radius', 'gravity_height', 'turn'], where);
        const out = { type, length: lengthOf(g, where, false) };
        for (const key of ['start_radius', 'end_radius']) if (given(g[key])) {
          if (!finite(g[key]) || Math.abs(g[key]) < LIMITS.min_alignment_radius) throw new Error(`${where}: ${key} must be at least ${LIMITS.min_alignment_radius} m, positive to the left and negative to the right, or null for straight`);
          out[key] = g[key];
        }
        const [a, b] = [out.start_radius, out.end_radius];
        if (type === 'line' && (a || b)) throw new Error(`${where}: a line has no radius`);
        if (type === 'arc' && ((!a && !b) || (a && b && a !== b))) throw new Error(`${where}: an arc has one radius: give start_radius`);
        if (type !== 'line' && type !== 'arc' && (a || 0) === (b || 0)) throw new Error(`${where}: a transition goes from one radius to another, null for straight`);
        if (given(g.gravity_height)) { if (type !== 'viennese') throw new Error(`${where}: gravity_height is for a viennese bend`); out.gravity_height = number(g, 'gravity_height'); }
        if (given(g.turn) && g.turn !== 0) {
          if (!finite(g.turn) || Math.abs(g.turn) > 180) throw new Error(`${where}: turn is degrees to the left of the way the segment before ended, -180 to 180, or null for none`);
          if (where === 'horizontal segment 1') throw new Error(`${where}: a turn is between two segments; direction is the way the first one goes`);
          out.turn = g.turn;
        }
        return out;
      });
      function profile(v) {
        let before = /** @type {number|null} */ (null);
        return list(v, 'vertical', PROFILE, LIMITS.max_alignment_segments, (g, type, where, last) => {
          own(g, ['type', 'length', 'start_gradient', 'end_gradient'], where);
          const out = { type, length: lengthOf(g, where, last) };
          for (const key of ['start_gradient', 'end_gradient']) if (given(g[key])) {
            if (!finite(g[key]) || Math.abs(g[key]) > 1) throw new Error(`${where}: ${key} is a ratio, 0.02 for two per cent up, and at most 1`);
            out[key] = g[key];
          }
          const from = given(out.start_gradient) ? out.start_gradient : before;
          if (from === null) throw new Error(`${where}: start_gradient is required, a ratio such as 0.02 for two per cent up`);
          if (type === 'gradient' && given(out.end_gradient) && out.end_gradient !== from) throw new Error(`${where}: a gradient is the same at both ends; a parabola or an arc goes from one to another`);
          if (type !== 'gradient' && (!given(out.end_gradient) || out.end_gradient === from)) throw new Error(`${where}: ${type} goes from one gradient to another: give end_gradient`);
          before = type === 'gradient' ? from : out.end_gradient;
          return out;
        });
      }
      function cant(v) {
        const was = { left: 0, right: 0 };
        return list(v, 'cant', CANT, LIMITS.max_alignment_segments, (g, type, where, last) => {
          own(g, ['type', 'length', 'left', 'right'], where);
          const out = { type, length: lengthOf(g, where, last) }; let moves = false;
          for (const side of ['left', 'right']) {
            if (!given(g[side])) continue;
            if (!Array.isArray(g[side]) || g[side].length !== 2 || !g[side].every(finite)) throw new Error(`${where}: ${side} must be [start, end], the rail's height over the line in metres, or null for as before`);
            if (type === 'constant' && g[side][0] !== g[side][1]) throw new Error(`${where}: a constant cant is the same at both ends`);
            moves = moves || g[side][0] !== g[side][1]; was[side] = g[side][1]; out[side] = g[side].slice();
          }
          if (type !== 'constant' && !moves) throw new Error(`${where}: a transition of the cant changes left or right`);
          return out;
        });
      }
      const sum = (rows) => rows.reduce((a, g) => a + (g.length || 0), 0);
      /** Profile and cant end where the line in plan does, when all are given. */
      function fits(rows, key, length) {
        const used = sum(rows); const open = rows.length && rows[rows.length - 1].length === null;
        if (rows.length && (open ? used > length - 0.001 : Math.abs(used - length) > 0.01)) throw new Error(`${key} is ${fmt(used)} m long and the line in plan ${fmt(length)} m; let them end together, with length null for the last segment, which then takes the rest`);
      }
      /** The line's own fields, those given. @param {any} a @param {boolean} fresh a new alignment */
      function parts(a, fresh) {
        const op = put({}, { start: given(a.start) ? point(a.start, 'start') : null, direction: number(a, 'direction', { unit: 'degrees' }), horizontal: given(a.horizontal) ? plan(a.horizontal) : null,
          start_height: number(a, 'start_height'), vertical: given(a.vertical) ? profile(a.vertical) : null, cant: given(a.cant) ? cant(a.cant) : null, rail_head_distance: number(a, 'rail_head_distance', { positive: true }) });
        if (op.horizontal && !op.horizontal.length) throw new Error('horizontal needs at least one segment');
        if (op.horizontal) for (const key of ['vertical', 'cant']) if (op[key]) fits(op[key], key, sum(op.horizontal));
        if (fresh) {
          if (given(op.start_height) && !(op.vertical && op.vertical.length)) throw new Error('start_height goes with vertical, the segments in profile');
          if (op.cant && op.cant.length && !(op.vertical && op.vertical.length)) throw new Error('a cant needs the profile too: give vertical');
          if (op.cant && op.cant.length && !op.rail_head_distance) throw new Error('rail_head_distance is required with cant: the metres between the middles of the rail heads, 1.5 on standard gauge');
        }
        return op;
      }

      /** shape.alignment.sections (catalogue 1.98.0): the polygon at each distance, as many corners in each, in the same order, with arcs and holes (1.104.0); edit_sections' too. @param {any} v shape.alignment, or the step @param {string} [key] */
      function sections(v, key = 'shape.alignment.sections') {
        if (given(v.from) || given(v.to)) throw new Error(`the first and the last of ${key} say where the shape begins and ends; leave from and to null`);
        if (!Array.isArray(v.sections) || v.sections.length < 2 || v.sections.length > LIMITS.max_cross_sections) throw new Error(`${key} must be 2 to ${LIMITS.max_cross_sections} of {distance, outline}`);
        let before = -Infinity; let first = /** @type {number[][][]|null} */ (null);
        const ring = (/** @type {any} */ r, /** @type {string} */ where) => { if (!Array.isArray(r) || r.length < 3) throw new Error(`${where} must be at least three [x, y] corners, x to the left of the line and y up`); return r.map((/** @type {any} */ p) => corner(p, where)); };
        return v.sections.map((/** @type {any} */ x, /** @type {number} */ i) => {
          const where = `${key}[${i}]`; plain(x, where); own(x, ['distance', 'outline', 'holes'], where);
          const distance = number(x, 'distance');
          if (distance === null || distance < 0) throw new Error(`${where}.distance is required: metres along the line from its start`);
          if (distance - before < 0.01) throw new Error(`${where} lies at ${fmt(distance)} m: each section must lie at least 0.01 m further along the line than the one before`);
          if (given(x.holes) && (!Array.isArray(x.holes) || x.holes.length > LIMITS.max_section_holes)) throw new Error(`${where}.holes must be at most ${LIMITS.max_section_holes} outlines`);
          const rings = [ring(x.outline, where + '.outline')].concat((x.holes || []).map((/** @type {any} */ r, /** @type {number} */ k) => ring(r, `${where}.holes[${k}]`))); const own1 = first || rings; first = own1;
          if (rings.length !== own1.length) throw new Error(`${where} has ${rings.length - 1} holes and the first one ${own1.length - 1}: every section needs as many, in the same order`);
          rings.forEach((r, k) => {
            const what = k ? `hole ${k} of ${where}` : where; if (r.length !== own1[k].length) throw new Error(`${what} has ${r.length} corners and the first one ${own1[k].length}: every section needs as many, in the same order`);
            if (r.some((p, j) => p.length !== own1[k][j].length)) throw new Error(`${what} has an arc where the first section has a straight side, or the other way round: a side is the same kind all along`);
          });
          before = distance;
          return Object.assign({ distance, outline: rings[0] }, rings.length > 1 ? { holes: rings.slice(1) } : {});
        });
      }
      /** create_element's shape.alignment, on a checked shape of the profile. @param {any} cs @param {any} v @param {any} out the shape */
      function along(cs, v, out) {
        plain(v, 'shape.alignment'); own(v, ['id', 'from', 'to', 'offset_lateral', 'offset_vertical', 'follow', 'sections'], 'shape.alignment');
        const follow = given(v.follow) ? String(v.follow).trim().toLowerCase() : null;
        if (follow && follow !== 'profile' && follow !== 'cant') throw new Error('shape.alignment.follow must be profile (level across) or cant (leaning with the track), or null');
        const from = number(v, 'from'); const to = number(v, 'to');
        if ((from !== null && from < 0) || (to !== null && to <= (from || 0))) throw new Error('shape.alignment.to must be further along the line than from, and from 0 or more');
        out.alignment = { id: line(cs, v.id, 'shape.alignment.id'), from, to, offset_lateral: number(v, 'offset_lateral'), offset_vertical: number(v, 'offset_vertical'), follow };
        if (given(v.sections)) { out.alignment.sections = sections(v); out.outline = null; }
        return out;
      }

      /** What create_surface_layer and edit_surface_layer say of a layer's shape: its surface, an underside of its own, its thickness and its length. @param {any} a */
      function layer(a) {
        const thickness = given(a.thickness) ? number(a, 'thickness') : null; if (thickness !== null && (thickness < 0.001 || thickness > LIMITS.max_depth)) throw new Error(`thickness must be 0.001 to ${LIMITS.max_depth} m`);
        const length = given(a.length) ? number(a, 'length') : null; if (length !== null && !(length > 0)) throw new Error('length must be more than 0 m, or null');
        const top = surface(a.surface); const under = given(a.underside) ? a.underside : null;
        if (under) {
          if (!Array.isArray(under) || under.length !== top.points.length) throw new Error(`underside must have as many points as the surface: ${top.points.length}, not ${Array.isArray(under) ? under.length : 'none'}`);
          for (const [i, p] of under.entries()) { if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) throw new Error('each point of the underside must be [x, y, z] in metres'); if (top.points[i][2] - p[2] < 0.001) throw new Error(`the underside must lie below the surface: its point ${i} does not`); }
        }
        return { surface: top, ...(under ? { underside: under } : {}), thickness, length };
      }

      const BUILD = {
        create_alignment(_cs, a) {
          const name = text(a, 'name', { required: true }).trim();
          if (!name) throw new Error('name is required');
          if (!given(a.start)) throw new Error('start is required: [x, y] of the first point, in the project\'s coordinates');
          if (!given(a.horizontal)) throw new Error('horizontal is required: the segments in plan');
          return put(Object.assign(put({ tool: 'create_alignment', name }, { description: text(a, 'description') }), parts(a, true)), { start_station: number(a, 'start_station') });
        },
        edit_alignment(cs, a) {
          const op = Object.assign(put({ tool: 'edit_alignment', id: line(cs, a.id, 'id') }, { name: text(a, 'name'), description: given(a.description) ? String(a.description).slice(0, 255) : null }), parts(a, false));
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give name, description or a part of the line');
          return op;
        },
        set_stationing(cs, a) {
          if (!Array.isArray(a.referents)) throw new Error('referents must be a list of {distance, station, incoming_station, name, increasing}');
          if (a.referents.length > LIMITS.max_referents) throw new Error(`an alignment takes at most ${LIMITS.max_referents} referents`);
          const referents = a.referents.map((r, i) => {
            const where = `referent ${i + 1}`; plain(r, where); own(r, ['distance', 'station', 'incoming_station', 'name', 'increasing'], where);
            if (!finite(r.distance) || r.distance < 0 || !finite(r.station)) throw new Error(`${where} needs distance, metres along the line from its start, and station, its station in metres`);
            if (given(r.increasing) && typeof r.increasing !== 'boolean') throw new Error('increasing is true, false or null');
            return put({ distance: r.distance, station: r.station }, { incoming_station: number(r, 'incoming_station'), name: text(r, 'name'), increasing: given(r.increasing) ? r.increasing : null });
          });
          const at = referents.map((r) => r.distance).sort((x, y) => x - y);
          if (at.some((d, i) => i && d - at[i - 1] < 1e-3)) throw new Error('two referents stand at the same distance; one with station and incoming_station says that the station jumps');
          return { tool: 'set_stationing', id: line(cs, a.id, 'id'), referents };
        },
        create_surface_feature(cs, a) {
          const name = text(a, 'name'); const kind = String(a.kind || '').trim().toUpperCase();
          if (!name) throw new Error('a surface feature needs a name');
          if (!given(a.element)) throw new Error('element is required: what the feature lies on, its ref, id or GlobalId');
          if (!FEATURES.includes(kind)) throw new Error(`kind must be ${FEATURES.join(', ')}`);
          const type = text(a, 'object_type');
          if (kind === 'USERDEFINED' && !type) throw new Error('kind USERDEFINED needs object_type, which says what it is');
          const drawn = faces(a.faces);
          const length = given(a.length) ? number(a, 'length') : null;
          if (length !== null && !(length > 0)) throw new Error('length must be more than 0 m, or null');
          return { tool: 'create_surface_feature', name, element: h.idOrRef(cs, a.element, 'element'), kind, faces: drawn, length, object_type: type, description: text(a, 'description') };
        },
        edit_surface_feature(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the marking that is drawn anew, its ref, id or GlobalId');
          const id = h.idOrRef(cs, a.id, 'id'); const made = /^new-/.test(String(id)) ? h.stepOf(cs, id) : null;
          if (made && made.tool !== 'create_surface_feature') throw new Error(`${id} is not a surface feature: it is made by ${made.tool}`);
          if (typeof a.name === 'string' && a.name !== '' && !a.name.trim()) throw new Error('name must not be empty; null keeps it');
          const length = given(a.length) ? number(a, 'length') : null; if (length !== null && !(length > 0)) throw new Error('length must be more than 0 m, or null');
          // An empty description takes the old one away, and null keeps it.
          return { tool: 'edit_surface_feature', id, faces: faces(a.faces), length, name: text(a, 'name'), description: typeof a.description === 'string' && !a.description.trim() ? '' : text(a, 'description') };
        },
        edit_sections(cs, a) {
          if (!given(a.id)) throw new Error('id is required: what is swept along the alignment, its ref, id or GlobalId');
          const id = h.idOrRef(cs, a.id, 'id'); const made = /^new-/.test(String(id)) ? h.stepOf(cs, id) : null;
          if (made && made.tool === 'create_pavement') throw new Error(`${id} is a pavement and has no shape of its own: give the sections of each of its courses`);
          if (made && made.tool === 'create_element' && !(made.shape && made.shape.alignment)) throw new Error(`${id} is not swept along an alignment, so it has no sections to change`);
          return { tool: 'edit_sections', id, sections: sections({ sections: a.sections }, 'sections') };
        },
        create_pavement(cs, a) {
          const name = text(a, 'name'); const type = text(a, 'object_type'); const kind = given(a.kind) ? String(a.kind).trim().toUpperCase() : null;
          if (!name) throw new Error('a pavement needs a name');
          if (kind && !PAVEMENTS.includes(kind)) throw new Error(`kind must be ${PAVEMENTS.join(', ')} or null`);
          if (kind === 'USERDEFINED' && !type) throw new Error('kind USERDEFINED needs object_type, which says what it is');
          const ids = h.idList(cs, a.ids);
          for (const id of ids) { const made = /^new-/.test(String(id)) ? h.stepOf(cs, id) : null; if (made && made.ifc_class && made.ifc_class !== 'IfcCourse') throw new Error(`a pavement is made of courses (IfcCourse), and ${id} is ${made.ifc_class}`); }
          return { tool: 'create_pavement', ids, name, kind, object_type: type, description: text(a, 'description') };
        },
        create_surface_layer(cs, a) {
          const type = text(a, 'object_type'); const kind = given(a.predefined_type) ? String(a.predefined_type).trim().toUpperCase() : null; const cls = h.elementClass(a.ifc_class); const name = text(a, 'name');
          if (WHOLES.includes(cls)) throw new Error(`an ${cls} is a whole made of parts; create_surface_layer makes the parts`);
          if (!name) throw new Error('the element needs a name');
          if (kind && !/^[A-Z][A-Z0-9_]*$/.test(kind)) throw new Error('predefined_type must be a value of the class\'s list, such as PAVEMENT, or null');
          if (kind === 'USERDEFINED' && !type) throw new Error('USERDEFINED needs object_type, the name of its kind');
          number(a, 'thickness', { required: true });
          return { tool: 'create_surface_layer', storey: text(a, 'storey'), ifc_class: cls, predefined_type: kind, object_type: type, name, ...layer(a), description: text(a, 'description') };
        },
        edit_surface_layer(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the layer, its ref, id or GlobalId');
          const id = h.idOrRef(cs, a.id, 'id'); const made = /^new-/.test(String(id)) ? h.stepOf(cs, id) : null;
          if (made && made.tool === 'create_pavement') throw new Error(`${id} is a pavement and has no shape of its own: give the surface of each of its courses`);
          if (made && made.tool !== 'create_surface_layer') throw new Error(`${id} is not a layer under a surface of triangles, as create_surface_layer draws it, so it has no surface to change`);
          return { tool: 'edit_surface_layer', id, ...layer(a) };
        },
        mark_junction(cs, a) {
          if (!given(a.part)) throw new Error('part is required: the road part the junction is, its name, ref, id or GlobalId');
          const part = Number.isInteger(a.part) && a.part > 0 ? a.part : String(a.part).trim(); const made = /^new-\d+$/.test(String(part)) ? h.stepOf(cs, h.idOrRef(cs, part, 'part')) : null;
          if (made && made.tool !== 'create_spatial') throw new Error(`part must name a part of a road; ${part} is made by ${made.tool}`);
          if (!Array.isArray(a.lines) || a.lines.length > JUNCTION_LINES) throw new Error(`lines must be a list of at most ${JUNCTION_LINES} {alignment, distance}`);
          const lines = a.lines.map((/** @type {any} */ x, /** @type {number} */ i) => {
            const where = `line ${i + 1}`; plain(x, where); own(x, ['alignment', 'distance'], where);
            if (!finite(x.distance) || x.distance < 0) throw new Error(`${where} needs distance, metres along the line from its start`);
            return { alignment: line(cs, x.alignment, `${where}: alignment`), distance: x.distance };
          });
          const seen = new Set(); for (const x of lines) { if (seen.has(String(x.alignment))) throw new Error(`the alignment ${x.alignment} is given twice; a junction has one place on a line`); seen.add(String(x.alignment)); }
          return { tool: 'mark_junction', part, lines };
        },
        split_along(cs, a) {
          if (!given(a.id)) throw new Error('id is required: what is cut, its ref, id or GlobalId');
          if (!Array.isArray(a.at) || !a.at.length || a.at.length > LIMITS.max_ids || !a.at.every((/** @type {any} */ d) => finite(d) && d > 0)) throw new Error(`at is a list of 1 to ${LIMITS.max_ids} distances along the line in metres, each more than 0`);
          const at = a.at.slice().sort((/** @type {number} */ x, /** @type {number} */ y) => x - y); if (at.some((/** @type {number} */ d, /** @type {number} */ i) => i && d - at[i - 1] < 0.01)) throw new Error('two of the distances in at are less than 0.01 m apart');
          const id = h.idOrRef(cs, a.id, 'id'); const made = /^new-/.test(String(id)) ? h.stepOf(cs, id) : null; const along = made && made.tool === 'create_element' ? made.shape && made.shape.alignment : null;
          if (made && made.tool === 'create_element' && !along) throw new Error(`${id} is not swept along an alignment, so split_along cannot cut it`);
          const run = along && (along.sections ? { from: along.sections[0].distance, to: along.sections[along.sections.length - 1].distance } : { from: along.from || 0, to: given(along.to) ? along.to : null });
          if (run) for (const d of at) if (d - run.from < 0.01 || (run.to !== null && run.to - d < 0.01)) throw new Error(`${d} m lies outside ${id}, which runs from ${run.from} to ${run.to !== null ? run.to + ' m' : 'the end of the line'}`);
          return { tool: 'split_along', id, at };
        },
        set_line_events(cs, a) {
          const put2 = /** @type {any} */ ({ tool: 'set_line_events', id: line(cs, a.id, 'id') });
          for (const [kind, ways] of /** @type {Array<[string, string[]]>} */ ([['superelevation', ['LINEAR']], ['width', ['CONST', 'LINEAR']]])) {
            if (!given(a[kind])) continue;
            if (!Array.isArray(a[kind]) || a[kind].length > LIMITS.max_referents) throw new Error(`${kind} must be a list of at most ${LIMITS.max_referents} {distance, side, value, transition, name}`);
            put2[kind] = a[kind].map((r, i) => {
              const where = `${kind} event ${i + 1}`; plain(r, where); own(r, ['distance', 'side', 'value', 'transition', 'name'], where);
              const side = String(r.side || '').trim().toUpperCase(); const way = given(r.transition) ? String(r.transition).trim().toUpperCase() || null : null;
              if (!finite(r.distance) || r.distance < 0) throw new Error(`${where} needs distance, metres along the line from its start`);
              if (!['LEFT', 'RIGHT', 'BOTH'].includes(side)) throw new Error(`${where}: side must be LEFT, RIGHT or BOTH, as seen along the line`);
              if (!finite(r.value) || (kind === 'width' ? r.value < 0 : Math.abs(r.value) > 1)) throw new Error(kind === 'width' ? `${where}: value is the metres from the line to the edge, at least 0` : `${where}: value is a ratio, 0.025 for 2.5 %, positive where the road rises to the left`);
              if (way && !ways.includes(way)) throw new Error(`${where}: transition, the way from the event before, must be ${ways.join(' or ')}, or null`);
              return put({ distance: r.distance, side, value: r.value }, { transition: way, name: text(r, 'name') });
            }).sort((x, y) => x.distance - y.distance);
            put2[kind].forEach((r, i) => { const b = put2[kind].slice(0, i).find((y) => r.distance - y.distance < 1e-3 && (y.side === r.side || y.side === 'BOTH' || r.side === 'BOTH')); if (b) throw new Error(`two ${kind} events for the same side stand ${fmt(b.distance)} m along the line`); });
          }
          if (given(a.edges)) {
            if (!Array.isArray(a.edges) || a.edges.length > 2) throw new Error('edges must be a list of at most two {side, name}');
            put2.edges = a.edges.map((x, i) => { plain(x, `edge ${i + 1}`); own(x, ['side', 'name'], `edge ${i + 1}`); return put({ side: String(x.side || '').trim().toUpperCase() }, { name: text(x, 'name') }); });
            if (put2.edges.some((x, i) => !['LEFT', 'RIGHT'].includes(x.side) || put2.edges.findIndex((y) => y.side === x.side) !== i)) throw new Error("an edge's side is LEFT or RIGHT, each once");
          }
          if (Object.keys(put2).length < 3) throw new Error('give superelevation, width or edges, each a list, an empty one to take them away');
          return put2;
        },
        place_along(cs, a) {
          const ids = h.idList(cs, a.ids);
          const distance = number(a, 'distance'); const station = number(a, 'station'); const spacing = number(a, 'spacing');
          if ((distance === null) === (station === null)) throw new Error('give one of distance (metres along the line from its start) and station');
          if (ids.length > 1 && !spacing) throw new Error('several elements need spacing, the metres along the line from one to the next');
          const follow = given(a.follow) ? String(a.follow).trim().toLowerCase() : null;
          if (follow && !FOLLOWS.includes(follow)) throw new Error('follow must be plan (plumb), profile (with the gradient) or cant (with the track)');
          return put({ tool: 'place_along', ids, alignment: line(cs, a.alignment, 'alignment') }, { distance, station, spacing, offset_lateral: number(a, 'offset_lateral'), offset_vertical: number(a, 'offset_vertical'), rotation: number(a, 'rotation', { unit: 'degrees' }), follow });
        },
        array_along(cs, a) {
          const id = given(a.id) ? h.idOrRef(cs, a.id, 'id') : null; if (id === null) throw new Error('id is required: the element that is placed first and copied');
          if (!Number.isInteger(a.count) || a.count < 2 || a.count > LIMITS.max_along) throw new Error(`count is the elements in the row, the original included: a whole number from 2 to ${LIMITS.max_along}`);
          const distance = number(a, 'distance'); const station = number(a, 'station'); const spacing = number(a, 'spacing', { required: true });
          if (/** @type {number} */ (spacing) < 0.01) throw new Error('spacing is the metres along the line from one element to the next, at least 0.01');
          if ((distance === null) === (station === null)) throw new Error('give one of distance (metres along the line from its start) and station');
          const follow = given(a.follow) ? String(a.follow).trim().toLowerCase() : null;
          if (follow && !FOLLOWS.includes(follow)) throw new Error('follow must be plan (plumb), profile (with the gradient) or cant (with the track)');
          const outer = number(a, 'outer_offset'); if (outer !== null && !(outer >= 0 && outer <= 10)) throw new Error('outer_offset is the metres from the line out to where spacing is measured in a bend, from 0 to 10');
          return put({ tool: 'array_along', id, alignment: line(cs, a.alignment, 'alignment'), count: a.count, spacing }, { outer_offset: outer, distance, station, offset_lateral: number(a, 'offset_lateral'), offset_vertical: number(a, 'offset_vertical'), rotation: number(a, 'rotation', { unit: 'degrees' }), follow });
        },
        grade_terrain(cs, a) {
          if (!given(a.id)) throw new Error("id is required: create_terrain's ref, or the id or GlobalId of a terrain (IfcGeographicElement TERRAIN)");
          const id = h.idOrRef(cs, a.id, 'id'); const made = /^new-/.test(String(id)) ? h.stepOf(cs, id) : null;
          if (made && made.tool !== 'create_terrain') throw new Error(`${id} is not a terrain: grade_terrain forms the ground that create_terrain made, or a terrain of the model (IfcGeographicElement TERRAIN)`);
          if (given(a.alignment) === given(a.path)) throw new Error('give one of alignment and path, the line that the ground is formed along');
          const row = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);
          if (given(a.path) && !(Array.isArray(a.path) && a.path.length >= 2 && a.path.length <= LIMITS.max_outline && a.path.every((p) => row(p, 3)))) throw new Error(`path must be 2 to ${LIMITS.max_outline} points [x, y, z] in metres`);
          if (given(a.section) === given(a.sections)) throw new Error('give one of section, the same all along, and sections, which change along the line');
          const section = given(a.section) ? ground(a.section, 'section') : null; const varying = given(a.sections) ? grounds(a) : null;
          const slope = number(a, 'slope', { positive: true, required: true, unit: 'a gradient, rise over run' });
          if (slope > LIMITS.max_terrain_slope) throw new Error(`slope must be greater than 0 and at most ${fmt(LIMITS.max_terrain_slope)}`);
          const from = number(a, 'from'); const to = number(a, 'to');
          if ((from !== null && from < 0) || (to !== null && to <= (from || 0))) throw new Error('to must be further along the line than from, and from 0 or more');
          if (given(a.earthworks) && typeof a.earthworks !== 'boolean') throw new Error('earthworks must be true, false or null');
          return put({ tool: 'grade_terrain', id }, { alignment: given(a.alignment) ? line(cs, a.alignment, 'alignment') : null, path: given(a.path) ? a.path.map((p) => p.slice()) : null, from, to, section, sections: varying, slope, earthworks: a.earthworks || null });
        },
        compute_space_boundaries(cs, a) {
          if (given(a.level) && a.level !== 1 && a.level !== 2) throw new Error('level is 1 or 2, or null for 2');
          return put({ tool: 'compute_space_boundaries' }, { spaces: given(a.spaces) ? h.idList(cs, a.spaces) : null, level: a.level });
        },
      };

      // ---- in words ----
      const has = (v) => v !== null && v !== undefined;
      const one = (v) => (typeof v === 'number' ? '#' + v : String(v));
      const corners = (rows) => { const n = rows.filter((g) => g.turn).length; return n ? t('ai.change.alignment.corners', { n }) : ''; };
      /** Whether a line's name begins with the word for a line, as the app names it itself: then the word is not said twice. @param {any} name */
      const lineNamed = (name) => { const word = t('model.edit.alignment.name', { n: '' }).trim().toLowerCase(); return String(name || '').trim().toLowerCase().split(/[\s\d_-]/)[0] === word; };
      const parted = (op) => (op.horizontal ? t('ai.change.alignment.plan', { n: op.horizontal.length, length: fmt(Math.round(sum(op.horizontal) * 1000) / 1000) }) + corners(op.horizontal) : '')
        + (op.start ? t('ai.change.alignment.start', { x: fmt(op.start[0]), y: fmt(op.start[1]) }) : '') + (has(op.direction) ? t('ai.change.alignment.direction', { angle: fmt(op.direction) }) : '')
        + (op.vertical ? (op.vertical.length ? t('ai.change.alignment.profile', { n: op.vertical.length }) : t('ai.change.alignment.noprofile')) : '') + (has(op.start_height) ? t('ai.change.alignment.height', { height: fmt(op.start_height) }) : '')
        + (op.cant ? (op.cant.length ? t('ai.change.alignment.cant', { n: op.cant.length }) : t('ai.change.alignment.nocant')) : '');
      const offsets = (op) => (op.offset_lateral ? t(op.offset_lateral > 0 ? 'ai.change.along.left' : 'ai.change.along.right', { d: fmt(Math.abs(op.offset_lateral)) }) : '') + (op.offset_vertical ? t(op.offset_vertical > 0 ? 'ai.change.along.up' : 'ai.change.along.down', { d: fmt(Math.abs(op.offset_vertical)) }) : '') + (op.follow ? t('ai.change.along.follow.' + op.follow) : '');
      /** A surface feature's kind in words, or as the file says it when the app has none. @param {any} op */
      const wordFor = (op) => { const key = 'model.edit.roadmark.kind.' + op.kind; const word = t(key); return word === key ? op.object_type || op.kind : D.inline(word); };
      /** How wide the ground across a line is, from the narrowest to the widest. @param {number[][][]} rows */
      const widthsOf = (rows) => { const all = rows.map((r) => { const x = r.map((p) => p[0]); return Math.round((Math.max(...x) - Math.min(...x)) * 100) / 100; }); const [lo, hi] = [Math.min(...all), Math.max(...all)]; return lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`; };
      const DESCRIBE = {
        create_alignment: (op) => t(lineNamed(op.name) ? 'ai.change.create_alignment.same' : 'ai.change.create_alignment', { ref: op.ref || '', name: op.name }) + parted(op) + (has(op.start_station) ? t('ai.change.alignment.station', { station: fmt(op.start_station) }) : ''),
        edit_alignment: (op) => t('ai.change.edit_alignment', { id: one(op.id) }) + (op.name ? t('ai.change.alignment.name', { name: op.name }) : '') + (has(op.description) ? t('ai.change.alignment.description') : '') + parted(op),
        set_stationing: (op) => (op.referents.length ? t('ai.change.set_stationing', { id: one(op.id), n: op.referents.length, list: op.referents.slice(0, 5).map((r) => `${fmt(r.distance)} m = ${fmt(r.station)}`).join('; ') }) : t('ai.change.set_stationing.none', { id: one(op.id) })),
        create_surface_feature: (op) => t('ai.change.create_surface_feature', { ref: op.ref || '', name: op.name, kind: wordFor(op), element: one(op.element), n: op.faces.length })
          + (has(op.length) ? t('ai.change.create_surface_feature.length', { length: fmt(op.length) }) : ''),
        edit_surface_feature: (op) => t('ai.change.edit_surface_feature', { id: one(op.id), n: op.faces.length }) + (has(op.length) ? t('ai.change.create_surface_feature.length', { length: fmt(op.length) }) : '') + (op.name ? t('ai.change.alignment.name', { name: op.name }) : '') + (has(op.description) ? t('ai.change.alignment.description') : ''),
        edit_sections: (op) => t('ai.change.edit_sections', { id: one(op.id), n: op.sections.length, from: fmt(op.sections[0].distance), to: fmt(op.sections[op.sections.length - 1].distance) }),
        create_pavement: (op) => t('ai.change.create_pavement', { ref: op.ref || '', name: op.name, ids: h.idsText(op.ids) }) + (op.kind && op.kind !== 'NOTDEFINED' ? ` (${op.kind === 'USERDEFINED' ? op.object_type : D.inline(t('model.edit.sweep.pavement.' + op.kind))})` : ''),
        create_surface_layer: (op) => t('ai.change.create_surface_layer', { ref: op.ref || '', name: op.name, cls: h.ifcSaid.cls(op.ifc_class, null), storey: op.storey || t('ai.change.storey.lowest'), thickness: fmt(op.thickness), n: op.surface.triangles.length }) + (has(op.length) ? t('ai.change.create_surface_feature.length', { length: fmt(op.length) }) : ''),
        edit_surface_layer: (op) => t('ai.change.edit_surface_layer', { id: one(op.id), n: op.surface.triangles.length }) + (has(op.thickness) ? t('ai.change.edit_surface_layer.thickness', { thickness: fmt(op.thickness) }) : '') + (has(op.length) ? t('ai.change.edit_surface_layer.length', { length: fmt(op.length) }) : ''),
        mark_junction: (op) => (op.lines.length ? t('ai.change.mark_junction', { part: one(op.part), list: op.lines.map((x) => `${one(x.alignment)} ${fmt(x.distance)} m`).join('; ') }) : t('ai.change.mark_junction.none', { part: one(op.part) })),
        split_along: (op) => t('ai.change.split_along', { refs: (op.refs || []).join(', '), id: one(op.id), list: op.at.slice(0, 8).map(fmt).join('; ') + (op.at.length > 8 ? ' …' : ''), n: op.at.length + 1 }),
        set_line_events: (op) => {
          const rows = (kind, k) => { const list = op[kind]; if (!list) return ''; return list.length ? t('ai.change.set_line_events.' + kind, { n: list.length, list: list.slice(0, 5).map((r) => t('ai.change.set_line_events.at', { d: fmt(r.distance), value: fmt(Math.round(r.value * k * 1000) / 1000), side: t('ai.change.set_line_events.side.' + r.side) })).join('; ') }) : t(`ai.change.set_line_events.${kind}.none`); };
          return t('ai.change.set_line_events', { id: one(op.id) }) + [rows('superelevation', 100), rows('width', 1), op.edges ? (op.edges.length ? t('ai.change.set_line_events.edges', { list: op.edges.map((x) => x.name || t('ai.change.set_line_events.side.' + x.side)).join(', ') }) : t('ai.change.set_line_events.edges.none')) : ''].filter(Boolean).join('; ');
        },
        place_along: (op) => t('ai.change.place_along', { ids: h.idsText(op.ids), id: one(op.alignment) }) + (has(op.station) ? t('ai.change.along.station', { d: fmt(op.station) }) : t('ai.change.along.at', { d: fmt(op.distance) })) + (op.spacing ? t('ai.change.along.spacing', { d: fmt(op.spacing) }) : '') + offsets(op),
        array_along: (op) => { const refs = op.refs || []; return t('ai.change.array_along', { n: op.count, element: one(op.id), id: one(op.alignment), refs: refs.length > 1 ? `${refs[0]}–${refs[refs.length - 1]}` : refs[0] || '' }) + (has(op.station) ? t('ai.change.along.station', { d: fmt(op.station) }) : t('ai.change.along.at', { d: fmt(op.distance) })) + t('ai.change.along.spacing', { d: fmt(op.spacing) }) + (op.outer_offset ? t('ai.change.along.outer', { d: fmt(op.outer_offset) }) : '') + offsets(op); },
        grade_terrain: (op) => t('ai.change.grade_terrain', { id: one(op.id) }) + (has(op.alignment) ? t('ai.change.grade_terrain.line', { line: one(op.alignment) }) : t('ai.change.grade_terrain.path', { n: op.path.length }))
          + (has(op.from) || has(op.to) ? t('ai.change.along.range', { from: fmt(op.from || 0), to: has(op.to) ? fmt(op.to) : t('ai.change.along.end') }) : '')
          + (op.sections ? t('ai.change.along.sections', { n: op.sections.length, from: fmt(op.sections[0].distance), to: fmt(op.sections[op.sections.length - 1].distance) }) : '')
          + t('ai.change.grade_terrain.section', { width: widthsOf(op.sections ? op.sections.map((/** @type {any} */ x) => x.outline) : [op.section]), n: fmt(Math.round(100 / op.slope) / 100) }) + (op.earthworks ? t('ai.change.cut_terrain.earthworks') : ''),
        compute_space_boundaries: (op) => t('ai.change.compute_space_boundaries', { level: op.level || 2 }) + (op.spaces ? t('ai.change.compute_space_boundaries.spaces', { n: op.spaces.length }) : ''),
      };
      /** How a create_element step lies along an alignment. @param {any} v shape.alignment */
      const alongText = (v) => t('ai.change.along', { id: one(v.id) }) + (has(v.from) || has(v.to) ? t('ai.change.along.range', { from: fmt(v.from || 0), to: has(v.to) ? fmt(v.to) : t('ai.change.along.end') }) : '') + (v.sections ? t('ai.change.along.sections', { n: v.sections.length, from: fmt(v.sections[0].distance), to: fmt(v.sections[v.sections.length - 1].distance) }) : '') + offsets(v);
      return { faces, has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool), build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a), describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op), along, alongText };
    }
    return { PLAN, PROFILE, CANT, FOLLOWS, NAMING, CREATES: ['create_alignment'], create };
  });
})();
