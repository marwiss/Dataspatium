// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a point stands along a line (P-1935): the way back from data/alignment, which gives the point at a distance. The distance is
 * along the line in plan, the side measure square to it, plus to the left in the line's direction as IFC's OffsetLateral, and the
 * height over the line's profile. Distance and station are two things: the station can leap, and the same can be found twice. A point
 * beside the line's ends has no place along it. Pure functions; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/line-place', ['data/alignment'], (alignment) => {
    /** Two feet as far away as each other within this (m) are both told; one this far past an end of the line still stands at the end. */
    const SAME = 0.001;
    /** A transition curve is searched in pieces that turn no more than this (radians). */
    const TURN = 0.2;

    /** The point in the line's own plan. @param {any} line @param {number[]} p */
    function local(line, p) {
      const m = line.frame; if (!m) return [p[0], p[1]];
      const d = [p[0] - m.o[0], p[1] - m.o[1], (p[2] || 0) - m.o[2]];
      return [m.x, m.y].map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]);
    }
    /** How far along a segment, from 0 to its length, its feet for the point (x, y) are: where the way to the point is square to it. @param {any} g @param {number} x @param {number} y @returns {number[]} */
    function feetIn(g, x, y) {
      const l = g.length;
      if (g.type === 'LINE' || (!g.k0 && !g.k1)) return [(x - g.x) * Math.cos(g.direction) + (y - g.y) * Math.sin(g.direction)];
      if (g.type === 'CIRCULARARC' || g.k0 === g.k1) {
        const k = g.k0 || g.k1; const cx = g.x - Math.sin(g.direction) / k; const cy = g.y + Math.cos(g.direction) / k;
        // The nearest of the circle, counted from the arc's middle so that a foot before its beginning does not come round.
        const from = Math.atan2(g.y - cy, g.x - cx); const mid = k * l / 2; const turn = Math.atan2(y - cy, x - cx) - from - mid;
        return [(mid + Math.atan2(Math.sin(turn), Math.cos(turn))) / k];
      }
      const ahead = (/** @type {number} */ s) => { const q = alignment.inPlan(g, s); return (x - q.x) * Math.cos(q.heading) + (y - q.y) * Math.sin(q.heading); };
      const n = Math.max(4, Math.ceil(Math.max(Math.abs(g.k0), Math.abs(g.k1)) * l / TURN)); const out = []; let a = 0; let fa = ahead(0);
      for (let i = 1; i <= n; i++) {
        const b = l * i / n; const fb = ahead(b);
        if (fa >= 0 && fb <= 0) { let lo = a; let hi = b; for (let k = 0; k < 50 && hi - lo > 1e-7; k++) { const m = (lo + hi) / 2; if (ahead(m) > 0) lo = m; else hi = m; } out.push((lo + hi) / 2); }
        a = b; fa = fb;
      }
      return out;
    }

    /**
     * Where a point stands along a line, null beside its ends: `distance` along it in plan, its `station`, `side` ('left', 'right', '' on it), `offset` (plus to
     * the left), `height` over the line (null where its profile does not reach) and `feet`, the places on the line it is as near to: more than one where a point stands within a bend.
     * @param {any} line data/alignment lineOf @param {number[]} point in the model's coordinates
     * @returns {{distance: number, station: number, side: 'left'|'right'|'', offset: number, height: number|null, feet: Array<{distance: number, station: number, offset: number}>}|null}
     */
    function placeOf(line, point) {
      const [x, y] = local(line, point); const found = /** @type {Array<{d: number, off: number, how: number, past: boolean}>} */ ([]);
      const add = (/** @type {any} */ g, /** @type {number} */ s) => {
        const p = alignment.inPlan(g, s); const dx = x - p.x; const dy = y - p.y; const ahead = dx * Math.cos(p.heading) + dy * Math.sin(p.heading); const left = dy * Math.cos(p.heading) - dx * Math.sin(p.heading); const d = g.from + s; const how = Math.hypot(dx, dy);
        found.push({ d, off: (left < 0 ? -1 : 1) * how, how, past: (d < 1e-9 && ahead < -SAME) || (d > line.length - 1e-9 && ahead > SAME) });
      };
      for (const g of line.plan) {
        for (const s of feetIn(g, x, y)) if (s > 0 && s < g.length) add(g, s);
        add(g, 0); add(g, g.length);
      }
      const near = found.reduce((a, b) => (b.how < a.how - 1e-9 ? b : a));
      if (near.past) return null;
      const feet = found.filter((f) => f.how <= near.how + SAME && !f.past).sort((a, b) => a.d - b.d).filter((f, i, all) => !i || f.d - all[i - 1].d > 0.01 + Math.sqrt(8 * SAME * (near.how + 1)))
        .map((f) => ({ distance: f.d, station: line.station(f.d), offset: f.off }));
      const at = line.at(near.d); const first = { distance: near.d, station: line.station(near.d), offset: near.off };
      return { ...first, side: Math.abs(near.off) < SAME ? '' : near.off > 0 ? 'left' : 'right', height: at && at.z !== null && point.length > 2 ? point[2] - at.z : null, feet: feet.length > 1 ? feet : [first] };
    }

    /** The line nearest to a point, and its place there: null when it stands beside the ends of them all. @template T @param {Array<{line: any} & T>} lines @param {number[]} point @returns {{item: {line: any} & T, place: any}|null} */
    function nearest(lines, point) {
      let best = /** @type {any} */ (null);
      for (const item of lines) { const place = item.line ? placeOf(item.line, point) : null; if (place && (!best || Math.abs(place.offset) < Math.abs(best.place.offset))) best = { item, place }; }
      return best;
    }
    return { placeOf, nearest, SAME };
  });
})();
