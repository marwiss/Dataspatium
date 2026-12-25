// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geometry of the proposals for one clash (P-429), a function without outer references that runs in the IFC worker after
 * analysis/clash-core, and in tests: how far the element that gives way must go in each direction to be free of the other, what it then
 * meets instead, and the hole a wall or a slab needs where a pipe, a duct or a beam goes through it.
 * - The directions are up, down, and along and across the other element's largest upright face, so that they follow a turned building.
 * - The distance is found from the two bodies' extents in the direction and then shortened by halving while the clearance holds.
 * - Whether what the element is joined to can follow, and whether a hole or a move is allowed, the geometry cannot say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {any} core analysis/clash-core's @param {any[]} all the elements the moved one may meet @param {any} mover @param {any} other
   * @param {{gap?: number, tolerance?: number, most?: number, host?: any, through?: any}} o metres. gap: the clearance wanted; most: the
   *   longest move proposed; host and through: the wall or slab, and what goes through it, when a hole is to be measured
   * @returns {{moves: Array<{move: number[], distance: number, hits: any[]}>, opening: {width: number, height: number, centre: number[], normal: number[], across: number[], flat: boolean}|null}}
   *   the moves with the fewest new clashes first, then the shortest
   */
  function dataspatiumClashRemedy(core, all, mover, other, o) {
    var GAP = o.gap >= 0 ? o.gap : 0.05; var TOL = o.tolerance >= 0 ? o.tolerance : 0.002; var MOST = o.most > 0 ? o.most : 1;
    var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    /** Each triangle of an element. */
    var triangles = function (E, fn) {
      E.parts.forEach(function (P) {
        for (var i = 0; i + 2 < P.idx.length; i += 3) fn([0, 1, 2].map(function (k) { var v = P.idx[i + k] * 3; return [P.pos[v], P.pos[v + 1], P.pos[v + 2]]; }));
      });
    };
    /** The direction across an element's upright faces that has the most area. */
    var facing = function (E) {
      var sums = [];
      triangles(E, function (p) {
        var u = [0, 1, 2].map(function (k) { return p[1][k] - p[0][k]; }); var v = [0, 1, 2].map(function (k) { return p[2][k] - p[0][k]; });
        var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        var l = Math.sqrt(dot(n, n)); var flat = Math.hypot(n[0], n[1]);
        if (!(l > 0) || flat / l < 0.95) return;
        var a = Math.atan2(n[1], n[0]); a = ((a % Math.PI) + Math.PI) % Math.PI; if (Math.PI - a < 0.01) a = 0;
        var s = sums.find(function (x) { return Math.abs(x.a - a) < 0.02; });
        if (s) s.area += l; else sums.push({ a: a, area: l });
      });
      sums.sort(function (x, y) { return y.area - x.area; });
      var turn = sums.length ? sums[0].a : 0;
      return [Math.cos(turn), Math.sin(turn), 0];
    };
    /** How far an element reaches along a direction: [least, most]. */
    var reach = function (E, d) {
      var lo = Infinity; var hi = -Infinity;
      E.parts.forEach(function (P) { for (var i = 0; i < P.pos.length; i += 3) { var v = P.pos[i] * d[0] + P.pos[i + 1] * d[1] + P.pos[i + 2] * d[2]; if (v < lo) lo = v; if (v > hi) hi = v; } });
      return [lo, hi];
    };
    var moved = function (d, t) {
      return core.element(mover.id, mover.parts.map(function (P) {
        var pos = new Float64Array(P.pos.length);
        for (var i = 0; i < pos.length; i++) pos[i] = P.pos[i] + d[i % 3] * t;
        return core.part(pos, P.idx);
      }));
    };
    var free = function (E) { return !core.pair(E, other, { mode: 'clearance', tolerance: 0, clearance: GAP * 0.999 }); };
    var near = function (a, b) { for (var k = 0; k < 3; k++) if (a[k] > b[3 + k] || b[k] > a[3 + k]) return false; return true; };

    var n = facing(other); var along = [-n[1], n[0], 0];
    var moves = [];
    [[0, 0, 1], [0, 0, -1], n, n.map(function (v) { return -v; }), along, along.map(function (v) { return -v; })].forEach(function (d) {
      var far = reach(other, d)[1] - reach(mover, d)[0] + GAP + 0.001;
      // A move is given in whole half centimetres, rounded away from the other.
      var whole = function (t) { return Math.ceil(t * 200 - 0.2) / 200; };
      var lo = 0; var hi = Math.min(far, MOST);
      if (!(hi > 0) || !free(moved(d, hi))) return;
      for (var i = 0; i < 12 && hi - lo > 0.0005; i++) { var mid = (lo + hi) / 2; if (free(moved(d, mid))) hi = mid; else lo = mid; }
      var t = whole(hi); var E = moved(d, t);
      if (!free(E)) { t = whole(t + 0.005); E = moved(d, t); }
      if (t > MOST + 0.005 || !free(E)) return;
      var hits = all.filter(function (x) {
        return x !== mover && x !== other && near(E.box, x.box) && core.pair(E, x, { mode: 'intersection', tolerance: TOL }) && !core.pair(mover, x, { mode: 'intersection', tolerance: TOL });
      });
      moves.push({ move: d.map(function (v) { return Math.round(v * t * 1e6) / 1e6 + 0; }), distance: t, hits: hits.map(function (x) { return { id: x.id, model: x.model }; }) });
    });
    moves.sort(function (a, b) { return a.hits.length - b.hits.length || a.distance - b.distance; });

    // ---- the hole: what goes through, cut to the host's thickness and seen along its normal ----
    var opening = null;
    if (o.host && o.through) {
      var hb = o.host.box; var flat = hb[5] - hb[2] < Math.min(hb[3] - hb[0], hb[4] - hb[1]);
      var normal = flat ? [0, 0, 1] : facing(o.host); var u = flat ? facing(o.through) : [-normal[1], normal[0], 0]; var v = flat ? [-u[1], u[0], 0] : [0, 0, 1];
      var slab = reach(o.host, normal); var run = reach(o.through, normal);
      if (run[0] < slab[0] - 0.01 && run[1] > slab[1] + 0.01) {
        var box = [Infinity, Infinity, -Infinity, -Infinity];
        var cut = function (poly, sign, at) {
          var out = [];
          for (var i = 0; i < poly.length; i++) {
            var a = poly[i]; var b = poly[(i + 1) % poly.length]; var da = sign * (dot(a, normal) - at); var db = sign * (dot(b, normal) - at);
            if (da >= 0) out.push(a);
            if (da >= 0 !== db >= 0) { var k = da / (da - db); out.push([0, 1, 2].map(function (c) { return a[c] + (b[c] - a[c]) * k; })); }
          }
          return out;
        };
        triangles(o.through, function (p) {
          cut(cut(p, 1, slab[0]), -1, slab[1]).forEach(function (q) { var x = dot(q, u); var y = dot(q, v); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); });
        });
        if (box[2] > box[0] && box[3] > box[1]) {
          // Up to whole centimetres; a tenth of a millimetre over is the single precision of the bodies and no centimetre more.
          var up = function (x) { return Math.ceil(x * 100 - 0.01) / 100; };
          var mid = (slab[0] + slab[1]) / 2; var cx = (box[0] + box[2]) / 2; var cy = (box[1] + box[3]) / 2;
          opening = { width: up(box[2] - box[0] + 2 * GAP), height: up(box[3] - box[1] + 2 * GAP), centre: [0, 1, 2].map(function (k) { return normal[k] * mid + u[k] * cx + v[k] * cy; }), normal: normal, across: u, flat: flat };
        }
      }
    }
    return { moves: moves, opening: opening };
  }

  D.define('analysis/clash-remedy-core', [], () => ({ source: dataspatiumClashRemedy.toString(), create: dataspatiumClashRemedy }));
})();
