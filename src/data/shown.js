// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The elements a model's 3D view showed last (Bearbeta's filter, Visa bara markerade, Tidplan's day), so that Exportera can write only
 * them (P-431). Kept in memory for one model, and forgotten when its content changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/shown', ['data/datasets'], (datasets) => {
    /** @type {{datasetId: string, ids: number[]|null, marker: any}|null} */
    let current = null;
    /** @param {string} datasetId @param {number[]|null} ids the elements' STEP ids; null when all are shown */
    function set(datasetId, ids) { current = { datasetId, ids: ids ? ids.map(Number) : null, marker: datasets.contentMarker(datasetId) }; }
    /** The ids shown when only a part of the model was, else null. @param {string} datasetId @returns {number[]|null} */
    function get(datasetId) { return current && current.datasetId === datasetId && current.marker === datasets.contentMarker(datasetId) ? current.ids : null; }
    /** The rows of the elements shown; a linked model's elements have none. @param {string} datasetId @returns {Promise<number[]>} */
    async function rowids(datasetId) {
      const ids = new Set(get(datasetId) || []);
      const res = await (await datasets.ensureOpen(datasetId)).engine.exec('select rowid, id from data');
      return res[0] ? res[0].values.filter((r) => ids.has(Number(r[1]))).map((r) => Number(r[0])) : [];
    }
    return { set, get, rowids };
  });
})();
