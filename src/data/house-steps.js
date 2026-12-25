// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A simple house from its sizes (P-905): the steps of a change set, each an operation of ifc-model-ops as the write tools take it, that
 * build one or more storeys over a rectangle or an L: types where the person chose none, the storeys, the slab on the ground, the
 * floors, the outer walls round each storey, the roof, a floor under a pitched roof, one room a storey and footings.
 *
 * - The outline is the walls' outer face, counter-clockwise, so that a type's first layer is the outside. A wall's line lies half its
 *   thickness inside it, and the walls stand on the slab on the ground, which reaches to their outer face, and on each other; the
 *   floors above lie between them.
 * - The walls of the top storey are extended to the roof's underside, so that gables and eaves close. At an L's inner corner the walls
 *   are mitred before that: the roof's valley runs along the joint, and the core clips each wall by its own face.
 * - A room is as high as the floor above it allows, and the footings lie under the slab: the core lays them with their top at the
 *   walls' base, and a step takes them down by the slab's thickness.
 *
 * Pure: `stepsOf(spec)` gives [{tool, args}], where args may be a function of the refs of the steps before it (model-tools' addAll);
 * `wrong(spec)` says what does not go together, as a key and its values.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/house-steps', [], () => {
    const SHAPES = ['rect', 'l']; const ROOFS = ['gable', 'hip', 'shed', 'flat'];
    /** The corner an L leaves out. */
    const CORNERS = ['ne', 'nw', 'sw', 'se'];
    /** The least free width inside the walls, and the least length of the sides at an L's inner corner, in metres. */
    const LEAST = 1;
    const MAX_STOREYS = 20;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;

    /**
     * The house's outer outline from its south-west corner, counter-clockwise, and for an L the index of its inner corner (else -1).
     * @param {any} o width, depth, and for an L wingWidth (the wing along y) and wingDepth (the wing along x) and corner
     * @returns {{pts: number[][], inner: number}}
     */
    function outlineOf(o) {
      const [w, d] = [o.width, o.depth];
      if (o.shape !== 'l') return { pts: [[0, 0], [w, 0], [w, d], [0, d]], inner: -1 };
      const pts = [[0, 0], [w, 0], [w, o.wingDepth], [o.wingWidth, o.wingDepth], [o.wingWidth, d], [0, d]];
      const [east, north] = [/e$/.test(o.corner), /^n/.test(o.corner)];
      const out = pts.map(([x, y]) => [tidy(east ? x : w - x), tidy(north ? y : d - y)]);
      return east === north ? { pts: out, inner: 3 } : { pts: out.reverse(), inner: 2 };
    }
    /** An outline moved d metres inward, corner by corner; its sides follow x and y. @param {number[][]} pts @param {number} d */
    function inset(pts, d) {
      const normal = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(a[1] - b[1]) / l, (b[0] - a[0]) / l]; };
      return pts.map((p, i) => { const u = normal(pts[(i + pts.length - 1) % pts.length], p); const v = normal(p, pts[(i + 1) % pts.length]); return [tidy(p[0] + d * (u[0] + v[0])), tidy(p[1] + d * (u[1] + v[1]))]; });
    }
    /** An outline's area in square metres. @param {number[][]} pts */
    const areaOf = (pts) => Math.abs(pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

    /** Whether an outline reaches in over another ring, by more than a centimetre: houses may stand wall to wall (P-1246). @param {number[][]} outline a house's @param {number[][]} ring */
    function overlaps(outline, ring) {
      const mine = inset(outline, 0.01); const n = ring.length; const side = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const within = (/** @type {number[]} */ p, /** @type {number[][]} */ r) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
      if (n < 3) return false;
      return mine.some((p) => within(p, ring)) || ring.some((p) => within(p, mine)) || mine.some((a, i) => { const b = mine[(i + 1) % mine.length]; return ring.some((c, k) => { const d = ring[(k + 1) % n]; return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0; }); });
    }

    /** What does not go together in a house, or null. @param {any} o @returns {{key: string, values?: any}|null} */
    function wrong(o) {
      const t = o.wall.thickness;
      if (!(t > 0) || !(o.ground.thickness > 0) || !(o.floor.thickness > 0) || !(o.roof.thickness > 0)) return { key: 'thickness' };
      const least = tidy(2 * t + LEAST);
      if (Math.min(o.width, o.depth, ...(o.shape === 'l' ? [o.wingWidth, o.wingDepth] : [])) < least - 1e-9) return { key: 'narrow', values: { m: least } };
      if (o.shape === 'l' && Math.min(o.width - o.wingWidth, o.depth - o.wingDepth) < LEAST - 1e-9) return { key: 'wing', values: { m: LEAST } };
      if (!Number.isInteger(o.storeys) || o.storeys < 1 || o.storeys > MAX_STOREYS) return { key: 'storeys', values: { n: MAX_STOREYS } };
      if (o.height - o.floor.thickness < LEAST) return { key: 'low', values: { m: tidy(o.floor.thickness + LEAST) } };
      if (o.shapeOfRoof !== 'flat' && !(o.pitch > 0 && o.pitch <= 75)) return { key: 'pitch' };
      if (o.footings && !(o.footing.width > 0 && o.footing.depth > 0)) return { key: 'footing' };
      return null;
    }

    /**
     * The storeys the house stands on: `here` and those above it, a storey of the model where one stands at the height, else a new one
     * named on from `here`. A storey between two of them is in the way.
     * @param {{name: string, elevation: number}} here @param {Array<{name: string, elevation: number}>} others the building's other storeys
     * @param {number} count @param {number} height @param {(n: number) => string} word a storey's name when here's own ends in no number
     * @returns {{list: Array<{name: string, elevation: number, made: boolean}>, blocked?: {name: string, elevation: number}}}
     */
    function storeysOf(here, others, count, height, word) {
      const base = Number(here.elevation) || 0; const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 0.001;
      const levels = Array.from({ length: count }, (_, i) => tidy(base + i * height));
      const blocked = others.find((x) => x.elevation > base + 0.001 && x.elevation < base + count * height - 0.001 && !levels.some((z) => near(z, x.elevation)));
      if (blocked) return { list: [], blocked };
      const taken = new Set([here, ...others].map((x) => String(x.name).trim().toLowerCase()));
      const ends = /^(.*?)(\d+)$/.exec(String(here.name)); let n = ends ? Number(ends[2]) : 1;
      const next = () => { let name; do { n += 1; name = ends ? ends[1] + String(n).padStart(ends[2].length, '0') : word(n); } while (taken.has(name.trim().toLowerCase())); taken.add(name.trim().toLowerCase()); return name; };
      return { list: levels.map((z, i) => {
        const old = i ? others.find((x) => near(x.elevation, z)) : here;
        if (old && i) { const m = /(\d+)$/.exec(String(old.name)); if (m) n = Number(m[1]); }
        return old ? { name: old.name, elevation: z, made: false } : { name: next(), elevation: z, made: true };
      }) };
    }

    /**
     * The steps that build a house.
     * @param {any} o outlineOf's fields; at: its south-west corner in the storey's plane; storeys (their number) and height (floor to
     *   floor); on: the storeys' keys, the lowest first; fresh: those to make, [{name, elevation}], with building when the model has
     *   several, and home (a name) when it has none: the storeys go into one made so (P-2201); wall, ground, floor, roof: {type: a type's ref or null, thickness, make: a define_type step's args or null}; shapeOfRoof,
     *   pitch, overhang; attic, rooms, footings: whether they are made; footing {width, depth}; names {wall, ground, floor, attic,
     *   roof, footing, room: (n) => string}
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(o) {
      /** @type {Array<{tool: string, args: any}>} */ const steps = [];
      const add = (/** @type {string} */ tool, /** @type {any} */ args) => steps.push({ tool, args }) - 1;
      const { pts, inner } = outlineOf(o); const [x0, y0] = o.at;
      const outline = pts.map((p) => [tidy(p[0] + x0), tidy(p[1] + y0)]);
      const line = inset(outline, o.wall.thickness / 2); const inside = inset(outline, o.wall.thickness);
      const pitched = o.shapeOfRoof !== 'flat'; const attic = pitched && o.attic; const top = o.on.length - 1; const n = outline.length;
      // A type chosen, or one made here and taken by its ref.
      const made = /** @type {Record<string, number>} */ ({});
      const needed = ['wall', 'ground', ...(top > 0 || attic ? ['floor'] : []), 'roof'];
      for (const k of needed) if (!o[k].type && o[k].make) made[k] = add('define_type', o[k].make);
      const typed = (/** @type {string} */ k, /** @type {any} */ refs) => ({ type: o[k].type || (k in made ? refs[made[k]] : null), thickness: o[k].type || k in made ? null : o[k].thickness });
      if (o.fresh.length) {
        const into = o.home && !o.building ? add('create_building', { name: o.home }) : -1; const storeys = o.fresh.map((/** @type {any} */ x) => ({ name: x.name, elevation: x.elevation, description: null, long_name: null }));
        add('create_storeys_and_grid', into < 0 ? Object.assign({ storeys, grid: null }, o.building ? { building: o.building } : {}) : (/** @type {any} */ refs) => ({ storeys, grid: null, building: refs[into] }));
      }
      const slab = (/** @type {string} */ k, /** @type {string} */ storey, /** @type {number[][]} */ ring, /** @type {string} */ name, /** @type {number|null} */ up) => add('create_slab', (/** @type {any} */ refs) => Object.assign({ storey, outline: ring, name, load_bearing: null, status: null }, typed(k, refs), up === null ? {} : { top: up }));
      slab('ground', o.on[0], outline, o.names.ground, null);
      const walls = o.on.map((/** @type {string} */ storey, /** @type {number} */ i) => {
        if (i) slab('floor', storey, inside, o.names.floor, null);
        const mine = line.map((a, k) => add('create_wall', (/** @type {any} */ refs) => Object.assign({ storey, start: a, end: line[(k + 1) % n], height: o.height, name: o.names.wall, partition: null, load_bearing: null, status: null }, typed('wall', refs))));
        // The inner corner's joint before the rooms and the roof, which take the walls' bodies as they stand at their step.
        if (inner >= 0) add('join_walls', (/** @type {any} */ refs) => ({ ids: [refs[mine[inner - 1]], refs[mine[inner]]], join: 'mitre', ends: ['end', 'start'] }));
        // Under a shed roof the walls across the fall run through at the corners: the core extends a wall to the height over its own line,
        // so one along the fall that ran through would end under the roof at its outer end.
        if (i === top && o.shapeOfRoof === 'shed') line.forEach((_, k) => {
          const before = (k + n - 1) % n; if (k === inner) return;
          const flip = line[k][1] === line[(k + 1) % n][1]; const ends = flip ? ['start', 'end'] : ['end', 'start'];
          add('join_walls', (/** @type {any} */ refs) => ({ ids: flip ? [refs[mine[k]], refs[mine[before]]] : [refs[mine[before]], refs[mine[k]]], join: 'butt', ends }));
        });
        return mine;
      });
      // An L's gables are the ends of its two wings, the sides next but one to the inner corner; its other sides slope.
      const gables = [(inner + n - 2) % n, (inner + 1) % n];
      const wings = pitched && inner >= 0 && o.shapeOfRoof !== 'shed';
      const roof = add('create_roof', (/** @type {any} */ refs) => Object.assign({ storey: o.on[top], shape: wings ? 'hip' : o.shapeOfRoof, outline, pitch: pitched && !wings ? o.pitch : null, overhang: pitched ? o.overhang : 0, ridge: null, base: o.height, name: o.names.roof, status: null },
        typed('roof', refs), wings ? { pitches: outline.map((_, i) => (o.shapeOfRoof === 'gable' && gables.includes(i) ? null : o.pitch)) } : {}));
      if (attic) slab('floor', o.on[top], inside, o.names.attic, o.height);
      add('extend_walls', (/** @type {any} */ refs) => ({ ids: walls[top].map((/** @type {number} */ i) => refs[i]), to: refs[roof] }));
      if (o.rooms) {
        // A point in both wings of an L, or the middle of a rectangle.
        const c = outline[inner >= 0 ? inner : 2]; const far = outline[inner >= 0 ? (inner + 3) % n : 0]; const at = [tidy((c[0] + far[0]) / 2), tidy((c[1] + far[1]) / 2)];
        o.on.forEach((/** @type {string} */ storey, /** @type {number} */ i) => add('create_spaces', { storey, rooms: [{ at, index: null, name: o.names.room(i + 1), long_name: null, number: null, room_type: null }],
          height: tidy(o.height - (i < top || attic ? o.floor.thickness : 0)) }));
      }
      if (o.footings) {
        add('create_footings', (/** @type {any} */ refs) => ({ ids: walls[0].map((/** @type {number} */ i) => refs[i]), width: o.footing.width, depth: o.footing.depth, name: o.names.footing }));
        add('transform_elements', (/** @type {any} */ _refs, /** @type {string[]} */ before) => ({ ids: before, dx: 0, dy: 0, dz: -o.ground.thickness }));
      }
      return steps;
    }
    return { SHAPES, ROOFS, CORNERS, MAX_STOREYS, outlineOf, inset, areaOf, overlaps, wrong, storeysOf, stepsOf };
  });
})();
