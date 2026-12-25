// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The detailed plan's boundaries as lines of a site model (P-635): the areas of a digital plan of the workspace (data/plan: rows
 * with their geometry) become closed lines on the plot, each a create_property_line (IfcAnnotation):
 * - the plan's own boundary (planområdesgräns) and the uses' (användningsgräns), told apart by ObjectType;
 * - land that may not be built on (prickmark) as IFC's setback line, which is what that kind is for;
 * - the other provisions' areas (egenskapsgräns).
 * They come in that order, so that the plan's boundary is there when a change set cannot hold them all, and an area two rows share is
 * drawn once, as the first of them. The lines are drawn as the plan's data gives them; what applies is the decided plan.
 * A repealed or replaced plan is not offered, and a proposal says that it is one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-plan-lines', ['data/plan-basis', 'data/plan-geometry', 'data/plan-catalog'], (planBasis, pg, catalog) => {
    /** The lines in the order they come, with the ObjectType written; prickmark keeps the core's own SETBACK. */
    const OBJECT = { plan: 'PLANBOUNDARY', use: 'LANDUSEBOUNDARY', prick: null, prop: 'PROVISIONBOUNDARY' };
    const ORDER = Object.keys(OBJECT);
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const factsOf = (ds) => (ds && ds.plan) || {};

    /** Whether a dataset is a Swedish detailed plan or area regulations that has not ended. @param {any} ds */
    const usable = (ds) => planBasis.plansIn([ds]).length > 0 && factsOf(ds).slag !== 'oversiktsplan' && planBasis.notInForce(factsOf(ds).status, factsOf(ds).datumLagakraft) !== 'upphord';
    /** A plan's name as it is offered: a proposal says so. @param {any} ds */
    const labelOf = (ds) => (planBasis.notInForce(factsOf(ds).status, factsOf(ds).datumLagakraft) === 'forslag' ? D.t('sitemodel.plan.proposal', { name: ds.name }) : ds.name);

    /**
     * What the plan is, as set_document takes it beside its name: its designation, and in words whether and since when it applies.
     * @param {any} ds @returns {{identification: string|null, said: string}}
     */
    function documentOf(ds) {
      const f = factsOf(ds); const day = str(f.datumLagakraft).slice(0, 10);
      const said = planBasis.notInForce(f.status, f.datumLagakraft) === 'forslag' ? D.t('sitemodel.plan.notyet', { status: str(f.status) }) : day ? D.t('sitemodel.plan.force', { day }) : str(f.status) ? D.t('sitemodel.plan.status', { status: str(f.status) }) : '';
      return { identification: str(f.beteckning).slice(0, 200) || null, said };
    }

    /** What a row is drawn as, or '' for none. */
    function kindOf(row, entry) {
      if (row.objekttyp === 'planomrade') return 'plan';
      if (row.objekttyp === 'anvandning') return 'use';
      if (row.objekttyp !== 'egenskap') return '';
      return pg.patternOf(row, entry) === 'prick' ? 'prick' : 'prop';
    }
    /** A ring told by its corners, wherever it starts and whichever way it goes. */
    const keyOf = (ring) => ring.map((p) => Math.round(p[0] * 20) + ',' + Math.round(p[1] * 20)).sort().join(' ');

    /**
     * The plan's lines in the project's coordinates, in the order they are to be drawn.
     * @param {Array<{type: string, parts: any[], values: Record<string, any>}>} rows as data/site-parts reads a dataset
     * @param {(ring: number[][]) => number[][]} tidy an outline without its closing point
     * @returns {Promise<Array<{ring: number[][], kind: string, name: string, object: string|null}>>}
     */
    async function linesOf(rows, tidy) {
      const cat = await catalog.load().catch(() => null);
      const seen = new Set(); const out = [];
      const known = rows.filter((r) => r.type === 'Polygon').map((r) => ({ r, kind: kindOf(r.values, cat && r.values.katalogreferens ? cat.byId.get(str(r.values.katalogreferens).toLowerCase()) || null : null) }));
      for (const kind of ORDER) {
        for (const { r } of known.filter((x) => x.kind === kind)) {
          const code = pg.subscript(str(r.values.beteckning));
          const name = [D.t('sitemodel.plan.' + kind), code].filter(Boolean).join(' ').slice(0, 120);
          for (const ring of r.parts.flat().map(tidy)) {
            const key = keyOf(ring);
            if (ring.length < 3 || seen.has(key)) continue;
            seen.add(key); out.push({ ring, kind, name, object: OBJECT[kind] });
          }
        }
      }
      return out;
    }
    return { ORDER, usable, labelOf, documentOf, linesOf };
  });
})();
