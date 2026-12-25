// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an outlet or a luminaire can be put on, with the steps that wait in the change set counted in (P-1071): the walls of the storey
 * where the steps leave them, the openings in them, those of the file moved, changed or taken away and those the steps cut, and
 * what is over a place in the plan, a ceiling (IfcCovering CEILING), a slab or a roof (P-1455), with the height of its underside there. The core has the last word when it makes
 * the steps. Pure; metres in the storey's plane.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/device-hosts', ['data/devices', 'data/draft-moves', 'data/arc-outline'], (devices, moves, arcs) => {
    const given = (/** @type {any} */ v) => v !== undefined && v !== null && v !== '';
    /** What steps name in `ids`. @param {any[]} ops */
    const saidBy = (ops) => new Set(ops.flatMap((op) => op.ids || []).map(String));
    /** A type by its ref: the step that defines it, else as the model has it. @param {any} ref @param {any[]} ops @param {any[]} types */
    const typeOf = (ref, ops, types) => (given(ref) ? ops.find((op) => op.tool === 'define_type' && String(op.ref) === String(ref)) || types.find((x) => String(x.ref) === String(ref)) || null : null);
    /** An opening's size: its own, its type's, or what the core gives one without. @param {any} op @param {any[]} ops @param {any[]} types */
    function sizeOf(op, ops, types) { const type = typeOf(op.type, ops, types) || {}; return { width: num(op.width) || num(type.width) || num((type.drawn || {}).width) || 0.9, height: num(op.height) || num(type.height) || num((type.drawn || {}).height) || 2.1 }; }
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    /** How far to the sides of a wall's line an opening of a step is taken to reach: through any wall. */
    const THROUGH = 1;
    const follow = () => D.require('data/wall-follow');

    /** The plan's outlines and openings as the steps leave them, less what they delete. @param {any} plan @param {any[]} ops @param {any[]} walls data/wall-follow wallsOf */
    function standing(plan, ops, walls) {
      const now = ops.length ? follow().shaped(plan, walls, ops) : { outlines: [], voids: [] }; const gone = saidBy(ops.filter((op) => op.tool === 'delete_elements'));
      const stays = (/** @type {any} */ x) => !gone.has(String(x.id)) && !(x.guid && gone.has(String(x.guid)));
      const put = (/** @type {any[]} */ list, /** @type {any[]} */ changed) => { const by = new Map(); for (const x of changed) by.set(x.id, (by.get(x.id) || []).concat([x])); return (list || []).filter(stays).flatMap((x) => { const got = by.get(x.id); if (!got) return [x]; by.set(x.id, []); return got; }); };
      return { outlines: put(plan.outlines, now.outlines), voids: put(plan.voids, now.voids) };
    }

    /** An opening's ring from its place along a wall's line. @param {any} w @param {number} offset @param {number} width */
    function ringOf(w, offset, width) {
      const [a, b] = w.pts; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const at = (/** @type {number} */ k, /** @type {number} */ d) => [a[0] + u[0] * k - u[1] * d, a[1] + u[1] * k + u[0] * d];
      return [at(offset, -THROUGH), at(offset + width, -THROUGH), at(offset + width, THROUGH), at(offset, THROUGH)];
    }

    /**
     * The openings in the walls now: those of the file as data/wall-follow leaves them, and those the steps cut. A recess is none, as in
     * the file: what is behind it is still wall.
     * @param {any[]} voids standing's @param {any[]} walls @param {any[]} ops @param {any[]} types
     * @returns {Array<{wall: any, low: number, high: number, ring: number[][]}>}
     */
    const openings = (voids, walls, ops, types) => voids.filter((v) => v.high > v.low).concat(walls.flatMap((w) => (w.gone || w.arc ? [] : w.opens || []).filter((/** @type {any} */ o) => !given(o.depth)).map((/** @type {any} */ o) => {
      // One of the steps' own that a later one moves.
      const { width, height } = sizeOf(o, ops, types); let [host, offset, low] = [w, num(o.offset), num(o.sill)];
      for (const op of ops) if (op.tool === 'move_opening' && given(o.ref) && String(op.id) === String(o.ref)) { host = walls.find((x) => [x.id, x.guid].some((k) => given(k) && String(k) === String(op.wall_id))) || host; if (given(op.offset)) offset = num(op.offset); if (given(op.sill)) low = num(op.sill); }
      return { wall: host.id, low, high: low + height, ring: ringOf(host, offset, width) };
    })));

    /** A plane [a, b, c], z = ax + by + c, that a mover (data/wall-follow movers) has taken along. @param {number[]} p @param {any} m */
    function carried(p, m) {
      const at = m.at([0, 0, 0]); const [c, s] = m.turn; const k = m.over ? -1 : 1; const a = c * p[0] - s * k * p[1]; const b = s * p[0] + c * k * p[1];
      return [a, b, p[2] + at[2] - a * at[0] - b * at[1]];
    }
    /** What a roof's or a slab's edit changes of its underside; a new name does not. */
    const FORM = ['outline', 'thickness', 'type', 'pitch', 'pitches', 'overhang', 'base', 'slope', 'top', 'falls'];

    /**
     * What something can hang under on the storey now, of the file and of the steps: ceilings, and slabs and roofs over a person's head. `under`
     * the plane of the underside over the storey, z = ax + by + c, null where only the core knows it (of several planes, hung under the slab
     * above, or given a new form by a step).
     * @param {any} plan @param {any[]} outlines standing's @param {any[]} ops @param {(op: any) => boolean} on whether a step makes something on this storey @param {any[]} types @param {any[]} walls
     * @returns {Array<{id: any, under: number[]|null, ceiling: boolean, rings: number[][][]}>}
     */
    function ceilings(plan, outlines, ops, on, types, walls) {
      const movers = ops.length ? follow().movers(plan, ops) : new Map(); const rooms = outlines.filter((x) => /^IfcSpace$/i.test(String(x.type || ''))); const roofs = new Map((plan.roofs || []).map((/** @type {any} */ x) => [x.id, x.guid]));
      const formed = new Set(ops.filter((op) => op.tool === 'edit_element' && FORM.some((k) => given(op[k]))).map((op) => String(op.id)));
      const list = /** @type {any[]} */ (outlines.filter((x) => x.under !== undefined).map((x) => {
        const m = movers.get(x.id); const names = [x.id, x.guid, x.whole, roofs.get(x.whole)].filter(given);
        return { id: x.id, guid: x.guid, ceiling: /^IfcCovering/i.test(String(x.type)), under: x.under === null || names.some((k) => formed.has(String(k))) ? null : m ? carried(x.under, m) : x.under, rings: x.rings };
      }));
      const gone = saidBy(ops.filter((op) => op.tool === 'delete_elements')); const kindOf = (/** @type {any} */ op) => { if (op.predefined_type) return op.predefined_type; const type = typeOf(op.type, ops, types); return type ? type.predefined_type || type.predefined || '' : ''; };
      const thick = (/** @type {any} */ op) => { const type = typeOf(op.type, ops, types); return num(op.thickness) || (type && (num(type.width) || (type.layers || []).reduce((/** @type {number} */ n, /** @type {any} */ l) => n + num(l.thickness), 0))) || 0.25; };
      const level = (/** @type {any} */ z) => [0, 0, num(z)]; const add = (/** @type {any} */ id, /** @type {number[]|null} */ under, /** @type {number[][][]} */ rings, ceiling = true) => list.push({ id, guid: '', under, ceiling, rings });
      for (const op of ops.length ? moves.settled(follow().grounded(ops, [{ plan, on }])) : []) {
        if (op.tool === 'create_element' && /^IfcCovering$/i.test(op.ifc_class) && op.ref && on(op) && kindOf(op) === 'CEILING' && op.shape && op.shape.along !== 'x' && op.shape.along !== 'y') {
          const s = op.shape; let ring = s.profile === 'polygon' && s.outline ? arcs.chords(s.outline) : null;
          if (s.profile === 'rectangle' && Array.isArray(op.at)) { const a = num(op.rotation) * Math.PI / 180; ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => { const [x, y] = [i * s.x / 2, k * s.y / 2]; return [op.at[0] + x * Math.cos(a) - y * Math.sin(a), op.at[1] + x * Math.sin(a) + y * Math.cos(a)]; }); }
          if (ring) add(op.ref, level(op.z), [ring]);
        } else if (op.tool === 'create_coverings' && kindOf(op) === 'CEILING' && Array.isArray(op.refs)) {
          op.ids.forEach((/** @type {any} */ id, /** @type {number} */ i) => { const room = rooms.find((x) => String(x.id) === String(id) || (x.guid && x.guid === id)); if (room && op.refs[i] && !gone.has(String(op.refs[i]))) add(op.refs[i], given(op.height) ? level(op.height) : null, room.rings); });
        } else if (op.tool === 'create_slab' && op.ref && on(op) && Array.isArray(op.outline) && op.outline.length > 2 && !op.part_of) {
          add(op.ref, op.slope || op.falls ? null : level(num(op.top) - thick(op)), [op.outline], false);
        } else if (op.tool === 'create_roof' && op.ref && on(op)) {
          const pts = walls.filter((w) => !w.gone).flatMap((w) => w.pts); const box = pts.length ? [0, 1].map((k) => Math.min(...pts.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...pts.map((p) => p[k])))) : null;
          const got = op.pitches || !(op.outline || box) ? null : D.require('data/roof-faces').roofFaces(op, box);
          for (const face of got ? got.faces : []) add(op.ref, given(op.base) ? [face.plane.gx, face.plane.gy, face.plane.c + num(op.base)] : null, [face.ring], false);
        } else if (op.tool === 'update_coverings') {
          // Named themselves or by their room, they hang anew.
          const said = saidBy([op]); const under = rooms.filter((x) => said.has(String(x.id)) || said.has(String(x.guid)));
          for (const x of list) if (x.ceiling && (said.has(String(x.id)) || said.has(String(x.guid)) || under.some((r) => devices.inside(middle(x.rings[0]), r.rings[0])))) { if (given(op.height)) x.under = level(op.height); else if (op.under_slab) x.under = null; }
        }
      }
      return list;
    }
    const middle = (/** @type {number[][]} */ ring) => [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
    /** How high over the floor a slab or a roof lies to be what something hangs under there. */
    const HEAD = 1.5;
    /**
     * What is over a place: the lowest there, with its height `z` for something `half` wide each way, whose upper edge must stay clear of an underside
     * that slopes. @param {Array<{id: any, under: number[]|null, ceiling: boolean, rings: number[][][]}>} list @param {number[]} q @param {number} [half]
     * @returns {{id: any, z: number|null}|null}
     */
    function ceilingAt(list, q, half = 0) {
      const there = list.filter((x) => x.rings.length && devices.inside(q, x.rings[0]) && !x.rings.slice(1).some((r) => devices.inside(q, r))).map((x) => ({ id: x.id, ceiling: x.ceiling, z: x.under ? x.under[0] * q[0] + x.under[1] * q[1] + x.under[2] - half * Math.hypot(x.under[0], x.under[1]) : null }))
        .filter((x) => x.ceiling || x.z === null || x.z > HEAD).sort((a, b) => (a.z === null ? 1 : 0) - (b.z === null ? 1 : 0) || (a.z || 0) - (b.z || 0));
      return there.length ? { id: there[0].id, z: there[0].z } : null;
    }
    /** Another storey's ceilings as this one's plane has them. @param {any[]} list @param {{origin: number[], angle: number}} from @param {{origin: number[], angle: number}} to */
    function seenFrom(list, from, to) {
      const turn = from.angle - to.angle; const [c, s] = [Math.cos(turn), Math.sin(turn)]; const [x, y] = [from.origin[0] - to.origin[0], from.origin[1] - to.origin[1]]; const [ct, st] = [Math.cos(to.angle), Math.sin(to.angle)];
      const m = { turn: [c, s], at: (/** @type {number[]} */ p) => [ct * x + st * y + c * p[0] - s * p[1], ct * y - st * x + s * p[0] + c * p[1], p[2] + from.origin[2] - to.origin[2]] };
      return list.map((v) => Object.assign({}, v, { under: v.under ? carried(v.under, m) : null, rings: v.rings.map((/** @type {number[][]} */ r) => r.map((p) => m.at([p[0], p[1], 0]).slice(0, 2))) }));
    }

    /**
     * All of it for a storey. @param {any} plan the storey's (data/ifc-step), in the plane the places are given in @param {any[]} ops the waiting steps
     * @param {(op: any) => boolean} on whether a step makes something on this storey @param {any[]} [types] the types with their sizes
     */
    function of(plan, ops, on, types = []) {
      const base = plan || { axes: [], outlines: [], voids: [], fills: [] }; const steps = ops.length ? D.require('data/arc-outline').flat(D.require('ai/many-steps').each(ops).filter(Boolean)) : []; const walls = follow().wallsOf(base, steps, on); const now = standing(base, steps, walls);
      return { walls: devices.wallsOf(now), voids: openings(now.voids, walls, steps, types), ceilings: ceilings(base, now.outlines, steps, on, types, walls) };
    }
    return { of, ceilingAt, seenFrom };
  });
})();
