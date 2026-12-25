// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A cutting plan (P-433): which stock lengths to buy for pieces of given lengths, and which pieces each is cut into. The longest piece
 * first goes into the first length with room for it (first-fit decreasing); each length is then swapped for the shortest stock that
 * holds its pieces. Every stock length is tried as the one to fill, and the plan that buys the least is kept. The saw takes its kerf
 * between two pieces. A good plan, not a proven best one. Pure: numbers in and out, all in the same unit.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/cutting-plan', [], () => {
    const EPS = 1e-6;
    /** The pieces (the longest first) put in lengths of one size. @param {number[]} pieces @param {number} size @param {number} kerf */
    function fill(pieces, size, kerf) {
      const bars = [];
      let from = 0; let before = NaN;
      for (const p of pieces) {
        // A piece as long as the one before finds no room in the lengths that one passed by.
        if (p !== before) { from = 0; before = p; }
        while (from < bars.length && bars[from].room + EPS < p) from++;
        if (from === bars.length) bars.push({ room: size, pieces: [] });
        bars[from].pieces.push(p); bars[from].room -= p + kerf;
      }
      return bars.map((b) => b.pieces);
    }
    /**
     * @param {number[]} lengths the pieces @param {{stock: number[], kerf?: number}} options
     * @returns {{bars: Array<{stock: number, count: number, pieces: Array<{length: number, count: number}>, waste: number}>, long: number[]}}
     *   the lengths to buy, those cut alike together, with what is left of each (the kerfs included), and the pieces no stock length holds
     */
    function plan(lengths, options) {
      const stock = Array.from(new Set(options.stock)).sort((a, b) => a - b);
      const kerf = options.kerf || 0;
      const sorted = lengths.slice().sort((a, b) => b - a);
      const most = stock.length ? stock[stock.length - 1] : 0;
      const long = sorted.filter((p) => p > most + EPS);
      const pieces = sorted.slice(long.length);
      if (!pieces.length) return { bars: [], long };
      let best = null;
      for (const size of stock.filter((x) => x + EPS >= pieces[0])) {
        const bars = fill(pieces, size, kerf).map((list) => {
          const used = list.reduce((sum, p) => sum + p, 0);
          return { list, used, stock: /** @type {number} */ (stock.find((x) => x + EPS >= used + kerf * (list.length - 1))) };
        });
        const bought = bars.reduce((sum, b) => sum + b.stock, 0);
        if (!best || bought < best.bought - EPS || (bought <= best.bought + EPS && bars.length < best.bars.length)) best = { bars, bought };
      }
      const alike = new Map();
      for (const b of /** @type {any} */ (best).bars) {
        const key = b.stock + ':' + b.list.join();
        const seen = alike.get(key);
        if (seen) { seen.count++; continue; }
        const counts = new Map();
        for (const p of b.list) counts.set(p, (counts.get(p) || 0) + 1);
        alike.set(key, { stock: b.stock, count: 1, pieces: Array.from(counts, ([length, count]) => ({ length, count })), waste: b.stock - b.used });
      }
      return { bars: Array.from(alike.values()).sort((a, b) => b.stock - a.stock || b.count - a.count), long };
    }
    return { plan };
  });
})();
