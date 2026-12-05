// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * <dm-collapsible heading="Planbestämmelser" memory="plan.panel" fold="provisions" level="1">…</dm-collapsible>: a section that
 * folds in and out under its heading, the same in every mode (PLAN 19: the inspector's sections, the provisions' headings and
 * categories). It is a native <details> with its <summary>, so Enter and Space fold it and screen readers hear whether it is
 * open. `memory` names the setting the folds are kept under in the browser (ui/tree's memory, shared with Inhämta's groups) and
 * `fold` the section's id there; without them the fold lasts as long as the element. `closed` starts it folded. `level` 1 is a
 * heading in capitals as on a plan map, 2 a category in italics, 0 (the default) an inspector section. `count` is shown after
 * the heading. The children given before it is attached form its body; `bodyEl` is the body afterwards.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/collapsible', ['ui/base', 'ui/icons', 'ui/tree'], (base, icons, tree) => {
    const { h, DmElement, define } = base;

    class DmCollapsible extends DmElement {
      static get observedAttributes() { return ['heading', 'count']; }
      connectedCallback() {
        if (this.details) return;
        const body = h('div', { class: 'dm-collapsible-body' });
        while (this.firstChild) body.appendChild(this.firstChild);
        this.titleEl = h('span', { class: 'dm-collapsible-title', text: this.attr('heading') });
        this.countEl = h('span', { class: 'dm-collapsible-count', text: this.attr('count') });
        const summary = h('summary', { class: 'dm-collapsible-head' }, h('span', { class: 'dm-collapsible-chevron', 'aria-hidden': 'true' }, icons.icon('chevron-right', 14)), this.titleEl, this.countEl);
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
        summary.addEventListener('click', () => { byHand = true; });
        if (mem) mem.ready.then(() => { if (this.details && !byHand && !this.revealed) this.details.open = read(); });
        this.details.addEventListener('toggle', () => {
          this.toggleAttribute('data-open', this.details.open);
          if (mem && byHand) mem.setOpen(id, def ? this.details.open : !this.details.open);
          this.emit('dm-toggle', { open: this.details.open });
        });
        this.toggleAttribute('data-open', this.details.open);
        this.appendChild(this.details);
      }
      attributeChangedCallback() { if (this.titleEl) { this.titleEl.textContent = this.attr('heading'); this.countEl.textContent = this.attr('count'); } }
      get open() { return !!(this.details && this.details.open); }
      set open(on) { if (this.details) this.details.open = !!on; }
      /** Open it to show something inside, without changing what the browser remembers (nor letting the memory fold it again). */
      reveal() { this.revealed = true; if (this.details) this.details.open = true; }
      get bodyEl() { return this.body; }
      /** Replace the body's content. */
      set content(nodes) { base.replace(this.body, nodes); }
    }
    define('dm-collapsible', DmCollapsible);

    /**
     * A collapsible section built in one call: `collapsible.create({heading, level, memory, fold, closed, count, attrs}, ...children)`.
     * @param {{heading: string, level?: number, memory?: string, fold?: string, closed?: boolean, count?: string|number, attrs?: Record<string, any>}} o
     * @param {...any} children
     * @returns {HTMLElement}
     */
    function create(o, ...children) {
      return h('dm-collapsible', Object.assign({ heading: o.heading, level: String(o.level || 0), memory: o.memory || null, fold: o.fold || null, closed: o.closed ? '' : null, count: o.count === undefined || o.count === null || o.count === '' ? null : String(o.count) }, o.attrs || {}), ...children);
    }
    return { DmCollapsible, create };
  });
})();
