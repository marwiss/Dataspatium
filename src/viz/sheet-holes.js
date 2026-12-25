// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The holes in a storey's walls as a drawing measures them (P-2561): each hole from its own form, never from the door or the window in it, whose
 * placement may lie at a corner, in the middle or anywhere else. Points lie in the storey's plane, in metres. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-holes', ['viz/plan-marks'], (marks) => {
    /** The ends of a hole along its wall's line, or along a way given for a wall that has no straight line. @param {any} hole @param {any} line @returns {number[][]} */
    function endsOf(hole, line) {
      const s = hole.ring.map((/** @type {number[]} */ p) => (p[0] - line.o[0]) * line.u[0] + (p[1] - line.o[1]) * line.u[1]);
      return [Math.min(...s), Math.max(...s)].map((k) => [line.o[0] + line.u[0] * k, line.o[1] + line.u[1] * k]);
    }
    /**
     * Every hole of a storey's plan, of the walls that go on into it too, with its ends along its wall.
     * @param {any} step a storey of data/ifc-step's plan @returns {Map<number, {id: number, wall: number, low: number, high: number, ends: number[][]|null, ring: number[][]}>} `ends` null in a wall without a straight line
     */
    function of(step) {
      const out = new Map(); if (!step) return out;
      const axes = new Map((step.axes || []).map((/** @type {any} */ x) => [x.id, x])); const outlines = new Map((step.outlines || []).map((/** @type {any} */ x) => [x.id, x]));
      const put = (/** @type {any} */ v, /** @type {any} */ axis, /** @type {any} */ rings) => {
        if (!v.ring || v.ring.length < 3 || out.has(v.id)) return;
        const line = axis && (axis.bent || axis.arc || axis.pts.length > 2) ? null : marks.lineOf(axis ? axis.pts : null, rings ? rings[0] : null);
        out.set(v.id, { id: v.id, wall: v.wall, low: v.low, high: v.high, ring: v.ring, ends: line ? endsOf(v, line) : null });
      };
      for (const v of step.voids || []) put(v, axes.get(v.wall), (outlines.get(v.wall) || {}).rings);
      for (const x of step.further || []) for (const v of x.voids || []) put(v, x.axis, x.rings);
      return out;
    }
    /**
     * The holes the plan's cut goes through that stand open in what is shown: without a door, a window or a piece of wall in them.
     * @param {any} step @param {(id: number) => boolean} shown @returns {number[][][]} their ends
     */
    function open(step, shown) {
      const closed = new Set(); if (!step) return [];
      for (const f of (step.fills || []).concat(step.furtherFills || [])) if (f.void && shown(f.id)) closed.add(f.void);
      for (const x of (step.outlines || []).concat(step.axes || [])) if (x.inVoid && shown(x.id)) closed.add(x.inVoid);
      return [...of(step).values()].filter((x) => x.ends && marks.isCut(x) && !closed.has(x.id) && shown(x.wall)).map((x) => /** @type {number[][]} */ (x.ends));
    }
    return { of, open, endsOf };
  });
})();
