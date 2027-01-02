// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geometry of the building analyses (P-432), a function without outer references that analysis/building-analysis runs in a worker
 * of its own and the tests call as it is. Everything comes as triangles, Z up, in metres. The tasks:
 * - `rooms`: each room's floor, ceiling and wall area, volume and height, from its own body;
 * - `daylight`: the daylight factor in points over each room, under CIE's overcast sky. What reaches a point straight from the sky and
 *   off what stands outside is followed along rays; what the room's own surfaces send on is the mean of the split-flux formula
 *   (Hopkinson, Longmore and Petherbridge 1954; BRE Digest 309/310). Glass under the working plane gives that share only times the
 *   floor's reflectance, as BRE's guide to site layout takes it, and glass between two rooms gives none of it (P-1047);
 * - `sun`: how long the sun reaches each room's glass or a place outdoors; with `skin` (the outer walls, roofs and doors) instead what the
 *   cooling need asks for (analysis/cooling; `warm` gives the sun on the skin's outer faces too, P-1853): each pane with its area, the sun on it step by step and its share of the sky, and how much
 *   of each part of the skin the room has, the area of its closed surfaces, and with `holds` (ids of elements that hold back heat) how much of each of them;
 * - `escape`: the way from the farthest point of each room to the nearest exit, turning at right angles (BFS 2024:7 7 kap. 19 §), over
 *   a grid laid along the building's walls and through the stairs, whose level difference counts four times (22 §);
 * - `walk`: the shortest way between two places on the same kind of grid, past furniture, with its narrowest point (P-914); with `lifts`
 *   ([{id, at, parts}], the storeys each reaches) it may also take a lift, which the ways to an exit never do (P-3332);
 * - `roofs`: the roof surfaces seen from above, by direction and tilt.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** @param {any} input `task` and what it needs, see each part @returns {any} */
  function dataspatiumRoomCore(input) {
    var R = Math.PI / 180;
    var each = function (b, f) { for (var i = 0; i + 2 < b.ix.length; i += 3) { var a = b.ix[i] * 3; var c = b.ix[i + 1] * 3; var d = b.ix[i + 2] * 3; f(b.pos[a], b.pos[a + 1], b.pos[a + 2], b.pos[c], b.pos[c + 1], b.pos[c + 2], b.pos[d], b.pos[d + 1], b.pos[d + 2]); } };
    var boxOf = function (b) { var o = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (var i = 0; i < b.ix.length; i++) for (var k = 0; k < 3; k++) { var v = b.pos[b.ix[i] * 3 + k]; if (v < o[k]) o[k] = v; if (v > o[k + 3]) o[k + 3] = v; } return o; };
    var median = function (l) { var s = l.slice().sort(function (a, b) { return a - b; }); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };

    /** A room's measures. The faces of a closed body turn the same way: the sign of its volume says which. */
    var measure = function (b) {
      var vol = 0; var up = 0; var down = 0; var side = 0; var box = boxOf(b);
      each(b, function (ax, ay, az, bx, by, bz, cx, cy, cz) {
        ax -= box[0]; bx -= box[0]; cx -= box[0]; ay -= box[1]; by -= box[1]; cy -= box[1]; az -= box[2]; bz -= box[2]; cz -= box[2];
        var nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay); var ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); var nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz); if (!(len > 0)) return;
        // Steeper than 60 degrees is a wall; a sloping ceiling counts with its own area.
        if (Math.abs(nz) / len < 0.5) side += len / 2; else if (nz > 0) up += len / 2; else down += len / 2;
      });
      return { id: b.id, floor: vol >= 0 ? down : up, ceiling: vol >= 0 ? up : down, wall: side, volume: Math.abs(vol), lo: box[2], hi: box[5], box: box };
    };
    if (input.task === 'rooms') return { rooms: input.rooms.map(measure) };

    // ---- the triangles by a tree of boxes, for the rays ----
    var treeOf = function (bodies) {
      var n = 0; bodies.forEach(function (b) { n += Math.floor(b.ix.length / 3); });
      var T = new Float64Array(n * 9); var k = 0; var C = new Float64Array(n * 3);
      bodies.forEach(function (b) { each(b, function () { for (var j = 0; j < 9; j++) T[k * 9 + j] = arguments[j]; for (var c = 0; c < 3; c++) C[k * 3 + c] = (T[k * 9 + c] + T[k * 9 + 3 + c] + T[k * 9 + 6 + c]) / 3; k++; }); });
      var ord = new Uint32Array(n); for (var i = 0; i < n; i++) ord[i] = i;
      var B = []; var L = []; var Rr = []; var S = []; var E = [];
      var build = function (from, to) {
        var id = L.length; var b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; L.push(-1); Rr.push(-1); S.push(from); E.push(to); B.push(0, 0, 0, 0, 0, 0);
        for (var i = from; i < to; i++) for (var v = 0; v < 9; v++) { var x = T[ord[i] * 9 + v]; var c = v % 3; if (x < b[c]) b[c] = x; if (x > b[c + 3]) b[c + 3] = x; }
        for (var j = 0; j < 6; j++) B[id * 6 + j] = b[j];
        if (to - from > 6) {
          var ax = 0; for (var a = 1; a < 3; a++) if (b[a + 3] - b[a] > b[ax + 3] - b[ax]) ax = a;
          var part = Array.prototype.slice.call(ord, from, to).sort(function (p, q) { return C[p * 3 + ax] - C[q * 3 + ax]; });
          for (var m = 0; m < part.length; m++) ord[from + m] = part[m];
          var mid = (from + to) >> 1; L[id] = build(from, mid); Rr[id] = build(mid, to);
        }
        return id;
      };
      if (n) build(0, n);
      var stack = new Int32Array(128);
      /** The distance to the first triangle a ray meets, Infinity for none; ends at once when one nearer than `enough` is met. */
      return function (ox, oy, oz, dx, dy, dz, enough) {
        if (!n) return Infinity;
        var best = Infinity; var sp = 0; stack[sp++] = 0; var ix = 1 / dx; var iy = 1 / dy; var iz = 1 / dz;
        while (sp) {
          var q = stack[--sp]; var o = q * 6;
          var t1 = (B[o] - ox) * ix; var t2 = (B[o + 3] - ox) * ix; var lo = Math.min(t1, t2); var hi = Math.max(t1, t2);
          t1 = (B[o + 1] - oy) * iy; t2 = (B[o + 4] - oy) * iy; lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
          t1 = (B[o + 2] - oz) * iz; t2 = (B[o + 5] - oz) * iz; lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
          if (!(hi >= Math.max(lo, 0)) || lo > best) continue;
          if (L[q] >= 0) { stack[sp++] = L[q]; stack[sp++] = Rr[q]; continue; }
          for (var i = S[q]; i < E[q]; i++) {
            var p = ord[i] * 9; var e1x = T[p + 3] - T[p]; var e1y = T[p + 4] - T[p + 1]; var e1z = T[p + 5] - T[p + 2]; var e2x = T[p + 6] - T[p]; var e2y = T[p + 7] - T[p + 1]; var e2z = T[p + 8] - T[p + 2];
            var px = dy * e2z - dz * e2y; var py = dz * e2x - dx * e2z; var pz = dx * e2y - dy * e2x; var det = e1x * px + e1y * py + e1z * pz;
            if (Math.abs(det) < 1e-12) continue;
            var sx = ox - T[p]; var sy = oy - T[p + 1]; var sz = oz - T[p + 2]; var u = (sx * px + sy * py + sz * pz) / det; if (u < -1e-9 || u > 1 + 1e-9) continue;
            var qx = sy * e1z - sz * e1y; var qy = sz * e1x - sx * e1z; var qz = sx * e1y - sy * e1x; var v = (dx * qx + dy * qy + dz * qz) / det; if (v < -1e-9 || u + v > 1 + 1e-9) continue;
            var t = (e2x * qx + e2y * qy + e2z * qz) / det;
            if (t > 1e-6 && t < best) { best = t; if (best < enough) return best; }
          }
        }
        return best;
      };
    };
    /** The z of a room's floor and ceiling on a plumb line, null outside the room. */
    var plumb = function (b, x, y) {
      var lo = Infinity; var hi = -Infinity;
      each(b, function (ax, ay, az, bx, by, bz, cx, cy, cz) {
        var d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-12) return;
        var u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d; var v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
        if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) return;
        var z = u * az + v * bz + (1 - u - v) * cz; if (z < lo) lo = z; if (z > hi) hi = z;
      });
      return hi - lo > 0.1 ? [lo, hi] : null;
    };

    if (input.task === 'daylight' || input.task === 'sun') {
      var RAYS = input.rays || 24; var HEIGHT = 0.8; var EDGE = 0.5; var LIMIT = input.limit || 1;
      // What stands in front gives this share of the light of the sky it hides: a fifth in BRE's method, which a facade reflecting 30 per cent gives when traced; others in proportion (P-2681).
      var OUT = 0.2 * (input.facade === undefined ? 1 : input.facade / 0.3);
      var body = new Map(input.windows.map(function (w) { return [w.id, w]; }));
      // A window as a flat opening: its middle, the directions across, along and up, and half its extents.
      var panes = input.windows.map(function (w) {
        var box = boxOf(w); var c = [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2]; var i; var p;
        // It faces the way it is thinnest, among the ways its largest faces are turned.
        var ways = new Map();
        each(w, function (ax, ay, az, bx, by, bz, cx, cy, cz) {
          var n = [(by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)]; var len = Math.hypot(n[0], n[1], n[2]); if (!(len > 0)) return;
          var first = Math.abs(n[0]) > 1e-3 * len ? n[0] : Math.abs(n[1]) > 1e-3 * len ? n[1] : n[2]; if (first < 0) len = -len;
          n = n.map(function (v) { return v / len; }); var key = n.map(function (v) { return Math.round(v * 30); }).join(); var g = ways.get(key); if (!g) { g = { n: n, a: 0 }; ways.set(key, g); } g.a += Math.abs(len);
        });
        var nv = [0, 1, 0]; var least = Infinity;
        Array.from(ways.values()).sort(function (x, y) { return y.a - x.a; }).slice(0, 8).forEach(function (g) {
          var a = Infinity; var b = -Infinity; for (var i = 0; i < w.ix.length; i++) { var p = w.ix[i] * 3; var q = (w.pos[p] - c[0]) * g.n[0] + (w.pos[p + 1] - c[1]) * g.n[1] + (w.pos[p + 2] - c[2]) * g.n[2]; if (q < a) a = q; if (q > b) b = q; }
          if (b - a < least - 1e-6) { least = b - a; nv = g.n; }
        });
        var al = Math.hypot(nv[0], nv[1]) > 0.01 ? [-nv[1], nv[0], 0] : [1, 0, 0]; var len = Math.hypot(al[0], al[1]); al = [al[0] / len, al[1] / len, 0];
        var uv = [nv[1] * al[2] - nv[2] * al[1], nv[2] * al[0] - nv[0] * al[2], nv[0] * al[1] - nv[1] * al[0]];
        var lo = [Infinity, Infinity, Infinity]; var hi = [-Infinity, -Infinity, -Infinity];
        for (i = 0; i < w.ix.length; i++) { p = w.ix[i] * 3; [nv, al, uv].forEach(function (d, j) { var q = (w.pos[p] - c[0]) * d[0] + (w.pos[p + 1] - c[1]) * d[1] + (w.pos[p + 2] - c[2]) * d[2]; if (q < lo[j]) lo[j] = q; if (q > hi[j]) hi[j] = q; }); }
        var mid = [0, 1, 2].map(function (j) { return c[j] + nv[j] * (lo[0] + hi[0]) / 2 + al[j] * (lo[1] + hi[1]) / 2 + uv[j] * (lo[2] + hi[2]) / 2; });
        return { id: w.id, c: mid, n: nv, a: al, u: uv, ha: (hi[1] - lo[1]) / 2, hu: (hi[2] - lo[2]) / 2, thick: (hi[0] - lo[0]) / 2, tau: w.tau, whole: !!w.whole, inner: false };
      });
      // A curtain wall that is one body can be read as a pane only while it is flat; one that turns a corner is as solid as a wall.
      var bent = panes.filter(function (w) { return w.whole && w.thick > 0.3; }); panes = panes.filter(function (w) { return bent.indexOf(w) < 0; });
      var sky = treeOf(input.solids.concat(bent.map(function (w) { return body.get(w.id); })));
      var boxes = input.rooms.map(boxOf);
      /** Whether just past a side of a pane lies a room. */
      var beside = function (w, s, room, box) {
        for (var d = 0.05; d <= 0.65; d += 0.1) { var q = w.c.map(function (v, j) { return v + s * (w.thick + d) * w.n[j]; }); if (q[0] < box[0] || q[0] > box[3] || q[1] < box[1] || q[1] > box[4]) continue; var l = plumb(room, q[0], q[1]); if (l && q[2] > l[0] && q[2] < l[1] + 0.01) return true; }
        return false;
      };
      panes.forEach(function (w) { w.inner = [-1, 1].every(function (s) { return input.rooms.some(function (room, i) { return !(input.open && input.open[i]) && beside(w, s, room, boxes[i]); }); }); });
      if (input.task === 'sun') {
        var skin = input.skin ? input.skin.map(function (b) { return { b: b, box: boxOf(b), hit: treeOf([b]) }; }) : null;
        // Those that hold back heat, and all the others, so that what lies before them is met first.
        var holds = input.holds && input.holds.length ? input.solids.map(function (b) { return { b: b, box: boxOf(b), hit: treeOf([b]) }; }) : null;
        /** A pane: the cosine of the sun's angle on it times the share of it in the sun, per step, and how much of the sky it could see that nothing hides. */
        var litOf = function (f) {
          var n = f.n; var w = f.w; var o = [0, 1, 2].map(function (k) { return (f.pts[5][k] + f.pts[10][k]) / 2; });
          return { id: w.id, area: 4 * w.ha * w.hu, up: n[2], sky: freeOf(o, n, w.a, w.u, 12, 24), on: input.suns.map(function (sun) {
            var v = sun.v.map(function (c) { return c || 1e-9; }); var cos = n[0] * v[0] + n[1] * v[1] + n[2] * v[2]; if (cos < 0.01) return 0;
            return cos * f.pts.filter(function (q) { return sky(q[0], q[1], q[2], v[0], v[1], v[2], Infinity) === Infinity; }).length / f.pts.length;
          }) };
        };
        /** How much of the sky before a face that nothing hides, with A times B rays spread by the cosine; a and u lie in the face. */
        var freeOf = function (o, n, a, u, A, B) {
          var up = 0; var free = 0;
          for (var i = 0; i < A; i++) for (var b = 0; b < B; b++) {
            var r = Math.sqrt((i + 0.5) / A); var h = Math.sqrt(1 - r * r); var p = 2 * Math.PI * (b + 0.5 * (i % 2) + 0.25) / B; var x = r * Math.cos(p); var y = r * Math.sin(p);
            var d = [0, 1, 2].map(function (k) { return h * n[k] + x * a[k] + y * u[k] || 1e-9; }); if (d[2] <= 0) continue; up++; if (sky(o[0], o[1], o[2], d[0], d[1], d[2], Infinity) === Infinity) free++;
          }
          return up ? free / up : 0;
        };
        var trees = input.warm ? input.solids.map(function (b, i) { return holds ? holds[i] : { b: b, box: boxOf(b), hit: treeOf([b]) }; }) : [];
        /**
         * The outer face of a part (P-1853), straight out from a place on a room's face: the body met last, when others lie against the part, the place on it and the way it is turned.
         */
        var outerOf = function (s, p, n) {
          var on = function (t) { return [0, 1, 2].map(function (k) { return p[k] + t * n[k]; }); };
          // The last face of a body from t on, within a wall's thickness.
          var past = function (x, t) { var from = t; for (var i = 0; i < 40; i++) { var q = on(t); var d = x.hit(q[0], q[1], q[2], n[0], n[1], n[2], 0); if (t + d > from + 1.5) break; t += d + 1e-4; } return t; };
          var t = past(s, 0); var last = s; var had = [s.b.id];
          for (var g = 0; g < 6; g++) {
            var q = on(t - 0.005); var next = null; var best = 0.1;
            trees.forEach(function (x) { if (had.indexOf(x.b.id) >= 0 || [0, 1, 2].some(function (k) { return x.box[k] > q[k] + 0.2 || x.box[k + 3] < q[k] - 0.2; })) return; var d = x.hit(q[0], q[1], q[2], n[0], n[1], n[2], 0); if (d < best) { best = d; next = x; } });
            if (!next) break; had.push(next.b.id); var far = past(next, t - 0.005); if (far > t) { t = far; last = next; }
          }
          // How the face is turned, by three rays back at it.
          var a = Math.abs(n[2]) < 0.9 ? [n[1], -n[0], 0] : [1, 0, 0]; var l = Math.hypot(a[0], a[1], a[2]); a = a.map(function (v) { return v / l; }); var b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]]; var e = on(t); var way = n;
          var back = [[0, 0], [0.02, 0], [0, 0.02]].map(function (m) { var o = [0, 1, 2].map(function (k) { return e[k] + m[0] * a[k] + m[1] * b[k] + 0.1 * n[k]; }); var d = last.hit(o[0], o[1], o[2], -n[0] || 1e-9, -n[1] || 1e-9, -n[2] || 1e-9, 0); return d < 0.2 ? [0, 1, 2].map(function (k) { return o[k] - d * n[k]; }) : null; });
          if (back[0] && back[1] && back[2]) {
            var g1 = [0, 1, 2].map(function (k) { return back[1][k] - back[0][k]; }); var g2 = [0, 1, 2].map(function (k) { return back[2][k] - back[0][k]; }); var c = [g1[1] * g2[2] - g1[2] * g2[1], g1[2] * g2[0] - g1[0] * g2[2], g1[0] * g2[1] - g1[1] * g2[0]]; var m = Math.hypot(c[0], c[1], c[2]);
            c = c.map(function (v) { return v / m; }); var dot = c[0] * n[0] + c[1] * n[1] + c[2] * n[2]; if (Math.abs(dot) > 0.3) way = c.map(function (v) { return dot < 0 ? -v : v; });
          }
          return { id: last.b.id, way: way, at: [0, 1, 2].map(function (k) { return e[k] + 0.01 * way[k]; }) };
        };
        /** The sun and the sky on a part's outer face, as litOf gives them for a pane, by a few places spread over what a room has of it: one entry for each body and way that lies outermost, with its share. */
        var warmed = function (s, spots) {
          var groups = new Map(); var step = Math.max(1, spots.length / 12); var all = 0;
          for (var i = step / 2; i < spots.length; i += step) { var spot = spots[Math.floor(i)]; var f = outerOf(s, spot.p, spot.n); var key = f.id + ' ' + f.way.map(function (v) { return Math.round(v * 10); }).join(); var g = groups.get(key); if (!g) groups.set(key, g = { id: f.id, way: f.way, w: 0, at: [] }); g.w += spot.w; all += spot.w; g.at.push(f.at); }
          return Array.from(groups.values()).map(function (g) {
            var n = g.way; var a = Math.abs(n[2]) < 0.9 ? [n[1], -n[0], 0] : [1, 0, 0]; var d = a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; a = a.map(function (v, k) { return v - d * n[k]; }); var l = Math.hypot(a[0], a[1], a[2]); a = a.map(function (v) { return v / l; }); var u = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
            return { id: g.id, way: n, up: n[2], share: g.w / all, sky: g.at.reduce(function (sum, o) { return sum + freeOf(o, n, a, u, 6, 12); }, 0) / g.at.length, on: input.suns.map(function (sun) {
              var v = sun.v.map(function (c) { return c || 1e-9; }); var cos = n[0] * v[0] + n[1] * v[1] + n[2] * v[2]; if (cos < 0.01) return 0;
              return cos * g.at.filter(function (q) { return sky(q[0], q[1], q[2], v[0], v[1], v[2], Infinity) === Infinity; }).length / g.at.length;
            }) };
          });
        };
        /** How much of each part of the skin stands behind a room's own faces, seen straight out from them; a part that does not say whether it is outer counts where no room is behind it. */
        /** With `whole` every closed part and the floor too, told apart by the way the room's face is turned, `way` out of the room (analysis/heat-storage). */
        var skinOf = function (room, m, at, faces, among, whole) {
          var FAR = 0.6; var near = among.filter(function (s) { return [0, 1, 2].every(function (k) { return s.box[k] < m.box[k + 3] + FAR && s.box[k + 3] > m.box[k] - FAR; }); }); var got = new Map(); var spots = new Map(); if (!near.length) return [];
          var vol = 0; each(room, function (ax, ay, az, bx, by, bz, cx, cy, cz) { var q = m.box; ax -= q[0]; bx -= q[0]; cx -= q[0]; ay -= q[1]; by -= q[1]; cy -= q[1]; az -= q[2]; bz -= q[2]; cz -= q[2]; vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx); });
          var glazed = function (p, n) { return faces.some(function (f) { var w = f.w; var d = n[0] * w.n[0] + n[1] * w.n[1] + n[2] * w.n[2]; if (Math.abs(d) < 0.5) return false; var t = [0, 1, 2].reduce(function (s, k) { return s + (w.c[k] - p[k]) * w.n[k]; }, 0) / d; if (t < -0.05 || t > 1) return false; var q = [0, 1, 2].map(function (k) { return p[k] + t * n[k] - w.c[k]; }); return Math.abs(q[0] * w.a[0] + q[1] * w.a[1] + q[2] * w.a[2]) <= w.ha && Math.abs(q[0] * w.u[0] + q[1] * w.u[1] + q[2] * w.u[2]) <= w.hu; }); };
          each(room, function (ax, ay, az, bx, by, bz, cx, cy, cz) {
            var e = [bx - ax, by - ay, bz - az]; var g = [cx - ax, cy - ay, cz - az]; var n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; var len = Math.hypot(n[0], n[1], n[2]); if (!(len > 0)) return;
            n = n.map(function (v) { return (vol >= 0 ? v : -v) / len || 1e-9; }); if (n[2] < -0.5 && !whole) return;
            var N = Math.max(1, Math.min(60, Math.ceil(Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(g[0], g[1], g[2]), Math.hypot(g[0] - e[0], g[1] - e[1], g[2] - e[2])) / 0.25))); var part = len / 2 / (N * N);
            for (var i = 0; i < N; i++) for (var j = 0; j < 2 * (N - i) - 1; j++) {
              var k = j >> 1; var u = (i + (j % 2 ? 2 / 3 : 1 / 3)) / N; var v = (k + (j % 2 ? 2 / 3 : 1 / 3)) / N; var p = [0, 1, 2].map(function (c) { return [ax, ay, az][c] + u * e[c] + v * g[c] - 0.01 * n[c]; });
              var best = FAR; var hit = null; near.forEach(function (s) { if (!whole && s.b.top && n[2] < 0.5) return; var t = s.hit(p[0], p[1], p[2], n[0], n[1], n[2], 0); if (t < best) { best = t; hit = s; } });
              if (!hit || glazed(p, n)) continue;
              if (!whole && hit.b.probe) { var inner = false; for (var d = best + 0.1; d < best + 0.85 && !inner; d += 0.15) inner = input.rooms.some(function (o, r) { if (r === at || (input.open && input.open[r])) return false; var x = p[0] + d * n[0]; var y = p[1] + d * n[1]; var z = p[2] + d * n[2]; var b = boxes[r]; if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] - 0.05 || z > b[5] + 0.05) return false; var l = plumb(o, x, y); return !!l && z > l[0] - 0.05 && z < l[1] + 0.05; }); if (inner) continue; }
              var key = whole ? hit.b.id + ' ' + (n[2] < -0.5 ? 'floor' : n[2] > 0.5 ? 'ceiling' : 'wall') + ' ' + n.map(function (v) { return Math.round(v * 10) / 10 || 0; }).join() : hit.b.id; got.set(key, (got.get(key) || 0) + part); if (input.warm && !whole) { var own = spots.get(hit); if (!own) spots.set(hit, own = []); own.push({ p: p, n: n, w: part }); }
            }
          });
          var lit = new Map(); spots.forEach(function (list, s) { lit.set(s.b.id, warmed(s, list)); });
          return Array.from(got.entries()).map(function (x) { return whole ? { id: Number(x[0].split(' ')[0]), face: x[0].split(' ')[1], way: x[0].split(' ')[2].split(',').map(Number), area: x[1] } : Object.assign({ id: x[0], area: x[1] }, lit.has(x[0]) ? { sun: lit.get(x[0]) } : {}); });
        };
        // How long the sun reaches a room's glass, or the ground of a place outdoors: rays towards the sun from points just outside the
        // glass or just over the ground, for every step of the day (`suns`: the way to the sun `v` and the step's minutes `m`).
        return { opaque: bent.map(function (w) { return w.id; }), rooms: input.rooms.map(function (room, at) {
          var m = measure(room); var box = m.box; var faces = []; var outdoors = !!(input.open && input.open[at]);
          if (outdoors) {
            var pts = []; var step = Math.max(0.4, Math.sqrt(m.floor / 100)); var nx = Math.max(1, Math.round((box[3] - box[0]) / step)); var ny = Math.max(1, Math.round((box[4] - box[1]) / step));
            for (var i = 0; i < nx; i++) for (var j = 0; j < ny; j++) { var x = box[0] + (i + 0.5) * (box[3] - box[0]) / nx; var y = box[1] + (j + 0.5) * (box[4] - box[1]) / ny; if (plumb(room, x, y)) pts.push([x, y, m.lo + 0.1]); }
            if (pts.length) faces.push({ n: null, pts: pts });
          } else panes.forEach(function (w) {
            if (w.inner) return; var s = beside(w, -1, room, box) ? 1 : beside(w, 1, room, box) ? -1 : 0; if (!s) return; var on = [];
            [-0.75, -0.25, 0.25, 0.75].forEach(function (a) { [-0.75, -0.25, 0.25, 0.75].forEach(function (u) { on.push([0, 1, 2].map(function (k) { return w.c[k] + s * (w.thick + 0.01) * w.n[k] + a * w.ha * w.a[k] + u * w.hu * w.u[k]; })); }); });
            faces.push({ n: w.n.map(function (v) { return s * v; }), pts: on, w: w });
          });
          if (skin) return { id: room.id, floor: m.floor, volume: m.volume, panes: faces.map(litOf), skin: skinOf(room, m, at, faces, skin), closed: Math.max(0, m.floor + m.ceiling + m.wall - faces.reduce(function (a, f) { return a + 4 * f.w.ha * f.w.hu; }, 0)),
            holds: holds ? skinOf(room, m, at, faces, holds, true).filter(function (s) { return input.holds.indexOf(s.id) >= 0; }) : [] };
          var out = { id: room.id, floor: m.floor, windows: outdoors ? null : faces.length, half: 0, any: 0, first: -1, last: -1 };
          input.suns.forEach(function (sun, k) {
            var v = sun.v.map(function (c) { return c || 1e-9; }); var best = 0;
            faces.forEach(function (f) {
              if (f.n && f.n[0] * v[0] + f.n[1] * v[1] + f.n[2] * v[2] < 0.01) return;
              var n = f.pts.filter(function (p) { return sky(p[0], p[1], p[2], v[0], v[1], v[2], Infinity) === Infinity; }).length; best = Math.max(best, n / f.pts.length);
            });
            if (best > 0) { out.any += sun.m; if (out.first < 0) out.first = k; out.last = k; }
            if (best >= 0.5) out.half += sun.m;
          });
          return out;
        }) };
      }
      // CIE's overcast sky over directions spread by the cosine: a level surface outdoors gets 7/9 of pi times the zenith's luminance.
      var dirs = [];
      for (var a = 0; a < RAYS; a++) for (var b = 0; b < RAYS * 2; b++) { var s2 = (a + 0.5) / RAYS; var ph = 2 * Math.PI * (b + 0.5 * (a % 2) + 0.25) / (RAYS * 2); var r = Math.sqrt(s2); var up = Math.sqrt(1 - s2); dirs.push([r * Math.cos(ph) || 1e-9, r * Math.sin(ph) || 1e-9, up, (1 + 2 * up) / 3 * 9 / 7]); }
      var TABLE = [39, 35, 31, 25, 20, 14, 10, 7, 5];
      return { opaque: bent.map(function (w) { return w.id; }), rooms: input.rooms.map(function (room) {
        var m = measure(room); var box = m.box; var none = { id: room.id, points: 0, assessed: 0, mean: null, median: null, share: null, windows: 0, glass: 0, floor: m.floor };
        // The windows of the room: just inside of one lies the room.
        var own = panes.filter(function (w) {
          for (var s = -1; s <= 1; s += 2) if (beside(w, s, room, box)) { w.out = -s; return true; }
          return false;
        });
        var near = panes.filter(function (w) { return Math.hypot(Math.max(box[0] - w.c[0], 0, w.c[0] - box[3]), Math.max(box[1] - w.c[1], 0, w.c[1] - box[4])) < 12; });
        var step = Math.max(0.25, Math.min(0.5, Math.sqrt(m.floor / 40)), Math.sqrt(m.floor / 250)); var pts = [];
        var nx = Math.max(1, Math.round((box[3] - box[0]) / step)); var ny = Math.max(1, Math.round((box[4] - box[1]) / step));
        var inside = function (x, y) { var l = plumb(room, x, y); return !!l && l[0] - m.lo < 0.5 && l[1] - l[0] > HEIGHT; };
        for (var i = 0; i < nx; i++) for (var j = 0; j < ny; j++) {
          var x = box[0] + (i + 0.5) * (box[3] - box[0]) / nx; var y = box[1] + (j + 0.5) * (box[4] - box[1]) / ny; if (!inside(x, y)) continue;
          var ok = true; for (var k = 0; k < 8 && ok; k++) ok = inside(x + EDGE * Math.cos(k * Math.PI / 4), y + EDGE * Math.sin(k * Math.PI / 4));
          if (ok) pts.push([x, y, m.lo + HEIGHT]);
        }
        if (!pts.length) return none;
        // The room's own surfaces: the mean of the split-flux formula, the obstruction read from each window's middle.
        var glass = 0; var irc = 0; var ref = input.reflectance; var A = m.floor + m.ceiling + m.wall;
        var mean = (m.floor * ref.floor + m.ceiling * ref.ceiling + m.wall * ref.wall) / A; var low = (m.floor * ref.floor + m.wall / 2 * ref.wall) / (m.floor + m.wall / 2); var high = (m.ceiling * ref.ceiling + m.wall / 2 * ref.wall) / (m.ceiling + m.wall / 2);
        own.forEach(function (w) {
          var W = 4 * w.ha * w.hu * w.tau; glass += 4 * w.ha * w.hu; if (w.inner) return; var h = Math.hypot(w.n[0], w.n[1]); var open = 0;
          var half = w.hu * Math.abs(w.u[2]); if (half > 0.01) { var under = Math.min(1, Math.max(0, (m.lo + HEIGHT - w.c[2] + half) / (2 * half))); W *= 1 - under + under * ref.floor; }
          if (h > 0.3) { var ox = w.out * w.n[0] / h; var oy = w.out * w.n[1] / h; var q = w.c.map(function (v, j) { return v + w.out * (w.thick + 0.4) * w.n[j]; }); for (open = 80; open > 0; open -= 5) { if (sky(q[0], q[1], q[2], ox * Math.cos((open - 2.5) * R) || 1e-9, oy * Math.cos((open - 2.5) * R) || 1e-9, Math.sin((open - 2.5) * R), Infinity) < Infinity) break; } }
          var C = TABLE[Math.floor(open / 10)] + (open % 10) / 10 * ((TABLE[Math.floor(open / 10) + 1] || 5) - TABLE[Math.floor(open / 10)]);
          // The table's figures hold a fifth of the light of the sky that is hidden.
          C = TABLE[0] - (TABLE[0] - C) * (1 - OUT) / 0.8;
          w.shade = open; irc += W / (A * (1 - mean)) * (C * low + 5 * high);
        });
        var df = pts.map(function (p) {
          var sum = 0;
          for (var d = 0; d < dirs.length; d++) {
            var v = dirs[d]; var tau = 1; var last = 0; var lit = true; var through = 0;
            for (var w = 0; w < near.length; w++) {
              var pn = near[w]; var den = v[0] * pn.n[0] + v[1] * pn.n[1] + v[2] * pn.n[2]; if (Math.abs(den) < 1e-6) continue;
              var t = ((pn.c[0] - p[0]) * pn.n[0] + (pn.c[1] - p[1]) * pn.n[1] + (pn.c[2] - p[2]) * pn.n[2]) / den; if (t <= 0) continue;
              var hx = p[0] + t * v[0] - pn.c[0]; var hy = p[1] + t * v[1] - pn.c[1]; var hz = p[2] + t * v[2] - pn.c[2];
              if (Math.abs(hx * pn.a[0] + hy * pn.a[1] + hz * pn.a[2]) > pn.ha || Math.abs(hx * pn.u[0] + hy * pn.u[1] + hz * pn.u[2]) > pn.hu) continue;
              tau *= pn.tau; through++; if (t > last) { last = t; lit = !pn.inner; }
            }
            // Something met before the last window hides the sky; met after it, it is lit itself and sends its share on.
            var hit = sky(p[0], p[1], p[2], v[0], v[1], v[2], through ? last - 0.02 : Infinity);
            if (hit === Infinity) sum += v[3] * tau; else if (through && lit && hit >= last - 0.02) sum += v[3] * tau * OUT;
          }
          return 100 * sum / dirs.length + irc;
        });
        // Each window of its own towards the sky: its area, the way it faces, how far it leans from level and what rises before it, in degrees; and how far the floor reaches from the nearest.
        var seen = own.filter(function (w) { return !w.inner; });
        var faces = seen.map(function (w) { var h = Math.hypot(w.n[0], w.n[1]); return { id: w.id, area: 4 * w.ha * w.hu, tilt: Math.atan2(h, Math.abs(w.n[2])) / R, bearing: Math.atan2(w.out * w.n[0], w.out * w.n[1]) / R, shade: w.shade || 0 }; });
        var depth = !seen.length ? null : EDGE + pts.reduce(function (far, p) { return Math.max(far, seen.reduce(function (near2, w) { var h = Math.hypot(w.n[0], w.n[1]); return Math.min(near2, h > 0.5 ? Math.abs((p[0] - w.c[0]) * w.n[0] + (p[1] - w.c[1]) * w.n[1]) / h : Math.hypot(p[0] - w.c[0], p[1] - w.c[1])); }, Infinity)); }, 0);
        return { id: room.id, faces: faces, depth: depth, points: pts.length, assessed: pts.length * (box[3] - box[0]) * (box[4] - box[1]) / nx / ny, mean: df.reduce(function (s, v) { return s + v; }, 0) / df.length, median: median(df), share: df.filter(function (v) { return v >= LIMIT; }).length / df.length, windows: own.length, glass: glass, floor: m.floor };
      }) };
    }

    // ---- the ways: one grid for every storey, laid along the walls, a cell's number being storey * N + row * W + column ----
    if (input.items) {
      // Fed in pieces (platform/worker-parts): each body says on which storeys it is what.
      input.storeys.forEach(function (st) { ['rooms', 'doors', 'exits', 'walls', 'blocks'].forEach(function (k) { st[k] = []; }); });
      (input.stairs || []).forEach(function (s) { s.parts = []; });
      (input.lifts || []).forEach(function (l) { l.parts = []; });
      input.items.forEach(function (b) { b.as.forEach(function (w) { if (w[1] === 'stair') input.stairs[w[0]].parts.push(b); else if (w[1] === 'lift') input.lifts[w[0]].parts.push(b); else input.storeys[w[0]][w[1]].push(b); }); });
    }
    var storeys = input.storeys || []; var STEEP = input.steep || 4;
    /** The grid. @param {number} want its cell @param {any[]} [lifts] given by the walk alone: without them no way can take one. */
    var layoutOf = function (want, lifts) {
      var rooms = []; storeys.forEach(function (st, s) { st.rooms.forEach(function (r) { rooms.push({ r: r, s: s }); }); });
      // The direction the rooms' level edges have most of, a quarter turn being the same.
      var turn = new Float64Array(90);
      rooms.forEach(function (x) { each(x.r, function (ax, ay, az, bx, by, bz, cx, cy, cz) { [[ax, ay, az, bx, by, bz], [bx, by, bz, cx, cy, cz], [cx, cy, cz, ax, ay, az]].forEach(function (e) { var l = Math.hypot(e[3] - e[0], e[4] - e[1]); if (l < 0.05 || Math.abs(e[5] - e[2]) > 0.01) return; var g = Math.atan2(e[4] - e[1], e[3] - e[0]) / R; turn[((Math.round(g) % 90) + 90) % 90] += l; }); }); });
      var best = 0; for (var i = 1; i < 90; i++) if (turn[i] > turn[best]) best = i;
      var co = Math.cos(best * R); var si = Math.sin(best * R); var first = boxOf(rooms[0].r); var o = [first[0], first[1]];
      var turned = function (x, y) { x -= o[0]; y -= o[1]; return [x * co + y * si, -x * si + y * co]; };
      var flat = function (b) { var p = new Float64Array(b.pos.length / 3 * 2); for (var i = 0; i * 3 < b.pos.length; i++) { var q = turned(b.pos[i * 3], b.pos[i * 3 + 1]); p[i * 2] = q[0]; p[i * 2 + 1] = q[1]; } return p; };
      var lo = [Infinity, Infinity]; var hi = [-Infinity, -Infinity];
      rooms.forEach(function (x) { x.p = flat(x.r); for (var i = 0; i < x.r.ix.length; i++) for (var k = 0; k < 2; k++) { var v = x.p[x.r.ix[i] * 2 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } });
      lo = [lo[0] - 1.5, lo[1] - 1.5]; hi = [hi[0] + 1.5, hi[1] + 1.5];
      var cell = Math.max(want, Math.sqrt((hi[0] - lo[0]) * (hi[1] - lo[1]) * storeys.length / 6e6)); var W = Math.ceil((hi[0] - lo[0]) / cell); var H = Math.ceil((hi[1] - lo[1]) / cell); var N = W * H;
      var room = new Int32Array(N * storeys.length).fill(-1); var open = new Uint8Array(room.length);
      var at = function (x, y) { var c = Math.floor((x - lo[0]) / cell); var r = Math.floor((y - lo[1]) / cell); return c < 0 || r < 0 || c >= W || r >= H ? -1 : r * W + c; };
      /** The cells whose middle lies under or over a body's triangles, with the height there. */
      var cover = function (b, p, f) {
        for (var i = 0; i + 2 < b.ix.length; i += 3) {
          var a = b.ix[i] * 2; var c = b.ix[i + 1] * 2; var e = b.ix[i + 2] * 2; var d = (p[c + 1] - p[e + 1]) * (p[a] - p[e]) + (p[e] - p[c]) * (p[a + 1] - p[e + 1]); if (Math.abs(d) < 1e-9) continue;
          var za = b.pos[a / 2 * 3 + 2]; var zc = b.pos[c / 2 * 3 + 2]; var ze = b.pos[e / 2 * 3 + 2];
          var x0 = Math.max(0, Math.floor((Math.min(p[a], p[c], p[e]) - lo[0]) / cell)); var x1 = Math.min(W - 1, Math.floor((Math.max(p[a], p[c], p[e]) - lo[0]) / cell)); var y0 = Math.max(0, Math.floor((Math.min(p[a + 1], p[c + 1], p[e + 1]) - lo[1]) / cell)); var y1 = Math.min(H - 1, Math.floor((Math.max(p[a + 1], p[c + 1], p[e + 1]) - lo[1]) / cell));
          for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { var px = lo[0] + (x + 0.5) * cell; var py = lo[1] + (y + 0.5) * cell; var u = ((p[c + 1] - p[e + 1]) * (px - p[e]) + (p[e] - p[c]) * (py - p[e + 1])) / d; var v = ((p[e + 1] - p[a + 1]) * (px - p[e]) + (p[a] - p[e]) * (py - p[e + 1])) / d; if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) f(y * W + x, u * za + v * zc + (1 - u - v) * ze); }
        }
      };
      rooms.forEach(function (x, n) { cover(x.r, x.p, function (k) { room[x.s * N + k] = n; }); });
      for (i = 0; i < room.length; i++) if (room[i] >= 0) open[i] = 1;
      // A lift is floor on every storey it reaches, also where its shaft is no room; the walls shut it in below, and its doors open to it.
      var shaft = lifts && lifts.length ? new Uint8Array(room.length) : null;
      if (shaft) lifts.forEach(function (l) { l.under = new Set(); l.parts.forEach(function (b) { cover(b, flat(b), function (k) { l.under.add(k); }); }); l.at.forEach(function (s) { l.under.forEach(function (k) { open[s * N + k] = 1; shaft[s * N + k] = 1; }); }); });
      /** What a body stands on: the cells under it and, for one thinner than a cell, those its edges go through, half a cell in from its outline. */
      var shut = function (s, b) {
        var p = flat(b); var x0 = Infinity; var y0 = Infinity; var x1 = -Infinity; var y1 = -Infinity;
        for (var i = 0; i < b.ix.length; i++) { var x = p[b.ix[i] * 2]; var y = p[b.ix[i] * 2 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        var mx = (x0 + x1) / 2; var my = (y0 + y1) / 2; var pull = function (v, m) { return v + Math.max(-cell / 2, Math.min(cell / 2, m - v)); };
        cover(b, p, function (k) { open[s * N + k] = 0; });
        for (i = 0; i < b.ix.length; i++) {
          var j = i % 3 === 2 ? i - 2 : i + 1; var ax = p[b.ix[i] * 2]; var ay = p[b.ix[i] * 2 + 1]; var bx = p[b.ix[j] * 2]; var by = p[b.ix[j] * 2 + 1]; var steps = Math.ceil(Math.hypot(bx - ax, by - ay) / cell * 2);
          for (var t = 0; t <= steps; t++) { var k = at(pull(ax + (bx - ax) * t / (steps || 1), mx), pull(ay + (by - ay) * t / (steps || 1), my)); if (k >= 0) open[s * N + k] = 0; }
        }
      };
      /** A door or an opening makes a way between what lies on either side of it, through the wall; gives its cells. `frame`: what each side of it takes. */
      var pass = function (s, b, frame) {
        var p = flat(b); var use = []; for (var i = 0; i < b.ix.length; i++) use.push([p[b.ix[i] * 2], p[b.ix[i] * 2 + 1]]);
        var dir = 0; var least = Infinity; var ext = null;
        for (var g = 0; g < 180; g += 1) { var c = Math.cos(g * R); var sn = Math.sin(g * R); var a0 = Infinity; var a1 = -Infinity; var c0 = Infinity; var c1 = -Infinity; for (i = 0; i < use.length; i++) { var u = use[i][0] * c + use[i][1] * sn; var v = -use[i][0] * sn + use[i][1] * c; if (u < a0) a0 = u; if (u > a1) a1 = u; if (v < c0) c0 = v; if (v > c1) c1 = v; } if (c1 - c0 < least - 1e-6) { least = c1 - c0; dir = g; ext = [a0, a1, (c0 + c1) / 2, (c1 - c0) / 2]; } }
        var co2 = Math.cos(dir * R); var si2 = Math.sin(dir * R); var cells = []; var in2 = Math.min(frame, (ext[1] - ext[0]) / 4);
        for (var t = ext[0] + in2; t <= ext[1] - in2 + 1e-9; t += cell / 2) for (var sgn = -1; sgn <= 1; sgn += 2) {
          var way = []; var met = false;
          for (var d = 0; d <= ext[3] + 0.8; d += cell / 2) { var q = ext[2] + sgn * d; var k = at(t * co2 - q * si2, t * si2 + q * co2); if (k < 0) break; way.push(s * N + k); if ((room[s * N + k] >= 0 || (shaft && shaft[s * N + k])) && d >= ext[3]) { met = true; break; } }
          if (met) for (i = 0; i < way.length; i++) cells.push(way[i]);
        }
        cells.wide = ext[1] - ext[0]; return cells;
      };
      // The stairs: between two floors the cells of the lowest steps on the one and of the highest on the other. The flight between them
      // stands in the way on the lower storey, and is a hole in the upper one's floor.
      var links = []; var taken = new Map();
      (input.stairs || []).forEach(function (stair) {
        for (var j = 0; j + 1 < stair.at.length || (j === 0 && stair.at.length === 1); j++) {
          var a = stair.at[j]; var b = stair.at.length > 1 ? stair.at[j + 1] : -1; var za = storeys[a].floor; var zb = b < 0 ? Infinity : storeys[b].floor; var top = new Map(); var low = new Map();
          stair.parts.forEach(function (x) { cover(x, flat(x), function (k, z) { if (z < za - 0.6 || z > zb + 0.1) return; if (!top.has(k) || top.get(k) < z) top.set(k, z); if (!low.has(k) || low.get(k) > z) low.set(k, z); }); });
          if (!top.size) continue;
          var end = function (floor) { var near = Infinity; top.forEach(function (z) { near = Math.min(near, Math.abs(z - floor)); }); var out = []; top.forEach(function (z, k) { if (Math.abs(z - floor) <= Math.max(0.35, near + 0.1)) out.push(k); });
            // Out of the stair is away from its next steps.
            var mean = function (list) { var x = 0; var y = 0; list.forEach(function (k) { x += k % W; y += Math.floor(k / W); }); return [x / list.length, y / list.length]; }; var next = []; top.forEach(function (z, k) { var d = Math.abs(z - floor); if (d > Math.max(0.35, near + 0.1) && d < near + 1) next.push(k); });
            var e = mean(out); var m = next.length ? mean(next) : e; var l = Math.hypot(e[0] - m[0], e[1] - m[1]); out.out = l > 0.5 ? [(e[0] - m[0]) / l, (e[1] - m[1]) / l] : null; return out; };
          var link = { rise: b < 0 ? 0 : zb - za, ends: [end(za), b < 0 ? [] : end(zb)], s: [a, b] };
          links.push(link);
          if (b >= 0) top.forEach(function (z, k) { if (z > za + 0.35 && low.get(k) < za + 2) taken.set(a * N + k, 1); if (z < zb - 0.25 && z > zb - 2.2) taken.set(b * N + k, 1); });
        }
      });
      // A room that is hardly more than its stair stays open: its stair is the way through it.
      var size = new Int32Array(rooms.length); var lost = new Int32Array(rooms.length); for (i = 0; i < room.length; i++) if (room[i] >= 0) size[room[i]]++;
      taken.forEach(function (_v, k) { if (room[k] >= 0) lost[room[k]]++; });
      taken.forEach(function (_v, k) { if (room[k] < 0 || lost[room[k]] < size[room[k]] * 0.7) open[k] = 0; });
      storeys.forEach(function (st, s) { (st.walls || []).forEach(function (b) { shut(s, b); }); });
      links.forEach(function (l) { l.ends.forEach(function (e, n) { e.forEach(function (k) { open[l.s[n] * N + k] = 1; }); }); });
      // One cell wide rows along a wall that is not square to the grid still touch side by side, since the steps are half a cell.
      storeys.forEach(function (st, s) { st.doors.forEach(function (d) { pass(s, d, input.frame || 0.1).forEach(function (k) { open[k] = 1; }); }); });
      storeys.forEach(function (st, s) { (st.blocks || []).forEach(function (b) { shut(s, b); }); });
      // The floor within a step of the stair's ends leads to it.
      var reach = Math.ceil(0.3 / cell);
      links.forEach(function (l) { l.ends = l.ends.map(function (e, n) {
        var ahead = new Set(); var beside = new Set();
        e.forEach(function (k) { var x = k % W; var y = Math.floor(k / W); for (var dy = -reach; dy <= reach; dy++) for (var dx = -reach; dx <= reach; dx++) {
          if (x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H) continue; var q = l.s[n] * N + (y + dy) * W + x + dx; if (!open[q]) continue;
          beside.add(q); if (e.out && dx * e.out[0] + dy * e.out[1] >= Math.hypot(dx, dy) * 0.7) ahead.add(q);
        } });
        // Straight ahead where there is floor in a room, else to the side.
        var floor = Array.from(ahead).some(function (q) { return room[q] >= 0 && !taken.has(q) && e.indexOf(q - l.s[n] * N) < 0; });
        return Array.from(floor ? ahead : beside);
      }); });
      // From one storey to another in a lift: between the middles of its floor there, each pair of storeys by itself.
      if (shaft) lifts.forEach(function (l) {
        var mx = 0; var my = 0; l.under.forEach(function (k) { mx += k % W; my += Math.floor(k / W); }); mx /= l.under.size; my /= l.under.size;
        var ends = l.at.map(function (s) { var free = Array.from(l.under).filter(function (k) { return open[s * N + k]; }); var mid = free.filter(function (k) { return Math.hypot(k % W - mx, Math.floor(k / W) - my) * cell <= 0.3; }); return (mid.length ? mid : free).map(function (k) { return s * N + k; }); });
        for (var a = 0; a < l.at.length; a++) for (var b = a + 1; b < l.at.length; b++) if (ends[a].length && ends[b].length) links.push({ rise: 0, ends: [ends[a], ends[b]], s: [l.at[a], l.at[b]], lift: l.id });
      });
      var spot = function (x, y) { return [o[0] + x * co - y * si, o[1] + x * si + y * co]; };
      return { rooms: rooms, room: room, open: open, links: links, W: W, H: H, N: N, cell: cell, pass: pass,
        at: function (s, p) { var q = turned(p[0], p[1]); var k = at(q[0], q[1]); return k < 0 ? -1 : s * N + k; },
        /** The middle of a cell in the model's own plane, or a place given in columns and rows. */
        place: function (k) { var c = k % N; return spot(lo[0] + (c % W + 0.5) * cell, lo[1] + (Math.floor(c / W) + 0.5) * cell); }, spot: function (x, y) { return spot(lo[0] + x * cell, lo[1] + y * cell); } };
    };
    /** The ends of the stairs by cell: [the link, which end]. */
    var endsOf = function (links) { var by = new Map(); links.forEach(function (l) { l.ends.forEach(function (e, n) { if (l.ends[1 - n].length) e.forEach(function (k) { if (!by.has(k)) by.set(k, []); by.get(k).push([l, n]); }); }); }); return by; };

    if (input.task === 'escape') {
      if (!storeys.some(function (st) { return st.rooms.length; })) return { storeys: [] };
      var g = layoutOf(input.cell || 0.1); var ends = endsOf(g.links); var open = g.open; var W = g.W; var N = g.N;
      var exitAt = new Map(); var count = storeys.map(function () { return 0; });
      storeys.forEach(function (st, s) { st.exits.forEach(function (d) { var cells = g.pass(s, d, 0.1); if (cells.length) count[s]++; cells.forEach(function (k) { open[k] = 1; if (!exitAt.has(k)) exitAt.set(k, d.id); }); }); });
      // How wide the ways are (`widths`, P-2902): the doors by their cells, each with its own width.
      var doorAt = new Map(); var wide = new Map(); if (input.widths) storeys.forEach(function (st, s) { st.doors.forEach(function (d) { var cells = g.pass(s, d, 0.1); wide.set(d.id, cells.wide); cells.forEach(function (k) { if (!doorAt.has(k)) doorAt.set(k, d.id); }); }); });
      var dist = new Int32Array(open.length).fill(-1);
      var around = function (c) { var x = (c % N) % W; var k = c % N; return [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, k >= W ? c - W : -1, k + W < N ? c + W : -1]; };
      /** The steps from the cells given to every cell not reached before, a stair costing four times its rise. */
      var spread = function (seeds) {
        var rings = [[]]; seeds.forEach(function (k) { if (open[k] && dist[k] < 0) rings[0].push(k); }); var gone = new Set();
        for (var d = 0; d < rings.length; d++) { var ring = rings[d]; if (!ring) continue; rings[d] = null; for (var i = 0; i < ring.length; i++) {
          var c = ring[i]; if (dist[c] >= 0) continue; dist[c] = d; var next = around(c);
          for (var j = 0; j < 4; j++) { var n = next[j]; if (n >= 0 && open[n] && dist[n] < 0) (rings[d + 1] || (rings[d + 1] = [])).push(n); }
          (ends.get(c) || []).forEach(function (e) { if (gone.has(e[0])) return; gone.add(e[0]); var to = d + Math.max(1, Math.round(STEEP * e[0].rise / g.cell)); e[0].ends[1 - e[1]].forEach(function (k) { if (dist[k] >= 0) return; (rings[to] || (rings[to] = [])).push(k); e[0].from = [c, 1 - e[1], to]; }); });
        } }
      };
      spread(Array.from(exitAt.keys()));
      // A storey no exit is reached from has its stairs and ramps to go to.
      var seen = storeys.map(function () { return false; }); for (var i = 0; i < dist.length; i++) if (dist[i] >= 0) seen[Math.floor(i / N)] = true;
      var only = []; g.links.forEach(function (l) { l.ends.forEach(function (e) { e.forEach(function (k) { if (!seen[Math.floor(k / N)]) only.push(k); }); }); });
      var byStair = new Set(only); if (only.length) spread(only);
      var far = g.rooms.map(function () { return { cell: -1, lost: 0, cells: 0, all: 0 }; });
      for (i = 0; i < g.room.length; i++) if (g.room[i] >= 0) { var f = far[g.room[i]]; f.all++; if (!open[i]) continue; f.cells++; if (dist[i] < 0) f.lost++; else if (f.cell < 0 || dist[i] > dist[f.cell]) f.cell = i; }
      var SEEN = Math.round(3 / g.cell);
      /** How far it is free to both sides of a cell along a line, three metres at most: within the cell's own room, or over all floor that is open. */
      var across = function (c, ex, ey, own) {
        var x0 = (c % N) % W + 0.5; var y0 = Math.floor((c % N) / W) + 0.5; var s0 = c - c % N; var n = 0;
        for (var side = -1; side <= 1; side += 2) for (var t = 0; n < SEEN; t += 0.5) { var x = Math.floor(x0 + side * t * ex); var y = Math.floor(y0 + side * t * ey); if (x < 0 || y < 0 || x >= W || y * W + x >= N) break; var k = s0 + y * W + x; if (!open[k] || (own && g.room[k] !== g.room[c])) break; n += 0.5; }
        return Math.min(SEEN, n) * g.cell;
      };
      /** Whether more than a tenth of a room's walls stand askew to the grid. */
      var leans = new Map(); var askew = function (n) {
        if (leans.has(n)) return leans.get(n); var all = 0; var off = 0; var b = g.rooms[n].r; var p = g.rooms[n].p;
        for (var i = 0; i + 2 < b.ix.length; i += 3) { var top = -Infinity; var low = Infinity; for (var j = 0; j < 3; j++) { var z = b.pos[b.ix[i + j] * 3 + 2]; if (z > top) top = z; if (z < low) low = z; } if (top - low < 0.5) continue; for (j = 0; j < 3; j++) { var a = b.ix[i + j]; var c = b.ix[i + (j + 1) % 3]; if (Math.abs(b.pos[a * 3 + 2] - b.pos[c * 3 + 2]) > 0.01) continue; var dx = Math.abs(p[c * 2] - p[a * 2]); var dy = Math.abs(p[c * 2 + 1] - p[a * 2 + 1]); var l = Math.hypot(dx, dy); all += l; if (Math.min(dx, dy) > 0.05 * l) off += l; } }
        leans.set(n, off > 0.1 * all); return off > 0.1 * all;
      };
      /** Notes what a way goes through: a door where the room ends, and the narrowest place of each room after the first. */
      var note = function (seen, c, to, start, dir) {
        if (g.room[c] !== g.room[to]) { var d = doorAt.has(to) ? doorAt.get(to) : doorAt.get(c); if (d !== undefined && seen.doors.indexOf(d) < 0) seen.doors.push(d); return; }
        var r = g.room[to]; if (r < 0 || r === start) return; var h = seen.halls.get(r); if (!h) seen.halls.set(r, h = { low: Infinity, high: Infinity });
        // Across the way as it goes, which lies along the grid: with walls askew to it a line can only be too long, so nothing is said of how narrow it is.
        var ex = dir < 2 ? 0 : 1; var high = across(to, ex, 1 - ex, false); var low = askew(r) ? 0 : across(to, ex, 1 - ex, true);
        h.low = Math.min(h.low, low); h.high = Math.min(h.high, high);
      };
      /** The way from a cell, straight on as long as it leads nearer: the corners by storey, and how much it goes up or down. */
      var follow = function (c) {
        var legs = [{ s: Math.floor(c / N), pts: [g.place(c)] }]; var level = 0; var steps = 0; var dir = -1; var guard = dist.length; var start = g.room[c]; var seen = input.widths ? { doors: [], halls: new Map() } : null;
        while (dist[c] > 0 && guard--) {
          var next = around(c); var to = dir >= 0 && next[dir] >= 0 && dist[next[dir]] === dist[c] - 1 ? dir : -1; for (var j = 0; j < 4 && to < 0; j++) if (next[j] >= 0 && dist[next[j]] === dist[c] - 1) to = j;
          if (to >= 0) { if (to !== dir && dir >= 0) legs[legs.length - 1].pts.push(g.place(c)); dir = to; if (seen) note(seen, c, next[to], start, dir); c = next[to]; steps++; continue; }
          var up = (ends.get(c) || []).find(function (e) { return e[0].from && e[0].from[1] === e[1] && e[0].from[2] === dist[c]; }); if (!up) break;
          legs[legs.length - 1].pts.push(g.place(c)); level += up[0].rise; c = up[0].from[0]; dir = -1; legs.push({ s: Math.floor(c / N), pts: [g.place(c)] });
        }
        legs[legs.length - 1].pts.push(g.place(c));
        if (seen && exitAt.has(c) && seen.doors.indexOf(exitAt.get(c)) < 0) seen.doors.push(exitAt.get(c));
        return { legs: legs, level: level, walk: steps * g.cell, exit: exitAt.has(c) ? exitAt.get(c) : null, stair: byStair.has(c), seen: seen };
      };
      return { storeys: storeys.map(function (st, s) { return { name: st.name, exits: count[s], cell: g.cell, rooms: g.rooms.map(function (r, n) { return [r, far[n]]; }).filter(function (x) { return x[0].s === s; }).map(function (x) {
        var f = x[1]; var found = f.cell >= 0 && f.lost < f.cells / 2; var way = found ? follow(f.cell) : null;
        return { id: x[0].r.id, distance: way ? way.walk : null, level: way ? way.level : 0, exit: way ? way.exit : null, stair: !!way && way.stair, way: way ? way.legs : [], area: f.all * g.cell * g.cell, doors: way && way.seen ? way.seen.doors.map(function (id) { return { id: id, width: wide.get(id) }; }) : [], halls: way && way.seen ? Array.from(way.seen.halls, function (h) { return { id: g.rooms[h[0]].r.id, low: h[1].low, high: h[1].high }; }) : [] };
      }) }; }) };
    }

    if (input.task === 'walk') {
      if (!storeys.some(function (st) { return st.rooms.length; })) return { why: 'rooms' };
      var y = layoutOf(input.cell || 0.05, input.lifts); var free = y.open; var w = y.W; var nn = y.N; var c5 = y.cell / 5; var doors = endsOf(y.links);
      // How far each cell is from the nearest one that is taken, in fifths of a cell (chamfer 5, 7, 11).
      var room5 = new Int32Array(free.length); for (var q = 0; q < free.length; q++) { var col = (q % nn) % w; var row = Math.floor((q % nn) / w); room5[q] = !free[q] || col < 2 || row < 2 || col > w - 3 || row > y.H - 3 ? 0 : 1e6; }
      var half = [[-1, 5], [-w, 5], [-w - 1, 7], [-w + 1, 7], [-w - 2, 11], [-w + 2, 11], [-2 * w - 1, 11], [-2 * w + 1, 11]];
      for (q = 0; q < free.length; q++) if (room5[q]) for (var j = 0; j < 8; j++) { var v = room5[q + half[j][0]] + half[j][1]; if (v < room5[q]) room5[q] = v; }
      for (q = free.length - 1; q >= 0; q--) if (room5[q]) for (j = 0; j < 8; j++) { v = room5[q - half[j][0]] + half[j][1]; if (v < room5[q]) room5[q] = v; }
      /** The free cell nearest a place, at most 0.6 m away; -1 for none. */
      var freeAt = function (p) { var k = y.at(p.s, p.at); if (k < 0) return -1; var r = Math.ceil(0.6 / y.cell); var best = -1; var least = Infinity; for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) { var n = k + dy * w + dx; var d = dx * dx + dy * dy; if (d < least && d <= r * r && n >= p.s * nn && n < (p.s + 1) * nn && room5[n]) { least = d; best = n; } } return best; };
      var A = freeAt(input.a); var Z = freeAt(input.b);
      if (A < 0 || Z < 0) return { why: A < 0 ? 'start' : 'end' };
      var SIDES = [[1, 5], [-1, 5], [w, 5], [-w, 5], [w + 1, 7], [w - 1, 7], [-w + 1, 7], [-w - 1, 7]]; var near = 5 * Math.ceil(0.4 / y.cell); var from = null;
      /** The way through the cells at least `least` from what is taken, keeping off the walls where it costs little; the ends' own surroundings may be narrower. */
      var search = function (least) {
        from = new Int32Array(free.length).fill(-1); var cost = new Int32Array(free.length).fill(2147483647); var rings = [[A]]; cost[A] = 0; from[A] = A; var used = new Set();
        // The way out of a narrow place chosen, and in to the other, may be narrower than what is asked for: the nearest half metre of each.
        var by = function (k, p) { return Math.floor(k / nn) === Math.floor(p / nn) && Math.hypot((k % nn) % w - (p % nn) % w, Math.floor((k % nn) / w) - Math.floor((p % nn) / w)) * y.cell <= 0.5; };
        for (var d = 0; d < rings.length; d++) { var ring = rings[d]; if (!ring) continue; rings[d] = null; for (var i = 0; i < ring.length; i++) {
          var c = ring[i]; if (cost[c] !== d) continue; if (c === Z) return true;
          var put = function (n, to) { if (to < cost[n]) { cost[n] = to; from[n] = c; (rings[to] || (rings[to] = [])).push(n); } };
          for (var j = 0; j < 8; j++) { var n = c + SIDES[j][0]; if (!room5[n] || (room5[n] < least && !by(n, A) && !by(n, Z))) continue; put(n, d + SIDES[j][1] * (4 + (room5[n] >= near ? 0 : Math.round(4 * (near - room5[n]) / near)))); }
          (doors.get(c) || []).forEach(function (e) { if (used.has(e[0])) return; used.add(e[0]); e[0].ends[1 - e[1]].forEach(function (k) { if (room5[k]) put(k, d + Math.max(1, Math.round(40 * e[0].rise / y.cell))); }); });
        } }
        return false;
      };
      // A free width of n cells has its middle n / 2 cells from the taken ones; half a cell is let go for how the grid falls.
      var least = Math.max(1, Math.floor(input.need / 2 / c5)); var wide = search(least);
      if (!wide) { if (!search(1)) return { why: 'none' }; var ok = 1; var no = least; while (no - ok > 1) { var mid = (ok + no) >> 1; if (search(mid)) ok = mid; else no = mid; } least = ok; search(ok); }
      // The narrower surroundings of the two ends may be all of a short way: as wide only when a place in the way or beside an end is (G419).
      if (wide) {
        var held = false; for (var h = Z; !held; h = from[h]) { held = room5[h] >= least; if (from[h] === h) break; }
        var reach = Math.ceil(0.5 / y.cell); [A, Z].forEach(function (e) { for (var dy = -reach; dy <= reach && !held; dy++) for (var dx = -reach; dx <= reach && !held; dx++) held = dx * dx + dy * dy <= reach * reach && room5[e + dy * w + dx] >= least; });
        wide = held;
      }
      var cells = []; for (var c = Z; ; c = from[c]) { cells.push(c); if (from[c] === c) break; } cells.reverse();
      var part = [[cells[0]]]; for (i = 1; i < cells.length; i++) { var a0 = cells[i - 1]; var jump = Math.floor(a0 / nn) !== Math.floor(cells[i] / nn) || Math.abs((a0 % nn) % w - (cells[i] % nn) % w) > 1 || Math.abs(Math.floor((a0 % nn) / w) - Math.floor((cells[i] % nn) / w)) > 1; if (jump) part.push([cells[i]]); else part[part.length - 1].push(cells[i]); }
      var xy = function (k) { return [(k % nn) % w + 0.5, Math.floor((k % nn) / w) + 0.5]; };
      /** The least of the cells' own distances along a straight line between two of them. */
      var along = function (p, r, s) { var a = xy(p); var b = xy(r); var n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2); var low = Infinity; for (var i = 0; i <= n; i++) { var v = room5[s * nn + Math.floor(a[1] + (b[1] - a[1]) * i / (n || 1)) * w + Math.floor(a[0] + (b[0] - a[0]) * i / (n || 1))]; if (v < low) low = v; } return low; };
      // Where the way goes on by a lift: the level is counted for the stairs alone.
      var rides = []; var rode = part.map(function (list, n) {
        if (!n) return false; var c = part[n - 1][part[n - 1].length - 1]; var up = (doors.get(c) || []).find(function (e) { return e[0].lift !== undefined && e[0].ends[1 - e[1]].indexOf(list[0]) >= 0; }); if (!up) return false;
        rides.push({ id: up[0].lift, from: Math.floor(c / nn), to: Math.floor(list[0] / nn) }); return true;
      });
      var legs = []; var total = 0; var narrow = null; var SEE = 3;
      part.forEach(function (list, no) {
        var s = Math.floor(list[0] / nn); var pts = [list[0]]; var at = 0; var own = [Infinity];
        list.forEach(function (k) { own.push(room5[k]); });
        while (at < list.length - 1) {
          // As far ahead as a straight line goes without coming nearer the walls than the way itself does there.
          var to = at + 1; var low = Math.min(room5[list[at]], room5[list[to]]);
          for (var j = at + 2; j < list.length && j < at + 400; j++) { low = Math.min(low, room5[list[j]]); if (along(list[at], list[j], s) >= low - 1) to = j; else if (j > to + 40) break; }
          pts.push(list[to]); at = to;
        }
        var line = pts.map(xy); var leg = { s: s, pts: line.map(function (p) { return y.spot(p[0], p[1]); }) }; if (rode[no]) leg.comes = 'lift'; if (rode[no + 1]) leg.goes = 'lift'; legs.push(leg);
        var taken = function (x, z) { return !free[s * nn + Math.floor(z) * w + Math.floor(x)]; };
        var whole = 0; for (j = 1; j < line.length; j++) whole += Math.hypot(line[j][0] - line[j - 1][0], line[j][1] - line[j - 1][1]);
        var gone = 0; var skipA = (no && !rode[no] ? 0.6 : 0.3) / y.cell; var skipB = (no < part.length - 1 && !rode[no + 1] ? 0.6 : 0.3) / y.cell;
        for (j = 1; j < line.length; j++) {
          var dx = line[j][0] - line[j - 1][0]; var dy = line[j][1] - line[j - 1][1]; var l = Math.hypot(dx, dy); var turn = Math.atan2(dy, dx);
          for (var t = 0; t <= l; t += 0.5) {
            if (gone + t < skipA || gone + t > whole - skipB) continue; var px = line[j - 1][0] + dx * t / l; var py = line[j - 1][1] + dy * t / l;
            // The free width across the way here: the shortest line from side to side, within 45 degrees of square to it.
            for (var v = 45; v <= 135; v += 7.5) { var ex = Math.cos(turn + v * R); var ey = Math.sin(turn + v * R); var most = narrow ? narrow.cells : SEE / y.cell; var f1 = 0; while (f1 <= most && !taken(px + ex * f1, py + ey * f1)) f1 += 0.25; var f2 = 0; while (f1 + f2 <= most && !taken(px - ex * f2, py - ey * f2)) f2 += 0.25; if (f1 + f2 < most) narrow = { cells: f1 + f2, s: s, a: y.spot(px + ex * f1, py + ey * f1), b: y.spot(px - ex * f2, py - ey * f2) }; }
          }
          gone += l;
        }
        total += whole * y.cell;
      });
      var climbed = 0; for (i = 1; i < part.length; i++) if (!rode[i]) climbed += Math.abs(storeys[Math.floor(part[i][0] / nn)].floor - storeys[Math.floor(part[i - 1][0] / nn)].floor);
      return { why: '', wide: wide, length: total, level: climbed, rides: rides, cell: y.cell, legs: legs, narrow: narrow ? { width: narrow.cells * y.cell, s: narrow.s, a: narrow.a, b: narrow.b } : null };
    }

    // ---- the roofs from above: the highest surface in each cell counts, so a layer under another does not ----
    if (!input.roofs.length) return { surfaces: [] };
    var ext = [Infinity, Infinity, -Infinity, -Infinity]; input.roofs.forEach(function (b) { var x = boxOf(b); ext = [Math.min(ext[0], x[0]), Math.min(ext[1], x[1]), Math.max(ext[2], x[3]), Math.max(ext[3], x[4])]; });
    var size = Math.max(0.1, Math.sqrt((ext[2] - ext[0]) * (ext[3] - ext[1]) / 1e6)); var WW = Math.max(1, Math.ceil((ext[2] - ext[0]) / size)); var HH = Math.max(1, Math.ceil((ext[3] - ext[1]) / size));
    var top = new Float64Array(WW * HH).fill(-Infinity); var who = new Int32Array(WW * HH).fill(-1); var faces = [];
    var draw = function (b, roof) { each(b, function (ax, ay, az, bx, by, bz, cx, cy, cz) {
      var nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay); var ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); var nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); var len = Math.sqrt(nx * nx + ny * ny + nz * nz); if (!(len > 0) || Math.abs(nz) / len < 0.17) return;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; } nx /= len; ny /= len; nz /= len;
      var f = -1; if (roof) { f = faces.length; faces.push({ el: b.id, nx: nx, ny: ny, nz: nz, z: az }); }
      var d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-9) return;
      var x0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - ext[0]) / size)); var x1 = Math.min(WW - 1, Math.floor((Math.max(ax, bx, cx) - ext[0]) / size)); var y0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - ext[1]) / size)); var y1 = Math.min(HH - 1, Math.floor((Math.max(ay, by, cy) - ext[1]) / size));
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { var px = ext[0] + (x + 0.5) * size; var py = ext[1] + (y + 0.5) * size; var u = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / d; var v = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / d; if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue; var z = u * az + v * bz + (1 - u - v) * cz; var k = y * WW + x; if (z > top[k] + 1e-6) { top[k] = z; who[k] = f; } }
    }); };
    input.roofs.forEach(function (b) { draw(b, true); }); (input.above || []).forEach(function (b) { draw(b, false); });
    var groups = new Map();
    for (var g = 0; g < who.length; g++) if (who[g] >= 0) {
      var fc = faces[who[g]]; var tilt = Math.acos(Math.min(1, fc.nz)) / R; var az = tilt < 1 ? 0 : (Math.atan2(fc.nx, fc.ny) / R + 360) % 360; var key = fc.el + ':' + Math.round(tilt / 2) + ':' + Math.round(az / 5) % 72;
      var gr = groups.get(key); if (!gr) { gr = { el: fc.el, tilt: tilt, bearing: az, area: 0 }; groups.set(key, gr); } gr.area += size * size / fc.nz;
    }
    return { surfaces: Array.from(groups.values()).filter(function (x) { return x.area >= 1; }).sort(function (x, y) { return y.area - x.area; }) };
  }

  D.define('analysis/room-core', [], () => ({ run: dataspatiumRoomCore, source: dataspatiumRoomCore.toString() }));
})();
