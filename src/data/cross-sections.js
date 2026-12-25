// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Cross sections of a model along a line (P-1939): where each lies, as a section of data/model-drawings square to the line and seen the
 * way it runs, so that the line's left is the drawing's left. `across` says which line and station it is and where the line passes.
 * The distance is along the line in plan (data/alignment); a series goes from one distance to another with the same step. Pure; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/cross-sections', ['data/drawing-view', 'data/alignment'], (views, alignment) => {
    /** How far a section reaches to each side of the line, and under and over it, to begin with; the most of a series. */
    const DEFAULTS = { left: 15, right: 15, down: 5, up: 8, step: 20 }; const MOST = 200;
    /** So far inside the line's ends the cut lies at least: the road ends just there, and a cut through its very end meets nothing (G761). */ const INSIDE = 0.002;
    const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 || 0;
    /** A station in words, to the centimetre. @param {number} v */
    const say = (v) => alignment.stationText(Math.round(v * 100) / 100, (x) => D.require('ui/i18n').formatNumber(x));
    /**
     * The section at a distance along a line; null past its ends. @param {{name: string, line: any}} item data/road-reading's @param {number} d
     * @param {{left?: number, right?: number, down?: number, up?: number, depth?: number}} [o] depth: how far beyond the cut is seen
     */
    function at(item, d, o = {}) {
      const w = Object.assign({}, DEFAULTS, o); const p = item.line.at(d); if (!p) return null;
      const l = item.line.length; const q = l > 1 ? item.line.at(Math.min(Math.max(d, INSIDE), l - INSIDE)) || p : p; const [a, b] = [item.line.at(Math.max(0, d - 0.01)), item.line.at(Math.min(l, d + 0.01))]; const long = Math.hypot(b.x - a.x, b.y - a.y); if (!long) return null;
      // Square to the way the line runs in the model, wherever its own axes lie.
      const right = [(b.y - a.y) / long, -(b.x - a.x) / long]; const ends = [-w.left, w.right].map((u) => [mm(q.x + u * right[0]), mm(q.y + u * right[1])]);
      const out = /** @type {any} */ ({ kind: 'section', id: 'A', axis: 'y', line: ends, across: { line: item.name, station: say(p.station), point: [mm(p.x), mm(p.y), p.z === null || p.z === undefined ? null : mm(p.z)] }, depth: w.depth || 0 });
      const u = views.section(out).view.project([p.x, p.y, 0])[0]; const z = out.across.point[2];
      out.crop = [mm(u - w.left), z === null ? null : mm(z - w.down), mm(u + w.right), z === null ? null : mm(z + w.up)];
      return out;
    }
    /** The distances of a series, both ends with it when the step meets them. @param {number} from @param {number} to @param {number} step @returns {number[]} */
    function distances(from, to, step) { const out = []; if (!(step > 0) || !(to >= from)) return out; for (let i = 0; i <= MOST && from + i * step <= to + 1e-6; i++) out.push(Math.min(to, from + i * step)); return out; }
    return { DEFAULTS, MOST, at, distances, say };
  });
})();
