// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The buildings tried against a plan, kept for the plan's map and 3D view (F169 d, P4), the latest for each model:
 * *Pröva mot detaljplanen* and, for a Norwegian plan, the check against plan- og bygningsloven (G661) keep them alike. They are kept
 * with the workspace too, so that the plan shows the building when the app is opened again and the card still says that it is tried
 * (P-2607); one whose model has another file since then is left out until it is tried again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/checked-buildings', ['platform/storage/idb'], (idb) => {
    /** The most checked buildings kept for the plans' views. */
    const MAX_BUILDINGS = 24;
    const SETTING = 'planBuildings';
    const same = (/** @type {any} */ a, /** @type {any} */ b) => a.planId === b.planId && a.modelId === b.modelId;
    const listOf = (/** @type {any} */ v) => (Array.isArray(v) ? v : []);
    /** The sum of the model's file as it is (data/ifc-validation). @param {string} id @returns {Promise<string>} */
    const sumOf = async (id) => (await D.ensure(['issues'], () => D.require('data/ifc-validation'))).fileSum(id);
    /**
     * @param {any} store @param {any} building data/plan-check buildingOf
     * @param {{planId: string, modelId: string, name: string, failed: boolean, fails?: string[]}} o `fails` the provisions not met, in words
     * @returns {Promise<void>} when it is kept with the workspace
     */
    function keep(store, building, o) {
      const entry = Object.assign({}, o, { ring: building.ringLonLat, height: building.height, base: building.base, area: building.area });
      const kept = (store.get().planBuildings || []).filter((/** @type {any} */ b) => !same(b, entry));
      store.set({ planCheck: entry, planBuildings: kept.concat(entry).slice(-MAX_BUILDINGS) });
      return sumOf(entry.modelId)
        .then((sum) => idb.changeSetting(SETTING, [], (was) => listOf(was).filter((b) => !same(b, entry)).concat(Object.assign({ sum }, entry)).slice(-MAX_BUILDINGS)))
        .then(() => undefined, (err) => { D.log('checked-buildings', err); });
    }
    /**
     * The buildings tried against a plan before the app was opened, put back in the store beside those of this visit. One of a
     * dataset that is gone or in the bin is left out. @param {any} store @param {string} planId @returns {Promise<void>}
     */
    async function restore(store, planId) {
      try {
        const all = listOf(await idb.getSetting(SETTING, []));
        if (!all.some((b) => b.planId === planId)) return;
        const here = new Set((store.get().datasets || []).filter((/** @type {any} */ d) => !d.trashed).map((/** @type {any} */ d) => d.id));
        const back = [];
        for (const b of all) {
          if (b.planId !== planId || !here.has(b.modelId) || !Array.isArray(b.ring) || (store.get().planBuildings || []).some((/** @type {any} */ x) => same(x, b))) continue;
          const sum = await sumOf(b.modelId);
          if (sum !== b.sum) continue;
          const { sum: _sum, ...entry } = b;
          back.push(entry);
        }
        const now = store.get().planBuildings || [];
        const more = back.filter((b) => !now.some((/** @type {any} */ x) => same(x, b)));
        if (more.length) store.set({ planBuildings: more.concat(now).slice(-MAX_BUILDINGS) });
      } catch (err) { D.log('checked-buildings', err); }
    }
    return { keep, restore, SETTING, MAX_BUILDINGS };
  });
})();
