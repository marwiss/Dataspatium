// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The menu of the 3D view and of a storey in plan (P-1833): a right click, a finger or a pen held still, the menu key and Shift+F10
 * open it where the pointer is, or in the middle of the view. What it holds is given by the view (ui/bearbeta/model-view): the
 * chosen element's own tools as the strip has them, or on empty ground what the whole view takes.
 *
 * A press is only a menu's when it neither moves nor is joined by another finger, and nothing else is at work (`busy`: a tool, walking,
 * a rectangle), so that the right button still pans and a finger still turns the view. A held finger opens the menu as it is lifted: one
 * that holds and then drags is a drag.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/view-menu', ['ui/base', 'ui/menu'], (base, menu) => {
    const { t } = base;
    /** How long a finger is held, and how far it may roll, in CSS pixels; a mouse stands stiller. */
    const HOLD = 500; const ROLL = 10; const STILL = 4;
    /** What on the view answers presses of its own: buttons, fields, handles and menus over the drawing. */
    const OWN = 'button, a[href], input, select, textarea, [role="button"], [role="slider"], [role="menu"], dm-button, dm-menu-button, dm-viewcube, .ol-control';

    /**
     * Listens on a view's element. @param {HTMLElement} el
     * @param {{surface: () => Element|null, busy: () => boolean, open: (at: {x: number, y: number, clientX: number, clientY: number, keys: boolean}) => void, held?: boolean}} o
     *   held: only a finger or a pen held still opens it (the plan map, where the mouse and the keys are as they were);
     *   surface: the drawing itself, from whose corner x and y are measured; keys: opened from the keyboard
     * @returns {{off: () => void, took: () => boolean, at: () => {x: number, y: number}|null}} at: where the pointer is over the drawing, or its middle when it is elsewhere; took: whether the press that has just ended was the menu's, so that the view neither chooses nor gives a point with it
     */
    function attach(el, o) {
      /** @type {{id: number, x: number, y: number, right: boolean, mouse: boolean, since: number}|null} */ let down = null;
      const fingers = new Set(); let taken = false; /** @type {number[]|null} */ let over = null;
      const on = (/** @type {any} */ target) => { const s = o.surface(); return !!s && !!target && (s === target || s.contains(target)) && !(target.closest && target.closest(OWN)); };
      const openAt = (/** @type {number} */ clientX, /** @type {number} */ clientY, /** @type {boolean} */ keys) => { const s = o.surface(); if (!s) return; const r = s.getBoundingClientRect(); o.open({ x: clientX - r.left, y: clientY - r.top, clientX, clientY, keys }); };
      const onDown = (/** @type {PointerEvent} */ ev) => {
        if (ev.isPrimary) fingers.clear(); fingers.add(ev.pointerId); taken = false;
        const mouse = ev.pointerType === 'mouse' || !ev.pointerType; const right = ev.button === 2;
        down = fingers.size === 1 && ((right && !o.held) || (!mouse && ev.button === 0)) && on(ev.target) && !o.busy() ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY, right, mouse, since: performance.now() } : null;
      };
      const far = (/** @type {PointerEvent} */ ev) => !down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > (down.mouse ? STILL : ROLL);
      const onLeave = () => { over = null; };
      const onMove = (/** @type {PointerEvent} */ ev) => { over = [ev.clientX, ev.clientY]; if (down && ev.pointerId === down.id && far(ev)) down = null; };
      const onUp = (/** @type {PointerEvent} */ ev) => {
        fingers.delete(ev.pointerId); const was = down; if (!was || ev.pointerId !== was.id) return;
        const still = !far(ev); down = null; if (!still || o.busy() || (!was.right && performance.now() - was.since < HOLD)) return;
        taken = true; openAt(ev.clientX, ev.clientY, false);
      };
      const onCancel = (/** @type {PointerEvent} */ ev) => { fingers.delete(ev.pointerId); down = null; };
      // The browser's own menu never lies over the drawing: with the right button one pans.
      const onContext = (/** @type {Event} */ ev) => { if (on(ev.target)) ev.preventDefault(); };
      // The click that follows a lifted finger would otherwise land on the menu that has just come up under it.
      const onLift = (/** @type {Event} */ ev) => { if (taken && ev.cancelable) ev.preventDefault(); };
      const onKey = (/** @type {KeyboardEvent} */ ev) => {
        if (!(ev.key === 'ContextMenu' || (ev.key === 'F10' && ev.shiftKey)) || ev.ctrlKey || ev.altKey || ev.metaKey || ev.defaultPrevented || o.held) return;
        const at = /** @type {any} */ (ev.target); if (at !== el && !on(at)) return;
        ev.preventDefault(); ev.stopPropagation(); const s = o.surface(); if (!s || o.busy()) return;
        const r = s.getBoundingClientRect(); openAt(r.left + r.width / 2, r.top + r.height / 2, true);
      };
      const at = () => {
        const s = o.surface(); if (!s) return null; const r = s.getBoundingClientRect(); const x = over ? over[0] - r.left : -1; const y = over ? over[1] - r.top : -1;
        return x >= 0 && y >= 0 && x <= r.width && y <= r.height ? { x, y } : { x: r.width / 2, y: r.height / 2 };
      };
      const all = /** @type {Array<[string, any]>} */ ([['pointerdown', onDown], ['pointermove', onMove], ['pointerleave', onLeave], ['pointerup', onUp], ['pointercancel', onCancel], ['contextmenu', onContext], ['touchend', onLift], ['keydown', onKey]]);
      for (const [type, fn] of all) el.addEventListener(type, fn, { capture: true, passive: false });
      return { off: () => { for (const [type, fn] of all) el.removeEventListener(type, fn, true); }, took: () => taken, at };
    }

    /** A menu's item from a tool's: what it does is its tip, and only why it is off is written out. @param {any} x */
    const short = (x) => Object.assign({}, x, x.disabled ? {} : { hint: undefined, tip: x.tip || x.hint });
    /**
     * Opens the menu: the groups after each other with a line between, and what is used seldom behind Fler alternativ, in the same place.
     * @param {{clientX: number, clientY: number}} at @param {{label: string, groups: any[][], rest?: any[]}} o
     */
    function show(at, o) {
      const place = (/** @type {any[]} */ items) => { if (items.length) menu.open({ items, x: at.clientX, y: at.clientY, label: o.label }); };
      const rest = (o.rest || []).filter(Boolean).map(short);
      const groups = o.groups.map((g) => g.filter(Boolean).map(short)).filter((g) => g.length);
      if (rest.length) { const more = { id: 'more', label: t('common.more'), icon: 'more-horizontal', onSelect: () => place(rest) }; if (groups.length) groups[0].push(more); else groups.push([more]); }
      place(groups.flatMap((g, i) => (i ? [{ separator: true, label: '' }] : []).concat(g)));
    }
    return { attach, show, HOLD };
  });
})();
