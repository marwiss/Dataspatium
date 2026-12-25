// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The person's own rules in the card Möbelkontroll (P-429; analysis/furniture-rules): a line per rule with what it holds for and the free
 * depth, in the order they are tried, and a button for a new one. A line without a word or a depth is not kept and not used.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/furniture-rules', ['ui/base', 'ui/basic', 'analysis/furniture-rules'], (base, basic, rules) => {
    const { h, t, replace } = base;
    /**
     * @param {Array<{what: string, front: any}>} list the lines, changed in place @param {() => void} changed
     * @returns {HTMLElement}
     */
    function create(list, changed) {
      const el = h('div', { class: 'dm-stack-xs', 'data-furniture-rules': '' });
      const field = (r, key, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('furniture.rules.' + key), ['data-furniture-rule-' + key]: '' }, attrs)));
        input.value = String(r[key] ?? '');
        input.addEventListener('change', () => { r[key] = input.value; changed(); });
        return input;
      };
      function draw() {
        replace(el,
          h('h4', { text: t('furniture.rules') }),
          h('p', { class: 'dm-help dm-xs', text: t('furniture.rules.help') }),
          list.map((r, i) => h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('furniture.rules.one', { n: i + 1 }), 'data-furniture-rule': String(i) },
            field(r, 'what', { maxlength: '80', placeholder: t('furniture.rules.what.example') }), field(r, 'front', { type: 'number', min: '0', max: '5', step: '0.05' }),
            basic.button({ icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, label: t('furniture.rules.remove'), title: t('furniture.rules.remove'), 'data-furniture-rule-remove': '', onClick: () => { list.splice(i, 1); changed(); draw(); } }))),
          list.length < rules.MOST ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('furniture.rules.add'), icon: 'plus', size: 'sm', title: t('furniture.rules.add.tip'), 'data-furniture-rule-add': '', onClick: () => {
            list.push({ what: '', front: '' }); draw();
            const last = /** @type {any} */ (el.querySelector(`[data-furniture-rule="${list.length - 1}"] dm-input`)); if (last) last.focus();
          } })) : null);
      }
      draw();
      return el;
    }
    return { create };
  });
})();
