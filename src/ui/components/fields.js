// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Form fields: dm-input, dm-select, dm-switch. All expose a `value` (or `checked`) property and let
 * the native `input` / `change` events bubble from the inner control.
 *
 * <dm-input label="Namn" placeholder="…" help="…" error="…" type="text|number|search|textarea" rows="4" mono inline>
 * <dm-select label="Format"> with `options` property [{value, label}] or <option> children;
 *   `pictured`: each choice with its `icon`, in the field and in the list (a native list cannot show any)
 * <dm-switch label="Första raden är rubriker" checked>
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/fields', ['ui/base'], (base) => {
    const { h, t, i18n, write, DmElement, define, uid } = base;

    /**
     * A field's label, whose unit never stands alone on a line of its own: the last word and its unit in brackets keep together
     * (P-42, "Bredd (m)" beside its field in the narrow inspector). A longer word may still break from it.
     * @param {HTMLElement} el @param {string|null} label
     */
    function setLabel(el, label) {
      const m = /^(.*?)(\S+ \([^()]{1,8}\))$/.exec(label || '');
      if (!m || m[2].length > 18) { el.textContent = label || ''; return; }
      el.replaceChildren(m[1], h('span', { class: 'dm-label-unit', text: m[2] }));
    }

    // ---- the line that says what is wrong
    /** Fields whose line waits for the press that left them. @type {Set<any>} */ const waiting = new Set(); let pressing = false; let timer = 0;
    /** What a field says is wrong, under it. @param {any} el */
    function errorLine(el) {
      if (pressing && el.errorDrawn) { waiting.add(el); return; }
      const error = el.getAttribute('error') || ''; write(el.errorEl, error); el.errorEl.hidden = !error; el.errorDrawn = true;
    }
    /**
     * A press outside the field that is typed in leaves that, which takes its line away or gives it one: the button under it would move
     * between the press and the release, and the click hit nothing (G539). The line waits until the click has been made.
     */
    const settle = (/** @type {number} */ ms) => { clearTimeout(timer); timer = window.setTimeout(() => { pressing = false; for (const el of waiting) errorLine(el); waiting.clear(); letLines(); }, ms); };
    /**
     * The same for a form's own line of what is wrong (role alert, or the class dm-error), which its form writes itself (P-2102): while the press
     * lasts, one that goes keeps its room unseen, and one that comes or grows waits. Between the change and the release nothing is measured by the
     * browser but at a hit, so the observer, which runs before that, is soon enough.
     */
    const LINES = '[role="alert"], .dm-error, .dm-warn'; const free = (/** @type {Element} */ el) => !el.closest('dm-input, dm-select, .dm-toasts');
    /** The lines held, with their height at the press. @type {Map<HTMLElement, number>} */ const lines = new Map(); /** @type {MutationObserver|null} */ let watch = null;
    function holdLines(/** @type {Element} */ pressed) {
      letLines(); if (typeof MutationObserver !== 'function') return;
      const root = pressed.closest('dialog') || document.body;
      for (const el of root.querySelectorAll(LINES)) if (free(el)) lines.set(/** @type {HTMLElement} */ (el), /** @type {HTMLElement} */ (el).offsetHeight);
      watch = new MutationObserver(() => {
        for (const el of root.querySelectorAll(LINES)) if (free(el) && !lines.has(/** @type {HTMLElement} */ (el))) lines.set(/** @type {HTMLElement} */ (el), 0);
        for (const [el, high] of lines) {
          if (!el.isConnected || el.hasAttribute('data-held')) continue;
          if (el.offsetHeight === high) continue;
          if (!high) { el.setAttribute('data-held', 'out'); continue; }
          el.style.setProperty('--dm-held', high + 'px'); el.setAttribute('data-held', el.hidden || !el.textContent ? 'gone' : 'in');
        }
      });
      watch.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    }
    function letLines() {
      if (watch) { watch.disconnect(); watch = null; }
      for (const el of lines.keys()) if (el.hasAttribute('data-held')) { el.removeAttribute('data-held'); el.style.removeProperty('--dm-held'); }
      lines.clear();
    }
    for (const ev of ['pointerdown', 'mousedown']) document.addEventListener(ev, (e) => {
      const at = document.activeElement; const own = at && at.closest('dm-input, dm-select');
      if (own && !own.contains(/** @type {Node} */ (e.target))) { if (!pressing) holdLines(/** @type {Element} */ (e.target)); pressing = true; settle(2000); }
    }, true);
    for (const ev of ['pointerup', 'pointercancel', 'mouseup', 'dragend']) document.addEventListener(ev, () => { if (pressing) settle(0); }, true);

    class DmInput extends DmElement {
      static get observedAttributes() { return ['label', 'placeholder', 'help', 'error', 'disabled', 'required', 'min', 'max', 'step', 'maxlength']; }
      connectedCallback() {
        if (!this.control) {
          const id = uid('inp');
          const type = this.attr('type', 'text');
          const isTextarea = type === 'textarea' || this.hasAttribute('rows');
          this.labelEl = h('label', { class: 'dm-label', for: id });
          this.control = isTextarea
            ? h('textarea', { class: 'dm-field', id, rows: this.attr('rows', '4') })
            : h('input', { class: 'dm-field', id, type });
          // A slider holds its value to its ends, which are 0 and 100 until they are set.
          for (const a of ['min', 'max', 'step']) if (this.hasAttribute(a)) this.control.setAttribute(a, this.attr(a));
          if (this.hasAttribute('value')) this.control.value = this.attr('value');
          if (this.hasAttribute('name')) this.control.name = this.attr('name');
          if (this.hasAttribute('inputmode')) this.control.setAttribute('inputmode', this.attr('inputmode'));
          // Without a last day the year takes six figures in Chromium, and what is typed of the month goes into it.
          if ((type === 'date' || type === 'datetime-local') && !this.hasAttribute('max')) this.control.setAttribute('max', type === 'date' ? '9999-12-31' : '9999-12-31T23:59');
          // A day half typed is no value to the browser: said, since it would count as none.
          if (type === 'date' || type === 'datetime-local') {
            this.control.addEventListener('blur', () => { if (this.half) this.error = t('field.date.half'); });
            this.control.addEventListener('input', () => { if (this.error === t('field.date.half') && !this.half) this.error = ''; });
          }
          if (this.hasFlag('mono')) { this.control.style.fontFamily = 'var(--dm-font-mono)'; this.control.spellcheck = false; }
          this.helpEl = h('div', { class: 'dm-help' });
          this.errorEl = h('div', { class: 'dm-field-error', role: 'alert' });
          this.append(this.labelEl, this.control, this.helpEl, this.errorEl);
          if (this._suggestions) this.suggestions = this._suggestions;
        }
        this.sync();
      }
      /** Words to choose from while writing; anything else can still be written. @param {string[]} list */
      set suggestions(list) {
        this._suggestions = list;
        if (!this.control) return;
        const old = this.querySelector('datalist'); if (old) old.remove();
        if (!list || !list.length) { this.control.removeAttribute('list'); return; }
        const id = uid('list'); this.append(h('datalist', { id }, list.map((value) => h('option', { value })))); this.control.setAttribute('list', id);
      }
      get suggestions() { return this._suggestions || []; }
      attributeChangedCallback() { if (this.control) this.sync(); }
      sync() {
        const label = this.getAttribute('label');
        setLabel(this.labelEl, label);
        this.labelEl.hidden = !label;
        if (!label && this.hasAttribute('aria-label')) this.control.setAttribute('aria-label', this.attr('aria-label'));
        this.control.placeholder = this.attr('placeholder');
        this.control.disabled = this.hasFlag('disabled');
        this.control.required = this.hasFlag('required');
        for (const a of ['min', 'max', 'step', 'maxlength']) { if (this.hasAttribute(a)) this.control.setAttribute(a, this.attr(a)); }
        const help = this.getAttribute('help'); write(this.helpEl, help); this.helpEl.hidden = !help;
        errorLine(this); this.control.setAttribute('aria-invalid', this.error ? 'true' : 'false');
      }
      get value() { return this.control ? this.control.value : this.attr('value'); }
      set value(v) { if (this.control) this.control.value = v === null || v === undefined ? '' : String(v); else this.setAttribute('value', String(v)); }
      /** Whether a day or a time stands half typed, which `value` gives as empty. */
      get half() { return !!(this.control && this.control.validity && this.control.validity.badInput); }
      get valueAsNumber() { const n = Number(this.value); return Number.isFinite(n) ? n : NaN; }
      get error() { return this.getAttribute('error') || ''; }
      set error(msg) { if (msg) this.setAttribute('error', msg); else this.removeAttribute('error'); }
      /** @param {FocusOptions} [o] */ focus(o) { this.control?.focus(o); }
      select() { this.control?.select?.(); }
    }
    define('dm-input', DmInput);

    class DmSelect extends DmElement {
      static get observedAttributes() { return ['label', 'help', 'error', 'disabled']; }
      connectedCallback() {
        if (!this.control) {
          const id = uid('sel');
          this.labelEl = h('label', { class: 'dm-label', for: id });
          this.control = h('select', { class: 'dm-field', id });
          const existing = Array.from(this.querySelectorAll('option'));
          for (const o of existing) this.control.appendChild(o);
          this.helpEl = h('div', { class: 'dm-help' });
          this.errorEl = h('div', { class: 'dm-field-error', role: 'alert' });
          this.replaceChildren(this.labelEl, this.control, this.helpEl, this.errorEl);
          if (this.hasFlag('pictured')) this.picture();
          if (this.pendingOptions) { this.options = this.pendingOptions; this.pendingOptions = null; }
          if (this.pendingValue !== undefined) { this.value = this.pendingValue; this.pendingValue = undefined; }
        }
        this.sync();
      }
      attributeChangedCallback() { if (this.control) this.sync(); }
      /** The choices with their symbols: the native list keeps the value, and a button that opens a menu stands in its place. */
      picture() {
        const id = this.control.id; this.control.removeAttribute('id'); this.control.hidden = true; this.labelEl.id = id + '-label';
        const face = this.face = h('button', { type: 'button', class: 'dm-field dm-select-face', id, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-labelledby': `${id}-label ${id}` });
        let closedAt = 0;
        const show = () => {
          const pick = (/** @type {string} */ value) => { if (value === this.control.value) return; this.value = value; this.control.dispatchEvent(new Event('change', { bubbles: true })); };
          const menu = D.require('ui/menu').open({ anchor: face, label: this.attr('label'), items: this.list.map((/** @type {any} */ o) => ({ id: o.value, label: o.label, icon: o.icon, disabled: o.disabled, checked: o.value === this.control.value, onSelect: () => pick(o.value) })), onClose: (/** @type {boolean} */ pressed) => { if (pressed) closedAt = performance.now(); face.setAttribute('aria-expanded', 'false'); } });
          face.setAttribute('aria-expanded', 'true'); const now = menu.el.querySelector('[aria-checked="true"]'); if (now) now.focus();
        };
        // The press that closed the menu by falling outside it does not open it again (as dm-menu-button).
        face.addEventListener('click', () => { if (performance.now() - closedAt > 250) show(); });
        face.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(); } });
        this.control.after(face);
      }
      /** The button says what is chosen. */
      paint() {
        if (!this.face) return;
        const icons = D.require('ui/icons'); const o = (this.list || []).find((/** @type {any} */ x) => x.value === this.control.value) || {};
        this.face.replaceChildren(...[o.icon ? icons.icon(o.icon, 16) : null, h('span', { class: 'dm-truncate', text: o.label || '' }), icons.icon('chevron-down', 16)].filter(Boolean));
      }
      sync() {
        const label = this.getAttribute('label');
        setLabel(this.labelEl, label); this.labelEl.hidden = !label;
        if (!label && this.hasAttribute('aria-label')) this.control.setAttribute('aria-label', this.attr('aria-label'));
        this.control.disabled = this.hasFlag('disabled'); if (this.face) this.face.disabled = this.control.disabled;
        const help = this.getAttribute('help'); write(this.helpEl, help); this.helpEl.hidden = !help;
        errorLine(this); this.control.setAttribute('aria-invalid', this.error ? 'true' : 'false');
      }
      get error() { return this.getAttribute('error') || ''; }
      set error(msg) { if (msg) this.setAttribute('error', msg); else this.removeAttribute('error'); }
      /** @param {Array<{value: string, label: string, icon?: string, group?: string, disabled?: boolean}>} list */
      set options(list) {
        if (!this.control) { this.pendingOptions = list; return; }
        this.list = list;
        const current = this.control.value;
        const option = (o) => h('option', { value: o.value, text: o.label, disabled: o.disabled ? '' : null });
        const groups = Array.from(new Set(list.map((o) => o.group).filter(Boolean)));
        this.control.replaceChildren(...list.filter((o) => !o.group).map(option), ...groups.map((g) => h('optgroup', { label: g }, list.filter((o) => o.group === g).map(option))));
        if (list.some((o) => o.value === current)) this.control.value = current;
        this.paint();
      }
      get options() { return this.control ? Array.from(this.control.options).map((o) => ({ value: o.value, label: o.textContent || '' })) : (this.pendingOptions || []); }
      /** Before it is on the page it says what it will show: the value set, else the first choice (the ones without a group come first). */
      get value() {
        if (this.control) return this.control.value;
        const list = /** @type {any[]} */ (this.pendingOptions || []).filter((o) => !o.disabled);
        return this.pendingValue ?? String((list.find((o) => !o.group) || list[0] || { value: '' }).value);
      }
      set value(v) { if (this.control) { this.control.value = String(v); this.paint(); } else this.pendingValue = String(v); }
      /** @param {FocusOptions} [o] */ focus(o) { (this.face || this.control)?.focus(o); }
    }
    define('dm-select', DmSelect);

    class DmSwitch extends DmElement {
      static get observedAttributes() { return ['label', 'checked', 'disabled']; }
      connectedCallback() {
        if (!this.control) {
          this.control = h('input', { type: 'checkbox', role: 'switch' });
          this.control.checked = this.hasAttribute('checked');
          this.textEl = h('span');
          this.appendChild(h('label', null, this.control, h('span', { class: 'dm-switch-track', 'aria-hidden': 'true' }), this.textEl));
        }
        this.sync();
      }
      attributeChangedCallback(name) {
        if (!this.control) return;
        if (name === 'checked') this.control.checked = this.hasAttribute('checked');
        this.sync();
      }
      sync() { this.textEl.textContent = this.attr('label'); this.control.disabled = this.hasFlag('disabled'); }
      get checked() { return this.control ? this.control.checked : this.hasAttribute('checked'); }
      set checked(v) { if (this.control) this.control.checked = !!v; this.setFlag('checked', !!v); }
    }
    define('dm-switch', DmSwitch);

    /**
     * A number field that says what may stand in it instead of changing what was typed: a number outside the limits stays there with the
     * limits under it, and the one before goes on being used (G759, G762).
     * @param {any} el a dm-input @param {{least: number, most: () => number, get: () => number, set: (v: number) => void, then?: () => void}} o @returns {any} the field
     */
    function ranged(el, o) {
      const fmt = (/** @type {number} */ n) => i18n.formatNumber(n, { maximumFractionDigits: 3 }); el.value = String(o.get());
      el.addEventListener('change', () => {
        const text = String(el.value).trim(); const v = Number(text.replace(',', '.')); const ok = text !== '' && Number.isFinite(v) && v >= o.least && v <= o.most();
        el.error = ok ? '' : t('field.range', { from: fmt(o.least), to: fmt(o.most()), was: fmt(o.get()) }); if (ok) o.set(v); if (o.then) o.then();
      });
      return el;
    }

    return { DmInput, DmSelect, DmSwitch, ranged };
  });
})();
