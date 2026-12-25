// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The loosened table in a browser window of its own, for a second screen (P-243, F506 c). The window is an empty page that this
 * page draws in: the same elements, with their listeners and the same dataset open, so that the row marked, the filter, the edits
 * and Ångra are one with the view's. No second copy of the app reads or writes the dataset, and no message goes between the
 * windows (a BroadcastChannel would need a second app with a database of its own), so it works from file:// as from a server.
 * A browser that lets no window through leaves the table in its floating panel.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/table-window', ['ui/base'], (base) => {
    const { h, replace } = base;
    /** What opens the window; the tests put a frame in its place. @type {{open: () => (Window|null)}} */
    const tuning = { open: () => window.open('', '_blank', `popup,width=${Math.min(1100, screen.availWidth)},height=${Math.min(800, screen.availHeight)}`) };

    /**
     * Open the window. Called straight from the user's press, as a browser opens a window for nothing else.
     * @param {{onClose?: () => void}} [options] onClose: the window was closed, here or by the user
     * @returns {{el: HTMLElement, window: Window, update: (content: {title?: string, body?: any[]}) => void, close: () => void}|null}
     *   the same form as overlays.floating; null when the browser let no window through
     */
    function open(options = {}) {
      let w = null;
      try { w = tuning.open(); if (w && !w.document.documentElement) w = null; } catch (_err) { w = null; }
      if (!w) return null;
      const win = /** @type {Window} */ (w);
      const el = h('main', { class: 'dm-loose-window dm-floating-table', 'data-table-window': '' });
      let title = ''; let closed = false;
      const page = document.documentElement;
      /** The page's look: its style sheets, its typeface, and the theme and language on its root element. */
      function dress(doc) {
        for (const a of Array.from(page.attributes)) doc.documentElement.setAttribute(a.name, a.value);
        for (const a of Array.from(doc.documentElement.attributes)) if (!page.hasAttribute(a.name)) doc.documentElement.removeAttribute(a.name);
      }
      function mount() {
        if (closed) return;
        const doc = win.document;
        dress(doc);
        if (!doc.head.querySelector('link')) for (const sheet of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) {
          const copy = /** @type {any} */ (doc.importNode(sheet, true));
          if (/** @type {any} */ (sheet).href) copy.href = /** @type {any} */ (sheet).href;
          doc.head.appendChild(copy);
        }
        try { document.fonts.forEach((f) => { doc.fonts.add(f); }); } catch (_err) { /* the system's typeface */ }
        doc.title = title;
        doc.body.replaceChildren(doc.adoptNode(el));
        win.addEventListener('pagehide', left);
      }
      /** The window went away, or its page was loaded anew (a reload, or Firefox's own first page): then it is drawn again. */
      function left() { setTimeout(look, 100); }
      function look() {
        if (closed) return;
        if (win.closed) { close(); return; }
        if (el.ownerDocument !== win.document || !el.isConnected) mount();
      }
      const themes = new MutationObserver(() => { if (!closed && !win.closed) dress(win.document); });
      const gone = () => close();
      function close() {
        if (closed) return;
        closed = true;
        themes.disconnect(); clearInterval(watch);
        window.removeEventListener('pagehide', gone);
        el.remove();
        try { win.close(); } catch (_err) { /* already gone */ }
        if (options.onClose) options.onClose();
      }
      mount();
      themes.observe(page, { attributes: true });
      // The table lives in this page: when it goes, so does the window.
      window.addEventListener('pagehide', gone);
      for (const ms of [50, 500]) setTimeout(look, ms);
      // A window can go without a word to this page (it is not yet closed when its page is left): looked for now and then.
      const watch = setInterval(look, 1000);
      return {
        el, window: win, close,
        update(content) {
          if (content.title !== undefined) { title = content.title; if (!win.closed) win.document.title = title; }
          if (content.body) replace(el, content.body);
        },
      };
    }

    return { open, tuning };
  });
})();
