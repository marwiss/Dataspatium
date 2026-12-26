// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Layout components: dm-tabs, dm-panel, dm-empty-state, dm-stepper, dm-kv.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/layout', ['ui/base', 'ui/icons'], (base, icons) => {
    const { h, DmElement, define, replace, t } = base;

    /**
     * Keyboard focus for the active tab when the tabs are drawn anew right after a key press (modes often
     * rebuild their tabs on dm-change): {key: the tab ids, id, source: the element that had focus, at}.
     */
    let refocus = null;

    /**
     * <dm-tabs> with `tabs = [{id, label, icon?, hint?}]` and `active`; emits `dm-change` {id}. Arrow keys, Home and
     * End move between the tabs and keep the keyboard focus on the active one. `hint` is the tab's tip. In a narrow window the
     * tabs that do not fit on one row are in a list beside them (Fler flikar); the active one always stands in the row.
     */
    class DmTabs extends DmElement {
      connectedCallback() {
        if (!this.list) { this.list = h('div', { role: 'tablist' }); this.appendChild(this.list); this.list.addEventListener('keydown', (e) => this.onKey(e)); }
        this.render();
        if (!this.sized && typeof ResizeObserver === 'function') { let was = 0; this.sized = new ResizeObserver(() => { if (this.clientWidth !== was) { was = this.clientWidth; requestAnimationFrame(() => this.fit()); } }); this.sized.observe(this); } // in the next frame: a row more or less is a new size of its own
      }
      /** Whether the window has the narrow layout (the same breakpoint as the stylesheets). */
      narrow() { return matchMedia('(max-width: 1099px)').matches; }
      /** Tabs that would take a second row give up their icons first, when that is enough for one row; in a narrow window the last ones then go into a list. The heads of the views have their own rules; a model's and a plan's stay on one row and give up the icons there. */
      fit() {
        if (!this.list || !this.clientWidth) return;
        if (this.classList.contains('dm-view-tabs')) {
          this.classList.remove('dm-tabs-tight');
          if (this.list.scrollWidth > this.list.clientWidth + 1) this.classList.add('dm-tabs-tight');
          return;
        }
        const all = /** @type {HTMLElement[]} */ (Array.from(this.list.children));
        const rows = () => all.length > 1 && all[all.length - 1].offsetTop > all[0].offsetTop;
        const held = all.includes(/** @type {HTMLElement} */ (document.activeElement));
        for (const b of all) b.hidden = false;
        this.classList.remove('dm-tabs-tight', 'dm-tabs-listed');
        if (this.more) this.more.hidden = true;
        if (!rows()) return;
        this.classList.add('dm-tabs-tight');
        if (!rows()) return;
        if (!this.narrow()) { this.classList.remove('dm-tabs-tight'); return; }
        if (!this.more) {
          this.more = /** @type {any} */ (h('dm-menu-button', { icon: 'more-horizontal', 'icon-only': true, variant: 'ghost', label: t('common.tabs.more'), title: t('tip.tabs.more'), 'data-tabs-more': '' }));
          this.more.items = () => this.tabs.filter((x, i) => { const b = /** @type {HTMLElement} */ (this.list.children[i]); return b && b.hidden; })
            .map((x) => ({ id: x.id, label: x.label, icon: x.icon, onSelect: () => this.go(x.id) }));
          this.appendChild(this.more);
        }
        this.more.hidden = false;
        this.classList.add('dm-tabs-listed');
        const gap = parseFloat(getComputedStyle(this.list).columnGap) || 0;
        const wide = all.map((b) => b.getBoundingClientRect().width + gap);
        const on = all.findIndex((b) => b.getAttribute('aria-selected') === 'true');
        let room = this.list.clientWidth + gap - (on < 0 ? 0 : wide[on]);
        let full = false;
        all.forEach((b, i) => {
          if (i === on) return;
          full = full || wide[i] > room + 0.5;
          if (full) b.hidden = true; else room -= wide[i];
        });
        if (held) this.focusActive();
      }
      /** The same tabs again are not drawn again: a press would lose its button between down and up. */
      set tabs(list) {
        const same = this._tabs && this.list && this.list.childElementCount && JSON.stringify(this._tabs) === JSON.stringify(list);
        this._tabs = list;
        if (this.list && !same) this.render();
      }
      get tabs() { return this._tabs || []; }
      get active() { return this._active || (this.tabs[0] && this.tabs[0].id) || null; }
      set active(id) { const same = id === this.active && this.list && this.list.childElementCount; this._active = id; if (this.list && !same) this.render(); }
      select(id, emit = true) { this._active = id; this.render(); if (emit) this.emit('dm-change', { id }); }
      focusActive() { const b = this.list && this.list.querySelector('[aria-selected="true"]'); if (b) /** @type {HTMLElement} */ (b).focus(); }
      onKey(e) {
        const ids = this.tabs.map((t) => t.id); const i = ids.indexOf(this.active);
        const next = e.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : e.key === 'ArrowLeft' ? ids[(i - 1 + ids.length) % ids.length]
          : e.key === 'Home' ? ids[0] : e.key === 'End' ? ids[ids.length - 1] : null;
        if (next === null || next === undefined) return;
        e.preventDefault();
        this.go(next);
      }
      /** Choose a tab from the keyboard or the list, and keep the focus on it. */
      go(id) {
        refocus = { key: this.tabs.map((x) => x.id).join('\u0000'), id, source: this, at: Date.now() };
        this.select(id);
        // Still in the page: nobody rebuilt the tabs, so the focus stays here.
        if (this.isConnected) { refocus = null; this.focusActive(); }
      }
      render() {
        const active = this.active;
        replace(this.list, this.tabs.map((t) => h('button', {
          role: 'tab', type: 'button', 'aria-selected': t.id === active ? 'true' : 'false', tabindex: t.id === active ? '0' : '-1', 'data-tip': t.hint || null,
          onclick: () => this.select(t.id),
        }, t.icon ? icons.icon(t.icon, 14) : null, t.label)));
        this.fit();
        const r = refocus;
        if (r && r.source !== this && r.id === active && Date.now() - r.at < 2000 && r.key === this.tabs.map((t) => t.id).join('\u0000')) {
          // A mode that waits for something may draw its tabs several times, before the turn comes or after: the last ones take the
          // focus, unless it has gone on to something else. The work area only holds it for what the redrawing took away.
          setTimeout(() => {
            const at = document.activeElement;
            if (this.isConnected && refocus === r && (!at || at === document.body || at.id === 'dm-center' || this.contains(at))) this.focusActive();
          }, 0);
        }
      }
    }
    define('dm-tabs', DmTabs);

    /**
     * <dm-panel heading="Rubrik" card>…children…<x slot="actions"/></dm-panel>
     */
    class DmPanel extends DmElement {
      static get observedAttributes() { return ['heading']; }
      connectedCallback() {
        if (!this.body) {
          const actions = Array.from(this.children).filter((c) => c.getAttribute('slot') === 'actions');
          this.titleEl = h('h3', { text: this.attr('heading') });
          this.actionsEl = h('div', { class: 'dm-row' }, actions);
          this.head = h('div', { class: 'dm-panel-head' }, this.titleEl, this.actionsEl);
          this.body = h('div', { class: 'dm-panel-body' });
          while (this.firstChild) this.body.appendChild(this.firstChild);
          this.append(this.head, this.body);
          this.head.hidden = !this.getAttribute('heading') && actions.length === 0;
        }
      }
      attributeChangedCallback() { if (this.titleEl) { this.titleEl.textContent = this.attr('heading'); this.head.hidden = false; } }
      /** Replace body content. */
      set content(nodes) { replace(this.body, nodes); }
      get bodyEl() { return this.body; }
    }
    define('dm-panel', DmPanel);

    /**
     * <dm-empty-state icon="database" heading="…" text="…">actions…</dm-empty-state>
     */
    class DmEmptyState extends DmElement {
      connectedCallback() {
        if (this.built) return;
        this.built = true;
        // `h` puts `text` in the element as its text: a paragraph under the heading, never on the row of the buttons.
        const [texts, actions] = [3, 1].map((type) => Array.from(this.childNodes).filter((n) => n.nodeType === type));
        const text = this.getAttribute('text') ? this.attr('text') : texts.map((n) => n.textContent).join('').trim();
        const icon = this.getAttribute('icon');
        replace(this,
          icon ? icons.icon(icon, 40) : null,
          h('h2', { text: this.attr('heading') }),
          text ? h('p', { text }) : null,
          actions.length ? h('div', { class: 'dm-empty-actions' }, actions) : null,
        );
      }
    }
    define('dm-empty-state', DmEmptyState);

    /**
     * <dm-stepper> with `steps = [{id, label}]` and `active` id.
     */
    class DmStepper extends DmElement {
      connectedCallback() { this.render(); }
      set steps(list) { this._steps = list; this.render(); }
      get steps() { return this._steps || []; }
      set active(id) { this._active = id; this.render(); }
      get active() { return this._active; }
      render() {
        if (!this.isConnected) return;
        const ids = this.steps.map((s) => s.id); const current = ids.indexOf(this._active);
        const nodes = [];
        this.steps.forEach((s, i) => {
          if (i > 0) nodes.push(h('span', { class: 'dm-step-sep', 'aria-hidden': 'true' }));
          const done = current > i;
          nodes.push(h('span', { class: 'dm-step', 'aria-current': i === current ? 'step' : null, 'data-done': done ? '' : null },
            h('span', { class: 'dm-step-index' }, done ? icons.icon('check', 12) : String(i + 1)), h('span', { text: s.label })));
        });
        replace(this, nodes);
      }
    }
    define('dm-stepper', DmStepper);

    /**
     * <dm-kv> definition list with `items = [{label, value}]` (value may be a Node).
     */
    class DmKv extends DmElement {
      connectedCallback() { this.render(); }
      set items(list) { this._items = list; this.render(); }
      get items() { return this._items || []; }
      render() {
        if (!this.isConnected) return;
        replace(this, this.items.flatMap((it) => [h('dt', it.tip ? { title: it.tip } : null, ...base.breakable(it.label)), h('dd', null, it.value instanceof Node ? it.value : (it.value === null || it.value === undefined || it.value === '' ? h('span', { class: 'dm-faint', text: '–' }) : String(it.value)))]));
      }
    }
    define('dm-kv', DmKv);

    /**
     * <dm-splitter for="left|right"> on a side panel's inner edge. Dragging, the arrow keys (Shift for larger
     * steps), Home and End change the panel's width through the shell's CSS variable (`--dm-panel-w` or
     * `--dm-inspector-w`) within --dm-panel-min-w and --dm-panel-max-w; a double click resets it. Emits
     * `dm-resize` {side, width} when a change is done (width null after a reset), so the shell can persist it.
     * `for="pane"` sits between two panes of a work area instead (the plan's map and text): it sets `--dm-split-w`, the second
     * pane's width, on its parent, keeping at least --dm-split-min-w for either pane, and the view persists it.
     * `for="strip"` is the top edge of a strip under a view (Tidplan, Kostnader), its first child: it sets `--dm-strip-own-h`, the
     * height given by hand, on the strip, keeping at least --dm-strip-min-h for the strip and for what is above it.
     */
    class DmSplitter extends DmElement {
      connectedCallback() {
        if (this.built) return;
        this.built = true;
        this.setAttribute('role', 'separator');
        this.setAttribute('aria-orientation', this.isLevel ? 'horizontal' : 'vertical');
        this.setAttribute('tabindex', '0');
        if (!this.getAttribute('aria-label')) this.setAttribute('aria-label', t(this.isDrawer ? 'shell.splitter.drawer' : 'shell.splitter'));
        this.addEventListener('pointerdown', (e) => this.onDown(e));
        this.addEventListener('keydown', (e) => this.onKey(e));
        this.addEventListener('dblclick', () => this.apply(null));
      }
      get side() { const f = this.getAttribute('for'); return f === 'right' || f === 'drawer' || f === 'pane' || f === 'strip' ? f : 'left'; }
      get isDrawer() { return this.side === 'drawer'; }
      get isStrip() { return this.side === 'strip'; }
      /** Whether it lies down and changes a height. */
      get isLevel() { return this.isDrawer || this.isStrip; }
      get isPane() { return this.side === 'pane'; }
      get varName() { return this.isStrip ? '--dm-strip-own-h' : this.isPane ? '--dm-split-w' : this.isDrawer ? '--dm-drawer-h' : this.side === 'right' ? '--dm-inspector-w' : '--dm-panel-w'; }
      /** Where the size lives: the work area for a pane, the strip for its own, else the shell. */
      shell() { return /** @type {HTMLElement|null} */ (this.isPane || this.isStrip ? this.parentElement : this.closest('.dm-shell')); }
      limits() {
        if (this.isStrip) {
          const strip = this.shell(); const over = strip && strip.parentElement;
          const min = parseFloat(getComputedStyle(strip || document.documentElement).getPropertyValue('--dm-strip-min-h')) || 120;
          return { min, max: Math.max(min, Math.floor(over ? over.getBoundingClientRect().height : 0) - min) };
        }
        if (this.isPane) {
          const host = this.shell();
          const min = parseFloat(getComputedStyle(host || document.documentElement).getPropertyValue('--dm-split-min-w')) || 260;
          const width = host ? host.getBoundingClientRect().width : 0;
          return { min, max: Math.max(min, width - min) };
        }
        const cs = getComputedStyle(this.shell() || document.documentElement);
        if (this.isDrawer) {
          // The drawer never takes more than part of the window, whatever the token says.
          const max = parseFloat(cs.getPropertyValue('--dm-drawer-max-h')) || 480;
          return { min: parseFloat(cs.getPropertyValue('--dm-drawer-min-h')) || 96, max: Math.min(max, Math.round(window.innerHeight * 0.6)) };
        }
        return { min: parseFloat(cs.getPropertyValue('--dm-panel-min-w')) || 200, max: parseFloat(cs.getPropertyValue('--dm-panel-max-w')) || 560 };
      }
      current() {
        // A strip without a height given by hand has the one its content and the view give it.
        if (this.isStrip) { const strip = this.shell(); return strip ? Math.round(strip.getBoundingClientRect().height) : 0; }
        // A pane's width given as a share of the work area is measured on the pane itself.
        if (this.isPane && this.nextElementSibling && /%\s*$/.test(getComputedStyle(this.parentElement || this).getPropertyValue(this.varName))) return Math.round(this.nextElementSibling.getBoundingClientRect().width);
        const shell = this.shell(); return shell ? parseFloat(getComputedStyle(shell).getPropertyValue(this.varName)) || (this.isDrawer ? 220 : 280) : (this.isDrawer ? 220 : 280);
      }
      clamp(size) { const { min, max } = this.limits(); return Math.round(Math.max(min, Math.min(max, size))); }
      /** @param {number|null} size null resets to the default */
      apply(size) {
        const shell = this.shell(); if (!shell) return;
        if (size === null) shell.style.removeProperty(this.varName); else shell.style.setProperty(this.varName, this.clamp(size) + 'px');
        this.setAttribute('aria-valuenow', String(this.current()));
        this.emit('dm-resize', { side: this.side, width: size === null ? null : this.current() });
      }
      /** The size a pointer position asks for: from the far edge of a column, or from the bottom of the log upwards. */
      sizeAt(ev) {
        const shell = this.shell();
        if (this.isStrip) return shell.getBoundingClientRect().bottom - ev.clientY;
        if (!this.isDrawer) { const rect = shell.getBoundingClientRect(); return this.side === 'left' ? ev.clientX - rect.left : rect.right - ev.clientX - (this.isPane ? this.getBoundingClientRect().width / 2 : 0); }
        const drawer = this.parentElement.getBoundingClientRect();
        const log = shell.querySelector('.dm-drawer .dm-log').getBoundingClientRect();
        return log.bottom - ev.clientY - (log.top - drawer.top);
      }
      onDown(e) {
        if (e.button !== 0) return;
        if (!this.shell()) return;
        e.preventDefault();
        // Capture keeps the drag alive outside the handle; Firefox throws for a pointer it does not know (synthetic events).
        try { this.setPointerCapture(e.pointerId); } catch (_err) { /* drag still works while the pointer stays on the handle */ }
        this.setAttribute('data-active', '');
        let pending = null;
        const move = (ev) => { pending = this.clamp(this.sizeAt(ev)); this.shell().style.setProperty(this.varName, pending + 'px'); };
        const up = () => {
          this.removeEventListener('pointermove', move); this.removeEventListener('pointerup', up); this.removeEventListener('pointercancel', up);
          this.removeAttribute('data-active');
          if (pending !== null) this.apply(pending);
        };
        this.addEventListener('pointermove', move); this.addEventListener('pointerup', up); this.addEventListener('pointercancel', up);
      }
      onKey(e) {
        const step = e.shiftKey ? 64 : 16;
        const dir = this.side === 'right' || this.isPane ? -1 : 1;
        let next;
        if (this.isLevel && e.key === 'ArrowUp') next = this.current() + step;
        else if (this.isLevel && e.key === 'ArrowDown') next = this.current() - step;
        else if (!this.isLevel && e.key === 'ArrowRight') next = this.current() + step * dir;
        else if (!this.isLevel && e.key === 'ArrowLeft') next = this.current() - step * dir;
        else if (e.key === 'Home') next = this.limits().min;
        else if (e.key === 'End') next = this.limits().max;
        else return;
        e.preventDefault();
        this.apply(next);
      }
    }
    define('dm-splitter', DmSplitter);

    return { DmTabs, DmPanel, DmEmptyState, DmStepper, DmKv, DmSplitter };
  });
})();
