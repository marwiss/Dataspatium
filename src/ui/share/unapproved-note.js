// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One line before a model leaves the app, in Dela's Till CDE and in Hantera's Ladda upp (P-2433): that the steps in Ändringar which are not
 * approved are not in the file and stay here, with a button to them. Hidden for a model without any, and for what is no model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/unapproved-note', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    /** @param {any} ctx the mode's @param {any} ds the dataset @param {(() => void)|null} [show] another way to the changes than from here to Rita; null for none @returns {HTMLElement|null} */
    function create(ctx, ds, show) {
      if (!ds || ds.kind !== 'model') return null;
      const el = h('div', { class: 'dm-row-wrap', 'data-unapproved-note': '', hidden: true });
      const go = show === undefined ? () => { ctx.store.set({ selectedId: ds.id }); ctx.shell.activate('rita'); } : show;
      D.ensure(['model'], () => D.require('data/model-drafts').count(ds.id)).then((n) => {
        if (!n) return;
        el.setAttribute('data-unapproved-note', String(n));
        el.append(h('span', { class: 'dm-small dm-warn dm-grow', text: t('cde.send.unapproved', { n: i18n.formatNumber(n) }) }));
        if (go) el.append(basic.button({ label: t('cde.send.unapproved.show'), icon: 'pen-tool', size: 'sm', title: t('cde.send.unapproved.show.tip'), 'data-unapproved-show': '', onClick: go }));
        el.hidden = false;
      }).catch((err) => D.log('unapproved-note', err));
      return el;
    }
    return { create };
  });
})();
