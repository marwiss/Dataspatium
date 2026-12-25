// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Upprepa lägenhet (P-2446): a flat, a bathroom or any rooms repeated in the building, as steps of the change set. Nothing here draws
 * or changes the model; ui/bearbeta/flat-tool shows it. How it is written in IFC, and what was settled before it was built:
 *
 * - The rooms chosen decide what belongs to the flat. What stands in them becomes the parts of an IfcElementAssembly typed by an
 *   IfcElementAssemblyType, which every copy shares: the walls with a chosen room on both sides, with their openings, doors and windows,
 *   and the furniture, fixtures, equipment and pipes whose middle lies in the rooms. A flat that is such an assembly already keeps it.
 * - The rooms (IfcSpace) belong to their storey, as IFC has them, and are never parts of the assembly: they are copied beside it. So is what
 *   a room itself contains (a floor finish that create_coverings made), which goes with its room.
 * - A wall that stands between the flat and something else, a neighbour, a stairwell, a corridor or the outside, belongs to the building
 *   and never to the assembly: two flats share it, and it would be there twice. Where such a wall stands already at the copy's place it is
 *   left out, the copy's own walls are joined to the one there, and the flat's doors and windows in it are made anew in the one there. Where
 *   none stands, a light inner wall that ends with the flat is copied beside. `shell` makes those a part of the assembly instead, for a
 *   bathroom that stands by itself; then no wall may stand there before.
 * - An outer wall (IsExternal), a load-bearing one (LoadBearing) and one that goes on past the flat (a façade, a corridor's wall) are
 *   the building's own: they are left out and named, unless the first two are asked for (`structure`). Slabs, roofs, columns, beams, stairs
 *   and curtain walls are never taken, and are named.
 * - Pipes, ducts and cables whose middle lies in the rooms follow. One that goes out of the flat ends where it did: its end stands open, which the
 *   core notes port by port, and one that only passes by is left and counted.
 * - A copy's rooms get numbers of their own, which no room of the model or of the steps has, and a zone of their own (IfcZone) where the
 *   rooms chosen are the whole of one: the core puts a copied room in its original's groups, so it is taken out of them first.
 * - Mirrored, the flat is copied to its place and then mirrored there, so that the doors get the hand of the mirror image (the core's
 *   mirror_elements); a door made anew in a wall that stands there gets it by flip_fill, or by its own OperationType when it has no type.
 * - Which of the copies is the pattern is nowhere in IFC: they are equals of one type. The one that is chosen when they are made alike is it
 *   (data/alike-parts, ui/bearbeta/alike-dialog). No property set of the app's own is written, and no GlobalId is in the steps' names.
 *
 * All points are in the storeys' planes, as data/ifc-step's plan has them; the core copies between storeys plane to plane.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/flat-copy', ['data/house-steps'], (house) => {
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 || 0;
    const WALL = /^IfcWall/i; const ROOM = /^IfcSpace$/i;
    /** What holds the building up or shuts it off, and never goes with a flat. */
    const STRUCTURE = /^Ifc(Slab|Roof|Column|Beam|Footing|Pile|Stair|Ramp|CurtainWall|Member|Plate|TendonAnchor|Tendon|Reinforc|Transport|Geographic|Civil|Earthworks|Course|Pavement|Kerb|Railing|Chimney)/i;
    const RUNS = /^Ifc(Pipe|Duct|Cable|FlowSegment|FlowFitting)/i; const FILL = /^Ifc(Door|Window)/i; const NONE = /^Ifc(Opening|Virtual|Annotation|Grid|Void|Projection|Surface|External|Spatial|Zone)/i;

    /** A ring without its last corner when that is its first. @param {number[][]} ring */
    const open = (ring) => { const n = ring.length; return n > 1 && Math.hypot(ring[0][0] - ring[n - 1][0], ring[0][1] - ring[n - 1][1]) < 1e-6 ? ring.slice(0, -1) : ring; };
    /** Whether a point lies in a ring. @param {number[]} p @param {number[][]} r */
    function inside(p, r) {
      let on = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
      return on;
    }
    /** The middle of a ring's area, or of its corners when it has none. @param {number[][]} ring */
    function middle(ring) {
      const r = open(ring); let a = 0; let x = 0; let y = 0; const o = r[0] || [0, 0];
      for (let i = 0; i < r.length; i++) { const p = r[i]; const q = r[(i + 1) % r.length]; const c = (p[0] - o[0]) * (q[1] - o[1]) - (q[0] - o[0]) * (p[1] - o[1]); a += c; x += (p[0] + q[0] - 2 * o[0]) * c; y += (p[1] + q[1] - 2 * o[1]) * c; }
      return Math.abs(a) > 1e-9 ? [o[0] + x / (3 * a), o[1] + y / (3 * a)] : [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
    }
    /** The pieces of a line: {a, u, l} each. @param {number[][]} pts */
    const pieces = (pts) => pts.slice(1).map((b, i) => { const a = pts[i]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, l, u: l ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : [1, 0] }; }).filter((x) => x.l > 1e-6);
    /** Points along a line, a decimetre or two apart, each with the way it runs there. @param {number[][]} pts @returns {Array<{p: number[], u: number[], d: number}>} */
    const along = (pts) => pieces(pts).flatMap((x) => { const n = Math.max(1, Math.ceil(x.l / 0.15)); return Array.from({ length: n }, (_, i) => { const d = (x.l * (i + 0.5)) / n; return { p: [x.a[0] + x.u[0] * d, x.a[1] + x.u[1] * d], u: x.u, d: x.l / n }; }); });
    /** How far a wall's faces lie from its line, to its left and to its right. @param {number[][]} pts @param {any} outline */
    function facesOf(pts, outline) {
      const x = pieces(pts); const ring = outline && outline.rings && outline.rings[0];
      if (x.length !== 1 || !ring) return [0.1, 0.1];
      const off = ring.map((/** @type {number[]} */ p) => (p[1] - x[0].a[1]) * x[0].u[0] - (p[0] - x[0].a[0]) * x[0].u[1]); return [Math.max(0, ...off), Math.max(0, ...off.map((/** @type {number} */ v) => -v))];
    }

    /**
     * What the rooms chosen take with them. @param {any} st the storey's plan (data/ifc-step) @param {number[]} chosen the rooms' ids
     * @param {{walls?: any, hands?: any, types?: any, zones?: Array<{id: number, name: string, rooms: number[]}>, inRoom?: Map<number, number>, nodes?: any}} [more] what data/ifc-details' wallfacts and the model's structures say
     * @param {{shell?: boolean}} [o] shell: the light walls round the rooms are parts too
     */
    function pick(st, chosen, more = {}, o = {}) {
      const byId = new Map((st.outlines || []).map((/** @type {any} */ x) => [x.id, x])); const said = more.walls || {}; const inRoom = more.inRoom || new Map(); const nodes = more.nodes || {};
      const rooms = chosen.map((id) => byId.get(id)).filter((x) => x && ROOM.test(x.type) && x.rings && x.rings.length).map((x) => ({ id: x.id, name: x.name || '', called: x.called || '', ring: open(x.rings[0]) }));
      const mine = new Set(rooms.map((x) => x.id)); const at = (/** @type {number[]} */ p) => rooms.find((x) => inside(p, x.ring)) || null;
      const others = (st.outlines || []).filter((/** @type {any} */ x) => ROOM.test(x.type) && !mine.has(x.id) && x.rings && x.rings.length);
      const parts = /** @type {Set<number>} */ (new Set()); const beside = /** @type {Set<number>} */ (new Set()); const inner = /** @type {any[]} */ ([]); const edges = /** @type {any[]} */ ([]); const things = /** @type {any[]} */ ([]); const kept = /** @type {any[]} */ ([]); const passing = /** @type {any[]} */ ([]);
      const wholeOf = (/** @type {any} */ x) => (x.whole === undefined || x.whole === null ? x.id : x.whole); const walls = new Set();
      for (const x of st.axes || []) {
        if (!WALL.test(x.type) || !x.pts || x.pts.length < 2 || walls.has(x.id)) continue;
        const [left, right] = facesOf(x.pts, byId.get(x.id)); const say = said[x.id] || [null, null]; const near = /** @type {number[][]} */ ([]); let both = 0; let one = 0; let none = 0;
        for (const { p, u, d } of along(x.pts)) {
          const l = at([p[0] - u[1] * (left + 0.06), p[1] + u[0] * (left + 0.06)]); const r = at([p[0] + u[1] * (right + 0.06), p[1] - u[0] * (right + 0.06)]);
          if (l && r) both += d; else if (l || r) { one += d; near.push(p); } else none += d;
        }
        if (both + one < 0.2) continue;
        walls.add(x.id);
        const wall = { id: x.id, top: wholeOf(x), name: x.name || '', pts: x.pts, faces: [left, right], bent: !!x.bent || x.pts.length > 2, ext: say[0] === true, bears: say[1] === true, near };
        // Between two of the rooms all the way, but for the thickness of what it meets.
        if (one < 0.2 && none < 0.5 && !wall.ext && !wall.bears) { inner.push(wall); parts.add(wall.top); continue; }
        edges.push(Object.assign(wall, { long: none > 0.75 }));
      }
      const shell = o.shell ? edges.filter((x) => !x.ext && !x.bears && !x.long) : [];
      for (const x of shell) parts.add(x.top);
      for (const x of st.outlines || []) {
        if (WALL.test(x.type) || ROOM.test(x.type) || FILL.test(x.type) || NONE.test(x.type) || !x.rings || !x.rings.length) continue;
        const own = nodes[wholeOf(x)]; const cls = String((own && own.c) || x.type); const held = inRoom.get(x.id);
        if (held !== undefined && mine.has(held)) { beside.add(x.id); continue; }
        const ring = open(x.rings[0]); const mid = at(middle(ring)); const touches = mid || ring.some((/** @type {number[]} */ p) => at(p));
        if (!touches) continue;
        if (STRUCTURE.test(cls) || STRUCTURE.test(x.type)) { if (!kept.some((k) => k.id === wholeOf(x))) kept.push({ id: wholeOf(x), type: cls, name: (own && own.n) || x.name || '' }); continue; }
        if (!mid || held !== undefined) { if (!mid) passing.push({ id: x.id, name: x.name || '', type: x.type }); continue; }
        if (!parts.has(wholeOf(x))) things.push({ id: wholeOf(x), type: cls, name: (own && own.n) || x.name || '', run: RUNS.test(x.type) });
        parts.add(wholeOf(x));
      }
      const near = edges.flatMap((x) => x.near).concat(rooms.flatMap((x) => (edges.length ? [] : x.ring))); const all = near.length ? near : rooms.flatMap((x) => x.ring);
      // The corners the flat is held by lie on the lines of the walls round it, as one points at a wall's line when it is put by another.
      const box = all.length ? [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))].map(tidy) : null;
      const zones = (more.zones || []).map((z) => ({ id: z.id, name: z.name, whole: z.rooms.every((r) => mine.has(r)), rooms: z.rooms.filter((r) => mine.has(r)) })).filter((z) => z.rooms.length);
      const openings = holesOf(st, edges.filter((x) => !shell.includes(x)), at, more);
      return { rooms, others: others.length, inner, edges: edges.filter((x) => !shell.includes(x)), shell, things, kept, passing, parts: [...parts], beside: [...beside], openings: openings.fills, bare: openings.bare, box, zones,
        area: rooms.reduce((sum, x) => sum + house.areaOf(x.ring), 0) };
    }
    /** The doors and windows in walls that stand between the rooms and something else, and the openings there without one. */
    function holesOf(/** @type {any} */ st, /** @type {any[]} */ edges, /** @type {(p: number[]) => any} */ at, /** @type {any} */ more) {
      const byWall = new Map(edges.map((x) => [x.id, x])); const fills = []; const empty = [];
      for (const v of st.voids || []) {
        const wall = byWall.get(v.wall); if (!wall || !v.ring || wall.bent) continue;
        const [line] = pieces(wall.pts); const s = v.ring.map((/** @type {number[]} */ p) => (p[0] - line.a[0]) * line.u[0] + (p[1] - line.a[1]) * line.u[1]); const low = Math.min(...s); const high = Math.max(...s); const m = (low + high) / 2;
        const mid = [line.a[0] + line.u[0] * m, line.a[1] + line.u[1] * m]; const reach = [[1, wall.faces[0]], [-1, wall.faces[1]]];
        if (!reach.some(([k, w]) => at([mid[0] - k * line.u[1] * (w + 0.1), mid[1] + k * line.u[0] * (w + 0.1)]))) continue;
        const f = (st.fills || []).find((/** @type {any} */ x) => x.void === v.id); if (!f) { empty.push({ wall: wall.id, mid }); continue; }
        const hand = (more.hands || {})[f.id] || f.operation || '';
        fills.push({ id: f.id, wall: wall.id, kind: /Window/i.test(f.type) ? 'window' : 'door', name: f.name || '', type: (more.types || {})[f.id] || null, hand: /(^|_)(LEFT|RIGHT)(_|$)/.test(hand) ? hand : '', operation: f.operation || '', mid, width: tidy(high - low), low: tidy(v.low || 0), high: tidy(v.high || 0), angle: f.angle });
      }
      // An empty opening where a door or a window stands in the same wall is no hole to tell of.
      return { fills, bare: empty.filter((x) => !fills.some((f) => f.wall === x.wall && Math.hypot(f.mid[0] - x.mid[0], f.mid[1] - x.mid[1]) < f.width / 2)).length };
    }

    /**
     * How the flat is laid: from a point of it to a point of the storey, turned and mirrored. @param {{from: number[], to: number[], angle?: number, mirror?: boolean}} place angle in degrees
     * @returns {{point: (p: number[]) => number[], way: (v: number[]) => number[]}}
     */
    function laid(place) {
      const a = ((place.angle || 0) * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a);
      const way = (/** @type {number[]} */ v) => { const x = place.mirror ? -v[0] : v[0]; return [c * x - s * v[1], s * x + c * v[1]]; };
      return { way, point: (p) => { const v = way([p[0] - place.from[0], p[1] - place.from[1]]); return [tidy(v[0] + place.to[0]), tidy(v[1] + place.to[1])]; } };
    }
    const swapped = (/** @type {string} */ op) => op.replace(/(^|_)(LEFT|RIGHT)(?=_|$)/g, (_, a, b) => a + (b === 'LEFT' ? 'RIGHT' : 'LEFT'));

    /**
     * What the flat meets where it is laid. @param {any} flat pick's @param {any} place laid's @param {any} st the plan of the storey it is laid on
     * @param {{structure?: boolean, laid?: number[][][]}} [o] structure: outer and load-bearing walls that are missing there are copied too; laid: rooms of steps the plan has not
     */
    function meet(flat, place, st, o = {}) {
      const { point, way } = laid(place); const rings = flat.rooms.map((/** @type {any} */ x) => x.ring.map(point)); const hit = (/** @type {number[][]} */ ring) => rings.some((/** @type {number[][]} */ r) => house.overlaps(r, ring));
      const outlines = new Map((st.outlines || []).map((/** @type {any} */ x) => [x.id, x]));
      const rooms = (st.outlines || []).filter((/** @type {any} */ x) => ROOM.test(x.type) && x.rings && x.rings.length && hit(open(x.rings[0]))).map((/** @type {any} */ x) => ({ id: x.id, name: x.name || '', called: x.called || '' }));
      const over = (o.laid || []).some(hit); const stand = (st.axes || []).filter((/** @type {any} */ x) => WALL.test(x.type) && x.pts && x.pts.length === 2 && !x.bent).map((/** @type {any} */ x) => ({ id: x.id, name: x.name || '', line: pieces(x.pts)[0], faces: facesOf(x.pts, outlines.get(x.id)) })).filter((/** @type {any} */ x) => x.line);
      /** The walls of the storey that lie on a wall laid here, and how much of what stands against the flat they cover. */
      const under = (/** @type {any} */ wall) => {
        const pts = (wall.near.length ? wall.near : along(wall.pts).map((x) => x.p)).map(point); const u = way((pieces(wall.pts)[0] || { u: [1, 0] }).u); const reach = Math.max(0.05, ...wall.faces);
        const list = stand.filter((/** @type {any} */ x) => Math.abs(x.line.u[0] * u[1] - x.line.u[1] * u[0]) < 0.02).map((/** @type {any} */ x) => Object.assign({ on: new Set(pts.map((/** @type {number[]} */ p, /** @type {number} */ i) => { const d = [p[0] - x.line.a[0], p[1] - x.line.a[1]]; const s = d[0] * x.line.u[0] + d[1] * x.line.u[1]; return Math.abs(d[1] * x.line.u[0] - d[0] * x.line.u[1]) <= Math.max(reach, ...x.faces) && s > -0.05 && s < x.line.l + 0.05 ? i : -1; }).filter((/** @type {number} */ i) => i >= 0)) }, x)).filter((/** @type {any} */ x) => x.on.size);
        return { list, share: pts.length ? new Set(list.flatMap((/** @type {any} */ x) => [...x.on])).size / pts.length : 0 };
      };
      const copies = []; const missing = []; const there = []; const partly = []; const hosts = new Map();
      for (const wall of flat.edges) {
        const got = under(wall); hosts.set(wall.id, got.list);
        if (got.share > 0.9) there.push(wall); else if (got.share > 0.1) partly.push(wall);
        else if (!wall.long && (o.structure || (!wall.ext && !wall.bears))) copies.push(wall); else missing.push(wall);
      }
      const mineOf = new Set([...hosts.values()].flat().map((x) => x.id)); const doubled = [];
      for (const wall of flat.shell) { const got = under(wall); if (got.share > 0.1) for (const x of got.list) { mineOf.add(x.id); if (!doubled.some((y) => y.id === x.id)) doubled.push({ id: x.id, name: x.name }); } }
      // A wall that stands in the way: along it lies ground that the rooms laid here need.
      const deep = (/** @type {number[]} */ p, /** @type {number[]} */ u) => rings.some((/** @type {number[][]} */ r) => inside(p, r) && inside([p[0] - u[1] * 0.12, p[1] + u[0] * 0.12], r) && inside([p[0] + u[1] * 0.12, p[1] - u[0] * 0.12], r));
      const blocking = stand.filter((/** @type {any} */ x) => !mineOf.has(x.id) && along([x.line.a, [x.line.a[0] + x.line.u[0] * x.line.l, x.line.a[1] + x.line.u[1] * x.line.l]]).filter((s) => deep(s.p, s.u)).length > 1)
        .concat(flat.inner.flatMap((/** @type {any} */ w) => under(Object.assign({}, w, { near: [] })).list.filter((/** @type {any} */ x) => x.on.size > 2))).filter((/** @type {any} */ x, /** @type {number} */ i, /** @type {any[]} */ all) => all.findIndex((y) => y.id === x.id) === i).map((/** @type {any} */ x) => ({ id: x.id, name: x.name }));
      const holes = []; const crowded = []; let same = 0;
      for (const f of flat.openings) {
        const list = hosts.get(f.wall) || []; if (!list.length) { if (missing.some((w) => w.id === f.wall) || partly.some((w) => w.id === f.wall)) crowded.push(f); continue; }
        const p = point(f.mid); const host = list.map((x) => ({ x, s: (p[0] - x.line.a[0]) * x.line.u[0] + (p[1] - x.line.a[1]) * x.line.u[1] })).find((h) => h.s - f.width / 2 > 0 && h.s + f.width / 2 < h.x.line.l);
        if (!host) { crowded.push(f); continue; }
        const { x, s } = host; const near = (st.voids || []).filter((/** @type {any} */ v) => v.wall === x.id && v.ring).map((/** @type {any} */ v) => { const d = v.ring.map((/** @type {number[]} */ q) => (q[0] - x.line.a[0]) * x.line.u[0] + (q[1] - x.line.a[1]) * x.line.u[1]); return { low: Math.min(...d), high: Math.max(...d), from: v.low || 0, to: v.high || 0 }; })
          .filter((/** @type {any} */ v) => v.high > s - f.width / 2 + 0.01 && v.low < s + f.width / 2 - 0.01 && v.to > f.low + 0.01 && v.from < f.high - 0.01);
        if (near.length === 1 && Math.abs((near[0].low + near[0].high) / 2 - s) < 0.15 && Math.abs(near[0].high - near[0].low - f.width) < 0.15) { same += 1; continue; }
        if (near.length) { crowded.push(f); continue; }
        // A door opens toward its own left; which face of the wall there that is, its way tells.
        const toward = way([-Math.sin(f.angle), Math.cos(f.angle)]); const left = x.line.u[0] * toward[1] - x.line.u[1] * toward[0] > 0; const turns = !!place.mirror && !!f.hand;
        holes.push({ args: Object.assign({ wall_id: x.id, offset: tidy(s - f.width / 2), sill: f.low, fill: f.kind, name: f.name || null, side: left ? 'left' : 'right' }, f.type ? { type: f.type, width: null, height: null } : { type: null, width: f.width, height: tidy(f.high - f.low) },
          !f.type && f.operation && f.kind === 'door' ? { operation: turns ? swapped(f.operation) : f.operation } : {}), flip: turns && !!f.type });
      }
      return { rooms, over, blocking, doubled, there, partly, copies, missing, holes, same, crowded, rings, lines: flat.inner.concat(flat.shell, copies).map((/** @type {any} */ w) => w.pts.map(point)) };
    }

    const split = (/** @type {string} */ v) => { const m = /^(.*?)(\d+)$/.exec(v); return m ? { head: m[1], n: Number(m[2]), wide: m[2].length } : null; };
    /** The next name no other has: its last number raised, else a number after it. @param {string} name @param {Set<string>} taken lower case; the name is added @param {number} [by] */
    function nextName(name, taken, by = 1) {
      const at = split(name); let out; let k = 0;
      do { k += 1; out = at ? at.head + String(at.n + k * by).padStart(at.wide, '0') : `${name} ${k + 1}`; } while (taken.has(out.trim().toLowerCase()));
      taken.add(out.trim().toLowerCase()); return out;
    }
    /**
     * New numbers for a copy's rooms, as far from each other as the originals' are: from `first` when it is given, else a hundred a
     * storey up where the numbers are so, else the next free tens. @param {string[]} names @param {Set<string>} taken lower case; the new ones are added
     * @param {{first?: string, up?: number}} [o] up: how many storeys over the originals @returns {{names: string[], taken?: string}} taken: a number asked for that another room has
     */
    function numbers(names, taken, o = {}) {
      const at = names.map(split); const held = (/** @type {string} */ v) => taken.has(v.trim().toLowerCase()); const keep = (/** @type {string[]} */ list) => { list.forEach((v) => { if (v) taken.add(v.trim().toLowerCase()); }); return { names: list }; };
      const one = at.every((x) => x && x.head === /** @type {any} */ (at[0]).head) && names.length > 0; const least = one ? Math.min(...at.map((x) => /** @type {any} */ (x).n)) : 0;
      const shifted = (/** @type {number} */ by, /** @type {any} */ head = null, /** @type {number} */ wide = 0) => at.map((x) => { const y = /** @type {any} */ (x); return (head === null ? y.head : head) + String(y.n + by).padStart(wide || y.wide, '0'); });
      if (o.first && o.first.trim()) {
        const f = split(o.first.trim()); if (!f || !one) { const list = names.map((_, i) => (i ? `${o.first} ${i + 1}` : /** @type {string} */ (o.first).trim())); const bad = list.find(held); return bad ? { names: list, taken: bad } : keep(list); }
        const list = shifted(f.n - least, f.head, f.wide); const bad = list.find(held); return bad ? { names: list, taken: bad } : keep(list);
      }
      if (!one) return { names: names.map((v) => (v ? nextName(v, taken) : '')) };
      const span = Math.max(...at.map((x) => /** @type {any} */ (x).n)) - least; const step = span ? 10 ** Math.ceil(Math.log10(span + 1)) : 1;
      const ways = (o.up && least >= 100 && least + 100 * o.up > 0 ? [100 * o.up] : []).concat(Array.from({ length: 500 }, (_, k) => (k + 1) * step));
      const by = ways.find((v) => !shifted(v).some(held)); return by === undefined ? { names: names.map((v) => nextName(v, taken)) } : keep(shifted(by));
    }

    /** Why the flat cannot be laid where it is, or null. @param {any} flat @param {any} met @param {{replace?: boolean}} [o] @returns {{key: string, names?: string[]}|null} */
    function wrong(flat, met, o = {}) {
      const called = (/** @type {any[]} */ list) => list.map((x) => [x.name, x.called].filter(Boolean).join(' ')).filter(Boolean);
      if (!flat.rooms.length) return { key: 'norooms' };
      if (!flat.parts.length) return { key: 'noparts' };
      if (!met) return null;
      if (met.over) return { key: 'over' };
      if (met.doubled.length) return { key: 'doubled', names: called(met.doubled) };
      if (met.blocking.length) return { key: 'blocking', names: called(met.blocking) };
      if (met.rooms.length && (!o.replace || met.rooms.some((/** @type {any} */ r) => flat.rooms.some((/** @type {any} */ x) => x.id === r.id)))) return { key: met.rooms.some((/** @type {any} */ r) => flat.rooms.some((/** @type {any} */ x) => x.id === r.id)) ? 'itself' : 'rooms', names: called(met.rooms) };
      return null;
    }
    /**
     * The steps that lay it. @param {any} flat pick's @param {Array<{storey: string|null, place: any, met: any, numbers: string[], name: string, zone: string|null}>} list each copy: storey: another storey's key, null its own; zone: the name of its zone, null for none
     * @param {{assembly: number|null, name: string, type: string, kind?: string}} o assembly: the typed assembly the flat is already; name and type: of the one made; kind: its ObjectType
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(flat, list, o) {
      const out = /** @type {Array<{tool: string, args: any}>} */ ([]);
      if (o.assembly === null) out.push({ tool: 'create_assembly', args: { ids: flat.parts, name: o.name, predefined_type: 'USERDEFINED', object_type: o.kind || o.type, type_name: o.type } });
      for (const one of list) {
        const { place, met } = one; const rooms = flat.rooms.map((/** @type {any} */ x) => x.id); const n = rooms.length; let refs = /** @type {string[]} */ ([]);
        if (met.rooms.length) out.push({ tool: 'delete_elements', args: { ids: met.rooms.map((/** @type {any} */ x) => x.id), confirm: true, contents: 'delete' } });
        const turn = ((Number(place.angle) || 0) % 360 + 360) % 360; const beside = rooms.concat(met.copies.map((/** @type {any} */ x) => x.id), flat.beside);
        out.push({ tool: 'copy_elements', args: (/** @type {any[]} */ all) => Object.assign({ ids: [o.assembly === null ? all[0] : o.assembly].concat(beside), dx: tidy(place.to[0] - place.from[0]), dy: tidy(place.to[1] - place.from[1]), dz: 0 }, turn ? { angle: turn, about: place.from } : {}, one.storey ? { storeys: [one.storey] } : {}) });
        let first = true;
        /** A step after the copy, whose refs the first of them is given. @param {string} tool @param {(refs: string[], all: any[]) => any} args all: the ref of each step before, null where it has none */
        const after = (tool, args) => { const lead = first; first = false; out.push({ tool, args: (/** @type {any[]} */ all, /** @type {string[]} */ prior) => { if (lead) refs = prior.slice(); return args(refs, all); } }); };
        if (place.mirror) { const a = (turn * Math.PI) / 180; after('mirror_elements', (r) => ({ ids: r, start: place.to, end: [tidy(place.to[0] - Math.sin(a) * 10), tidy(place.to[1] + Math.cos(a) * 10)] })); }
        after('set_attributes', (r) => ({ items: [{ id: r[0], name: one.name }].concat(one.numbers.map((name, i) => ({ id: r[i + 1], name })).filter((x) => x.name)) }));
        for (const z of flat.zones) after('set_group', (r) => ({ id: z.id, kind: null, name: null, ids: flat.rooms.flatMap((/** @type {any} */ x, /** @type {number} */ i) => (z.rooms.includes(x.id) ? [r[i + 1]] : [])), remove: true }));
        if (one.zone) after('set_group', (r) => ({ kind: 'zone', name: one.zone, ids: r.slice(1, n + 1) }));
        for (const h of met.holes) { after('create_opening', () => Object.assign({}, h.args)); if (h.flip) after('flip_fill', (_r, all) => ({ ids: [all[all.length - 1]], flip: 'hand' })); }
      }
      return out;
    }
    return { pick, laid, meet, numbers, nextName, wrong, stepsOf, inside, middle, open };
  });
})();
