// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lines and outlines in a storey's plane that the tools make from others (P-973): the round corner between two walls, an outline moved
 * out or in along all its sides, and a row spread between two points. Points are [x, y] in metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-lines', [], () => {
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 || 0;
    const less = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] - b[0], a[1] - b[1]];
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[1] - a[1] * b[0];
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1];
    const along = (/** @type {number[]} */ p, /** @type {number[]} */ u, /** @type {number} */ k) => [tidy(p[0] + u[0] * k), tidy(p[1] + u[1] * k)];
    const way = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const d = less(b, a); const l = Math.hypot(d[0], d[1]) || 1; return [d[0] / l, d[1] / l]; };
    /** The shortest a wall may become, and the least angle between two walls, or from one line, that a corner is rounded at (its sine). */
    const LEAST = 0.1; const TURN = 0.02;
    /** The most elements in a row (the core's max_array). */
    const MOST = 200;

    /**
     * The arc that takes the place of the corner where two straight walls meet, or would meet, with the ends each of them gets.
     * @param {number[][]} a the first wall's two ends @param {number[][]} b @param {number} radius to the walls' lines
     * @returns {{a: {end: 'start'|'end', at: number[]}, b: {end: 'start'|'end', at: number[]}, through: number[], corner: number[]}|{error: 'line'|'short'}} corner: where their lines meet
     */
    function roundOf(a, b, radius) {
      const [p, q] = [way(a[0], a[1]), way(b[0], b[1])]; const turn = cross(p, q);
      if (Math.abs(turn) < TURN) return { error: 'line' };
      const x = along(a[0], p, cross(less(b[0], a[0]), q) / turn);
      /** The end nearest the corner, the direction away from it and how far the other end lies. */
      const of = (/** @type {number[][]} */ w) => {
        const far = w.map((v) => Math.hypot(...less(v, x))); const k = far[0] <= far[1] ? 0 : 1;
        return { end: /** @type {'start'|'end'} */ (k ? 'end' : 'start'), u: way(x, w[1 - k]), long: far[1 - k] };
      };
      const [m, n] = [of(a), of(b)]; const half = Math.acos(Math.max(-1, Math.min(1, dot(m.u, n.u)))) / 2;
      const back = radius / Math.tan(half);
      if (!(radius > 0) || m.long - back < LEAST || n.long - back < LEAST) return { error: 'short' };
      const middle = way([0, 0], [m.u[0] + n.u[0], m.u[1] + n.u[1]]);
      return { a: { end: m.end, at: along(x, m.u, back) }, b: { end: n.end, at: along(x, n.u, back) }, through: along(x, middle, radius / Math.sin(half) - radius), corner: x };
    }

    /** Whether two sides of a ring that are not neighbours meet. @param {number[][]} ring */
    function crossed(ring) {
      const n = ring.length;
      const apart = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ p, /** @type {number[]} */ q) => cross(less(b, a), less(p, a)) * cross(less(b, a), less(q, a)) <= 0;
      for (let i = 0; i < n; i++) for (let k = i + 2; k < n; k++) {
        if ((k + 1) % n === i) continue;
        const [a, b, c, d] = [ring[i], ring[(i + 1) % n], ring[k], ring[(k + 1) % n]];
        if (apart(a, b, c, d) && apart(c, d, a, b)) return true;
      }
      return false;
    }
    /**
     * An outline with every side moved the same distance, out of it or, with a negative one, into it. The corners stay as many and in the
     * same order; null when a side would vanish or the outline meet itself.
     * @param {number[][]} ring without its first point again @param {number} distance @returns {number[][]|null}
     */
    function parallel(ring, distance) {
      const n = ring.length;
      if (n < 3) return null;
      const out = ring.reduce((sum, p, i) => sum + cross(p, ring[(i + 1) % n]), 0) >= 0 ? 1 : -1;
      const sides = ring.map((p, i) => { const u = way(p, ring[(i + 1) % n]); return { u, n: [u[1] * out, -u[0] * out] }; });
      const got = ring.map((p, i) => {
        const [a, b] = [sides[(i + n - 1) % n], sides[i]]; const k = 1 + dot(a.n, b.n);
        // Out along both sides' normals at once; two sides that turn straight back have no corner to move.
        return k < 1e-3 ? null : along(p, [(a.n[0] + b.n[0]) / k, (a.n[1] + b.n[1]) / k], distance);
      });
      if (got.some((p) => !p)) return null;
      const moved = /** @type {number[][]} */ (got);
      if (moved.some((p, i) => dot(less(moved[(i + 1) % n], p), sides[i].u) < 0.01)) return null;
      return crossed(moved) ? null : moved;
    }

    /**
     * How a row lies between two points: from one element to the next (`step`), or to the last one with so many (`span`) or with at most
     * so far between them (`most`). @param {number[]} d from the first point to the second @param {{by?: string, count: number, most?: number}} o
     * @returns {{count: number, d: number[]}|{error: 'many'}}
     */
    function spread(d, o) {
      const whole = o.by === 'most' ? Math.max(2, Math.ceil(Math.hypot(d[0], d[1]) / Number(o.most) - 1e-6) + 1) : o.count;
      if (!(whole <= MOST)) return { error: 'many' };
      return { count: whole, d: o.by === 'span' || o.by === 'most' ? d.map((v) => tidy(v / (whole - 1))) : d.map(tidy) };
    }
    return { roundOf, parallel, spread };
  });
})();
