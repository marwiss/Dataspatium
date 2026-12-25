// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The mass diagram of a road (P-1944): what has been dug along the line so far, less what has been filled (data/road-masses). The
 * curve rises where the road is cut and falls where it is banked. Where it comes back to zero the masses before are in balance; what
 * is left at the end is over, or lacking. What is dug seldom fills as much as it took in the ground, so the dug volume is multiplied by a
 * factor the person gives, the cubic metres of finished fill that one in the ground makes; the app has no figure of its own for it.
 * A stretch whose ground is not known adds nothing. Pure functions; cubic metres and metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/mass-haul', [], () => {
    /** The factors that can be meant: less or more is a slip of the hand. */
    const FACTORS = { least: 0.2, most: 3 };
    /** @param {any} v @returns {boolean} */
    const fits = (v) => typeof v === 'number' && v >= FACTORS.least && v <= FACTORS.most;

    /**
     * The curve and where it is in balance. @param {{sections: Array<{distance: number, station: number, cutSum: number, fillSum: number}>}} got massesOf's @param {number} factor
     * @param {(distance: number) => number} [stationOf] the line's own, which may leap; without it the station is reckoned between the sections
     * @returns {{points: Array<{distance: number, station: number, mass: number}>, balance: Array<{distance: number, station: number}>, most: number, least: number, rest: number, factor: number}}
     */
    function curveOf(got, factor, stationOf) {
      if (!fits(factor)) throw new Error('mass-haul: factor');
      const points = got.sections.map((x) => ({ distance: x.distance, station: x.station, mass: x.cutSum * factor - x.fillSum })); const balance = /** @type {Array<{distance: number, station: number}>} */ ([]);
      const [most, least] = points.reduce((r, p) => [Math.max(r[0], p.mass), Math.min(r[1], p.mass)], [0, 0]); const last = got.sections[got.sections.length - 1]; const near = 1e-9 * Math.max(1, last ? last.cutSum + last.fillSum : 0);
      let side = 0;
      points.forEach((p, i) => {
        const now = Math.abs(p.mass) <= near ? 0 : Math.sign(p.mass); const a = points[i - 1];
        if (side && now !== side) { const u = now ? a.mass / (a.mass - p.mass) : 1; const distance = a.distance + (p.distance - a.distance) * u; balance.push({ distance, station: stationOf ? stationOf(distance) : a.station + (p.station - a.station) * u }); }
        side = now;
      });
      const rest = points.length ? points[points.length - 1].mass : 0;
      return { points, balance, most, least, rest: Math.abs(rest) <= near ? 0 : rest, factor };
    }
    return { FACTORS, fits, curveOf };
  });
})();
