// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The body of a pipe or a duct as wide as the insulation in its material (P-1772, P-1808). IFC can say a pipe's insulation as a profile or a layer of its
 * material, outside the pipe's own, while the body only shows the pipe. The clash check then takes the body that much wider across,
 * and never longer. A bend goes out from its sides
 * between its two ends, which stay in their planes. A body without a straight direction or two such ends, and one that already is as wide as the insulation, are left as they are.
 *
 * The code is a named function without outer references, since it runs in the IFC worker (engines/ifc puts its source first).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumProfileReach() {
    'use strict';
    var FLAT = 1e-3; var MOST = 400; var SAME = 0.001;
    var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    var cross = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
    var point = function (pos, i) { return [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; };
    var less = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };
    var key = function (x) { return Math.round(x[0] * 1e5) + ' ' + Math.round(x[1] * 1e5) + ' ' + Math.round(x[2] * 1e5); };
    /** How far a body goes along a direction, from and to. */
    function extent(parts, d) {
      var lo = Infinity; var hi = -Infinity;
      parts.forEach(function (p) { for (var i = 0; i < p.pos.length / 3; i++) { var v = dot(point(p.pos, i), d); if (v < lo) lo = v; if (v > hi) hi = v; } });
      return [lo, hi];
    }
    /** The direction every face lies along or across, the longest when a box has three; null for a bend. */
    function along(normals, parts) {
      var best = null; var far = 0;
      normals.forEach(function (d) {
        if (!normals.every(function (n) { var c = Math.abs(dot(n, d)); return c < FLAT || c > 1 - FLAT; })) return;
        var reach = extent(parts, d); if (reach[1] - reach[0] > far + SAME) { far = reach[1] - reach[0]; best = d; }
      });
      return best;
    }
    /**
     * Widens a body in place. @param {Array<{pos: Float64Array|number[], idx: ArrayLike<number>}>} parts its triangles in metres @param {number} out how far outside the pipe the insulation goes
     * @param {number} full the insulation's own size across, corner to corner; 0 when only its thickness is told @param {number} [bend] for a bend: the pipe's own size across, corner to corner, 0 when it is not told @returns {boolean} whether it was made wider
     */
    function widen(parts, out, full, bend) {
      var faces = []; var normals = []; var volume = 0; var from = parts.length && parts[0].pos.length ? point(parts[0].pos, 0) : [0, 0, 0];
      for (var p = 0; p < parts.length; p++) {
        for (var t = 0; t + 2 < parts[p].idx.length; t += 3) {
          var ids = [parts[p].idx[t], parts[p].idx[t + 1], parts[p].idx[t + 2]]; var a = less(point(parts[p].pos, ids[0]), from); var b = less(point(parts[p].pos, ids[1]), from); var c = less(point(parts[p].pos, ids[2]), from);
          var n = cross(less(b, a), less(c, a)); var size = Math.sqrt(dot(n, n)); if (size < 1e-12) continue;
          volume += dot(a, cross(b, c)); n = [n[0] / size, n[1] / size, n[2] / size]; faces.push({ part: p, ids: ids, n: n });
          if (bend === undefined && !normals.some(function (m) { return Math.abs(dot(m, n)) > 1 - 1e-6; })) { if (normals.length >= MOST) return false; normals.push(n); }
        }
      }
      if (bend !== undefined) return bent(parts, faces, volume < 0, out, bend);
      var way = faces.length ? along(normals, parts) : null; if (!way) return false;
      var u = null; normals.forEach(function (m) { if (!u && Math.abs(dot(m, way)) < FLAT) u = m; }); if (!u) return false;
      var v = cross(way, u); var eu = extent(parts, u); var ev = extent(parts, v); var mid = [(eu[0] + eu[1]) / 2, (ev[0] + ev[1]) / 2]; var across = 0;
      parts.forEach(function (q) { for (var i = 0; i < q.pos.length / 3; i++) { var x = point(q.pos, i); across = Math.max(across, 2 * Math.hypot(dot(x, u) - mid[0], dot(x, v) - mid[1])); } });
      if (full && across >= full - SAME) return false;
      // The faces that meet in a point, whichever triangle each belongs to: the point goes so far out that each of them goes `out`.
      var sides = {};
      faces.forEach(function (f) {
        if (Math.abs(dot(f.n, way)) > FLAT) return;
        var n = volume < 0 ? [-f.n[0], -f.n[1], -f.n[2]] : f.n;
        f.ids.forEach(function (i) {
          var x = point(parts[f.part].pos, i); if ((dot(x, u) - mid[0]) * dot(n, u) + (dot(x, v) - mid[1]) * dot(n, v) <= 0) return; // the inside of a hollow pipe
          var k = key(x); var list = sides[k] || (sides[k] = []); if (!list.some(function (m) { return dot(m, n) > 1 - 1e-6; })) list.push(n);
        });
      });
      move(parts, sides, out, {});
      return true;
    }
    /** Takes each point out so far that the faces it lies in go `out`; one in an end stays in the end's plane. */
    function move(parts, sides, out, ends) {
      parts.forEach(function (q) {
        for (var i = 0; i < q.pos.length / 3; i++) {
          var at = key(point(q.pos, i)); var list = sides[at]; if (!list) continue;
          var end = ends[at]; if (end) list = list.map(function (n) { var c = dot(n, end); var m = [n[0] - c * end[0], n[1] - c * end[1], n[2] - c * end[2]]; var l = Math.sqrt(dot(m, m)) || 1; return [m[0] / l, m[1] / l, m[2] / l]; });
          // Towards the point that lies `out` from all of them, one after another.
          var d = [0, 0, 0]; for (var turn = 0; turn < 60; turn++) list.forEach(function (n) { var by = out - dot(n, d); d[0] += by * n[0]; d[1] += by * n[1]; d[2] += by * n[2]; });
          var size = Math.sqrt(dot(d, d)); var step = size > out * 3 ? (out * 3) / size : 1;
          for (var k = 0; k < 3; k++) q.pos[i * 3 + k] += d[k] * step;
        }
      });
    }
    /**
     * A bend: its ends are the plane faces with all of the body on one side that are as large across as the pipe, or round when the size is not told. What hangs together with an end's outer
     * edge is the outside, and the rest of a hollow one its inside.
     */
    function bent(parts, faces, inward, out, own) {
      var planes = []; var all = []; var most = 0;
      parts.forEach(function (q) { for (var i = 0; i < q.pos.length / 3; i++) all.push(point(q.pos, i)); });
      faces.forEach(function (f) {
        f.out = inward ? [-f.n[0], -f.n[1], -f.n[2]] : f.n; f.keys = f.ids.map(function (i) { return key(point(parts[f.part].pos, i)); }); var a = point(parts[f.part].pos, f.ids[0]); var h = dot(f.out, a);
        var plane = null; for (var i = 0; i < planes.length && !plane; i++) if (dot(planes[i].n, f.out) > 1 - 1e-6 && Math.abs(planes[i].h - h) < SAME / 2) plane = planes[i];
        if (!plane) { if (planes.length >= 4000) return; plane = { n: f.out, h: h, faces: [], pts: {} }; planes.push(plane); }
        plane.faces.push(f); f.ids.forEach(function (i, j) { plane.pts[f.keys[j]] = point(parts[f.part].pos, i); });
      });
      var ends = planes.filter(function (p) {
        var pts = Object.keys(p.pts).map(function (k) { return p.pts[k]; }); if (pts.length < 4) return false;
        var mid = [0, 1, 2].map(function (k) { var v = pts.map(function (x) { return x[k]; }); return v.reduce(function (s, x) { return s + x; }, 0) / v.length; });
        var far = pts.map(function (x) { var d = less(x, mid); return Math.sqrt(dot(d, d)); }); p.mid = mid; p.r = Math.max.apply(null, far);
        if (own ? Math.abs(2 * p.r - own) > Math.max(2 * SAME, own * 0.03) : pts.length < 8 || new Set(far.map(function (r) { return Math.round(r / p.r * 50); })).size > 2) return false;
        return all.every(function (x) { return dot(p.n, x) < p.h + SAME; });
      });
      if (ends.length !== 2 || Math.abs(ends[0].r - ends[1].r) > 2 * SAME) return false;
      var up = {}; var top = function (k) { while (up[k] !== k) k = up[k]; return k; }; var edge = {}; var closed = {};
      ends.forEach(function (p) { p.faces.forEach(function (f) { f.end = true; }); Object.keys(p.pts).forEach(function (k) { closed[k] = p.n; var d = less(p.pts[k], p.mid); if (Math.sqrt(dot(d, d)) > p.r * 0.97) edge[k] = true; }); });
      var rest = faces.filter(function (f) { return !f.end; }); rest.forEach(function (f) { f.keys.forEach(function (k) { if (!up[k]) up[k] = k; }); up[top(f.keys[1])] = top(f.keys[0]); up[top(f.keys[2])] = top(f.keys[0]); });
      var outer = {}; Object.keys(edge).forEach(function (k) { if (up[k]) outer[top(k)] = true; }); var sides = {};
      rest.forEach(function (f) { if (!outer[top(f.keys[0])]) return; most++; f.keys.forEach(function (k) { var list = sides[k] || (sides[k] = []); if (!list.some(function (m) { return dot(m, f.out) > 1 - 1e-6; })) list.push(f.out); }); });
      if (!most) return false; move(parts, sides, out, closed); return true;
    }
    return { widen: widen };
  }

  D.define('engines/ifc/profile-reach', [], () => ({ source: dataspatiumProfileReach.toString(), core: dataspatiumProfileReach }));
})();
