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
 * navigation in the middle, its menus at the end, on one line, with what does not fit in Fler alternativ. `nav` is navigation of
 * the view's own in the middle (a document's pages), `tool` makes a tool for `lead` and `menuOf` a menu for `trail` (F586 a).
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
    /** What every drawing answers, and what one seen from the side does too: the tools a view waits for (`coming`). */
    const MOVES = ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit']; const TURNS = MOVES.concat('rotate', 'rotateBack');
    /** What a bar with `gather` has in its menu Vy: moving the view and turning it, which the pointer, the wheel and the keys do too (F878 a). */
    const TURNING = ['pan', 'rotate'];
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
        // A step done in a dialog or with a button that went away leaves the focus nowhere: Ctrl+Z, Ctrl+Y and Esc are the view's then too.
        if (!this._stray) { this._stray = (/** @type {KeyboardEvent} */ e) => this.onStray(e); document.addEventListener('keydown', this._stray); }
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
      disconnectedCallback() { if (this._moving) return; this.listen(null); if (this._stray) { document.removeEventListener('keydown', this._stray); this._stray = null; } if (this._fit) { this._fit.disconnect(); this._fit = null; } if (this._media) { this._media.removeEventListener('change', this._onMedia); this._media = null; } }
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
      set actions(map) {
        this._actions = map || {}; this._coming = null; if (!this.built) return;
        // The same tools as those drawn, for another view: the buttons ask for their callback when pressed, and stand as they are (P-893).
        if (this._drawn === this.toolKey()) this.sync(); else this.render();
      }
      /**
       * The tools a view will answer once it is drawn stand in their places turned off until then (P-2017), so that the row is never
       * seen in parts; the focus stays on one that has it. Given its `actions`, the bar waits no more.
       * @param {string[]} [ids] the tools to come; without them those the bar has now @param {Record<string, Function>} [also] what answers meanwhile
       */
      wait(ids, also = {}) {
        this._coming = new Set(ids || TOOLS.filter((x) => this.has(x.id)).map((x) => x.id)); this._actions = also; if (!this.built) return;
        if (this._drawn === this.toolKey()) this.sync(); else this.render();
      }
      /** Whether a tool has its place in the bar: the view answers it, or will. @param {string} id */
      has(id) { return typeof this.actions[id] === 'function' || this.waits(id); }
      /** @param {string} id */
      waits(id) { return !!this._coming && this._coming.has(id) && typeof this.actions[id] !== 'function'; }
      /** Whether the row holds the bar of a view that is closed (ui/tool-row hold). */
      held() { return !!this.closest('.dm-toolrow[data-held]'); }
      /** The tools the view has, as one text. */
      toolKey() { return TOOLS.filter((x) => this.has(x.id)).map((x) => x.id).join(); }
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
      /** The view's own navigation in the bar's middle (a document's pages), kept whole. @param {Element[]|null} nodes */
      set nav(nodes) { this._nav = nodes && nodes.length ? nodes : null; if (this.built) this.render(); }
      get nav() { return this._nav || null; }
      /** The element whose keys the bar answers (the map), besides its own. @param {HTMLElement|null} el */
      set target(el) { this.listen(el); }
      /** @param {() => any} fn */
      set state(fn) { this._state = fn; this.sync(); }
      listen(el) {
        if (this._target && this._onTargetKey) this._target.removeEventListener('keydown', this._onTargetKey);
        this._target = el || null;
        if (el) { this._onTargetKey = (e) => this.onKey(e); el.addEventListener('keydown', this._onTargetKey); }
      }
      /** Drawn anew with the focus kept: the view's own tools are moved into the new row, which takes the focus from them. */
      render() { base.keepFocus(this, () => this.redraw()); }
      redraw() {
        const tools = TOOLS.filter((x) => this.has(x.id)); this._drawn = this.toolKey();
        this._narrow = !!(this._media && this._media.matches);
        const editing = tools.filter((x) => EDIT_GROUPS.has(x.group));
        // Ångra and Gör om alone (a document, a picture) have room as they are, and shape nothing that Redigera could name.
        const gathered = this._narrow && editing.some((x) => x.group !== 'history') ? editing : [];
        // A view with sides (F585 d) has its edit tools at the start with its own tools, the navigation alone in the middle.
        const sides = this.sided();
        const nodes = []; const edits = []; let group = ''; let editGroup = '';
        const sep = () => h('span', { class: 'dm-view-bar-sep', 'aria-hidden': 'true' });
        this.buttons = new Map();
        const turning = this._gather && sides ? tools.filter((x) => TURNING.includes(x.group)) : [];
        if (turning.length) { nodes.push(this.viewMenu(turning)); group = 'zoom'; }
        for (const x of tools) {
          if (gathered.includes(x) || turning.includes(x)) continue;
          if (sides && EDIT_GROUPS.has(x.group)) {
            if (editGroup && x.group !== editGroup) edits.push(sep());
            editGroup = x.group;
            const b = this.toolButton(x);
            // The shaping tools are used less often than drawing, snapping and Ångra: they go into Fler alternativ first.
            if (x.group === 'shape' || x.id === 'fromLayer') b.setAttribute('data-bar-overflow', '');
            edits.push(b);
            continue;
          }
          if (group && x.group !== group) nodes.push(sep());
          group = x.group;
          nodes.push(this.toolButton(x));
        }
        // Narrow: the edit tools as the items of *Redigera*, each turned off as its button would be.
        if (gathered.length) {
          const more = /** @type {any} */ (h('dm-menu-button', { icon: 'pencil', label: t('viewbar.edit'), title: t('viewbar.edit.hint'), 'data-view-tool': 'editMenu' }));
          more.items = () => {
            const st = this._state ? this._state() || {} : {};
            const off = new Set(st.off || []); const pressed = new Set(st.pressed || []);
            return gathered.map((x) => ({ id: x.id, icon: x.icon, label: t('viewbar.' + x.id), checked: pressed.has(x.id) ? true : (x.group === 'snap' ? false : undefined), hint: x.key || '', disabled: off.has(x.id) || this.waits(x.id), onSelect: () => this.run(x.id) }));
          };
          if (sides) edits.push(more);
          else { if (group) nodes.push(sep()); nodes.push(more); }
        }
        if (this._nav) nodes.unshift(h('div', { class: 'dm-view-bar-nav', role: 'group' }, ...this._nav), ...(nodes.length ? [sep()] : []));
        this.renderSides(nodes, edits);
        base.replace(this, nodes);
        this.hidden = !tools.length && !sides;
        this.sync();
        if (this._fit) this._fit.update();
      }
      /** The menu Vy, which stays open while its tools are pressed again and again. @param {any[]} tools those of TOOLS it has */
      viewMenu(tools) {
        const names = tools.map((x) => t('viewbar.' + x.id)); const label = t('viewbar.part.view');
        const el = /** @type {any} */ (h('dm-menu-button', { label, icon: 'move', 'icon-only': true, size: 'sm', variant: 'ghost', title: `${label}: ${names.join(', ')}`, 'data-view-tool': 'viewMenu' }));
        el.items = () => tools.map((x, i) => ({ id: x.id, icon: x.icon, label: names[i], tip: `${names[i]} (${x.key})`, stay: true, disabled: this.status(x.id).off || this.waits(x.id), onSelect: () => this.run(x.id) }));
        return el;
      }
      /** Whether the view gave the bar parts of its own: tools, menus or navigation. */
      sided() { return !!(this._lead || this._trail || this._nav); }
      /** A tool's button, with its tip and key and the view's own attributes. @param {any} x one of TOOLS @returns {any} */
      toolButton(x) {
        const label = t('viewbar.' + x.id);
        // The view's own tip (its `title`) follows the tool's name and key.
        const { title: tip, ...own } = this.toolAttrs[x.id] || {};
        const title = (x.key ? `${label} (${x.key})` : label) + (tip ? ` – ${tip}` : '');
        const b = /** @type {any} */ (x.icon
          ? basic.button(Object.assign({ label, icon: x.icon, 'icon-only': true, variant: 'ghost', size: 'sm', title, 'data-view-tool': x.id, onClick: () => this.run(x.id) }, own))
          : basic.button(Object.assign({ label: x.text || '', variant: 'ghost', size: 'sm', 'aria-label': label, title, 'data-view-tool': x.id, onClick: () => this.run(x.id) }, own)));
        this.buttons.set(x.id, b);
        return b;
      }
      /**
       * A view with tools and menus of its own (F585 d): its tools at the start, the navigation in the middle and its menus at the
       * end, on one line. What does not fit goes into Fler alternativ: the navigation's buttons first, the arrows before the rest
       * (FOLD_ORDER; Markera last of all), then the view's tools marked `data-bar-overflow`, from the end; its other tools and its menus
       * stay, and a menu marked so (the storey, Fästning) goes only when every tool has gone (fitSides). A button with a word of
       * its own (`short`: the storey shown; `data-bar-word`: its whole label) says it while all fits, and is a symbol before anything folds. The edit tools (B-129) stand first among the tools, the view's own after them.
       * @param {any[]} nodes the navigation, changed in place @param {any[]} [edits] the edit tools' buttons and separators
       */
      renderSides(nodes, edits = []) {
        const sides = this.sided();
        this.toggleAttribute('data-sides', sides);
        if (!sides) { if (this._fit) { this._fit.disconnect(); this._fit = null; } return; }
        if (!this._more) {
          this._more = /** @type {any} */ (h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': '', variant: 'ghost', size: 'sm', title: t('common.more'), 'data-view-bar-more': '', hidden: true }));
          this._more.items = () => this.foldedItems();
        }
        const own = this._lead || [];
        const lead = h('div', { class: 'dm-view-bar-lead', role: 'group' }, ...edits, edits.length && own.length ? h('span', { class: 'dm-view-bar-sep', 'aria-hidden': 'true' }) : null, ...own);
        const trail = h('div', { class: 'dm-view-bar-trail', role: 'group' }, ...(this._trail || []));
        nodes.unshift(lead);
        nodes.push(this._more, trail);
        if (this._fit) this._fit.disconnect();
        // The bar's width, and the tools' and menus' own (a tool chosen, Klar shown), measure it again.
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.fitSides()) : null;
        if (ro) { ro.observe(this); ro.observe(lead); ro.observe(trail); }
        this._fit = { update: () => this.fitSides(), disconnect: () => { if (ro) ro.disconnect(); } };
      }
      /**
       * What Fler alternativ holds: the rest of what is chosen first, then under headings (F878 a) the ways to measure
       * (`data-bar-part="measure"`), to mark and to move the view, where a part has more than one, and then the view's other tools
       * as they stood in the bar; a long menu among them (`data-bar-last`: Fästning) comes last, so that nothing is under it.
       */
      foldedItems() {
        const parts = { measure: /** @type {any[]} */ ([]), choose: /** @type {any[]} */ ([]), view: /** @type {any[]} */ ([]) }; const rest = /** @type {any[]} */ ([]);
        for (const el of this._folded || []) {
          const id = el.getAttribute('data-view-tool'); const tool = TOOLS.find((x) => x.id === id);
          const part = id === 'viewMenu' || (tool && ['pan', 'zoom', 'rotate'].includes(tool.group)) ? 'view' : tool ? tool.group : el.getAttribute('data-bar-part');
          (Object.hasOwn(parts, part || '') ? /** @type {any} */ (parts)[part] : rest).push(el);
        }
        // Here Vy's tools are items among the others, and the menu closes after them as after any.
        const itemsOf = (/** @type {any[]} */ els) => els.flatMap((el) => (el.getAttribute('data-view-tool') === 'viewMenu' ? el.items().map((/** @type {any} */ x) => Object.assign(x, { stay: false })) : menu.itemsOf([el], { all: true })));
        const lists = Object.entries(parts).map(([name, els]) => [name, itemsOf(els), els]);
        for (const [, items, els] of lists) if (items.length === 1) rest.push(...els);
        const own = rest.filter((el) => el.hasAttribute('data-bar-more')); const last = (/** @type {any} */ el) => Number(el.hasAttribute('data-bar-last'));
        const out = menu.itemsOf(own, { all: true }); const others = menu.itemsOf(rest.filter((el) => !own.includes(el)).sort((a, b) => last(a) - last(b)), { all: true });
        for (const [name, items] of lists) if (items.length > 1) out.push({ id: 'section:' + name, separator: true, label: t('viewbar.part.' + name) }, ...items);
        return out.concat(out.length && others.length ? [{ separator: true, label: '' }] : [], others);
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
        // Lägg till and Ändra (`data-word-first`) give up their words before the storey gives up its name.
        const worded = /** @type {any[]} */ (Array.from(this.querySelectorAll('.dm-view-bar-lead :is([short], [data-bar-word])'))).reverse().sort((a, b) => Number(b.hasAttribute('data-word-first')) - Number(a.hasAttribute('data-word-first')));
        // What always stands in Fler alternativ (`data-bar-more`): the less used tools of what is chosen, first there (P-943).
        const always = /** @type {any[]} */ (Array.from(this.querySelectorAll('.dm-view-bar-lead [data-bar-more]')));
        for (const el of always) el.hidden = true;
        for (const el of lead.concat(nav, seps)) el.hidden = false;
        // A field among the tools (`data-bar-slim`: a search) is as wide as it wants while all fits, and narrow before any tool folds.
        const slim = Array.from(this.querySelectorAll('.dm-view-bar-lead [data-bar-slim]'));
        for (const el of slim) el.removeAttribute('data-slim');
        for (const el of worded) el.removeAttribute('icon-only');
        // One whose name can stand whole (`data-bar-whole`: Våning: Plan 1) does so while all fits, and is its short name before any word goes (R4).
        const whole = worded.filter((el) => el.hasAttribute('data-bar-whole')); for (const el of whole) el.setAttribute('whole', '');
        more.hidden = !always.length;
        this._folded = always;
        if (!this.clientWidth) return;
        const over = () => this.scrollWidth > this.clientWidth + 0.5;
        for (const el of whole) { if (!over()) break; el.removeAttribute('whole'); }
        for (const el of worded) { if (!over()) break; el.setAttribute('icon-only', ''); }
        for (const el of slim) { if (!over()) break; el.setAttribute('data-slim', ''); }
        if (!over()) return;
        more.hidden = false;
        // The tools go before the menus (P-45): a menu in a menu takes one press more and hides what it says now. Markera, which the
        // view has without a press, goes when nothing else is left to go.
        const isMenu = (el) => el.tagName === 'DM-MENU-BUTTON';
        const last = lead.slice().reverse();
        for (const el of folding.concat(last.filter((x) => !isMenu(x)), last.filter(isMenu), nav.filter((x) => !folding.includes(x)))) { if (!over()) break; el.hidden = true; }
        this._folded = always.concat(lead.concat(nav).filter((el) => el.hidden));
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
        if (typeof fn !== 'function' || this.held()) return false;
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
        for (const [id, b] of this.buttons) b.toggleAttribute('waiting', this.waits(id));
        this.setAttribute('data-mode', st.mode || '');
      }
      /** A key pressed with the focus nowhere, for the bar in the shell's tool row. @param {KeyboardEvent} e */
      onStray(e) {
        // A key may be told to the page itself, which is no element: it is then where the focus is.
        const at = /** @type {any} */ (e.target instanceof Element ? e.target : document.activeElement || document.body);
        // A tool that has the pointer is left with Esc also from beside the view (its own options, the head, the tool row).
        const beside = e.key === 'Escape' && this.letGo && !typing(at) && at.closest('.dm-right, .dm-toolrow, .dm-center') && !at.closest('[role="menu"], .dm-popover');
        if (!beside && at !== document.body && !(base.nowhere() && at.classList.contains('dm-center'))) return;
        if (!(e.ctrlKey || e.metaKey || e.key === 'Escape') || !this.closest('.dm-toolrow') || !this.offsetParent || document.querySelector('dialog[open]')) return;
        this.onKey(e);
      }
      /** @param {KeyboardEvent} e */
      onKey(e) {
        if (e.defaultPrevented || e.altKey || this.held() || typing(/** @type {any} */ (e.target))) return;
        // The arrows pan in the bar too; Tab moves between its buttons. Ctrl (or Cmd) goes only to the tools that take it.
        const ctrl = e.ctrlKey || e.metaKey;
        const x = TOOLS.find((tool) => typeof this.actions[tool.id] === 'function' && !!tool.ctrl === ctrl && tool.match(e));
        if (!x) return;
        // `letGo` (the view's own): a tool under way takes Esc before the choice does.
        if (x.id === 'deselect' && this.letGo && this.letGo(e)) { e.preventDefault(); return; }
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
     * @param {{icon: string, title: string, badges?: Array<any>, tabs?: Element|null, actions?: Array<any>|Element, attrs?: Record<string, any>, titleClass?: string, actionsClass?: string, fit?: boolean}} o
     *   badges are texts or {text, kind} or elements; actions elements (or one element, the row itself);
     *   `fit` keeps the name's room as fitTitle does
     * @returns {HTMLElement}
     */
    function head(o) {
      const badges = (o.badges || []).filter(Boolean).map((b) => (b instanceof Element ? b : typeof b === 'string' ? h('dm-badge', { text: b }) : h('dm-badge', { text: b.text, kind: b.kind || null })));
      const attrs = Object.assign({}, o.attrs || {});
      const cls = ['dm-view-head', attrs.class].filter(Boolean).join(' ');
      delete attrs.class;
      const actions = o.actions instanceof Element ? o.actions : h('div', { class: ['dm-toolbar dm-view-actions', o.actionsClass].filter(Boolean).join(' ') }, ...(o.actions || []).filter(Boolean));
      const el = h('div', Object.assign({ class: cls }, attrs),
        h('h1', { class: ['dm-view-title', o.titleClass].filter(Boolean).join(' ') }, icons.icon(o.icon, 20), h('span', { class: 'dm-truncate', text: o.title }), ...badges),
        o.tabs || null,
        actions);
      if (o.fit) fitTitle(el, o.title);
      return el;
    }
    /**
     * A view's own tool in the bar's `lead`: an icon with its name as the label and, with what it does (`title`), as the tip.
     * `fold` lets it go into Fler alternativ when the room is short, from the end.
     * @param {{label: string, icon: string, title?: string, fold?: boolean, onClick?: Function, [attr: string]: any}} o @returns {any}
     */
    function tool(o) {
      const { fold, title, ...rest } = o;
      const el = basic.button(Object.assign({ 'icon-only': true, size: 'sm', variant: 'ghost', title: title ? `${o.label} – ${title}` : o.label }, rest));
      if (fold) el.setAttribute('data-bar-overflow', '');
      return el;
    }
    /**
     * A menu for the bar's `trail` (Visa, Data) whose entries are real buttons in a hidden holder, so that a view fills it with the
     * buttons it already has; it is hidden while it has none. @param {{id: string, buttons?: Array<any>}} o id 'view' or 'data'
     * @returns {{button: any, holder: HTMLElement, nodes: Element[], fill: (buttons: Array<any>) => void}}
     */
    function menuOf(o) {
      const holder = h('div', { hidden: true, 'data-view-menu-items': o.id });
      const button = /** @type {any} */ (h('dm-menu-button', { label: t('plan.group.' + o.id), icon: o.id === 'view' ? 'eye' : 'database', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-view-menu': o.id }));
      button.items = () => menu.itemsOf(Array.from(holder.children));
      const fill = (/** @type {Array<any>} */ buttons) => { 
        base.replace(holder, ...buttons.filter(Boolean));
        button.hidden = !holder.children.length;
        // Its tip names what it holds.
        button.setAttribute('title', `${t('plan.group.' + o.id)}: ${Array.from(holder.children).map((b) => b.getAttribute('label') || '').filter(Boolean).join(', ')}`);
      };
      fill(o.buttons || []);
      return { button, holder, nodes: [button, holder], fill };
    }
    /**
     * *Lossa* for a view's menu Visa: the table in a floating panel over the view (F506 a). Null where the view has no tabs.
     * @param {{tabs?: Function|null, onLoose?: Function|null}} options what Bearbeta gives a view @returns {any}
     */
    function looseButton(options) {
      if (!options.onLoose || !options.tabs) return null;
      return basic.button({ label: t('bearbeta.loose'), icon: 'external-link', size: 'sm', title: t('bearbeta.loose.hint'), 'data-table-loose': '', 'data-menu-id': 'loose', onClick: () => /** @type {Function} */ (options.onLoose)() });
    }
    /**
     * The head's title where the room is short: the badges beside the name only while the name is whole, and the whole name as the
     * tip of a name that ends in an ellipsis. Measured again when the head changes size (the model view's and the plan map's).
     * @param {HTMLElement} headEl the head (head()) @param {string} name @returns {{disconnect: () => void}}
     */
    function fitTitle(headEl, name) {
      const title = headEl.querySelector('.dm-view-title');
      const nameEl = title && /** @type {HTMLElement|null} */ (title.querySelector('.dm-truncate'));
      const badges = title ? /** @type {HTMLElement[]} */ (Array.from(title.querySelectorAll('dm-badge'))) : [];
      if (!nameEl) return { disconnect() {} };
      const cut = () => nameEl.scrollWidth > nameEl.clientWidth + 1;
      const fit = () => {
        for (const b of badges) b.hidden = false;
        if (cut()) for (const b of badges) b.hidden = true;
        if (cut()) nameEl.setAttribute('data-tip', name); else nameEl.removeAttribute('data-tip');
      };
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null;
      // The head for its width, the title for the room the actions leave it (a status that comes and goes).
      if (ro) { ro.observe(headEl); if (title) ro.observe(title); }
      return { disconnect: () => { if (ro) ro.disconnect(); } };
    }
    /**
     * A view's frame without margins: the head, what lies between, the view itself, what stands under it (`foot`: the line that says
     * what to do next, hintLine) and the bar. In the app
     * the bar (this one, or one in the view's body) hands itself to the shell's tool row when the frame comes on the page.
     * @param {{head: HTMLElement, between?: Array<any>, body: HTMLElement, foot?: Array<any>, bar?: HTMLElement|null, attrs?: Record<string, any>}} o
     * @returns {HTMLElement}
     */
    function frame(o) {
      const attrs = Object.assign({}, o.attrs || {});
      const cls = ['dm-view-frame', attrs.class].filter(Boolean).join(' ');
      delete attrs.class;
      return h('div', Object.assign({ class: cls }, attrs), o.head, ...(o.between || []).filter(Boolean), o.body, ...(o.foot || []).filter(Boolean), o.bar || null);
    }
    /**
     * Keeps `--dm-hint-over` on the pane of a hint line: how far a text longer than the line's two rows reaches up over the view, so
     * that what stands at the view's foot (a map's scale and attribution) rises above it while the view itself keeps still. The tool's
     * fields in a dock that lies over the view as well (P-1237) count with it, and lift the line (`--dm-dock-over`); the row of what is chosen
     * (ui/bearbeta/near-row) lies under them both and lifts the dock (`--dm-near-over`).
     * @param {HTMLElement} line @returns {HTMLElement} the line
     */
    function keepClear(line) {
      const seen = /** @type {Set<HTMLElement>} */ (new Set());
      const measure = () => {
        const own = line.parentElement; const pane = own && own.closest('.dm-near-row') ? own.parentElement : own; const text = /** @type {HTMLElement|null} */ (line.firstElementChild);
        if (!pane) return;
        const dock = /** @type {HTMLElement|null} */ (pane.querySelector(':scope > .dm-model-tool-dock'));
        const near = /** @type {HTMLElement|null} */ (pane.querySelector(':scope > .dm-near-row'));
        for (const el of [dock, near]) if (el && !seen.has(el)) { seen.add(el); requestAnimationFrame(() => { if (seen.has(el)) sizes.observe(el); }); } // in the next frame: watched from here it would be told of too late in this one
        const laid = (/** @type {HTMLElement|null} */ el) => (el && el.offsetHeight && getComputedStyle(el).position === 'absolute' ? el.offsetHeight : 0);
        const low = laid(near); const under = low + laid(dock);
        const say = (/** @type {string} */ name, /** @type {number} */ n) => { if ((pane.style.getPropertyValue(name) || '0px') !== n + 'px') pane.style.setProperty(name, n + 'px'); };
        say('--dm-near-over', low); say('--dm-dock-over', under); say('--dm-hint-over', under + Math.max(0, text ? text.offsetHeight - line.offsetHeight : 0));
      };
      const sizes = new ResizeObserver(measure);
      const watch = () => { sizes.disconnect(); seen.clear(); sizes.observe(line); if (line.firstElementChild) sizes.observe(line.firstElementChild); };
      new MutationObserver(watch).observe(line, { childList: true });
      watch();
      return line;
    }
    /**
     * The line between a view and its bar that says what works and what to do next (F585 d); hidden while it has nothing to say.
     * @param {Record<string, any>} [attrs] @returns {{el: HTMLElement, show: (tool: string, step: string, more?: Array<any>) => void}}
     */
    function hintLine(attrs = {}) {
      const el = h('div', Object.assign({ class: 'dm-view-hint-line' }, attrs));
      el.hidden = true;
      keepClear(el);
      return {
        el,
        show(tool, step, more = []) {
          const parts = [tool ? h('strong', { class: 'dm-view-hint-tool', text: tool }) : null, step ? h('span', { class: 'dm-view-hint-step', text: step }) : null, ...more].filter(Boolean);
          base.replace(el, parts.length ? h('div', { class: 'dm-view-hint', role: 'status', 'aria-live': 'polite', 'data-tip': parts.map((p) => p.textContent).filter(Boolean).join(' · ') || null }, parts) : null);
          el.hidden = !parts.length;
        },
      };
    }
    /**
     * A tool that leads to a field of the inspector (a filter): the inspector opened where it is a sheet, the field's section unfolded
     * and the field given the focus. @param {any} shell @param {any} field
     */
    function reveal(shell, field) {
      if (shell && shell.showInspector) shell.showInspector();
      if (!field) return;
      const section = field.closest('dm-collapsible');
      if (section) section.reveal();
      field.focus();
    }
    /**
     * Put a view's frame in the work area; drawn again (the same `data-page`), the page keeps its place.
     * @param {HTMLElement} center @param {HTMLElement} el the frame, with the attribute data-page
     */
    function place(center, el) {
      const bodyOf = (/** @type {Element|null} */ f) => (f ? /** @type {HTMLElement|null} */ (f.querySelector(':scope > .dm-view-body')) : null);
      const was = center.firstElementChild;
      const old = was && was.getAttribute('data-page') === el.getAttribute('data-page') ? bodyOf(was) : null;
      const top = old ? old.scrollTop : 0;
      base.replace(center, el);
      const now = bodyOf(el);
      if (top && now) now.scrollTop = top;
    }
    /**
     * A view bar for a view: `actions` its callbacks, `target` the element whose keys it answers, `state` its mode and choice.
     * @param {{actions?: Record<string, Function>, target?: HTMLElement|null, state?: () => any, label?: string, toolAttrs?: Record<string, Record<string, string>>, lead?: Element[], trail?: Element[], nav?: Element[], gather?: boolean}} o `gather`: moving and turning the view in one menu, Vy
     * @returns {any} the dm-view-bar element
     */
    function create(o) {
      const el = /** @type {any} */ (h('dm-view-bar', { 'aria-label': o.label || null }));
      if (o.toolAttrs) el._toolAttrs = o.toolAttrs;
      if (o.gather) el._gather = true;
      if (o.lead && o.lead.length) el._lead = o.lead;
      if (o.trail && o.trail.length) el._trail = o.trail;
      if (o.nav && o.nav.length) el._nav = o.nav;
      if (o.coming) el.wait(o.coming); else el.actions = o.actions || {};
      if (o.state) el._state = o.state;
      if (o.target) el.target = o.target;
      return el;
    }
    return { MOVES, TURNS, create, head, frame, fitTitle, tool, menuOf, looseButton, hintLine, keepClear, reveal, place, TOOLS, DmViewBar };
  });
})();
