// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tool row (F588 a, B-149): the row at the bottom of the window, in its full width, that holds the active view's bar
 * (dm-view-bar). It has one owner at a time and takes no room while it is empty or what it holds is hidden. A grip at its left
 * end detaches it into a panel floating over the work area, moved with the pointer or with the grip's arrow keys; the button
 * Docka, or a drag down to the window's bottom, puts it back. Docked or floating, and where it floats, are kept per browser in
 * localStorage. Under 760 px it never floats, and its targets are 44 px.
 *
 *   const row = toolRow.create({key, watch});  shell.append(row.el);
 *   const release = row.set(node, anchor);   // anchor: the element whose leaving the page empties the row (the view's frame)
 *   row.hold();   // the view is closed and the next one is read: its tools stand, and answer nothing until set
 *   row.set(null);  row.float();  row.move(dx, dy);  row.dock();  row.floating();
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/tool-row', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, replace } = base;
    /** Below this width the row is always docked (the narrowest layout of the skeleton). */
    const NARROW = '(max-width: 759px)';
    const STEP = 16;
    const BIG_STEP = 64;
    /** A drop whose bottom edge comes this near the window's bottom docks the row. */
    const DOCK_ZONE = 24;
    /** Pixels the pointer moves before a press on the grip becomes a drag. */
    const DRAG_START = 4;
    /** The margin a floating panel keeps to the window's edges. */
    const MARGIN = 8;

    /** @param {string} key */
    function load(key) {
      try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : null; } catch (_e) { return null; }
    }
    /** @param {string} key @param {any} value */
    function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_e) { /* not kept: private mode */ } }

    /** The keys that do something in a view; Tab, Esc and the app's own (Alt, Ctrl+K) go on. */
    const WORKS = /^(Enter|Delete|Backspace|Home|End|PageUp|PageDown|Arrow.*|.)$/;
    /**
     * While `sign` has `data-held` nothing pressed in `area` does anything: it belongs to a view that is closed (P-2028).
     * @param {HTMLElement} area @param {HTMLElement} [sign] the area itself by default
     * @param {string} [part] only what lies in an element of this selector, in an area that holds more than the view's
     */
    function answersNot(area, sign = area, part = '') {
      for (const type of ['click', 'dblclick', 'pointerdown', 'contextmenu', 'dragstart', 'keydown', 'input', 'change']) area.addEventListener(type, (/** @type {any} */ e) => {
        if (!sign.hasAttribute('data-held') || (part && !(e.target instanceof Element && e.target.closest(part)))) return;
        if (type === 'keydown' && (e.altKey || !WORKS.test(e.key) || ((e.ctrlKey || e.metaKey) && !/^[zyxv]$/i.test(e.key)))) return;
        e.stopImmediatePropagation(); if (type !== 'pointerdown') e.preventDefault();
      }, true);
    }

    /**
     * @param {{key?: string, watch?: HTMLElement, media?: any}} [o] key: the localStorage key; watch: the element under which the
     *   owner's anchor lives (the work area), watched so that the row empties when the anchor leaves the page; media: the narrow
     *   layout's media query list (a test's own; matchMedia's by default)
     */
    function create(o = {}) {
      const key = o.key || 'dataspatium.toolrow';
      const slot = h('div', { class: 'dm-toolrow-slot' });
      const grip = /** @type {any} */ (basic.button({ label: t('toolrow.grip'), title: t('toolrow.grip.hint'), icon: 'grip-vertical', 'icon-only': true, variant: 'ghost', size: 'sm', class: 'dm-toolrow-grip', 'data-toolrow-grip': '' }));
      const dockBtn = basic.button({ label: t('toolrow.dock'), title: t('toolrow.dock.hint'), icon: 'panel-bottom', 'icon-only': true, variant: 'ghost', size: 'sm', class: 'dm-toolrow-dock', 'data-toolrow-dock': '', onClick: () => dock() });
      const el = /** @type {any} */ (h('div', { class: 'dm-toolrow', 'data-toolrow': 'docked', 'data-empty': '', role: 'region', 'aria-label': t('toolrow.label') }, grip, slot, dockBtn));
      /** @type {{node: HTMLElement, anchor: Element|null}|null} */
      let owner = null;
      const stored = load(key) || {};
      let wanted = !!stored.floating;
      /** @type {{x: number, y: number}|null} */
      let pos = Number.isFinite(stored.x) && Number.isFinite(stored.y) ? { x: stored.x, y: stored.y } : null;
      const media = o.media || (typeof matchMedia === 'function' ? matchMedia(NARROW) : null);
      const narrow = () => !!(media && media.matches);

      const floating = () => el.getAttribute('data-toolrow') === 'floating';
      const persist = () => save(key, { floating: wanted, x: pos ? pos.x : null, y: pos ? pos.y : null });
      /** Put the floating panel at `pos`, inside the window. */
      function place() {
        if (!floating()) return;
        const r = el.getBoundingClientRect();
        const w = r.width || 0; const hgt = r.height || 0;
        if (!pos) pos = { x: Math.round((innerWidth - w) / 2), y: Math.round(innerHeight - hgt - 6 * STEP) };
        pos = {
          x: Math.round(Math.max(MARGIN, Math.min(innerWidth - w - MARGIN, pos.x))),
          y: Math.round(Math.max(MARGIN, Math.min(innerHeight - hgt - MARGIN, pos.y))),
        };
        el.style.left = pos.x + 'px';
        el.style.top = pos.y + 'px';
      }
      /** Docked or floating, as wanted and as the window allows. */
      function apply() {
        const float = wanted && !narrow();
        el.setAttribute('data-toolrow', float ? 'floating' : 'docked');
        if (float) place(); else { el.style.left = ''; el.style.top = ''; }
      }
      /** Detach the row into a floating panel, at `at` or where it floated last. @param {{x: number, y: number}} [at] */
      function float(at) {
        if (narrow()) return false;
        if (at) pos = { x: at.x, y: at.y };
        wanted = true;
        apply();
        persist();
        return true;
      }
      /** Put the row back at the bottom of the window. */
      function dock() {
        const was = floating();
        wanted = false;
        apply();
        persist();
        if (was && grip.isConnected) grip.focus();
      }
      /** Move the floating panel by dx, dy, inside the window. @param {number} dx @param {number} dy */
      function move(dx, dy) {
        if (!floating()) return;
        const r = el.getBoundingClientRect();
        pos = { x: (pos ? pos.x : r.left) + dx, y: (pos ? pos.y : r.top) + dy };
        place();
        persist();
      }
      /**
       * Hand the row to `node` (the active view's bar), or empty it with null; the previous owner's node leaves the row.
       * @param {HTMLElement|null} node @param {Element|null} [anchor]
       * @returns {() => void} release: empties the row if `node` still owns it
       */
      function set(node, anchor) {
        owner = node ? { node, anchor: anchor || null } : null; el.removeAttribute('data-held');
        // Shown before the tools come: the tool that had the focus gives it to the same tool of the next view (P-1924).
        if (node) el.removeAttribute('data-empty');
        if (!node) replace(slot); else if (slot.firstChild !== node || slot.childNodes.length !== 1) replace(slot, node);
        if (!node) el.setAttribute('data-empty', '');
        if (floating()) requestAnimationFrame(place);
        return () => { if (owner && owner.node === node) set(null); };
      }

      /**
       * The owner's view is closed and the next one is on its way (P-2028): its tools stand as they are, so that neither the row nor the
       * focus moves, but a press on them does nothing until the next owner takes the row.
       */
      function hold() { if (owner) el.setAttribute('data-held', ''); }
      answersNot(slot, el);

      // The grip: a press and a drag detaches the row or moves it; a click or Enter detaches it; the arrows move it.
      let drag = null;
      let dragged = false;
      grip.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || narrow()) return;
        const r = el.getBoundingClientRect();
        const g = grip.getBoundingClientRect();
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top, gx: e.clientX - g.left, gy: e.clientY - g.top, moving: false };
        dragged = false;
        try { grip.setPointerCapture(e.pointerId); } catch (_e) { /* synthetic events */ }
      });
      grip.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
        if (!drag.moving && Math.hypot(dx, dy) < DRAG_START) return;
        drag.moving = true;
        dragged = true;
        // Docked, the panel comes off with the grip under the pointer; floating, it follows the pointer.
        if (!floating()) { float({ x: e.clientX - drag.gx - MARGIN, y: e.clientY - drag.gy - MARGIN }); const r = el.getBoundingClientRect(); drag.left = r.left; drag.top = r.top; drag.x = e.clientX; drag.y = e.clientY; return; }
        pos = { x: drag.left + dx, y: drag.top + dy };
        place();
      });
      const end = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const moved = drag.moving;
        drag = null;
        if (!moved || !floating()) return;
        // Dropped at the window's bottom: docked again.
        if (el.getBoundingClientRect().bottom >= innerHeight - DOCK_ZONE - MARGIN) dock(); else persist();
      };
      grip.addEventListener('pointerup', end);
      grip.addEventListener('pointercancel', end);
      grip.addEventListener('click', () => { if (dragged) { dragged = false; return; } if (!floating()) float(); });
      grip.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? BIG_STEP : STEP;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        if (!floating()) { if (e.key === 'ArrowUp') float(); return; }
        move(d[0], d[1]);
      });

      // The window's size: a floating panel stays inside it, and under 760 px the row docks (and floats again above it).
      const onResize = () => { if (floating()) place(); };
      addEventListener('resize', onResize);
      if (media) media.addEventListener('change', apply);
      // The owner's anchor (the view's frame) leaving the page empties the row.
      const watcher = o.watch && typeof MutationObserver === 'function'
        ? new MutationObserver(() => { if (owner && owner.anchor && !owner.anchor.isConnected) set(null); }) : null;
      if (watcher && o.watch) watcher.observe(o.watch, { childList: true, subtree: true });
      apply();

      return {
        el, set, hold, float, dock, move, floating, place,
        /** The node that owns the row, or null. */
        owner: () => (owner ? owner.node : null),
        /** The position of the floating panel, or null. */
        position: () => (pos ? Object.assign({}, pos) : null),
        destroy() { removeEventListener('resize', onResize); if (media) media.removeEventListener('change', apply); if (watcher) watcher.disconnect(); },
      };
    }

    return { create, answersNot, NARROW };
  });
})();
