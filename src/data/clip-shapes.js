// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Turf's intersect, difference and union for areas that share edges, as a plan's do. Two areas drawn to the same boundary have
 * corners that differ in the last decimals (a coordinate that has been to WGS 84 and back). In about one case of twenty Turf then
 * gives up with "Unable to complete output ring", so that what a person drew was lost, and now and then it answers with the wrong
 * area. Here corners within a tenth of a millimetre are one corner, that of the areas last in the list (the plan's own, before the
 * one being drawn), Turf works in whole steps from the first corner, where its sums are exact, and parts and holes thinner than a
 * millimetre are left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/clip-shapes', [], () => {
    /** The steps Turf works in (metres): the first, and a coarser one should it give up. */
    const STEPS = [1e-4, 1e-3];
    /** A part or a hole whose mean width is under this is what two edges leave between them (metres). */
    const THIN = 1e-3;
    const ringsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
    const thin = (ring, unit) => {
      let area = 0; let round = 0;
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = ring[i]; const b = ring[i + 1];
        area += (a[0] - ring[0][0]) * (b[1] - ring[0][1]) - (b[0] - ring[0][0]) * (a[1] - ring[0][1]);
        round += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      return Math.abs(area) < THIN * unit * round;
    };

    /** One operation on areas (GeoJSON features) in whole steps. @param {any} turf @param {string} op @param {any[]} list @param {number} unit @param {number} step */
    function inSteps(turf, op, list, unit, step) {
      const o = ringsOf(list[0])[0][0][0];
      /** The corners by their place in steps: one near another takes its place, and its coordinates come back with the result. */
      const known = new Map();
      const place = (c) => {
        const x = Math.round((c[0] - o[0]) / step); const y = Math.round((c[1] - o[1]) / step);
        for (const [i, j] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const had = known.get(`${x + i},${y + j}`);
          if (had && Math.hypot(had[0] - c[0], had[1] - c[1]) <= step) return [x + i, y + j];
        }
        known.set(`${x},${y}`, c);
        return [x, y];
      };
      const back = (p) => known.get(p.join()) || [p[0] * step + o[0], p[1] * step + o[1]];
      const shapes = list.slice().reverse().map((g) => turf.feature({ type: 'MultiPolygon', coordinates: ringsOf(g).map((p) => p.map((r) => r.map(place))) })).reverse();
      const got = turf[op](turf.featureCollection(shapes));
      const parts = got ? ringsOf(got.geometry).map((p) => p.map((r) => r.map(back))).filter((p) => !thin(p[0], unit)).map((p) => p.filter((r, i) => !i || !thin(r, unit))) : [];
      return !parts.length ? null : turf.feature(parts.length > 1 ? { type: 'MultiPolygon', coordinates: parts } : { type: 'Polygon', coordinates: parts[0] });
    }
    /** @param {any} turf @param {string} op @param {any} fc @param {number} unit */
    function run(turf, op, fc, unit) {
      const list = fc.features.map((f) => f.geometry);
      try { return inSteps(turf, op, list, unit, STEPS[0] * unit); } catch (err) {
        try { return inSteps(turf, op, list, unit, STEPS[1] * unit); } catch (_again) { throw err; }
      }
    }

    /**
     * Turf with these three operations in the place of its own.
     * @param {any} turf @param {number} [unit] how much of the coordinates' unit a metre is about: 1 in a metric grid, 1e-5 in degrees
     * @returns {any}
     */
    function safe(turf, unit = 1) {
      const out = Object.create(turf);
      for (const op of ['intersect', 'difference', 'union']) Object.defineProperty(out, op, { value: (fc) => run(turf, op, fc, unit) });
      return out;
    }
    return { safe };
  });
})();
