// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core of the check of the free height along a line (P-1942, analysis/line-clearance), run in a worker of its own, so the function has
 * no outer references. The road's surface is short plane pieces along the line, level or falling across it. Every triangle is cut by each
 * piece it lies over, and its height is measured square to that piece and not straight up: over a plane the extremes of what is left of a
 * triangle are at its corners, so nothing is lost between points.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>, need: number}>, line: {x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>, add: ArrayLike<number>, d: ArrayLike<number>},
   *   left: number, right: number, beside: number, fall: [number, number], low?: number, stand?: number}} input
   *   need: the free height asked for over that element (m); line: points along it with what is added to the need at each (add) and the distance
   *   (d); left, right: the carriageway's edges from the line; beside: how far outside them the height is measured too; fall: how much the
   *   surface sinks per metre out to the left and to the right; low: what does not reach higher over the surface is part of the road;
   *   stand: what comes lower than this stands on the road or beside it, and is not passed under
   * @returns {{found: any[], looked: number}} per element within the width: `free` and `short` (the need less the free height, plus when it is too low) where that is worst, `at` the
   *   point, `d` and `left` its place, `need` there, `from`, `to` the stretch it covers, `in` that it stands on the carriageway, `beside` that it stands next to it
   */
  function dataspatiumClearanceCore(input) {
    var L = input.line; var n = L.x.length - 1; var LOW = input.low === undefined ? 0.2 : input.low; var STAND = input.stand === undefined ? 0.5 : input.stand; var CELL = 10;
    var lanes = [[0, input.left, 1, false], [-input.right, 0, 0, false]]; var wide = Math.max(input.left, input.right) + input.beside;
    if (input.beside > 0) { lanes.push([input.left, input.left + input.beside, 1, true]); lanes.push([-input.right - input.beside, -input.right, 0, true]); }
    var pieces = []; var grid = new Map();
    for (var i = 0; i < n; i++) {
      var dx = L.x[i + 1] - L.x[i]; var dy = L.y[i + 1] - L.y[i]; var l = Math.hypot(dx, dy); if (!(l > 1e-9)) continue;
      pieces.push({ x: L.x[i], y: L.y[i], z: L.z[i], ux: dx / l, uy: dy / l, l: l, g: (L.z[i + 1] - L.z[i]) / l, d: L.d[i], add: Math.max(L.add[i], L.add[i + 1]), a: 0, b: 0 });
    }
    pieces.forEach(function (p, k) {
      // Two pieces that meet in a bend leave a wedge open on its outer side: each reaches half of it.
      var turn = function (q) { return q ? Math.min(1, Math.abs(Math.atan2(p.ux * q.uy - p.uy * q.ux, p.ux * q.ux + p.uy * q.uy))) : 0; };
      p.a = -wide * Math.tan(turn(pieces[k - 1]) / 2) - 1e-6; p.b = p.l + wide * Math.tan(turn(pieces[k + 1]) / 2) + 1e-6;
      var xs = []; var ys = [];
      [[p.a, -wide], [p.a, wide], [p.b, -wide], [p.b, wide]].forEach(function (c) { xs.push(p.x + p.ux * c[0] - p.uy * c[1]); ys.push(p.y + p.uy * c[0] + p.ux * c[1]); });
      p.x0 = Math.min.apply(null, xs); p.x1 = Math.max.apply(null, xs); p.y0 = Math.min.apply(null, ys); p.y1 = Math.max.apply(null, ys);
      for (var cx = Math.floor(p.x0 / CELL); cx <= Math.floor(p.x1 / CELL); cx++) for (var cy = Math.floor(p.y0 / CELL); cy <= Math.floor(p.y1 / CELL); cy++) {
        var key = cx + ':' + cy; var list = grid.get(key); if (list) list.push(k); else grid.set(key, [k]);
      }
    });
    var X0 = Infinity; var X1 = -Infinity; var Y0 = Infinity; var Y1 = -Infinity;
    pieces.forEach(function (p) { X0 = Math.min(X0, p.x0); X1 = Math.max(X1, p.x1); Y0 = Math.min(Y0, p.y0); Y1 = Math.max(Y1, p.y1); });
    /** The part of a polygon of [along, left, z] where coordinate `k` is at most (sign 1) or at least (sign −1) `v`. */
    function cut(poly, k, v, sign) {
      var out = [];
      for (var i = 0; i < poly.length; i++) {
        var a = poly[i]; var b = poly[(i + 1) % poly.length]; var da = sign * (a[k] - v); var db = sign * (b[k] - v);
        if (da <= 0) out.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) { var t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
      }
      return out;
    }
    var seen = new Uint32Array(pieces.length); var round = 0; var found = []; var looked = 0;
    input.items.forEach(function (it) {
      var P = it.pos; var I = it.ix; var road = null; var side = null; var from = Infinity; var to = -Infinity; looked++;
      /** The lowest and the worst of what lies over a lane. */
      var take = function (was, h, short, p, q) {
        var r = was || { low: Infinity, short: -Infinity };
        if (h < r.low) r.low = h;
        if (short > r.short) { r.short = short; r.free = h; r.need = it.need + p.add; r.d = Math.max(0, p.d + Math.max(0, Math.min(p.l, q[0]))); r.left = q[1]; r.at = [p.x + p.ux * q[0] - p.uy * q[1], p.y + p.uy * q[0] + p.ux * q[1], q[2]]; }
        return r;
      };
      for (var t = 0; t + 2 < I.length; t += 3) {
        var A = I[t] * 3; var B = I[t + 1] * 3; var C = I[t + 2] * 3;
        var x0 = Math.min(P[A], P[B], P[C]); var x1 = Math.max(P[A], P[B], P[C]); var y0 = Math.min(P[A + 1], P[B + 1], P[C + 1]); var y1 = Math.max(P[A + 1], P[B + 1], P[C + 1]);
        if (x1 < X0 || x0 > X1 || y1 < Y0 || y0 > Y1) continue;
        round++;
        for (var cx = Math.floor(Math.max(x0, X0) / CELL); cx <= Math.floor(Math.min(x1, X1) / CELL); cx++) for (var cy = Math.floor(Math.max(y0, Y0) / CELL); cy <= Math.floor(Math.min(y1, Y1) / CELL); cy++) {
          var list = grid.get(cx + ':' + cy); if (!list) continue;
          for (var j = 0; j < list.length; j++) {
            var k = list[j]; if (seen[k] === round) continue; seen[k] = round;
            var p = pieces[k]; if (x1 < p.x0 || x0 > p.x1 || y1 < p.y0 || y0 > p.y1) continue;
            var tri = [A, B, C].map(function (o) { var ex = P[o] - p.x; var ey = P[o + 1] - p.y; return [ex * p.ux + ey * p.uy, ey * p.ux - ex * p.uy, P[o + 2]]; });
            var strip = cut(cut(tri, 0, p.a, -1), 0, p.b, 1); if (!strip.length) continue;
            lanes.forEach(function (lane) {
              var poly = cut(cut(strip, 1, lane[0], -1), 1, lane[1], 1); if (!poly.length) return;
              var fall = input.fall[lane[2] ? 0 : 1]; var lean = Math.sqrt(1 + p.g * p.g + fall * fall);
              var hs = poly.map(function (q) { return (q[2] - (p.z + p.g * q[0] - fall * Math.abs(q[1]))) / lean; });
              // A face no higher than a kerb is the road or under it: a tunnel's floor, the deck the road lies on.
              if (Math.max.apply(null, hs) <= LOW) return;
              for (var i = 0; i < poly.length; i++) {
                var q = poly[i]; var h = hs[i]; var short = it.need + p.add - h;
                if (lane[3]) side = take(side, h, short, p, q); else road = take(road, h, short, p, q);
                var d = p.d + Math.max(0, Math.min(p.l, q[0])); if (d < from) from = d; if (d > to) to = d;
              }
            });
          }
        }
      }
      if (!road && !side) return;
      var stands = !!road && road.low < STAND; var next = !!side && side.low < STAND;
      var worst = stands ? road : [road, next ? null : side].filter(Boolean).sort(function (a, b) { return b.short - a.short; })[0] || side;
      found.push({ id: it.id, free: stands ? Math.max(0, worst.low) : worst.free, short: worst.short, need: worst.need, at: worst.at, d: worst.d, left: worst.left, from: from, to: to, in: stands, beside: next && !road });
    });
    found.sort(function (a, b) { return Number(b.in) - Number(a.in) || Number(a.beside) - Number(b.beside) || b.short - a.short; });
    return { found: found, looked: looked };
  }

  D.define('analysis/clearance-core', [], () => ({ source: dataspatiumClearanceCore.toString(), compute: dataspatiumClearanceCore }));
})();
