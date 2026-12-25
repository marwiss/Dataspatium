// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the search of the made websites has in common (P-1732): how words are compared and how the keys work in the field and among the hits.
 * `find` is a standalone function without outer references, which a site carries in its script as text: `const F = (${webFind.find})();`.
 *
 * - `fold(text)`: small letters without accents, but å, ä and ö are letters of their own; as long as the text, so that a place in one is
 *   the same place in the other;
 * - `terms(text)`: the words that are sought, each of which has to be found;
 * - `keys(o)`: arrow down and Enter in the field, arrows among the hits, and Esc, which empties the search and goes back to the field.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/web-find', [], () => {
    /** @returns {{fold: (text: any) => string, terms: (text: any) => string[], keys: (o: {field: any, list: any, hits: () => any[], empty: () => void, now?: () => void}) => void}} */
    function find() {
      const fold = (text) => String(text || '').toLowerCase().replace(/[^\x00-\x7fåäö]/g, (c) => c.normalize('NFD').charAt(0) || c);
      const terms = (text) => fold(text).trim().split(/\s+/).filter(Boolean);
      /** @param {any} o `field` is written in, `list` holds the hits, `hits` gives the links in sight in their order, `empty` empties the search and `now` searches at once */
      function keys(o) {
        const clear = (e) => { e.preventDefault(); o.empty(); o.field.focus({ preventScroll: true }); };
        o.field.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') { if (o.field.value) clear(e); return; } if (e.key !== 'Enter' && e.key !== 'ArrowDown') return;
          if (o.now) o.now(); const first = o.hits()[0]; if (!first) return; e.preventDefault(); if (e.key === 'Enter') first.click(); else first.focus();
        });
        o.list.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') { clear(e); return; } if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          const hits = o.hits(); const at = hits.indexOf(document.activeElement); if (at < 0) return; e.preventDefault(); const to = at + (e.key === 'ArrowDown' ? 1 : -1); (to < 0 ? o.field : hits[Math.min(to, hits.length - 1)]).focus();
        });
      }
      return { fold, terms, keys };
    }
    return { find };
  });
})();
