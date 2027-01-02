// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ways through a building (P-913, P-914), on the grid of analysis/room-core in a worker: from the farthest point of each room to
 * the nearest exit, also down the stairs, and between two places past the furniture with the narrowest point on the way.
 *
 * Both are measures and say nothing of the building rules. How the way to an exit is measured is Boverket's (read 2026-12-23):
 * turns at right angles (BFS 2024:7 7 kap. 19 §), and four times the level difference of the stairs on the way, floor to floor, taken from the
 * longest distance allowed (22 §); the stair's own walking line is not counted.
 *
 * The way between two places may also go by a lift, between the storeys the model shows that it reaches (P-3332, analysis/lifts); only the walk is
 * counted, and a lift is never read for the way to an exit.
 *
 * A preview's file may be measured in place of the saved one, and the linked models with it (P-976): their rooms where the model has none, and
 * their doors, stairs, walls and furniture where they lie in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/ways', ['data/datasets', 'data/model', 'data/federation', 'engines/ifc-said', 'analysis/areas', 'analysis/design-checks', 'analysis/room-core', 'platform/worker-parts', 'platform/turns', 'data/rulesets', 'data/wall-parts', 'analysis/lifts'], (datasets, model, fed, ifc, areas, design, core, workerParts, turns, rulesets, wallParts, liftFile) => {
    /** How many times the level difference counts against the longest distance (22 §). */
    const STEEP = rulesets.valuesOf('se-fire-bfs2024').level;
    /** The least free width a way between two places is looked for with, in metres: the app's own value and no requirement. */
    const WIDTH = 0.6;
    const DOORS = ['IFCDOOR', 'IFCDOORSTANDARDCASE']; const HOLES = ['IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE']; const STAIRS = ['IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCRAMPFLIGHT'];
    /** What stands in the way inside a room: what belongs to the building goes before the doors open their ways, what is put there after. */
    const WALLS = ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE', 'IFCCURTAINWALL', 'IFCPLATE', 'IFCCOLUMN', 'IFCCOLUMNSTANDARDCASE', 'IFCRAILING'];
    const LOOSE = ['IFCFURNITURE', 'IFCFURNISHINGELEMENT', 'IFCSYSTEMFURNITUREELEMENT', 'IFCSANITARYTERMINAL', 'IFCELECTRICAPPLIANCE', 'IFCFLOWTERMINAL', 'IFCBUILDINGELEMENTPROXY'];
    const TRUE = /^(true|t|1|sant|ja|\.t\.)$/i;
    /** Lower than RUG a thing is stepped over; above HEAD it hangs over the way. */
    const RUG = 0.05; const HEAD = 2;

    /** The model read last, one at a time. @type {{key: string, read: Promise<any>}|null} */ let last = null;
    /** The previews' files by number, so that one is told from another. @type {WeakMap<any, number>} */ const numbers = new WeakMap(); let files = 0;
    const numberOf = (/** @type {any} */ bytes) => { if (!bytes) return 0; if (!numbers.has(bytes)) numbers.set(bytes, ++files); return numbers.get(bytes); };
    /**
     * What is measured beside the model's saved file. @typedef {{bytes?: Uint8Array|null, links?: Array<{slot: number, id: string, bytes?: Uint8Array|null, updatedAt?: any}>}} Beside
     *   bytes: a preview's file in place of the model's; links: the linked models, each with its slot, and its own preview's file when it has one
     */
    /** A model's rooms, storeys and bodies with their heights. @param {string} id @param {boolean} all with what stands in the way @param {Beside} [o] @returns {Promise<any>} */
    async function readOf(id, all, o = {}) {
      const ds = await datasets.get(id);
      if (!ds) throw new Error(D.t('err.dataset.gone'));
      const links = await Promise.all((o.links || []).map(async (x) => [x.slot, x.id, (((await datasets.get(x.id)) || {}).updatedAt || '') + datasets.waits(x.id), numberOf(x.bytes)].join(':')));
      const key = [id, ds.updatedAt + datasets.waits(id), all, numberOf(o.bytes), ...links].join('|');
      if (!last || last.key !== key) {
        const mine = { key, read: read(id, all, o) }; last = mine;
        mine.read.catch(() => { if (last === mine) last = null; });
      }
      return last.read;
    }
    /** The rooms, the facts and the doors marked as exits of a saved model, out of its tables. @param {string} id */
    async function saved(id) {
      const { engine } = await datasets.ensureOpen(id);
      const said = await engine.exec("select id, varde from _properties where namn = 'FireExit' and uppsattning = 'Pset_DoorCommon'");
      return { listed: (await areas.areasOf(id)).rooms, f: await design.facts(id), exits: said[0] ? said[0].values : [] };
    }
    /** The same out of a file that is not saved. @param {Uint8Array} bytes */
    async function unsaved(bytes) {
      const named = /** @type {any[][]} */ ([]); const lines = /** @type {any[][]} */ ([]); const outer = /** @type {any[][]} */ ([]); const exits = /** @type {any[][]} */ ([]); const spaces = /** @type {any[]} */ ([]);
      await D.require('data/ifc-step').tables(bytes, { onRows: async (table, rows) => {
        for (const r of rows) {
          if (table === 'elements') { named.push([r[0], r[1], r[2], r[4], r[8]]); if (r[2] === 'IfcSpace') spaces.push({ id: Number(r[0]), name: String(r[4] || ''), storey: String(r[8] || '') }); }
          else if (table === 'entities') { const cls = String(r[1]).toUpperCase(); if (design.READ.includes(cls)) lines.push([r[0], cls, r[2]]); }
          else if (table === 'properties') { if (r[2] === 'IsExternal' && /^Pset_(Door|Space|Wall|CurtainWall)Common$/.test(r[1])) outer.push([r[0], r[3], r[6] === 'typ' ? 1 : 0]); else if (r[2] === 'FireExit' && r[1] === 'Pset_DoorCommon') exits.push([r[0], r[3]]); }
        }
      } });
      const f = design.factsOf(named, lines, outer.sort((a, b) => b[2] - a[2])); const words = new Map(lines.filter((r) => r[1] === 'IFCSPACE').map((r) => [Number(r[0]), D.require('analysis/schedule').argsOf(String(r[2] || ''))]));
      return { listed: spaces.map((r) => { const a = words.get(r.id) || []; return Object.assign(r, { longName: typeof a[7] === 'string' ? a[7] : '', kind: a[9] && a[9].e ? a[9].e : '', external: f.external.get(r.id) === true }); }), f, exits };
    }
    /** One file's rooms, bodies and facts in the model's coordinates, its elements by their federated ids. @param {{slot: number, id: string, bytes?: Uint8Array|null, matrix?: number[]|null}} x @param {boolean} all */
    async function partOf(x, all) {
      const file = x.bytes ? { bytes: x.bytes } : await model.original(x.id); if (!file) { if (x.slot) return null; throw new Error(D.t('model.structure.nofile')); }
      const bytes = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
      const { listed, f, exits } = x.bytes ? await unsaved(bytes) : await saved(x.id); const to = (/** @type {any} */ id) => fed.idOf(x.slot, Number(id)); const m = x.matrix;
      const lifts = all ? await liftFile.read(bytes) : { lifts: [], under: [] };
      const bodies = (await wallParts.bodies(ifc, bytes, ['IFCSPACE', ...DOORS, ...HOLES, ...STAIRS].concat(all ? WALLS.concat(LOOSE, liftFile.LIFT) : []))).filter((b) => b.ix.length > 2); const pace = turns.pace();
      for (const b of bodies) {
        b.id = to(b.id);
        // The matrix of a link has Y up, as the 3D view; a body Z up.
        if (m) for (let i = 0; i < b.pos.length; i += 3) { const [p, q, r] = [b.pos[i], b.pos[i + 2], -b.pos[i + 1]]; b.pos[i] = m[0] * p + m[4] * q + m[8] * r + m[12]; b.pos[i + 1] = -(m[2] * p + m[6] * q + m[10] * r + m[14]); b.pos[i + 2] = m[1] * p + m[5] * q + m[9] * r + m[13]; if (!(i & 4095) && pace.due()) await pace.rest(); }
      }
      return { bodies, rooms: listed.filter((r) => r.kind !== 'GFA' && !r.external).map((r) => Object.assign({}, r, { id: to(r.id) })), marked: exits.filter((r) => TRUE.test(String(r[1]))).map((r) => to(r[0])),
        inside: Array.from(f.inside, ([a, b]) => [to(a), to(b)]), stairs: Array.from(f.stairs, to), voids: Array.from(f.voids, to), filled: Array.from(f.filled, to), external: Array.from(f.external, ([a, b]) => [to(a), b]),
        lifts: lifts.lifts.map((l) => ({ id: to(l.id), name: l.name, parts: l.parts.map(to), storeys: l.storeys.map(to) })), under: lifts.under.map(([a, b]) => [to(a), to(b)]) };
    }
    async function read(id, all, o) {
      const own = /** @type {any} */ (await partOf({ slot: 0, id, bytes: o.bytes || null }, all)); const parts = [own]; const links = o.links || [];
      if (links.length) {
        const placed = await D.require('data/model-links').placedFiles(id, { bytesOf: (slot) => (slot ? (links.find((x) => x.slot === slot) || {}).bytes : o.bytes) || null });
        for (const x of links) { const at = placed.find((p) => p.slot === x.slot && p.id === x.id); const part = at ? await partOf({ slot: x.slot, id: x.id, bytes: x.bytes || null, matrix: at.placed.matrix }, all) : null; if (part) parts.push(part); }
      }
      const bodies = parts.flatMap((p) => p.bodies); const listed = parts.flatMap((p) => p.rooms); const marked = new Set(parts.flatMap((p) => p.marked));
      if (!listed.length) return { rooms: [], without: 0, floors: [] };
      const f = { inside: new Map(parts.flatMap((p) => p.inside)), stairs: new Set(parts.flatMap((p) => p.stairs)), voids: new Set(parts.flatMap((p) => p.voids)), filled: new Set(parts.flatMap((p) => p.filled)), external: new Map(parts.flatMap((p) => p.external)) };
      // The heights each body goes between, in turns: a large model has millions of corners.
      const pace = turns.pace(); const span = new Map();
      for (const b of bodies) {
        let lo = Infinity; let hi = -Infinity;
        for (let i = 0; i < b.ix.length; i++) { const z = b.pos[b.ix[i] * 3 + 2]; if (z < lo) lo = z; if (z > hi) hi = z; if (!(i & 4095) && pace.due()) await pace.rest(); }
        span.set(b, [lo, hi]);
      }
      const spaces = new Map(bodies.filter((b) => b.type === 'IFCSPACE').map((b) => [b.id, b]));
      // A linked model's room is taken where no room of the files before it lies: the installations' file has the architect's rooms again.
      const boxes = new Map(); const boxOf = (/** @type {any} */ r) => { let x = boxes.get(r.id); if (!x) { const b = spaces.get(r.id); x = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < b.pos.length; i += 3) for (const k of [0, 1]) { x[k] = Math.min(x[k], b.pos[i + k]); x[k + 2] = Math.max(x[k + 2], b.pos[i + k]); } boxes.set(r.id, x); } return x; };
      const same = (/** @type {any} */ a, /** @type {any} */ b) => { if (Math.abs(span.get(spaces.get(a.id))[0] - span.get(spaces.get(b.id))[0]) > 1) return false; const [p, q] = [boxOf(a), boxOf(b)]; const w = Math.min(p[2], q[2]) - Math.max(p[0], q[0]); const d = Math.min(p[3], q[3]) - Math.max(p[1], q[1]); return w > 0 && d > 0 && w * d > 0.5 * Math.min((p[2] - p[0]) * (p[3] - p[1]), (q[2] - q[0]) * (q[3] - q[1])); };
      const rooms = /** @type {any[]} */ ([]); let without = 0;
      for (const r of listed) { if (!spaces.has(r.id)) without++; else if (!fed.isLinked(r.id) || !rooms.some((x) => fed.split(x.id).slot !== fed.split(r.id).slot && same(x, r))) rooms.push(r); }
      const floorOf = (/** @type {any[]} */ list) => { const lows = list.map((r) => span.get(spaces.get(r.id))[0]).sort((a, b) => a - b); return lows[lows.length >> 1]; };
      // A file's storeys go by their names; one of a linked model is the same as another file's at the same height.
      const floors = /** @type {any[]} */ ([]); const by = new Map(); for (const r of rooms) { const key = fed.split(r.id).slot + '|' + r.storey; if (!by.has(key)) by.set(key, []); by.get(key).push(r); }
      for (const [key, list] of by) { const floor = floorOf(list); const slot = key.split('|')[0]; const had = floors.find((x) => x.slot !== slot && Math.abs(x.floor - floor) < 0.3); if (had) had.rooms.push(...list); else floors.push({ name: list[0].storey, rooms: list, floor, slot }); }
      floors.sort((a, b) => a.floor - b.floor);
      // A stair's flights are one stair, and so is a ramp's.
      const groups = new Map();
      for (const b of bodies) if (STAIRS.includes(b.type)) { const up = f.inside.get(b.id); const g = up !== undefined && f.stairs.has(up) ? up : b.id; if (!groups.has(g)) groups.set(g, { id: g, parts: [], lo: Infinity, hi: -Infinity }); const x = groups.get(g); const [lo, hi] = span.get(b); x.parts.push(b); x.lo = Math.min(x.lo, lo); x.hi = Math.max(x.hi, hi); }
      // The storeys a lift reaches: those the file says, else those its own body goes through from the floor to the height of a door. A body on one storey is a car and tells nothing of the others.
      const under = new Map(parts.flatMap((p) => p.under));
      const lifts = parts.flatMap((p) => p.lifts).map((l) => {
        const own = bodies.filter((b) => b.type === liftFile.LIFT && l.parts.includes(b.id)); const said = floors.filter((x) => x.rooms.some((r) => l.storeys.includes(under.get(r.id))));
        const lo = Math.min(...own.map((b) => span.get(b)[0])); const hi = Math.max(...own.map((b) => span.get(b)[1])); const at = said.length > 1 ? said : floors.filter((x) => lo < x.floor + 0.6 && hi > x.floor + 1.5);
        return { id: l.id, name: l.name, bodies: own, floors: at, why: !own.length ? 'shape' : at.length < 2 ? 'storeys' : '' };
      });
      return { rooms, without, floors, lifts, spaces, span, marked, f, stairs: Array.from(groups.values()), of: (types) => bodies.filter((b) => types.includes(b.type)) };
    }
    /** The core's input: the storeys chosen (`floors`), each body with what it is where. @param {any} m @param {any[]} floors */
    function inputOf(m, floors) {
      const as = new Map(); const put = (b, at, role) => { if (!as.has(b)) as.set(b, []); as.get(b).push([at, role]); };
      const stands = (b, z) => { const [lo, hi] = m.span.get(b); return lo > z - 0.5 && lo < z + 0.6 && hi > z + 1.5; };
      const doors = m.of(DOORS); const holes = m.of(HOLES).filter((b) => m.f.voids.has(b.id) && !m.f.filled.has(b.id));
      floors.forEach((x, i) => {
        for (const r of x.rooms) put(m.spaces.get(r.id), i, 'rooms');
        for (const d of doors.concat(holes)) if (stands(d, x.floor)) put(d, i, 'doors');
      });
      const stairs = []; const middle = (b) => { const p = b.ix.length >> 1; return [0, 1].map((k) => (b.pos[b.ix[0] * 3 + k] + b.pos[b.ix[p] * 3 + k]) / 2); };
      for (const g of m.stairs) {
        const near = (i) => { const c = middle(g.parts[0]); return Math.min(...floors[i].rooms.map((r) => { const q = middle(m.spaces.get(r.id)); return Math.hypot(q[0] - c[0], q[1] - c[1]); })); };
        // Of storeys in one plane (two buildings in a file) a stair stands on the one with the nearest room.
        const at = floors.map((x, i) => i).filter((i) => g.lo < floors[i].floor + 0.6 && g.hi > floors[i].floor - 0.6)
          .filter((i, _n, list) => list.every((j) => j === i || Math.abs(floors[i].floor - floors[j].floor) > 0.3 || near(i) < near(j) || (near(i) === near(j) && i < j)));
        if (!at.length) continue;
        g.parts.forEach((b) => put(b, stairs.length, 'stair')); stairs.push({ id: g.id, at });
      }
      return { as, put, stands, doors, stairs, input: () => ({ storeys: floors.map((x) => ({ name: x.name, floor: x.floor })), stairs, items: Array.from(as, ([b, w]) => ({ id: b.id, pos: b.pos, ix: b.ix, as: w })) }) };
    }
    const compute = (input) => workerParts.compute('ways', core.source, 'dataspatiumRoomCore', Object.assign({ steep: STEEP }, input));

    /**
     * The way from the farthest point of each room to the nearest exit. A door marked FireExit is one; without any the outer doors of the
     * lowest storey that has some are taken for exits, since on others they may lead to a balcony. @param {string} id @param {Beside & {widths?: boolean}} [o] widths: with what each way goes through, `doors` [{id, width, hole}] and `halls` [{id, low, high, cell}], a room and between what its narrowest place is wide (3 m at most)
     * @returns {Promise<{rooms: any[], storeys: any[], marked: number, assumed: string, without: number}>} each room as analysis/areas has it, with `distance` (m, null
     *   for no way), `level` (m up or down the stairs), `from` ('marked', 'assumed', 'stair': no farther than to a stair, or ''), `way` [{floor, name, pts}]
     */
    async function escape(id, o = {}) {
      const m = await readOf(id, false, o);
      if (!m.rooms.length) return { rooms: [], storeys: [], marked: 0, assumed: '', without: m.without };
      const x = inputOf(m, m.floors); const outer = (d) => m.f.external.get(d.id) === true;
      const here = m.floors.map((s) => x.doors.filter((d) => x.stands(d, s.floor)));
      const first = m.marked.size ? -1 : here.findIndex((list) => list.some(outer));
      const from = here.map((list, i) => { const exits = list.filter((d) => (i === first ? outer(d) : m.marked.has(d.id))); exits.forEach((d) => x.put(d, i, 'exits')); return exits.length ? (i === first ? 'assumed' : 'marked') : ''; });
      const got = await compute(Object.assign({ task: 'escape', widths: !!o.widths }, x.input()));
      const kind = first >= 0 ? 'assumed' : 'marked'; const by = new Map();
      for (const s of got.storeys) for (const r of s.rooms) by.set(r.id, { area: r.area, distance: r.distance, level: r.level, exit: r.exit, from: r.distance === null ? '' : r.stair ? 'stair' : kind, way: r.way.map((l) => ({ floor: m.floors[l.s].floor, name: m.floors[l.s].name, pts: l.pts })), doors: r.doors.map((/** @type {any} */ d) => Object.assign(d, { hole: m.f.voids.has(d.id) })), halls: r.halls.map((/** @type {any} */ h) => Object.assign(h, { cell: s.cell })) });
      return { rooms: m.rooms.map((r) => Object.assign({}, r, by.get(r.id))), marked: m.marked.size, assumed: first >= 0 ? m.floors[first].name : '', without: m.without,
        storeys: got.storeys.map((s, i) => ({ name: s.name, exits: s.exits, from: from[i], area: s.rooms.reduce((a, r) => a + r.area, 0) })) };
    }
    /** The rooms of an answer with a way to an exit, the longest first. @param {any[]} rooms */
    const longest = (rooms) => rooms.filter((r) => r.distance !== null && r.distance !== undefined).sort((a, b) => measured(b) - measured(a));
    /** A way as it is held against a longest distance: the walk and four times the level difference. @param {{distance: number, level?: number}} r */
    const measured = (/** @type {any} */ r, level = STEEP) => r.distance + level * (r.level || 0);

    /**
     * The shortest way between two places that is at least so wide, or the widest there is. @param {string} id
     * @param {{at: number[], z: number}} a in the model's metres, z a floor's height @param {{at: number[], z: number}} b @param {number} [width] metres @param {Beside & {lift?: boolean}} [o] lift: false keeps to the stairs
     * @returns {Promise<{why: string, lifts?: {count: number, used: Array<{id: number, name: string, from: string, to: string}>, unknown: Array<{id: number, name: string, why: string}>}, wide?: boolean, length?: number, level?: number, cell?: number, legs?: any[], narrow?: any, obstacles: number}>} why: 'rooms', 'start', 'end' or 'none' when there is no way
     */
    async function between(id, a, b, width = WIDTH, o = {}) {
      const m = await readOf(id, true, o);
      if (!m.rooms.length) return { why: 'rooms', obstacles: 0 };
      const floorOf = (z) => m.floors.reduce((best, x, i) => (Math.abs(x.floor - z) < Math.abs(m.floors[best].floor - z) ? i : best), 0);
      const i = floorOf(a.z); const j = floorOf(b.z);
      // What lies between them, and what lies in the same planes (the storeys of a part of the house).
      const lo = Math.min(m.floors[i].floor, m.floors[j].floor); const hi = Math.max(m.floors[i].floor, m.floors[j].floor);
      const floors = m.floors.filter((x) => x.floor > lo - 0.01 && x.floor < hi + 0.01); const x = inputOf(m, floors); const seen = new Set();
      floors.forEach((s, at) => { for (const [types, role] of /** @type {Array<[string[], string]>} */ ([[WALLS, 'walls'], [LOOSE, 'blocks']])) for (const body of m.of(types)) { const [low, high] = m.span.get(body); if (low < s.floor + HEAD && high > s.floor + RUG) { x.put(body, at, role); if (role === 'blocks') seen.add(body.id); } } });
      const lifts = /** @type {any[]} */ ([]);
      if (o.lift !== false) for (const l of m.lifts) { const at = l.why ? [] : l.floors.map((s) => floors.indexOf(s)).filter((n) => n >= 0); if (at.length > 1) { l.bodies.forEach((b) => x.put(b, lifts.length, 'lift')); lifts.push({ id: l.id, at }); } }
      const got = await compute(Object.assign({ task: 'walk', lifts, a: { s: floors.indexOf(m.floors[i]), at: a.at }, b: { s: floors.indexOf(m.floors[j]), at: b.at }, need: width, frame: 0.05 }, x.input()));
      const on = (s) => ({ floor: floors[s].floor, name: floors[s].name });
      // The lifts that are left out are told of where the way goes between storeys.
      const nameOf = (id) => m.lifts.find((l) => l.id === id).name; const told = { count: m.lifts.length, used: (got.rides || []).map((r) => ({ id: r.id, name: nameOf(r.id), from: floors[r.from].name, to: floors[r.to].name })), unknown: i === j ? [] : m.lifts.filter((l) => l.why).map(({ id, name, why }) => ({ id, name, why })) };
      return Object.assign(got, { obstacles: seen.size, lifts: told }, got.legs ? { legs: got.legs.map((l) => Object.assign({}, l, on(l.s))) } : {}, got.narrow ? { narrow: Object.assign({}, got.narrow, on(got.narrow.s)) } : {});
    }
    return { STEEP, WIDTH, unsaved, escape, between, longest, measured, forget: () => { last = null; } };
  });
})();
