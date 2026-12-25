// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The regulated heights of a Norwegian plan (data/no-height) tied to the use areas they stand in (P-748). The plan draws them as
 * points and lines of their own, so a height belongs to the area its point, or its line's middle, lies in. Of several in one area
 * the plan does not draw which part each holds for: the highest bounds the area as a whole, and a building between the lowest and
 * the highest is left to a person. Only eaves (*gesimshøyde*) and ridge (*mønehøyde*) limit a building; the graded level, the
 * terrain, and a number that says neither or both of level and ground do not. Pure: fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/no-plan-heights', ['data/geo', 'data/plan-geometry'], (geo, pg) => {
    /** @typedef {{row: any, what: 'eaves'|'ridge', basis: 'level'|'ground', ground: string, value: number}} Height */
    const WHAT = { 'gesimshøyde': 'eaves', 'mønehøyde': 'ridge' };
    /** The least share of a building on an area for the area's heights to hold for it, as data/plan-check TOUCH. */
    const TOUCH = 0.05;

    /** Whether a row is a Norwegian regulated height, of whatever kind. @param {any} row */
    const isHeight = (row) => !!pg.factsOf(row).typeHoyde;
    /** A row's height when it limits a building, else null. @param {any} row @returns {Height|null} */
    function ofRow(row) {
      const f = pg.factsOf(row); const what = WHAT[f.typeHoyde];
      const text = String(row.varde === null || row.varde === undefined ? '' : row.varde).trim().replace(',', '.');
      const value = text ? Number(text) : NaN;
      if (!what || !Number.isFinite(value) || !f.terrengreferanse === !f.hoydereferansesystem) return null;
      if (f.terrengreferanse && !(value > 0 && value < 1000)) return null;
      return { row, what, basis: f.terrengreferanse ? 'ground' : 'level', ground: String(f.terrengreferanse || ''), value };
    }
    /** The middle of a line along its length, or the point itself. @param {number[][]} c */
    function middleAlong(c) {
      const len = c.slice(1).map((p, i) => Math.hypot(p[0] - c[i][0], p[1] - c[i][1]));
      let left = len.reduce((a, b) => a + b, 0) / 2;
      for (let i = 0; i < len.length; i++) {
        if (len[i] > 0 && left <= len[i]) { const k = left / len[i]; return [c[i][0] + (c[i + 1][0] - c[i][0]) * k, c[i][1] + (c[i + 1][1] - c[i][1]) * k]; }
        left -= len[i];
      }
      return c[0];
    }
    /** The heights of each use area. @param {any[]} lines @param {any[]} uses data/plan-geometry featuresOf's @returns {Map<any, Height[]>} */
    function inUses(lines, uses) {
      const out = new Map();
      for (const l of lines) {
        const height = isHeight(l.row) ? ofRow(l.row) : null;
        if (!height) continue;
        const p = middleAlong(l.coords);
        const use = uses.find((a) => pg.inPolygon(p[0], p[1], a.rings));
        if (use) out.set(use, (out.get(use) || []).concat(height));
      }
      return out;
    }
    /** The highest of some heights: over the ground, which needs no terrain, before a level. @param {Height[]} list */
    function top(list) {
      const most = (basis) => { const v = list.filter((x) => x.basis === basis).map((x) => x.value); return v.length ? Math.max(...v) : null; };
      const height = most('ground');
      return { height, absolute: height === null ? most('level') : null };
    }
    /** The use areas with heights in them, in SWEREF 99 TM. @param {any[]} rows @returns {Array<{rows: any[], rings: number[][][], heights: Height[]}>} */
    function areasOf(rows) {
      if (!(rows || []).some(isHeight)) return [];
      const { areas, lines } = pg.featuresOf(rows, (p) => geo.wgs84ToSweref(p[0], p[1]));
      return Array.from(inUses(lines, areas.filter((a) => a.kind === 'use'))).map(([a, heights]) => ({ rows: a.rows, rings: a.rings, heights }));
    }
    /** The heights that hold where a building stands. @param {any[]} rows @param {number[][]} samples points of the building in SWEREF 99 TM @returns {Height[]} */
    function under(rows, samples) {
      const n = samples.length;
      return n ? areasOf(rows).filter((a) => samples.filter((p) => pg.inPolygon(p[0], p[1], a.rings)).length / n >= TOUCH).flatMap((a) => a.heights) : [];
    }
    return { isHeight, ofRow, middleAlong, inUses, top, areasOf, under };
  });
})();
