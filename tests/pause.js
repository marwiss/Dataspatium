// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How long the page is held by the work a test measures, for the 50 ms limit. A limit on time is only about the app when nothing else
 * holds the page: `quiet` waits until what earlier tests and the start of the shell left behind has run out, and `longestPause`
 * takes away the time when a worker with nothing to do stood still as well (the whole machine was busy, not the page). A test that
 * uses it is marked {serial: true}.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/pause', [], () => {
    /** Wait until the page's timers have come on time for `ms` in a row (at most 10 s; the measure then says how it stands). */
    async function quiet(ms = 300) {
      const t0 = performance.now(); let since = t0; let last = t0;
      while (performance.now() - since < ms && performance.now() - t0 < 10000) {
        await new Promise((r) => setTimeout(r, 10));
        const now = performance.now();
        if (now - last > 40) since = now;
        last = now;
      }
    }
    /** A timer that notes each time it comes after `least` ms or more, as [from, to] in ms since 1970. Run in the page and in a worker. */
    function heartbeat(least) {
      const late = []; let on = true; let last = performance.timeOrigin + performance.now();
      const tick = () => { const now = performance.timeOrigin + performance.now(); if (now - last >= least) late.push([last, now]); last = now; if (on) setTimeout(tick, 0); };
      setTimeout(tick, 0);
      return { late, stop() { on = false; } };
    }
    /**
     * Run `fn` and measure how long the page's timers had to wait at most: `longest` for the page's own work, `raw` with the time the
     * machine stood still, `ticks` the number of times a timer of 10 ms came, `held` when into the work each wait of 30 ms or more came and how long it was. @param {() => Promise<any>} fn
     */
    async function longestPause(fn) {
      const url = URL.createObjectURL(new Blob([`const beat = (${heartbeat.toString()})(30); postMessage('ready'); onmessage = () => postMessage(beat.late);`], { type: 'text/javascript' }));
      const worker = new Worker(url);
      let ticks = 0; let timer = 0; let beat = null;
      try {
        await new Promise((resolve, reject) => { worker.onmessage = resolve; worker.onerror = reject; });
        await quiet();
        const began = performance.timeOrigin + performance.now(); beat = heartbeat(0); timer = window.setInterval(() => { ticks++; }, 10);
        const value = await fn();
        beat.stop(); clearInterval(timer);
        const still = await new Promise((resolve) => { worker.onmessage = (e) => resolve(e.data); worker.postMessage(''); });
        let longest = 0; let raw = 0; const held = [];
        for (const [from, to] of beat.late) {
          const stood = still.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
          longest = Math.max(longest, to - from - stood); raw = Math.max(raw, to - from); if (to - from >= 30) held.push([Math.round(from - began), Math.round(to - from)]);
        }
        return { value, longest, raw, ticks, held, took: Math.round(performance.timeOrigin + performance.now() - began) };
      } finally { if (beat) beat.stop(); clearInterval(timer); worker.terminate(); URL.revokeObjectURL(url); }
    }
    /**
     * The same for work that is prepared beforehand and may be done again: what the app does itself holds the page every time, a stop of
     * the browser's own (its memory cleared, say) does not come back. So work over the limit is measured again, three times at most, and
     * the shortest counts. Measured in 96 readings and imports, none held the page more than 22 ms, where a single one had been over 50
     * (P-2317, P-2336). `runs` has the longest wait of each. @param {() => Promise<any>} fn @param {number} [limit] ms
     */
    async function ownPause(fn, limit = 50) {
      const runs = []; let best = /** @type {any} */ (null);
      for (let i = 0; i < 3 && (!best || best.longest >= limit); i++) { const run = await longestPause(fn); runs.push(Math.round(run.longest)); if (!best || run.longest < best.longest) best = run; }
      return Object.assign(best, { runs });
    }
    /**
     * Whether a wait over the limit comes at about the same place in the work every time, as the app's own does. Safari clears the memory of a
     * page that has run hundreds of tests in stops of 70 to 200 ms, each time at another place; the same work in a page of its own held it
     * 31 ms at most (P-3121). @param {Array<{held: number[][], took: number}>} runs longestPause's @param {number} [limit] ms
     */
    function recurs(runs, limit = 50) {
      const places = runs.map((r) => r.held.filter((x) => x[1] > limit).map((x) => x[0] / r.took));
      return places[0].some((x) => places.slice(1).every((list) => list.some((y) => Math.abs(x - y) < 0.1)));
    }
    return { quiet, longestPause, ownPause, recurs };
  });
})();
