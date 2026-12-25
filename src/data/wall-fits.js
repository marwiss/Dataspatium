// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The walls that extend_walls fitted to a roof or a slab (IfcRelConnectsElements, a plan's `fits` in data/ifc-step), and which of them
 * the steps of a change set leave with a shape that is no longer the roof's or the slab's (P-964): the core changes only what it is told to, and
 * says of a roof that its walls keep their shape. Here they are only found; extend_walls again fits them. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/wall-fits', [], () => {
    /** What of edit_element moves the underside of a roof and of a slab. */
    const ROOF = ['pitch', 'pitches', 'base', 'outline', 'thickness', 'type']; const SLAB = ['thickness', 'type', 'slope', 'falls'];
    const given = (/** @type {any} */ v) => v !== undefined && v !== null;
    const idsOf = (/** @type {any} */ op) => [].concat(op.ids || [], given(op.id) ? op.id : []).map(String);

    /** The roofs and slabs with walls fitted to them, every storey's together. @param {any[]} plans @returns {Map<string, any>} by their id */
    function targets(plans) {
      const out = new Map();
      for (const plan of plans || []) for (const x of (plan && plan.fits) || []) {
        const key = String(x.to); const had = out.get(key);
        const walls = x.walls.map((/** @type {any} */ w) => Object.assign({ storey: plan.id }, w));
        if (had) had.walls.push(...walls); else out.set(key, Object.assign({}, x, { walls }));
      }
      return out;
    }
    /** The one that an element is, or is a part of. @param {any[]} plans @param {any} id */
    const targetOf = (plans, id) => Array.from(targets(plans).values()).find((x) => [x.to, x.guid, ...x.parts].some((y) => given(y) && String(y) === String(id))) || null;

    /** The plane of a storey over the model, from one of its points. @param {any} plan */
    const rise = (plan) => (plan && plan.frame && plan.frame.origin) || [0, 0, 0]; const turn = (/** @type {any} */ plan) => Number(plan && plan.frame && plan.frame.angle) || 0;
    /**
     * The walls of a roof or a slab that do not end at its underside as the model stands: a wall fitted already needs no fitting (G409). One that
     * the plans do not tell enough of counts as not fitted. @param {any[]} plans @param {any} x one of `targets` @returns {any[]}
     */
    function misfits(plans, x) {
      const names = new Set([x.to, x.guid, ...x.parts].filter(given).map(String)); const planes = /** @type {any[]} */ ([]); let blind = false;
      for (const plan of plans) for (const o of plan.outlines || []) if (names.has(String(o.id)) || (o.guid && names.has(String(o.guid)))) { if (o.under) planes.push({ plan, rings: o.rings, under: o.under }); else if (String(o.id) !== String(x.to)) blind = true; }
      if (blind || !planes.length) return x.walls;
      const inside = (/** @type {number[]} */ p, /** @type {number[][]} */ r) => { let is = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) is = !is; return is; };
      return x.walls.filter((/** @type {any} */ w) => {
        const plan = plans.find((p) => (p.outlines || []).some((/** @type {any} */ o) => String(o.id) === String(w.id))); if (!plan) return true;
        const o = plan.outlines.find((/** @type {any} */ y) => String(y.id) === String(w.id)); const axis = (plan.axes || []).find((/** @type {any} */ y) => String(y.id) === String(w.id));
        if (!axis || !o.seat || !Number.isFinite(o.top)) return true;
        // Along its line, which has many points when the wall is curved.
        const runs = axis.pts.slice(1).map((/** @type {number[]} */ q, /** @type {number} */ i) => Math.hypot(q[0] - axis.pts[i][0], q[1] - axis.pts[i][1])); const whole = runs.reduce((/** @type {number} */ m, /** @type {number} */ v) => m + v, 0);
        const on = (/** @type {number} */ k) => { let left = k * whole; let i = 0; while (i < runs.length - 1 && left > runs[i]) left -= runs[i++]; const [a, b] = [axis.pts[i], axis.pts[i + 1]]; const m = runs[i] ? left / runs[i] : 0; return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m]; }; const [c, s] = [Math.cos(o.seat.angle), Math.sin(o.seat.angle)]; let met = 0;
        for (let i = 0; i <= 12; i++) {
          const p = on(0.04 + 0.92 * i / 12); const d = [p[0] - o.seat.origin[0], p[1] - o.seat.origin[1]]; const own = [c * d[0] + s * d[1], -s * d[0] + c * d[1]];
          const top = Math.min(o.top, ...(o.cuts || []).map((/** @type {any} */ y) => o.seat.origin[2] + y.at[2] + (y.up[0] * (y.at[0] - own[0]) + y.up[1] * (y.at[1] - own[1])) / y.up[2])) + rise(plan)[2];
          const g = turn(plan); const world = [rise(plan)[0] + Math.cos(g) * p[0] - Math.sin(g) * p[1], rise(plan)[1] + Math.sin(g) * p[0] + Math.cos(g) * p[1]];
          const under = planes.flatMap((y) => { const e = [world[0] - rise(y.plan)[0], world[1] - rise(y.plan)[1]]; const t = turn(y.plan); const q = [Math.cos(t) * e[0] + Math.sin(t) * e[1], -Math.sin(t) * e[0] + Math.cos(t) * e[1]]; return inside(q, y.rings[0]) ? [y.under[0] * q[0] + y.under[1] * q[1] + y.under[2] + rise(y.plan)[2]] : []; });
          if (!under.length) continue; met++; if (Math.min(...under.map((v) => Math.abs(v - top))) > 0.005) return true;
        }
        return !met;
      });
    }

    /**
     * The walls to fit again after the steps.
     * @param {any[]} ops the change set's steps @param {any[]} plans every storey's plan, of the file or of the steps' preview
     * @param {(id: string) => any} [own] the ref of what the preview made, by its id there
     * @param {(storey: any) => any} [of] the plan of a storey as a step names it
     * @returns {Array<{to: any, name: string, roof: boolean, walls: any[], times: number}>} to and walls as a step names them; times: how many
     *   steps have changed the roof or the slab
     */
    function loose(ops, plans, own = () => null, of = (name) => (plans || []).find((x) => x && [x.name, x.id, x.gid].some((y) => given(y) && String(y) === String(name))) || null) {
      const known = targets(plans); const same = new Map(); const kinds = new Map(); const now = new Map(); const stale = new Map(); const times = new Map();
      const as = (/** @type {any} */ id) => own(String(id)) || id;
      for (const x of known.values()) {
        const to = as(x.to); kinds.set(String(to), { to, name: x.name, roof: x.roof, types: (x.types || []).map(String), storey: x.on });
        for (const y of [x.to, x.guid, ...x.parts]) if (given(y) && y !== '') same.set(String(y), String(to));
        for (const w of x.walls) { const id = as(w.id); if (w.guid) same.set(String(w.guid), String(id)); same.set(String(w.id), String(id)); now.set(String(id), { id, on: String(to), storey: w.storey }); }
      }
      const key = (/** @type {any} */ id) => same.get(String(id)) || String(id);
      const change = (/** @type {string} */ to, /** @type {Set<string>} */ but) => {
        times.set(to, (times.get(to) || 0) + 1);
        for (const [id, w] of now) if (w.on === to && !but.has(id)) stale.set(id, to);
      };
      const home = (/** @type {any} */ op) => { const plan = given(op.storey) ? of(op.storey) : null; return plan ? plan.id : undefined; }; const drawn = new Map();
      for (const op of ops.length ? D.require('ai/many-steps').each(ops) : []) {
        if (!op) continue;
        const ids = new Set(idsOf(op).map(key)); const on = [...ids].filter((id) => kinds.has(id));
        if (op.tool === 'create_roof' || op.tool === 'create_slab') { if (op.ref) kinds.set(String(op.ref), { to: op.ref, name: op.name || '', roof: op.tool === 'create_roof', types: given(op.type) ? [String(op.type)] : [], storey: home(op) }); continue; }
        if (op.tool === 'create_wall') { if (op.ref) drawn.set(String(op.ref), home(op)); continue; }
        if (op.tool === 'extend_walls') {
          const to = key(op.to); if (!kinds.has(to)) kinds.set(to, { to: op.to, name: '', roof: false, types: [] });
          for (const id of op.ids || []) { const k = key(id); const was = now.get(k); now.set(k, { id: was ? was.id : id, on: to, storey: was ? was.storey : drawn.get(k) }); stale.delete(k); }
          continue;
        }
        if (op.tool === 'delete_elements') { for (const id of ids) { now.delete(id); stale.delete(id); } for (const to of on) for (const [id, w] of [...now]) if (w.on === to) { now.delete(id); stale.delete(id); } continue; }
        if (op.tool === 'edit_type' || op.tool === 'update_type') { if (op.tool === 'update_type' || given(op.layers)) for (const [to, x] of kinds) if (x.types.includes(String(op.id))) change(to, new Set()); continue; }
        if (op.tool === 'edit_element') {
          for (const to of on) if ((kinds.get(to).roof ? ROOF : SLAB).some((k) => given(op[k]))) change(to, ids);
          // A height of its own lets the wall go from the roof.
          if (given(op.height)) for (const id of ids) if (now.has(id)) { now.delete(id); stale.delete(id); }
          continue;
        }
        // A storey at another height takes what stands on it along (P-1210): its walls from a roof or a slab on another storey, or that from walls there.
        if (op.tool === 'edit_storey') {
          const at = given(op.elevation) && op.contents !== 'stay' ? home(op) : undefined; if (at === undefined) continue;
          for (const [to, x] of kinds) if (x.storey !== undefined && [...now.values()].some((w) => w.on === to && w.storey !== undefined && (w.storey === at) !== (x.storey === at))) change(to, new Set([...now].filter(([, w]) => w.storey === undefined || (w.storey === at) === (x.storey === at)).map(([id]) => id)));
          continue;
        }
        if (op.tool === 'change_type') { for (const to of on) change(to, ids); continue; }
        if (op.tool === 'transform_elements' || op.tool === 'rotate_elements' || op.tool === 'mirror_elements') {
          // A level slab moved sideways keeps its underside where it was.
          const across = op.tool === 'transform_elements' && !Number(op.dz);
          for (const to of on) if (kinds.get(to).roof || !across) change(to, ids);
          // A wall moved is fitted under its roof again by the core.
          for (const id of ids) if (now.has(id) && kinds.get(now.get(id).on) && kinds.get(now.get(id).on).roof) stale.delete(id);
        }
      }
      const out = new Map();
      for (const [id, w] of now) { const to = stale.get(id); const x = to && kinds.get(to); if (!x) continue; if (!out.has(to)) out.set(to, { to: x.to, name: x.name, roof: x.roof, walls: [], times: times.get(to) || 0 }); out.get(to).walls.push(w.id); }
      return Array.from(out.values());
    }
    return { targets, targetOf, misfits, loose };
  });
})();
