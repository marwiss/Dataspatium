// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geometry of the furniture check (P-429), a function without outer references that analysis/furniture-checks runs in a worker of
 * its own and the tests call as it is. Each piece is taken as the smallest rectangle round it in plan (Z up, metres):
 * - M01 no free side: none of its longer sides has the free depth in front of it, for walls and other furniture;
 * - M02 before a door: furniture within the passage depth of a door, on either side of it;
 * - M03 too large for its room's doors: held in any way, it is larger than every door and opening of the room it stands in.
 * A fitting (a toilet, a washbasin, a cooker) is used from the side away from the wall it stands against, so M01 asks for the free depth
 * there; standing against no wall it is taken as furniture. It is built in, so its size is not held against the doors.
 * What can be moved aside (chairs) stands in nobody's way. A piece that comes in parts, or is turned through a door, is for a person to
 * judge, and so are the measures: they are the app's own and no requirement.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{id: number, kind: 'furniture'|'fitting'|'loose'|'door'|'opening'|'room'|'block', wall?: boolean, front?: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>, front?: number, pass?: number}} input
   *   metres. front: the free depth wanted at a piece, an item's own (the person's rule, 0 for none) before the general; pass: the free depth at a door
   * @returns {{findings: Record<string, any[]>, furniture: number, fittings: number, doors: number, rooms: number}} each finding {id, others?, front?, size?, door?}
   */
  function dataspatiumFurnitureCore(input) {
    var FRONT = input.front > 0 ? input.front : 0.7; var PASS = input.pass > 0 ? input.pass : 0.8;
    // Below RUG a thing is a rug; a frame takes FRAME of a door on each side; TALL is as high as a person reaches.
    var RUG = 0.05; var FRAME = 0.05; var TALL = 2; var SKIN = 0.02; var TOUCH = 0.12;
    var findings = { M01: [], M02: [], M03: [] };
    var items = input.items.filter(function (it) { return it.ix.length >= 3; });
    if (!items.length) return { findings: findings, furniture: 0, fittings: 0, doors: 0, rooms: 0 };
    var o = [items[0].pos[0], items[0].pos[1], items[0].pos[2]];

    var cross = function (a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
    /** The convex outline of points in plan, counter-clockwise. */
    var hullOf = function (pts) {
      pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      var half = function (list) { var out = []; list.forEach(function (p) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-12) out.pop(); out.push(p); }); out.pop(); return out; };
      return half(pts).concat(half(pts.slice().reverse()));
    };
    /** The smallest rectangle round an outline: its middle, its longer direction u with the half length a, across it v with b. */
    var rectOf = function (hull) {
      var best = null;
      for (var i = 0; i < hull.length; i++) {
        var p = hull[i]; var q = hull[(i + 1) % hull.length]; var l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (!(l > 1e-6)) continue;
        var u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; var x0 = Infinity; var y0 = Infinity; var x1 = -Infinity; var y1 = -Infinity;
        for (var k = 0; k < hull.length; k++) { var x = hull[k][0] * u[0] + hull[k][1] * u[1]; var y = -hull[k][0] * u[1] + hull[k][1] * u[0]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        var area = (x1 - x0) * (y1 - y0);
        if (best && area >= best.area - 1e-9) continue;
        var cx = (x0 + x1) / 2; var cy = (y0 + y1) / 2; var a = (x1 - x0) / 2; var b = (y1 - y0) / 2; var v = [-u[1], u[0]];
        best = { area: area, c: [cx * u[0] + cy * v[0], cx * u[1] + cy * v[1]], u: a >= b ? u : v, v: a >= b ? v : [-u[0], -u[1]], a: Math.max(a, b), b: Math.min(a, b) };
      }
      return best;
    };
    var els = items.map(function (it) {
      var el = { id: it.id, kind: it.kind, wall: !!it.wall, front: it.front >= 0 ? it.front : FRONT, lo: Infinity, hi: -Infinity, box: [Infinity, Infinity, -Infinity, -Infinity], tris: [], rect: null };
      var pts = [];
      for (var i = 0; i + 2 < it.ix.length; i += 3) {
        var t = { p: [], lo: Infinity, hi: -Infinity };
        for (var k = 0; k < 3; k++) {
          var at = it.ix[i + k] * 3; var x = it.pos[at] - o[0]; var y = it.pos[at + 1] - o[1]; var z = it.pos[at + 2] - o[2];
          t.p.push([x, y]); pts.push([x, y]); t.lo = Math.min(t.lo, z); t.hi = Math.max(t.hi, z);
          el.box[0] = Math.min(el.box[0], x); el.box[1] = Math.min(el.box[1], y); el.box[2] = Math.max(el.box[2], x); el.box[3] = Math.max(el.box[3], y);
        }
        el.lo = Math.min(el.lo, t.lo); el.hi = Math.max(el.hi, t.hi); el.tris.push(t);
      }
      if (it.kind !== 'room' && it.kind !== 'block') el.rect = rectOf(hullOf(pts));
      return el;
    }).filter(function (el) { return el.kind === 'room' || el.kind === 'block' || el.rect; });
    var of = function (kind) { return els.filter(function (el) { return el.kind === kind; }); };
    var pieces = of('furniture').filter(function (el) { return el.hi - el.lo > RUG; });
    // A shower's tray is as thin as a rug.
    var fittings = of('fitting'); var walls = els.filter(function (el) { return el.wall; });
    var rooms = of('room'); var doors = of('door'); var ways = doors.concat(of('opening').filter(function (el) { return el.hi - el.lo > 1.8; }));

    var inTri = function (x, y, p) {
      var q = [x, y]; var a = cross(p[0], p[1], q); var b = cross(p[1], p[2], q); var c = cross(p[2], p[0], q);
      return Math.abs(cross(p[0], p[1], p[2])) > 1e-9 && ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0));
    };
    var roomAt = function (x, y, z) {
      return rooms.find(function (r) { return z > r.lo - 0.1 && z < r.hi && x >= r.box[0] && x <= r.box[2] && y >= r.box[1] && y <= r.box[3] && r.tris.some(function (t) { return inTri(x, y, t.p); }); }) || null;
    };
    /** Whether a rectangle in plan meets a triangle (or the line an upright one is seen as): no line parts them. */
    var meets = function (r, p) {
      var axes = [r.u, r.v];
      for (var i = 0; i < 3; i++) { var e = [p[(i + 1) % 3][0] - p[i][0], p[(i + 1) % 3][1] - p[i][1]]; var l = Math.hypot(e[0], e[1]); if (l > 1e-9) axes.push([-e[1] / l, e[0] / l]); }
      return axes.every(function (n) {
        var c = r.c[0] * n[0] + r.c[1] * n[1]; var w = r.a * Math.abs(r.u[0] * n[0] + r.u[1] * n[1]) + r.b * Math.abs(r.v[0] * n[0] + r.v[1] * n[1]);
        var d = p.map(function (q) { return q[0] * n[0] + q[1] * n[1]; });
        return Math.min(d[0], d[1], d[2]) < c + w && Math.max(d[0], d[1], d[2]) > c - w;
      });
    };
    /** The things among a list that stand in a rectangle between two heights. */
    var standing = function (list, r, lo, hi, not) {
      var ex = r.a * Math.abs(r.u[0]) + r.b * Math.abs(r.v[0]); var ey = r.a * Math.abs(r.u[1]) + r.b * Math.abs(r.v[1]);
      return list.filter(function (el) {
        return el !== not && el.lo < hi && el.hi > lo && el.box[0] < r.c[0] + ex && el.box[2] > r.c[0] - ex && el.box[1] < r.c[1] + ey && el.box[3] > r.c[1] - ey
          && el.tris.some(function (t) { return t.lo < hi && t.hi > lo && meets(r, t.p); });
      });
    };
    /** The strip before a side of a rectangle, from SKIN out to the depth: `way` 1 or -1 along v, or along u with `end`. */
    var before = function (r, way, end, depth, inset) {
      var n = end ? r.u : r.v; var side = end ? r.v : r.u; var out = (end ? r.a : r.b) + (SKIN + depth) / 2;
      return { c: [r.c[0] + n[0] * out * way, r.c[1] + n[1] * out * way], u: side, v: n, a: Math.max(0.01, (end ? r.b : r.a) - inset), b: (depth - SKIN) / 2 - 0.001 };
    };

    var blocks = of('block').concat(pieces, fittings);
    pieces.concat(fittings).forEach(function (f) {
      if (!(f.front > SKIN)) return;
      var r = f.rect; var sides = [[1, false], [-1, false]].concat(f.kind === 'fitting' || r.b >= 0.6 * r.a ? [[1, true], [-1, true]] : []);
      if (f.kind === 'fitting') {
        // Its back is where a wall is near, its front the opposite side; in a corner either of the two fronts.
        var fronts = sides.filter(function (s) { return standing(walls, before(r, -s[0], s[1], TOUCH, SKIN), f.lo + 0.01, f.lo + TALL, f).length; });
        if (fronts.length) sides = fronts;
      }
      var who = new Set(); var free = false;
      sides.forEach(function (s) {
        if (free) return;
        var hit = standing(blocks, before(r, s[0], s[1], f.front, SKIN), f.lo + RUG, f.lo + TALL, f);
        if (!hit.length) free = true;
        hit.forEach(function (x) { who.add(x.id); });
      });
      if (!free) findings.M01.push({ id: f.id, others: Array.from(who), front: f.front });
    });
    doors.forEach(function (d) {
      var who = new Set();
      [1, -1].forEach(function (way) { standing(pieces.concat(fittings), before(d.rect, way, false, PASS, FRAME), d.lo + RUG, d.hi, null).forEach(function (x) { who.add(x.id); }); });
      if (who.size) findings.M02.push({ id: d.id, others: Array.from(who) });
    });
    var leading = new Map();
    ways.forEach(function (w) {
      [1, -1].forEach(function (way) {
        var reach = way * (w.rect.b + 0.25);
        var room = roomAt(w.rect.c[0] + w.rect.v[0] * reach, w.rect.c[1] + w.rect.v[1] * reach, w.lo + 0.3);
        if (room) leading.set(room, (leading.get(room) || []).concat([w]));
      });
    });
    var up = function (a, b) { return a - b; };
    pieces.forEach(function (f) {
      var room = roomAt(f.rect.c[0], f.rect.c[1], f.lo + 0.1); var list = room && leading.get(room);
      if (!list) return;
      var size = [f.rect.a * 2, f.rect.b * 2, f.hi - f.lo].sort(up);
      var clear = list.map(function (w) { var frame = w.kind === 'door' ? FRAME : 0; return [w.rect.a * 2 - 2 * frame, w.hi - w.lo - frame].sort(up); }).sort(function (a, b) { return b[0] - a[0]; });
      if (!clear.some(function (c) { return size[0] <= c[0] && size[1] <= c[1]; })) findings.M03.push({ id: f.id, size: size, door: clear[0] });
    });
    return { findings: findings, furniture: pieces.length, fittings: fittings.length, doors: doors.length, rooms: rooms.length };
  }

  D.define('analysis/furniture-core', [], () => ({ source: dataspatiumFurnitureCore.toString(), create: dataspatiumFurnitureCore }));
})();
