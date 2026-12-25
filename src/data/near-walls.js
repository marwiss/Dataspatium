// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the steps of a change set leave almost done among a storey's walls (P-998): a wall that ends just short of another, and walls
 * drawn in a row that never close into a room. Only what the steps touched is looked at, never what the file had before. Whether two
 * walls meet is the core's own measure, as data/wall-follow has it (whose walls these are). Each finding has the steps that put it right, when there are any. Pure;
 * points in the storey's plane, in metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/near-walls', [], () => {
    /** The widest gap that is taken for a mistake (m), and the farthest an end is moved to close it. */
    const NEAR = 0.3; const FARTHEST = 1;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const way = (/** @type {number[][]} */ p) => { const l = far(p[0], p[1]) || 1; return [(p[1][0] - p[0][0]) / l, (p[1][1] - p[0][1]) / l]; };
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[1] - a[1] * b[0];
    /** How far a point lies from a wall's line. @param {number[]} p @param {number[][]} pts */
    function off(p, pts) {
      const [a, b] = pts; const d = [b[0] - a[0], b[1] - a[1]]; const l2 = d[0] * d[0] + d[1] * d[1];
      const k = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0; return far(p, [a[0] + k * d[0], a[1] + k * d[1]]);
    }
    /** Whether a wall's end meets another wall, at its end or along its side. @param {any} w @param {number} e @param {any} m */
    function meets(w, e, m) {
      if (w === m || m.gone || m.arc || w.apart.has(String(m.id))) return false;
      return off(w.pts[e], m.pts) <= Math.min(1, Math.max(w.high - w.low, m.high - m.low) / 2) + 0.05;
    }
    /** Whether a wall's end stands in or against another's body, which may lie on one side of its line. @param {any} w @param {number} e @param {any} m */
    function stands(w, e, m) {
      const u = way(m.pts); const d = [w.pts[e][0] - m.pts[0][0], w.pts[e][1] - m.pts[0][1]]; const s = d[0] * u[0] + d[1] * u[1]; const c = cross(u, d);
      return s >= -0.01 && s <= far(m.pts[0], m.pts[1]) + 0.01 && c >= m.low - 0.01 && c <= m.high + 0.01;
    }
    /** The step that brings an end of a wall to a place; null for one whose ends cannot be changed. @param {any} w @param {number} e @param {number[]} to */
    const bring = (w, e, to) => (w.fixed || w.arc || w.odd ? null : { tool: 'edit_element', args: { id: w.id, [e ? 'end' : 'start']: to.map(tidy) } });

    /**
     * How a wall's end is brought to the wall it almost meets: to where their lines cross, the other's end with it at a corner.
     * @param {any} w @param {number} e @param {any} m @returns {any[]|null}
     */
    function meeting(w, e, m) {
      const p = w.pts[e]; const u = way(w.pts); const v = way(m.pts); const c = cross(u, v); const k = far(p, m.pts[0]) <= far(p, m.pts[1]) ? 0 : 1;
      if (Math.abs(c) < 0.02) { const one = bring(w, e, m.pts[k]); return one ? [one] : null; }
      const s = cross([m.pts[0][0] - w.pts[0][0], m.pts[0][1] - w.pts[0][1]], v) / c; const at = [w.pts[0][0] + u[0] * s, w.pts[0][1] + u[1] * s];
      if (far(at, p) > FARTHEST || far(at, w.pts[1 - e]) < 0.05) return null;
      const steps = [bring(w, e, at)];
      if (off(at, m.pts) > 0.001) { if (far(at, m.pts[k]) > FARTHEST) return null; steps.push(bring(m, k, at)); }
      return steps.every(Boolean) ? steps : null;
    }

    /**
     * @param {any[]} walls data/wall-follow wallsOf's @param {(w: any) => boolean} touched whether a wall is the steps'
     * @returns {Array<{kind: 'near'|'open', key: string, a: any, b: any, gap: number, steps: any[]|null, line: number[][]|null}>} near: a ends
     *   `gap` from b; open: the walls from a to b lack `line`
     */
    function find(walls, touched) {
      const list = walls.filter((w) => !w.gone && !w.odd); const mine = list.filter(touched);
      if (!mine.length) return [];
      const met = (/** @type {any} */ w, /** @type {number} */ e) => list.filter((m) => meets(w, e, m)); const out = /** @type {any[]} */ ([]); const seen = new Set();
      const pair = (/** @type {any} */ a, /** @type {any} */ b) => [String(a.id), String(b.id)].sort().join('|');
      const straight = list.filter((w) => !w.arc);
      for (const w of straight) {
        const own = touched(w);
        for (const e of [0, 1]) {
          let best = /** @type {any} */ (null);
          for (const m of straight) {
            if (m === w || (!own && !touched(m)) || w.apart.has(String(m.id))) continue;
            const gap = off(w.pts[e], m.pts) - (m.high - m.low) / 2; if (gap <= 0 || gap > NEAR || (best && best.gap <= gap) || stands(w, e, m)) continue;
            // Two walls beside each other do not almost meet, two in a line do.
            if (Math.abs(cross(way(w.pts), way(m.pts))) < 0.02 && Math.abs(cross(way(m.pts), [w.pts[e][0] - m.pts[0][0], w.pts[e][1] - m.pts[0][1]])) > 0.05) continue;
            best = { m, gap };
          }
          if (!best || seen.has(pair(w, best.m)) || met(w, e).length) continue;
          // The other wall ends in this one already.
          if ([0, 1].some((k) => meets(best.m, k, w) || stands(best.m, k, w))) continue;
          seen.add(pair(w, best.m));
          out.push({ kind: 'near', key: 'near:' + pair(w, best.m), a: w, b: best.m, gap: tidy(best.gap), steps: meeting(w, e, best.m), line: null });
        }
      }
      const done = new Set();
      for (const first of mine) {
        if (done.has(first)) continue;
        // The walls that hang together with it, and how many joints they have: a row without a ring has one less than walls.
        const row = [first]; const joints = new Set(); const open = /** @type {any[]} */ ([]); done.add(first);
        for (const w of row) {
          for (const e of [0, 1]) { const on = met(w, e); if (!on.length) open.push({ w, e }); for (const m of on) joints.add(pair(w, m)); }
          for (const m of list) if (!done.has(m) && ([0, 1].some((e) => meets(w, e, m)) || [0, 1].some((e) => meets(m, e, w)))) { done.add(m); row.push(m); }
        }
        if (row.length < 3 || open.length !== 2 || joints.size !== row.length - 1 || open[0].w === open[1].w) continue;
        const [a, b] = open; const line = [a.w.pts[a.e], b.w.pts[b.e]].map((p) => p.map(tidy)); const gap = far(line[0], line[1]);
        if (seen.has(pair(a.w, b.w)) || gap < 0.05) continue;
        out.push({ kind: 'open', key: 'open:' + pair(a.w, b.w), a: a.w, b: b.w, gap: tidy(gap), steps: null, line });
      }
      return out;
    }
    return { NEAR, find };
  });
})();
