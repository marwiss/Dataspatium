// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The references a server refused a model for (P-310, data/dangling): each with the record it stands in, its attribute, what it lacks
 * and where that is, and a button that opens the record in Bearbeta's STEP-kod with the attribute's box open. Dela's Till CDE shows it
 * under the refusal, and Hantera's sending in a dialog.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/dangling-list', ['ui/base', 'ui/basic', 'data/dangling'], (base, basic, dangling) => {
    const { h, t, i18n, replace } = base;
    const PAGE = 25;
    /** One reference in words. @param {any} x */
    const words = (x) => t(x.attribute ? 'dangling.line.attribute' : 'dangling.line', { type: x.type, id: '#' + x.id, guid: x.guid ? ' ' + x.guid : '', attribute: x.attribute, missing: '#' + x.missing });
    /** Bearbeta on the model, in STEP-kod at one of the references. @param {any} ctx @param {string} datasetId @param {number} index */
    function open(ctx, datasetId, index) {
      D.require('data/open-in').open(ctx, datasetId, { openModelStep: { datasetId, index } });
    }
    /**
     * The list for a dataset, or null when nothing was refused. `onOpen` is told before Bearbeta opens (a dialog closes itself).
     * @param {any} ctx @param {string} datasetId @param {{onOpen?: () => void}} [options]
     */
    function create(ctx, datasetId, options = {}) {
      const found = dangling.of(datasetId);
      if (!found) return null;
      let shown = PAGE;
      const el = h('div', { class: 'dm-stack-sm', 'data-dangling': String(found.count) });
      const go = (index) => { if (options.onOpen) options.onOpen(); open(ctx, datasetId, index); };
      function render() {
        replace(el,
          h('h4', { text: t('dangling.title', { n: i18n.formatNumber(found.count) }) }),
          h('p', { class: 'dm-small', text: t('dangling.hint.' + found.origin) }),
          h('ul', { class: 'dm-list dm-xs' }, found.list.slice(0, shown).map((x, i) => h('li', { class: 'dm-row', 'data-dangling-row': String(x.id) },
            h('span', { class: 'dm-grow dm-small' }, words(x), x.why ? h('span', { class: 'dm-help', text: ' ' + t('dangling.why.' + x.why) }) : null),
            basic.button({ label: t('dangling.go'), icon: 'code', size: 'sm', title: t('dangling.go.tip', { id: '#' + x.id }), 'data-dangling-go': String(i), onClick: () => go(i) })))),
          found.list.length > shown ? basic.button({ label: t('dangling.more'), size: 'sm', variant: 'ghost', title: t('dangling.more.tip'), 'data-dangling-more': '', onClick: () => { shown += PAGE; render(); } })
            : found.count > found.list.length ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(found.count - found.list.length) }) }) : null);
      }
      render();
      return el;
    }
    return { create, open, words };
  });
})();
