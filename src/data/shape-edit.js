// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What of an element's shape the core can change, and the steps that change it (P-72, P-75), from data/ifc-shape's reading. Five kinds:
 *
 * - `wall`: a wall of the core's form (also Bonsai's); length, height, thickness and its foot, by edit_element;
 * - `slab`: a flat slab of its own; its corners, thickness and top, and the corners of its openings (`holes`, P-696), by edit_element;
 *   the holes of its own profile (`voids`, also a prism's; P-2469) keep their places, and an outline that would not go round them is not made;
 * - `opening`: an opening in such a wall, or its door or window; offset, sill, width and height, by edit_element, also one that another program drew
 *   and one whose form is its type's (core 1.173.0);
 * - `prism`: another element whose body is one extrusion of its own; the extrusion's length at both ends, the profile's sizes,
 *   its corners and its straight sides, each moved sideways (P-2447, data/shape-sides). One that stands or lies level is changed by one edit_element (shape, base, outline; core 1.59.0), a lying one whose
 *   start moves also by transform_elements. One that edit_element does not take (it slopes, its section is another) is changed by
 *   set_entity_attributes on the records that hold the measures; the core measures an element's base quantities anew when a step
 *   names it, so its name is written as it is after such a change.
 * - `layer`: a layer under a surface of triangles, as in a junction; its thickness, by edit_surface_layer with the surface it has.
 *
 * Everything else has a reason why not (`why`), and a measure that cannot change alone has one too (`lock`): the type's layers, a
 * profile others share, a roof the wall is fitted to. The steps already in the change set are counted in, so that a second change
 * starts where the first ended. A wall that a roof has cut keeps the cut (core 1.118.0, P-2169): it can be made as high as the cut leaves room for,
 * and one cut otherwise than along whole planes says so. Pure: lengths in metres, points in the model's world or in the plane of the element's storey.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/shape-edit', ['data/shape-sides'], (sides) => {
    /** The smallest measure a drag or a field gives, in metres. */
    const LEAST = 0.001;
    /** The attributes that hold a profile's sizes. */
    const SIZES = {
      rectangle: { x: 'XDim', y: 'YDim' }, rounded: { x: 'XDim', y: 'YDim', radius: 'RoundingRadius' }, rectangle_hollow: { x: 'XDim', y: 'YDim', wall: 'WallThickness' },
      circle: { radius: 'Radius' }, circle_hollow: { radius: 'Radius', wall: 'WallThickness' }, ellipse: { x: 'SemiAxis1', y: 'SemiAxis2' },
      i: { x: 'OverallWidth', y: 'OverallDepth', wall: 'WebThickness', flange: 'FlangeThickness' }, u: { x: 'FlangeWidth', y: 'Depth', wall: 'WebThickness', flange: 'FlangeThickness' },
      t: { x: 'FlangeWidth', y: 'Depth', wall: 'WebThickness', flange: 'FlangeThickness' }, l: { x: 'Width', y: 'Depth', wall: 'Thickness' },
      c: { x: 'Width', y: 'Depth', wall: 'WallThickness' }, z: { x: 'FlangeWidth', y: 'Depth', wall: 'WebThickness', flange: 'FlangeThickness' },
    };
    /** The operations that change an element's shape or place in a way that shows first when the change set is previewed. */
    const UNKNOWN = ['rotate_elements', 'mirror_elements', 'delete_elements', 'change_type', 'change_class', 'split_wall', 'split_slab', 'merge_walls', 'align_walls', 'extend_walls', 'join_walls', 'clip_elements', 'edit_type', 'update_type', 'edit_fill_type', 'move_opening', 'flip_fill', 'swap_fill', 'update_coverings'];
    /** edit_element's fields whose outcome only the core knows (core 1.57.0). */
    const FORMS = ['slant', 'through', 'slope', 'pitches', 'stair', 'heights', 'falls', 'level', 'straight'];
    /** The sections edit_element's shape takes, by the same names of their sizes. */
    const SECTIONS = ['rectangle', 'circle', 'i', 'u', 't', 'l', 'rectangle_hollow', 'circle_hollow'];
    const mm = (v) => Math.round(v * 1000) / 1000 || 0;
    const tidy = (v) => Math.round(v * 1e6) / 1e6 || 0;
    const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const sub = (a, b) => add(a, b, -1);
    const turn = (f, p) => [0, 1, 2].map((i) => f.x[i] * p[0] + f.y[i] * p[1] + f.z[i] * (p[2] || 0));
    /** A point of a frame in the frame's parent, and back. */
    const out = (f, p) => add(f.o, turn(f, p));
    const intoDir = (f, d) => [dot(d, f.x), dot(d, f.y), dot(d, f.z)];
    const into = (f, p) => intoDir(f, sub(p, f.o));
    const compose = (f, g) => ({ o: out(f, g.o), x: turn(f, g.x), y: turn(f, g.y), z: turn(f, g.z) });
    const WORLD = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
    const upright = (f) => !!f && near(f.z[2], 1);
    const middle = (pts) => pts.reduce((m, p) => add(m, [p[0], p[1], 0], 1 / pts.length), [0, 0, 0]);
    const copy = (s) => JSON.parse(JSON.stringify(s));

    /**
     * How a body is made: its `form` (extrusion, boolean, mapped, brep, mesh, surface, revolved, disk, sweep, primitive, curve, other,
     * several, parts or none), its one item and, under a boolean's cuts or a type's shape, the solid itself.
     * @param {any} facts @returns {{form: string, item: any, solid: any, cuts: string[], clipped: boolean, planes?: any[]}}
     */
    function bodyOf(facts) {
      const items = facts.items || [];
      if (!items.length) return { form: (facts.parts || []).length ? 'parts' : 'none', item: null, solid: null, cuts: [], clipped: false };
      const item = items[0];
      if (items.length > 1) return { form: 'several', item, solid: null, cuts: [], clipped: false };
      const cut = item.kind === 'boolean' ? item : null;
      const inner = cut ? cut.first : item.kind === 'mapped' && item.items.length === 1 ? item.items[0] : item;
      return { form: item.kind, item, solid: inner && inner.kind === 'extrusion' ? inner : null, cuts: cut ? cut.cuts : [], clipped: !!cut && cut.ifc === 'IfcBooleanClippingResult', planes: (cut && cut.planes) || [] };
    }

    /** @param {string} why @returns {any} */
    const none = (why) => ({ kind: '', why, lock: {} });
    const layered = (facts) => !!facts.layers && facts.layers.thickness > 0;

    /** A wall as the core's wall_frame reads it, or null for one of another form. */
    function wallOf(facts, body) {
      const solid = body.solid; const pr = solid && solid.profile;
      if (body.clipped && !(body.planes.length && body.planes.every(Boolean))) return null;
      if (!solid || !pr || !pr.ring || (body.form !== 'extrusion' && !body.clipped) || !upright(facts.placement) || !upright(facts.plane)) return null;
      if (!near(solid.dir[2], 1) || !upright(solid.frame) || !near(solid.frame.x[0], 1) || Math.hypot(solid.frame.o[0], solid.frame.o[1]) > 1e-6) return null;
      const ax = facts.axis;
      if (!ax || ax.pts.length !== 2 || !near(ax.pts[0][1], ax.pts[1][1], 1e-4) || Math.abs(ax.pts[1][0] - ax.pts[0][0]) < 0.01) return null;
      const ys = [...new Set(pr.ring.map((q) => Math.round(q[1] * 1e6)))].map((v) => v / 1e6).sort((a, b) => a - b);
      if (pr.ring.length !== 4 || ys.length !== 2 || (pr.kind !== 'rectangle' && (pr.kind !== 'arbitrary' || pr.holes)) || (pr.kind === 'rectangle' && !near(pr.at.x[0], 1))) return null;
      const plan = (p) => into(facts.plane, out(facts.placement, [p[0], p[1], 0])).slice(0, 2);
      const sense = ax.pts[1][0] >= ax.pts[0][0] ? 1 : -1;
      /** @type {any} */ const lock = {};
      if (layered(facts)) lock.thickness = 'layers';
      if (facts.openings) lock.base = 'openings';
      if (body.clipped) lock.base = 'clipped';
      // The cut's planes as heights c + a x + b y over the storey's plane.
      const cuts = body.planes.map((c) => { const p = into(facts.plane, out(facts.placement, c.at)); const n = intoDir(facts.plane, turn(facts.placement, c.up)); return [-n[0] / n[2], -n[1] / n[2], p[2] + (n[0] * p[0] + n[1] * p[1]) / n[2]]; });
      return { kind: 'wall', plane: facts.plane, cuts, start: plan(ax.pts[0]), end: plan(ax.pts[1]), z: into(facts.plane, out(facts.placement, solid.frame.o))[2], off: ((ys[0] + ys[1]) / 2 - ax.pts[0][1]) * sense, thickness: ys[1] - ys[0], height: solid.depth, lock };
    }
    /** An opening in a slab as the core's slab_hole reads it, one straight-edged profile through the slab's plane: its corners in the storey's plane; null for another. */
    function holeOf(plane, facts) {
      const body = bodyOf(facts); const solid = body.solid; const ring = solid && solid.profile && solid.profile.ring;
      if (!ring || ring.length < 3 || body.form !== 'extrusion' || !facts.placement || !solid.profile.curve && solid.profile.kind !== 'rectangle' || (solid.profile.curve && !solid.profile.curve.straight)) return null;
      const w = compose(facts.placement, solid.frame);
      if (!near(Math.abs(intoDir(plane, w.z)[2]), 1) || !near(Math.abs(solid.dir[2]), 1)) return null;
      return { id: facts.id, guid: facts.guid, outline: ring.map((q) => into(plane, out(w, [q[0], q[1], 0])).slice(0, 2).map(tidy)) };
    }
    /** A slab's openings after a step on one of them: its new corners, moved, or left out when it goes or only the core knows its form. */
    function holesAfter(s, op) {
      if (!s.holes || !s.holes.length) return;
      const named = [op.id, ...(Array.isArray(op.ids) ? op.ids : [])].filter((x) => x !== null && x !== undefined).map(String);
      s.holes = s.holes.filter((x) => {
        if (!named.includes(String(x.id)) && !(x.guid && named.includes(x.guid))) return true;
        if (op.tool === 'edit_element') { if (op.arcs || (op.outline && op.outline.some((q) => q.length === 4))) return false; if (op.outline) x.outline = op.outline.map((q) => q.slice(0, 2)); return true; }
        if (op.tool !== 'transform_elements') return !UNKNOWN.includes(op.tool);
        x.outline = x.outline.map((q) => [tidy(q[0] + (op.dx || 0)), tidy(q[1] + (op.dy || 0))]);
        return true;
      });
    }
    /** A slab as the core's slab_frame reads it, or null for one of another form. */
    function slabOf(facts, body) {
      const solid = body.solid; const c = solid && solid.profile && solid.profile.curve;
      if (!c || body.form !== 'extrusion' || (solid.profile.ifc !== 'IfcArbitraryClosedProfileDef' && !solid.profile.voids) || !c.ids || !upright(facts.plane)) return null;
      const w = compose(facts.placement, solid.frame);
      if (!near(solid.dir[2], 1) || !upright(solid.frame) || !upright(w)) return null;
      const pts = solid.profile.ring.map((q) => into(facts.plane, out(w, [q[0], q[1], 0])));
      const holes = (facts.holes || []).map((x) => holeOf(facts.plane, x)).filter(Boolean);
      const voids = (solid.profile.voids || []).map((r) => r.map((q) => into(facts.plane, out(w, [q[0], q[1], 0])).slice(0, 2).map(tidy)));
      return { kind: 'slab', plane: facts.plane, voids, outline: pts.map((p) => [tidy(p[0]), tidy(p[1])]), top: pts[0][2] + solid.depth, thickness: solid.depth, holes, lock: layered(facts) ? { thickness: 'layers', top: 'layers' } : {} };
    }
    /** A layer under a surface of triangles whose sides stand plumb, its surface in the model's world; null for another form. */
    function layerOf(facts, body) {
      const own = body.form === 'mesh' && body.item.layer;
      if (!own || own.thickness === null || !upright(facts.placement)) return null;
      return { kind: 'layer', plane: facts.plane || WORLD, label: /^IfcKerb/.test(facts.type) ? 'height' : 'thickness', surface: { points: own.points.map((p) => out(facts.placement, p).map(tidy)), triangles: own.triangles }, thickness: own.thickness, length: facts.length || null, lock: layered(facts) ? { thickness: 'layers' } : {} };
    }
    function openingOf(facts) {
      const o = facts.opening; const all = facts.overall || {};
      // A door or a window may be smaller than its hole: its own width and height are what a person gives, and the hole changes as much (core 1.173.0).
      const slack = (/** @type {'width'|'height'} */ key) => (all[key] > 0 && Math.abs(o[key] - all[key]) > 1e-4 ? tidy(o[key] - all[key]) : 0);
      return { kind: 'opening', slack: { width: slack('width'), height: slack('height') }, frame: o.frame, plane: facts.plane || WORLD, offset: o.offset, width: o.width, sill: o.sill, height: o.height, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, z0: o.z0, z1: o.z1, lock: o.stiff ? { width: o.stiff, height: o.stiff } : {} };
    }
    function prismOf(facts, body) {
      const solid = body.solid; const pr = solid.profile; const w = compose(facts.placement, solid.frame);
      const sizes = Object.assign({}, pr ? pr.sizes : {}); const shapes = ['corners', ...Object.keys(sizes)];
      /** @type {any} */ const lock = {}; const ax = facts.axis; let axis = null;
      if (ax) {
        // A member's axis follows its body: the point at the far end moves with it, when nothing else uses it. An axis across the
        // extrusion (a railing's) says nothing of its length, but of its profile's.
        const d = turn(solid.frame, solid.dir); const run = ax.pts.length === 2 ? sub(ax.pts[1], ax.pts[0]) : null;
        const len = run ? Math.hypot(run[0], run[1], run[2]) : 0; const share = run && len > 1e-9 ? dot(run, d) / len : 0;
        if (Math.abs(share) > 0.99999) {
          const i = share > 0 ? 1 : 0;
          if (ax.ids && ax.users[i] === 1) axis = { id: ax.ids[i], at: ax.pts[i], dir: d, flat: ax.flat }; else lock.depth = 'axis';
        } else if (len > 1e-9) for (const key of shapes) lock[key] = 'axis';
      }
      if (layered(facts) && near(facts.layers.thickness, solid.depth, 5e-4)) lock.depth = 'layers';
      if (pr && pr.users > 1) for (const key of shapes) lock[key] = pr.typed ? 'typeprofile' : 'shared';
      if (solid.tapered) for (const key of ['depth', ...shapes]) lock[key] = 'tapered';
      const c = pr && pr.curve;
      if (!lock.corners && (!c || !c.straight || c.users > 1 || !pr.ring || pr.ring.length < 3 || /^IfcWall/.test(facts.type))) lock.corners = 'curve';
      // The holes stay where they are, so an outline must be known to go round them.
      if (!lock.corners && pr.holes && !pr.voids) lock.corners = 'voids';
      const label = /^Ifc(Slab|Covering|Plate)/.test(facts.type) ? 'thickness' : Math.abs(turn(w, solid.dir)[2]) > 0.999 ? 'height' : 'length';
      return { kind: 'prism', plane: facts.plane || WORLD, frame: w, dir: solid.dir, depth: solid.depth, profile: pr ? { kind: pr.kind, at: pr.at || null } : null, sizes, ring: pr && pr.ring ? pr.ring.map((q) => q.slice(0, 2)) : null, voids: (pr && pr.voids) || [], axis, label, volume: /^IfcBuildingElementProxy$/.test(facts.type), lock };
    }
    /** The corners of a profile's sizes about its position (a round one by 24 points, an I by its section, another section by its outer box). */
    function ringOf(s) {
      const at = s.profile && s.profile.at;
      if (!at || !s.ring) return s.ring;
      const kind = s.profile.kind; const x = s.sizes.x / 2; const y = s.sizes.y / 2;
      const rx = kind === 'ellipse' ? s.sizes.x : s.sizes.radius; const ry = kind === 'ellipse' ? s.sizes.y : s.sizes.radius;
      const w = (s.sizes.wall || 0) / 2; const q = y - (s.sizes.flange || 0);
      const local = kind === 'i' && w && q < y ? [[-x, -y], [x, -y], [x, -q], [w, -q], [w, q], [x, q], [x, y], [-x, y], [-x, q], [-w, q], [-w, -q], [-x, -q]] : ['circle', 'circle_hollow', 'ellipse'].includes(kind) ? Array.from({ length: 24 }, (_, i) => [rx * Math.cos(i * Math.PI / 12), ry * Math.sin(i * Math.PI / 12)]) : [[-x, -y], [x, -y], [x, y], [-x, y]];
      return local.map((q) => [at.o[0] + at.x[0] * q[0] + at.y[0] * q[1], at.o[1] + at.x[1] * q[0] + at.y[1] * q[1]]);
    }

    /**
     * An element's shape as the change set leaves it, for the inspector's measures and the 3D view's handles: `kind` and its measures,
     * `lock` the reason per measure that cannot change, or kind '' with `why`.
     * @param {any} facts @param {any[]} [ops] the change set's steps @returns {any}
     */
    function stateOf(facts, ops = []) {
      if (!facts) return none('none');
      const type = String(facts.type || ''); const whole = String(facts.wholeType || ''); const body = bodyOf(facts);
      if (/^Ifc(Space|Site|Building|BuildingStorey|SpatialZone|ExternalSpatialElement|Facility|FacilityPart|Grid|Annotation|Project)$/.test(type)) return none('spatial');
      if (facts.curtain) return none('curtain');
      if (/^IfcRoof/.test(type) || /^IfcRoof/.test(whole)) return none('roof');
      if (/^Ifc(Stair|Ramp)/.test(type) || /^Ifc(Stair|Ramp)/.test(whole)) return none('stair');
      // A piece of wall in an opening has the opening's measures, as a door in it has (P-2546).
      if (/^Ifc(Opening|Door|Window)/.test(type) || (/^IfcWall/.test(type) && facts.opening)) return facts.opening ? pending(openingOf(facts), facts, ops) : none('opening');
      if (!facts.placement) return none('none');
      if (['none', 'parts', 'several', 'mapped'].includes(body.form)) return none(body.form);
      if (facts.shared || body.item.users > 1) return none('shared');
      const own = /^IfcWall/.test(type) ? wallOf(facts, body) : /^IfcSlab/.test(type) ? slabOf(facts, body) : null;
      if (own) return pending(own, facts, ops);
      const layer = layerOf(facts, body); if (layer) return pending(layer, facts, ops);
      if (body.form === 'extrusion') return pending(prismOf(facts, body), facts, ops);
      // A wall with its axis whose body is no longer one upright profile, or not cut along whole planes from above, is cut in a way the core does not take (G579).
      if (/^IfcWall/.test(type) && facts.axis && facts.axis.pts.length === 2 && !['revolved', 'disk', 'sweep'].includes(body.form)) return none('cutwall');
      return none(['boolean', 'primitive'].includes(body.form) ? body.form : ['revolved', 'disk', 'sweep'].includes(body.form) ? 'sweep' : 'faces');
    }

    /** The change set's steps on an element, applied to its shape as read; one whose outcome only the core knows blocks it. */
    function pending(state, facts, ops) {
      const mine = (id) => id !== null && id !== undefined && (Number(id) === facts.id || (!!facts.guid && String(id) === facts.guid));
      const host = facts.opening ? facts.opening.wall : null; const unit = facts.unit || 1;
      const solid = bodyOf(facts).solid; const pr = solid && solid.profile; const c = pr && pr.curve;
      let s = copy(state);
      for (const op of ops || []) {
        holesAfter(s, op);
        const listed = Array.isArray(op.ids) ? op.ids : []; const hit = mine(op.id) || listed.some(mine);
        // Flytta öppning along the wall it is in; to another wall, only the core knows what it becomes.
        if (hit && op.tool === 'move_opening' && s.kind === 'opening' && Number(op.wall_id) === host) { for (const key of ['offset', 'sill']) if (typeof op[key] === 'number') s[key] = op[key]; continue; }
        if ((hit && UNKNOWN.includes(op.tool)) || (host && [op.id, ...listed].some((x) => Number(x) === host))) return none('pending');
        if (op.tool === 'edit_surface_layer' && hit) {
          if (s.kind !== 'layer' || op.underside) return none('pending');
          s.surface = copy(op.surface); s.length = op.length || null; if (typeof op.thickness === 'number') s.thickness = op.thickness;
        } else if (op.tool === 'transform_elements' && hit) s = shifted(s, [op.dx || 0, op.dy || 0, op.dz || 0]);
        else if (op.tool === 'edit_element' && hit) {
          if (op.type || FORMS.some((key) => op[key] !== undefined && op[key] !== null)) return none('pending');
          if (typeof op.top === 'number' && s.kind === 'slab') s.top = op.top;
          if (s.kind === 'prism') { if (!reshaped(s, op)) return none('pending'); continue; }
          if (op.shape || op.arcs || (op.outline && op.outline.some((q) => q.length === 4))) return none('pending');
          if (typeof op.base === 'number' && s.kind === 'wall') s.z = op.base;
          for (const key of ['height', 'thickness', 'offset', 'width', 'sill']) if (typeof op[key] === 'number' && s[key] !== undefined) s[key] = tidy(op[key] + ((s.slack || {})[key] || 0));
          if (op.outline && s.outline) s.outline = op.outline.map((q) => q.slice(0, 2));
          for (const key of ['start', 'end']) if (op[key] && s[key]) s[key] = op[key].slice(0, 2);
        } else if (op.tool === 'set_entity_attributes' && s.kind === 'prism') {
          const a = op.attributes || {}; const id = Number(op.id);
          const point = (i, q) => { if (s.ring && i < s.ring.length) s.ring[i] = [q[0] * unit, q[1] * unit]; };
          if (id === solid.id && typeof a.Depth === 'number') s = longer(s, a.Depth * unit);
          if (pr && id === pr.id) { for (const [key, name] of Object.entries(SIZES[pr.kind] || {})) if (typeof a[name] === 'number') s.sizes[key] = a[name] * unit; s.ring = ringOf(s); }
          if (c && c.ids && Array.isArray(a.Coordinates)) c.ids.forEach((p, i) => { if (p === id) point(i, a.Coordinates); });
          if (c && c.list === id && Array.isArray(a.CoordList)) c.order.forEach((j, i) => point(i, a.CoordList[j - 1]));
        }
      }
      return s;
    }
    /**
     * Where an element is in its storey's plane, for a part placed in it: the middle of its body and its start, its foot and its direction in
     * degrees; null when it has no place, or only the core knows it after the change set's steps. @param {any} facts @param {any[]} [ops]
     * @returns {{middle: number[], start: number[], z: number, rotation: number}|null}
     */
    function standOf(facts, ops = []) {
      const s = stateOf(facts, ops); if (!facts || !facts.placement || s.why === 'pending') return null;
      const plane = facts.plane || WORLD; const angle = (/** @type {number[]} */ d) => { const a = Math.round(Math.atan2(d[1], d[0]) * 180 / Math.PI * 1e4) / 1e4; return (a + 360) % 360; };
      const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 || 0; const made = (/** @type {number[]} */ mid, /** @type {number[]} */ start, /** @type {number} */ z, /** @type {number} */ rotation) => ({ middle: [mm(mid[0]), mm(mid[1])], start: [mm(start[0]), mm(start[1])], z: mm(z), rotation });
      if (s.kind === 'wall') {
        const d = [s.end[0] - s.start[0], s.end[1] - s.start[1]]; const l = Math.hypot(d[0], d[1]) || 1; const a = [s.start[0] - d[1] / l * s.off, s.start[1] + d[0] / l * s.off];
        return made([a[0] + d[0] / 2, a[1] + d[1] / 2], a, s.z, angle(d));
      }
      if (s.kind === 'prism' && s.ring && stands(s) === 1) {
        const [x0, x1, y0, y1] = [0, 1].flatMap((i) => { const v = s.ring.map((/** @type {number[]} */ q) => q[i]); return [Math.min(...v), Math.max(...v)]; }); const long = x1 - x0 >= y1 - y0; const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
        const at = (/** @type {number} */ px, /** @type {number} */ py) => into(s.plane, out(s.frame, [px, py, 0]));
        return made(at(x, y), long ? at(x0, y) : at(x, y0), footOf(s), angle(intoDir(s.plane, long ? s.frame.x : s.frame.y)));
      }
      const o = into(plane, facts.placement.o); return made(o, o, o[2], angle(intoDir(plane, facts.placement.x)));
    }
    /** Whether an extrusion stands in its storey's plane (1), lies level in it (0) or neither (-1). */
    const stands = (s) => { const z = Math.abs(intoDir(s.plane, turn(s.frame, s.dir))[2]); return z > 1 - 1e-6 ? 1 : z < 1e-6 ? 0 : -1; };
    /** The height of a standing extrusion's foot, or of a lying one's axis, above its storey. */
    const footOf = (s) => { const o = into(s.plane, s.frame.o)[2]; return stands(s) === 1 ? Math.min(o, o + intoDir(s.plane, turn(s.frame, s.dir))[2] * s.depth) : o; };
    /** An extrusion's state after an edit_element of the change set, changed in place; false when only the core knows the outcome. */
    function reshaped(s, op) {
      const g = Object.fromEntries(Object.entries(op.shape || {}).filter(([, v]) => v !== null && v !== undefined));
      if (op.start || op.end || g.profile || g.section || g.fillet) return false;
      const lift = (z) => { s.frame.o = add(s.frame.o, turn(s.plane, [0, 0, z])); };
      if (typeof g.depth === 'number') { const foot = footOf(s); Object.assign(s, longer(s, g.depth)); if (stands(s) === 1) lift(foot - footOf(s)); }
      for (const key of Object.keys(s.sizes)) if (typeof g[key] === 'number') s.sizes[key] = g[key];
      if (op.shape) s.ring = ringOf(s);
      if (op.outline) s.ring = op.outline.map((q) => { const o = into(s.plane, s.frame.o); return into(s.frame, out(s.plane, [q[0], q[1], o[2]])).slice(0, 2); });
      if (typeof op.base === 'number') lift(op.base - footOf(s));
      return true;
    }
    /** The state moved by [dx, dy, dz] in its storey's plane. */
    function shifted(state, d) {
      const s = copy(state); const flat = (q) => [q[0] + d[0], q[1] + d[1]];
      if (s.kind === 'wall') { s.start = flat(s.start); s.end = flat(s.end); s.z += d[2]; }
      else if (s.kind === 'slab') { s.outline = s.outline.map(flat); s.top += d[2]; s.voids = (s.voids || []).map((r) => r.map(flat)); for (const x of s.holes || []) x.outline = x.outline.map(flat); }
      else if (s.kind === 'opening') { const w = turn(s.plane, d); s.offset += dot(w, s.frame.x); s.sill += dot(w, s.frame.z); }
      else if (s.kind === 'prism') s.frame.o = add(s.frame.o, turn(s.plane, d));
      else if (s.kind === 'layer') { const w = turn(s.plane, d); s.surface.points = s.surface.points.map((p) => add(p, w).map(tidy)); }
      return s;
    }
    /** A prism of another length from the same start, its axis with it. */
    function longer(state, depth) {
      const s = copy(state);
      if (s.axis) s.axis.at = add(s.axis.at, s.axis.dir, depth - s.depth);
      s.depth = depth;
      return s;
    }

    /** A wall's unit vector along it and its length. */
    const along = (s) => { const d = [s.end[0] - s.start[0], s.end[1] - s.start[1]]; const l = Math.hypot(d[0], d[1]) || 1; return { u: [d[0] / l, d[1] / l], l }; };
    /** A wall's four corners in its storey's plane. */
    const footprint = (s) => { const { u } = along(s); const at = (q, k) => [q[0] - u[1] * k, q[1] + u[0] * k]; const [lo, hi] = [s.off - s.thickness / 2, s.off + s.thickness / 2]; return [at(s.start, lo), at(s.end, lo), at(s.end, hi), at(s.start, hi)]; };
    /** The most height a wall has under the planes that cut it, as the core finds it (cut_extent): their highest point over its foot; Infinity for one that is not cut. @param {any} s */
    function room(s) {
      const cuts = s.cuts || []; if (!cuts.length) return Infinity;
      const ring = footprint(s); const h = (g, p) => g[0] * p[0] + g[1] * p[1] + g[2]; const pts = ring.slice();
      cuts.forEach((g, i) => cuts.slice(0, i).forEach((k, j) => {
        ring.forEach((p, m) => { const q = ring[(m + 1) % 4]; const [d, e] = [h(g, p) - h(k, p), h(g, q) - h(k, q)]; if (d * e < 0) pts.push([0, 1].map((n) => p[n] + d / (d - e) * (q[n] - p[n]))); });
        // Where three planes meet over the wall, as at the top of a hipped roof.
        for (const l of cuts.slice(0, j)) {
          const [a, b, c] = [0, 1, 2].map((n) => g[n] - k[n]); const [d, e, f] = [0, 1, 2].map((n) => g[n] - l[n]); const w = a * e - b * d; if (Math.abs(w) < 1e-12) continue;
          const p = [(b * f - e * c) / w, (d * c - a * f) / w]; const side = ring.map((q, m) => { const r = ring[(m + 1) % 4]; return (r[0] - q[0]) * (p[1] - q[1]) - (r[1] - q[1]) * (p[0] - q[0]); });
          if (side.every((v) => v >= -1e-9)) pts.push(p);
        }
      }));
      return Math.max(...pts.map((p) => Math.min(...cuts.map((g) => h(g, p))))) - s.z;
    }
    /** The body as a ring in the model's world and the way it runs from it. @param {any} s @returns {{ring: number[][], run: number[]}|null} */
    function bodyLines(s) {
      if (s.kind === 'wall') {
        const { u } = along(s); const lo = s.off - s.thickness / 2; const hi = s.off + s.thickness / 2;
        const at = (q, k) => out(s.plane, [q[0] - u[1] * k, q[1] + u[0] * k, s.z]);
        return { ring: [at(s.start, lo), at(s.end, lo), at(s.end, hi), at(s.start, hi)], run: turn(s.plane, [0, 0, s.height]) };
      }
      if (s.kind === 'slab') return { ring: s.outline.map((q) => out(s.plane, [q[0], q[1], s.top - s.thickness])), run: turn(s.plane, [0, 0, s.thickness]) };
      if (s.kind === 'opening') {
        const at = (x, z) => out(s.frame, [x, s.y0, z]); const x1 = s.offset + s.width; const z1 = s.sill + s.height;
        return { ring: [at(s.offset, s.sill), at(x1, s.sill), at(x1, z1), at(s.offset, z1)], run: turn(s.frame, [0, s.y1 - s.y0, 0]) };
      }
      if (s.kind === 'prism' && s.ring) return { ring: s.ring.map((q) => out(s.frame, [q[0], q[1], 0])), run: turn(s.frame, s.dir.map((v) => v * s.depth)) };
      return null;
    }
    /** The sketch's lines: the ring at both ends, and what joins them (none for a round one). @param {any} s @returns {number[][][]} */
    function linesOf(s) {
      const b = bodyLines(s);
      if (!b) return [];
      const far = b.ring.map((p) => add(p, b.run)); const closed = (r) => r.concat([r[0]]);
      const holes = (s.holes || []).flatMap((x) => [s.top, s.top - s.thickness].map((z) => closed(x.outline.map((q) => out(s.plane, [q[0], q[1], z])))));
      const voids = (s.voids || []).flatMap((r) => { const near = r.map((q) => (s.kind === 'slab' ? out(s.plane, [q[0], q[1], s.top - s.thickness]) : out(s.frame, [q[0], q[1], 0]))); return [closed(near), closed(near.map((p) => add(p, b.run)))]; });
      return [closed(b.ring), closed(far), ...holes, ...voids].concat(b.ring.length <= 20 ? b.ring.map((p, i) => [p, far[i]]) : []);
    }

    /**
     * Whether the sides of an extrusion are moved one at a time: those of an outline of straight lines, and those of a volume's
     * rectangle, which a column's or a beam's size changes from its middle instead (P-2447). @param {any} s
     */
    const bySides = (s) => s.kind === 'prism' && !!s.ring && !!s.profile && (s.profile.kind === 'arbitrary' ? !s.lock.corners : s.profile.kind === 'rectangle' && !!s.volume && !s.lock.x && !s.lock.y);
    /** A side moved `d` metres out: an outline's corners, or a rectangle's size and its middle; `no` says why nothing comes of it. */
    function sideMoved(state, i, d) {
      const s = copy(state); const got = sides.moveSide(s.ring, i, d);
      if (!got.ok) return Object.assign(s, { no: 'cross' });
      const at = s.profile.at;
      if (!at) { s.ring = got.ring; return sides.holds(s.ring, s.voids) ? s : Object.assign(s, { no: 'hole' }); }
      const w = /** @type {any} */ (sides.sidesOf(s.ring).find((x) => x.i === i)).out;
      const key = Math.abs(w[0] * at.x[0] + w[1] * at.x[1]) > 0.5 ? 'x' : 'y';
      s.sizes[key] = tidy(s.sizes[key] + d);
      s.frame.o = add(s.frame.o, turn(s.frame, [w[0] * d / 2, w[1] * d / 2, 0]));
      s.ring = ringOf(s);
      return s;
    }

    /**
     * The handles of a shape in the model's world: each at `at`, dragged along `axis` (a unit vector) or, a corner, in the plane at its
     * height (`plane`: its origin and two axes, in which `q` is the corner); `field` the measure it changes, `value` what that is now
     * and `gain` how much of it a metre of the drag is.
     * @param {any} s @returns {Array<{key: string, at: number[], axis: number[]|null, plane?: {o: number[], x: number[], y: number[]}, field: string, value: number, gain: number, mid?: boolean, q?: number[]}>}
     */
    function handles(s) {
      /** @type {any[]} */ const list = []; const b = bodyLines(s);
      if (!b) return list;
      const put = (key, at, axis, field, value, gain, lock) => { if (!s.lock[lock || field]) list.push({ key, at, axis, field, value, gain }); };
      const corner = (key, at, plane, q, mid) => list.push({ key, at, axis: null, plane, field: 'corner', value: 0, gain: 0, mid, q: q.slice() });
      const up = [0, 0, 1]; const down = [0, 0, -1];
      if (s.kind === 'wall') {
        const { u } = along(s); const mid = [(s.start[0] + s.end[0]) / 2, (s.start[1] + s.end[1]) / 2];
        const at = (k, z) => out(s.plane, [mid[0] - u[1] * k, mid[1] + u[0] * k, z]);
        put('top', at(s.off, s.z + s.height), up, 'height', s.height, 1);
        put('bottom', at(s.off, s.z), down, 'height', s.height, 1, 'base');
        for (const side of [1, -1]) put(side > 0 ? 'left' : 'right', at(s.off + side * s.thickness / 2, s.z + s.height / 2), turn(s.plane, [-u[1] * side, u[0] * side, 0]), 'thickness', s.thickness, 2);
      } else if (s.kind === 'slab') {
        const n = s.outline.length; const plane = { o: out(s.plane, [0, 0, s.top]), x: s.plane.x, y: s.plane.y };
        const next = (i) => s.outline[(i + 1) % n]; const on = (i, k) => s.outline[i].map((v, j) => v + (next(i)[j] - v) * k);
        const at = (q, z) => out(s.plane, [q[0], q[1], z]);
        s.outline.forEach((q, i) => corner('corner:' + i, at(q, s.top), plane, q, false));
        if (n <= 60) s.outline.forEach((_q, i) => corner('mid:' + i, at(on(i, 0.5), s.top), plane, on(i, 0.5), true));
        // The corners of its openings, and what lies between them.
        (s.holes || []).forEach((x, k) => { if (x.outline.length <= 24) x.outline.forEach((q, j) => {
          const p = x.outline[(j + 1) % x.outline.length]; const half = [(q[0] + p[0]) / 2, (q[1] + p[1]) / 2];
          corner(`hole:${j}:${k}`, at(q, s.top), plane, q, false); corner(`holemid:${j}:${k}`, at(half, s.top), plane, half, true);
        }); });
        // The two faces a third along the longest side, clear of its middle and its corners.
        const len = (i) => Math.hypot(next(i)[0] - s.outline[i][0], next(i)[1] - s.outline[i][1]);
        const i = s.outline.reduce((m, _q, k) => (len(k) > len(m) ? k : m), 0);
        put('top', at(on(i, 0.3), s.top), up, 'thickness', s.thickness, 1, 'top');
        put('bottom', at(on(i, 0.7), s.top - s.thickness), down, 'thickness', s.thickness, 1);
      } else if (s.kind === 'opening') {
        const at = (x, z) => out(s.frame, [x, (s.y0 + s.y1) / 2, z]); const x = s.offset + s.width / 2; const z = s.sill + s.height / 2; const u = s.frame.x;
        if (s.lock.width) { put('along', at(x, z), u, 'offset', s.offset, 1); put('bottom', at(x, s.sill), up, 'sill', s.sill, 1); return list; }
        put('right', at(s.offset + s.width, z), u, 'width', s.width, 1);
        put('left', at(s.offset, z), u.map((v) => -v), 'width', s.width, 1);
        put('top', at(x, s.sill + s.height), up, 'height', s.height, 1);
        put('bottom', at(x, s.sill), down, 'height', s.height, 1);
      } else {
        const dir = turn(s.frame, s.dir); const foot = out(s.frame, middle(s.ring)); const half = add(foot, b.run, 0.5); const at = s.profile && s.profile.at;
        put('end', add(foot, b.run), dir, 'depth', s.depth, 1);
        put('start', foot, dir.map((v) => -v), 'depth', s.depth, 1);
        if (at && !bySides(s)) {
          const whole = s.profile.kind === 'ellipse' || (s.sizes.radius && !s.sizes.x) ? 1 : 2;
          for (const [key, d] of s.sizes.radius && !s.sizes.x ? [['radius', at.x]] : [['x', at.x], ['y', at.y]]) {
            const w = turn(s.frame, [d[0], d[1], 0]);
            if (s.sizes[key]) put('size:' + key, add(half, w, s.sizes[key] / whole), w, key, s.sizes[key], whole);
          }
        }
        if (s.profile && s.profile.kind === 'arbitrary' && !s.lock.corners) {
          // The corners at the end that lies highest, where they are seen.
          const o = add(s.frame.o, b.run, b.run[2] > 0 ? 1 : 0); const plane = { o, x: s.frame.x, y: s.frame.y };
          s.ring.forEach((q, i) => corner('corner:' + i, add(o, turn(s.frame, [q[0], q[1], 0])), plane, q, false));
        }
        // Each straight side at half the volume's height; its measure is the way to the side opposite, or how far it goes.
        if (bySides(s)) for (const x of sides.sidesOf(s.ring)) list.push({ key: 'side:' + x.i, at: add(out(s.frame, [x.mid[0], x.mid[1], 0]), b.run, 0.5), axis: turn(s.frame, [x.out[0], x.out[1], 0]), field: x.across === null ? 'aside' : 'across', value: x.across === null ? 0 : tidy(x.across), gain: 1 });
      }
      return list;
    }

    /**
     * The shape with a handle dragged `d` metres along its axis, or a corner to the point `d` of its plane. A measure stays at least a
     * millimetre and an opening within its wall. @param {any} state @param {string} key @param {any} d @returns {any}
     */
    function moved(state, key, d) {
      let s = copy(state); const [what, of, k] = key.split(':'); const i = Number(of);
      const grown = (v, k) => Math.max(LEAST, mm(v + k)); const hold = (v, lo, hi) => mm(Math.min(Math.max(v, lo), hi));
      const hole = what === 'hole' || what === 'holemid';
      if (what === 'side') return sideMoved(state, i, d);
      if (hole || what === 'corner' || what === 'mid') {
        const q = [mm(d[0]), mm(d[1])]; const ring = hole ? s.holes[Number(k)].outline : s.kind === 'slab' ? s.outline : s.ring;
        if (what === 'mid' || what === 'holemid') ring.splice(i + 1, 0, q); else ring[i] = q;
        if (!hole && !sides.holds(ring, s.voids)) s.no = 'hole';
      } else if (s.kind === 'wall') {
        if (key === 'top') s.height = Math.min(grown(s.height, d), Math.max(tidy(room(state)), state.height));
        else if (key === 'bottom') { const h = grown(s.height, d); s.z -= h - s.height; s.height = h; } else s.thickness = grown(s.thickness, 2 * d);
      } else if (s.kind === 'slab') { const h = grown(s.thickness, d); if (key === 'top') s.top += h - s.thickness; s.thickness = h; }
      else if (s.kind === 'opening') {
        if (key === 'along') s.offset = hold(s.offset + d, s.x0, s.x1 - s.width);
        else if (key === 'right') s.width = hold(s.width + d, 0.01, s.x1 - s.offset);
        else if (key === 'left') { const end = s.offset + s.width; s.offset = hold(s.offset - d, s.x0, end - 0.01); s.width = tidy(end - s.offset); }
        else if (key === 'top') s.height = hold(s.height + d, 0.01, s.z1 - s.sill);
        else if (s.lock.height) s.sill = hold(s.sill + d, s.z0, s.z1 - s.height);
        else { const top = s.sill + s.height; s.sill = hold(s.sill - d, s.z0, top - 0.01); s.height = tidy(top - s.sill); }
      } else if (what === 'size') { s.sizes[of] = grown(s.sizes[of], d * (of === 'radius' || s.profile.kind === 'ellipse' ? 1 : 2)); s.ring = ringOf(s); }
      else {
        const was = s.depth;
        s = longer(s, grown(was, d));
        if (key === 'start') s.frame.o = add(s.frame.o, turn(s.frame, s.dir), was - s.depth);
      }
      return s;
    }

    /**
     * The measures for the inspector: `key` names the measure, `field` the state's, `lock` why it cannot change. @param {any} s
     * @returns {Array<{key: string, field: string, value: number, lock: string, signed?: boolean, most?: number}>} most: the highest it can be, under a roof's cut
     */
    function measures(s) {
      const row = (key, value, field = key, more = {}) => Object.assign({ key, field, value: tidy(value), lock: s.lock[field] || '' }, more);
      if (s.kind === 'wall') return [row('length', along(s).l), row('height', s.height, 'height', s.cuts && s.cuts.length ? { most: Math.max(tidy(room(s)), s.height) } : {}), row('thickness', s.thickness)];
      // `level`: the top's height above the storey, which a slab of layers has too (its top handle changes the thickness).
      if (s.kind === 'slab') return [row('thickness', s.thickness), row('top', s.top, 'level', { signed: true })];
      if (s.kind === 'opening') return [row('width', s.width - s.slack.width), row('height', s.height - s.slack.height), row('sill', s.sill, 'sill', { signed: true }), row('offset', s.offset, 'offset', { signed: true })];
      if (s.kind === 'layer') return [row(s.label, s.thickness, 'thickness')];
      if (s.kind === 'prism') return [row(s.label, s.depth, 'depth')].concat(Object.keys(s.sizes).map((key) => row('size.' + key, s.sizes[key], key)));
      return [];
    }
    /** The shape with a measure given a value: a wall's length at its end, an extrusion's at its far end. @param {any} state @param {string} field @param {number} value */
    function given(state, field, value) {
      const s = copy(state); const v = tidy(value);
      if (s.lock[field] || !Number.isFinite(v)) return s;
      if (s.kind === 'wall' && field === 'length') { const { u } = along(s); s.end = [tidy(s.start[0] + u[0] * v), tidy(s.start[1] + u[1] * v)]; }
      else if (s.kind === 'slab' && field === 'level') s.top = v;
      else if (s.kind === 'prism' && field === 'depth') return longer(s, v);
      else if (s.kind === 'prism') { s.sizes[field] = v; s.ring = ringOf(s); } else s[field] = tidy(v + ((s.slack || {})[field] || 0));
      return s;
    }
    /** A slab's outline, or that of its opening `hole`, without one of its corners; the shape as it was with three left, and `no` where a hole would then lie outside. @param {any} state @param {number} i @param {number} [hole] */
    function without(state, i, hole) {
      const s = copy(state); const ring = s.kind !== 'slab' ? null : hole === undefined ? s.outline : (s.holes[hole] || {}).outline;
      if (ring && ring.length > 3 && i >= 0 && i < ring.length) { ring.splice(i, 1); if (hole === undefined && !sides.holds(ring, s.voids)) s.no = 'hole'; }
      return s;
    }

    /** Whether edit_element takes the change of an extrusion (the core's shape_frame and edit_shape). */
    function takesShape(facts, a, b) {
      const way = stands(a); const body = bodyOf(facts);
      if (way < 0 || !facts.plane || body.form !== 'extrusion' || !a.profile || Math.abs(Math.abs(a.dir[2]) - 1) > 1e-9) return false;
      if (/^Ifc(Wall|Slab|Roof|Stair|Feature|Projection|Voiding)/.test(String(facts.type)) || /^Ifc(CurtainWall|Stair|Ramp|Roof)/.test(String(facts.wholeType || ''))) return false;
      if (Object.keys(b.sizes).some((key) => Math.abs(a.sizes[key] - b.sizes[key]) > 1e-7) && !SECTIONS.includes(a.profile.kind)) return false;
      return way === 1 || a.profile.kind !== 'arbitrary' || !(a.ring || []).some((q, i) => Math.hypot(q[0] - b.ring[i][0], q[1] - b.ring[i][1]) > 1e-7);
    }
    /**
     * The corners of an element's outline in its storey's plane as the change set leaves them, for Redigera form in plan (P-1009): a
     * standing extrusion of an outline of its own, which edit_element takes with other corners, also more or fewer. @param {any} facts
     * @param {any[]} [ops] @returns {{ring: number[][]|null, why: string, voids?: number[][][]}} voids: the holes in it, which keep their places; why: the reason without them, as `why` and `lock` give it
     */
    function planRing(facts, ops = []) {
      const no = (/** @type {string} */ why) => ({ ring: null, why }); const s = stateOf(facts, ops);
      if (!s.kind) return no(s.why || 'none');
      if (s.kind === 'slab') return { ring: s.outline, why: '', voids: s.voids };
      if (s.kind !== 'prism' || !s.ring) return no('none');
      if (!facts.plane || stands(s) !== 1) return no('lying');
      if (!s.profile || s.profile.kind !== 'arbitrary') return no('section');
      if (s.lock.corners) return no(s.lock.corners);
      if (!takesShape(facts, s, s)) return no('boolean');
      const flat = (/** @type {number[][]} */ r) => r.map((q) => into(s.plane, out(s.frame, [q[0], q[1], 0])).slice(0, 2).map(tidy)); return { ring: flat(s.ring), why: '', voids: s.voids.map(flat) };
    }
    /** What the depths given in steps here are: height, length or thickness, by the element and the depth (G580). @type {Map<string, string>} */ const depthNames = new Map();
    /** @param {any} id @param {number} depth @returns {string} */ const depthName = (id, depth) => depthNames.get(id + ':' + depth) || '';
    /**
     * The change set's steps from one shape to another of the same element. @param {any} facts @param {any} a @param {any} b
     * @returns {Array<{tool: string, args: any}>}
     */
    function steps(facts, a, b) {
      /** @type {any[]} */ const list = []; const id = facts.id; const unit = facts.unit || 1;
      const differs = (x, y) => Math.abs(x - y) > 1e-7; const off = (p, q) => differs(p[0], q[0]) || differs(p[1], q[1]);
      const move = (d) => { const v = d.map(tidy); const goes = v.some(Boolean); if (goes) list.push({ tool: 'transform_elements', args: { ids: [id], dx: v[0], dy: v[1], dz: v[2] } }); return goes; };
      const edit = (keys, more = {}) => { const args = Object.assign({ id }, more); for (const key of keys) if (differs(a[key], b[key])) args[key] = tidy(b[key] - ((a.slack || {})[key] || 0)); if (Object.keys(args).length > 1) list.push({ tool: 'edit_element', args }); };
      if (a.kind === 'wall') {
        const ends = {};
        for (const key of ['start', 'end']) if (off(a[key], b[key])) ends[key] = b[key].map(tidy);
        edit(['height', 'thickness'], Object.assign(ends, differs(a.z, b.z) ? { base: tidy(b.z) } : {}));
      } else if (a.kind === 'slab') {
        edit(['top', 'thickness'], JSON.stringify(a.outline) !== JSON.stringify(b.outline) ? { outline: b.outline.map((q) => q.map(tidy)) } : {});
        for (const x of b.holes || []) { const was = (a.holes || []).find((y) => y.id === x.id); if (was && JSON.stringify(was.outline) !== JSON.stringify(x.outline)) list.push({ tool: 'edit_element', args: { id: x.id, outline: x.outline.map((q) => q.map(tidy)) } }); }
      } else if (a.kind === 'layer') {
        // Its surface and its length as they are: the core takes away a length that is not given again.
        if (differs(a.thickness, b.thickness)) list.push({ tool: 'edit_surface_layer', args: { id, surface: b.surface, thickness: tidy(b.thickness), underside: null, length: b.length } });
      } else if (a.kind === 'opening') edit(['offset', 'width', 'sill', 'height']);
      else if (a.kind === 'prism' && takesShape(facts, a, b)) {
        const args = { id }; const shape = {};
        for (const key of Object.keys(b.sizes)) if (differs(a.sizes[key], b.sizes[key])) shape[key] = tidy(b.sizes[key]);
        if (differs(a.depth, b.depth)) { shape.depth = tidy(b.depth); if (a.label) depthNames.set(id + ':' + shape.depth, a.label); }
        if (Object.keys(shape).length) args.shape = shape;
        if (stands(a) === 1) {
          if (differs(footOf(a), footOf(b))) args.base = tidy(footOf(b));
          const d = intoDir(a.plane, sub(b.frame.o, a.frame.o)); move([d[0], d[1], 0]);
        } else {
          const d = intoDir(a.plane, sub(b.frame.o, a.frame.o));
          // A pipe drawn out from its first end gets a new start, so that the ports and what is connected there go with that end alone.
          if (shape.depth !== undefined && d.some((v) => differs(v, 0)) && !differs(d[2], 0) && D.has('data/run-line') && D.require('data/run-line').isFlow(facts.type)) {
            delete shape.depth; if (!Object.keys(shape).length) delete args.shape;
            args.start = into(b.plane, b.frame.o).slice(0, 2).map(tidy);
          } else move(d);
        }
        if (a.ring && b.ring && a.profile.kind === 'arbitrary' && b.ring.some((q, i) => off(q, a.ring[i]))) args.outline = b.ring.map((q) => into(b.plane, out(b.frame, [q[0], q[1], 0])).slice(0, 2).map(tidy));
        if (Object.keys(args).length > 1) list.push({ tool: 'edit_element', args });
      } else if (a.kind === 'prism') {
        const solid = bodyOf(facts).solid; const pr = solid.profile; const c = pr && pr.curve; const file = (v) => Math.round(v / unit * 1e9) / 1e9 || 0;
        const set = (on, attributes) => list.push({ tool: 'set_entity_attributes', args: { id: on, attributes } });
        const went = move(intoDir(a.plane, sub(b.frame.o, a.frame.o)));
        if (differs(a.depth, b.depth)) {
          set(solid.id, { Depth: file(b.depth) });
          if (b.axis) set(b.axis.id, { Coordinates: b.axis.at.slice(0, b.axis.flat ? 2 : 3).map(file) });
        }
        const sizes = {};
        for (const key of Object.keys(b.sizes)) if (differs(a.sizes[key], b.sizes[key]) && (SIZES[pr.kind] || {})[key]) sizes[SIZES[pr.kind][key]] = file(b.sizes[key]);
        if (Object.keys(sizes).length) set(pr.id, sizes);
        const gone = c && a.ring && b.ring ? b.ring.map((q, i) => (off(q, a.ring[i]) ? i : -1)).filter((i) => i >= 0) : [];
        if (gone.length && c.ids) {
          const done = new Set();
          // A closed outline ends on its first corner, the same record or another at the same place.
          for (const i of gone) for (const at of i === 0 && c.closed ? [0, c.ids.length - 1] : [i]) if (!done.has(c.ids[at])) { done.add(c.ids[at]); set(c.ids[at], { Coordinates: b.ring[i].map(file) }); }
        } else if (gone.length) {
          const coords = Array.from({ length: c.coords }, () => [0, 0]);
          c.order.forEach((j, i) => { coords[j - 1] = b.ring[i % b.ring.length].map(file); });
          set(c.list, { CoordList: coords });
        }
        if (list.length && !went && facts.name) list.push({ tool: 'set_attributes', args: { items: [{ id, name: facts.name }] } });
      }
      return list;
    }

    /** The point of a handle's line nearest a ray, in metres from the handle; null when the ray runs along it. @param {any} handle @param {{origin: number[], direction: number[]}} ray */
    function onAxis(handle, ray) {
      const u = handle.axis; const l = Math.hypot(ray.direction[0], ray.direction[1], ray.direction[2]) || 1; const v = ray.direction.map((x) => x / l);
      const c = dot(u, v); const m = 1 - c * c; const d = sub(handle.at, ray.origin);
      return m < 1e-4 ? null : (c * dot(v, d) - dot(u, d)) / m;
    }
    /** Where a ray meets a corner's plane, in the plane's two axes; null when it does not. @param {any} handle @param {{origin: number[], direction: number[]}} ray */
    function onPlane(handle, ray) {
      const p = handle.plane; const n = [p.x[1] * p.y[2] - p.x[2] * p.y[1], p.x[2] * p.y[0] - p.x[0] * p.y[2], p.x[0] * p.y[1] - p.x[1] * p.y[0]];
      const k = dot(ray.direction, n); const far = Math.abs(k) < 1e-9 ? -1 : dot(sub(p.o, ray.origin), n) / k;
      return far > 0 ? dragTo(handle, add(ray.origin, ray.direction, far)) : null;
    }
    /** A point of the world as a handle's drag to it: metres along its axis, or the point of its plane. @param {any} handle @param {number[]} p */
    function dragTo(handle, p) { return handle.axis ? dot(sub(p, handle.at), handle.axis) : [dot(sub(p, handle.plane.o), handle.plane.x), dot(sub(p, handle.plane.o), handle.plane.y)]; }

    /** The prism of a part of a whole (a curtain wall's member or panel, whatever its class), as the change set leaves it; null for another body. @param {any} facts @param {any[]} [ops] */
    function partOf(facts, ops = []) {
      const body = bodyOf(facts);
      if (body.form !== 'extrusion' || !facts.placement || facts.shared || body.item.users > 1) return null;
      const s = pending(prismOf(facts, body), facts, ops);
      return s.kind ? s : null;
    }

    return { bodyOf, stateOf, standOf, prismOf: partOf, longer, WORLD, handles, bySides, moved, measures, room, given, without, planRing, steps, depthName, linesOf, bodyLines, onAxis, onPlane, dragTo, compose, out, into, turn, intoDir, SIZES, LEAST };
  });
})();
