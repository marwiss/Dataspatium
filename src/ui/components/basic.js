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
      static get observedAttributes() { return ['disabled', 'loading', 'icon', 'label', 'icon-only', 'type', 'title', 'pressed']; }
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
        this.btn.disabled = this.hasFlag('disabled') || loading;
        this.btn.type = this.attr('type', 'button');
        if (this.hasAttribute('pressed')) this.btn.setAttribute('aria-pressed', this.getAttribute('pressed') === 'true' ? 'true' : 'false'); else this.btn.removeAttribute('aria-pressed');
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
          else { this.labelEl.textContent = label; this.btn.removeAttribute('aria-label'); if (tip) this.btn.setAttribute('data-tip', tip); else this.btn.removeAttribute('data-tip'); }
        } else if (tip) this.btn.setAttribute('data-tip', tip);
        this.btn.removeAttribute('title');
        // A button that shows only its icon for a while (a group in a narrow head, ui/menu overflow) shows its label again after.
        this.labelEl.hidden = this.hasFlag('icon-only');
      }
      get label() { return this.getAttribute('label') || this.labelEl?.textContent || ''; }
      set label(v) { this.setAttribute('label', v); }
      get disabled() { return this.hasFlag('disabled'); }
      set disabled(v) { this.setFlag('disabled', !!v); }
      get loading() { return this.hasFlag('loading'); }
      set loading(v) { this.setFlag('loading', !!v); }
      focus() { this.btn?.focus(); }
    }
    define('dm-button', DmButton);

    /** <dm-badge kind="ok|warn|error|accent">Text</dm-badge> */
    class DmBadge extends DmElement {}
    define('dm-badge', DmBadge);

    /** <dm-progress value="40" label="Importerar"> or <dm-progress indeterminate> */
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
     * Convenience: `button({label, icon, variant, onClick, ...})` returns a configured <dm-button>.
     * @param {Record<string, any>} options
     */
    function button(options) {
      const { onClick, label, ...rest } = options;
      const el = h('dm-button', Object.assign({ label }, rest));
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

    return { DmButton, DmBadge, DmProgress, button, select, listKeys };
  });
})();
