// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Diagram över skevningen (P-2172): how a road's crossfall changes along its line, from its events (data/line-events), the left side whole
 * and the right one dashed, or one curve when they are the same. Shown in the line's own dialog as it is changed (ui/bearbeta/line-form)
 * and under Linjeföring (ui/bearbeta/detail-sections). Where the way between two values is not said the curve breaks.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/line-event-diagram', ['ui/base', 'data/line-events', 'ui/kinds/line-diagram'], (base, lineEvents, diagram) => {
    const { h, t, i18n } = base; const fmt = (/** @type {number} */ v) => (v > 0 ? '+' : v < 0 ? '−' : '') + i18n.formatNumber(Math.abs(v), { maximumFractionDigits: 2 });
    /**
     * @param {any[]} events @param {number} length the line's @param {(d: number) => string} station its station in words
     * @returns {HTMLElement|null} null when no crossfall is said
     */
    function draw(events, length, station) {
      const sides = ['LEFT', 'RIGHT'].map((side) => ({ side, rows: lineEvents.alongOf(events, 'superelevation', side, length) })).filter((x) => x.rows.length); if (!sides.length) return null;
      const same = sides.length === 2 && JSON.stringify(sides[0].rows) === JSON.stringify(sides[1].rows); const shown = same ? sides.slice(0, 1) : sides;
      const values = shown.flatMap((x) => x.rows.map((r) => r.v)).filter((v) => v !== null).map((v) => /** @type {number} */ (v) * 100); const low = Math.min(0, ...values); const high = Math.max(0, ...values); const room = Math.max(0.5, (high - low) * 0.1);
      const ticks = [high, 0, low].filter((v, i, all) => all.findIndex((x) => Math.abs(x - v) < 0.005) === i);
      const svg = diagram.draw(shown.flatMap((x) => x.rows.map((r) => ({ side: x.side, d: r.d, v: r.v === null ? null : r.v * 100 }))), { label: t('line.fall.diagram'), name: 'data-line-fall', x: (r) => r.d, low: low - room, high: high + room, ends: [station(0), station(length)], ticks: ticks.map((v) => ({ v, text: fmt(v) + ' %' })),
        lines: shown.map((x) => ({ of: (/** @type {any} */ r) => (r.side === x.side ? r.v : null), class: x.side === 'LEFT' ? 'dm-sketch-line' : 'dm-sketch-axis' })) });
      const broken = shown.some((x) => x.rows.some((r) => r.v === null)); const key = same ? 'both' : shown.length === 2 ? 'sides' : shown[0].side;
      return h('figure', { class: 'dm-stack-xs', 'data-line-fall-shown': key }, svg, h('figcaption', { class: 'dm-help dm-xs', text: [t('line.fall.' + key), broken ? t('line.fall.broken') : ''].filter(Boolean).join(' ') }));
    }
    return { draw };
  });
})();
