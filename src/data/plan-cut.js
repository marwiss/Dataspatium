// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A federation's linked models in a storey's plan (P-11): where a horizontal plane cuts some elements' triangles, element by
 * element, as areas (a wall's band, a column) and, where a mesh is not closed, as lines, in the storey's own plane in metres. The
 * triangles are those the 3D view draws (viz/model-draw federate), so a linked model lies in plan exactly where it does in 3D, and
 * the height decides what shows, never the linked file's storeys. The corners between the triangles of one flat face are left out,
 * so that a wall's side is one line with one middle to snap to. Pure: no DOM; the work is done in turns of a few milliseconds, so
 * that the page never stands still.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-cut', [], () => {
    /** The height of the cut above the storey's floor, in metres: the drawings' and the phone's plans' (data/photo-plans CUT). */
    const CUT = 1.2;
    /** How long (ms) the cut works before the page gets a turn. */
    const TURN = 10;
    /** At most this many pieces of line in one cut; a larger one is cut short and says so. */
    const MOST = 300000;
    /** How exact the corners are kept (metres), and how far off a straight line a corner is still on it. */
    const EXACT = 1e-4;
    /** An element of more rings than this has no holes looked for: every ring is an area of its own. */
    const MOST_NESTED = 400;

    /** Work in turns: `late()` when the turn is over, `rest()` gives the page the next one. */
    function turns() {
      let from = performance.now();
      return { late: () => performance.now() - from > TURN, rest: async () => { await new Promise((resolve) => setTimeout(resolve, 0)); from = performance.now(); } };
    }

    /**
     * The affine map from the meshes' coordinates to a storey's plane as three rows of four numbers: x, y and the height over the
     * plane. Read from four points, so that no matrix is inverted per corner.
     * @param {(p: number[]) => number[]} toIfc the 3D view's point in the model's own coordinates (viz/model-draw toIfc)
     * @param {{origin: number[], angle: number}} frame the storey's plane (viz/ol-storey frameOf) @returns {number[][]}
     */
    function planeOf(toIfc, frame) {
      const c = Math.cos(frame.angle); const s = Math.sin(frame.angle);
      const at = (p) => { const w = toIfc(p); const dx = w[0] - frame.origin[0]; const dy = w[1] - frame.origin[1]; return [c * dx + s * dy, -s * dx + c * dy, w[2] - frame.origin[2]]; };
      const o = at([0, 0, 0]); const x = at([1, 0, 0]); const y = at([0, 1, 0]); const z = at([0, 0, 1]);
      return [0, 1, 2].map((k) => [x[k] - o[k], y[k] - o[k], z[k] - o[k], o[k]]);
    }

    /** The least and the largest height of a box over the plane. @param {number[]} row @param {number[]} min @param {number[]} max */
    function heights(row, min, max) {
      let lo = row[3]; let hi = row[3];
      for (let k = 0; k < 3; k++) { const a = row[k] * min[k]; const b = row[k] * max[k]; lo += Math.min(a, b); hi += Math.max(a, b); }
      return [lo, hi];
    }

    /**
     * The elements cut at a height over the storey's floor. A corner exactly at the height counts as above it, so that each closed
     * body gives closed rings.
     * @param {{batches: any[], byElement: Map<number, number[]>, stats: Map<number, {min: number[], max: number[]}>}} meshes viz/model-draw's
     * @param {Iterable<number>} ids @param {number[][]} plane planeOf's rows @param {number} height
     * @param {() => boolean} [stop] true when nobody wants the cut any more
     * @returns {Promise<{items: Array<{id: number, areas: number[][][][], lines: number[][][]}>, truncated: boolean}|null>} null when stopped
     */
    async function cut(meshes, ids, plane, height, stop) {
      const [X, Y, Z] = plane;
      const work = turns();
      const items = []; let total = 0; let truncated = false; let seen = 0; let looked = 0;
      for (const id of ids) {
        if ((++seen & 255) === 0 && work.late()) { await work.rest(); if (stop && stop()) return null; }
        const box = meshes.stats.get(id); const list = meshes.byElement.get(id);
        if (!box || !list) continue;
        const [lo, hi] = heights(Z, box.min, box.max);
        if (lo > height || hi < height) continue;
        if (total >= MOST) { truncated = true; break; }
        /** @type {number[]} */ const segments = [];
        for (let i = 0; i + 2 < list.length; i += 3) {
          const batch = meshes.batches[list[i]];
          if (batch.points) continue;
          const pos = batch.positions; const index = batch.index; const end = list[i + 1] + list[i + 2];
          const over = (v) => Z[0] * pos[v] + Z[1] * pos[v + 1] + Z[2] * pos[v + 2] + Z[3] - height;
          for (let k = list[i + 1]; k + 2 < end; k += 3) {
            // Counted over all the elements: thousands of small ones take as long as a large one.
            if ((++looked & 1023) === 0 && work.late()) { await work.rest(); if (stop && stop()) return null; }
            const a = index[k] * 3; const b = index[k + 1] * 3; const c = index[k + 2] * 3;
            const ha = over(a); const hb = over(b); const hc = over(c);
            const above = (ha >= 0 ? 1 : 0) + (hb >= 0 ? 1 : 0) + (hc >= 0 ? 1 : 0);
            if (above === 0 || above === 3) continue;
            // The corner alone on its side, and the two edges from it. Each point is reckoned from the corner below to the one
            // above, so that the two triangles of an edge give the same point.
            const one = above === 1;
            const [p, hp, q, hq, r, hr] = (ha >= 0) === one ? [a, ha, b, hb, c, hc] : (hb >= 0) === one ? [b, hb, a, ha, c, hc] : [c, hc, a, ha, b, hb];
            for (const [v, hv] of [[q, hq], [r, hr]]) {
              const [u, hu, w, hw] = one ? [v, hv, p, hp] : [p, hp, v, hv];
              const f = hu / (hu - hw);
              const x = pos[u] + f * (pos[w] - pos[u]); const y = pos[u + 1] + f * (pos[w + 1] - pos[u + 1]); const z = pos[u + 2] + f * (pos[w + 2] - pos[u + 2]);
              segments.push(X[0] * x + X[1] * y + X[2] * z + X[3], Y[0] * x + Y[1] * y + Y[2] * z + Y[3]);
            }
          }
        }
        if (!segments.length) continue;
        total += segments.length / 4;
        const made = await shapesOf(segments, work);
        if (work.late()) { await work.rest(); if (stop && stop()) return null; }
        if (made.areas.length || made.lines.length) items.push({ id, areas: made.areas, lines: made.lines });
      }
      return { items, truncated };
    }

    /**
     * The areas and the lines that an element's pieces of line make: joined end to end into rings and, where they do not close, into
     * open lines; the corners on a straight line taken away; a ring that lies in another its hole.
     * @param {number[]} segments x1, y1, x2, y2, … @param {{late: () => boolean, rest: () => Promise<void>}} [work]
     * @returns {Promise<{areas: number[][][][], lines: number[][][]}>} areas as polygons: their rings closed, the outer first
     */
    async function shapesOf(segments, work = turns()) {
      const x0 = segments[0]; const y0 = segments[1];
      let far = 0;
      for (let i = 0; i < segments.length; i += 2) far = Math.max(far, Math.abs(segments[i] - x0), Math.abs(segments[i + 1] - y0));
      // Each place has a whole number of its own; in an element kilometres wide (a terrain) the places are coarser, so that it fits.
      const k = Math.min(1 / EXACT, 67000000 / Math.max(far, 1));
      /** @type {Map<number, number>} */ const places = new Map(); /** @type {number[][]} */ const points = []; /** @type {number[][]} */ const at = [];
      const place = (x, y) => {
        const key = Math.round((x - x0) * k) * 134217728 + Math.round((y - y0) * k);
        let n = places.get(key);
        if (n === undefined) { n = points.length; places.set(key, n); points.push([x, y]); at.push([]); }
        return n;
      };
      const from = []; const to = [];
      for (let i = 0; i + 3 < segments.length; i += 4) {
        if ((i & 8191) === 0 && work.late()) await work.rest();
        const a = place(segments[i], segments[i + 1]); const b = place(segments[i + 2], segments[i + 3]);
        if (a === b) continue;
        at[a].push(from.length); at[b].push(from.length); from.push(a); to.push(b);
      }
      const used = new Uint8Array(from.length);
      /** The next piece from a place, by preference not back to where the last one came from (a face drawn on both its sides). */
      const next = (here, was) => {
        let back = -1;
        for (const e of at[here]) { if (used[e]) continue; if ((from[e] === here ? to[e] : from[e]) !== was) return e; back = e; }
        return back;
      };
      const rings = []; const lines = [];
      for (let e = 0; e < from.length; e++) {
        if ((e & 1023) === 0 && work.late()) await work.rest();
        if (used[e]) continue;
        used[e] = 1;
        const path = [from[e], to[e]];
        const walk = () => {
          for (;;) {
            const here = path[path.length - 1];
            if (here === path[0]) return true;
            const n = next(here, path[path.length - 2]);
            if (n < 0) return false;
            used[n] = 1;
            path.push(from[n] === here ? to[n] : from[n]);
          }
        };
        if (walk()) { const ring = straight(path.slice(0, -1).map((i) => points[i]), true); if (ring.length >= 3) rings.push(ring); continue; }
        path.reverse();
        walk();
        const line = straight(path.map((i) => points[i]), false);
        if (line.length >= 2) lines.push(line);
      }
      return { areas: nested(rings), lines };
    }

    /** A line's or a ring's points without those on the straight line between their neighbours. @param {number[][]} pts @param {boolean} closed */
    function straight(pts, closed) {
      const on = (a, b, c) => {
        const dx = c[0] - a[0]; const dy = c[1] - a[1]; const l = Math.hypot(dx, dy);
        return l > 0 && Math.abs(dx * (b[1] - a[1]) - dy * (b[0] - a[0])) / l <= EXACT && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) >= 0;
      };
      const n = pts.length;
      let list = pts;
      if (closed) {
        // Start at a corner, so that the first point is one that stays.
        const start = pts.findIndex((p, i) => !on(pts[(i + n - 1) % n], p, pts[(i + 1) % n]));
        if (start < 0) return [];
        list = pts.slice(start).concat(pts.slice(0, start), [pts[start]]);
      }
      const out = [list[0]];
      for (let i = 1; i < list.length - 1; i++) if (!on(out[out.length - 1], list[i], list[i + 1])) out.push(list[i]);
      if (!closed) out.push(list[list.length - 1]);
      return out;
    }

    /** The rings as polygons: one inside an odd number of others is a hole in the smallest that holds it. A ring twice counts once. @param {number[][][]} rings */
    function nested(rings) {
      const seen = new Set();
      const all = rings.map((ring) => {
        let area = 0; const box = [Infinity, Infinity, -Infinity, -Infinity];
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % ring.length];
          area += (p[0] - ring[0][0]) * (q[1] - ring[0][1]) - (q[0] - ring[0][0]) * (p[1] - ring[0][1]);
          box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]);
        });
        return { ring, area: area / 2, box, depth: 0, holes: /** @type {number[][][]} */ ([]), parent: /** @type {any} */ (null) };
      }).filter((r) => {
        const key = r.box.concat([Math.abs(r.area)]).map((v) => Math.round(v * 1000)).join(',');
        if (Math.abs(r.area) < 1e-6 || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
      const close = (ring) => ring.concat([ring[0]]);
      if (all.length <= MOST_NESTED) {
        for (let i = 1; i < all.length; i++) {
          const r = all[i]; const p = within(r);
          for (let j = i - 1; j >= 0; j--) {
            const o = all[j];
            if (p[0] < o.box[0] || p[0] > o.box[2] || p[1] < o.box[1] || p[1] > o.box[3] || !holds(o.ring, p)) continue;
            r.depth++;
            if (!r.parent) r.parent = o;
          }
        }
      }
      for (const r of all) if (r.depth % 2 === 1) r.parent.holes.push(close(r.ring));
      return all.filter((r) => r.depth % 2 === 0).map((r) => [close(r.ring)].concat(r.holes));
    }
    /** A point just inside a ring, at the middle of its first side. @param {{ring: number[][], area: number}} r */
    function within(r) {
      const [a, b] = r.ring; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const s = (r.area > 0 ? 1 : -1) * EXACT * 5 / l;
      return [(a[0] + b[0]) / 2 - (b[1] - a[1]) * s, (a[1] + b[1]) / 2 + (b[0] - a[0]) * s];
    }
    /** Whether a ring holds a point. @param {number[][]} ring @param {number[]} p */
    function holds(ring, p) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      return inside;
    }

    return { CUT, planeOf, heights, cut, shapesOf };
  });
})();
