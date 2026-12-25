// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A chart of colours to choose from (data/color-chart), folded beside a colour field: a button per colour with its name as its tip,
 * the chosen one marked. The arrow keys go between the colours, as in a grid.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/color-chart', ['ui/base', 'data/color-chart'], (base, chart) => {
    const { h, t } = base;
    /** @param {{value?: string, onPick: (hex: string) => void}} o @returns {HTMLElement} */
    function create(o) {
      const now = String(o.value || '').toLowerCase();
      const cells = chart.ROWS.map((row) => row.map((x) => {
        const b = h('button', { type: 'button', class: 'dm-color-cell', 'aria-label': chart.nameOf(x), 'data-tip': `${chart.nameOf(x)} ${x.hex}`, 'aria-pressed': String(x.hex === now), 'data-color': x.hex, tabindex: '-1', onclick: () => { for (const c of cells.flat()) c.setAttribute('aria-pressed', String(c === b)); o.onPick(x.hex); } });
        b.style.background = x.hex;
        return b;
      }));
      const first = cells.flat().find((c) => c.getAttribute('aria-pressed') === 'true') || cells[0][0];
      first.tabIndex = 0;
      const move = (ev) => {
        const r = cells.findIndex((row) => row.includes(/** @type {any} */ (ev.target))); if (r < 0) return;
        const c = cells[r].indexOf(/** @type {any} */ (ev.target));
        const [dr, dc] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[ev.key] || [0, 0];
        if (!dr && !dc) return;
        const row = cells[Math.max(0, Math.min(cells.length - 1, r + dr))]; const to = row[Math.max(0, Math.min(row.length - 1, c + dc))];
        ev.preventDefault(); /** @type {any} */ (ev.target).tabIndex = -1; to.tabIndex = 0; to.focus();
      };
      return h('details', { class: 'dm-more', 'data-color-chart': '' }, h('summary', { text: t('colorchart.title') }),
        h('div', { class: 'dm-color-chart', role: 'group', 'aria-label': t('colorchart.title'), onkeydown: move }, cells.map((row) => h('div', { class: 'dm-color-row' }, row))),
        h('p', { class: 'dm-help dm-xs', text: t('colorchart.about') }));
    }
    return { create };
  });
})();
