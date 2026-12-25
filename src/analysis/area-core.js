// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geometry of the measured areas (P-386), a function without outer references that analysis/area-measure runs in a worker of its
 * own and the tests call as it is. A storey's rooms, walls and stairs come as triangles (Z up, metres) and are drawn on a grid seen
 * from above; the areas are counted in its cells, so that walls between rooms, sloping ceilings and stair openings need no polygon
 * arithmetic. The measures are facts of SS 21054:2020 in the app's own words (underlag/matbegrepp): a floor counts where the room is
 * at least 1.90 m high over at least 0.60 m, and 0.60 m past that line; an inner wall to 0.30 m counts whole, a thicker one 0.15 m in
 * from each side. The temperature-controlled area (BFS 2026:9 1 kap. 5 §) has no rule of height, and counts inner walls, stair
 * openings and shafts whole (Boverket's impact assessment of BFS 2026:9, 5.2.3).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{storeys: Array<{name: string, rooms: Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>, warm: boolean, use: string, unit: string}>,
   *   walls: Array<{pos: ArrayLike<number>, ix: ArrayLike<number>, external: boolean|null}>, stairs: Array<{pos: ArrayLike<number>, ix: ArrayLike<number>}>}>, cells?: number, gross?: boolean, bands?: boolean, measures?: {high: number, wide: number, wall: number}}} input
   *   `measures`: those of the register (data/rulesets), else the same;
   *   `rooms`: the storey's inner rooms, `use` its area category or '', `unit` the dwelling or premises it belongs to; `cells`: at most so many per storey;
   *   `gross`: also the gross area without a rule of height, as the Danish, Finnish and Åland laws count it (data/floor-area-check): `full` to the
   *   outer walls' outside, `tall` the same where the room is at least 1.50 m high (BR18 § 455 stk. 5), `thick` what lies past 250 mm of an outer wall,
   *   with the rooms' lowest `floor` and highest `top` in metres;
   *   `bands`: each room's floor by its clear height (analysis/living-area): `full` from 2 m, `half` from 1 m, `low` under it, `stair` under a stair, `post` in columns and chimneys, `niche` in walls and in niches that do not count, `hole` where a stair comes up, with the storey's `posts`, `doors` and `slabs`
   *   that rises more than 0.6 m, which three risers do not, and `whole` without a rule of height
   * @returns {{storeys: Array<{name: string, cell: number, bta: number|null, bra: number, net: number, low: number, uses: Record<string, number>, warm: number, warmLow: number, voids: number}>,
   *   rooms: Array<{id: number, net: number, low: number}>}} m²; `low`: floor that is too low to count; `warmLow`: the part of `warm`
   *   that is; `voids`: surfaces enclosed by the storey with neither room, wall nor stair in them
   */
  function dataspatiumAreaCore(input) {
    var given = input.measures || { high: 1.9, wide: 0.6, wall: 0.15 }; var HIGH = given.high; var WIDE = given.wide; var HALF = given.wall; var OUTER = 0.7; var WARMWALL = 0.35; var FAR = 1e9;
    var most = input.cells || 1500000;
    var roomsOut = [];
    var storeys = input.storeys.map(function (st) {
      var x0 = Infinity; var y0 = Infinity; var x1 = -Infinity; var y1 = -Infinity;
      st.rooms.forEach(function (r) { for (var i = 0; i + 2 < r.pos.length; i += 3) { x0 = Math.min(x0, r.pos[i]); x1 = Math.max(x1, r.pos[i]); y0 = Math.min(y0, r.pos[i + 1]); y1 = Math.max(y1, r.pos[i + 1]); } });
      if (!(x1 > x0) || !(y1 > y0)) return { name: st.name, cell: 0, bta: null, bra: 0, net: 0, low: 0, uses: {}, warm: 0, warmLow: 0, voids: 0 };
      x0 -= 1; y0 -= 1; x1 += 1; y1 += 1;
      var cell = Math.max(0.02, Math.ceil(Math.sqrt((x1 - x0) * (y1 - y0) / most) * 1000) / 1000);
      // The grid is shifted against the model, so that an edge on a whole centimetre does not fall on the cells' centres.
      x0 -= cell * 0.37; y0 -= cell * 0.37;
      var W = Math.ceil((x1 - x0) / cell) + 1; var H = Math.ceil((y1 - y0) / cell) + 1; var N = W * H; var m2 = cell * cell;
      var mask = function () { return new Uint8Array(N); };
      var count = function (m) { var c = 0; for (var i = 0; i < N; i++) if (m[i]) c++; return c * m2; };
      var round = function (v) { return Math.round(v * 100) / 100; };

      /** Every cell whose centre a triangle covers, with the triangle's height there. */
      var draw = function (pos, ix, put) {
        for (var t = 0; t + 2 < ix.length; t += 3) {
          var a = ix[t] * 3; var b = ix[t + 1] * 3; var c = ix[t + 2] * 3;
          var ax = (pos[a] - x0) / cell - 0.5; var ay = (pos[a + 1] - y0) / cell - 0.5;
          var bx = (pos[b] - x0) / cell - 0.5; var by = (pos[b + 1] - y0) / cell - 0.5;
          var cx = (pos[c] - x0) / cell - 0.5; var cy = (pos[c + 1] - y0) / cell - 0.5;
          var d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
          if (Math.abs(d) < 1e-9) continue;
          var r0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 1e-7)); var r1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) + 1e-7));
          for (var y = r0; y <= r1; y++) {
            var from = -Infinity; var to = Infinity;
            // The row's cells inside the three edges.
            var edge = function (px, py, qx, qy) {
              var s = d > 0 ? 1 : -1; var k = -(qy - py) * s; var m = ((qx - px) * (y - py) + (qy - py) * px) * s;
              if (Math.abs(k) < 1e-12) { if (m < -1e-7) to = -Infinity; } else if (k > 0) from = Math.max(from, (-m) / k); else to = Math.min(to, (-m) / k);
            };
            edge(ax, ay, bx, by); edge(bx, by, cx, cy); edge(cx, cy, ax, ay);
            var c0 = Math.max(0, Math.ceil(from - 1e-7)); var c1 = Math.min(W - 1, Math.floor(to + 1e-7));
            for (var x = c0; x <= c1; x++) {
              var u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d; var v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d;
              put(y * W + x, pos[a + 2] + u * (pos[b + 2] - pos[a + 2]) + v * (pos[c + 2] - pos[a + 2]));
            }
          }
        }
      };
      /** The squared distance in cells from every cell to the nearest set one (Felzenszwalb and Huttenlocher's two passes). */
      var distance = function (m, inverse) {
        var f = new Float32Array(N); var longest = Math.max(W, H);
        for (var i = 0; i < N; i++) f[i] = (m[i] ? 1 : 0) !== (inverse ? 1 : 0) ? 0 : FAR;
        var g = new Float64Array(longest); var v = new Int32Array(longest); var z = new Float64Array(longest + 1);
        var line = function (start, step, n) {
          var k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
          for (var q = 0; q < n; q++) g[q] = f[start + q * step];
          for (q = 1; q < n; q++) {
            var s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
            while (s <= z[k]) { k--; s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
            k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
          }
          k = 0;
          for (q = 0; q < n; q++) { while (z[k + 1] < q) k++; f[start + q * step] = (q - v[k]) * (q - v[k]) + g[v[k]]; }
        };
        for (var x = 0; x < W; x++) line(x, W, H);
        for (var y = 0; y < H; y++) line(y * W, 1, W);
        return f;
      };
      /** The cells within a distance (metres) of a mask. */
      var grow = function (m, by) { var f = distance(m, false); var lim = Math.pow(by / cell + 1e-3, 2); var out = mask(); for (var i = 0; i < N; i++) if (f[i] <= lim) out[i] = 1; return out; };
      /** Grown and shrunk again: a gap between two parts up to twice the distance is filled, and no outer edge moves. */
      var close = function (m, by) { var g = grow(m, by); var f = distance(g, true); var lim = Math.pow(by / cell + 1e-3, 2); var out = mask(); for (var i = 0; i < N; i++) if (m[i] || f[i] > lim) out[i] = 1; return out; };

      // ---- the rooms: where each has its floor, and where it is high enough ----
      var mineOf = [];
      var room = new Int32Array(N); var ok = mask(); var warm = mask(); var floor = Infinity; var net = 0; var low = 0;
      var lo = new Float32Array(N); var hi = new Float32Array(N);
      st.rooms.forEach(function (r, n) {
        var cells = []; var here = mask();
        draw(r.pos, r.ix, function (at, h) { if (!here[at]) { here[at] = 1; cells.push(at); lo[at] = h; hi[at] = h; } else { if (h < lo[at]) lo[at] = h; if (h > hi[at]) hi[at] = h; } });
        var tall = mask(); var some = false; var all = true; var own = 0; var k; var i;
        for (k = 0; k < cells.length; k++) { i = cells[k]; if (lo[i] < floor) floor = lo[i]; if (hi[i] - lo[i] >= HIGH - 0.005) { tall[i] = 1; some = true; } else all = false; }
        var counts = all ? here : mask();
        if (some && !all) {
          // At least 0.60 m wide where it is high enough, then 0.60 m past that line.
          var f = distance(tall, true); var core = mask(); var lim = Math.pow(WIDE / 2 / cell - 1, 2); var wide = false;
          for (i = 0; i < N; i++) if (tall[i] && f[i] >= lim) { core[i] = 1; wide = true; }
          if (wide) {
            var near = grow(core, WIDE / 2 * 1.5); for (i = 0; i < N; i++) if (!tall[i]) near[i] = 0;
            counts = grow(near, WIDE);
          }
        }
        for (k = 0; k < cells.length; k++) {
          i = cells[k]; if (room[i]) continue;
          room[i] = n + 1; if (r.warm) warm[i] = 1;
          if (counts[i]) { ok[i] = 1; own++; }
        }
        var mine = 0; for (k = 0; k < cells.length; k++) if (room[cells[k]] === n + 1) mine++;
        net += own * m2; low += (mine - own) * m2; roomsOut.push({ id: r.id, net: round(own * m2), low: round((mine - own) * m2) });
        if (input.bands) mineOf.push({ out: roomsOut[roomsOut.length - 1], n: n + 1, cells: cells });
      });

      // ---- the walls and stairs at the storey's floor ----
      var walls = mask(); var outside = mask(); var stairs = mask();
      var crosses = function (b) { var a = Infinity; var z = -Infinity; for (var i = 2; i < b.pos.length; i += 3) { if (b.pos[i] < a) a = b.pos[i]; if (b.pos[i] > z) z = b.pos[i]; } return a < floor + 1.5 && z > floor + 0.3; };
      var drawn = 0;
      st.walls.forEach(function (w) { if (!crosses(w)) return; drawn++; draw(w.pos, w.ix, function (at) { walls[at] = 1; if (w.external === true) outside[at] = 1; }); });
      st.stairs.forEach(function (s) { if (crosses(s)) draw(s.pos, s.ix, function (at) { stairs[at] = 1; }); });

      if (mineOf.length) {
        var steps = mask();
        st.stairs.forEach(function (s) { var a = Infinity; var z = -Infinity; for (var i = 2; i < s.pos.length; i += 3) { a = Math.min(a, s.pos[i]); z = Math.max(z, s.pos[i]); } if (a < floor + 1.5 && z > floor + 0.6) draw(s.pos, s.ix, function (at) { steps[at] = 1; }); });
        // What § 3 of Germany's WoFlV leaves out beside the stairs: posts and chimneys, walls that stand in the room, niches, and the hole a stair comes up through.
        var span = function (b) { var a = Infinity; var z = -Infinity; for (var i = 2; i < b.pos.length; i += 3) { a = Math.min(a, b.pos[i]); z = Math.max(z, b.pos[i]); } return [a, z]; };
        var plan = function (b) { var sum = 0; for (var t = 0; t + 2 < b.ix.length; t += 3) { var p = b.ix[t] * 3; var q = b.ix[t + 1] * 3; var r = b.ix[t + 2] * 3; sum += Math.abs((b.pos[q] - b.pos[p]) * (b.pos[r + 1] - b.pos[p + 1]) - (b.pos[r] - b.pos[p]) * (b.pos[q + 1] - b.pos[p + 1])); } return sum / 4; };
        // Only what is higher than 1.50 m, and of columns and chimneys those larger than 0.1 m²: their own size, not the part of it in the room.
        var tallOne = function (b) { var h = span(b); return h[0] < floor + 1.5 && h[1] - Math.max(h[0], floor) > 1.5; };
        var posts = mask(); (st.posts || []).forEach(function (b) { if (tallOne(b) && plan(b) > 0.1) draw(b.pos, b.ix, function (at) { posts[at] = 1; }); });
        // Under each cell of a wall: how low the wall comes there. Over a door or a window only the wall above is met.
        var wallLow = new Float32Array(N); var within = mask();
        st.walls.forEach(function (b) { if (!b.post && tallOne(b)) draw(b.pos, b.ix, function (at, h) { if (!within[at] || h < wallLow[at]) wallLow[at] = h; within[at] = 1; }); });
        var gap = mask(); var doors = mask(); for (var g = 0; g < N; g++) if (within[g] && wallLow[g] > floor + 0.3) gap[g] = 1;
        (st.doors || []).forEach(function (b) { if (crosses(b)) draw(b.pos, b.ix, function (at) { if (gap[at]) doors[at] = 1; }); });
        // A niche is a door's when a door stands anywhere in the same opening.
        var spread = function (seeds, through) { var out = mask(); var list = []; var add = function (at) { if (through[at] && !out[at]) { out[at] = 1; list.push(at); } }; for (var i = 0; i < N; i++) if (seeds[i]) add(i); while (list.length) { var at = list.pop(); var c = at % W; if (c > 0) add(at - 1); if (c < W - 1) add(at + 1); if (at >= W) add(at - W); if (at < N - W) add(at + W); } return out; };
        doors = spread(doors, gap);
        // The hole for a stair from below: where the slabs that carry the storey lack a part, and a stair ends in it.
        var slab = mask(); var slabbed = false; (st.slabs || []).forEach(function (b) { var h = span(b); if (h[1] > floor - 0.4 && h[1] < floor + 0.1) { slabbed = true; draw(b.pos, b.ix, function (at) { slab[at] = 1; }); } });
        var hole = mask();
        if (slabbed) {
          var bare = mask(); var ends = mask(); for (g = 0; g < N; g++) if (room[g] && !slab[g]) bare[g] = 1;
          st.stairs.forEach(function (b) { var h = span(b); if (h[0] < floor - 1 && h[1] > floor - 0.6) draw(b.pos, b.ix, function (at) { ends[at] = 1; }); });
          hole = spread(ends, bare);
        }
        var clear = mask(); for (g = 0; g < N; g++) if (room[g] && !within[g]) clear[g] = 1;
        var away = distance(clear, false);
        // An opening that reaches the floor counts when it goes deeper than 0.13 m past the room beside it.
        var open = mask(); var far = mask(); for (g = 0; g < N; g++) if (room[g] && gap[g]) { open[g] = 1; if (Math.sqrt(away[g]) * cell > 0.13 + cell / 2) far[g] = 1; }
        var deep = spread(far, open);
        mineOf.forEach(function (m) {
          var b = { full: 0, half: 0, low: 0, stair: 0, post: 0, niche: 0, hole: 0, whole: 0 }; var own = Infinity; var floored = 0;
          m.cells.forEach(function (at) { if (room[at] !== m.n) return; if (lo[at] < own) own = lo[at]; if (slab[at]) floored++; });
          // A hole is one in a floor: a room without a slab under it has none that says so.
          var holes = floored > m.cells.length * 0.4;
          m.cells.forEach(function (at) {
            if (room[at] !== m.n) return; b.whole++;
            if (steps[at]) { b.stair++; return; } if (holes && hole[at]) { b.hole++; return; } if (posts[at]) { b.post++; return; }
            var h = hi[at] - lo[at] + 0.005;
            if (within[at]) {
              if (!gap[at] || doors[at] || lo[at] > own + 0.05) { b.niche++; return; }
              h = Math.min(h, wallLow[at] - lo[at] + 0.005);
              if (!deep[at]) { b.niche++; return; }
            }
            if (h >= 2) b.full++; else if (h >= 1) b.half++; else b.low++;
          });
          Object.keys(b).forEach(function (k) { b[k] = round(b[k] * m2); }); m.out.bands = b;
        });
      }

      // ---- what the storey encloses: what cannot be reached from the grid's edge past rooms and walls ----
      var shell = mask(); for (var i = 0; i < N; i++) if (room[i] || walls[i]) shell[i] = 1;
      shell = close(shell, HALF);
      var free = mask(); var stack = [];
      var push = function (at) { if (!free[at] && !shell[at]) { free[at] = 1; stack.push(at); } };
      for (var x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
      for (var y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
      while (stack.length) { var at = stack.pop(); var c = at % W; if (c > 0) push(at - 1); if (c < W - 1) push(at + 1); if (at >= W) push(at - W); if (at < N - W) push(at + W); }

      /** An area to its enclosing parts' inside: the rooms, the inner walls between them and the stairs in it. */
      var inside = function (m, thin) {
        var closed = close(m, thin); var out = mask(); var i;
        var wide = null; var near = null;
        if (drawn && thin === HALF) { wide = close(m, 0.5); near = grow(m, HALF); }
        for (i = 0; i < N; i++) {
          if (m[i]) out[i] = 1;
          else if (room[i] || outside[i]) continue;
          else if (closed[i] && (thin === HALF || walls[i] || !free[i])) out[i] = 1;
          else if (wide && wide[i] && near[i] && walls[i]) out[i] = 1;
        }
        return out;
      };
      var withStairs = function (m) { var near = close(m, 1.5); for (var i = 0; i < N; i++) if (stairs[i] && !room[i] && !free[i] && !walls[i] && near[i]) m[i] = 1; return m; };

      var bra = withStairs(inside(ok, HALF));
      var bta = null;
      if (drawn) {
        var reach = grow(bra, OUTER); var gross = mask();
        for (i = 0; i < N; i++) if (bra[i] || (walls[i] && reach[i])) gross[i] = 1;
        bta = round(count(gross));
      }
      var anyWarm = false; for (i = 0; i < N && !anyWarm; i++) if (warm[i]) anyWarm = true;
      var temp = anyWarm ? withStairs(inside(warm, WARMWALL)) : mask();
      var warmLow = 0; for (i = 0; i < N; i++) if (warm[i] && !ok[i]) warmLow++;

      // ---- the uses, dwelling by dwelling: a wall between two uses is the sidofunction's, a wall between two units nobody's ----
      var uses = {}; var units = {};
      st.rooms.forEach(function (r) { if (r.use) { units[r.unit] = units[r.unit] || {}; units[r.unit][r.use] = 1; } });
      Object.keys(units).forEach(function (unit) {
        var pick = function (want) { var m = mask(); for (var i = 0; i < N; i++) { var r = room[i] ? st.rooms[room[i] - 1] : null; if (r && ok[i] && r.unit === unit && want(r.use)) m[i] = 1; } return m; };
        var whole = units[unit];
        Object.keys(whole).forEach(function (use) {
          var sum;
          if (use === 'BIA' && whole.BOA) sum = count(inside(pick(function (u) { return u === 'BOA' || u === 'BIA'; }), HALF)) - count(inside(pick(function (u) { return u === 'BOA'; }), HALF));
          else sum = count(inside(pick(function (u) { return u === use; }), HALF));
          uses[use] = (uses[use] || 0) + sum;
        });
      });
      Object.keys(uses).forEach(function (u) { uses[u] = round(uses[u]); });
      var more = {};
      if (input.gross) {
        var every = mask(); var high = mask(); var top = -Infinity;
        for (i = 0; i < N; i++) if (room[i]) { every[i] = 1; if (hi[i] - lo[i] >= 1.495) high[i] = 1; if (hi[i] > top) top = hi[i]; }
        var enclosed = null;
        var whole150 = function (m) {
          var inner = withStairs(inside(m, HALF)); var by = grow(inner, OUTER); var out = mask();
          for (var i = 0; i < N; i++) if (inner[i] || (walls[i] && by[i])) out[i] = 1;
          enclosed = enclosed || inner; return out;
        };
        var full = whole150(every); var tall150 = whole150(high); var past = 0; var quarter = grow(enclosed, 0.25);
        for (i = 0; i < N; i++) if (full[i] && !quarter[i] && outside[i]) past++;
        more = { full: drawn ? round(count(full)) : null, tall: drawn ? round(count(tall150)) : null, thick: round(past * m2), floor: floor, top: top };
      }
      var voids = 0; for (i = 0; i < N; i++) if (!free[i] && !shell[i] && !stairs[i]) voids++;
      return Object.assign(more, { name: st.name, cell: cell, bta: bta, bra: round(count(bra)), net: round(net), low: round(low), uses: uses, warm: round(count(temp)), warmLow: round(warmLow * m2), voids: round(voids * m2) });
    });
    return { storeys: storeys, rooms: roomsOut };
  }

  D.define('analysis/area-core', [], () => ({ dataspatiumAreaCore, source: dataspatiumAreaCore.toString() }));
})();
