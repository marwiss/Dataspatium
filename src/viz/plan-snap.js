// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Snapping in a storey's plane (phase 2 c, B-139): where a point snaps among the lines near it, the same in plan (viz/ol-storey) and
 * in the 3D view (ui/bearbeta/model-tools, from the storey's axes and outlines as data/ifc-step reads them). The kinds, in the order
 * they win: an end of a line (a wall's end, a corner of its outline, which is the corner of its faces), where two lines cross, the
 * middle of a line, the foot of the perpendicular from the last point, and the nearest point on a line. Only the kinds asked for count.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-snap', [], () => {
    /** The kinds of the lines, in the order they win. */
    const KINDS = ['end', 'cross', 'mid', 'perp', 'on', 'ext'];
    const RANK = { end: 0, cross: 1, mid: 2, perp: 3, on: 4, ext: 5 };
    /** How far beyond its end a line's extension is a target (G3), in the plane's units (metres). */
    const EXT_MAX = 6;
    /** The shortest line whose extension is offered, so that a wall's end face (its thickness) draws no long guide. */
    const EXT_MIN = 0.5;

    /**
     * The segments of a storey's plan as data/ifc-step gives it (axes, outlines' rings and grid lines), in the storey's plane, each
     * with where it came from as a third item ('axis', 'outline', 'grid'), so that a point on an outline is named a face.
     * @param {{axes?: Array<{pts: number[][]}>, outlines?: Array<{rings: number[][][]}>, grids?: Array<{pts: number[][]}>}|null} storey
     * @returns {number[][][]}
     */
    function segmentsOf(storey) {
      const out = [];
      const add = (pts, from) => { if (Array.isArray(pts)) for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i], pts[i + 1], from]); };
      for (const a of (storey && storey.axes) || []) add(a.pts, 'axis');
      for (const o of (storey && storey.outlines) || []) for (const r of o.rings || []) add(r, 'outline');
      for (const g of (storey && storey.grids) || []) add(g.pts, 'grid');
      return out;
    }

    /**
     * The targets within reach among segments, in the order they win (the kind, then the distance), one per place (the kind that wins
     * there): the candidates Tab goes through (G3), as Revit's Tab and Archicad's do.
     * @param {Array<Array<any>>} segments [[a, b, from?], …] in the plane
     * @param {number[]} q the point
     * @param {number} reach how near, in the plane's units
     * @param {number[]|null} [from] the last point, for the foot of a perpendicular
     * @param {Record<string, boolean>|null} [kinds] the kinds that count; all when none is given
     * @returns {Array<{at: number[], kind: string, from?: string, base?: number[]}>} base: the end an extension runs from
     */
    function candidates(segments, q, reach, from, kinds) {
      const wants = (k) => !kinds || kinds[k] !== false;
      const found = [];
      const offer = (at, kind, src, base) => {
        if (!wants(kind)) return;
        const d = Math.hypot(at[0] - q[0], at[1] - q[1]);
        if (d <= reach) found.push({ at, kind, d, from: src, base });
      };
      /** The parameter along a→b of the point nearest c, not clamped. */
      const along = (a, b, c) => { const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy; return l2 ? ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / l2 : 0; };
      const at = (a, b, k) => [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
      const close = segments.filter(([a, b]) => { const k = Math.min(1, Math.max(0, along(a, b, q))); const c = at(a, b, k); return Math.hypot(c[0] - q[0], c[1] - q[1]) <= reach; });
      for (const [a, b, src] of close) {
        offer(a, 'end', src); offer(b, 'end', src);
        offer(at(a, b, 0.5), 'mid', src);
        if (from) { const k = along(a, b, from); if (k >= 0 && k <= 1) offer(at(a, b, k), 'perp', src); }
        offer(at(a, b, Math.min(1, Math.max(0, along(a, b, q)))), 'on', src);
      }
      if (wants('cross')) {
        for (let i = 0; i < close.length; i++) {
          for (let j = i + 1; j < close.length; j++) {
            const [a, b] = close[i]; const [c, d] = close[j];
            const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
            if (Math.abs(den) < 1e-12) continue;
            const k = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
            const m = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
            if (k >= -1e-9 && k <= 1 + 1e-9 && m >= -1e-9 && m <= 1 + 1e-9) offer(at(a, b, k), 'cross');
          }
        }
      }
      // The extension of a line beyond its end (G3, the dashed line of Revit, Archicad and Tekla): the point on it nearest the pointer,
      // from a little past the end up to EXT_MAX, with the end it runs from as its base. Walls' axes and faces and grid lines only,
      // at least EXT_MIN long.
      if (wants('ext')) {
        for (const [a, b, src] of segments) {
          if (src && src !== 'axis' && src !== 'outline' && src !== 'grid' && src !== 'draft') continue;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!(l >= EXT_MIN)) continue;
          const k = along(a, b, q);
          const beyond = k < 0 ? -k * l : (k - 1) * l;
          if (beyond <= reach || beyond > EXT_MAX) continue;
          offer(at(a, b, k), 'ext', src, k < 0 ? a : b);
        }
      }
      found.sort((x, y) => RANK[x.kind] - RANK[y.kind] || x.d - y.d);
      const out = [];
      const same = (x, y) => Math.abs(x[0] - y[0]) < 1e-6 && Math.abs(x[1] - y[1]) < 1e-6;
      for (const c of found) {
        if (out.some((o) => same(o.at, c.at))) continue;
        out.push(Object.assign({ at: c.at, kind: c.kind }, c.from ? { from: c.from } : {}, c.base ? { base: c.base } : {}));
      }
      return out;
    }

    /**
     * Where a point snaps among segments: the first kind within reach, the nearest of that kind; null when none is. With `pick` the
     * pick-th of the candidates instead (Tab, G3), round again past the last, and `count`, how many there are.
     * @param {Array<Array<any>>} segments [[a, b, from?], …] in the plane
     * @param {number[]} q the point
     * @param {number} reach how near, in the plane's units
     * @param {number[]|null} [from] the last point, for the foot of a perpendicular
     * @param {Record<string, boolean>|null} [kinds] the kinds that count; all when none is given
     * @param {number} [pick] which candidate, from 0
     * @returns {{at: number[], kind: string, from?: string, count?: number}|null} `from`: what the point lies on, when a segment says
     *   ('outline' is an element's outline, a wall's face; 'grid' a grid line)
     */
    function near(segments, q, reach, from, kinds, pick) {
      const all = candidates(segments, q, reach, from, kinds);
      if (!all.length) return null;
      const i = pick > 0 ? pick % all.length : 0;
      return Object.assign({}, all[i], pick !== undefined ? { count: all.length } : {});
    }

    /**
     * The bands of walls drawn in a plane (G6), each from its axis and width, with the ends where exactly two walls meet cut along the
     * line that halves their angle, as the walls' join makes them when the change set is applied (the core joins walls whose axes
     * meet, IfcRelConnectsPathElements); an end that lies inside another wall's axis (a T) stops at that wall's face; an end that
     * meets none, or more than one, stays square, as does a very sharp corner.
     * @param {Array<{pts: number[][], width: number}>} walls axes [a, b] and widths, in the plane's units
     * @returns {Array<number[][]|null>} a closed ring per wall, null for one without a length or a width
     */
    function bands(walls) {
      const eq = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
      const unit = (v) => { const l = Math.hypot(v[0], v[1]); return l ? [v[0] / l, v[1] / l] : null; };
      const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
      /** The direction from an end of a wall along it, and its other wall's the same way, when exactly one other meets it there. */
      const other = (i, p) => {
        const found = [];
        walls.forEach((w, j) => {
          if (j === i || !w || !Array.isArray(w.pts) || w.pts.length < 2) return;
          const [a, b] = w.pts;
          if (eq(a, p)) found.push(unit([b[0] - a[0], b[1] - a[1]]));
          else if (eq(b, p)) found.push(unit([a[0] - b[0], a[1] - b[1]]));
        });
        return found.length === 1 ? found[0] : null;
      };
      /**
       * A T-joint (G6): the end p lies inside another wall's axis, not at its end; then the band stops at that wall's face on this
       * wall's side, as the core's butt join makes it. Gives that face as a line (a point and a direction), or null.
       */
      const tee = (i, p, far) => {
        for (let j = 0; j < walls.length; j++) {
          const w = walls[j];
          if (j === i || !w || !Array.isArray(w.pts) || w.pts.length < 2 || !(Number(w.width) > 0)) continue;
          const [a, b] = w.pts;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!(l > 0)) continue;
          const uj = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
          const k = (p[0] - a[0]) * uj[0] + (p[1] - a[1]) * uj[1];
          const off = cross(uj, [p[0] - a[0], p[1] - a[1]]);
          if (Math.abs(off) > 1e-6 || k <= 1e-6 || k >= l - 1e-6) continue;
          const side = cross(uj, [far[0] - p[0], far[1] - p[1]]) >= 0 ? 1 : -1;
          const h = Number(w.width) / 2;
          return { at: [p[0] - side * uj[1] * h, p[1] + side * uj[0] * h], d: uj };
        }
        return null;
      };
      /** A corner of the band at end p: the side line (p + side·n, along u) where it meets the line halving the angle to v. */
      const corner = (p, u, n, side, v, w, face) => {
        const start = [p[0] + side * n[0], p[1] + side * n[1]];
        if (!v && face) {
          // At a T the side line meets the other wall's face.
          const c = cross(u, face.d);
          if (Math.abs(c) < 1e-6) return start;
          const k = cross([face.at[0] - start[0], face.at[1] - start[1]], face.d) / c;
          return Math.abs(k) > 5 * w + 5 * Math.hypot(face.at[0] - p[0], face.at[1] - p[1]) ? start : [start[0] + k * u[0], start[1] + k * u[1]];
        }
        // The line halving the angle between the two walls' bodies: back along this one (−u) and along the other (v).
        const m = v ? unit([v[0] - u[0], v[1] - u[1]]) : null;
        if (!m || Math.abs(cross(u, m)) < 1e-6) return start;
        const k = cross([p[0] - start[0], p[1] - start[1]], m) / cross(u, m);
        return Math.abs(k) > 5 * w ? start : [start[0] + k * u[0], start[1] + k * u[1]];
      };
      return walls.map((wall, i) => {
        const [a, b] = (wall && wall.pts) || [];
        const w = Number(wall && wall.width) / 2;
        const u = a && b ? unit([b[0] - a[0], b[1] - a[1]]) : null;
        if (!u || !(w > 0)) return null;
        const n = [-u[1] * w, u[0] * w];
        const back = [-u[0], -u[1]];
        const va = other(i, a); const vb = other(i, b);
        const ta = va ? null : tee(i, a, b); const tb = vb ? null : tee(i, b, a);
        const ring = [corner(a, back, n, 1, va, w, ta), corner(b, u, n, 1, vb, w, tb), corner(b, u, n, -1, vb, w, tb), corner(a, back, n, -1, va, w, ta)];
        return ring.concat([ring[0]]);
      });
    }

    return { KINDS, RANK, EXT_MAX, segmentsOf, candidates, near, bands };
  });
})();
