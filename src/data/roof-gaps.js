// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The walls that end below a roof when the steps of a change set are done (P-3067), for the answer to an AI that draws a roof, edits one or
 * draws walls under one: the person sees them in 3D and has the offer of ui/bearbeta/roof-gables, an AI only has what it is told. Found from
 * the storeys' plans and the steps, a roof of the file that a step edits in its new form (data/roof-forms), before the core has made anything (data/gable-walls), with the extend_walls that brings them up.
 *
 *   standing(at, ops)           the walls of a storey with their tops over it, as the steps leave them
 *   levels(storeys, ops)        the storeys of the file and those the steps make, as the others take them
 *   ended(at, ops)              every roof with the walls that end below it: [{to, name, walls: [{id, name}]}]
 *   told(datasetId, ops, op)    what a step's answer says of it: {note, next}, or null
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/roof-gaps', ['data/gable-walls', 'data/wall-follow', 'data/roof-faces', 'data/wall-fits', 'data/roof-forms'], (gables, walls, faces, wallFits, forms) => {
    /** The height of a wall whose step gives none (the core's own), and the most walls named in words. */
    const HEIGHT = 3; const NAMED = 12;
    const RESHAPES = ['outline', 'pitch', 'lower_pitch', 'break', 'pitches', 'overhang', 'base', 'thickness'];
    const given = (/** @type {any} */ v) => v !== undefined && v !== null;
    const same = (/** @type {any} */ a, /** @type {any} */ b) => given(a) && given(b) && a !== '' && String(a) === String(b);

    /** @typedef {{names: any[], plan: any, elevation: number, lowest?: boolean, highest?: boolean}} Level */
    /**
     * @param {Level} at @param {any[]} ops
     * @returns {Array<{id: any, pts: number[][], top: number|null}>} top: metres over the storey, null for one that already goes up to a roof or a slab
     */
    function standing(at, ops) {
      const steps = D.require('data/draft-moves').settled(ops); const outlines = ((at.plan && at.plan.outlines) || []);
      const here = (/** @type {any} */ op) => (given(op.storey) ? at.names.some((n) => same(n, op.storey)) : !!at.lowest);
      const ids = new Map(outlines.filter((/** @type {any} */ o) => o.guid).map((/** @type {any} */ o) => [String(o.guid), String(o.id)])); const key = (/** @type {any} */ id) => ids.get(String(id)) || String(id);
      const tops = new Map(outlines.filter((/** @type {any} */ o) => typeof o.top === 'number').map((/** @type {any} */ o) => [String(o.id), o.top]));
      for (const op of steps) {
        if (op.tool === 'create_wall' && op.ref) tops.set(String(op.ref), (Number(op.base) || 0) + (Number(op.height) > 0 ? Number(op.height) : HEIGHT));
        else if (op.tool === 'edit_element' && op.height > 0 && tops.has(key(op.id))) tops.set(key(op.id), Number(op.height));
        else if (op.tool === 'extend_walls') for (const id of op.ids || []) tops.delete(key(id));
      }
      return walls.wallsOf(at.plan, ops, here).filter((w) => !w.gone && !w.odd && !w.arc).map((w) => ({ id: w.id, pts: w.pts, top: tops.has(String(w.id)) ? tops.get(String(w.id)) : null }));
    }

    /** @param {any[]} storeys data/ifc-step's plan of the file @param {any[]} ops @returns {Level[]} */
    function levels(storeys, ops) {
      const out = /** @type {Level[]} */ ((storeys || []).map((st) => ({ names: [st.name, st.id, st.gid].filter(given), plan: st, elevation: Number(st.elevation) || 0 })));
      for (const op of ops) for (const s of Array.isArray(op.storeys) ? op.storeys : []) if (s && typeof s === 'object' && s.name && !out.some((x) => x.names.some((n) => same(n, s.name)))) out.push({ names: [s.name], plan: null, elevation: Number(s.elevation) || 0 });
      const all = out.map((x) => x.elevation); out.forEach((x) => { x.lowest = x.elevation === Math.min(...all); x.highest = x.elevation === Math.max(...all); });
      return out;
    }

    /** The roofs that the steps draw, as later steps leave them. @param {any[]} ops @returns {any[]} */
    function drawn(ops) {
      const out = new Map();
      for (const op of ops) {
        if (op.tool === 'create_roof' && op.ref) out.set(String(op.ref), Object.assign({}, op));
        else if (op.tool === 'edit_element' && out.has(String(op.id))) { const roof = out.get(String(op.id)); for (const k of RESHAPES) if (given(op[k])) roof[k] = op[k]; } else if (op.tool === 'delete_elements') for (const id of op.ids || []) out.delete(String(id));
      }
      return Array.from(out.values());
    }
    /** A roof of the file by the undersides of its slabs, with its outer sides alone; null for one whose slabs do not say them. @param {any} plan @param {any} r one of the plan's `roofs` */
    function kept(plan, r) {
      const own = (plan.outlines || []).filter((/** @type {any} */ o) => r.parts.some((/** @type {any} */ p) => same(p, o.id))); if (!own.length || own.some((/** @type {any} */ o) => !Array.isArray(o.under) || !(o.rings || []).length)) return null;
      const holds = (/** @type {number[][]} */ ring, /** @type {number[]} */ p) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > p[1] !== ring[j][1] > p[1] && p[0] < ((ring[j][0] - ring[i][0]) * (p[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) on = !on; return on; };
      const sides = own.flatMap((/** @type {any} */ o) => o.rings[0].map((/** @type {number[]} */ a, /** @type {number} */ i) => [a, o.rings[0][(i + 1) % o.rings[0].length]])).filter(([a, b]) => {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) return false;
        // A ridge, a valley or a hip has the roof on both of its sides.
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const n = [-(b[1] - a[1]) / l * 0.05, (b[0] - a[0]) / l * 0.05];
        return ![1, -1].every((s) => own.some((/** @type {any} */ o) => holds(o.rings[0], [m[0] + s * n[0], m[1] + s * n[1]])));
      });
      const height = (/** @type {number[]} */ p) => { const at = own.filter((/** @type {any} */ o) => holds(o.rings[0], p)).map((/** @type {any} */ o) => o.under[0] * p[0] + o.under[1] * p[1] + o.under[2]); return at.length ? Math.min(...at) : null; };
      return { ring: [], sides, faces: [], height };
    }

    /**
     * @param {Level[]} all @param {any[]} ops
     * @returns {Array<{to: any, names: any[], name: string, walls: Array<{id: any, name: string}>}>} to and the walls' ids as a step names them
     */
    function ended(all, ops) {
      const out = /** @type {any[]} */ ([]); const said = new Map(ops.filter((op) => op.tool === 'create_wall' && op.ref).map((op) => [String(op.ref), String(op.name || '')]));
      for (const at of all) for (const o of (at.plan && at.plan.outlines) || []) if (o.name) said.set(String(o.id), String(o.name));
      const gone = new Set(ops.filter((op) => op.tool === 'delete_elements').flatMap((op) => (op.ids || []).map(String)));
      const add = (/** @type {any} */ to, /** @type {any[]} */ names, /** @type {string} */ name, /** @type {any[]} */ ids) => {
        if (!ids.length) return; let x = out.find((y) => same(y.to, to)); if (!x) { x = { to, names, name, walls: [] }; out.push(x); }
        for (const id of ids) if (!x.walls.some((/** @type {any} */ w) => same(w.id, id))) x.walls.push({ id, name: said.get(String(id)) || '' });
      };
      /** The walls below a roof on its own storey, or on the one below when it stands on a storey of its own. */
      const under = (/** @type {Level} */ at, /** @type {(list: any[]) => any} */ roofOf, /** @type {number|null} */ base) => {
        const below = all.filter((x) => x.elevation < at.elevation - 0.01).sort((a, b) => b.elevation - a.elevation)[0];
        for (const x of [at, below]) { const list = x ? standing(x, ops) : []; if (list.length) return gables.below(roofOf(list), list, x === at ? base : (base || 0) + at.elevation - x.elevation); }
        return [];
      };
      for (const op of drawn(ops)) {
        const at = all.find((x) => (given(op.storey) ? x.names.some((n) => same(n, op.storey)) : x.highest)); if (!at) continue;
        const box = (/** @type {any[]} */ list) => { const pts = list.flatMap((w) => w.pts); return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]; };
        add(op.ref, [op.ref], String(op.name || ''), under(at, (list) => faces.roofFaces(op, box(list)), given(op.base) ? Number(op.base) : null));
      }
      for (const at of all) for (const r of (at.plan && at.plan.roofs) || []) {
        if (given(r.on) || gone.has(String(r.id)) || gone.has(String(r.guid))) continue;
        const names = [r.id, r.guid].concat(r.parts); const edits = ops.filter((op) => op.tool === 'edit_element' && (same(r.id, op.id) || same(r.guid, op.id)) && RESHAPES.some((k) => given(op[k])));
        // Moved or turned: where it lies now is not known here.
        const to = ops.length ? walls.movers(at.plan, ops) : new Map(); if (r.parts.some((/** @type {any} */ p) => to.has(p))) continue;
        if (!edits.length) { const roof = kept(at.plan, r); if (roof) add(r.id, names, String(r.name || ''), under(at, () => roof, 0)); continue; }
        // An edited one in its new form (P-3078); the walls that went up to it are the next question's.
        const form = edits.reduce((/** @type {any} */ f, op) => f && forms.edited(f, op), forms.read(at.plan, r)); const roof = form && faces.roofFaces(form, null); if (!roof) continue;
        const held = new Set(Array.from(wallFits.targets(all.map((x) => x.plan).filter(Boolean)).values()).filter((x) => same(x.to, r.id)).flatMap((x) => x.walls.map((/** @type {any} */ w) => String(w.id))));
        add(r.id, names, String(r.name || ''), under(at, () => roof, form.base).filter((/** @type {any} */ id) => !held.has(String(id))));
      }
      // Walls that went up to a roof which has another form now.
      const plans = all.map((x) => x.plan).filter(Boolean); for (const x of wallFits.loose(ops, plans)) if (x.roof) add(x.to, [x.to], x.name, x.walls);
      return out;
    }

    /** The file's plan, kept while the dataset is the same. @type {{key: string, plan: Promise<any[]>}|null} */
    let last = null;
    /** @param {string} datasetId @returns {Promise<any[]>} */
    function plansOf(datasetId) {
      const key = datasetId + ':' + D.require('data/datasets').contentMarker(datasetId);
      if (!last || last.key !== key) last = { key, plan: (async () => { const file = await D.require('data/model').original(datasetId).catch(() => null); return file ? ((await D.require('data/ifc-step').plan(file.bytes)) || {}).storeys || [] : []; })() };
      return last.plan;
    }
    /** What a roof with walls below it is said as: the walls' names in words and the step that mends it. @param {any} x one of `ended` */
    function saidOf(x) {
      const name = (/** @type {any} */ y, /** @type {any} */ id) => (y ? `'${String(y).slice(0, 60)}' (${id})` : String(id)); const list = x.walls.slice(0, NAMED).map((/** @type {any} */ w) => name(w.name, w.id)).join(', ');
      return { note: `${x.walls.length} ${x.walls.length === 1 ? 'wall ends' : 'walls end'} below the roof ${name(x.name, x.to)}, so the house is open there: ${list}${x.walls.length > NAMED ? ' …' : ''}. Bring them up with extend_walls (next) once the roof is right.`,
        next: { tool: 'extend_walls', args: { ids: x.walls.map((/** @type {any} */ w) => w.id), to: x.to } } };
    }
    /** Whether a step can leave walls below a roof. @param {any} op */
    const asks = (op) => !!op && (op.tool === 'create_roof' || op.tool === 'create_wall' || (op.tool === 'edit_element' && RESHAPES.concat('type').some((k) => given(op[k]))));
    /**
     * What a step's answer says of the walls it leaves below a roof: those under the roof it draws or edits, or the walls it draws itself.
     * @param {string} datasetId @param {any[]} ops the change set, the step last or followed by others @param {any} op the step
     * @returns {Promise<{note: string, next: {tool: string, args: any}}|null>}
     */
    async function told(datasetId, ops, op) {
      if (!asks(op)) return null;
      const roofs = ended(levels(await plansOf(datasetId), ops), ops);
      if (op.tool === 'create_wall') { const x = roofs.find((r) => r.walls.some((/** @type {any} */ w) => same(w.id, op.ref))); return x ? saidOf(Object.assign({}, x, { walls: x.walls.filter((/** @type {any} */ w) => same(w.id, op.ref)) })) : null; }
      const id = op.tool === 'create_roof' ? op.ref : op.id; const x = roofs.find((r) => r.names.concat(r.to).some((/** @type {any} */ n) => same(n, id)));
      return x ? saidOf(x) : null;
    }
    return { standing, levels, ended, asks, told };
  });
})();
