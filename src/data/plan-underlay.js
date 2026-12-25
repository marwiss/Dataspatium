// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The plan under a storey in plan (PLAN 25 step 8 P1 b, B-111): the areas of the plan that holds the model's place, carried from
 * SWEREF 99 TM into the model's own coordinates through its georeference (data/plan-check.placementOf, inverted here), for the
 * storey's plan view (viz/ol-storey.setUnderlay) to draw under the elements and snap to.
 * - Where a detailed plan or area regulations hold the place (data/plan-basis): the plan's boundary (planomrade), its uses as
 *   kvartersmark, allmän plats or water, and prickmark (marken får inte förses med byggnad).
 * - Elsewhere: the comprehensive plan's areas at the place, as guidance (no limits are drawn where no plan gives them).
 * Only the areas within REACH metres of the model's origin are carried. Nothing is fetched: the workspace's plans are read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-underlay', ['data/datasets', 'data/plan', 'data/plan-catalog', 'data/plan-geometry', 'data/plan-check', 'data/plan-basis'], (datasets, plan, catalog, pg, planCheck, planBasis) => {
    /** Metres around the model's origin within which the plan's areas are carried. */
    const REACH = 500;
    /** At most this many polygons are carried. */
    const MAX = 400;
    /** The kinds drawn, from the bottom up. */
    const KINDS = ['overview', 'vatten', 'allman', 'kvarter', 'prick', 'boundary'];
    const str = (v) => (v === null || v === undefined ? '' : String(v));

    /**
     * A function from SWEREF 99 TM to the model's own coordinates (metres): the inverse of a placement's `toTM`, from its local
     * affine form at the origin refined by Newton's method (exact for a map conversion to SWEREF 99 TM, and within a millimetre for
     * the local zones and a site's latitude and longitude). Null when the placement cannot be inverted.
     * @param {{toTM: (x: number, y: number) => number[]}} place @returns {((e: number, n: number) => number[])|null}
     */
    function fromTMOf(place) {
      const o = place.toTM(0, 0); const ex = place.toTM(1, 0); const ey = place.toTM(0, 1);
      const a = ex[0] - o[0]; const b = ey[0] - o[0]; const c = ex[1] - o[1]; const d = ey[1] - o[1];
      const det = a * d - b * c;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
      const solve = (de, dn) => [(d * de - b * dn) / det, (-c * de + a * dn) / det];
      return (e, n) => {
        let [x, y] = solve(e - o[0], n - o[1]);
        for (let k = 0; k < 4; k++) {
          const p = place.toTM(x, y);
          const de = e - p[0]; const dn = n - p[1];
          if (Math.abs(de) + Math.abs(dn) < 1e-7) break;
          const s = solve(de, dn); x += s[0]; y += s[1];
        }
        return [x, y];
      };
    }

    /** What a detailed plan's row is drawn as: boundary, kvarter, allman, vatten or prick, or '' when it is not drawn. */
    function kindOf(row, entry) {
      if (row.objekttyp === 'planomrade') return 'boundary';
      if (row.objekttyp === 'anvandning') return pg.formOf(row);
      if (row.objekttyp === 'egenskap' && pg.patternOf(row, entry) === 'prick') return 'prick';
      return '';
    }
    /**
     * The areas near a place as items in the model's own coordinates, bottom kind first.
     * @param {any[]} areas planCheck.areaOf of the rows (polygons in SWEREF 99 TM with their box)
     * @param {(e: number, n: number) => number[]} fromTM @param {{e: number, n: number}} at
     * @param {(area: any) => string} kindFn the kind of an area, '' to leave it out
     * @returns {Array<{kind: string, rings: number[][][], label: string}>}
     */
    function itemsOf(areas, fromTM, at, kindFn) {
      const box = [at.e - REACH, at.n - REACH, at.e + REACH, at.n + REACH];
      const out = [];
      for (const a of areas) {
        if (out.length >= MAX) break;
        if (a.box[2] < box[0] || a.box[0] > box[2] || a.box[3] < box[1] || a.box[1] > box[3]) continue;
        const kind = kindFn(a);
        if (!kind) continue;
        const label = kind === 'overview' ? [a.row.tema, a.row.namn].map(str).filter(Boolean).join(': ') : pg.subscript(str(a.row.beteckning));
        for (const rings of a.polys) if (out.length < MAX) out.push({ kind, rings: rings.map((ring) => ring.map((p) => fromTM(p[0], p[1]))), label });
      }
      return out.sort((p, q) => KINDS.indexOf(p.kind) - KINDS.indexOf(q.kind));
    }

    /** A plan's rows and the catalogue's entries (for prickmark's symbol). @param {string} id */
    async function rowsOf(id) {
      const names = (await datasets.columns(id)).map((c) => c.name);
      const handle = await datasets.ensureOpen(id);
      const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ${plan.orderOf(names)}`);
      const rows = plan.fromRows(names, r[0] ? r[0].values : []);
      const cat = await catalog.load().catch(() => null);
      return { rows, entryOf: (row) => (row.katalogreferens && cat ? cat.byId.get(String(row.katalogreferens).toLowerCase()) || null : null) };
    }

    /**
     * The plan under a model's storeys: the basis at the model's origin, the plan drawn (a detailed plan or area regulations that
     * hold the place, else the comprehensive plan whose areas are near) and its items in the model's own coordinates.
     * @param {string} modelId @param {{toTM: (x: number, y: number) => number[]}|null} place the model's placement
     * @param {any[]} list the workspace's datasets
     * @returns {Promise<{basis: string, plan: {id: string, name: string, namn: string, beteckning: string, slag: string}|null, items: any[]}|null>}
     *   null when the model is not on the map
     */
    async function underlayOf(modelId, place, list) {
      const fromTM = place ? fromTMOf(place) : null;
      if (!place || !fromTM) return null;
      const o = place.toTM(0, 0);
      const at = { e: o[0], n: o[1] };
      const r = await planBasis.basisOf(modelId, at, list);
      const told = (p) => ({ id: p.id, name: p.name, namn: p.namn, beteckning: p.beteckning, slag: p.slag });
      if (r.plans.length) {
        const p = r.plans[0];
        const { rows, entryOf } = await rowsOf(p.id);
        const areas = rows.filter((row) => /^(planomrade|anvandning|egenskap)$/.test(str(row.objekttyp))).map(planCheck.areaOf).filter(Boolean);
        return { basis: r.basis, plan: told(p), items: itemsOf(areas, fromTM, at, (a) => kindOf(a.row, entryOf(a.row))) };
      }
      for (const ds of planBasis.plansIn(list)) {
        if (!(ds.plan && ds.plan.slag === 'oversiktsplan')) continue;
        let p = null;
        try { p = await planBasis.planOf(ds); } catch (err) { D.log('plan-underlay', err); continue; }
        const items = itemsOf(p.areas, fromTM, at, () => 'overview');
        if (items.length) return { basis: r.basis, plan: told(p), items };
      }
      return { basis: r.basis, plan: null, items: [] };
    }

    return { REACH, MAX, KINDS, fromTMOf, kindOf, itemsOf, underlayOf };
  });
})();
