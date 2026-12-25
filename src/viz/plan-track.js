// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the snapping of a storey's plane (viz/plan-snap) takes beyond the lines themselves (P-540): the middle of a column's section,
 * the edges of doors and windows named as such, and tracking, where a point lies straight across or straight up from an earlier
 * corner along the storey's own axes, as the CAD programs' object snap tracking does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-track', [], () => {
    /** How many corners the pointer has snapped to are kept to track from, beside the points drawn. */
    const SEEN = 3;
    /** At most so many of the points drawn, the last ones, are tracked from. */
    const DRAWN = 40;

    /** The kinds a point snapped to is a corner of, to track from later. */
    const CORNERS = new Set(['end', 'centre', 'cross', 'point']);

    /** Whether an element's middle is a target: what stands on a point. @param {any} type */
    const centred = (type) => /^Ifc(Column|Pile)/i.test(String(type || ''));
    /** What an element's outline is called as something snapped to: 'opening' for a door or a window, else 'outline'. @param {any} type */
    const sourceOf = (type) => (/^Ifc(Door|Window)/i.test(String(type || '')) ? 'opening' : 'outline');

    /**
     * The middle (centroid) of an outline's outer ring, so that a turned section has its own; null for one without an area.
     * @param {number[][][]} rings @returns {number[]|null}
     */
    function centreOf(rings) {
      const ring = (rings || [])[0];
      if (!Array.isArray(ring) || ring.length < 3) return null;
      const [ox, oy] = ring[0];
      let area = 0; let cx = 0; let cy = 0;
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]; const q = ring[(i + 1) % ring.length];
        const c = (p[0] - ox) * (q[1] - oy) - (q[0] - ox) * (p[1] - oy);
        area += c; cx += (p[0] + q[0] - 2 * ox) * c; cy += (p[1] + q[1] - 2 * oy) * c;
      }
      return Math.abs(area) > 1e-12 ? [ox + cx / (3 * area), oy + cy / (3 * area)] : null;
    }
    /** A target that is a point and no line, as a segment viz/plan-snap reads. @param {number[]} at @param {string} from */
    const centrePiece = (at, from) => [at, at, from, { centre: true }];

    /**
     * Where a point lies in line with an earlier corner along the plane's X or Y: with two corners, where their lines meet. With
     * `from` and `step` (Ortho's 90° or Shift's 45°) the point keeps to that angle from the last point, where it is in line.
     * @param {number[][]} points the earlier corners @param {number[]} q the point @param {number} reach how near, in metres
     * @param {{from?: number[]|null, step?: number|null}} [o]
     * @returns {{at: number[], kind: 'track', base: number[], bases: number[][], fixed: boolean}|null} bases: the corners in line;
     *   fixed: both coordinates are given, so that the grid step does not move the point
     */
    function track(points, q, reach, o = {}) {
      const list = (points || []).slice(-DRAWN - SEEN);
      if (o.from && o.step) {
        const step = o.step * Math.PI / 180;
        const a = Math.round(Math.atan2(q[1] - o.from[1], q[0] - o.from[0]) / step) * step;
        const u = [Math.cos(a), Math.sin(a)];
        const far = (q[0] - o.from[0]) * u[0] + (q[1] - o.from[1]) * u[1];
        let best = null; let dist = reach;
        for (const p of list) {
          for (const i of [0, 1]) {
            if (Math.abs(u[i]) < 1e-6) continue;
            const k = (p[i] - o.from[i]) / u[i]; const d = Math.abs(k - far);
            const at = [o.from[0] + k * u[0], o.from[1] + k * u[1]];
            // The corner itself lies on the line: an end, not a tracking.
            if (k <= reach || d > dist || Math.hypot(at[0] - p[0], at[1] - p[1]) <= reach) continue;
            dist = d; best = { at, kind: /** @type {'track'} */ ('track'), base: p, bases: [p], fixed: true };
          }
        }
        return best;
      }
      const inLine = [null, null]; const near = [reach, reach];
      // This near the last point the person measures from it: a line through it would put the point back on it.
      if (o.from && Math.hypot(q[0] - o.from[0], q[1] - o.from[1]) <= 2 * reach) return null;
      for (const p of list) {
        for (const i of [0, 1]) {
          const d = Math.abs(q[i] - p[i]);
          if (d > near[i] || Math.abs(q[1 - i] - p[1 - i]) <= reach) continue;
          near[i] = d; inLine[i] = p;
        }
      }
      const [px, py] = inLine;
      if (!px && !py) return null;
      return { at: [px ? px[0] : q[0], py ? py[1] : q[1]], kind: 'track', base: /** @type {number[]} */ (px || py), bases: /** @type {number[][]} */ ([px, py].filter(Boolean)), fixed: !!(px && py) };
    }

    /** The corners the pointer snapped to last on a storey, which tracking starts from. */
    function memory() {
      let on = ''; let list = /** @type {number[][]} */ ([]);
      return {
        /** @param {string} storey @param {number[]} at */
        see(storey, at) {
          if (on !== storey) { on = storey; list = []; }
          list = list.filter((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) > 1e-6).concat([at.slice(0, 2)]).slice(-SEEN);
        },
        /** @param {string} storey */
        of: (storey) => (on === storey ? list : []),
        clear() { list = []; },
      };
    }
    return { SEEN, CORNERS, centred, sourceOf, centreOf, centrePiece, track, memory };
  });
})();
