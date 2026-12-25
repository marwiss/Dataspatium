// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A cable that branches off from another in a box (P-1783): an IfcJunctionBox POWER or DATA is put in the cable, which is cut in two
 * round it (insert_in_segment), and gets a port of its own on the side where the branch leaves, connected to the branch. In IFC2X3,
 * whose schema has no such class for an element, it is an IfcFlowFitting. The other way of saying it, an IfcCableFitting JUNCTION, is create_fitting's tee.
 *
 * The core lays the box with its own x along the cable and its top as nearly up as the cable lets it, so where the branch meets the
 * box is known before it is made. A box whose body is not one with its own axes (a round one, one drawn aslant) gives the place on its very body, and one
 * that the change set moves, turns or mirrors is followed there (P-1854). In a plumb cable its top is turned the way of the cable profile's own x (P-1839). A box that lies in the file already takes more
 * cables in the same way, on the sides of the box round its body. Pure; metres in the storey's plane, z over the storey.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/cable-joint', [], () => {
    /** What the box is for, by the system's kind (IfcDistributionSystemEnum). */
    const KINDS = /** @type {Record<string, string>} */ ({ ELECTRICAL: 'POWER', LIGHTING: 'POWER', EARTHING: 'POWER', DATA: 'DATA', TELEPHONE: 'DATA', COMMUNICATION: 'DATA', CONTROL: 'DATA', SECURITY: 'DATA' });
    const OTHER = /** @type {Record<string, string>} */ ({ SINK: 'SOURCE', SOURCE: 'SINK' });
    /** The box's height as a share of its side, and a cable steeper than this is plumb: what is up on the box is then across the cable's profile, as the core has it. */
    const HIGH = 0.6; const PLUMB = 0.999;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (/** @type {number[]} */ v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / l); };
    const plumb = (/** @type {number[]} */ along) => Math.abs(along[2]) > PLUMB;
    const heightOf = (/** @type {number} */ side) => tidy(side * HIGH);
    /**
     * A box as the core lays it in a cable. @typedef {{axes: number[][], min: number[], max: number[], mesh?: {pos: number[], ix: ArrayLike<number>}}} Frame its own x, y and z, and how far its body reaches along them from its origin; mesh: the body itself in them, for one that does not fill that
     * @param {number[]} along the cable's way there @param {number[]|null} side the x of the cable's profile, which is what is up on a box in a plumb one @param {number} size @returns {Frame}
     */
    function frameOf(along, side, size) {
      const x = unit(along); const h = heightOf(size); const up = plumb(x) && side ? side : [0, 0, 1]; const k = dot(up, x); const z = unit(up.map((v, i) => v - k * x[i])); const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return { axes: [x, y, z], min: [-size / 2, -size / 2, 0], max: [size / 2, size / 2, h] };
    }
    /** How far out a line last meets a body, 0 when it does not. @param {{pos: number[], ix: ArrayLike<number>}} mesh @param {number[]} o @param {number[]} d */
    function lastOf(mesh, o, d) {
      const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const minus = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.map((v, i) => v - b[i]); let far = 0;
      for (let i = 0; i + 2 < mesh.ix.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => mesh.pos.slice(3 * mesh.ix[i + k], 3 * mesh.ix[i + k] + 3)); const e = minus(b, a); const g = minus(c, a); const p = cross(d, g); const det = dot(e, p); if (Math.abs(det) < 1e-14) continue;
        const s = minus(o, a); const u = dot(s, p) / det; const q = cross(s, e); const v = dot(d, q) / det; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue; far = Math.max(far, dot(g, q) / det);
      }
      return far;
    }
    /** Where a line from the box's middle leaves it: how far out, and the place in the box's own coordinates. @param {Frame} frame @param {number[]} out the way of the line @returns {{far: number, at: number[]}} */
    function exitFrom(frame, out) {
      const d = unit(out); const own = frame.axes.map((a) => dot(d, a)); const half = frame.max.map((v, i) => (v - frame.min[i]) / 2);
      const mid = frame.min.map((v, i) => v + half[i]); const far = (frame.mesh && lastOf(frame.mesh, mid, own)) || Math.min(...own.map((v, i) => (Math.abs(v) < 1e-9 ? Infinity : half[i] / Math.abs(v))));
      return { far, at: own.map((v, i) => tidy(frame.min[i] + half[i] + v * far)) };
    }
    const exitOf = (/** @type {number[]} */ along, /** @type {number[]} */ out, /** @type {number} */ size, /** @type {number[]|null} */ side = null) => exitFrom(frameOf(along, side, size), out);
    /** How far a box reaches from its middle along the plan's x and y, and up. @param {Frame} frame */
    const spanOf = (frame) => [0, 1, 2].map((k) => frame.axes.reduce((sum, a, i) => sum + Math.abs(a[k]) * (frame.max[i] - frame.min[i]) / 2, 0));
    const largest = (/** @type {Frame} */ frame) => Math.max(...frame.max.map((v, i) => v - frame.min[i]));
    const MOVES = /^(transform|rotate|mirror)_elements$/;
    /**
     * A box where a step that moves it leaves it, null when that is not known. @template {{at: number[], along: number[], frame: Frame}} T @param {T} b in the storey's plane @param {any} op @returns {T|null}
     */
    function moved(b, op) {
      const f = b.frame; const v = (/** @type {any} */ x) => Number(x) || 0; if (op.tool === 'transform_elements') return Object.assign({}, b, { at: b.at.map((x, k) => tidy(x + v([op.dx, op.dy, op.dz][k]))) });
      const [a, e] = op.tool === 'rotate_elements' ? [op.about, null] : [op.start, op.end]; if (!Array.isArray(a) || (op.tool === 'mirror_elements' && !Array.isArray(e))) return null;
      if (!e) {
        const r = v(op.angle) * Math.PI / 180; const [c, s] = [Math.cos(r), Math.sin(r)]; const turn = (/** @type {number[]} */ p) => [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]]; const q = turn([b.at[0] - a[0], b.at[1] - a[1], b.at[2]]);
        return Object.assign({}, b, { at: [tidy(q[0] + a[0]), tidy(q[1] + a[1]), b.at[2]], along: turn(b.along), frame: Object.assign({}, f, { axes: f.axes.map(turn) }) });
      }
      // The core lays its x along the mirror image of its x and leaves its form as it is; one that does not stand upright it refuses.
      const l = Math.hypot(e[0] - a[0], e[1] - a[1]); if (!l || f.axes[2][2] < 0.999999) return null; const [x, y] = [(e[0] - a[0]) / l, (e[1] - a[1]) / l]; const over = (/** @type {number[]} */ p) => { const k = 2 * (p[0] * x + p[1] * y); return [k * x - p[0], k * y - p[1], p[2]]; };
      const mid = f.min.map((w, i) => (w + f.max[i]) / 2); const from = (/** @type {number[][]} */ axes) => [0, 1, 2].map((k) => axes.reduce((sum, w, i) => sum + w[k] * mid[i], 0)); const own = from(f.axes); const o = over(b.at.map((w, k) => w - own[k] - (k < 2 ? a[k] : 0)));
      const ax = over(f.axes[0]); const axes = [ax, [-ax[1], ax[0], 0], [0, 0, 1]]; const to = from(axes); return Object.assign({}, b, { at: o.map((w, k) => tidy(w + to[k] + (k < 2 ? a[k] : 0))), along: over(b.along), frame: Object.assign({}, f, { axes }) });
    }
    /** The boxes after such a step. One that goes along with what else moves is not followed. @param {Map<string, any>} list by id @param {any} op */
    function follow(list, op) {
      const ids = new Set((op.ids || []).map(String)); const seen = new Map();
      for (const [id, b] of Array.from(list)) {
        const own = ids.has(id) || (b.ids || []).some((/** @type {any} */ x) => ids.has(String(x))); if (!own && !op.follow) continue; if (!seen.has(b)) seen.set(b, own ? moved(b, op) : null);
        const next = seen.get(b); if (next) list.set(id, next); else list.delete(id);
      }
    }
    /**
     * The boxes a change set has put in cables, for more cables from the same box. @param {any[]} ops its steps, one by one
     * @param {Map<string, {at: number[], along: number[], side: number[]|null}>} [put] data/run-net after's: where each was put
     * @returns {Array<{id: string, storey: string|null, at: number[], along: number[], frame: Frame, cable: string, taken: number[][]}>} at: the box's middle; taken: its ports in its own coordinates
     */
    function boxesIn(ops, put = new Map()) {
      const made = new Map();
      for (const op of ops) {
        if (!op) continue;
        if (op.tool === 'create_element' && op.ref && (op.ifc_class === 'IfcJunctionBox' || (op.ifc_class === 'IfcFlowFitting' && op.object_type && !op.predefined_type)) && op.shape && op.shape.profile === 'rectangle' && op.shape.x === op.shape.y && Array.isArray(op.at)) {
          const turn = (Number(op.rotation) || 0) * Math.PI / 180; const on = put.get(String(op.ref)); const along = on ? on.along : [Math.cos(turn), Math.sin(turn), 0];
          made.set(String(op.ref), { id: String(op.ref), storey: op.storey || null, at: on ? on.at : [op.at[0], op.at[1], (Number(op.z) || 0) + op.shape.depth / 2], along, frame: frameOf(along, on ? on.side : null, op.shape.x), cable: '', taken: [] });
        } else if (op.tool === 'insert_in_segment' && made.has(String(op.element))) made.get(String(op.element)).cable = String(op.id);
        else if (op.tool === 'create_port' && made.has(String(op.element)) && Array.isArray(op.at)) made.get(String(op.element)).taken.push(op.at);
        else if (MOVES.test(op.tool)) follow(made, op); else if (op.tool === 'delete_elements') for (const id of op.ids || []) made.delete(String(id));
      }
      return Array.from(made.values()).filter((x) => x.cable);
    }
    /**
     * The file's own boxes (analysis/network-flow `segments`) as the steps leave them: one that is changed in another way than by a port or a move is not followed.
     * @param {Array<{id: string, ids: string[], frame: Frame, at: number[], along: number[], taken: number[][]}>} boxes in the storey's plane @param {any[]} ops the steps, one by one
     */
    function boxesLeft(boxes, ops) {
      const list = new Map(boxes.flatMap((b) => { const own = Object.assign({}, b, { taken: b.taken.slice() }); return b.ids.map((id) => /** @type {[string, any]} */ ([String(id), own])); }));
      for (const op of ops) {
        if (!op) continue; const of = op.tool === 'create_port' ? list.get(String(op.element)) : null; if (of) { if (Array.isArray(op.at)) of.taken.push(op.at); continue; }
        if (/^(connect_ports|set_|define_|assign)/.test(op.tool)) continue; if (MOVES.test(op.tool)) { follow(list, op); continue; }
        for (const id of [op.id, op.element].concat(op.ids || [])) { const b = id === undefined || id === null ? null : list.get(String(id)); if (b) for (const k of b.ids) list.delete(String(k)); }
      }
      return Array.from(new Set(list.values()));
    }
    /**
     * The steps after a run's own that put the box in the cable and join the run to it. @param {{seg?: any, box?: any, far?: number, along: number[], at: number[]}} on the cable, how far along it, its way there and the place; or `box`, one of boxesIn, which only gets a port more
     * @param {{side: number, frame: Frame, out: number[], own: (refs: any[]) => any, flow: string|null, system: string, storey: string|null, name: string, branch: string, schema?: string, types?: any[]}} o side: a new box's size; frame: the box's; out: the way the branch leaves; own: the branch's
     *   port, flow: its FlowDirection; system: the kind of system of the two; branch: the name of the box's port to it;
     *   types: the types there are ({ref, kind, name}). In IFC2X3 the box gets an IfcJunctionBoxType, by which the file says what it is when it is read again (P-1895) @param {number} n how many steps there are before these @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(on, o, n) {
      const old = /^IFC2X3/i.test(o.schema || ''); const h = heightOf(o.side); const kind = KINDS[o.system] || null;
      const kin = old && !on.box ? (o.types || []).find((x) => x && x.kind === 'junction_box' && String(x.name || '').toLowerCase() === o.name.toLowerCase()) : null;
      const typed = old && !on.box && !kin; const m = typed ? n + 1 : n; const type = (/** @type {any[]} */ refs) => (typed ? refs[n] : kin ? kin.ref : null);
      const box = (/** @type {any[]} */ refs) => (on.box ? on.box.id : refs[m]); const next = on.box ? n : m + 2;
      const joined = [
        { tool: 'create_port', args: (/** @type {any[]} */ refs) => ({ element: box(refs), name: o.branch, flow_direction: o.flow ? OTHER[o.flow] || o.flow : null, predefined_type: old ? null : 'CABLE', system_type: (!old && o.system) || null, object_type: null, at: exitFrom(o.frame, o.out).at }) },
        { tool: 'connect_ports', args: (/** @type {any[]} */ refs) => ({ port: o.own(refs), other: refs[next], realizing_element: null, remove: null }) },
      ];
      return on.box ? joined : [
        ...(typed ? [{ tool: 'define_type', args: { kind: 'junction_box', name: o.name, layers: null, predefined_type: null } }] : []),
        { tool: 'create_element', args: (/** @type {any[]} */ refs) => ({ storey: o.storey, ifc_class: old ? 'IfcFlowFitting' : 'IfcJunctionBox', predefined_type: old ? null : kind, object_type: old ? o.name : null, type: type(refs), name: o.name, at: [tidy(on.at[0]), tidy(on.at[1])], z: tidy(on.at[2] - h / 2), rotation: tidy(Math.atan2(on.along[1], on.along[0]) * 180 / Math.PI),
          shape: { profile: 'rectangle', x: o.side, y: o.side, radius: null, outline: null, wall: null, flange: null, fillet: null, section: null, depth: h, along: 'z' } }) },
        { tool: 'insert_in_segment', args: (/** @type {any[]} */ refs) => ({ id: on.seg.id, at: tidy(/** @type {number} */ (on.far)), element: refs[m], reverse: null }) },
        ...joined,
      ];
    }
    return { KINDS, plumb, heightOf, frameOf, exitFrom, exitOf, spanOf, largest, moved, boxesIn, boxesLeft, stepsOf };
  });
})();
