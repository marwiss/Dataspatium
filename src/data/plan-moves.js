// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a change set does to a storey beside its walls, in plan before the core has made it (P-1306): a door or a window moved along its
 * wall or into another, a grid with other axes, and a roof over another outline. The walls are data/wall-follow's, which calls this. All
 * points lie in the storey's plane, in metres. Pure.
 *
 *   take(op, plan, by)          one step on the openings of the file, kept on the walls (`holes`) while these are followed
 *   cutOf(plan, id, by, bent)   an opening of the file as a step that cuts one like it, for a copy; `bent`: one in a curved wall too
 *   imaged(f, at, exact)        a door or a window turned over by a mirror image
 *   holeOf(plan, id), along(hole, wall)  an opening of the file by an id, and where it lies in a curved wall
 *   slide(wall, d)              the wall's start has gone d metres along it: its openings keep their place
 *   openings(plan, walls, now)  the plan's changed parts with the moved openings, their doors and windows and the walls they are cut in
 *   grids(plan, ops)            every grid axis of the storey as the steps leave it, or null when they change none
 *   roofs(plan, steps, moved)   the slabs of each roof given another outline, overhang or pitches, by the step that gave it last
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-moves', [], () => {
    const RAD = Math.PI / 180;
    const TIERED = /^(gambrel|mansard)$/;
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const given = (/** @type {any} */ v) => v !== null && v !== undefined && Number.isFinite(Number(v));
    const point = (/** @type {number[]} */ p) => p.slice(0, 2).map((v) => Math.round(v * 1e6) / 1e6 + 0);
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const way = (/** @type {number[][]} */ pts) => { const l = far(pts[0], pts[1]) || 1; return [(pts[1][0] - pts[0][0]) / l, (pts[1][1] - pts[0][1]) / l]; };
    /** A point along a line from its start and across it to the left, and back. @param {number[][]} pts @param {number[]} p */
    const on = (pts, p) => { const u = way(pts); const d = [p[0] - pts[0][0], p[1] - pts[0][1]]; return [u[0] * d[0] + u[1] * d[1], u[0] * d[1] - u[1] * d[0]]; };
    const off = (/** @type {number[][]} */ pts, /** @type {number} */ s, /** @type {number} */ c) => { const u = way(pts); return point([pts[0][0] + u[0] * s - u[1] * c, pts[0][1] + u[1] * s + u[0] * c]); };
    const same = (/** @type {any} */ x, /** @type {any} */ id) => String(x.id) === String(id) || (!!x.guid && x.guid === String(id));

    // ---- doors, windows and openings ----------------------------------------------------------------------------
    /** The opening of the file that an id names, itself or by the door or window in it: its id, what stands in it, its wall and how far along that it lies. @param {any} plan @param {any} id */
    function holeOf(plan, id) {
      const hit = (plan.voids || []).find((/** @type {any} */ x) => same(x, id)); const fill = hit ? null : (plan.fills || []).find((/** @type {any} */ x) => same(x, id));
      const key = hit ? hit.id : fill && fill.void; const wall = hit ? hit.wall : fill && fill.wall;
      if (key === undefined || key === null || wall === undefined || wall === null) return null;
      const cut = hit || (plan.voids || []).find((/** @type {any} */ x) => x.id === key) || null; const fills = (plan.fills || []).filter((/** @type {any} */ x) => x.void === key);
      const pts = cut ? cut.ring : fills.flatMap((/** @type {any} */ x) => [x.origin, [x.origin[0] + Math.cos(x.angle) * num(x.width), x.origin[1] + Math.sin(x.angle) * num(x.width)]]);
      return { id: key, cut, fills, wall, pts };
    }
    /** The wall an opening of the file stands in now, and how it stands there. @param {any} hole holeOf's @param {any} first its wall in the file @param {Map<string, any>} by */
    function standing(hole, first, by) {
      const host = [...new Set(by.values())].find((w) => w.holes && w.holes.has(hole.id)); if (host) return { host, at: host.holes.get(hole.id) };
      const s = hole.pts.map((/** @type {number[]} */ p) => on(first.pts, first.now(p))[0]); const [a, b] = [Math.min(...s), Math.max(...s)];
      return { host: first, at: { hole, offset: a, width: b - a, file: { s: Math.min(...hole.pts.map((/** @type {number[]} */ p) => on(first.from, p)[0])), width: b - a, wall: first }, over: !!first.over, sill: hole.cut ? hole.cut.low : 0, height: hole.cut ? hole.cut.high - hole.cut.low : 0 } };
    }
    /** The same in a curved wall: `line` the tangent at its middle, on which it lies, and `offset` along the arc, as the core has it. @param {any} hole @param {any} wall */
    function along(hole, wall) {
      const { center: c, radius: r, from, turn } = wall.bow; const sign = turn < 0 ? -1 : 1; const whole = 2 * Math.PI; const last = hole.pts.length - 1;
      const pts = last > 1 && far(hole.pts[0], hole.pts[last]) < 1e-6 ? hole.pts.slice(0, -1) : hole.pts; const m = [0, 1].map((k) => pts.reduce((/** @type {number} */ n, /** @type {number[]} */ p) => n + p[k], 0) / (pts.length || 1));
      const a = Math.atan2(m[1] - c[1], m[0] - c[0]); const o = [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; const line = [o, [o[0] - sign * Math.sin(a), o[1] + sign * Math.cos(a)]];
      const s = pts.map((/** @type {number[]} */ p) => on(line, p)[0]); const width = Math.max(...s) - Math.min(...s); let run = (((a - from) * sign) % whole + whole) % whole; if (run > Math.PI + Math.abs(turn) / 2) run -= whole;
      return { host: wall, at: { line, offset: run * r - width / 2, width, file: { s: -width / 2 }, sill: hole.cut ? hole.cut.low : 0, height: hole.cut ? hole.cut.high - hole.cut.low : 0 } };
    }
    /**
     * An opening of the file, with its door or window, as a step that cuts one like it where it stands now, for a copy of it (P-2037): `like` is how the
     * door lies on the wall's line, from the opening's start; null for one not known, gone or in a wall not followed.
     * @param {any} plan @param {any} id @param {Map<string, any>} by @param {boolean} [bent] @returns {any}
     */
    function cutOf(plan, id, by, bent = false) {
      const hole = plan ? holeOf(plan, id) : null; const first = hole && by.get(String(hole.wall)); if (!hole || !first || !first.from || (first.arc && !(bent && first.bow))) return null;
      const { host, at } = first.arc ? along(hole, first) : standing(hole, first, by); if (at.gone || host.arc !== first.arc) return null;
      const line = at.line || first.from; const f = hole.fills.find((/** @type {any} */ x) => same(x, id)) || hole.fills[0]; const put = (/** @type {number[]} */ p) => { const [s, c] = on(line, p); return [s - at.file.s, c]; }; const u = way(line);
      const cut = { wall_id: String(host.id), offset: at.offset, width: at.width, sill: at.sill, height: at.height, fill: f ? (/door/i.test(f.type) ? 'door' : 'window') : null, operation: f ? f.operation : null,
        like: f ? { type: f.type, width: f.width, operation: f.operation, hand: !!f.hand, at: put(f.origin), angle: num(f.angle) - Math.atan2(u[1], u[0]), symbol: f.symbol && f.symbol.length ? f.symbol.map((/** @type {number[][]} */ l) => l.map(put)) : null } : null };
      return at.over ? Object.assign(D.require('data/draft-moves').overturned(cut, 0), { offset: at.offset }) : cut;
    }
    /**
     * A door or a window of the file turned over by a mirror image of the plane. `exact`: its true image, drawn from its other end and hung on the other side;
     * else it keeps its form in its opening, as the core has it where the type states no hand, and so its hinges at the end its wall now begins (P-2071).
     * @param {any} f a plan's fill @param {(p: number[]) => number[]} at @param {boolean} [exact]
     */
    function imaged(f, at, exact = !!f.hand) {
      const u = [Math.cos(num(f.angle)), Math.sin(num(f.angle))]; const o = f.origin; const w = num(f.width); const [a, b] = [at(o), at([o[0] + u[0], o[1] + u[1]])];
      const own = (/** @type {number[]} */ p) => { if (exact) return p; const k = w - 2 * (u[0] * (p[0] - o[0]) + u[1] * (p[1] - o[1])); return [p[0] + u[0] * k, p[1] + u[1] * k]; };
      return Object.assign({ origin: at([o[0] + u[0] * w, o[1] + u[1] * w]), angle: Math.atan2(a[1] - b[1], a[0] - b[0]), operation: exact && typeof f.operation === 'string' ? f.operation.replace(/LEFT|RIGHT/g, (/** @type {string} */ s) => (s === 'LEFT' ? 'RIGHT' : 'LEFT')) : f.operation },
        f.symbol ? { symbol: f.symbol.map((/** @type {number[][]} */ l) => l.map((p) => at(own(p)))) } : {});
    }
    const SIZES = ['offset', 'width', 'sill', 'height'];
    /** @param {any} op @param {any} plan @param {Map<string, any>} by the walls by their ids and GlobalIds @param {any[]} later the openings that go into a wall the steps draw */
    function take(op, plan, by, later) {
      if (!plan || !/^(edit_element|move_opening|transform_elements)$/.test(op.tool)) return;
      if (op.tool === 'edit_element' && !SIZES.some((k) => given(op[k]))) return;
      const ids = op.tool === 'transform_elements' ? op.ids || [] : [op.id]; const seen = new Set();
      for (const id of ids) {
        const hole = by.has(String(id)) ? null : holeOf(plan, id); if (!hole || seen.has(hole.id)) continue;
        seen.add(hole.id);
        const first = by.get(String(hole.wall)); if (!first || !first.from || first.arc || first.redraw) continue;
        if (later.some((x) => x.hole.id === hole.id)) continue;
        const { host, at } = standing(hole, first, by);
        const next = Object.assign({}, at);
        if (op.tool === 'transform_elements') {
          if (op.angle || ids.some((/** @type {any} */ x) => by.get(String(x)) === host)) continue;
          const u = way(host.pts); next.offset += u[0] * num(op.dx) + u[1] * num(op.dy); next.sill += num(op.dz);
        } else for (const k of SIZES) if (given(op[k])) next[k] = Number(op[k]);
        const to = op.tool === 'move_opening' && op.wall_id !== null && op.wall_id !== undefined ? by.get(String(op.wall_id)) : host;
        if (!to) { host.holes.set(hole.id, Object.assign(next, { gone: true })); later.push({ hole, to: String(op.wall_id), at: next }); continue; }
        if (to.arc || !to.from) continue;
        if (to !== host) host.holes.delete(hole.id);
        to.holes.set(hole.id, next);
      }
    }
    /** @param {any} wall @param {number} d */
    const slide = (wall, d) => { for (const x of wall.holes.values()) x.offset -= d; };

    /** @param {any} plan @param {any[]} walls @param {any} now {axes, outlines, voids, fills, devices} the changed ones */
    function openings(plan, walls, now) {
      const set = walls.filter((w) => !w.gone && !w.odd && !w.arc).flatMap((w) => [...w.holes.values()].map((x) => ({ w, x })));
      if (!set.length) return now;
      const moved = new Map(set.map((y) => [y.x.hole.id, y])); const touched = new Set(set.flatMap((y) => [y.w.id, y.x.hole.wall])); const fills = new Set(set.flatMap((y) => y.x.hole.fills.map((/** @type {any} */ f) => f.id)));
      /** Where a point of the opening in the file lies now, as far across the wall as it was, or as the other wall is thick. */
      const placer = (/** @type {{w: any, x: any}} */ { w, x }) => {
        const own = x.file.wall; const k = x.file.width > 0 ? x.width / x.file.width : 1; const thick = own.high - own.low;
        const across = (/** @type {number} */ c) => (w === own || !(thick > 0) ? c : w.low + ((c - own.low / own.set) * own.set / thick) * (w.high - w.low));
        return (/** @type {number[]} */ p) => { const [s, c] = on(own.from, p); const run = (s - x.file.s) * k; return off(w.pts, x.offset + (x.over ? x.width - run : run), across(c)); };
      };
      const outOf = (/** @type {any} */ y) => !!y.x.gone;
      const voids = (now.voids || []).filter((/** @type {any} */ v) => !touched.has(v.wall) && !moved.has(v.id)); const has = new Map((now.voids || []).map((/** @type {any} */ v) => [v.id, v]));
      for (const v of plan.voids || []) {
        const y = moved.get(v.id); if (!y) { if (touched.has(v.wall)) voids.push(has.get(v.id) || v); continue; }
        if (!outOf(y)) voids.push(Object.assign({}, v, { wall: y.w.id, ring: v.ring.map(placer(y)), low: y.x.sill, high: y.x.sill + y.x.height }));
        // The wall it stood in is whole there.
        if (outOf(y) || y.w.id !== v.wall) voids.push(Object.assign({}, v, { low: 0, high: 0 }));
      }
      const parts = set.filter((y) => !outOf(y)).flatMap((y) => y.x.hole.fills.map((/** @type {any} */ f) => ({ f, y, at: placer(y) })));
      const turnOf = (/** @type {any} */ y) => { const [a, b] = [way(y.x.file.wall.from), way(y.w.pts)]; return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]); };
      const lost = set.filter(outOf).flatMap((y) => y.x.hole.fills);
      const doors = new Map(parts.map((x) => [x.f.id, x]));
      const kept = (/** @type {any} */ o) => !fills.has(o.id); const at = new Set(now.outlines.map((/** @type {any} */ o) => o.id));
      const outlines = now.outlines.filter(kept).concat((plan.outlines || []).flatMap((/** @type {any} */ o) => {
        const d = doors.get(o.id); if (d) return [Object.assign({}, o, { rings: o.rings.map((/** @type {number[][]} */ r) => r.map(d.at)) })];
        if (lost.some((f) => f.id === o.id)) return [Object.assign({}, o, { rings: [flat(o.rings[0][0])] })];
        return touched.has(o.id) && !at.has(o.id) ? [o] : [];
      }));
      return Object.assign({}, now, { voids, outlines, fills: now.fills.filter(kept).concat(parts.map(({ f, y, at: place }) => Object.assign({}, f, { wall: y.w.id, width: given(f.width) ? y.x.width / (y.x.file.width || 1) * f.width : f.width },
        y.x.over ? imaged(f, place) : Object.assign({ origin: place(f.origin), angle: f.angle + turnOf(y) }, f.symbol ? { symbol: f.symbol.map((/** @type {number[][]} */ l) => l.map(place)) } : {}))), lost.map((f) => Object.assign({}, f, { symbol: [flat(f.origin)] }))) });
    }
    /** A ring or a line of no size: what is no longer there. @param {number[]} p */
    const flat = (p) => [p, p, p, p].map((q) => q.slice(0, 2));

    // ---- grids --------------------------------------------------------------------------------------------------
    /** @param {any} plan @param {any[]} steps one by one (ai/many-steps `each`) @returns {any[]|null} as the plan's `grids` */
    function grids(plan, steps) {
      const all = (plan && plan.grids) || []; if (!all.length) return null;
      let out = all; const known = (/** @type {any} */ id) => out.some((g) => same(g, id) || g.name === id);
      const edit = (/** @type {any} */ id, /** @type {(g: any) => any[]} */ make) => { out = out.flatMap((g) => (same(g, id) || g.name === id ? make(g) : [g])); };
      const moved = (/** @type {any} */ g, /** @type {(p: number[]) => number[]} */ to) => Object.assign({}, g, { pts: g.pts.map(to) }, g.arc && g.arc.center ? { arc: Object.assign({}, g.arc, { center: to(g.arc.center) }) } : {});
      for (const op of steps) {
        if (!op) continue;
        if (op.tool === 'transform_elements' && !op.angle) for (const id of op.ids || []) { if (known(id)) edit(id, (g) => { const to = (/** @type {number[]} */ p) => point([p[0] + num(op.dx), p[1] + num(op.dy)]); return [Object.assign(moved(g, to), { at: to(g.at || [0, 0]) })]; }); }
        if (op.tool === 'rotate_elements' && Array.isArray(op.about)) for (const id of op.ids || []) { if (known(id)) edit(id, (g) => { const a = num(op.angle) * RAD; const to = (/** @type {number[]} */ p) => { const d = [p[0] - op.about[0], p[1] - op.about[1]]; return point([op.about[0] + Math.cos(a) * d[0] - Math.sin(a) * d[1], op.about[1] + Math.sin(a) * d[0] + Math.cos(a) * d[1]]); }; return [Object.assign(moved(g, to), { at: to(g.at || [0, 0]), angle: num(g.angle) + a })]; }); }
        if (op.tool === 'delete_elements') for (const id of op.ids || []) { if (out.some((g) => same(g, id))) out = out.filter((g) => !same(g, id)); }
        if (op.tool !== 'edit_grid' || !Array.isArray(op.changes)) continue;
        const one = out.find((g) => same(g, op.grid) || g.name === op.grid) || (op.grid ? null : out[0]); if (!one) continue;
        const [c, s] = [Math.cos(num(one.angle)), Math.sin(num(one.angle))]; const o = one.at || [0, 0]; const turned = (/** @type {number[]} */ p) => [c * num(p[0]) - s * num(p[1]), s * num(p[0]) + c * num(p[1])]; const placed = (/** @type {number[]} */ p) => { const q = turned(p); return point([q[0] + o[0], q[1] + o[1]]); };
        const before = op.extend ? new Map(out.filter((g) => g.id === one.id).map((g) => [g.tag, g])) : null; const was = new Map([...(before || new Map()).keys()].map((tag) => [tag, tag]));
        for (const x of op.changes) {
          if (!x) continue;
          if (x.remove !== undefined) was.delete(x.remove); else if (x.rename !== undefined && was.has(x.tag)) { was.set(x.rename, was.get(x.tag)); was.delete(x.tag); }
          if (x.remove !== undefined) edit(one.id, (g) => (g.tag === x.remove ? [] : [g]));
          else if (Array.isArray(x.move)) { const d = turned(x.move); edit(one.id, (g) => (g.tag === x.tag ? [moved(g, (p) => point([p[0] + d[0], p[1] + d[1]]))] : [g])); }
          else if (x.rename !== undefined) edit(one.id, (g) => (g.tag === x.tag ? [Object.assign({}, g, { tag: x.rename })] : [g]));
          else if (x.add && Array.isArray(x.start) && Array.isArray(x.end)) out = out.concat([{ id: one.id, guid: one.guid, name: one.name, tag: x.tag, dir: String(x.add).toUpperCase(), pts: [placed(x.start), placed(x.end)], at: one.at, angle: one.angle }]);
          else if (x.add && x.arc && Array.isArray(x.arc.center)) {
            const r = num(x.arc.radius); const a0 = given(x.arc.start_angle) ? Number(x.arc.start_angle) : 0; let run = given(x.arc.end_angle) ? Number(x.arc.end_angle) - a0 : 360; while (run <= 0) run += 360;
            const n = Math.max(2, Math.ceil(run / 5)); const pts = Array.from({ length: n + 1 }, (_v, i) => { const a = (a0 + run * i / n) * RAD; return placed([num(x.arc.center[0]) + r * Math.cos(a), num(x.arc.center[1]) + r * Math.sin(a)]); });
            out = out.concat([{ id: one.id, guid: one.guid, name: one.name, tag: x.tag, dir: String(x.add).toUpperCase(), pts, at: one.at, angle: one.angle, arc: { center: placed(x.arc.center), own: x.arc.center.slice(0, 2), radius: r, start_angle: given(x.arc.start_angle) ? x.arc.start_angle : null, end_angle: given(x.arc.end_angle) ? x.arc.end_angle : null } }]);
          }
        }
        if (before) out = reaching(out, one.id, before, was);
      }
      return out === all ? null : out;
    }
    /** How far along the line a-b, whose length is the second value, the line c-d crosses it; null when they are parallel. @param {number[][]} l @param {number[][]} m */
    function crossing([a, b], [c, d]) {
      const size = Math.hypot(b[0] - a[0], b[1] - a[1]); const u = [(b[0] - a[0]) / size, (b[1] - a[1]) / size]; const v = [d[0] - c[0], d[1] - c[1]]; const den = u[0] * v[1] - u[1] * v[0];
      return Math.abs(den) < 1e-9 * (Math.hypot(v[0], v[1]) || 1) ? null : ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / den;
    }
    /**
     * A grid's straight axes that no longer reach one that they crossed, made longer with what they had past their outermost crossing, as the core's
     * grid_reach does for edit_grid's extend. @param {any[]} axes the plan's @param {any} id the grid's @param {Map<string, any>} before its axes by tag
     * @param {Map<string, string>} was the tag each had before, by the one it has now
     */
    function reaching(axes, id, before, was) {
      const straight = (/** @type {any} */ g) => g && !g.arc && g.pts.length === 2; const length = (/** @type {any} */ g) => Math.hypot(g.pts[1][0] - g.pts[0][0], g.pts[1][1] - g.pts[0][1]);
      const inside = (/** @type {number|null} */ at, /** @type {number} */ size) => at !== null && at >= -1e-3 && at <= size + 1e-3;
      const now = new Map(axes.filter((g) => g.id === id && was.has(g.tag)).map((g) => [was.get(g.tag), g]));
      return axes.map((g) => {
        const old = g.id === id && was.has(g.tag) ? before.get(/** @type {string} */ (was.get(g.tag))) : null; if (!straight(old) || !straight(g)) return g;
        const size = length(old); const [had, has] = [/** @type {number[]} */ ([]), /** @type {number[]} */ ([])];
        for (const [tag, o] of before) {
          if (o === old || !straight(o)) continue;
          const at = crossing(old.pts, o.pts); if (!inside(at, size) || !inside(crossing(o.pts, old.pts), length(o))) continue;
          had.push(Number(at)); const next = now.get(tag); const there = next ? crossing(g.pts, next.pts) : null; if (there !== null) has.push(there);
        }
        const low = has.length && Math.min(...has) < -1e-6 ? Math.min(...has) - Math.max(Math.min(...had), 0) : 0; const high = has.length && Math.max(...has) > size + 1e-6 ? Math.max(...has) + Math.max(size - Math.max(...had), 0) : size;
        if (low === 0 && high === size) return g;
        const [p, q] = g.pts; const u = [(q[0] - p[0]) / size, (q[1] - p[1]) / size]; const to = (/** @type {number} */ s) => point([p[0] + u[0] * s, p[1] + u[1] * s]);
        return Object.assign({}, g, { pts: [low === 0 ? p : to(low), high === size ? q : to(high)] });
      });
    }

    // ---- roofs --------------------------------------------------------------------------------------------------
    /** The convex ring round some points, counter-clockwise. @param {number[][]} pts */
    function hull(pts) {
      const p = pts.map(point).sort((a, b) => a[0] - b[0] || a[1] - b[1]); const turn = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const half = (/** @type {number[][]} */ list) => { const h = /** @type {number[][]} */ ([]); for (const q of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 1e-6) h.pop(); h.push(q); } return h.slice(0, -1); };
      return half(p).concat(half(p.slice().reverse()));
    }
    /** A convex counter-clockwise ring with every side moved d out, or in. @param {number[][]} r @param {number} d */
    const grown = (r, d) => r.map((p, i) => {
      const m = way([r[(i + r.length - 1) % r.length], p]); const n = way([p, r[(i + 1) % r.length]]); const [a, b] = [[m[1], -m[0]], [n[1], -n[0]]]; const k = 1 + a[0] * b[0] + a[1] * b[1];
      return point([p[0] + (a[0] + b[0]) / k * d, p[1] + (a[1] + b[1]) / k * d]);
    });
    /**
     * A roof's faces in plan: over its outline with the overhang, each side's face or, without the form, the outline alone. Null for an outline with
     * inner corners and slopes, whose faces only the core knows; then it is drawn by its edge.
     * @param {{shape: string|null, outline: number[][], overhang: number|null, pitches: Array<number|null>|null}} x @returns {number[][][]}
     */
    function facesOf(x) {
      const kit = D.require('data/roof-faces'); const ring = kit.tidyRing(x.outline); const n = ring.length; const wide = kit.widen(ring, num(x.overhang));
      if (n < 3) return [];
      if (TIERED.test(x.shape || '')) { const got = kit.roofFaces({ shape: x.shape, outline: ring, overhang: x.overhang, pitch: 25, break: x.break, direction: x.shape === 'gambrel' ? ridgeOf(x) : null }, null); return got ? got.faces.map((/** @type {any} */ y) => y.ring) : [wide]; }
      if (!kit.convex(ring) || x.overhang === null || !x.shape || x.shape === 'flat' || x.shape === 'shed') return [wide];
      if (x.pitches) {
        if (x.pitches.length !== n || n !== x.outline.length) return [wide];
        // The sides from each corner to the next: a ring given clockwise has been turned round.
        const back = kit.area(x.outline) < 0; const of = (/** @type {number} */ i) => /** @type {any} */ (x.pitches)[back ? (2 * n - 2 - i) % n : i];
        const sides = kit.sidesOf(ring).map((/** @type {any} */ s, /** @type {number} */ i) => ({ s, pitch: of(i) })).filter((/** @type {any} */ y) => given(y.pitch) && Number(y.pitch) > 0);
        const got = kit.envelope(wide, sides.map((/** @type {any} */ y) => kit.rising(y.s.p, y.s.n, Math.tan(Number(y.pitch) * RAD)))); return got.length ? got.map((/** @type {any} */ y) => y.ring) : [wide];
      }
      const got = kit.roofFaces({ shape: x.shape, outline: ring, overhang: x.overhang, pitch: 45, direction: x.shape === 'gable' ? ridgeOf(x) : null }, null); return got ? got.faces.map((/** @type {any} */ y) => y.ring) : [wide];
    }
    /** The direction of a gable roof's ridge in the file, in degrees; null for the longer side's. @param {any} x */
    const ridgeOf = (x) => (given(x.ridge) ? x.ridge : null);
    /**
     * @param {any} plan @param {any[]} steps one by one @param {(id: any, after: any[]) => ((p: number[]) => number[])|null} moved how steps take an element
     * @returns {Map<any, {rings: number[][][], after: any[]}>} by the slab's id; `after` the steps that come after the one that shaped it
     */
    function roofs(plan, steps, moved) {
      const out = new Map(); const now = new Map();
      steps.forEach((op, i) => {
        if (!op || op.tool !== 'edit_element' || !['outline', 'overhang', 'pitches', 'break'].some((k) => op[k] !== undefined && op[k] !== null)) return;
        const roof = ((plan && plan.roofs) || []).find((/** @type {any} */ x) => same(x, op.id)); if (!roof) return; const tiered = TIERED.test(roof.shape || ''); if (tiered ? Array.isArray(op.pitches) : given(op.break) && ![op.outline, op.overhang, op.pitches].some(given)) return;
        const slabs = (plan.outlines || []).filter((/** @type {any} */ x) => roof.parts.includes(x.id)); if (!slabs.length) return;
        let is = now.get(roof.id);
        if (!is) {
          const rings = slabs.flatMap((/** @type {any} */ x) => { const to = moved(x.id, steps.slice(0, i)); return x.rings.map((/** @type {number[][]} */ r) => (to ? r.map(to) : r)); });
          const edge = hull(rings.flat()); const over = overhangOf(roof, slabs); const inset = tiered ? breakOf(rings, slabs, edge, over) : null; if (tiered && inset === null) return;
          is = { shape: roof.shape || null, overhang: over, outline: grown(edge, -(over || 0)), pitches: null, ridge: /^(gable|gambrel)$/.test(roof.shape || '') ? ridge(rings, edge) : null, break: inset };
        }
        is = Object.assign({}, is, Array.isArray(op.outline) && op.outline.length >= 3 ? { outline: D.require('data/arc-outline').chords(op.outline).map(point), pitches: null } : {}, given(op.overhang) ? { overhang: Number(op.overhang) } : {}, tiered && given(op.break) ? { break: Number(op.break) } : {});
        if (Array.isArray(op.pitches)) Object.assign(is, { shape: 'hip', pitches: Array.isArray(op.outline) ? op.pitches : [] });
        now.set(roof.id, is);
        const faces = facesOf(is); if (!faces.length) return;
        // A slab per face; the last one has those that no slab is left for, and one left over is gone.
        slabs.forEach((/** @type {any} */ x, /** @type {number} */ k) => out.set(x.id, { rings: k < slabs.length - 1 ? (faces[k] ? [faces[k]] : [flat(faces[0][0])]) : faces.length > k ? faces.slice(k) : [flat(faces[0][0])], after: steps.slice(i + 1) }));
      });
      return out;
    }
    /** How far a roof reaches over its outline, whose lowest corner it is placed in (core create_roof); null when it does not stand so. @param {any} roof @param {any[]} slabs */
    function overhangOf(roof, slabs) {
      if (!Array.isArray(roof.at)) return null;
      const pts = slabs.flatMap((x) => x.rings.flat()); const [x, y] = [0, 1].map((k) => roof.at[k] - Math.min(...pts.map((/** @type {number[]} */ p) => p[k])));
      return x > -0.002 && Math.abs(x - y) < 0.002 ? Math.max(0, x) : null;
    }
    /**
     * How far in from the outline a gambrel's or mansard's slope changes, by its lower faces: each reaches over the overhang and up to the break
     * (P-1774). Null where the slabs do not tell it, as over an outline with inner corners. @param {number[][][]} rings in the storey's plane now
     * @param {any[]} slabs with the planes of their undersides @param {number[][]} edge the line round them all @param {number|null} over
     */
    function breakOf(rings, slabs, edge, over) {
      const area = (/** @type {number[][]} */ r) => Math.abs(D.require('data/roof-faces').area(r)); if (over === null || slabs.some((x) => !x.under || x.rings.length !== 1)) return null;
      if (Math.abs(area(edge) - rings.reduce((sum, r) => sum + area(r), 0)) > 0.01 * area(edge)) return null;
      const steep = slabs.map((x) => Math.hypot(x.under[0], x.under[1])); const most = Math.max(...steep); if (most - Math.min(...steep) < 1e-3) return null;
      const deep = slabs.filter((_x, i) => most - steep[i] < 1e-3).map((x) => { const l = Math.hypot(x.under[0], x.under[1]); const s = x.rings[0].map((/** @type {number[]} */ p) => (p[0] * x.under[0] + p[1] * x.under[1]) / l); return Math.max(...s) - Math.min(...s); });
      const inset = deep[0] - over; return inset > 0.001 && deep.every((v) => Math.abs(v - deep[0]) < 0.005) ? Math.round(inset * 1e6) / 1e6 : null;
    }
    /** A drafted roof with its faces in plan, for the drawing of it; as it is where only the core knows them. @param {any} op create_roof's */
    function drawn(op) {
      if (!op || op.tool !== 'create_roof' || !Array.isArray(op.outline) || op.outline.some((/** @type {number[]} */ p) => p.length > 2)) return op;
      const got = D.require('data/roof-faces').roofFaces(op, null); return got ? Object.assign({}, op, { faces: got.faces.map((/** @type {any} */ y) => y.ring) }) : op;
    }
    /** The direction of the line two faces share, inside the edge round them both. @param {number[][][]} rings @param {number[][]} edge */
    function ridge(rings, edge) {
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const [a, b] = [r[i], r[(i + 1) % r.length]]; if (far(a, b) < 0.1) continue; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (edge.every((p, k) => on([p, edge[(k + 1) % edge.length]], m)[1] > 0.05)) return Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;
      }
      return null;
    }
    /**
     * How far a step that moves one door, window or its opening slides it along its wall, in metres; null when it moves anything else, or
     * anything across the wall or up, or when the plan does not have it. @param {any[]|null|undefined} storeys the plan's @param {any} op
     */
    function alongOf(storeys, op) {
      if (!op || op.tool !== 'transform_elements' || op.follow || op.angle || (op.ids || []).length !== 1 || Math.abs(num(op.dz)) > 0.0005) return null;
      for (const plan of storeys || []) {
        const fill = (plan.fills || []).find((/** @type {any} */ x) => same(x, op.ids[0]) || (given(x.void) && same({ id: x.void }, op.ids[0])));
        if (!fill || !given(fill.wall) || !Number.isFinite(fill.angle)) continue;
        const [c, s] = [Math.cos(fill.angle), Math.sin(fill.angle)]; const along = num(op.dx) * c + num(op.dy) * s;
        return Math.abs(num(op.dy) * c - num(op.dx) * s) < 0.005 && Math.abs(along) >= 0.0005 ? Math.abs(along) : null;
      }
      return null;
    }
    return { holeOf, along, cutOf, imaged, take, slide, openings, grids, roofs, facesOf, drawn, alongOf, overhangOf, breakOf, ridge };
  });
})();
