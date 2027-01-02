// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rows a text filter finds in a large table, counted in rounds (P-711): a filter over a million rows reads every one of them,
 * which takes longer than anyone waits for the first rows. Each round counts one range of rowids, short enough that a page asked for
 * meanwhile comes between two rounds. The ranges' own counts then say where any page lies, so a page far down is not looked for
 * from the start.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/row-hits', ['data/datasets'], (datasets) => {
    /**
     * From how many rows a filter is counted in rounds; rows in the first round, the milliseconds a round should take (the next one
     * is sized by the last), and its bounds.
     */
    const tuning = { from: 50000, first: 20000, goal: 80, least: 2000, most: 500000 };

    /**
     * Start a count. `onRound(found)` hears of every round, the last with `found.done`; `found.stop()` ends it after the round in
     * hand, and what was found until then stays.
     * @param {string} id
     * @param {{search?: string|string[], nulls?: boolean, where?: {sql: string, params?: any[]}}} filter
     * @param {(found: any) => void} [onRound]
     * @returns {{total: number, read: number, done: boolean, stopped: boolean, error: any, finished: Promise<any>, stop: () => void,
     *   page: (start: number, count: number, withRowId?: boolean) => Promise<any[][]>}}
     */
    function start(id, filter, onRound) {
      /** @type {Array<{from: number, to: number, n: number}>} the ranges counted that hold a row found */
      const ranges = [];
      const within = (from, to) => ({
        search: filter.search, nulls: filter.nulls,
        where: { sql: (filter.where ? `(${filter.where.sql}) and ` : '') + 'data.rowid between ? and ?', params: (filter.where ? filter.where.params || [] : []).concat([from, to]) },
      });
      const found = {
        total: 0, read: 0, done: false, stopped: false, error: null, finished: Promise.resolve(null),
        stop() { if (!found.done) found.stopped = true; },
        /** Rows `start` to `start + count` of those found so far, in the table's own order. */
        async page(start, count, withRowId = false) {
          const out = [];
          let skip = start;
          for (const r of ranges.slice()) {
            if (skip >= r.n) { skip -= r.n; continue; }
            const rows = await datasets.query(id, Object.assign(within(r.from, r.to), { limit: count - out.length, offset: skip, withRowId }));
            for (const row of rows) out.push(row);
            skip = 0;
            if (out.length >= count) break;
          }
          return out;
        },
      };
      async function run() {
        const { engine } = await datasets.ensureOpen(id);
        const ends = await engine.exec('select min(rowid), max(rowid), count(*) from data');
        const [low, high, rows] = ends[0].values[0].map(Number);
        if (rows) {
          // Rowids far apart (rows removed, or a file from elsewhere) must not become rounds over nothing.
          const spread = Math.max(1, (high - low + 1) / rows);
          let size = tuning.first;
          for (let from = low; from <= high && !found.stopped;) {
            const to = Math.min(high, from + Math.max(1, Math.round(size * spread)) - 1);
            const t0 = performance.now();
            const n = await datasets.count(id, within(from, to));
            const ms = Math.max(1, performance.now() - t0);
            if (n) ranges.push({ from, to, n });
            found.total += n;
            found.read = Math.min(rows, Math.round((to - low + 1) / spread));
            size = Math.max(tuning.least, Math.min(tuning.most, size * Math.max(0.25, Math.min(4, tuning.goal / ms))));
            from = to + 1;
            if (from <= high && !found.stopped && onRound) onRound(found);
          }
        }
        found.done = true;
        if (onRound) onRound(found);
        return found;
      }
      found.finished = run().catch((err) => { found.error = err; found.done = true; if (onRound) onRound(found); return found; });
      return found;
    }

    return { start, tuning };
  });
})();
