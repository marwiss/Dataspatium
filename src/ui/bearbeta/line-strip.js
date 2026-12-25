// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The strip along a road's line in the model's 3D view (P-1945, viz/line-strip): what its colours mean, and the button that takes it away.
 * It is put there from a card in Kontrollera, such as Sikt längs väg; the model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/line-strip', ['ui/base', 'ui/basic', 'viz/line-strip'], ({ h, t }, basic, strip) => {
    /** @param {{handle: () => any, model: () => any, changed: () => void}} o changed: the panel is to be drawn again */
    function create(o) {
      const id = () => (o.model() || {}).id || '';
      const paint = () => { const hd = o.handle(); const kept = strip.of(id()); if (hd && hd.setStrip) hd.setStrip(kept ? kept.paint : null); };
      const stop = strip.onChange((of) => { if (of === id()) { paint(); o.changed(); } });
      const swatch = (/** @type {number[]} */ c) => { const x = h('span', { class: 'dm-legend-swatch' }); x.style.background = `rgb(${c.join(',')})`; return x; };
      function part() {
        const kept = strip.of(id()); if (!kept) return null;
        return h('div', { class: 'dm-stack-xs', 'data-line-strip': '' },
          h('ul', { class: 'dm-model-issues-legend dm-row-wrap' }, ['ok', 'short', 'none'].map((k) => h('li', { class: 'dm-small' }, swatch(strip.COLORS[k]), h('span', { text: kept.words[k] })))),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('sight.strip.away'), icon: 'x', size: 'sm', title: t('sight.strip.away.tip'), 'data-line-strip-away': '', onClick: () => strip.keep(id(), null) })));
      }
      /** What the road is painted by: the section's heading. */ const title = () => { const kept = strip.of(id()); return kept ? kept.words.title : ''; };
      return { part, title, attach: paint, destroy: stop };
    }
    return { create };
  });
})();
