// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Trees from a raster of tree heights (P-635), such as Skogsstyrelsen's *Trädhöjd från Laserdata skog* (1 m, SWEREF 99 TM, CC0):
 * the tops are the pixels that no pixel under the same crown is higher than. A crown's width follows from the height as in the
 * canopy maxima of the FUSION program (Popescu and Wynne 2004: 2.515 + 0.009 h² metres), at most WIDEST. Pixels below LOWEST and
 * over HIGHEST metres, and those in a footprint or within MARGIN of one, give no tree. A file of whole numbers is in decimetres,
 * as Skogsstyrelsen's, and one of decimals in metres. The agency says itself that one or two returns a square metre are too few to
 * tell every tree apart in a dense wood, so the trees are estimates and are called so.
 * A point cloud of the workspace gives trees too (P-707): the highest point over the ground in each cell of a grid, whose tops are
 * found the same way. Where points are classed as vegetation only those count, else all but ground, buildings, water, bridges, wires
 * and noise. Under DENSE points a square metre (the app's own limit, over the one or two the agency calls too few) none is made and
 * the density is said; the cell is about four points wide, 0.5 to 1 m.
 * The files are the workspace's own GeoTIFF rasters: the agency's service (geodata.skogsstyrelsen.se) wants an account and answers
 * a browser without CORS (tried 2026-12-22), so nothing is fetched here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-trees', ['data/geo', 'data/dataset-files', 'data/site-model', 'data/site-heights'], (geo, files, siteModel, siteHeights) => {
    const LOWEST = 3; const HIGHEST = 50; const WIDEST = 12; const MARGIN = 1.5;
    /** The most pixels read over an area. */
    const MOST = 9e6;
    const DENSE = 4;
    /** The classes that are no tree: ground, building, noise, water, rail, road, wires and masts, bridge, high noise (LAS 1.4). */
    const NOT_TREE = new Set([2, 6, 7, 9, 10, 11, 13, 14, 15, 16, 17, 18]);
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** A crown's width in metres by the tree's height. @param {number} h */
    const crownOf = (h) => Math.min(WIDEST, 2.51503 + 0.00901 * h * h);

    /** A raster's files that can hold tree heights: one band in SWEREF 99 TM with the original kept. @param {any} ds */
    const filesOf = (ds) => (ds && ds.kind === 'raster' && !ds.trashed && ds.raster && Array.isArray(ds.raster.files) ? ds.raster.files : [])
      .filter((f) => f.bands === 1 && f.kept === 'original' && Array.isArray(f.bbox) && geo.crsCode(f.crs) === 3006 && Math.max(...(f.res || [f.resolution])) <= 2);
    const usable = (ds) => filesOf(ds).length > 0 || siteHeights.usable(ds);

    /**
     * The tops of a grid of heights in metres, row by row from the north-west, the highest first.
     * @param {{z: ArrayLike<number>, nx: number, ny: number, x0: number, y1: number, cell: number}} g
     * @returns {Promise<Array<{x: number, y: number, height: number, crown: number}>>} at the pixels' middles
     */
    async function tops(g) {
      const { z, nx, ny, cell } = g;
      const reach = Math.ceil(WIDEST / 2 / cell);
      const around = [];
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) if (i || j) around.push([i, j, Math.hypot(i, j) * cell]);
      around.sort((a, b) => a[2] - b[2]);
      const out = [];
      let since = performance.now();
      for (let j = 0; j < ny; j++) {
        if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        for (let i = 0; i < nx; i++) {
          const h = z[j * nx + i];
          if (!(h >= LOWEST && h <= HIGHEST)) continue;
          const crown = crownOf(h); let top = true;
          for (const [di, dj, d] of around) {
            if (d > Math.max(crown / 2, cell * 1.5)) break;
            const a = i + di; const b = j + dj;
            if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
            const v = z[b * nx + a];
            // Of two as high under one crown, the first counts; what is over HIGHEST is no tree and hides none.
            if (v <= HIGHEST && (v > h || (v === h && (dj < 0 || (dj === 0 && di < 0))))) { top = false; break; }
          }
          if (top) out.push({ x: g.x0 + (i + 0.5) * cell, y: g.y1 - (j + 0.5) * cell, height: h, crown });
        }
      }
      return out.sort((a, b) => b.height - a.height);
    }

    /** Whether a point lies in a ring or within `d` metres of it. */
    function touches(x, y, ring, d) {
      if (siteModel.inRing(x, y, ring)) return true;
      return ring.some((a, i) => {
        const b = ring[(i + 1) % ring.length]; const dx = b[0] - a[0]; const dy = b[1] - a[1];
        const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy) <= d;
      });
    }

    /**
     * A grid of the highest points over the ground from points in the project's coordinates.
     * @param {ArrayLike<number>} pts [x, y, z, …] @param {ArrayLike<number>|null} codes
     * @param {(x: number, y: number) => number|null} groundAt
     * @returns {Promise<{density: number, g: {z: Float32Array, nx: number, ny: number, x0: number, y1: number, cell: number}|null}>}
     *   density: points a square metre, over the square metres that have any; g is null when it is under DENSE
     */
    async function canopy(pts, codes, groundAt) {
      const n = Math.floor(pts.length / 3); const metres = new Set();
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let classed = false;
      let since = performance.now();
      const pause = async (i) => { if ((i & 4095) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); } };
      for (let i = 0; i < n; i++) {
        await pause(i);
        const x = pts[i * 3]; const y = pts[i * 3 + 1];
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        metres.add(Math.floor(x) * 1e7 + Math.floor(y));
        if (codes && (codes[i] === 4 || codes[i] === 5)) classed = true;
      }
      const density = metres.size ? n / metres.size : 0;
      if (density < DENSE) return { density, g: null };
      const cell = Math.min(1, Math.max(0.5, Math.ceil(Math.sqrt(4 / density) * 10) / 10));
      const nx = Math.floor((x1 - x0) / cell) + 1; const ny = Math.floor((y1 - y0) / cell) + 1;
      if (nx * ny > MOST) throw new Error(D.t('sitemodel.err.treesarea'));
      const z = new Float32Array(nx * ny).fill(NaN);
      for (let i = 0; i < n; i++) {
        await pause(i);
        const code = codes ? codes[i] : 0;
        if (classed ? code < 3 || code > 5 : NOT_TREE.has(code)) continue;
        const x = pts[i * 3]; const y = pts[i * 3 + 1]; const ground = groundAt(x, y);
        if (ground === null) continue;
        const h = pts[i * 3 + 2] - ground;
        // A bird or a mast over HIGHEST does not hide the tree under it.
        if (!(h >= 0 && h <= HIGHEST)) continue;
        const k = Math.min(ny - 1, Math.floor((y1 - y) / cell)) * nx + Math.floor((x - x0) / cell);
        if (!(z[k] >= h)) z[k] = Math.round(h * 100) / 100;
      }
      return { density, g: { z, nx, ny, x0, y1, cell } };
    }

    /**
     * The trees of a point cloud over an area, as treesOf. @param {any} ds
     * @param {{area: number[][], fromTM: (e: number, n: number) => number[], footprints: number[][][], z0: number, groundAt: (x: number, y: number) => number|null}} o
     */
    async function ofPoints(ds, o) {
      const { pts, codes } = await siteHeights.pointsIn(ds, WIDEST, o);
      const got = await canopy(pts, codes, o.groundAt);
      if (!got.g) throw new Error(D.t(pts.length ? 'sitemodel.err.treessparse' : 'sitemodel.err.treesnone', { name: ds.name, n: D.require('ui/i18n').formatNumber(got.density, { maximumFractionDigits: 1 }), most: DENSE }));
      const ring = o.area.map((p) => o.fromTM(p[0], p[1]));
      return (await tops(got.g)).filter((p) => siteModel.inRing(p.x, p.y, ring) && !o.footprints.some((f) => touches(p.x, p.y, f, MARGIN)));
    }

    /**
     * The trees of a raster over an area, the highest first, in the project's coordinates.
     * @param {any} ds the raster's record @param {{area: number[][], fromTM: (e: number, n: number) => number[], footprints: number[][][], z0?: number, groundAt?: (x: number, y: number) => number|null}} o
     *   area: a ring in SWEREF 99 TM; footprints: the buildings' outer rings in the project; z0 and groundAt for a point cloud: the
     *   height above the sea of the project's zero, and the ground's height in the project
     * @returns {Promise<Array<{x: number, y: number, height: number, crown: number}>>}
     */
    async function treesOf(ds, o) {
      if (siteHeights.usable(ds)) return ofPoints(ds, /** @type {any} */ (o));
      const xs = o.area.map((p) => p[0]); const ys = o.area.map((p) => p[1]);
      const list = filesOf(ds);
      if (!list.length) return [];
      const cell = Math.min(...list.map((f) => (f.res ? Math.max(...f.res) : f.resolution)));
      // A crown's reach beside the area, so that a tree outside it is not cut into a top inside it.
      const x0 = Math.floor(Math.min(...xs)) - WIDEST; const y1 = Math.ceil(Math.max(...ys)) + WIDEST;
      const nx = Math.ceil((Math.max(...xs) + WIDEST - x0) / cell); const ny = Math.ceil((y1 - Math.min(...ys) + WIDEST) / cell);
      if (nx * ny > MOST) throw new Error(D.t('sitemodel.err.treesarea'));
      const z = new Float32Array(nx * ny);
      for (const f of list) {
        if (f.bbox[2] <= x0 || f.bbox[0] >= x0 + nx * cell || f.bbox[3] <= y1 - ny * cell || f.bbox[1] >= y1) continue;
        const kept = await files.read(ds.id, f.name, 'original');
        if (!kept) continue;
        const engine = await D.ensure(['raster'], () => D.require('engines/raster'));
        const r = await engine.values(await D.require('platform/turns').blob(kept.bytes), [x0, y1 - ny * cell, x0 + nx * cell, y1]);
        if (!r) continue;
        const scale = r.format === 3 ? 1 : 0.1;
        for (let j = 0; j < ny; j++) {
          const b = Math.floor((r.y1 - (y1 - (j + 0.5) * cell)) / r.res[1]);
          if (b < 0 || b >= r.height) continue;
          for (let i = 0; i < nx; i++) {
            const a = Math.floor((x0 + (i + 0.5) * cell - r.x0) / r.res[0]);
            const v = a >= 0 && a < r.width ? r.values[b * r.width + a] : NaN;
            if (Number.isFinite(v) && v !== r.nodata) z[j * nx + i] = Math.round(v * scale * 100) / 100;
          }
        }
        await breathe();
      }
      const out = [];
      for (const top of await tops({ z, nx, ny, x0, y1, cell })) {
        if (!siteModel.inRing(top.x, top.y, o.area)) continue;
        const p = o.fromTM(top.x, top.y);
        if (o.footprints.some((ring) => touches(p[0], p[1], ring, MARGIN))) continue;
        out.push(Object.assign(top, { x: p[0], y: p[1] }));
      }
      return out;
    }

    return { LOWEST, HIGHEST, DENSE, crownOf, usable, tops, canopy, treesOf };
  });
})();
