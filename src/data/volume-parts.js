// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Building parts from a volume (P-128): a simple volume of a building (create_existing_building's, one of a site model or of a
 * volume study) becomes a building of its own with storeys, outer walls, floor slabs and a roof, as steps of the core's own
 * operations (create_building, create_storeys_and_grid, create_slab, create_wall, create_roof, extend_walls).
 *
 * - `volumeOf` reads the volume from its triangles: the outline of its level underside, its base and top, and its roof (flat, shed,
 *   gable or hip, by the sides its sloping faces fall to) with the eaves and the pitch.
 * - `stepsOf` makes the steps. The parts stay within the volume: the walls' outer faces lie in the outline, the lowest slab lies under
 *   the walls, those above between them, and the roof's top is the volume's. The building's x axis runs along the outline's
 *   longest side, so that its plans and its roof are square to it.
 * Pure: it asks nothing and changes nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/volume-parts', [], () => {
    /** The height a storey is taken to have when the number of storeys is proposed (metres), and the lowest one made. */
    const STOREY = 3; const LOWEST = 1.8;
    /** Points nearer each other than this are one, and what is this near the underside is level with it (metres). */
    const WELD = 0.002; const LEVEL = 0.02;
    /** The most corners of an outline, and the most steps of one press (the core's change set takes 200). */
    const MAX_CORNERS = 60; const MAX_STEPS = 150;
    const mm = (v) => Math.round(v * 1000) / 1000 || 0;
    const deg = (rad) => rad * 180 / Math.PI;
    const err = (key, params) => new Error(D.t('model.edit.volumeparts.err.' + key, params));
    /** Twice the signed area of a ring, positive counter-clockwise. @param {number[][]} r */
    const signed = (r) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);

    /** A ring counter-clockwise, without double corners and corners on a straight side. @param {number[][]} ring @returns {number[][]} */
    function tidyRing(ring) {
      let r = ring.map((p) => [p[0], p[1]]);
      if (signed(r) < 0) r.reverse();
      for (let again = true; again && r.length > 3;) {
        const kept = r.filter((p, i) => {
          const a = r[(i + r.length - 1) % r.length]; const b = r[(i + 1) % r.length];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (Math.hypot(p[0] - a[0], p[1] - a[1]) < WELD) return false;
          return l < WELD || Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l > WELD;
        });
        again = kept.length < r.length && kept.length >= 3;
        if (again) r = kept;
      }
      return r;
    }

    /** The ring moved `d` metres inwards, or null where it is too narrow for it. @param {number[][]} r counter-clockwise @param {number} d */
    function inset(r, d) {
      const n = r.length;
      const lines = r.map((p, i) => { const q = r[(i + 1) % n]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; return { u, at: [p[0] - u[1] * d, p[1] + u[0] * d] }; });
      const out = r.map((_p, i) => {
        const a = lines[(i + n - 1) % n]; const b = lines[i];
        const cross = a.u[0] * b.u[1] - a.u[1] * b.u[0];
        if (Math.abs(cross) < 1e-9) return b.at.slice();
        const k = ((b.at[0] - a.at[0]) * b.u[1] - (b.at[1] - a.at[1]) * b.u[0]) / cross;
        return [a.at[0] + a.u[0] * k, a.at[1] + a.u[1] * k];
      });
      // A side that turned round or all but vanished: the outline is narrower than two walls there.
      const turned = out.some((p, i) => { const q = out[(i + 1) % n]; return (q[0] - p[0]) * lines[i].u[0] + (q[1] - p[1]) * lines[i].u[1] < 0.05; });
      return turned || signed(out) <= 0 ? null : out;
    }

    /**
     * The outline of a volume's level underside: the edges only one of its triangles there has, chained to a ring.
     * @param {ArrayLike<number>} tris x, y, z per corner, nine numbers a triangle @param {number} base
     */
    function outlineOf(tris, base) {
      const ids = new Map(); const points = [];
      const idOf = (x, y) => { const k = Math.round(x / WELD) + ',' + Math.round(y / WELD); let i = ids.get(k); if (i === undefined) { i = points.length; points.push([x, y]); ids.set(k, i); } return i; };
      const edges = new Map();
      for (let t = 0; t + 8 < tris.length; t += 9) {
        if (tris[t + 2] > base + LEVEL || tris[t + 5] > base + LEVEL || tris[t + 8] > base + LEVEL) continue;
        const c = [idOf(tris[t], tris[t + 1]), idOf(tris[t + 3], tris[t + 4]), idOf(tris[t + 6], tris[t + 7])];
        const a = (points[c[1]][0] - points[c[0]][0]) * (points[c[2]][1] - points[c[0]][1]) - (points[c[1]][1] - points[c[0]][1]) * (points[c[2]][0] - points[c[0]][0]);
        if (Math.abs(a) < 1e-9) continue;
        if (a < 0) c.reverse();
        for (let i = 0; i < 3; i++) {
          const from = c[i]; const to = c[(i + 1) % 3];
          if (edges.has(to + '>' + from)) edges.delete(to + '>' + from); else edges.set(from + '>' + to, [from, to]);
        }
      }
      if (!edges.size) throw err('base');
      const next = new Map();
      for (const [from, to] of edges.values()) { if (next.has(from)) throw err('shape'); next.set(from, to); }
      const start = next.keys().next().value; const ring = [];
      for (let at = start; ring.length <= next.size;) { ring.push(points[at]); at = next.get(at); if (at === undefined) throw err('shape'); if (at === start) break; }
      // More than one ring: a courtyard, or a volume that stands on several feet.
      if (ring.length !== next.size) throw err('shape');
      const tidy = tidyRing(ring);
      if (tidy.length < 3 || signed(tidy) < 2) throw err('base');
      return tidy;
    }

    /**
     * A volume read from its triangles in the project's coordinates.
     * @param {ArrayLike<number>} tris
     * @returns {{outline: number[][], base: number, top: number, roof: {shape: string, eaves: number, pitch: number, falls: number|null}}}
     *   falls: the way a gable's first side or a shed roof falls, in degrees from x
     */
    function volumeOf(tris) {
      let base = Infinity; let top = -Infinity;
      for (let i = 2; i < tris.length; i += 3) { if (tris[i] < base) base = tris[i]; if (tris[i] > top) top = tris[i]; }
      if (!(top - base >= LOWEST)) throw err('low');
      const outline = outlineOf(tris, base);
      // The sloping faces, told by the way they fall.
      const ways = []; let eaves = Infinity; let sum = 0; let weight = 0;
      for (let t = 0; t + 8 < tris.length; t += 9) {
        const u = [tris[t + 3] - tris[t], tris[t + 4] - tris[t + 1], tris[t + 5] - tris[t + 2]]; const v = [tris[t + 6] - tris[t], tris[t + 7] - tris[t + 1], tris[t + 8] - tris[t + 2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(n[0], n[1], n[2]);
        if (l < 1e-6) continue;
        // The faces of a volume that slope belong to its roof, whichever way they were wound.
        if (n[2] < 0) n = n.map((x) => -x);
        const slope = deg(Math.acos(Math.min(1, n[2] / l)));
        if (slope < 2 || slope > 80) continue;
        const way = deg(Math.atan2(n[1], n[0]));
        const same = ways.find((w) => Math.abs(((w.way - way + 540) % 360) - 180) < 15);
        if (same) same.area += l / 2; else ways.push({ way, area: l / 2 });
        sum += slope * l / 2; weight += l / 2;
        eaves = Math.min(eaves, tris[t + 2], tris[t + 5], tris[t + 8]);
      }
      const sides = ways.filter((w) => w.area > 0.5).sort((a, b) => b.area - a.area);
      const flat = { shape: 'flat', eaves: top, pitch: 0, falls: null };
      if (!sides.length || eaves - base < LOWEST) return { outline, base, top, roof: flat };
      const across = sides.length === 2 && Math.abs(Math.abs(((sides[0].way - sides[1].way + 540) % 360) - 180) - 180) < 15;
      const shape = sides.length === 1 ? 'shed' : across ? 'gable' : 'hip';
      return { outline, base, top, roof: { shape, eaves, pitch: Math.round(sum / weight * 10) / 10, falls: shape === 'hip' ? null : sides[0].way } };
    }

    /** The storeys proposed for a volume: its height to the eaves in storeys of about STOREY. @param {any} v */
    const storeysFor = (v) => Math.max(1, Math.round((v.roof.eaves - v.base) / STOREY));

    /**
     * The steps that make the volume's parts. A step's `args` may be a function of the refs the steps before it answered with, in
     * their order (the walls are taken up to the roof by theirs).
     * @param {any} v volumeOf's
     * @param {{name: string, storeys: number, wall: number, slab: number, roof: number, names?: {storey: (n: number) => string, wall: string, slab: string, roof: string}, status?: string|null}} o
     *   the parts' thicknesses in metres
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(v, o) {
      const name = String(o.name || '').trim();
      if (!name) throw err('name');
      if (name.includes('/')) throw new Error(D.t('model.edit.building.slash'));
      const n = Math.round(o.storeys);
      const ring = tidyRing(v.outline);
      if (ring.length > MAX_CORNERS || 5 + n * (ring.length + 1) > MAX_STEPS) throw err('many', { n: MAX_STEPS });
      // The building's own axes: along the longest side, from the corner where it starts.
      const sides = ring.map((p, i) => { const q = ring[(i + 1) % ring.length]; return { i, l: Math.hypot(q[0] - p[0], q[1] - p[1]), turn: Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0])) }; });
      const longest = Math.max(...sides.map((x) => x.l));
      // Of sides as long, the one that turns the building least.
      const side = sides.filter((x) => x.l > longest - 0.01).sort((x, y) => x.turn - y.turn)[0];
      const from = side.i; const long = side.l;
      const at = ring[from]; const to = ring[(from + 1) % ring.length];
      const u = [(to[0] - at[0]) / long, (to[1] - at[1]) / long]; const turn = deg(Math.atan2(u[1], u[0]));
      const own = ring.map((_p, i) => ring[(from + i) % ring.length]).map((p) => [mm((p[0] - at[0]) * u[0] + (p[1] - at[1]) * u[1]), mm((p[1] - at[1]) * u[0] - (p[0] - at[0]) * u[1])]);
      const axis = inset(own, o.wall / 2); const inner = inset(own, o.wall);
      if (!axis || !inner) throw err('narrow');
      const rounded = (r) => r.map((p) => [mm(p[0]), mm(p[1])]);
      // The roof's top is the volume's, so its underside at the eaves lies its thickness, measured straight up, below them.
      const sloped = v.roof.shape !== 'flat';
      const pitch = sloped ? v.roof.pitch : 0;
      const eaves = v.roof.eaves - v.base - o.roof / Math.cos(pitch * Math.PI / 180);
      const height = eaves / n;
      if (!(height >= LOWEST) || height - o.slab < LOWEST) throw err('storeys', { n });
      const words = o.names || { storey: (i) => 'Plan ' + i, wall: 'Yttervägg', slab: 'Bjälklag', roof: 'Tak' };
      const status = o.status ? { status: o.status } : {};
      const level = (i) => mm(height * i);
      const storey = (i) => name + '/' + words.storey(i + 1);
      const steps = [
        { tool: 'create_building', args: { name, at: [mm(at[0]), mm(at[1])], elevation: mm(v.base + o.slab), rotation: Math.round(turn * 1e4) / 1e4 } },
        { tool: 'create_storeys_and_grid', args: { storeys: Array.from({ length: n }, (_x, i) => ({ name: words.storey(i + 1), elevation: i ? mm(level(i) - o.slab) : 0 })), building: name, grid: null } },
      ];
      // Heights above the building's zero, the lowest slab's top: the slab lies in the volume's lowest part.
      const floor = (i) => (i ? mm(level(i) - o.slab) : 0);
      const top = mm(eaves - o.slab);
      const walls = [];
      for (let i = 0; i < n; i++) {
        steps.push({ tool: 'create_slab', args: Object.assign({ storey: storey(i), outline: rounded(i ? inner : own), thickness: o.slab, name: words.slab }, status) });
        const h = mm((i + 1 < n ? floor(i + 1) : top) - floor(i));
        const line = rounded(axis);
        line.forEach((p, k) => {
          if (i + 1 === n) walls.push(steps.length);
          steps.push({ tool: 'create_wall', args: Object.assign({ storey: storey(i), start: p, end: line[(k + 1) % line.length], thickness: o.wall, height: h, name: `${words.wall} ${k + 1}` }, status) });
        });
      }
      const args = Object.assign({ storey: storey(n - 1), shape: v.roof.shape, outline: own, pitch, overhang: 0, thickness: o.roof, ridge: null, base: mm(top - floor(n - 1)), name: words.roof }, status);
      // create_roof's direction is the way a shed roof falls, and a gable's ridge, which lies across its falls; in the building's axes.
      if (v.roof.falls !== null) args.direction = Math.round((((v.roof.falls - turn + (v.roof.shape === 'gable' ? 90 : 0)) % 360) + 360) % 360 * 10) / 10;
      const roofAt = steps.length;
      steps.push({ tool: 'create_roof', args });
      if (sloped) steps.push({ tool: 'extend_walls', args: (refs) => ({ ids: walls.map((i) => refs[i]), to: refs[roofAt] }) });
      return steps;
    }

    return { STOREY, LOWEST, MAX_STEPS, tidyRing, inset, outlineOf, volumeOf, storeysFor, stepsOf };
  });
})();
