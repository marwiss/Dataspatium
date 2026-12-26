// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The fields catalogue 1.48.0 (core 1.57.0) gave operations that were there before, checked for ai/write-tools: a wall that leans
 * (slant) or is curved (through), a roof's pitch per side, a slab's falls to drains, a beam along a path, a stair's and a terrain's
 * new measures and how a material looks in 3D (surface), and since catalogue 1.50.0 the measures of an element of one extruded profile
 * (shape: a column, a beam, a plate). Each is checked as the core checks it, as far as the step shows it; what
 * needs the model is the core's. `h` is ai/write-tools' own helpers.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-forms', ['ai/model-ops', 'data/arc-outline'], (/** @type {any} */ catalogue, /** @type {any} */ arcs) => {
    const { LIMITS, ENUMS } = catalogue;
    /** The least distance between a wall's ends, and between them and a point of its arc. */
    const NEAR = LIMITS.min_wall_length;
    /** What a new depth is to the person who gave it: `.height`, `.length` or `.thickness` (G580); '' when nothing tells. @param {any} id @param {number} depth */
    const depthOf = (id, depth) => { const name = D.has('data/shape-edit') ? D.require('data/shape-edit').depthName(id, depth) : ''; return name ? '.' + name : ''; };

    /** @param {{given: (v: any) => boolean, finite: (v: any) => boolean, number: Function, point: Function, fmt: (v: any) => string}} h */
    function create(h) {
      const { given, finite, number, point, fmt } = h;
      const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
      /** number() of an object's field, named whole in the error. @param {any} v @param {string} where */
      const within = (v, where) => (key, options) => { try { return number(v, key, options); } catch (e) { throw new Error(where + '.' + String((e && e.message) || e)); } };
      function known(v, where, keys) {
        if (!plain(v)) throw new Error(`${where} must be {${keys.join(', ')}}, or null`);
        const odd = Object.keys(v).filter((k) => !keys.includes(k));
        if (odd.length) throw new Error(`${where} takes only the fields ${keys.join(', ')}`);
      }
      const words = (v) => String(v).trim().toLowerCase();

      /** Slant in degrees, positive toward the wall's left; null when not given. @param {any} a */
      function slant(a) {
        const v = number(a, 'slant', { unit: 'degrees' });
        if (v !== null && Math.abs(v) > LIMITS.wall_max_slant) throw new Error(`slant is degrees from the vertical, from -${LIMITS.wall_max_slant} to ${LIMITS.wall_max_slant}: positive toward the wall's left, seen from its start to its end`);
        return v;
      }
      /** The radius in metres of the circle through three points; Infinity on a line. @param {number[]} a @param {number[]} b @param {number[]} c */
      function radius(a, b, c) {
        const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
        return Math.abs(cross) < 1e-12 ? Infinity : d(a, b) * d(b, c) * d(c, a) / (2 * Math.abs(cross));
      }
      /** A point of a curved wall's arc; null when not given. The ends are checked against it when both are known. */
      function through(a, start, end) {
        if (!given(a.through)) return null;
        const p = point(a.through, 'through');
        if (start && end) {
          if (radius(start, p, end) > LIMITS.wall_max_arc_radius) throw new Error(`start, through and end lie on a line, or nearly (a radius over ${LIMITS.wall_max_arc_radius} m): leave through null for a straight wall`);
          if (Math.min(Math.hypot(p[0] - start[0], p[1] - start[1]), Math.hypot(p[0] - end[0], p[1] - end[1])) < NEAR) throw new Error(`through must lie at least ${NEAR} m from start and end`);
        }
        return p;
      }
      /**
       * A pitch for each side of a roof's outline, null for a gable; null when not given.
       * @param {any} v @param {number[][]|null} outline the outline of the step, whose sides they are, when it has one
       */
      function pitches(v, outline) {
        if (!given(v)) return null;
        if (!Array.isArray(v) || v.length < 3 || v.length > LIMITS.roof_max_sides) throw new Error(`pitches is a list of 3 to ${LIMITS.roof_max_sides} pitches in degrees, one for each side of the outline from its first corner, null for a gable`);
        if (outline && v.length !== outline.length) throw new Error(`pitches must be one for each side of the outline, ${outline.length} in all: the first for the side from its first corner to its second, null for a gable`);
        for (const p of v) if (p !== null && (!finite(p) || p <= 0 || p > LIMITS.roof_max_pitch)) throw new Error(`each of pitches is more than 0 and at most ${LIMITS.roof_max_pitch} degrees, or null for a gable`);
        if (v.every((p) => p === null)) throw new Error('at least one side of the roof must slope: pitches are all null');
        return v.slice();
      }
      /** create_slab's falls toward drains; null when not given. @param {any} v */
      function falls(v) {
        if (!given(v)) return null;
        known(v, 'falls', ['drains', 'fall', 'depth', 'underside']);
        if (!Array.isArray(v.drains) || !v.drains.length || v.drains.length > LIMITS.slab_max_drains) throw new Error(`falls.drains is a list of 1 to ${LIMITS.slab_max_drains} [x, y] points in metres`);
        const drains = v.drains.map((p) => point(p, 'falls.drains'));
        for (let i = 0; i < drains.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(drains[i][0] - drains[j][0], drains[i][1] - drains[j][1]) < 0.1) throw new Error(`drains ${j + 1} and ${i + 1} lie less than 0.1 m apart`);
        const num = within(v, 'falls');
        const fall = num('fall', { positive: true, unit: 'percent' }); const depth = num('depth', { positive: true });
        if ((fall === null) === (depth === null)) throw new Error('give falls.fall (percent, 1 for 1:100) or falls.depth (metres below the edges), one of the two');
        const underside = given(v.underside) ? words(v.underside) : null;
        if (underside !== null && underside !== 'level' && underside !== 'parallel') throw new Error('falls.underside is level, parallel or null (level)');
        return { drains, fall, depth, underside };
      }
      /** The line a beam's profile follows, create_element's shape.path. @param {any} v */
      function path(v) {
        if (!Array.isArray(v) || v.length < 2 || v.length > LIMITS.path_max_points) throw new Error(`shape.path must be 2 to ${LIMITS.path_max_points} points, [x, y] or [x, y, z] in metres`);
        const out = v.map((p) => {
          if (!Array.isArray(p) || p.length < 2 || p.length > 3 || !p.every(finite)) throw new Error('every point of shape.path is [x, y] or [x, y, z] in metres');
          return p.slice();
        });
        for (let i = 1; i < out.length; i++) if (Math.hypot(...[0, 1, 2].map((k) => (out[i][k] || 0) - (out[i - 1][k] || 0))) < 0.001) throw new Error(`points ${i} and ${i + 1} of shape.path are the same`);
        return out;
      }
      /** The points of edit_element's heights on a terrain; null when not given. @param {any} v */
      function heights(v) {
        if (!given(v)) return null;
        if (!Array.isArray(v) || !v.length || v.length > LIMITS.terrain_max_heights || v.some((p) => !Array.isArray(p) || p.length !== 3 || !p.every(finite))) throw new Error(`heights must be 1 to ${LIMITS.terrain_max_heights} points [x, y, z] in metres in the project's plan and height`);
        return v.map((p) => p.slice());
      }
      const STAIR = ['risers', 'riser_height', 'tread_length', 'thickness', 'landing', 'turn', 'first', 'angle', 'rise', 'max_riser', 'tread_thickness', 'riser_thickness', 'nosing', 'stringers', 'spiral', 'winders', 'more_turns'];
      /** ai/write-turns' (catalogue 1.52.0), given by ai/write-tools: spiral and winding stairs. */
      let turns = /** @type {any} */ (null);
      /**
       * A stair's stringers {thickness, depth, sides} (catalogue 1.51.0), only what is given. @param {any} v
       * @param {boolean} edited edit_element's: each may be left as it is, and sides none takes them away
       */
      function stringers(v, edited) {
        known(v, 'stair.stringers', ['thickness', 'depth', 'sides']);
        const num = within(v, 'stair.stringers'); const out = {};
        for (const key of ['thickness', 'depth']) { const x = num(key, { positive: true, required: !edited && key === 'thickness' }); if (x !== null) out[key] = x; }
        if (given(v.sides)) {
          out.sides = words(v.sides); const sides = edited ? ENUMS.stringer_sides_edited : ENUMS.stringer_sides;
          if (!sides.includes(out.sides)) throw new Error(`stair.stringers.sides must be ${sides.join(', ')} or null`);
        }
        return out;
      }
      /** The stringers in words. @param {any} v */
      const stringersText = (v) => t('ai.change.stair.stringers.' + (v.sides || 'both')) + (v.sides !== 'none' && v.thickness ? t('ai.change.stair.stringers.thickness', { value: fmt(v.thickness) }) : '') + (v.sides !== 'none' && v.depth ? t('ai.change.stair.stringers.depth', { value: fmt(v.depth) }) : '');
      /** edit_element's stair: only the measures that change; null when none is given. @param {any} v */
      function stair(v) {
        if (!given(v)) return null;
        if (plain(v) && (given(v.width) || given(v.start) || given(v.end))) throw new Error('width, start and end are fields of edit_element itself, not of stair');
        known(v, 'stair', STAIR);
        const num = within(v, 'stair');
        const out = {};
        for (const [key, least, most] of [['risers', LIMITS.min_risers, LIMITS.max_risers], ['first', 1, LIMITS.max_risers]]) {
          if (!given(v[key])) continue;
          if (!Number.isInteger(v[key]) || v[key] < least || v[key] > most) throw new Error(`stair.${key} must be a whole number from ${least} to ${most}, or null`);
          out[key] = v[key];
        }
        for (const key of ['riser_height', 'tread_length', 'thickness', 'rise', 'max_riser']) { const x = num(key, { positive: true }); if (x !== null) out[key] = x; }
        const landing = num('landing');
        if (landing !== null && landing < 0) throw new Error('stair.landing is metres, 0 to take the landing at the top away');
        if (landing !== null) out.landing = landing;
        // Boards and stringers (catalogue 1.51.0): 0 takes the boards away, sides none the stringers.
        for (const key of ['tread_thickness', 'riser_thickness', 'nosing']) { const x = num(key); if (x === null) continue; if (x < 0) throw new Error(`stair.${key} is metres, 0 to take ${key === 'nosing' ? 'it' : 'the boards'} away`); out[key] = x; }
        if (given(v.stringers)) out.stringers = stringers(v.stringers, true);
        if (given(v.turn)) {
          out.turn = words(v.turn);
          if (!['left', 'right', 'straight'].includes(out.turn)) throw new Error('stair.turn must be left, right, straight or null (as it is)');
        }
        if (given(v.angle)) {
          if (v.angle !== 90 && v.angle !== 180) throw new Error('stair.angle must be 90 (a quarter turn), 180 (a half turn) or null');
          out.angle = v.angle;
        }
        turns.edited(v, out);
        if (out.turn === 'straight' && (out.first !== undefined || out.angle !== undefined)) throw new Error('stair.first and stair.angle are for a stair that turns; leave them null for a straight one');
        if (out.max_riser !== undefined && (out.risers !== undefined || out.riser_height !== undefined)) throw new Error('stair.max_riser chooses the risers when risers and riser_height are null; leave it null');
        if (out.rise !== undefined && out.risers !== undefined && out.riser_height !== undefined && Math.abs(out.rise - out.risers * out.riser_height) > 0.001) throw new Error('stair.rise is not risers × riser_height; give two of the three');
        return Object.keys(out).length ? out : null;
      }
      /** The sizes of each profile, as the core's SHAPE_FIELDS. */
      const PROFILES = { rectangle: ['x', 'y'], circle: ['radius'], i: ['x', 'y', 'wall', 'flange', 'fillet'], u: ['x', 'y', 'wall', 'flange', 'fillet'], t: ['x', 'y', 'wall', 'flange', 'fillet'], l: ['x', 'y', 'wall', 'fillet', 'edge_radius'],
        rectangle_hollow: ['x', 'y', 'wall', 'fillet', 'outer_fillet'], circle_hollow: ['radius', 'wall'] };
      /** The part of a lying profile that the element's line runs along (catalogue 1.67.0), or null. @param {any} v a shape */
      function line(v) {
        if (!given(v.line)) return null;
        const part = words(v.line);
        if (!['top', 'middle', 'bottom'].includes(part)) throw new Error('shape.line must be top, middle or bottom, or null');
        return part;
      }
      /** edit_element's shape: only the measures that change; null when none is given. @param {any} v */
      function shape(v) {
        if (!given(v)) return null;
        known(v, 'shape', ['profile', 'x', 'y', 'radius', 'wall', 'flange', 'fillet', 'section', 'depth', 'line', 'outer_fillet', 'edge_radius']);
        const num = within(v, 'shape'); const out = {};
        if (given(v.profile)) {
          out.profile = words(v.profile);
          if (!PROFILES[out.profile]) throw new Error(`shape.profile must be ${Object.keys(PROFILES).join(', ')}, or null (as it is); a polygon's corners are outline`);
        }
        for (const key of ['x', 'y', 'radius', 'wall', 'flange', 'fillet', 'outer_fillet', 'edge_radius', 'depth']) { const x = num(key, { positive: true }); if (x !== null) out[key] = x; }
        if (given(v.section)) out.section = String(v.section).trim().slice(0, 60);
        const held = line(v); if (held) out.line = held;
        const odd = out.profile ? ['x', 'y', 'radius', 'wall', 'flange', 'fillet', 'outer_fillet', 'edge_radius'].filter((k) => out[k] !== undefined && !PROFILES[out.profile].includes(k)) : [];
        if (odd.length) throw new Error(`shape.profile ${out.profile} takes ${PROFILES[out.profile].join(', ')} and section, not ${odd.join(', ')}`);
        if (out.depth > LIMITS.max_depth) throw new Error(`shape.depth is at most ${LIMITS.max_depth} m`);
        return Object.keys(out).length ? out : null;
      }
      /** A field that is true or not given at all (level, straight). @param {any} a @param {string} key */
      function yes(a, key) {
        if (a[key] === null || a[key] === undefined || a[key] === false) return false;
        if (a[key] !== true) throw new Error(`${key} is true, or null`);
        return true;
      }
      /** set_material_style's surface: how the material looks in 3D; null when not given. @param {any} v */
      function surface(v) {
        if (!given(v)) return null;
        known(v, 'surface', ['colour', 'transparency', 'reflectance', 'roughness']);
        if (typeof v.colour !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(v.colour)) throw new Error('surface.colour must be a colour #rrggbb');
        const out = { colour: v.colour };
        for (const key of ['transparency', 'roughness']) {
          if (!given(v[key])) continue;
          if (!finite(v[key]) || v[key] < 0 || v[key] > 1) throw new Error(`surface.${key} is from 0 to 1`);
          out[key] = v[key];
        }
        if (given(v.reflectance)) {
          const r = String(v.reflectance).trim().toUpperCase();
          if (!ENUMS.reflectance_methods.includes(r)) throw new Error(`surface.reflectance is one of ${ENUMS.reflectance_methods.join(', ')}, or null`);
          out.reflectance = r;
        }
        return out;
      }

      const t = (k, p) => D.t(k, p);
      const at = (p) => `(${p.map((x) => fmt(x)).join(', ')})`;
      /** What a wall's step says of its lean and its arc. @param {any} op */
      const wallText = (op) => (op.slant ? t(op.slant > 0 ? 'ai.change.wall.slant.left' : 'ai.change.wall.slant.right', { angle: fmt(Math.abs(op.slant)) }) : '') + (op.through ? t('ai.change.wall.through', { point: at(op.through) }) : '');
      /** What a slab's step says of its falls and its top. @param {any} op */
      const slabText = (op) => (op.falls ? t(op.falls.fall !== null ? 'ai.change.slab.falls.fall' : 'ai.change.slab.falls.depth', { n: op.falls.drains.length, fall: fmt(op.falls.fall), depth: fmt(op.falls.depth) }) : '')
        + (op.top ? t('ai.change.slab.top', { top: fmt(op.top) }) : '');
      /** A roof's pitch per side: 30° / 30° / gable. @param {any[]} v */
      const pitchesText = (v) => v.map((p) => (p === null ? t('ai.change.roof.gableside') : fmt(p) + '°')).join(' / ');
      /** The new fields of an edit_element step, one text each. @param {any} op @returns {string[]} */
      function editParts(op) {
        const out = [];
        if (op.slant !== undefined) out.push(t('ai.change.edit.slant', { value: fmt(op.slant) }));
        if (op.through) out.push(t('ai.change.edit.through', { point: at(op.through) }));
        if (op.slope) out.push(t(op.slope.angle !== null ? 'ai.change.edit.slope.angle' : 'ai.change.edit.slope.rise', { angle: fmt(op.slope.angle), rise: fmt(op.slope.rise), direction: fmt(op.slope.direction) }));
        if (op.pitches) out.push(t('ai.change.edit.pitches', { value: pitchesText(op.pitches) }));
        for (const key of ['top', 'depth']) if (op[key] !== undefined) out.push(t('ai.change.edit.' + key, { value: fmt(op[key]) }));
        if (op.falls) out.push(slabText({ falls: op.falls }).replace(/^, /, ''));
        for (const key of ['level', 'straight', 'uncut']) if (op[key]) out.push(t('ai.change.edit.' + key));
        for (const [key, v] of Object.entries(op.shape || {})) out.push(key === 'line' ? t('ai.change.edit.shape.line.' + v) : t('ai.change.edit.shape.' + key + (key === 'depth' ? depthOf(op.id, Number(v)) : ''), { value: key === 'profile' ? t('ai.change.edit.shape.profile.' + v) : fmt(v) }));
        for (const [key, v] of Object.entries(op.stair || {})) {
          if (key === 'stringers') out.push(stringersText(v));
          else if (key === 'spiral' || key === 'winders' || key === 'more_turns') out.push(...turns.editText(key, v));
          else if (key.endsWith('_thickness') && key !== 'thickness') out.push(t(v ? `ai.change.stair.${key}` : `ai.change.edit.stair.${key}.none`, { value: fmt(v) }).replace(/^, /, ''));
          else out.push(key === 'turn' ? t('ai.change.edit.stair.turn.' + v) : key === 'landing' && v === 0 ? t('ai.change.edit.stair.nolanding') : t('ai.change.edit.stair.' + key, { value: fmt(v) }));
        }
        if (op.railing) out.push(...(alongStair(op.railing) ? stairParts : railParts)(op.railing));
        if (op.heights) out.push(t('ai.change.edit.heights', { n: op.heights.length }));
        return out;
      }
      /**
       * A handrail along a wall (catalogue 1.73.0): create_element's railing with wall, or, for edit_element, what of it changes. path runs
       * along the wall's face and may have arcs; what is left null is the core's to choose, or stays.
       * @param {any} v @param {boolean} change @returns {any}
       */
      function handrail(v, change) {
        known(v, 'railing', change ? ['path', 'height', 'rail', 'spacing', 'wall'] : ['path', 'height', 'rail', 'spacing', 'panel', 'sides', 'inset', 'start', 'end', 'wall']);
        if (given(v.start) || given(v.end)) throw new Error('railing.start and railing.end are for a railing along a stair; a handrail along a wall has its ends in railing.wall');
        if (given(v.panel) || given(v.sides) || given(v.inset)) throw new Error('railing.panel is for a railing along an edge, and railing.sides and railing.inset for one along a stair; a handrail along a wall takes path, height, rail, spacing and wall');
        const num = within(v, 'railing'); const out = /** @type {any} */ (change ? {} : { path: null, height: null, rail: null, spacing: null, panel: null, wall: {} });
        if (given(v.path)) {
          if (!Array.isArray(v.path) || v.path.length < 2 || v.path.length > LIMITS.max_outline) throw new Error(`railing.path must be two to ${LIMITS.max_outline} points along the wall's face, [x, y] in metres in the storey's plane`);
          out.path = v.path.map((p) => { if (!Array.isArray(p) || (p.length !== 2 && p.length !== 4) || !p.every(finite)) throw new Error('railing.path must be [x, y] in metres, or [x, y, tx, ty] where an arc by [tx, ty] goes to the next corner'); return p.slice(); });
          out.path.forEach((/** @type {number[]} */ p, /** @type {number} */ i) => { const q = out.path[i + 1]; if (q && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01) throw new Error(`railing.path's points ${i + 1} and ${i + 2} are the same; give each corner once`); });
        } else if (!change) throw new Error("a handrail along a wall needs railing.path, the points along the wall's face");
        for (const key of ['height', 'rail']) { const x = num(key, { positive: true }); if (x !== null) out[key] = x; }
        const spacing = num('spacing'); if (spacing !== null) { if (spacing < 0) throw new Error('railing.spacing must be the most metres between two brackets, or 0 for none'); out.spacing = spacing; }
        if (given(v.wall)) {
          known(v.wall, 'railing.wall', ['side', 'distance', 'start', 'end', 'rise']); const wall = /** @type {any} */ ({}); const of = within(v.wall, 'railing.wall');
          for (const [key, list] of /** @type {Array<[string, string[]]>} */ ([['side', ['left', 'right']], ['start', ['wall', 'floor', 'open']], ['end', ['wall', 'floor', 'open']]])) {
            if (!given(v.wall[key])) continue;
            const x = words(v.wall[key]); if (!list.includes(x)) throw new Error(`railing.wall.${key} must be ${list.join(' or ')}`); wall[key] = x;
          }
          const distance = of('distance'); if (distance !== null) { if (distance < 0) throw new Error('railing.wall.distance must be zero or more: the metres of air between the wall and the rail'); wall.distance = distance; }
          const rise = of('rise'); if (rise !== null) wall.rise = rise;
          if (Object.keys(wall).length || !change) out.wall = wall;
        }
        if (change && !Object.keys(out).length) throw new Error('railing gives nothing to change: give what changes, and null for the rest');
        return out;
      }
      /** What edit_element takes of a railing along a stair (catalogue 1.81.0), panel 0 for none. */
      const ALONG = ['height', 'rail', 'spacing', 'panel', 'sides', 'inset', 'start', 'end'];
      /** What changes of a railing: along a stair when a field of its own is given, else a handrail's along a wall, which has height, rail and spacing alike. @param {any} v @returns {any} */
      function railing(v) {
        if (!v || typeof v !== 'object' || given(v.path) || given(v.wall) || !['panel', 'sides', 'inset', 'start', 'end'].some((k) => given(v[k]))) return handrail(v, true);
        known(v, 'railing', ALONG.concat('path', 'wall')); const num = within(v, 'railing'); const out = /** @type {any} */ ({});
        for (const key of ['height', 'rail', 'spacing']) { const x = num(key, { positive: true }); if (x !== null) out[key] = x; }
        for (const key of ['panel', 'inset']) { const x = num(key); if (x !== null) { if (x < 0) throw new Error(`railing.${key} must be zero or more (metres)`); out[key] = x; } }
        for (const [key, list] of /** @type {Array<[string, string[]]>} */ ([['sides', ['left', 'right', 'both']], ['start', ['wall', 'floor', 'open']], ['end', ['wall', 'floor', 'open']]])) {
          if (!given(v[key])) continue;
          const x = words(v[key]); if (!list.includes(x)) throw new Error(`railing.${key} must be ${list.join(' or ')}`); out[key] = x;
        }
        return out;
      }
      /** Whether a change of a railing is of one along a stair. @param {any} r */
      const alongStair = (r) => ['panel', 'sides', 'inset', 'start', 'end'].some((k) => given(r[k]));
      /** A change of a railing along a stair in words. @param {any} r @returns {string[]} */
      const stairParts = (r) => [given(r.height) ? t('ai.change.handrail.height', { value: fmt(r.height) }) : '', given(r.rail) ? t('ai.change.handrail.rail', { value: fmt(Math.round(r.rail * 1e6) / 1000) }) : '',
        given(r.spacing) ? t('ai.change.edit.railing.spacing', { value: fmt(r.spacing) }) : '', given(r.panel) ? t(r.panel ? 'ai.change.edit.railing.panel' : 'ai.change.edit.railing.nopanel', { value: fmt(Math.round(r.panel * 1e6) / 1000) }) : '',
        r.sides ? t('ai.change.edit.railing.sides', { sides: t('ai.change.railing.sides.' + r.sides) }) : '', given(r.inset) ? t('ai.change.edit.railing.inset', { value: fmt(r.inset) }) : '',
        r.start ? t('ai.change.handrail.start.' + r.start) : '', r.end ? t('ai.change.handrail.end.' + r.end) : ''].filter(Boolean);
      /** A handrail along a wall in words: what is said of it, one after another. @param {any} r @returns {string[]} */
      function railParts(r) {
        const w = r.wall || {}; const line = r.path ? arcs.chords(r.path, false) : null;
        return [line ? t('ai.change.handrail.path', { length: fmt(Math.round(line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0) * 1000) / 1000) }) : '',
          given(r.height) ? t('ai.change.handrail.height', { value: fmt(r.height) }) : '', given(r.rail) ? t('ai.change.handrail.rail', { value: fmt(Math.round(r.rail * 1e6) / 1000) }) : '',
          given(r.spacing) ? t(r.spacing ? 'ai.change.handrail.spacing' : 'ai.change.handrail.nobrackets', { value: fmt(r.spacing) }) : '', w.side ? t('ai.change.handrail.side.' + w.side) : '',
          given(w.distance) ? t('ai.change.handrail.distance', { value: fmt(Math.round(w.distance * 1e6) / 1000) }) : '', w.start ? t('ai.change.handrail.start.' + w.start) : '', w.end ? t('ai.change.handrail.end.' + w.end) : '',
          given(w.rise) && w.rise !== 0 ? t('ai.change.handrail.rise', { value: fmt(w.rise) }) : ''].filter(Boolean);
      }
      const handrailText = (/** @type {any} */ r) => t('ai.change.handrail') + ' ' + railParts(r).join(', ');
      return { handrail, railing, alongStair, handrailText, use: (/** @type {any} */ x) => { turns = x; }, stringers, stringersText, slant, through, pitches, falls, path, heights, stair, shape, line, yes, surface, radius, wallText, slabText, pitchesText, editParts };
    }
    return { create };
  });
})();
