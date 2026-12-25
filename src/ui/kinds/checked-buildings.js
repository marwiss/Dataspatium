// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The buildings tried against a plan, kept for the plan's map and 3D view while the app runs (F169 d, P4), the latest for each model:
 * *Pröva mot detaljplanen* and, for a Norwegian plan, the check against plan- og bygningsloven (G661) keep them alike.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/checked-buildings', [], () => {
    /** The most checked buildings kept for the plans' views. */
    const MAX_BUILDINGS = 24;
    /**
     * @param {any} store @param {any} building data/plan-check buildingOf
     * @param {{planId: string, modelId: string, name: string, failed: boolean, fails?: string[]}} o `fails` the provisions not met, in words
     */
    function keep(store, building, o) {
      const entry = Object.assign({}, o, { ring: building.ringLonLat, height: building.height, base: building.base, area: building.area });
      const kept = (store.get().planBuildings || []).filter((/** @type {any} */ b) => !(b.planId === entry.planId && b.modelId === entry.modelId));
      store.set({ planCheck: entry, planBuildings: kept.concat(entry).slice(-MAX_BUILDINGS) });
    }
    return { keep, MAX_BUILDINGS };
  });
})();
