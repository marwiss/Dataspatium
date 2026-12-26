// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geometry of the design checks (P-404), a function without outer references that analysis/design-checks runs in a worker of its
 * own and the tests call as it is. It gets a model's rooms, doors, stairs, floors and guards as triangles (Z up, metres) and tells
 * what a person should look at: a room without a way in, a door that stands at no room, a storey, room or stair that nothing leads
 * to, an edge one can fall from without a guard, what stands where a door swings or in front of it,
 * how the ground meets the outer walls, how much of a beam's end rests on what carries it, an outer wall that ends below the roof over it,
 * a room with nothing over it, and two rooms on top of each other with no floor between. It measures the model; whether a finding is a fault is for a person to judge.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{id: number, kind: 'room'|'door'|'opening'|'stair'|'lift'|'floor'|'guard'|'wall'|'ground'|'roof'|'column'|'thing'|'base'|'beam', group?: number, storey?: string, swing?: any,
   *   external?: boolean|null, pos: ArrayLike<number>, ix: ArrayLike<number>}>, fall?: number, guard?: number, front?: number, buried?: number, hang?: number, toward?: number, bearing?: number, only?: string}} input `only`: 'ways'
   *   gives {ways: [{type, id, rooms, ext}]}, how the rooms hang together, and no findings; `group`: the
   *   stair a flight belongs to; `external`: a door's or a wall's IsExternal, or a room outside; `swing`:
   *   a door's frame, {at, along} in plan (x across the opening, opening toward +y) and its leaves {hinge, share, sides}; front: the free
   *   depth asked for before a door, 0 for none; buried, hang, toward: how far the ground may stand above the floor, lie below the wall and
   *   rise in the first metre away from it; bearing: the shortest length a beam's end shall rest, 0 for not tried
   * @returns {{findings: Record<string, any[]>, rooms: number, doors: number, stairs: number, floors: number, entrances: number}}
   *   findings D01–D09, each {id, detail, storey?, length?, fall?, point?, others?, parts?}; unswung: hinged or unknown doors whose swing is not known;
   *   outer: the outer walls whose ground was read; beams: those counted
   */
  function dataspatiumDesignCore(input) {
    var FALL = input.fall > 0 ? input.fall : 0.5; var GUARD = input.guard > 0 ? input.guard : 0.9;
    var CELL = 2; var STEP = 0.25; var REACH = 0.5; var OUT = 0.3;
    var findings = { D01: [], D02: [], D03: [], D04: [], D05: [], D06: [], D07: [], D08: [], D09: [], D11: [], D12: [], D13: [], D14: [] };
    var items = input.items.filter(function (it) { return it.ix.length >= 3; });
    if (!items.length && input.only === 'ways') return { ways: [] };
    if (!items.length) return { findings: findings, rooms: 0, doors: 0, stairs: 0, floors: 0, entrances: 0, unswung: 0, outer: 0, beams: 0, roofs: 0, covered: 0, stacked: 0 };
    var o = [items[0].pos[0], items[0].pos[1], items[0].pos[2]];

    // ---- the triangles, moved near the origin and found by where they lie in plan ----
    var tris = [];
    var els = items.map(function (it, n) {
      var el = { n: n, id: it.id, kind: it.kind, group: it.group || it.id, storey: it.storey || '', external: it.external, swing: it.swing || null, lo: Infinity, hi: -Infinity, box: [Infinity, Infinity, -Infinity, -Infinity], up: [], area: 0, tris: [] };
      for (var i = 0; i + 2 < it.ix.length; i += 3) {
        var p = [];
        for (var k = 0; k < 3; k++) {
          var at = it.ix[i + k] * 3; var q = [it.pos[at] - o[0], it.pos[at + 1] - o[1], it.pos[at + 2] - o[2]];
          p.push(q);
          if (q[2] < el.lo) el.lo = q[2]; if (q[2] > el.hi) el.hi = q[2];
          if (q[0] < el.box[0]) el.box[0] = q[0]; if (q[1] < el.box[1]) el.box[1] = q[1]; if (q[0] > el.box[2]) el.box[2] = q[0]; if (q[1] > el.box[3]) el.box[3] = q[1];
        }
        var ux = p[1][0] - p[0][0]; var uy = p[1][1] - p[0][1]; var uz = p[1][2] - p[0][2]; var vx = p[2][0] - p[0][0]; var vy = p[2][1] - p[0][1]; var vz = p[2][2] - p[0][2];
        var nx = uy * vz - uz * vy; var ny = uz * vx - ux * vz; var nz = ux * vy - uy * vx; var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(len > 1e-9)) continue;
        var t = { p: p, el: n, up: nz / len, lo: Math.min(p[0][2], p[1][2], p[2][2]), hi: Math.max(p[0][2], p[1][2], p[2][2]) };
        el.tris.push(tris.length); tris.push(t);
        // A railing that is part of a stair's form is narrow: nothing to walk on, but its balusters guard the edge.
        t.rail = it.kind === 'stair' && len / Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) < 0.08;
        if (t.rail) t.up = 0;
        if (!(t.up > 0.7)) continue;
        el.up.push(t); el.area += nz / 2;
      }
      return el;
    });
    var grid = function (want) {
      var cells = new Map();
      tris.forEach(function (t, i) {
        if (!want(t, els[t.el])) return;
        var x0 = Math.floor(Math.min(t.p[0][0], t.p[1][0], t.p[2][0]) / CELL); var x1 = Math.floor(Math.max(t.p[0][0], t.p[1][0], t.p[2][0]) / CELL);
        var y0 = Math.floor(Math.min(t.p[0][1], t.p[1][1], t.p[2][1]) / CELL); var y1 = Math.floor(Math.max(t.p[0][1], t.p[1][1], t.p[2][1]) / CELL);
        for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) { var key = x + ',' + y; var l = cells.get(key); if (!l) { l = []; cells.set(key, l); } l.push(i); }
      });
      return cells;
    };
    var NONE = [];
    /** The triangles of a grid within r of a point in plan (each may come more than once when r reaches over a cell's edge). */
    var near = function (cells, x, y, r, fn) {
      var x0 = Math.floor((x - r) / CELL); var x1 = Math.floor((x + r) / CELL); var y0 = Math.floor((y - r) / CELL); var y1 = Math.floor((y + r) / CELL);
      for (var i = x0; i <= x1; i++) for (var j = y0; j <= y1; j++) { var l = cells.get(i + ',' + j) || NONE; for (var k = 0; k < l.length; k++) fn(tris[l[k]]); }
    };
    var side = function (a, b, x, y) { return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); };
    var inside = function (p, x, y) {
      var a = side(p[0], p[1], x, y); var b = side(p[1], p[2], x, y); var c = side(p[2], p[0], x, y); var e = 1e-9;
      if (Math.abs(side(p[0], p[1], p[2][0], p[2][1])) < 1e-9) return false;
      return (a >= -e && b >= -e && c >= -e) || (a <= e && b <= e && c <= e);
    };
    var toSegment = function (a, b, x, y) {
      var dx = b[0] - a[0]; var dy = b[1] - a[1]; var l = dx * dx + dy * dy;
      var s = l > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
      return Math.hypot(x - a[0] - s * dx, y - a[1] - s * dy);
    };
    var toTriangle = function (p, x, y) { return inside(p, x, y) ? 0 : Math.min(toSegment(p[0], p[1], x, y), toSegment(p[1], p[2], x, y), toSegment(p[2], p[0], x, y)); };

    // ---- rooms ----
    var rooms = els.filter(function (e) { return e.kind === 'room' && e.up.length; });
    var roomGrid = grid(function (t, e) { return e.kind === 'room' && t.up > 0.7; });
    /** The room at a point, the smallest when rooms lie in each other; null for none. */
    var roomAt = function (x, y, z) {
      var best = null;
      near(roomGrid, x, y, 0, function (t) {
        var e = els[t.el];
        if (z < e.lo - 0.05 || z > e.hi + 0.05 || (best && best.area <= e.area) || !inside(t.p, x, y)) return;
        best = e;
      });
      return best;
    };
    var solids = grid(function (t, e) { return e.kind === 'wall'; });
    var walled = function (x, y, z) {
      var hit = false;
      near(solids, x, y, 0, function (t) { var e = els[t.el]; if (!hit && z > e.lo && z < e.hi && toTriangle(t.p, x, y) < 0.02) hit = true; });
      return hit;
    };
    /** The highest walking surface at a point that is not above z; null for none. */
    var surfaces = grid(function (t, e) { return t.up > 0.7 && (e.kind === 'floor' || e.kind === 'stair' || e.kind === 'ground' || e.kind === 'roof'); });
    var supportAt = function (x, y, z, only) {
      var best = null;
      near(surfaces, x, y, 0, function (t) {
        if (only && els[t.el].kind !== only) return;
        if (t.lo > z || !inside(t.p, x, y)) return;
        var p = t.p; var d = side(p[0], p[1], p[2][0], p[2][1]);
        var h = (side(p[1], p[2], x, y) * p[0][2] + side(p[2], p[0], x, y) * p[1][2] + side(p[0], p[1], x, y) * p[2][2]) / d;
        if (h <= z && (best === null || h > best)) best = h;
      });
      return best;
    };

    // ---- the ways between the rooms ----
    var linked = new Map(); var ways = new Map();
    rooms.forEach(function (r) { ways.set(r.n, new Set()); });
    var joins = []; var idOf = function (r) { return r.id; };
    var joinRooms = function (list, type, id, ext) { joins.push({ type: type, id: id || null, rooms: list.map(idOf), ext: ext === undefined ? null : ext }); list.forEach(function (a) { linked.set(a.n, true); list.forEach(function (b) { if (a !== b) ways.get(a.n).add(b.n); }); }); };
    /** The rooms on the two sides of something flat that stands up: a door or an opening, along its thin direction. */
    var sidesOf = function (e) {
      var sx = 0; var sy = 0; var n = 0; var pts = [];
      e.tris.forEach(function (i) { tris[i].p.forEach(function (p) { pts.push(p); sx += p[0]; sy += p[1]; n++; }); });
      sx /= n; sy /= n;
      var xx = 0; var yy = 0; var xy = 0;
      pts.forEach(function (p) { var a = p[0] - sx; var b = p[1] - sy; xx += a * a; yy += b * b; xy += a * b; });
      var ang = 0.5 * Math.atan2(2 * xy, xx - yy); var ax = [Math.cos(ang), Math.sin(ang)]; var no = [-ax[1], ax[0]];
      var a0 = Infinity; var a1 = -Infinity; var n0 = Infinity; var n1 = -Infinity;
      pts.forEach(function (p) { var a = (p[0] - sx) * ax[0] + (p[1] - sy) * ax[1]; var b = (p[0] - sx) * no[0] + (p[1] - sy) * no[1]; a0 = Math.min(a0, a); a1 = Math.max(a1, a); n0 = Math.min(n0, b); n1 = Math.max(n1, b); });
      var out = { room: [null, null], point: [null, null], z: e.lo };
      [1, -1].forEach(function (s, k) {
        for (var d = 0.1; d <= 0.81 && !out.room[k]; d += 0.1) {
          for (var w = 0; w < 3 && !out.room[k]; w++) {
            var a = (a0 + a1) / 2 + [0, 0.25, -0.25][w] * (a1 - a0); var b = (s > 0 ? n1 : n0) + s * d;
            var x = sx + ax[0] * a + no[0] * b; var y = sy + ax[1] * a + no[1] * b;
            out.point[k] = [x, y];
            var r = roomAt(x, y, e.lo + 1);
            // The room the door's own thickness still stands in is not the other side's.
            if (r && r !== out.room[1 - k]) out.room[k] = r; else if (r) break;
          }
        }
      });
      return out;
    };
    var doors = els.filter(function (e) { return e.kind === 'door'; });
    var outer = [];
    doors.concat(els.filter(function (e) { return e.kind === 'opening' && e.hi - e.lo >= 1.8; })).forEach(function (e) {
      var s = sidesOf(e); var got = s.room.filter(Boolean);
      joinRooms(got, e.kind, e.id, e.external);
      if (e.kind === 'opening') return;
      // A door out of the building, or to a room that is outside: from there one comes in.
      var open = s.room.findIndex(function (r) { return !r || r.external; });
      var inner = s.room.filter(function (r) { return r && !r.external; });
      if (inner.length === 1 && open >= 0 && e.external !== false) outer.push({ door: e, room: inner[0], at: s.point[open] });
      if (!rooms.length) return;
      var level = rooms.some(function (r) { return e.lo + 1 > r.lo && e.lo + 1 < r.hi; });
      if (!got.length && level) findings.D02.push({ id: e.id, detail: 'none', storey: e.storey });
      else if (got.length === 1 && e.external === false && !got[0].external) findings.D02.push({ id: e.id, detail: 'oneside', storey: e.storey });
    });
    // Rooms that meet with no wall between them, for at least a passage's width.
    rooms.forEach(function (r) {
      var meet = new Map();
      rim(r.up, 0.05).forEach(function (s) {
        var q = roomAt(s.x + s.nx * 0.05, s.y + s.ny * 0.05, r.lo + 1);
        if (!q || q === r || walled(s.x, s.y, r.lo + 1)) return;
        meet.set(q.n, (meet.get(q.n) || 0) + s.length);
      });
      meet.forEach(function (length, n) { if (length >= 0.7) joinRooms([r, els[n]], 'open'); });
    });
    /** Points along the edges that only one of the triangles has, with the direction out and the length each stands for. */
    function rim(list, eps) {
      var edges = new Map(); var name = function (p) { return Math.round(p[0] / 0.001) + ',' + Math.round(p[1] / 0.001) + (eps ? '' : ',' + Math.round(p[2] / 0.01)); };
      list.forEach(function (t) {
        for (var k = 0; k < 3; k++) {
          var a = t.p[k]; var b = t.p[(k + 1) % 3]; var na = name(a); var nb = name(b);
          if (na === nb) continue;
          var key = na < nb ? na + '|' + nb : nb + '|' + na; var had = edges.get(key);
          if (had) had.n++; else edges.set(key, { n: 1, a: a, b: b, c: t.p[(k + 2) % 3], t: t });
        }
      });
      var out = [];
      edges.forEach(function (e) {
        if (e.n > 1) return;
        var dx = e.b[0] - e.a[0]; var dy = e.b[1] - e.a[1]; var l = Math.hypot(dx, dy);
        if (l < 0.01) return;
        var nx = dy / l; var ny = -dx / l;
        if ((e.c[0] - e.a[0]) * nx + (e.c[1] - e.a[1]) * ny > 0) { nx = -nx; ny = -ny; }
        var parts = Math.max(1, Math.ceil(l / STEP));
        for (var i = 0; i < parts; i++) { var s = (i + 0.5) / parts; out.push({ x: e.a[0] + s * dx, y: e.a[1] + s * dy, z: e.a[2] + s * (e.b[2] - e.a[2]), nx: nx, ny: ny, length: l / parts }); }
      });
      return out;
    }

    // ---- stairs, ramps and lifts ----
    var stairs = new Map();
    els.forEach(function (e) { if (e.kind === 'stair' && e.up.length) { var l = stairs.get(e.group); if (!l) { l = []; stairs.set(e.group, l); } l.push(e); } });
    /** The rooms that some points of a stair stand in, or, when none does, the rooms beside them with no wall between. */
    var contacts = function (pts, z) {
      var got = new Set();
      pts.forEach(function (p) { var r = roomAt(p[0], p[1], z + 1); if (r) got.add(r); });
      if (!got.size) pts.forEach(function (p) {
        for (var k = 0; k < 8; k++) for (var d = 0.1; d < 0.75; d += 0.1) {
          var x = p[0] + Math.cos(k * Math.PI / 4) * d; var y = p[1] + Math.sin(k * Math.PI / 4) * d;
          if (walled(x, y, z + 1)) break;
          var r = roomAt(x, y, z + 1); if (r) { got.add(r); break; }
        }
      });
      return Array.from(got);
    };
    var ends = function (e, top) {
      var level = top ? Math.max.apply(null, e.up.map(function (t) { return t.hi; })) : Math.min.apply(null, e.up.map(function (t) { return t.lo; }));
      var pts = [];
      e.up.forEach(function (t) { if (top ? t.hi < level - 0.05 : t.lo > level + 0.05) return; pts.push([(t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3, (t.p[0][1] + t.p[1][1] + t.p[2][1]) / 3]); if (pts.length < 40) t.p.forEach(function (p) { pts.push(p); }); });
      return { z: level, pts: pts.slice(0, 60) };
    };
    /** Does a floor or the ground meet the end of a stair, at most a high step away? */
    var landing = function (end) {
      return end.pts.some(function (p) {
        for (var k = -1; k < 8; k++) {
          var x = p[0] + (k < 0 ? 0 : Math.cos(k * Math.PI / 4) * 0.5); var y = p[1] + (k < 0 ? 0 : Math.sin(k * Math.PI / 4) * 0.5);
          var a = supportAt(x, y, end.z + 0.3, 'floor'); var b = supportAt(x, y, end.z + 0.3, 'ground');
          if ((a !== null && a > end.z - 0.3) || (b !== null && b > end.z - 0.3)) return true;
        }
        return false;
      });
    };
    var flights = [];
    stairs.forEach(function (parts, group) {
      var met = new Set(); var low = null; var high = null; var whole = parts[0];
      parts.forEach(function (e) {
        var foot = ends(e, false); var head = ends(e, true);
        foot.rooms = contacts(foot.pts, foot.z); head.rooms = contacts(head.pts, head.z);
        foot.rooms.concat(head.rooms).forEach(function (r) { met.add(r); });
        if (!low || foot.z < low.z) low = foot;
        if (!high || head.z > high.z) high = head;
      });
      joinRooms(Array.from(met), 'stair', group);
      flights.push({ top: high.z, id: group, storey: whole.storey, met: Array.from(met), foot: low.rooms.length > 0 || landing(low), head: high.rooms.length > 0 || landing(high) });
    });
    els.forEach(function (e) {
      if (e.kind !== 'lift') return;
      var met = new Set(); var cx = (e.box[0] + e.box[2]) / 2; var cy = (e.box[1] + e.box[3]) / 2; var hx = (e.box[2] - e.box[0]) / 2; var hy = (e.box[3] - e.box[1]) / 2;
      var pts = [[cx, cy]]; for (var d = 0.2; d <= 0.81; d += 0.2) pts.push([cx + hx + d, cy], [cx - hx - d, cy], [cx, cy + hy + d], [cx, cy - hy - d]);
      rooms.forEach(function (r) { if (r.lo + 1 < e.lo || r.lo + 1 > e.hi) return; pts.forEach(function (p) { var q = roomAt(p[0], p[1], r.lo + 1); if (q) met.add(q); }); });
      joinRooms(Array.from(met), 'lift', e.id);
    });

    // The ways alone, for the graph of the rooms (data/derived-graph).
    if (input.only === 'ways') return { ways: joins };

    // ---- what one can reach from outside ----
    /**
     * The parts of a room that a wall cuts off with no way in (P-3068): the room's floor in squares, without those a wall stands on, and of each part whether a door,
     * an opening, a stair, a lift or an open side to another room leads there. A wall that ends below a door's height divides nothing.
     * @returns {{size: number, at: number[]}[]} square metres and a point of each
     */
    var cutOff = function (r) {
      var z = Math.min(r.lo + 1.9, r.hi - 0.1); var IN = 0.2; var LEAST_PART = 1;
      if (!els.some(function (e) { return e.kind === 'wall' && e.lo < z && e.hi > z && e.box[0] < r.box[2] - IN && e.box[2] > r.box[0] + IN && e.box[1] < r.box[3] - IN && e.box[3] > r.box[1] + IN; })) return [];
      var w = r.box[2] - r.box[0]; var d = r.box[3] - r.box[1]; var step = Math.max(0.1, Math.sqrt(w * d) / 200); var nx = Math.ceil(w / step); var ny = Math.ceil(d / step);
      var part = new Int32Array(nx * ny).fill(-1); var parts = []; var i;
      var own = r.up.map(function (t) { return t.p; });
      for (i = 0; i < part.length; i++) {
        var x = r.box[0] + (i % nx + 0.5) * step; var y = r.box[1] + (Math.floor(i / nx) + 0.5) * step;
        if (own.some(function (p) { return inside(p, x, y); }) && !walled(x, y, z)) part[i] = -2;
      }
      for (i = 0; i < part.length; i++) {
        if (part[i] !== -2) continue;
        var n = parts.length; var queue = [i]; var size = 0; part[i] = n;
        while (queue.length) {
          var c = queue.pop(); var cx = c % nx; size++;
          [cx > 0 ? c - 1 : -1, cx < nx - 1 ? c + 1 : -1, c - nx, c + nx].forEach(function (q) { if (q >= 0 && q < part.length && part[q] === -2) { part[q] = n; queue.push(q); } });
        }
        parts.push({ size: size * step * step, at: [r.box[0] + (i % nx + 0.5) * step, r.box[1] + (Math.floor(i / nx) + 0.5) * step], way: 0 });
      }
      if (parts.filter(function (p) { return p.size >= LEAST_PART; }).length < 2) return [];
      /** The part at a point or beside it. */
      var partAt = function (x, y) {
        for (var k = 0; k * step <= 0.4; k++) for (var a = -k; a <= k; a++) for (var b = -k; b <= k; b++) {
          if (Math.max(Math.abs(a), Math.abs(b)) !== k) continue;
          var cx = Math.floor((x - r.box[0]) / step) + a; var cy = Math.floor((y - r.box[1]) / step) + b;
          if (cx >= 0 && cy >= 0 && cx < nx && cy < ny && part[cy * nx + cx] >= 0) return parts[part[cy * nx + cx]];
        }
        return null;
      };
      var way = function (x, y, much) { var p = partAt(x, y); if (p) p.way += much; };
      doors.concat(els.filter(function (e) { return e.kind === 'opening' && e.hi - e.lo >= 1.8; })).forEach(function (e) {
        if (e.hi < r.lo || e.lo > r.hi || e.box[0] > r.box[2] + 1 || e.box[2] < r.box[0] - 1 || e.box[1] > r.box[3] + 1 || e.box[3] < r.box[1] - 1) return;
        // A door between two parts of the same room leads into both.
        sidesOf(e).point.forEach(function (p) { if (p && roomAt(p[0], p[1], e.lo + 1) === r) way(p[0], p[1], 1); });
      });
      rim(r.up, 0.05).forEach(function (s) {
        var q = roomAt(s.x + s.nx * 0.05, s.y + s.ny * 0.05, r.lo + 1);
        if (q && q !== r && !walled(s.x, s.y, r.lo + 1)) way(s.x - s.nx * step, s.y - s.ny * step, s.length / 0.7);
      });
      els.forEach(function (e) {
        if ((e.kind !== 'stair' && e.kind !== 'lift') || e.hi < r.lo - 0.5 || e.lo > r.hi) return;
        for (var x = e.box[0]; x <= e.box[2]; x += 0.3) for (var y = e.box[1]; y <= e.box[3]; y += 0.3) way(x, y, 1);
      });
      return parts.filter(function (p) { return p.size >= LEAST_PART && p.way < 1; });
    };
    rooms.forEach(function (r) {
      if (r.external) return;
      if (!linked.has(r.n)) findings.D01.push({ id: r.id, detail: '', storey: r.storey });
      else cutOff(r).forEach(function (p) { findings.D01.push({ id: r.id, detail: 'part', storey: r.storey, amount: Math.round(p.size * 10) / 10 }); });
    });
    var ground = function (w) { return w.at ? supportAt(w.at[0], w.at[1], w.door.lo + 0.6, 'ground') : null; };
    var lowest = Math.min.apply(null, outer.map(function (w) { return w.door.lo; }).concat(Infinity));
    var entrances = outer.filter(function (w) { var g = ground(w); return g !== null ? w.door.lo - g < 0.6 : w.door.lo < lowest + 1.5; });
    var reached = new Set(); var queue = entrances.map(function (w) { return w.room.n; });
    while (queue.length) { var n = queue.pop(); if (reached.has(n)) continue; reached.add(n); ways.get(n).forEach(function (m) { if (!reached.has(m)) queue.push(m); }); }
    // How each room is come to, and through which rooms one has to go, the nearest last, for what a change does to it (analysis/room-reach).
    if (input.only === 'reach') {
      var walk = function (without) {
        var far = new Map(); var line = []; entrances.forEach(function (w) { var k = w.room.n; if (k !== without && !far.has(k)) { far.set(k, 0); line.push(k); } });
        for (var i = 0; i < line.length; i++) ways.get(line[i]).forEach(function (m) { if (m !== without && !far.has(m)) { far.set(m, far.get(line[i]) + 1); line.push(m); } });
        return far;
      };
      var all = walk(-1); var through = new Map(); var order = Array.from(all.keys());
      if (order.length <= 1500) order.forEach(function (k) { if (els[k].external) return; var rest = walk(k); order.forEach(function (m) { if (m !== k && !rest.has(m)) { if (!through.has(m)) through.set(m, []); through.get(m).push(k); } }); });
      return { entrances: entrances.length, rooms: rooms.filter(function (r) { return !r.external; }).map(function (r) { return { id: r.id, storey: r.storey, way: !linked.has(r.n) ? 'shut' : entrances.length && !reached.has(r.n) ? 'cut' : 'ok', through: (through.get(r.n) || []).map(function (k) { return els[k].id; }) }; }) };
    }
    var byStorey = new Map();
    rooms.forEach(function (r) { if (r.external) return; var l = byStorey.get(r.storey); if (!l) { l = []; byStorey.set(r.storey, l); } l.push(r); });
    /** Whether a storey's rooms lie over another storey's with no stair, ramp or lift up to them and no way to them on the level: so also where its rooms have no doors, or the model no door from outside (P-3068). */
    var apart = function (list, storey) {
      var own = function (n) { return els[n].storey === storey; }; var other = function (r) { return !r.external && r.storey !== storey; };
      if (list.some(function (r) { return Array.from(ways.get(r.n)).some(function (n) { return !own(n); }); })) return false;
      if (flights.some(function (f) { return f.head && list.some(function (r) { return Math.abs(f.top - r.lo) < 0.5; }); })) return false;
      return rooms.some(function (q) { return other(q) && list.some(function (r) { return q.hi < r.lo + 0.3 && q.box[0] < r.box[2] && q.box[2] > r.box[0] && q.box[1] < r.box[3] && q.box[3] > r.box[1]; }); });
    };
    if (!entrances.length) byStorey.forEach(function (list, storey) { if (storey && apart(list, storey)) findings.D03.push({ id: null, storey: storey, detail: '', rooms: list.map(function (r) { return r.id; }) }); });
    if (entrances.length) {
      byStorey.forEach(function (list, storey) {
        var out = list.filter(function (r) { return linked.has(r.n) && !reached.has(r.n); });
        if (storey && (out.length || apart(list, storey)) && !list.some(function (r) { return reached.has(r.n); })) findings.D03.push({ id: null, storey: storey, detail: '', rooms: list.map(function (r) { return r.id; }) });
        else out.forEach(function (r) { findings.D04.push({ id: r.id, detail: '', storey: storey }); });
      });
    }
    flights.forEach(function (f) {
      var detail = !f.foot && !f.head ? 'both' : !f.foot ? 'foot' : !f.head ? 'head' : entrances.length && f.met.length && !f.met.some(function (r) { return reached.has(r.n); }) ? 'unreached' : '';
      if (detail) findings.D05.push({ id: f.id, detail: detail, storey: f.storey });
    });

    // ---- edges to fall from ----
    var guards = grid(function (t, e) { return e.kind === 'wall' || e.kind === 'guard' || e.kind === 'door' || t.rail; });
    var base = Infinity;
    els.forEach(function (e) { if (e.kind === 'floor' || e.kind === 'ground') e.up.forEach(function (t) { base = Math.min(base, t.lo); }); });
    var guarded = function (x, y, z) {
      var lo = new Map(); var hi = new Map(); var ok = false;
      near(guards, x, y, REACH, function (t) {
        if (ok || t.hi < z || t.lo > z + GUARD || toTriangle(t.p, x, y) > REACH) return;
        if (t.rail) { if (t.hi >= z + GUARD - 0.05 && t.lo <= z + 0.6) ok = true; return; }
        lo.set(t.el, Math.min(t.lo, lo.has(t.el) ? lo.get(t.el) : Infinity)); hi.set(t.el, Math.max(t.hi, hi.has(t.el) ? hi.get(t.el) : -Infinity));
      });
      if (ok) return true;
      // A wall's breast and the window over it guard together: what follows on, one over the other, is one height.
      var top = z + 0.6;
      Array.from(hi.keys()).sort(function (a, b) { return lo.get(a) - lo.get(b); }).forEach(function (n) { if (lo.get(n) <= top + (top > z + 0.6 ? 0.05 : 0)) top = Math.max(top, hi.get(n)); });
      return top >= z + GUARD - 0.05;
    };
    /** Whether a hatch, a grating or a floor's covering lies over the hole beside an edge. */
    var lids = grid(function (t, e) { return t.up > 0.7 && (e.kind === 'door' || e.kind === 'guard' || e.kind === 'cover'); });
    var lidded = function (x, y, z) {
      var hit = false;
      near(lids, x, y, 0, function (t) { if (!hit && t.hi <= z + 0.5 && t.lo >= z - (els[t.el].kind === 'cover' ? 0.1 : FALL) && inside(t.p, x, y)) hit = true; });
      return hit;
    };
    /** Whether the same element goes on across the air beside its edge: the edge is a hole's. */
    var across = function (e, s) {
      for (var d = 0.4; d <= 8; d += 0.2) { var x = s.x + s.nx * d; var y = s.y + s.ny * d; if (e.up.some(function (t) { return Math.abs((t.lo + t.hi) / 2 - s.z) < 0.3 && inside(t.p, x, y); })) return true; }
      return false;
    };
    var WAYS = ['e', 'ne', 'n', 'nw', 'w', 'sw', 's', 'se'];
    var edges = new Map();
    els.forEach(function (e) {
      if ((e.kind !== 'floor' && e.kind !== 'stair') || !e.up.length) return;
      rim(e.up.filter(function (t) { return t.up > 0.9 || e.kind === 'stair'; }), 0).forEach(function (s) {
        // A gap narrower than OUT is stepped over, and the next tread, right beside, is a step up.
        var beside = supportAt(s.x + s.nx * 0.1, s.y + s.ny * 0.1, s.z + 0.3); var below = supportAt(s.x + s.nx * OUT, s.y + s.ny * OUT, s.z + 0.3);
        var fall = s.z - Math.max(beside === null ? base : beside, below === null ? base : below);
        if (!(fall > FALL) || guarded(s.x, s.y, s.z) || lidded(s.x + s.nx * OUT, s.y + s.ny * OUT, s.z)) return;
        var id = e.kind === 'stair' ? e.group : e.id; var f = edges.get(id);
        if (!f) { f = { id: id, detail: e.kind, storey: e.storey, length: 0, fall: 0, point: null, sides: new Map() }; edges.set(id, f); }
        f.length += s.length;
        // The sides it is along: by the way they face and the line they lie on, so that two holes and the outer edge are told apart.
        var way = Math.round(Math.atan2(s.ny, s.nx) / (Math.PI / 4)); var key = [way, Math.round((s.x * s.nx + s.y * s.ny) / 0.3)].join(' ') + (e.kind === 'stair' ? '' : ' ' + e.n); var one = f.sides.get(key);
        if (!one) { one = { way: way, hole: e.kind === 'floor' && across(e, s), length: 0, fall: 0 }; f.sides.set(key, one); }
        one.length += s.length; one.fall = Math.max(one.fall, fall);
        if (fall > f.fall) { f.fall = fall; f.point = [s.x + o[0], s.y + o[1], s.z + o[2]]; }
      });
    });
    edges.forEach(function (f) { if (f.length >= 0.5) { f.length = Math.round(f.length * 10) / 10; f.fall = Math.round(f.fall * 100) / 100;
      // A hole's edge on the north side faces south, into the hole.
      f.sides = Array.from(f.sides.values()).filter(function (x) { return x.length >= 0.05; }).sort(function (a, b) { return b.length - a.length; }).map(function (x) { return { side: WAYS[(x.way + (x.hole ? 4 : 0) + 8) % 8], hole: x.hole, length: Math.round(x.length * 10) / 10, fall: Math.round(x.fall * 100) / 100 }; });
      findings.D06.push(f); } });
    findings.D06.sort(function (a, b) { return b.fall * b.length - a.fall * a.length; });
    // ---- what stands where a door swings, or in front of it (P-815) ----
    /** A polygon kept on one side of a line or a level: `off` is 0 or more for what is kept. */
    var kept = function (poly, off) {
      var out = [];
      for (var i = 0; i < poly.length; i++) {
        var a = poly[i]; var b = poly[(i + 1) % poly.length]; var da = off(a); var db = off(b);
        if (da >= 0) out.push(a);
        if ((da > 0 && db < 0) || (da < 0 && db > 0)) { var s = da / (da - db); out.push(a.map(function (v, k) { return v + s * (b[k] - v); })); }
      }
      return out;
    };
    /** How far a thing reaches into a convex area (counter-clockwise, in a door's frame) between two heights: its smaller side there. */
    var reaches = function (e, area, frame, z0, z1) {
      var box = [Infinity, Infinity, -Infinity, -Infinity];
      e.tris.forEach(function (i) {
        var poly = tris[i].p.map(function (p) { var dx = p[0] - frame.at[0]; var dy = p[1] - frame.at[1]; return [dx * frame.x[0] + dy * frame.x[1], dx * frame.y[0] + dy * frame.y[1], p[2]]; });
        poly = kept(kept(poly, function (p) { return p[2] - z0; }), function (p) { return z1 - p[2]; });
        for (var k = 0; k < area.length && poly.length; k++) {
          (function (a, b) { poly = kept(poly, function (p) { return side(a, b, p[0], p[1]); }); })(area[k], area[(k + 1) % area.length]);
        }
        poly.forEach(function (p) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); });
      });
      return box[2] > box[0] ? Math.min(box[2] - box[0], box[3] - box[1]) : 0;
    };
    var FRONT = input.front > 0 ? input.front : 0; var TOUCH = 0.01; var unswung = 0;
    var things = els.filter(function (e) { return e.kind === 'column' || e.kind === 'thing'; });
    doors.forEach(function (e) {
      if (!e.swing || !e.swing.leaves) unswung++;
      if (!things.length || !e.swing) return;
      var frame = { at: [e.swing.at[0] - o[0], e.swing.at[1] - o[1]], x: e.swing.along, y: [-e.swing.along[1], e.swing.along[0]] };
      var u0 = Infinity; var u1 = -Infinity; var v0 = Infinity; var v1 = -Infinity;
      e.tris.forEach(function (i) { tris[i].p.forEach(function (p) {
        var dx = p[0] - frame.at[0]; var dy = p[1] - frame.at[1]; var u = dx * frame.x[0] + dy * frame.x[1]; var v = dx * frame.y[0] + dy * frame.y[1];
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }); });
      var width = u1 - u0; var far = Math.max(width, FRONT) + 1; var z0 = e.lo + 0.05; var z1 = e.hi;
      var close = things.filter(function (q) { return q.lo < z1 && q.hi > z0 && q.box[0] < e.box[2] + far && q.box[2] > e.box[0] - far && q.box[1] < e.box[3] + far && q.box[3] > e.box[1] - far; });
      if (!close.length) return;
      var hit = function (areas) { return close.filter(function (q) { return areas.some(function (a) { return reaches(q, a, frame, z0, z1) > TOUCH; }); }).map(function (q) { return q.id; }); };
      var swept = []; var fronts = [];
      (e.swing.leaves || []).forEach(function (leaf) {
        var len = width * leaf.share; var hx = leaf.hinge ? u1 : u0; var way = leaf.hinge ? -1 : 1;
        leaf.sides.forEach(function (s) {
          var y = s > 0 ? v1 : v0; var area = [[hx, y]];
          for (var i = 0; i <= 12; i++) { var w = i / 12 * Math.PI / 2; area.push([hx + way * len * Math.cos(w), y + s * len * Math.sin(w)]); }
          swept.push(way * s > 0 ? area : area.reverse());
        });
      });
      if (FRONT) [1, -1].forEach(function (s) {
        // From the wall's face, which the door may stand within.
        var y = s > 0 ? v1 : v0; var mid = (u0 + u1) / 2;
        for (var k = 0; k < 12 && walled(frame.at[0] + mid * frame.x[0] + (y + s * 0.03) * frame.y[0], frame.at[1] + mid * frame.x[1] + (y + s * 0.03) * frame.y[1], e.hi + 0.05); k++) y += s * 0.05;
        fronts.push(s > 0 ? [[u0, y], [u1, y], [u1, y + FRONT], [u0, y + FRONT]] : [[u0, y - FRONT], [u1, y - FRONT], [u1, y], [u0, y]]);
      });
      var inSwing = hit(swept); var inFront = inSwing.length ? [] : hit(fronts);
      if (inSwing.length || inFront.length) findings.D07.push({ id: e.id, detail: inSwing.length ? 'swing' : 'front', storey: e.storey, others: inSwing.length ? inSwing : inFront });
    });
    // ---- the ground along the outer walls (P-819) ----
    /** An element that stands up, along its longest level edge: its middle, its directions and how far it reaches along and across. */
    var lengthwise = function (e) {
      var best = 0; var x = [1, 0];
      e.tris.forEach(function (i) {
        var t = tris[i]; if (Math.abs(t.up) > 0.1) return;
        for (var k = 0; k < 3; k++) { var a = t.p[k]; var b = t.p[(k + 1) % 3]; var l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Math.abs(a[2] - b[2]) < 0.01 && l > best) { best = l; x = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; } }
      });
      var at = [(e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2]; var f = { at: at, x: x, y: [-x[1], x[0]], u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
      e.tris.forEach(function (i) { tris[i].p.forEach(function (p) {
        var dx = p[0] - at[0]; var dy = p[1] - at[1]; var u = dx * f.x[0] + dy * f.x[1]; var v = dx * f.y[0] + dy * f.y[1];
        f.u0 = Math.min(f.u0, u); f.u1 = Math.max(f.u1, u); f.v0 = Math.min(f.v0, v); f.v1 = Math.max(f.v1, v);
      }); });
      f.point = function (u, v) { return [at[0] + u * f.x[0] + v * f.y[0], at[1] + u * f.x[1] + v * f.y[1]]; };
      return f;
    };
    // The wall is read every ALONG metres; a difference below READ is the triangles', not the ground's.
    var READ = 0.02; var ALONG = 0.5; var AWAY = 1; var outerWalls = 0;
    var limit = function (v) { return (v > 0 ? v : 0) + READ; };
    var walls = els.filter(function (e) { return e.kind === 'wall' && e.tris.length; });
    if (els.some(function (e) { return e.kind === 'ground' && e.up.length; })) {
      var cx = 0; var cy = 0; walls.forEach(function (e) { cx += (e.box[0] + e.box[2]) / 2 / walls.length; cy += (e.box[1] + e.box[3]) / 2 / walls.length; });
      var bearers = grid(function (t, e) { return e.kind === 'wall' || e.kind === 'floor' || e.kind === 'base'; });
      /** Does something else of the building stand below the wall, from its base some way down? */
      var carried = function (e, x, y) {
        var hit = false;
        near(bearers, x, y, 0, function (t) { var q = els[t.el]; if (!hit && q !== e && q.hi > e.lo - 0.3 && q.lo < e.lo - 0.03 && toTriangle(t.p, x, y) < 0.02) hit = true; });
        return hit;
      };
      walls.forEach(function (e) {
        if (e.external === false) return;
        var f = lengthwise(e); var length = f.u1 - f.u0;
        // A bent wall has no one side out, and a pier no length to follow.
        if (length < 0.5 || f.v1 - f.v0 > 1) return;
        var n = Math.min(400, Math.max(1, Math.round(length / ALONG))); var us = [];
        for (var i = 0; i < n; i++) us.push(f.u0 + (i + 0.5) * length / n);
        var roomsAt = [1, -1].map(function (s) { return us.map(function (u) { var p = f.point(u, s > 0 ? f.v1 + 0.3 : f.v0 - 0.3); var r = roomAt(p[0], p[1], e.lo + 1); return r && !r.external ? r : null; }); });
        var has = roomsAt.map(function (l) { return l.filter(Boolean).length; });
        if (e.external !== true && !(has[0] && !has[1]) && !(has[1] && !has[0])) return;
        // Out is the side with fewer rooms, or without rooms the side away from the building's middle.
        var middle = (cx - f.at[0]) * f.y[0] + (cy - f.at[1]) * f.y[1];
        var out = has[0] !== has[1] ? (has[0] < has[1] ? 1 : -1) : middle > 0 ? -1 : 1; var k = out > 0 ? 0 : 1;
        var worst = { buried: [0, 0], hanging: [0, 0], toward: [0, 0] }; var read = false;
        us.forEach(function (u, i) {
          if (roomsAt[k][i]) return;
          var face = out > 0 ? f.v1 : f.v0; var a = f.point(u, face + out * 0.05); var b = f.point(u, face + out * (0.05 + AWAY)); var under = f.point(u, (f.v0 + f.v1) / 2);
          var g = supportAt(a[0], a[1], Infinity, 'ground'); if (g === null) return;
          read = true;
          var floor = roomsAt[1 - k][i] ? roomsAt[1 - k][i].lo : e.lo;
          var add = function (key, v, lim) { if (v > lim) { worst[key][0] = Math.max(worst[key][0], v); worst[key][1] += length / n; } };
          // A wall wholly in the ground is a basement's.
          if (g < e.hi - 0.1) add('buried', g - floor, limit(input.buried));
          if (!carried(e, under[0], under[1])) add('hanging', e.lo - g, limit(input.hang));
          var g1 = supportAt(b[0], b[1], Infinity, 'ground');
          if (g1 !== null && g > e.lo - 0.5 && g < e.hi) add('toward', g1 - g, limit(input.toward));
        });
        if (!read) return;
        outerWalls++;
        var parts = Object.keys(worst).filter(function (key) { return worst[key][1]; }).map(function (key) { return { kind: key, amount: Math.round(worst[key][0] * 100) / 100, length: Math.round(worst[key][1] * 10) / 10 }; });
        if (parts.length) findings.D08.push({ id: e.id, detail: parts[0].kind, storey: e.storey, parts: parts });
      });
    }
    // ---- where the house is open upward (P-3068) ----
    /** The height of a triangle's plane at a point in plan. */
    var planeAt = function (p, x, y) { var d = side(p[0], p[1], p[2][0], p[2][1]); return (side(p[1], p[2], x, y) * p[0][2] + side(p[2], p[0], x, y) * p[1][2] + side(p[0], p[1], x, y) * p[2][2]) / d; };
    /** The highest of an element's own faces that turn up, at a point in plan; null beside it. */
    var topOf = function (e, x, y) {
      var best = null;
      e.tris.forEach(function (i) { var t = tris[i]; if (t.up < 0.05 || !inside(t.p, x, y)) return; var h = planeAt(t.p, x, y); if (best === null || h > best) best = h; });
      return best;
    };
    // A room's ceiling may be left out where the floor or the roof above lies within NEAR of the room's top.
    var NEAR = 0.6; var LIDS = { floor: 1, roof: 1, cover: 1, guard: 1, wall: 1 };
    var lids = grid(function (t, e) { return LIDS[e.kind] && Math.abs(t.up) > 0.2; });
    var covered = els.filter(function (e) { return e.kind === 'roof' || e.kind === 'cover' || e.kind === 'floor'; }).length;
    if (covered) rooms.forEach(function (r) {
      if (r.external) return;
      var w = r.box[2] - r.box[0]; var d = r.box[3] - r.box[1]; var step = Math.max(0.2, Math.sqrt(w * d) / 12); var all = 0; var bare = 0; var nearest = Infinity;
      for (var x = r.box[0] + step / 2 + 0.0013; x < r.box[2]; x += step) for (var y = r.box[1] + step / 2 + 0.0007; y < r.box[3]; y += step) {
        var top = topOf(r, x, y); if (top === null) continue;
        all++;
        // A room drawn up into the floor or through the ceiling is covered too, so the search starts below its top.
        var from = top - Math.min(1.5, (top - r.lo) * 0.6); var lid = Infinity;
        near(lids, x, y, 0, function (t) { if (t.hi < from || !inside(t.p, x, y)) return; var h = planeAt(t.p, x, y); if (h >= from && h < lid) lid = h; });
        if (lid <= top + NEAR) continue;
        // Open to a room above, as over a stair or in a hall of two storeys: that room is the one to have a ceiling.
        var over = roomAt(x, y, top + 0.9); if (over && over !== r) continue;
        bare++; if (lid < Infinity) nearest = Math.min(nearest, lid - top);
      }
      if (bare > all / 2) findings.D12.push({ id: r.id, detail: nearest < Infinity ? 'high' : 'none', storey: r.storey, amount: nearest < Infinity ? Math.round(nearest * 100) / 100 : null });
    });
    // ---- two rooms on top of each other with no floor between (P-3077) ----
    // The floor of the upper is looked for near its own lowest. Without it the one below is as good as two storeys high: meant, as in a hall or an
    // atrium, where the storey has a floor elsewhere; a floor that is missing where none lies on that level, or where a door leads out into nothing.
    // A stairwell and a lift's shaft are open, and so is a shaft of less than two square metres.
    var laid = grid(function (t, e) { return t.up > 0.7 && (e.kind === 'floor' || e.kind === 'roof' || e.kind === 'ground' || e.kind === 'guard' || e.kind === 'base'); });
    var finish = grid(function (t, e) { return t.up > 0.7 && e.kind === 'cover'; });
    var steps = grid(function (t, e) { return e.kind === 'stair' && t.up > 0.7; }); var shafts = els.filter(function (e) { return e.kind === 'lift'; });
    /** Is there something to stand on at a point near a height? */
    var floorAt = function (x, y, z) {
      var hit = false;
      near(laid, x, y, 0, function (t) { if (hit || t.hi < z - 0.6 || t.lo > z + 0.3 || !inside(t.p, x, y)) return; var h = planeAt(t.p, x, y); if (h >= z - 0.6 && h <= z + 0.3) hit = true; });
      if (!hit) near(finish, x, y, 0, function (t) { if (hit || t.hi < z - 0.15 || t.lo > z + 0.15 || !inside(t.p, x, y)) return; if (Math.abs(planeAt(t.p, x, y) - z) <= 0.15) hit = true; });
      return hit;
    };
    var belowAt = function (r, x, y) { for (var k = 0; k < 3; k++) { var q = roomAt(x, y, r.lo - [0.5, 1, 1.6][k]); if (q && q !== r && q.lo < r.lo - 1.5) return q; } return null; };
    var stacked = [];
    rooms.forEach(function (r) {
      if (r.external) return;
      var w = r.box[2] - r.box[0]; var d = r.box[3] - r.box[1]; var step = Math.max(0.2, Math.sqrt(w * d) / 12); var all = 0; var open = 0; var climbs = 0; var unders = new Map(); var on = false;
      for (var x = r.box[0] + step / 2 + 0.0013; x < r.box[2]; x += step) for (var y = r.box[1] + step / 2 + 0.0007; y < r.box[3]; y += step) {
        if (topOf(r, x, y) === null) continue;
        all++; var bare = !floorAt(x, y, r.lo); if (!bare && on) continue;
        var q = belowAt(r, x, y); if (!q || q.external) continue;
        on = true; if (!bare) continue;
        var climb = shafts.some(function (e) { return e.lo < r.lo && e.hi > r.lo - 1 && x > e.box[0] && x < e.box[2] && y > e.box[1] && y < e.box[3]; });
        if (!climb) near(steps, x, y, 0, function (t) { if (!climb && t.hi > q.lo + 0.05 && t.lo < r.lo + 0.3 && inside(t.p, x, y)) climb = true; });
        if (climb) climbs++; open++; unders.set(q, (unders.get(q) || 0) + 1);
      }
      if (on) stacked.push(r);
      if (open > all / 2 && open * step * step >= 2 && climbs < open * 0.25) r.void = { area: Math.min(r.area, open * step * step), unders: unders };
    });
    /** Whether a door stands by a room on its floor's level with nothing to step out on. */
    var steppedInto = function (r) {
      return doors.some(function (e) {
        if (Math.abs(e.lo - r.lo) > 0.4) return false; var s = sidesOf(e);
        return s.room.some(function (q, k) { return q === r && !floorAt(s.point[k][0], s.point[k][1], r.lo); });
      });
    };
    stacked.forEach(function (r) {
      if (!r.void) return; var most = null; r.void.unders.forEach(function (n, q) { if (!most || n > r.void.unders.get(most)) most = q; });
      var none = !els.some(function (e) { return e.kind === 'floor' && e.area >= 1 && e.hi >= r.lo - 0.6 && e.hi <= r.lo + 0.3; }); var door = steppedInto(r);
      findings[none || door ? 'D13' : 'D14'].push({ id: r.id, detail: none ? 'none' : door ? 'door' : 'open', storey: r.storey, amount: Math.round(r.void.area * 10) / 10, others: [most.id] });
    });
    // An outer wall is held against the underside of the roof over its middle line. LEAST is what may be missing, as in data/gable-walls; where
    // rafters stand between, a wall below an even roof ends at them. Over a floor on the wall only a gable counts: a gap that starts low and rises.
    var LEAST = 0.15; var RAFTERS = 0.5; var roofs = els.filter(function (e) { return e.kind === 'roof'; }).length;
    if (roofs) {
      var over = grid(function (t, e) { return (e.kind === 'roof' || e.kind === 'floor') && Math.abs(t.up) > 0.15; });
      var upright = grid(function (t, e) { return e.kind === 'wall' || e.kind === 'guard' || e.kind === 'door' || e.kind === 'cover' || e.kind === 'beam'; });
      /**
       * Where a wall is missing on the floor over a gable: along the same line, as far as the roof lies clear of the floor over the whole of its
       * thickness, {roof, lay: the floor's top, from, till, width} in the model's coordinates; null where it is not one piece under one roof.
       */
      var restOf = function (e, f, us, leastAt) {
        var SLIT = 0.04; var is = function (u) { var g = leastAt(u); return g && g.after && g.gap > SLIT && g.by !== null ? g : null; };
        var got = us.map(is); var first = got.findIndex(Boolean); var last = got.length - 1; while (last > first && !got[last]) last--;
        if (first < 0 || last - first < 1) return null;
        for (var i = first; i <= last; i++) if (!got[i] || got[i].by !== got[first].by || Math.abs(got[i].lay - got[first].lay) > 0.02) return null;
        var edge = function (on, off) { if (is(off)) return off; for (var k = 0; k < 12; k++) { var m = (on + off) / 2; if (is(m)) on = m; else off = m; } return on; };
        var mid = (f.v0 + f.v1) / 2; var ends = [edge(us[first], first ? us[first - 1] : f.u0), edge(us[last], last < us.length - 1 ? us[last + 1] : f.u1)].map(function (u) { var p = f.point(u, mid); return [p[0] + o[0], p[1] + o[1]]; });
        return { roof: got[first].by, lay: got[first].lay + o[2], from: ends[0], till: ends[1], width: Math.round((f.v1 - f.v0) * 1000) / 1000 };
      };
      walls.forEach(function (e) {
        if (e.external === false) return;
        var f = lengthwise(e); var length = f.u1 - f.u0; if (length < 0.5 || f.v1 - f.v0 > 1) return;
        var n = Math.min(200, Math.max(2, Math.round(length / STEP))); var us = []; for (var i = 0; i < n; i++) us.push(f.u0 + (i + 0.5) * length / n);
        // A room on one side of it, or of the wall below it, and none on the other: a carport's and a garden's wall stand by themselves, and a wall
        // between two rooms, of a split level too, is an inner one.
        var levels = [e.lo + 0.3, e.lo + 1, e.lo + 1.8, e.hi - 0.2, e.lo - 1.5];
        var has = [1, -1].map(function (s) { return us.some(function (u) { var p = f.point(u, s > 0 ? f.v1 + 0.3 : f.v0 - 0.3); return levels.some(function (z) { var r = roomAt(p[0], p[1], z); return r && !r.external; }); }); });
        if (rooms.length ? has[0] === has[1] : e.external !== true) return;
        // Not said to be an outer wall: on its other side is no floor either.
        if (e.external !== true) { var s = has[0] ? -1 : 1; var out = f.point((f.u0 + f.u1) / 2, s > 0 ? f.v1 + 1 : f.v0 - 1); var floor = supportAt(out[0], out[1], e.lo + 0.6, 'floor'); if (floor !== null && floor > e.lo - 0.6) return; }
        var direct = []; var after = []; var held = false; var roof = null;
        /** What is open over the wall at a point: {gap, after: over a floor on it, by: the roof}, a gap of 0 where it is closed; null without a roof over it. */
        var openAt = function (p) {
          var x = p[0] + 0.0013; var y = p[1] + 0.0007; var top = topOf(e, x, y); if (top === null) return null;
          var under = Infinity; var cap = Infinity; var by = null; var lay = -Infinity;
          near(over, x, y, 0, function (t) {
            if (t.hi < top - 0.05 || !inside(t.p, x, y)) return;
            var h = planeAt(t.p, x, y); if (h < top - 0.05) return;
            if (els[t.el].kind === 'floor') { if (t.up > 0) lay = Math.max(lay, h); } else if (t.up > 0) cap = Math.min(cap, h); else if (h < under) { under = h; by = els[t.el].group; }
          });
          if (under === Infinity && cap === Infinity) return null;
          // Its top is in the roof already.
          if (cap < under) return { gap: 0, after: false, by: null };
          var on = lay > top + 0.02 && lay < Math.min(under, top + 0.8); var from = on ? lay : top; var gap = Math.max(0, under - from); var closed = false; var z = from + gap / 2;
          if (gap > 0.02) near(upright, x, y, 0.35, function (t) {
            var q = els[t.el]; if (q === e || closed || q.lo > z || q.hi < z || toTriangle(t.p, x, y) > 0.35) return;
            if (q.kind === 'beam') held = true; else closed = true;
          });
          return { gap: closed ? 0 : gap, after: on, by: by, lay: lay };
        };
        // The least over its thickness: along the eaves a right wall meets the roof at its outer face, and lies below it at its inner.
        var leastAt = function (u) { var best = null; [f.v0 + 0.02, (f.v0 + f.v1) / 2, f.v1 - 0.02].forEach(function (v) { var g = openAt(f.point(u, v)); if (g && (!best || g.gap < best.gap)) best = g; }); return best; };
        us.forEach(function (u) {
          var best = leastAt(u); if (!best) return;
          (best.after ? after : direct).push(best.gap); if (!best.after && best.gap > LEAST && roof === null) roof = best.by;
        });
        var most = direct.length ? Math.max.apply(null, direct) : 0; var limit2 = held ? RAFTERS : LEAST; var open = direct.filter(function (g) { return g > limit2; }).length; var kind = 'open';
        if (!open && after.length) { var low = Math.min.apply(null, after); most = Math.max.apply(null, after); if (low < 1 && most - low > 0.5) { open = after.filter(function (g) { return g > 0.5; }).length; kind = 'above'; } }
        var rest = null; if (kind === 'above' && open * length / n >= 0.3) rest = restOf(e, f, us, leastAt);
        if (open * length / n >= 0.3) findings.D11.push({ id: e.id, detail: kind, storey: e.storey, amount: Math.round(most * 100) / 100, length: Math.round(open * length / n * 10) / 10, to: kind === 'open' ? roof : null, rest: rest });
      });
    }
    // ---- what a beam's ends rest on (P-820) ----
    var BEARING = input.bearing > 0 ? input.bearing : 0;
    var beams = els.filter(function (e) { return e.kind === 'beam' && e.tris.length; });
    if (BEARING && beams.length) {
      var carries = grid(function (t, e) { return e.kind === 'wall' || e.kind === 'column' || e.kind === 'beam' || e.kind === 'floor' || e.kind === 'base' || e.kind === 'guard'; });
      /** Is a point inside another element's body? A ray straight up leaves it once more than it enters. */
      var within = function (e, x, y, z) {
        // Moved a hair, so that the ray meets no edge between two triangles.
        var px = x + 0.0013; var py = y + 0.0007; var seen = new Map(); var hit = false;
        near(carries, px, py, 0, function (t) {
          var q = els[t.el]; if (q === e || q.hi < z || q.lo > z || t.hi < z || !inside(t.p, px, py)) return;
          var p = t.p; var d = side(p[0], p[1], p[2][0], p[2][1]);
          var h = (side(p[1], p[2], px, py) * p[0][2] + side(p[2], p[0], px, py) * p[1][2] + side(p[0], p[1], px, py) * p[2][2]) / d;
          if (h > z) seen.set(t.el, (seen.get(t.el) || 0) + (d > 0 ? 1 : -1));
        });
        seen.forEach(function (n) { if (n > 0) hit = true; });
        return hit;
      };
      beams.forEach(function (e) {
        // Along its longest edge seen from above, sloping or not; what stands is no beam to try.
        var best = 0; var x = null;
        e.tris.forEach(function (i) { var p = tris[i].p; for (var k = 0; k < 3; k++) { var a = p[k]; var b = p[(k + 1) % 3]; var l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best && Math.abs(tris[i].up) < 0.2) { best = l; x = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; } } });
        if (!x || best < 0.3) return;
        var pts = []; e.tris.forEach(function (i) { tris[i].p.forEach(function (p) { pts.push(p); }); });
        var u0 = Infinity; var u1 = -Infinity; var v0 = Infinity; var v1 = -Infinity;
        pts.forEach(function (p) { var u = p[0] * x[0] + p[1] * x[1]; var v = -p[0] * x[1] + p[1] * x[0]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); });
        var mid = (v0 + v1) / 2; var length = u1 - u0;
        if (length < 0.3 || v1 - v0 > length / 2) return;
        /** The lowest and the highest of the beam near one end. */
        var endOf = function (at) { var lo = Infinity; var hi = -Infinity; pts.forEach(function (p) { var u = p[0] * x[0] + p[1] * x[1]; if (Math.abs(u - at) < 0.1) { lo = Math.min(lo, p[2]); hi = Math.max(hi, p[2]); } }); return { at: at, lo: lo, hi: hi }; };
        var ends = [endOf(u0), endOf(u1)]; var parts = [];
        ends.forEach(function (end, k) {
          var way = k ? -1 : 1; var other = ends[1 - k]; var slope = (other.lo - end.lo) / length;
          var spot = function (d) { var u = end.at + way * d; return [u * x[0] - mid * x[1], u * x[1] + mid * x[0], end.lo + slope * d]; };
          // Two centimetres below the underside: a beam let into the wall or lying just above it rests there too.
          var held = function (d) { var p = spot(d + 0.005); return within(e, p[0], p[1], p[2] - 0.02); };
          var from = 0; var rest = 0; var atEnd = held(0);
          // An end that goes on past what carries it is tried where it first rests, in its own half of the beam.
          while (from < length / 2 && !held(from)) from += 0.01;
          while (from + rest < length / 2 && rest < BEARING + 0.02 && held(from + rest)) rest += 0.01;
          if (rest >= BEARING - 0.006 || (rest && from + rest >= length / 2)) return;
          // Fastened end-on to a column, a wall or another beam: a joint, whose strength is not its bearing.
          var before = spot(-0.03);
          if (!atEnd && within(e, before[0], before[1], (end.lo + end.hi) / 2)) return;
          parts.push({ kind: rest ? 'short' : 'free', amount: Math.round(rest * 1000) / 1000 });
        });
        if (parts.length) findings.D09.push({ id: e.id, detail: parts[0].kind, storey: e.storey, parts: parts });
      });
    }
    // Where each finding's form is, in the model's coordinates: an approval of it holds while the form stays (P-908), and its mark stands there (P-918).
    var boxes = new Map();
    els.forEach(function (e) {
      if (!isFinite(e.lo)) return;
      [e.id, e.group].forEach(function (id) {
        var b = boxes.get(id); if (!b) { b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; boxes.set(id, b); }
        var own = [e.box[0], e.box[1], e.lo, e.box[2], e.box[3], e.hi];
        for (var i = 0; i < 6; i++) b[i] = i < 3 ? Math.min(b[i], own[i]) : Math.max(b[i], own[i]);
      });
    });
    Object.keys(findings).forEach(function (k) { findings[k].forEach(function (x) { var b = x.id === null ? null : boxes.get(x.id); if (b) x.box = b.map(function (v, i) { return v + o[i % 3]; }); }); });
    return { roofs: roofs, covered: covered, stacked: stacked.length, unswung: unswung, beams: beams.length, outer: outerWalls, findings: findings, rooms: rooms.length, doors: doors.length, stairs: stairs.size, floors: els.filter(function (e) { return e.kind === 'floor'; }).length, entrances: entrances.length };
  }

  D.define('analysis/design-core', [], () => ({ dataspatiumDesignCore, source: dataspatiumDesignCore.toString() }));
})();
