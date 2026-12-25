// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Slivers in a detailed plan (P-418): the narrow strips left when borders are drawn twice and not on each other, which the sampled
 * check of gaps and overlaps (data/kind-checks) passes over because they are narrower than its grid. Found from the corners: a
 * corner of one use that lies near another use's border, or the plan's, but not on it, with the strip between them in no use (a gap)
 * or in two (an overlap). A use that is itself narrower than the reach all along is said on its own. Pure computation in metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-slivers', ['data/plan-geometry'], (pg) => {
    /** Metres within which a corner lies on a border, and beyond which the strip is no sliver. */
    const ON = 0.05; const REACH = 1; const ALONG = 0.01;
    /** The widest an area is taken to be narrow: its area over half its outline. */
    const NARROW = 1;

    const inArea = (a, x, y) => x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3] && a.polys.some((rings) => pg.inRing(x, y, rings[0]) && !rings.slice(1).some((h) => pg.inRing(x, y, h)));
    /** The point of an area's borders nearest a point within the reach, with its distance, or null. */
    function nearestOn(a, x, y) {
      let best = null; let d = REACH;
      for (const rings of a.polys) for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) {
        const [ax, ay] = ring[i]; const [bx, by] = ring[i + 1];
        const dx = bx - ax; const dy = by - ay; const l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
        const q = [ax + t * dx, ay + t * dy]; const e = Math.hypot(x - q[0], y - q[1]);
        if (e < d) { d = e; best = q; }
      }
      return best ? { at: best, distance: d } : null;
    }
    /** An area's mean width: its area over half its outline. */
    function widthOf(a) {
      let area = 0; let around = 0;
      for (const rings of a.polys) rings.forEach((ring, k) => {
        let s = 0;
        for (let i = 0; i + 1 < ring.length; i++) { s += (ring[i][0] - ring[0][0]) * (ring[i + 1][1] - ring[0][1]) - (ring[i + 1][0] - ring[0][0]) * (ring[i][1] - ring[0][1]); around += Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]); }
        area += (k ? -1 : 1) * Math.abs(s) / 2;
      });
      return around ? area / (around / 2) : 0;
    }
    /**
     * The slivers among a plan's uses and its boundary.
     * @param {Array<{row: any, polys: number[][][][], box: number[]}>} uses areas in metres (data/kind-checks polygonsOf), one per geometry
     * @param {Array<{row: any, polys: number[][][][], box: number[]}>} boundary the plan's own area
     * @returns {{pairs: Array<{kind: 'gap'|'overlap', a: any, b: any, width: number}>, narrow: Array<{a: any, width: number}>}} the widest
     *   distance per pair, the widest first
     */
    function find(uses, boundary) {
      const found = new Map();
      const all = uses.concat(boundary);
      for (const a of all) for (const b of all) {
        if (a === b || (boundary.includes(a) && boundary.includes(b))) continue;
        if (a.box[0] > b.box[2] + REACH || b.box[0] > a.box[2] + REACH || a.box[1] > b.box[3] + REACH || b.box[1] > a.box[3] + REACH) continue;
        for (const rings of a.polys) for (const ring of rings) for (const [x, y] of ring) {
          if (x < b.box[0] - REACH || x > b.box[2] + REACH || y < b.box[1] - REACH || y > b.box[3] + REACH) continue;
          const n = nearestOn(b, x, y);
          if (!n || n.distance <= ON) continue;
          // What lies between the corner and the border: no use inside the plan is a gap, the two themselves an overlap; one use is as it should be.
          const mx = (x + n.at[0]) / 2; const my = (y + n.at[1]) / 2;
          const over = uses.filter((u) => inArea(u, mx, my));
          // A point that runs along a use's own side lies in no strip: the pair across the strip says it.
          if (!over.length && uses.some((u) => { const s = nearestOn(u, mx, my); return !!s && s.distance <= ALONG; })) continue;
          const kind = !over.length ? (!boundary.length || boundary.some((p) => inArea(p, mx, my)) ? 'gap' : '')
            : over.includes(a) && over.includes(b) && pg.heightsMeet(a.row, b.row) ? 'overlap' : '';
          if (!kind) continue;
          const [p, q] = all.indexOf(a) < all.indexOf(b) ? [a, b] : [b, a];
          const key = kind + all.indexOf(p) + '|' + all.indexOf(q);
          const had = found.get(key);
          if (!had || had.width < n.distance) found.set(key, { kind, a: p.row, b: q.row, width: n.distance });
        }
      }
      return { pairs: Array.from(found.values()).sort((x, y) => y.width - x.width), narrow: uses.map((a) => ({ a: a.row, width: widthOf(a) })).filter((x) => x.width > 0 && x.width < NARROW) };
    }
    return { ON, REACH, NARROW, find };
  });
})();
