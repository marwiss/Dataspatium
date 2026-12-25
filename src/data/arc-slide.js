// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Doors, windows and openings in a curved wall (P-2562): one that is moved or copied goes along the wall's arc and turns with it. The core
 * lays such a move on the arc since 1.130.0 and refuses one whose middle leaves the wall; a hand points less exactly, so here the move is made as
 * move_opening, as far along the arc as the point lies. Here is where along the arc a move goes, the steps, and how the plan shows what move_opening and edit_element have done in such a
 * wall. Points lie in the storey's plane, in metres. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/arc-slide', ['data/plan-moves'], (moves) => {
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const given = (/** @type {any} */ v) => v !== undefined && v !== null;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    /** The middle of an opening on the wall's line. @param {any} bow @param {number} offset @param {number} width */
    const middleAt = (bow, offset, width) => { const a = bow.from + (bow.turn < 0 ? -1 : 1) * (offset + width / 2) / bow.radius; return [bow.center[0] + bow.radius * Math.cos(a), bow.center[1] + bow.radius * Math.sin(a)]; };
    /** The offset of an opening whose middle is brought as far along the arc as a point lies; null past the wall's ends. @param {any} bow @param {number} width @param {number[]} p @returns {number|null} */
    function offsetAt(bow, width, p) {
      const sign = bow.turn < 0 ? -1 : 1; const whole = 2 * Math.PI;
      let run = (((Math.atan2(p[1] - bow.center[1], p[0] - bow.center[0]) - bow.from) * sign) % whole + whole) % whole; if (run > Math.PI + Math.abs(bow.turn) / 2) run -= whole;
      const offset = tidy(run * bow.radius - width / 2); return offset < -1e-3 || offset + width > bow.radius * Math.abs(bow.turn) + 1e-3 ? null : offset;
    }

    // ---- the steps ----------------------------------------------------------------------------------------------
    /**
     * Where a door, a window or an opening stands in a curved wall now; null when it stands in no such wall.
     * @param {any} id @param {{plans: () => Array<{names: string[], plan: any}>, ops: () => any[]}} kit ops: the steps the plans do not have
     */
    function placeOf(id, kit) {
      const follow = D.require('data/wall-follow'); const ops = kit.ops();
      for (const { plan, names } of kit.plans()) {
        const walls = follow.wallsOf(plan, ops, (/** @type {any} */ op) => !given(op.storey) || names.includes(op.storey));
        for (const w of walls) { const x = w.bow && !w.gone && w.opens.find((/** @type {any} */ o) => o.ref && String(o.ref) === String(id)); if (x) return { wall: w, offset: num(x.offset), width: num(x.width) || 0.9, sill: num(x.sill), height: num(x.height) }; }
        const hole = plan ? moves.holeOf(plan, id) : null; if (!hole) continue;
        const gone = /** @type {any[]} */ (ops.length ? D.require('ai/many-steps').each(ops) : []).filter((/** @type {any} */ op) => op && op.tool === 'move_opening' && given(op.wall_id) && [hole.id, ...hole.fills.flatMap((/** @type {any} */ f) => [f.id, f.guid])].some((k) => String(k) === String(op.id))).pop();
        const at = gone ? String(gone.wall_id) : String(hole.wall); const w = walls.find((/** @type {any} */ x) => String(x.id) === at || (x.guid && x.guid === at)); if (!w || !w.bow || w.gone) return null;
        const own = walls.find((/** @type {any} */ x) => String(x.id) === String(hole.wall)); if (!own || !own.from) return null;
        const slid = own.slid && own.slid.get(hole.id); const first = own.first ? moves.along(hole, Object.assign({}, own, { bow: own.first })).at : null;
        const offset = gone && given(gone.offset) ? num(gone.offset) : slid ? slid.offset : first ? first.offset : null; if (offset === null) return null;
        return { wall: w, offset, width: first ? first.width : num(hole.fills.length ? hole.fills[0].width : 0) || 0.9, sill: slid ? slid.sill : hole.cut ? hole.cut.low : 0, height: hole.cut ? hole.cut.high - hole.cut.low : 0 };
      }
      return null;
    }
    /**
     * The steps in place of a move or a copy that takes openings of curved walls straight; null when it takes none. Several in a row are refused: the row is straight.
     * @param {string} name @param {any} args @param {any} kit placeOf's @returns {{steps: any[]}|{error: string}|null}
     */
    function stepsFor(name, args, kit) {
      if (name === 'array_elements') return ((args && args.ids) || []).some((/** @type {any} */ id) => { const at = placeOf(id, kit); return at && !args.ids.some((/** @type {any} */ x) => String(x) === String(at.wall.id) || (at.wall.guid && String(x) === at.wall.guid)); }) ? { error: 'array' } : null;
      if (!/^(transform|copy)_elements$/.test(name) || !args || args.angle || num(args.dz) || (args.storeys && args.storeys.length) || !(num(args.dx) || num(args.dy))) return null;
      const ids = args.ids || []; const named = new Set(ids.map(String)); const found = /** @type {any[]} */ ([]); const rest = /** @type {any[]} */ ([]);
      for (const id of ids) { const at = placeOf(id, kit); if (at && !named.has(String(at.wall.id)) && !(at.wall.guid && named.has(at.wall.guid))) found.push({ id, at }); else rest.push(id); }
      if (!found.length) return null;
      for (const x of found) { const p = middleAt(x.at.wall.bow, x.at.offset, x.at.width); x.to = offsetAt(x.at.wall.bow, x.at.width, [p[0] + num(args.dx), p[1] + num(args.dy)]); if (x.to === null) return { error: 'outside' }; }
      const steps = /** @type {any[]} */ (rest.length ? [{ tool: name, args: Object.assign({}, args, { ids: rest }) }] : []); let made = /** @type {any[]|null} */ (null);
      const seat = (/** @type {any} */ x, /** @type {any} */ id) => ({ id, wall_id: String(x.at.wall.id), offset: x.to, sill: null }); const was = (/** @type {any} */ x) => ({ offset: x.at.offset, width: x.at.width, sill: x.at.sill, height: x.at.height });
      if (name === 'transform_elements') return { steps: steps.concat(found.map((x) => ({ tool: 'move_opening', args: seat(x, x.id), was: was(x) }))) };
      steps.push({ tool: name, args: Object.assign({}, args, { ids: found.map((x) => x.id), dx: 0, dy: 0 }), was: { apart: found.every((x) => Math.abs(x.to - x.at.offset) >= x.at.width - 1e-6) } });
      return { steps: steps.concat(found.map((x, i) => ({ tool: 'move_opening', args: (/** @type {any[]} */ _refs, /** @type {any[]} */ copies) => { made = made || copies.slice(); return seat(x, made[i]); } }))) };
    }

    // ---- the plan -----------------------------------------------------------------------------------------------
    /** What a step does to an opening of the file in a curved wall, kept on the wall as `slid`. @param {any} op @param {any} plan @param {Map<string, any>} by the walls by their ids and GlobalIds */
    function take(op, plan, by) {
      if (!plan || !/^(edit_element|move_opening)$/.test(op.tool) || (!given(op.offset) && !given(op.sill)) || by.has(String(op.id))) return;
      const hole = moves.holeOf(plan, op.id); const w = hole && by.get(String(hole.wall)); if (!w || !w.first || (op.tool === 'move_opening' && given(op.wall_id) && by.get(String(op.wall_id)) !== w)) return;
      const slid = w.slid || (w.slid = new Map()); let x = slid.get(hole.id);
      if (!x) { const { at } = moves.along(hole, Object.assign({}, w, { bow: w.first })); x = { hole, was: at.offset, low: at.sill, offset: at.offset, sill: at.sill }; slid.set(hole.id, x); }
      if (given(op.offset)) x.offset = num(op.offset); if (given(op.sill)) x.sill = num(op.sill);
    }
    /** The turn about the arc's middle that brings what was moved along its wall there, as [cos, sin, x, y], and how much higher it stands; none for a wall that is itself changed. @param {any[]} walls @returns {Array<{x: any, m: number[], angle: number, up: number}>} */
    function turns(walls) {
      return walls.filter((w) => w.slid && w.first && !w.gone && !w.odd && !w.redraw && !w.over && w.carry.every((/** @type {number} */ v, /** @type {number} */ i) => Math.abs(v - (i ? 0 : 1)) < 1e-9)).flatMap((w) => [...w.slid.values()].map((x) => {
        const a = (w.first.turn < 0 ? -1 : 1) * (x.offset - x.was) / w.first.radius; const [c, s] = [Math.cos(a), Math.sin(a)]; const o = w.first.center;
        return { x, m: [c, s, o[0] - c * o[0] + s * o[1], o[1] - s * o[0] - c * o[1]], angle: a, up: x.sill - x.low };
      }));
    }
    /** The plan's openings, doors and windows that have gone along their curved walls, as they now lie. @param {any} plan @param {any[]} walls @returns {{voids: any[], fills: any[], outlines: any[]}} */
    function placed(plan, walls) {
      const out = { voids: /** @type {any[]} */ ([]), fills: /** @type {any[]} */ ([]), outlines: /** @type {any[]} */ ([]) };
      for (const { x, m, angle, up } of turns(walls)) {
        const at = (/** @type {number[]} */ p) => [tidy(m[0] * p[0] - m[1] * p[1] + m[2]), tidy(m[1] * p[0] + m[0] * p[1] + m[3])]; const ids = new Set(x.hole.fills.map((/** @type {any} */ f) => f.id));
        if (x.hole.cut) out.voids.push(Object.assign({}, x.hole.cut, { ring: x.hole.cut.ring.map(at), low: x.hole.cut.low + up, high: x.hole.cut.high + up }));
        for (const f of x.hole.fills) out.fills.push(Object.assign({}, f, { origin: at(f.origin), angle: num(f.angle) + angle }, f.symbol ? { symbol: f.symbol.map((/** @type {number[][]} */ l) => l.map(at)) } : {}));
        for (const o of plan.outlines || []) if (ids.has(o.id) || (o.inVoid && o.inVoid === x.hole.id)) out.outlines.push(Object.assign({}, o, { rings: o.rings.map((/** @type {number[][]} */ r) => r.map(at)) }));
      }
      return out;
    }
    return { offsetAt, middleAt, placeOf, stepsFor, take, turns, placed };
  });
})();
