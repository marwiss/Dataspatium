// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the copy for Bonsai (io/exporters/bonsai-drawings, P-864) carries of a model's drawings and what it leaves out, said in Exportera and
 * Dela before the file is made.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/bonsai-note', ['ui/base', 'data/datasets'], (base, datasets) => {
    const { h, t } = base;
    /** @param {any} ds the model @returns {HTMLElement} */
    function create(ds) {
      const lost = h('p', { class: 'dm-help dm-small', 'data-bonsai-lost': '' });
      const say = (keys) => { lost.textContent = t('export.bonsai.lost', { what: ['always'].concat(keys).map((k) => t('export.bonsai.lost.' + k)).join(', ') }); };
      say([]);
      Promise.all([datasets.get(ds.id), D.ensure(['kontrollera'], () => D.require('io/exporters/bonsai-drawings'))]).then(([meta, mod]) => say(mod.lostOf(meta && meta.drawings))).catch((err) => D.log('bonsai-note', err));
      return h('div', { class: 'dm-stack-xs', 'data-bonsai-note': '' }, h('p', { class: 'dm-help dm-small', text: t('export.bonsai.about') }), lost);
    }
    return { create };
  });
})();
