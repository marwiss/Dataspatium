// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Theme handling: "auto" follows the system, "light" and "dark" are explicit. The choice is a
 * per-browser convenience stored in localStorage (wrapped in try/catch: storage may be unavailable). So is the text size
 * (`text`): ordinary, larger or largest, which scales every size given in rem (tokens.css) and the rows that hold text.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/theme', [], () => {
    const KEY = 'dataspatium.theme';
    const ORDER = ['auto', 'light', 'dark'];
    /** @type {Set<(theme: string) => void>} */
    const listeners = new Set();

    function get() {
      try { return localStorage.getItem(KEY) || 'auto'; } catch (_e) { return 'auto'; }
    }
    function apply(theme) {
      const root = document.documentElement;
      if (theme === 'light' || theme === 'dark') root.setAttribute('data-theme', theme);
      else root.removeAttribute('data-theme');
      for (const fn of listeners) fn(theme);
    }
    function set(theme) {
      if (!ORDER.includes(theme)) theme = 'auto';
      try { localStorage.setItem(KEY, theme); } catch (_e) { /* ignore */ }
      apply(theme);
    }
    function cycle() { set(ORDER[(ORDER.indexOf(get()) + 1) % ORDER.length]); return get(); }
    /** Effective theme after resolving "auto". */
    function effective() {
      const t = get();
      if (t !== 'auto') return t;
      return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    // Auto follows the computer, which may turn dark while the app is open.
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (get() === 'auto') apply('auto'); });
    apply(get());

    const TEXT_KEY = 'dataspatium.textsize';
    const TEXT_SIZES = ['normal', 'large', 'largest'];
    /** The text size kept, else what the page was given (a browser without storage). */
    function textSize() {
      let kept = document.documentElement.getAttribute('data-text');
      try { kept = localStorage.getItem(TEXT_KEY) || kept; } catch (_e) { /* the page's own */ }
      return kept && TEXT_SIZES.includes(kept) ? kept : 'normal';
    }
    function applyText(size) {
      if (size === 'normal') document.documentElement.removeAttribute('data-text'); else document.documentElement.setAttribute('data-text', size);
    }
    /** @param {string} size one of TEXT_SIZES */
    function setTextSize(size) {
      if (!TEXT_SIZES.includes(size)) size = 'normal';
      try { localStorage.setItem(TEXT_KEY, size); } catch (_e) { /* ignore */ }
      applyText(size);
      // What measures its text (the top bar, trees, code editors) measures again, as when the window changes.
      window.dispatchEvent(new Event('resize'));
      for (const el of Array.from(document.querySelectorAll('.dm-tree'))) el.dispatchEvent(new Event('dm-textsize'));
    }
    applyText(textSize());
    return { get, set, cycle, effective, onChange, ORDER, TEXT_SIZES, textSize, setTextSize };
  });
})();
