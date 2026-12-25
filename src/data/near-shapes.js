// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a shape of a map layer or a comprehensive plan leaves almost done against its neighbours (P-998): an area whose boundary runs
 * just beside its neighbour's, a line that ends just short of another or whose own ends almost meet; with the shape that puts it
 * right, which only changes the shape itself. A neighbour that an area only touches at a point, or crosses, is left alone. Pure;
 * GeoJSON in a plane, `unit` metres to each of its units.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/near-shapes', [], () => {
    /** The widest gap that counts: a share of the shape's own size, within these bounds (m), and what is met already (m). */
    const SHARE = 0.01; const LEAST = 0.2; const MOST = 5; const MET = 0.01;
    /** How much farther off the other end of an edge may be when one end is within reach, and how long the edge is then at least, in times that distance (G468). */
    const WIDER = 2; const LONG = 10;
    /** A shape with more corners than this is not looked at. */
    const CORNERS = 3000;
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    /** A geometry's lines: rings (closed) or lines, with their part. @param {any} g @returns {number[][][]} */
    const linesOf = (g) => (!g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
    /** The same geometry with other lines, in the same order. @param {any} g @param {number[][][]} lines */
    function withLines(g, lines) {
      const next = lines.slice(); const c = g.type === 'MultiPolygon' ? g.coordinates.map((/** @type {any[]} */ p) => p.map(() => next.shift())) : g.type === 'LineString' ? next[0] : next;
      return { type: g.type, coordinates: c };
    }
    /** The nearest place on lines: its distance, the place, the line and the stretch. @param {number[]} p @param {number[][][]} lines */
    function nearest(p, lines) {
      let best = { d: Infinity, at: p, line: -1, i: -1 };
      lines.forEach((pts, line) => {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]; const b = pts[i]; const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
          const k = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0; const at = [a[0] + k * dx, a[1] + k * dy]; const d = far(p, at);
          if (d < best.d) best = { d, at, line, i };
        }
      });
      return best;
    }
    /** The place on the lines a point goes to: a corner within reach, else the nearest place. @param {number[]} p @param {number[][][]} lines @param {number} reach */
    function goal(p, lines, reach) {
      let corner = null; let least = reach;
      for (const pts of lines) for (const q of pts) { const d = far(p, q); if (d <= least) { least = d; corner = q; } }
      return (corner || nearest(p, lines).at).slice(0, 2);
    }
    const boxOf = (/** @type {number[][][]} */ lines) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const l of lines) for (const p of l) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; };
    /** Whether a ring crosses itself. @param {number[][]} ring */
    function tangled(ring) {
      const side = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      for (let i = 1; i < ring.length; i++) for (let j = i + 2; j < ring.length; j++) {
        if (i === 1 && j === ring.length - 1) continue;
        const [a, b, c, d] = [ring[i - 1], ring[i], ring[j - 1], ring[j]]; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
      }
      return false;
    }

    /** An area's rings laid along a neighbour's. @param {number[][][]} rings @param {number[][][]} beside @param {number} reach @param {number} met */
    function along(rings, beside, reach, met) {
      let off = 0; let n = 0;
      const next = rings.map((ring) => {
        const pts = ring.slice(0, -1); const ds = pts.map((p) => nearest(p, beside).d);
        // An edge that leaves the neighbour's slowly goes with it whole: with one end moved alone a wedge would be left, too wide to be told of again.
        const beyond = (/** @type {number} */ i) => ds[i] > reach && ds[i] <= WIDER * reach && [i - 1, i + 1].some((j) => { const k = (j + pts.length) % pts.length; return ds[k] <= reach && far(pts[i], pts[k]) >= LONG * ds[i]; });
        return pts.map((p, i) => {
          if (beyond(i)) { off = Math.max(off, ds[i]); return goal(p, beside, WIDER * reach); }
          if (ds[i] > reach) return p;
          n++; if (ds[i] <= met) return p;
          off = Math.max(off, ds[i]); return goal(p, beside, reach);
        });
      });
      const closed = next.map((r) => r.concat([r[0]]));
      for (const pts of beside) for (const q of pts.slice(0, -1)) {
        const at = nearest(q, closed); if (at.d > reach || at.line < 0) continue;
        n++;
        if (closed[at.line].some((p) => far(p, q) <= met)) continue;
        // A corner of the neighbour's between two of the area's own; one the boundary passes through already changes nothing.
        if (nearest(q, rings).d > met) off = Math.max(off, at.d);
        closed[at.line].splice(at.i, 0, q.slice(0, 2));
      }
      const lines = closed.map((r) => { const kept = r.filter((p, i) => !i || far(p, r[i - 1]) > met / 10); if (far(kept[0], kept[kept.length - 1]) > 0) kept.push(kept[0]); return kept; });
      return { off, n, lines, whole: lines.every((r) => r.length >= 4 && !tangled(r)) };
    }

    /**
     * @param {any} own the shape @param {Array<{key: string, name: string, geometry: any}>} others the shapes of its layer @param {{unit?: number, least?: number}} [options] least: the widest gap that counts however small the shape is (m)
     * @returns {Array<{kind: 'area'|'line'|'closed', key: string, name: string, gap: number, geometry: any|null}>} gap in metres; geometry: the shape put right
     */
    function find(own, others, options = {}) {
      const unit = options.unit || 1; const lines = linesOf(own); if (!lines.length || lines.reduce((/** @type {number} */ s, l) => s + l.length, 0) > CORNERS) return [];
      const box = boxOf(lines); const reach = Math.min(MOST, Math.max(options.least || LEAST, SHARE * Math.hypot(box[2] - box[0], box[3] - box[1]) * unit)) / unit; const met = MET / unit;
      const area = /Polygon$/.test(own.type); const out = /** @type {any[]} */ ([]);
      if (!area) lines.forEach((pts, k) => {
        const d = far(pts[0], pts[pts.length - 1]);
        if (pts.length > 3 && d > met && d <= reach) out.push({ kind: 'closed', key: 'closed:' + k, name: '', gap: d * unit, geometry: withLines(own, lines.map((l, i) => (i === k ? l.slice(0, -1).concat([l[0]]) : l))) });
      });
      for (const x of others) {
        const beside = linesOf(x.geometry); if (!beside.length || /Polygon$/.test(x.geometry.type) !== area) continue;
        const b = boxOf(beside); if (b[0] > box[2] + reach || b[2] < box[0] - reach || b[1] > box[3] + reach || b[3] < box[1] - reach) continue;
        if (beside.reduce((/** @type {number} */ s, l) => s + l.length, 0) > CORNERS) continue;
        if (area) {
          const r = along(lines, beside, reach, met);
          if (r.n > 1 && r.off > met) out.push({ kind: 'area', key: 'area:' + x.key, name: x.name, gap: r.off * unit, geometry: r.whole ? withLines(own, r.lines) : null });
          continue;
        }
        let off = 0; const next = lines.map((l) => l.slice()); const closed = (/** @type {number[][]} */ l) => far(l[0], l[l.length - 1]) <= met;
        lines.forEach((l, k) => { if (!closed(l)) for (const i of [0, l.length - 1]) { const d = nearest(l[i], beside).d; if (d > met && d <= reach) { off = Math.max(off, d); next[k][i] = goal(l[i], beside, reach); } } });
        // An end of the other line just beside this one: this one is led through it.
        for (const l of beside) if (!closed(l)) for (const q of [l[0], l[l.length - 1]]) { const at = nearest(q, next); if (at.d > met && at.d <= reach) { off = Math.max(off, at.d); next[at.line].splice(at.i, 0, q.slice(0, 2)); } }
        if (off) out.push({ kind: 'line', key: 'line:' + x.key, name: x.name, gap: off * unit, geometry: withLines(own, next) });
      }
      return out.sort((a, b) => a.gap - b.gap);
    }
    return { find };
  });
})();
