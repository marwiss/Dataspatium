// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core of Vattnets väg (Väg 28, analysis/runoff), kept in a worker: where water runs on a surface of triangles, by its form alone.
 * Water follows the steepest way down each triangle, along the edge where two of them lean towards each other, and from a corner the
 * steepest triangle or edge. It ends in a hollow (a corner with nothing lower beside it, or a level bottom with higher ground all
 * round), at the surface's edge, or on level ground where the form gives no way (`flat`), which is said instead of guessed.
 * A hollow shallower than `fill` is filled: the water goes on over its lowest rim, whose height is exact on such a surface since the
 * passes lie in its corners. Level ground is crossed only when every way down from it leads to the same place, and is counted.
 * Every triangle belongs to the place the water from its middle ends in, so the areas add up to the whole surface.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{points: ArrayLike<number>, triangles: ArrayLike<number>, fill?: number, width?: number, weld: (P: ArrayLike<number>, n: number, flat: boolean) => Uint32Array}} input
   *   fill: the depth of a hollow that is filled, in metres; width: the longer side of the picture in points; weld: analysis/tin-core's
   * @returns {{build: any, at: (x: number, y: number) => any}} build: {basins, more, sums, total, notes, picture}; at: the water's way from a place, null outside the surface
   */
  function dataspatiumRunoffCore(input) {
    var FLAT = 1e-4; var FILL = input.fill > 0 ? input.fill : 0; var SNAP = 1e-6;
    var n = Math.floor(input.points.length / 3); var i; var k; var t;
    var o = [n ? input.points[0] : 0, n ? input.points[1] : 0, n ? input.points[2] : 0]; var P = new Float64Array(n * 3); for (i = 0; i < n * 3; i++) P[i] = input.points[i] - o[i % 3];
    var one = input.weld(P, n, false); var N = Math.max(1, n);
    var A = []; var upright = 0; var doubled = 0; var T = input.triangles; var edges = new Map();
    for (k = 0; k + 2 < T.length; k += 3) {
      var a = one[T[k]]; var b = one[T[k + 1]]; var c = one[T[k + 2]]; if (a === b || b === c || a === c) continue;
      var ux = P[b * 3] - P[a * 3]; var uy = P[b * 3 + 1] - P[a * 3 + 1]; var vx = P[c * 3] - P[a * 3]; var vy = P[c * 3 + 1] - P[a * 3 + 1]; var twice = ux * vy - uy * vx;
      var wide = Math.sqrt(Math.max(ux * ux + uy * uy, vx * vx + vy * vy, (ux - vx) * (ux - vx) + (uy - vy) * (uy - vy)));
      if (!(Math.abs(twice) / (wide || 1) > 1e-4)) { upright++; continue; }
      if (twice < 0) { var swap = b; b = c; c = swap; }
      // A side that already has ground on it: the surface lies over itself there, and the later triangle is left out.
      if (edges.has(a * N + b) || edges.has(b * N + c) || edges.has(c * N + a)) { doubled++; continue; }
      var at = A.length / 3; edges.set(a * N + b, at); edges.set(b * N + c, at); edges.set(c * N + a, at); A.push(a, b, c);
    }
    var M = A.length / 3; A = Uint32Array.from(A); var adj = new Int32Array(M * 3); var rim = new Uint8Array(n); var DX = new Float64Array(M); var DY = new Float64Array(M); var S = new Float64Array(M); var size = new Float64Array(M); var total = 0;
    for (t = 0; t < M; t++) {
      for (k = 0; k < 3; k++) { var p = A[t * 3 + k]; var q = A[t * 3 + (k + 1) % 3]; var other = edges.get(q * N + p); adj[t * 3 + k] = other === undefined ? -1 : other; if (other === undefined) rim[p] = rim[q] = 1; }
      a = A[t * 3] * 3; b = A[t * 3 + 1] * 3; c = A[t * 3 + 2] * 3; ux = P[b] - P[a]; uy = P[b + 1] - P[a + 1]; vx = P[c] - P[a]; vy = P[c + 1] - P[a + 1]; twice = ux * vy - uy * vx;
      var uz = P[b + 2] - P[a + 2]; var vz = P[c + 2] - P[a + 2]; var gx = (uz * vy - vz * uy) / twice; var gy = (vz * ux - uz * vx) / twice; var s = Math.sqrt(gx * gx + gy * gy);
      S[t] = s; DX[t] = s ? -gx / s : 0; DY[t] = s ? -gy / s : 0; size[t] = twice / 2; total += twice / 2;
    }
    edges.clear();
    // The triangles round each corner.
    var starts = new Uint32Array(n + 1); for (i = 0; i < M * 3; i++) starts[A[i] + 1]++; for (i = 0; i < n; i++) starts[i + 1] += starts[i];
    var round = new Uint32Array(M * 3); var next = starts.slice(0, n); for (i = 0; i < M * 3; i++) round[next[A[i]]++] = Math.floor(i / 3);
    // Level ground in one piece each.
    var region = new Int32Array(M).fill(-1); var regions = [];
    for (t = 0; t < M; t++) {
      if (S[t] >= FLAT || region[t] >= 0) continue;
      var low = Infinity; var stack = [t]; region[t] = regions.length; var own = [];
      while (stack.length) { var f = stack.pop(); own.push(f); for (k = 0; k < 3; k++) { low = Math.min(low, P[A[f * 3 + k] * 3 + 2]); var g = adj[f * 3 + k]; if (g >= 0 && region[g] < 0 && S[g] < FLAT) { region[g] = regions.length; stack.push(g); } } }
      regions.push({ z: low, triangles: own });
    }

    /** Where water ends: its kind ('low', 'edge', 'flat' or 'lost'), place and height, by a key. */
    var sinks = []; var byKey = new Map(); var memo = new Int32Array(n).fill(-1); var trail = [];
    var sink = function (key, kind, x, y, z) { var had = byKey.get(key); if (had !== undefined) return had; sinks.push({ kind: kind, x: x, y: y, z: z, region: -1 }); byKey.set(key, sinks.length - 1); return sinks.length - 1; };
    var flatSink = function (r) {
      var had = byKey.get('f' + r); if (had !== undefined) return had; var first = regions[r].triangles[0]; var it = sink('f' + r, 'flat', 0, 0, regions[r].z); sinks[it].region = r;
      sinks[it].x = (P[A[first * 3] * 3] + P[A[first * 3 + 1] * 3] + P[A[first * 3 + 2] * 3]) / 3; sinks[it].y = (P[A[first * 3] * 3 + 1] + P[A[first * 3 + 1] * 3 + 1] + P[A[first * 3 + 2] * 3 + 1]) / 3; return it;
    };
    var heightIn = function (tri, x, y) { var v0 = A[tri * 3] * 3; return P[v0 + 2] - S[tri] * (DX[tri] * (x - P[v0]) + DY[tri] * (y - P[v0 + 1])); };
    /** Follows the water from a corner (v ≥ 0) or a place in a triangle to where it ends. With `path` its places are kept. @returns {number} the sink */
    var follow = function (v, tri, x, y, path) {
      var end = -1; trail.length = 0;
      for (var steps = 0; end < 0; steps++) {
        if (steps > 4 * M + 1000) { end = sink('l', 'lost', x, y, 0); break; }
        if (v >= 0) {
          var v3 = v * 3; x = P[v3]; y = P[v3 + 1]; if (path) path.push([x, y, P[v3 + 2]]);
          if (!path && memo[v] >= 0) { end = memo[v]; break; }
          trail.push(v); var best = FLAT; var toV = -1; var toT = -1; var out = false; var level = -1;
          for (var r = starts[v]; r < starts[v + 1]; r++) {
            var e = round[r]; var kk = A[e * 3] === v ? 0 : A[e * 3 + 1] === v ? 1 : 2; var bb = A[e * 3 + (kk + 1) % 3]; var cc = A[e * 3 + (kk + 2) % 3];
            var bx = P[bb * 3] - x; var by = P[bb * 3 + 1] - y; var cx = P[cc * 3] - x; var cy = P[cc * 3 + 1] - y; var lb = Math.sqrt(bx * bx + by * by); var lc = Math.sqrt(cx * cx + cy * cy);
            var sb = (P[v3 + 2] - P[bb * 3 + 2]) / lb; var sc = (P[v3 + 2] - P[cc * 3 + 2]) / lc;
            if (sb > best) { best = sb; toV = bb; toT = -1; out = false; } if (sc > best) { best = sc; toV = cc; toT = -1; out = false; }
            if (S[e] < FLAT) { level = region[e]; continue; }
            var left = (bx * DY[e] - by * DX[e]) / lb; var right = (DX[e] * cy - DY[e] * cx) / lc;
            if (left > 1e-9 && right > 1e-9) { if (S[e] > best) { best = S[e]; toT = e; toV = -1; out = false; } }
            // Off the surface: the triangle leans out over its own open side, at least as steeply as anything else leads down.
            else if (S[e] >= best && ((adj[e * 3 + kk] < 0 && left < -1e-9) || (adj[e * 3 + (kk + 2) % 3] < 0 && right < -1e-9))) { best = S[e]; out = true; toT = toV = -1; }
          }
          if (out) end = sink('c' + v, 'edge', x, y, P[v3 + 2]);
          else if (toT >= 0) { tri = toT; v = -1; }
          else if (toV >= 0) v = toV;
          else if (level >= 0) end = flatSink(level);
          else end = sink((rim[v] ? 'c' : 'p') + v, rim[v] ? 'edge' : 'low', x, y, P[v3 + 2]);
          if (v >= 0 || end >= 0) continue;
        } else if (path) path.push([x, y, heightIn(tri, x, y)]);
        if (S[tri] < FLAT) { end = flatSink(region[tri]); break; }
        var way = Infinity; var side = -1;
        for (var m = 0; m < 3; m++) {
          var pa = A[tri * 3 + m] * 3; var pb = A[tri * 3 + (m + 1) % 3] * 3; var nx = P[pb + 1] - P[pa + 1]; var ny = P[pa] - P[pb]; var len = Math.sqrt(nx * nx + ny * ny); var towards = (nx * DX[tri] + ny * DY[tri]) / len;
          if (towards <= 1e-12) continue; var far = Math.max(0, ((P[pa] - x) * nx + (P[pa + 1] - y) * ny) / len / towards); if (far < way) { way = far; side = m; }
        }
        x += DX[tri] * way; y += DY[tri] * way; var ea = A[tri * 3 + side]; var eb = A[tri * 3 + (side + 1) % 3];
        if (Math.abs(P[ea * 3] - x) < SNAP && Math.abs(P[ea * 3 + 1] - y) < SNAP) { v = ea; continue; }
        if (Math.abs(P[eb * 3] - x) < SNAP && Math.abs(P[eb * 3 + 1] - y) < SNAP) { v = eb; continue; }
        var on = adj[tri * 3 + side]; var z = heightIn(tri, x, y);
        if (on < 0) { if (path) path.push([x, y, z]); end = sink('e' + (tri * 3 + side), 'edge', x, y, z); break; }
        if (S[on] < FLAT) { if (path) path.push([x, y, z]); end = flatSink(region[on]); break; }
        var ox = P[eb * 3 + 1] - P[ea * 3 + 1]; var oy = P[ea * 3] - P[eb * 3];
        if ((ox * DX[on] + oy * DY[on]) / Math.sqrt(ox * ox + oy * oy) > 1e-9) tri = on;
        else { if (path) path.push([x, y, z]); v = P[ea * 3 + 2] <= P[eb * 3 + 2] ? ea : eb; }
      }
      for (var w = 0; w < trail.length; w++) memo[trail[w]] = end;
      return end;
    };

    var ends = new Int32Array(M); for (i = 0; i < n; i++) if (starts[i + 1] > starts[i]) follow(i, -1, 0, 0, null);
    for (t = 0; t < M; t++) ends[t] = follow(-1, t, (P[A[t * 3] * 3] + P[A[t * 3 + 1] * 3] + P[A[t * 3 + 2] * 3]) / 3, (P[A[t * 3] * 3 + 1] + P[A[t * 3 + 1] * 3 + 1] + P[A[t * 3 + 2] * 3 + 1]) / 3, null);

    // The rims of hollows and level ground, lowest first: over the higher end of an edge between two of them.
    var node = []; var root = []; var parent = []; var leaf = [];
    /** The basin a sink begins as, by the sink. */
    var ready = function (it) { if (leaf[it] === undefined) { leaf[it] = node.length; node.push({ bottom: it, from: -1, via: -1, to: -1, filled: 0, crossed: 0, heap: [] }); root.push(leaf[it]); parent.push(-1); } return leaf[it]; };
    /** The basin a basin is part of now. */
    var top = function (it) { while (root[it] !== it) { root[it] = root[root[it]]; it = root[it]; } return it; };
    var push = function (heap, x) { var h = heap.length; heap.push(x); while (h) { var u = (h - 1) >> 1; if (heap[u].z <= x.z) break; heap[h] = heap[u]; h = u; } heap[h] = x; };
    var pop = function (heap) { var first = heap[0]; var x = heap.pop(); if (heap.length) { var h = 0; for (;;) { var d = 2 * h + 1; if (d >= heap.length) break; if (d + 1 < heap.length && heap[d + 1].z < heap[d].z) d++; if (heap[d].z >= x.z) break; heap[h] = heap[d]; h = d; } heap[h] = x; } return first; };
    var hollow = function (it) { return sinks[it].kind === 'low' || sinks[it].region >= 0; };
    var rimOf = function (from, via, to, z) { var it = memo[from]; if (hollow(it)) push(node[ready(it)].heap, { z: z, via: via, to: to }); };
    for (t = 0; t < M; t++) for (k = 0; k < 3; k++) {
      var i1 = A[t * 3 + k]; var i2 = A[t * 3 + (k + 1) % 3]; if (adj[t * 3 + k] >= 0 && i1 > i2) continue; if (memo[i1] === memo[i2]) continue;
      var higher = P[i1 * 3 + 2] >= P[i2 * 3 + 2] ? i1 : i2; var over = P[higher * 3 + 2]; rimOf(i1, higher, i2, over); rimOf(i2, higher, i1, over);
    }
    for (i = 0; i < n; i++) if (rim[i] && memo[i] >= 0 && sinks[memo[i]].kind === 'low') rimOf(i, i, -1, P[i * 3 + 2]);
    var ways = []; // from level ground: the corners with lower ground beside them
    regions.forEach(function (one2, r) {
      var had = byKey.get('f' + r); if (had === undefined) return; var open = false; ways[had] = []; var seen = new Set();
      one2.triangles.forEach(function (tr) { for (var j = 0; j < 3; j++) { var v = A[tr * 3 + j]; if (seen.has(v)) continue; seen.add(v); if (rim[v]) open = true; if (memo[v] !== had) { open = true; ways[had].push(v); push(node[ready(had)].heap, { z: P[v * 3 + 2], via: v, to: v }); } } });
      if (!open) sinks[had].kind = 'low';
    });
    for (i = 0; i < sinks.length; i++) ready(i);
    /** The lowest rim that still leads elsewhere. */
    var rimNow = function (it) { var heap = node[it].heap; while (heap.length) { var x = heap[0]; if (x.to < 0 || top(ready(memo[x.to])) !== it) return x; pop(heap); } return null; };
    if (FILL > 0) {
      var queue = []; var ask = function (it) {
        var from2 = node[it].bottom; if (!hollow(from2)) return;
        if (sinks[from2].kind === 'flat') { var goals = new Set(ways[from2].map(function (v) { return top(ready(memo[v])); })); goals.delete(it); if (goals.size !== 1) return; }
        var x = rimNow(it); if (x) { var deep = x.z - sinks[node[it].bottom].z; if (deep < FILL) push(queue, { z: deep, it: it, rim: x }); } };
      for (i = node.length - 1; i >= 0; i--) ask(i);
      for (;;) {
        // Level ground whose ways have come to meet since it was last asked.
        if (!queue.length) { for (i = 0; i < node.length; i++) if (root[i] === i && sinks[node[i].bottom].kind === 'flat') ask(i); if (!queue.length) break; }
        var job = pop(queue); var X = job.it; if (root[X] !== X) continue; var rimX = rimNow(X); if (!rimX || rimX !== job.rim) { ask(X); continue; }
        var Y = top(ready(rimX.to < 0 ? sink('c' + rimX.via, 'edge', P[rimX.via * 3], P[rimX.via * 3 + 1], P[rimX.via * 3 + 2]) : memo[rimX.to]));
        var bx2 = sinks[node[X].bottom]; var by2 = sinks[node[Y].bottom]; var made = node.length; var keepY = by2.kind !== 'low' || by2.z <= bx2.z; var big = node[X].heap; var small = node[Y].heap; if (big.length < small.length) { big = small; small = node[X].heap; }
        for (i = 0; i < small.length; i++) push(big, small[i]);
        node.push({ bottom: keepY ? node[Y].bottom : node[X].bottom, from: X, via: rimX.via, to: rimX.to, filled: node[X].filled + node[Y].filled + (bx2.kind === 'low' ? 1 : 0), crossed: node[X].crossed + node[Y].crossed + (bx2.kind === 'flat' ? 1 : 0), heap: big });
        root.push(made); parent.push(-1); root[X] = root[Y] = made; parent[X] = parent[Y] = made; node[X].heap = node[Y].heap = []; ask(made);
      }
    }

    // Each place the water ends in, the largest first.
    var area = new Map(); for (t = 0; t < M; t++) { var home = top(ready(ends[t])); area.set(home, (area.get(home) || 0) + size[t]); }
    var order = Array.from(area.keys()).sort(function (x, y) { return area.get(y) - area.get(x); }); var number = new Map(); order.forEach(function (it, j) { number.set(it, j); });
    var told = function (it) {
      var b2 = sinks[node[it].bottom]; var over2 = b2.kind === 'low' ? rimNow(it) : null;
      return { no: number.has(it) ? number.get(it) : -1, kind: b2.kind, at: [b2.x + o[0], b2.y + o[1], b2.z + o[2]], area: area.get(it) || 0, deep: over2 ? over2.z - b2.z : null, filled: node[it].filled, crossed: node[it].crossed };
    };
    var sums = { low: 0, edge: 0, flat: 0, lost: 0 }; order.forEach(function (it) { sums[sinks[node[it].bottom].kind] += area.get(it); });

    // A picture from above: whose water each point is, and how the ground is lit from the north-west.
    var x0 = Infinity; var y0 = Infinity; var x1 = -Infinity; var y1 = -Infinity; for (i = 0; i < M * 3; i++) { var pi = A[i] * 3; x0 = Math.min(x0, P[pi]); x1 = Math.max(x1, P[pi]); y0 = Math.min(y0, P[pi + 1]); y1 = Math.max(y1, P[pi + 1]); }
    var step = M ? Math.max(x1 - x0, y1 - y0) / (input.width || 800) : 1; var W = M ? Math.max(1, Math.ceil((x1 - x0) / step)) : 0; var H = M ? Math.max(1, Math.ceil((y1 - y0) / step)) : 0; var whose = new Int32Array(W * H).fill(-1); var light = new Uint8Array(W * H);
    for (t = 0; t < M; t++) {
      a = A[t * 3] * 3; b = A[t * 3 + 1] * 3; c = A[t * 3 + 2] * 3; var no = number.get(top(ready(ends[t]))); var sun = (0.7071 + 0.5 * S[t] * 2 * (DY[t] - DX[t]) * 0.7071) / Math.sqrt(1 + 4 * S[t] * S[t]); var shade = Math.round(255 * Math.max(0, Math.min(1, sun)));
      var c0 = Math.max(0, Math.floor((Math.min(P[a], P[b], P[c]) - x0) / step - 0.5)); var c1 = Math.min(W - 1, Math.ceil((Math.max(P[a], P[b], P[c]) - x0) / step)); var r0 = Math.max(0, Math.floor((y1 - Math.max(P[a + 1], P[b + 1], P[c + 1])) / step - 0.5)); var r1 = Math.min(H - 1, Math.ceil((y1 - Math.min(P[a + 1], P[b + 1], P[c + 1])) / step));
      for (var row = r0; row <= r1; row++) for (var col = c0; col <= c1; col++) {
        var px = x0 + (col + 0.5) * step; var py = y1 - (row + 0.5) * step;
        if ((P[b] - P[a]) * (py - P[a + 1]) - (P[b + 1] - P[a + 1]) * (px - P[a]) < -1e-9 || (P[c] - P[b]) * (py - P[b + 1]) - (P[c + 1] - P[b + 1]) * (px - P[b]) < -1e-9 || (P[a] - P[c]) * (py - P[c + 1]) - (P[a + 1] - P[c + 1]) * (px - P[c]) < -1e-9) continue;
        whose[row * W + col] = no; light[row * W + col] = shade;
      }
    }

    /** The way of the water from a place: {path: [x, y, z, filled][], length, drop, basin}, `filled` on the places reached over a filled hollow or level ground. */
    function from(px, py) {
      var x = px - o[0]; var y = py - o[1]; var found = -1; var highest = -Infinity;
      for (var tr = 0; tr < M; tr++) {
        var a2 = A[tr * 3] * 3; var b2 = A[tr * 3 + 1] * 3; var c2 = A[tr * 3 + 2] * 3;
        if ((x < P[a2] && x < P[b2] && x < P[c2]) || (x > P[a2] && x > P[b2] && x > P[c2]) || (y < P[a2 + 1] && y < P[b2 + 1] && y < P[c2 + 1])) continue;
        if ((P[b2] - P[a2]) * (y - P[a2 + 1]) - (P[b2 + 1] - P[a2 + 1]) * (x - P[a2]) < -1e-9 || (P[c2] - P[b2]) * (y - P[b2 + 1]) - (P[c2 + 1] - P[b2 + 1]) * (x - P[b2]) < -1e-9 || (P[a2] - P[c2]) * (y - P[c2 + 1]) - (P[a2 + 1] - P[c2 + 1]) * (x - P[c2]) < -1e-9) continue;
        var hz = heightIn(tr, x, y); if (hz > highest) { highest = hz; found = tr; }
      }
      if (found < 0) return null;
      var path = []; var hops = []; var last = follow(-1, found, x, y, path); var cur = ready(last); var start = cur;
      var jump = function (spot) { hops.push(path.length); path.push(spot); };
      while (parent[cur] >= 0) {
        var up = parent[cur]; if (node[up].from !== cur) { cur = up; continue; }
        var via = node[up].via; jump([P[via * 3], P[via * 3 + 1], P[via * 3 + 2]]);
        if (node[up].to < 0) { last = byKey.get('c' + via); cur = up; continue; }
        last = follow(node[up].to, -1, 0, 0, path); cur = ready(last);
      }
      var goal = node[cur].bottom; if (goal !== last && sinks[goal].kind === 'low') jump([sinks[goal].x, sinks[goal].y, sinks[goal].z]);
      var length = 0; for (var j = 1; j < path.length; j++) length += Math.sqrt((path[j][0] - path[j - 1][0]) * (path[j][0] - path[j - 1][0]) + (path[j][1] - path[j - 1][1]) * (path[j][1] - path[j - 1][1]));
      var jumped = new Set(hops); var basin = told(top(start)); var end = path[path.length - 1];
      return { path: path.map(function (s2, j2) { return [s2[0] + o[0], s2[1] + o[1], s2[2] + o[2], jumped.has(j2) ? 1 : 0]; }), length: length, drop: path[0][2] - end[2], end: [end[0] + o[0], end[1] + o[1], end[2] + o[2]], ends: sinks[goal].kind, basin: basin };
    }
    return { build: { basins: order.slice(0, 200).map(told), more: Math.max(0, order.length - 200), sums: sums, total: total, triangles: M, notes: { upright: upright, doubled: doubled }, picture: { width: W, height: H, step: step, x0: x0 + o[0], y1: y1 + o[1], whose: whose, light: light } }, at: from };
  }

  D.define('analysis/runoff-core', ['analysis/tin-core'], (tin) => ({
    /** @param {any} input as the core's, without weld */
    create: (input) => dataspatiumRunoffCore(Object.assign({ weld: tin.weld }, input)),
    source: `${tin.weld.toString()}\n${dataspatiumRunoffCore.toString()}`, name: 'dataspatiumRunoffCore', weld: 'dataspatiumTinWeld',
  }));
})();
