// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Basic components: dm-button, dm-badge, dm-progress.
 *
 * <dm-button variant="primary|default|ghost|danger" size="sm" icon="save" icon-only label="Spara"
 *            loading disabled block active pressed="true|false">Spara</dm-button>
 * Clicks bubble as normal `click` events from the inner <button>. `pressed` makes it a toggle (aria-pressed on the button).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/basic', ['ui/base', 'ui/icons'], (base, icons) => {
    const { h, DmElement, define } = base;

    class DmButton extends DmElement {
      static get observedAttributes() { return ['disabled', 'loading', 'icon', 'label', 'icon-only', 'short', 'whole', 'type', 'title', 'pressed', 'waiting']; }
      connectedCallback() {
        if (!this.btn) {
          this.labelEl = h('span', { class: 'dm-btn-label' });
          while (this.firstChild) this.labelEl.appendChild(this.firstChild);
          this.btn = h('button', { type: this.attr('type', 'button') });
          this.btn.appendChild(this.labelEl);
          this.appendChild(this.btn);
        }
        this.sync();
      }
      attributeChangedCallback() { if (this.btn) this.sync(); }
      sync() {
        const loading = this.hasFlag('loading');
        const off = this.hasFlag('disabled') || loading;
        // A button switched off while it works loses the focus in the browser; it gets it back when nothing else has taken it.
        if (off && !this.btn.disabled && document.activeElement === this.btn) { this.back = true; if (!loading) requestAnimationFrame(() => this.stepAside()); }
        this.btn.disabled = off;
        // `waiting`: it stands turned off while what it works on is read, and keeps the focus it has (P-2017).
        if (this.hasFlag('waiting')) this.btn.setAttribute('aria-disabled', 'true'); else this.btn.removeAttribute('aria-disabled');
        if (!off && this.back) { this.back = false; if (base.nowhere() && this.isConnected) this.btn.focus({ preventScroll: true }); }
        this.btn.type = this.attr('type', 'button');
        if (this.hasAttribute('pressed')) this.btn.setAttribute('aria-pressed', this.getAttribute('pressed') === 'true' ? 'true' : 'false'); else this.btn.removeAttribute('aria-pressed');
        // `haspopup`: its press opens a menu that is made then (dm-menu-button has its items at hand).
        if (this.hasAttribute('haspopup')) this.btn.setAttribute('aria-haspopup', this.getAttribute('haspopup') || 'menu');
        const iconName = loading ? 'loader-circle' : this.getAttribute('icon');
        if (iconName) {
          if (!this.iconEl) { this.iconEl = icons.icon(iconName); this.btn.insertBefore(this.iconEl, this.labelEl); }
          else if (this.iconEl.getAttribute('name') !== iconName) this.iconEl.setAttribute('name', iconName);
        } else if (this.iconEl) { this.iconEl.remove(); this.iconEl = null; }
        const label = this.getAttribute('label');
        // Tooltips come from the shared dm-tooltip (data-tip), never from the browser's title: an icon-only button
        // shows its label (or an explicit title), a labelled button only an explicit title.
        // The title attribute is read once and then removed (removing it re-runs sync, so the text is kept here).
        if (this.hasAttribute('title')) { this.tipText = this.getAttribute('title') || ''; this.removeAttribute('title'); return; }
        const tip = this.tipText || '';
        if (label !== null) {
          if (this.hasFlag('icon-only')) { this.btn.setAttribute('aria-label', label); this.btn.setAttribute('data-tip', tip || label); this.labelEl.textContent = ''; }
          // `short` is what stands on the button (Plan 1); its whole name (Våning: Plan 1) is read and is its tip, and stands there too while it is `whole`.
          else if (this.hasAttribute('short')) { this.labelEl.textContent = this.hasFlag('whole') ? label : this.getAttribute('short'); this.btn.setAttribute('aria-label', label); this.btn.setAttribute('data-tip', tip || label); }
          else { this.labelEl.textContent = label; this.btn.removeAttribute('aria-label'); if (tip) this.btn.setAttribute('data-tip', tip); else this.btn.removeAttribute('data-tip'); }
        } else if (tip) this.btn.setAttribute('data-tip', tip);
        // A button with an icon alone and an aria-label of its own: the name belongs on the button itself, where it is read.
        const said = this.getAttribute('aria-label');
        if (said && !this.labelEl.textContent && !this.btn.getAttribute('aria-label')) this.btn.setAttribute('aria-label', said);
        this.btn.removeAttribute('title');
        // A button that shows only its icon for a while (a group in a narrow head, ui/menu overflow) shows its label again after.
        this.labelEl.hidden = this.hasFlag('icon-only');
      }
      /** A tool of a bar that its own press switched off (the last step undone, the choice cleared) leaves the focus to the tool after it, else before it. */
      stepAside() {
        const at = document.activeElement; const bar = this.back && this.isConnected && this.hasFlag('disabled') ? this.closest('[role="toolbar"], .dm-toolrow') : null;
        if (!bar || (at && at !== document.body && at !== this.btn)) return;
        const all = /** @type {HTMLButtonElement[]} */ (Array.from(bar.querySelectorAll('button'))); const i = all.indexOf(this.btn);
        const next = all.slice(i + 1).concat(all.slice(0, i).reverse()).find((b) => !b.disabled && b.getClientRects().length);
        if (next) { this.back = false; next.focus({ preventScroll: true }); }
      }
      get label() { return this.getAttribute('label') || this.labelEl?.textContent || ''; }
      set label(v) { this.setAttribute('label', v); }
      get disabled() { return this.hasFlag('disabled'); }
      set disabled(v) { this.setFlag('disabled', !!v); }
      get loading() { return this.hasFlag('loading'); }
      set loading(v) { this.setFlag('loading', !!v); }
      /** @param {FocusOptions} [o] */ focus(o) { this.btn?.focus(o); }
    }
    define('dm-button', DmButton);

    /** <dm-badge kind="ok|warn|error|accent">Text</dm-badge> */
    class DmBadge extends DmElement {}
    define('dm-badge', DmBadge);

    /** <dm-progress value="40" label="Importerar"> or <dm-progress indeterminate>; `said` shows the label over the bar too, which else is only heard */
    class DmProgress extends DmElement {
      static get observedAttributes() { return ['value', 'indeterminate', 'label']; }
      connectedCallback() {
        if (!this.bar) { this.bar = h('span'); this.appendChild(this.bar); this.setAttribute('role', 'progressbar'); }
        this.sync();
      }
      attributeChangedCallback() { if (this.bar) this.sync(); }
      sync() {
        const v = Math.max(0, Math.min(100, Number(this.attr('value', '0')) || 0));
        this.bar.style.width = v + '%';
        this.setAttribute('aria-valuemin', '0'); this.setAttribute('aria-valuemax', '100');
        if (this.hasFlag('indeterminate')) this.removeAttribute('aria-valuenow'); else this.setAttribute('aria-valuenow', String(v));
        const label = this.getAttribute('label');
        if (label) this.setAttribute('aria-label', label);
      }
      get value() { return Number(this.attr('value', '0')); }
      set value(v) { this.setAttribute('value', String(v)); }
    }
    define('dm-progress', DmProgress);

    /**
     * Convenience: `button({label, icon, variant, onClick, ...})` returns a configured <dm-button>. It carries the key of its label
     * as data-text-key, so that a test or a tool finds it in any language, also where it has no data attribute of its own.
     * @param {Record<string, any>} options
     */
    function button(options) {
      const { onClick, label, ...rest } = options;
      const el = h('dm-button', Object.assign({ label, 'data-text-key': label ? base.i18n.keyOf(label) : null }, rest));
      if (onClick) el.addEventListener('click', onClick);
      return el;
    }

    /**
     * A labelled dm-select with options, a value and a change handler; null and undefined select nothing. `attrs` are extra
     * attributes (inline, aria-label, data-…).
     * @param {string} label @param {Array<{value: string, label: string}>} opts @param {any} value @param {(value: string) => void} onChange
     * @param {Record<string, any>} [attrs]
     */
    function select(label, opts, value, onChange, attrs = {}) {
      const el = /** @type {any} */ (h('dm-select', Object.assign({ label }, attrs)));
      el.options = opts; el.value = value === undefined || value === null ? '' : value;
      el.addEventListener('change', () => onChange(el.value));
      return el;
    }

    /**
     * Arrow keys in a list of buttons (`.dm-list` with `.dm-list-item`): Up and Down move the focus between the items, Home and End
     * to the first and the last; Enter and Space choose, as on any button. `onTop` is called by Up on the first item (back to a
     * search box above the list).
     * @param {HTMLElement} list @param {() => void} [onTop] @returns {HTMLElement} the list
     */
    function listKeys(list, onTop) {
      list.addEventListener('keydown', (e) => {
        const items = /** @type {HTMLElement[]} */ (Array.from(list.querySelectorAll('.dm-list-item:not([disabled])')));
        const i = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
        if (i < 0) return;
        const k = e.key;
        if (k === 'ArrowUp' && i === 0 && onTop) { e.preventDefault(); onTop(); return; }
        const next = k === 'ArrowDown' ? i + 1 : k === 'ArrowUp' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? items.length - 1 : -1;
        if (next < 0 || next >= items.length) return;
        e.preventDefault();
        items[next].focus();
      });
      return list;
    }

    /**
     * An error told in a panel that scrolls comes into view, or the button seems to do nothing: every new text of a `role="alert"` in it.
     * @param {HTMLElement} panel @returns {HTMLElement} the panel
     */
    function showErrors(panel) {
      let last = '';
      new MutationObserver(() => {
        const at = /** @type {HTMLElement[]} */ (Array.from(panel.querySelectorAll('.dm-error[role="alert"]:not([hidden])'))).find((x) => x.textContent); const text = at ? String(at.textContent) : '';
        if (at && text !== last) at.scrollIntoView({ block: 'nearest' });
        last = text;
      }).observe(panel, { childList: true, subtree: true });
      return panel;
    }

    return { DmButton, DmBadge, DmProgress, button, select, listKeys, showErrors };
  });
})();
