// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A storey's walls as the steps of a change set leave them, and what a wall moved takes with it: the walls joined to it follow, each
 * along its own line, so that corners stay closed and rooms stay whole. The core moves only the walls it is told to and joins those
 * that then meet, so the followers are steps of their own (edit_element), made here. All points lie in the storey's plane, in metres. Pure.
 *
 *   wallsOf(plan, ops)          the walls now: those of the file (by id) moved and shaped by the steps, and those the steps draw (by ref)
 *   follow(walls, ids, d)       the steps that move `ids` by d with what is joined to them, or an error's key
 *   railOf(ids, plans, pending, ops)  the way a door or a window can go: along its wall
 *   dragEnd(walls, id, end, q)  the steps that bring one end of a wall to q with its corner
 *   shaped(plan, walls, ops)    the plan's axes, outlines, openings, doors and grids that the steps have changed, as they now lie
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/wall-follow', ['data/plan-moves', 'data/arc-slide'], (moves, arcs) => {
    /** The least a wall is left with, and how near its corner it must end beside half the thicker wall (the core's own measure). */
    const LEAST = 0.05; const NEAR = 0.05;
    /** How far from parallel two walls are when they are taken as running the same way (the sine of the angle). */
    const PARALLEL = 0.02;
    /** Half a wall's thickness when neither its outline nor its step says it. */
    const HALF = 0.1;
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const given = (/** @type {any} */ v) => v !== undefined && v !== null;
    const point = (/** @type {number[]} */ p) => [tidy(p[0]), tidy(p[1])];
    const less = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] - b[0], a[1] - b[1]];
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1];
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[1] - a[1] * b[0];
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const way = (/** @type {number[][]} */ pts) => { const l = far(pts[0], pts[1]) || 1; return [(pts[1][0] - pts[0][0]) / l, (pts[1][1] - pts[0][1]) / l]; };
    const isWall = (/** @type {any} */ type) => /^IfcWall/i.test(String(type || ''));
    /** What the core gives its mirror image's shape; other elements it turns only. */
    const MIRRORED = /^Ifc(Wall|Slab$|Space$)/;
    /** The steps that leave a wall's line alone. */
    const STILL = /^(set_|assign|define_|create_|change_class|remove_|compute_|edit_type|manage_|extend_walls|join_walls|manage)/;

    // ---- a move and a turn in the plane, as [cos, sin, x, y] --------------------------------------------------
    const SAME = [1, 0, 0, 0];
    const run = (/** @type {number[]} */ m, /** @type {number[]} */ p) => [m[0] * p[0] - m[1] * p[1] + m[2], m[1] * p[0] + m[0] * p[1] + m[3]];
    const then = (/** @type {number[]} */ m, /** @type {number[]} */ k) => [k[0] * m[0] - k[1] * m[1], k[1] * m[0] + k[0] * m[1], ...run(k, [m[2], m[3]])];
    const turned = (/** @type {number} */ cos, /** @type {number} */ sin, /** @type {number[]} */ from, /** @type {number[]} */ to) => [cos, sin, to[0] - cos * from[0] + sin * from[1], to[1] - sin * from[0] - cos * from[1]];

    /**
     * A wall now. `from` its line in the file (null for one the steps draw), `low` and `high` how far it reaches to the right and to
     * the left of its line, `carry` where the steps have taken its openings, `set` the thickness against the file's, `opens` the openings the steps
     * cut in it, `over` the steps have mirrored it, so that its line runs from the image of its end, `redraw` a curved one shaped or one bent, whose form is drawn anew (redrawnWall), `holes` those of the file that steps have moved (data/plan-moves) and `now` where a point of the file at it has gone, `odd` a step changed it in a way not followed here, `fixed` its ends cannot be changed, `bow` the circle
     * of a curved one's line: where it begins and how far it turns, more than nothing counter-clockwise, in radians.
     * @typedef {{id: number|string, guid: string, ref: string|null, pts: number[][], from: number[][]|null, low: number, high: number, carry: number[], set: number, opens: any[], fixed: boolean, arc: boolean, odd: boolean, gone: boolean, apart: Set<string>, holes: Map<any, any>, over: boolean, redraw: any, now: (p: number[]) => number[], bow?: {center: number[], radius: number, from: number, turn: number}|null}} Wall
     */

    /** A curved wall of the file by its axis' circle, or null. @param {any} a @returns {{center: number[], radius: number, from: number, turn: number}|null} */
    function bowOf(a) {
      const { center: c, radius: r } = a.arc || {}; if (!c || !(r > 0) || a.pts.length < 3) return null;
      const angle = (/** @type {number[]} */ p) => Math.atan2(p[1] - c[1], p[0] - c[0]); const whole = 2 * Math.PI; const from = angle(a.pts[0]); const sign = cross(less(a.pts[0], c), less(a.pts[1], c)) < 0 ? -1 : 1;
      const turn = (((angle(a.pts[a.pts.length - 1]) - from) * sign) % whole + whole) % whole; return turn > 1e-6 ? { center: c.slice(0, 2), radius: r, from, turn: sign * turn } : null;
    }
    /** How far a curved wall reaches to the right and to the left of its line, by its outline's two circles; null when they are not found. @param {any} bow @param {number[][][]} rings */
    function facesOf(bow, rings) {
      const r = rings.flat().map((p) => far(p, bow.center)).sort((a, b) => a - b); let k = 0; for (let i = 1; i < r.length; i++) if (!k || r[i] - r[i - 1] > r[k] - r[k - 1]) k = i;
      if (!k || r[k] - r[k - 1] < 1e-3) return null; const [inner, outer] = [r[k >> 1], r[k + ((r.length - k) >> 1)]];
      return bow.turn > 0 ? [bow.radius - outer, bow.radius - inner] : [inner - bow.radius, outer - bow.radius];
    }

    /**
     * @param {{axes?: any[], outlines?: any[], apart?: any[]}|null} plan the storey as data/ifc-step reads it
     * @param {any[]} [ops] the change set's steps @param {(op: any) => boolean} [on] whether a step that draws a wall draws it on this storey
     * @param {any[]} [others] the plans of the other storeys, for the walls copied from them
     * @returns {Wall[]}
     */
    function wallsOf(plan, ops = [], on = () => true, others = []) {
      /** @type {Wall[]} */ const out = []; const by = new Map(); const reach = new Map();
      const axes = ((plan && plan.axes) || []).filter((a) => isWall(a.type) && a.pts && a.pts.length >= 2);
      const lines = new Map(axes.map((a) => [a.id, a.pts]));
      for (const o of (plan && plan.outlines) || []) {
        const pts = lines.get(o.id); if (!pts || !isWall(o.type)) continue;
        const u = way(pts); const r = reach.get(o.id) || [Infinity, -Infinity];
        for (const p of (o.rings || []).flat()) { const c = cross(u, less(p, pts[0])); r[0] = Math.min(r[0], c); r[1] = Math.max(r[1], c); }
        reach.set(o.id, r);
      }
      for (const a of axes) {
        const bow = a.arc ? bowOf(a) : null; const r = (bow ? facesOf(bow, ((plan && plan.outlines) || []).filter((o) => o.id === a.id).flatMap((o) => o.rings || [])) : reach.get(a.id)) || [-HALF, HALF]; const pts = [a.pts[0], a.pts[a.pts.length - 1]].map((p) => p.slice(0, 2));
        const w = { id: a.id, guid: String(a.guid || ''), ref: null, pts, from: pts, low: r[0], high: r[1], carry: SAME, set: 1, opens: [], fixed: !!a.fixed, arc: !!a.arc || a.pts.length > 2, odd: false, gone: false, apart: new Set(), holes: new Map(), over: false, redraw: null, now: (/** @type {number[]} */ p) => run(w.carry, w.over ? backwards(w.from, p) : p), bow, first: bow };
        out.push(w); by.set(String(a.id), w); if (w.guid) by.set(w.guid, w);
      }
      const part = (/** @type {any} */ a, /** @type {any} */ b) => { if (a && b && a !== b) { a.apart.add(String(b.id)); b.apart.add(String(a.id)); } };
      for (const [a, b] of (plan && plan.apart) || []) part(by.get(String(a)), by.get(String(b)));
      // The modules that read steps come with the first step made: without steps they are not asked for.
      const steps = ops.length ? D.require('ai/many-steps').each(ops) : []; const cut = new Map(); const later = /** @type {any[]} */ ([]);
      const now = turnedFills(plan, steps).plan;
      for (const [i, op] of steps.entries()) {
        if (!op) continue;
        if (op.tool === 'create_opening') { const w = by.get(String(op.wall_id)); if (w) { const one = Object.assign({}, op, op.diameter ? { width: op.diameter, height: op.diameter } : {}); w.opens.push(one); if (op.ref) cut.set(String(op.ref), one); } continue; }
        if ((op.tool === 'edit_element' || op.tool === 'move_opening') && cut.has(String(op.id))) {
          const one = cut.get(String(op.id)); for (const k of ['offset', 'width', 'height', 'sill']) if (op[k] !== undefined && op[k] !== null) one[k] = op[k];
          // One the steps make that goes to another wall, or a copy that is moved, stands there (P-2562).
          const [old, to] = [by.get(String(one.wall_id)), given(op.wall_id) ? by.get(String(op.wall_id)) : null]; if (given(op.wall_id) && to !== old) { if (old) old.opens = old.opens.filter((x) => x !== one); one.wall_id = String(op.wall_id); if (to) to.opens.push(one); }
          continue;
        }
        if (op.tool === 'flip_fill') { for (const one of new Set((op.ids || []).map((/** @type {any} */ id) => cut.get(String(id))).filter(Boolean))) { const w = by.get(String(one.wall_id)); Object.assign(one, D.require('data/draft-moves').flipped(one, op.flip, w ? (w.low + w.high) / 2 : 0)); } continue; }
        // One the steps cut that goes along its wall, or is copied along it (P-2014), as one of the file is (P-2037); with the wall itself it keeps its place.
        if (/^(transform|copy|array)_elements$/.test(op.tool) && !op.storeys) (op.ids || []).forEach((/** @type {any} */ id, /** @type {number} */ n) => {
          const one = cut.get(String(id)) || (op.tool === 'transform_elements' || by.has(String(id)) ? null : moves.cutOf(turnedFills(plan, steps.slice(0, i)).plan, id, by, true)); const w = one && by.get(String(one.wall_id)); if (!w || op.ids.some((/** @type {any} */ x) => by.get(String(x)) === w)) return;
          if (w.bow) {
            // Along a curved wall it goes as far as its middle does, turned with it (P-2079).
            const a = num(op.angle) * Math.PI / 180; const m = a && Array.isArray(op.about) ? turned(Math.cos(a), Math.sin(a), op.about, op.about) : SAME; if (op.tool === 'array_elements' && a) return;
            const goes = (/** @type {number} */ k) => D.require('data/draft-moves').slidIn(w.bow, w.low, w.high, one, (/** @type {number[]} */ p) => { const q = run(m, p); return [q[0] + k * num(op.dx), q[1] + k * num(op.dy)]; });
            if (op.tool === 'transform_elements') { const offset = goes(1); if (offset !== null) { one.offset = offset; if (num(op.dz)) one.sill = tidy(num(one.sill) + num(op.dz)); } return; }
            (op.refs || []).forEach((/** @type {any} */ ref, /** @type {number} */ k) => { const offset = ref && k % op.ids.length === n ? goes(Math.floor(k / op.ids.length) + 1) : null; if (offset === null) return; const next = Object.assign({}, one, { ref, offset }); w.opens.push(next); cut.set(String(ref), next); }); return;
          }
          if (op.angle) return;
          const by1 = dot(way(w.pts), [num(op.dx), num(op.dy)]); if (op.tool === 'transform_elements') { one.offset = tidy(num(one.offset) + by1); if (num(op.dz)) one.sill = tidy(num(one.sill) + num(op.dz)); return; }
          (op.refs || []).forEach((/** @type {any} */ ref, /** @type {number} */ k) => { if (!ref || k % op.ids.length !== n) return; const next = Object.assign({}, one, { ref, offset: tidy(num(one.offset) + by1 * (Math.floor(k / op.ids.length) + 1)) }); w.opens.push(next); cut.set(String(ref), next); });
        });
        if (op.tool === 'delete_elements') for (const w of out) w.opens = w.opens.filter((x) => !(op.ids || []).some((/** @type {any} */ id) => String(id) === String(x.ref)));
        moves.take(op, now, by, later); arcs.take(op, now, by);
        const mine = new Set([].concat(op.ids || [], op.id === undefined || op.id === null ? [] : op.id).map((id) => by.get(String(id))).filter(Boolean));
        const to = op.tool === 'align_walls' ? by.get(String(op.to)) : null;
        if (to && !to.odd && !to.gone && to.pts.length === 2) {
          // Justera: the face of each wall on the side of the wall aligned with goes to that wall's face, as the core puts it.
          const u = way(to.pts); const face = (/** @type {number} */ low, /** @type {number} */ high) => (op.side === 'left' ? high : op.side === 'right' ? low : (low + high) / 2);
          for (const w of mine) {
            const v = way(w.pts); if (Math.abs(cross(u, v)) > 1e-3) { w.odd = true; continue; }
            const at = cross(u, less(w.pts[0], to.pts[0])); const same = dot(u, v) > 0; const d = face(to.low, to.high) - (same ? face(at + w.low, at + w.high) : face(at - w.high, at - w.low));
            step(w, { tool: 'transform_elements', dx: -u[1] * d, dy: u[0] * d });
          }
          continue;
        }
        for (const w of mine) step(w, op);
      }
      // The walls the steps draw, as they stand when all are done.
      const drawn = steps.length ? D.require('data/draft-moves').settled(steps, [], plan, others) : [];
      for (const op of drawn) {
        if (op.tool !== 'create_wall' || !op.ref || !Array.isArray(op.start) || !Array.isArray(op.end) || !on(op)) continue;
        const half = num(op.thickness) > 0 ? num(op.thickness) / 2 : HALF;
        const w = { id: String(op.ref), guid: '', ref: String(op.ref), pts: [op.start.slice(0, 2), op.end.slice(0, 2)], from: null, low: -half, high: half, carry: SAME, set: 1, opens: [], fixed: false, arc: Array.isArray(op.through), odd: false, gone: false, apart: new Set(), holes: new Map(), over: false, redraw: null, now: (/** @type {number[]} */ p) => p, bow: Array.isArray(op.through) ? D.require('data/arc-outline').circle(op.start, op.through, op.end) : null };
        out.push(w); by.set(w.id, w);
      }
      for (const op of drawn) if (op.tool === 'create_opening') { const w = by.get(String(op.wall_id)); if (w && w.ref) w.opens.push(op.diameter ? Object.assign({}, op, { width: op.diameter, height: op.diameter }) : op); }
      // A door of the file moved into a wall the steps draw is drawn there as one they make.
      for (const x of later) { const w = by.get(x.to); const f = x.hole.fills[0]; if (w && w.ref) w.opens.push({ wall_id: x.to, offset: x.at.offset, width: x.at.width, sill: x.at.sill, height: x.at.height, fill: f ? (/door/i.test(f.type) ? 'door' : 'window') : null, operation: f ? f.operation : null }); }
      for (const op of steps) if (op && op.tool === 'join_walls' && op.join === 'none') { const list = (op.ids || []).map((/** @type {any} */ id) => by.get(String(id))); part(list[0], list[1]); }
      return out;
    }
    /**
     * The steps with the roofs drawn over the storey's walls given the outline they get when they are made: the box of the walls there then, as the core
     * takes it, so that such a roof moved, turned or mirrored by itself lies right, and walls moved later leave it (P-1774). One over curved
     * walls, or over none, stays as it is. @param {any[]} ops @param {Array<{plan: any, names?: string[], elevation?: number, on?: (op: any) => boolean}>} plans @returns {any[]}
     */
    function grounded(ops, plans) {
      const low = plans.slice().sort((a, b) => num(a.elevation) - num(b.elevation))[0];
      return ops.map((op, i) => {
        if (!op || op.tool !== 'create_roof' || (Array.isArray(op.outline) && op.outline.length)) return op;
        const onOf = (/** @type {any} */ at) => at.on || ((/** @type {any} */ x) => (x.storey ? (at.names || []).includes(x.storey) : at === low));
        const at = plans.find((x) => onOf(x)(op)); if (!at) return op;
        const walls = wallsOf(at.plan, ops.slice(0, i), onOf(at)).filter((w) => !w.gone); if (!walls.length || walls.some((w) => w.arc)) return op;
        const pts = walls.flatMap((w) => { const u = way(w.pts); return w.pts.flatMap((p) => [w.low, w.high].map((c) => [p[0] - u[1] * c, p[1] + u[0] * c])); });
        const [x0, y0, x1, y1] = [Math.min, Math.max].flatMap((f) => [0, 1].map((k) => tidy(f(...pts.map((p) => p[k])))));
        return Object.assign({}, op, { outline: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
      });
    }
    /**
     * The way openings, doors and windows can go: along the wall they stand in, for Flytta, Kopiera and Klistra in (P-2014, P-1910). One the
     * steps make, or a copy of one, stands in the wall its step names.
     * @param {any[]} ids @param {Array<{names: string[], plan: any}>} plans the storeys' plans @param {any[]} pending the steps the plans do not have @param {any[]} [ops] all of them
     * @returns {number[]|'walls'|'arc'|null} the wall's direction in the storey's plane, 'walls' when theirs differ, 'arc' when one is curved; null when anything else, or a wall of theirs, is among them
     */
    function railOf(ids, plans, pending, ops = pending) {
      const each = (/** @type {any[]} */ list) => (list.length ? D.require('ai/many-steps').each(list).filter(Boolean) : []); const all = each(ops);
      const inFile = (/** @type {any} */ id) => { for (const { plan } of plans) for (const x of ((plan && plan.fills) || []).concat((plan && plan.voids) || [])) if (x.wall && (String(x.id) === String(id) || (x.guid && String(x.guid) === String(id)))) return { wall: String(x.wall), x, plan }; return null; };
      /** @type {Map<string, any>} */ const at = new Map(); const hostOf = (/** @type {any} */ id) => at.get(String(id)) || inFile(id);
      for (const op of all) {
        if (op.tool === 'create_opening' && op.ref) at.set(String(op.ref), { wall: String(op.wall_id) });
        else if (op.tool === 'move_opening' && given(op.wall_id)) at.set(String(op.id), { wall: String(op.wall_id) });
        else if (/^(copy|array)_elements$/.test(op.tool)) (op.refs || []).forEach((/** @type {any} */ ref, /** @type {number} */ k) => {
          const n = op.ids.length; const h = hostOf(op.ids[k % n]); if (!ref || !h) return;
          const own = op.ids.findIndex((/** @type {any} */ id) => String(id) === h.wall); at.set(String(ref), own < 0 ? h : { wall: String(op.refs[k - (k % n) + own]) });
        });
      }
      const hosts = ids.map(hostOf); if (!hosts.length || hosts.some((h) => !h || ids.some((id) => String(id) === h.wall))) return null;
      const lines = hosts.map((h) => {
        for (const { plan, names } of plans) {
          const on = (/** @type {any} */ op) => !given(op.storey) || names.includes(op.storey); const w = find(wallsOf(plan, pending, on), h.wall); if (w && !w.arc && !w.gone) return way(w.pts); if (w && w.bow && !w.gone) return 'arc';
          const drawn = all.length ? D.require('data/draft-moves').settled(all, [], plan).find((/** @type {any} */ op) => op && op.tool === 'create_wall' && String(op.ref) === h.wall) : null;
          if (drawn && drawn.through) return 'arc';
          if (drawn && !drawn.through && Array.isArray(drawn.start) && Array.isArray(drawn.end)) return way([drawn.start, drawn.end]);
        }
        return h.x && Number.isFinite(h.x.angle) ? [Math.cos(h.x.angle), Math.sin(h.x.angle)] : null;
      });
      const a = lines[0]; if (!a || lines.some((b) => !b)) return null;
      // Along a curved wall there is no one way: each goes as far along its arc as it is moved (data/arc-slide).
      if (lines.includes('arc')) return 'arc';
      return lines.some((b) => Math.abs(cross(a, /** @type {number[]} */ (b))) > 0.01) ? 'walls' : a;
    }
    /** How far a move goes along a wall, to the millimetre. @param {number[]} rail railOf's direction @param {number[]} d @returns {number} */
    const runOf = (rail, d) => Math.round(dot(rail, d) * 1000) / 1000 + 0;
    /** The part of a move along a wall. @param {number[]} rail @param {number[]} d @returns {number[]} */
    const railed = (rail, d) => rail.map((v) => tidy(v * runOf(rail, d)));
    /** One step on a wall of the file. @param {any} w @param {any} op */
    function step(w, op) {
      if (op.tool === 'transform_elements' && num(op.dz)) w.lift = num(w.lift) + num(op.dz);
      if (op.tool === 'transform_elements' && !op.angle) {
        const d = [num(op.dx), num(op.dy)];
        w.pts = w.pts.map((/** @type {number[]} */ p) => [p[0] + d[0], p[1] + d[1]]); w.carry = then(w.carry, [1, 0, d[0], d[1]]); if (w.bow) w.bow = Object.assign({}, w.bow, { center: run([1, 0, d[0], d[1]], w.bow.center) });
      } else if (op.tool === 'rotate_elements' && Array.isArray(op.about)) {
        const a = num(op.angle) * Math.PI / 180; const m = turned(Math.cos(a), Math.sin(a), op.about, op.about);
        w.pts = w.pts.map((/** @type {number[]} */ p) => run(m, p)); w.carry = then(w.carry, m); if (w.bow) w.bow = Object.assign({}, w.bow, { center: run(m, w.bow.center), from: w.bow.from + a });
      } else if (op.tool === 'mirror_elements' && Array.isArray(op.start) && Array.isArray(op.end) && far(op.start, op.end) > 1e-6) mirrorWall(w, op.start, op.end);
      else if (op.tool === 'delete_elements') w.gone = true;
      else if (op.tool === 'edit_element') {
        if (op.through || op.straight) {
          const pts = [op.start || w.pts[0], op.end || w.pts[1]].map((p) => p.slice(0, 2)); const bow = op.straight ? null : D.require('data/arc-outline').circle(pts[0], op.through, pts[1]);
          if (!op.straight && !bow) { w.odd = true; return; }
          const was = lengthOf(w); anew(w); const other = !!bow !== !!w.bow; Object.assign(w, { pts, bow, arc: !!bow, odd: true }); if (!other) return;
          // Bent or made straight, it has its openings at the same share of its length.
          const k = lengthOf(w) / (was || 1); w.redraw.k *= k; w.redraw.b *= k; for (const o of w.opens) { const half = num(o.width) / 2 || 0.45; o.offset = tidy((num(o.offset) + half) * k - half); } return;
        }
        if (num(op.thickness) > 0 && w.high > w.low) { if (w.bow) anew(w); const k = num(op.thickness) / (w.high - w.low); w.set *= k; w.low *= k; w.high *= k; }
        if (Array.isArray(op.start) || Array.isArray(op.end)) line(w, [op.start || w.pts[0], op.end || w.pts[1]]);
      } else if (!STILL.test(op.tool)) w.odd = true;
    }
    /** Where a point of a wall goes when its line is taken from its other end, on the same side of it. @param {any} from the wall's line in the file @param {number[]} p */
    const backwards = (from, p) => { const u = way(from); const k = far(from[0], from[1]) - 2 * dot(u, less(p, from[0])); return [p[0] + u[0] * k, p[1] + u[1] * k]; };
    const lengthOf = (/** @type {any} */ w) => (w.bow ? w.bow.radius * Math.abs(w.bow.turn) : far(w.pts[0], w.pts[1]));
    /** A wall mirrored: from the image of its end to that of its start, as the core draws it, so that its left stays its left, and its openings as far from the new start. @param {any} w @param {number[]} a @param {number[]} b */
    function mirrorWall(w, a, b) {
      const u = way([a, b]); const to = (/** @type {number[]} */ p) => { const d = less(p, a); const k = 2 * dot(u, d); return [a[0] + k * u[0] - d[0], a[1] + k * u[1] - d[1]]; };
      const [p, q] = [w.from[1], w.from[0]].map((x) => to(run(w.carry, x))); const [f, v] = [way(w.from), way([p, q])]; const l = lengthOf(w);
      w.carry = turned(dot(f, v), cross(f, v), w.from[0], p); w.over = !w.over; w.pts = [to(w.pts[1]), to(w.pts[0])];
      if (w.bow) { const c = to(w.bow.center); w.bow = Object.assign({}, w.bow, { center: c, from: Math.atan2(w.pts[0][1] - c[1], w.pts[0][0] - c[0]) }); }
      if (w.opens.length) { const { overturned } = D.require('data/draft-moves'); for (const o of w.opens) Object.assign(o, overturned(o, l)); }
      for (const x of w.holes.values()) { x.offset = l - x.offset - x.width; x.over = !x.over; }
      if (w.redraw) { w.redraw.k = -w.redraw.k; w.redraw.b = l - w.redraw.b; }
    }
    /** A wall whose form the steps change so that it is drawn anew: `middle` how far along it an opening of the file lay before the first of them, and k and b how far that is now. @param {any} w */
    function anew(w) {
      if (w.redraw) return;
      if (w.first) { w.redraw = { k: w.over ? -1 : 1, b: w.over ? lengthOf(w) : 0, middle: (/** @type {any} */ hole) => { const { at } = moves.along(hole, { bow: w.first }); return at.offset + at.width / 2; } }; return; }
      const { pts, carry, over, from } = w; const holes = new Map(w.holes); const u = way(pts);
      w.redraw = { k: 1, b: 0, middle: (/** @type {any} */ hole) => { const x = holes.get(hole.id); if (x) return x.offset + x.width / 2; const s = hole.pts.map((/** @type {number[]} */ p) => dot(u, less(run(carry, over ? backwards(from, p) : p), pts[0]))); return (Math.min(...s) + Math.max(...s)) / 2; } };
    }
    /**
     * How an opening of the file, with what stands in it, lies in a wall drawn anew: square to it at its middle, `v` its tangent there in the file and `u` now.
     * @param {any} w @param {any} hole data/plan-moves' holeOf
     */
    function placerOf(w, hole) {
      const { bow } = w; const sign = bow && bow.turn < 0 ? -1 : 1; const m = w.redraw.k * w.redraw.middle(hole) + w.redraw.b; let o; let u; /** @type {number[]|null} */ let e = null;
      if (bow) { const a = bow.from + sign * m / bow.radius; e = [Math.cos(a), Math.sin(a)]; o = [bow.center[0] + bow.radius * e[0], bow.center[1] + bow.radius * e[1]]; u = [-sign * e[1], sign * e[0]]; } else { u = way(w.pts); o = [w.pts[0][0] + u[0] * m, w.pts[0][1] + u[1] * m]; }
      const own = w.first ? moves.along(hole, { bow: w.first }).at.line : w.from; const v = way(own); const s = hole.pts.map((/** @type {number[]} */ p) => dot(v, less(p, own[0]))); const mid = (Math.min(...s) + Math.max(...s)) / 2;
      const along = (/** @type {number[]} */ p) => (dot(v, less(p, own[0])) - mid) * (w.over ? -1 : 1);
      return { m, v, u, o, half: (Math.max(...s) - Math.min(...s)) / 2, along, spin: Math.atan2(cross(v, u), dot(v, u)), at: (/** @type {number[]} */ p, cut = false) => { const run_ = along(p); const c0 = cross(v, less(p, own[0])); const c = cut ? c0 + deeper(w, c0) : c0; return point([o[0] + u[0] * run_ - u[1] * c, o[1] + u[1] * run_ + u[0] * c]); },
        /** The side of the opening `x` from its middle, where it leaves the wall `c` to the left of its line. */
        jamb: (/** @type {number} */ x, /** @type {number} */ c) => { if (!bow || !e) return [o[0] + u[0] * x - u[1] * c, o[1] + u[1] * x + u[0] * c]; const far_ = Math.sqrt(Math.max(0, (bow.radius - sign * c) ** 2 - x * x)); return [bow.center[0] + e[0] * far_ + u[0] * x, bow.center[1] + e[1] * far_ + u[1] * x]; } };
    }
    /** How much farther out an opening of the file goes in a wall that has got another thickness, by the side it is nearest; it goes as far past the faces as before (P-2194). @param {any} w @param {number} c its side's place to the left of the line */
    const deeper = (w, c) => { const k = 1 - 1 / (w.set || 1); return Math.abs(c - w.high * (1 - k)) < Math.abs(c - w.low * (1 - k)) ? w.high * k : w.low * k; };
    /** Between a wall's two faces at one end, `c` to the left of its line. @param {number[]} pair [left, right] @param {number} c @param {any} w */
    const across = (pair, c, w) => pair[1] + (pair[0] - pair[1]) * (c - w.low) / ((w.high - w.low) || 1);
    /** How something square to a wall is turned from `v` to `u`, after y has changed its sign where the wall is turned over. @param {number[]} v @param {number[]} u @param {boolean} over */
    const turnOf = (v, u, over) => (over ? [u[1] * v[1] - u[0] * v[0], -u[1] * v[0] - u[0] * v[1]] : [dot(v, u), cross(v, u)]);
    /**
     * A curved wall of the file with a new form, or made straight, in 3D before the core has made it (P-2193): every point goes as far along the new line as it
     * was along the old, the sides of the openings with these, and as far from it by the wall's new thickness.
     * @param {any} plan @param {any} w @param {number} z how far it is lifted @param {any[]} walls all of the storey, for its corners
     * @returns {{at: (p: number[]) => number[], turn: number[], turnAt: (p: number[]) => number[], over?: boolean}}
     */
    function reformed(plan, w, z, walls) {
      const { first, bow } = w; const [s0, s1] = [first, bow].map((b) => (b && b.turn < 0 ? -1 : 1)); const [l0, l1] = [first.radius * Math.abs(first.turn), lengthOf(w)];
      const ids = new Set((plan.voids || []).concat((plan.fills || []).map((/** @type {any} */ f) => ({ id: f.void, wall: f.wall }))).filter((/** @type {any} */ x) => x.wall === w.id && given(x.id)).map((/** @type {any} */ x) => x.id));
      const holes = [...ids].flatMap((id) => { const cut = (plan.voids || []).some((/** @type {any} */ x) => x.id === id); const hole = moves.holeOf(plan, cut ? id : plan.fills.find((/** @type {any} */ x) => x.void === id).id); return hole ? [Object.assign(placerOf(w, hole), { was: w.redraw.middle(hole) })] : []; });
      /** Places along the line that go with each other, from the old start: its ends, a length by each that a corner is cut in, and the openings' sides. */
      const flip = (/** @type {number} */ s) => (w.over ? l1 - s : s); const end = Math.min(l0, l1) / 4 < (w.high - w.low) + LEAST ? 0 : w.high - w.low + LEAST;
      const marks = holes.flatMap((h) => [-1, 1].map((k) => [h.was + k * h.half, flip(h.m) + k * h.half])).filter(([a, b]) => a > 0 && a < l0 && b > 0 && b < l1);
      const pairs = [[0, 0], [l0, l1]].concat(marks, end && !marks.some(([a, b]) => Math.min(a, b) <= end) ? [[end, end]] : [], end && !marks.some(([a, b]) => a >= l0 - end || b >= l1 - end) ? [[l0 - end, l1 - end]] : []).sort((a, b) => a[0] - b[0]);
      const goes = (/** @type {number} */ s) => { if (s <= 0) return s; if (s >= l0) return l1 + s - l0; const i = pairs.findIndex((x) => x[0] >= s); const [a, b] = [pairs[Math.max(0, i - 1)], pairs[i]]; return b[0] - a[0] < 1e-9 ? b[1] : a[1] + (s - a[0]) * (b[1] - a[1]) / (b[0] - a[0]); };
      /** Its old ends as its outline has them, and where they go: a corner is cut anew (P-2235). */
      const was = endsIn(w.from, first, w.low / w.set, w.high / w.set, (plan.outlines || []).filter((/** @type {any} */ x) => x.id === w.id).flatMap((/** @type {any} */ x) => x.rings || [])); const { own } = cornersOf(w, walls); const metres = bow ? bow.radius : 1;
      const cutAt = (/** @type {number} */ s, /** @type {number} */ c) => { if (!was) return null; for (const k of [0, 1]) if (Math.abs(s - across(was[k], c * w.set, w) * first.radius) < 3e-3) return across(/** @type {any} */ (own[w.over ? 1 - k : k]).short || own[w.over ? 1 - k : k], c * w.set, w) * metres; return null; };
      const old = (/** @type {number[]} */ p) => { const d = less(p, first.center); const v = s0 * (Math.atan2(d[1], d[0]) - first.from) - Math.abs(first.turn) / 2; const a = v - 2 * Math.PI * Math.round(v / (2 * Math.PI)) + Math.abs(first.turn) / 2; const r = Math.hypot(d[0], d[1]) || 1; const end_ = cutAt(a * first.radius, s0 * (first.radius - r)); return { s: end_ === null ? flip(goes(a * first.radius)) : end_, c: s0 * (first.radius - r) * w.set, v: [-d[1] / r * s0, d[0] / r * s0] }; };
      const now = (/** @type {number} */ s) => { if (!bow) return way(w.pts); const a = bow.from + s1 * s / bow.radius; return [-s1 * Math.sin(a), s1 * Math.cos(a)]; };
      const turnAt = (/** @type {number[]} */ p) => { const x = old(p); return turnOf(x.v, now(x.s), w.over); };
      return Object.assign(w.over ? { over: true } : {}, { turnAt, turn: turnAt([first.center[0] + first.radius * Math.cos(first.from + first.turn / 2), first.center[1] + first.radius * Math.sin(first.from + first.turn / 2)]), at: (/** @type {number[]} */ p) => {
        const { s, c } = old(p); const side = holes.find((h) => Math.abs(h.m - s) < h.half + 0.5 && Math.abs(Math.abs(h.along(p)) - h.half) < 0.002);
        if (side) return [...side.jamb(Math.sign(side.along(p)) * side.half, c), p[2] + z];
        const u = now(s); const o = bow ? [bow.center[0] + bow.radius * u[1] * s1, bow.center[1] - bow.radius * u[0] * s1] : [w.pts[0][0] + u[0] * s, w.pts[0][1] + u[1] * s]; return [o[0] - u[1] * c, o[1] + u[0] * c, p[2] + z];
      } });
    }
    /** How far along a wall's line a point is, in metres or in radians along a curved one, and how far to the left of it. @param {number[][]} pts @param {any} bow @param {number[]} p */
    function placeIn(pts, bow, p) {
      if (!bow) { const u = way(pts); const d = less(p, pts[0]); return [dot(u, d), cross(u, d)]; }
      const d = less(p, bow.center); const sign = bow.turn < 0 ? -1 : 1; const half = Math.abs(bow.turn) / 2; const v = sign * (Math.atan2(d[1], d[0]) - bow.from) - half; return [v - 2 * Math.PI * Math.round(v / (2 * Math.PI)) + half, sign * (bow.radius - Math.hypot(d[0], d[1]))];
    }
    /** Where a wall's two faces begin and end as its outline has them, the start and the end as [left, right] (data/wall-ends); null for an outline that is more than the two faces. @param {number[][]} pts @param {any} bow @param {number} low @param {number} high @param {number[][][]} rings */
    function endsIn(pts, bow, low, high, rings) {
      const sides = [high, low].map(() => [Infinity, -Infinity]);
      for (const p of rings.flat()) { const [s, c] = placeIn(pts, bow, p); const k = Math.abs(c - high) < 3e-3 ? 0 : Math.abs(c - low) < 3e-3 ? 1 : -1; if (k < 0) return null; sides[k][0] = Math.min(sides[k][0], s); sides[k][1] = Math.max(sides[k][1], s); }
      return rings.length === 1 && sides.flat().every(Number.isFinite) ? [0, 1].map((k) => sides.map((x) => x[k])) : null;
    }
    /** A wall between its two faces, from where they begin to where they end. @param {any} w @param {number[][]} ends */
    function between(w, ends) {
      const { bow } = w; const sign = bow && bow.turn < 0 ? -1 : 1; const n = bow ? Math.max(2, Math.ceil(Math.abs(bow.turn) / (Math.PI / 36) - 1e-3)) : 1; const u = way(w.pts);
      const side = (/** @type {number} */ c, /** @type {number} */ k) => Array.from({ length: n + 1 }, (_x, i) => { const s = ends[0][k] + (ends[1][k] - ends[0][k]) * i / n; if (!bow) return point([w.pts[0][0] + u[0] * s - u[1] * c, w.pts[0][1] + u[1] * s + u[0] * c]); const v = bow.from + sign * s; const r = bow.radius - sign * c; return point([bow.center[0] + r * Math.cos(v), bow.center[1] + r * Math.sin(v)]); });
      return ends.reduce((/** @type {number[][]} */ ring, /** @type {any} */ e) => D.require('data/wall-ends').clipped(ring, e.cut), side(w.low, 1).concat(side(w.high, 0).reverse()));
    }
    /**
     * Where a wall drawn anew ends beside the others of its storey, and the ends of those of the file that the core then cuts anew with it: the ones it shares a corner with when
     * one of the two is curved, and those it shares one with when it has been made straight, square where the core cuts none (P-2235, P-2529). Of a drafted wall: the ends of those of the file
     * that it meets at a sharp angle, where the point is cut off too (P-2506). @param {any} w @param {any[]} walls @returns {{own: number[][], beside: Array<{w: any, k: number, cut: number[]}>}}
     */
    function cornersOf(w, walls) {
      const near = walls.filter((x) => x === w || (!x.gone && (x.redraw || !(x.odd || (x.fixed && !x.bow))) && !!x.bow === !!x.arc && !w.apart.has(String(x.id))));
      /** Which way a wall goes from an end of it. */ const from = (/** @type {any} */ x, /** @type {number} */ k) => { if (!x.bow) return way(k ? [x.pts[1], x.pts[0]] : x.pts); const r = less(x.pts[k], x.bow.center); const l = Math.hypot(r[0], r[1]) || 1; const s = (x.bow.turn < 0 ? -1 : 1) * (k ? -1 : 1); return [-r[1] / l * s, r[0] / l * s]; };
      const shares = (/** @type {any} */ x) => [0, 1].filter((k) => w.pts.some((/** @type {number[]} */ p, /** @type {number} */ m) => far(p, x.pts[k]) < 2e-3 && (!w.ref || dot(from(w, m), from(x, k)) > 0.02)));
      const at = (/** @type {any} */ x) => (x === w || x.ref || x.redraw || !(x.bow || w.bow || w.first || w.ref) ? [] : shares(x));
      const ends = D.require('data/wall-ends').endsOf(near.map((x) => ({ pts: x.pts, width: x.high - x.low, low: x.low, high: x.high, bow: x.bow, mitre: !x.bow && !w.bow && (x === w || at(x).length > 0 || (x.redraw && shares(x).length > 0)), still: x !== w && !x.redraw && !at(x).length }))); const l = w.bow ? Math.abs(w.bow.turn) : lengthOf(w); const [s, e] = ends[near.indexOf(w)];
      const beside = near.flatMap((x, i) => at(x).flatMap((k) => { const cut = ends[i][k] || (x.bow || w.bow || w.ref ? null : [0, 1].map(() => (k ? lengthOf(x) : 0))); const as = x.bow && k ? Math.abs(x.bow.turn) : 0; return cut && !(x.bow && cut.every((/** @type {number} */ v) => v === as)) ? [{ w: x, k, cut }] : []; }));
      return { own: [s || [0, 0], e || [l, l]], beside };
    }
    /**
     * A straight wall of the file that is bent, for a body of its own in 3D: it has no corners between its ends in the drawing that could bend. Null when it is none, or its heights are not known (P-2235).
     * @param {any} plan @param {any} w @param {any[]} walls @returns {{low: number, high: number, ends: number[][], holes: Array<{span: number[], sill: number, high: number, line: {o: number[], u: number[]}}>}|null}
     */
    function bentBody(plan, w, walls) {
      if (!plan || !w.redraw || !w.bow || w.first || w.gone) return null; const own = (plan.outlines || []).filter((/** @type {any} */ x) => x.id === w.id); const o = own.length === 1 && own[0].rings.length === 1 ? own[0] : null;
      if (!o || typeof o.top !== 'number' || !o.seat || o.under !== undefined) return null; const z = w.lift || 0;
      const holes = (plan.voids || []).filter((/** @type {any} */ x) => x.wall === w.id).flatMap((/** @type {any} */ x) => { const hole = moves.holeOf(plan, x.id); if (!hole) return []; const p = placerOf(w, hole); return [{ span: [0, 2 * p.half], sill: num(x.low) + z, high: num(x.high) + z, line: { o: [p.o[0] - p.u[0] * p.half, p.o[1] - p.u[1] * p.half], u: p.u } }]; });
      return { low: num(o.seat.origin[2]) + z, high: o.top + z, ends: cornersOf(w, walls).own, holes };
    }
    /** What a wall drawn anew looks like in the plan: its line and its faces, and its openings with what stands in them square to it at their middles, as the core lays them. @param {any} plan @param {any} w @param {any[]} walls all of the storey, for its corners */
    function redrawnWall(plan, w, walls) {
      const { bow } = w; const sign = bow && bow.turn < 0 ? -1 : 1; const n = bow ? Math.max(2, Math.ceil(Math.abs(bow.turn) / (Math.PI / 36) - 1e-3)) : 1;
      const line = (/** @type {number} */ c) => Array.from({ length: n + 1 }, (_x, i) => { if (!bow) { const u = way(w.pts); return point([w.pts[i][0] - u[1] * c, w.pts[i][1] + u[0] * c]); } const a = bow.from + bow.turn * i / n; const r = bow.radius - sign * c; return point([bow.center[0] + r * Math.cos(a), bow.center[1] + r * Math.sin(a)]); });
      const out = /** @type {any} */ ({ axes: [], outlines: [], voids: [], fills: [], devices: [] }); const ring = between(w, cornersOf(w, walls).own);
      for (const x of plan.axes || []) if (x.id === w.id) out.axes.push(Object.assign({}, x, { pts: line(0), bent: !!bow, arc: bow ? { center: bow.center, radius: bow.radius } : undefined }));
      for (const x of plan.outlines || []) if (x.id === w.id) out.outlines.push(Object.assign({}, x, { rings: [ring] }));
      const ids = new Set((plan.voids || []).concat((plan.fills || []).map((/** @type {any} */ f) => ({ id: f.void, wall: f.wall }))).filter((/** @type {any} */ x) => x.wall === w.id && given(x.id)).map((/** @type {any} */ x) => x.id));
      for (const id of ids) {
        const cut = (plan.voids || []).find((/** @type {any} */ x) => x.id === id); const fill = cut ? null : plan.fills.find((/** @type {any} */ x) => x.void === id); const hole = moves.holeOf(plan, cut ? id : fill.id); if (!hole) continue;
        const { at, spin } = placerOf(w, hole); if (cut) out.voids.push(Object.assign({}, cut, { ring: cut.ring.map((/** @type {number[]} */ p) => at(p, true)) }));
        for (const f of hole.fills) {
          out.fills.push(Object.assign({}, f, w.over ? moves.imaged(f, at) : Object.assign({ origin: at(f.origin), angle: num(f.angle) + spin }, f.symbol ? { symbol: f.symbol.map((/** @type {number[][]} */ l) => l.map(at)) } : {})));
          for (const x of plan.outlines || []) if (x.id === f.id) out.outlines.push(Object.assign({}, x, { rings: x.rings.map((/** @type {number[][]} */ r) => r.map(at)) }));
        }
      }
      for (const x of plan.devices || []) if (x.whole === w.id && Array.isArray(x.origin)) out.devices.push(Object.assign({}, x, { origin: placerOf(w, { id: null, cut: null, pts: [x.origin] }).at(x.origin) }));
      return out;
    }
    /**
     * The plan with the doors and windows of the file turned where they stand as flip_fill turns them, about the middle of their openings (P-2079), and how a point of each
     * goes: `sx` and `sy` are -1 where it is turned over along and across its wall. The plan itself when none is. @param {any} plan @param {any[]} steps one by one
     * @returns {{plan: any, turned: Map<any, {at: (p: number[]) => number[], sx: number, sy: number, c: number[], u: number[]}>}}
     */
    function turnedFills(plan, steps) {
      const none = { plan, turned: new Map() }; const flips = steps.filter((op) => op && op.tool === 'flip_fill'); if (!plan || !flips.length || !(plan.fills || []).length) return none;
      const walls = new Map(wallsOf(plan).map((w) => [w.id, w])); const state = new Map();
      for (const op of flips) {
        const list = new Map(); for (const id of op.ids || []) { const hole = moves.holeOf(plan, id); if (!hole) continue; const named = hole.fills.filter((/** @type {any} */ f) => String(f.id) === String(id) || (f.guid && f.guid === String(id))); for (const f of named.length ? named : hole.fills) list.set(f.id, hole); }
        for (const [id, hole] of list) {
          const w = walls.get(hole.wall); if (!w || (w.arc && !w.bow)) continue;
          if (!state.has(id)) {
            const line = w.bow ? moves.along(hole, w).at.line : w.from; const u = way(line); const s = hole.pts.map((/** @type {number[]} */ p) => dot(u, less(p, line[0]))); const m = (Math.min(...s) + Math.max(...s)) / 2; const c = (w.low + w.high) / 2;
            state.set(id, { sx: 1, sy: 1, u, c: [line[0][0] + u[0] * m - u[1] * c, line[0][1] + u[1] * m + u[0] * c] });
          }
          const x = state.get(id); if (op.flip !== 'side') x.sx = -x.sx; if (op.flip !== 'hand') x.sy = -x.sy;
        }
      }
      for (const [id, x] of state) { if (x.sx > 0 && x.sy > 0) state.delete(id); else x.at = (/** @type {number[]} */ p) => { const d = less(p, x.c); const [s, c] = [dot(x.u, d) * x.sx, cross(x.u, d) * x.sy]; return point([x.c[0] + x.u[0] * s - x.u[1] * c, x.c[1] + x.u[1] * s + x.u[0] * c]); }; }
      if (!state.size) return none;
      return { turned: state, plan: Object.assign({}, plan, {
        outlines: (plan.outlines || []).map((/** @type {any} */ o) => { const x = state.get(o.id); return x ? Object.assign({}, o, { rings: o.rings.map((/** @type {number[][]} */ r) => r.map(x.at)) }) : o; }),
        fills: plan.fills.map((/** @type {any} */ f) => { const x = state.get(f.id); if (!x) return f; return Object.assign({}, f, x.sx * x.sy < 0 ? moves.imaged(f, x.at, true) : Object.assign({ origin: x.at(f.origin), angle: num(f.angle) + Math.PI }, f.symbol ? { symbol: f.symbol.map((/** @type {number[][]} */ l) => l.map(x.at)) } : {})); }),
      }) };
    }
    /** A wall's new line: its openings keep their place along it while its direction stays, else their offset from its start, as the core has it. @param {any} w @param {number[][]} next */
    function line(w, next) {
      if (w.bow) {
        anew(w);
        // A curved one keeps its form over its new ends, turned and scaled, and its openings their distance along it.
        const [p, q] = [less(w.pts[1], w.pts[0]), less(next[1], next[0])]; const l = dot(p, p) || 1; const k = [dot(p, q) / l, cross(p, q) / l]; const c = less(w.bow.center, w.pts[0]);
        w.bow = { center: [next[0][0] + k[0] * c[0] - k[1] * c[1], next[0][1] + k[1] * c[0] + k[0] * c[1]], radius: w.bow.radius * Math.hypot(k[0], k[1]), from: w.bow.from + Math.atan2(k[1], k[0]), turn: w.bow.turn };
        w.pts = next.map((v) => v.slice(0, 2)); return;
      }
      const [a, b] = [way(w.pts), way(next)]; const same = Math.abs(cross(a, b)) < 1e-6 && dot(a, b) > 0; const d = less(next[0], w.pts[0]);
      if (same) { const c = cross(a, d); w.carry = then(w.carry, [1, 0, -a[1] * c, a[0] * c]); for (const o of w.opens) o.offset = tidy(num(o.offset) - dot(a, d)); moves.slide(w, dot(a, d)); }
      else w.carry = then(w.carry, turned(dot(a, b), cross(a, b), w.pts[0], next[0]));
      w.pts = next.map((p) => p.slice(0, 2));
    }

    // ---- what is joined to what ---------------------------------------------------------------------------------
    /** How a wall's end meets another wall: at its end ('corner') or along its side ('side'), or null; as the core joins them. @param {Wall} w @param {number} e @param {Wall} m */
    function meets(w, e, m) {
      if (w === m || m.gone || m.arc || w.apart.has(String(m.id))) return null;
      const p = w.pts[e]; const r = Math.min(1, Math.max(w.high - w.low, m.high - m.low) / 2) + NEAR;
      if (far(p, m.pts[0]) <= r || far(p, m.pts[1]) <= r) return 'corner';
      const u = way(m.pts); const v = less(p, m.pts[0]); const s = dot(u, v);
      return s > 0 && s < far(m.pts[0], m.pts[1]) && Math.abs(cross(u, v)) <= r ? 'side' : null;
    }
    const alike = (/** @type {Wall} */ a, /** @type {Wall} */ b) => Math.abs(cross(way(a.pts), way(b.pts))) < PARALLEL;
    /** Where two lines cross. @param {number[][]} a @param {number[][]} b */
    function crossing(a, b) { const [u, v] = [way(a), way(b)]; const k = cross(less(b[0], a[0]), v) / cross(u, v); return [a[0][0] + u[0] * k, a[0][1] + u[1] * k]; }
    const find = (/** @type {Wall[]} */ walls, /** @type {any} */ id) => walls.find((w) => String(w.id) === String(id) || (w.guid && w.guid === String(id)));
    /** The step that gives a wall's changed ends, or null. @param {Wall} w @param {number[][]} was @param {number[][]} now */
    function edit(w, was, now) {
      const args = /** @type {any} */ ({ id: w.id });
      if (far(was[0], now[0]) > 1e-6) args.start = point(now[0]);
      if (far(was[1], now[1]) > 1e-6) args.end = point(now[1]);
      return args.start || args.end ? { tool: 'edit_element', args } : null;
    }
    /** Whether a wall's new line would turn it round or leave nothing of it. @param {number[][]} was @param {number[][]} now */
    const lost = (was, now) => dot(way(was), less(now[1], now[0])) < LEAST;

    /**
     * @param {Wall[]} walls @param {any[]} ids what is moved, walls and others @param {number[]} d
     * @returns {{steps: Array<{tool: string, args: any}>, error: string|null, followed: number, stuck: number}} `error`: 'along' (a wall
     *   held at both ends moved along itself) or 'short' (a wall would be gone); followed: how many other walls change; stuck: how
     *   many joined ones cannot
     */
    function follow(walls, ids, d) {
      const plain = (/** @type {number[]} */ by) => ({ tool: 'transform_elements', args: { ids: ids.slice(), dx: tidy(by[0]), dy: tidy(by[1]), dz: 0 } });
      const none = { steps: [plain(d)], error: null, followed: 0, stuck: 0 };
      const group = /** @type {Wall[]} */ (ids.map((id) => find(walls, id)).filter((w) => w && !w.gone && !w.odd)); const mine = new Set(group);
      if (!group.length || !(Math.hypot(d[0], d[1]) > 0)) return none;
      const rest = walls.filter((w) => !mine.has(w) && !w.gone);
      /** The walls that stay and hold an end of a moved one. */
      const holds = (/** @type {Wall} */ m, /** @type {number} */ e) => (m.arc || m.fixed ? [] : rest.filter((x) => !x.arc && !alike(m, x) && (meets(m, e, x) || [0, 1].some((k) => meets(x, k, m) === 'corner' && far(x.pts[k], m.pts[e]) < far(x.pts[k], m.pts[1 - e])))));
      const held = new Map(group.map((m) => [m, [holds(m, 0), holds(m, 1)]]));
      let by = d;
      if (group.length === 1 && ids.length === 1 && /** @type {any} */ (held.get(group[0])).every((/** @type {Wall[]} */ x) => x.length)) {
        const u = way(group[0].pts); const c = cross(u, d); by = [-u[1] * c, u[0] * c];
        if (Math.abs(c) < 1e-6) return Object.assign(none, { steps: [], error: 'along' });
      }
      const after = new Map(group.map((m) => [m, m.pts.map((p) => [p[0] + by[0], p[1] + by[1]])]));
      const changed = new Map(); let stuck = 0;
      for (const w of rest) {
        const now = w.pts.map((p) => p.slice());
        for (const e of [0, 1]) {
          const joined = group.map((m) => ({ m, how: m.arc || alike(w, m) ? null : meets(w, e, m) })).filter((x) => x.how);
          if (!joined.length) continue;
          // A corner another wall that stays ends in too keeps its place, and the moved one's own end goes to it.
          if (!joined.some((x) => x.how === 'side') && rest.some((x) => x !== w && meets(w, e, x) === 'corner')) continue;
          if (w.arc || w.fixed || w.odd) { stuck += 1; continue; }
          const at = joined.find((x) => x.how === 'side') || joined[0];
          now[e] = crossing(w.pts, /** @type {any} */ (after.get(at.m)));
        }
        const it = edit(w, w.pts, now);
        if (!it) continue;
        if (lost(w.pts, now)) return Object.assign(none, { steps: [], error: 'short' });
        changed.set(w, it);
      }
      const steps = [plain(by)];
      for (const m of group) {
        const base = /** @type {number[][]} */ (after.get(m)); const now = base.map((p) => p.slice());
        /** @type {any} */ (held.get(m)).forEach((/** @type {Wall[]} */ x, /** @type {number} */ e) => { if (x.length) now[e] = crossing(base, x[0].pts); });
        const it = edit(m, base, now);
        if (it && lost(m.pts, now)) return Object.assign(none, { steps: [], error: 'short' });
        if (it) steps.push(it);
      }
      return { steps: steps.concat([...changed.values()]), error: null, followed: changed.size, stuck };
    }

    /**
     * One end of a wall brought to q. Along the wall's own line the wall it meets in a corner moves with it, at the same angle; anywhere else the corner
     * itself goes to q with every wall that ends in it. A wall that ends against another's side goes alone.
     * @param {Wall[]} walls @param {any} id @param {string} end 'start' or 'end' @param {number[]} q
     * @returns {{steps: Array<{tool: string, args: any}>, error: string|null, followed: number, stuck: number}}
     */
    function dragEnd(walls, id, end, q) {
      const w = find(walls, id); const e = end === 'start' ? 0 : 1; const args = { id, [end === 'start' ? 'start' : 'end']: point(q) };
      const alone = { steps: [{ tool: 'edit_element', args }], error: null, followed: 0, stuck: 0 };
      if (!w || w.gone || w.odd || w.arc) return alone;
      const p = w.pts[e]; const rest = walls.filter((x) => x !== w && !x.gone && !x.arc);
      const corner = rest.filter((x) => meets(w, e, x) === 'corner'); const free = corner.filter((x) => !x.fixed && !x.odd); const stuck = corner.length - free.length;
      const d = less(q, p);
      if (corner.length === 1 && free.length === 1 && !alike(w, corner[0]) && Math.abs(cross(way(w.pts), d)) < 5e-4) return follow(walls, [corner[0].id], d);
      const now = new Map([w, ...free].map((x) => { const k = x === w ? e : far(x.pts[0], p) <= far(x.pts[1], p) ? 0 : 1; return [x, x.pts.map((r, i) => (i === k ? q : r))]; }));
      // What ends against the side of a wall that turned reaches its new line.
      const turnedOnes = [...now.entries()];
      for (const x of rest) {
        if (now.has(x) || x.fixed || x.odd) continue;
        const next = x.pts.map((r) => r.slice());
        for (const k of [0, 1]) { const on = turnedOnes.find(([m]) => !alike(x, m) && meets(x, k, m) === 'side'); if (on) next[k] = crossing(x.pts, on[1]); }
        if (edit(x, x.pts, next)) now.set(x, next);
      }
      const steps = [];
      for (const [x, next] of now) {
        if (x === w || turnedOnes.some(([m]) => m === x) ? far(next[0], next[1]) < LEAST : lost(x.pts, next)) return { steps: [], error: 'short', followed: 0, stuck };
        const it = edit(x, x.pts, next); if (it) steps.push(it);
      }
      return { steps, error: null, followed: Math.max(0, steps.length - 1), stuck };
    }

    /** Where a point of a wall of the file lies now: with the end it is nearest, so that a corner stays cut as it was. @param {any} w @param {number[]} p */
    function moved(w, p) {
      const [u, v] = [way(w.from), way(w.pts)]; const d = less(p, w.from[0]); const l = far(w.from[0], w.from[1]); const s = w.over ? l - dot(u, d) : dot(u, d); const c = cross(u, d) * w.set;
      const [o, k] = s <= l / 2 ? [w.pts[0], s] : [w.pts[1], s - l];
      return point([o[0] + v[0] * k - v[1] * c, o[1] + v[1] * k + v[0] * c]);
    }
    /**
     * @param {any} plan @param {Wall[]} walls as wallsOf gives them @param {any[]} [ops] the steps, for what they mirror (P-1250), what else they
     *   move, turn or give another outline, and the rooms along the walls
     * @returns {{axes: any[], outlines: any[], voids: any[], fills: any[], devices: any[], grids?: any[]}} the changed ones alone, new objects; `grids` every axis, when the steps change one
     */
    function shaped(plan, walls, ops = []) {
      const list = ops.some((op) => op && op.tool === 'flip_fill') ? D.require('ai/many-steps').each(ops) : []; const { plan: now, turned: doors } = turnedFills(plan, list); const out = placedParts(now, walls, list.length ? ops.filter((op) => op && op.tool !== 'flip_fill') : ops);
      const over = (/** @type {any} */ next) => { for (const key of Object.keys(next)) { const ids = new Set(next[key].map((/** @type {any} */ x) => x.id)); /** @type {any} */ (out)[key] = /** @type {any} */ (out)[key].filter((/** @type {any} */ x) => !ids.has(x.id)).concat(next[key]); } };
      // A door only flipped, which nothing else takes anywhere.
      if (doors.size) over({ fills: now.fills.filter((/** @type {any} */ x) => doors.has(x.id) && !out.fills.some((y) => y.id === x.id)), outlines: now.outlines.filter((/** @type {any} */ x) => doors.has(x.id) && !out.outlines.some((y) => y.id === x.id)) });
      if (plan) over(arcs.placed(now, walls));
      for (const w of plan ? walls : []) if ((w.redraw || w.ref) && !w.gone) {
        if (w.redraw) over(redrawnWall(now, w, walls));
        // The corner is cut anew in the other wall too.
        for (const { w: x, k, cut } of cornersOf(w, walls).beside) {
          const o = out.outlines.find((y) => y.id === x.id) || now.outlines.find((/** @type {any} */ y) => y.id === x.id); const ends = o && endsIn(x.pts, x.bow, x.low, x.high, o.rings); if (!ends) continue;
          ends[k] = cut; over({ outlines: [Object.assign({}, o, { rings: [between(x, ends)] })] });
        }
      }
      return out;
    }
    /** As `shaped`, without the walls drawn anew and the doors only flipped. @param {any} plan @param {Wall[]} walls @param {any[]} ops @returns {{axes: any[], outlines: any[], voids: any[], fills: any[], devices: any[], grids?: any[]}} */
    function placedParts(plan, walls, ops) {
      const out = straight(plan, walls); if (!plan || !ops.some((op) => op && /^((transform|rotate|mirror|delete)_elements|edit_element|edit_grid|create_elements)$/.test(op.tool))) return moves.openings(plan, walls, out);
      // One mirrored and moved after is given whole by its mirror image.
      const over = /** @type {any} */ (carried(plan, ops, new Set(/** @type {any[]} */ ([]).concat(out.axes, out.outlines, out.fills, out.devices).map((x) => x.id)))); const both = /** @type {any} */ ({});
      for (const key of ['axes', 'outlines', 'voids', 'fills', 'devices']) { const ids = new Set(over[key].map((/** @type {any} */ x) => x.id)); both[key] = /** @type {any} */ (out)[key].filter((/** @type {any} */ x) => !ids.has(x.id)).concat(over[key]); }
      const grids = moves.grids(plan, D.require('ai/many-steps').each(ops)); if (grids) both.grids = grids;
      return moves.openings(plan, walls, both);
    }
    /** A rectangle's corners with other sides about the same middle; null for another form, and where the step does not say which side it means. @param {number[][]} ring @param {{x?: number|null, y?: number|null}} shape */
    function resized(ring, shape) {
      const r = ring.length === 5 && far(ring[0], ring[4]) < 1e-6 ? ring.slice(0, 4) : ring; const to = [shape.x, shape.y].map(num); if (r.length !== 4 || !to.some((v) => v > 0)) return null;
      const [u, v] = [way([r[0], r[1]]), way([r[1], r[2]])]; const size = [far(r[0], r[1]), far(r[1], r[2])]; if (Math.abs(dot(u, v)) > 1e-4 || Math.abs(size[0] - far(r[2], r[3])) > 1e-4 || !(size[0] > 0 && size[1] > 0)) return null;
      // How many times longer or shorter the sides become, each way round: only one that is clearly the likelier is drawn.
      const cost = (/** @type {number} */ k) => to.reduce((n, w, i) => n + (w > 0 ? Math.abs(Math.log(w / size[i === 0 ? k : 1 - k])) : 0), 0); const [a, b] = [cost(0), cost(1)]; if (Math.abs(a - b) < 1) return null;
      const k = a < b ? 0 : 1; const now = [to[k] > 0 ? to[k] : size[0], to[1 - k] > 0 ? to[1 - k] : size[1]]; const c = [(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2];
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, w]) => [0, 1].map((i) => c[i] + u[i] * s * now[0] / 2 + v[i] * w * now[1] / 2));
    }
    /** A slab or another element a step has given its corners, with the last ones, and the steps after that one. @param {any} plan @param {any[]} ops */
    function redrawn(plan, ops) {
      const out = new Map(); const steps = D.require('ai/many-steps').each(ops);
      steps.forEach((/** @type {any} */ op, /** @type {number} */ i) => {
        const sized = !!op && op.tool === 'edit_element' && !Array.isArray(op.outline) && !!op.shape && Object.keys(op.shape).every((k) => k === 'x' || k === 'y' || op.shape[k] === null);
        if (!op || op.tool !== 'edit_element' || (!sized && (!Array.isArray(op.outline) || op.outline.length < 3))) return;
        // A roof's outline is not its slabs': they have a face each of the new form.
        const x = (plan.outlines || []).find((/** @type {any} */ y) => y.rings && y.rings.length && y.whole === undefined && !/^Ifc(Wall|Roof)/i.test(String(y.type || '')) && (String(y.id) === String(op.id) || (y.guid && y.guid === op.id)));
        if (x && sized) {
          // From where the steps before have put it, about its middle: a step that moves it comes after (G473).
          const last = out.get(x.id); const then_ = movers(plan, last ? last.after.slice(0, last.after.indexOf(op)) : steps.slice(0, i)).get(x.id); const ring = (last ? last.rings : x.rings)[0];
          const next = x.rings.length === 1 ? resized(then_ ? ring.map((/** @type {number[]} */ p) => then_.at([p[0], p[1], 0])) : ring, op.shape) : null; if (next) out.set(x.id, { rings: [next.map(point)], after: steps.slice(i + 1) });
        } else if (x) out.set(x.id, { rings: [D.require('data/arc-outline').chords(op.outline).map(point)].concat(x.rings.slice(1)), after: steps.slice(i + 1) });
      });
      for (const [id, x] of moves.roofs(plan, steps, (/** @type {any} */ id, /** @type {any[]} */ before) => { const to = before.length ? movers(plan, before).get(id) : null; return to ? (/** @type {number[]} */ p) => point(to.at([p[0], p[1], 0])) : null; })) out.set(id, x);
      return out;
    }
    /** What the steps mirror and the core gives its mirror image's shape: walls with what stands in them, slabs and rooms; and what else goes to
     * another place, that `done` does not have. @param {any} plan @param {any[]} ops @param {Set<any>} done */
    function carried(plan, ops, done) {
      const to = movers(plan, ops); const drawn = redrawn(plan, ops); const walls = new Set((plan.axes || []).filter((/** @type {any} */ x) => /^IfcWall/i.test(String(x.type || ''))).map((/** @type {any} */ x) => x.id)); const hosts = new Map((plan.fills || []).map((/** @type {any} */ x) => [x.id, x.wall]));
      // A door or a window goes with its wall alone: one moved by itself goes with its opening (data/plan-moves).
      const over = (/** @type {any} */ id) => { const x = to.get(id); return x && (x.over || (!done.has(id) && !(hosts.has(id) && !to.has(hosts.get(id))))) ? (/** @type {number[]} */ p) => point(x.at([p[0], p[1], 0])) : null; };
      const spun = (/** @type {any} */ x) => { const m = to.get(x.id); return m && !m.over ? Math.atan2(m.turn[1], m.turn[0]) : null; };
      const reshaped = [...drawn].map(([id, x]) => { const then_ = x.after.length ? movers(plan, x.after).get(id) : null; return Object.assign({}, plan.outlines.find((/** @type {any} */ y) => y.id === id), { rings: then_ ? x.rings.map((/** @type {number[][]} */ r) => r.map((p) => point(then_.at([p[0], p[1], 0])))) : x.rings }); });
      const pick = (/** @type {any[]} */ list, /** @type {(x: any) => any} */ of, /** @type {(x: any, at: (p: number[]) => number[]) => any} */ make) => (list || []).flatMap((x) => { const at = over(of(x)); return at ? [Object.assign({}, x, make(x, at))] : []; });
      return {
        axes: pick(plan.axes, (x) => x.id, (x, at) => Object.assign({ pts: x.pts.map(at) }, x.arc && x.arc.center ? { arc: Object.assign({}, x.arc, { center: at(x.arc.center) }) } : {})), outlines: pick((plan.outlines || []).filter((/** @type {any} */ x) => !drawn.has(x.id)), (x) => x.id, (x, at) => ({ rings: x.rings.map((/** @type {number[][]} */ r) => r.map(at)) })).concat(reshaped),
        voids: pick(plan.voids, (x) => (walls.has(x.wall) && !done.has(x.wall) ? x.wall : null), (x, at) => ({ ring: x.ring.map(at) })), devices: pick(plan.devices, (x) => x.id, (x, at) => ({ origin: at(x.origin) })),
        // Turned over, a door opens to the other side of its own x (data/plan-moves imaged).
        fills: pick(plan.fills, (x) => x.id, (x, at) => { const spin = spun(x); return spin === null ? moves.imaged(x, at) : Object.assign({ origin: at(x.origin), angle: x.angle + spin }, x.symbol ? { symbol: x.symbol.map((/** @type {number[][]} */ l) => l.map(at)) } : {}); }),
      };
    }
    /** As `shaped`, for walls moved and shaped. @param {any} plan @param {Wall[]} walls */
    function straight(plan, walls) {
      const by = new Map(walls.filter((w) => w.from && !w.arc && !w.gone && !w.redraw && (w.set !== 1 || w.over || w.pts.some((p, i) => far(p, /** @type {any} */ (w.from)[i]) > 1e-6))).map((w) => [w.id, w]));
      const out = { axes: [], outlines: [], voids: [], fills: [], devices: [] };
      if (!by.size || !plan) return out;
      const pick = (/** @type {any[]} */ list, /** @type {(x: any) => any} */ of, /** @type {(x: any, w: any) => any} */ make) => (list || []).flatMap((x) => { const w = by.get(of(x)); return w ? [Object.assign({}, x, make(x, w))] : []; });
      // A door's or a window's own outline goes with its opening, an outlet's or a switch's with the wall it is nested in (P-1157).
      const stands = new Map((plan.fills || []).filter((/** @type {any} */ x) => by.has(x.wall)).map((/** @type {any} */ x) => [x.id, x.wall]).concat((plan.devices || []).filter((/** @type {any} */ x) => by.has(x.whole)).map((/** @type {any} */ x) => [x.id, x.whole])));
      const own = (/** @type {any} */ x) => x.id; const host = (/** @type {any} */ x) => x.wall;
      return {
        axes: pick(plan.axes, own, (_x, w) => ({ pts: w.pts.map(point) })),
        outlines: pick(plan.outlines, (x) => (stands.has(x.id) ? stands.get(x.id) : x.id), (x, w) => ({ rings: x.rings.map((/** @type {number[][]} */ r) => r.map((p) => (stands.has(x.id) ? point(w.now(p)) : moved(w, p)))) })),
        voids: pick(plan.voids, host, (x, w) => ({ ring: x.ring.map((/** @type {number[]} */ p) => { const q = w.now(p); if (w.set === 1) return point(q); const d = deeper(w, cross(way(w.from), less(p, w.from[0]))); const v = way(w.pts); return point([q[0] - v[1] * d, q[1] + v[0] * d]); }) })),
        devices: pick(plan.devices, (x) => x.whole, (x, w) => ({ origin: point(w.now(x.origin)) })),
        fills: pick(plan.fills, host, (x, w) => (w.over ? moves.imaged(x, (/** @type {number[]} */ p) => point(w.now(p))) : Object.assign({ origin: point(run(w.carry, x.origin)), angle: x.angle + Math.atan2(w.carry[1], w.carry[0]) }, x.symbol ? { symbol: x.symbol.map((/** @type {number[][]} */ l) => l.map((p) => point(run(w.carry, p)))) } : {}))),
      };
    }
    /**
     * How the elements of the file go to where the steps leave them, for the 3D view before the core has made them (P-1021): the walls as in
     * plan, with their doors, windows and what is nested in them, and what else is moved or turned, also as a part of a whole. An end of a
     * wall goes with its corner, what lies between, as the sides of an opening, with the wall. A mirrored one is turned over about its line,
     * a roof with all its parts, and what the core only turns, as a stair, is turned about its own placement (the plan's `placed`); a curved wall with a new form goes round with it, and a straight one that is bent is put away for a body of its own (`bentBody`). A room follows the walls round it; a
     * covering does not, as the core lets it lie (P-1236).
     * @param {any} plan a storey's as data/ifc-step reads it @param {any[]} ops @param {(op: any) => boolean} [on] whether a step that draws a wall draws it on this storey: it cuts the walls of the file that it meets at a sharp corner; none by default
     * @returns {Map<any, {at: (p: number[]) => number[], turn: number[], turnAt?: (p: number[]) => number[], over?: boolean}>} by id: a point [x, y, z] of the storey's plane to
     *   its new place, and the turn as [cos, sin], after y has changed its sign where `over` says that it is mirrored; `turnAt` the turn at a point of what bends
     */
    function movers(plan, ops, on = () => false) {
      const out = new Map(); if (!plan || !ops.length) return out;
      const names = new Map(); const add = (/** @type {any} */ k, /** @type {any} */ id) => { if (k === undefined || k === null || k === '') return; if (!names.has(String(k))) names.set(String(k), new Set()); names.get(String(k)).add(id); };
      const types = new Map();
      for (const x of (plan.axes || []).concat(plan.outlines || [], plan.devices || [])) { if (x.type) types.set(x.id, String(x.type)); for (const k of [x.id, x.guid, x.whole]) add(k, x.id); }
      for (const x of plan.roofs || []) for (const id of names.get(String(x.id)) || []) add(x.guid, id);
      // A dormer goes with the roof it stands on.
      for (const x of plan.roofs || []) if (x.on) for (const id of names.get(String(x.id)) || []) { add(x.on, id); add((plan.roofs.find((/** @type {any} */ y) => y.id === x.on) || {}).guid, id); }
      /** What the core mirrors whole, with its parts (1.90.0). */ const roofs = new Set((plan.roofs || []).map((/** @type {any} */ x) => x.id));
      /** The whole of a part and whether its line has bends, for a mirror image. */ const wholes = new Map(); const bent = new Set();
      for (const x of (plan.axes || []).concat(plan.outlines || [], plan.devices || [])) { if (x.whole !== undefined && x.whole !== null) wholes.set(x.id, x.whole); if (x.pts && x.pts.length > 2) bent.add(x.id); }
      /** Moved as they are. */
      const stiff = new Map();
      for (const op of D.require('ai/many-steps').each(ops)) {
        if (!op || !/^(transform|rotate|mirror)_elements$/.test(op.tool)) continue;
        const a = num(op.angle) * Math.PI / 180; const over = op.tool === 'mirror_elements' && Array.isArray(op.start) && Array.isArray(op.end) && far(op.start, op.end) > 1e-6;
        const known = op.tool === 'transform_elements' ? !op.angle : over || (op.tool === 'rotate_elements' && Array.isArray(op.about));
        const named = new Set((op.ids || []).map(String));
        for (const id of new Set((op.ids || []).flatMap((/** @type {any} */ k) => [...(names.get(String(k)) || [])]))) {
          const e = stiff.get(id) || { m: SAME, z: 0, odd: false, over: false }; stiff.set(id, e);
          // A part goes with its whole when that is mirrored, whatever it is itself; the core turns the whole about its own placement.
          const with_ = wholes.has(id) && (!named.has(String(id)) || named.has(String(wholes.get(id)))); const by = !over ? null : with_ ? (roofs.has(wholes.get(id)) ? null : wholes.get(id)) : MIRRORED.test(types.get(id) || '') || bent.has(id) ? null : id;
          const seat = by === null ? null : (plan.placed || {})[by];
          if (!known || (by !== null && !seat)) e.odd = true;
          else if (seat) {
            const at_ = run(e.m, seat); const x = [e.m[0] * Math.cos(seat[2]) - e.m[1] * Math.sin(seat[2]), e.m[1] * Math.cos(seat[2]) + e.m[0] * Math.sin(seat[2])];
            const u = way([op.start, op.end]); const over_ = (/** @type {number[]} */ v) => { const k = 2 * dot(u, v); return [k * u[0] - v[0], k * u[1] - v[1]]; };
            const x2 = over_(x); const d = over_(less(at_, op.start)); e.m = then(e.m, turned(dot(x, x2), cross(x, x2), at_, [op.start[0] + d[0], op.start[1] + d[1]]));
          }
          // Mirrored: the sign of y first, then what turns and moves; so a turn already made goes the other way.
          else if (over) { const u = way([op.start, op.end]); const twice = [dot(u, [u[0], -u[1]]), 2 * u[0] * u[1]]; e.m = then([e.m[0], -e.m[1], e.m[2], -e.m[3]], turned(twice[0], twice[1], [op.start[0], -op.start[1]], op.start)); e.over = !e.over; }
          else if (op.tool === 'transform_elements') { e.m = then(e.m, [1, 0, num(op.dx), num(op.dy)]); e.z += num(op.dz); } else e.m = then(e.m, turned(Math.cos(a), Math.sin(a), op.about, op.about));
        }
      }
      const rigid = (/** @type {number[]} */ m, /** @type {number} */ z, over = false) => Object.assign({ at: (/** @type {number[]} */ p) => [...run(m, over ? [p[0], -p[1]] : p), p[2] + z], turn: [m[0], m[1]] }, over ? { over } : {});
      const lies = (/** @type {number[]} */ m, /** @type {number} */ z) => m.some((v, i) => Math.abs(v - SAME[i]) > 1e-9) || Math.abs(z) > 1e-9;
      for (const [id, e] of stiff) if (!e.odd && (e.over || lies(e.m, e.z))) out.set(id, rigid(e.m, e.z, e.over));
      const inWalls = new Map(); for (const [list, key] of /** @type {Array<[any[], string]>} */ ([[plan.fills || [], 'wall'], [plan.devices || [], 'whole']])) for (const x of list) if (x[key] !== undefined && x[key] !== null) { if (!inWalls.has(x[key])) inWalls.set(x[key], []); inWalls.get(x[key]).push(x.id); }
      const edited = new Set(ops.filter((op) => op && op.tool === 'edit_element').map((op) => String(op.id)));
      const walls = wallsOf(plan, ops, on);
      for (const w of walls) {
        const e = stiff.get(w.id); const from = w.from; if (!from || w.gone || (e && e.odd)) continue; const body = bentBody(plan, w, walls);
        if (w.redraw && (w.first || body)) {
          // One that is bent is drawn as a body of its own (`bentBody`); the drawing's own is put away in a line inside it.
          const z = e ? e.z : 0; const mid = body ? point([w.bow.center[0] + w.bow.radius * Math.cos(w.bow.from + w.bow.turn / 2), w.bow.center[1] + w.bow.radius * Math.sin(w.bow.from + w.bow.turn / 2)]) : [0, 0];
          out.set(w.id, body ? { turn: [1, 0], at: (/** @type {number[]} */ p) => [mid[0], mid[1], p[2] + z] } : reformed(plan, w, z, walls));
          for (const id of inWalls.get(w.id) || []) {
            const x = (plan.devices || []).find((/** @type {any} */ y) => y.id === id); const hole = x && Array.isArray(x.origin) ? { id: null, cut: null, pts: [x.origin] } : moves.holeOf(plan, id); if (!hole) { out.delete(id); continue; }
            const to = placerOf(w, hole); out.set(id, Object.assign(w.over ? { over: true } : {}, { turn: turnOf(to.v, to.u, w.over), at: (/** @type {number[]} */ p) => [...to.at(p), p[2] + z] }));
          }
          continue;
        }
        if (w.odd && e) {
          // Mirrored alone it is known; mirrored and shaped too it waits for the core.
          if (w.redraw || edited.has(String(w.id)) || (w.guid && edited.has(w.guid)) || !out.has(w.id)) out.delete(w.id); else for (const id of inWalls.get(w.id) || []) out.set(id, out.get(w.id));
          continue;
        }
        if (w.redraw && w.over) { out.delete(w.id); continue; }
        if (!w.arc && !w.odd && (w.set !== 1 || w.over || w.pts.some((p, i) => far(p, from[i]) > 1e-6))) {
          const z = e ? e.z : 0; const u = way(from); const v = way(w.pts); const l = far(from[0], from[1]); const end = Math.min(l / 2, (w.high - w.low) / (w.set || 1) + LEAST);
          // Turned over, a point is first given y's other sign, then the wall's other end for its own, and then the wall's move.
          const m = w.over ? then(turned(u[1] * u[1] - u[0] * u[0], -2 * u[0] * u[1], [from[0][0], -from[0][1]], from[1]), w.carry) : w.carry;
          out.set(w.id, Object.assign(w.over ? { over: true } : {}, { turn: w.over ? [m[0], m[1]] : [dot(u, v), cross(u, v)], at: (/** @type {number[]} */ p) => {
            const d = less(p, from[0]); const s = dot(u, d); if (s <= end || s >= l - end) return [...moved(w, p), p[2] + z];
            const c = cross(u, d) * w.set; const k = w.over ? l - s : s; return [...run(w.carry, [from[0][0] + u[0] * k - u[1] * c, from[0][1] + u[1] * k + u[0] * c]), p[2] + z];
          } }));
          for (const id of inWalls.get(w.id) || []) out.set(id, rigid(m, z, w.over));
        } else if (e && !w.odd && out.has(w.id)) for (const id of inWalls.get(w.id) || []) out.set(id, out.get(w.id));
      }
      for (const { x, m, up } of arcs.turns(walls)) for (const f of x.hole.fills) out.set(f.id, rigid(m, up));
      // The corners cut anew in the walls beside those drawn anew (P-2235).
      for (const w of walls) if (!w.gone && (w.ref || (w.redraw && out.has(w.id)))) for (const { w: x, k, cut: whole } of cornersOf(w, walls).beside) {
        const cut = /** @type {any} */ (whole).short || whole;
        const was = x.over ? null : endsIn(x.from, x.first, x.low / x.set, x.high / x.set, (plan.outlines || []).filter((/** @type {any} */ o) => o.id === x.id).flatMap((/** @type {any} */ o) => o.rings || [])); if (!was) continue;
        const base = out.get(x.id) || { at: (/** @type {number[]} */ p) => p, turn: [1, 0] };
        out.set(x.id, Object.assign({}, base, { at: (/** @type {number[]} */ p) => {
          const [s, c0] = placeIn(x.from, x.first, p); const c = c0 * x.set; if (Math.abs(s - across(was[k], c, x)) * (x.first ? x.first.radius : 1) > 3e-3) return base.at(p); const to = across(cut, c, x); const z = base.at(p)[2];
          if (!x.bow) { const u = way(x.pts); return [x.pts[0][0] + u[0] * to - u[1] * c, x.pts[0][1] + u[1] * to + u[0] * c, z]; }
          const sign = x.bow.turn < 0 ? -1 : 1; const v = x.bow.from + sign * to; const r = x.bow.radius - sign * c; return [x.bow.center[0] + r * Math.cos(v), x.bow.center[1] + r * Math.sin(v), z];
        } }));
      }
      const doors = ops.some((op) => op && op.tool === 'flip_fill') ? turnedFills(plan, D.require('ai/many-steps').each(ops)) : { plan, turned: new Map() };
      // One whose type states no hand keeps its form in its wall's mirror image, turned to the wall's other end, as the core has it (P-2194).
      for (const f of doors.plan.fills || []) {
        const e = out.get(f.id); if (!e || !e.over || f.hand || !(num(f.width) > 0) || !Array.isArray(f.origin)) continue;
        const to = moves.imaged(f, (/** @type {number[]} */ p) => e.at([p[0], p[1], 0]).slice(0, 2)); const a = to.angle - num(f.angle); out.set(f.id, rigid(turned(Math.cos(a), Math.sin(a), f.origin, to.origin), e.at([...f.origin, 0])[2]));
      }
      // A door flipped where it stands, before its wall takes it along (P-2079).
      for (const [id, x] of doors.turned) {
        const e = out.get(id) || { at: (/** @type {number[]} */ p) => p, turn: [1, 0], over: false }; const mirror = x.sx * x.sy < 0; const d = x.sx > 0 ? x.u : [-x.u[1], x.u[0]]; const [c, s] = mirror ? [d[0] * d[0] - d[1] * d[1], 2 * d[0] * d[1]] : [-1, 0]; const k = e.over ? -1 : 1;
        out.set(id, Object.assign({ at: (/** @type {number[]} */ p) => e.at([...x.at(p), p[2]]), turn: [e.turn[0] * c - e.turn[1] * s * k, e.turn[1] * c + e.turn[0] * s * k] }, !!e.over !== mirror ? { over: true } : {}));
      }
      for (const room of plan.outlines || []) { if (!/^IfcSpace$/i.test(String(room.type || '')) || out.has(room.id)) continue; const at = roomAt(room, walls.filter((w) => w.from)); if (at) out.set(room.id, { at, turn: [1, 0] }); }
      return out;
    }
    /**
     * How a room goes with the walls round it: every side that lies along a wall's face follows that face, and its corners lie where the
     * sides then meet. Null when no wall round it is changed, or when the room would be another than the sides say.
     * @param {any} room an outline of the plan @param {Wall[]} walls @returns {((p: number[]) => number[])|null}
     */
    function roomAt(room, walls) {
      const TOUCH = 0.05; let any = false; const pairs = /** @type {Array<[number[], number[]]>} */ ([]);
      const area = (/** @type {number[][]} */ r) => r.reduce((n, p, i) => n + cross(p, r[(i + 1) % r.length]), 0) / 2;
      for (const ring of room.rings || []) {
        const pts = ring.filter((/** @type {number[]} */ p, /** @type {number} */ i) => far(p, ring[(i + 1) % ring.length]) > 1e-4); if (pts.length < 3) return null;
        /** The line each side lies on after the steps. */ const lines = [];
        for (let i = 0; i < pts.length; i++) {
          const [a, b] = [pts[i], pts[(i + 1) % pts.length]]; let line = [a, b];
          for (const w of walls) {
            if (!w.from || w.arc) continue;
            const u = way(w.from); if (Math.abs(cross(u, way([a, b]))) > PARALLEL) continue;
            const c = cross(u, less(a, w.from[0])); if (Math.min(Math.abs(c - w.low / w.set), Math.abs(c - w.high / w.set)) > TOUCH) continue;
            const s = [dot(u, less(a, w.from[0])), dot(u, less(b, w.from[0]))]; if (Math.min(Math.max(...s), far(w.from[0], w.from[1])) - Math.max(Math.min(...s), 0) < TOUCH) continue;
            if (w.gone || w.odd || w.over) return null;
            if (w.set === 1 && w.pts.every((p, k) => far(p, /** @type {number[][]} */ (w.from)[k]) < 1e-6)) break;
            const v = way(w.pts); const off = c * w.set; const o = [w.pts[0][0] - v[1] * off, w.pts[0][1] + v[0] * off]; const back = dot(u, way([a, b])) < 0 ? -1 : 1;
            line = [o, [o[0] + v[0] * back, o[1] + v[1] * back]]; any = true; break;
          }
          lines.push(line);
        }
        const next = pts.map((/** @type {number[]} */ p, /** @type {number} */ i) => {
          const [m, n] = [lines[(i + pts.length - 1) % pts.length], lines[i]];
          if (Math.abs(cross(way(m), way(n))) > PARALLEL) return crossing(m, n);
          const u = way(n); const s = dot(u, less(p, n[0])); const q = [n[0][0] + u[0] * s, n[0][1] + u[1] * s]; return Math.abs(cross(way(m), less(q, m[0]))) < 1e-3 ? q : null;
        });
        if (next.some((/** @type {any} */ q) => !q) || area(pts) * area(next) <= 0) return null;
        pts.forEach((/** @type {number[]} */ p, /** @type {number} */ i) => pairs.push([p, next[i]]));
      }
      if (!any) return null;
      return (p) => { let best = null; let least = 0.01; for (const [from, to] of pairs) { const d = far(from, p); if (d < least) { least = d; best = to; } } return best ? [best[0], best[1], p[2]] : p; };
    }
    /** The plan with what `shaped` says in the place of what the file has. @param {any} plan @param {Wall[]} walls */
    function applied(plan, walls) {
      const now = /** @type {any} */ (shaped(plan, walls)); if (!now.axes.length && !now.voids.length && !now.fills.length) return plan;
      const out = Object.assign({}, plan);
      for (const key of ['axes', 'outlines', 'voids', 'fills', 'devices']) { const list = plan[key] || []; const ids = new Map(); for (const x of now[key]) ids.set(x.id, (ids.get(x.id) || []).concat([x])); out[key] = list.map((/** @type {any} */ x) => (ids.has(x.id) ? ids.get(x.id).shift() || x : x)); }
      return out;
    }
    return { wallsOf, grounded, follow, dragEnd, shaped, movers, applied, bentBody, railOf, runOf, railed };
  });
})();
