// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a road's crossfall and width change along its line (core 1.109.0's set_line_events): the value at a distance, and the edge the
 * widths of a side give. An event is {kind: superelevation | width, distance, side: LEFT | RIGHT | BOTH, value, transition}, as an
 * IfcReferent SUPERELEVATIONEVENT or WIDTHEVENT says it: value the crossfall as a ratio, positive where the road rises to the left, or
 * metres from the line, and transition the way there from the event before: LINEAR, CONST or none said. Also where a saved curve at
 * distances from a line lies (IfcOffsetCurveByDistances). Pure functions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/line-events', [], () => {
    const KINDS = ['superelevation', 'width'];
    /** The events of a kind that hold for a side, in order. @param {any[]} events @param {string} kind @param {string} side */
    const rowsOf = (events, kind, side) => events.filter((x) => x.kind === kind && (x.side === side || x.side === 'BOTH') && Number.isFinite(x.distance) && Number.isFinite(x.value)).sort((a, b) => a.distance - b.distance);
    /** The value at a distance: before the first event and after the last it stays. @param {any[]} rows @param {number} d */
    function at(rows, d) {
      const i = rows.findIndex((x) => x.distance > d);
      if (i < 0) return rows[rows.length - 1].value;
      if (!i) return rows[0].value;
      const [a, b] = [rows[i - 1], rows[i]];
      return b.transition === 'LINEAR' ? a.value + (b.value - a.value) * (d - a.distance) / (b.distance - a.distance) : a.value;
    }
    /** The event whose value is another than the one before and that says no transition, for which no edge can be drawn; null when all do. @param {any[]} events @param {string} side */
    function unsaid(events, side) {
      for (const kind of KINDS) { const rows = rowsOf(events, kind, side); const x = rows.find((b, i) => i > 0 && !b.transition && Math.abs(b.value - rows[i - 1].value) > 1e-9); if (x) return x; }
      return null;
    }
    /**
     * A kind's value on a side all along the line, for a diagram: the events' places with the value on both sides of a jump, and null
     * where it changes and the way there is not said. @param {any[]} events @param {string} kind @param {string} side @param {number} length
     * @returns {Array<{d: number, v: number|null}>} none without events
     */
    function alongOf(events, kind, side, length) {
      const rows = rowsOf(events, kind, side); if (!rows.length || !(length > 0)) return [];
      const out = /** @type {Array<{d: number, v: number|null}>} */ ([{ d: 0, v: at(rows, 0) }]); const put = (/** @type {number} */ d, /** @type {number|null} */ v) => { if (d >= 0 && d <= length) out.push({ d, v }); };
      rows.forEach((x, i) => {
        const was = i ? rows[i - 1].value : x.value;
        if (i && x.transition !== 'LINEAR' && Math.abs(was - x.value) > 1e-9) { if (x.transition) put(x.distance, was); else put((rows[i - 1].distance + x.distance) / 2, null); }
        put(x.distance, x.value);
      });
      out.push({ d: length, v: at(rows, length) }); return out;
    }
    /** The points of a curve at distances from a line, [distance, to the left, up] in order: straight from one to the next, and the same before the first and after the last. @param {any} line data/alignment's @param {number[][]} rows @param {number} step */
    function offsetOf(line, rows, step) {
      const far = line.points(step).map((/** @type {any} */ p) => p.distance).concat(rows.map((r) => r[0])).filter((/** @type {number} */ d) => d >= 0 && d <= line.length).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
      return far.filter((/** @type {number} */ d, /** @type {number} */ i) => !i || d - far[i - 1] > 1e-6).map((/** @type {number} */ d) => {
        const i = rows.findIndex((r) => r[0] > d); const b = rows[i < 0 ? rows.length - 1 : i]; const a = i > 0 ? rows[i - 1] : b; const u = i > 0 ? (d - a[0]) / (b[0] - a[0]) : 0;
        return beside(line, d, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
      });
    }
    /** The point at a distance along a line, `w` metres to its left and `up` over it. @param {any} line @param {number} d @param {number} w @param {number} up */
    function beside(line, d, w, up) {
      const p = line.at(d); const [a, b] = [line.at(Math.max(0, d - 0.01)), line.at(Math.min(line.length, d + 0.01))]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { distance: d, x: p.x - (b.y - a.y) / l * w, y: p.y + (b.x - a.x) / l * w, z: p.z === null ? null : p.z + up, flat: p.flat + (p.z === null ? 0 : up) };
    }
    /**
     * An edge's points in the model's coordinates, all along the line; null when no such edge can be drawn.
     * @param {any} line data/alignment's line @param {any[]} events @param {string} side @param {number} step metres between the points
     * @returns {Array<{distance: number, x: number, y: number, z: number|null, flat: number}>|null}
     */
    function edgeOf(line, events, side, step) {
      const width = rowsOf(events, 'width', side); const fall = rowsOf(events, 'superelevation', side);
      if (!line || !width.length || unsaid(events, side)) return null;
      const far = line.points(step).map((/** @type {any} */ p) => p.distance).concat(width.concat(fall).flatMap((x) => [x.distance - 0.001, x.distance])).filter((/** @type {number} */ d) => d >= 0 && d <= line.length).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
      const way = side === 'LEFT' ? 1 : -1;
      return far.filter((/** @type {number} */ d, /** @type {number} */ i) => !i || d - far[i - 1] > 1e-6).map((/** @type {number} */ d) => {
        const w = way * at(width, d); return beside(line, d, w, fall.length ? w * at(fall, d) : 0);
      });
    }
    return { KINDS, rowsOf, at, unsaid, edgeOf, alongOf, offsetOf };
  });
})();
