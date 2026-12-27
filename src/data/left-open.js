// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lets go of the datasets that a person has left (P-3146). Each open one has a SQLite engine in a worker of its own with the whole file in
 * memory, and before this every dataset looked at stayed open until the page was closed. Those left last stay open, so that going back is
 * instant, as long as they are few and small together; the others are closed once nothing has been asked of them for a while, and are read
 * again when they are next used. One that is changed, saved, read or in a folder on the computer is never closed here, nor any while Python
 * or R is at work, whose answer may be on its way to it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/left-open', ['data/datasets'], (datasets) => {
    /** How many left ones stay open and how many bytes they are together, and how long the others rest first, in milliseconds. */
    const limits = { keep: 3, bytes: 50e6, rest: 60000 };
    /** Those left, the one left last at the end, with what had been asked of the engine and when that was seen. @type {Map<string, {used: number, at: number}>} */
    const left = new Map();
    /** @type {Set<(id: string) => void>} */ const followers = new Set();
    /** @type {string|null} */ let chosen = null; let timer = 0; let looking = false;
    const working = () => ['python', 'r'].some((x) => D.has(`data/${x}-bridge`) && D.require(`data/${x}-bridge`).bridge.state === 'busy');

    /** Those that are too many or too large to stay. */
    function tooMany() {
      let n = 0; let bytes = 0; /** @type {string[]} */ const out = [];
      for (const id of Array.from(left.keys()).reverse()) {
        const open = datasets.useOf(id); if (!open) { left.delete(id); continue; }
        n += 1; bytes += open.bytes; if (n > limits.keep || bytes > limits.bytes) out.push(id);
      }
      return out;
    }
    function plan() { if (!timer && !looking && tooMany().length) timer = /** @type {any} */ (setTimeout(look, limits.rest / 2)); }
    async function look() {
      timer = 0; looking = true;
      try {
        for (const id of tooMany()) {
          const mine = left.get(id); const open = datasets.useOf(id); if (!mine || !open) continue;
          if (open.used !== mine.used || working()) { mine.used = open.used; mine.at = performance.now(); continue; }
          if (performance.now() - mine.at >= limits.rest && await datasets.letGo(id)) { left.delete(id); for (const fn of followers) fn(id); }
        }
      } finally { looking = false; plan(); }
    }
    /** The dataset the person has chosen now; the one before it is left. @param {string|null} id */
    function choose(id) {
      const before = chosen; chosen = id || null; if (chosen) left.delete(chosen);
      if (before && before !== chosen) { const open = datasets.useOf(before); left.delete(before); if (open) left.set(before, { used: open.used, at: performance.now() }); }
      plan();
    }
    /** Told of each dataset let go of here: what is kept of its content elsewhere can go too. @param {(id: string) => void} fn */
    const onGone = (fn) => { followers.add(fn); return () => { followers.delete(fn); }; };
    return { choose, onGone, limits };
  });
})();
