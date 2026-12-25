// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The plan at a model's place in the model's 3D view (PLAN 25 step 8 P1 d, B-106 A5 item 23): the highest heights a detailed plan
 * or area regulations allow where the model stands, as volumes in the model's own coordinates, and the ground from the terrain model
 * under and around the building.
 * - The volumes are the plan's 3D view's (viz/plan-3d.volumesOf: each use and property area with its highest height), carried from
 *   SWEREF 99 TM into the model's coordinates through its georeference (data/plan-underlay.fromTMOf). A height over the ground stands
 *   on the ground at the area's middle; a height over the zero plane (+45,0) needs the height of the model's Z = 0 (its map
 *   conversion's OrthogonalHeight or its site's elevation) and is left out without it. Only areas within REACH metres of the model's
 *   origin are drawn.
 * - The ground is a grid of the terrain model's heights (api/heights, on the person's press only) over the building and a margin, in
 *   the model's heights: the absolute height less that of Z = 0, or, when the model does not say it, the ground at the building's
 *   middle laid at the model's lowest point. Once read, it is kept for the plan (viz/plan-3d.keepGround), so that the card *Pröva mot
 *   detaljplanen* and the building right meter measure the height over it.
 * Nothing is fetched but the terrain, and that through api/heights with its consent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-site', ['data/geo', 'data/plan-basis', 'data/plan-underlay', 'data/plan-meter', 'viz/plan-3d'], (geo, planBasis, planUnderlay, planMeter, plan3d) => {
    /** The ground's grid: points a side, and metres of margin around the building (at least, and at most). */
    const GROUND_N = 33;
    const MARGIN = 30;
    const MAX_SIDE = 600;
    const r2 = (v) => Math.round(v * 100) / 100;

    /** The middle of a ring (its points' mean, the closing point left out). */
    const middleOf = (ring) => { const pts = ring.slice(0, -1); return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]; };

    /**
     * The plan's height volumes at a model's place, in the model's coordinates.
     * @param {any[]} rows a detailed plan's rows @param {{toTM: (x: number, y: number) => number[], z0: number|null}} place
     * @param {{entryOf?: (row: any) => any, groundAt?: ((x: number, y: number) => number|null)|null, base?: number}} [o] `groundAt`
     *   the ground in the model's heights at a point of the model, `base` the model's lowest point (the ground without one)
     * @returns {{volumes: Array<{row: any, kind: string, rings: number[][][], bottom: number, top: number, color: string|null, limit: number, absolute: boolean}>, flat: number, unplaced: number}}
     *   `flat` the areas near without a highest height, `unplaced` those over the zero plane in a model that does not say its height
     */
    function volumesIn(rows, place, o = {}) {
      const fromTM = planUnderlay.fromTMOf(place);
      if (!fromTM) return { volumes: [], flat: 0, unplaced: 0 };
      const project = (p) => { const tm = geo.wgs84ToSweref(p[0], p[1]); return fromTM(tm[0], tm[1]); };
      const reach = planUnderlay.REACH;
      const base = Number.isFinite(o.base) ? Number(o.base) : 0;
      const groundAt = (p) => { const g = o.groundAt ? o.groundAt(p[0], p[1]) : null; return Number.isFinite(g) ? Number(g) : base; };
      const out = []; let flat = 0; let unplaced = 0;
      for (const v of plan3d.volumesOf(rows, project, o.entryOf)) {
        const ring = v.rings[0];
        if (!ring || ring.length < 4) continue;
        const xs = ring.map((p) => p[0]); const ys = ring.map((p) => p[1]);
        if (Math.min(...xs) > reach || Math.max(...xs) < -reach || Math.min(...ys) > reach || Math.max(...ys) < -reach) continue;
        const ground = groundAt(middleOf(ring)); const z0 = Number.isFinite(place.z0) ? Number(place.z0) : null;
        // A vertically delimited provision starts at its lower edge (P-321), where the model says its own height.
        const bottom = v.height === null && v.lower !== null && z0 !== null ? v.lower - z0 : ground;
        if (v.height !== null) { out.push({ row: v.row, kind: v.kind, rings: v.rings, bottom: r2(bottom), top: r2(bottom + v.height), color: v.color, limit: v.height, absolute: false }); continue; }
        if (v.absolute !== null) {
          if (z0 === null) { unplaced++; continue; }
          const top = v.absolute - z0;
          if (top > bottom + (bottom === ground ? 0.5 : 0.05)) out.push({ row: v.row, kind: v.kind, rings: v.rings, bottom: r2(bottom), top: r2(top), color: v.color, limit: v.absolute, absolute: true });
          else flat++;
          continue;
        }
        flat++;
      }
      return { volumes: out, flat, unplaced };
    }

    /**
     * The plan at a model's place and its volumes: the basis at the model's origin (data/plan-basis) and, where a detailed plan or
     * area regulations hold it, the plan's height volumes. No volumes elsewhere: a comprehensive plan gives no heights.
     * @param {string} modelId @param {{toTM: (x: number, y: number) => number[], z0: number|null}} place @param {any[]} list
     * @param {{groundAt?: ((x: number, y: number) => number|null)|null, base?: number}} [o]
     */
    async function siteOf(modelId, place, list, o = {}) {
      const at0 = place.toTM(0, 0);
      const r = await planBasis.basisOf(modelId, { e: at0[0], n: at0[1] }, list);
      const p = r.plans[0] || null;
      if (!p) return { basis: r.basis, plan: null, volumes: [], flat: 0, unplaced: 0 };
      const { rows, entryOf } = await planMeter.planOf(p.id);
      return Object.assign({ basis: r.basis, plan: { id: p.id, name: p.name, namn: p.namn, beteckning: p.beteckning, slag: p.slag } }, volumesIn(rows, place, { entryOf, groundAt: o.groundAt, base: o.base }));
    }

    /**
     * The box of the ground around a building in the model's coordinates: its extent and MARGIN metres, at most MAX_SIDE a side.
     * @param {{min: number[], max: number[]}} bounds the model's bounds in its own coordinates
     */
    function groundBox(bounds) {
      const cx = (bounds.min[0] + bounds.max[0]) / 2; const cy = (bounds.min[1] + bounds.max[1]) / 2;
      const half = Math.min(MAX_SIDE / 2, Math.max(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]) / 2 + MARGIN);
      return [cx - half, cy - half, cx + half, cy + half];
    }

    /**
     * The ground over a box of the model from the terrain model, in the model's heights. `sample` gives absolute heights (RH 2000)
     * at points in SWEREF 99 TM (api/heights.at); a point without one takes the lowest known. Null when none came.
     * @param {{toTM: (x: number, y: number) => number[], z0: number|null}} place @param {number[]} box [x0, y0, x1, y1] in the model
     * @param {(points: number[][]) => Promise<{heights: Array<number|null>}>} sample @param {number} base the model's lowest point
     * @returns {Promise<{x0: number, y0: number, x1: number, y1: number, n: number, z: number[], offset: number, from: 'model'|'middle', at: (x: number, y: number) => number|null, absAt: (x: number, y: number) => number|null}|null>}
     *   `z` row by row from the north-west; `offset` what is taken from an absolute height to give the model's; `at` the ground in
     *   the model's heights at a point of the model, `absAt` its absolute height; both null outside the box
     */
    async function groundOf(place, box, sample, base) {
      const n = GROUND_N; const [x0, y0, x1, y1] = box;
      const pts = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push(place.toTM(x0 + (x1 - x0) * i / (n - 1), y1 - (y1 - y0) * j / (n - 1)));
      const got = await sample(pts);
      const hs = (got && got.heights) || [];
      const known = hs.filter((v) => Number.isFinite(v));
      if (!known.length) return null;
      const low = Math.min(...known);
      const abs = pts.map((_p, k) => (Number.isFinite(hs[k]) ? Number(hs[k]) : low));
      const bilinear = (x, y) => {
        if (x < x0 - 1e-6 || x > x1 + 1e-6 || y < y0 - 1e-6 || y > y1 + 1e-6) return null;
        const fx = Math.min(n - 1, Math.max(0, (x - x0) / (x1 - x0) * (n - 1)));
        const fy = Math.min(n - 1, Math.max(0, (y1 - y) / (y1 - y0) * (n - 1)));
        const i = Math.min(n - 2, Math.floor(fx)); const j = Math.min(n - 2, Math.floor(fy));
        const u = fx - i; const w = fy - j;
        return (abs[j * n + i] * (1 - u) + abs[j * n + i + 1] * u) * (1 - w) + (abs[(j + 1) * n + i] * (1 - u) + abs[(j + 1) * n + i + 1] * u) * w;
      };
      const known0 = Number.isFinite(place.z0);
      const offset = known0 ? Number(place.z0) : /** @type {number} */ (bilinear((x0 + x1) / 2, (y0 + y1) / 2)) - base;
      return {
        x0, y0, x1, y1, n, z: abs.map((v) => r2(v - offset)), offset, from: known0 ? 'model' : 'middle',
        at: (x, y) => { const v = bilinear(x, y); return v === null ? null : v - offset; },
        absAt: (x, y) => { const v = bilinear(x, y); return v === null ? null : r2(v); },
      };
    }

    /**
     * Keep a ground read at a model's place for a plan, so that the plan check and the meter measure the height over it.
     * @param {string} planId @param {{toTM: (x: number, y: number) => number[]}} place @param {{absAt: (x: number, y: number) => number|null}} ground
     */
    function keepFor(planId, place, ground) {
      const fromTM = planUnderlay.fromTMOf(place);
      if (!fromTM || !planId) return;
      plan3d.keepGround(planId, (lon, lat) => { const tm = geo.wgs84ToSweref(lon, lat); const p = fromTM(tm[0], tm[1]); return ground.absAt(p[0], p[1]); });
    }

    return { GROUND_N, MARGIN, volumesIn, siteOf, groundBox, groundOf, keepFor };
  });
})();
