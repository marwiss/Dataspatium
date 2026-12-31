// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The sight of a finger (F879 a, G1): a finger held still with a tool in hand shows a sight above it, where the hand does not cover it; the sight follows the
 * finger with the tool's own snapping, and the point is given where the sight is when the finger is lifted. It takes the place of hovering with a mouse.
 *
 * A tap is a tap: nothing waits for the hold, and the point is given under the finger. A finger that rolls before the sight has come moves the view. The sight is
 * given up, and no point given, by a second finger, by the browser taking the press, by Esc, and by the finger let go at the view's edge or on a button.
 *
 * On a map whose tool is OpenLayers' Draw the finger's own events are passed on from where the sight is, so that Draw and its Snap work as they do.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sight', [], () => {
    /** How long a finger is held, as for a menu, and how far it may roll meanwhile. */
    const HOLD = 500; const ROLL = 10;
    /** OpenLayers' Draw lets a corner follow a finger held this much longer; before that it takes the move for a drag of the map. */
    const LATER = 60;
    /** How far from the finger the sight stands, how near the view's edge, and where the finger is at the edge, in CSS pixels. */
    const AWAY = 64; const INSIDE = 14; const EDGE = 4;
    /** What on the view answers presses of its own. */
    const OWN = 'button, a[href], input, select, textarea, [role="button"], [role="slider"], [role="menu"], dm-button, dm-menu-button, dm-viewcube, .ol-control, [data-near-row]';
    /** The tool of a map that OpenLayers draws with: it gets the finger's events, moved. */
    const DRAW = Object.freeze({ draws: true });

    /**
     * Where the sight stands for a finger: straight above it, and near the top beside it, always as far away and never outside. @param {number} x @param {number} y
     * @param {number} width the view's @returns {number[]}
     */
    function aimAt(x, y, width) {
      const up = Math.min(AWAY, Math.max(0, y - INSIDE)); const side = Math.sqrt(AWAY * AWAY - up * up);
      return [side < 1 ? x : x - side >= INSIDE ? x - side : Math.min(width, x + side), y - up];
    }

    /**
     * Listens on a view's element. @param {HTMLElement} el @param {{surface: () => Element|null, tool: () => any}} o surface: the drawing, from whose corner a tool's
     *   points are measured; tool: what is in hand ({click, move, leave}), `DRAW` for OpenLayers' own, or null when a finger held is not to aim
     * @returns {{off: () => void, took: () => boolean, on: () => boolean}} took: whether the press that has just ended was the sight's, so that the view gives no point with it
     */
    function attach(el, o) {
      /** @type {{id: number, x: number, y: number, at: number[], from: EventTarget|null, tool: any, timer: number, mark: HTMLElement|null, out: boolean}|null} */ let press = null;
      let taken = false; const passed = new WeakSet(); const down = new Set();
      const box = () => { const s = o.surface(); return s ? s.getBoundingClientRect() : null; };
      const stop = (/** @type {Event} */ ev) => { ev.stopImmediatePropagation(); if (ev.cancelable) ev.preventDefault(); };
      /** The finger's event passed on to OpenLayers from another place. @param {string} type @param {number[]} at @param {any} [more] @param {EventTarget|null} [to] */
      function pass(type, at, more, to) {
        const p = press; if (!p) return;
        const ev = new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true, view: window, pointerId: p.id, pointerType: 'touch', isPrimary: true, button: type === 'pointerup' ? 0 : -1, buttons: type === 'pointermove' ? 1 : 0, clientX: at[0], clientY: at[1] }, more));
        passed.add(ev); (to || p.from || el).dispatchEvent(ev);
      }
      /** The sight where it belongs for the finger, and the tool told of it. */
      function follow() {
        const p = press; const r = box(); if (!p || !p.mark || !r) return;
        const x = p.x - r.left; const y = p.y - r.top; const under = document.elementFromPoint(p.x, p.y);
        p.out = x < EDGE || y < EDGE || x > r.width - EDGE || y > r.height - EDGE || !!(under && under.closest(OWN));
        if (p.out && !p.mark.hasAttribute('data-off') && p.tool !== DRAW && p.tool.leave) p.tool.leave(); // no line drawn to a point that is not to be
        p.mark.toggleAttribute('data-off', p.out);
        // The word that says so is kept inside the view.
        const word = /** @type {HTMLElement} */ (p.mark.firstElementChild); if (p.out) { const half = word.offsetWidth / 2 + 4; word.style.left = `${Math.max(half, Math.min(r.width - half, p.at[0])) - p.at[0]}px`; return; }
        p.at = aimAt(x, y, r.width); const base = p.mark.offsetParent ? p.mark.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
        p.mark.style.left = `${r.left - base.left + p.at[0]}px`; p.mark.style.top = `${r.top - base.top + p.at[1]}px`; p.mark.toggleAttribute('data-low', p.at[1] < 48);
        if (p.tool === DRAW) pass('pointermove', [r.left + p.at[0], r.top + p.at[1]]); else if (p.tool.move) p.tool.move(p.at[0], p.at[1], told(r, p.at));
      }
      /** The event a tool is given: a finger's, at the sight. @param {DOMRect} r @param {number[]} at @returns {any} */
      const told = (r, at) => ({ type: 'pointermove', pointerType: 'touch', target: o.surface(), clientX: r.left + at[0], clientY: r.top + at[1], shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {}, stopPropagation() {} });
      function show() {
        const p = press; if (!p || down.size > 1) { drop(); return; }
        p.tool = o.tool(); if (!p.tool) { drop(); return; }
        const mark = document.createElement('div'); mark.className = 'dm-sight'; mark.setAttribute('aria-hidden', 'true'); mark.setAttribute('data-sight', '');
        const word = document.createElement('span'); word.textContent = D.t('sight.off'); mark.appendChild(word); el.appendChild(mark); p.mark = mark; taken = true;
        follow();
      }
      /** The press is over: the sight goes, and what the tool showed at it. @param {boolean} [quiet] */
      function drop(quiet) { const p = press; press = null; if (!p) return; clearTimeout(p.timer); if (!p.mark) return; p.mark.remove(); if (!quiet && p.tool && p.tool.leave) p.tool.leave(); }
      /** Given up, and no point given. */
      function giveUp() {
        const p = press; if (p && p.mark && p.tool === DRAW) {
          // Draw gives a point as a press ends, unless the pointer has gone far from where it stood: that is told to it alone, and then that the press is over.
          const s = o.surface(); pass('pointermove', [p.x - 4000, p.y - 4000], { bubbles: false, pointerType: 'mouse' }, s); pass('pointercancel', [p.x, p.y]);
        }
        drop();
      }
      const onDown = (/** @type {PointerEvent} */ ev) => {
        if (ev.isPrimary) { down.clear(); taken = false; if (press) giveUp(); }
        down.add(ev.pointerId); if (down.size > 1) { giveUp(); return; }
        const s = o.surface(); const on = /** @type {any} */ (ev.target);
        if (ev.pointerType !== 'touch' || !s || !on || !(s === on || s.contains(on)) || (on.closest && on.closest(OWN))) return;
        const tool = o.tool(); if (!tool) return;
        press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, at: [0, 0], from: ev.target, tool, timer: window.setTimeout(show, HOLD + (tool === DRAW ? LATER : 0)), mark: null, out: false };
      };
      const onMove = (/** @type {PointerEvent} */ ev) => {
        const p = press; if (!p || passed.has(ev) || ev.pointerId !== p.id) return;
        if (!p.mark) { if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > ROLL) drop(); return; }
        stop(ev); p.x = ev.clientX; p.y = ev.clientY; follow();
      };
      const onUp = (/** @type {PointerEvent} */ ev) => {
        if (passed.has(ev)) return; down.delete(ev.pointerId); const p = press; if (!p || ev.pointerId !== p.id) return;
        if (!p.mark) { drop(); return; }
        p.x = ev.clientX; p.y = ev.clientY; const r = box(); follow(); const { tool, at } = p;
        if (tool === DRAW) stop(ev);
        if (p.out || !r || o.tool() !== tool) { giveUp(); return; }
        if (tool === DRAW) { pass('pointerup', [r.left + at[0], r.top + at[1]]); drop(); return; }
        drop(true); tool.click(at[0], at[1], told(r, at)); if (tool.leave) tool.leave();
      };
      const onCancel = (/** @type {PointerEvent} */ ev) => { if (passed.has(ev)) return; down.delete(ev.pointerId); if (press && ev.pointerId === press.id) { if (press.mark && press.tool === DRAW) stop(ev); giveUp(); } };
      const onKey = (/** @type {KeyboardEvent} */ ev) => { if (press && press.mark && ev.key === 'Escape') { stop(ev); giveUp(); } };
      const all = /** @type {Array<[string, any]>} */ ([['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onCancel]]);
      for (const [type, fn] of all) el.addEventListener(type, fn, true); window.addEventListener('keydown', onKey, true);
      return { off: () => { giveUp(); for (const [type, fn] of all) el.removeEventListener(type, fn, true); window.removeEventListener('keydown', onKey, true); }, took: () => taken, on: () => !!press && !!press.mark };
    }
    /** The sight over a map where OpenLayers draws (the plan map's shapes and measures, a layer's objects). @param {any} map @param {HTMLElement} el */
    function overMap(map, el) {
      const draws = (/** @type {any} */ x) => x instanceof /** @type {any} */ (globalThis).ol.interaction.Draw && x.getActive() && !x.getFreehand();
      return attach(el, { surface: () => map.getViewport(), tool: () => (map.getInteractions().getArray().some(draws) ? DRAW : null) });
    }
    return { attach, overMap, aimAt, HOLD, AWAY };
  });
})();
