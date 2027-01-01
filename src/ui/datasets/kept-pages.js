// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which of Hantera's pages below the tree have something of the person's own in them (H4): fetches that can be repeated, flows and watches,
 * what the library can share, and servers. The others stand folded under Mer i arbetsytan. Only counted in the browser's storage, never read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/kept-pages', ['platform/storage/idb', 'api/connectors'], (idb, connectors) => {
    /** @returns {Promise<{flows: boolean, library: boolean, servers: boolean}>} */
    async function filled() {
      const d = await idb.open(); const settings = (/** @type {string} */ prefix) => d.settings.where('key').startsWith(prefix).count();
      const [flows, watches, documents, notebooks, scripts, sources] = await Promise.all([settings('flow:'), settings('watch:'), d.documents.count(), d.notebooks.count(), d.scripts.count(), connectors.own()]);
      return { flows: flows + watches > 0, library: documents + notebooks + scripts > 0, servers: sources.some((/** @type {any} */ c) => c.family && c.family.type === 'opencde') };
    }
    return { filled };
  });
})();
