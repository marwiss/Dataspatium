// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How far a point cloud's points lie from a model's elements (P-239), a function without outer references that analysis/cloud-checks
 * runs in a worker of its own and the tests call as it is. Each point is given to the element whose surface is nearest, when one is
 * within the reach; the others (furniture, people, trees, what lies further off) are only counted. An element's distances are
 * kept in steps of half a millimetre, so that millions of points take no more room than thousands. A scan that is a surface of
 * triangles (a phone's, P-155) is measured by points laid evenly over the triangles at the model. With `fit` it finds the small move
 * and the turn about the vertical that lay the scan best on the model instead (P-835).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>, points: Float64Array, frame: number[], ok: number,
   *   warn: number, reach: number, few: number, triangles?: Uint32Array|null, matrix?: number[]|null, most?: number, fit?: boolean}} input `points` x, y, z; `frame` [a, b, c, d, e, f, dz] takes a point to the model:
   *   x = a·X + b·Y + c, y = d·X + e·Y + f, z = Z + dz, with X and Y counted from `origin`; metres;
   *   `matrix` the same as three rows of four, for a scan placed by hand; `triangles` makes the points the corners of a surface, on
   *   which at most `most` points are laid
   * @returns {{elements: Array<{id: number, n: number, ok: number, warn: number, mean: number, p95: number, max: number, shift: number[], status: 'within'|'warning'|'outside'|'few'|'none'}>,
   *   points: number, near: number, inside: number, fit?: any}} `inside` the points in the model's box, `near` those given to an element;
   *   `fit` (with `fit`, and then no elements): see `fitted`
   */
  function dataspatiumCloudCore(input) {
    var STEP = 0.0005; var LEAF = 4;
    var reach = input.reach; var o = null; var i; var k;
    // ---- the triangles, near the origin, with their boxes ----
    var total = 0; input.items.forEach(function (it) { total += Math.floor(it.ix.length / 3); });
    var tri = new Float64Array(total * 9); var own = new Int32Array(total); var n = 0;
    var lo = [Infinity, Infinity, Infinity]; var hi = [-Infinity, -Infinity, -Infinity];
    input.items.forEach(function (it, e) {
      for (var j = 0; j + 2 < it.ix.length; j += 3) {
        for (var c = 0; c < 3; c++) for (var a = 0; a < 3; a++) {
          if (!o) o = [it.pos[0], it.pos[1], it.pos[2]];
          var v = it.pos[it.ix[j + c] * 3 + a] - o[a];
          tri[n * 9 + c * 3 + a] = v; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v;
        }
        own[n++] = e;
      }
    });
    // ---- a tree of boxes over them ----
    var order = new Int32Array(n); var mid = new Float64Array(n * 3);
    for (i = 0; i < n; i++) { order[i] = i; for (k = 0; k < 3; k++) mid[i * 3 + k] = (tri[i * 9 + k] + tri[i * 9 + 3 + k] + tri[i * 9 + 6 + k]) / 3; }
    var box = []; var kids = []; var from = []; var to = [];
    function build(a, b) {
      var at = from.length; var x = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; var m = x.slice();
      for (var j = a; j < b; j++) for (var c = 0; c < 9; c++) { var v = tri[order[j] * 9 + c]; var q = c % 3; if (v < x[q]) x[q] = v; if (v > x[q + 3]) x[q + 3] = v; }
      for (j = a; j < b; j++) for (q = 0; q < 3; q++) { v = mid[order[j] * 3 + q]; if (v < m[q]) m[q] = v; if (v > m[q + 3]) m[q + 3] = v; }
      box.push(x); kids.push(0); from.push(a); to.push(b);
      var ax = m[3] - m[0] > m[4] - m[1] ? (m[3] - m[0] > m[5] - m[2] ? 0 : 2) : (m[4] - m[1] > m[5] - m[2] ? 1 : 2);
      if (b - a <= LEAF || !(m[ax + 3] > m[ax])) return at;
      var part = order.subarray(a, b); part.sort(function (p, r) { return mid[p * 3 + ax] - mid[r * 3 + ax]; });
      var h = (a + b) >> 1;
      build(a, h); kids[at] = build(h, b);
      return at;
    }
    if (n) build(0, n);
    // ---- the nearest point of a triangle (Ericson, Real-Time Collision Detection, 5.1.5) ----
    var near = [0, 0, 0];
    function closest(t, px, py, pz) {
      var b = t * 9; var ax = tri[b]; var ay = tri[b + 1]; var az = tri[b + 2];
      var ux = tri[b + 3] - ax; var uy = tri[b + 4] - ay; var uz = tri[b + 5] - az; var vx = tri[b + 6] - ax; var vy = tri[b + 7] - ay; var vz = tri[b + 8] - az;
      var qx = px - ax; var qy = py - ay; var qz = pz - az;
      var d1 = ux * qx + uy * qy + uz * qz; var d2 = vx * qx + vy * qy + vz * qz; var s = 0; var w = 0;
      if (d1 > 0 || d2 > 0) {
        var uu = ux * ux + uy * uy + uz * uz; var uv = ux * vx + uy * vy + uz * vz; var vv = vx * vx + vy * vy + vz * vz;
        var d3 = d1 - uu; var d4 = d2 - uv; var d5 = d1 - uv; var d6 = d2 - vv;
        var vc = d1 * d4 - d3 * d2; var vb = d5 * d2 - d1 * d6; var va = d3 * d6 - d5 * d4;
        if (d3 >= 0 && d4 <= d3) s = 1;
        else if (vc <= 0 && d1 >= 0 && d3 <= 0) s = d1 / (d1 - d3 || 1);
        else if (d6 >= 0 && d5 <= d6) w = 1;
        else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6 || 1);
        else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); s = 1 - w; } else { var de = 1 / (va + vb + vc || 1); s = vb * de; w = vc * de; }
        // In the face the weight of the second corner is vb, of the third vc; on the edges as set above.
      }
      near[0] = ax + ux * s + vx * w; near[1] = ay + uy * s + vy * w; near[2] = az + uz * s + vz * w;
      var ex = px - near[0]; var ey = py - near[1]; var ez = pz - near[2];
      return ex * ex + ey * ey + ez * ez;
    }
    function away(x, px, py, pz) {
      var dx = px < x[0] ? x[0] - px : px > x[3] ? px - x[3] : 0; var dy = py < x[1] ? x[1] - py : py > x[4] ? py - x[4] : 0; var dz = pz < x[2] ? x[2] - pz : pz > x[5] ? pz - x[5] : 0;
      return dx * dx + dy * dy + dz * dz;
    }
    // ---- the points ----
    var bins = Math.ceil(reach / STEP) + 1;
    var stats = input.items.map(function () { return { n: 0, ok: 0, warn: 0, sum: 0, max: 0, s: [0, 0, 0], h: null }; });
    var P = input.points; var f = input.frame; var M = input.matrix || [f[0], f[1], 0, f[2], f[3], f[4], 0, f[5], 0, 0, 1, f[6]]; var inside = 0; var given = 0; var stack = new Int32Array(256);
    /** A point of the scan in the model, from the origin. */
    function laid(i, out, at) { for (var r = 0; r < 3; r++) out[at + r] = M[r * 4] * P[i] + M[r * 4 + 1] * P[i + 1] + M[r * 4 + 2] * P[i + 2] + M[r * 4 + 3] - o[r]; }
    function one(x, y, z) {
      if (!(x >= lo[0] - reach && x <= hi[0] + reach && y >= lo[1] - reach && y <= hi[1] + reach && z >= lo[2] - reach && z <= hi[2] + reach)) return;
      inside++;
      if (kept) { kept.push(x, y, z); return; }
      var hit = search(x, y, z, reach);
      if (hit < 0) return;
      given++;
      var st = stats[own[hit]]; var dist = Math.hypot(x - at3[0], y - at3[1], z - at3[2]);
      if (!st.h) st.h = new Uint32Array(bins);
      st.h[Math.min(bins - 1, Math.floor(dist / STEP))]++; st.n++; st.sum += dist; if (dist > st.max) st.max = dist;
      if (dist <= input.ok) st.ok++; else if (dist <= input.warn) st.warn++;
      st.s[0] += x - at3[0]; st.s[1] += y - at3[1]; st.s[2] += z - at3[2];
    }
    /** The triangle nearest a point within `far`, with its nearest point in `at3`; -1 for none. */
    var at3 = [0, 0, 0]; var kept = input.fit ? /** @type {number[]} */ ([]) : null;
    function search(x, y, z, far) {
      var best = far * far; var who = -1; var top = 0;
      stack[top++] = 0;
      while (top) {
        var at = stack[--top];
        if (away(box[at], x, y, z) > best) continue;
        if (kids[at]) {
          var l = at + 1; var r = kids[at];
          // The nearer box last on the stack, so that it is looked in first.
          if (away(box[l], x, y, z) < away(box[r], x, y, z)) { stack[top++] = r; stack[top++] = l; } else { stack[top++] = l; stack[top++] = r; }
          continue;
        }
        for (var j = from[at]; j < to[at]; j++) { var d = closest(order[j], x, y, z); if (d <= best) { best = d; who = order[j]; at3[0] = near[0]; at3[1] = near[1]; at3[2] = near[2]; } }
      }
      return who;
    }
    /**
     * The move that lays the points on the surfaces: the points' nearest surfaces, the move that takes them there along the surfaces'
     * normals by least squares (translation and turn about the vertical through the points' middle), again until it stands still, with a
     * shorter and shorter reach. A point far from the rest's agreement weighs little (Tukey), so that a wall built elsewhere, furniture
     * and people do not pull. A direction the surfaces say nothing of when it stands still is named in `loose` (x, y, z, turn).
     * @param {number[]} pts x, y, z from the origin
     */
    function fitted(pts) {
      var MOST = 20000; var SHARE = 0.02; var all = Math.floor(pts.length / 3); var step = Math.max(1, Math.ceil(all / MOST)); var i; var a; var b; var use = [];
      // Every so manieth point; those that never come near the model are only counted.
      for (i = 0; i < all; i += step) if (search(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], reach) >= 0) use.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
      var m = use.length / 3; if (m < 100) return { points: m };
      var c = [0, 0, 0]; for (i = 0; i < m; i++) for (a = 0; a < 3; a++) c[a] += use[i * 3 + a] / m;
      var L = 0; for (i = 0; i < m; i++) L += Math.pow(use[i * 3] - c[0], 2) + Math.pow(use[i * 3 + 1] - c[1], 2); L = Math.sqrt(L / m) || 1;
      var t = [0, 0, 0]; var turn = 0; var loose = [0, 0, 0, 0];
      var res = new Float64Array(m); var J = new Float64Array(m * 4);
      function place(i) { var x = use[i * 3] - c[0]; var y = use[i * 3 + 1] - c[1]; var cs = Math.cos(turn); var sn = Math.sin(turn); return [c[0] + cs * x - sn * y + t[0], c[1] + sn * x + cs * y + t[1], use[i * 3 + 2] + t[2]]; }
      function middle(list) { list.sort(function (p, q) { return p - q; }); return list.length ? list[list.length >> 1] : 0; }
      /** The distances now: the middle one, and the share within the limit for within, a point beyond the reach counted as that far. */
      function state() { var d = []; var ok = 0; for (var i = 0; i < m; i++) { var p = place(i); var h = search(p[0], p[1], p[2], reach); var v = h < 0 ? reach : Math.hypot(p[0] - at3[0], p[1] - at3[1], p[2] - at3[2]); d.push(v); if (v <= input.ok) ok++; } return { middle: middle(d), within: ok / m }; }
      var before = state(); var far = reach;
      for (var round = 0; round < 60; round++) {
        var used = 0; var sizes = [];
        for (i = 0; i < m; i++) {
          var p = place(i); var h = search(p[0], p[1], p[2], far); if (h < 0) continue;
          var g = h * 9; var ux = tri[g + 3] - tri[g]; var uy = tri[g + 4] - tri[g + 1]; var uz = tri[g + 5] - tri[g + 2]; var vx = tri[g + 6] - tri[g]; var vy = tri[g + 7] - tri[g + 1]; var vz = tri[g + 8] - tri[g + 2];
          var nx = uy * vz - uz * vy; var ny = uz * vx - ux * vz; var nz = ux * vy - uy * vx; var len = Math.hypot(nx, ny, nz); if (!(len > 0)) continue;
          nx /= len; ny /= len; nz /= len;
          var dx = p[0] - at3[0]; var dy = p[1] - at3[1]; var dz = p[2] - at3[2]; var e = nx * dx + ny * dy + nz * dz;
          // Beside the edge of a surface the distance is not along its normal and says nothing of it.
          if (e * e < 0.5 * (dx * dx + dy * dy + dz * dz)) continue;
          var o4 = used * 4; J[o4] = nx; J[o4 + 1] = ny; J[o4 + 2] = nz; J[o4 + 3] = (ny * (p[0] - c[0] - t[0]) - nx * (p[1] - c[1] - t[1])) / L; res[used++] = e; sizes.push(Math.abs(e));
        }
        if (used < 50) break;
        var cut = Math.max(0.005, 4.685 * 1.4826 * middle(sizes)); var A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; var G = [0, 0, 0, 0]; var W = 0;
        for (i = 0; i < used; i++) {
          var r = res[i] / cut; if (r * r >= 1) continue; var w = (1 - r * r) * (1 - r * r); W += w;
          for (a = 0; a < 4; a++) { G[a] -= w * J[i * 4 + a] * res[i]; for (b = 0; b < 4; b++) A[a][b] += w * J[i * 4 + a] * J[i * 4 + b]; }
        }
        if (!W) break;
        var own4 = eigen4(A); var d = [0, 0, 0, 0]; loose = [0, 0, 0, 0];
        for (var k4 = 0; k4 < 4; k4++) {
          var dot = 0; for (a = 0; a < 4; a++) dot += own4.vectors[a][k4] * G[a];
          if (own4.values[k4] < SHARE * W) { for (a = 0; a < 4; a++) loose[a] += own4.vectors[a][k4] * own4.vectors[a][k4]; continue; }
          for (a = 0; a < 4; a++) d[a] += own4.vectors[a][k4] * dot / own4.values[k4];
        }
        for (a = 0; a < 3; a++) t[a] += d[a]; turn += d[3] / L;
        if (Math.hypot(d[0], d[1], d[2], d[3]) < 0.00005) { if (far <= input.warn || far <= reach / 4) break; far /= 2; }
      }
      var after = state();
      return { points: m, move: t, turn: turn, about: [c[0] + o[0], c[1] + o[1], c[2] + o[2]], before: before, after: after, loose: loose.map(function (v) { return v > 0.2; }) };
    }
    /** The eigenvalues and eigenvectors (as columns) of a symmetric 4 by 4 matrix, by Jacobi's turns. */
    function eigen4(A) {
      var V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
      for (var turn = 0; turn < 30; turn++) {
        var off = 0;
        for (var p = 0; p < 3; p++) for (var q = p + 1; q < 4; q++) {
          off += A[p][q] * A[p][q]; if (Math.abs(A[p][q]) < 1e-300) continue;
          var th = (A[q][q] - A[p][p]) / (2 * A[p][q]); var tt = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)); var cs = 1 / Math.sqrt(tt * tt + 1); var sn = tt * cs; var k; var x; var y;
          for (k = 0; k < 4; k++) { x = A[k][p]; y = A[k][q]; A[k][p] = cs * x - sn * y; A[k][q] = sn * x + cs * y; }
          for (k = 0; k < 4; k++) { x = A[p][k]; y = A[q][k]; A[p][k] = cs * x - sn * y; A[q][k] = sn * x + cs * y; }
          for (k = 0; k < 4; k++) { x = V[k][p]; y = V[k][q]; V[k][p] = cs * x - sn * y; V[k][q] = sn * x + cs * y; }
        }
        if (off < 1e-24) break;
      }
      return { values: [A[0][0], A[1][1], A[2][2], A[3][3]], vectors: V };
    }
    var q = new Float64Array(9); var T = input.triangles; var count = P.length / 3;
    if (!T) { for (i = 0; i + 2 < P.length && n; i += 3) { laid(i, q, 0); one(q[0], q[1], q[2]); } } else if (n) {
      // The triangles at the model, by area: a point every SPACE metres, fewer when that is more than `most`.
      var SPACE = 0.02; var areaOf = function (t) {
        for (var c = 0; c < 3; c++) laid(T[t + c] * 3, q, c * 3);
        for (var a = 0; a < 3; a++) if (!(Math.min(q[a], q[a + 3], q[a + 6]) <= hi[a] + reach && Math.max(q[a], q[a + 3], q[a + 6]) >= lo[a] - reach)) return 0;
        var ux = q[3] - q[0]; var uy = q[4] - q[1]; var uz = q[5] - q[2]; var vx = q[6] - q[0]; var vy = q[7] - q[1]; var vz = q[8] - q[2];
        return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      };
      var all = 0; for (i = 0; i + 2 < T.length; i += 3) all += areaOf(i);
      var dense = Math.min(1 / (SPACE * SPACE), (input.most || 2000000) / (all || 1)); var due = 0; count = 0;
      for (i = 0; i + 2 < T.length; i += 3) {
        // The points follow a fixed even sequence, so that the answer is the same every time.
        for (due += areaOf(i) * dense; count < due; count++) {
          var u = (count * 0.7548776662466927) % 1; var w = (count * 0.5698402909980532) % 1; if (u + w > 1) { u = 1 - u; w = 1 - w; }
          one(q[0] + (q[3] - q[0]) * u + (q[6] - q[0]) * w, q[1] + (q[4] - q[1]) * u + (q[7] - q[1]) * w, q[2] + (q[5] - q[2]) * u + (q[8] - q[2]) * w);
        }
      }
    }
    if (kept) return { points: count, inside: inside, near: 0, elements: [], fit: fitted(kept) };
    return {
      points: count, inside: inside, near: given,
      elements: stats.map(function (s, e) {
        var p95 = 0;
        if (s.h) { var want = Math.ceil(s.n * 0.95); var seen = 0; for (var b = 0; b < bins; b++) { seen += s.h[b]; if (seen >= want) { p95 = Math.min(s.max, (b + 1) * STEP); break; } } }
        return { id: input.items[e].id, n: s.n, ok: s.ok, warn: s.warn, mean: s.n ? s.sum / s.n : 0, p95: p95, max: s.max, shift: s.s.map(function (v) { return s.n ? v / s.n : 0; }),
          status: !s.n ? 'none' : s.n < input.few ? 'few' : p95 <= input.ok ? 'within' : p95 <= input.warn ? 'warning' : 'outside' };
      }),
    };
  }

  D.define('analysis/cloud-core', [], () => ({ compute: dataspatiumCloudCore, source: dataspatiumCloudCore.toString() }));
})();
