// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One line where a model's file leaves the app (Exportera and Dela, B-201), when its georeference is written in a way other programs
 * read differently and a step can put it right (data/model-links georefWarning), with a button to the section Georeferering in
 * Bearbeta. It stops nothing, and is hidden when there is nothing to say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/georef-note', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t } = base;
    /**
     * @param {any} ctx shell context @param {any} ds the dataset
     * @returns {HTMLElement|null} null for what is no IFC model with its file; else the line, shown once the file has been read
     */
    function create(ctx, ds) {
      const m = ds && ds.kind === 'model' ? ds.model || {} : null;
      if (!m || !/^IFC/i.test(String(m.schema || '')) || m.geometry === 'server' || m.geometry === 'mesh') return null;
      const el = h('div', { class: 'dm-row-wrap', 'data-georef-note': '', hidden: true });
      D.ensure(['draw'], () => D.require('data/model-links').georefWarning(ds.id)).then((key) => {
        if (!key) return;
        el.setAttribute('data-georef-note', key);
        el.append(h('span', { class: 'dm-warn dm-small', text: t('georef.warn.' + key) }), basic.button({ title: t('tip.georef'), label: t('georef.warn.open'), icon: 'map-pin', size: 'sm', variant: 'ghost', 'data-georef-open': '',
          onClick: () => { D.require('data/open-in').open(ctx, ds.id, { openModelGeoref: { datasetId: ds.id } }); } }));
        el.hidden = false;
      }).catch((err) => D.log('georef-note', err));
      return el;
    }
    return { create };
  });
})();
