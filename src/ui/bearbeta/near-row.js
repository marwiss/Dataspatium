// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The row of what is chosen or in hand (F878 a): at the foot of the drawing, just over the tool row, where the thumb is. It stands where a finger points
 * or the window is narrow; with a mouse in a wide window the tools stand in the tool row as before.
 *
 * It never scrolls sideways: with less room the tools give up their words, then the least used go into Fler alternativ. So nothing is reached by a swipe alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/near-row', ['ui/base', 'ui/menu', 'ui/finger'], (base, menu, finger) => {
    const { h, t, replace } = base;
    const NARROW = '(max-width: 1099px)';
    /** The tools that are kept in sight longest, whatever is chosen. */
    const KEPT = ['delete', 'move', 'copy'];
    const nameOf = (/** @type {any} */ el) => el.getAttribute('data-model-own-tool') || '';

    /** @param {{changed: () => void}} o changed: another pointer or width, so that the tools are to stand elsewhere */
    function create(o) {
      const media = typeof matchMedia === 'function' ? matchMedia(NARROW) : null;
      const more = /** @type {any} */ (h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-near-more': '' }));
      const el = h('div', { class: 'dm-near-row', role: 'group', 'data-near-row': '', hidden: true });
      /** @type {{first: any[], note?: HTMLElement|null, tools: any[], last: any[], rest: () => any[]}} */ let now = { first: [], tools: [], last: [], rest: () => [] };
      const folded = () => now.tools.filter((x) => x.hidden);
      more.items = () => { const own = menu.itemsOf(folded().filter((x) => x.tagName !== 'DM-INPUT'), { all: true }); const rest = now.rest(); return own.concat(own.length && rest.length ? [{ separator: true, label: '' }] : [], rest); };
      /** Words while there is room, then symbols, then the least used in Fler alternativ. */
      function fit() {
        if (el.hidden || !el.clientWidth) return;
        // A line that shares a narrow row needs its width: what is begun then has the way out as a symbol, with its word in the tip.
        const tight = !!now.note && el.clientWidth < 600; el.toggleAttribute('data-tight', tight);
        const all = now.first.concat(now.tools, now.last).filter((x) => x.tagName === 'DM-BUTTON');
        for (const x of all) x.removeAttribute('icon-only');
        for (const x of now.tools) x.hidden = false;
        if (tight && now.last.length) for (const x of now.first) x.setAttribute('icon-only', '');
        const rest = now.rest().length > 0; more.hidden = !rest;
        const over = () => el.scrollWidth > el.clientWidth + 0.5;
        if (!over()) return;
        for (const part of [now.tools, now.first]) { for (const x of part) if (x.tagName === 'DM-BUTTON') x.setAttribute('icon-only', ''); if (!over()) return; }
        more.hidden = false;
        const from = now.tools.slice().reverse(); const field = (/** @type {any} */ x) => x.tagName === 'DM-INPUT'; const kept = (/** @type {any} */ x) => KEPT.includes(nameOf(x));
        for (const x of from.filter(field).concat(from.filter((y) => !field(y) && !kept(y)), from.filter(kept))) { if (!over()) break; x.hidden = true; }
        if (!rest && folded().every(field)) more.hidden = true;
      }
      const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null; if (sizes) sizes.observe(el);
      /**
       * Shows what is given, or nothing with null. `still` does the change of the row's own coming and going, so that the plan stays under the finger.
       * @param {{label: string, mark: string, own?: string, first?: any[], note?: HTMLElement|null, tools: any[], last?: any[], rest?: () => any[]}|null} what first: the way out; note: a line of text that shares the row; tools: folded as needed;
       *   last: at the end, always with its word; rest: the items that always stand in Fler alternativ @param {(change: () => void) => void} [still]
       */
      function show(what, still = (change) => change()) {
        const list = (/** @type {any} */ x) => (x || []).filter(Boolean);
        now = what ? { first: list(what.first), note: what.note || null, tools: list(what.tools), last: list(what.last), rest: what.rest || (() => []) } : { first: [], tools: [], last: [], rest: () => [] };
        const draw = () => {
          el.hidden = !what; el.setAttribute('data-near-row', what ? what.mark : ''); if (what && what.own) el.setAttribute('data-model-tools-own', what.own); else el.removeAttribute('data-model-tools-own'); if (what) { el.setAttribute('aria-label', what.label); more.setAttribute('title', what.label); }
          replace(el, now.first, what && what.note ? what.note : null, now.tools, what ? more : null, now.last.length ? h('span', { class: 'dm-near-last' }, now.last) : null);
        };
        if (el.hidden === !!what || (what && what.note && what.note.parentElement !== el)) still(draw); else draw();
        fit();
      }
      const stop = finger.listen(o.changed); if (media) media.addEventListener('change', o.changed);
      return { el, show, fit,
        /** Whether the tools stand in this row: a finger points, or the window is narrow. */
        on: () => finger.on() || (!!media && media.matches),
        destroy() { stop(); if (media) media.removeEventListener('change', o.changed); if (sizes) sizes.disconnect(); el.remove(); } };
    }
    return { create, KEPT };
  });
})();
