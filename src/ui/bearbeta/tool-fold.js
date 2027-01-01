// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A tool's fields folded to one row on a phone (R3): what is being made and the measures it is made with, and Ändra, which opens the fields. Most is
 * drawn with the measures as they are, and the drawing keeps the height. What the fields say is wrong opens them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/tool-fold', ['ui/base', 'ui/icons'], (base, icons) => {
    const { h, t } = base;
    const PHONE = '(max-width: 759px)';
    /** "Tjocklek (m)" and 0,2 as "Tjocklek 0,2 m". */
    const told = (/** @type {string} */ label, /** @type {string} */ value) => { const [, name, unit] = /^(.*?)\s*(?:\(([^()]*)\))?$/.exec(label) || ['', label, '']; return [name, value, unit].filter(Boolean).join(' '); };

    /**
     * The values a tool draws with, in short: the type chosen and the numbers in the order of the fields.
     * @param {HTMLElement} fields @returns {string}
     */
    function valuesOf(fields) {
      const box = fields.querySelector('[data-model-tools-fields]'); if (!box) return '';
      return Array.from(box.querySelectorAll('dm-input[inputmode="decimal"], dm-input[type="number"], dm-select[data-model-tools-type]')).map((/** @type {any} */ el) => {
        const value = String(el.value || '').trim(); if (!value) return '';
        if (el.tagName !== 'DM-SELECT') return told(el.getAttribute('label') || '', value);
        const chosen = el.control && el.control.selectedOptions ? el.control.selectedOptions[0] : null; return chosen ? chosen.textContent.trim() : '';
      }).filter(Boolean).join(' · ');
    }

    /** @param {{changed: () => void}} o changed: the window became or stopped being a phone's */
    function create(o) {
      const media = typeof matchMedia === 'function' ? matchMedia(PHONE) : null;
      const head = h('span', { class: 'dm-tool-fold-head' }); const values = h('span', { class: 'dm-tool-fold-values', 'data-model-tools-values': '' });
      const el = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-tool-fold', 'data-model-tools-fold': '' },
        h('summary', null, h('span', { class: 'dm-tool-fold-said' }, head, values), h('span', { class: 'dm-tool-fold-more' }, t('common.edit'), h('span', { class: 'dm-tool-fold-arrow', 'aria-hidden': 'true' }, icons.icon('chevron-down', 16))))));
      let tool = ''; let body = /** @type {HTMLElement|null} */ (null);
      const sync = () => { if (body) { const text = valuesOf(body); if (values.textContent !== text) values.textContent = text; values.hidden = !text; } };
      el.addEventListener('change', sync);
      if (media) media.addEventListener('change', o.changed);
      return {
        on: () => !!media && media.matches, sync,
        /** The row with the heading and the fields given; another tool than before starts folded. @param {HTMLElement|null} heading @param {string} of @param {HTMLElement} fields */
        show(heading, of, fields) {
          base.replace(head, heading); body = fields; if (fields.parentElement !== el) el.append(fields);
          if (of !== tool) { tool = of; el.open = !!fields.querySelector('[data-model-tools-fields] :is(.dm-error, [error])'); }
          sync(); return el;
        },
        /** The tool was let go of: the next one starts folded, also the same again. */
        off() { tool = ''; },
        destroy() { if (media) media.removeEventListener('change', o.changed); },
      };
    }
    return { create, valuesOf };
  });
})();
