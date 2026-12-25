// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core of the terrain check (Väg 20, analysis/tin-checks), run in a worker of its own, so the functions have no outer references but each other.
 * Each terrain is tried on its own, in metres:
 *   T01 a corner far from the plane of its neighbours: over the limit, and over three times what the neighbours themselves leave that
 *       plane, the worst neighbour left out. The largest is taken first, and the rest are judged again without it.
 *   T02 a hole: a closed edge round ground that is not there. One the file itself declares with negative flags is told apart (`declared`).
 *   T03 triangles over each other in plan, by more than a millimetre · T04 the same triangle again · T05 an upright face · T06 a
 *       triangle without area.
 * What could not be tried is in `unread`, never counted as passed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Corners nearer than a millimetre as one: the first of them for every corner. With `flat` only their place in plan counts. @param {ArrayLike<number>} P @param {number} n @param {boolean} flat @returns {Uint32Array} */
  function dataspatiumTinWeld(P, n, flat) {
    var TOL = 0.001;
    var size = 2 * TOL; var first = new Map(); var next = new Int32Array(n).fill(-1); var of = new Uint32Array(n); var W = 1e8;
    for (var i = 0; i < n; i++) {
      var x = P[i * 3] / size; var y = P[i * 3 + 1] / size; var cx = Math.floor(x); var cy = Math.floor(y); var hit = -1;
      var sx = x - cx < 0.5 ? -1 : 1; var sy = y - cy < 0.5 ? -1 : 1;
      for (var a = 0; a < 2 && hit < 0; a++) for (var b = 0; b < 2 && hit < 0; b++) {
        var k = first.get((cx + a * sx) * W + cy + b * sy);
        for (; k !== undefined && k >= 0; k = next[k]) {
          if (Math.abs(P[k * 3] - P[i * 3]) <= TOL && Math.abs(P[k * 3 + 1] - P[i * 3 + 1]) <= TOL && (flat || Math.abs(P[k * 3 + 2] - P[i * 3 + 2]) <= TOL)) { hit = k; break; }
        }
      }
      if (hit >= 0) { of[i] = hit; continue; }
      of[i] = i; var key = cx * W + cy; var had = first.get(key); if (had !== undefined) next[i] = had; first.set(key, i);
    }
    return of;
  }

  /**
   * @param {{items: Array<{id: number, points: ArrayLike<number>, triangles: ArrayLike<number>, gone?: ArrayLike<number>, poly?: number}>, spike?: number, most?: number, keep?: number}} input
   *   gone: the triangles the file takes away by a negative flag; poly: how many faces had more than three corners and were divided;
   *   spike: T01's limit; most: the most pairs of triangles tried for T03; keep: the most findings kept of each check
   * @returns {any} {checks: {T01…: {count, ids, found}}, terrains, unread}
   */
  function dataspatiumTinCore(input) {
    var TOL = 0.001; var SPIKE = input.spike > 0 ? input.spike : 1; var MOST = input.most || 80000000; var KEEP = input.keep || 2000;
    var checks = {}; ['T01', 'T02', 'T03', 'T04', 'T05', 'T06'].forEach(function (id) { checks[id] = { count: 0, ids: [], found: [] }; });
    var unread = []; var terrains = []; var counts = {};
    var put = function (check, id, x) { var c = checks[check]; c.count++; counts[check]++; if (c.ids[c.ids.length - 1] !== id) c.ids.push(id); x.id = id; c.found.push(x); };

    /** The plane through a corner's neighbours, seen from the corner: how far off it is and how uneven they are, the worst of them left out when there are enough. */
    function fit(P, v, list) {
      var ox = P[v * 3]; var oy = P[v * 3 + 1]; var oz = P[v * 3 + 2];
      var plane = function (skip) {
        var n = 0; var mx = 0; var my = 0; var mz = 0; var i; var x; var y; var z;
        for (i = 0; i < list.length; i++) { if (i === skip) continue; n++; mx += P[list[i] * 3] - ox; my += P[list[i] * 3 + 1] - oy; mz += P[list[i] * 3 + 2] - oz; }
        if (n < 3) return null;
        mx /= n; my /= n; mz /= n; var xx = 0; var xy = 0; var yy = 0; var xz = 0; var yz = 0;
        for (i = 0; i < list.length; i++) { if (i === skip) continue; x = P[list[i] * 3] - ox - mx; y = P[list[i] * 3 + 1] - oy - my; z = P[list[i] * 3 + 2] - oz - mz; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; }
        var det = xx * yy - xy * xy; if (!(det > 1e-6 * (xx + yy) * (xx + yy)) || det <= 0) return null;
        var a = (xz * yy - yz * xy) / det; var b = (yz * xx - xz * xy) / det; var c = mz - a * mx - b * my; var sum = 0; var worst = -1; var far = 0;
        for (i = 0; i < list.length; i++) { if (i === skip) continue; var r = Math.abs(P[list[i] * 3 + 2] - oz - a * (P[list[i] * 3] - ox) - b * (P[list[i] * 3 + 1] - oy) - c); sum += r * r; if (r > far) { far = r; worst = i; } }
        return { off: -c, rough: Math.sqrt(sum / n), worst: worst };
      };
      var all = plane(-1); if (!all || list.length < 5 || all.worst < 0) return all;
      return plane(all.worst) || all;
    }

    (input.items || []).forEach(function (it) {
      counts = { T01: 0, T02: 0, T03: 0, T04: 0, T05: 0, T06: 0 };
      var n = Math.floor(it.points.length / 3); var T = it.triangles; var m = Math.floor(T.length / 3); var i; var k;
      var o = [n ? it.points[0] : 0, n ? it.points[1] : 0, n ? it.points[2] : 0];
      var P = new Float64Array(n * 3); for (i = 0; i < n * 3; i++) P[i] = it.points[i] - o[i % 3];
      var world = function (x, y, z) { return [x + o[0], y + o[1], z + o[2]]; };
      var one = dataspatiumTinWeld(P, n, false); var flat = dataspatiumTinWeld(P, n, true);
      // The sound triangles, each once, counter-clockwise in plan.
      var A = []; var seen = new Map(); var area = 0; var skin = 0; var steep = 0; var worst = 0; var worstAt = null; var low = Infinity; var high = -Infinity; var used = new Uint8Array(n);
      var middle = function (a, b, c) { return world((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3); };
      for (k = 0; k < m; k++) {
        var a = one[T[k * 3]]; var b = one[T[k * 3 + 1]]; var c = one[T[k * 3 + 2]];
        var ux = P[b * 3] - P[a * 3]; var uy = P[b * 3 + 1] - P[a * 3 + 1]; var uz = P[b * 3 + 2] - P[a * 3 + 2]; var vx = P[c * 3] - P[a * 3]; var vy = P[c * 3 + 1] - P[a * 3 + 1]; var vz = P[c * 3 + 2] - P[a * 3 + 2];
        var nx = uy * vz - uz * vy; var ny = uz * vx - ux * vz; var nz = ux * vy - uy * vx; var twice = Math.sqrt(nx * nx + ny * ny + nz * nz);
        var longest = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) * (ux - vx) + (uy - vy) * (uy - vy) + (uz - vz) * (uz - vz)));
        if (a === b || b === c || a === c || !(twice / longest > 1e-4)) { put('T06', it.id, { at: middle(a, b, c) }); continue; }
        var s = [a, b, c].sort(function (x, y) { return x - y; }); var key = s[0] * n + s[1]; var others = seen.get(key);
        if (others && others.indexOf(s[2]) >= 0) { put('T04', it.id, { at: middle(a, b, c), area: twice / 2 }); continue; }
        if (others) others.push(s[2]); else seen.set(key, [s[2]]);
        used[a] = used[b] = used[c] = 1; skin += twice / 2;
        var wide = Math.sqrt(Math.max(ux * ux + uy * uy, vx * vx + vy * vy, (ux - vx) * (ux - vx) + (uy - vy) * (uy - vy)));
        if (!(Math.abs(nz) / (wide || 1) > 1e-4) || Math.abs(nz) < twice * 1e-4) { put('T05', it.id, { at: middle(a, b, c), high: Math.max(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]) - Math.min(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]) }); continue; }
        var plan = Math.abs(nz) / 2; var slope = Math.sqrt(nx * nx + ny * ny) / Math.abs(nz); area += plan; steep += slope * plan;
        if (slope > worst) { worst = slope; worstAt = middle(a, b, c); }
        if (nz > 0) A.push(a, b, c); else A.push(a, c, b);
      }
      seen.clear();
      for (i = 0; i < n; i++) if (used[i]) { low = Math.min(low, P[i * 3 + 2]); high = Math.max(high, P[i * 3 + 2]); }

      // T02: the edges with ground on one side only, followed round what is missing.
      var parts = 0; var declared = 0; var E = new Map(); var N = Math.max(1, n);
      for (i = 0; i < A.length; i += 3) for (k = 0; k < 3; k++) {
        var p = flat[A[i + k]]; var q = flat[A[i + (k + 1) % 3]]; if (p === q) continue;
        var way = p < q ? p * N + q : q * N + p; var sum = (E.get(way) || 0) + (p < q ? 1 : -1); if (sum) E.set(way, sum); else E.delete(way);
      }
      var out = new Map(); E.forEach(function (count, way) {
        var from = Math.floor(way / N); var to = way - from * N; if (count < 0) { var t = from; from = to; to = t; }
        for (var r = Math.abs(count); r > 0; r--) { var list = out.get(from); if (list) list.push(to); else out.set(from, [to]); }
      });
      E.clear();
      var loops = [];
      out.forEach(function (list, start) {
        while (list.length) {
          var ring = [start]; var last = start; var first = list.pop(); var at = first;
          for (;;) {
            // Back where it began, the edge it began with is one of the ways on: the ring is closed when that is the one to take.
            var ways = out.get(at) || []; if (at === start) ways.push(first); if (!ways.length) { ring = null; break; }
            var pick = 0;
            if (ways.length > 1) {
              // Where several edges leave a corner: the first one counter-clockwise from the edge that came, so that the ring keeps to one opening.
              var back = Math.atan2(P[last * 3 + 1] - P[at * 3 + 1], P[last * 3] - P[at * 3]); var least = Infinity;
              for (var w = 0; w < ways.length; w++) { var turn = Math.atan2(P[ways[w] * 3 + 1] - P[at * 3 + 1], P[ways[w] * 3] - P[at * 3]) - back; while (turn <= 1e-12) turn += 2 * Math.PI; if (turn < least) { least = turn; pick = w; } }
            }
            if (at === start) { if (pick === ways.length - 1) { ways.pop(); break; } var on = ways.splice(pick, 1)[0]; ways.pop(); ring.push(at); last = at; at = on; continue; }
            ring.push(at); last = at; at = ways.splice(pick, 1)[0];
          }
          if (ring) loops.push(ring);
        }
      });
      var sized = loops.map(function (ring) {
        var twiceArea = 0; var round = 0; var box = [Infinity, Infinity, -Infinity, -Infinity]; var z = 0; var x0 = P[ring[0] * 3]; var y0 = P[ring[0] * 3 + 1]; var cx = 0; var cy = 0;
        ring.forEach(function (v, j) {
          var u = ring[(j + 1) % ring.length]; var vx = P[v * 3] - x0; var vy = P[v * 3 + 1] - y0; var wx = P[u * 3] - x0; var wy = P[u * 3 + 1] - y0; var cross = vx * wy - wx * vy;
          twiceArea += cross; cx += (vx + wx) * cross; cy += (vy + wy) * cross; round += Math.sqrt((wx - vx) * (wx - vx) + (wy - vy) * (wy - vy)); z += P[v * 3 + 2];
          box[0] = Math.min(box[0], P[v * 3]); box[1] = Math.min(box[1], P[v * 3 + 1]); box[2] = Math.max(box[2], P[v * 3]); box[3] = Math.max(box[3], P[v * 3 + 1]);
        });
        return { ring: ring, area: twiceArea / 2, thin: Math.abs(twiceArea) / (round || 1) < TOL, box: box, at: [x0 + cx / (3 * twiceArea || 1), y0 + cy / (3 * twiceArea || 1), z / ring.length] };
      }).filter(function (l) { return !l.thin; });
      var within = function (ring, x, y) {
        var inside = false;
        for (var j = 0, h = ring.length - 1; j < ring.length; h = j++) { var a1 = P[ring[j] * 3 + 1]; var b1 = P[ring[h] * 3 + 1]; if ((a1 > y) !== (b1 > y) && x < (P[ring[h] * 3] - P[ring[j] * 3]) * (y - a1) / (b1 - a1) + P[ring[j] * 3]) inside = !inside; }
        return inside;
      };
      var grounds = sized.filter(function (l) { return l.area > 0; }); var holes = sized.filter(function (l) { return l.area < 0; }); parts = grounds.length;
      var gone = it.gone || []; var takenAway = [];
      if (holes.length) for (i = 0; i + 2 < gone.length; i += 3) {
        var g0 = gone[i] * 3; var g1 = gone[i + 1] * 3; var g2 = gone[i + 2] * 3;
        takenAway.push([(P[g0] + P[g1] + P[g2]) / 3, (P[g0 + 1] + P[g1 + 1] + P[g2 + 1]) / 3, Math.abs((P[g1] - P[g0]) * (P[g2 + 1] - P[g0 + 1]) - (P[g2] - P[g0]) * (P[g1 + 1] - P[g0 + 1])) / 2]);
      }
      var missing = [];
      holes.forEach(function (l) {
        var b = l.box; var size = -l.area; var said = 0;
        grounds.forEach(function (g) { if (g.box[0] >= b[0] && g.box[1] >= b[1] && g.box[2] <= b[2] && g.box[3] <= b[3] && g.area < size && within(l.ring, g.at[0], g.at[1])) size -= g.area; });
        takenAway.forEach(function (x) { if (x[0] >= b[0] && x[0] <= b[2] && x[1] >= b[1] && x[1] <= b[3] && within(l.ring, x[0], x[1])) said += x[2]; });
        if (said >= size * 0.99) { declared++; return; }
        missing.push({ at: world(l.at[0], l.at[1], l.at[2]), area: size, wide: b[2] - b[0], deep: b[3] - b[1], corners: l.ring.length });
      });
      if (it.poly) unread.push({ id: it.id, checks: ['T02', 'T03', 'T04', 'T05', 'T06'], key: 'poly', n: it.poly });
      else missing.sort(function (x, y) { return y.area - x.area; }).forEach(function (x) { put('T02', it.id, x); });

      // T03: every pair of triangles that share a square of a grid, by the axes that could part them.
      var M = A.length / 3;
      if (!it.poly && M > 1) {
        var B = new Float64Array(M * 4); var gx = Infinity; var gy = Infinity; var hx = -Infinity; var hy = -Infinity;
        for (i = 0; i < M; i++) {
          var pa = A[i * 3] * 3; var pb = A[i * 3 + 1] * 3; var pc = A[i * 3 + 2] * 3;
          B[i * 4] = Math.min(P[pa], P[pb], P[pc]); B[i * 4 + 1] = Math.min(P[pa + 1], P[pb + 1], P[pc + 1]); B[i * 4 + 2] = Math.max(P[pa], P[pb], P[pc]); B[i * 4 + 3] = Math.max(P[pa + 1], P[pb + 1], P[pc + 1]);
          gx = Math.min(gx, B[i * 4]); gy = Math.min(gy, B[i * 4 + 1]); hx = Math.max(hx, B[i * 4 + 2]); hy = Math.max(hy, B[i * 4 + 3]);
        }
        var side = Math.max(1, Math.min(2048, Math.ceil(Math.sqrt(M / 2)))); var sw; var sh; var starts; var held;
        var cell = function (v, from, size) { return Math.max(0, Math.min(side - 1, Math.floor((v - from) / size))); };
        for (;;) {
          sw = Math.max((hx - gx) / side, 1e-6); sh = Math.max((hy - gy) / side, 1e-6); starts = new Uint32Array(side * side + 1); held = 0;
          for (i = 0; i < M; i++) { var i1 = cell(B[i * 4 + 2], gx, sw); var j1 = cell(B[i * 4 + 3], gy, sh); for (var ci = cell(B[i * 4], gx, sw); ci <= i1; ci++) for (var cj = cell(B[i * 4 + 1], gy, sh); cj <= j1; cj++) { starts[ci * side + cj + 1]++; held++; } if (held > 8 * M + 2000000) break; }
          if (held <= 8 * M + 2000000 || side <= 8) break;
          side = Math.max(8, side >> 1);
        }
        var cells = null;
        if (held <= 40000000) {
          for (i = 0; i < side * side; i++) starts[i + 1] += starts[i];
          cells = new Uint32Array(held); var fill = starts.slice(0, side * side);
          for (i = 0; i < M; i++) { var i2 = cell(B[i * 4 + 2], gx, sw); var j2 = cell(B[i * 4 + 3], gy, sh); for (var ei = cell(B[i * 4], gx, sw); ei <= i2; ei++) for (var ej = cell(B[i * 4 + 1], gy, sh); ej <= j2; ej++) cells[fill[ei * side + ej]++] = i; }
        }
        /** Whether an edge of one triangle has the whole other one outside it, but for a millimetre. */
        var parted = function (s1, s2) {
          for (var e = 0; e < 3; e++) {
            var f0 = A[s1 * 3 + e] * 3; var f1 = A[s1 * 3 + (e + 1) % 3] * 3; var dx = P[f1] - P[f0]; var dy = P[f1 + 1] - P[f0 + 1]; var len = Math.sqrt(dx * dx + dy * dy); var most = -Infinity;
            for (var r = 0; r < 3; r++) { var t0 = A[s2 * 3 + r] * 3; most = Math.max(most, dx * (P[t0 + 1] - P[f0 + 1]) - dy * (P[t0] - P[f0])); }
            if (most <= TOL * len) return true;
          }
          return false;
        };
        var tried = 0; var hit = new Uint8Array(M); var whole = !!cells;
        for (var sq = 0; whole && sq < side * side; sq++) {
          var end = starts[sq + 1];
          for (var g = starts[sq]; g < end; g++) {
            var t1 = cells[g]; var b1 = t1 * 4; tried += end - g; if (tried > MOST) { whole = false; break; }
            for (var h2 = g + 1; h2 < end; h2++) {
              var t2 = cells[h2]; var b2 = t2 * 4; if (hit[t1] && hit[t2]) continue;
              if (B[b1] >= B[b2 + 2] - TOL || B[b2] >= B[b1 + 2] - TOL || B[b1 + 1] >= B[b2 + 3] - TOL || B[b2 + 1] >= B[b1 + 3] - TOL) continue;
              if (parted(t1, t2) || parted(t2, t1)) continue;
              hit[t1] = hit[t2] = 1;
            }
          }
        }
        for (i = 0; i < M; i++) if (hit[i]) { put('T03', it.id, { at: middle(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]), area: Math.abs((P[A[i * 3 + 1] * 3] - P[A[i * 3] * 3]) * (P[A[i * 3 + 2] * 3 + 1] - P[A[i * 3] * 3 + 1]) - (P[A[i * 3 + 2] * 3] - P[A[i * 3] * 3]) * (P[A[i * 3 + 1] * 3 + 1] - P[A[i * 3] * 3 + 1])) / 2 }); }
        if (!whole) unread.push({ id: it.id, checks: ['T03'], key: 'pairs', n: M });
      }

      // T01: the corners against their neighbours; at the edge and where they are few, the neighbours' neighbours too.
      var near = new Map(); var link = function (x, y) { var list = near.get(x); if (!list) near.set(x, [y]); else if (list.indexOf(y) < 0) list.push(y); };
      for (i = 0; i < A.length; i += 3) for (k = 0; k < 3; k++) { var c1 = A[i + k]; var c2 = A[i + (k + 1) % 3]; link(c1, c2); link(c2, c1); }
      var rim = new Set(); loops.forEach(function (ring) { ring.forEach(function (v) { rim.add(v); }); });
      var bad = new Set(); var untried = 0; var uneven = 0;
      var judge = function (v) {
        var list = near.get(v).filter(function (x) { return !bad.has(x); });
        if (list.length < 5 || rim.has(flat[v])) { var wider = new Set(list); list.forEach(function (x) { near.get(x).forEach(function (y) { if (y !== v && !bad.has(y)) wider.add(y); }); }); list = Array.from(wider); }
        return list.length < 4 ? null : fit(P, v, list);
      };
      var open = []; near.forEach(function (_l, v) { var f = judge(v); if (!f) untried++; else if (Math.abs(f.off) > SPIKE) open.push([v, f.off, f.rough]); });
      for (var again2 = 0; again2 < 200 && open.length; again2++) {
        var size = new Map(open.map(function (x) { return [x[0], Math.abs(x[1]) > 3 * x[2] ? Math.abs(x[1]) : 0]; }));
        var taken = open.filter(function (x) { var own = size.get(x[0]); return own > 0 && near.get(x[0]).every(function (y) { var s2 = size.get(y) || 0; return s2 < own || (s2 === own && y > x[0]); }); });
        if (!taken.length) break;
        taken.forEach(function (x) { bad.add(x[0]); put('T01', it.id, { at: world(P[x[0] * 3], P[x[0] * 3 + 1], P[x[0] * 3 + 2]), off: x[1] }); });
        var ask = new Set(open.map(function (x) { return x[0]; })); taken.forEach(function (x) { near.get(x[0]).forEach(function (y) { ask.add(y); }); });
        open = Array.from(ask).filter(function (x) { return !bad.has(x); }).map(function (x) { var f = judge(x); return f ? [x, f.off, f.rough] : null; }).filter(function (x) { return x && Math.abs(x[1]) > SPIKE; });
      }
      uneven = open.length;
      if (untried) unread.push({ id: it.id, checks: ['T01'], key: 'few', n: untried });
      terrains.push({ id: it.id, corners: near.size, triangles: m, area: area, skin: skin, low: low + o[2], high: high + o[2], slope: area ? steep / area : 0, steepest: worst, steepestAt: worstAt, parts: parts, declared: declared, uneven: uneven, counts: counts });
    });
    checks.T01.found.sort(function (x, y) { return Math.abs(y.off) - Math.abs(x.off); });
    checks.T02.found.sort(function (x, y) { return y.area - x.area; });
    checks.T03.found.sort(function (x, y) { return y.area - x.area; });
    Object.keys(checks).forEach(function (id) { checks[id].found = checks[id].found.slice(0, KEEP); });
    return { checks: checks, terrains: terrains, unread: unread };
  }

  D.define('analysis/tin-core', [], () => ({ compute: dataspatiumTinCore, weld: dataspatiumTinWeld, source: `${dataspatiumTinWeld.toString()}\n${dataspatiumTinCore.toString()}` }));
})();
