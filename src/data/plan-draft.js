// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's parts with the steps of its change set done on them (P-338), for the building right meter and the AI's check_plan
 * (data/plan-meter), before the core has previewed them: what is drawn (walls, slabs, roofs, dormers on a drafted roof, existing
 * buildings, elements with a shape), what is moved, turned, mirrored, copied and deleted, and a wall's or slab's new measures. The
 * shapes are those of the core (python/ifc-model-ops: op_create_roof, op_create_dormer, existing_roof), simplified: walls are not
 * joined or cut under a roof. A step that changes the building's body and that only the core can do is listed in `left`, so that
 * the numbers say it is not counted; one that changes no body (a property, a space, a drawing) is not listed. The candidate file of
 * a preview has every step, so with one the numbers are read from it (partsOf in data/plan-meter), with `structureIn` here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-draft', ['data/mesh-model', 'data/step-attr', 'ai/many-steps', 'data/roof-faces', 'data/arc-outline'], (meshModel, stepAttr, many, roofs, arcs) => {
    const { tidyRing, convex, sidesOf, envelope, rising, zOf, roofFaces } = roofs;
    /** A drafted wall's thickness and height, a slab's and a roof's thickness, when the step leaves them to a type (metres). */
    const WALL = { thickness: 0.2, height: 3 }; const SLAB = 0.25;
    /** The steps that change the body or the ground of what the meter measures, and that are left when they cannot be drafted here. */
    const BODY = new Set(['create_wall', 'create_slab', 'create_roof', 'create_dormer', 'create_element', 'create_existing_building', 'edit_element', 'transform_elements', 'rotate_elements',
      'mirror_elements', 'copy_elements', 'array_elements', 'delete_elements', 'copy_building', 'align_walls', 'extend_walls', 'merge_walls', 'create_footings', 'create_coverings', 'change_class', 'change_type',
      'update_type', 'edit_type', 'create_terrain', 'cut_terrain', 'grade_terrain', 'normalize_georeference', 'rebase_coordinates', 'join_walls', 'clip_elements', 'merge_stacked', 'rebuild_as_extrusion', 'remove_representation', 'edit_storey', 'merge_storeys', 'attach_fill', 'move_spatial', 'move_opening', 'swap_fill', 'update_coverings']);
    /** edit_element's fields since core 1.57.0, whose outcome only the core knows. */
    const FORMS = ['slant', 'through', 'pitches', 'slope', 'top', 'depth', 'stair', 'heights', 'falls', 'level', 'straight', 'shape'];
    const RAD = Math.PI / 180;
    const num = (v, d) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
    const xy = (p) => [Number(p[0]) || 0, Number(p[1]) || 0];
    const isWall = (kind) => /^IfcWall/.test(kind);

    /** A point of a storey's plane in the model's own coordinates. @param {{origin: number[], angle: number}} f @param {number[]} q @param {number} z */
    const toWorld = (f, q, z) => { const c = Math.cos(f.angle); const s = Math.sin(f.angle); return [f.origin[0] + c * q[0] - s * q[1], f.origin[1] + s * q[0] + c * q[1], f.origin[2] + z]; };
    /** A point of the model in a storey's plane, z above the storey. */
    const fromWorld = (f, x, y, z) => { const c = Math.cos(f.angle); const s = Math.sin(f.angle); const dx = x - f.origin[0]; const dy = y - f.origin[1]; return [c * dx + s * dy, -s * dx + c * dy, z - f.origin[2]]; };
    /** A storey's plane as data/ifc-step gives it. */
    const frameOf = (st) => (st && st.frame && Array.isArray(st.frame.origin) ? { origin: st.frame.origin.map(Number), angle: Number(st.frame.angle) || 0 } : { origin: [0, 0, Number(st && st.elevation) || 0], angle: 0 });
    /** The project's own plane, where the site's steps lie. */
    const PROJECT = { origin: [0, 0, 0], angle: 0 };
    /**
     * A closed solid's triangles: a ring of the plane from its underside to its top, each a height or a function of x and y.
     * @param {number[][]} ring @param {any} f the plane @param {number|((x: number, y: number) => number)} z0 @param {number|((x: number, y: number) => number)} z1
     */
    function prism(ring, f, z0, z1) {
      const out = [];
      const at = (z, q) => (typeof z === 'function' ? z(q[0], q[1]) : z);
      const idx = meshModel.triangulate([ring.map((q) => [q[0], q[1], 0])]);
      const lo = ring.map((q) => toWorld(f, q, at(z0, q))); const hi = ring.map((q) => toWorld(f, q, at(z1, q)));
      for (let i = 0; i + 2 < idx.length; i += 3) for (const set of [lo, hi]) for (const k of [idx[i], idx[i + 1], idx[i + 2]]) out.push(...set[k]);
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        out.push(...lo[i], ...lo[j], ...hi[j], ...lo[i], ...hi[j], ...hi[i]);
      }
      return out;
    }
    /** The band `w` wide centred on the line from a to b, or null for a line of no length. */
    function band(a, b, w) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(l > 1e-6)) return null;
      const n = [-(b[1] - a[1]) / l * w / 2, (b[0] - a[0]) / l * w / 2];
      return [[a[0] + n[0], a[1] + n[1]], [a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]]];
    }

    // ---- roofs ---------------------------------------------------------------------------------------------------------
    /** The face's solid: from its underside up by its thickness at right angles to it. */
    const faceSolid = (face, f, base, thickness) => { const z = zOf(face.plane); const up = thickness * Math.hypot(1, face.plane.tan); return prism(face.ring, f, (x, y) => base + z(x, y), (x, y) => base + z(x, y) + up); };

    const DORMER_SIDES = { '-x': [-1, 0], '+x': [1, 0], '-y': [0, -1], '+y': [0, 1] };
    /**
     * A create_dormer step on a drafted roof (its ref): its front and its cheeks as boxes and prisms, and its own roof, in the roof's
     * plane; null when the roof has no face toward its side. As the core places it (op_create_dormer).
     * @param {any} op @param {{roof: any, base: number, f: any}} host
     */
    function dormerSolids(op, host) {
      const { roof, base, f } = host;
      const fall = DORMER_SIDES[String(op.side || '').toLowerCase()];
      if (!fall || !['gable', 'hip', 'shed'].includes(roof.shape)) return null;
      const n = [-fall[0], -fall[1]];
      const face = roof.faces.find((x) => { const l = Math.hypot(x.plane.gx, x.plane.gy); return l > 0 && (x.plane.gx * n[0] + x.plane.gy * n[1]) / l > 0.999; });
      if (!face) return null;
      const tan = Math.tan(roof.pitch * RAD); const lift = roof.thickness * Math.hypot(1, tan);
      const along = [Math.abs(n[1]), Math.abs(n[0])]; // the direction along the eaves, positive with the axis
      const wall0 = Math.min(...roof.ring.map((p) => p[0] * n[0] + p[1] * n[1]));
      const us = roof.ring.map((p) => p[0] * along[0] + p[1] * along[1]);
      const c = num(op.center, (Math.min(...us) + Math.max(...us)) / 2);
      const at = (u, v) => [along[0] * u + n[0] * (wall0 + v), along[1] * u + n[1] * (wall0 + v)];
      const gable = String(op.shape || 'gable').toLowerCase() !== 'shed';
      const hw = num(op.width, 1.8) / 2; const height = num(op.height, 1.3); const setback = num(op.setback, 0.5); const o = num(op.overhang, 0.2);
      const t = num(op.wall_thickness, 0.15); const tq = Math.tan(num(op.pitch, gable ? 35 : 10) * RAD); const thick = num(op.thickness, roof.thickness) * Math.hypot(1, tq);
      const ztop = (v) => v * tan + lift; const ze = ztop(setback) + height;
      const end = setback + height / (gable ? tan : Math.max(1e-3, tan - tq));
      const back = gable ? (ze + hw * tq - lift) / tan : end;
      const q = (u0, u1, v0, v1) => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
      const vOf = (x, y) => x * n[0] + y * n[1] - wall0; const uOf = (x, y) => x * along[0] + y * along[1];
      const roofZ = gable ? (x, y) => ze + (hw - Math.abs(uOf(x, y) - c)) * tq : (x, y) => ze + (vOf(x, y) - setback) * tq;
      const over = (z) => (x, y) => base + z(x, y);
      const surface = (x, y) => ztop(vOf(x, y)); const wallTop = gable ? () => ze : roofZ;
      const front = gable ? [q(c - hw, c, setback, setback + t), q(c, c + hw, setback, setback + t)] : [q(c - hw, c + hw, setback, setback + t)];
      const halves = gable ? [q(c - hw - o, c, setback - o, back), q(c, c + hw + o, setback - o, back)] : [q(c - hw - o, c + hw + o, setback - o, back)];
      return {
        walls: front.map((r) => prism(r, f, base + ztop(setback), over(roofZ))).concat([q(c - hw, c - hw + t, setback + t, end), q(c + hw - t, c + hw, setback + t, end)].map((r) => prism(r, f, over(surface), over((x, y) => Math.max(surface(x, y), wallTop(x, y)))))),
        roofs: halves.map((r) => prism(r, f, over(roofZ), over((x, y) => roofZ(x, y) + thick))),
      };
    }

    // ---- existing buildings and elements -------------------------------------------------------------------------------
    /** The smallest rotated rectangle's axes of a ring: its middle, unit direction of the longer side, length and width. */
    function rectangleOf(ring) {
      let best = null;
      for (const s of sidesOf(tidyRing(ring))) {
        const u = [(s.q[0] - s.p[0]) / s.l, (s.q[1] - s.p[1]) / s.l]; const v = [-u[1], u[0]];
        const us = ring.map((p) => p[0] * u[0] + p[1] * u[1]); const vs = ring.map((p) => p[0] * v[0] + p[1] * v[1]);
        const l = Math.max(...us) - Math.min(...us); const w = Math.max(...vs) - Math.min(...vs);
        if (best && l * w >= best.length * best.width - 1e-9) continue;
        const cu = (Math.max(...us) + Math.min(...us)) / 2; const cv = (Math.max(...vs) + Math.min(...vs)) / 2;
        const mid = [cu * u[0] + cv * v[0], cu * u[1] + cv * v[1]];
        best = l >= w ? { mid, u, length: l, width: w } : { mid, u: v, length: w, width: l };
      }
      return best;
    }
    /** A create_existing_building step's triangles in the project, or null when it does not say its height. @param {any} op @param {(x: number, y: number) => number|null} terrainAt */
    function existingTris(op, terrainAt) {
      const m = op.mesh;
      if (m && Array.isArray(m.points) && Array.isArray(m.triangles)) return m.triangles.flatMap((t) => t.flatMap((i) => (m.points[i] || [0, 0, 0]).map(Number)));
      if (!Array.isArray(op.outline) || op.outline.length < 3) return null;
      const ring = tidyRing(op.outline);
      const ground = ring.map((p) => terrainAt(p[0], p[1])).filter((z) => z !== null);
      const base = num(op.base, ground.length ? Math.min(...ground) : 0);
      const top = num(op.top, base + num(op.height, NaN));
      if (!(top > base)) return null;
      const r = op.roof; const shape = r ? r.shape || 'gable' : 'flat'; const eaves = r ? num(r.eaves, NaN) : NaN;
      if (shape === 'flat' || !(eaves < top) || !convex(ring)) return prism(ring, PROJECT, base, top);
      const rect = rectangleOf(ring); const short = r.ridge_along === 'short';
      const u = short ? [-rect.u[1], rect.u[0]] : rect.u; const v = [-u[1], u[0]];
      const length = short ? rect.width : rect.length; const half = (short ? rect.length : rect.width) / 2; const tan = (top - eaves) / half;
      const plane = (d, off) => rising([rect.mid[0] - d[0] * off, rect.mid[1] - d[1] * off], d, tan, 0, eaves);
      const planes = [plane(v, half), plane([-v[0], -v[1]], half)].concat(shape === 'hip' ? [plane(u, length / 2), plane([-u[0], -u[1]], length / 2)] : []);
      return envelope(ring, planes).flatMap((x) => prism(x.ring, PROJECT, base, zOf(x.plane)));
    }
    /** A create_element step's triangles in its storey's plane, or null when only the core knows its shape. @param {any} op @param {any} f */
    function elementTris(op, f) {
      const z = num(op.z, 0); const sh = op.shape;
      if (!sh || op.part_of || !(Number(sh.depth) > 0)) return null;
      const depth = Number(sh.depth);
      if (sh.profile === 'polygon') return Array.isArray(sh.outline) && sh.outline.length >= 3 ? prism(arcs.chords(sh.outline).map(xy), f, z, z + depth) : null;
      const round = /^circle/.test(sh.profile || ''); const x = round ? 2 * num(sh.radius, 0) : num(sh.x, 0); const y = round ? x : num(sh.y, x);
      if (!Array.isArray(op.at) || !(x > 0)) return null;
      const a = num(op.rotation, 0) * RAD; const at = xy(op.at); const c = Math.cos(a); const s = Math.sin(a);
      const ring = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map((p) => [at[0] + c * p[0] - s * p[1], at[1] + s * p[0] + c * p[1]]);
      return sh.along === 'x' ? prism(ring(0, depth, -x / 2, x / 2), f, z - y / 2, z + y / 2) : prism(ring(-x / 2, x / 2, -y / 2, y / 2), f, z, z + depth);
    }

    // ---- the steps done on the parts -----------------------------------------------------------------------------------
    /** The storeys in a name's order as the core finds one: by its name, else the lowest (or the highest). */
    function storeyOf(storeys, name, top = false) {
      const list = (storeys || []).filter((x) => x && x.name).slice().sort((a, b) => frameOf(a).origin[2] - frameOf(b).origin[2]);
      if (name) return list.find((x) => x.name === name || (x.building && `${x.building}/${x.name}` === name) || (x.guid && x.guid === name)) || null;
      return (top ? list[list.length - 1] : list[0]) || null;
    }
    /** Triangles with every corner moved by fn(x, y, z). */
    function moved(tris, fn) {
      const out = new Array(tris.length);
      for (let i = 0; i + 2 < tris.length; i += 3) { const q = fn(tris[i], tris[i + 1], tris[i + 2]); out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2]; }
      return out;
    }
    const zRange = (tris) => { let a = Infinity; let b = -Infinity; for (let i = 2; i < tris.length; i += 3) { if (tris[i] < a) a = tris[i]; if (tris[i] > b) b = tris[i]; } return [a, b]; };

    /**
     * The parts of a model with a change set's steps done on them, in order, in the model's own coordinates.
     * @param {{parts: any[], wholes?: Map<number, number[]>, guids?: Map<string, number>, terrain?: number[]}} base data/plan-meter.partsOf's
     *   (each part with its element's `id`), or no parts for the drafted ones alone; never changed
     * @param {any[]} ops the steps @param {any[]} storeys data/ifc-step's (`plan`), with frames and axes
     * @returns {{parts: any[], drafted: number, left: string[], openings: {done: number, left: string[], fills: any[]}}} a copy says what it is a copy of (`from`), a drafted element its type; how many steps were done, and the tools of those only a preview counts.
     *   A new opening leaves the part's triangles whole and says on it what it takes: `holes` (m² of a wall's side or a slab's plan) and `dug` (m³ of a recess);
     *   openings: how many were counted so, the tools of those whose size only the core knows, and the types of the doors and windows put in them (P-1104)
     */
    function apply(base, ops, storeys) {
      let parts = base.parts.slice(); let drafted = 0; const left = [];
      const wholes = base.wholes || new Map(); const guids = base.guids || new Map();
      /** The parts and what is drafted under each ref: its parts' keys, a roof's faces for its dormers, and an opening's host and size. @type {Map<string, {keys: any[], roof?: any, op?: any, hole?: any}>} */
      const refs = new Map();
      let made = 0;
      const key = () => `draft-${++made}`;
      const within = (id, seen = new Set()) => { if (!seen.has(id)) { seen.add(id); for (const x of wholes.get(id) || []) within(x, seen); } return seen; };
      /** The keys of the parts an id, GlobalId or ref names with what belongs to it, or null for one unknown here. */
      const keysOf = (id) => {
        if (refs.has(String(id))) return refs.get(String(id)).keys;
        const n = /^\d+$/.test(String(id)) ? Number(id) : guids.get(String(id));
        return n === undefined ? null : Array.from(within(n));
      };
      const chosen = (ids) => { const lists = (Array.isArray(ids) ? ids : []).map(keysOf); return lists.some((x) => x === null) ? null : new Set(lists.flat()); };
      const frameFor = (p) => { const st = storeyOf(storeys, p && p.storey); return p && p.storey && st ? frameOf(st) : PROJECT; };
      const add = (tris, o, rise = null) => { const p = Object.assign({ id: key(), tris, roof: !!o.roof, storey: o.storey || '', kind: o.kind, rise }, o.type ? { type: o.type } : {}, o.ceiling ? { ceiling: true } : {}); parts.push(p); return p.id; };
      /** Each part's own move: fn(q, z) in its storey's plane, z above it, as [x, y, z]. */
      const mover = (fn) => (p) => { const f = frameFor(p); return Object.assign({}, p, { tris: moved(p.tris, (x, y, z) => { const q = fromWorld(f, x, y, z); const r = fn(q[0], q[1], q[2]); return toWorld(f, r, r[2]); }) }); };
      const change = (set, fn) => { parts = parts.map((p) => (set.has(p.id) ? fn(p) : p)); };
      const turn = (deg, about) => { const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); const o = xy(about || [0, 0]); return (x, y, z) => [o[0] + c * (x - o[0]) - s * (y - o[1]), o[1] + s * (x - o[0]) + c * (y - o[1]), z]; };
      /** Copies of what each id names, under the refs. */
      const copy = (ids, refsOut, fn) => {
        const lists = (ids || []).map(keysOf);
        if (!lists.length || lists.some((x) => x === null) || (ids || []).some((x) => { const r = refs.get(String(x)); return !!(r && r.hole); })) return false;
        lists.forEach((list, i) => { const set = new Set(list); const keys = parts.filter((p) => set.has(p.id)).map((p) => { const q = Object.assign(mover(fn)(p), { id: key() }, p.from === undefined && !/^draft-/.test(String(p.id)) ? { from: p.id } : {}); parts.push(q); return q.id; }); if (refsOut[i]) refs.set(refsOut[i], { keys }); });
        return true;
      };
      const wallTris = (op, f, z0) => { const r = band(xy(op.start), xy(op.end), num(op.thickness, 0) > 0 ? Number(op.thickness) : WALL.thickness); return r ? prism(r, f, z0, z0 + (num(op.height, 0) > 0 ? Number(op.height) : WALL.height)) : null; };
      const slabTris = (op, f) => {
        const th = num(op.thickness, 0) > 0 ? Number(op.thickness) : SLAB; const ring = op.outline.map(xy); const s = op.slope;
        if (!s) return prism(ring, f, -th, 0);
        const a = num(s.direction, 0) * RAD; const d = [Math.cos(a), Math.sin(a)]; const along = ring.map((p) => p[0] * d[0] + p[1] * d[1]); const low = Math.min(...along);
        const tan = s.rise !== null && s.rise !== undefined ? Number(s.rise) / Math.max(1e-6, Math.max(...along) - low) : Math.tan(num(s.angle, 0) * RAD);
        const from = Array.isArray(s.at) ? s.at[0] * d[0] + s.at[1] * d[1] : low; const z = (x, y) => (x * d[0] + y * d[1] - from) * tan; const down = th * Math.hypot(1, tan);
        return prism(ring, f, (x, y) => z(x, y) - down, z);
      };
      /** The box [x0, y0, x1, y1] and the top of a storey's walls in its plane, a dormer's own left out. */
      const wallsOf = (st, f) => {
        const b = [Infinity, Infinity, -Infinity, -Infinity]; let top = -Infinity;
        for (const p of parts) if (isWall(p.kind) && p.storey === st.name && (p.rise === null || p.rise === undefined)) for (let i = 0; i + 2 < p.tris.length; i += 3) { const q = fromWorld(f, p.tris[i], p.tris[i + 1], p.tris[i + 2]); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); top = Math.max(top, q[2]); }
        return top > -Infinity ? { extent: b, top } : { extent: null, top: null };
      };
      const terrain = base.terrain || [];
      const terrainAt = (x, y) => {
        for (let t = 0; t + 8 < terrain.length; t += 9) {
          const [ax, ay, az, bx, by, bz, cx, cy, cz] = terrain.slice(t, t + 9); const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          if (Math.abs(d) < 1e-12) continue;
          const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / d; const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / d;
          if (w0 >= -1e-9 && w1 >= -1e-9 && w0 + w1 <= 1 + 1e-9) return w0 * az + w1 * bz + (1 - w0 - w1) * cz;
        }
        return null;
      };
      const openings = { done: 0, left: /** @type {string[]} */ ([]), fills: /** @type {any[]} */ ([]) };
      /** What an opening takes of its host, put on the part or, with sign −1, given back. */
      const take = (hole, sign) => change(new Set([hole.host]), (p) => (hole.depth ? Object.assign({}, p, { dug: (p.dug || 0) + sign * hole.area * hole.depth }) : Object.assign({}, p, { holes: (p.holes || 0) + sign * hole.area })));
      /** A new opening in a wall or a slab, by its size; one whose size is the type's in the model waits for the preview. */
      function opening(op) {
        const wall = op.tool === 'create_opening'; const keys = keysOf(wall ? op.wall_id : op.slab_id);
        const host = keys && parts.find((p) => keys.includes(p.id) && (wall ? isWall(p.kind) : /^IfcSlab/.test(p.kind)));
        const w = num(op.width, 0); const l = num(wall ? op.height : op.length, 0); let area = num(op.diameter, 0) > 0 ? Math.PI * op.diameter ** 2 / 4 : w * l;
        if (Array.isArray(op.outline)) area = Math.abs(op.outline.reduce((n, p, i) => { const q = op.outline[(i + 1) % op.outline.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
        if (!host || !(area > 0)) { openings.left.push(op.tool); return; }
        const hole = { host: host.id, area, depth: num(op.depth, 0), size: wall && w * l > 0 ? [w, l] : null };
        take(hole, 1); openings.done++;
        if (op.ref) refs.set(String(op.ref), { keys: [], hole });
        if (op.fill) openings.fills.push({ ref: op.ref, type: op.type });
      }
      /** An element's new measures: a wall's line, thickness and height, a slab's outline and thickness. */
      const edit = (op) => {
        const set = ['start', 'end', 'thickness', 'height', 'type', 'outline', 'pitch', 'overhang', 'base', ...FORMS].filter((k) => op[k] !== null && op[k] !== undefined);
        const keys = keysOf(op.id); const drafted = refs.get(String(op.id)); const hole = drafted && drafted.hole;
        if (hole) {
          if (!hole.size || (!num(op.width, 0) && !num(op.height, 0))) return null;
          take(hole, -1); hole.size = [num(op.width, hole.size[0]), num(op.height, hole.size[1])]; hole.area = hole.size[0] * hole.size[1]; take(hole, 1); return true;
        }
        if (!keys) return set.length ? false : null;
        const list = parts.filter((p) => keys.includes(p.id));
        const own = list.find((p) => isWall(p.kind) || p.kind === 'IfcSlab' || p.kind === 'IfcSlabStandardCase');
        // An opening's own width and height change no body the meter measures.
        if (!set.length || (!own && list.every((p) => /^Ifc(Door|Window|OpeningElement)/.test(p.kind)))) return null;
        if (!own || own.roof || list.length > 1 && !isWall(own.kind) || set.some((k) => ['type', 'pitch', 'overhang', 'base', ...FORMS].includes(k))) return false;
        const f = frameFor(own); const [z0, z1] = zRange(own.tris); const lo = z0 - f.origin[2]; const hi = z1 - f.origin[2];
        let tris;
        if (isWall(own.kind)) {
          const st = storeyOf(storeys, own.storey); const axis = (st && st.axes || []).find((a) => a.id === own.id);
          const draft = refs.get(String(op.id)); const line = draft && draft.op ? [draft.op.start, draft.op.end] : axis ? axis.pts : null;
          if (!line) { if (set.some((k) => k !== 'height')) return false; tris = moved(own.tris, (x, y, z) => [x, y, z0 + (z - z0) * Number(op.height) / Math.max(1e-6, z1 - z0)]); } else {
            const a = xy(line[0]); const b = xy(line[line.length - 1]); const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
            let w0 = Infinity; let w1 = -Infinity;
            for (let i = 0; i + 2 < own.tris.length; i += 3) { const q = fromWorld(f, own.tris[i], own.tris[i + 1], 0); const w = (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1]; w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
            const next = { start: op.start || a, end: op.end || b, thickness: num(op.thickness, w1 - w0), height: num(op.height, hi - lo) };
            tris = wallTris(next, f, lo);
            if (draft && draft.op) draft.op = Object.assign({}, draft.op, next);
          }
        } else tris = op.outline ? prism(op.outline.map(xy), f, hi - num(op.thickness, hi - lo), hi) : moved(own.tris, (x, y, z) => [x, y, z1 - (z1 - z) * Number(op.thickness) / Math.max(1e-6, z1 - z0)]);
        if (!tris) return false;
        change(new Set([own.id]), (p) => Object.assign({}, p, { tris }));
        return true;
      };
      /** One step: true when done, false when only a preview counts it, null when it changes no body. */
      const step = (op) => {
        const tool = op && op.tool;
        if (tool === 'create_opening' || tool === 'create_slab_opening') { opening(op); return null; }
        if (!BODY.has(tool)) return null;
        const st = storeyOf(storeys, op.storey, tool === 'create_roof'); const f = st ? frameOf(st) : PROJECT;
        const keep = (keys, o = {}) => { if (op.ref) refs.set(op.ref, Object.assign({ keys }, o)); return true; };
        if (['create_wall', 'create_slab', 'create_roof', 'create_element'].includes(tool) && !st) return false;
        // What only the core gives its shape: a wall that leans or bends, a slab with falls or a top of its own, a roof with a pitch per side.
        if (/^create_(wall|slab|roof)$/.test(tool) && [op.slant, op.through, op.falls, op.top, op.pitches].some((v) => v !== null && v !== undefined && v !== 0)) return false;
        if (tool === 'create_wall') {
          const tris = Array.isArray(op.start) && Array.isArray(op.end) ? wallTris(op, f, num(op.base, 0)) : null;
          return tris ? keep([add(tris, { kind: 'IfcWall', storey: st.name, type: op.type })], { op }) : false;
        }
        if (tool === 'create_slab') return Array.isArray(op.outline) && op.outline.length >= 3 && !op.part_of ? keep([add(slabTris(op, f), { kind: 'IfcSlab', storey: st.name, type: op.type })], { op }) : false;
        if (tool === 'create_roof') {
          const walls = wallsOf(st, f); const roof = roofFaces(op, walls.extent);
          if (!roof) return false;
          const b = num(op.base, walls.top === null ? 2.7 : walls.top);
          return keep(roof.faces.map((face) => add(faceSolid(face, f, b, roof.thickness), { kind: 'IfcSlab', storey: st.name, roof: true })), { roof: { roof, base: b, f, storey: st.name } });
        }
        if (tool === 'create_dormer') {
          const host = refs.get(String(op.roof_id)); const got = host && host.roof ? dormerSolids(op, host.roof) : null;
          if (!got) return false;
          const rise = op.ref || key(); const at = { storey: host.roof.storey };
          const keys = got.walls.map((tris) => add(tris, Object.assign({ kind: 'IfcWall' }, at), rise)).concat(got.roofs.map((tris) => add(tris, Object.assign({ kind: 'IfcSlab', roof: true }, at), rise)));
          host.keys.push(...keys);
          return keep(keys);
        }
        if (tool === 'create_existing_building') { const tris = existingTris(op, terrainAt); return tris ? keep([add(tris, { kind: 'IfcBuildingElementProxy' })]) : false; }
        if (tool === 'create_element') { const tris = elementTris(op, f); return tris ? keep([add(tris, { kind: op.ifc_class || 'IfcBuildingElement', storey: st.name, type: op.type, ceiling: op.ifc_class === 'IfcCovering' && op.predefined_type === 'CEILING' })]) : false; }
        if (tool === 'edit_element') return edit(op);
        if (tool === 'copy_elements') { if (op.storeys) return false; const go = num(op.angle, 0) ? turn(num(op.angle, 0), op.about) : (x, y, z) => [x, y, z]; return copy(op.ids, op.refs || [], (x, y, z) => { const q = go(x, y, z); return [q[0] + num(op.dx, 0), q[1] + num(op.dy, 0), q[2] + num(op.dz, 0)]; }); }
        if (tool === 'array_elements') {
          const n = (op.ids || []).length; let ok = n > 0;
          for (let k = 1; k < num(op.count, 0) && ok; k++) ok = copy(op.ids, (op.refs || []).slice((k - 1) * n, k * n), (x, y, z) => [x + k * num(op.dx, 0), y + k * num(op.dy, 0), z + k * num(op.dz, 0)]);
          return ok;
        }
        if (!['delete_elements', 'transform_elements', 'rotate_elements', 'mirror_elements'].includes(tool)) return false;
        const set = chosen(op.ids);
        if (!set) return false;
        if (tool === 'delete_elements') {
          for (const id of op.ids) { const r = refs.get(String(id)); if (r && r.hole) { take(r.hole, -1); r.hole.area = 0; openings.fills = openings.fills.filter((x) => String(x.ref) !== String(id)); } }
          parts = parts.filter((p) => !set.has(p.id));
        }
        else if (tool === 'transform_elements') change(set, mover((x, y, z) => [x + num(op.dx, 0), y + num(op.dy, 0), z + num(op.dz, 0)]));
        else if (tool === 'rotate_elements') change(set, mover(turn(num(op.angle, 0), op.about)));
        else {
          const a = xy(op.start || [0, 0]); const b = xy(op.end || [0, 0]); const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!l) return false;
          const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
          change(set, mover((x, y, z) => { const d = 2 * ((x - a[0]) * n[0] + (y - a[1]) * n[1]); return [x - d * n[0], y - d * n[1], z]; }));
        }
        return true;
      };
      for (const op of D.require('data/arc-outline').flat(many.each(ops))) { const done = step(op); if (done) drafted++; else if (done === false) left.push(op.tool); }
      return { parts, drafted, left, openings };
    }

    // ---- a file's own structure -----------------------------------------------------------------------------------------
    /**
     * What belongs to what in an IFC file's text, in lists of numbers that a worker sends back in no time; it stands alone, as a worker
     * gets it as text (data/step-scan). whole: a whole, how many parts and the parts, one after another; held: an element and the storey
     * or space it is in; kind: an element and its class, a place in `classes`; storeys: their names as written.
     * @param {string} text @param {boolean} kinds the last three too @returns {{whole: Int32Array, held: Int32Array, kind: Int32Array, classes: string[], storeys: Array<[number, string]>}}
     */
    function structureIn(text, kinds) {
      const s = String(text || ''); const whole = []; const held = []; const kind = []; const classes = []; const storeys = []; const at = new Map();
      const ids = (list) => list.split(',').map((r) => Number(r.trim().replace('#', ''))).filter(Boolean);
      const put = (from, list) => { whole.push(from, list.length); for (const id of list) whole.push(id); };
      for (const m of s.matchAll(/=\s*IFCRELAGGREGATES\s*\((?:[^,]*,){4}\s*#(\d+)\s*,\s*\(([^)]*)\)\s*\)\s*;/gi)) put(Number(m[1]), ids(m[2]));
      for (const m of s.matchAll(/=\s*IFCREL(?:VOIDS|FILLS)ELEMENT\s*\((?:[^,]*,){4}\s*#(\d+)\s*,\s*#(\d+)\s*\)\s*;/gi)) put(Number(m[1]), [Number(m[2])]);
      if (kinds) {
        for (const m of s.matchAll(/=\s*IFCRELCONTAINEDINSPATIALSTRUCTURE\s*\((?:[^,]*,){4}\s*\(([^)]*)\)\s*,\s*#(\d+)\s*\)\s*;/gi)) for (const id of ids(m[1])) held.push(id, Number(m[2]));
        for (const m of s.matchAll(/#(\d+)\s*=\s*IFC([A-Z0-9]+)\s*\(\s*'[^']{22}'\s*,\s*[^,]*,\s*(?:'((?:[^']|'')*)'|\$)/gi)) {
          const cls = m[2].toUpperCase(); if (!at.has(cls)) { at.set(cls, classes.length); classes.push(cls); }
          kind.push(Number(m[1]), at.get(cls)); if (cls === 'BUILDINGSTOREY') storeys.push([Number(m[1]), m[3] || '']);
        }
      }
      return { whole: Int32Array.from(whole), held: Int32Array.from(held), kind: Int32Array.from(kind), classes, storeys };
    }
    /** What structureIn needs of a file (data/step-scan read). @param {boolean} kinds */
    const structureParts = (kinds) => ({ keep: ['IFCRELAGGREGATES', 'IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT'].concat(kinds ? ['IFCRELCONTAINEDINSPATIALSTRUCTURE'] : []), rooted: kinds });
    /**
     * structureIn's numbers put to use: the parts of a whole (IfcRelAggregates), a wall's openings and what fills them, as each STEP id's
     * own; and for a preview's candidate, whose elements are in no table yet, each element's class (capitals) and storey's name.
     * @param {ReturnType<typeof structureIn>} got @param {{due: () => boolean, rest: () => Promise<void>}} [turn] platform/turns pace
     * @returns {Promise<{wholes: Map<number, number[]>, kindOf: (id: number) => string, storeyOf: (id: number) => string}>}
     */
    async function structureFrom(got, turn) {
      const wholes = new Map(); const parent = new Map(); const held = new Map(); const kinds = new Map(); const { whole, classes } = got;
      const names = new Map(got.storeys.map(([id, name]) => /** @type {[number, string]} */ ([id, stepAttr.decodeString(name)])));
      const rest = async (n) => { if (turn && n % 512 === 0 && turn.due()) await turn.rest(); };
      for (let i = 0, n = 0; i < whole.length; i += 2 + whole[i + 1], n++) {
        const list = wholes.get(whole[i]) || []; for (let k = i + 2; k < i + 2 + whole[i + 1]; k++) { list.push(whole[k]); if (!parent.has(whole[k])) parent.set(whole[k], whole[i]); }
        wholes.set(whole[i], list); await rest(n);
      }
      for (let i = 0; i < got.held.length; i += 2) { held.set(got.held[i], got.held[i + 1]); await rest(i); }
      for (let i = 0; i < got.kind.length; i += 2) { kinds.set(got.kind[i], got.kind[i + 1]); await rest(i); }
      return {
        wholes, kindOf: (id) => classes[/** @type {number} */ (kinds.get(id))] || '',
        storeyOf: (id) => { for (let k = 0, x = id; k < 12 && x !== undefined; k++) { const h = held.get(x); if (h !== undefined) return names.get(h) || ''; if (names.has(x)) return names.get(x) || ''; x = parent.get(x); } return ''; },
      };
    }
    return { WALL, SLAB, BODY, apply, structureIn, structureParts, structureFrom, roofFaces, faceSolid, prism, frameOf, toWorld, fromWorld };
  });
})();
