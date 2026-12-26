// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geometry of provisions for void (M9): a function without outer references that runs in a worker of its own (platform/worker-parts)
 * and in tests. It measures the hole a wall or a slab needs where something goes through it, and tries each provision against the bodies
 * as they are now: what goes through it, whether that still has room, whether it goes through the whole thickness, and whether the wall
 * or the slab is open there. Nothing is compared with an earlier version, so a change shows whichever program made it.
 * With `cross` it lists instead every pipe, duct or cable through a wall or a slab, in a hole or not, for the fire check (P-3093).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{key: string, role: 'provision'|'hole'|'host'|'other'|'line'|'seal'|'thing', pos: Float64Array, ix: Uint32Array, of?: string, door?: boolean, whole?: boolean, across?: number[], wants?: string[]}>, ask?: {host: string, through: string, gap: number}|null, cross?: boolean}} input
   *   bodies in one system, Z up, metres; whole: a covering, which counts only where it goes through by itself (a pipe's insulation, not a layer of the wall); line: what may go on from the one asked about, as a pipe's next length; hole: an opening that is made, tried as a provision is and never in the way of one; ask: the hole one wall or slab needs, in place of trying the provisions
   *   cross: what goes through each host; `of`: the host an opening is made in, and `door`: a door or a window fills it; seal: what may seal a hole; thing: anything else that a hole may be for
   * @returns {any} for cross: {passes: Array<{host, keys, hole, shape, seals, width, height, centre}>, empty: Array<{host, hole, seals, width, height}>}, hole: the opening's key, shape: the host is open there with no opening in the file; for ask: {opening: {width, height, depth, centre, normal, across, flat}|null, through: string[]}; else {found: Array<{key, host, through, margin,
   *   short, open, opening, needed, fit, near, round}>}: margin the least room left on a side in metres (null when nothing goes through), short: it no longer goes through the whole
   *   thickness, open: 'open', 'part' or 'closed', opening: the provision's own place and size, needed: {width, height}, the size that would give 50 mm all round about the same middle; fit: the hole for what goes through where it is now, near: what that is when nothing goes through the provision any more
   */
  function dataspatiumVoidProvisionCore(input) {
    var NEAR = 0.02; var EDGE = 0.01;
    var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    var items = (input.items || []).filter(function (x) { return x.ix.length; });
    items.forEach(function (x) {
      var b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (var i = 0; i < x.pos.length; i++) { var k = i % 3; if (x.pos[i] < b[k]) b[k] = x.pos[i]; if (x.pos[i] > b[k + 3]) b[k + 3] = x.pos[i]; }
      x.box = b;
    });
    var near = function (a, b) { for (var k = 0; k < 3; k++) if (a[k] > b[k + 3] + NEAR || b[k] > a[k + 3] + NEAR) return false; return true; };
    var triangles = function (x, fn) {
      for (var i = 0; i + 2 < x.ix.length; i += 3) fn([0, 1, 2].map(function (k) { var v = x.ix[i + k] * 3; return [x.pos[v], x.pos[v + 1], x.pos[v + 2]]; }));
    };
    /** The direction across a body's upright faces that has the most area. */
    var facing = function (x) {
      var sums = [];
      triangles(x, function (p) {
        var u = [0, 1, 2].map(function (k) { return p[1][k] - p[0][k]; }); var v = [0, 1, 2].map(function (k) { return p[2][k] - p[0][k]; });
        var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        var l = Math.sqrt(dot(n, n)); if (!(l > 0) || Math.hypot(n[0], n[1]) / l < 0.95) return;
        var a = Math.atan2(n[1], n[0]); a = ((a % Math.PI) + Math.PI) % Math.PI; if (Math.PI - a < 0.01) a = 0;
        var s = sums.find(function (y) { return Math.abs(y.a - a) < 0.02; });
        if (s) s.area += l; else sums.push({ a: a, area: l });
      });
      sums.sort(function (y, z) { return z.area - y.area; });
      var turn = sums.length ? sums[0].a : 0; return [Math.cos(turn), Math.sin(turn), 0];
    };
    var reach = function (x, d) {
      var lo = Infinity; var hi = -Infinity;
      for (var i = 0; i < x.pos.length; i += 3) { var v = x.pos[i] * d[0] + x.pos[i + 1] * d[1] + x.pos[i + 2] * d[2]; if (v < lo) lo = v; if (v > hi) hi = v; }
      return [lo, hi];
    };
    var level = function (d) { var l = Math.hypot(d[0], d[1]); return [d[0] / l, d[1] / l, 0]; };
    /** A wall's or a slab's own axes: through it (n), and across and up a hole in it (u, v). A hole in a slab lies as `turned` does. */
    var frames = new Map();
    var frameOf = function (host, turned) {
      var was = frames.get(host);
      if (!was) { var b = host.box; var flat = b[5] - b[2] < Math.min(b[3] - b[0], b[4] - b[1]); was = { flat: flat, n: flat ? [0, 0, 1] : facing(host) }; was.reach = reach(host, was.n); frames.set(host, was); }
      var u = was.flat ? (turned.across && Math.hypot(turned.across[0], turned.across[1]) > 0.5 ? level(turned.across) : facing(turned)) : [-was.n[1], was.n[0], 0];
      return { flat: was.flat, n: was.n, slab: was.reach, box: host.box, u: u, v: was.flat ? [-u[1], u[0], 0] : [0, 0, 1] };
    };
    /** What of a body lies within the thickness, seen along the normal: [u0, v0, u1, v1], and how far the whole body runs; null when nothing does. */
    var within = function (x, f) {
      var box = [Infinity, Infinity, -Infinity, -Infinity]; var pts = [];
      var cut = function (poly, sign, at) {
        var out = [];
        for (var i = 0; i < poly.length; i++) {
          var a = poly[i]; var b = poly[(i + 1) % poly.length]; var da = sign * (dot(a, f.n) - at); var db = sign * (dot(b, f.n) - at);
          if (da >= 0) out.push(a);
          if (da >= 0 !== db >= 0) { var k = da / (da - db); out.push([0, 1, 2].map(function (c) { return a[c] + (b[c] - a[c]) * k; })); }
        }
        return out;
      };
      var run = reach(x, f.n); if (run[0] > f.slab[1] - 0.001 || run[1] < f.slab[0] + 0.001) return null;
      triangles(x, function (p) {
        cut(cut(p, 1, f.slab[0]), -1, f.slab[1]).forEach(function (q) { var s = dot(q, f.u); var t = dot(q, f.v); box[0] = Math.min(box[0], s); box[1] = Math.min(box[1], t); box[2] = Math.max(box[2], s); box[3] = Math.max(box[3], t); pts.push([s, t]); });
      });
      return box[2] > box[0] && box[3] > box[1] ? { box: box, run: run, pts: pts } : null;
    };
    var meet = function (a, b) { return a[0] < b[2] - 1e-6 && b[0] < a[2] - 1e-6 && a[1] < b[3] - 1e-6 && b[1] < a[3] - 1e-6; };
    var join = function (a, b) { return a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b.slice(); };
    var pointOf = function (f, s, t, d) { return [0, 1, 2].map(function (k) { return f.n[k] * d + f.u[k] * s + f.v[k] * t; }); };
    var others = items.filter(function (x) { return x.role === 'other'; });
    /** Whether what runs so goes through the whole thickness: a pipe cut level with the floor does too (G495). */
    var reaches = function (run, f) { return run[0] < f.slab[0] + 0.001 && run[1] > f.slab[1] - 0.001; };
    /** A body within a host together with those that go on from its end on the same line there; null when nothing of it is within. */
    var joined = function (F, x, from) {
      var w = within(x, F); if (!w) return null;
      var out = { box: w.box.slice(), run: w.run.slice(), pts: w.pts, keys: [x.key] }; var room = [0, 1].map(function (k) { return Math.max(0.05, (w.box[k + 2] - w.box[k]) / 2); });
      var left = (from || items).filter(function (y) { return y !== x && (y.role === 'other' || y.role === 'line') && !y.whole === !x.whole && near(y.box, F.box); });
      for (var more = true; more;) {
        more = false;
        left = left.filter(function (y) {
          var o = within(y, F); if (!o) return false;
          // On one line: end to end, and no wider than a socket or the next size is; a pipe cast in the slab is no part of it.
          if (!meet(o.box, w.box) || o.run[0] > out.run[1] + 0.005 || o.run[1] < out.run[0] - 0.005 || [0, 1].some(function (k) { return o.box[k] < w.box[k] - room[k] || o.box[k + 2] > w.box[k + 2] + room[k]; })) return true;
          out.box = join(out.box, o.box); out.run = [Math.min(out.run[0], o.run[0]), Math.max(out.run[1], o.run[1])]; out.pts = out.pts.concat(o.pts); out.keys.push(y.key); more = true; return false;
        });
      }
      return out;
    };

    var GAP = input.ask && input.ask.gap >= 0 ? input.ask.gap : 0.05; var up = function (x) { return Math.ceil(x * 100 - 0.01) / 100; }; var r = function (v) { return Math.round(v * 1000) / 1000; };
    var far = function (pts, c) { return pts.reduce(function (m, p) { return Math.max(m, Math.hypot(p[0] - c[0], p[1] - c[1])); }, 0); };
    /** What goes through a host with x: itself and what lies around it, its insulation; null when x does not go through. */
    var gather = function (F, x) {
      var own = joined(F, x); if (!own || !reaches(own.run, F)) return null;
      var all = own.box.slice(); var keys = own.keys.slice(); var pts = own.pts;
      others.forEach(function (y) { if (keys.indexOf(y.key) >= 0 || !near(y.box, x.box)) return; var w = joined(F, y); if (w && reaches(w.run, F) && meet(w.box, own.box)) { all = join(all, w.box); keys = keys.concat(w.keys); pts = pts.concat(w.pts); } });
      return { keys: keys, box: all, pts: pts };
    };
    /** The hole that gives GAP all round: a rectangle's width and height, a round one's diameter, and its middle in the host. */
    var holeFor = function (F, box, pts) {
      var c = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      return { width: up(box[2] - box[0] + 2 * GAP), height: up(box[3] - box[1] + 2 * GAP), diameter: up(2 * far(pts, c) + 2 * GAP), depth: r(F.slab[1] - F.slab[0]), centre: pointOf(F, c[0], c[1], (F.slab[0] + F.slab[1]) / 2), normal: F.n, across: F.u, flat: F.flat };
    };

    /** A body's triangles seen along a host's normal, and whether a place there is covered by one. */
    var seenOf = function (x, f) { var out = []; triangles(x, function (p) { var q = p.map(function (c) { return [dot(c, f.u), dot(c, f.v)]; }); var area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(area) > 1e-9) out.push([q, area > 0 ? 1 : -1]); }); return out; };
    var covers = function (list, m) { return list.some(function (e) { var q = e[0]; return [0, 1, 2].every(function (i) { var a = q[i]; var c = q[(i + 1) % 3]; return ((c[0] - a[0]) * (m[1] - a[1]) - (c[1] - a[1]) * (m[0] - a[0])) * e[1] >= 0; }); }); };
    if (input.cross) {
      var passes = []; var empty = []; var FACE = 0.05; var CLOSE = 0.05; var AWAY = [0.02, 0.05, 0.1, 0.2, 0.3, 0.5];
      items.filter(function (x) { return x.role === 'host'; }).forEach(function (h) {
        var here = items.filter(function (x) { return x !== h && x.role !== 'host' && near(x.box, h.box); }); var lines = here.filter(function (x) { return x.role === 'other'; });
        var F = frameOf(h, { across: [1, 0, 0] }); var flatOf = function (x) { var s = reach(x, F.u); var t = reach(x, F.v); return [s[0], t[0], s[1], t[1]]; };
        var holes = items.filter(function (x) { return x.role === 'hole' && x.of === h.key; }).map(function (x) { return { x: x, box: flatOf(x), seen: seenOf(x, F), used: false }; });
        if (!lines.length && !holes.length) return;
        // A collar or a plate may sit on the face of the wall, beside its thickness.
        var seals = here.filter(function (x) { var d = reach(x, F.n); return x.role === 'seal' && d[0] < F.slab[1] + FACE && d[1] > F.slab[0] - FACE; }).map(function (x) { return { key: x.key, box: flatOf(x) }; });
        var sealing = function (box) { return seals.filter(function (s) { return meet([box[0] - CLOSE, box[1] - CLOSE, box[2] + CLOSE, box[3] + CLOSE], s.box); }).map(function (s) { return s.key; }); };
        var solid = null; var used = [];
        lines.forEach(function (x) {
          if (used.indexOf(x.key) >= 0) return; var w = joined(F, x, lines); if (!w || !reaches(w.run, F)) return; used = used.concat(w.keys);
          var c = [(w.box[0] + w.box[2]) / 2, (w.box[1] + w.box[3]) / 2]; var half = [(w.box[2] - w.box[0]) / 2, (w.box[3] - w.box[1]) / 2]; var points = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].map(function (p) { return [c[0] + p[0] * half[0], c[1] + p[1] * half[1]]; });
          var hole = holes.find(function (o) { return covers(o.seen, c); }) || holes.find(function (o) { return meet(o.box, w.box) && points.some(function (p) { return covers(o.seen, p); }); }); var shape = false;
          if (hole && hole.x.door) return; if (hole) hole.used = true;
          else {
            solid = solid || seenOf(h, F);
            if (!points.some(function (p) { return covers(solid, p); })) {
              // The wall is open here with no opening of its own in the file: a hole in the shape when the wall goes on at every side, else past the wall.
              shape = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(function (d) { return AWAY.some(function (far) { return covers(solid, [c[0] + d[0] * (half[0] + far), c[1] + d[1] * (half[1] + far)]); }); });
              if (!shape) return;
            }
          }
          passes.push({ host: h.key, keys: w.keys, hole: hole ? hole.x.key : null, shape: shape, seals: sealing(w.box), width: r(w.box[2] - w.box[0]), height: r(w.box[3] - w.box[1]), centre: pointOf(F, c[0], c[1], (F.slab[0] + F.slab[1]) / 2) });
        });
        holes.forEach(function (o) {
          if (o.used || o.x.door || here.some(function (x) { if (x.role !== 'other' && x.role !== 'thing') return false; var w = near(x.box, o.x.box) && within(x, F); return !!w && meet(w.box, o.box); })) return;
          empty.push({ host: h.key, hole: o.x.key, seals: sealing(o.box), width: r(o.box[2] - o.box[0]), height: r(o.box[3] - o.box[1]) });
        });
      });
      return { passes: passes, empty: empty };
    }

    if (input.ask) {
      var by = function (key) { return items.find(function (x) { return x.key === key; }) || null; };
      var host = by(input.ask.host); var through = by(input.ask.through); if (!host || !through) return { opening: null, through: [] };
      var F = frameOf(host, through); var got = gather(F, through); return got ? { through: got.keys, opening: holeFor(F, got.box, got.pts) } : { opening: null, through: [] };
    }

    var hosts = items.filter(function (x) { return x.role === 'host'; });
    var asked = items.filter(function (x) { return x.role === 'provision'; });
    var found = asked.concat(items.filter(function (x) { return x.role === 'hole'; })).map(function (P) {
      var best = null;
      hosts.forEach(function (h) {
        if (!near(h.box, P.box)) return;
        var f = frameOf(h, P); var d = reach(P, f.n); var s = reach(P, f.u); var t = reach(P, f.v); var hs = reach(h, f.u); var ht = reach(h, f.v);
        var deep = Math.min(d[1], f.slab[1]) - Math.max(d[0], f.slab[0]); if (deep < 0.001 || s[0] > hs[1] || s[1] < hs[0] || t[0] > ht[1] || t[1] < ht[0]) return;
        if (!best || deep > best.deep) best = { h: h, f: f, deep: deep, d: d, box: [s[0], t[0], s[1], t[1]] };
      });
      var b = P.box; var blank = { key: P.key, host: null, through: [], margin: null, short: false, open: 'closed', needed: null, fit: null, near: null, round: false, opening: { width: 0, height: 0, depth: 0, centre: [0, 1, 2].map(function (k) { return (b[k] + b[k + 3]) / 2; }), normal: null, across: null, flat: false } };
      if (!best) return blank;
      var f = best.f; var box = best.box; var need = null; var run = null; var list = []; var pts = []; var mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      // A round one has all its points as far from its middle as it is wide to one side; a square's corners lie farther out.
      var mine = within(P, f); var out = mine ? far(mine.pts, mid) : 0; var wide = box[2] - box[0]; var round = Math.abs(wide - (box[3] - box[1])) < 0.02 * wide && out < 0.55 * wide;
      others.forEach(function (x) {
        if (!near(x.box, P.box)) return; var w = x.whole ? joined(f, x) : within(x, f); if (!w || !meet(w.box, box) || (x.whole && !reaches(w.run, f))) return;
        need = join(need, w.box); run = run ? [Math.min(run[0], w.run[0]), Math.max(run[1], w.run[1])] : w.run; list.push(x.key); pts = pts.concat(w.pts);
      });
      // Parts joined inside the wall go through together; what ends in it does not go through.
      if (!run || !reaches(run, f)) { need = null; list = []; pts = []; }
      var fit = need ? holeFor(f, need, pts) : null; var beside = null;
      // What the file says a provision is for (IfcRelInterferesElements) is looked for before a guess, also where something else has come into the hole.
      var wants = P.wants || []; var lost = wants.length && !wants.some(function (k) { return list.indexOf(k) >= 0; });
      if (!need || lost) {
        // Nothing goes through it: the nearest that goes through the same wall or slab, with no provision of its own, may be what was moved away.
        var least = 1.5;
        others.forEach(function (x) {
          var own = wants.indexOf(x.key) >= 0; if ((need && !own) || !near(x.box, best.h.box)) return; var w = within(x, f); if (!w || !reaches(w.run, f)) return; if (own) { least = -1; beside = x; return; } if (least < 0 || x.whole || asked.some(function (y) { if (y === P || !near(y.box, x.box)) return false; var o = within(y, f); return !!o && meet(o.box, w.box); })) return;
          var away = Math.hypot((w.box[0] + w.box[2]) / 2 - mid[0], (w.box[1] + w.box[3]) / 2 - mid[1]); if (away < least) { least = away; beside = x; }
        });
        if (beside) { var there = gather(f, beside); fit = holeFor(f, there.box, there.pts); }
      }
      // Whether the wall is open there: nothing of it is met along the normal, in the middle and just inside the corners.
      var hit = 0; var points = [[0, 0], [-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]].map(function (p) { if (round) p = [p[0] * 0.68, p[1] * 0.68]; return [(box[0] + box[2]) / 2 + p[0] * (box[2] - box[0]) / 2, (box[1] + box[3]) / 2 + p[1] * (box[3] - box[1]) / 2, false]; });
      triangles(best.h, function (p) {
        var q = p.map(function (c) { return [dot(c, f.u), dot(c, f.v)]; }); var area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(area) < 1e-9) return;
        points.forEach(function (m) {
          if (m[2]) return; var side = [0, 1, 2].map(function (i) { var a = q[i]; var c = q[(i + 1) % 3]; return ((c[0] - a[0]) * (m[1] - a[1]) - (c[1] - a[1]) * (m[0] - a[0])) * (area > 0 ? 1 : -1); });
          if (side[0] >= 0 && side[1] >= 0 && side[2] >= 0) m[2] = true;
        });
      });
      points.forEach(function (m) { if (m[2]) hit++; });
      // The size that gives room all round with the provision's middle where it is, since a change of size keeps it.
      var about = function (k) { return up(2 * Math.max(mid[k] - need[k], need[k + 2] - mid[k]) + 2 * GAP); }; var reachOut = need ? far(pts, mid) : 0;
      return { key: P.key, host: best.h.key, through: list, short: best.d[0] > f.slab[0] + EDGE || best.d[1] < f.slab[1] - EDGE, open: hit === 0 ? 'open' : hit === points.length ? 'closed' : 'part', round: round, near: beside ? beside.key : null, own: !!beside && wants.indexOf(beside.key) >= 0, fit: fit,
        margin: need ? r(round ? wide / 2 - reachOut : Math.min(need[0] - box[0], need[1] - box[1], box[2] - need[2], box[3] - need[3])) : null, needed: need ? { width: about(0), height: about(1), diameter: up(2 * reachOut + 2 * GAP) } : null,
        opening: { width: r(wide), height: r(box[3] - box[1]), diameter: r(wide), depth: r(f.slab[1] - f.slab[0]), centre: pointOf(f, mid[0], mid[1], (f.slab[0] + f.slab[1]) / 2), normal: f.n, across: f.u, flat: f.flat } };
    });
    return { found: found };
  }

  D.define('analysis/void-provision-core', [], () => ({ source: dataspatiumVoidProvisionCore.toString(), create: dataspatiumVoidProvisionCore }));
})();
