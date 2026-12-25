// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether two versions of an element have the same shape (P-1829), a function without outer references that runs in the IFC worker and in
 * tests. The surfaces themselves are compared, not the quantities: they are the same when every corner and every triangle's middle of the
 * one lies within a millimetre of the other's surface, both ways, so a hole through a slab shows although no outer corner moved.
 * - A shape is tried where it stands, in the element's own frame (its placement), and moved and turned about the vertical onto the other,
 *   so that a mere move is told from a new shape also when the file writes the shape in the building's coordinates.
 * - What is told of a changed shape is its length, width and height along its own main direction, and its volume when it is closed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** @param {{tolerance?: number}} [options] metres */
  function dataspatiumShapeCompare(options) {
    var TOL = (options && options.tolerance) || 0.001;

    /** One body of an element's parts, relative to `origin`, with its measures. @param {Array<{pos: any, idx: any}>} parts metres, Z up @param {number[]} origin */
    function body(parts, origin) {
      var nv = 0; var ni = 0;
      parts.forEach(function (p) { nv += p.pos.length; ni += p.idx.length; });
      var P = new Float64Array(nv); var T = new Uint32Array(ni); var v = 0; var t = 0;
      parts.forEach(function (p) {
        var base = v / 3;
        for (var i = 0; i < p.pos.length; i++) P[v + i] = p.pos[i] - origin[i % 3];
        for (var k = 0; k < p.idx.length; k++) T[t + k] = base + p.idx[k];
        v += p.pos.length; t += p.idx.length;
      });
      return measured(P, T);
    }
    /** The area, the middle of the surface, the volume, the box and the main direction in plan. */
    function measured(P, T) {
      var area = 0; var mid = [0, 0, 0]; var sum = [0, 0, 0]; var vol = 0; var s4 = 0; var c4 = 0;
      var lo = [Infinity, Infinity, Infinity]; var hi = [-Infinity, -Infinity, -Infinity];
      for (var i = 0; i + 2 < T.length; i += 3) {
        var a = T[i] * 3; var b = T[i + 1] * 3; var c = T[i + 2] * 3;
        var ux = P[b] - P[a]; var uy = P[b + 1] - P[a + 1]; var uz = P[b + 2] - P[a + 2]; var wx = P[c] - P[a]; var wy = P[c + 1] - P[a + 1]; var wz = P[c + 2] - P[a + 2];
        var nx = (uy * wz - uz * wy) / 2; var ny = (uz * wx - ux * wz) / 2; var nz = (ux * wy - uy * wx) / 2; var A = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(A > 0)) continue;
        area += A; sum[0] += nx; sum[1] += ny; sum[2] += nz;
        for (var q = 0; q < 3; q++) {
          mid[q] += A * (P[a + q] + P[b + q] + P[c + q]) / 3;
          lo[q] = Math.min(lo[q], P[a + q], P[b + q], P[c + q]); hi[q] = Math.max(hi[q], P[a + q], P[b + q], P[c + q]);
        }
        vol += (nx * P[a] + ny * P[a + 1] + nz * P[a + 2]) / 3;
        if (Math.abs(nz) < 0.2 * A) { var th = 4 * Math.atan2(ny, nx); s4 += A * Math.sin(th); c4 += A * Math.cos(th); }
      }
      if (!(area > 0)) return null;
      var closed = Math.sqrt(sum[0] * sum[0] + sum[1] * sum[1] + sum[2] * sum[2]) < 1e-3 * area;
      return { P: P, T: T, area: area, mid: mid.map(function (m) { return m / area; }), volume: closed ? Math.abs(vol) : null, lo: lo, hi: hi, yaw: Math.sqrt(s4 * s4 + c4 * c4) > 1e-6 * area ? Math.atan2(s4, c4) / 4 : 0 };
    }
    /** Length, width and height along the main direction, the longer first. */
    function sizeOf(E) {
      var c = Math.cos(E.yaw); var s = Math.sin(E.yaw); var lo = [Infinity, Infinity]; var hi = [-Infinity, -Infinity];
      for (var i = 0; i < E.T.length; i++) {
        var k = E.T[i] * 3; var u = E.P[k] * c + E.P[k + 1] * s; var v = E.P[k + 1] * c - E.P[k] * s;
        if (u < lo[0]) lo[0] = u; if (u > hi[0]) hi[0] = u; if (v < lo[1]) lo[1] = v; if (v > hi[1]) hi[1] = v;
      }
      var l = hi[0] - lo[0]; var w = hi[1] - lo[1];
      return [Math.max(l, w), Math.min(l, w), E.hi[2] - E.lo[2]];
    }
    /** Another place of a body's corners: `to(x, y, z, out)`. */
    function carried(E, to) {
      var P = new Float64Array(E.P.length); var out = [0, 0, 0];
      for (var i = 0; i < P.length; i += 3) { to(E.P[i], E.P[i + 1], E.P[i + 2], out); P[i] = out[0]; P[i + 1] = out[1]; P[i + 2] = out[2]; }
      return P;
    }
    /** How far a point lies from a triangle, squared (the nearest point by the regions of its corners and edges). */
    function away(P, a, b, c, x, y, z) {
      var abx = P[b] - P[a]; var aby = P[b + 1] - P[a + 1]; var abz = P[b + 2] - P[a + 2]; var acx = P[c] - P[a]; var acy = P[c + 1] - P[a + 1]; var acz = P[c + 2] - P[a + 2];
      var apx = x - P[a]; var apy = y - P[a + 1]; var apz = z - P[a + 2];
      var gap = function (s, t) { var dx = apx - s * abx - t * acx; var dy = apy - s * aby - t * acy; var dz = apz - s * abz - t * acz; return dx * dx + dy * dy + dz * dz; };
      var d1 = abx * apx + aby * apy + abz * apz; var d2 = acx * apx + acy * apy + acz * apz;
      var bb = abx * abx + aby * aby + abz * abz; var cc = acx * acx + acy * acy + acz * acz; var bc = abx * acx + aby * acy + abz * acz;
      var det = bb * cc - bc * bc;
      if (det > 0) { var s = (cc * d1 - bc * d2) / det; var t = (bb * d2 - bc * d1) / det; if (s >= 0 && t >= 0 && s + t <= 1) return gap(s, t); }
      var on = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
      var least = gap(bb > 0 ? on(d1 / bb) : 0, 0); var e = gap(0, cc > 0 ? on(d2 / cc) : 0); if (e < least) least = e;
      var ll = bb - 2 * bc + cc; var r = ll > 0 ? on((d2 - d1 + bb - bc) / ll) : 0; e = gap(1 - r, r);
      return e < least ? e : least;
    }
    /** The triangles of a body by the cells of a grid that they touch, for `covers`. */
    function gridOf(P, T, lo, hi) {
      var n = Math.max(1, Math.min(100, Math.ceil(Math.pow(T.length / 3, 1 / 3) * 1.5)));
      var from = []; var size = []; var count = [];
      for (var q = 0; q < 3; q++) { var len = hi[q] - lo[q] + 4 * TOL; from.push(lo[q] - 2 * TOL); count.push(len < 0.02 ? 1 : n); size.push(len / count[q]); }
      var cells = new Map(); var cell = function (v, q) { var i = Math.floor((v - from[q]) / size[q]); return i < 0 ? 0 : i >= count[q] ? count[q] - 1 : i; };
      for (var i = 0; i + 2 < T.length; i += 3) {
        var l = []; var h = [];
        for (q = 0; q < 3; q++) { var a = P[T[i] * 3 + q]; var b = P[T[i + 1] * 3 + q]; var c = P[T[i + 2] * 3 + q]; l.push(cell(Math.min(a, b, c) - TOL, q)); h.push(cell(Math.max(a, b, c) + TOL, q)); }
        for (var x = l[0]; x <= h[0]; x++) for (var y = l[1]; y <= h[1]; y++) for (var z = l[2]; z <= h[2]; z++) { var key = (x * 128 + y) * 128 + z; var list = cells.get(key); if (list) list.push(i); else cells.set(key, [i]); }
      }
      return function (px, py, pz) {
        var list = cells.get((cell(px, 0) * 128 + cell(py, 1)) * 128 + cell(pz, 2));
        if (list) for (var k = 0; k < list.length; k++) if (away(P, T[list[k]] * 3, T[list[k] + 1] * 3, T[list[k] + 2] * 3, px, py, pz) <= TOL * TOL) return true;
        return false;
      };
    }
    /** Every corner and every triangle's middle of the one on the other's surface. */
    function covers(near, P, T) {
      for (var i = 0; i + 2 < T.length; i += 3) {
        var a = T[i] * 3; var b = T[i + 1] * 3; var c = T[i + 2] * 3;
        if (!near((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) return false;
        if (!near(P[a], P[a + 1], P[a + 2]) || !near(P[b], P[b + 1], P[b + 2]) || !near(P[c], P[c + 1], P[c + 2])) return false;
      }
      return true;
    }
    function boxOf(P, T) {
      var lo = [Infinity, Infinity, Infinity]; var hi = [-Infinity, -Infinity, -Infinity];
      for (var i = 0; i < T.length; i++) for (var q = 0; q < 3; q++) { var v = P[T[i] * 3 + q]; if (v < lo[q]) lo[q] = v; if (v > hi[q]) hi[q] = v; }
      return { lo: lo, hi: hi };
    }
    /** The same surface, the two bodies' corners given in one frame. */
    function same(P, T, Q, U) {
      if (P.length === Q.length && T.length === U.length) {
        // The same triangles in the same order, as most files give them.
        var alike = true;
        for (var i = 0; alike && i < T.length; i++) if (T[i] !== U[i]) alike = false;
        for (i = 0; alike && i < P.length; i++) if (Math.abs(P[i] - Q[i]) > TOL / 2) alike = false;
        if (alike) return true;
      }
      var p = boxOf(P, T); var q = boxOf(Q, U);
      for (var k = 0; k < 3; k++) if (Math.abs(p.lo[k] - q.lo[k]) > TOL || Math.abs(p.hi[k] - q.hi[k]) > TOL) return false;
      return covers(gridOf(Q, U, q.lo, q.hi), P, T) && covers(gridOf(P, T, p.lo, p.hi), Q, U);
    }
    /** From the world into an element's own frame. @param {number[]} place [origin, X, Z] as data/ifc-step's placements @param {number[]} origin the body's */
    function inward(place, origin) {
      var o = [place[0] - origin[0], place[1] - origin[1], place[2] - origin[2]]; var x = place.slice(3, 6); var z = place.slice(6, 9);
      var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return function (px, py, pz, out) {
        var dx = px - o[0]; var dy = py - o[1]; var dz = pz - o[2];
        out[0] = dx * x[0] + dy * x[1] + dz * x[2]; out[1] = dx * y[0] + dy * y[1] + dz * y[2]; out[2] = dx * z[0] + dy * z[1] + dz * z[2];
      };
    }
    /** Neither end nor middle of the box has moved along any axis: the element stands where it stood, whatever became of its shape. */
    function still(a, b) {
      for (var q = 0; q < 3; q++) if (Math.min(Math.abs(a.lo[q] - b.lo[q]), Math.abs(a.hi[q] - b.hi[q]), Math.abs(a.lo[q] + a.hi[q] - b.lo[q] - b.hi[q]) / 2) > TOL) return false;
      return true;
    }
    /**
     * An element here (`a`) against the same there (`b`).
     * @param {Array<{pos: any, idx: any}>|null} a its triangles in the model's coordinates, metres, Z up @param {Array<{pos: any, idx: any}>|null} b
     * @param {number[]|null} [pa] its placement here @param {number[]|null} [pb] and there
     * @returns {{how: 'none'|'same'|'own'|'moved'|'turned'|'changed', angle?: number, here?: any, there?: any, still?: boolean}}
     *   same: the surface lies where it lay; own: the same shape, moved as the placements say; moved and turned: the same shape, moved in
     *   the file's own numbers, `here` and `there` the middle of its surface and `angle` how many degrees it has turned; changed: `here`
     *   and `there` {size: [l, w, h], volume}, `still` when it has not moved besides; none: no surface in either
     */
    function compare(a, b, pa, pb) {
      var first = a && a.length ? a[0].pos : b && b.length ? b[0].pos : null;
      if (!first) return { how: 'none' };
      var origin = [first[0], first[1], first[2]];
      var A = a && a.length ? body(a, origin) : null; var B = b && b.length ? body(b, origin) : null;
      if (!A && !B) return { how: 'none' };
      var told = function (E) { return E ? { size: sizeOf(E), volume: E.volume } : null; };
      if (!A || !B) return { how: 'changed', here: told(A), there: told(B), still: false };
      if (same(A.P, A.T, B.P, B.T)) return { how: 'same' };
      if (pa && pb && same(carried(A, inward(pa, origin)), A.T, carried(B, inward(pb, origin)), B.T)) return { how: 'own' };
      if (Math.abs(A.area - B.area) <= 1e-2 * Math.max(A.area, B.area)) {
        var middle = function (E) { return [0, 1, 2].map(function (q) { return E.mid[q] + origin[q]; }); };
        var turns = [0, 1, 2, 3, 4].map(function (k) { if (!k) return 0; var g = A.yaw - B.yaw + (k - 1) * Math.PI / 2; return Math.atan2(Math.sin(g), Math.cos(g)); }).sort(function (u, v) { return Math.abs(u) - Math.abs(v); });
        for (var i = 0; i < turns.length; i++) {
          var c = Math.cos(turns[i]); var s = Math.sin(turns[i]); var m = A.mid; var n = B.mid;
          var P = carried(B, function (x, y, z, out) { var dx = x - n[0]; var dy = y - n[1]; out[0] = c * dx - s * dy; out[1] = s * dx + c * dy; out[2] = z - n[2]; });
          var Q = carried(A, function (x, y, z, out) { out[0] = x - m[0]; out[1] = y - m[1]; out[2] = z - m[2]; });
          if (same(Q, A.T, P, B.T)) return Object.assign({ how: turns[i] ? 'turned' : 'moved', here: middle(A), there: middle(B) }, turns[i] ? { angle: turns[i] * 180 / Math.PI } : {});
        }
      }
      return { how: 'changed', here: told(A), there: told(B), still: still(A, B) };
    }
    /** The box, the area and the volume (null when it is not closed) of an element, in the model's coordinates; null for no surface. @param {Array<{pos: any, idx: any}>|null} parts */
    function measure(parts) {
      if (!parts || !parts.length) return null;
      var origin = [parts[0].pos[0], parts[0].pos[1], parts[0].pos[2]]; var E = body(parts, origin);
      return E ? { lo: E.lo.map(function (v, q) { return v + origin[q]; }), hi: E.hi.map(function (v, q) { return v + origin[q]; }), area: E.area, volume: E.volume } : null;
    }
    return { compare: compare, measure: measure };
  }

  D.define('analysis/shape-compare', [], () => ({ source: dataspatiumShapeCompare.toString(), create: dataspatiumShapeCompare }));
})();
