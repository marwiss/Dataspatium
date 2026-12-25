// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A way for a pipe or a duct past what stands in its way (P-429), a function without outer references that analysis/route runs in a
 * worker of its own and the tests call as it is. Metres, Z up, in the axes the run is to follow (the storey's).
 *
 * The space round the two ends is a grid whose lines go through both of them. A stretch between two neighbours of the grid is closed
 * when the pipe's own box along it, its size and the clearance round it, meets a triangle of an element. The way is the cheapest
 * through what is open (A* over the place, the direction and how far it has gone since it last turned), so a bend always has room for
 * its radius on both sides. Up to three ways are given: a balanced one, one with as few bends as possible, and one that keeps from
 * the first. A wall or a slab that may be passed costs extra, so it is passed straight and only when it pays.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{tri: ArrayLike<number>, kinds?: ArrayLike<number>, bodies?: ArrayLike<number>|null, bars?: Array<{a: number[], b: number[], r: number}>, start: number[], end: number[], startDir?: number[]|null, endDir?: number[]|null,
   *   freeStart?: boolean, freeEnd?: boolean, across: number, upright: number, clearance: number, leg: number, slant?: boolean, down?: boolean, fall?: number,
   *   margin?: number[], most?: number}} input
   *   tri: nine numbers a triangle; kinds: a triangle's kind, 0 what never can be passed, 1 what can (a wall, a slab the person lets through);
   *   bodies: the element each triangle belongs to when it is given whole, whose inside then counts as well as its faces, -1 for the others;
   *   bars: runs drawn already, as lines with their radius; startDir: the way out of the port it starts at, endDir: the way into the one it ends at; freeStart, freeEnd:
   *   an open port, whose own element may be nearer than the clearance; across, upright: the outer size; leg: the shortest stretch between two bends;
   *   slant: 45° on a level too; down: never upwards (a drain); fall: metres a metre, which the room below and above must hold; margin: how far round the ends it looks, sideways and in height
   * @returns {{ways: Array<{pts: number[][], length: number, bends: number, passes: number}>, why: ''|'start'|'end'|'none'|'far'}}
   */
  function dataspatiumRouteCore(input) {
    var S = input.start; var E = input.end; var tri = input.tri; var margin = input.margin || [3, 1.5];
    var DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    if (input.slant) DIRS.push([1, 1, 0], [-1, -1, 0], [1, -1, 0], [-1, 1, 0]);
    var ND = DIRS.length; var MOST = input.most || 6e6;
    var lo = [0, 1, 2].map(function (k) { return Math.min(S[k], E[k]) - (k < 2 ? margin[0] : margin[1]); });
    var hi = [0, 1, 2].map(function (k) { return Math.max(S[k], E[k]) + (k < 2 ? margin[0] : margin[1]); });
    // The step: a third of the shortest stretch, coarser where the room is large.
    var step = Math.min(0.25, Math.max(0.05, input.leg / 3)); var M = 1;
    for (;; step *= 1.25) {
      M = Math.max(1, Math.ceil(input.leg / step - 1e-6));
      var n = [0, 1, 2].reduce(function (a, k) { return a * ((hi[k] - lo[k]) / step + 3); }, 1);
      if (n * ND * M <= MOST) break;
      if (step > 1) return { ways: [], why: 'far' };
    }
    /** The grid's lines on an axis: from the start by the step, one through the end in place of the one nearest to it. */
    var lines = [0, 1, 2].map(function (k) {
      var out = [];
      for (var i = -Math.floor((S[k] - lo[k]) / step); S[k] + i * step <= hi[k] + 1e-9; i++) out.push(S[k] + i * step);
      if (Math.abs(E[k] - S[k]) > 1e-6) {
        out = out.filter(function (v) { return v === S[k] || Math.abs(v - E[k]) > step * 0.4; });
        out.push(E[k]); out.sort(function (a, b) { return a - b; });
      }
      return out;
    });
    var X = lines[0]; var Y = lines[1]; var Z = lines[2]; var nx = X.length; var ny = Y.length; var nz = Z.length; var N = nx * ny * nz;
    var at = function (p) { return [0, 1, 2].map(function (k) { return lines[k].findIndex(function (v) { return Math.abs(v - p[k]) < 1e-6; }); }); };
    var s0 = at(S); var e0 = at(E);
    var node = function (i, j, k) { return (k * ny + j) * nx + i; };
    var startNode = node(s0[0], s0[1], s0[2]); var endNode = node(e0[0], e0[1], e0[2]);
    // For each node, its stretches toward +x, +y, +z, +x+y and +x-y: 1 closed, 2 through what may be passed.
    var shut = new Uint8Array(N * 5);
    var half = [input.across / 2 + input.clearance, input.across / 2 + input.clearance, input.upright / 2 + input.clearance];
    // With a fall the run is lower at its end than the way drawn, or lifted to meet a port.
    half[2] += (input.fall || 0) * (Math.abs(E[0] - S[0]) + Math.abs(E[1] - S[1]));
    var below = function (list, v) { var a = 0; var b = list.length; while (a < b) { var m = (a + b) >> 1; if (list[m] < v) a = m + 1; else b = m; } return a; };

    /** Whether a triangle, from the box's middle, meets a box of half sizes h that is turned q (cos, sin) in plan. */
    function meets(ax, ay, az, bx, by, bz, cx, cy, cz, hx, hy, hz, c, s) {
      var t;
      if (s) { t = ax * c + ay * s; ay = ay * c - ax * s; ax = t; t = bx * c + by * s; by = by * c - bx * s; bx = t; t = cx * c + cy * s; cy = cy * c - cx * s; cx = t; }
      if (Math.min(ax, bx, cx) >= hx || Math.max(ax, bx, cx) <= -hx || Math.min(ay, by, cy) >= hy || Math.max(ay, by, cy) <= -hy || Math.min(az, bz, cz) >= hz || Math.max(az, bz, cz) <= -hz) return false;
      var ux = bx - ax; var uy = by - ay; var uz = bz - az; var vx = cx - ax; var vy = cy - ay; var vz = cz - az;
      var px = uy * vz - uz * vy; var py = uz * vx - ux * vz; var pz = ux * vy - uy * vx;
      var flat = hx * Math.abs(px) + hy * Math.abs(py) + hz * Math.abs(pz);
      if (flat > 1e-12 && Math.abs(px * ax + py * ay + pz * az) >= flat) return false;
      var ex = [ux, vx, cx - bx]; var ey = [uy, vy, cy - by]; var ez = [uz, vz, cz - bz];
      for (var i = 0; i < 3; i++) {
        for (var k = 0; k < 3; k++) {
          var lx = k === 0 ? 0 : k === 1 ? ez[i] : -ey[i]; var ly = k === 0 ? -ez[i] : k === 1 ? 0 : ex[i]; var lz = k === 0 ? ey[i] : k === 1 ? -ex[i] : 0;
          var p = ax * lx + ay * ly + az * lz; var q = bx * lx + by * ly + bz * lz; var w = cx * lx + cy * ly + cz * lz;
          var r = hx * Math.abs(lx) + hy * Math.abs(ly) + hz * Math.abs(lz);
          if (r > 1e-12 && (Math.min(p, q, w) >= r || Math.max(p, q, w) <= -r)) return false;
        }
      }
      return true;
    }
    var R2 = Math.SQRT1_2;
    /** Near an open port its own element is no hindrance. */
    var near = Math.max(half[0], half[2]) + 1.5 * step;
    var freed = function (x, y, z) {
      return (input.freeStart && Math.abs(x - S[0]) + Math.abs(y - S[1]) + Math.abs(z - S[2]) <= near) || (input.freeEnd && Math.abs(x - E[0]) + Math.abs(y - E[1]) + Math.abs(z - E[2]) <= near);
    };
    /** Closes what a triangle, or a line with a radius (a flat triangle), stands in. */
    function close(a, b, c, r, mark) {
      var l = [0, 1, 2].map(function (k) { return Math.max(0, below(lines[k], Math.min(a[k], b[k], c[k]) - half[k] - r) - 1); });
      var u = [0, 1, 2].map(function (k) { return Math.min(lines[k].length - 1, below(lines[k], Math.max(a[k], b[k], c[k]) + half[k] + r)); });
      for (var k = l[2]; k <= u[2]; k++) for (var j = l[1]; j <= u[1]; j++) for (var i = l[0]; i <= u[0]; i++) {
        var o = node(i, j, k) * 5; var x = X[i]; var y = Y[j]; var z = Z[k];
        for (var w = 0; w < (input.slant ? 5 : 3); w++) {
          if (shut[o + w] === 1 || shut[o + w] === mark) continue;
          var dx = w === 0 || w > 2 ? (i + 1 < nx ? X[i + 1] - x : 0) : 0; var dy = w === 1 || w === 3 ? (j + 1 < ny ? Y[j + 1] - y : 0) : w === 4 ? (j ? Y[j - 1] - y : 0) : 0;
          var dz = w === 2 && k + 1 < nz ? Z[k + 1] - z : 0;
          var mx = x + dx / 2; var my = y + dy / 2; var mz = z + dz / 2;
          if (freed(mx, my, mz)) continue;
          var hx = w === 0 ? dx / 2 : w > 2 ? Math.hypot(dx, dy) / 2 : half[0]; var hy = w === 1 ? dy / 2 : half[1]; var hz = w === 2 ? dz / 2 : half[2];
          if (meets(a[0] - mx, a[1] - my, a[2] - mz, b[0] - mx, b[1] - my, b[2] - mz, c[0] - mx, c[1] - my, c[2] - mz, hx + (w === 0 || w > 2 ? 1e-6 : r), hy + (w === 1 ? 1e-6 : r), hz + (w === 2 ? 1e-6 : r), w > 2 ? R2 : 1, w === 3 ? R2 : w === 4 ? -R2 : 0)) shut[o + w] = mark;
        }
      }
    }
    for (var f = 0; f + 8 < tri.length; f += 9) {
      close([tri[f], tri[f + 1], tri[f + 2]], [tri[f + 3], tri[f + 4], tri[f + 5]], [tri[f + 6], tri[f + 7], tri[f + 8]], 0, input.kinds && input.kinds[f / 9] ? 2 : 1);
    }
    /** What is between a whole element's faces is closed too, or passed: along each line of the grid, every other stretch between them. */
    function fill(list) {
      var hits = new Map(); var mark = input.kinds && input.kinds[list[0]] ? 2 : 1;
      list.forEach(function (n) {
        var f = n * 9; var ay = tri[f + 1]; var az = tri[f + 2]; var uy = tri[f + 4] - ay; var uz = tri[f + 5] - az; var vy = tri[f + 7] - ay; var vz = tri[f + 8] - az;
        var det = uy * vz - uz * vy;
        if (Math.abs(det) < 1e-12) return;
        var j0 = below(Y, Math.min(ay, ay + uy, ay + vy) - 1e-3); var j1 = below(Y, Math.max(ay, ay + uy, ay + vy) + 1e-3); var k0 = below(Z, Math.min(az, az + uz, az + vz) - 1e-3); var k1 = below(Z, Math.max(az, az + uz, az + vz) + 1e-3);
        for (var k = k0; k < k1; k++) for (var j = j0; j < j1; j++) {
          // A hair beside the line, so that it does not run along an edge or through a corner.
          var y = Y[j] + 1.7e-5 - ay; var z = Z[k] + 2.9e-5 - az; var p = (y * vz - z * vy) / det; var q = (z * uy - y * uz) / det;
          if (p < 0 || q < 0 || p + q > 1) continue;
          var x = tri[f] + p * (tri[f + 3] - tri[f]) + q * (tri[f + 6] - tri[f]); var key = k * ny + j;
          if (hits.has(key)) hits.get(key).push(x); else hits.set(key, [x]);
        }
      });
      hits.forEach(function (xs, key) {
        if (xs.length % 2) return;
        xs.sort(function (a, b) { return a - b; });
        for (var h = 0; h < xs.length; h += 2) for (var i = below(X, xs[h]); i < nx && X[i] < xs[h + 1]; i++) {
          if (freed(X[i], Y[key % ny], Z[(key / ny) | 0])) continue;
          for (var w = 0; w < 5; w++) { var o = (key * nx + i) * 5 + w; if (shut[o] !== 1) shut[o] = mark; }
        }
      });
    }
    var whole = new Map();
    for (var b1 = 0; input.bodies && b1 < input.bodies.length; b1++) { var id = input.bodies[b1]; if (id >= 0) { if (whole.has(id)) whole.get(id).push(b1); else whole.set(id, [b1]); } }
    whole.forEach(fill);
    (input.bars || []).forEach(function (b) { close(b.a, b.b, b.b, b.r, 1); });

    /** The neighbour in a direction: [node, length, the stretch's mark], or null at the edge, where it is closed or not at 45°. */
    function go(i, j, k, d) {
      var v = DIRS[d]; var a = i + v[0]; var b = j + v[1]; var c = k + v[2];
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) return null;
      if (input.down && v[2] > 0) return null;
      var o; var l;
      if (d < 6) { l = Math.abs(X[a] - X[i] + Y[b] - Y[j] + Z[c] - Z[k]); o = node(Math.min(i, a), Math.min(j, b), Math.min(k, c)) * 5 + (d >> 1); } else {
        var p = Math.abs(X[a] - X[i]); var q = Math.abs(Y[b] - Y[j]);
        if (Math.abs(p - q) > 1e-6) return null;
        l = Math.hypot(p, q); o = (v[0] === v[1] ? node(Math.min(i, a), Math.min(j, b), k) : node(Math.min(i, a), Math.max(j, b), k)) * 5 + (v[0] === v[1] ? 3 : 4);
      }
      return shut[o] === 1 ? null : [node(a, b, c), l, shut[o], o];
    }
    var open = function (p) { for (var d = 0; d < ND; d++) if (go(p[0], p[1], p[2], d)) return true; return false; };
    // At the end the last stretch is looked at from the end; a drain comes to it from above, so every way counts there.
    var reach = function (p) { var kept = input.down; input.down = false; var r = open(p); input.down = kept; return r; };
    if (startNode === endNode) return { ways: [], why: 'none' };
    if (!open(s0)) return { ways: [], why: 'start' };
    if (!reach(e0)) return { ways: [], why: 'end' };

    var wayOf = function (dir) { return dir ? DIRS.findIndex(function (v) { var l = Math.hypot(v[0], v[1], v[2]); return (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / l > 0.9998; }) : -1; };
    var first = wayOf(input.startDir); var last = wayOf(input.endDir);
    var states = N * ND * M; var g = new Float32Array(states); var from = new Int32Array(states); var done = new Uint8Array(states);
    /** The turn between two directions costs by its size, and one of more than a right angle is none. */
    var turn = DIRS.map(function (a) { return DIRS.map(function (b) { var c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(a[0], a[1], a[2]) / Math.hypot(b[0], b[1], b[2]); return c > 0.999 ? 0 : c > 0.5 ? 0.6 : c > -0.001 ? 1 : -1; }); });

    /** The cheapest way at a cost for each bend; `used` stretches cost more. @returns {number[]|null} its states, first to last */
    function find(bend, used) {
      g.fill(Infinity); from.fill(-1); done.fill(0);
      var heap = []; var cost = [];
      var push = function (st, c) { var i = heap.length; heap.push(st); cost.push(c); while (i) { var p = (i - 1) >> 1; if (cost[p] <= cost[i]) break; var a = heap[p]; heap[p] = heap[i]; heap[i] = a; var b = cost[p]; cost[p] = cost[i]; cost[i] = b; i = p; } };
      var pop = function () {
        var top = heap[0]; var h = heap.pop(); var c = cost.pop(); var len = heap.length;
        if (len) { var i = 0; for (;;) { var k = 2 * i + 1; if (k >= len) break; if (k + 1 < len && cost[k + 1] < cost[k]) k++; if (cost[k] >= c) break; heap[i] = heap[k]; cost[i] = cost[k]; i = k; } heap[i] = h; cost[i] = c; }
        return top;
      };
      var rest = function (i, j, k) {
        var a = Math.abs(X[i] - E[0]); var b = Math.abs(Y[j] - E[1]);
        return (input.slant ? Math.max(a, b) + (Math.SQRT2 - 1) * Math.min(a, b) : a + b) + Math.abs(Z[k] - E[2]);
      };
      var step1 = function (n0, i, j, k, d, m, base, prev) {
        var to = go(i, j, k, d);
        if (!to) return;
        var kept = Math.min(M, m + (to[1] >= 0.75 * step ? 1 : 0)); var st = (to[0] * ND + d) * M + Math.max(1, kept) - 1;
        var c = base + to[1] * (to[2] === 2 ? 4 : 1) * (used && used.has(to[3]) ? 3 : 1);
        if (c < g[st] - 1e-6) { g[st] = c; from[st] = prev; var n1 = to[0]; push(st, c + rest(n1 % nx, ((n1 / nx) | 0) % ny, (n1 / nx / ny) | 0)); }
      };
      for (var d = 0; d < ND; d++) if (first < 0 || d === first) step1(startNode, s0[0], s0[1], s0[2], d, 0, 0, -1);
      while (heap.length) {
        var st = pop();
        if (done[st]) continue;
        done[st] = 1;
        var m = st % M + 1; var nd = (st / M) | 0; var d0 = nd % ND; var n0 = (nd / ND) | 0; var i = n0 % nx; var j = ((n0 / nx) | 0) % ny; var k = (n0 / nx / ny) | 0;
        if (n0 === endNode && (last < 0 || last === d0)) {
          var w = E.map(function (v, q) { return v - S[q]; }); var l = Math.hypot(w[0], w[1], w[2]); var u = DIRS[d0]; var ul = Math.hypot(u[0], u[1], u[2]);
          // The last stretch has room for its bend; a way without one needs none.
          if (m === M || (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / l / ul > 0.999999) { var out = []; for (var x = st; x >= 0; x = from[x]) out.push(x); return out.reverse(); }
        }
        for (var d1 = 0; d1 < ND; d1++) {
          var tn = turn[d0][d1];
          if (tn < 0 || (tn > 0 && m < M)) continue;
          step1(n0, i, j, k, d1, tn ? 0 : m, g[st] + tn * bend, st);
        }
      }
      return null;
    }
    /** A way's corners, length, bends and what it passes. */
    function told(list) {
      var pts = [S.slice()]; var passes = 0; var inside = false; var length = 0; var bends = 0; var used = [];
      var i = s0[0]; var j = s0[1]; var k = s0[2]; var before = -1;
      list.forEach(function (st) {
        var nd = (st / M) | 0; var d = nd % ND; var n1 = (nd / ND) | 0; var to = /** @type {any} */ (go(i, j, k, d));
        if (before >= 0 && before !== d) { bends++; pts.push([X[i], Y[j], Z[k]]); }
        before = d; length += to[1]; used.push(to[3]);
        if (to[2] === 2 && !inside) passes++;
        inside = to[2] === 2;
        i = n1 % nx; j = ((n1 / nx) | 0) % ny; k = (n1 / nx / ny) | 0;
      });
      pts.push(E.slice());
      return { pts: pts, length: length, bends: bends, passes: passes, used: used };
    }
    var ways = []; var keep = function (w) { if (w && !ways.some(function (x) { return JSON.stringify(x.pts) === JSON.stringify(w.pts); })) ways.push(w); };
    var one = find(1, null);
    if (!one) return { ways: [], why: 'none' };
    var best = told(one); keep(best);
    var few = best.bends > 1 ? find(8, null) : null;
    if (few) { var w2 = told(few); if (w2.bends < best.bends || w2.passes < best.passes) keep(w2); }
    var other = find(1, new Set(best.used));
    if (other) keep(told(other));
    return { why: '', ways: ways.map(function (w) { return { pts: w.pts, length: w.length, bends: w.bends, passes: w.passes }; }) };
  }

  D.define('analysis/route-core', [], () => ({ find: dataspatiumRouteCore, get source() { return dataspatiumRouteCore.toString(); } }));
})();
