// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The step the person works in stays where it was (G627): the inspector is built anew after nearly every answer in *Digitalisera äldre
 * plan*, and what comes above the step then (an area chosen, a tool's options) moved it out of view. The place of the step pressed last
 * is kept until the person scrolls or goes on elsewhere in the inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-step-place', [], () => {
    const KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);
    /** What an element scrolls in, or null. @param {Element} el */
    function scrollerOf(el) { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p; return null; }
    /**
     * @param {HTMLElement} el holds the steps @param {string} attr the attribute that names a step
     * @returns {{note: (target: Element) => void, keep: () => void, forget: () => void, destroy: () => void}} keep: after the inspector was built anew
     */
    function create(el, attr) {
      let was = /** @type {{id: string, top: number, box: Element}|null} */ (null);
      const forget = () => { was = null; };
      function note(target) {
        const step = target.closest(`[${attr}]`); const box = step && scrollerOf(step); if (!step || !box) return;
        if (!was || was.box !== box) listen(box);
        was = { id: step.getAttribute(attr) || '', top: step.getBoundingClientRect().top - box.getBoundingClientRect().top, box };
      }
      function keep() {
        if (!was || !el.isConnected) return; const step = el.querySelector(`[${attr}="${CSS.escape(was.id)}"]`); const box = step && scrollerOf(step); if (!step || !box) return;
        const off = step.getBoundingClientRect().top - box.getBoundingClientRect().top - was.top; if (Math.abs(off) > 1) box.scrollTop += off;
      }
      let heard = /** @type {Element|null} */ (null);
      const beside = (/** @type {Event} */ e) => { if (!(e.target instanceof Node && el.contains(e.target))) forget(); };
      const byKey = (/** @type {any} */ e) => { if (KEYS.has(e.key) && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)) forget(); };
      function quiet() { if (!heard) return; heard.removeEventListener('wheel', forget); heard.removeEventListener('touchmove', forget); heard.removeEventListener('pointerdown', beside); heard.removeEventListener('keydown', byKey); heard = null; }
      function listen(box) { quiet(); heard = box; box.addEventListener('wheel', forget, { passive: true }); box.addEventListener('touchmove', forget, { passive: true }); box.addEventListener('pointerdown', beside); box.addEventListener('keydown', byKey); }
      const pressed = (/** @type {Event} */ e) => { if (e.target instanceof Element) note(e.target); };
      el.addEventListener('click', pressed, true); el.addEventListener('change', pressed, true);
      return { note, keep, forget, destroy() { quiet(); forget(); el.removeEventListener('click', pressed, true); el.removeEventListener('change', pressed, true); } };
    }
    return { create };
  });
})();
