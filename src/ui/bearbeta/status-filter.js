// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Status among a model's filters (P-959): a box for each status the model has (Status in Pset_*Common) and one for the elements
 * without one, so that several are shown and hidden at once. The filter's text holds the statuses shown (data/model statusText):
 * empty when all are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/status-filter', ['ui/base', 'data/model'], (base, model) => {
    const { h, t, i18n } = base;
    /** A status in words; one of another program's as the file writes it. @param {string} name */
    const said = (name) => (name === model.NO_STATUS ? t('model.filter.status.none') : i18n.has('model.status.' + name) ? t('model.status.' + name) : name);
    /**
     * @param {Array<{name: string, count: number}>} list the statuses the model has
     * @param {string} value the filter's text now @param {(value: string) => void} onChange
     * @returns {HTMLElement}
     */
    function create(list, value, onChange) {
      const names = list.map((x) => String(x.name)).concat(model.NO_STATUS); const shown = new Set(value ? model.statusesOf(value) : names);
      return h('fieldset', { class: 'dm-stack-xs', 'data-model-status-filter': '', 'data-tip': t('model.filter.status.tip') }, h('legend', { class: 'dm-small', text: t('model.edit.props.status') }),
        h('div', { class: 'dm-row-wrap' }, names.map((name) => {
          const box = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', checked: shown.has(name) ? true : null, 'data-model-status-shown': name })); const own = list.find((x) => String(x.name) === name);
          box.addEventListener('change', () => { if (box.checked) shown.add(name); else shown.delete(name); onChange(names.every((n) => shown.has(n)) ? '' : model.statusText(names.filter((n) => shown.has(n)))); });
          return h('label', { class: 'dm-check' }, box, h('span', { text: said(name) + (own ? ` (${i18n.formatNumber(own.count || 0)})` : '') }));
        })));
    }
    return { create, said };
  });
})();
