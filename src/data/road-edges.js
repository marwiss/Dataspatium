// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a machine is led by on a road (P-1958): the edges of each layer, the formation level (the underside of the lowest layer) and
 * the cross sections, read out of the layers as IFC has them, sections swept along the line (data/ifc-details `sweeps`).
 *
 * - An edge is where the layer's upper side ends, left and right, as a line of points in space.
 * - The formation level is a net of triangles: where a layer has no other under it, its underside.
 * - A cross section has the outline of every layer at one place of the line, square to it.
 *
 * The points stand so close that the straight way between two of them is at most TOL from the curve. At a corner of the line the
 * layers are mitred, as IFC says. Pure functions; metres in the model's coordinates, offsets plus to the left.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-edges', [], () => {
    const TOL = 0.0009;
    /** The least and the most between two points (m). */
    const STEP = [0.1, 10];
    /** A side of the outline that falls more than this is a side of the layer and not its upper or under side. */
    const FLAT = 0.25;
    /** Between the cross sections (m of station). */
    const EVERY = 10;
    const EPS = 1e-6;
    const wrap = (/** @type {number} */ a) => Math.atan2(Math.sin(a), Math.cos(a));

    /** The corners, by number and from the left, of an outline's upper (`up`) or under side: its longest run of flat sides, null when that is less than half its width. @param {number[][]} ring @param {boolean} up @returns {number[]|null} */
    function sideOf(ring, up) {
      const n = ring.length; let area = 0; for (let i = 0; i < n; i++) { const [p, q] = [ring[i], ring[(i + 1) % n]]; area += p[0] * q[1] - q[0] * p[1]; }
      const way = (area > 0 ? -1 : 1) * (up ? 1 : -1);  // the upper side of an outline drawn against the clock goes towards minus
      const on = ring.map((p, i) => { const q = ring[(i + 1) % n]; const dx = q[0] - p[0]; return dx * way > EPS && Math.abs(q[1] - p[1]) <= FLAT * Math.abs(dx); });
      if (Math.abs(area) < EPS || on.every(Boolean)) return null;
      let best = /** @type {number[]} */ ([]); let wide = 0;
      for (let i = 0; i < n; i++) { if (!on[i] || on[(i + n - 1) % n]) continue; const run = [i]; let j = i; while (on[j]) { j = (j + 1) % n; run.push(j); } const w = Math.abs(ring[run[run.length - 1]][0] - ring[i][0]); if (w > wide) { wide = w; best = run; } }
      const xs = ring.map((p) => p[0]); if (wide < (Math.max(...xs) - Math.min(...xs)) / 2) return null;
      return ring[best[0]][0] > ring[best[best.length - 1]][0] ? best : best.reverse();
    }
    /** A swept layer's outline at a distance along the line. @param {any} s @param {number} d @returns {number[][]} */
    function ringAt(s, d) {
      const l = s.sections; let i = 1; while (i < l.length - 1 && l[i].at < d) i++; const [a, b] = [l[i - 1], l[i]]; const u = b.at - a.at > 1e-9 ? Math.min(1, Math.max(0, (d - a.at) / (b.at - a.at))) : 0;
      return a.points.map((/** @type {number[]} */ p, /** @type {number} */ k) => [p[0] + (b.points[k][0] - p[0]) * u, p[1] + (b.points[k][1] - p[1]) * u]);
    }
    /** The way from the line's place at a distance out to an offset and up, null where the line has no height. @param {any} line @param {number} d @returns {((p: number[]) => number[])|null} */
    function planeAt(line, d) {
      const p = line.at(d); if (!p || p.z === null) return null; const [a, b] = [line.at(Math.max(0, d - EPS)), line.at(Math.min(line.length, d + EPS))]; const turn = a && b ? wrap(b.heading - a.heading) : 0; const corner = Math.abs(turn) > 1e-4 && Math.abs(turn) < 3 ? turn : 0;
      const h = corner ? a.heading + corner / 2 : p.heading; const wide = 1 / Math.cos(corner / 2); const n = [-Math.sin(h) * wide, Math.cos(h) * wide]; const m = line.frame; const out = m ? [0, 1].map((i) => m.x[i] * n[0] + m.y[i] * n[1]) : n;
      return (q) => [p.x + out[0] * q[0], p.y + out[1] * q[0], p.z + q[1]];
    }
    /** The distances between two places of the line where a point is needed. @param {any} line @param {any} s @param {number} from @param {number} to */
    function distances(line, s, from, to) {
      const marks = new Set([from, to]); const add = (/** @type {number} */ d) => { if (d > from + EPS && d < to - EPS) marks.add(d); };
      for (const c of s.sections) add(c.at); for (const g of line.plan) add(g.from); for (const v of line.profile) { add(v.from); add(v.from + v.length); }
      const list = Array.from(marks).sort((a, b) => a - b).filter((d, i, l) => !i || d - l[i - 1] > EPS); const out = [list[0]];
      for (let i = 1; i < list.length; i++) {
        const [a, b] = [list[i - 1], list[i]]; const mid = (a + b) / 2; const holds = (/** @type {any[]} */ l) => l.find((x) => mid >= x.from && mid <= x.from + x.length); const g = holds(line.plan); const v = holds(line.profile); const [p, q] = [ringAt(s, a), ringAt(s, b)];
        const k = g ? Math.max(Math.abs(g.k0), Math.abs(g.k1)) : 0; const off = Math.max(...p.concat(q).map((x) => Math.abs(x[0]))); const wider = Math.max(...p.map((x, j) => Math.abs(q[j][0] - x[0]))) / (b - a);
        const bend = Math.hypot(k * (1 + k * off) + 2 * k * wider, v && v.length ? Math.abs(v.g1 - v.g0) / v.length * 1.5 : 0); const step = Math.min(STEP[1], Math.max(STEP[0], bend ? Math.sqrt(8 * TOL / bend) : STEP[1])); const n = Math.max(1, Math.ceil((b - a) / step - 1e-9));
        for (let j = 1; j <= n; j++) out.push(j === n ? b : a + (b - a) * j / n);
      }
      return out;
    }
    /** A chain's height at an offset, null outside it. @param {number[][]} chain from the left @param {number} x */
    function heightAt(chain, x) { for (let i = 1; i < chain.length; i++) { const [a, b] = [chain[i - 1], chain[i]]; if (x <= a[0] + 1e-9 && x >= b[0] - 1e-9) return a[0] - b[0] > 1e-9 ? a[1] + (b[1] - a[1]) * (a[0] - x) / (a[0] - b[0]) : a[1]; } return null; }

    /**
     * A line's edges, formation level and cross sections. @param {any} line data/alignment lineOf @param {any[]} sweeps the layers along it
     * @param {{edges?: boolean, sections?: boolean, every?: number}} [o] what is asked for
     * @returns {{edges: Array<{id: number, name: string, side: 'left'|'right', points: number[][]}>, terrace: {points: number[][], faces: number[][]}, sections: Array<{at: number, layers: Array<{id: number, name: string, points: number[][]}>}>, odd: string[]}}
     *   odd: the names of the layers whose outline has no upper or under side that can be told from its sides
     */
    function of(line, sweeps, o = {}) {
      const odd = /** @type {string[]} */ ([]); const edges = /** @type {any[]} */ ([]); const terrace = { points: /** @type {number[][]} */ ([]), faces: /** @type {number[][]} */ ([]) }; const sections = /** @type {any[]} */ ([]); const good = [];
      for (const s of sweeps) {
        const from = Math.max(0, s.sections[0].at); const to = Math.min(line.length, s.sections[s.sections.length - 1].at); const ring = ringAt(s, (from + to) / 2); const top = sideOf(ring, true); const under = sideOf(ring, false);
        if (!(to - from > EPS) || !top || !under) odd.push(s.name); else good.push({ s, from, to, top, under });
      }
      if (o.edges) {
        for (const x of good) {
          const l = /** @type {number[][]} */ ([]); const r = /** @type {number[][]} */ ([]);
          for (const d of distances(line, x.s, x.from, x.to)) { const put = planeAt(line, d); if (!put) continue; const ring = ringAt(x.s, d); l.push(put(ring[x.top[0]])); r.push(put(ring[x.top[x.top.length - 1]])); }
          if (l.length > 1) edges.push({ id: x.s.id, name: x.s.name, side: 'left', points: l }, { id: x.s.id, name: x.s.name, side: 'right', points: r });
        }
        const ends = Array.from(new Set(good.flatMap((x) => [x.from, x.to]))).sort((a, b) => a - b);
        for (let i = 1; i < ends.length; i++) {
          const [a, b] = [ends[i - 1], ends[i]]; if (b - a <= EPS) continue; const mid = (a + b) / 2;
          const here = good.filter((x) => x.from < mid && x.to > mid).map((x) => { const ring = ringAt(x.s, mid); return Object.assign({ chain: x.under.map((k) => ring[k]) }, x); });
          for (const x of here) {
            const over = here.some((y) => { if (y === x) return false; const hi = Math.min(x.chain[0][0], y.chain[0][0]); const lo = Math.max(x.chain[x.chain.length - 1][0], y.chain[y.chain.length - 1][0]); if (hi - lo < 0.05) return false; const [p, q] = [heightAt(x.chain, (hi + lo) / 2), heightAt(y.chain, (hi + lo) / 2)]; return p !== null && q !== null && (q < p - EPS || (Math.abs(q - p) <= EPS && here.indexOf(y) < here.indexOf(x))); });
            if (over) continue; let before = -1;
            for (const d of distances(line, x.s, a, b)) {
              const put = planeAt(line, d); if (!put) { before = -1; continue; } const ring = ringAt(x.s, d); const first = terrace.points.length; for (const k of x.under) terrace.points.push(put(ring[k]));
              if (before >= 0) for (let k = 1; k < x.under.length; k++) { const [p, q, m, n] = [before + k - 1, before + k, first + k - 1, first + k]; terrace.faces.push([p, q, m], [q, n, m]); }
              before = first;
            }
          }
        }
      }
      if (o.sections && good.length) {
        const every = o.every || EVERY; const from = Math.min(...good.map((x) => x.from)); const to = Math.max(...good.map((x) => x.to)); const places = new Set(good.flatMap((x) => [x.from, x.to]));
        const s0 = line.station(0); const off = ((every - (s0 % every)) % every + every) % every; for (let d = off; d <= to; d += every) if (d >= from) places.add(d);
        for (const d of Array.from(places).sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 1e-3)) {
          const p = line.at(d); if (!p || p.z === null) continue;
          const layers = good.filter((x) => d >= x.from - EPS && d <= x.to + EPS && !(Math.abs(d - x.to) <= EPS && good.some((y) => y !== x && y.s.name === x.s.name && Math.abs(y.from - d) <= EPS))).map((x) => ({ id: x.s.id, name: x.s.name, points: ringAt(x.s, d).map((q) => [q[0], p.z + q[1]]) }));
          if (layers.length) sections.push({ at: d, layers });
        }
      }
      return { edges, terrace, sections, odd };
    }
    return { of, sideOf, ringAt, EVERY, TOL };
  });
})();
