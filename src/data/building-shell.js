// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building's outer shell made from its elements' triangles (P-416), as geodata wants a building: a ground surface, walls and
 * roof surfaces that close without gaps, and the eaves beside them. Pure geometry in the model's own coordinates (metres, z up);
 * io/exporters/building writes it as CityJSON and as the national specification Byggnad.
 *
 * - The outline is the walls seen from above with what they enclose; a courtyard (a hole with neither a floor nor a roof over it)
 *   stays open. Walls that enclose nothing give way to the floors, and those to every part of the building.
 * - The roof is its faces that turn upward, joined plane by plane; where two lie over each other the higher counts, cut along the
 *   line where they meet. What lies outside the outline is an eave (overhang) and no part of the closed body.
 * - A narrow strip without a roof face takes the plane beside it; a larger piece is closed flat at the top of what stands there and
 *   counted (`flat`), so that the caller can say so.
 * - The pieces share their corners (merged within SNAP, and set in where one piece's corner lies on another's edge). A wall stands
 *   on each edge where a piece ends or the next lies lower, so the body is closed by how it is made.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/building-shell', [], () => {
    /** Metres within which corners are the same, and a corner lies on an edge. */
    const SNAP = 0.01;
    /** Metres within which two heights at a corner are the same. */
    const LEVEL = 0.02;
    /** The least roof face, and the least piece without a roof that is closed flat rather than from its neighbour, in m². */
    const LEAST = 0.5;
    /** The narrowest such piece, as twice its area over its outline's length, in metres. */
    const NARROW = 0.25;
    /** The least opening in the outline that is a courtyard and not a gap between the floors, in m². */
    const COURT = 4;
    /** Half the widest gap between two walls that is taken as a joint, in metres. */
    const JOINT = 0.02;
    /** The most triangles seen from above that are joined. */
    const MOST = 60000;
    const WALLS = /^Ifc(Wall|CurtainWall|Window|Door|Plate|Member)/;
    const FLOORS = /^IfcSlab/;
    const FINE = /^Ifc(Window|Door|Plate|Member)/;
    /** Whether a part belongs to the walls. Of the members only the upright ones do (a curtain wall's posts): rafters reach out under the eave. */
    const isWall = (p) => {
      if (!WALLS.test(p.kind) || !/^IfcMember/.test(p.kind)) return WALLS.test(p.kind);
      const of = (k) => { let a = Infinity; let b = -Infinity; for (let i = k; i < p.tris.length; i += 3) { a = Math.min(a, p.tris[i]); b = Math.max(b, p.tris[i]); } return b - a; };
      return of(2) > 3 * Math.hypot(of(0), of(1));
    };

    // ---- plane geometry over Turf's polygons ------------------------------------------------------------------------------
    /** Signed area of an open or closed ring, positive anticlockwise. */
    const signed = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i]; const q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    const areaOf = (poly) => poly.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(signed(r)), 0);
    const areaOfAll = (polys) => polys.reduce((s, p) => s + areaOf(p), 0);
    const lengthOf = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
    const polysOf = (f) => (!f || !f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []);
    const boxOf = (r) => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    /** Whether a point lies in a ring. */
    function inRing(p, r) {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      return inside;
    }
    const inPoly = (p, poly) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h));
    /** The distance from a point to a segment, and how far along it the nearest point is (0 to 1). */
    function toSegment(p, a, b) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = dx * dx + dy * dy;
      const u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
      return [Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy), u];
    }

    /** Turned round the origin by an angle and back to the micrometre, over lists of polygons. */
    const turnedBy = (polys, a) => polys.map((p) => p.map((r) => r.map(([x, y]) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y].map((v) => Math.round(v * 1e6) / 1e6))));
    /** The angles tried in turn: the sweep behind Turf now and then gives up on edges that lie on each other, as real models have them. */
    const ANGLES = [0, 0.3711, 1.1173, 2.0291];
    /** The polygon operations, over lists of polygons (each a list of rings). @param {any} turf */
    function kit(turf) {
      const of = (polys) => (polys.length === 1 ? turf.polygon(polys[0]) : turf.multiPolygon(polys));
      const run = (name, list) => {
        let last = null;
        for (const a of ANGLES) {
          try { const r = polysOf(turf[name](turf.featureCollection(list.map((p) => of(a ? turnedBy(p, a) : p))))); return a ? turnedBy(r, -a) : r; } catch (err) { last = err; }
        }
        throw last;
      };
      const union = (list) => {
        if (list.length < 2) return list.flat();
        try { return run('union', list); } catch (err) {
          if (list.length < 3) throw err;
          const half = list.length >> 1;
          return union([union(list.slice(0, half)), union(list.slice(half))].filter((p) => p.length));
        }
      };
      return {
        union,
        cut: (a, b) => (!a.length ? [] : !b.length ? a : run('difference', [a, b])),
        both: (a, b) => (!a.length || !b.length ? [] : run('intersect', [a, b])),
      };
    }
    /** Triangles joined seen from above, some hundred at a time. */
    async function join(k, tris, turn) {
      let level = [];
      for (let i = 0; i < tris.length; i += 200) { level.push(k.union(tris.slice(i, i + 200).map((t) => [[t]]))); if (turn) await turn(); }
      while (level.length > 1) {
        const next = [];
        for (let i = 0; i < level.length; i += 4) { next.push(k.union(level.slice(i, i + 4).filter((p) => p.length))); if (turn) await turn(); }
        level = next;
      }
      return level[0] || [];
    }

    const zAt = (pl, x, y) => pl[0] * x + pl[1] * y + pl[2];
    /** The part of a polygon's box where plane a lies over plane b, as one polygon; null for the whole, [] for none. */
    function over(a, b, polys) {
      const box = polys.map((p) => boxOf(p[0])).reduce((m, q) => [Math.min(m[0], q[0]), Math.min(m[1], q[1]), Math.max(m[2], q[2]), Math.max(m[3], q[3])]);
      const corners = [[box[0] - 1, box[1] - 1], [box[2] + 1, box[1] - 1], [box[2] + 1, box[3] + 1], [box[0] - 1, box[3] + 1]];
      const d = (p) => zAt(a, p[0], p[1]) - zAt(b, p[0], p[1]);
      const at = polys.flat(2).map(d);
      if (at.every((v) => v >= -LEVEL)) return null;
      if (at.every((v) => v <= LEVEL)) return [];
      const out = [];
      corners.forEach((p, i) => {
        const q = corners[(i + 1) % 4]; const dp = d(p); const dq = d(q);
        if (dp >= 0) out.push(p);
        if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) { const u = dp / (dp - dq); out.push([p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])]); }
      });
      return out.length < 3 ? [] : [[out.concat([out[0]])]];
    }

    // ---- the roof's faces ---------------------------------------------------------------------------------------------------
    /**
     * The upward faces of parts, plane by plane: {plane [a, b, c] with z = ax + by + c, polys}, the higher cut out of the lower.
     * @param {any} k kit @param {Array<{tris: ArrayLike<number>}>} parts
     */
    async function envelope(k, parts, turn) {
      /** @type {Array<{n: number[], plane: number[], tris: number[][][], area: number}>} */ const groups = [];
      let count = 0;
      for (const p of parts) {
        const v = p.tris;
        for (let i = 0; i + 8 < v.length; i += 9) {
          const a = [v[i], v[i + 1], v[i + 2]]; const b = [v[i + 3], v[i + 4], v[i + 5]]; const c = [v[i + 6], v[i + 7], v[i + 8]];
          const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
          const l = Math.hypot(n[0], n[1], n[2]);
          // A face is taken whichever way its corners go (exporters differ), since the higher of two counts; walls and edges are not.
          if (!(l > 1e-8) || Math.abs(n[2]) / l < 0.1 || Math.abs(n[2]) < 2e-5) continue;
          if (++count > MOST) throw new Error(D.t('shell.err.many', { n: MOST }));
          const s = n[2] < 0 ? -1 / l : 1 / l; const u = n.map((x) => x * s);
          const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
          const size = Math.abs(n[2]) / 2;
          let g = groups.find((x) => x.n[0] * u[0] + x.n[1] * u[1] + x.n[2] * u[2] > 0.9997 && Math.abs(zAt(x.plane, m[0], m[1]) - m[2]) < 0.03);
          if (!g) { g = { n: u, plane: [-u[0] / u[2], -u[1] / u[2], (u[0] * m[0] + u[1] * m[1] + u[2] * m[2]) / u[2]], tris: [], area: 0 }; groups.push(g); }
          const ring = n[2] > 0 ? [a, b, c, a] : [a, c, b, a];
          g.tris.push(ring.map((q) => [q[0], q[1]])); g.area += size;
          if (count % 2000 === 0 && turn) await turn();
        }
      }
      const faces = [];
      for (const g of groups) {
        if (g.area < LEAST) continue;
        const polys = (await join(k, g.tris, turn)).filter((p) => areaOf(p) >= LEAST / 5);
        if (areaOfAll(polys) >= LEAST) faces.push({ plane: g.plane, polys });
      }
      for (let i = 0; i < faces.length; i++) {
        for (let j = i + 1; j < faces.length; j++) {
          const a = faces[i]; const b = faces[j];
          if (!a.polys.length || !b.polys.length || !a.polys.some((p) => b.polys.some((q) => meet(boxOf(p[0]), boxOf(q[0]))))) continue;
          const shared = k.both(a.polys, b.polys).filter((p) => areaOf(p) > 1e-4);
          if (!shared.length) continue;
          const half = over(a.plane, b.plane, shared);
          const high = half === null ? shared : k.both(shared, half);
          b.polys = k.cut(b.polys, high);
          a.polys = k.cut(a.polys, half === null ? [] : half.length ? k.cut(shared, half) : shared);
        }
        if (turn) await turn();
      }
      return faces.map((f) => ({ plane: f.plane, polys: f.polys.filter((p) => areaOf(p) > 1e-3) })).filter((f) => f.polys.length);
    }

    // ---- the outline --------------------------------------------------------------------------------------------------------
    /** The ring round points, convex, anticlockwise and closed; null when they lie on a line. */
    function hullOf(pts) {
      const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && signed([h[h.length - 2], h[h.length - 1], p]) <= 1e-7) h.pop(); h.push(p); } h.pop(); return h; };
      const h = half(s).concat(half(s.reverse()));
      return h.length > 2 && signed(h) > 1e-5 ? h.concat([h[0]]) : null;
    }
    /** The parts of a kind seen from above, joined. A window, door, plate or post is its hull: their fine parts say no more here. */
    async function seen(k, parts, turn) {
      const tris = [];
      for (const p of parts) {
        const v = p.tris;
        if (FINE.test(p.kind)) {
          const pts = []; for (let i = 0; i + 2 < v.length; i += 3) pts.push([v[i], v[i + 1]]);
          const hull = hullOf(pts); if (hull) tris.push(hull);
          continue;
        }
        for (let i = 0; i + 8 < v.length; i += 9) {
          // An upright face is a line from above, and a sliver when it is turned: the faces over and under it say it all.
          const n = [(v[i + 4] - v[i + 1]) * (v[i + 8] - v[i + 2]) - (v[i + 5] - v[i + 2]) * (v[i + 7] - v[i + 1]), (v[i + 5] - v[i + 2]) * (v[i + 6] - v[i]) - (v[i + 3] - v[i]) * (v[i + 8] - v[i + 2]), (v[i + 3] - v[i]) * (v[i + 7] - v[i + 1]) - (v[i + 4] - v[i + 1]) * (v[i + 6] - v[i])];
          if (Math.abs(n[2]) < 0.05 * Math.hypot(n[0], n[1], n[2])) continue;
          const t = [[v[i], v[i + 1]], [v[i + 3], v[i + 4]], [v[i + 6], v[i + 7]]]; const a = signed(t);
          if (Math.abs(a) < 1e-5) continue;
          if (a < 0) t.reverse();
          tris.push(t.concat([t[0]]));
        }
      }
      if (tris.length > MOST) throw new Error(D.t('shell.err.many', { n: MOST }));
      return join(k, tris, turn);
    }
    /**
     * The building's outline: what its walls enclose. @param {any} k @param {any[]} parts @param {any[][][]} roof the roof's polygons
     */
    async function outline(k, parts, roof, turn) {
      const body = parts.filter((p) => !p.roof);
      const walls = await seen(k, body.filter(isWall), turn);
      const floors = await seen(k, body.filter((p) => FLOORS.test(p.kind)), turn);
      const covers = k.union([floors, roof].filter((x) => x.length));
      const filled = (polys) => {
        // Walls that miss each other by a little enclose all the same: the gaps are closed by moving the walls JOINT to each side.
        const moved = (list, d) => k.union([list].concat([[d, d], [-d, d], [d, -d], [-d, -d]].map(([x, y]) => list.map((p) => p.map((r) => r.map((c) => [c[0] + x, c[1] + y]))))));
        const inside = polys.length ? moved(polys, JOINT).map((p) => p.slice(1).map((r) => [r])).flat() : [];
        const whole = k.union([polys].concat(inside.length ? [moved(inside, JOINT * 1.2)] : [])).map((p) => [p[0]]);
        // What is enclosed with neither a floor nor a roof over it; in a model of walls alone nothing tells a courtyard.
        const open = covers.length ? k.cut(k.cut(whole, covers), polys).filter((p) => areaOf(p) >= COURT && (2 * areaOf(p)) / p.reduce((s, r) => s + lengthOf(r), 0) >= NARROW) : [];
        return k.cut(whole, open);
      };
      const byWalls = filled(walls); const byFloors = filled(k.union([walls, floors].filter((x) => x.length)));
      const best = areaOfAll(byWalls) >= areaOfAll(byFloors) * 0.7 ? byWalls : byFloors;
      const out = areaOfAll(best) >= 1 ? best : filled(await seen(k, body.length ? body : parts, turn));
      return out.filter((p) => areaOf(p) >= 1);
    }

    // ---- shared corners -----------------------------------------------------------------------------------------------------
    /** A ring without its closing corner, repeated corners and corners on the line between their neighbours. */
    function clean(ring) {
      const r = ring.slice(); const last = r[r.length - 1];
      if (r.length > 1 && r[0][0] === last[0] && r[0][1] === last[1]) r.pop();
      for (let i = 0; i < r.length && r.length > 2;) {
        const p = r[(i + r.length - 1) % r.length]; const q = r[(i + 1) % r.length];
        if (toSegment(r[i], p, q)[0] < SNAP / 2) { r.splice(i, 1); i = Math.max(0, i - 1); } else i++;
      }
      return r.length > 2 ? r : null;
    }
    /** The corners of all the pieces as numbers, each one that lies on another's edge set into it. @param {Array<{rings: any[]}>} cells */
    function weld(cells) {
      const points = []; const grid = new Map();
      const key = (x, y) => Math.floor(x / 1) + ',' + Math.floor(y / 1);
      const near = (x, y, r) => { const out = []; for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) for (let j = Math.floor(y - r); j <= Math.floor(y + r); j++) for (const n of grid.get(i + ',' + j) || []) out.push(n); return out; };
      const number = (p) => {
        const hit = near(p[0], p[1], SNAP).find((n) => Math.hypot(points[n][0] - p[0], points[n][1] - p[1]) < SNAP);
        if (hit !== undefined) return hit;
        points.push([p[0], p[1]]); const g = key(p[0], p[1]);
        if (!grid.has(g)) grid.set(g, []);
        grid.get(g).push(points.length - 1);
        return points.length - 1;
      };
      /** A ring of numbers without repeats and there-and-back spikes; null when nothing is left. */
      const tidy = (r) => {
        for (let i = 0; i < r.length && r.length > 2;) {
          const next = r[(i + 1) % r.length];
          if (r[i] === next) { r.splice(i, 1); i = 0; } else if (r[(i + r.length - 1) % r.length] === next) { r.splice(i, 1); i = 0; } else i++;
        }
        return r.length > 2 ? r : null;
      };
      const setIn = (ring) => {
        const out = [];
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length]; const p = points[a]; const q = points[b];
          out.push(a);
          const on = new Map(); const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          for (let s = 0; s <= Math.ceil(l); s++) { const u = l ? Math.min(1, s / Math.ceil(l)) : 0; for (const n of near(p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1]), 0.6)) if (n !== a && n !== b && !on.has(n)) { const [d, v] = toSegment(points[n], p, q); if (d < SNAP && v > 0 && v < 1) on.set(n, v); } }
          for (const [n] of Array.from(on).sort((x, y) => x[1] - y[1])) out.push(n);
        });
        return tidy(out);
      };
      for (const c of cells) c.rings = c.rings.map(clean).filter(Boolean).map((r) => r.map(number)).map(tidy).filter(Boolean);
      const again = () => { for (const c of cells) c.rings = c.rings.map(setIn).filter(Boolean); };
      again();
      const oriented = () => { for (const c of cells) c.rings = c.rings.map((r, i) => ((signed(r.map((n) => points[n])) > 0) === (i === 0) ? r : r.slice().reverse())); };
      oriented();
      return { points, number, again, oriented };
    }

    /**
     * The shell of one building.
     * @param {any} turf Turf @param {Array<{tris: ArrayLike<number>, roof?: boolean, kind?: string}>} parts its elements' triangles, as
     *   data/plan-meter partsOf gives them @param {{turn?: (() => Promise<any>)|null}} [o]
     * @returns {Promise<{bodies: Array<{surfaces: Array<{type: 'ground'|'wall'|'roof'|'overhang', rings: number[][][]}>, low: number, high: number, area: number, volume: number}>, flat: number, roofless: boolean}>}
     *   the bodies of the building that stand apart, each surface's rings open with their first corner once, outward by the right
     *   hand; `flat` the square metres closed flat for want of a roof, `roofless` when no roof was found at all
     */
    async function shellOf(turf, parts, o = {}) {
      const turn = o.turn || null; const k = kit(turf);
      const solid = parts.filter((p) => p.tris.length >= 9);
      if (!solid.length) throw new Error(D.t('shell.err.empty'));
      // Near the origin, so that a building placed with its coordinates in the file keeps its millimetres.
      const x0 = Math.floor(solid[0].tris[0]); const y0 = Math.floor(solid[0].tris[1]);
      const own = solid.map((p) => { const v = Float64Array.from(/** @type {any} */ (p.tris)); for (let i = 0; i < v.length; i += 3) { v[i] = Math.round((v[i] - x0) * 1000) / 1000; v[i + 1] = Math.round((v[i + 1] - y0) * 1000) / 1000; } return { tris: v, roof: !!p.roof, kind: String(p.kind || '') }; });
      const faces = await envelope(k, own.filter((p) => p.roof), turn);
      const base = await outline(k, own, faces.map((f) => f.polys).flat(), turn);
      if (!base.length) throw new Error(D.t('shell.err.empty'));
      const standing = own.filter((p) => isWall(p) || FLOORS.test(p.kind));
      let low = Infinity;
      for (const p of standing.length ? standing : own) for (let i = 2; i < p.tris.length; i += 3) if (p.tris[i] < low) low = p.tris[i];

      /** @type {Array<{plane: number[], rings: any[], eave: boolean}>} */ const cells = [];
      let left = base;
      for (const f of faces) {
        for (const p of k.both(f.polys, base)) if (areaOf(p) > 1e-3) cells.push({ plane: f.plane, rings: p, eave: false });
        for (const p of k.cut(f.polys, base)) if (areaOf(p) > 0.01) cells.push({ plane: f.plane, rings: p, eave: true });
        left = k.cut(left, f.polys);
      }
      let flat = 0;
      const covered = cells.filter((c) => !c.eave);
      for (const p of left) {
        const a = areaOf(p); if (a < 1e-6) continue;
        const narrow = a < LEAST || (2 * a) / p.reduce((s, r) => s + lengthOf(r), 0) < NARROW;
        let plane = null;
        if (narrow && covered.length) {
          // The plane of the piece it shares the most of its outline with.
          let most = -1;
          for (const c of covered) {
            let l = 0;
            for (const r of p) for (let i = 0; i + 1 < r.length; i++) { const m = [(r[i][0] + r[i + 1][0]) / 2, (r[i][1] + r[i + 1][1]) / 2]; if (c.rings.some((q) => q.some((s, j) => j + 1 < q.length && toSegment(m, s, q[j + 1])[0] < SNAP))) l += Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]); }
            if (l > most) { most = l; plane = c.plane; }
          }
        } else {
          let top = -Infinity;
          for (const q of own) for (let i = 0; i + 8 < q.tris.length; i += 9) {
            const m = [(q.tris[i] + q.tris[i + 3] + q.tris[i + 6]) / 3, (q.tris[i + 1] + q.tris[i + 4] + q.tris[i + 7]) / 3];
            const z = Math.max(q.tris[i + 2], q.tris[i + 5], q.tris[i + 8]);
            if (z > top && inPoly(m, p)) top = z;
          }
          if (top > low) { plane = [0, 0, top]; flat += a; }
        }
        if (plane) cells.push({ plane, rings: p, eave: false });
      }
      if (turn) await turn();

      const w = weld(cells);
      let live = cells.filter((c) => c.rings.length && signed(c.rings[0].map((n) => w.points[n])) > 1e-4);
      const edges = () => { const m = new Map(); live.forEach((c, i) => { if (!c.eave) for (const r of c.rings) r.forEach((a, j) => m.set(a + ',' + r[(j + 1) % r.length], i)); }); return m; };
      const z = (c, n) => zAt(c.plane, w.points[n][0], w.points[n][1]);
      // Two roofs that cross along a shared edge meet in a corner there.
      let cut = 0; const first = edges();
      for (const [e, i] of first) {
        const [a, b] = e.split(',').map(Number); const j = first.get(b + ',' + a);
        if (j === undefined || j <= i) continue;
        const da = z(live[i], a) - z(live[j], a); const db = z(live[i], b) - z(live[j], b);
        if ((da > LEVEL && db < -LEVEL) || (da < -LEVEL && db > LEVEL)) { const u = da / (da - db); const p = w.points[a]; const q = w.points[b]; w.number([p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])]); cut++; }
      }
      if (cut) { w.again(); live = live.filter((c) => c.rings.length); }
      // The heights at each corner, those that are nearly the same as one.
      const levels = w.points.map(() => /** @type {number[]} */ ([]));
      const at = (n, v) => { let best = low; let d = Math.abs(v - low); for (const x of levels[n]) if (Math.abs(x - v) < d) { d = Math.abs(x - v); best = x; } return best; };
      const raw = w.points.map(() => /** @type {number[]} */ ([]));
      for (const c of live) for (const r of c.rings) for (const n of r) raw[n].push(Math.max(low + LEVEL * 2, z(c, n)));
      raw.forEach((list, n) => {
        list.sort((a, b) => a - b); let run = [];
        const close = () => { if (run.length) levels[n].push(Math.round((run.reduce((s, v) => s + v, 0) / run.length) * 1000) / 1000); run = []; };
        for (const v of list) { if (run.length && v - run[run.length - 1] > LEVEL) close(); run.push(v); }
        close();
      });
      const height = (c, n) => at(n, Math.max(low + LEVEL * 2, z(c, n)));
      const point = (n, h) => [w.points[n][0] + x0, w.points[n][1] + y0, h];

      const own2 = edges();
      // The bodies: pieces joined over their edges.
      const body = live.map((_c, i) => i); const root = (i) => { while (body[i] !== i) i = body[i]; return i; };
      for (const [e, i] of own2) { const [a, b] = e.split(','); const j = own2.get(b + ',' + a); if (j !== undefined) body[root(i)] = root(j); }
      /** @type {Map<number, any>} */ const bodies = new Map();
      const bodyOf = (i) => { const r = root(i); if (!bodies.has(r)) bodies.set(r, { surfaces: [], rim: [], cells: new Set(), high: -Infinity }); return bodies.get(r); };
      live.forEach((c, i) => {
        if (c.eave) return;
        const to = bodyOf(i); to.cells.add(i);
        const rings = c.rings.map((r) => r.map((n) => { const h = height(c, n); if (h > to.high) to.high = h; return point(n, h); }));
        to.surfaces.push({ type: 'roof', rings });
        for (const r of c.rings) r.forEach((a, k2) => {
          const b = r[(k2 + 1) % r.length]; const j = own2.get(b + ',' + a);
          const under = j === undefined ? null : live[j];
          const ta = height(c, a); const tb = height(c, b);
          const la = under ? height(under, a) : low; const lb = under ? height(under, b) : low;
          if (!under) to.rim.push([a, b]);
          if (ta < la || tb < lb || (ta === la && tb === lb)) return;
          const between = (n, from, to2) => levels[n].filter((v) => v > from && v < to2);
          const ring = [point(a, la)];
          if (tb > lb || lb !== la || a !== b) ring.push(point(b, lb));
          for (const v of between(b, lb, tb)) ring.push(point(b, v));
          if (tb > lb) ring.push(point(b, tb));
          if (ta > la) ring.push(point(a, ta));
          for (const v of between(a, la, ta).reverse()) ring.push(point(a, v));
          if (ring.length > 2) to.surfaces.push({ type: 'wall', rings: [ring] });
        });
      });
      live.forEach((c, i) => {
        if (!c.eave) return;
        // The eave belongs to the body it shares a corner with.
        const mine = new Set(c.rings.flat()); let to = null;
        for (const b of bodies.values()) if (!to || Array.from(b.cells).some((j) => live[/** @type {number} */ (j)].rings.some((r) => r.some((n) => mine.has(n))))) { to = b; if (Array.from(b.cells).some((j) => live[/** @type {number} */ (j)].rings.some((r) => r.some((n) => mine.has(n))))) break; }
        if (to && i >= 0) to.surfaces.push({ type: 'overhang', rings: c.rings.map((r) => r.map((n) => point(n, height(c, n)))) });
      });
      const out = [];
      for (const b of bodies.values()) {
        const ground = ringsOf(b.rim, w.points).map((poly) => poly.map((r) => r.slice().reverse().map((n) => point(n, low))));
        const surfaces = ground.map((rings) => ({ type: /** @type {'ground'} */ ('ground'), rings })).concat(b.surfaces);
        const area = ground.reduce((s, p) => s + areaOf(p), 0);
        if (area >= 1) out.push({ surfaces, low, high: b.high, area, volume: volumeOf(surfaces) });
      }
      if (!out.length) throw new Error(D.t('shell.err.empty'));
      return { bodies: out.sort((a, b) => b.area - a.area), flat: Math.round(flat * 100) / 100, roofless: !faces.length };
    }
    /** The edges round a body as polygons: at a corner met twice the sharpest left is taken, so that no ring touches itself. */
    function ringsOf(rim, points) {
      const from = new Map();
      for (const [a, b] of rim) { if (!from.has(a)) from.set(a, []); from.get(a).push(b); }
      const rings = [];
      for (const [start, list] of from) {
        while (list.length) {
          const ring = [start]; let prev = start; let now = list.shift();
          for (let guard = 0; now !== start && guard <= rim.length; guard++) {
            ring.push(now);
            const next = from.get(now) || []; if (!next.length) break;
            const back = Math.atan2(points[prev][1] - points[now][1], points[prev][0] - points[now][0]);
            // The interior is on the left: the first way met clockwise from where we came keeps to the same interior.
            const turnTo = (n) => { const a = back - Math.atan2(points[n][1] - points[now][1], points[n][0] - points[now][0]); return ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI; };
            let best = 0; next.forEach((n, i) => { if (turnTo(n) < turnTo(next[best])) best = i; });
            prev = now; now = next.splice(best, 1)[0];
          }
          if (ring.length > 2) rings.push(ring);
        }
      }
      const flatOf = (r) => r.map((n) => points[n]);
      const outer = rings.filter((r) => signed(flatOf(r)) > 0).map((r) => [r]);
      for (const h of rings.filter((r) => signed(flatOf(r)) < 0)) {
        const p = points[h[0]]; const q = points[h[1]]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        // A point just inside the body beside the hole's first edge, so that a hole that touches the outline finds its own.
        const m = [(p[0] + q[0]) / 2 - ((q[1] - p[1]) / l) * 1e-4, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / l) * 1e-4];
        const home = outer.find((o2) => inRing(m, flatOf(o2[0])));
        if (home) home.push(h);
      }
      return outer;
    }
    /** The volume that surfaces close, by the divergence theorem; the eaves are no part of it. */
    function volumeOf(surfaces) {
      let v = 0;
      for (const s of surfaces) if (s.type !== 'overhang') for (const r of s.rings) for (let i = 1; i + 1 < r.length; i++) {
        const [a, b, c] = [r[0], r[i], r[i + 1]].map((p) => [p[0] - surfaces[0].rings[0][0][0], p[1] - surfaces[0].rings[0][0][1], p[2]]);
        v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      }
      return v;
    }
    /**
     * The edges of a body's closed surface that do not have exactly one neighbour the other way: none when it is closed.
     * @param {Array<{type: string, rings: number[][][]}>} surfaces @returns {string[]}
     */
    function openEdges(surfaces) {
      const count = new Map(); const name = (p) => p.map((v) => v.toFixed(3)).join(' ');
      for (const s of surfaces) if (s.type !== 'overhang') for (const r of s.rings) r.forEach((p, i) => {
        const a = name(p); const b = name(r[(i + 1) % r.length]); const up = a < b;
        count.set(up ? a + '|' + b : b + '|' + a, (count.get(up ? a + '|' + b : b + '|' + a) || 0) + (up ? 1 : -1));
      });
      return Array.from(count).filter(([, n]) => n !== 0).map(([e]) => e);
    }

    return { SNAP, LEAST, MOST, kit, shellOf, openEdges, volumeOf };
  });
})();
