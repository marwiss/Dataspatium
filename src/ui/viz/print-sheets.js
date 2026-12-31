// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Skriv ut (X2, F868 a): the sheets of a model's drawing on the browser's own printer, each on a page of its paper's size and in its
 * scale. The sheets are laid in the page itself, since the drawings' typeface is loaded there (viz/plan-font), and the rest of the app
 * is left out of the print by the class dm-printing (ui/shell/shell.css). They are taken away when the printing is over.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/print-sheets', ['ui/base'], (base) => {
    const { h } = base;
    /** Takes the sheets of the last printing away. */
    let clear = () => {};
    /**
     * @param {Array<{svg: string, width: number, height: number}>} pages the sheets, each with its paper in millimetres
     */
    function print(pages) {
      clear();
      const names = pages.map((p) => `${p.width}x${p.height}`); const kinds = Array.from(new Set(names));
      const size = (/** @type {string} */ n) => n.split('x').map((v) => v + 'mm').join(' ');
      // One size is the page's own, which every browser takes; several papers need named pages.
      const style = h('style', { text: kinds.length === 1 ? `@page { size: ${size(kinds[0])}; margin: 0; }` : '@page { margin: 0; }\n' + kinds.map((n, i) => `@page sheet${i} { size: ${size(n)}; margin: 0; }`).join('\n') });
      const host = h('div', { class: 'dm-print-sheets', 'data-print-sheets': '', 'aria-hidden': 'true' }, pages.map((p, i) => {
        const svg = new DOMParser().parseFromString(p.svg, 'image/svg+xml').documentElement;
        if (svg.nodeName.toLowerCase() !== 'svg') throw new Error('the sheet is no SVG');
        return h('div', { class: 'dm-print-sheet', style: kinds.length > 1 ? { page: 'sheet' + kinds.indexOf(names[i]) } : {} }, document.importNode(svg, true));
      }));
      const root = document.documentElement;
      const done = () => { removeEventListener('afterprint', done); host.remove(); style.remove(); root.classList.remove('dm-printing'); clear = () => {}; };
      clear = done;
      document.head.append(style); document.body.append(host); root.classList.add('dm-printing');
      addEventListener('afterprint', done);
      window.print();
    }
    return { print };
  });
})();
