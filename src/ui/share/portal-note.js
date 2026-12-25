// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a dataset's description by DCAT-AP-SE (data/dcat) still lacks, said in Exportera before the file is written, with the way to the
 * tab Portalbeskrivning in Hantera where it is filled in (J144).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/portal-note', ['ui/base', 'ui/basic', 'data/datasets'], (base, basic, datasets) => {
    const { h, t, replace } = base;
    /** @param {any} ctx shell context @param {any} ds the dataset @returns {HTMLElement} */
    function create(ctx, ds) {
      const el = h('div', { class: 'dm-stack-xs', 'data-portal-note': '' });
      const say = (meta, dcat) => {
        const d = dcat.of(meta); const left = dcat.missing(d);
        const words = (left.length ? [t('dcat.missing', { list: left.map((k) => t('dcat.' + k)).join(', ') })] : []).concat(dcat.wrong(d).map((k) => t('dcat.wrong.' + k)));
        el.setAttribute('data-portal-note', left.join(' '));
        replace(el, h('p', { class: words.length ? 'dm-warn dm-small' : 'dm-help dm-small', text: words.length ? words.join(' ') : t('dcat.complete') }),
          h('p', { class: 'dm-help dm-small', text: t('dcat.noaddress') }),
          h('div', { class: 'dm-row' }, basic.button({ label: t('dcat.tab'), icon: 'pencil', size: 'sm', title: t('dcat.open.tip'), 'data-portal-open': '',
            onClick: () => { ctx.store.set({ selectedId: ds.id, datasetTab: 'describe' }); ctx.shell.activate('hantera'); } })));
      };
      Promise.all([datasets.get(ds.id), D.ensure(['cards'], () => D.require('data/dcat'))]).then(([meta, dcat]) => say(meta || ds, dcat)).catch((err) => D.log('portal-note', err));
      return el;
    }
    return { create };
  });
})();
