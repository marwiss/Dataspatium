// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The text of a German plan in XPlanGML as the plan's facts and rows: io/importers/gml and the reader of its kind (data/plan-xplan,
 * data/plan-xplan-fp). Pure, so that it runs on the page and in the worker for large files (data/xplan-worker) alike.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-read', ['io/importers/gml', 'data/plan-xplan', 'data/plan-xplan-fp'], (gml, xplan, xplanFp) => {
    /** @param {string} text @returns {Promise<{format: string, plan: any, rows: any[], sheets: any}>} */
    async function read(text) {
      // The standard has no document type declaration; one could make the file grow without end.
      if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error(D.t('plan.delivery.err.doctype'));
      const got = await gml.read(text, { objects: xplan.OBJECTS });
      // A file with both is its Bebauungsplan; what is left of the other plan is told with what was not read.
      const parsed = (!got.features.some((/** @type {any} */ f) => f.type === 'BP_Plan') && got.features.some((/** @type {any} */ f) => f.type === 'FP_Plan') ? xplanFp : xplan).read(got, xplan.versionOf(text.slice(0, 65536)));
      if (!parsed.plans) throw new Error(D.t('plan.err.noplan.de'));
      if (parsed.plans > 1) throw new Error(D.t(parsed.plan.slag === 'oversiktsplan' ? 'plan.err.many.fp' : 'plan.err.many', { n: parsed.plans }));
      // Many older plans are only their outline and a scanned map: said on the plan, so that an empty map is not read as a plan without rules.
      if (!parsed.rows.some((/** @type {any} */ r) => r.objekttyp !== 'planomrade' && r.tema !== xplanFp.OUTLINE && r.geometri)) parsed.plan.anteckning = D.t('plan.xplan.outline');
      return { format: parsed.plan.format, plan: parsed.plan, rows: parsed.rows, sheets: parsed.sheets };
    }
    return { read };
  });
})();
