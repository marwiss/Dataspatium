// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core of Ledningar i mark (Väg 21, analysis/buried-pipes), run in a worker of its own: how deep each pipe lies under the ground,
 * counted from its crown, and how near pipes lie each other. The ground is triangles, so between their edges the depth changes evenly:
 * the pipe is cut where its crown passes an edge, and the least depth is exact and not a sample's. Where several terrains lie over each
 * other the lowest is the ground, so that an old surface over a cutting never makes a pipe deeper than it will be; within one terrain it
 * is the highest triangle, so that the underside of a closed body is no ground. What stands steeper than STEEP is a riser that is to
 * come up through the ground, and is counted apart; so is the length outside the terrains. Metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{points: ArrayLike<number>, triangles: ArrayLike<number>}>, pipes: Array<{id: number, pts: number[][], lines?: number[][][], up: number, reach: number}>, near: number, joined: Array<[number, number]>, joints: number}} input
   *   items: the terrains; pts: the pipe's middle line; lines: those of a fitting with branches, instead of it; up: from it to the crown; reach: the radius it is counted round with; near: the greatest distance
   *   asked for, 0 for none; joined: the pairs that hang together; joints: how near each other two pipes' ends are one joint
   * @returns {{pipes: Array<{id: number, length: number, steep: number, known: number, over: number, above: boolean, least: any, most: number|null, profile: number[][]}>, pairs: Array<{a: number, b: number, d: number, dz: number, cross: boolean, at: number[]}>, together: number, unmeasured: number}}
   *   over: the metres whose crown is over the ground; above: all of it is; least: {cover, distance, at, ground}; profile: rows of distance, x, y, ground (NaN outside), crown, middle
   */
  function dataspatiumBuriedCore(input) {
    var STEEP = Math.SQRT1_2; var CROSS = Math.cos(Math.PI / 6); var KEEP = 5000; var EPS = 1e-9;
    var first = input.pipes.length ? input.pipes[0].pts[0] : [0, 0, 0]; var ox = first[0]; var oy = first[1];
    var grounds = input.items.map(function (it) {
      var n = it.points.length / 3; var P = new Float64Array(n * 3); var T = it.triangles; var x0 = Infinity; var y0 = Infinity; var x1 = -Infinity; var y1 = -Infinity;
      for (var i = 0; i < n; i++) { var x = P[i * 3] = it.points[i * 3] - ox; var y = P[i * 3 + 1] = it.points[i * 3 + 1] - oy; P[i * 3 + 2] = it.points[i * 3 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      var m = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(T.length / 6)))); var w = Math.max((x1 - x0) / m, 1e-6); var h = Math.max((y1 - y0) / m, 1e-6); var cells = new Map();
      var cx = function (v) { return Math.max(0, Math.min(m - 1, Math.floor((v - x0) / w))); }; var cy = function (v) { return Math.max(0, Math.min(m - 1, Math.floor((v - y0) / h))); };
      for (var k = 0; k + 2 < T.length; k += 3) {
        var a = T[k] * 3; var b = T[k + 1] * 3; var c = T[k + 2] * 3; var i1 = cx(Math.max(P[a], P[b], P[c])); var j1 = cy(Math.max(P[a + 1], P[b + 1], P[c + 1]));
        for (var ci = cx(Math.min(P[a], P[b], P[c])); ci <= i1; ci++) for (var cj = cy(Math.min(P[a + 1], P[b + 1], P[c + 1])); cj <= j1; cj++) { var key = ci * m + cj; var had = cells.get(key); if (had) had.push(k); else cells.set(key, [k]); }
      }
      return {
        at: function (x, y) {
          if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) return null; var top = null; var list = cells.get(cx(x) * m + cy(y)) || [];
          for (var q = 0; q < list.length; q++) {
            var a = T[list[q]] * 3; var b = T[list[q] + 1] * 3; var c = T[list[q] + 2] * 3; var area = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]); if (Math.abs(area) < 1e-12) continue;
            var u = ((P[b] - x) * (P[c + 1] - y) - (P[c] - x) * (P[b + 1] - y)) / area; var v = ((P[c] - x) * (P[a + 1] - y) - (P[a] - x) * (P[c + 1] - y)) / area; if (u < -EPS || v < -EPS || 1 - u - v < -EPS) continue;
            var z = u * P[a + 2] + v * P[b + 2] + (1 - u - v) * P[c + 2]; if (top === null || z > top) top = z;
          }
          return top;
        },
        /** Where a line in plan passes the triangles' edges, as shares of it. */
        cuts: function (p, q, out) {
          var dx = q[0] - p[0]; var dy = q[1] - p[1]; var seen = new Set(); var steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx) / w, Math.abs(dy) / h)));
          for (var s = 0; s < steps; s++) {
            var ax = p[0] + dx * s / steps; var bx = p[0] + dx * (s + 1) / steps; var ay = p[1] + dy * s / steps; var by = p[1] + dy * (s + 1) / steps;
            if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
            for (var ci = cx(Math.min(ax, bx)); ci <= cx(Math.max(ax, bx)); ci++) for (var cj = cy(Math.min(ay, by)); cj <= cy(Math.max(ay, by)); cj++) (cells.get(ci * m + cj) || []).forEach(function (k) {
              if (seen.has(k)) return; seen.add(k);
              for (var e = 0; e < 3; e++) {
                var a = T[k + e] * 3; var b = T[k + (e + 1) % 3] * 3; var ex = P[b] - P[a]; var ey = P[b + 1] - P[a + 1]; var den = dx * ey - dy * ex; if (Math.abs(den) < 1e-15) continue;
                var t = ((P[a] - p[0]) * ey - (P[a + 1] - p[1]) * ex) / den; var u = ((P[a] - p[0]) * dy - (P[a + 1] - p[1]) * dx) / den; if (t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9) out.push(t);
              }
            });
          }
        },
      };
    });
    /** The ground there: the lowest of the terrains, null outside them all. */
    var groundAt = function (x, y) { var low = null; for (var i = 0; i < grounds.length; i++) { var z = grounds[i].at(x, y); if (z !== null && (low === null || z < low)) low = z; } return low; };
    var minus = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }; var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    var pieces = [];
    var pipes = input.pipes.map(function (pipe, index) {
      var out = { id: pipe.id, length: 0, steep: 0, known: 0, over: 0, above: false, least: null, most: null, profile: [] }; var bare = true; (pipe.lines || [pipe.pts]).forEach(function (line) {
        var pts = line.map(function (p) { return [p[0] - ox, p[1] - oy, p[2]]; }); for (var i = 1; i < pts.length; i++) walk(pts[i - 1], pts[i]);
      });
      out.above = !!out.least && bare; return out;
      function walk(a, b) {
        var d = minus(b, a); var l = Math.sqrt(dot(d, d)); if (l < 1e-6) return; var from = out.length; out.length += l; var u = d.map(function (v) { return v / l; }); pieces.push({ pipe: index, a: a, b: b, u: u });
        var level = Math.sqrt(u[0] * u[0] + u[1] * u[1]); if (level < STEEP) { out.steep += l; return; }
        // The crown is square out from the middle line and as high as it can be.
        var n = [-u[2] * u[0] / level * pipe.up, -u[2] * u[1] / level * pipe.up, level * pipe.up]; var p = [a[0] + n[0], a[1] + n[1], a[2] + n[2]]; var q = [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
        var cuts = [0, 1]; grounds.forEach(function (g) { g.cuts(p, q, cuts); }); cuts.sort(function (x, y) { return x - y; });
        for (var k = 1; k < cuts.length; k++) {
          var t0 = cuts[k - 1]; var t1 = cuts[k]; var part = (t1 - t0) * l; var before = null; if (part < 1e-7) continue;
          // Just inside the triangle at each end, since the ground may step at its edge.
          var inset = Math.min(1e-7 / l, (t1 - t0) / 4);
          [t0 + inset, t1 - inset].forEach(function (t, side) {
            var x = p[0] + d[0] * t; var y = p[1] + d[1] * t; var z = p[2] + d[2] * t; var g = groundAt(x, y); var edge = side ? t1 : t0; var last = out.profile[out.profile.length - 1]; var at = from + edge * l;
            if (!last || Math.abs(last[0] - at) > 1e-6 || Math.abs((g === null ? 1e9 : g) - (isNaN(last[3]) ? 1e9 : last[3])) > 1e-4) out.profile.push([at, x + ox, y + oy, g === null ? NaN : g, z, z - n[2]]);
            if (g === null) return; var cover = g - z;
            if (side && before !== null) { out.known += part; out.over += before >= 0 && cover >= 0 ? 0 : before < 0 && cover < 0 ? part : part * Math.min(before, cover) / (Math.min(before, cover) - Math.max(before, cover)); }
            before = cover; if (cover + 2 * pipe.up > 0) bare = false;
            if (!out.least || cover < out.least.cover - 1e-9) out.least = { cover: cover, distance: at, at: [x + ox, y + oy, z], ground: g }; if (out.most === null || cover > out.most) out.most = cover;
          });
        }
      }
    });
    var pairs = []; var together = 0; var unmeasured = 0;
    if (input.near > 0) {
      var joined = new Set(); input.joined.forEach(function (x) { joined.add(Math.min(x[0], x[1]) + ',' + Math.max(x[0], x[1])); }); var best = new Map(); var said = new Set();
      var endsMeet = function (a, b) {
        var ends = function (x) { return [].concat.apply([], (x.lines || [x.pts]).map(function (l) { return [l[0], l[l.length - 1]]; })); }; var far = input.joints + a.reach + b.reach;
        return ends(a).some(function (p) { return ends(b).some(function (q) { var v = minus(p, q); return dot(v, v) <= far * far; }); });
      };
      var reach = function (x) { return input.pipes[x.pipe].reach; }; var lie = pieces.map(function (x) { var r = reach(x) + input.near / 2; return { s: x, lo: [0, 1, 2].map(function (k) { return Math.min(x.a[k], x.b[k]) - r; }), hi: [0, 1, 2].map(function (k) { return Math.max(x.a[k], x.b[k]) + r; }) }; }).sort(function (x, y) { return x.lo[0] - y.lo[0]; });
      for (var i = 0; i < lie.length; i++) for (var j = i + 1; j < lie.length && lie[j].lo[0] <= lie[i].hi[0]; j++) {
        var one = lie[i]; var two = lie[j]; if (one.s.pipe === two.s.pipe || one.lo[1] > two.hi[1] || two.lo[1] > one.hi[1] || one.lo[2] > two.hi[2] || two.lo[2] > one.hi[2]) continue;
        // What lies all over the ground is not in it.
        if (pipes[one.s.pipe].above || pipes[two.s.pipe].above) continue;
        var A = input.pipes[one.s.pipe]; var B = input.pipes[two.s.pipe]; var name = Math.min(A.id, B.id) + ',' + Math.max(A.id, B.id);
        var got = nearest(one.s, two.s); var d = got.far - A.reach - B.reach; if (d >= input.near) continue;
        if (!said.has(name)) { said.add(name); if (joined.has(name) || endsMeet(A, B)) { together++; joined.add(name); } } if (joined.has(name)) continue;
        var cross = Math.abs(dot(one.s.u, two.s.u)) < CROSS; var slot = name + (cross ? 'x' : 'l'); var had = best.get(slot);
        if (!had || d < had.d) best.set(slot, { a: A.id, b: B.id, d: d, dz: got.p[2] - got.q[2], cross: cross, at: [(got.p[0] + got.q[0]) / 2 + ox, (got.p[1] + got.q[1]) / 2 + oy, (got.p[2] + got.q[2]) / 2] });
      }
      pairs = Array.from(best.values()).sort(function (a, b) { return a.d - b.d; }); unmeasured = Math.max(0, pairs.length - KEEP); pairs = pairs.slice(0, KEEP);
    }
    /** The nearest points of two straight pieces. */
    function nearest(s, t) {
      var d1 = minus(s.b, s.a); var d2 = minus(t.b, t.a); var r = minus(s.a, t.a); var a = dot(d1, d1); var e = dot(d2, d2); var f = dot(d2, r); var c = dot(d1, r); var b = dot(d1, d2); var den = a * e - b * b; var hold = function (v) { return Math.max(0, Math.min(1, v)); };
      var x = den > 1e-12 * a * e ? hold((b * f - c * e) / den) : 0; var y = (b * x + f) / e; if (y < 0) { y = 0; x = hold(-c / a); } else if (y > 1) { y = 1; x = hold((b - c) / a); }
      var p = [0, 1, 2].map(function (k) { return s.a[k] + d1[k] * x; }); var q = [0, 1, 2].map(function (k) { return t.a[k] + d2[k] * y; }); var v = minus(p, q); return { p: p, q: q, far: Math.sqrt(dot(v, v)) };
    }
    return { pipes: pipes, pairs: pairs, together: together, unmeasured: unmeasured };
  }

  D.define('analysis/buried-core', [], () => ({ compute: dataspatiumBuriedCore, source: dataspatiumBuriedCore.toString(), name: 'dataspatiumBuriedCore' }));
})();
