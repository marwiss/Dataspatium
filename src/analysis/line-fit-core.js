// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core of Väglinje ur punkter (Väg 29, analysis/line-fit), run in a worker of its own: points measured along a road or a track become
 * straight lines, arcs and clothoids that touch each other.
 *
 * 1. Points on each other are taken once, and points out of order are put in order by the nearest next, or refused.
 * 2. How accurate the points are is reckoned from how far each lies from the smooth curve through its neighbours.
 * 3. The points are divided by the cheapest way through them (dynamic programming): each stretch as a line, an arc or a transition costs
 *    what its points deviate, and every element costs, so that noise makes no elements.
 * 4. The division becomes one chain, each element beginning where the one before it ends in its direction, and is fitted to the points by
 *    their deviation square to it (least squares, Levenberg and Marquardt). Each join is tried with and without a transition, each arc as
 *    a line and each line as an arc, and the best is kept.
 * 5. What was nearly as good another way, rests on few points or is loosely held by them is told as doubtful.
 *
 * The chain is reckoned here only to be fitted; where a point stands along the finished line is data/line-place's. Metres and radians.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{x: number, y: number}>, accuracy?: number|null, transitions?: boolean, elements?: Array<{type: string, length: number, radius: number|null, fixed?: boolean}>|null, start?: number[], direction?: number, order?: number[]}} input
   *   accuracy: a point's standard deviation, null to reckon it; transitions: false for lines and arcs alone; elements: a division to fit
   *   again instead of finding one, with the radii that are `fixed` kept, from `start` and `direction` (radians)
   * @returns {any} {error} (few, order, close, none) or {start, direction, elements, order, reordered, used, close, thinned, outliers, estimate, accuracy, rms};
   *   an element {type: line|arc|clothoid, length, k0, k1, fixed, points, rms, spread, lengthSpread, doubts}: spread is the 95 % interval's half, of the radius
   */
  function dataspatiumLineFit(input) {
    var CLOSE = 0.2; var MOST = 4000; var KNOTS = 420; var LEAST = 0.05; var GAUSS = [[0.1834346424956498, 0.362683783378362], [0.525532409916329, 0.3137066458778873], [0.7966664774136267, 0.2223810344533745], [0.9602898564975363, 0.1012285362903763]];
    var all = input.items; var P = []; var i; var j;
    if (all.length < 5) return { error: 'few', n: all.length };
    var ox = all[0].x; var oy = all[0].y; for (i = 0; i < all.length; i++) P.push([all[i].x - ox, all[i].y - oy]);
    var far = function (a, b) { return Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]); };
    var wrap = function (a) { return Math.atan2(Math.sin(a), Math.cos(a)); };

    // ---- 1. the order ----
    /** Whether the points go on without turning back. */
    function goes(list) {
      for (var q = 1; q + 1 < list.length; q++) { var a = P[list[q - 1]]; var b = P[list[q]]; var c = P[list[q + 1]]; if ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return false; }
      return true;
    }
    /** The points without those that lie on the one kept before them. */
    function apart(list) { var out = [list[0]]; for (var q = 1; q < list.length; q++) if (far(out[out.length - 1], list[q]) >= CLOSE) out.push(list[q]); return out; }
    function nearest() {
      var left = all.map(function (_x, q) { return q; });
      var ends = function (from) { var best = 0; var how = -1; for (var q = 0; q < P.length; q++) { var d = far(from, q); if (d > how) { how = d; best = q; } } return best; };
      var now = ends(ends(0)); var out = [now]; left.splice(now, 1);
      while (left.length) {
        var best = 0; var how = Infinity; for (var q = 0; q < left.length; q++) { var d = far(now, left[q]); if (d < how) { how = d; best = q; } }
        now = left[best]; left[best] = left[left.length - 1]; left.pop(); out.push(now);
      }
      // In the direction they were given.
      return out.indexOf(0) > out.indexOf(P.length - 1) ? out.reverse() : out;
    }
    var order = input.order || all.map(function (_x, q) { return q; }); var used = apart(order); var reordered = false;
    if (!goes(used)) { order = nearest(); used = apart(order); reordered = true; if (!goes(used)) return { error: 'order' }; }
    var close = all.length - used.length; if (used.length < 5) return { error: close > used.length ? 'close' : 'few', n: used.length };
    var step = Math.ceil(used.length / MOST); if (step > 1) used = used.filter(function (_x, q) { return q % step === 0 || q === used.length - 1; });

    // ---- 2. the accuracy ----
    /** How far point q lies from the cubic through the two before and the two after it, square to the way, and what noise is multiplied by in it. */
    function off(list, q) {
      var at = [q - 2, q - 1, q + 1, q + 2]; if (at[0] < 0 || at[3] >= list.length) return null;
      var s = [0]; for (var a = q - 1; a <= q + 2; a++) s.push(s[s.length - 1] + far(list[a - 1], list[a])); var own = s[2]; var t = [s[0], s[1], s[3], s[4]]; var x = 0; var y = 0; var w2 = 1;
      for (var m = 0; m < 4; m++) { var w = 1; for (var n = 0; n < 4; n++) if (n !== m) w *= (own - t[n]) / (t[m] - t[n]); x += w * P[list[at[m]]][0]; y += w * P[list[at[m]]][1]; w2 += w * w; }
      var u = P[list[q + 1]]; var v = P[list[q - 1]]; var l = Math.hypot(u[0] - v[0], u[1] - v[1]) || 1; var p = P[list[q]];
      return { d: (-(u[1] - v[1]) * (p[0] - x) + (u[0] - v[0]) * (p[1] - y)) / l, w: Math.sqrt(w2) };
    }
    function middle(list) { var v = list.slice().sort(function (a, b) { return a - b; }); return v.length ? v[Math.floor(v.length / 2)] : 0; }
    function scatter(list) { var v = []; for (var q = 2; q < list.length - 2; q++) { var o = off(list, q); if (o) v.push(Math.abs(o.d) / o.w); } var m = 3 * 1.4826 * middle(v); return v.length ? Math.sqrt(v.reduce(function (sum, x) { return sum + Math.min(x, m) * Math.min(x, m); }, 0) / v.length) : 0; }
    var estimate = scatter(used); var outliers = [];
    // A point far from the curve through its neighbours, which lie well on one without it, is left out and told of.
    for (var again = 0; again < 20 && used.length > 8; again++) {
      var worst = -1; var most = Math.max(10 * estimate, 10 * (input.accuracy || 0), 0.05);
      for (i = 2; i < used.length - 2; i++) { var o = off(used, i); if (o && Math.abs(o.d) / o.w > most) { most = Math.abs(o.d) / o.w; worst = i; } }
      if (worst < 0) break;
      var without = used.slice(0, worst).concat(used.slice(worst + 1)); var calm = true;
      for (j = worst - 2; j <= worst + 1; j++) { var c = off(without, j); if (c && Math.abs(c.d) / c.w > most / 4) calm = false; }
      if (!calm) break;
      outliers.push({ index: used[worst], off: Math.abs(off(used, worst).d) }); used = without; estimate = scatter(used);
    }
    var sigma = Math.max(input.accuracy || Math.max(estimate, 0.005), 1e-4); var N = used.length; var X = new Float64Array(N); var Y = new Float64Array(N); var C = new Float64Array(N);
    for (i = 0; i < N; i++) { X[i] = P[used[i]][0]; Y[i] = P[used[i]][1]; C[i] = i ? C[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]) : 0; }
    var PRICE = 2 * Math.log(Math.max(N, 20));

    // ---- 3. the division ----
    /** Solves a symmetric system in place; null when it cannot be. `m` columns stand to the right. */
    function solve(A, n, m) {
      for (var c = 0; c < n; c++) {
        var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
        if (!(Math.abs(A[p][c]) > 1e-300)) return null; var row = A[p]; A[p] = A[c]; A[c] = row;
        for (r = 0; r < n; r++) if (r !== c) { var f = A[r][c] / row[c]; if (f) for (var k = c; k < n + m; k++) A[r][k] -= f * row[k]; }
      }
      for (c = 0; c < n; c++) for (var q = n; q < n + m; q++) A[c][q] /= A[c][c];
      return A;
    }
    /** What a stretch of points costs as a line, an arc and a transition: their deviations squared in accuracies. The sums go on point by point. */
    function costs(from) {
      var x0 = X[from]; var y0 = Y[from]; var n = 0; var Sx = 0; var Sy = 0; var xx = 0; var xy = 0; var yy = 0; var zx = 0; var zy = 0; var zz = 0; var s = [0, 0, 0, 0, 0, 0, 0, 0, 0]; var sx = [0, 0, 0, 0, 0]; var sy = [0, 0, 0, 0, 0]; var U = 100;
      return {
        add: function (q) {
          var x = X[q] - x0; var y = Y[q] - y0; var z = x * x + y * y; n++; Sx += x; Sy += y; xx += x * x; xy += x * y; yy += y * y; zx += z * x; zy += z * y; zz += z * z;
          var u = (C[q] - C[from]) / U; var w = 1; for (var k = 0; k < 9; k++) { s[k] += w; if (k < 5) { sx[k] += w * x; sy[k] += w * y; } w *= u; }
        },
        line: function () { var a = xx - Sx * Sx / n; var b = xy - Sx * Sy / n; var c = yy - Sy * Sy / n; return Math.max(0, (a + c) / 2 - Math.sqrt((a - c) * (a - c) / 4 + b * b)) / (sigma * sigma); },
        arc: function () {
          var a = xx - Sx * Sx / n; var b = xy - Sx * Sy / n; var c = yy - Sy * Sy / n; var Sz = xx + yy; var e = zx - Sz * Sx / n; var f = zy - Sz * Sy / n; var det = a * c - b * b; if (!(det > 1e-9 * a * a + 1e-300)) return { cost: Infinity };
          var A = (e * c - f * b) / det; var B = (a * f - b * e) / det; var left = zz - Sz * Sz / n - A * e - B * f; var c0 = (Sz - A * Sx - B * Sy) / n; var r2 = c0 + (A * A + B * B) / 4; if (!(r2 > 0)) return { cost: Infinity };
          return { cost: Math.max(0, left) / (4 * r2) / (sigma * sigma), r: Math.sqrt(r2), cx: A / 2 + x0, cy: B / 2 + y0 };
        },
        bend: function (to) {
          // Scaled to the stretch, so that the powers stay alike.
          var l = (C[to] - C[from]) / U || 1; var A = []; for (var r = 0; r < 5; r++) { var row = []; for (var k = 0; k < 5; k++) row.push(s[r + k] / Math.pow(l, r + k)); row.push(sx[r] / Math.pow(l, r), sy[r] / Math.pow(l, r)); A.push(row); }
          var rx = A.map(function (v) { return v[5]; }); var ry = A.map(function (v) { return v[6]; }); if (!solve(A, 5, 2)) return Infinity;
          var left = xx + yy; for (r = 0; r < 5; r++) left -= A[r][5] * rx[r] + A[r][6] * ry[r]; return Math.max(0, left) / (sigma * sigma);
        },
      };
    }
    /** The cheapest division. @param {boolean} bends whether transitions are looked for @param {number} price an element's */
    function divide(bends, price) {
      var knots = []; var every = Math.max(1, Math.ceil(N / KNOTS)); for (var q = 0; q < N; q += every) knots.push(q); if (N - knots[knots.length - 1] < every) knots.pop(); knots.push(N);
      var K = knots.length; var L = 0; var A = 1; var SL = 2; var SA = 3; var best = []; for (q = 0; q < K; q++) best.push([Infinity, Infinity, Infinity, Infinity]); var back = best.map(function () { return [null, null, null, null]; });
      var FROM = [[A, SA], [L, A, SL, SA], [L], [A]];
      for (var a = 0; a + 1 < K; a++) {
        var into = FROM.map(function (list) { if (!a) return { v: 0, by: -1 }; var v = Infinity; var by = -1; list.forEach(function (s) { if (best[a][s] < v) { v = best[a][s]; by = s; } }); return { v: v, by: by }; });
        if (!a) into[SL].v = into[SA].v = Infinity;
        var sum = costs(knots[a]); var put = function (b, s, v) { if (v < best[b][s]) { best[b][s] = v; back[b][s] = [a, into[s].by]; } };
        for (var b = a + 1; b < K; b++) {
          for (q = knots[b - 1]; q < knots[b]; q++) sum.add(q);
          var n = knots[b] - knots[a]; if (n < 2) continue;
          if (into[L].v < Infinity) put(b, L, into[L].v + sum.line() + 3 * price);
          if (n >= 3 && into[A].v < Infinity) put(b, A, into[A].v + sum.arc().cost + 4 * price);
          if (bends && b < K - 1 && n >= 3 && (into[SL].v < Infinity || into[SA].v < Infinity)) { var bend = n > 5 ? sum.bend(knots[b] - 1) : 0; if (into[SL].v < Infinity) put(b, SL, into[SL].v + bend + 6 * price); if (into[SA].v < Infinity) put(b, SA, into[SA].v + bend + 6 * price); }
        }
      }
      var s = best[K - 1][L] <= best[K - 1][A] ? L : A; var list = []; for (var at = K - 1; at > 0;) { var step2 = back[at][s]; list.unshift({ s: s, from: knots[step2[0]], to: knots[at] }); at = step2[0]; s = step2[1]; }
      return list.map(function (g) {
        var end = Math.min(N - 1, g.to); var length = C[end] - C[g.from]; if (g.s === L) return { type: 'line', k: 0, length: length, from: g.from, to: g.to }; if (g.s !== A) return { type: 'clothoid', k: 0, length: length, from: g.from, to: g.to };
        var sum = costs(g.from); for (var q = g.from; q < g.to; q++) sum.add(q); var c = sum.arc(); var m = Math.floor((g.from + g.to - 1) / 2); var e = g.to - 1; var side = (X[m] - X[g.from]) * (Y[e] - Y[g.from]) - (Y[m] - Y[g.from]) * (X[e] - X[g.from]);
        return { type: 'arc', k: (side > 0 ? 1 : -1) / c.r, length: length, from: g.from, to: g.to };
      });
    }

    // ---- 4. the chain ----
    /** The curvatures at an element's ends: a transition's are its neighbours', and two transitions beside each other meet where both are straight. */
    function bows(list, m) { var g = list[m]; if (g.type !== 'clothoid') return [g.k, g.k]; return [m ? list[m - 1].k : 0, m + 1 < list.length ? list[m + 1].k : 0]; }
    function along(g, k0, k1, s, pose) {
      var a = pose[2]; var l = g.length; if (k0 === k1 || !(l > 0) || s < 0 || s > l) {
        var k = s > l ? k1 : k0; var from = pose; var d = s; if (s > l && k0 !== k1 && l > 0) { from = along(g, k0, k1, l, pose); d = s - l; }
        var turn = k * d; if (Math.abs(turn) < 1e-7) return [from[0] + d * Math.cos(from[2] + turn / 2), from[1] + d * Math.sin(from[2] + turn / 2), from[2] + turn, k];
        var chord = 2 * Math.sin(turn / 2) / k; return [from[0] + chord * Math.cos(from[2] + turn / 2), from[1] + chord * Math.sin(from[2] + turn / 2), from[2] + turn, k];
      }
      var c = (k1 - k0) / l; var x = 0; var y = 0; var parts = Math.max(1, Math.ceil(Math.max(Math.abs(k0), Math.abs(k1)) * s / 1.5));
      for (var p = 0; p < parts; p++) for (var n = 0; n < 8; n++) { var node = GAUSS[n >> 1]; var u = s / parts * (p + (1 + (n & 1 ? node[0] : -node[0])) / 2); var h = a + u * (k0 + c * u / 2); x += node[1] * Math.cos(h); y += node[1] * Math.sin(h); }
      return [pose[0] + x * s / parts / 2, pose[1] + y * s / parts / 2, a + s * (k0 + c * s / 2), k0 + c * s];
    }
    /** Where each element begins, and how far along. */
    function laid(list, pose) {
      var out = []; var at = pose; var d = 0;
      for (var m = 0; m < list.length; m++) { var k = bows(list, m); out.push({ pose: at, from: d, k0: k[0], k1: k[1], g: list[m] }); at = along(list[m], k[0], k[1], list[m].length, at); d += list[m].length; }
      return out;
    }
    /** The place at a distance: the first element is drawn out backwards and the last onwards. `hint` is the element of the point before. */
    function find(rows, s, hint) { var m = hint; while (m + 1 < rows.length && s >= rows[m + 1].from) m++; while (m > 0 && s < rows[m].from) m--; return m; }
    function feet(rows, S, a, b) {
      var m = 0;
      for (var q = a; q < b; q++) {
        var s = S[q];
        for (var turn = 0; turn < 12; turn++) {
          m = find(rows, s, m); var p = along(rows[m].g, rows[m].k0, rows[m].k1, s - rows[m].from, rows[m].pose); var dx = X[q] - p[0]; var dy = Y[q] - p[1]; var c = Math.cos(p[2]); var n = Math.sin(p[2]);
          var go = dx * c + dy * n; var side = dy * c - dx * n; go /= Math.max(0.3, 1 - p[3] * side); s += Math.max(-50, Math.min(50, go)); if (Math.abs(go) < 1e-7) break;
        }
        S[q] = s;
      }
    }
    function left(rows, S, a, b, R) {
      var m = 0; var sum = 0;
      for (var q = a; q < b; q++) { m = find(rows, S[q], m); var p = along(rows[m].g, rows[m].k0, rows[m].k1, S[q] - rows[m].from, rows[m].pose); var r = (Y[q] - p[1]) * Math.cos(p[2]) - (X[q] - p[0]) * Math.sin(p[2]); R[q - a] = r; sum += r * r; }
      return sum;
    }
    /**
     * What a small change of one length or radius moves each point's deviation by. The elements beside it are reckoned again; all after them move as
     * one, so there it is the movement square to the line, and the foot's own way along it changes nothing.
     * @param {any[]} rows @param {any[]} list the chain changed @param {number} m the element @param {any} mid the feet: x, y, direction and element @param {Float64Array} J filled
     */
    function moved(rows, list, m, S, a, b, R, mid, step, J) {
      var lo = Math.max(0, m - 1); var hi = Math.min(list.length, m + 2); var near = []; var at = rows[lo].pose; var d = rows[lo].from;
      for (var e = lo; e < hi; e++) { var k = bows(list, e); near.push({ pose: at, from: d, k0: k[0], k1: k[1], g: list[e] }); at = along(list[e], k[0], k[1], list[e].length, at); d += list[e].length; }
      var o = hi < rows.length ? rows[hi].pose : null; var gx = o ? at[0] - o[0] : 0; var gy = o ? at[1] - o[1] : 0; var gt = o ? at[2] - o[2] : 0; var h = 0;
      for (var q = a; q < b; q++) {
        var z = q - a; if (mid.m[z] < lo) { J[z] = 0; continue; }
        if (mid.m[z] >= hi) { var dx = gx - gt * (mid.y[z] - o[1]); var dy = gy + gt * (mid.x[z] - o[0]); J[z] = (dx * Math.sin(mid.t[z]) - dy * Math.cos(mid.t[z])) / step; continue; }
        h = find(near, S[q], h); var p = along(near[h].g, near[h].k0, near[h].k1, S[q] - near[h].from, near[h].pose); J[z] = ((Y[q] - p[1]) * Math.cos(p[2]) - (X[q] - p[0]) * Math.sin(p[2]) - R[z]) / step;
      }
    }
    var copy = function (list) { return list.map(function (g) { return Object.assign({}, g); }); };
    /**
     * Fits a chain to the points a to b. @param {any[]} list its elements @param {number[]} pose where it begins
     * @param {Float64Array} S each point's distance, moved here @param {{free?: boolean, first?: number, turns?: number, hold?: boolean}} o free: the pose too; first: the first element whose length and radius are free;
     *   hold: a length or a radius that few points hold stays near what it was
     */
    function fit(list, pose, S, a, b, o) {
      var first = o.first || 0; list = copy(list); pose = pose.slice(); var n = b - a; var knobs = [];
      if (o.free) { knobs.push({ add: function (_l, p, v) { p[0] -= v * Math.sin(p[2]); p[1] += v * Math.cos(p[2]); } }, { add: function (_l, p, v) { p[2] += v; } }); }
      list.forEach(function (g, m) {
        if (m < first) return;
        if (g.type === 'arc' && !g.fixed) knobs.push({ of: m, what: 'k', step: 1e-8, add: function (l, _p, v) { l[m].k += v; } });
        if (m < list.length - 1) knobs.push({ of: m, what: 'length', step: 1e-4, add: function (l, _p, v) { l[m].length = Math.max(LEAST / 10, l[m].length + v); } });
      });
      var begun = copy(list); var pull = knobs.map(function (z) { return !o.hold || !z.what ? 0 : sigma / (z.what === 'k' ? Math.abs(begun[z.of].k) / 2 + 5e-4 : begun[z.of].length / 2 + 5); });
      var held = function (l) { var v = 0; knobs.forEach(function (z, c) { if (pull[c]) { var d = pull[c] * (l[z.of][z.what] - begun[z.of][z.what]); v += d * d; } }); return v; };
      var K = knobs.length; var rows = laid(list, pose); feet(rows, S, a, b); var R = new Float64Array(n); var T = new Float64Array(n); var sum = left(rows, S, a, b, R); var damp = 1e-3; var N2 = null; var J = knobs.map(function () { return new Float64Array(n); });
      for (var turn = 0; turn < (o.turns || 25); turn++) {
        var mid = { x: new Float64Array(n), y: new Float64Array(n), t: new Float64Array(n), m: new Int32Array(n) }; var e0 = 0;
        for (var q = 0; q < n; q++) { e0 = find(rows, S[a + q], e0); var w0 = along(rows[e0].g, rows[e0].k0, rows[e0].k1, S[a + q] - rows[e0].from, rows[e0].pose); mid.x[q] = w0[0]; mid.y[q] = w0[1]; mid.t[q] = w0[2]; mid.m[q] = e0; }
        for (var c = 0; c < K; c++) {
          if (knobs[c].what) { var g1 = Object.assign({}, list[knobs[c].of]); g1[knobs[c].what] += knobs[c].step; var l2 = list.slice(); l2[knobs[c].of] = g1; moved(rows, l2, knobs[c].of, S, a, b, R, mid, knobs[c].step, J[c]); continue; }
          // The pose: to the left where it begins, and turned about it.
          for (q = 0; q < n; q++) { var sn = Math.sin(mid.t[q]); var cs = Math.cos(mid.t[q]); J[c][q] = c === 0 ? -Math.sin(pose[2]) * sn - Math.cos(pose[2]) * cs : -(mid.y[q] - pose[1]) * sn - (mid.x[q] - pose[0]) * cs; }
        }
        // The points before an element are not moved by it.
        var zero = J.map(function (col) { var z = 0; while (z < n && !col[z]) z++; return z; }); N2 = []; for (c = 0; c < K; c++) { N2.push(new Float64Array(K + 1)); } for (c = 0; c < K; c++) { for (var e = c; e < K; e++) { var v = 0; var A = J[c]; var B = J[e]; for (q = Math.max(zero[c], zero[e]); q < n; q++) v += A[q] * B[q]; N2[c][e] = N2[e][c] = v; } v = 0; for (q = 0; q < n; q++) v -= J[c][q] * R[q]; N2[c][K] = v; if (pull[c]) { N2[c][c] += pull[c] * pull[c]; N2[c][K] -= pull[c] * pull[c] * (list[knobs[c].of][knobs[c].what] - begun[knobs[c].of][knobs[c].what]); } }
        var better = false; var gain = 0;
        for (var tries = 0; tries < 8 && K; tries++) {
          var M = N2.map(function (row, k) { var w = Array.from(row); w[k] += damp * (row[k] || 1e-12); return w; }); if (!solve(M, K, 1)) { damp *= 10; continue; }
          var l3 = copy(list); var p3 = pose.slice(); knobs.forEach(function (k, z) { k.add(l3, p3, M[z][K]); }); if (l3.some(function (g) { return !(Math.abs(g.k) < 0.2) || !(g.length < 1.5 * C[N - 1] + 10); })) { damp *= 10; continue; }
          var S3 = S.slice(a, b); var S4 = new Float64Array(S.length); S4.set(S3, a); var rows3 = laid(l3, p3); feet(rows3, S4, a, b); var sum3 = left(rows3, S4, a, b, T) + held(l3);
          if (sum3 <= sum) { gain = sum - sum3; list = l3; pose = p3; sum = sum3; rows = rows3; for (q = a; q < b; q++) S[q] = S4[q]; var was = R; R = T; T = was; damp = Math.max(damp / 10, 1e-12); better = true; break; }
          damp *= 10;
        }
        if (!better || gain < 1e-9 * sigma * sigma + (o.rough ? 1e-4 : 1e-6) * sum) break;
      }
      return { list: list, pose: pose, sum: sum, normal: N2, knobs: knobs };
    }
    /** How many points stand on each element. */
    function counted(rows, S) { var out = rows.map(function () { return 0; }); var m = 0; for (var q = 0; q < N; q++) { m = find(rows, S[q], m); out[m]++; } return out; }
    /** Elements that came to nothing are taken away, and equals beside each other put together. */
    function tidied(list) {
      var out = [];
      list.forEach(function (g, m) {
        var last = out[out.length - 1]; if (g.length < LEAST && !g.fixed && !(g.type === 'arc' && m && m + 1 < list.length && list[m - 1].type === 'clothoid' && list[m + 1].type === 'clothoid')) { if (last) last.length += g.length; return; }
        if (last && last.type === g.type && g.type !== 'clothoid' && (g.type !== 'arc' || (!g.fixed && !last.fixed && Math.abs(last.k - g.k) < 1e-9))) { last.length += g.length; return; }
        out.push(Object.assign({}, g));
      });
      while (out.length > 1 && out[0].type === 'clothoid') { out[1].length += out[0].length; out.shift(); }
      while (out.length > 1 && out[out.length - 1].type === 'clothoid') { out[out.length - 2].length += out[out.length - 1].length; out.pop(); }
      return out;
    }
    /** The chain grown element by element, so that each begins where the last was fitted, and then fitted whole. */
    function grown(parts) {
      var S = new Float64Array(N); var g0 = parts[0]; var e = Math.min(N - 1, Math.max(g0.from + 1, g0.to - 1)); var way = Math.atan2(Y[e] - Y[0], X[e] - X[0]) - g0.k * (C[e] - C[0]) / 2; var pose = [X[0], Y[0], way]; var list = []; for (var q = 0; q < N; q++) S[q] = C[q];
      for (var m = 0; m < parts.length; m++) {
        list.push({ type: parts[m].type, k: parts[m].k, length: parts[m].length }); if (parts[m].type === 'clothoid') continue;
        var end = parts[m].to; var first = Math.max(0, list.length - 6); var rows = laid(list, pose); var a = 0; if (first) while (a < end && S[a] < rows[first].from) a++;
        var got = fit(list, pose, S, a, end, { free: !first, first: first, turns: 12, hold: true }); list = got.list; pose = got.pose;
        // The next points begin where the last ended.
        for (q = end; q < N; q++) S[q] = S[end - 1] + C[q] - C[end - 1];
        var sofar = 0; for (q = 0; q < list.length - 1; q++) sofar += list[q].length; list[list.length - 1].length = Math.max(LEAST, S[end - 1] - sofar);
      }
      return whole(tidied(list), pose, S, true);
    }
    function whole(list, pose, S, rough) { var got = fit(list, pose, S, 0, N, { free: true, turns: rough ? 12 : 30, rough: rough }); var sofar = 0; for (var q = 0; q < got.list.length - 1; q++) sofar += got.list[q].length; got.list[got.list.length - 1].length = Math.max(LEAST, S[N - 1] - sofar); got.S = S; return got; }
    var freedom = function (list) { return list.reduce(function (v, g, m) { return v + (g.type === 'arc' && !g.fixed ? 1 : 0) + (m < list.length - 1 ? 1 : 0); }, 2); };

    /** The other ways to divide the chain at element m: {why, list} with the elements changed. */
    function others(list, m) {
      var g = list[m]; var next = list[m + 1]; var out = []; var swap = function (from, n, put) { return list.slice(0, from).concat(put, list.slice(from + n)); };
      var put = function (why, l, at) { out.push({ why: why, list: tidied(copy(l)), at: at }); };
      if (input.transitions !== false && next && g.type !== 'clothoid' && next.type !== 'clothoid') { var l = Math.min(60, Math.max(4 * LEAST, Math.min(g.length, next.length) / 2)); put('bend', swap(m, 2, [Object.assign({}, g, { length: Math.max(LEAST, g.length - l / 2) }), { type: 'clothoid', k: 0, length: l }, Object.assign({}, next, { length: Math.max(LEAST, next.length - l / 2) })]), m); }
      var single = g.type === 'clothoid' && list[m - 1].type !== 'clothoid' && next.type !== 'clothoid';
      if (g.type === 'clothoid' && next.type === 'clothoid') { put('joined', swap(m, 2, [{ type: 'clothoid', k: 0, length: g.length + next.length }]), m); put('line', swap(m, 2, [Object.assign({}, g, { length: g.length * 0.9 }), { type: 'line', k: 0, length: (g.length + next.length) * 0.1 }, Object.assign({}, next, { length: next.length * 0.9 })]), m); }
      if (single && list[m - 1].type !== list[m + 1].type) put('nobend', swap(m - 1, 3, [Object.assign({}, list[m - 1], { length: list[m - 1].length + g.length / 2 }), Object.assign({}, next, { length: next.length + g.length / 2 })]), m);
      if (single && list[m - 1].type === 'arc' && next.type === 'arc') { put('nobend', swap(m - 1, 3, [Object.assign({}, list[m - 1], { length: list[m - 1].length + g.length / 2 }), Object.assign({}, next, { length: next.length + g.length / 2 })]), m);
        if (list[m - 1].k * next.k < 0) { var part = Math.abs(list[m - 1].k) / (Math.abs(list[m - 1].k) + Math.abs(next.k)); put('bend', swap(m, 1, [{ type: 'clothoid', k: 0, length: g.length * part }, { type: 'clothoid', k: 0, length: g.length * (1 - part) }]), m); }
        if (list[m - 1].k * next.k < 0) put('line', swap(m, 1, [{ type: 'clothoid', k: 0, length: g.length * 0.4 }, { type: 'line', k: 0, length: g.length * 0.2 }, { type: 'clothoid', k: 0, length: g.length * 0.4 }]), m); }
      // An arc or a line that is a transition, or is not there at all.
      if (input.transitions !== false && g.type === 'arc' && !g.fixed && m && next && list[m - 1].type !== 'clothoid' && next.type !== 'clothoid' && (list[m - 1].type === 'arc' || next.type === 'arc')) {
        // An arc in a transition's place covers its middle alone, so the transition begins as somewhat longer.
        var more = Math.min(g.length * 0.4, list[m - 1].length / 2, next.length / 2); put('bend', swap(m - 1, 3, [Object.assign({}, list[m - 1], { length: list[m - 1].length - more }), { type: 'clothoid', k: 0, length: g.length + 2 * more }, Object.assign({}, next, { length: next.length - more })]), m);
      }
      // Two short ones in its place.
      var after = list[m + 2]; if (input.transitions !== false && m && after && !g.fixed && !next.fixed && g.type !== 'clothoid' && next.type !== 'clothoid' && list[m - 1].type !== 'clothoid' && after.type !== 'clothoid' && (list[m - 1].type === 'arc' || after.type === 'arc') && g.length + next.length < 200) put('bend', swap(m, 2, [{ type: 'clothoid', k: 0, length: g.length + next.length }]), m);
      if (g.type === 'arc' && !g.fixed && m && next && (list[m - 1].type === 'clothoid') !== (next.type === 'clothoid')) { var b4 = list[m - 1].type === 'clothoid'; put('gone', swap(m - 1, 3, [Object.assign({}, list[m - 1], { length: list[m - 1].length + (b4 ? g.length : 0) }), Object.assign({}, next, { length: next.length + (b4 ? 0 : g.length) })]), m); }
      if (g.type === 'arc' && !g.fixed && (!m || list[m - 1].type !== 'line') && (!next || next.type !== 'line')) put('straight', swap(m, 1, [{ type: 'line', k: 0, length: g.length }]), m);
      if (!g.fixed && list.length > 1 && (!m || !next)) put('gone', swap(m, 1, []), m);
      if (g.type === 'arc' && !g.fixed && m && next && list[m - 1].type === 'line' && next.type === 'line') put('gone', swap(m, 1, []), m);
      if (g.type === 'line' && list.length > 1) {
        // A line as an arc of the way its neighbours turn, and a short one gone.
        var beside = list[m - 1] && list[m - 1].type === 'arc' ? list[m - 1].k : next && next.type === 'arc' ? next.k : 0; put('curved', swap(m, 1, [{ type: 'arc', k: beside / 20 || 1e-5, length: g.length }]), m); put('curved', swap(m, 1, [{ type: 'arc', k: -beside / 20 || -1e-5, length: g.length }]), m);
        if (m && next && list[m - 1].type === 'clothoid' && next.type === 'clothoid') put('noline', swap(m - 1, 3, [Object.assign({}, list[m - 1], { length: list[m - 1].length + g.length / 2 }), Object.assign({}, next, { length: next.length + g.length / 2 })]), m);
        if (m && next && list[m - 1].type === 'clothoid' && next.type === 'clothoid') put('noline', swap(m - 1, 3, [{ type: 'clothoid', k: 0, length: list[m - 1].length + g.length + next.length }]), m);
      }
      if (g.type === 'arc' && !g.fixed && next && next.type === 'arc' && !next.fixed) put('one', swap(m, 2, [Object.assign({}, g, { k: (g.k * g.length + next.k * next.length) / (g.length + next.length), length: g.length + next.length })]), m);
      if (g.type === 'line' && m && next && list[m - 1].type === 'arc' && next.type === 'arc' && list[m - 1].k * next.k > 0 && !list[m - 1].fixed && !next.fixed) put('one', swap(m - 1, 3, [Object.assign({}, next, { length: list[m - 1].length + g.length + next.length })]), m);
      if (g.type === 'line' && list.length === 1) put('curved', [{ type: 'arc', k: 1e-5, length: g.length }], m);
      return out;
    }
    /** How much better the points lie on another chain near its change, the price of its elements counted: over 0 it is better. */
    function gainOf(now, S, other, m) {
      var lo = Math.max(0, m - 3); var hiNow = Math.min(now.list.length, m + 5); while (now.list[lo].type === 'clothoid') lo--; while (hiNow < now.list.length && now.list[hiNow - 1].type === 'clothoid') hiNow++;
      var cut = now.list.length - hiNow; var hi = other.length - cut; if (hi - lo < 1) return null;
      var rows = laid(now.list, now.pose); var from = rows[lo].from; var to = cut ? rows[hiNow].from : Infinity; var a = lo ? 0 : 0; while (lo && a < N && S[a] < from) a++; var b = N; if (cut) { b = a; while (b < N && S[b] < to) b++; } if (b - a < 4) return null;
      var run = function (list) { var own = new Float64Array(N); for (var q = a; q < b; q++) own[q] = S[q] - from; return fit(list, rows[lo].pose, own, a, b, { free: true, turns: 12, rough: true }); };
      var one = now.list.slice(lo, hiNow); var two = other.slice(lo, hi); if (two[0].type === 'clothoid' || two[two.length - 1].type === 'clothoid') return null;
      var was = run(one); var is = run(two); return { more: freedom(two) - freedom(one), gain: (was.sum - is.sum) / (sigma * sigma) - (freedom(two) - freedom(one)) * PRICE, lo: lo, hi: hiNow, part: is.list, list: now.list.slice(0, lo).concat(is.list, now.list.slice(hiNow)) };
    }

    function priced(x) { return x.sum / (sigma * sigma) + freedom(x.list) * PRICE; }
    /** The chain changed one way at a time for as long as it gets better. */
    function bettered(now) {
      for (var round = 0; round < 60; round++) {
        var ways = []; for (var m = 0; m < now.list.length; m++) others(now.list, m).forEach(function (x) { var g = gainOf(now, now.S, x.list, x.at); if (g && g.gain > 0.5) ways.push(Object.assign(g, { at: x.at })); });
        ways.sort(function (a, b) { return b.gain - a.gain; }); var next = null;
        // Those far enough from each other at once, from the end so that the places before them stand; together they must be better.
        var some = []; ways.forEach(function (y) { if (some.every(function (z) { return Math.abs(z.at - y.at) > 9; })) some.push(y); });
        if (some.length > 1) { some.sort(function (a, b) { return b.at - a.at; }); var list = now.list; some.forEach(function (y) { list = list.slice(0, y.lo).concat(y.part, list.slice(y.hi)); }); var all2 = whole(tidied(list), now.pose, now.S.slice(), true); if (priced(all2) < priced(now) - 1e-6) next = all2; }
        for (var w = 0; w < Math.min(3, ways.length) && !next; w++) { var got = whole(tidied(ways[w].list), now.pose, now.S.slice(), true); if (priced(got) < priced(now) - 1e-6) next = got; }
        for (w = 0; w < Math.min(4, ways.length) && !next; w++) { got = whole(tidied(ways[w].list), now.pose, now.S.slice()); if (priced(got) < priced(now) - 1e-6) next = got; }
        if (!next) break; now = next;
      }
      return whole(now.list, now.pose, now.S);
    }

    var now; var S = new Float64Array(N);
    if (input.elements && input.elements.length) {
      for (i = 0; i < N; i++) S[i] = C[i];
      now = whole(input.elements.map(function (g) { return { type: g.type === 'line' || g.type === 'arc' ? g.type : 'clothoid', k: g.type === 'arc' && g.radius ? 1 / g.radius : 0, length: g.length, fixed: !!g.fixed }; }), input.start ? [input.start[0] - ox, input.start[1] - oy, input.direction || 0] : [X[0], Y[0], Math.atan2(Y[1] - Y[0], X[1] - X[0])], S);
    } else {
      // From several divisions, since the way from one of them can end where no small change is better though another is; the cheapest is kept.
      var bends = input.transitions !== false; var tried = [];
      [[bends, 1], [false, 1], [bends, 3], [false, 0.4]].forEach(function (way) {
        if (now && N > 600 && now.sum / N < 1.4 * sigma * sigma) return;
        var parts = divide(way[0], PRICE * way[1]); var key = parts.map(function (g) { return g.type + g.from; }).join(); if (tried.indexOf(key) >= 0) return; tried.push(key);
        var got = bettered(grown(parts)); if (!now || priced(got) < priced(now) - 1e-6) now = got;
      });
    }
    S = now.S;

    // ---- 5. what is doubtful ----
    var rows = laid(now.list, now.pose); var on = counted(rows, S); var R = new Float64Array(N); left(rows, S, 0, N, R); var squares = rows.map(function () { return 0; }); var at = 0; for (i = 0; i < N; i++) { at = find(rows, S[i], at); squares[at] += R[i] * R[i]; }
    // How loosely the points hold each length and radius, out of the normal matrix scaled to ones; what they do not hold at all has no bound.
    var spread = {}; var W = now.normal || []; var own = W.map(function (row, k) { return Math.sqrt(row[k]) || 1e-150; });
    var Q = W.map(function (row, k) { var v = []; for (var z = 0; z < W.length; z++) v.push(row[z] / own[k] / own[z] + (z === k ? 1e-12 : 0)); for (z = 0; z < W.length; z++) v.push(z === k ? 1 : 0); return v; }); var known = Q.length ? solve(Q, Q.length, Q.length) : null;
    if (W.length) now.knobs.forEach(function (k, z) { var v = known ? Q[z][Q.length + z] : -1; if (k.what) spread[k.of + k.what] = v > 0 && v < 1e11 ? 1.96 * sigma * Math.sqrt(v) / own[z] : Infinity; });
    var elements = now.list.map(function (g, m) {
      var doubts = []; var k = rows[m]; var need = g.type === 'arc' ? 4 : 3; if (on[m] < need) doubts.push({ why: 'few', n: on[m] });
      var bow = g.type === 'arc' && !g.fixed && spread[m + 'k'] !== undefined ? Math.min(Infinity, spread[m + 'k'] / (g.k * g.k)) : null; if (bow !== null && bow > 0.1 / Math.abs(g.k)) doubts.push({ why: 'radius' });
      var long = spread[m + 'length'] === undefined ? null : spread[m + 'length']; if (g.type === 'clothoid' && long !== null && long > 0.25 * g.length) doubts.push({ why: 'length' });
      if (on[m] > 2 && Math.sqrt(squares[m] / on[m]) > 3 * sigma) doubts.push({ why: 'off' });
      // Another way that costs about as much is no worse an answer.
      others(now.list, m).forEach(function (x) { var y = gainOf(now, S, x.list, m); if (y && y.gain > (y.more > 0 ? y.more * (4 - PRICE) : -6) && !doubts.some(function (d) { return d.why === x.why; })) doubts.push({ why: x.why }); });
      return { type: g.type, length: g.length, k0: k.k0, k1: k.k1, fixed: !!g.fixed, points: on[m], rms: on[m] ? Math.sqrt(squares[m] / on[m]) : null, spread: bow, lengthSpread: long, doubts: doubts };
    });
    // The line begins at the first point's foot and ends at the last one's.
    var begin = S[0]; if (begin < elements[0].length - LEAST) { var p0 = along(now.list[0], rows[0].k0, rows[0].k1, begin, rows[0].pose); now.pose = p0; elements[0].length -= begin; } else { now.pose = rows[0].pose; }
    return { start: [now.pose[0] + ox, now.pose[1] + oy], direction: wrap(now.pose[2]), elements: elements, order: order, reordered: reordered, used: N, close: close, thinned: step, outliers: outliers, estimate: estimate, accuracy: sigma, rms: Math.sqrt(now.sum / N) };
  }

  D.define('analysis/line-fit-core', [], () => ({ compute: dataspatiumLineFit, source: dataspatiumLineFit.toString(), name: 'dataspatiumLineFit' }));
})();
