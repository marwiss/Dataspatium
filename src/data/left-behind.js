// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a wall that the steps of a change set move leaves behind: a roof over it, whose outline the core keeps (P-1243), and the
 * floorings, ceilings and wall finishes of the rooms along it, which are fitted to the room only when told to (P-1249), and the slabs
 * with a side along it, the footings under it and the claddings whose ends or holes no longer are the wall's. Found here, with the outline that lets the roof, the slab or the footing follow;
 * edit_element and update_coverings do it. All points lie in the storey's plane, in metres. Pure.
 *
 *   follows(ring, moves)            a roof's outline with the sides over moved walls moved along, or null when none follows
 *   roofs(ops, plan, o)             the roofs whose walls have moved since the roof was given its outline
 *   lain(ring, at, pitches)         a roof's outline and pitches as the steps have moved, turned or mirrored the roof
 *   bases(ops, plan, o)             the slabs and footings along moved walls, with their new outlines
 *   beyond(plan, all)               the storeys beside, whose walls bases and roofs also take
 *   laid(x, now)                    the steps that give a slab or a footing of bases its new outline
 *   clads(ops, plan, o)             the walls whose cladding no longer fits them
 *   stood(plan, into)               what clads needs of the plan before the steps, once a preview has them
 *   rooms(ops, plan, o)             the rooms with coverings along moved walls, since those were fitted last
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/left-behind', [], () => {
    /** How far a roof's side may lie from the wall it is over, its overhang with it; and a room's side from the wall's line. */
    const OVER = 1.5; const ALONG = 0.5;
    /** How far a footing's side may lie from the wall that stands on it. */ const UNDER = 0.8;
    const PARALLEL = 0.02; const SAME = 1e-3; const STILL = [1, 0, 0, 1, 0, 0];
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const given = (/** @type {any} */ v) => v !== undefined && v !== null;
    const less = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] - b[0], a[1] - b[1]];
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1];
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[1] - a[1] * b[0];
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const way = (/** @type {number[][]} */ l) => { const d = far(l[0], l[1]) || 1; return [(l[1][0] - l[0][0]) / d, (l[1][1] - l[0][1]) / d]; };
    const area = (/** @type {number[][]} */ r) => r.reduce((n, p, i) => n + cross(p, r[(i + 1) % r.length]), 0) / 2;
    const sides = (/** @type {number[][]} */ r) => r.map((p, i) => [p, r[(i + 1) % r.length]]).filter((s) => far(s[0], s[1]) > 1e-4);
    const ends = (/** @type {any[]} */ pts) => [pts[0], pts[pts.length - 1]].map((p) => p.slice(0, 2));
    const within = (/** @type {number[]} */ p, /** @type {number[][]} */ r) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
    /** How far a line that runs along a side lies from it and how much of it runs there; null when it does not. @param {number[][]} side @param {number[][]} line @param {number} most */
    function beside(side, line, most) {
      const u = way(line); if (Math.abs(cross(u, way(side))) > PARALLEL) return null;
      const s = side.map((p) => dot(u, less(p, line[0]))); const shared = Math.min(Math.max(...s), far(line[0], line[1])) - Math.max(Math.min(...s), 0); const gap = Math.abs(cross(u, less(side[0], line[0])));
      return shared > 0.05 && gap <= most ? { gap, shared } : null;
    }
    /** What a step that moves, turns or mirrors does to a point: [a, b, c, d, e, f] takes (x, y) to (a x + c y + e, b x + d y + f); null for any other step. @param {any} op @returns {number[]|null} */
    function motion(op) {
      const about = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ d, /** @type {number[]} */ p) => [a, b, c, d, p[0] - a * p[0] - c * p[1], p[1] - b * p[0] - d * p[1]];
      if (op.tool === 'transform_elements') return [1, 0, 0, 1, num(op.dx), num(op.dy)];
      if (op.tool === 'rotate_elements' && Array.isArray(op.about)) { const a = num(op.angle) * Math.PI / 180; const [c, s] = [Math.cos(a), Math.sin(a)]; return about(c, s, -s, c, op.about); }
      if (op.tool === 'mirror_elements' && Array.isArray(op.start) && Array.isArray(op.end) && far(op.start, op.end) > 0.01) { const u = way([op.start, op.end]); const [c, s] = [u[0] * u[0] - u[1] * u[1], 2 * u[0] * u[1]]; return about(c, s, s, -c, op.start); }
      return null;
    }
    const put = (/** @type {number[]} */ m, /** @type {number[]} */ p) => [tidy(m[0] * p[0] + m[2] * p[1] + m[4]), tidy(m[1] * p[0] + m[3] * p[1] + m[5])];
    const turnedOver = (/** @type {number[]} */ m) => m[0] * m[3] - m[1] * m[2] < 0;
    /** Two motions, m first. @param {number[]} m @param {number[]} n */
    const after = (m, n) => [n[0] * m[0] + n[2] * m[1], n[1] * m[0] + n[3] * m[1], n[0] * m[2] + n[2] * m[3], n[1] * m[2] + n[3] * m[3], n[0] * m[4] + n[2] * m[5] + n[4], n[1] * m[4] + n[3] * m[5] + n[5]];
    /** A mirrored outline runs the other way round, and so do its sides' pitches. @param {number[][]} ring @param {number[]} at @param {any[]|null} [pitches] @returns {{ring: number[][], pitches: any[]|null}} */
    function lain(ring, at, pitches = null) {
      const out = ring.map((p) => put(at, p)); if (!turnedOver(at)) return { ring: out, pitches };
      return { ring: out.reverse(), pitches: pitches && pitches.length === ring.length ? pitches.map((_, i) => pitches[(2 * ring.length - 2 - i) % ring.length]) : pitches };
    }
    /** A wall's line as the core leaves it: a mirrored wall runs from its end's image to its start's, so that its layers keep their side. @param {number[][]} line @param {number[]} m */
    const lineBy = (line, m) => { const l = line.map((p) => put(m, p)); return turnedOver(m) ? l.reverse() : l; };
    /** Whether a wall lies on another line than it did; one made longer along its own line does not. @param {{was: number[][], now: number[][]}} m */
    const moved = (m) => { const u = way(m.was); return m.now.some((p) => Math.abs(cross(u, less(p, m.was[0]))) > SAME); };

    /**
     * @param {number[][]} ring @param {Array<{was: number[][], now: number[][]}>} walls every wall's line when the roof was drawn and now
     * @param {number} [most] how far a side may lie from its wall @returns {number[][]|null}
     */
    const follows = (ring, walls, most = OVER) => led(ring, walls, most).ring;
    /** follows, with whether a side of the outline lies along a moved wall at all. @param {number[][]} ring @param {Array<{was: number[][], now: number[][], rank?: number}>} walls rank: those of a lower one go first @param {number} most @returns {{any: boolean, ring: number[][]|null}} */
    function led(ring, walls, most) {
      const pts = ring.map((p) => p.slice(0, 2)); let any = false;
      const lines = pts.map((a, i) => {
        const side = [a, pts[(i + 1) % pts.length]];
        // The wall the side lies over: the nearest, and of those on one line the one that runs along most of it.
        const at = walls.map((m) => ({ m, on: beside(side, m.was, most) })).filter((x) => x.on).sort((x, y) => (x.m.rank || 0) - (y.m.rank || 0) || (Math.abs(x.on.gap - y.on.gap) > 0.05 ? x.on.gap - y.on.gap : y.on.shared - x.on.shared))[0];
        if (!at || !moved(at.m)) return side;
        any = true;
        const u = way(at.m.was); const v = way(at.m.now); const c = cross(u, less(a, at.m.was[0])); const back = dot(u, way(side)) < 0 ? -1 : 1; const o = [at.m.now[0][0] - v[1] * c, at.m.now[0][1] + v[0] * c];
        return [o, [o[0] + v[0] * back, o[1] + v[1] * back]];
      });
      if (!any) return { any, ring: null };
      const next = pts.map((p, i) => {
        const [m, n] = [lines[(i + pts.length - 1) % pts.length], lines[i]]; const [u, v] = [way(m), way(n)];
        if (Math.abs(cross(u, v)) > PARALLEL) { const k = cross(less(n[0], m[0]), v) / cross(u, v); return [tidy(m[0][0] + u[0] * k), tidy(m[0][1] + u[1] * k)]; }
        const s = dot(v, less(p, n[0])); const q = [n[0][0] + v[0] * s, n[0][1] + v[1] * s]; return Math.abs(cross(u, less(q, m[0]))) < SAME ? q.map(tidy) : null;
      });
      // Sides that would change places, or a jog in one side, give no outline.
      if (next.some((q) => !q)) return { any, ring: null };
      const out = /** @type {number[][]} */ (next); if (area(pts) * area(out) <= 0 || out.some((p, i) => { const j = (i + 1) % out.length; return dot(way(lines[i]), less(out[j], p)) < 0.05; })) return { any, ring: null };
      return { any, ring: out };
    }

    /**
     * The lines of the storey's walls step by step. `each` is called before every step.
     * @param {any[]} ops @param {any} plan @param {{taken?: number, own?: (id: string) => any, on?: (op: any) => boolean, before?: Map<string, number[][]>, mirrors?: boolean}} o taken: how many of the steps
     *   the plan has already; before: the walls' lines before any of them, where they are known; mirrors: whether a mirrored wall is followed; own: the ref of what the preview made, by its id there; on: whether a step that draws draws on this storey
     * @param {(op: any, lines: Map<string, number[][]>, key: (id: any) => string, had: boolean) => void} each
     * @returns {{lines: Map<string, number[][]>, key: (id: any) => string}}
     */
    function run(ops, plan, o, each) {
      const own = o.own || (() => null); const on = o.on || (() => true); const lines = new Map(); const same = new Map(); const steps = []; const held = new Set();
      ops.forEach((op, i) => { if (op) for (const x of D.require('data/arc-outline').flat(D.require('ai/many-steps').each([op]))) steps.push({ op: x, had: i < (o.taken || 0) }); });
      for (const a of (plan && plan.axes) || []) {
        if (!/^IfcWall/i.test(String(a.type || '')) || !a.pts || a.pts.length !== 2) continue;
        // One the steps made comes with its step.
        if (own(String(a.id))) { same.set(String(a.id), String(own(String(a.id)))); continue; }
        const was = o.taken && o.before ? o.before.get(String(a.id)) : null; if (was) held.add(String(a.id));
        lines.set(String(a.id), was || ends(a.pts)); if (a.guid) same.set(String(a.guid), String(a.id));
      }
      const key = (/** @type {any} */ id) => same.get(String(id)) || String(id);
      const by = (/** @type {any[]} */ ids, /** @type {number[]|null} */ m) => { if (m) for (const id of ids || []) { const l = lines.get(key(id)); if (l) lines.set(key(id), lineBy(l, m)); } };
      // The plan of a preview has its steps: moved back, the walls lie where they lay. Ends drawn out along a wall's own line do not matter here.
      for (const { op, had } of steps.slice().reverse()) if (had && op.tool === 'transform_elements') by((op.ids || []).filter((/** @type {any} */ id) => !held.has(key(id))), [1, 0, 0, 1, -num(op.dx), -num(op.dy)]);
      const made = new Set();
      for (const { op, had } of steps) {
        each(op, lines, key, had);
        const known = (/** @type {any} */ id) => !had || made.has(key(id)) || held.has(key(id));
        if (op.tool === 'create_wall' && op.ref && Array.isArray(op.start) && Array.isArray(op.end) && !op.through && on(op)) { made.add(String(op.ref)); lines.set(String(op.ref), ends([op.start, op.end])); }
        else if (op.tool === 'transform_elements') by(op.ids, motion(op));
        else if (op.tool === 'rotate_elements' || (op.tool === 'mirror_elements' && o.mirrors)) by((op.ids || []).filter(known), motion(op));
        else if (op.tool === 'edit_element' && known(op.id)) { const l = lines.get(key(op.id)); if (l && (op.start || op.end)) lines.set(key(op.id), ends([op.start || l[0], op.end || l[1]])); }
        else if (op.tool === 'mirror_elements' || op.tool === 'delete_elements') for (const id of op.ids || []) lines.delete(key(id));
      }
      return { lines, key };
    }
    /** Every wall with its line then and now. @param {Map<string, number[][]>} base @param {Map<string, number[][]>} lines */
    const pairs = (base, lines) => [...base].filter(([id]) => lines.has(id)).map(([id, was]) => ({ id, was, now: /** @type {number[][]} */ (lines.get(id)) }));

    /**
     * @param {any[]} ops @param {any} plan the storey's, as data/ifc-step reads it @param {any} [o] run's, and near: the storeys of `beyond`, each with on, whether a step that draws
     *   draws there: a roof on a storey of its own lies over the walls of the one below
     * @returns {Array<{to: any, name: string, ring: number[][]|null, at: number[], seen: boolean, pitches: any[]|null, pitch: number|null, moves: Array<{was: number[][], now: number[][]}>, outline: number[][]|null, fitted: any[], times: number}>}
     *   ring: the roof's outline without its overhang where a step gave it, else null and the core knows it, as the file has it before the
     *   steps moved, turned or mirrored the roof by at (lain); seen: whether the plan shows the roof itself; pitches, pitch: what the steps gave its sides; outline: how it may follow by what
     *   is seen of it, null when it cannot; fitted: the walls that are cut by the roof; times: how many walls have moved so far
     */
    function roofs(ops, plan, o = {}) {
      const known = new Map(); const same = new Map(); const own = o.own || (() => null); const on = o.on || (() => true); let start = /** @type {Map<string, number[][]>|null} */ (null); let times = 0;
      const near = (o.near || []).filter((/** @type {any} */ x) => x.plan && x.rank === 1); const rank = new Map(near.flatMap((/** @type {any} */ x) => (x.plan.axes || []).map((/** @type {any} */ a) => [String(a.id), x.rank])));
      const whole = near.length ? { axes: ((plan && plan.axes) || []).concat(...near.map((/** @type {any} */ x) => x.plan.axes || [])) } : plan; const mine = new Set(((plan && plan.roofs) || []).map((/** @type {any} */ x) => x.id));
      const walls = Object.assign({}, o, { mirrors: true, on: (/** @type {any} */ op) => { if (on(op)) return true; const x = near.find((/** @type {any} */ y) => y.on && y.on(op)); if (x && op.ref) rank.set(String(op.ref), x.rank); return !!x; } });
      const add = (/** @type {any} */ x) => {
        const to = own(String(x.id)) || x.id; if (known.has(String(to))) return; const parts = new Set((x.parts || []).map(String));
        const rings = ((plan && plan.outlines) || []).filter((/** @type {any} */ y) => String(y.id) === String(x.id) || parts.has(String(y.id)) || y.whole === x.id).flatMap((/** @type {any} */ y) => y.rings.slice(0, 1));
        known.set(String(to), { to, name: x.name || '', ring: null, rings, pitches: null, base: null, at: STILL, fitted: new Set() }); for (const y of [x.id, x.guid, ...parts]) if (y) same.set(String(y), String(to));
      };
      const fits = ((plan && plan.fits) || []).filter((/** @type {any} */ x) => x.roof).concat(...near.map((/** @type {any} */ x) => (x.plan.fits || []).filter((/** @type {any} */ y) => y.roof && mine.has(y.to))));
      for (const x of fits) add({ id: x.to, guid: x.guid, name: x.name, parts: x.parts });
      for (const x of (plan && plan.roofs) || []) add(x);
      for (const x of (plan && plan.outlines) || []) if (/^IfcRoof$/i.test(String(x.type || '')) && x.whole === undefined) add(x);
      const roofOf = (/** @type {any} */ id) => known.get(same.get(String(id)) || String(id));
      const { lines } = run(ops, whole, walls, (op, now, key, had) => {
        if (!start) { start = new Map(now); for (const x of fits) for (const w of x.walls) roofOf(x.to).fitted.add(key(own(String(w.id)) || w.id)); }
        const ids = [].concat(op.ids || [], op.id === undefined || op.id === null ? [] : op.id);
        if (op.tool === 'create_roof' && op.ref && on(op)) { const ring = Array.isArray(op.outline) ? op.outline : null; const was = known.get(String(op.ref)); known.set(String(op.ref), { to: op.ref, name: op.name || '', ring, rings: (was && was.rings) || [], pitches: Array.isArray(op.pitches) ? op.pitches : null, base: new Map(now), at: STILL, fitted: new Set(), arcs: !!op.arcs }); return; }
        if (op.tool === 'extend_walls') { const x = roofOf(op.to); if (x) for (const id of op.ids || []) x.fitted.add(key(id)); return; }
        if (motion(op) && ids.some((id) => now.has(key(id)))) times += 1;
        for (const id of ids) {
          const x = roofOf(id); if (!x) continue;
          if (op.tool === 'edit_element') {
            if (Array.isArray(op.pitches)) { x.pitches = op.pitches; x.pitch = null; } else if (op.pitch !== undefined && op.pitch !== null) { x.pitch = op.pitch; if (x.pitches) x.pitches = x.pitches.map((/** @type {any} */ q) => (q === null ? null : op.pitch)); }
            if (Array.isArray(op.outline)) { x.ring = op.outline; x.arcs = !!op.arcs; x.base = new Map(now); }
          }
          else if (motion(op)) {
            const m = /** @type {number[]} */ (motion(op)); x.base = new Map([...(x.base || start || now)].map(([k, l]) => [k, lineBy(l, m)]));
            if (x.ring) { const r = lain(x.ring, m, x.pitches); x.ring = r.ring; x.pitches = r.pitches; } else { x.at = after(x.at, m); if (x.pitches && turnedOver(m)) x.pitches = lain(x.pitches.map(() => [0, 0]), m, x.pitches).pitches; }
            if (!had) x.rings = x.rings.map((/** @type {any} */ r) => lain(r, m).ring);
          }
          else if (/^(delete|rotate|mirror)_elements$/.test(op.tool)) known.delete(String(x.to));
        }
      });
      const out = [];
      for (const x of known.values()) {
        const all = pairs(x.base || start || lines, lines).map((m) => (rank.has(m.id) ? Object.assign(m, { rank: rank.get(m.id) }) : m)); const moves = all.filter(moved); if (!moves.length) continue;
        // An outline the core has not given yet is taken from what the plan shows of the roof: its slabs' outer sides.
        const shared = (/** @type {number[][]} */ s, /** @type {any} */ r) => x.rings.some((/** @type {any} */ q) => q !== r && sides(q).some((e) => { const b = beside(s, e, 0.02); return b && b.shared > 0.05; }));
        const outer = x.ring ? sides(x.ring) : x.rings.flatMap((/** @type {any} */ r) => sides(r).filter((s) => !shared(s, r)));
        const over = moves.filter((m) => outer.some((/** @type {number[][]} */ s) => beside(s, m.was, OVER)));
        if (outer.length ? !over.length : !moves.some((m) => x.fitted.has(m.id))) continue;
        const outline = x.ring && !x.arcs ? follows(x.ring, all) : null; // one with arcs is drawn again by hand
        // A side may lie over several walls of which few have moved: then it stays, and what matters is whether the roof reaches out over the wall.
        const mids = moves.map((m) => [(m.now[0][0] + m.now[1][0]) / 2, (m.now[0][1] + m.now[1][1]) / 2]);
        if (x.ring && !outline && mids.every((p) => within(p, x.ring))) continue;
        out.push({ to: x.to, name: x.name, ring: x.ring, at: x.at, seen: !!outer.length, pitches: x.pitches, pitch: x.pitch === undefined ? null : x.pitch, moves: all, outline, fitted: [...x.fitted].filter((id) => lines.has(id)).map((id) => (/^\d+$/.test(id) ? Number(id) : id)), times });
      }
      return out;
    }

    /** An outline without the points that lie on another or between two on a line. @param {number[][]} r */
    const corners = (r) => { const p = r.map((q) => q.slice(0, 2)).filter((q, i, all) => far(q, all[(i + 1) % all.length]) > 1e-4); return p.filter((q, i) => Math.abs(cross(way([p[(i + p.length - 1) % p.length], q]), way([q, p[(i + 1) % p.length]]))) > 1e-6); };
    /**
     * Where create_footings lays its strips: under the middle of each wall's body from its start to its end, and where two walls meet at an angle past the
     * corner under the longer wall (the older of two alike) and short of it under the other, as also under one that ends against another (the core's footing_joints).
     * An end that meets none of them goes as far as the wall's body (core 1.162.0).
     * @param {Array<{line: number[][], lean: number, past?: number[]}|null>} walls as the step names them; lean: how far the body's middle lies to the left of the axis; past: how far the body goes beyond its start and its end @param {number} width @returns {Array<number[][]|null>}
     */
    function strips(walls, width) {
      const cut = walls.map(() => [0, 0]); const half = width / 2;
      walls.forEach((r, i) => walls.forEach((q, j) => {
        if (!r || !q || i === j || Math.abs(cross(way(r.line), way(q.line))) < 1e-6) return;
        const [a, b] = [far(r.line[0], r.line[1]), far(q.line[0], q.line[1])]; const u = way(q.line);
        r.line.forEach((p, k) => {
          if (q.line.some((s) => far(p, s) <= SAME)) cut[i][k] += (Math.abs(a - b) < 1e-9 ? i < j : a > b) ? half : -half;
          else { const d = less(p, q.line[0]); const s = dot(d, u); if (Math.abs(cross(u, d)) <= SAME && s > SAME && s < b - SAME) cut[i][k] -= half; }
        });
      }));
      return walls.map((w, i) => {
        if (!w) return null; const u = way(w.line); const at = (/** @type {number[]} */ p, /** @type {number} */ s, /** @type {number} */ c) => [tidy(p[0] + u[0] * s - u[1] * c), tidy(p[1] + u[1] * s + u[0] * c)];
        const [a, b] = w.line; const [s, e] = [0, 1].map((k) => (k ? 1 : -1) * (cut[i][k] || (w.past ? w.past[k] : 0))); return far(a, b) + e - s < 0.05 ? null : [at(a, s, w.lean - half), at(b, e, w.lean - half), at(b, e, w.lean + half), at(a, s, w.lean + half)];
      });
    }
    /**
     * A strip footing's outline after a step gives it another axis, or, for one the steps made as a box, another length or width about its middle; null when that is not told.
     * @param {number[][]} ring @param {any} op @param {boolean} made @returns {number[][]|null}
     */
    function strip(ring, op, made) {
      if (ring.length !== 4) return null; const long = far(ring[0], ring[1]) >= far(ring[1], ring[2]) ? 0 : 1; const [length, width] = [far(ring[long], ring[long + 1]), far(ring[long + 1], ring[(long + 2) % 4])];
      const mid = (/** @type {number} */ i) => [0, 1].map((k) => (ring[(long + i) % 4][k] + ring[(long + i + 1) % 4][k]) / 2); let [a, b] = [mid(3), mid(1)]; let half = width / 2;
      if (op.start || op.end) { const back = op.start && far(op.start, a) > far(op.start, b); [a, b] = back ? [op.end || a, op.start] : [op.start || a, op.end || b]; }
      else if (made && op.shape && (given(op.shape.x) || given(op.shape.y))) { const u = way([a, b]); const more = given(op.shape.x) ? (num(op.shape.x) - length) / 2 : 0; [a, b] = [[a[0] - u[0] * more, a[1] - u[1] * more], [b[0] + u[0] * more, b[1] + u[1] * more]]; if (given(op.shape.y)) half = num(op.shape.y) / 2; }
      else return null;
      if (far(a, b) < 0.05) return null; const u = way([a, b]); const at = (/** @type {number[]} */ p, /** @type {number} */ c) => [tidy(p[0] - u[1] * c), tidy(p[1] + u[0] * c)]; const out = [at(a, -half), at(b, -half), at(b, half), at(a, half)];
      return long ? [out[3], out[0], out[1], out[2]] : out;
    }
    /** How far the middle of each wall's body lies to the left of its axis, and how far the body goes past the axis's two ends, by the wall's id. @param {any} plan @returns {Map<string, {lean: number, past: number[]}>} */
    function leans(plan) {
      const out = new Map(); const rings = new Map(((plan && plan.outlines) || []).filter((/** @type {any} */ x) => /^IfcWall/i.test(String(x.type || '')) && x.rings && x.rings[0]).map((/** @type {any} */ x) => [x.id, x.rings[0]]));
      for (const a of (plan && plan.axes) || []) { const r = rings.get(a.id); if (!r || !a.pts || a.pts.length !== 2) continue; const u = way(a.pts); const c = r.map((/** @type {number[]} */ p) => cross(u, less(p, a.pts[0]))); const l = r.map((/** @type {number[]} */ p) => dot(u, less(p, a.pts[0])));
        out.set(String(a.id), { lean: (Math.min(...c) + Math.max(...c)) / 2, past: [Math.max(0, tidy(-Math.min(...l))), Math.max(0, tidy(Math.max(...l) - far(a.pts[0], a.pts[1])))] }); }
      return out;
    }
    /**
     * The storeys whose walls may carry or stand on what lies on a storey, for `bases`: the nearest one below, on whose walls a floor lies, and where the storey
     * has no walls of its own the nearest one above, whose walls stand on it. Of the same building, and drawn from the same point.
     * @param {any} plan @param {any[]} all every storey's plan @returns {Array<{plan: any, rank: number}>}
     */
    function beyond(plan, all) {
      const z = (/** @type {any} */ x) => num(x.frame.origin[2]); const mine = plan && plan.frame; if (!mine) return [];
      const like = (all || []).filter((x) => x !== plan && x.frame && x.building === plan.building && far(x.frame.origin, mine.origin) < SAME && Math.abs(num(x.frame.angle) - num(mine.angle)) < 1e-6);
      const under = like.filter((x) => z(x) < z(plan) - 0.5).sort((a, b) => z(b) - z(a))[0]; const over = like.filter((x) => z(x) > z(plan) + 0.5).sort((a, b) => z(a) - z(b))[0];
      const bare = !((plan.axes || []).some((/** @type {any} */ a) => /^IfcWall/i.test(String(a.type || ''))));
      return [under ? { plan: under, rank: 1 } : null, over && bare ? { plan: over, rank: 2 } : null].filter(Boolean);
    }
    /**
     * The slabs with a side along a wall the steps have moved, and the footings under one: neither follows by itself.
     * @param {any[]} ops @param {any} plan the storey's @param {any} [o] run's, and near: the storeys of `beyond`, each with on, whether a step that draws
     *   draws there; width: (type) => the width a footing type gives, or null
     * @returns {Array<{to: any, name: string, footing: boolean, made: {typed: boolean}|null, ring: number[][], next: number[][]|null, times: number}>}
     *   made: a footing the steps made, and whether of a type; next: the outline that follows, null when none does; times: how many walls have moved so far
     */
    function bases(ops, plan, o = {}) {
      const own = o.own || (() => null); const on = o.on || (() => true); const known = new Map(); const same = new Map(); const typed = new Map(); const near = (o.near || []).filter((/** @type {any} */ x) => x.plan);
      /** The walls of the storeys beside, which count only where none of this one's own runs. */ const rank = new Map(near.flatMap((/** @type {any} */ x) => (x.plan.axes || []).map((/** @type {any} */ a) => [String(a.id), x.rank])));
      const whole = near.length ? { axes: ((plan && plan.axes) || []).concat(...near.map((/** @type {any} */ x) => x.plan.axes || [])) } : plan; const lean = leans(plan);
      const walls = Object.assign({}, o, { on: (/** @type {any} */ op) => { if (on(op)) return true; const x = near.find((/** @type {any} */ y) => y.on && y.on(op)); if (x && op.ref) rank.set(String(op.ref), x.rank); return !!x; } }); let start = /** @type {Map<string, number[][]>|null} */ (null); let times = 0;
      const roofs = new Set(((plan && plan.roofs) || []).flatMap((/** @type {any} */ x) => (x.parts || []).map(String)));
      for (const x of (plan && plan.outlines) || []) {
        const footing = /^IfcFooting/i.test(String(x.type || '')); if (!footing && !/^IfcSlab/i.test(String(x.type || ''))) continue;
        // A roof's slab follows with the roof, and a landing with its stair; one with a hole of its own in its outline keeps it.
        if ((x.whole !== undefined && !footing) || roofs.has(String(x.id)) || !x.rings || !x.rings[0]) continue;
        const to = own(String(x.id)) || x.id; known.set(String(to), { to, name: x.name || '', footing, ring: corners(x.rings[0]), holes: x.rings.length > 1, base: null }); for (const y of [x.id, x.guid]) if (y) same.set(String(y), String(to));
      }
      const of = (/** @type {any} */ id) => known.get(same.get(String(id)) || String(id));
      const { lines } = run(ops, whole, walls, (op, now, key, had) => {
        if (!start) start = new Map(now);
        const ids = [].concat(op.ids || [], op.id === undefined || op.id === null ? [] : op.id);
        if (op.tool === 'create_slab' && op.ref && Array.isArray(op.outline) && on(op)) { const was = known.get(String(op.ref)); known.set(String(op.ref), { to: op.ref, name: op.name || '', footing: false, ring: was ? was.ring : corners(op.outline), holes: (!!was && was.holes) || !!op.arcs, base: new Map(now) }); return; }
        if (op.tool === 'create_footings') {
          const refs = op.refs || [op.ref]; const width = num(op.width) || (op.type && o.width ? num(o.width(op.type)) : 0); const names = (op.ids || []).map(key);
          // Not in the plan before a preview has made them: laid as the core lays them.
          const rings = !had && width > 0 ? strips(names.map((/** @type {string} */ id) => (now.has(id) && !rank.has(id) ? Object.assign({ line: /** @type {number[][]} */ (now.get(id)), lean: 0 }, lean.get(id)) : null)), width) : [];
          refs.forEach((/** @type {any} */ ref, /** @type {number} */ i) => {
            typed.set(String(ref), { typed: !!op.type }); const x = known.get(String(ref)); if (x) { x.base = new Map(now); x.still = null; return; }
            if (rings[i]) known.set(String(ref), { to: ref, name: op.name || '', footing: true, ring: rings[i], holes: false, base: new Map(now) });
          });
          return;
        }
        if (op.tool === 'transform_elements' && ids.some((id) => now.has(key(id)))) times += 1;
        for (const id of ids) {
          const x = of(id); if (!x) continue;
          const led = x.led; x.led = false;
          if (op.tool === 'edit_element' && (op.outline || op.start || op.end || op.shape)) {
            x.base = new Map(now); x.still = null; if (Array.isArray(op.outline)) { x.ring = corners(op.outline); x.holes = x.holes || !!op.arcs; }
            else if (!had) { const ring = x.footing ? strip(x.ring, op, typed.has(String(x.to))) : null; if (ring) { x.ring = ring; x.led = !!op.shape; } else known.delete(String(x.to)); } else x.led = x.footing && !!op.shape;
          }
          // One made longer about its middle and then moved after its wall, alone or with others moved as far (G378), lies where its walls are now.
          else if (op.tool === 'transform_elements' && led && !ids.some((y) => now.has(key(y)))) { x.base = new Map(now); x.still = null; if (!had) x.ring = x.ring.map((/** @type {number[]} */ p) => [p[0] + num(op.dx), p[1] + num(op.dy)]); }
          else if (op.tool === 'transform_elements') { const f = (/** @type {number[]} */ p) => [p[0] + num(op.dx), p[1] + num(op.dy)]; x.still = x.still || x.base || start || now; x.base = new Map([...(x.base || start || now)].map(([k, l]) => [k, l.map(f)])); if (!had) x.ring = x.ring.map(f); }
          else if (/^(delete|rotate|mirror)_elements$|^split_slab$/.test(op.tool)) known.delete(String(x.to));
        }
      });
      const out = [];
      for (const x of known.values()) {
        const all = pairs(x.base || start || lines, lines).map((m) => (rank.has(m.id) ? Object.assign(m, { rank: rank.get(m.id) }) : m)); if (x.ring.length < 3 || !all.some(moved)) continue;
        // Moved by itself, with every wall where it was: no wall has left it behind.
        if (x.still && !pairs(x.still, lines).some(moved)) continue;
        // A footing under a wall has two sides along it; one that only lies near a wall stands for something else.
        if (x.footing && !all.some((m) => sides(x.ring).filter((s) => beside(s, m.was, UNDER)).length > 1)) continue;
        const got = led(x.ring, all, x.footing ? UNDER : ALONG); if (!got.any) continue;
        const next = x.holes ? null : got.ring; if (next && next.every((p, i) => far(p, x.ring[i]) < SAME)) continue;
        out.push({ to: x.to, name: x.name, footing: x.footing, made: typed.get(String(x.to)) || null, ring: x.ring, next, times });
      }
      return out;
    }
    /**
     * The steps that lay a slab or a footing of `bases` where its walls are now. One moved as a whole is moved; a slab gets its new outline, and a
     * footing its length, by what it is drawn as: along its axis, or as a box from above, which stays a box.
     * @param {any} x @param {any} now the footing's measures as edit_element reads them (get_parameters), null for one the steps made
     * @returns {Array<{tool: string, args: any}>}
     */
    function laid(x, now) {
      const [a, b] = [x.ring, x.next]; const mid = (/** @type {number[]} */ p, /** @type {number[]} */ q) => [tidy((p[0] + q[0]) / 2), tidy((p[1] + q[1]) / 2)];
      const shift = (/** @type {number[]} */ d) => ({ tool: 'transform_elements', args: { ids: [x.to], dx: tidy(d[0]), dy: tidy(d[1]), dz: 0 } });
      const d = less(b[0], a[0]); if (a.every((/** @type {number[]} */ p, /** @type {number} */ i) => far([p[0] + d[0], p[1] + d[1]], b[i]) < SAME)) return [shift(d)];
      const outline = { tool: 'edit_element', args: { id: x.to, outline: b } }; if (!x.footing || a.length !== 4) return [outline];
      const long = far(a[0], a[1]) >= far(a[1], a[2]) ? 0 : 1; const end = (/** @type {number[][]} */ r, /** @type {number} */ i) => mid(r[(long + 1 + i) % 4], r[(long + 2 + i) % 4]);
      // One the steps made is drawn along its axis when it has a type, else as a box as long as the wall.
      const p = now || (x.made && x.made.typed ? { along: 'x' } : { along: 'z', shape: x.made ? { profile: 'rectangle', x: Math.max(far(a[0], a[1]), far(a[1], a[2])), y: Math.min(far(a[0], a[1]), far(a[1], a[2])) } : null });
      if (p.along === 'x') {
        const was = p.start ? p.start : end(a, 2); const turned = far(was, end(a, 0)) < far(was, end(a, 2));
        return [{ tool: 'edit_element', args: { id: x.to, start: end(b, turned ? 0 : 2), end: end(b, turned ? 2 : 0) } }];
      }
      const size = (/** @type {number[][]} */ r) => [far(r[0], r[1]), far(r[1], r[2])]; const [was, is] = [size(a), size(b)]; const s = p.shape && p.shape.profile === 'rectangle' ? p.shape : null;
      const straight = [0, 1].every((i) => Math.abs(cross(way([a[i], a[i + 1]]), way([b[i], b[i + 1]]))) < 1e-6) && Math.abs(is[0] - far(b[2], b[3])) < SAME && Math.abs(dot(way([b[0], b[1]]), way([b[1], b[2]]))) < 1e-6;
      const at = s && straight ? [0, 1].find((i) => Math.abs(was[i] - s.x) < SAME && Math.abs(was[1 - i] - s.y) < SAME) : undefined; if (at === undefined) return [outline];
      const c = less(mid(b[0], b[2]), mid(a[0], a[2])); return [{ tool: 'edit_element', args: { id: x.to, shape: Object.assign({}, ...[['x', at], ['y', 1 - at]].filter(([, i]) => Math.abs(is[+i] - was[+i]) >= SAME).map(([k, i]) => ({ [k]: tidy(is[+i]) }))) } }].concat(Math.hypot(c[0], c[1]) >= SAME ? [/** @type {any} */ (shift(c))] : []);
    }

    /**
     * @param {any[]} ops @param {any} plan with `covered`, the rooms that have coverings @param {any} [o] run's
     * @returns {{ids: any[], names: string[], times: number}|null} the rooms as a step names them
     */
    function rooms(ops, plan, o = {}) {
      const own = o.own || (() => null); let times = 0; let start = /** @type {Map<string, number[][]>|null} */ (null); const same = new Map();
      const outlines = new Map(((plan && plan.outlines) || []).filter((/** @type {any} */ x) => /^IfcSpace$/i.test(String(x.type || ''))).map((/** @type {any} */ x) => [String(own(String(x.id)) || x.id), x]));
      for (const [id, x] of outlines) for (const y of [x.id, x.guid]) if (y) same.set(String(y), id);
      const roomOf = (/** @type {any} */ id) => same.get(String(id)) || (outlines.has(String(id)) ? String(id) : null);
      /** The rooms with coverings, and the walls as they lay when those were fitted last. */ const with_ = new Map();
      for (const x of (plan && plan.covered) || []) { const id = roomOf(x.space); if (!id) continue; with_.set(id, null); for (const c of x.coverings) { same.set(String(c), id); const ref = own(String(c)); if (ref) same.set(String(ref), id); } }
      const { lines } = run(ops, plan, o, (op, now, key) => {
        if (!start) start = new Map(now);
        if (op.tool === 'create_coverings' && op.predefined_type !== 'CLADDING') (op.ids || []).forEach((/** @type {any} */ id, /** @type {number} */ i) => { const r = roomOf(id); if (r) { with_.set(r, new Map(now)); if ((op.refs || [])[i]) same.set(String(op.refs[i]), r); } });
        else if (op.tool === 'update_coverings') for (const id of op.ids || []) { const r = roomOf(id); if (r && with_.has(r)) with_.set(r, new Map(now)); }
        else if (op.tool === 'delete_elements') for (const id of op.ids || []) { const r = roomOf(id); if (r && String(r) === String(id)) with_.delete(r); }
        else if (op.tool === 'transform_elements' && (op.ids || []).some((/** @type {any} */ id) => now.has(key(id)))) times += 1;
      });
      const found = [...with_].filter(([id, base]) => {
        const ring = (outlines.get(id).rings || [])[0]; if (!ring) return false;
        return pairs(base || start || lines, lines).filter(moved).some((m) => sides(ring).some((s) => beside(s, m.was, ALONG) || beside(s, m.now, ALONG)));
      }).map(([id]) => id);
      return found.length ? { ids: found.map((id) => (/^\d+$/.test(id) ? Number(id) : id)), names: found.map((id) => outlines.get(id).called || outlines.get(id).name || ''), times } : null;
    }
    /** A line as it is seen from another: along it from its start, and beside it. @param {number[][]} l @param {number[][]} from */
    const seen = (l, from) => { const u = way(from); return l.map((p) => { const d = less(p, from[0]); return [dot(u, d), cross(u, d)]; }); };
    const apart = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) => a.some((p, i) => far(p, b[i]) > SAME);
    /** Where a line meets the end of a wall, and which way it runs, both as seen from the wall; null when it does not. One that meets the wall between its ends moves no end. @param {number[][]} l @param {number[][]} wall */
    const joint = (l, wall) => {
      const long = far(wall[0], wall[1]); const q = seen(l, wall); const at = (/** @type {number} */ i) => Math.abs(q[i][1]) < ALONG && [0, long].some((e) => Math.abs(q[i][0] - e) < ALONG); const i = at(0) ? 0 : at(1) ? 1 : -1; const u = way(q);
      if (i >= 0) return [q[i], [q[i][0] + (i ? -u[0] : u[0]), q[i][1] + (i ? -u[1] : u[1])]];
      // The wall ends on the line, between that one's ends.
      const e = [0, long].find((x) => { const s = dot(u, less([x, 0], q[0])); return Math.abs(cross(u, less([x, 0], q[0]))) < ALONG && s > 0 && s < far(q[0], q[1]); }); if (e === undefined) return null;
      const s = dot(u, less([e, 0], q[0])); const p = [q[0][0] + u[0] * s, q[0][1] + u[1] * s]; return [p, [p[0] + u[0], p[1] + u[1]]];
    };
    /**
     * What the plan of the file, before the steps, says that the plan of a preview no longer does: the wall each opening, door and window stands in, and
     * how much of its wall's height each cladding reaches up, and how thick each wall is and how high above the storey it stands. @param {any} plan @param {{hosts: Map<string, any>, holes: Set<string>, reach: Map<string, number>, begin: Map<string, number>, thick: Map<string, number>, foot: Map<string, number>}} [into] holes: which of hosts are the openings themselves; begin: how high above its wall's foot a cladding begins
     */
    function stood(plan, into = { hosts: new Map(), holes: new Set(), reach: new Map(), begin: new Map(), thick: new Map(), foot: new Map() }) {
      const put = (/** @type {any} */ ids, /** @type {any} */ wall) => { for (const id of ids) if (id !== undefined && id !== null && id !== '') into.hosts.set(String(id), wall); };
      for (const x of (plan && plan.voids) || []) { put([x.id, x.guid], x.wall); for (const id of [x.id, x.guid]) if (id) into.holes.add(String(id)); }
      for (const x of (plan && plan.fills) || []) if (x.wall !== undefined) { put([x.id, x.guid, x.void], x.wall); if (x.void) into.holes.add(String(x.void)); }
      for (const x of (plan && plan.clad) || []) { for (const [id, v] of Object.entries(x.reach || {})) into.reach.set(id, v); for (const [id, v] of Object.entries(x.begin || {})) into.begin.set(id, v); }
      const lines = new Map(((plan && plan.axes) || []).filter((/** @type {any} */ a) => a.pts && a.pts.length === 2).map((/** @type {any} */ a) => [a.id, a.pts]));
      for (const x of (plan && plan.outlines) || []) {
        if (!/^IfcWall/i.test(String(x.type || ''))) continue; const l = lines.get(x.id); if (x.seat) into.foot.set(String(x.id), num(x.seat.origin[2]));
        if (l && x.rings && x.rings[0]) { const c = x.rings[0].map((/** @type {number[]} */ p) => cross(way(l), less(p, l[0]))); into.thick.set(String(x.id), Math.max(...c) - Math.min(...c)); }
      }
      return into;
    }
    /**
     * The walls whose cladding the steps have left with other ends or holes than the wall's: the wall is longer or shorter, a wall that meets it stands
     * elsewhere, it is thicker, by its type too, or of another height, its foot is raised, or it has got, lost or changed an opening. One moved with all that meets it takes its cladding along.
     * @param {any[]} ops @param {any} plan with `clad`, the walls that have claddings @param {any} [o] run's, was: `stood` of the plan before the steps, and width: (type) => how
     *   thick a wall type is, or null
     * @returns {{ids: any[], tall: any[], low: any[], gap: number, walls: number, times: number}|null} low: the claddings on a wall whose foot or height the steps change, or that they fit, that begin
     *   above the wall's foot before the steps, and gap: the most metres they do; the walls as a step names them, and tall: the claddings that reached the top
     *   of a wall that has got another height, to be fitted to all of it; walls: how many walls they are
     */
    function clads(ops, plan, o = {}) {
      const own = o.own || (() => null); let times = 0; let start = /** @type {Map<string, number[][]>|null} */ (null); const of = new Map(); const alias = new Map(); const was = o.was || stood(null);
      /** The type each clad wall has, by its id and its GlobalId, and how thick a wall was before the steps and has become. */ const wears = new Map(); const width = (/** @type {any} */ type) => (given(type) && o.width ? o.width(type) : null); const thick = new Map([...stood(o.taken > 0 ? null : plan).thick, ...was.thick]); const foot = new Map([...stood(o.taken > 0 ? null : plan).foot, ...was.foot]);
      /** By the wall: how the walls lay when its cladding was fitted, whether that stays when the wall goes, whether its holes or its height have changed, and its claddings. */ const known = new Map();
      for (const x of (plan && plan.clad) || []) { const id = String(own(String(x.wall)) || x.wall); const covers = new Map(); if (x.type) for (const t of x.type) if (t) wears.set(id, (wears.get(id) || new Set()).add(String(t))); known.set(id, { base: null, loose: !!x.loose, other: false, raised: false, low: false, covers });
        let last = ''; for (const c of x.coverings) { of.set(String(c), id); const ref = own(String(c)); if (ref) of.set(String(ref), id); if (typeof c !== 'number') alias.set(String(c), last); else { last = String(ref || c); const v = was.reach.has(String(c)) ? was.reach.get(String(c)) : (x.reach || {})[c]; covers.set(String(ref || c), { reach: v === undefined ? null : v, before: was.reach.has(String(c)) || !(o.taken > 0), begin: was.reach.has(String(c)) ? was.begin.get(String(c)) || 0 : o.taken > 0 ? 0 : (x.begin || {})[c] || 0 }); } }
      }
      const at = stood(plan); const hosts = new Map([...at.hosts, ...was.hosts]); const holes = new Set([...at.holes, ...was.holes]);
      const { lines, key } = run(ops, plan, o, (op, now, named) => {
        if (!start) start = new Map(now);
        const ids = op.ids || []; const fit = (/** @type {string} */ id) => { const x = known.get(id) || {}; known.set(id, { base: new Map(now), loose: x.loose || false, other: false, raised: false, low: true, covers: x.covers || new Map() }); };
        const hosted = (/** @type {any} */ id) => (hosts.has(String(id)) ? named(own(String(hosts.get(String(id)))) || hosts.get(String(id))) : null); const holed = (/** @type {any} */ wall) => { const x = wall === null || wall === undefined ? null : known.get(named(wall)); if (x) { x.other = true; times += 1; } };
        /** A wall whose thickness becomes that of its layers: its faces, and so what is laid on them, move unless it was as thick. */
        const wider = (/** @type {string} */ id, /** @type {number|null} */ v) => { if (v !== null && thick.has(id) && Math.abs(/** @type {number} */ (thick.get(id)) - v) < SAME) return; if (v !== null) thick.set(id, v); holed(id); };
        const typedBy = (/** @type {any} */ x) => { const id = named(x); if (!known.has(id)) return; wears.set(id, new Set([String(op.type)])); wider(id, width(op.type)); };
        if (op.tool === 'change_type') ids.forEach(typedBy);
        else if (op.tool === 'edit_type' && Array.isArray(op.layers)) { const v = op.layers.reduce((/** @type {number} */ n, /** @type {any} */ l) => n + num(l.thickness), 0); for (const [id, on] of wears) if (on.has(String(op.id))) wider(id, v); }
        else if (op.tool === 'edit_element' && given(op.type) && known.has(named(op.id))) typedBy(op.id);
        // A foot raised leaves the cladding under it, and one lowered the cladding above it: fitted in the same change set it follows (core 1.90.0).
        if (op.tool === 'edit_element' && given(op.base) && known.has(named(op.id))) { const id = named(op.id); const by = foot.has(id) ? num(op.base) - /** @type {number} */ (foot.get(id)) : 0; if (Math.abs(by) > SAME) holed(id); if (by < -SAME) known.get(id).low = true; foot.set(id, num(op.base)); }
        if (op.tool === 'create_coverings' && op.predefined_type === 'CLADDING') ids.forEach((/** @type {any} */ x, /** @type {number} */ i) => { const id = named(x); if (now.has(id)) { fit(id); const ref = (op.refs || [])[i]; if (ref) { of.set(String(ref), id); const up = [op.height, op.top].every((v) => v === null || v === undefined); known.get(id).covers.set(String(ref), { reach: up ? 1 : 0, before: true, begin: 0 }); } } });
        else if (op.tool === 'update_coverings') for (const x of ids) {
          const id = of.get(String(x)) || named(x); if (!known.has(id)) continue; fit(id); if (!op.from_foot) continue;
          const one = of.has(String(x)) ? alias.get(String(x)) || String(own(String(x)) || x) : null; for (const [c, y] of known.get(id).covers) if (one === null || one === c) y.begin = 0;
        }
        else if (op.tool === 'delete_elements') for (const x of ids) { const id = of.get(String(x)); if (id) { const one = known.get(id); if (one) one.covers.delete(alias.get(String(x)) || String(own(String(x)) || x)); if (one && !one.covers.size) known.delete(id); continue; } if (known.delete(named(x))) continue; /* A door deleted leaves its opening, and so the cladding's hole. */ if (holes.has(String(x))) holed(hosted(x)); }
        else if (op.tool === 'transform_elements') {
          if (ids.some((/** @type {any} */ x) => now.has(named(x)))) times += 1;
          const gone = new Set(ids.map(named)); for (const w of new Set(ids.map(hosted))) if (w !== null && !gone.has(w)) holed(w);
          for (const id of new Set(ids.map((/** @type {any} */ x) => of.get(String(x))).filter(Boolean))) { const x = known.get(id); if (x && x.loose) x.base = new Map([...(x.base || start || now)].map(([k, l]) => [k, l.map((/** @type {number[]} */ p) => [p[0] + num(op.dx), p[1] + num(op.dy)])])); }
        }
        else if (op.tool === 'create_opening') { holed(op.wall_id); if (op.ref) { hosts.set(String(op.ref), op.wall_id); if (!op.fill) holes.add(String(op.ref)); } }
        else if (op.tool === 'move_opening') { const from = hosted(op.id); const to = given(op.wall_id) ? op.wall_id : from; if (from !== null && from !== named(to)) holed(from); holed(to); if (to !== null) hosts.set(String(op.id), to); }
        else if (op.tool === 'swap_fill') { if (!op.operation || op.type || op.fill) holed(hosted(op.id)); }
        else if (op.tool === 'extend_walls' || (op.tool === 'edit_element' && given(op.height) && !hosts.has(String(op.id)))) { for (const id of op.tool === 'extend_walls' ? ids : [op.id]) { const x = known.get(named(id)); if (x) { x.raised = true; x.low = true; times += 1; } } if (op.thickness) holed(op.id); }
        else if (op.tool === 'edit_element') { if (op.thickness) holed(op.id); else if (['offset', 'width', 'height', 'sill'].some((k) => given(op[k]))) holed(hosted(op.id)); }
      });
      const found = [...known].filter(([id, x]) => {
        const all = pairs(x.base || start || lines, lines); const w = all.find((m) => m.id === id); if (!w) return false;
        if (x.other || Math.abs(far(w.was[0], w.was[1]) - far(w.now[0], w.now[1])) > SAME || (x.loose && apart(w.was, w.now))) return true;
        return all.some((m) => { if (m === w) return false; const [then, now] = [joint(m.was, w.was), joint(m.now, w.now)]; return then && now ? apart(then, now) : !!(then || now); });
      }).map(([id]) => key(id));
      const step = (/** @type {any[]} */ list) => list.map((id) => (/^\d+$/.test(id) ? Number(id) : id)); const tall = []; const risen = new Set();
      for (const [id, x] of known) {
        if (!x.raised) continue;
        const list = [...x.covers].filter(([, c]) => c.reach !== null); let top = list.filter(([, c]) => c.reach > 0.995);
        // Known only as the preview has it, under a wall already higher: the one that reaches most of the way up is the one that ended at the top.
        if (!top.length) { const most = Math.max(0, ...list.filter(([, c]) => !c.before).map(([, c]) => c.reach)); if (most > 0.6) top = list.filter(([, c]) => !c.before && c.reach === most); }
        if (top.length) { risen.add(id); tall.push(...top.map(([c]) => c)); if (top.length === x.covers.size && found.includes(id)) found.splice(found.indexOf(id), 1); }
      }
      const above = [...known].filter(([, x]) => x.low).flatMap(([, x]) => [...x.covers].filter(([, c]) => c.begin > 0)); const gap = Math.max(0, ...above.map(([, c]) => c.begin));
      return found.length || tall.length || above.length ? { ids: step(found), tall: step(tall), low: step(above.map(([c]) => c)), gap, walls: new Set([...found, ...risen]).size, times } : null;
    }
    /**
     * The core's notes that still hold with every step of the change set: walls said to keep their shape under a roof are fitted by an
     * extend_walls that comes after the last change of the roof (G378). A step may name the roof by its GlobalId, or by one of
     * its slabs, which stands for it; the plans tell which roof that is (P-1993).
     * @param {string[]} notes @param {any[]} ops @param {any[]|null} [storeys] as data/ifc-step's plan reads them @returns {string[]}
     */
    function stillSaid(notes, ops, storeys) {
      const list = ops || []; const same = new Map();
      for (const st of storeys || []) {
        for (const o of st.outlines || []) if (/^IfcRoof/i.test(String(o.type || '')) && o.guid) same.set(String(o.guid), String(o.id));
        for (const r of st.roofs || []) for (const x of [r.guid, ...(r.parts || [])]) if (x) same.set(String(x), String(r.id));
      }
      const roofOf = (/** @type {any} */ x) => same.get(String(x)) || String(x); const reshaped = (/** @type {any} */ op) => op.tool === 'edit_element' && ['outline', 'pitch', 'pitches', 'lower_pitch', 'break', 'base', 'overhang', 'thickness', 'top', 'type', 'height'].some((k) => given(op[k]));
      return (notes || []).filter((note) => {
        const m = /^walls? .+ keeps? the shape \S+ had under (?:roof|slab) #?(\S+) .*before it changed/.exec(String(note)); if (!m) return true;
        const changed = list.map((op, i) => (reshaped(op) && roofOf(op.id) === roofOf(m[1]) ? i : -1)).filter((i) => i >= 0);
        return !changed.length || !list.some((op, i) => i > changed[changed.length - 1] && op.tool === 'extend_walls' && roofOf(op.to) === roofOf(m[1]));
      });
    }
    return { stillSaid, follows, roofs, lain, bases, laid, beyond, rooms, stood, clads };
  });
})();
