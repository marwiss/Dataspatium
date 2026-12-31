// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * <dm-collapsible heading="Planbestämmelser" memory="plan.panel" fold="provisions" level="1">…</dm-collapsible>: a section that
 * folds in and out under its heading, the same in every mode (PLAN 19: the inspector's sections, the provisions' headings and
 * categories). It is a native <details> with its <summary>, so Enter and Space fold it and screen readers hear whether it is
 * open. `memory` names the setting the folds are kept under in the browser (ui/tree's memory, shared with Inhämta's groups) and
 * `fold` the section's id there; without them the fold lasts as long as the element. `closed` starts it folded. `level` 1 is a
 * heading in capitals as on a plan map, 2 a category in italics, 0 (the default) an inspector section. `count` is shown after
 * the heading, and `tip` is the heading's tip (ui/tooltip), which explains the section (B-151). The children given before it is
 * attached form its body; `bodyEl` is the body afterwards. `actions` (buttons
 * such as Ny) sit at the end of the heading's row, beside the heading rather than in it, so that they are buttons of their own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/collapsible', ['ui/base', 'ui/icons', 'ui/tree'], (base, icons, tree) => {
    const { h, DmElement, define } = base;

    class DmCollapsible extends DmElement {
      static get observedAttributes() { return ['heading', 'count', 'tip']; }
      connectedCallback() {
        if (this.details) return;
        const body = h('div', { class: 'dm-collapsible-body' });
        while (this.firstChild) body.appendChild(this.firstChild);
        this.titleEl = h('span', { class: 'dm-collapsible-title', text: this.attr('heading') });
        // `rank` makes the heading one of the page's own for screen readers, as where a section stands in the place of a card.
        if (this.hasAttribute('rank')) { this.titleEl.setAttribute('role', 'heading'); this.titleEl.setAttribute('aria-level', this.attr('rank')); }
        this.countEl = h('span', { class: 'dm-collapsible-count', text: this.attr('count') });
        // `_headAttrs` are the view's own hooks on the heading (Fråga AI's toggle).
        const summary = h('summary', Object.assign({ class: 'dm-collapsible-head' }, this._headAttrs || {}), h('span', { class: 'dm-collapsible-chevron', 'aria-hidden': 'true' }, icons.icon('chevron-right', 14)), this.titleEl, this.countEl);
        this.summaryEl = summary;
        this.showTip();
        this.details = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-collapsible-details' }, summary, body));
        this.body = body;
        this.setAttribute('data-level', this.getAttribute('level') || '0');
        const key = this.getAttribute('memory'); const id = this.getAttribute('fold');
        const mem = key && id ? tree.memory(key, true) : null;
        // The memory keeps the sections folded the other way than their default (open, or `closed`).
        const def = !this.hasAttribute('closed');
        const read = () => (def ? mem.isOpen(id) : !mem.isOpen(id));
        this.details.open = mem ? read() : def;
        // The memory is read from the browser once per key; a fold made before it is read wins over it.
        let byHand = false;
        const keep = (open) => { if (mem && read() !== open) mem.setOpen(id, def ? open : !open); };
        // The fold is remembered at the click itself: the event `toggle` comes in a later task, and a section drawn again before
        // it (the inspector is, at every step) read the memory without the fold and stood open again.
        summary.addEventListener('click', (e) => { byHand = true; if (!e.defaultPrevented) keep(!this.details.open); });
        if (mem) mem.ready.then(() => { if (this.details && !byHand && !this.revealed) this.details.open = read(); });
        this.details.addEventListener('toggle', () => {
          this.toggleAttribute('data-open', this.details.open);
          if (byHand) keep(this.details.open);
          this.emit('dm-toggle', { open: this.details.open });
        });
        this.toggleAttribute('data-open', this.details.open);
        this.appendChild(this.details);
        if (this.pendingActions) { const a = this.pendingActions; this.pendingActions = null; this.actions = a; }
      }
      attributeChangedCallback() { if (this.titleEl) { this.titleEl.textContent = this.attr('heading'); this.countEl.textContent = this.attr('count'); this.showTip(); } }
      /** The heading's tip, from the attribute `tip`. */
      showTip() {
        const tip = this.getAttribute('tip');
        if (tip) this.summaryEl.setAttribute('data-tip', tip); else this.summaryEl.removeAttribute('data-tip');
      }
      get open() { return !!(this.details && this.details.open); }
      set open(on) { if (this.details) this.details.open = !!on; }
      /** Open it to show something inside, without changing what the browser remembers (nor letting the memory fold it again). */
      reveal() { this.revealed = true; if (this.details) this.details.open = true; }
      /** The buttons at the end of the heading's row; none takes the row away. @param {Array<Node|null>|null} nodes */
      set actions(nodes) {
        const list = (nodes || []).filter(Boolean);
        if (!this.details) { this.pendingActions = list; return; }
        if (!this.actionsEl) this.actionsEl = h('div', { class: 'dm-collapsible-actions' });
        base.replace(this.actionsEl, ...list);
        if (list.length && this.actionsEl.parentNode !== this) this.insertBefore(this.actionsEl, this.details);
        if (!list.length) this.actionsEl.remove();
        this.toggleAttribute('data-actions', !!list.length);
        // The heading gives the buttons their room, measured whenever they change: drawn, shown, or grown for touch in a narrow window.
        if (list.length && !this.actionsSize) {
          this.actionsSize = new ResizeObserver(() => this.fitActions());
          this.actionsSize.observe(this.actionsEl); this.actionsSize.observe(this);
        }
      }
      /** The buttons' room beside the heading: where a word of the heading would run in under them they show their symbols alone, named by their tips. */
      fitActions() {
        if (!this.actionsEl.offsetWidth) return;
        const room = () => this.style.setProperty('--dm-collapsible-actions-w', this.actionsEl.offsetWidth + 'px');
        for (const b of this.actionsEl.querySelectorAll('[data-fitted]')) { b.removeAttribute('data-fitted'); b.removeAttribute('icon-only'); }
        room(); if (this.titleEl.scrollWidth <= this.titleEl.clientWidth + 1 && this.summaryEl.scrollWidth <= this.summaryEl.clientWidth + 1) return;
        for (const b of this.actionsEl.querySelectorAll('dm-button[icon][label]:not([icon-only])')) { b.setAttribute('data-fitted', ''); b.setAttribute('icon-only', ''); }
        room();
      }
      get bodyEl() { return this.body; }
      /** Replace the body's content. */
      set content(nodes) { base.replace(this.body, nodes); }
    }
    define('dm-collapsible', DmCollapsible);

    /**
     * A collapsible section built in one call: `collapsible.create({heading, level, memory, fold, closed, count, tip, actions, headAttrs, attrs}, ...children)`.
     * `headAttrs` are the heading's own attributes.
     * @param {{heading: string, level?: number, memory?: string, fold?: string, closed?: boolean, count?: string|number, tip?: string, actions?: Array<Node|null>, headAttrs?: Record<string, any>, attrs?: Record<string, any>}} o
     * @param {...any} children
     * @returns {HTMLElement}
     */
    function create(o, ...children) {
      const el = /** @type {any} */ (makeElement(o, children));
      if (o.headAttrs) el._headAttrs = o.headAttrs;
      if (o.actions) el.actions = o.actions;
      return el;
    }
    function makeElement(o, children) {
      return h('dm-collapsible', Object.assign({ heading: o.heading, level: String(o.level || 0), memory: o.memory || null, fold: o.fold || null, closed: o.closed ? '' : null, count: o.count === undefined || o.count === null || o.count === '' ? null : String(o.count), tip: o.tip || null }, o.attrs || {}), ...children);
    }
    return { DmCollapsible, create };
  });
})();
