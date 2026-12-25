// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Surfaces laid on a terrain (P-27): the geometry of a site model's roads, water, land cover and trees, pure and in metres in the
 * project. `surfaceOf` indexes create_terrain's arguments (a grid, or points with triangles; a grid's squares divided as the core
 * divides them). `drape` lays polygons on it: each is cut into triangles (data/mesh-model triangulate, holes too), each triangle is
 * cut by the terrain's triangles, and what an earlier piece covers already is taken away, so that no triangle overlaps another seen
 * from above, as create_terrain asks; outside the terrain nothing is laid. `strip` makes a line a band of a width, and `cones` trees
 * as cones on the ground, narrower where two stand close.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-drape', ['data/mesh-model'], (meshModel) => {
    /** The least doubled area of a piece kept, in square metres: the core refuses a triangle on edge seen from above. */
    const TINY = 1e-5;
    const mm = (v) => Math.round(v * 1000) / 1000;
    const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i]; const b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; };
    const boxOf = (p) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of p) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); } return b; };
    const meets = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

    /** A convex polygon divided by the line a → b: its part to the left and its part to the right. */
    function divide(poly, a, b) {
      const left = []; const right = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i]; const q = poly[(i + 1) % poly.length];
        const sp = turn(a, b, p); const sq = turn(a, b, q);
        if (sp >= 0) left.push(p);
        if (sp <= 0) right.push(p);
        if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const k = sp / (sp - sq); const x = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; left.push(x); right.push(x); }
      }
      return { left, right };
    }
    const real = (p) => p.length >= 3 && area2(p) > TINY;
    /** What two convex polygons (counter-clockwise) share. */
    function shared(p, q) {
      let out = p;
      for (let i = 0; i < q.length && out.length >= 3; i++) out = divide(out, q[i], q[(i + 1) % q.length]).left;
      return real(out) ? out : null;
    }
    /** A convex polygon less another, as convex pieces; the polygon itself where they share nothing. */
    function less(p, q) {
      const out = []; let rest = p;
      for (let i = 0; i < q.length; i++) {
        const d = divide(rest, q[i], q[(i + 1) % q.length]);
        if (real(d.right)) out.push(d.right);
        rest = d.left;
        if (!real(rest)) return [p];
      }
      return out;
    }

    /**
     * create_terrain's arguments as a surface that can be asked: its triangles counter-clockwise, found by where they lie.
     * @param {{grid?: any, points?: number[][]|null, triangles?: number[][]|null}} args
     */
    function surfaceOf(args) {
      const tris = [];
      const add = (a, b, c) => { const s = turn(a, b, c); if (Math.abs(s) > 1e-9) tris.push(s > 0 ? [a, b, c] : [a, c, b]); };
      if (args.grid) {
        const { origin, step, rows } = args.grid;
        const at = (i, j) => (rows[i][j] === null ? null : [origin[0] + j * step, origin[1] + i * step, rows[i][j]]);
        for (let i = 0; i + 1 < rows.length; i++) {
          for (let j = 0; j + 1 < rows[i].length; j++) {
            const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
            if (a && b && c) add(a, b, c);
            if (a && c && d) add(a, c, d);
          }
        }
      } else for (const t of args.triangles || []) add(.../** @type {[number[], number[], number[]]} */ (t.map((i) => /** @type {number[][]} */ (args.points)[i])));
      const all = [Infinity, Infinity, -Infinity, -Infinity];
      for (const t of tris) { const b = boxOf(t); all[0] = Math.min(all[0], b[0]); all[1] = Math.min(all[1], b[1]); all[2] = Math.max(all[2], b[2]); all[3] = Math.max(all[3], b[3]); }
      const side = tris.length ? Math.max(1e-3, Math.sqrt(((all[2] - all[0]) * (all[3] - all[1])) / tris.length) * 2) : 1;
      const cells = new Map();
      const range = (b) => [Math.floor((b[0] - all[0]) / side), Math.floor((b[1] - all[1]) / side), Math.floor((b[2] - all[0]) / side), Math.floor((b[3] - all[1]) / side)];
      tris.forEach((t, k) => {
        const [i0, j0, i1, j1] = range(boxOf(t));
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i + ',' + j; const l = cells.get(key); if (l) l.push(k); else cells.set(key, [k]); }
      });
      /** The triangles whose cell a box meets, each once. */
      const near = (b) => {
        const c = [Math.max(b[0], all[0]), Math.max(b[1], all[1]), Math.min(b[2], all[2]), Math.min(b[3], all[3])];
        if (!(c[0] <= c[2] && c[1] <= c[3])) return [];
        const [i0, j0, i1, j1] = range(c); const out = new Set();
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of cells.get(i + ',' + j) || []) out.add(k);
        return Array.from(out);
      };
      /** A triangle's plane at a point. */
      const plane = (k, x, y) => {
        const [a, b, c] = tris[k]; const s = turn(a, b, c);
        const u = turn(a, [x, y], c) / s; const v = turn(a, b, [x, y]) / s;
        return a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
      };
      /** The ground's height at a point, or null outside the terrain. */
      const heightAt = (x, y) => {
        for (const k of near([x, y, x, y])) { const [a, b, c] = tris[k]; if (turn(a, b, [x, y]) >= -1e-9 && turn(b, c, [x, y]) >= -1e-9 && turn(c, a, [x, y]) >= -1e-9) return plane(k, x, y); }
        return null;
      };
      return { tris, box: all, near, plane, heightAt };
    }

    /** A ring without its closing point and points that repeat. */
    function open(ring) {
      const out = [];
      for (const p of ring || []) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3) out.push([p[0], p[1]]); }
      while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-3) out.pop();
      return out;
    }

    /**
     * Polygons laid on the ground, `lift` metres above it: create_terrain's points and triangles, or null when none meets the terrain.
     * Throws {over: true} when there would be more than the limits.
     * @param {ReturnType<typeof surfaceOf>} surface @param {number[][][][]} polygons each its outer ring and its holes, [x, y]
     * @param {number} lift @param {{points: number, triangles: number}} most
     */
    function drape(surface, polygons, lift, most) {
      const points = []; const triangles = []; const index = new Map(); const laid = new Map();
      const vertex = (p, z) => {
        const q = [mm(p[0]), mm(p[1])]; const key = q[0] + ',' + q[1];
        let i = index.get(key);
        if (i === undefined) { i = points.length; index.set(key, i); points.push([q[0], q[1], mm(z + lift)]); }
        return i;
      };
      for (const polygon of polygons) {
        const rings = polygon.map(open).filter((r) => r.length >= 3);
        if (!rings.length || Math.abs(area2(rings[0])) <= TINY || !meets(boxOf(rings[0]), surface.box)) continue;
        const flat = rings.flat(); const idx = meshModel.triangulate(rings.map((r) => r.map((p) => [p[0], p[1], 0])));
        for (let t = 0; t + 2 < idx.length; t += 3) {
          let tri = [flat[idx[t]], flat[idx[t + 1]], flat[idx[t + 2]]];
          if (area2(tri) < 0) tri = [tri[0], tri[2], tri[1]];
          if (!real(tri)) continue;
          const box = boxOf(tri);
          for (const k of surface.near(box)) {
            const part = shared(tri, surface.tris[k]);
            if (!part) continue;
            const before = laid.get(k) || [];
            let pieces = [part];
            for (const old of before) pieces = pieces.flatMap((p) => (meets(boxOf(p), old.box) ? less(p, old.poly) : [p]));
            for (const p of pieces) {
              before.push({ poly: p, box: boxOf(p) });
              const v = p.map((q) => vertex(q, surface.plane(k, q[0], q[1])));
              for (let i = 1; i + 1 < v.length; i++) {
                if (Math.abs(turn(points[v[0]], points[v[i]], points[v[i + 1]])) > TINY / 2) triangles.push([v[0], v[i], v[i + 1]]);
              }
            }
            laid.set(k, before);
          }
          if (points.length > most.points || triangles.length > most.triangles) throw Object.assign(new Error('too many triangles'), { over: true });
        }
      }
      return triangles.length ? used(points, triangles) : null;
    }
    /** Only the points a triangle uses. */
    function used(points, triangles) {
      const at = new Map(); const pts = [];
      const tris = triangles.map((t) => t.map((i) => { if (!at.has(i)) { at.set(i, pts.length); pts.push(points[i]); } return at.get(i); }));
      return { points: pts, triangles: tris };
    }

    /**
     * A line as a band of a width: one polygon per stretch, mitred at the bends (at most twice the half width out).
     * @param {number[][]} line @param {number} width @returns {number[][][][]}
     */
    function strip(line, width) {
      const pts = []; for (const p of line || []) { const q = pts[pts.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3) pts.push([p[0], p[1]]); }
      if (pts.length < 2 || !(width > 0)) return [];
      const half = width / 2;
      const dir = pts.slice(1).map((p, i) => { const d = [p[0] - pts[i][0], p[1] - pts[i][1]]; const l = Math.hypot(d[0], d[1]); return [d[0] / l, d[1] / l]; });
      const side = pts.map((p, i) => {
        const a = dir[Math.max(0, i - 1)]; const b = dir[Math.min(dir.length - 1, i)];
        let n = [-(a[1] + b[1]), a[0] + b[0]]; const l = Math.hypot(n[0], n[1]);
        n = l < 1e-6 ? [-b[1], b[0]] : [n[0] / l, n[1] / l];
        const c = Math.max(0.5, n[0] * -b[1] + n[1] * b[0]);
        return [n[0] * half / c, n[1] * half / c];
      });
      return dir.map((_d, i) => {
        const p = pts[i]; const q = pts[i + 1]; const s = side[i]; const e = side[i + 1];
        return [[[p[0] - s[0], p[1] - s[1]], [q[0] - e[0], q[1] - e[1]], [q[0] + e[0], q[1] + e[1]], [p[0] + s[0], p[1] + s[1]]]];
      });
    }

    return { surfaceOf, drape, strip, open, less, shared };
  });
})();
