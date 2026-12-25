// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The coordinate systems municipalities had of their own before SWEREF 99, for the grid crosses of old plan maps (P-1188). The app
 * ships none: Lantmäteriet has worked out the relation for some two hundred of them, and the municipality or Lantmäteriet gives
 * its numbers. They describe a direct projection from SWEREF 99: a transverse Mercator projection on GRS 80 with a central meridian,
 * a scale factor and what is added north (x) and east (y). A system typed once is kept in this browser and can be chosen again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/local-grids', ['platform/storage/idb', 'data/geo'], (idb, geo) => {
    const SETTING = 'crs.local'; const MOST = 50;
    /** What a central meridian in Sweden and a scale factor can be. */
    const MERIDIAN = Object.freeze([10, 25]); const SCALE = Object.freeze([0.99, 1.01]);
    /** A number as a person writes it: a comma or a point, spaces between the thousands, any minus. @param {any} v */
    const numberOf = (v) => { const s = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(/[\u2212\u2013]/g, '-').replace(',', '.'); return s && Number.isFinite(Number(s)) ? Number(s) : NaN; };
    /** Degrees written as a decimal number (15,80628) or as degrees, minutes and seconds (15° 48′ 22,6″, 15 48 22.6). @param {any} v */
    function degreesOf(v) {
      const parts = String(v === null || v === undefined ? '' : v).replace(/,/g, '.').split(/[^\d.]+/).filter(Boolean).map(Number);
      if (!parts.length || parts.length > 3 || !parts.every(Number.isFinite) || parts.slice(1).some((x) => x >= 60)) return NaN;
      return parts[0] + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
    }
    /**
     * A system out of what was typed. @param {{name: any, lon0: any, k0: any, falseN: any, falseE: any}} v
     * @returns {{grid: {name: string, lon0: number, k0: number, falseN: number, falseE: number}|null, wrong: string[]}} wrong: the fields that cannot be right
     */
    function from(v) {
      const grid = { name: String(v.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), lon0: degreesOf(v.lon0), k0: numberOf(v.k0), falseN: numberOf(v.falseN), falseE: numberOf(v.falseE) };
      const wrong = [!grid.name && 'name', !(grid.lon0 >= MERIDIAN[0] && grid.lon0 <= MERIDIAN[1]) && 'lon0', !(grid.k0 >= SCALE[0] && grid.k0 <= SCALE[1]) && 'k0', !Number.isFinite(grid.falseN) && 'falseN', !Number.isFinite(grid.falseE) && 'falseE'].filter(Boolean);
      return { grid: wrong.length ? null : grid, wrong: /** @type {string[]} */ (wrong) };
    }
    /** The systems kept, by name. @returns {Promise<Array<{id: string, name: string, lon0: number, k0: number, falseN: number, falseE: number}>>} */
    async function list() { return listOf(await idb.getSetting(SETTING, [])); }
    const listOf = (/** @type {any} */ kept) => (Array.isArray(kept) ? kept : []).filter((g) => g && g.id && from(g).grid).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    /** A system kept; one of the same name is replaced. @param {any} grid from `from` */
    async function keep(grid) { const next = Object.assign({ id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, grid); await idb.changeSetting(SETTING, [], (was) => listOf(was).filter((g) => g.name !== grid.name).concat([next]).slice(-MOST)); return next; }
    /** @param {string} id */
    async function drop(id) { await idb.changeSetting(SETTING, [], (was) => listOf(was).filter((g) => g.id !== id)); }
    /** Longitude and latitude of a point in the system. @param {any} grid @param {number} e @param {number} n */
    const toWgs84 = (grid, e, n) => geo.tmToWgs84(e, n, grid);
    return { from, degreesOf, numberOf, list, keep, drop, toWgs84 };
  });
})();
