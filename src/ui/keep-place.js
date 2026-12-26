// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A page that is drawn again keeps its place: what the person reads (a receipt, a card) stands where it stood, also when cards over it come a
 * moment later, until the person scrolls, presses or types.
 *
 *   const place = keepPlace.create(['[data-cde-done]']);
 *   place.hold(scroller, 'cde ' + id);  …draw…  place.put(scroller);
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/keep-place', [], () => {
    /** How long a page may grow after it was drawn, in milliseconds. */
    const LASTS = 3000;
    const ACTS = ['pointerdown', 'wheel', 'keydown', 'touchstart'];
    /** @param {string[]} marks what to keep in place, the first that is in sight; else how far the page is scrolled */
    function create(marks) {
      /** @type {{key: string, top: number, mark: string, at: number}|null} */ let held = null; let key = ''; let round = 0;
      const off = (/** @type {HTMLElement} */ box, /** @type {Element} */ el) => el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const stop = () => { round++; held = null; for (const x of ACTS) removeEventListener(x, stop, { capture: true }); };
      /** Before the page is drawn again. @param {HTMLElement|null} box what scrolls @param {string} now what the page is of: another page begins at its top */
      function hold(box, now) {
        const same = now === key; key = now;
        // A page drawn again before it had come to its place still goes there.
        if (same && held) { round++; return; }
        stop(); if (!same || !box || !box.scrollTop) return;
        const seen = marks.find((m) => { const el = box.querySelector(m); if (!el || !el.getClientRects().length) return false; const y = off(box, el); return y > -el.getBoundingClientRect().height && y < box.clientHeight; }) || '';
        held = { key: now, top: box.scrollTop, mark: seen, at: seen ? off(box, /** @type {Element} */ (box.querySelector(seen))) : 0 };
      }
      /** After it is drawn. @param {HTMLElement|null} box */
      function put(box) {
        if (!held || !box) return; const mine = held; const my = ++round; const until = performance.now() + LASTS; let last = -1;
        for (const x of ACTS) addEventListener(x, stop, { capture: true, passive: true });
        const step = () => {
          if (my !== round || held !== mine) return; if (!box.isConnected || performance.now() > until) { stop(); return; }
          const el = mine.mark ? box.querySelector(mine.mark) : null; const now = box.scrollTop; const want = Math.max(0, el ? now + off(box, el) - mine.at : mine.top); const most = box.scrollHeight - box.clientHeight;
          // Scrolled by someone else, and not because the page became shorter: it is let go.
          if (last >= 0 && Math.abs(now - last) > 1 && last <= most + 1 && Math.abs(want - now) > 1) { stop(); return; }
          if (Math.abs(want - now) > 1) box.scrollTop = want;
          last = box.scrollTop; requestAnimationFrame(step);
        };
        step();
      }
      return { hold, put, stop };
    }
    return { create };
  });
})();
