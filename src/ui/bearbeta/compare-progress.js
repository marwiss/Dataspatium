// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How far a comparison of two models has come, and Avbryt (P-2126): the line under the button of Jämför versioner, Byggt enligt lovet
 * and Granska lovmodellen. The line is one element that stays while the panel round it is drawn again. The comparison itself notices
 * the stop where it can (data/model-diff, viz/model-draw), so until then the line says that it is being stopped.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/compare-progress', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    function create() {
      let stopping = /** @type {AbortController|null} */ (null);
      const line = h('p', { class: 'dm-help dm-xs', role: 'status', 'data-compare-phase': '' });
      const say = (/** @type {string} */ text) => { if (!stopping || !stopping.signal.aborted) line.textContent = text; };
      return {
        say,
        /** A comparison begins. @param {(() => void)|null} [stop] what Avbryt calls, for a comparison with a signal of its own @returns {AbortSignal} aborted by Avbryt */
        begin(stop) { stopping = new AbortController(); if (stop) stopping.signal.addEventListener('abort', stop); line.textContent = ''; return stopping.signal; },
        end() { stopping = null; line.textContent = ''; },
        stop() { if (!stopping) return; say(t('compare.stopping')); stopping.abort(); },
        /** data/model-diff's onProgress. @param {any} p */
        tell(p) {
          if (p && (p.phase === 'shapes' || p.phase === 'measures') && p.total) say(t(p.phase === 'measures' ? 'compare.anew.phase' : 'compare.shapes.phase', { done: i18n.formatNumber(p.done), total: i18n.formatNumber(p.total) }));
        },
        /** The line, with Avbryt while something can be stopped. @returns {HTMLElement} */
        row() {
          const button = !stopping ? null : /** @type {any} */ (basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', disabled: stopping.signal.aborted, title: t('compare.stop.tip'), 'data-compare-stop': '', onClick: () => { button.disabled = true; this.stop(); } }));
          return h('div', { class: 'dm-row-wrap' }, line, button);
        },
      };
    }
    return { create };
  });
})();
