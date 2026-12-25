// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Guide lines (P-541): straight lines without ends a person lays in a storey's plane to draw after. They belong to the browser and
 * the model it holds, never to the IFC file: no step of the change set, no drawing, no export and no package has them. A line is
 * {id, at, dir}: a point of the storey's plane in metres and the way it runs, as a unit vector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-guides', ['platform/storage/idb'], (idb) => {
    /** The setting the lines are kept in: {<dataset>: {<storey>: [line, …]}}. */
    const SETTING = 'model.guides';
    /** At most so many lines on a storey, and how far each way from its point a line is drawn and snapped to, in metres. */
    const MOST = 200; const REACH = 500;
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
    /** @param {number[]} at @param {number[]} dir @returns {{at: number[], dir: number[]}|null} null for a way without a length */
    function line(at, dir) {
      const l = Math.hypot(dir[0], dir[1]);
      return l > 1e-9 && [...at, ...dir].every(Number.isFinite) ? { at: [tidy(at[0]), tidy(at[1])], dir: [dir[0] / l, dir[1] / l] } : null;
    }
    /** Through two points. @param {number[]} a @param {number[]} b */
    const through = (a, b) => line(a, [b[0] - a[0], b[1] - a[1]]);
    /** Through a point, `degrees` counter-clockwise from the storey's X axis. @param {number[]} p @param {number} degrees */
    const angled = (p, degrees) => line(p, [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)]);
    /**
     * Along a line from a to b, through p; with a distance, that far from it on the side p lies.
     * @param {number[][]} of the line's two points @param {number[]} p @param {number|null} [distance] in metres
     */
    function parallel([a, b], p, distance) {
      const u = line(a, [b[0] - a[0], b[1] - a[1]]);
      if (!u) return null;
      if (!(distance > 0)) return line(p, u.dir);
      const side = cross(u.dir, [p[0] - a[0], p[1] - a[1]]) < 0 ? -1 : 1;
      return line([a[0] - u.dir[1] * side * distance, a[1] + u.dir[0] * side * distance], u.dir);
    }
    /**
     * The line that halves the angle between two lines, in the corner where the points p and q (one on each) lie; between two
     * parallel ones, the line in the middle. @param {number[][]} one @param {number[][]} two @param {number[]} p @param {number[]} q
     */
    function bisector(one, two, p, q) {
      const u = line(one[0], [one[1][0] - one[0][0], one[1][1] - one[0][1]]); const v = line(two[0], [two[1][0] - two[0][0], two[1][1] - two[0][1]]);
      if (!u || !v) return null;
      const c = cross(u.dir, v.dir); const w = [two[0][0] - one[0][0], two[0][1] - one[0][1]];
      if (Math.abs(c) < 1e-6) {
        const off = cross(u.dir, w) / 2;
        return Math.abs(off) < 1e-6 ? null : line([one[0][0] - u.dir[1] * off, one[0][1] + u.dir[0] * off], u.dir);
      }
      const k = cross(w, v.dir) / c;
      const at = [one[0][0] + k * u.dir[0], one[0][1] + k * u.dir[1]];
      // The way along each line from where they meet to where it was clicked.
      const way = (d, x) => { const s = d[0] * (x[0] - at[0]) + d[1] * (x[1] - at[1]) < 0 ? -1 : 1; return [d[0] * s, d[1] * s]; };
      const a = way(u.dir, p); const b = way(v.dir, q);
      return line(at, [a[0] + b[0], a[1] + b[1]]);
    }
    /** The stretch of a line that is drawn and snapped to. @param {{at: number[], dir: number[]}} g @returns {number[][]} */
    const ends = (g) => [[g.at[0] - g.dir[0] * REACH, g.at[1] - g.dir[1] * REACH], [g.at[0] + g.dir[0] * REACH, g.at[1] + g.dir[1] * REACH]];
    /** A line's angle in degrees, 0 to 180, counter-clockwise from the storey's X axis. @param {{dir: number[]}} g */
    function angleOf(g) { const a = Math.round(((Math.atan2(g.dir[1], g.dir[0]) * 180 / Math.PI) % 180 + 180) % 180 * 100) / 100; return a === 180 ? 0 : a; }

    /** What was kept, with anything that is no line left out. @param {any} kept @returns {Record<string, any[]>} */
    function read(kept) {
      /** @type {Record<string, any[]>} */ const out = {};
      const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
      for (const [storey, list] of Object.entries(kept && typeof kept === 'object' ? kept : {})) {
        const good = (Array.isArray(list) ? list : []).filter((g) => g && point(g.at) && point(g.dir)).map((g) => line(g.at, g.dir)).filter(Boolean).slice(0, MOST);
        if (good.length) out[storey] = good;
      }
      return out;
    }
    /** A model's lines by storey. @param {string} datasetId */
    async function load(datasetId) { const all = await idb.getSetting(SETTING, {}).catch(() => ({})); return read(all && all[datasetId]); }
    /** Keeps a model's lines; none left takes the model's place away. @param {string} datasetId @param {Record<string, any[]>} lines */
    async function keep(datasetId, lines) {
      const mine = Object.fromEntries(Object.entries(lines).filter(([, list]) => list.length));
      await idb.changeSetting(SETTING, {}, (was) => { const all = Object.assign({}, was); if (Object.keys(mine).length) all[datasetId] = mine; else delete all[datasetId]; return all; }).catch(() => {});
    }
    return { SETTING, MOST, through, angled, parallel, bisector, ends, angleOf, read, load, keep };
  });
})();
