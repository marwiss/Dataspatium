// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core of the measured road against the designed one (P-1959, analysis/line-deviation), run in a worker of its own, so the function
 * has no outer references. Each measured point is given its place along the line, and its height is held against the upper side of the
 * model's surfaces straight under or over it. The points beside the ends of the line and outside the width are counted and left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>, points: Float64Array, matrix: number[], line: {x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>, d: ArrayLike<number>},
   *   left: number, right: number, length: number, ok: number, reach: number, few: number, share?: number, side?: number, meant?: boolean}} input matrix: three rows of four that take a point to the model;
   *   line: points along it, close together, z NaN where its profile does not reach; left, right: how far out from the line it is measured; length: a section's; ok: the tolerance;
   *   reach: a point further than this from every surface is of something else; few: the least points a section is judged by; share: how many of them are to be within; side: the width of a step across (m);
   *   meant: every point was measured on the road on purpose, so one beyond the reach is held against the surface under or over it all the same and is not left out
   * @returns {{sections: any[], points: number, ends: number, beside: number, away: number, used: number}} sections: from, to, n, mean, worst (with its sign), ok (points within), state and
   *   across: [offset, the design's height over the line, the mean deviation, n]; ends: points beside the line's ends, beside: outside the width, away: with no surface within the reach
   */
  function dataspatiumDeviationCore(input) {
    var L = input.line; var n = L.x.length; var P = input.points; var M = input.matrix; var SIDE = input.side || 0.25; var CELL = 5; var CLIMB = 0.7; var PAST = 0.05; var wide = Math.max(input.left, input.right); var out = { sections: /** @type {any[]} */ ([]), points: Math.floor(P.length / 3), ends: 0, beside: 0, away: 0, used: 0 };
    var o = [L.x[0], L.y[0]]; var i;
    // The pieces are straight, so that a point far out in a curve can stand a little before the first one (PAST).
    // An engine draws a curve as straight pieces some metres long, which lie nearer the curve's middle than the road does: a point is moved
    // as far before it is held against a piece (G758), at most SAG. A piece that lies further off is not one of the road along the line.
    var SAG = 0.3; var LOOK = 10;
    // The line's pieces and the surfaces that look up, in squares in plan.
    var pieces = new Map(); var grid = new Map(); var pad = wide + CELL;
    function put(map, x0, x1, y0, y1, v) { for (var cx = Math.floor((x0 - o[0]) / CELL); cx <= Math.floor((x1 - o[0]) / CELL); cx++) for (var cy = Math.floor((y0 - o[1]) / CELL); cy <= Math.floor((y1 - o[1]) / CELL); cy++) { var key = cx * 1048576 + cy; var list = map.get(key); if (list) list.push(v); else map.set(key, [v]); } }
    function at(map, x, y) { return map.get(Math.floor((x - o[0]) / CELL) * 1048576 + Math.floor((y - o[1]) / CELL)); }
    var X0 = Infinity; var X1 = -Infinity; var Y0 = Infinity; var Y1 = -Infinity;
    for (i = 0; i + 1 < n; i++) { var a = [Math.min(L.x[i], L.x[i + 1]) - pad, Math.max(L.x[i], L.x[i + 1]) + pad, Math.min(L.y[i], L.y[i + 1]) - pad, Math.max(L.y[i], L.y[i + 1]) + pad]; put(pieces, a[0], a[1], a[2], a[3], i); X0 = Math.min(X0, a[0]); X1 = Math.max(X1, a[1]); Y0 = Math.min(Y0, a[2]); Y1 = Math.max(Y1, a[3]); }
    var tris = []; var whose = []; var count = 0;
    input.items.forEach(function (it, w) {
      var p = it.pos; var I = it.ix;
      for (var k = 0; k + 2 < I.length; k += 3) {
        var a = I[k] * 3; var b = I[k + 1] * 3; var c = I[k + 2] * 3; var ux = p[b] - p[a]; var uy = p[b + 1] - p[a + 1]; var uz = p[b + 2] - p[a + 2]; var vx = p[c] - p[a]; var vy = p[c + 1] - p[a + 1]; var vz = p[c + 2] - p[a + 2]; var nz = ux * vy - uy * vx;
        // A side that stands has no height to hold a point against.
        if (Math.abs(nz) < 1e-9 || Math.abs(nz) < 0.2 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz)) continue;
        var x0 = Math.min(p[a], p[b], p[c]); var x1 = Math.max(p[a], p[b], p[c]); var y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]); var y1 = Math.max(p[a + 1], p[b + 1], p[c + 1]); if (x1 < X0 || x0 > X1 || y1 < Y0 || y0 > Y1) continue;
        tris.push(p[a], p[a + 1], p[a + 2], ux, uy, uz, vx, vy, vz, nz); whose.push(w); put(grid, Math.max(x0 - SAG, X0), Math.min(x1 + SAG, X1), Math.max(y0 - SAG, Y0), Math.min(y1 + SAG, Y1), count++);
      }
    });
    var T = Float64Array.from(tris); tris = []; var W = Int32Array.from(whose); whose = [];
    /** Where the line is at a distance along it, straight on past its ends. */
    function lineAt(d) {
      var k = Math.max(0, Math.min(n - 2, Math.floor((d - L.d[0]) / (L.d[n - 1] - L.d[0]) * (n - 1)))); while (k > 0 && L.d[k] > d) k--; while (k < n - 2 && L.d[k + 1] < d) k++;
      var f = (d - L.d[k]) / ((L.d[k + 1] - L.d[k]) || 1); return [L.x[k] + f * (L.x[k + 1] - L.x[k]), L.y[k] + f * (L.y[k + 1] - L.y[k])];
    }
    /** How far to the left of the line at d its chord from t0 before to t1 after lies; dx, dy: the line's way there. */
    function chord(d, t0, t1, dx, dy) { var a = lineAt(d + t0); var b = lineAt(d + t1); var m = lineAt(d); var f = -t0 / (t1 - t0); return -(a[0] + f * (b[0] - a[0]) - m[0]) * dy + (a[1] + f * (b[1] - a[1]) - m[1]) * dx; }
    /**
     * The upper side at a place that a height is held against, NaN for none: from the nearest surface up over the layers that lie on it, none
     * thicker than CLIMB, so that a road built low is not held against a layer under its surface, nor a road under a bridge against the bridge.
     */
    var H = /** @type {number[]} */ ([]);
    function surface(x, y, z, d, dx, dy) {
      var k = chord(d, -LOOK, LOOK, dx, dy) * 2 / (LOOK * LOOK); var h = NaN; if (Math.abs(k) > 1e-5) { var a = lineAt(d - 0.5); var b = lineAt(d + 0.5); var l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; h = under(x, y, z, d, (b[0] - a[0]) / l, (b[1] - a[1]) / l, k); } return h === h ? h : under(x, y, z, d, 0, 0, 0);
    }
    /** @param {number} k how much the line turns, to the left over nought: what lies out in a curve is as long as its share of the radius. */
    function under(x, y, z, d, dx, dy, k) {
      var list = at(grid, x, y); var best = NaN; if (!list) return best; H.length = 0; var turned = k !== 0; var m = turned ? lineAt(d) : null; var o0 = m ? -(x - m[0]) * dy + (y - m[1]) * dx : 0; var EDGE = turned ? -0.002 : -1e-9;
      if (turned) {
        // How far each body's piece here goes before and after the place: all its triangles over the place, since one of them may be a part of it.
        var reach = {}; var shift = {}; var key;
        for (var i = 0; i < list.length; i++) {
          var g = list[i] * 10; var px = x - T[g]; var py = y - T[g + 1]; var ta = -(px * dx + py * dy); var tb = ta + T[g + 3] * dx + T[g + 4] * dy; var tc = ta + T[g + 6] * dx + T[g + 7] * dy; var oa = o0 + px * dy - py * dx;
          ta /= Math.max(0.2, 1 - k * oa); tb /= Math.max(0.2, 1 - k * (oa - T[g + 3] * dy + T[g + 4] * dx)); tc /= Math.max(0.2, 1 - k * (oa - T[g + 6] * dy + T[g + 7] * dx));
          var t0 = Math.min(ta, tb, tc); var t1 = Math.max(ta, tb, tc); if (t0 > 0 || t1 < 0) continue; var r = reach[W[list[i]]]; if (!r) reach[W[list[i]]] = [t0, t1]; else { if (t0 < r[0]) r[0] = t0; if (t1 > r[1]) r[1] = t1; }
        }
        for (key in reach) { var e = reach[key]; var s = e[1] - e[0] > 0.5 ? chord(d, e[0], e[1], dx, dy) * Math.max(0.2, 1 - k * o0) : 0; shift[key] = Math.abs(s) <= SAG ? s : 0; }
      }
      for (var j = 0; j < list.length; j++) {
        var t = list[j] * 10; var qx = x - T[t]; var qy = y - T[t + 1];
        if (turned) { var off = shift[W[list[j]]]; if (off) { qx -= off * dy; qy += off * dx; } }
        var u = (qx * T[t + 7] - qy * T[t + 6]) / T[t + 9]; var w = (T[t + 3] * qy - T[t + 4] * qx) / T[t + 9]; if (u < EDGE || w < EDGE || u + w > 1 - EDGE) continue;
        var h = T[t + 2] + u * T[t + 5] + w * T[t + 8]; H.push(h); if (!(Math.abs(h - z) >= Math.abs(best - z))) best = h;
      }
      for (var up = true; up;) { up = false; for (j = 0; j < H.length; j++) if (H[j] > best && H[j] - best <= CLIMB) { best = H[j]; up = true; } }
      return input.meant || Math.abs(best - z) <= input.reach ? best : NaN;
    }
    var from = L.d[0]; var total = L.d[n - 1] - from; var many = Math.max(1, Math.ceil(total / input.length - 1e-6)); var S = [];
    for (i = 0; i < many; i++) S.push({ n: 0, sum: 0, worst: 0, ok: 0, across: new Map() });
    for (i = 0; i + 2 < P.length; i += 3) {
      var x = M[0] * P[i] + M[1] * P[i + 1] + M[2] * P[i + 2] + M[3]; var y = M[4] * P[i] + M[5] * P[i + 1] + M[6] * P[i + 2] + M[7]; var z = M[8] * P[i] + M[9] * P[i + 1] + M[10] * P[i + 2] + M[11];
      var list = at(pieces, x, y); if (!list) { out.beside++; continue; }
      var near = Infinity; var d = 0; var off = 0; var base = 0; var past = false; var wx = 0; var wy = 0;
      for (var j = 0; j < list.length; j++) {
        var k = list[j]; var dx = L.x[k + 1] - L.x[k]; var dy = L.y[k + 1] - L.y[k]; var l = Math.hypot(dx, dy); if (!(l > 1e-9)) continue; dx /= l; dy /= l;
        var s = (x - L.x[k]) * dx + (y - L.y[k]) * dy; var h = -(x - L.x[k]) * dy + (y - L.y[k]) * dx; var c = Math.max(0, Math.min(l, s)); var r = Math.hypot(s - c, h);
        if (r < near - 1e-9) { near = r; wx = dx; wy = dy; d = L.d[k] + c; off = h < 0 ? -r : r; base = L.z[k] + (L.z[k + 1] - L.z[k]) * c / l; past = (k === 0 && s < -PAST) || (k === n - 2 && s > l + PAST); }
      }
      if (off > input.left || off < -input.right) { out.beside++; continue; }
      if (past) { out.ends++; continue; }
      var top = surface(x, y, z, d, wx, wy); if (top !== top) { out.away++; continue; }
      var e = z - top; var sec = S[Math.min(many - 1, Math.floor((d - from) / input.length))]; sec.n++; sec.sum += e; if (Math.abs(e) > Math.abs(sec.worst)) sec.worst = e; if (Math.abs(e) <= input.ok + 1e-9) sec.ok++; out.used++;
      if (base === base) { var q = Math.floor(off / SIDE); var bin = sec.across.get(q); if (!bin) sec.across.set(q, bin = [0, 0, 0]); bin[0] += top - base; bin[1] += e; bin[2]++; }
    }
    out.sections = S.map(function (s, i) {
      var share = s.n ? s.ok / s.n : 0;
      return { from: from + i * input.length, to: Math.min(from + total, from + (i + 1) * input.length), n: s.n, mean: s.n ? s.sum / s.n : null, worst: s.n ? s.worst : null, ok: s.ok, state: !s.n ? 'none' : s.n < input.few ? 'few' : share >= (input.share || 0.95) ? 'ok' : 'outside',
        across: Array.from(s.across.keys()).sort(function (a, b) { return a - b; }).map(function (q) { var b = s.across.get(q); return [(q + 0.5) * SIDE, b[0] / b[2], b[1] / b[2], b[2]]; }) };
    });
    return out;
  }

  D.define('analysis/deviation-core', [], () => ({ source: dataspatiumDeviationCore.toString(), compute: dataspatiumDeviationCore }));
})();
