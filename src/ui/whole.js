// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is to be approved, shown whole (P-2795): a text of any length is never cut, but laid out in parts, the next when the end of the
 * last comes into view, so that a dialog with thousands of steps opens at once. `left()` tells whether anything is still to be laid
 * out, and `all()` lays it out. Characters that cannot be seen or turn the reading direction are written out as their code.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/whole', ['ui/base'], (base) => {
    const { h, t } = base;
    /** Characters laid out at a time, and in one part. */
    const BATCH = 60000; const PIECE = 20000;
    const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0]|\udb40[\udc00-\udfff]/g;
    /** @param {any} v @returns {string} */
    const seen = (v) => String(v).replace(/\r\n/g, '\n').replace(HIDDEN, (c) => Array.from({ length: c.length }, (_x, i) => '\\u' + c.charCodeAt(i).toString(16).padStart(4, '0')).join(''));
    /** A value as it is: a text itself, anything else, an empty text too, as JSON: to empty something is also a change. @param {any} v */
    const valueText = (v) => seen(typeof v === 'string' && v ? v : JSON.stringify(v));
    /** The arguments given, one a line. @param {Record<string, any>} args */
    const linesOf = (args) => Object.entries(args || {}).filter(([, v]) => v !== undefined).map(([k, v]) => `${seen(k)}: ${valueText(v)}`).join('\n');

    /** @param {(left: boolean) => void} [changed] told when parts have been laid out @returns {{end: HTMLElement, add: (size: number, put: () => void) => void, text: (el: HTMLElement, s: string) => void, left: () => boolean, all: () => Promise<void>, start: () => void}} */
    function flow(changed) {
      const parts = /** @type {Array<{size: number, put: () => void}>} */ ([]); let at = 0; let waiting = false;
      const end = h('div', { 'aria-hidden': 'true', 'data-whole-end': '' });
      const left = () => at < parts.length;
      const batch = () => { let size = 0; while (left() && size < BATCH) { size += parts[at].size; parts[at].put(); at++; } if (changed) changed(left()); };
      const near = () => { const box = end.closest('.dm-dialog-body'); if (!box) return false; const f = box.getBoundingClientRect(); return end.getBoundingClientRect().top < f.bottom + f.height; };
      const look = () => { if (waiting || !left() || !near()) return; waiting = true; batch(); setTimeout(() => { waiting = false; look(); }, 0); };
      return {
        end, left,
        add: (size, put) => { parts.push({ size, put }); },
        text: (el, s) => {
          for (let i = 0; i < s.length;) {
            // Never between the two halves of a character.
            let to = Math.min(s.length, i + PIECE); if (to < s.length && s.charCodeAt(to) >= 0xdc00 && s.charCodeAt(to) <= 0xdfff) to++;
            const piece = s.slice(i, to); parts.push({ size: piece.length, put: () => el.append(piece) }); i = to;
          }
        },
        all: async () => { while (left()) { batch(); await new Promise((r) => setTimeout(r, 0)); } },
        /** The first parts at once, the others as they come into view. The scroll of a dialog's body does not bubble, so it is heard on its way down. */
        start: () => { batch(); setTimeout(() => { const dlg = end.closest('dialog'); if (dlg) dlg.addEventListener('scroll', look, true); look(); }, 0); },
      };
    }
    /**
     * All that one step holds, folded in under its line in words and laid out when it is opened. @param {Record<string, any>} args
     * @param {Record<string, any>} [attrs] @returns {HTMLElement|null} null for a step that holds nothing more
     */
    function folded(args, attrs) {
      const text = linesOf(args); if (!text) return null;
      const pre = h('pre', { class: 'dm-help-code dm-wrap-anywhere' }); const el = h('details', Object.assign({ class: 'dm-more', 'data-whole-step': '' }, attrs), h('summary', { class: 'dm-xs', text: t('approve.content') }), pre);
      el.addEventListener('toggle', () => { if (/** @type {any} */ (el).open && !pre.firstChild) pre.append(text); });
      return el;
    }
    return { BATCH, seen, linesOf, valueText, flow, folded };
  });
})();
