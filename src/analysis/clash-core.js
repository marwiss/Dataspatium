// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Clash detection on triangle meshes, pure logic without the DOM or outer references. It is one named function so that it runs
 * in the IFC worker (engines/ifc puts its source in front of the worker's) and on the main thread in tests.
 *
 * An element is one or more parts, each a closed triangle mesh (the IFC engine gives one per placed geometry), with a box tree (BVH)
 * over its triangles. Pairs whose boxes overlap are checked closer:
 * - intersection: how far one element reaches into the other. Corners and the inside stretches of edges of one element that
 *   lie inside the other (ray parity per part) are measured to the other's surface, and the largest ball that lies in both is searched
 *   for. Neither body gets out of the other in a shorter way than that distance or the ball's diameter, and the longer is the depth
 *   (P-1073): a corner that overlaps by 0.2 m is 0.2 m deep, a beam through a wall as deep as the wall is thick. Bodies whose sides coincide have no
 *   corner or edge inside each other and are found by the ball alone; one that lies wholly in the other is at least as deep as it is thick (P-1212). A
 *   pair counts when the depth exceeds the tolerance, so touching faces and overlaps below it do not.
 * - clearance: the smallest distance between the two surfaces, triangle against triangle; a pair counts when it is below the
 *   clearance.
 * - touches (an option): pairs that only touch, face against face within the tolerance, with the area they share. They are no clashes
 *   and go to a list of their own (P-845). Bodies that meet along an edge or in a point are not in it.
 * - duplicates: elements of different models (federated models of one building) of the same group whose overlap reaches a
 *   threshold, by box and, through the same ray parity, by volume.
 * Coordinates are metres; callers move them near the origin first, so that the arithmetic keeps its precision.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumClashCore() {
    'use strict';
    var LEAF = 4;
    // Six directions, near +x, -x, +y, -y, +z and -z but tilted off the axes, so that every side of a body is tried and a ray
    // seldom runs along an edge.
    var RAYS = [[1, 0.123, 0.071], [-1, -0.097, 0.131], [0.089, 1, -0.117], [-0.141, -1, 0.083], [0.113, -0.067, 1], [-0.079, 0.137, -1]].map(function (d) {
      var l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); return [d[0] / l, d[1] / l, d[2] / l];
    });

    // ---------------------------------------------------------------------------------------------- building the parts
    function nthElement(order, cent, axis, lo, hi, k) {
      while (hi > lo) {
        var pivot = cent[order[(lo + hi) >> 1] * 3 + axis];
        var i = lo; var j = hi;
        while (i <= j) {
          while (cent[order[i] * 3 + axis] < pivot) i++;
          while (cent[order[j] * 3 + axis] > pivot) j--;
          if (i <= j) { var tmp = order[i]; order[i] = order[j]; order[j] = tmp; i++; j--; }
        }
        if (k <= j) hi = j; else if (k >= i) lo = i; else return;
      }
    }
    /**
     * One closed triangle mesh with its box tree.
     * @param {Float64Array|number[]} pos x, y, z per vertex @param {Uint32Array|number[]} idx three vertex numbers per triangle
     */
    function part(pos, idx) {
      var n = Math.floor(idx.length / 3);
      var tb = new Float64Array(n * 6); var cent = new Float64Array(n * 3);
      var box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (var t = 0; t < n; t++) {
        for (var k = 0; k < 3; k++) { tb[t * 6 + k] = Infinity; tb[t * 6 + 3 + k] = -Infinity; }
        for (var c = 0; c < 3; c++) {
          var v = idx[t * 3 + c] * 3;
          for (var a = 0; a < 3; a++) {
            var x = pos[v + a];
            if (x < tb[t * 6 + a]) tb[t * 6 + a] = x;
            if (x > tb[t * 6 + 3 + a]) tb[t * 6 + 3 + a] = x;
          }
        }
        for (var b = 0; b < 3; b++) {
          cent[t * 3 + b] = (tb[t * 6 + b] + tb[t * 6 + 3 + b]) / 2;
          if (tb[t * 6 + b] < box[b]) box[b] = tb[t * 6 + b];
          if (tb[t * 6 + 3 + b] > box[3 + b]) box[3 + b] = tb[t * 6 + 3 + b];
        }
      }
      var order = new Int32Array(n);
      for (var o = 0; o < n; o++) order[o] = o;
      var nb = []; var nl = []; var nr = []; var ns = []; var nc = [];
      function build(start, end) {
        var id = nl.length;
        nl.push(-1); nr.push(-1); ns.push(start); nc.push(end - start);
        var lo = [Infinity, Infinity, Infinity]; var hi = [-Infinity, -Infinity, -Infinity];
        var clo = [Infinity, Infinity, Infinity]; var chi = [-Infinity, -Infinity, -Infinity];
        for (var i = start; i < end; i++) {
          var tt = order[i];
          for (var q = 0; q < 3; q++) {
            if (tb[tt * 6 + q] < lo[q]) lo[q] = tb[tt * 6 + q];
            if (tb[tt * 6 + 3 + q] > hi[q]) hi[q] = tb[tt * 6 + 3 + q];
            var cc = cent[tt * 3 + q];
            if (cc < clo[q]) clo[q] = cc;
            if (cc > chi[q]) chi[q] = cc;
          }
        }
        nb.push(lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]);
        if (end - start > LEAF) {
          var ex = [chi[0] - clo[0], chi[1] - clo[1], chi[2] - clo[2]];
          var axis = ex[0] >= ex[1] && ex[0] >= ex[2] ? 0 : (ex[1] >= ex[2] ? 1 : 2);
          if (ex[axis] > 0) {
            var mid = (start + end) >> 1;
            nthElement(order, cent, axis, start, end - 1, mid);
            var left = build(start, mid); var right = build(mid, end);
            nl[id] = left; nr[id] = right;
          }
        }
        return id;
      }
      if (n) build(0, n);
      // Area and volume give a ceiling on how deep any point can lie inside a closed body (about 3V/A, exact for a slab):
      // a depth beyond it means that the mesh is not closed there and the parity misled, so it is not taken.
      var area = 0; var vol = 0;
      for (var f = 0; f < n; f++) {
        var p0 = idx[f * 3] * 3; var p1 = idx[f * 3 + 1] * 3; var p2 = idx[f * 3 + 2] * 3;
        var ux = pos[p1] - pos[p0]; var uy = pos[p1 + 1] - pos[p0 + 1]; var uz = pos[p1 + 2] - pos[p0 + 2];
        var wx = pos[p2] - pos[p0]; var wy = pos[p2 + 1] - pos[p0 + 1]; var wz = pos[p2 + 2] - pos[p0 + 2];
        var cx = uy * wz - uz * wy; var cy = uz * wx - ux * wz; var cz = ux * wy - uy * wx;
        area += Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
        vol += (pos[p0] * (pos[p1 + 1] * pos[p2 + 2] - pos[p1 + 2] * pos[p2 + 1]) - pos[p0 + 1] * (pos[p1] * pos[p2 + 2] - pos[p1 + 2] * pos[p2]) + pos[p0 + 2] * (pos[p1] * pos[p2 + 1] - pos[p1 + 1] * pos[p2])) / 6;
      }
      var maxDepth = area > 0 ? 3 * Math.abs(vol) / area : 0;
      return { pos: pos, idx: idx, n: n, tb: tb, box: box, order: order, nb: nb, nl: nl, nr: nr, ns: ns, nc: nc, area: area, volume: Math.abs(vol), maxDepth: maxDepth, sign: vol < 0 ? -1 : 1, axes: null };
    }
    /** An element: an id, its parts and the box around them. @param {any} id @param {any[]} parts */
    function element(id, parts) {
      var box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      var kept = [];
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i].n) continue;
        kept.push(parts[i]);
        for (var a = 0; a < 3; a++) { if (parts[i].box[a] < box[a]) box[a] = parts[i].box[a]; if (parts[i].box[3 + a] > box[3 + a]) box[3 + a] = parts[i].box[3 + a]; }
      }
      return { id: id, parts: kept, box: box };
    }

    // ---------------------------------------------------------------------------------------------- geometry
    function boxesOverlap(a, ai, b, bi, margin) {
      return a[ai] - margin <= b[bi + 3] && b[bi] - margin <= a[ai + 3] && a[ai + 1] - margin <= b[bi + 4] && b[bi + 1] - margin <= a[ai + 4] && a[ai + 2] - margin <= b[bi + 5] && b[bi + 2] - margin <= a[ai + 5];
    }
    function boxDistance(a, ai, b, bi) {
      var s = 0;
      for (var k = 0; k < 3; k++) {
        var d = Math.max(0, a[ai + k] - b[bi + 3 + k], b[bi + k] - a[ai + 3 + k]);
        s += d * d;
      }
      return Math.sqrt(s);
    }
    function pointBoxDistance(p, b, bi) {
      var s = 0;
      for (var k = 0; k < 3; k++) { var d = Math.max(0, b[bi + k] - p[k], p[k] - b[bi + 3 + k]); s += d * d; }
      return Math.sqrt(s);
    }
    function vert(P, t, c) { var v = P.idx[t * 3 + c] * 3; return [P.pos[v], P.pos[v + 1], P.pos[v + 2]]; }
    /**
     * Where a segment from o along d (t in [0, tmax]) meets a triangle (Möller and Trumbore). The edge flag says the hit is so
     * close to the triangle's border that the parity of a ray through it can not be trusted.
     */
    function rayTriangle(o, d, P, t, tmax, hit) {
      var a = vert(P, t, 0); var b = vert(P, t, 1); var c = vert(P, t, 2);
      var e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; var e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      var pv = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
      var det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2];
      var scale = Math.sqrt((e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]) * (e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]));
      if (Math.abs(det) <= 1e-12 * scale) return false;
      var inv = 1 / det;
      var tv = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
      var u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) * inv;
      if (u < -1e-9 || u > 1 + 1e-9) return false;
      var qv = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
      var v = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) * inv;
      if (v < -1e-9 || u + v > 1 + 1e-9) return false;
      var tt = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) * inv;
      if (tt <= 1e-12 || tt > tmax) return false;
      hit.t = tt;
      hit.edge = u < 1e-7 || v < 1e-7 || u + v > 1 - 1e-7;
      return true;
    }
    function segmentHitsBox(o, d, tmax, b, bi) {
      var t0 = 0; var t1 = tmax;
      for (var k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-300) { if (o[k] < b[bi + k] - 1e-9 || o[k] > b[bi + 3 + k] + 1e-9) return false; continue; }
        var ta = (b[bi + k] - o[k]) / d[k]; var tb2 = (b[bi + 3 + k] - o[k]) / d[k];
        if (ta > tb2) { var x = ta; ta = tb2; tb2 = x; }
        if (ta > t0) t0 = ta;
        if (tb2 < t1) t1 = tb2;
        if (t0 > t1 + 1e-12) return false;
      }
      return true;
    }
    /** The parameters where a segment crosses a part's surface, sorted, and whether any crossing grazed an edge. */
    function crossings(o, d, tmax, P) {
      var ts = []; var grazed = false;
      if (!P.n || !segmentHitsBox(o, d, tmax, P.nb, 0)) return { ts: ts, grazed: false };
      var stack = [0]; var hit = { t: 0, edge: false };
      while (stack.length) {
        var nd = stack.pop();
        if (!segmentHitsBox(o, d, tmax, P.nb, nd * 6)) continue;
        if (P.nl[nd] < 0) {
          for (var i = P.ns[nd]; i < P.ns[nd] + P.nc[nd]; i++) {
            if (rayTriangle(o, d, P, P.order[i], tmax, hit)) { ts.push(hit.t); if (hit.edge) grazed = true; }
          }
        } else { stack.push(P.nl[nd], P.nr[nd]); }
      }
      ts.sort(function (x, y) { return x - y; });
      var merged = [];
      for (var j = 0; j < ts.length; j++) if (!merged.length || ts[j] - merged[merged.length - 1] > 1e-9 * Math.max(1, tmax)) merged.push(ts[j]);
      return { ts: merged, grazed: grazed };
    }
    /**
     * Whether a point is inside a part: every ray in six directions that does not graze an edge must cross the surface an odd
     * number of times, and at least three must be clean. On a closed mesh they always agree; where a mesh is open, a ray out
     * through the gap disagrees, and the point counts as outside, so that an imperfect mesh gives no clash rather than a false one.
     */
    function insidePart(p, P) {
      if (!P.n || pointBoxDistance(p, P.box, 0) > 0) return false;
      var len = 0;
      for (var k = 0; k < 3; k++) len = Math.max(len, Math.abs(P.box[3 + k] - P.box[k]));
      len = len * 2 + 1;
      var clean = 0;
      for (var r = 0; r < RAYS.length; r++) {
        var c = crossings(p, RAYS[r], len, P);
        if (c.grazed) continue;
        if (c.ts.length % 2 === 0) return false;
        clean++;
      }
      return clean >= 3;
    }
    /** A depth that a closed part of this size can have; anything deeper is an artefact of an open mesh. */
    function plausible(d, P, margin) { return d <= P.maxDepth * 1.05 + margin + 1e-9; }
    function closestOnTriangle(p, a, b, c) {
      var ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; var ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; var ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
      var d1 = ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]; var d2 = ac[0] * ap[0] + ac[1] * ap[1] + ac[2] * ap[2];
      if (d1 <= 0 && d2 <= 0) return a;
      var bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]];
      var d3 = ab[0] * bp[0] + ab[1] * bp[1] + ab[2] * bp[2]; var d4 = ac[0] * bp[0] + ac[1] * bp[1] + ac[2] * bp[2];
      if (d3 >= 0 && d4 <= d3) return b;
      var vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { var v1 = d1 / (d1 - d3); return [a[0] + v1 * ab[0], a[1] + v1 * ab[1], a[2] + v1 * ab[2]]; }
      var cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
      var d5 = ab[0] * cp[0] + ab[1] * cp[1] + ab[2] * cp[2]; var d6 = ac[0] * cp[0] + ac[1] * cp[1] + ac[2] * cp[2];
      if (d6 >= 0 && d5 <= d6) return c;
      var vb = d5 * d2 - d1 * d6;
      if (vb <= 0 && d2 >= 0 && d6 <= 0) { var w1 = d2 / (d2 - d6); return [a[0] + w1 * ac[0], a[1] + w1 * ac[1], a[2] + w1 * ac[2]]; }
      var va = d3 * d6 - d5 * d4;
      if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { var w2 = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [b[0] + w2 * (c[0] - b[0]), b[1] + w2 * (c[1] - b[1]), b[2] + w2 * (c[2] - b[2])]; }
      var denom = 1 / (va + vb + vc); var v = vb * denom; var w = vc * denom;
      return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
    }
    /** The distance from a point to a part's surface, searched through the box tree. */
    function distanceToPart(p, P, best) {
      var d = best === undefined ? Infinity : best;
      if (!P.n) return d;
      var stack = [0];
      while (stack.length) {
        var nd = stack.pop();
        if (pointBoxDistance(p, P.nb, nd * 6) >= d) continue;
        if (P.nl[nd] < 0) {
          for (var i = P.ns[nd]; i < P.ns[nd] + P.nc[nd]; i++) {
            var t = P.order[i];
            var q = closestOnTriangle(p, vert(P, t, 0), vert(P, t, 1), vert(P, t, 2));
            var dd = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
            if (dd < d) d = dd;
          }
        } else {
          var l = P.nl[nd]; var r = P.nr[nd];
          var dl = pointBoxDistance(p, P.nb, l * 6); var dr = pointBoxDistance(p, P.nb, r * 6);
          if (dl < dr) stack.push(r, l); else stack.push(l, r);
        }
      }
      return d;
    }
    function segmentSegment(p1, q1, p2, q2) {
      var d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]]; var d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]]; var r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
      var a = d1[0] * d1[0] + d1[1] * d1[1] + d1[2] * d1[2]; var e = d2[0] * d2[0] + d2[1] * d2[1] + d2[2] * d2[2]; var f = d2[0] * r[0] + d2[1] * r[1] + d2[2] * r[2];
      var s; var t;
      if (a <= 1e-24 && e <= 1e-24) { s = 0; t = 0; } else if (a <= 1e-24) { s = 0; t = Math.min(1, Math.max(0, f / e)); } else {
        var c = d1[0] * r[0] + d1[1] * r[1] + d1[2] * r[2];
        if (e <= 1e-24) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else {
          var b = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2]; var den = a * e - b * b;
          s = den > 1e-24 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
          t = (b * s + f) / e;
          if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
        }
      }
      var c1 = [p1[0] + d1[0] * s, p1[1] + d1[1] * s, p1[2] + d1[2] * s]; var c2 = [p2[0] + d2[0] * t, p2[1] + d2[1] * t, p2[2] + d2[2] * t];
      return { d: Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]), p: [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, (c1[2] + c2[2]) / 2] };
    }
    /** The distance between two triangles that do not cross: the nearest of their corners to the other and of their edges. */
    function triangleDistance(A, s, B, t) {
      var a = [vert(A, s, 0), vert(A, s, 1), vert(A, s, 2)]; var b = [vert(B, t, 0), vert(B, t, 1), vert(B, t, 2)];
      var best = { d: Infinity, p: null };
      for (var i = 0; i < 3; i++) {
        var q = closestOnTriangle(a[i], b[0], b[1], b[2]); var d = Math.hypot(a[i][0] - q[0], a[i][1] - q[1], a[i][2] - q[2]);
        if (d < best.d) best = { d: d, p: [(a[i][0] + q[0]) / 2, (a[i][1] + q[1]) / 2, (a[i][2] + q[2]) / 2] };
        var q2 = closestOnTriangle(b[i], a[0], a[1], a[2]); var d2 = Math.hypot(b[i][0] - q2[0], b[i][1] - q2[1], b[i][2] - q2[2]);
        if (d2 < best.d) best = { d: d2, p: [(b[i][0] + q2[0]) / 2, (b[i][1] + q2[1]) / 2, (b[i][2] + q2[2]) / 2] };
      }
      for (var x = 0; x < 3; x++) for (var y = 0; y < 3; y++) {
        var ss = segmentSegment(a[x], a[(x + 1) % 3], b[y], b[(y + 1) % 3]);
        if (ss.d < best.d) best = ss;
      }
      return best;
    }

    // ---------------------------------------------------------------------------------------------- one pair
    /** Triangles of a part whose boxes come within a margin of a box. */
    function trianglesNear(P, box, margin) {
      var out = [];
      if (!P.n || !boxesOverlap(P.nb, 0, box, 0, margin)) return out;
      var stack = [0];
      while (stack.length) {
        var nd = stack.pop();
        if (!boxesOverlap(P.nb, nd * 6, box, 0, margin)) continue;
        if (P.nl[nd] < 0) {
          for (var i = P.ns[nd]; i < P.ns[nd] + P.nc[nd]; i++) { var t = P.order[i]; if (boxesOverlap(P.tb, t * 6, box, 0, margin)) out.push(t); }
        } else { stack.push(P.nl[nd], P.nr[nd]); }
      }
      return out;
    }
    /**
     * How far element A reaches into element B: the largest distance to B's surface of A's corners inside B and of the middles of
     * the stretches of A's edges that run inside B, part by part. Returns the depth, the point that gave it, and whether any edge
     * of A crossed B's surface.
     */
    function reach(A, B, margin) {
      var best = { depth: 0, point: null, crossed: false, inside: false };
      for (var pa = 0; pa < A.parts.length; pa++) {
        var P = A.parts[pa];
        var tris = trianglesNear(P, B.box, margin);
        if (!tris.length) continue;
        var seenV = {}; var seenE = {};
        for (var k = 0; k < tris.length; k++) {
          var t = tris[k];
          for (var c = 0; c < 3; c++) {
            var vi = P.idx[t * 3 + c]; var vj = P.idx[t * 3 + (c + 1) % 3];
            var key = vi < vj ? vi + ',' + vj : vj + ',' + vi;
            var p = vert(P, t, c);
            if (!seenV[vi]) {
              seenV[vi] = true;
              for (var pb = 0; pb < B.parts.length; pb++) {
                if (insidePart(p, B.parts[pb])) {
                  var dv = distanceToPart(p, B.parts[pb]);
                  if (!plausible(dv, B.parts[pb], margin)) continue;
                  best.inside = true;
                  if (dv > best.depth) { best.depth = dv; best.point = p; }
                }
              }
            }
            if (seenE[key]) continue;
            seenE[key] = true;
            var q = vert(P, t, (c + 1) % 3);
            var d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
            for (var pb2 = 0; pb2 < B.parts.length; pb2++) {
              var Q = B.parts[pb2];
              if (!boxesOverlap([Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])], 0, Q.box, 0, margin)) continue;
              var cr = crossings(p, d, 1, Q);
              if (!cr.ts.length) continue;
              best.crossed = true;
              var ins = insidePart(p, Q);
              var prev = 0;
              for (var x = 0; x <= cr.ts.length; x++) {
                var next = x < cr.ts.length ? cr.ts[x] : 1;
                if (ins && next - prev > 1e-9) {
                  var m = (prev + next) / 2; var mp = [p[0] + d[0] * m, p[1] + d[1] * m, p[2] + d[2] * m];
                  // The parity along the edge is checked again at the middle, where an open mesh shows itself.
                  if (insidePart(mp, Q)) {
                    var dm = distanceToPart(mp, Q);
                    if (plausible(dm, Q, margin) && dm > best.depth) { best.depth = dm; best.point = mp; }
                  }
                }
                ins = !ins; prev = next;
              }
            }
          }
        }
      }
      return best;
    }
    /** The directions of a part's faces, a pair of opposite sides once, those of the largest area first; at most 16. */
    function faceAxes(P) {
      if (P.axes) return P.axes;
      var seen = {}; var list = [];
      for (var t = 0; t < P.n; t++) {
        var m = normalOf(P, t);
        if (!m) continue;
        var s = m[0] > 1e-6 || (Math.abs(m[0]) <= 1e-6 && (m[1] > 1e-6 || (Math.abs(m[1]) <= 1e-6 && m[2] > 0))) ? 1 : -1;
        var key = Math.round(m[0] * s * 1e4) + ',' + Math.round(m[1] * s * 1e4) + ',' + Math.round(m[2] * s * 1e4);
        if (!seen[key]) { seen[key] = { d: [m[0] * s, m[1] * s, m[2] * s], area: 0 }; list.push(seen[key]); }
        seen[key].area += m[3];
      }
      list.sort(function (x, y) { return y.area - x.area; });
      P.axes = list.slice(0, 16).map(function (x) { return x.d; });
      return P.axes;
    }
    /** A triangle's unit normal, out of the body, and its area; null when it has none. */
    function normalOf(P, t) {
      var a = vert(P, t, 0); var b = vert(P, t, 1); var c = vert(P, t, 2);
      var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; var w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      var x = u[1] * w[2] - u[2] * w[1]; var y = u[2] * w[0] - u[0] * w[2]; var z = u[0] * w[1] - u[1] * w[0];
      var l = Math.sqrt(x * x + y * y + z * z);
      return l > 1e-14 ? [x / l * P.sign, y / l * P.sign, z / l * P.sign, l / 2] : null;
    }
    /** How far two parts overlap in the direction, among their faces', where they overlap the least; at or below `enough` it stops. */
    function leastOverlap(P, Q, enough) {
      var least = Infinity; var k;
      for (k = 0; k < 3; k++) least = Math.min(least, Math.min(P.box[3 + k], Q.box[3 + k]) - Math.max(P.box[k], Q.box[k]));
      if (least <= enough) return least;
      var axes = faceAxes(P).concat(faceAxes(Q));
      var span = function (R, d) {
        var lo = Infinity; var hi = -Infinity;
        for (var i = 0; i < R.idx.length; i++) { var v = R.idx[i] * 3; var x = R.pos[v] * d[0] + R.pos[v + 1] * d[1] + R.pos[v + 2] * d[2]; if (x < lo) lo = x; if (x > hi) hi = x; }
        return [lo, hi];
      };
      for (k = 0; k < axes.length && least > enough; k++) {
        var d = axes[k];
        if (Math.abs(d[0]) > 0.999999 || Math.abs(d[1]) > 0.999999 || Math.abs(d[2]) > 0.999999) continue;
        var p = span(P, d); var q = span(Q, d);
        least = Math.min(least, Math.min(p[1], q[1]) - Math.max(p[0], q[0]));
      }
      return least;
    }
    /** The pairs of parts that a plane along one of their faces does not keep apart. A pair left out overlaps by the tolerance at most. */
    function meetingParts(A, B, tol) {
      var out = [];
      for (var i = 0; i < A.parts.length; i++) for (var j = 0; j < B.parts.length; j++) {
        var least = leastOverlap(A.parts[i], B.parts[j], tol);
        if (least > tol) out.push({ P: A.parts[i], Q: B.parts[j], least: least });
      }
      return out;
    }
    /** What of a triangle lies in a box: the corners of the polygon. */
    function clipToBox(P, t, box) {
      var poly = [vert(P, t, 0), vert(P, t, 1), vert(P, t, 2)];
      for (var k = 0; k < 6 && poly.length; k++) {
        var a = k % 3; var s = k < 3 ? 1 : -1; var lim = box[k] * s; var out = [];
        for (var i = 0; i < poly.length; i++) {
          var p = poly[i]; var q = poly[(i + 1) % poly.length]; var dp = p[a] * s - lim; var dq = q[a] * s - lim;
          if (dp >= 0) out.push(p);
          if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) { var f = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]); }
        }
        poly = out;
      }
      return poly;
    }
    /**
     * The planes that have all of a part in the box on their inner side: a face in the box with none of the surface there beyond it.
     * Each is [nx, ny, nz, offset], so that offset - n·x is how far inside a point is. Null when the box holds too many triangles.
     */
    function supports(P, box) {
      var tris = trianglesNear(P, box, 0);
      if (tris.length > 24) return null;
      var pts = []; var faces = []; var i;
      for (i = 0; i < tris.length; i++) {
        var poly = clipToBox(P, tris[i], box);
        for (var c = 0; c < poly.length; c++) pts.push(poly[c]);
        var m = poly.length > 2 ? normalOf(P, tris[i]) : null;
        if (m) { var a = vert(P, tris[i], 0); faces.push([m[0], m[1], m[2], m[0] * a[0] + m[1] * a[1] + m[2] * a[2]]); }
      }
      var out = [];
      for (i = 0; i < faces.length; i++) {
        var f = faces[i]; var ok = true;
        for (var o = 0; o < out.length && ok; o++) if (Math.abs(out[o][0] - f[0]) + Math.abs(out[o][1] - f[1]) + Math.abs(out[o][2] - f[2]) + Math.abs(out[o][3] - f[3]) < 1e-7) ok = false;
        for (var j = 0; j < pts.length && ok; j++) if (f[0] * pts[j][0] + f[1] * pts[j][1] + f[2] * pts[j][2] - f[3] > 1e-6) ok = false;
        if (ok) out.push(f);
      }
      return out;
    }
    /** The most boxes looked at for one pair of parts. */
    var LOOKS = 200;
    /**
     * The common body of two parts whose surfaces need not cross: the point in both that lies the farthest from both surfaces, and twice
     * that distance as the depth. The common box is halved over and over, the most promising half first. How far inside a point is
     * changes no faster than the point moves, so a box where even that is not enough is left; so is one that a face of each part keeps
     * apart, which is what rids of faces that only touch. Null when nothing thicker than the tolerance is in both.
     * @param {any} P @param {any} Q @param {number} tol @param {number} least the most the depth can be (leastOverlap)
     * @param {number} [known] a depth had already: only a deeper one is searched for
     * @returns {{depth: number, point: number[]}|null}
     */
    function common(P, Q, tol, least, known) {
      var need = Math.max(tol, known || 0) / 2; var best = 0; var point = null; var looks = 0; var after = 0;
      if (Math.min(P.maxDepth, Q.maxDepth) * 1.05 + 1e-9 <= need) return null;
      var inside = function (p) {
        if (!insidePart(p, P) || !insidePart(p, Q)) return -1;
        var d = Math.min(distanceToPart(p, P), distanceToPart(p, Q));
        return plausible(d, P, 0) && plausible(d, Q, 0) ? d : -1;
      };
      var take = function (p) { var d = inside(p); if (d > best && d > need) { best = d; point = p; } return d; };
      var root = [];
      for (var k = 0; k < 3; k++) { root[k] = Math.max(P.box[k], Q.box[k]); root[3 + k] = Math.min(P.box[3 + k], Q.box[3 + k]); }
      var heap = [{ b: root, top: Infinity }];
      // First the likeliest places: just inside the middle of what each face has in the common box.
      var faces = [P, Q];
      for (var w = 0; w < 2 && !best; w++) {
        var near = trianglesNear(faces[w], root, 0);
        for (var y = 0; y < near.length && y < 100 && !best; y++) {
          var poly = clipToBox(faces[w], near[y], root); var m = poly.length > 2 ? normalOf(faces[w], near[y]) : null;
          if (!m) continue;
          var mid3 = [0, 0, 0];
          for (var x = 0; x < poly.length; x++) for (var z = 0; z < 3; z++) mid3[z] += poly[x][z] / poly.length;
          take([mid3[0] - m[0] * need * 1.1, mid3[1] - m[1] * need * 1.1, mid3[2] - m[2] * need * 1.1]);
        }
      }
      // From a point in both, the middle of the way between the nearest surfaces along each face's direction, over again while it gains: at once
      // the middle of a common body whose sides are at right angles.
      var axes = null;
      var settle = function () {
        if (!point || best * 2 >= least * 0.98) return;
        axes = axes || faceAxes(P).slice(0, 3).concat(faceAxes(Q).slice(0, 3)); var far = 1;
        for (var r = 0; r < 3; r++) far += Math.max(P.box[3 + r], Q.box[3 + r]) - Math.min(P.box[r], Q.box[r]);
        for (var turn = 0; turn < 4; turn++) {
          var p = point.slice(); var was = best;
          for (var v = 0; v < axes.length; v++) {
            var d = axes[v]; var back = [-d[0], -d[1], -d[2]]; var way = [d, back].map(function (u) { var one = crossings(p, u, far, P).ts; var two = crossings(p, u, far, Q).ts; return Math.min(one.length ? one[0] : Infinity, two.length ? two[0] : Infinity); });
            if (way[0] < Infinity && way[1] < Infinity) { var by = (way[0] - way[1]) / 2; p = [p[0] + d[0] * by, p[1] + d[1] * by, p[2] + d[2] * by]; }
          }
          take(p);
          if (best <= was * 1.01) return;
        }
      };
      settle();
      while (heap.length && looks < LOOKS) {
        var cell = heap.pop();
        if (cell.top <= Math.max(need, best * 1.02) || best * 2 >= least * 0.98) break;
        if (best && ++after > 40) break;
        looks++;
        var b = cell.b; var e = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
        var c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
        var h = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]) / 2;
        // How far inside both the centre is, or how far outside one of them, bounds the whole box.
        var ip = insidePart(c, P); var dp = distanceToPart(c, P);
        if (!ip && dp >= h - need) continue;
        var iq = insidePart(c, Q); var dq = distanceToPart(c, Q);
        var top = Math.min(ip ? dp : -dp, iq ? dq : -dq) + h;
        if (ip && iq) { var at = Math.min(dp, dq); if (at > best && at > need && plausible(at, P, 0) && plausible(at, Q, 0)) { best = at; point = c; } }
        if (top <= Math.max(need, best * 1.02)) continue;
        var sp = supports(P, b); var sq = sp && sp.length ? supports(Q, b) : null;
        if (sp && sq) {
          var pull = null;
          for (var i = 0; i < sp.length; i++) for (var j = 0; j < sq.length; j++) {
            var f = sp[i]; var g = sq[j]; var most = 0;
            for (var a = 0; a < 3; a++) { var n = -(f[a] + g[a]); most += n * (n > 0 ? b[3 + a] : b[a]); }
            most = (most + f[3] + g[3]) / 2;
            if (most < top) { top = most; if (f[0] * g[0] + f[1] * g[1] + f[2] * g[2] < -0.9) pull = [f, g]; }
          }
          if (top <= Math.max(need, best * 1.02)) continue;
          // Between two faces turned against each other the middle is the best there is, however thin the common body.
          if (pull) {
            var hp = pull[0][3] - pull[0][0] * c[0] - pull[0][1] * c[1] - pull[0][2] * c[2]; var hq = pull[1][3] - pull[1][0] * c[0] - pull[1][1] * c[1] - pull[1][2] * c[2];
            var s = (hq - hp) / 2;
            take([c[0] - pull[0][0] * s, c[1] - pull[0][1] * s, c[2] - pull[0][2] * s]);
          }
        }
        var axis = e[0] >= e[1] && e[0] >= e[2] ? 0 : (e[1] >= e[2] ? 1 : 2);
        var lo = b.slice(); var hi = b.slice(); lo[3 + axis] = c[axis]; hi[axis] = c[axis];
        // The heap is a sorted list, the best last.
        var from = 0; var to = heap.length;
        while (from < to) { var mid = (from + to) >> 1; if (heap[mid].top < top) from = mid + 1; else to = mid; }
        heap.splice(from, 0, { b: lo, top: top }, { b: hi, top: top });
      }
      settle();
      // Within two per cent of the most it can be it is that.
      return point ? { depth: best * 2 >= least * 0.98 ? least : best * 2, point: point } : null;
    }
    /** The deepest common body of the pairs of parts, when it is deeper than `known`; null when none is. @param {any[]} meets @param {number} tol @param {number} known */
    function commonOf(meets, tol, known) {
      var best = null; var had = known;
      for (var i = 0; i < meets.length; i++) {
        if (meets[i].least <= Math.max(tol, had * 1.001)) continue;
        var c = common(meets[i].P, meets[i].Q, tol, meets[i].least, had); if (c && c.depth > had) { best = c; had = c.depth; }
      }
      return best;
    }
    /** How deep two elements go into each other: {depth, point, contained}; the depth is 0 when it is not over the tolerance. @param {any} margin reach's */
    function depthOf(A, B, meets, tol, margin) {
      var ab = reach(A, B, margin); var ba = reach(B, A, margin); var r = ab.depth >= ba.depth ? ab : ba;
      var over = r.depth > tol; var contained = over && !ab.crossed && !ba.crossed;
      var c = commonOf(meets, tol, over ? r.depth : 0);
      return c ? { depth: c.depth, point: c.point, contained: contained } : { depth: over ? r.depth : 0, point: r.point, contained: contained };
    }
    /** The smallest distance between two elements' surfaces, stopping early below a limit. */
    function surfaceDistance(A, B, limit) {
      var best = { d: Infinity, p: null };
      for (var i = 0; i < A.parts.length; i++) for (var j = 0; j < B.parts.length; j++) {
        var P = A.parts[i]; var Q = B.parts[j];
        if (boxDistance(P.box, 0, Q.box, 0) >= Math.min(best.d, limit)) continue;
        var stack = [[0, 0]];
        while (stack.length) {
          var pr = stack.pop(); var na = pr[0]; var nb2 = pr[1];
          if (boxDistance(P.nb, na * 6, Q.nb, nb2 * 6) >= Math.min(best.d, limit)) continue;
          var la = P.nl[na] < 0; var lb = Q.nl[nb2] < 0;
          if (la && lb) {
            for (var x = P.ns[na]; x < P.ns[na] + P.nc[na]; x++) for (var y = Q.ns[nb2]; y < Q.ns[nb2] + Q.nc[nb2]; y++) {
              var td = triangleDistance(P, P.order[x], Q, Q.order[y]);
              if (td.d < best.d) best = td;
            }
          } else if (lb || (!la && P.nc[na] >= Q.nc[nb2])) { stack.push([P.nl[na], nb2], [P.nr[na], nb2]); } else { stack.push([na, Q.nl[nb2]], [na, Q.nr[nb2]]); }
        }
      }
      return best;
    }
    /** The smallest area two faces share for their elements to touch: one square centimetre. */
    var LEAST_TOUCH = 1e-4;
    /** Two triangles' common polygon in the plane of the first, whose normal is n: its area and its middle, or null. */
    function shared(P, s, Q, t, n) {
      var o = vert(P, s, 0); var e = vert(P, s, 1); var i; var k;
      var u = [e[0] - o[0], e[1] - o[1], e[2] - o[2]]; var ul = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
      if (!(ul > 0)) return null;
      for (k = 0; k < 3; k++) u[k] /= ul;
      var w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      var flat = function (p) { var d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; return [d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * w[0] + d[1] * w[1] + d[2] * w[2]]; };
      var turn = function (l) { return (l[1][0] - l[0][0]) * (l[2][1] - l[0][1]) - (l[1][1] - l[0][1]) * (l[2][0] - l[0][0]); };
      var a = [flat(o), flat(e), flat(vert(P, s, 2))]; var poly = [flat(vert(Q, t, 0)), flat(vert(Q, t, 1)), flat(vert(Q, t, 2))];
      if (turn(a) < 0) a.reverse();
      for (i = 0; i < 3 && poly.length; i++) {
        var p = a[i]; var q = a[(i + 1) % 3]; var out = [];
        var side = function (x) { return (q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]); };
        for (var j = 0; j < poly.length; j++) {
          var x = poly[j]; var y = poly[(j + 1) % poly.length]; var dx = side(x); var dy = side(y);
          if (dx >= 0) out.push(x);
          if ((dx > 0 && dy < 0) || (dx < 0 && dy > 0)) { var f = dx / (dx - dy); out.push([x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f]); }
        }
        poly = out;
      }
      var area = 0; var mx = 0; var my = 0;
      for (i = 1; i + 1 < poly.length; i++) {
        var r = Math.abs(turn([poly[0], poly[i], poly[i + 1]])) / 2;
        area += r; mx += r * (poly[0][0] + poly[i][0] + poly[i + 1][0]) / 3; my += r * (poly[0][1] + poly[i][1] + poly[i + 1][1]) / 3;
      }
      if (!(area > 0)) return null;
      mx /= area; my /= area;
      return { area: area, point: [o[0] + u[0] * mx + w[0] * my, o[1] + u[1] * mx + w[1] * my, o[2] + u[2] * mx + w[2] * my] };
    }
    /**
     * Where two elements lie against each other: the area of the faces turned against each other with at most `reach` between their
     * planes, and the area's middle. Null when it is less than a square centimetre.
     * @param {any} A @param {any} B @param {number} reach metres @returns {{kind: string, area: number, point: number[]}|null}
     */
    function contact(A, B, reach) {
      var area = 0; var sum = [0, 0, 0]; var k;
      for (var i = 0; i < A.parts.length; i++) for (var j = 0; j < B.parts.length; j++) {
        var P = A.parts[i]; var Q = B.parts[j];
        var stack = boxDistance(P.box, 0, Q.box, 0) > reach ? [] : [[0, 0]];
        while (stack.length) {
          var pr = stack.pop(); var na = pr[0]; var nb2 = pr[1];
          if (boxDistance(P.nb, na * 6, Q.nb, nb2 * 6) > reach) continue;
          var la = P.nl[na] < 0; var lb = Q.nl[nb2] < 0;
          if (!la || !lb) { if (lb || (!la && P.nc[na] >= Q.nc[nb2])) stack.push([P.nl[na], nb2], [P.nr[na], nb2]); else stack.push([na, Q.nl[nb2]], [na, Q.nr[nb2]]); continue; }
          for (var x = P.ns[na]; x < P.ns[na] + P.nc[na]; x++) {
            var n = normalOf(P, P.order[x]);
            if (!n) continue;
            var o = vert(P, P.order[x], 0);
            for (var y = Q.ns[nb2]; y < Q.ns[nb2] + Q.nc[nb2]; y++) {
              var m = normalOf(Q, Q.order[y]);
              if (!m || n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > -0.9999) continue;
              var far = 0;
              for (k = 0; k < 3; k++) { var v = vert(Q, Q.order[y], k); far = Math.max(far, Math.abs(n[0] * (v[0] - o[0]) + n[1] * (v[1] - o[1]) + n[2] * (v[2] - o[2]))); }
              // A large face a little askew is let through by its angle alone, so its corners have to be near too.
              if (far > reach * 1.5) continue;
              var got = shared(P, P.order[x], Q, Q.order[y], n);
              if (got) { area += got.area; for (k = 0; k < 3; k++) sum[k] += got.area * got.point[k]; }
            }
          }
        }
      }
      return area >= LEAST_TOUCH ? { kind: 'touch', area: area, point: [sum[0] / area, sum[1] / area, sum[2] / area] } : null;
    }
    function centre(A, B) {
      var b = [Math.max(A.box[0], B.box[0]), Math.max(A.box[1], B.box[1]), Math.max(A.box[2], B.box[2]), Math.min(A.box[3], B.box[3]), Math.min(A.box[4], B.box[4]), Math.min(A.box[5], B.box[5])];
      return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    }
    /**
     * One pair. @param {any} A @param {any} B @param {{mode?: string, tolerance?: number, clearance?: number}} options
     * @returns {{kind: string, depth?: number, distance?: number, point: number[]}|null}
     */
    function pair(A, B, options) {
      var mode = options.mode || 'intersection';
      var tol = options.tolerance === undefined ? 0.002 : options.tolerance;
      if (mode === 'clearance') {
        var clear = options.clearance === undefined ? 0.05 : options.clearance;
        var close = meetingParts(A, B, tol);
        if (close.length) {
          var deep = depthOf(A, B, close, tol, 1e-9);
          if (deep.depth > tol) return { kind: 'intersection', depth: deep.depth, distance: 0, point: deep.point || centre(A, B) };
        }
        var sd = surfaceDistance(A, B, clear);
        return sd.d < clear ? { kind: 'clearance', distance: sd.d, point: sd.p || centre(A, B) } : null;
      }
      var meets = meetingParts(A, B, tol);
      if (!meets.length) return null;
      var r = depthOf(A, B, meets, tol, tol);
      return r.depth > tol ? { kind: r.contained ? 'contained' : 'intersection', depth: r.depth, point: r.point || centre(A, B) } : null;
    }

    // ---------------------------------------------------------------------------------------------- all pairs
    /**
     * The pairs of set A against set B whose boxes come within the margin (sort and sweep along x). When an element is in both
     * sets, each pair is checked once; an element is never checked against itself. With `across` only elements of different models
     * (files) make a pair.
     */
    function candidates(setA, setB, margin, across) {
      var items = [];
      for (var i = 0; i < setA.length; i++) items.push({ e: setA[i], s: 1 });
      for (var j = 0; j < setB.length; j++) items.push({ e: setB[j], s: 2 });
      items.sort(function (x, y) { return x.e.box[0] - y.e.box[0]; });
      var active = []; var out = []; var seen = {};
      for (var k = 0; k < items.length; k++) {
        var it = items[k];
        var keep = [];
        for (var a = 0; a < active.length; a++) {
          var other = active[a];
          if (other.e.box[3] + margin < it.e.box[0]) continue;
          keep.push(other);
          if (other.s === it.s || other.e.key === it.e.key || (across && other.e.model === it.e.model)) continue;
          if (!boxesOverlap(other.e.box, 0, it.e.box, 0, margin)) continue;
          var A = other.s === 1 ? other.e : it.e; var B = other.s === 1 ? it.e : other.e;
          var key = A.key < B.key ? A.key + '|' + B.key : B.key + '|' + A.key;
          if (seen[key]) continue;
          seen[key] = true;
          out.push([A, B]);
        }
        keep.push(it);
        active = keep;
      }
      return out;
    }
    /**
     * Every clash of set A against set B. Elements need a `key` that is unique across both sets (for example model:id).
     * @param {any[]} setA @param {any[]} setB @param {{mode?: string, tolerance?: number, clearance?: number, across?: boolean, touches?: boolean}} options
     *   across: only elements of different models against each other; touches: the pairs that only touch in a list of their own,
     *   out of the clashes also when a clearance is asked for
     * @param {(done: number, total: number) => void} [onProgress]
     * @returns {{pairs: number, clashes: Array<{a: any, b: any, kind: string, depth?: number, distance?: number, point: number[]}>, touches?: any[]}}
     */
    function clash(setA, setB, options, onProgress) {
      var opts = options || {};
      var margin = opts.mode === 'clearance' ? (opts.clearance === undefined ? 0.05 : opts.clearance) : 0;
      // Faces drawn in one plane may lie a hair apart, so with no tolerance a tenth of a millimetre is still touching.
      var reach = Math.max(opts.tolerance === undefined ? 0.002 : opts.tolerance, 1e-4);
      var list = candidates(setA, setB, opts.touches ? Math.max(margin, reach) : margin, !!opts.across);
      var out = []; var touching = [];
      for (var i = 0; i < list.length; i++) {
        /** @type {any} */ var res = pair(list[i][0], list[i][1], opts);
        if (opts.touches && (!res || (res.kind === 'clearance' && res.distance <= reach))) res = contact(list[i][0], list[i][1], reach) || res;
        if (res) {
          var A = list[i][0]; var B = list[i][1];
          res.a = A.id; res.b = B.id; res.am = A.model; res.bm = B.model;
          // The size of the region where the two meet, for a camera that shows it.
          var ext = 0;
          for (var k = 0; k < 3; k++) { var e = Math.min(A.box[3 + k], B.box[3 + k]) - Math.max(A.box[k], B.box[k]); if (e > 0) ext += e * e; }
          res.extent = Math.sqrt(ext);
          if (res.depth && twins(A, B)) res.twin = true;
          (res.kind === 'touch' ? touching : out).push(res);
        }
        if (onProgress && (i % 50 === 49 || i === list.length - 1)) onProgress(i + 1, list.length);
      }
      return opts.touches ? { pairs: list.length, clashes: out, touches: touching } : { pairs: list.length, clashes: out };
    }

    // ---------------------------------------------------------------------------------------------- duplicates
    // Fractions of a grid cell that move the sample points off the cells' middles, so that a point seldom lies on a face.
    var JITTER = [0.013, -0.021, 0.017];
    function boxVolume(b) {
      var v = 1;
      for (var k = 0; k < 3; k++) { var e = b[3 + k] - b[k]; if (!(e > 0)) return 0; v *= e; }
      return v;
    }
    function volumeOf(E) { var v = 0; for (var i = 0; i < E.parts.length; i++) v += E.parts[i].volume; return v; }
    /**
     * Whether a point is inside an element by the votes of the six rays per part: 1 inside, 0 outside, and -1 when the clean rays of
     * one part disagree, which on a closed mesh never happens, so the mesh is open there.
     */
    function vote(p, E) {
      var inside = false;
      for (var i = 0; i < E.parts.length; i++) {
        var P = E.parts[i];
        if (!P.n || pointBoxDistance(p, P.box, 0) > 0) continue;
        var len = 0;
        for (var k = 0; k < 3; k++) len = Math.max(len, Math.abs(P.box[3 + k] - P.box[k]));
        len = len * 2 + 1;
        var odd = 0; var even = 0;
        for (var r = 0; r < RAYS.length; r++) {
          var c = crossings(p, RAYS[r], len, P);
          if (c.grazed) continue;
          if (c.ts.length % 2) odd++; else even++;
        }
        if (odd && even) return -1;
        if (odd >= 3) inside = true;
      }
      return inside ? 1 : 0;
    }
    /**
     * How much two elements share. By their boxes: the common box's volume as a share of the larger box. By their volumes, when
     * both meshes are closed where it matters: points on a grid over the common box that lie inside both, as a share of the larger
     * element's volume. `volume` is null when it cannot be measured: no volume, or rays that disagree, which shows an open mesh.
     * @param {any} A @param {any} B @param {number} [steps] grid points per axis
     * @returns {{box: number, volume: number|null, point: number[], extent: number}}
     */
    function overlap(A, B, steps) {
      var ib = [Math.max(A.box[0], B.box[0]), Math.max(A.box[1], B.box[1]), Math.max(A.box[2], B.box[2]), Math.min(A.box[3], B.box[3]), Math.min(A.box[4], B.box[4]), Math.min(A.box[5], B.box[5])];
      var iv = boxVolume(ib);
      var big = Math.max(boxVolume(A.box), boxVolume(B.box));
      var ext = 0;
      for (var e = 0; e < 3; e++) { var d = ib[3 + e] - ib[e]; if (d > 0) ext += d * d; }
      var res = { box: big > 0 ? Math.min(1, iv / big) : 0, volume: null, point: [(ib[0] + ib[3]) / 2, (ib[1] + ib[4]) / 2, (ib[2] + ib[5]) / 2], extent: Math.sqrt(ext) };
      var va = volumeOf(A); var vb = volumeOf(B);
      if (!(iv > 0 && va > 0 && vb > 0)) return res;
      // Two elements that fill their boxes (a wall or a slab along the axes) share exactly the common box: no points needed.
      var fills = function (v, E) { var bv = boxVolume(E.box); return Math.abs(v - bv) <= 1e-6 * bv; };
      if (fills(va, A) && fills(vb, B)) { res.volume = Math.min(1, iv / Math.max(va, vb)); return res; }
      var k = steps || 8; var n = 0; var na = 0; var nb = 0; var nab = 0; var open = 0;
      for (var i = 0; i < k; i++) for (var j = 0; j < k; j++) for (var l = 0; l < k; l++) {
        var p = [ib[0] + (i + 0.5 + JITTER[0]) / k * (ib[3] - ib[0]), ib[1] + (j + 0.5 + JITTER[1]) / k * (ib[4] - ib[1]), ib[2] + (l + 0.5 + JITTER[2]) / k * (ib[5] - ib[2])];
        var a = vote(p, A); var b = vote(p, B);
        n++;
        if (a < 0 || b < 0) { open++; continue; }
        if (a) na++; if (b) nb++; if (a && b) nab++;
      }
      if (na && nb && open <= Math.max(2, n * 0.02)) res.volume = Math.min(1, (nab / n) * iv / Math.max(va, vb));
      return res;
    }
    /** Whether two elements fill the same place, as one drawn twice does: they share nine tenths of the larger. @param {any} A @param {any} B */
    function twins(A, B) {
      var iv = 1;
      for (var k = 0; k < 3; k++) iv *= Math.max(0, Math.min(A.box[3 + k], B.box[3 + k]) - Math.max(A.box[k], B.box[k]));
      if (iv < 0.9 * Math.max(boxVolume(A.box), boxVolume(B.box))) return false;
      var o = overlap(A, B);
      return (o.volume === null ? o.box : o.volume) >= 0.9 - 1e-9;
    }
    /**
     * Elements of different models that are the same thing twice: the same group (an IFC class, or classes that model the same
     * thing) and an overlap at or above the threshold, by volume when it can be measured, else by box. Pairs with the same GlobalId
     * are left out, since they are a finding of their own; `pairs` names such pairs ([model, id, model, id]) to be measured anyway.
     * Elements need `key`, `model`, `group` and `guid`.
     * @param {any[][]} models the elements of each model
     * @param {{threshold?: number, steps?: number, pairs?: any[][]}} options threshold as a share, 0–1
     * @param {(done: number, total: number) => void} [onProgress]
     * @returns {{pairs: number, duplicates: any[], measured: any[]}}
     */
    function duplicates(models, options, onProgress) {
      var opts = options || {};
      var limit = opts.threshold === undefined ? 0.9 : opts.threshold;
      var list = [];
      for (var i = 0; i < models.length; i++) for (var j = i + 1; j < models.length; j++) {
        var c = candidates(models[i], models[j], 0);
        for (var x = 0; x < c.length; x++) {
          var A0 = c[x][0]; var B0 = c[x][1];
          if (!A0.group || A0.group !== B0.group || (A0.guid && A0.guid === B0.guid)) continue;
          list.push(c[x]);
        }
      }
      var out = [];
      for (var y = 0; y < list.length; y++) {
        var A = list[y][0]; var B = list[y][1];
        // The common box bounds both measures: a pair whose common box is too small for either is passed over unmeasured.
        var ib = [Math.max(A.box[0], B.box[0]), Math.max(A.box[1], B.box[1]), Math.max(A.box[2], B.box[2]), Math.min(A.box[3], B.box[3]), Math.min(A.box[4], B.box[4]), Math.min(A.box[5], B.box[5])];
        var iv = boxVolume(ib);
        if (iv < limit * Math.max(boxVolume(A.box), boxVolume(B.box)) && iv < limit * Math.max(volumeOf(A), volumeOf(B))) continue;
        var o = overlap(A, B, opts.steps);
        var share = o.volume === null ? o.box : o.volume;
        if (share + 1e-9 >= limit) out.push({ a: A.id, b: B.id, am: A.model, bm: B.model, box: o.box, volume: o.volume, share: share, point: o.point, extent: o.extent });
        if (onProgress && (y % 50 === 49 || y === list.length - 1)) onProgress(y + 1, list.length);
      }
      var byKey = {};
      for (var m = 0; m < models.length; m++) for (var q = 0; q < models[m].length; q++) byKey[models[m][q].model + ':' + models[m][q].id] = models[m][q];
      var measured = [];
      for (var r = 0; r < (opts.pairs || []).length; r++) {
        var pr = opts.pairs[r];
        var P = byKey[pr[0] + ':' + pr[1]]; var Q = byKey[pr[2] + ':' + pr[3]];
        if (!P || !Q) continue;
        var mo = overlap(P, Q, opts.steps);
        // The two may lie apart: the point and the size are those of the box around both, so that a camera shows them both.
        var ub = [Math.min(P.box[0], Q.box[0]), Math.min(P.box[1], Q.box[1]), Math.min(P.box[2], Q.box[2]), Math.max(P.box[3], Q.box[3]), Math.max(P.box[4], Q.box[4]), Math.max(P.box[5], Q.box[5])];
        measured.push({ am: pr[0], a: pr[1], bm: pr[2], b: pr[3], box: mo.box, volume: mo.volume, share: mo.volume === null ? mo.box : mo.volume, point: [(ub[0] + ub[3]) / 2, (ub[1] + ub[4]) / 2, (ub[2] + ub[5]) / 2], extent: Math.hypot(ub[3] - ub[0], ub[4] - ub[1], ub[5] - ub[2]) });
      }
      return { pairs: list.length, duplicates: out, measured: measured };
    }

    return { part: part, element: element, pair: pair, candidates: candidates, clash: clash, contact: contact, insidePart: insidePart, distanceToPart: distanceToPart, surfaceDistance: surfaceDistance, crossings: crossings, overlap: overlap, duplicates: duplicates };
  }

  D.define('analysis/clash-core', [], () => ({ source: dataspatiumClashCore.toString(), create: dataspatiumClashCore }));
})();
