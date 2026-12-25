// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core of the check of sight along a line (P-1945, analysis/line-sight), run in a worker of its own, so the function has no outer
 * references. From each eye the target is moved along the line until something stands between them: the road's own surface, which is the
 * line's profile out to the carriageway's edges, or a triangle of the model. The last steps are halved, so the sight is right to a few
 * centimetres although the target moves metres at a time. What hides the target for less than a step, such as a lamp post, is passed over.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>, line: {x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>, d: ArrayLike<number>},
   *   looks: Array<{at?: [number, number, number], d: number, dir: 1|-1, off?: number, most: number, start?: number}>, left: number, right: number, eye: number, object: number, step?: number}} input
   *   line: points along it, close together; looks: an eye for each — on the line at the distance `d` and `off` to the left, or at the point `at` beside it — with
   *   the way it looks (dir), how far (most, m) and where the target begins (start, m from d); left, right: the carriageway's edges; eye, object: heights over the surface
   * @returns {Array<{sight: number, by: number, at: number[]|null}>} per look the sight (m along the line), and what ended it: the element's id, -1 the road's
   *   surface, 0 nothing within `most`, -2 the line's end; at: where the last target seen stands
   */
  function dataspatiumSightCore(input) {
    var L = input.line; var n = L.x.length; var STEP = input.step || 5; var CELL = 10; var ends = [L.d[0], L.d[n - 1]];
    /** The place on the line at a distance: the point, the direction in plan and the piece it lies on. */
    function placeAt(d) {
      var a = 0; var b = n - 1; while (b - a > 1) { var m = (a + b) >> 1; if (L.d[m] <= d) a = m; else b = m; }
      var t = Math.max(0, Math.min(1, (d - L.d[a]) / ((L.d[b] - L.d[a]) || 1))); var dx = L.x[b] - L.x[a]; var dy = L.y[b] - L.y[a]; var l = Math.hypot(dx, dy) || 1;
      return { x: L.x[a] + dx * t, y: L.y[a] + dy * t, z: L.z[a] + (L.z[b] - L.z[a]) * t, ux: dx / l, uy: dy / l, k: a };
    }
    function over(d, off, h) { var p = placeAt(d); return [p.x - p.uy * off, p.y + p.ux * off, p.z + h]; }

    // The triangles that a sight can meet, in squares in plan.
    var X0 = Infinity; var X1 = -Infinity; var Y0 = Infinity; var Y1 = -Infinity; var Z0 = Infinity; var wide = Math.max(input.left, input.right) + 1;
    for (var i = 0; i < n; i++) { X0 = Math.min(X0, L.x[i] - wide); X1 = Math.max(X1, L.x[i] + wide); Y0 = Math.min(Y0, L.y[i] - wide); Y1 = Math.max(Y1, L.y[i] + wide); Z0 = Math.min(Z0, L.z[i]); }
    input.looks.forEach(function (w) { if (w.at) { X0 = Math.min(X0, w.at[0]); X1 = Math.max(X1, w.at[0]); Y0 = Math.min(Y0, w.at[1]); Y1 = Math.max(Y1, w.at[1]); Z0 = Math.min(Z0, w.at[2]); } });
    var tris = []; var owner = []; var tops = []; var grid = new Map();
    input.items.forEach(function (it) {
      var P = it.pos; var I = it.ix;
      for (var k = 0; k + 2 < I.length; k += 3) {
        var a = I[k] * 3; var b = I[k + 1] * 3; var c = I[k + 2] * 3; var top = Math.max(P[a + 2], P[b + 2], P[c + 2]); if (!(top > Z0)) continue;
        var x0 = Math.max(X0, Math.min(P[a], P[b], P[c])); var x1 = Math.min(X1, Math.max(P[a], P[b], P[c])); var y0 = Math.max(Y0, Math.min(P[a + 1], P[b + 1], P[c + 1])); var y1 = Math.min(Y1, Math.max(P[a + 1], P[b + 1], P[c + 1]));
        if (x0 > x1 || y0 > y1) continue;
        var t = owner.length; owner.push(it.id); tops.push(top); tris.push(P[a], P[a + 1], P[a + 2], P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2], P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]);
        for (var cx = Math.floor((x0 - X0) / CELL); cx <= Math.floor((x1 - X0) / CELL); cx++) for (var cy = Math.floor((y0 - Y0) / CELL); cy <= Math.floor((y1 - Y0) / CELL); cy++) {
          var key = cx * 1048576 + cy; var list = grid.get(key); if (list) list.push(t); else grid.set(key, [t]);
        }
      }
    });
    var T = Float64Array.from(tris); tris = []; var seen = new Uint32Array(owner.length); var round = 0;
    /** Whether a triangle stands between two points; its ends do not count. */
    function meets(t, e, v) {
      var o = t * 9; var ax = T[o + 3]; var ay = T[o + 4]; var az = T[o + 5]; var bx = T[o + 6]; var by = T[o + 7]; var bz = T[o + 8];
      var px = v[1] * bz - v[2] * by; var py = v[2] * bx - v[0] * bz; var pz = v[0] * by - v[1] * bx; var det = ax * px + ay * py + az * pz; if (Math.abs(det) < 1e-12) return false;
      var sx = e[0] - T[o]; var sy = e[1] - T[o + 1]; var sz = e[2] - T[o + 2]; var u = (sx * px + sy * py + sz * pz) / det; if (u < -1e-9 || u > 1 + 1e-9) return false;
      var qx = sy * az - sz * ay; var qy = sz * ax - sx * az; var qz = sx * ay - sy * ax; var w = (v[0] * qx + v[1] * qy + v[2] * qz) / det; if (w < -1e-9 || u + w > 1 + 1e-9) return false;
      var s = (bx * qx + by * qy + bz * qz) / det; return s > 1e-6 && s < 1 - 1e-6;
    }
    /** The element between two points, 0 when there is none. */
    function between(e, p) {
      if (!owner.length) return 0;
      var v = [p[0] - e[0], p[1] - e[1], p[2] - e[2]]; var low = Math.min(e[2], p[2]); round++;
      // The squares the line of sight goes through, one after the other.
      var x = Math.floor((e[0] - X0) / CELL); var y = Math.floor((e[1] - Y0) / CELL); var xe = Math.floor((p[0] - X0) / CELL); var ye = Math.floor((p[1] - Y0) / CELL); var ix = v[0] > 0 ? 1 : -1; var iy = v[1] > 0 ? 1 : -1;
      var dx = v[0] ? Math.abs(CELL / v[0]) : Infinity; var dy = v[1] ? Math.abs(CELL / v[1]) : Infinity;
      var tx = v[0] ? ((x + (ix > 0 ? 1 : 0)) * CELL + X0 - e[0]) / v[0] : Infinity; var ty = v[1] ? ((y + (iy > 0 ? 1 : 0)) * CELL + Y0 - e[1]) / v[1] : Infinity;
      for (var left = Math.abs(xe - x) + Math.abs(ye - y); left >= 0; left--) {
        var list = grid.get(x * 1048576 + y);
        if (list) for (var i = 0; i < list.length; i++) { var t = list[i]; if (seen[t] === round) continue; seen[t] = round; if (tops[t] >= low && meets(t, e, v)) return owner[t]; }
        if (tx < ty) { x += ix; tx += dx; } else { y += iy; ty += dy; }
      }
      return 0;
    }
    /** Whether the road's surface between two distances rises over the line of sight, where that lies over the carriageway. */
    function hidden(e, p, da, db) {
      var a = placeAt(Math.min(da, db)).k + 1; var b = placeAt(Math.max(da, db)).k; var vx = p[0] - e[0]; var vy = p[1] - e[1];
      for (var k = a; k <= b; k++) {
        var i = Math.min(k, n - 2); var ux = L.x[i + 1] - L.x[i]; var uy = L.y[i + 1] - L.y[i]; var l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
        var along = vx * ux + vy * uy; if (Math.abs(along) < 1e-9) continue;
        var t = ((L.x[k] - e[0]) * ux + (L.y[k] - e[1]) * uy) / along; if (t <= 0 || t >= 1) continue;
        var side = -(e[0] + vx * t - L.x[k]) * uy + (e[1] + vy * t - L.y[k]) * ux; if (side > input.left || side < -input.right) continue;
        if (e[2] + (p[2] - e[2]) * t < L.z[k] - 1e-6) return true;
      }
      return false;
    }
    return input.looks.map(function (w) {
      var off = w.off || 0; var e = w.at || over(w.d, off, input.eye); var room = Math.max(0, w.dir > 0 ? ends[1] - w.d : w.d - ends[0]); var most = Math.min(w.most, room);
      var clear = function (s) { var to = w.d + w.dir * s; var p = over(to, off, input.object); return hidden(e, p, w.d, to) ? -1 : between(e, p); };
      var good = w.start || 0; var by = 0;
      for (var s = good + STEP; good < most; s += STEP) { var to = Math.min(s, most); by = clear(to); if (by) { var bad = to; while (bad - good > 0.02) { var mid = (good + bad) / 2; var now = clear(mid); if (now) { bad = mid; by = now; } else good = mid; } break; } good = to; }
      return { sight: good, by: by || (most < w.most ? -2 : 0), at: over(w.d + w.dir * good, off, input.object) };
    });
  }

  D.define('analysis/sight-core', [], () => ({ source: dataspatiumSightCore.toString(), compute: dataspatiumSightCore }));
})();
