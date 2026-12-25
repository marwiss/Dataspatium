// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The model's file as it was before (P-2244): out of what Ångra holds and out of the versions saved with the dataset, newest first, each opened only when it is asked for. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-past', ['data/datasets', 'data/recipes', 'data/dataset-files', 'engines/sqlite'], (datasets, recipes, files, sqlite) => {
    /** The IFC file in a dataset's bytes. @param {ArrayBuffer} whole @returns {Promise<Uint8Array|null>} */
    async function fileIn(whole) {
      const engine = new sqlite.SqliteEngine(); await engine.start();
      try {
        await engine.open(whole.slice(0)); const r = await engine.exec(`select bytes from ${files.TABLE} where kind = 'original' order by name limit 1`); const raw = r[0] && r[0].values[0] ? r[0].values[0][0] : null;
        return raw ? (raw instanceof Uint8Array ? raw : new Uint8Array(raw)) : null;
      } finally { engine.terminate(); }
    }
    /** @param {string} id @returns {Promise<Array<{key: string, label: string, bytes: () => Promise<Uint8Array|null>}>>} */
    async function copies(id) {
      const turn = Date.now().toString(36); const held = await recipes.copies(id); const saved = (await datasets.listVersions(id)).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => b.n - a.n);
      const read = async (/** @type {() => Promise<ArrayBuffer|null>} */ of) => { const whole = await of(); return whole ? fileIn(whole) : null; };
      return held.map((/** @type {any} */ x, /** @type {number} */ i) => ({ key: `${id}:undo:${turn}:${i}`, label: x.label, bytes: () => read(x.bytes) })).concat(saved.map((/** @type {any} */ v) => ({ key: `${id}:v${v.n}`, label: String(v.label || ''), bytes: () => read(() => datasets.versionBytes(id, v.n)) })));
    }
    /** The versions before the one opened that the server has of a model, newest first, each fetched only when it is asked for (P-2280). @param {any} opencde api/families/opencde @param {any} connector @param {any} cde the dataset's source @returns {Promise<Array<{key: string, label: string, bytes: () => Promise<Uint8Array|null>}>>} */
    async function serverCopies(opencde, connector, cde) {
      const at = Number(cde.versionIndex); const all = (await opencde.documentVersions(connector, [cde.documentId])).filter((/** @type {any} */ v) => v && v.links && v.links.document_version_download && !(Number(v.version_index) >= at)).sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.version_index) - Number(a.version_index));
      return all.map((/** @type {any} */ v) => ({ key: `cde:${cde.connectorId}:${cde.documentId}:${v.version_index}`, label: String(v.version_number || v.version_index), bytes: async () => { const file = await opencde.downloadVersion(connector, v); return new Uint8Array(await file.arrayBuffer()); } }));
    }
    return { copies, serverCopies, fileIn };
  });
})();
