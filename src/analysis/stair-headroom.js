// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The free height over the steps of a model's stairs and ramps, measured in the geometry (P-982): from where one stands on a step
 * straight up to the lowest thing above it: a slab, a roof, a covering, a beam, a wall, a plate, a column, an installation, another
 * flight or any other part of the building (P-1001); a railing is held and not walked under. The function has no
 * outer references: the workers of analysis/design-core and analysis/rule-geometry run it after their own core, over the same bodies.
 *
 * Read over a net of points 50 mm apart. What stands no more than 0.6 m over a step of the same stair is the next step, a thin layer
 * on a step is stood upon, and a point inside a slab is where the stair meets the floor. Only what hangs over at least 0.1 x 0.1 m of
 * the steps counts, so that a handrail or the edge of a floor at the last step is no ceiling. What has its top a riser over the step is
 * where one goes next, such as the floor over the last step at the rim of the well, and what is narrower than 0.2 m and lies well above
 * the steps beside it, such as the top of a parapet in the stair's form, is not stood upon (P-1384). A stair with nothing above it, or
 * without a form, has no measure, and is told as such.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{items: Array<{id: number, kind: string, group?: number, whole?: number, rail?: boolean, storey?: string, pos: ArrayLike<number>, ix: ArrayLike<number>}>}} input Z up, metres;
   *   'stair' are measured, and 'floor', 'roof', 'cover', 'beam', 'over', 'thing', 'wall', 'column', 'base', 'guard', 'part' and 'stair'
   *   hang over; whole: the stair that a part of another kind belongs to, whose next step it may be; rail: a railing, which does not count
   * @returns {Array<{id: number, group: number, storey: string, clear: number|null, over: number|null, point: number[]|null, box: number[]}>} per
   *   stair (the bodies of one `group`) the least free height in metres, the flight it is over, what is above there, and where; null when
   *   nothing is above
   */
  function dataspatiumStairHeadroom(input) {
    var NET = 0.05; var MOST = 60000; var STEP = 0.6; var LAYER = 0.1; var RISER = 0.25; var STAND = 0.2; var CELL = 0.5; var EPS = 0.003;
    var ABOVE = { floor: 1, roof: 1, cover: 1, beam: 1, over: 1, thing: 1, wall: 1, column: 1, base: 1, guard: 1, part: 1, stair: 1 };
    var items = input.items.filter(function (it) { return it.ix.length >= 3; });
    var stairs = items.filter(function (it) { return it.kind === 'stair'; });
    if (!stairs.length) return [];
    var o = [stairs[0].pos[0], stairs[0].pos[1], stairs[0].pos[2]];
    var boxOf = function (it) {
      var b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (var i = 0; i < it.ix.length; i++) for (var k = 0; k < 3; k++) { var v = it.pos[it.ix[i] * 3 + k] - o[k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
      return b;
    };
    var groupOf = function (it) { return it.whole || it.group || it.id; };
    var byGroup = new Map();
    stairs.forEach(function (it) {
      var b = boxOf(it); var r = byGroup.get(groupOf(it));
      if (!r) byGroup.set(groupOf(it), { it: it, group: groupOf(it), box: b }); else for (var k = 0; k < 3; k++) { r.box[k] = Math.min(r.box[k], b[k]); r.box[k + 3] = Math.max(r.box[k + 3], b[k + 3]); }
    });
    var runs = Array.from(byGroup.values());
    // The triangles over the stairs, found by where they lie in plan: only those that a line straight up can meet.
    var cells = new Map();
    items.forEach(function (it) {
      if (!ABOVE[it.kind] || it.rail) return;
      var b = boxOf(it);
      if (!runs.some(function (r) { return b[0] < r.box[3] && b[3] > r.box[0] && b[1] < r.box[4] && b[4] > r.box[1] && b[5] > r.box[2]; })) return;
      for (var i = 0; i + 2 < it.ix.length; i += 3) {
        var p = [0, 1, 2].map(function (k) { var at = it.ix[i + k] * 3; return [it.pos[at] - o[0], it.pos[at + 1] - o[1], it.pos[at + 2] - o[2]]; });
        var ux = p[1][0] - p[0][0]; var uy = p[1][1] - p[0][1]; var uz = p[1][2] - p[0][2]; var vx = p[2][0] - p[0][0]; var vy = p[2][1] - p[0][1]; var vz = p[2][2] - p[0][2];
        var nx = uy * vz - uz * vy; var ny = uz * vx - ux * vz; var nz = ux * vy - uy * vx; var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(len > 1e-9) || Math.abs(nz / len) < 0.05) continue;
        var t = { p: p, it: it, up: nz / len, d: nz };
        var x0 = Math.min(p[0][0], p[1][0], p[2][0]); var x1 = Math.max(p[0][0], p[1][0], p[2][0]); var y0 = Math.min(p[0][1], p[1][1], p[2][1]); var y1 = Math.max(p[0][1], p[1][1], p[2][1]);
        runs.forEach(function (r) {
          for (var x = Math.floor(Math.max(x0, r.box[0]) / CELL); x <= Math.floor(Math.min(x1, r.box[3]) / CELL); x++) {
            for (var y = Math.floor(Math.max(y0, r.box[1]) / CELL); y <= Math.floor(Math.min(y1, r.box[4]) / CELL); y++) { var key = x + ',' + y; var l = cells.get(key); if (!l) { l = new Set(); cells.set(key, l); } l.add(t); }
          }
        });
      }
    });
    /** What a line straight up through a point meets, from below. */
    var column = function (x, y) {
      var hits = [];
      (cells.get(Math.floor(x / CELL) + ',' + Math.floor(y / CELL)) || []).forEach(function (t) {
        var a = t.p[0]; var b = t.p[1]; var c = t.p[2];
        var s = ((c[1] - a[1]) * (x - a[0]) - (c[0] - a[0]) * (y - a[1])) / t.d; var q = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / t.d;
        if (s < -1e-9 || q < -1e-9 || s + q > 1 + 1e-9) return;
        hits.push({ z: a[2] + s * (b[2] - a[2]) + q * (c[2] - a[2]), up: t.up, it: t.it });
      });
      return hits.sort(function (a, b) { return a.z - b.z; });
    };
    /** Where one stands on a stair at a point, and the free height there: every step of it with room over it. */
    var standing = function (group, x, y) {
      var hits = column(x, y); var out = [];
      hits.forEach(function (h, n) {
        if (h.it.kind !== 'stair' || groupOf(h.it) !== group || h.up < 0.7) return;
        var z = h.z;
        for (var k = n + 1; k < hits.length; k++) {
          var a = hits[k];
          if (a.z - z < EPS) { if (a.up > 0) z = Math.max(z, a.z); continue; }
          // The next step over this one, or a landing of the same stair.
          if (groupOf(a.it) === group && a.z - z < STEP) return;
          if (a.up > 0) { if (a.z - z > LAYER) return; z = a.z; continue; }
          // The underside of a layer that lies on the step with a little air under it.
          if (a.z - z < 0.01) continue;
          // A thing whose own top is no more than a riser up is stepped onto, not walked under.
          var top = null; for (var m = k + 1; m < hits.length && top === null; m++) if (hits[m].it === a.it && hits[m].up > 0) top = hits[m].z;
          if (top !== null && top - z <= RISER) return;
          out.push({ z: z, clear: a.z - z, over: a.it.id, on: h.it });
          return;
        }
        out.push({ z: z, clear: Infinity, over: null, on: h.it });
      });
      return out;
    };
    return runs.map(function (r) {
      var w = r.box[3] - r.box[0]; var d = r.box[4] - r.box[1]; var net = Math.max(NET, Math.sqrt(w * d / MOST));
      var nx = Math.max(1, Math.floor(w / net)); var ny = Math.max(1, Math.floor(d / net)); var rows = [];
      for (var i = 0; i < nx; i++) { var row = []; for (var j = 0; j < ny; j++) row.push(standing(r.group, r.box[0] + (i + 0.5) * w / nx, r.box[1] + (j + 0.5) * d / ny)); rows.push(row); }
      var side = Math.max(1, Math.round(0.1 / net)); var broad = Math.max(side, Math.round(STAND / net)); var best = null;
      /** Whether there is room to stand: steps of about the same height over 0.2 x 0.2 m on some side of the point. */
      var stands = function (s, i2, j2) {
        for (var a = -1; a <= 1; a += 2) for (var b = -1; b <= 1; b += 2) {
          var room = true;
          for (var u = 0; room && u < broad; u++) for (var v = 0; room && v < broad; v++) {
            var near = (rows[i2 + a * u] || [])[j2 + b * v]; room = !!near && near.some(function (q) { return Math.abs(q.z - s.z) < STEP; });
          }
          if (room) return true;
        }
        return false;
      };
      // A point's free height is the greatest within the piece of 0.1 x 0.1 m it stands in, on the same step or the one beside it.
      rows.forEach(function (row, i2) { row.forEach(function (list, j2) { list.forEach(function (s) {
        if (!isFinite(s.clear) || (best && s.clear >= best.clear)) return;
        for (var a = -1; a <= 1; a += 2) for (var b = -1; b <= 1; b += 2) {
          var most = s; var whole = true;
          for (var u = 0; whole && u <= side; u++) for (var v = 0; whole && v <= side; v++) {
            var near = (rows[i2 + a * u] || [])[j2 + b * v]; var same = near && near.filter(function (q) { return Math.abs(q.z - s.z) < STEP / 2; })[0];
            if (!same) whole = false; else if (same.clear > most.clear) most = same;
          }
          if (whole && isFinite(most.clear) && (!best || most.clear < best.clear) && stands(s, i2, j2)) best = { clear: most.clear, over: most.over, on: s.on, z: s.z, x: r.box[0] + (i2 + 0.5) * w / nx, y: r.box[1] + (j2 + 0.5) * d / ny };
        }
      }); }); });
      var on = best ? best.on : r.it;
      return { id: on.id, group: r.group, storey: on.storey || '', clear: best ? Math.round(best.clear * 1000) / 1000 : null, over: best ? best.over : null,
        point: best ? [best.x + o[0], best.y + o[1], best.z + o[2]] : null, box: r.box.map(function (v, k) { return v + o[k % 3]; }) };
    });
  }

  D.define('analysis/stair-headroom', ['data/rulesets'], (rulesets) => {
    /** The free height that BFS 2024:9 chapter 2 section 25 asks of stairs, in metres; the person can type another. */
    const LIMIT = rulesets.valuesOf('se-safety-bfs2024').headroom;
    /** Rounding in the model. */
    const TOLERANCE = 0.001;
    /**
     * The stairs under the limit, and those without a measure.
     * @param {ReturnType<typeof dataspatiumStairHeadroom>} list @param {number} [limit]
     * @returns {{low: Array<{id: number, detail: string, storey: string, clear: number, others: number[], point: number[]|null, box: number[]}>, measured: number, open: number[]}}
     */
    function judge(list, limit = LIMIT) {
      const all = list || [];
      return {
        low: all.filter((x) => x.clear !== null && x.clear < limit - TOLERANCE).sort((a, b) => a.clear - b.clear)
          .map((x) => ({ id: x.id, detail: 'low', storey: x.storey, clear: x.clear, others: x.over === null ? [] : [x.over], point: x.point, box: x.box })),
        measured: all.filter((x) => x.clear !== null).length, open: all.filter((x) => x.clear === null).map((x) => x.group),
      };
    }
    return { LIMIT, dataspatiumStairHeadroom, source: dataspatiumStairHeadroom.toString(), judge };
  });
})();
