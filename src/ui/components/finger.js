// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether a finger is what points (F878 a): what pressed last, a finger or a mouse; before any press, whether the device's main pointer is coarse.
 * A tablet of 1 200 px is still used with fingers, so the width alone never says it. A pen is as exact as a mouse and changes nothing.
 *
 *   finger.on();   const off = finger.listen(() => redraw());
 *
 * What is told of a change comes when the press is over: a row that moved under the finger between the press and the lifting would be missed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/finger', [], () => {
    /** The click that follows a lifted finger comes within this many milliseconds. */
    const AFTER = 350;
    const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
    /** @type {Set<() => void>} */ const told = new Set();
    /** What pressed last: 'touch', 'mouse' or '' before any press. */ let last = '';
    let timer = 0;
    const on = () => (last ? last === 'touch' : !!coarse && coarse.matches);
    const tell = () => { for (const fn of told) try { fn(); } catch (err) { D.log('finger', err); } };
    /** Says what points from now on. @param {string} kind 'touch', 'mouse', or '' for the device's own answer */
    function set(kind) { const was = on(); last = kind; if (on() !== was) tell(); }
    window.addEventListener('pointerdown', (e) => {
      if (!['touch', 'mouse'].includes(e.pointerType)) return;
      clearTimeout(timer); const kind = e.pointerType; const wait = () => { if (kind !== last) set(kind); };
      if ((kind === 'touch') === on()) { last = kind; return; }
      const lifted = () => { for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, lifted, true); clearTimeout(timer); timer = window.setTimeout(wait, AFTER); };
      for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, lifted, true);
    }, { capture: true, passive: true });
    if (coarse && coarse.addEventListener) coarse.addEventListener('change', () => { if (!last) tell(); });
    /** Calls `fn` when it changes. @param {() => void} fn @returns {() => void} stops it */
    function listen(fn) { told.add(fn); return () => { told.delete(fn); }; }
    return { on, set, listen };
  });
})();
