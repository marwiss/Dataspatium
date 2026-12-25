// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tells the person what a copy fetched from the own server belongs to (P-2300, data/home-link), or what is missing for the link. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/home-told', ['data/home-link', 'data/datasets', 'ui/overlays'], (link, datasets, overlays) => {
    /** @param {any} connector @param {string} id the dataset just fetched @returns {Promise<string>} what came of it (home-link read) */
    async function read(connector, id) {
      const r = await link.read(connector, id);
      if (r.state !== 'none') overlays.toast.show(D.t('cde.homes.read.' + r.state, { name: String(((await datasets.get(id)) || {}).name || ''), host: r.host || '' }), { kind: r.state === 'linked' ? 'ok' : 'warn', timeout: 10000 });
      return r.state;
    }
    return { read };
  });
})();
