// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * <dm-view-bar>: the slim bar under a map, a model or a graph (F146, PLAN 19); in a view's frame in the app it lies in the shell's
 * tool row at the bottom of the window, in its full width (F588 a, ui/tool-row), and under the view elsewhere. It has the same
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
 * many: boolean (Markera flera pressed), rotation: radians, pressed: string[] and off: string[] (the edit tools pressed and
 * turned off)}. Keys: the arrows pan, + and − zoom, F fits, R rotates (Shift+R the other way), V chooses, B chooses with a
 * rectangle, M turns Markera flera on and off, Escape clears the choice, < and > make the view's text smaller and larger (A− and A+, where the view has text).
 *
 * A view that edits gives the edit tools too (B-129): draw an area, a line or a point (O, L, P), edit the vertices (N), move,
 * reshape a boundary, move a boundary line, a strip along an edge, the designation's place, split, a hole, remove the holes, join,
 * fill the gap, remove (Delete), the view's menu *Fler verktyg*, a shape from a layer, the snapping (S), tracing (T),
 * undo and redo (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z). They
 * follow the choice tools, in groups of their own; where the window is narrow (under 1100 px) they gather in the menu
 * *Redigera*, so that the navigation stays in view. `toolAttrs` gives a tool's button attributes of the view's own.
 *
 * A view with tools and menus of its own (F585 d, the model view) gives them as `lead` and `trail`: its tools at the start, the
 * navigation in the middle, its menus at the end, on one line, with what does not fit in Fler alternativ.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/view-bar', ['ui/base', 'ui/basic', 'ui/icons', 'ui/menu'], (base, basic, icons, menu) => {
    const { h, t, DmElement, define } = base;
    /**
     * The buttons in their order: action, icon (vendor/lucide), key (as shown and as matched), group.
     * `ctrl` tools answer Ctrl (or Cmd) and their key, the others only the key alone; a tool without a key has none.
     * @type {Array<{id: string, icon?: string, text?: string, key: string, match: (e: KeyboardEvent) => boolean, group: string, ctrl?: boolean}>}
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
      // The edit tools (B-129), shown only while the view edits.
      { id: 'drawArea', icon: 'square', key: 'O', match: (e) => e.key === 'o' || e.key === 'O', group: 'draw' },
      { id: 'drawLine', icon: 'trending-up', key: 'L', match: (e) => e.key === 'l' || e.key === 'L', group: 'draw' },
      { id: 'drawPoint', icon: 'map-pin', key: 'P', match: (e) => e.key === 'p' || e.key === 'P', group: 'draw' },
      { id: 'fromLayer', icon: 'layers', key: '', match: () => false, group: 'draw' },
      { id: 'editVertices', icon: 'pen-tool', key: 'N', match: (e) => e.key === 'n' || e.key === 'N', group: 'shape' },
      { id: 'moveShape', icon: 'move', key: '', match: () => false, group: 'shape' },
      { id: 'reshape', icon: 'spline', key: '', match: () => false, group: 'shape' },
      { id: 'moveEdge', icon: 'move-horizontal', key: '', match: () => false, group: 'shape' },
      { id: 'strip', icon: 'rows-3', key: '', match: () => false, group: 'shape' },
      { id: 'placeLabel', icon: 'tag', key: '', match: () => false, group: 'shape' },
      { id: 'split', icon: 'scissors', key: '', match: () => false, group: 'shape' },
      { id: 'hole', icon: 'circle-dot', key: '', match: () => false, group: 'shape' },
      { id: 'removeHoles', icon: 'square-check', key: '', match: () => false, group: 'shape' },
      { id: 'join', icon: 'combine', key: '', match: () => false, group: 'shape' },
      { id: 'fill', icon: 'paint-bucket', key: '', match: () => false, group: 'shape' },
      { id: 'remove', icon: 'trash-2', key: 'Delete', match: (e) => e.key === 'Delete', group: 'shape' },
      // Fler verktyg (PLAN 30 b): the view's menu of the tools used less often.
      { id: 'more', icon: 'more-horizontal', key: '', match: () => false, group: 'shape' },
      { id: 'snap', icon: 'magnet', key: 'S', match: (e) => e.key === 's' || e.key === 'S', group: 'snap' },
      { id: 'trace', icon: 'route', key: 'T', match: (e) => e.key === 't' || e.key === 'T', group: 'snap' },
      { id: 'undo', icon: 'undo-2', key: 'Ctrl+Z', match: (e) => !e.shiftKey && (e.key === 'z' || e.key === 'Z'), group: 'history', ctrl: true },
      { id: 'redo', icon: 'redo-2', key: 'Ctrl+Y', match: (e) => e.key === 'y' || e.key === 'Y' || (e.shiftKey && (e.key === 'z' || e.key === 'Z')), group: 'history', ctrl: true },
    ];
    /** The navigation's buttons in the order they go into Fler alternativ when a view's own tools and menus leave too little room. */
    const FOLD_ORDER = ['panUp', 'panDown', 'panLeft', 'panRight', 'rotateBack', 'rotate', 'zoomOut', 'zoomIn', 'selectMany', 'selectBox', 'fit', 'deselect'];
    /** The groups of the edit tools, gathered in the menu *Redigera* where the window is narrow. */
    const EDIT_GROUPS = new Set(['draw', 'shape', 'snap', 'history']);
    const NARROW = '(max-width: 1099px)';
    /** A key typed in a field is the field's. */
    const typing = (el) => !!(el && el.closest && el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], dm-input, dm-select, .CodeMirror'));

    class DmViewBar extends DmElement {
      connectedCallback() {
        // Moved into the shell's tool row by handOver: already built and listening.
        if (this._moving) { this._moving = false; return; }
        if (!this.built) { this.built = true; this.setAttribute('role', 'toolbar'); this.addEventListener('keydown', (e) => this.onKey(e)); }
        if (!this.getAttribute('aria-label')) this.setAttribute('aria-label', t('viewbar.label'));
        // The edit tools gather in a menu where the window is narrow, and spread out again where it is wide.
        if (!this._media && typeof matchMedia === 'function') {
          this._media = matchMedia(NARROW);
          this._onMedia = () => { if (this._narrow !== this._media.matches) this.render(); };
          this._media.addEventListener('change', this._onMedia);
        }
        this.render();
        this.handOver();
      }
      disconnectedCallback() { if (this._moving) return; this.listen(null); if (this._fit) { this._fit.disconnect(); this._fit = null; } if (this._media) { this._media.removeEventListener('change', this._onMedia); this._media = null; } }
      /**
       * A bar in a view's frame inside the app's shell goes to the shell's tool row at the bottom of the window (F588 a), with the
       * frame as the anchor whose leaving empties the row; elsewhere (the test page, the mobile page, Visualisera's preview) it
       * stays under its view.
       */
      handOver() {
        if (this.closest('.dm-toolrow')) return;
        const frame = this.closest('.dm-view-frame');
        const shell = frame && /** @type {any} */ (frame.closest('.dm-shell'))?.dmShell;
        if (!shell || typeof shell.setToolbar !== 'function') return;
        this._moving = true;
        shell.setToolbar(this, frame);
      }
      /** The view's own attributes for a tool's button ({id: {attr: value}}). @param {Record<string, Record<string, string>>} map */
      set toolAttrs(map) { this._toolAttrs = map || {}; if (this.built) this.render(); }
      get toolAttrs() { return this._toolAttrs || {}; }
      /** @param {Record<string, Function>} map the callbacks the view has */
      set actions(map) { this._actions = map || {}; if (this.built) this.render(); }
      get actions() { return this._actions || {}; }
      /**
       * The view's own tools at the bar's start (F585 d: a model's Bygg, Ändra, Mät …), kept whole; the navigation follows in the
       * middle. @param {Element[]|null} nodes
       */
      set lead(nodes) { this._lead = nodes && nodes.length ? nodes : null; if (this.built) this.render(); }
      get lead() { return this._lead || null; }
      /** The view's menus at the bar's end (Visa, Granska, Data), kept whole. @param {Element[]|null} nodes */
      set trail(nodes) { this._trail = nodes && nodes.length ? nodes : null; if (this.built) this.render(); }
      get trail() { return this._trail || null; }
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
        this._narrow = !!(this._media && this._media.matches);
        const gathered = this._narrow ? tools.filter((x) => EDIT_GROUPS.has(x.group)) : [];
        const nodes = []; let group = '';
        this.buttons = new Map();
        for (const x of tools) {
          if (gathered.includes(x)) continue;
          if (group && x.group !== group) nodes.push(h('span', { class: 'dm-view-bar-sep', 'aria-hidden': 'true' }));
          group = x.group;
          const label = t('viewbar.' + x.id);
          // The view's own tip (its `title`) follows the tool's name and key.
          const { title: tip, ...own } = this.toolAttrs[x.id] || {};
          const title = (x.key ? `${label} (${x.key})` : label) + (tip ? ` – ${tip}` : '');
          const b = /** @type {any} */ (x.icon
            ? basic.button(Object.assign({ label, icon: x.icon, 'icon-only': true, variant: 'ghost', size: 'sm', title, 'data-view-tool': x.id, onClick: () => this.run(x.id) }, own))
            : basic.button(Object.assign({ label: x.text || '', variant: 'ghost', size: 'sm', 'aria-label': label, title, 'data-view-tool': x.id, onClick: () => this.run(x.id) }, own)));
          this.buttons.set(x.id, b);
          nodes.push(b);
        }
        // Narrow: the edit tools as the items of *Redigera*, each turned off as its button would be.
        if (gathered.length) {
          const more = /** @type {any} */ (h('dm-menu-button', { icon: 'pencil', label: t('viewbar.edit'), title: t('viewbar.edit.hint'), 'data-view-tool': 'editMenu' }));
          more.items = () => {
            const st = this._state ? this._state() || {} : {};
            const off = new Set(st.off || []); const pressed = new Set(st.pressed || []);
            return gathered.map((x) => ({ id: x.id, icon: x.icon, label: t('viewbar.' + x.id) + (pressed.has(x.id) ? ' ✓' : ''), hint: x.key || '', disabled: off.has(x.id), onSelect: () => this.run(x.id) }));
          };
          if (group) nodes.push(h('span', { class: 'dm-view-bar-sep', 'aria-hidden': 'true' }));
          nodes.push(more);
        }
        this.renderSides(nodes);
        base.replace(this, nodes);
        this.hidden = !tools.length && !this._lead && !this._trail;
        this.sync();
        if (this._fit) this._fit.update();
      }
      /**
       * A view with tools and menus of its own (F585 d): its tools at the start, the navigation in the middle and its menus at the
       * end, on one line. What does not fit goes into Fler alternativ: the navigation's buttons first, the arrows before the rest
       * (FOLD_ORDER; Markera stays), then the view's tools marked `data-bar-overflow`, from the end; its other tools and its menus
       * stay (fitSides).
       * @param {any[]} nodes the navigation, changed in place
       */
      renderSides(nodes) {
        const sides = !!(this._lead || this._trail);
        this.toggleAttribute('data-sides', sides);
        if (!sides) { if (this._fit) { this._fit.disconnect(); this._fit = null; } return; }
        if (!this._more) {
          this._more = /** @type {any} */ (h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': '', variant: 'ghost', size: 'sm', title: t('common.more'), 'data-view-bar-more': '', hidden: true }));
          this._more.items = () => menu.itemsOf(this._folded || [], { all: true });
        }
        const lead = h('div', { class: 'dm-view-bar-lead', role: 'group' }, ...(this._lead || []));
        const trail = h('div', { class: 'dm-view-bar-trail', role: 'group' }, ...(this._trail || []));
        nodes.unshift(lead);
        nodes.push(this._more, trail);
        if (this._fit) this._fit.disconnect();
        // The bar's width, and the tools' and menus' own (a tool chosen, Klar shown), measure it again.
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.fitSides()) : null;
        if (ro) { ro.observe(this); ro.observe(lead); ro.observe(trail); }
        this._fit = { update: () => this.fitSides(), disconnect: () => { if (ro) ro.disconnect(); } };
      }
      /** Hides what does not fit on the bar's line and lists it in Fler alternativ, in the bar's order. */
      fitSides() {
        const more = this._more;
        if (!more || !this.hasAttribute('data-sides')) return;
        const nav = /** @type {any[]} */ (Array.from(this.querySelectorAll(':scope > dm-button, :scope > dm-menu-button:not([data-view-bar-more])')));
        const rank = (el) => FOLD_ORDER.indexOf(el.getAttribute('data-view-tool') || '');
        const folding = nav.filter((el) => el.getAttribute('data-view-tool') !== 'select').sort((a, b) => rank(a) - rank(b));
        const lead = /** @type {any[]} */ (Array.from(this.querySelectorAll('.dm-view-bar-lead [data-bar-overflow]')));
        const seps = /** @type {any[]} */ (Array.from(this.querySelectorAll(':scope > .dm-view-bar-sep')));
        for (const el of lead.concat(nav, seps)) el.hidden = false;
        more.hidden = true;
        this._folded = [];
        if (!this.clientWidth) return;
        const over = () => this.scrollWidth > this.clientWidth + 0.5;
        if (!over()) return;
        more.hidden = false;
        for (const el of folding.concat(lead.slice().reverse())) { if (!over()) break; el.hidden = true; }
        this._folded = lead.concat(nav).filter((el) => el.hidden);
        if (!this._folded.length) more.hidden = true;
        // A separator stands only between two groups that still show a button.
        let shown = false;
        for (const el of /** @type {any[]} */ (Array.from(this.children))) {
          if (el.classList.contains('dm-view-bar-sep')) { el.hidden = !shown; if (shown) shown = false; continue; }
          if (el.tagName === 'DM-BUTTON' && !el.hidden) shown = true;
          if (el === more || el.classList.contains('dm-view-bar-trail')) break;
        }
      }
      /** Run an action and show the state it leaves. @param {string} id */
      run(id) {
        const fn = this.actions[id];
        if (typeof fn !== 'function') return false;
        const st = this._state ? this._state() || {} : {};
        if ((st.off || []).includes(id)) return false;
        try {
          const r = fn();
          if (r && typeof r.then === 'function') r.then(() => this.sync(), (err) => D.log('view-bar', err)); else this.sync();
        } catch (err) { D.log('view-bar', err); }
        return true;
      }
      /** The pressed choice tool and the clear button follow the view's state. */
      /** Whether a tool is pressed and whether it is off, as the view says. @param {string} id @returns {{pressed: boolean, off: boolean}} */
      status(id) {
        const st = this._state ? this._state() || {} : {};
        return { pressed: (st.pressed || []).includes(id), off: (st.off || []).includes(id) };
      }
      sync() {
        if (!this.buttons) return;
        const st = this._state ? this._state() || {} : {};
        for (const id of ['select', 'selectBox']) { const b = this.buttons.get(id); if (b) b.setAttribute('pressed', String(st.mode === (id === 'select' ? 'select' : 'box'))); }
        const many = this.buttons.get('selectMany');
        if (many) many.setAttribute('pressed', String(!!st.many));
        const clear = this.buttons.get('deselect');
        if (clear) clear.disabled = st.chosen === 0;
        // The edit tools: pressed while they work, off where they cannot (the view says why in its tips).
        const pressed = new Set(st.pressed || []); const off = new Set(st.off || []);
        for (const x of TOOLS) {
          if (!EDIT_GROUPS.has(x.group)) continue;
          const b = this.buttons.get(x.id);
          if (!b) continue;
          b.setAttribute('pressed', String(pressed.has(x.id)));
          b.disabled = off.has(x.id);
        }
        this.setAttribute('data-mode', st.mode || '');
      }
      /** @param {KeyboardEvent} e */
      onKey(e) {
        if (e.defaultPrevented || e.altKey || typing(/** @type {any} */ (e.target))) return;
        // The arrows pan in the bar too; Tab moves between its buttons. Ctrl (or Cmd) goes only to the tools that take it.
        const ctrl = e.ctrlKey || e.metaKey;
        const x = TOOLS.find((tool) => typeof this.actions[tool.id] === 'function' && !!tool.ctrl === ctrl && tool.match(e));
        if (!x) return;
        if (x.id === 'deselect' && this._state && (this._state() || {}).chosen === 0) return;
        e.preventDefault();
        this.run(x.id);
      }
    }
    define('dm-view-bar', DmViewBar);

    /**
     * The head over a view, one look for all of them (the plan map's, PLAN 19): the title with the kind's icon, the dataset's name
     * and its badges, the tabs for the view and the table (Bearbeta, F506 a), and the row of actions. `attrs` and `titleAttrs` add
     * classes and data attributes a view keeps.
     * @param {{icon: string, title: string, badges?: Array<any>, tabs?: Element|null, actions?: Array<any>|Element, attrs?: Record<string, any>, titleClass?: string, actionsClass?: string}} o
     *   badges are texts or {text, kind} or elements; actions elements (or one element, the row itself)
     * @returns {HTMLElement}
     */
    function head(o) {
      const badges = (o.badges || []).filter(Boolean).map((b) => (b instanceof Element ? b : typeof b === 'string' ? h('dm-badge', { text: b }) : h('dm-badge', { text: b.text, kind: b.kind || null })));
      const attrs = Object.assign({}, o.attrs || {});
      const cls = ['dm-view-head', attrs.class].filter(Boolean).join(' ');
      delete attrs.class;
      const actions = o.actions instanceof Element ? o.actions : h('div', { class: ['dm-toolbar dm-view-actions', o.actionsClass].filter(Boolean).join(' ') }, ...(o.actions || []).filter(Boolean));
      return h('div', Object.assign({ class: cls }, attrs),
        h('h1', { class: ['dm-view-title', o.titleClass].filter(Boolean).join(' ') }, icons.icon(o.icon, 20), h('span', { class: 'dm-truncate', text: o.title }), ...badges),
        o.tabs || null,
        actions);
    }
    /**
     * A view's frame without margins: the head, what lies between (an edit bar), the view itself and the bar under it. In the app
     * the bar (this one, or one in the view's body) hands itself to the shell's tool row when the frame comes on the page.
     * @param {{head: HTMLElement, between?: Array<any>, body: HTMLElement, bar?: HTMLElement|null, attrs?: Record<string, any>}} o
     * @returns {HTMLElement}
     */
    function frame(o) {
      const attrs = Object.assign({}, o.attrs || {});
      const cls = ['dm-view-frame', attrs.class].filter(Boolean).join(' ');
      delete attrs.class;
      return h('div', Object.assign({ class: cls }, attrs), o.head, ...(o.between || []).filter(Boolean), o.body, o.bar || null);
    }
    /**
     * A view bar for a view: `actions` its callbacks, `target` the element whose keys it answers, `state` its mode and choice.
     * @param {{actions: Record<string, Function>, target?: HTMLElement|null, state?: () => any, label?: string, toolAttrs?: Record<string, Record<string, string>>, lead?: Element[], trail?: Element[]}} o
     * @returns {any} the dm-view-bar element
     */
    function create(o) {
      const el = /** @type {any} */ (h('dm-view-bar', { 'aria-label': o.label || null }));
      if (o.toolAttrs) el._toolAttrs = o.toolAttrs;
      if (o.lead && o.lead.length) el._lead = o.lead;
      if (o.trail && o.trail.length) el._trail = o.trail;
      el.actions = o.actions;
      if (o.state) el._state = o.state;
      if (o.target) el.target = o.target;
      return el;
    }
    return { create, head, frame, TOOLS, DmViewBar };
  });
})();
