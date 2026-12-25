// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A small diagram along a road's line (P-1945, P-1959): one or more curves over the distance, with the stretches that do not pass filled,
 * so that they are not told by the colour of a line alone, the ends' stations under it and the scale to its left.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/line-diagram', [], () => {
    const NS = 'http://www.w3.org/2000/svg'; /** Wide in a dialog, or `small` in a card of the inspector's width, so that the words are as large in both. */ const WIDE = [640, 180]; const SMALL = [336, 140]; const PAD = { left: 52, right: 10, top: 12, bottom: 26 };
    /**
     * @param {any[]} rows in order @param {{label: string, name: string, x: (r: any) => number, short?: (r: any) => boolean, half?: (r: any) => number, lines: Array<{of: (r: any) => number|null, class: string}>,
     *   ends: string[], ticks: Array<{v: number, text: string}>, low: number, high: number, small?: boolean}} o name: the data attribute; x: a row's distance; short: whether its stretch is filled, `half` as wide to each side; ticks: heights of the scale with their words
     * @returns {SVGElement}
     */
    function draw(rows, o) {
      const [W, H] = o.small ? SMALL : WIDE;
      const make = (/** @type {string} */ tag, /** @type {Record<string, any>} */ attrs, text = '') => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); if (text) el.textContent = text; return el; };
      const svg = /** @type {SVGElement} */ (make('svg', { viewBox: `0 0 ${W} ${H}`, class: o.small ? 'dm-sketch dm-sketch-small' : 'dm-sketch', role: 'img', 'aria-label': o.label, [o.name]: '' })); if (rows.length < 2) return svg;
      const d0 = o.x(rows[0]); const span = o.x(rows[rows.length - 1]) - d0 || 1; const tall = o.high - o.low || 1; const evenly = span / (rows.length - 1) / 2;
      const x = (/** @type {number} */ d) => PAD.left + (Math.max(d0, Math.min(d0 + span, d)) - d0) / span * (W - PAD.left - PAD.right); const y = (/** @type {number} */ v) => H - PAD.bottom - (Math.max(o.low, Math.min(o.high, v)) - o.low) / tall * (H - PAD.top - PAD.bottom);
      for (const r of rows) if (o.short && o.short(r)) { const half = o.half ? o.half(r) : evenly; const a = x(o.x(r) - half); svg.append(make('rect', { class: 'dm-sketch-short', x: a.toFixed(1), y: PAD.top, width: (x(o.x(r) + half) - a).toFixed(1), height: H - PAD.top - PAD.bottom })); }
      svg.append(make('line', { class: 'dm-sketch-edge', x1: PAD.left, x2: W - PAD.right, y1: y(0), y2: y(0) }));
      for (const k of o.ticks) svg.append(make('text', { class: 'dm-sketch-tick is-up', x: PAD.left - 6, y: y(k.v) }, k.text));
      svg.append(make('text', { class: 'dm-sketch-tick', x: PAD.left, y: H - 8, 'text-anchor': 'start' }, o.ends[0]), make('text', { class: 'dm-sketch-tick', x: W - PAD.right, y: H - 8, 'text-anchor': 'end' }, o.ends[1]));
      for (const l of o.lines) {
        // A row without a value breaks the curve.
        let part = /** @type {string[]} */ ([]); const end = () => { if (part.length > 1) svg.append(make('polyline', { class: l.class, fill: 'none', points: part.join(' ') })); else if (part.length) { const [cx, cy] = part[0].split(','); svg.append(make('circle', { class: 'dm-sketch-node', cx, cy, r: 3 })); } part = []; };
        for (const r of rows) { const v = l.of(r); if (v === null || !Number.isFinite(v)) end(); else part.push(`${x(o.x(r)).toFixed(1)},${y(v).toFixed(1)}`); } end();
      }
      return svg;
    }
    return { draw };
  });
})();
