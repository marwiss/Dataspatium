// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The tool row looked at in every turn and frame while something changes (P-1924, P-2017, P-2030). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/row-watch', [], () => {
    /** What stands in the tool row (what is folded into Fler alternativ too) and where the focus is, looked at in every turn and frame while `fn` works. */
    const watcher = (/** @type {HTMLElement} */ root) => async (/** @type {string[]} */ names, /** @type {() => Promise<any>} */ fn) => {
      const nameOf = (/** @type {Element} */ b) => { const n = names.find((x) => b.hasAttribute(x)); return n ? n.replace(/^data-/, '') + ':' + b.getAttribute(n) : names.length ? '' : b.getAttribute('data-view-tool') || b.getAttribute('label') || b.getAttribute('aria-label') || ''; };
      const toolsNow = () => { const row = /** @type {HTMLElement} */ (root.querySelector('.dm-toolrow')); const bar = /** @type {any} */ (row.querySelector('dm-view-bar')); const folded = (bar && bar._folded) || [];
        return !bar || row.hasAttribute('data-empty') ? '' : Array.from(bar.querySelectorAll('dm-button, dm-menu-button')).filter((/** @type {any} */ b) => !b.hasAttribute('data-view-bar-more') && (folded.includes(b) || !b.closest('[hidden]'))).map(nameOf).filter(Boolean).join(' | '); };
      const seen = /** @type {string[]} */ ([]); const places = new Set(); let on = true;
      const look = () => { const now = toolsNow(); if (seen[seen.length - 1] !== now) seen.push(now); const a = document.activeElement; places.add(!a || a === document.body ? 'nowhere' : a.closest('.dm-toolrow') ? 'tools' : a.closest('.dm-left') ? 'left' : a.closest('.dm-center') ? 'center' : 'elsewhere'); };
      const turn = () => { if (!on) return; look(); setTimeout(turn, 0); }; const frame = () => { if (!on) return; look(); requestAnimationFrame(frame); };
      look(); const before = seen[0]; turn(); requestAnimationFrame(frame); await fn(); await new Promise((go) => setTimeout(go, 300)); on = false; return { seen, before, places: Array.from(places), now: toolsNow() };
    };
    return { watcher };
  });
})();
