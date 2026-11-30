// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * <dm-view-bar>: the slim bar at the bottom of the work area under a map, a model or a graph (F146, PLAN 19), with the same
 * navigation and choice in every view: pan left, right, up and down, zoom in and out, fit to all, rotate where the view can,
 * choose, choose with a rectangle, and clear the choice. The view gives it callbacks (`actions`); only the buttons it has
 * callbacks for are shown, each with its tip and its key, and the keys work while the focus is in the view (`target`) or in the
 * bar. A view connects it through a small adapter over its own library (viz/ol-plan for the plan map), so the adapter is all
 * that changes when the library does.
 *
 *   const bar = viewBar.create({actions: {panLeft, …, zoomIn, fit, select, selectBox, deselect}, target: mapEl, state: () => ({mode})});
 *   parent.appendChild(bar);   bar.sync();   // after the view's mode or choice changed
 *
 * `state()` gives {mode: 'select'|'box'|'' (the choice tool pressed), chosen: number (the deselect button is off at 0),
 * many: boolean (Markera flera pressed), rotation: radians}. Keys: the arrows pan, + and − zoom, F fits, R rotates (Shift+R the other way), V chooses, B chooses with a
 * rectangle, M turns Markera flera on and off, Escape clears the choice, < and > make the view's text smaller and larger (A− and A+, where the view has text).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/view-bar', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, DmElement, define } = base;
    /**
     * The buttons in their order: action, icon (vendor/lucide), key (as shown and as matched), group.
     * @type {Array<{id: string, icon?: string, text?: string, key: string, match: (e: KeyboardEvent) => boolean, group: string}>}
     */
    const TOOLS = [
      { id: 'panLeft', icon: 'chevron-left', key: '←', match: (e) => e.key === 'ArrowLeft', group: 'pan' },
      { id: 'panRight', icon: 'chevron-right', key: '→', match: (e) => e.key === 'ArrowRight', group: 'pan' },
      { id: 'panUp', icon: 'chevron-up', key: '↑', match: (e) => e.key === 'ArrowUp', group: 'pan' },
      { id: 'panDown', icon: 'chevron-down', key: '↓', match: (e) => e.key === 'ArrowDown', group: 'pan' },
      { id: 'zoomIn', icon: 'plus', key: '+', match: (e) => e.key === '+' || e.key === '=', group: 'zoom' },
      { id: 'zoomOut', icon: 'minus', key: '−', match: (e) => e.key === '-' || e.key === '−', group: 'zoom' },
      { id: 'fit', icon: 'scan-line', key: 'F', match: (e) => !e.shiftKey && (e.key === 'f' || e.key === 'F'), group: 'zoom' },
      { id: 'rotate', icon: 'rotate-cw', key: 'R', match: (e) => !e.shiftKey && (e.key === 'r' || e.key === 'R'), group: 'rotate' },
      { id: 'rotateBack', icon: 'rotate-ccw', key: '⇧R', match: (e) => e.shiftKey && (e.key === 'r' || e.key === 'R'), group: 'rotate' },
      { id: 'select', icon: 'mouse-pointer-2', key: 'V', match: (e) => e.key === 'v' || e.key === 'V', group: 'choose' },
      { id: 'selectBox', icon: 'square-dashed', key: 'B', match: (e) => e.key === 'b' || e.key === 'B', group: 'choose' },
      // Markera flera: a switch under which a click or a tap adds an area or takes it away, for a tablet without Shift.
      { id: 'selectMany', icon: 'list-checks', key: 'M', match: (e) => e.key === 'm' || e.key === 'M', group: 'choose' },
      { id: 'deselect', icon: 'x', key: 'Esc', match: (e) => e.key === 'Escape', group: 'choose' },
      // The size of a view's text (a plan's designations): small buttons with a letter, since the icons have no such sign.
      { id: 'textSmaller', text: 'A−', key: '<', match: (e) => e.key === '<', group: 'text' },
      { id: 'textLarger', text: 'A+', key: '>', match: (e) => e.key === '>', group: 'text' },
    ];
    /** A key typed in a field is the field's. */
    const typing = (el) => !!(el && el.closest && el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], dm-input, dm-select, .CodeMirror'));

    class DmViewBar extends DmElement {
      connectedCallback() {
        if (!this.built) { this.built = true; this.setAttribute('role', 'toolbar'); this.addEventListener('keydown', (e) => this.onKey(e)); }
        if (!this.getAttribute('aria-label')) this.setAttribute('aria-label', t('viewbar.label'));
        this.render();
      }
      disconnectedCallback() { this.listen(null); }
      /** @param {Record<string, Function>} map the callbacks the view has */
      set actions(map) { this._actions = map || {}; if (this.built) this.render(); }
      get actions() { return this._actions || {}; }
      /** The element whose keys the bar answers (the map), besides its own. @param {HTMLElement|null} el */
      set target(el) { this.listen(el); }
      /** @param {() => any} fn */
      set state(fn) { this._state = fn; this.sync(); }
      listen(el) {
        if (this._target && this._onTargetKey) this._target.removeEventListener('keydown', this._onTargetKey);
        this._target = el || null;
        if (el) { this._onTargetKey = (e) => this.onKey(e); el.addEventListener('keydown', this._onTargetKey); }
      }
      render() {
        const acts = this.actions;
        const tools = TOOLS.filter((x) => typeof acts[x.id] === 'function');
        const nodes = []; let group = '';
        this.buttons = new Map();
        for (const x of tools) {
          if (group && x.group !== group) nodes.push(h('span', { class: 'dm-view-bar-sep', 'aria-hidden': 'true' }));
          group = x.group;
          const label = t('viewbar.' + x.id);
          const b = /** @type {any} */ (x.icon
            ? basic.button({ label, icon: x.icon, 'icon-only': true, variant: 'ghost', size: 'sm', title: `${label} (${x.key})`, 'data-view-tool': x.id, onClick: () => this.run(x.id) })
            : basic.button({ label: x.text || '', variant: 'ghost', size: 'sm', 'aria-label': label, title: `${label} (${x.key})`, 'data-view-tool': x.id, onClick: () => this.run(x.id) }));
          this.buttons.set(x.id, b);
          nodes.push(b);
        }
        base.replace(this, nodes);
        this.hidden = !tools.length;
        this.sync();
      }
      /** Run an action and show the state it leaves. @param {string} id */
      run(id) {
        const fn = this.actions[id];
        if (typeof fn !== 'function') return false;
        try {
          const r = fn();
          if (r && typeof r.then === 'function') r.then(() => this.sync(), (err) => D.log('view-bar', err)); else this.sync();
        } catch (err) { D.log('view-bar', err); }
        return true;
      }
      /** The pressed choice tool and the clear button follow the view's state. */
      sync() {
        if (!this.buttons) return;
        const st = this._state ? this._state() || {} : {};
        for (const id of ['select', 'selectBox']) { const b = this.buttons.get(id); if (b) b.setAttribute('pressed', String(st.mode === (id === 'select' ? 'select' : 'box'))); }
        const many = this.buttons.get('selectMany');
        if (many) many.setAttribute('pressed', String(!!st.many));
        const clear = this.buttons.get('deselect');
        if (clear) clear.disabled = st.chosen === 0;
        this.setAttribute('data-mode', st.mode || '');
      }
      /** @param {KeyboardEvent} e */
      onKey(e) {
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(/** @type {any} */ (e.target))) return;
        // The arrows pan in the bar too; Tab moves between its buttons.
        const x = TOOLS.find((tool) => typeof this.actions[tool.id] === 'function' && tool.match(e));
        if (!x) return;
        if (x.id === 'deselect' && this._state && (this._state() || {}).chosen === 0) return;
        e.preventDefault();
        this.run(x.id);
      }
    }
    define('dm-view-bar', DmViewBar);

    /**
     * A view bar for a view: `actions` its callbacks, `target` the element whose keys it answers, `state` its mode and choice.
     * @param {{actions: Record<string, Function>, target?: HTMLElement|null, state?: () => any, label?: string}} o
     * @returns {any} the dm-view-bar element
     */
    function create(o) {
      const el = /** @type {any} */ (h('dm-view-bar', { 'aria-label': o.label || null }));
      el.actions = o.actions;
      if (o.state) el._state = o.state;
      if (o.target) el.target = o.target;
      return el;
    }
    return { create, TOOLS, DmViewBar };
  });
})();
