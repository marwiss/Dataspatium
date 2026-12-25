// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Existing buildings' heights estimated from laser data (P-635): the points of a LAS or LAZ file of the workspace
 * (io/importers/las) that lie in each footprint, against the ground. Lantmäteriet's forest data gives no class to a building's
 * points, so the measure must stand a tree over the eaves or a chimney: a roof's height is the PERCENTILE of the points at least
 * CLEAR metres above the ground, the measure 3D city models of simple volumes commonly take. Points classed as noise, vegetation,
 * water or a bridge are left out, and where the file has points classed as buildings (6) in the footprint, only those count as roof.
 * - A footprint with fewer than MIN points over the ground has no height ('few').
 * - One where most points lie on the ground has none either ('low'): the building is newer than the scan, or gone.
 * The caller keeps its own height for those and says so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-heights', ['data/geo', 'data/terrain-source', 'data/site-model'], (geo, terrainSource, siteModel) => {
    const MIN = 5;
    const CLEAR = 2;
    const PERCENTILE = 0.7;
    /** The classes that are neither roof nor ground: vegetation, noise, water, bridge deck and high noise (LAS 1.4). */
    const NOT_ROOF = new Set([3, 4, 5, 7, 9, 17, 18]);
    const GROUND = 2; const BUILDING = 6;
    const SLICE_MS = 25;
    const CELL = 10;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

    /** Whether a dataset is a point cloud whose place the app knows. @param {any} ds the dataset's record */
    const usable = (ds) => terrainSource.kindOf(ds) === 'points' && geo.knownCrs(terrainSource.crsOf(ds));

    /**
     * Each footprint's roof from points in the same coordinates.
     * @param {number[][][][]} footprints each its outer ring and its holes, [x, y]
     * @param {ArrayLike<number>} pts [x, y, z, …] @param {ArrayLike<number>|null} codes each point's class
     * @param {(x: number, y: number) => number|null} groundAt
     * @returns {Promise<Array<{top: number|null, points: number, why: ''|'few'|'low'}>>} top: the roof's height, null when `why` says why not
     */
    async function roofs(footprints, pts, codes, groundAt) {
      const cells = new Map();
      footprints.forEach((rings, k) => {
        const xs = rings[0].map((p) => p[0]); const ys = rings[0].map((p) => p[1]);
        for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) {
          for (let j = Math.floor(Math.min(...ys) / CELL); j <= Math.floor(Math.max(...ys) / CELL); j++) { const key = i + ',' + j; const l = cells.get(key); if (l) l.push(k); else cells.set(key, [k]); }
        }
      });
      const found = footprints.map(() => ({ high: /** @type {number[]} */ ([]), known: /** @type {number[]} */ ([]), low: 0 }));
      let since = performance.now();
      for (let i = 0; i * 3 + 2 < pts.length; i++) {
        if ((i & 4095) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        const x = pts[i * 3]; const y = pts[i * 3 + 1]; const z = pts[i * 3 + 2];
        const near = cells.get(Math.floor(x / CELL) + ',' + Math.floor(y / CELL));
        const code = codes ? codes[i] : 0;
        if (!near || !Number.isFinite(z) || NOT_ROOF.has(code)) continue;
        for (const k of near) {
          const rings = footprints[k];
          if (!siteModel.inRing(x, y, rings[0]) || rings.slice(1).some((r) => siteModel.inRing(x, y, r))) continue;
          const ground = groundAt(x, y);
          if (ground === null) continue;
          if (code === GROUND || z - ground < CLEAR) found[k].low++;
          else { found[k].high.push(z); if (code === BUILDING) found[k].known.push(z); }
        }
      }
      return found.map((f) => {
        const roof = (f.known.length >= MIN ? f.known : f.high).sort((a, b) => a - b);
        if (f.low > f.high.length) return { top: null, points: roof.length, why: 'low' };
        if (roof.length < MIN) return { top: null, points: roof.length, why: 'few' };
        return { top: roof[Math.min(roof.length - 1, Math.floor(roof.length * PERCENTILE))], points: roof.length, why: '' };
      });
    }

    /**
     * The roofs of footprints in the project's coordinates from a point cloud of the workspace.
     * @param {any} ds the point cloud's record @param {number[][][][]} footprints
     * @param {{fromTM: (e: number, n: number) => number[], area: number[][], z0: number, groundAt: (x: number, y: number) => number|null}} o
     *   area: the site's ring in SWEREF 99 TM; z0: the height above the sea of the project's zero
     */
    async function heightsOf(ds, footprints, o) {
      // A building whose middle is in the area may reach outside it.
      const { pts, codes } = await pointsIn(ds, 100, o);
      return roofs(footprints, pts, codes, o.groundAt);
    }

    /**
     * The points of a point cloud over an area and `beside` metres round it, in the project's coordinates, with their classes.
     * @param {any} ds @param {number} beside @param {{fromTM: (e: number, n: number) => number[], area: number[][], z0: number}} o
     * @returns {Promise<{pts: number[], codes: number[]|null}>}
     */
    async function pointsIn(ds, beside, o) {
      const crs = terrainSource.crsOf(ds);
      const cloud = await terrainSource.meshOf(ds);
      const plain = geo.crsCode(crs) === 3006;
      const toTM = (x, y) => { if (plain) return [x, y]; const ll = geo.toWgs84({ type: 'Point', coordinates: [x, y] }, crs); return ll ? geo.wgs84ToSweref(ll.coordinates[0], ll.coordinates[1]) : [NaN, NaN]; };
      const xs = o.area.map((p) => p[0]); const ys = o.area.map((p) => p[1]);
      const box = [Math.min(...xs) - beside, Math.min(...ys) - beside, Math.max(...xs) + beside, Math.max(...ys) + beside];
      const pts = []; const codes = cloud.codes ? /** @type {number[]} */ ([]) : null;
      let since = performance.now();
      for (let i = 0; i * 3 + 2 < cloud.points.length; i++) {
        if ((i & 4095) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        const tm = toTM(cloud.points[i * 3], cloud.points[i * 3 + 1]);
        if (!(tm[0] >= box[0] && tm[0] <= box[2] && tm[1] >= box[1] && tm[1] <= box[3])) continue;
        const p = o.fromTM(tm[0], tm[1]);
        pts.push(p[0], p[1], cloud.points[i * 3 + 2] - o.z0);
        if (codes) codes.push(/** @type {Int16Array} */ (cloud.codes)[i]);
      }
      return { pts, codes };
    }

    return { MIN, CLEAR, PERCENTILE, usable, roofs, pointsIn, heightsOf };
  });
})();
