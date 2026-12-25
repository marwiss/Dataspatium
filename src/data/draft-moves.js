// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The steps of a change set as they stand when all of them are done, for whoever draws them or measures against them before the core
 * has previewed them (the plan's and the 3D view's light marks, the turning circle of Kök och badrum): a step that makes something is
 * given with the place that later steps move, turn or mirror it to, the copies of what the change set made are steps of their own, and
 * what a later step deletes is left out. An element that takes its shape from its type gets the shape drawn: that of the element the
 * type was made of, or for a type of the file the size its name ends with. Pure.
 *
 *   settled(ops, types, plan) → ops    // one step an element (ai/many-steps), outlines in straight pieces, the steps given left as they are; with the storey's
 *                                      // plan, the copies of its own elements too, marked `here`: they lie on the plan's storey; `others` the
 *                                      // plans of the other storeys, for what is copied from them to the storeys a step names. What an assembly copied
 *                                      // brings is given part by part (P-2542), by the copy's ref, a slash and a number, which no step can name
 *   overturned(x, length), flipped(x, flip, mid), slidIn(bow, low, high, x, go)  an opening step in a wall mirrored, with its door turned by flip_fill,
 *                                      // and taken along a curved wall
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/draft-moves', ['ai/many-steps', 'data/arc-outline', 'data/type-pieces'], (many, arcs, pieces) => {
    const RAD = Math.PI / 180;
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const given = (/** @type {any} */ v) => v !== null && v !== undefined;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    /** A point turned `deg` degrees about c. @param {number} deg @param {number[]} c @returns {(p: number[]) => number[]} */
    const turner = (deg, c) => { const cos = Math.cos(deg * RAD); const sin = Math.sin(deg * RAD); return (p) => [c[0] + (p[0] - c[0]) * cos - (p[1] - c[1]) * sin, c[1] + (p[0] - c[0]) * sin + (p[1] - c[1]) * cos, ...p.slice(2)]; };
    /** The size a type of Kök och badrum has in its name, in metres [width, depth, height], or null. @param {any} name @returns {number[]|null} */
    const sizeOf = (name) => { const m = /(\d+) × (\d+) × (\d+) mm$/.exec(String(name || '')); return m ? [1, 2, 3].map((i) => Number(m[i]) / 1000) : null; };

    /**
     * A step with every place it names put by `f`, its rotation by `turn` and raised by dz.
     * @param {any} op @param {(p: number[]) => number[]} f @param {(deg: number) => number} turn @param {number} dz
     */
    function placed(op, f, turn, dz) {
      const at = (/** @type {any} */ p) => (Array.isArray(p) ? f(p).map(tidy) : p); const all = (/** @type {any} */ list) => (Array.isArray(list) ? list.map(at) : list);
      const out = Object.assign({}, op);
      for (const k of ['at', 'start', 'end', 'through']) if (Array.isArray(op[k])) out[k] = at(op[k]);
      for (const k of ['outline', 'path', 'points']) if (Array.isArray(op[k])) out[k] = all(op[k]);
      if (op.shape && Array.isArray(op.shape.path)) out.shape = Object.assign({}, op.shape, { path: all(op.shape.path).map((/** @type {number[]} */ p) => [p[0], p[1], num(p[2]) + dz]) });
      else if (op.shape && op.shape.profile === 'polygon' && op.shape.outline) out.shape = Object.assign({}, op.shape, { outline: arcs.mapped(op.shape.outline, at) });
      if (op.curtain) out.curtain = Object.assign({}, op.curtain, { start: at(op.curtain.start), end: at(op.curtain.end) });
      if (op.railing) out.railing = Object.assign({}, op.railing, { path: op.railing.path && arcs.mapped(op.railing.path, at) });
      if (op.stair && op.stair.end) out.stair = Object.assign({}, op.stair, { end: at(op.stair.end) });
      if (op.tool === 'create_element' && Array.isArray(op.at)) out.rotation = tidy(turn(num(op.rotation)));
      if (op.tool === 'create_roof') turnRoof(op, out, f);
      if (dz) for (const k of ['z', 'base']) if (op.tool === 'create_element' ? k === 'z' : k === 'base') out[k] = num(op[k]) + dz;
      return out;
    }

    /**
     * The way a gable's or gambrel's ridge runs or a shed roof falls, in degrees, as the core has it when nothing says it too; null for another
     * roof and for one over inner corners, whose wings tell it, or over walls not known here. @param {any} op create_roof's @returns {number|null}
     */
    function wayOf(op) {
      const shape = String(op.shape || 'gable').toLowerCase(); const set = op.direction !== null && op.direction !== undefined ? Number(op.direction) : null;
      if (shape === 'shed') return set !== null ? set : op.ridge === 'x' ? 180 : 270;
      if (shape !== 'gable' && shape !== 'gambrel') return null;
      if (set !== null || op.ridge) return set !== null ? set : op.ridge === 'x' ? 0 : 90;
      if (!Array.isArray(op.outline) || op.outline.length < 3) return null;
      let ring = arcs.chords(op.outline); const cross = (/** @type {number} */ i) => { const [a, b, c] = [0, 1, 2].map((k) => ring[(i + k) % ring.length]); return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); };
      const bends = ring.map((_p, i) => cross(i)); if (bends.some((v) => v > 1e-9) && bends.some((v) => v < -1e-9)) return null;
      if (bends.some((v) => v < -1e-9)) ring = ring.slice().reverse();
      const side = ring.map((p, i) => { const q = ring[(i + 1) % ring.length]; return [q[0] - p[0], q[1] - p[1]]; }).reduce((m, d) => (Math.hypot(d[0], d[1]) > Math.hypot(m[0], m[1]) + 1e-9 ? d : m));
      return Math.atan2(side[1], side[0]) / RAD;
    }
    /** A roof's ridge or fall as it is put with its outline (P-1763). @param {any} op @param {any} out @param {(p: number[]) => number[]} f */
    function turnRoof(op, out, f) {
      const o = f([0, 0]); const put = (/** @type {number} */ deg) => { const q = f([Math.cos(deg * RAD), Math.sin(deg * RAD)]); return tidy((Math.atan2(q[1] - o[1], q[0] - o[0]) / RAD + 360) % 360) % 360; };
      if (!put(0) && put(90) === 90) return;
      const way = wayOf(op); if (way !== null) Object.assign(out, { direction: put(way), ridge: null });
    }

    /**
     * The elements of a storey as the steps that would have drawn them, for the copies of them: a straight wall by its line and its
     * thickness, a curved one by its arc (P-2071), another by its ring. An opening with what fills it is a step of its own in its wall (`names` the ids of both), and a room by its ring, with its number as its name.
     * @param {any} plan @returns {any[]}
     */
    function seedsOf(plan) {
      const rings = new Map((plan.outlines || []).map((/** @type {any} */ o) => [o.id, (o.rings || [])[0]])); const tops = new Map((plan.outlines || []).map((/** @type {any} */ o) => [o.id, num(o.top)])); /** @type {any[]} */ const out = []; const seen = new Set();
      const give = (/** @type {any} */ x, /** @type {any} */ op) => { seen.add(x.id); out.push(Object.assign({ ref: String(x.id), guid: String(x.guid || ''), seed: true }, op)); };
      const by = new Map(); const holed = (plan.voids || []).concat(plan.fills || []).length > 0;
      if (D.has('data/plan-moves') && D.has('data/wall-follow') && (holed || (plan.axes || []).some((/** @type {any} */ a) => a.arc))) for (const w of D.require('data/wall-follow').wallsOf(plan)) { by.set(String(w.id), w); if (w.guid) by.set(w.guid, w); }
      /** The middle of a curved wall lies on a circle of its own: how much longer than its line's. @param {any} w */
      const wider = (w) => (w.bow ? 1 - Math.sign(w.bow.turn) * (w.low + w.high) / 2 / w.bow.radius : 1);
      for (const a of plan.axes || []) {
        const bent = a.arc && /^IfcWall/i.test(a.type) && rings.get(a.id) ? by.get(String(a.id)) : null;
        if (bent && bent.bow) {
          const { center: c, radius, from, turn } = bent.bow; const r = radius * wider(bent); const at = (/** @type {number} */ k) => [tidy(c[0] + r * Math.cos(from + turn * k)), tidy(c[1] + r * Math.sin(from + turn * k))];
          give(a, { tool: 'create_wall', start: at(0), through: at(0.5), end: at(1), thickness: tidy(bent.high - bent.low), height: tops.get(a.id) });
        }
        const ring = rings.get(a.id); if (!/^IfcWall/i.test(a.type) || a.arc || !a.pts || a.pts.length !== 2 || !ring) continue;
        const [p, q] = a.pts; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; const n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
        const side = ring.map((/** @type {number[]} */ c) => (c[0] - p[0]) * n[0] + (c[1] - p[1]) * n[1]); const [low, high] = [Math.min(...side), Math.max(...side)]; const mid = (low + high) / 2;
        const at = (/** @type {number[]} */ c) => [tidy(c[0] + n[0] * mid), tidy(c[1] + n[1] * mid)];
        give(a, { tool: 'create_wall', start: at(p), end: at(q), thickness: tidy(high - low), height: tops.get(a.id) });
      }
      for (const o of plan.outlines || []) {
        if (seen.has(o.id) || !o.rings || !o.rings[0] || /^Ifc(Opening|Door|Window)/i.test(o.type)) continue;
        give(o, { tool: 'create_element', ifc_class: o.type, name: o.name, shape: { profile: 'polygon', outline: o.rings[0], along: 'z' } });
      }
      // The openings of those walls, with their doors and windows as they lie there (data/plan-moves cutOf), about the middle of the wall (P-2059).
      const cuts = D.has('data/plan-moves') ? D.require('data/plan-moves') : null; if (!cuts || !holed || !by.size) return out;
      const holes = new Map((plan.voids || []).map((/** @type {any} */ v) => [v.id, [v]]));
      for (const f of plan.fills || []) if (f.void !== undefined && f.void !== null) { if (holes.has(f.void)) holes.get(f.void).push(f); else holes.set(f.void, [f]); }
      for (const [id, parts] of holes) {
        const cut = cuts && cuts.cutOf(plan, (parts[1] || parts[0]).id, by, true); const w = cut && by.get(cut.wall_id); if (!w || !seen.has(w.id)) continue;
        const mid = (w.low + w.high) / 2; const put = (/** @type {number[]} */ p) => [p[0], p[1] - mid]; const like = cut.like;
        give({ id }, Object.assign({ tool: 'create_opening', names: parts.flatMap((/** @type {any} */ x) => [x.id, x.guid]).filter(Boolean).map(String) }, cut, { offset: tidy((cut.offset + cut.width / 2) * wider(w) - cut.width / 2), like: like && Object.assign({}, like, { at: put(like.at), symbol: like.symbol && like.symbol.map((/** @type {number[][]} */ l) => l.map(put)) }) }));
      }
      return out;
    }

    /** An opening in a wall mirrored, whose line then runs the other way: as far from the new start. A door whose type states its hand becomes its mirror image, hung at its
     * other end; any other keeps its form in the opening, as the core has it (P-2071). @param {any} x @param {number} length the wall's */
    function overturned(x, length) {
      const w = num(x.width) || 0.9; const like = x.like; const other = (/** @type {any} */ o) => (o ? String(o).replace(/LEFT|RIGHT/, (s) => (s === 'LEFT' ? 'RIGHT' : 'LEFT')) : o); const out = Object.assign({}, x, { offset: tidy(length - num(x.offset) - w) }, x.type ? { over: !x.over } : {});
      if (like && like.hand) {
        out.operation = other(x.operation);
        const span = num(like.width) || w; const end = [like.at[0] + span * Math.cos(like.angle), like.at[1] + span * Math.sin(like.angle)];
        out.like = Object.assign({}, like, { at: [w - end[0], end[1]], angle: -like.angle, operation: other(like.operation), symbol: like.symbol && like.symbol.map((/** @type {number[][]} */ l) => l.map((p) => [w - p[0], p[1]])) });
      }
      return out;
    }

    /**
     * What stands in an opening turned as flip_fill turns it, about the opening's middle: 'side' toward the wall's other face with the hinges at the same end, 'hand' with
     * them at the other, 'both' half a turn (P-2079). The core makes the first two mirror images; a door that does not say how it opens is only turned.
     * @param {any} x a create_opening step @param {string} flip @param {number} [mid] the middle between the wall's faces, on whose line `like` lies
     */
    function flipped(x, flip, mid = 0) {
      const w = num(x.width) || 0.9; const like = x.like; const swap = flip !== 'both'; const other = (/** @type {any} */ o) => (o && swap ? String(o).replace(/LEFT|RIGHT/g, (s) => (s === 'LEFT' ? 'RIGHT' : 'LEFT')) : o);
      const out = Object.assign({}, x, { operation: other(x.operation) }, flip !== 'hand' ? { turned: !x.turned } : {}, x.type && swap ? { over: !x.over } : {});
      if (!like) return out;
      const at = (/** @type {number[]} */ p) => [flip === 'side' ? p[0] : w - p[0], flip === 'hand' ? p[1] : 2 * mid - p[1]]; const span = swap ? num(like.width) || w : 0;
      return Object.assign(out, { like: Object.assign({}, like, { at: at([like.at[0] + span * Math.cos(like.angle), like.at[1] + span * Math.sin(like.angle)]), angle: flip === 'side' ? Math.PI - like.angle : flip === 'hand' ? -like.angle : like.angle + Math.PI, operation: other(like.operation), symbol: like.symbol && like.symbol.map((/** @type {number[][]} */ l) => l.map(at)) }) });
    }
    /** How far along a curved wall an opening lies that `go` has taken from its place there; null when its middle is no longer in the wall. @param {any} bow data/wall-follow's @param {number} low @param {number} high
     * @param {any} x a create_opening step @param {(p: number[]) => number[]} go @returns {number|null} */
    function slidIn(bow, low, high, x, go) {
      const { center: c, radius: r, from, turn } = bow; const sign = turn < 0 ? -1 : 1; const whole = 2 * Math.PI; const half = num(x.width) / 2 || 0.45; const a = from + sign * (num(x.offset) + half) / r;
      const q = go([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); const d = [q[0] - c[0], q[1] - c[1]]; if (Math.abs(Math.hypot(d[0], d[1]) - r) > Math.max(-low, high, 0.05)) return null;
      let run = (((Math.atan2(d[1], d[0]) - from) * sign) % whole + whole) % whole; if (run > Math.PI + Math.abs(turn) / 2) run -= whole; const offset = tidy(run * r - half);
      return offset < -1e-3 || offset + 2 * half > r * Math.abs(turn) + 1e-3 ? null : offset;
    }

    /**
     * @param {any[]} ops a change set's steps
     * @param {Array<{ref: string, name?: string|null, predefined?: string|null, blocks?: any[]|null}>} [types] the file's own types, with what they are drawn by when it is read (data/type-pieces)
     * @param {any} [plan] the storey as data/ifc-step reads it, whose elements the copies are made of @param {any[]} [others] the plans of the other storeys
     * @returns {any[]}
     */
    function settled(ops, types = [], plan = null, others = []) {
      /** @type {any[]} */ const out = []; const where = new Map(); const made = new Map(); const sources = new Map();
      const keep = (/** @type {any} */ op) => { if (op.ref) where.set(String(op.ref), out.length); out.push(op); };
      const change = (/** @type {any} */ ids, /** @type {(op: any) => any} */ fn) => { for (const id of ids || []) { const i = where.get(String(id)); if (i !== undefined && out[i]) out[i] = fn(out[i]); } };
      const steps = arcs.flat(many.each(ops));
      /** An opening put along its wall by `go`; as it is when the wall is among those moved, or not one drawn here. @param {any} x @param {any[]} ids @param {(p: number[]) => number[]} go @param {number} dz */
      const slid = (x, ids, go, dz) => {
        const w = out[/** @type {number} */ (where.get(String(x.wall_id)))]; if (!w || !Array.isArray(w.start) || !Array.isArray(w.end) || ids.some((id) => where.get(String(id)) === where.get(String(x.wall_id)))) return x;
        if (w.through) { const bow = arcs.circle(w.start, w.through, w.end); const half = num(w.thickness) / 2; const offset = bow ? slidIn(bow, -half, half, x, go) : null; return offset === null ? x : Object.assign({}, x, { offset }, dz ? { sill: tidy(num(x.sill) + dz) } : {}); }
        const u = [w.end[0] - w.start[0], w.end[1] - w.start[1]]; const l = Math.hypot(u[0], u[1]) || 1; const q = go(w.start);
        return Object.assign({}, x, { offset: tidy(num(x.offset) + ((q[0] - w.start[0]) * u[0] + (q[1] - w.start[1]) * u[1]) / l) }, dz ? { sill: tidy(num(x.sill) + dz) } : {});
      };
      /** Copies of elements put by `go`, their rotation by `turn`. @param {any[]} ids @param {any[]} refs @param {(p: number[]) => number[]} go @param {(deg: number) => number} turn @param {number} dz @param {any} storey */
      const copies = (ids, refs, go, turn, dz, storey) => (ids || []).forEach((id, i) => {
        const one = out[/** @type {number} */ (where.get(String(id)))]; if (!one || !refs[i]) return;
        // An opening with its door goes along the wall it stands in (P-2014).
        if (one.tool === 'create_opening') { const host = out[/** @type {number} */ (where.get(String(one.wall_id)))]; if ((!turn(0) || (host && host.through)) && storey === null) { const next = slid(one, ids, go, dz); if (next !== one) keep(Object.assign(next, { ref: refs[i] })); } return; }
        if (!/^create_(wall|slab|element)$/.test(one.tool)) return;
        const next = Object.assign(placed(one, go, turn, dz), { ref: refs[i], refs: null }, storey === null ? (one.seed && !one.away ? { here: true } : {}) : { storey, here: undefined, away: undefined }); if (!next.away) delete next.seed; keep(next);
        // A wall's openings go with it, with their doors and windows; one copied by its own id too has that copy's ref (P-2059).
        if (one.tool === 'create_wall') out.slice().forEach((x, at) => {
          if (!x || x.tool !== 'create_opening' || out[/** @type {number} */ (where.get(String(x.wall_id)))] !== one) return;
          const own = ids.findIndex((y) => where.get(String(y)) === at); const hole = Object.assign({}, x, { ref: own < 0 ? null : refs[own], refs: null, wall_id: String(refs[i]) }); delete hole.names; delete hole.guid; if (!next.away) delete hole.seed; keep(hole);
        });
      });
      // What lies on another storey is seen here only when a step copies it to storeys it names (P-2063).
      const from = !steps.some((op) => op && /^(copy|array)_elements$/.test(op.tool)) ? [] : [plan].concat(steps.some((op) => op && op.storeys) ? others.filter((x) => x !== plan) : []).filter(Boolean);
      for (const x of from.flatMap((at) => (at === plan ? seedsOf(at) : seedsOf(at).map((y) => Object.assign(y, { away: true }))))) { for (const name of x.names || [x.guid]) if (name) where.set(name, out.length); keep(x); }
      // The parts of the assemblies: those the file has, unless the whole is drawn itself (a roof, a curtain wall), and those the steps make and copy.
      /** @type {Map<string, string[]>} */ const parts = new Map(); for (const at of from) for (const x of (at.axes || []).concat(at.outlines || [])) if (given(x.whole) && !where.has(String(x.whole))) { const own = parts.get(String(x.whole)) || []; if (!own.includes(String(x.id))) parts.set(String(x.whole), own.concat(String(x.id))); }
      const opened = (/** @type {any} */ op) => {
        if (!parts.size || !Array.isArray(op.ids) || op.tool === 'create_assembly' || !op.ids.some((/** @type {any} */ id) => parts.has(String(id)))) return op;
        const whole = (/** @type {any} */ id) => [id].concat(parts.get(String(id)) || []); const out = Object.assign({}, op, { ids: op.ids.flatMap(whole) }); if (!Array.isArray(op.refs)) return out;
        out.refs = op.refs.flatMap((/** @type {any} */ ref, /** @type {number} */ i) => { const own = whole(op.ids[i % op.ids.length]).slice(1).map((_x, k) => `${ref}/${k + 1}`); if (own.length) parts.set(String(ref), own); return [ref].concat(own); });
        return out;
      };
      for (const step of steps) {
        if (!step) continue;
        const op = opened(step); if (op.tool === 'create_assembly' && op.ref && Array.isArray(op.ids)) parts.set(String(op.ref), op.ids.flatMap((/** @type {any} */ id) => [String(id)].concat(parts.get(String(id)) || [])));
        if (op.tool === 'transform_elements') change(op.ids, (x) => { const go = (/** @type {number[]} */ p) => [p[0] + num(op.dx), p[1] + num(op.dy), ...p.slice(2)]; return x.tool === 'create_opening' ? slid(x, op.ids, go, num(op.dz)) : placed(x, go, (a) => a, num(op.dz)); });
        else if (op.tool === 'rotate_elements' && Array.isArray(op.about)) change(op.ids, (x) => placed(x, turner(num(op.angle), op.about), (a) => (a + num(op.angle)) % 360, 0));
        else if (op.tool === 'mirror_elements' && Array.isArray(op.start) && Array.isArray(op.end)) {
          const [a, b] = [op.start, op.end]; const way = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; const back = turner(way, a); const to = turner(-way, a);
          change(op.ids, (x) => placed(x, (p) => { const q = to(p); return back([q[0], 2 * a[1] - q[1], ...q.slice(2)]); }, (r) => (2 * way - r) % 360, 0));
          // The core draws a mirrored wall from the image of its end, and its openings go with it, a door hung on the other side (P-2064).
          for (const at of new Set((op.ids || []).map((/** @type {any} */ id) => where.get(String(id))))) {
            const w = at === undefined ? null : out[at]; if (!w || w.tool !== 'create_wall') continue;
            const arc = w.through ? arcs.circle(w.start, w.through, w.end) : null; const l = arc ? arc.radius * Math.abs(arc.turn) : Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]); out.forEach((x, i) => { if (x && x.tool === 'create_opening' && where.get(String(x.wall_id)) === at) out[i] = overturned(x, l); });
            out[at] = Object.assign({}, w, { start: w.end, end: w.start });
          }
        // A row placed along a line stands where the line has it, which only the core reckons (P-2189).
        } else if (op.tool === 'delete_elements' || (op.tool === 'place_along' && (op.ids || []).length > 1)) change(op.ids, () => null);
        else if (op.tool === 'edit_element' && where.has(String(op.id))) change([op.id], (x) => edited(x, op));
        else if (op.tool === 'move_opening') change([op.id], (x) => { const to = op.wall_id !== null && op.wall_id !== undefined ? out[/** @type {number} */ (where.get(String(op.wall_id)))] : null; return x.tool !== 'create_opening' ? x : Object.assign(edited(x, op), to ? { wall_id: String(to.ref) } : op.wall_id ? { wall_id: String(op.wall_id) } : {}); });
        else if (op.tool === 'flip_fill') for (const at of new Set((op.ids || []).map((/** @type {any} */ id) => where.get(String(id))))) { const x = at === undefined ? null : out[at]; if (x && x.tool === 'create_opening') out[at] = flipped(x, op.flip); }
        else if (op.tool === 'copy_elements' && Array.isArray(op.refs)) {
          const go = op.about ? turner(num(op.angle), op.about) : (/** @type {number[]} */ p) => p; const turn = (/** @type {number} */ a) => (a + (op.about ? num(op.angle) : 0)) % 360;
          (op.storeys || [null]).forEach((/** @type {any} */ storey, /** @type {number} */ k) => copies(op.ids, op.refs.slice(k * op.ids.length), (p) => { const q = go(p); return [q[0] + num(op.dx), q[1] + num(op.dy), ...q.slice(2)]; }, turn, num(op.dz), storey));
        } else if (op.tool === 'array_elements' && Array.isArray(op.refs)) {
          for (let k = 1; k < num(op.count); k++) copies(op.ids, op.refs.slice((k - 1) * op.ids.length), (p) => [p[0] + k * num(op.dx), p[1] + k * num(op.dy), ...p.slice(2)], (a) => a, k * num(op.dz), null);
        } else if (op.tool === 'define_type_from_element' && made.has(String(op.id))) sources.set(String(op.ref), made.get(String(op.id)));
        // A type of a whole that the steps make (P-2635): what is set out of it is drawn part by part.
        else if (op.tool === 'define_type_from_element' && parts.has(String(op.id))) {
          const own = /** @type {string[]} */ (parts.get(String(op.id))).map((id) => out[/** @type {number} */ (where.get(id))]).filter((x) => x && x.tool === 'create_element' && !x.seed); const got = own.length ? pieces.wholeOf(own) : null; if (got) sources.set(String(op.ref), { blocks: got.blocks });
        } else if (op.tool === 'create_element' && blocksFor(op)) { const list = pieces.stepsOf(op, /** @type {any[]} */ (blocksFor(op))); for (const x of list) keep(x); if (op.ref) parts.set(String(op.ref), list.map((x) => String(x.ref))); }
        else if (op.tool === 'create_element') { const full = shaped(op); made.set(String(op.ref), full); keep(full); } else if (/^create_/.test(op.tool)) keep(op);
        if (op.tool === 'set_attributes') for (const x of op.items || []) if (x.name) change([x.id], (y) => (y.ifc_class === 'IfcSpace' ? Object.assign({}, y, { name: x.name }) : y));
        if (!/^create_/.test(op.tool)) out.push(step);
      }
      return out.filter((op) => op && !op.seed);

      /** A step with the measures a later one gives what it makes; a wall lengthened leaves its openings where they are, as the core does. @param {any} x @param {any} op */
      function edited(x, op) {
        const next = Object.assign({}, x);
        for (const k of ['start', 'end', 'through', 'thickness', 'height', 'outline', 'offset', 'width', 'sill', 'type']) if (op[k] !== undefined && op[k] !== null) next[k] = op[k];
        if (x.tool === 'create_roof') {
          for (const k of ['pitch', 'lower_pitch', 'break', 'overhang', 'base', 'pitches']) if (op[k] !== undefined && op[k] !== null) next[k] = op[k];
          // Another outline keeps the ridge's way, and a pitch per side makes a hip roof; one pitch on all sides takes them away.
          const way = Array.isArray(op.outline) ? wayOf(x) : null; if (way !== null) Object.assign(next, { direction: way, ridge: null });
          if (Array.isArray(op.pitches)) Object.assign(next, { shape: 'hip', direction: null, ridge: null }); else if (x.pitches && (op.pitch || op.outline)) delete next.pitches;
        }
        if (op.type) delete next.over;
        // Bent or made straight, a wall has its openings at the same share of its length.
        const bent = (/** @type {any} */ w) => (w.through ? arcs.circle(w.start, w.through, w.end) : null); const long = (/** @type {any} */ w, /** @type {any} */ c) => (c ? c.radius * Math.abs(c.turn) : Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]));
        if (x.tool === 'create_wall' && (op.straight ? x.through : op.through && !x.through)) {
          const k = long(next, op.straight ? null : bent(next)) / (long(x, bent(x)) || 1);
          out.forEach((o, i) => { if (o && o.tool === 'create_opening' && String(o.wall_id) === String(x.ref)) { const half = num(o.width) / 2 || 0.45; out[i] = Object.assign({}, o, { offset: tidy((num(o.offset) + half) * k - half) }); } });
        }
        // A curved wall given other ends keeps its form, turned and scaled over them; its openings keep their distance along it.
        if (x.tool === 'create_wall' && op.straight) delete next.through;
        else if (x.through && !op.through && (op.start || op.end)) {
          const [p, q, m] = [[x.start, x.end], [next.start, next.end], [x.start, x.through]].map(([a, b]) => [b[0] - a[0], b[1] - a[1]]); const l = p[0] * p[0] + p[1] * p[1] || 1; const k = [(p[0] * q[0] + p[1] * q[1]) / l, (p[0] * q[1] - p[1] * q[0]) / l];
          next.through = [tidy(next.start[0] + k[0] * m[0] - k[1] * m[1]), tidy(next.start[1] + k[1] * m[0] + k[0] * m[1])];
        }
        if (x.tool === 'create_wall' && !x.through && !next.through && Array.isArray(op.start) && Array.isArray(x.start) && Array.isArray(x.end)) {
          const way = (/** @type {any} */ w) => { const d = [w.end[0] - w.start[0], w.end[1] - w.start[1]]; const l = Math.hypot(d[0], d[1]) || 1; return [d[0] / l, d[1] / l]; };
          const [u, v] = [way(x), way(next)];
          if (Math.abs(u[0] * v[1] - u[1] * v[0]) < 1e-6 && u[0] * v[0] + u[1] * v[1] > 0) {
            const by = (next.start[0] - x.start[0]) * u[0] + (next.start[1] - x.start[1]) * u[1];
            out.forEach((o, i) => { if (o && o.tool === 'create_opening' && String(o.wall_id) === String(x.ref)) out[i] = Object.assign({}, o, { offset: tidy(num(o.offset) - by) }); });
          }
        }
        return next;
      }

      /** What the type of an element placed without a shape is drawn by, or null. @param {any} op @returns {any[]|null} */
      function blocksFor(op) {
        if (op.shape || !op.type || !Array.isArray(op.at) || !op.ref) return null;
        const from = sources.get(String(op.type)); const got = from ? from.blocks : (types.find((x) => String(x.ref) === String(op.type) && x.blocks) || {}).blocks; return got && got.length ? got : null;
      }
      /** An element whose shape its type has, with that shape in its place. @param {any} op */
      function shaped(op) {
        if (op.shape || !op.type || !Array.isArray(op.at)) return op;
        const from = sources.get(String(op.type)); const type = from ? null : types.find((x) => String(x.ref) === String(op.type)); const size = type ? sizeOf(type.name) : null;
        const kind = op.predefined_type || (from && from.predefined_type) || (type && type.predefined) || null;
        let shape = from ? from.shape : null;
        // A toilet's own origin is the middle of its back, every other piece's its middle.
        if (!shape && size) { const [w, d, high] = size; const y = kind === 'TOILETPAN' ? 0 : -d / 2; shape = { profile: 'polygon', outline: [[-w / 2, y], [w / 2, y], [w / 2, y + d], [-w / 2, y + d]], depth: high, along: 'z' }; }
        if (!shape || shape.path) return op;
        if (shape.profile !== 'polygon') return Object.assign({}, op, { shape, predefined_type: kind });
        const turn = turner(num(op.rotation), [0, 0]);
        return Object.assign({}, op, { shape: Object.assign({}, shape, { outline: shape.outline.map((/** @type {number[]} */ p) => { const q = turn(p); return [tidy(q[0] + op.at[0]), tidy(q[1] + op.at[1])]; }) }), at: null, predefined_type: kind });
      }
    }
    /** The step's ref that is only tried, never one of a change set. */ const TRIED = 'type-tried';
    /**
     * What a type is drawn by at its own origin, unturned: from the steps that make what it was made of, or from what the file's types say.
     * @param {any[]} ops @param {any[]} types @param {{ref: string, cls: string}} type @returns {any[]} data/type-pieces' blocks
     */
    function blocksOfType(ops, types, type) {
      const made = settled((ops || []).concat([{ tool: 'create_element', ref: TRIED, storey: null, ifc_class: type.cls, name: '', type: type.ref, at: [0, 0], z: 0, rotation: 0, shape: null }]), types)
        .filter((/** @type {any} */ op) => String(op.ref || '').split('/')[0] === TRIED && op.shape);
      if (made.length === 1 && made[0].ref === TRIED) { const one = pieces.wholeOf(made); return one ? one.blocks : []; }
      return made.map((/** @type {any} */ op) => ({ ring: op.shape.outline, low: num(op.z), high: num(op.z) + num(op.shape.depth), cls: op.ifc_class, name: op.name }));
    }
    /** How high over its storey what a step makes has its origin; an assembly at its first part's. @param {any[]} ops @param {any} id @returns {number} */
    function heightOf(ops, id) {
      const all = many.each(ops || []); let ref = String(id);
      for (let steps = 0; steps < 64; steps++) { const op = all.find((/** @type {any} */ x) => x && String(x.ref) === ref); if (!op || op.tool !== 'create_assembly' || !(op.ids || []).length) break; ref = String(op.ids[0]); }
      const one = settled(ops || []).find((/** @type {any} */ x) => String(x.ref) === ref); return one ? num(one.z) : 0;
    }
    return { settled, blocksOfType, heightOf, sizeOf, overturned, flipped, slidIn };
  });
})();
