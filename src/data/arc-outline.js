// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Outlines with true arcs, as the core writes them since catalogue 1.73.0: a corner is [x, y], or [x, y, tx, ty] when the side to the
 * next corner is an arc by the point (tx, ty). What only reads an outline (a drawing, an area, what lies beside it) takes it in
 * straight pieces (`chords`, `flat` for a change set's steps); what changes one keeps the arcs (`mapped`). Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/arc-outline', [], () => {
    /** The most a straight piece of an arc turns. */
    const STEP = Math.PI / 36;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 || 0;
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const isArc = (/** @type {any} */ p) => Array.isArray(p) && p.length === 4;
    const curved = (/** @type {any} */ ring) => Array.isArray(ring) && ring.some(isArc);
    /** The points of the arc from a by b to c, both ends with them; only the ends when the three lie on a line. @param {number[]} a @param {number[]} b @param {number[]} c @param {number} [step] @returns {number[][]} */
    function points(a, b, c, step = STEP) {
      const o = circle(a, b, c); if (!o) return [a.slice(0, 2), c.slice(0, 2)];
      const { center: m, radius: r, from, turn } = o; const n = Math.max(2, Math.ceil(Math.abs(turn) / step - 1e-3));
      return Array.from({ length: n + 1 }, (_x, i) => (i === 0 ? a.slice(0, 2) : i === n ? c.slice(0, 2) : [tidy(m[0] + r * Math.cos(from + turn * i / n)), tidy(m[1] + r * Math.sin(from + turn * i / n))]));
    }
    /** The circle of the arc from a by b to c: where it begins and how far it turns, in radians, more than nothing counter-clockwise; null for three on a line. @param {number[]} a @param {number[]} b @param {number[]} c @returns {{center: number[], radius: number, from: number, turn: number}|null} */
    function circle(a, b, c) {
      // Counted from a, so that a map's large coordinates keep the millimetres.
      const [u, v] = [b, c].map((p) => [p[0] - a[0], p[1] - a[1]]); const d = 2 * (u[0] * v[1] - u[1] * v[0]); if (Math.abs(d) < 1e-9) return null;
      const [p2, q2] = [u, v].map((p) => p[0] * p[0] + p[1] * p[1]); const m = [a[0] + (p2 * v[1] - q2 * u[1]) / d, a[1] + (q2 * u[0] - p2 * v[0]) / d];
      const r = far(a, m); const at = (/** @type {number[]} */ p) => Math.atan2(p[1] - m[1], p[0] - m[0]); const from = at(a); const whole = 2 * Math.PI;
      const on = (/** @type {number} */ v) => ((v - from) % whole + whole) % whole; const end = on(at(c)); const turn = on(at(b)) <= end ? end : end - whole;
      return { center: m, radius: r, from, turn };
    }
    /** An outline in straight pieces; the same one when it has no arcs. @param {number[][]} ring @param {boolean} [closed] the last corner goes on to the first @returns {number[][]} */
    function chords(ring, closed = true) {
      if (!curved(ring)) return ring;
      return ring.flatMap((p, i) => { const q = ring[i + 1] || (closed ? ring[0] : null); return isArc(p) && q ? points(p, [p[2], p[3]], q).slice(0, -1) : [p.slice(0, 2)]; });
    }
    /** An outline with every point put by f, its arcs' too. @param {number[][]} ring @param {(p: number[]) => number[]} f @returns {number[][]} */
    const mapped = (ring, f) => ring.map((p) => (isArc(p) ? f(p.slice(0, 2)).slice(0, 2).concat(f(p.slice(2)).slice(0, 2)) : f(p)));
    /** How far to the left the arc from a corner lies from the straight side to the next, at its middle; 0 for a straight side. @param {number[]} p @param {number[]} q */
    function height(p, q) {
      if (!isArc(p)) return 0;
      const line = points(p, [p[2], p[3]], q, 1e-3); const l = far(p, q) || 1; const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const m = line[Math.floor(line.length / 2)]; const h = u[0] * (m[1] - p[1]) - u[1] * (m[0] - p[0]);
      return line.length < 3 ? 0 : Math.round(h * 1e4) / 1e4 || 0;
    }
    /** A corner whose side to the next bends out h metres to the left at its middle; a straight one for 0. @param {number[]} p @param {number[]} q @param {number} h @returns {number[]} */
    function bent(p, q, h) {
      const l = far(p, q); if (!h || !l) return p.slice(0, 2);
      return [p[0], p[1], tidy((p[0] + q[0]) / 2 - (q[1] - p[1]) / l * h), tidy((p[1] + q[1]) / 2 + (q[0] - p[0]) / l * h)];
    }
    /** A change set's steps with their outlines in straight pieces, for what only reads them; `arcs` tells that they had some; the steps given are left as they are. @param {any[]} ops @returns {any[]} */
    const flat = (ops) => (ops || []).map((op) => (op && (curved(op.outline) || (op.further_outlines || []).some(curved)) ? Object.assign({}, op, { outline: chords(op.outline), arcs: true }, op.further_outlines ? { further_outlines: op.further_outlines.map((/** @type {number[][]} */ r) => chords(r)) } : {})
      : op && /property_line$/.test(op.tool) && curved(op.points) ? Object.assign({}, op, { points: chords(op.points, false), arcs: true })
      : op && Array.isArray(op.rooms) && op.rooms.some((/** @type {any} */ r) => r && curved(r.outline)) ? Object.assign({}, op, { rooms: op.rooms.map((/** @type {any} */ r) => (r && curved(r.outline) ? Object.assign({}, r, { outline: chords(r.outline) }) : r)), arcs: true })
      : op && op.shape && curved(op.shape.outline) ? Object.assign({}, op, { shape: Object.assign({}, op.shape, { outline: chords(op.shape.outline) }), arcs: true }) : op));
    return { STEP, isArc, curved, circle, points, chords, mapped, height, bent, flat };
  });
})();
