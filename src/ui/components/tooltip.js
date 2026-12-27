// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tooltips: one floating element for the whole page. Any element with `data-tip` (or a `title`, which is
 * turned into `data-tip` the first time it is pointed at, so that the browser's own tooltip never shows twice)
 * gets the text after 400 ms of hovering, at once on keyboard focus, and after a long press on touch screens. A menu's item has
 * its tip beside the menu, so that the tip of the item the menu gives the focus when it opens never covers the items under it.
 * A field shows its tip on focus only when Tab led there, not when a dialog or a click put the focus in it, and a field in
 * STEP-kod's box has it above the box, so that the tip never covers the buttons under it.
 * A tip belongs to an element that is seen: it goes when the page scrolls and when its element leaves the view or the page, follows an
 * element that moves, and is not shown for a focus given back to an element out of view. After Tab the browser scrolls first, then the tip comes.
 * The tooltip is never the only carrier of information: icon-only buttons keep their aria-label, and an element
 * whose title was its only name gets that text as aria-label when the title is converted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/tooltip', ['ui/base'], (base) => {
    const { h } = base;
    const HOVER_DELAY = 400;
    const PRESS_DELAY = 500;
    /** The narrowest a tip is made to lie beside its menu, in px. */
    const NARROWEST = 120;
    /** How often (ms) a shown tip looks where its element is. */
    const FOLLOW_EVERY = 150;
    /** How long (ms) after Tab, or the scroll it led to, an element that was out of view is looked for again. */
    const SETTLE_DELAY = 120;
    const ID = 'dm-tooltip';
    let el = null;
    let current = null;
    /** @type {HTMLElement|null} element whose tooltip is scheduled but not yet shown */
    let pending = null;
    let timer = 0;
    /** The watch over the shown tip's element, and where the element was when the tip was placed. */
    let watch = 0; let placed = '';
    /** Whether the scheduled element was reached by Tab out of view: the scroll that brings it into view is awaited, not a reason to stop. */
    let seeking = false;
    let installed = false;
    /** The finger's press that has shown a tip, and where it began: the click it ends with is not a press on the button. */
    let held = /** @type {{x: number, y: number, target: HTMLElement, shown: boolean}|null} */ (null);
    /** Farther than this (pixels) and the finger drags: no tip. */
    const PRESS_SLOP = 10;
    /** Whether the last thing pressed was Tab. */
    let tabbed = false;
    /** Whether a finger was the last thing used: the focus it leaves on a button, or a panel it closed gives back, is no question. */
    let finger = false;
    /** Where the mouse was last pressed: a button drawn anew under it, or given the focus back, is no question, and its tip would lie over the answer just given. */
    let rested = /** @type {{x: number, y: number}|null} */ (null);

    function element() {
      if (!el) el = h('div', { class: 'dm-tooltip', id: ID, role: 'tooltip', hidden: true });
      return el;
    }

    /** The text an element shows as its tooltip; converts a `title` into `data-tip` on first use. */
    function textFor(target) {
      if (!target || !target.getAttribute) return '';
      if (target.hasAttribute('title')) {
        const title = target.getAttribute('title') || '';
        target.removeAttribute('title');
        if (title && !target.hasAttribute('data-tip')) target.setAttribute('data-tip', title);
        // An element whose title was its only name keeps that name for assistive technology.
        if (title && !target.getAttribute('aria-label') && !(target.textContent || '').trim() && !target.getAttribute('aria-labelledby')) target.setAttribute('aria-label', title);
      }
      return target.getAttribute('data-tip') || '';
    }

    function targetOf(node) {
      const start = node && node.nodeType === 1 ? node : (node && node.parentElement) || null;
      return start ? /** @type {HTMLElement|null} */ (start.closest('[data-tip], [title]')) : null;
    }

    /** Whether some of the element is seen: in the window and in every box around it that cuts off its content. @param {Element} target */
    function inView(target) {
      if (!target.isConnected) return false;
      const r = target.getBoundingClientRect();
      // An element without a box of its own (display: contents) is where its children are; a hidden one has none that are seen.
      if (!r.width && !r.height) return Array.from(target.children).some(inView);
      let left = Math.max(0, r.left); let top = Math.max(0, r.top); let right = Math.min(window.innerWidth, r.right); let bottom = Math.min(window.innerHeight, r.bottom);
      let place = getComputedStyle(target).position;
      for (let up = target.parentElement; up && up !== document.body && place !== 'fixed' && !target.matches('dialog'); up = up.parentElement) {
        const style = getComputedStyle(up);
        // An absolutely placed element is cut off only by a box that is itself placed.
        if (place === 'absolute' && style.position === 'static') continue;
        if (up instanceof HTMLElement && (style.overflowX !== 'visible' || style.overflowY !== 'visible')) {
          const b = up.getBoundingClientRect();
          if (style.overflowX !== 'visible') { left = Math.max(left, b.left); right = Math.min(right, b.right); }
          if (style.overflowY !== 'visible') { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
        }
        place = style.position;
        if (up.matches('dialog')) break;
      }
      return right - left >= Math.min(2, r.width) && bottom - top >= Math.min(2, r.height);
    }
    const spot = (target) => { const r = target.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(' '); };

    /** The shown tip goes with its element: away when the element is no longer seen, along when it has moved. */
    function follow() {
      if (!current) return;
      if (!inView(current) || menuOpen(current)) hide(); else if (spot(current) !== placed) show(current);
    }

    /** Whether the element's own menu or panel is open: its items say what the tip says, and the tip would lie over them. @param {Element} target */
    const menuOpen = (target) => { const own = '[aria-haspopup][aria-expanded="true"]'; return target.matches(own) || !!target.querySelector(own); };

    /**
     * Where a tip lies that has no room outside its menu: over or under its item, or level with it in the column beside, where it covers the least of the
     * other items; never over the item itself or the search field while there is a place that does not. @param {Element} target @param {Element} menu @param {DOMRect} tr
     */
    function leastOver(target, menu, tr, margin, gap) {
      const r = target.getBoundingClientRect(); const m = menu.getBoundingClientRect(); const field = menu.querySelector('.dm-menu-find');
      const others = Array.from(menu.querySelectorAll('.dm-menu-item, button')).filter((x) => x !== target && x.getClientRects().length).map((x) => x.getBoundingClientRect());
      const over = (x, y, b) => Math.max(0, Math.min(x + tr.width, b.right, m.right) - Math.max(x, b.left, m.left)) * Math.max(0, Math.min(y + tr.height, b.bottom, m.bottom) - Math.max(y, b.top, m.top));
      const most = window.innerWidth - margin - tr.width; const across = (x) => Math.max(margin, Math.min(most, x)); let best = null;
      for (const [x, y] of [[across(m.left), r.top - tr.height - gap], [across(m.left), r.bottom + gap], [across(m.right - tr.width), r.top - tr.height - gap], [across(m.right - tr.width), r.bottom + gap], [across(r.right + gap), r.top], [across(r.left - gap - tr.width), r.top]]) {
        const bad = y < margin || y + tr.height > window.innerHeight - margin || over(x, y, r) > 0 || !!field && over(x, y, field.getBoundingClientRect()) > 0;
        const cost = (bad ? 1e9 : 0) + others.reduce((sum, b) => sum + over(x, y, b), 0); if (!best || cost < best.cost) best = { left: x, top: y, cost };
      }
      return best;
    }

    /** Show the tooltip for an element now (if it has text and is seen). */
    function show(target) {
      const text = textFor(target);
      if (!text || !inView(target) || menuOpen(target)) { hide(); return false; }
      const tip = element();
      tip.textContent = text;
      // Inside a modal dialog the tooltip must live in the dialog, which renders in the top layer.
      const host = /** @type {HTMLElement} */ (target.closest('dialog') || document.body);
      if (tip.parentElement !== host) host.appendChild(tip);
      tip.hidden = false;
      tip.style.left = '0px'; tip.style.top = '0px'; tip.style.maxWidth = '';
      const r = target.getBoundingClientRect();
      let tr = tip.getBoundingClientRect();
      const margin = 8;
      const gap = 6;
      let left = r.left + r.width / 2 - tr.width / 2;
      left = Math.max(margin, Math.min(window.innerWidth - margin - tr.width, left));
      let top = r.bottom + gap;
      if (top + tr.height > window.innerHeight - margin) top = r.top - tr.height - gap;
      // A field in STEP-kod's box: above the box, where there is room, never over the buttons under it.
      const box = !target.closest('button') && target.closest('.dm-step-edit');
      if (box) { const over = box.getBoundingClientRect().top - tr.height - gap; if (over >= margin) top = over; }
      // An item of a menu or of a button's panel: beside it, level with the item (to the right, or to the left where there is no room), never over the
      // items under it; where neither side has room, under the menu or over it; with a menu as high as the window beside it all the same,
      // narrower, and only where that would be too narrow to read over the menu's other items (P-3196).
      const menu = target.closest('.dm-menu, .dm-popover');
      if (menu) {
        const m = menu.getBoundingClientRect();
        const inside = (y) => Math.max(margin, Math.min(window.innerHeight - margin - tr.height, y));
        const after = window.innerWidth - margin - m.right - gap; const before = m.left - gap - margin; const under = m.bottom + gap; const over = m.top - tr.height - gap;
        const beside = () => { left = after >= tr.width ? m.right + gap : m.left - gap - tr.width; top = inside(r.top); };
        if (Math.max(after, before) >= tr.width) beside();
        else if (under + tr.height <= window.innerHeight - margin || over >= margin) {
          left = Math.max(margin, Math.min(window.innerWidth - margin - tr.width, m.left));
          top = under + tr.height <= window.innerHeight - margin ? under : over;
        } else if (Math.max(after, before) >= NARROWEST) { tip.style.maxWidth = Math.floor(Math.max(after, before)) + 'px'; tr = tip.getBoundingClientRect(); beside(); }
        else ({ left, top } = leastOver(target, menu, tr, margin, gap));
      }
      tip.style.left = Math.round(left) + 'px';
      tip.style.top = Math.round(Math.max(margin, top)) + 'px';
      if (current && current !== target) current.removeAttribute('aria-describedby');
      current = target; placed = spot(target);
      if (!watch) watch = window.setInterval(follow, FOLLOW_EVERY);
      target.setAttribute('aria-describedby', ID);
      return true;
    }

    function hide() {
      clearTimeout(timer); timer = 0; pending = null; seeking = false;
      clearInterval(watch); watch = 0;
      if (current) { current.removeAttribute('aria-describedby'); current = null; }
      if (el) el.hidden = true;
    }

    function schedule(target, delay) {
      clearTimeout(timer);
      pending = target; seeking = false;
      timer = setTimeout(() => { timer = 0; pending = null; seeking = false; if (target.isConnected) show(target); }, delay);
    }

    /** Install the global listeners once. */
    function install() {
      if (installed || typeof document === 'undefined') return;
      installed = true;
      document.addEventListener('pointerover', (e) => {
        if (e.pointerType === 'touch') return;
        if (rested && Math.hypot(e.clientX - rested.x, e.clientY - rested.y) < 2) return;
        rested = null;
        const target = targetOf(/** @type {any} */ (e.target));
        if (!target) return;
        if (target === current) return;
        if (!textFor(target)) return;
        schedule(target, HOVER_DELAY);
      }, true);
      document.addEventListener('pointerout', (e) => {
        // A finger lifted leaves its element at once; its tip stays a moment longer (pointerup).
        if (e.pointerType === 'touch') return;
        const target = targetOf(/** @type {any} */ (e.target));
        if (!target) return;
        const to = /** @type {any} */ (e.relatedTarget);
        if (to && target.contains(to)) return;
        // Only the element that is shown or scheduled cancels; pointerout elsewhere (Firefox synthesises
        // mouse events when the page changes under a resting pointer) leaves a pending tooltip alone.
        if (target === current || target === pending) hide();
      }, true);
      document.addEventListener('focusin', (e) => {
        const target = targetOf(/** @type {any} */ (e.target));
        const at = /** @type {any} */ (e.target);
        if (finger || rested) return;
        if (!tabbed && at.matches && at.matches('input:not([type="checkbox"]):not([type="radio"]), select, textarea')) return;
        if (!target || !textFor(target)) return;
        // Out of view: a focus that was given back shows nothing, one that Tab moved shows its tip when the browser has scrolled there.
        const seen = inView(target); hide();
        if (seen) show(target); else if (tabbed) { schedule(target, SETTLE_DELAY); seeking = true; }
      }, true);
      document.addEventListener('focusout', (e) => { const target = targetOf(/** @type {any} */ (e.target)); if (target && (target === current || (seeking && target === pending))) hide(); }, true);
      document.addEventListener('keydown', (e) => { finger = false; rested = null; tabbed = e.key === 'Tab'; if (e.key === 'Escape' && current) hide(); }, true);
      document.addEventListener('scroll', (e) => {
        if (seeking && pending) { const target = pending; schedule(target, SETTLE_DELAY); seeking = true; return; }
        const box = /** @type {any} */ (e.target);
        if (current || (pending && (box === document || (box.contains && box.contains(pending))))) hide();
      }, true);
      window.addEventListener('resize', follow);
      // Touch: a long press shows the tooltip, lifting the finger hides it a moment later.
      document.addEventListener('pointerdown', (e) => {
        tabbed = false; finger = e.pointerType === 'touch'; rested = finger || !(e.clientX || e.clientY) ? null : { x: e.clientX, y: e.clientY };
        const target = targetOf(/** @type {any} */ (e.target));
        held = null;
        if (e.pointerType === 'touch' && e.isPrimary && target && textFor(target)) {
          hide();
          const mine = held = { x: e.clientX, y: e.clientY, target, shown: false };
          pending = target;
          timer = setTimeout(() => { timer = 0; pending = null; if (target.isConnected && show(target)) mine.shown = true; }, PRESS_DELAY);
          return;
        }
        hide();
      }, true);
      document.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' && held && !held.shown && Math.hypot(e.clientX - held.x, e.clientY - held.y) > PRESS_SLOP) { held = null; hide(); } }, true);
      document.addEventListener('pointerup', (e) => {
        if (e.pointerType !== 'touch') return;
        clearTimeout(timer); timer = 0;
        // Some browsers end a long press with a click: who read what the button does has not asked for it yet.
        const last = held && held.shown ? held : null; held = null;
        if (last) {
          const stop = (ev) => { if (last.target.contains(/** @type {Node} */ (ev.target))) { ev.preventDefault(); ev.stopImmediatePropagation(); } };
          document.addEventListener('click', stop, { capture: true, once: true });
          setTimeout(() => document.removeEventListener('click', stop, true), 400);
        }
        if (current) timer = setTimeout(hide, 1500);
      }, true);
      document.addEventListener('pointercancel', () => { held = null; hide(); }, true);
    }

    return { install, show, hide, textFor, element, HOVER_DELAY, PRESS_DELAY, ID };
  });
})();
