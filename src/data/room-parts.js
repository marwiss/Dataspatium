// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which rooms the steps of a change set divide or lay together (P-906), read from the storeys' plans (data/ifc-step) before the core
 * has tried the steps: a wall or a room separation line drawn across a room (IfcSpace), a wall moved into one, and the rooms on both sides of a wall deleted;
 * and of a room chosen, whether the walls that stand divide it or part it from no other (P-937).
 * It only says where split_space and join_spaces may be offered; the core reads the walls' topology and decides. A room's parts are
 * counted on a grid of squares that the walls stand in the way on, so that several walls together, and rooms of any form, count alike.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/room-parts', [], () => {
    /** The least part that counts as a room (m², as the core's), and the squares along the longer side: at least so many, more in
     * a large room so that one is no wider than FINE (m), for a wall must meet what it ends at (G377: 0.15 m short divides nothing). */
    const LEAST = 0.5; const SQUARES = 160; const FINE = 0.05; const MOST = 480; const BESIDE = 0.1;
    const isWall = (type) => /^IfcWall/i.test(String(type || ''));
    /** What parts two rooms: a wall, and a glass wall by its panes and mullions; beside them a room separation line. */
    const parts = (type) => /^Ifc(Wall|CurtainWall|Plate|Member)/i.test(String(type || ''));
    /** The widest wall that may have stood between two rooms, and the least width that lies open between them (m). */
    const GAP = 0.6; const OPEN = 0.6;
    const isRoom = (type) => /^IfcSpace$/i.test(String(type || ''));

    /** Whether a point lies in a room's rings (the outer one and its holes). @param {number[][][]} rings @param {number} x @param {number} y */
    function inside(rings, x, y) {
      let odd = false;
      for (const r of rings) {
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
        }
      }
      return odd;
    }
    /** How far a point lies from the line between two others. */
    function off(p, a, b) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
      const k = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
      return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy);
    }

    /**
     * How many rooms walls make of one. @param {number[][][]} rings its outline and holes, metres in the storey's plane
     * @param {Array<{pts: number[][], t: number}>} walls their axes and thickness @returns {number}
     */
    function countParts(rings, walls) {
      const xs = rings[0].map((p) => p[0]); const ys = rings[0].map((p) => p[1]);
      const x0 = Math.min(...xs); const y0 = Math.min(...ys); const w = Math.max(...xs) - x0; const d = Math.max(...ys) - y0;
      const size = Math.max(w, d) / Math.min(MOST, Math.max(SQUARES, Math.ceil(Math.max(w, d) / FINE)));
      if (!(size > 0)) return 0;
      const nx = Math.ceil(w / size); const ny = Math.ceil(d / size);
      const lines = walls.flatMap(({ pts, t }) => pts.slice(1).map((b, i) => {
        // A free end is square and reaches a square of the grid on, a corner of the wall's own is round.
        const a = pts[i]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return { a, b, l, r: Math.max(t / 2, size * 0.75), from: i ? -Infinity : -size, to: i === pts.length - 2 ? l + size : Infinity };
      }));
      const under = (p, x) => { const k = ((p[0] - x.a[0]) * (x.b[0] - x.a[0]) + (p[1] - x.a[1]) * (x.b[1] - x.a[1])) / x.l; return k >= x.from && k <= x.to && (k < 0 && x.from < -size || k > x.l && x.to > x.l + size ? off(p, x.a, x.b) : Math.abs((p[0] - x.a[0]) * (x.b[1] - x.a[1]) - (p[1] - x.a[1]) * (x.b[0] - x.a[0])) / x.l) <= x.r; };
      // 1 floor not yet counted, 0 a wall, outside or counted.
      const floor = new Uint8Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const p = [x0 + (i + 0.5) * size, y0 + (j + 0.5) * size];
        if (inside(rings, p[0], p[1]) && !lines.some((l) => under(p, l))) floor[j * nx + i] = 1;
      }
      let parts = 0;
      for (let k = 0; k < floor.length; k++) {
        if (!floor[k]) continue;
        const stack = [k]; floor[k] = 0; let n = 0;
        while (stack.length) {
          const c = /** @type {number} */ (stack.pop()); const i = c % nx; n++;
          for (const q of [i ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx]) if (q >= 0 && q < floor.length && floor[q]) { floor[q] = 0; stack.push(q); }
        }
        if (n * size * size >= LEAST) parts++;
      }
      return parts;
    }

    /** The rooms of a plan with an outline. @param {any} plan */
    const roomsOf = (plan) => ((plan && plan.outlines) || []).filter((o) => isRoom(o.type) && Array.isArray(o.rings) && o.rings.length && o.rings[0].length > 2);
    /** A room's number and name. @param {any} r */
    const nameOf = (r) => [...new Set([r.name, r.called].map((x) => String(x || '').trim()).filter(Boolean))].join(' ');
    /** A wall's thickness in the plan, by its outline across its axis. */
    function thicknessOf(plan, axis) {
      const a = axis.pts[0]; const b = axis.pts[axis.pts.length - 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const across = ((plan && plan.outlines) || []).filter((o) => String(o.id) === String(axis.id)).flatMap((o) => o.rings.flat()).map((p) => ((p[0] - a[0]) * -(b[1] - a[1]) + (p[1] - a[1]) * (b[0] - a[0])) / l);
      return across.length && axis.pts.length === 2 ? Math.max(...across) - Math.min(...across) : 0.2;
    }

    /**
     * What may be offered for a change set: {kind: 'split', id, name, n} for a room its walls divide in n, and {kind: 'join', ids,
     * names} for rooms no wall parts any more. `known` keeps what was found while a plan without the steps was at hand, since the
     * plan of a preview has the new walls and lacks those deleted; an offer goes with the step it came of, and once it is taken.
     * @param {any[]} steps the change set's @param {(storey: string) => any} planOf @param {any[]} plans every storey's plan
     * @param {Map<string, any>} known the caller's own, empty at first @param {number} [had] how many of the steps the plans have already
     * @returns {Array<{kind: 'split', id: any, name: string, n: number}|{kind: 'join', ids: any[], names: string[]}>}
     */
    function offers(steps, planOf, plans, known, had = 0) {
      const many = D.require('ai/many-steps'); const wallGap = D.require('ui/bearbeta/wall-gap');
      const ops = many.each(steps || []); const key = (op) => JSON.stringify([op.tool, op.ids || null, op.id, op.storey || null, op.start || null, op.end || null, op.through || null, op.dx, op.dy, op.angle]);
      const now = new Set(ops.map(key));
      for (const [k, x] of known) if (!x.of.every((/** @type {string} */ s) => now.has(s))) known.delete(k);
      const drawn = /** @type {Map<any, Array<{key: string, pts: number[][], t: number}>>} */ (new Map());
      for (const op of ops) {
        if ((op.tool !== 'create_wall' && op.tool !== 'create_separation_line') || !op.start || !op.end) continue;
        const by = op.ref ? wallGap.movedBy(ops, [op.ref]) : [0, 0]; const plan = planOf(op.storey);
        if (!by || !plan) continue;
        const pts = [op.start, ...(op.through ? [op.through] : []), op.end].map((p) => [p[0] + by[0], p[1] + by[1]]);
        drawn.set(plan, (drawn.get(plan) || []).concat([{ key: key(op), pts, t: op.tool === 'create_wall' ? Number(op.thickness) || 0.2 : 0 }]));
      }
      for (const [plan, walls] of drawn) {
        const stand = (plan.axes || []).filter((a) => isWall(a.type) && a.pts && a.pts.length > 1).map((a) => ({ pts: a.pts, t: thicknessOf(plan, a) }));
        for (const room of roomsOf(plan)) {
          const over = walls.filter((x) => x.pts.slice(1).some((b, i) => crosses(room.rings, x.pts[i], b)));
          if (!over.length) continue;
          const old = stand.filter((x) => x.pts.slice(1).some((b, i) => crosses(room.rings, x.pts[i], b)));
          const n = countParts(room.rings, old.concat(over));
          if (n > 1 && n > countParts(room.rings, old)) known.set('split:' + room.id, { kind: 'split', id: room.id, guid: room.guid, name: nameOf(room), n, of: over.map((x) => x.key) });
        }
      }
      moved(many.each((steps || []).slice(had)), plans || [], key, known, drawn);
      for (const op of ops) {
        if (op.tool !== 'delete_elements') continue;
        const gone = new Set((op.ids || []).map(String));
        for (const plan of plans || []) for (const a of (plan && plan.axes) || []) {
          if (!isWall(a.type) || !a.pts || a.pts.length !== 2 || !(gone.has(String(a.id)) || gone.has(String(a.guid)))) continue;
          const beside = roomsBeside(plan, a);
          if (beside.length > 1) known.set('join:' + a.id, { kind: 'join', rooms: beside.map((r) => ({ id: r.id, guid: r.guid, name: nameOf(r) })), of: [key(op)] });
        }
      }
      const taken = new Set(ops.flatMap((op) => (op.tool === 'split_space' ? [op.id] : ['join_spaces', 'delete_elements'].includes(op.tool) ? op.ids || [] : [])).map(String));
      const free = (r) => !taken.has(String(r.id)) && !taken.has(String(r.guid));
      const out = /** @type {any[]} */ ([]); let sets = /** @type {any[][]} */ ([]);
      for (const x of known.values()) {
        if (x.kind === 'split') { if (free(x)) out.push({ kind: 'split', id: x.id, name: x.name, n: x.n }); continue; }
        const rooms = x.rooms.filter(free);
        if (rooms.length < 2) continue;
        // Rooms that two walls deleted lay together one after the other become one.
        const met = sets.filter((s) => s.some((r) => rooms.some((q) => q.id === r.id)));
        sets = sets.filter((s) => !met.includes(s)).concat([[...new Map(met.concat([rooms]).flat().map((r) => [r.id, r])).values()]]);
      }
      return out.concat(sets.map((s) => ({ kind: 'join', ids: s.map((r) => r.id), names: s.map((r) => r.name) })));
    }
    /** Whether a line runs in a room for more than a hand's breadth. */
    function crosses(rings, a, b) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(2, Math.min(400, Math.ceil(l / 0.1))); let within = 0;
      for (let i = 0; i < n; i++) { const k = (i + 0.5) / n; if (inside(rings, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)) within++; }
      return within * l / n > 0.15;
    }
    /** The rooms along a wall's two sides, when there are some on both. */
    function roomsBeside(plan, axis) { const [left, right] = sides(plan, axis, roomsOf(plan)); return left.length && right.length ? [...new Set(left.concat(right))] : []; }
    /** Which of the rooms lie along each of a wall's sides. */
    function sides(plan, axis, rooms) {
      const a = axis.pts[0]; const b = axis.pts[axis.pts.length - 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const t = thicknessOf(plan, axis) / 2 + BESIDE;
      if (!(l > 0)) return [[], []];
      const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; const steps = Math.max(3, Math.min(400, Math.ceil(l / 0.1)));
      const side = (sign) => rooms.filter((r) => { let hits = 0; for (let i = 0; i < steps; i++) { const k = (i + 0.5) / steps; if (inside(r.rings, a[0] + (b[0] - a[0]) * k + n[0] * t * sign, a[1] + (b[1] - a[1]) * k + n[1] * t * sign)) hits++; } return hits * l / steps > 0.25; });
      return [side(1), side(-1)];
    }
    /** The rooms that walls of the file moved or drawn out by the steps divide, and those they no longer part (P-1211); a room follows a wall that bounded it before. */
    function moved(ops, plans, key, known, drawn) {
      if (!ops.some((op) => ['transform_elements', 'edit_element', 'rotate_elements'].includes(op.tool))) return;
      const same = (/** @type {any} */ w) => w.pts.every((p, i) => Math.hypot(p[0] - w.from[i][0], p[1] - w.from[i][1]) < 1e-6);
      const said = new Set(ops.map(key)); const where = (/** @type {any} */ plan) => String(plan.id || plan.name);
      for (const plan of plans) {
        const list = D.require('data/wall-follow').wallsOf(plan, ops, () => false); const gone = list.filter((w) => !w.gone && !w.odd && !w.arc && !same(w));
        for (const [k, x] of known) if (x.moved === where(plan) && x.of.every((/** @type {string} */ s) => said.has(s))) known.delete(k);
        if (!gone.length) continue;
        const axes = new Map((plan.axes || []).map((a) => [a.id, a])); const was = (w) => ({ pts: axes.get(w.id).pts, t: thicknessOf(plan, axes.get(w.id)) });
        const before = list.map(was); const now = list.filter((w) => !w.gone && !w.odd).map((w) => Object.assign({ id: w.id }, same(w) ? was(w) : { pts: w.pts, t: was(w).t * w.set }));
        for (const room of roomsOf(plan)) {
          const over = gone.filter((w) => runsIn(room.rings, w.pts) && !bounds(room, plan, axes.get(w.id)));
          if (!over.length) continue;
          const n = countParts(room.rings, now.filter((x) => runsIn(room.rings, x.pts)));
          if (n < 2 || n <= countParts(room.rings, before.filter((x) => runsIn(room.rings, x.pts)))) continue;
          const mine = new Set(over.flatMap((w) => [String(w.id), w.guid]));
          known.set('split:' + room.id, { kind: 'split', id: room.id, guid: room.guid, name: nameOf(room), n, of: ops.filter((op) => [].concat(op.ids || [], op.id === undefined ? [] : op.id).some((id) => mine.has(String(id)))).map(key) });
        }
        // Two rooms with the wall between them moved away lie open to each other. One that a wall now divides is divided first.
        const stand = between(plan, (a) => { const w = list.find((x) => x.id === a.id); return !w || w.odd || (!w.gone && same(w)) ? undefined : w.gone ? null : now.find((x) => x.id === a.id); }, drawn.get(plan) || []);
        for (const w of stand ? gone : []) {
          const rooms = roomsBeside(plan, axes.get(w.id)).filter((r) => !known.has('split:' + r.id)); if (rooms.length < 2) continue;
          // Moved across into one of them it bounds them both still, and they follow it.
          if (along(w.pts, axes.get(w.id).pts) && rooms.some((r) => runsIn(r.rings, w.pts))) continue;
          const met = [rooms[0]]; for (let i = 0; i < met.length; i++) for (const r of openTo(met[i], rooms, stand)) if (!met.includes(r)) met.push(r);
          if (met.length < 2 || roomsOf(plan).some((r) => !met.includes(r) && met.some((q) => overlap(r, q)))) continue;
          known.set('join:' + w.id, { kind: 'join', moved: where(plan), rooms: met.map((r) => ({ id: r.id, guid: r.guid, name: nameOf(r) })), of: ops.filter((op) => [].concat(op.ids || [], op.id === undefined ? [] : op.id).some((id) => [String(w.id), w.guid].includes(String(id)))).map(key) });
        }
      }
    }
    /**
     * What parts the rooms of a plan, for openTo: walls, glass and separation lines, `placed` giving a wall that has moved its line, null for one that is gone;
     * null when the plan has some without their place. @param {any} plan @param {(axis: any) => any} [placed]
     * @param {any[]} [more] what the steps draw
     */
    function between(plan, placed = () => undefined, more = []) {
      if ((plan.lines || []).some((x) => !x.pts) || Object.keys(plan.unread || {}).some((x) => /^Ifc(Wall|CurtainWall)/i.test(x))) return null;
      const lined = (a) => parts(a.type) && a.pts && a.pts.length > 1; const away = new Set();
      const axes = (plan.axes || []).filter(lined).flatMap((a) => {
        const old = { type: a.type, pts: a.pts, t: isWall(a.type) ? thicknessOf(plan, a) : 0 }; const at = isWall(a.type) ? placed(a) : undefined; if (at === undefined) return [old];
        away.add(String(a.id)); return at ? [Object.assign({ type: a.type }, at)] : [];
      });
      // A wall that has moved is there by its line alone: its outline is where it was.
      return axes.concat(more.map((x) => ({ type: 'IfcWall', pts: x.pts, t: x.t })), (plan.lines || []).filter((x) => x.pts.length > 1).map((x) => ({ type: 'IfcVirtualElement', pts: x.pts, t: 0 })),
        (plan.outlines || []).filter((o) => parts(o.type) && !away.has(String(o.id))).flatMap((o) => o.rings.map((pts) => ({ type: o.type, pts, t: 0, ring: true }))));
    }
    /** Whether two lines run the same way, or the opposite. */
    const along = (/** @type {number[][]} */ p, /** @type {number[][]} */ q) => { const [a, b] = [p, q].map((x) => { const e = x[x.length - 1]; const l = Math.hypot(e[0] - x[0][0], e[1] - x[0][1]) || 1; return [(e[0] - x[0][0]) / l, (e[1] - x[0][1]) / l]; }); return Math.abs(a[0] * b[1] - a[1] * b[0]) < 0.02; };
    const runsIn = (rings, pts) => pts.slice(1).some((b, i) => crosses(rings, pts[i], b));
    /** Whether a wall has a room along one of its sides alone, so that it bounds it. */
    function bounds(room, plan, axis) { const [left, right] = sides(plan, axis, [room]); return left.length !== right.length; }
    /** Whether two rooms share floor. */
    function overlap(a, b) {
      const xs = b.rings[0].map((p) => p[0]); const ys = b.rings[0].map((p) => p[1]); const x0 = Math.min(...xs); const y0 = Math.min(...ys); const w = Math.max(...xs) - x0; const d = Math.max(...ys) - y0;
      for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) { const x = x0 + w * (i + 0.5) / 7; const y = y0 + d * (j + 0.5) / 7; if (inside(b.rings, x, y) && inside(a.rings, x, y)) return true; }
      return false;
    }
    /** The rooms beside a room that nothing stands between for at least OPEN metres. @param {any} room @param {any[]} rooms @param {any[]} lines lines and outlines that part rooms */
    function openTo(room, rooms, lines) {
      const all = room.rings.flat(); const box = [Math.min(...all.map((p) => p[0])) - GAP, Math.min(...all.map((p) => p[1])) - GAP, Math.max(...all.map((p) => p[0])) + GAP, Math.max(...all.map((p) => p[1])) + GAP];
      const near = (pts, r) => Math.max(...pts.map((p) => p[0])) >= box[0] - r && Math.min(...pts.map((p) => p[0])) <= box[2] + r && Math.max(...pts.map((p) => p[1])) >= box[1] - r && Math.min(...pts.map((p) => p[1])) <= box[3] + r;
      const others = rooms.filter((r) => r !== room && near(r.rings[0], 0)); if (!others.length) return [];
      const stand = lines.filter((x) => near(x.pts, x.t || 0)); const wide = new Map(); const STEP = 0.1;
      const stops = (x, y) => stand.some((s) => (s.ring ? inside([s.pts], x, y) : s.pts.slice(1).some((b, i) => off([x, y], s.pts[i], b) <= Math.max(s.t / 2, 0.025))));
      for (const ring of room.rings) for (let i = 0; i < ring.length; i++) {
        const a = ring[i]; const b = ring[(i + 1) % ring.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.01) continue;
        const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const k = Math.ceil(l / STEP);
        for (let j = 0; j < k; j++) {
          const p = [a[0] + u[0] * l * (j + 0.5) / k, a[1] + u[1] * l * (j + 0.5) / k]; const s = inside(room.rings, p[0] - u[1] * 0.02, p[1] + u[0] * 0.02) ? -1 : 1;
          for (let d = 0.02; d <= GAP; d += 0.04) {
            const x = p[0] - u[1] * d * s; const y = p[1] + u[0] * d * s;
            if (stops(x, y)) break;
            const hit = others.find((r) => inside(r.rings, x, y)); if (hit) { wide.set(hit, (wide.get(hit) || 0) + l / k); break; }
          }
        }
      }
      return [...wide].filter(([, w]) => w >= OPEN).map(([r]) => r);
    }
    /**
     * What a room as it stands in the plan is fit for: `split` when walls or separation lines divide it, `join` with the rooms it lies open to. A
     * room that others lie in (a storey's gross area) is fit for neither, and rooms beside a wall or a line whose place the plan does not have are not joined.
     * @param {any} plan @param {any} id @returns {{split: {id: any, name: string, n: number}|null, join: {ids: any[], names: string[]}|null}}
     */
    function ofRoom(plan, id) {
      const none = { split: null, join: null }; const all = roomsOf(plan); const room = all.find((r) => String(r.id) === String(id));
      if (!room || all.some((r) => r !== room && (overlap(room, r) || overlap(r, room)))) return none;
      const axes = (plan.axes || []).filter((a) => parts(a.type) && a.pts && a.pts.length > 1).map((a) => ({ type: a.type, pts: a.pts, t: isWall(a.type) ? thicknessOf(plan, a) : 0 }));
      const lines = plan.lines || []; for (const x of lines) if (x.pts && x.pts.length > 1) axes.push({ type: 'IfcVirtualElement', pts: x.pts, t: 0 });
      const n = countParts(room.rings, axes.filter((x) => /^Ifc(Wall|Virtual)/i.test(x.type) && runsIn(room.rings, x.pts)));
      const split = n > 1 ? { id: room.id, name: nameOf(room), n } : null;
      const stand = split ? null : between(plan); if (!stand) return { split, join: null };
      const rooms = all.filter((r) => !all.some((q) => q !== r && overlap(r, q))); const met = [room];
      for (let i = 0; i < met.length; i++) for (const r of openTo(met[i], rooms, stand)) if (!met.includes(r)) met.push(r);
      return { split: null, join: met.length > 1 ? { ids: met.map((r) => r.id), names: met.map(nameOf) } : null };
    }
    return { offers, ofRoom, countParts, inside };
  });
})();
