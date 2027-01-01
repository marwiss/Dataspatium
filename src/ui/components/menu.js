// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Menus: a popup list of actions (role menu) for a tree's snabbmeny and for Fler alternativ, <dm-menu-button> (a dm-button
 * that opens one) and a toolbar that moves the buttons that do not fit into its Fler alternativ.
 *
 *   const m = menu.open({items: [{id, label, icon?, hint?, disabled?, danger?, onSelect}], anchor?, x?, y?, label?});  m.close();
 *   <dm-menu-button icon="more-horizontal" label="Fler alternativ" icon-only>, with `el.items` an array or a function
 *   menu.overflow(toolbar, moreButton): the toolbar's dm-buttons that do not fit are hidden and listed in moreButton's menu;
 *   its children marked `data-compact` show only their icon first (`data-compact="last"`: only when not even the first tool fits beside them)
 *   menu.popover(button, panel, {label}): a panel of live elements that the button opens under itself (not modal)
 *   menu.itemsOf(buttons): dm-buttons kept out of sight as a menu's items (a toggle as a ticked item, a dm-menu-button's items
 *   in its place), so that a group of a view's head is a menu button over the real buttons and their hooks (G8)
 *
 * A long menu gets a search field at its top (`find`, on <dm-menu-button> too), which also knows an item's `words` (ui/find-words).
 * A menu of many tools can show only their names (`names`, the attribute `names-only` on <dm-menu-button>): the explanation is the item's tip
 * and its description to a screen reader, and the groups stand whole in two columns, on a phone too, where the letters that choose them are left to the tip (B-444, F876 a). While one searches
 * the finds stand in one column, and one found by its explanation shows it.
 *
 * Keys in a menu: the arrows, Home and End move (left and right between the columns), Enter and Space choose, a letter jumps, Escape and Tab close; the focus goes
 * back where it was. A press outside, a scroll outside or the window losing focus closes it too. One menu is open at a time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/menu', ['ui/base', 'ui/icons', 'ui/basic', 'ui/find-words'], (base, icons, basic, findWords) => {
    const { h, define } = base;
    /** @type {{el: HTMLElement, close: (refocus?: boolean) => void}|null} */
    let current = null; let made = 0;

    /**
     * @typedef {{id?: string, label: string, icon?: string, hint?: string, keys?: string, words?: string[], tip?: string, checked?: boolean, disabled?: boolean, danger?: boolean, apart?: boolean, stay?: boolean, tab?: string, separator?: boolean, onSelect?: () => void}} MenuItem
     *   (a separator with a label is a heading over the items after it; `checked` makes the item a toggle (menuitemcheckbox)
     *   that shows whether it is on; `tip` is its tip (data-tip, ui/tooltip); `keys`: the letters that choose it, shown where only names are; `apart`: a line and some room over it, within its group;
     *   `stay`: the menu stays open when it is chosen, for what is pressed several times in a row;
     *   `tab`: the tab it stands under, where the menu has `tabs`)
     */
    /**
     * Open a menu at an element (below it) or at a point.
     * @param {{items: Array<MenuItem|null|false>, anchor?: Element, x?: number, y?: number, label?: string, find?: string, names?: boolean, tabs?: {open: string, list: Array<{id: string, label: string}>}|null, onClose?: () => void}} options
     *   `names`: only the names, the hints as tips, in columns;
     *   `tabs`: with `names`, the items under tabs, one shown at a time (`open` first); what is written in the field is sought in all of them;
     *   `find`: the label of a search field over the items (a long menu); a letter typed on an item goes there instead of jumping
     * @returns {{el: HTMLElement, close: (refocus?: boolean) => void}}
     */
    function open(options) {
      if (current) current.close(false);
      const comeBack = base.comeBack();
      const items = /** @type {MenuItem[]} */ (options.items.filter(Boolean));
      const names = !!options.names;
      // A menu may not hold tabs: with them the box is a dialog, and the list under the tabs the menu.
      const tabs = names && options.tabs && options.tabs.list.length > 1 ? options.tabs : null; let tabNow = tabs ? tabs.open : '';
      const el = h('div', { class: 'dm-menu' + (names ? ' dm-menu-names' : ''), role: tabs ? 'dialog' : 'menu', tabindex: '-1', 'aria-label': options.label || null });
      /** @type {HTMLElement[]} */
      const buttons = [];
      const field = options.find ? /** @type {HTMLInputElement} */ (h('input', { type: 'text', class: 'dm-menu-find', placeholder: options.find, 'aria-label': options.find, autocomplete: 'off', spellcheck: 'false' })) : null;
      if (field) el.appendChild(field);
      /** Said when no item has the words written (P-2373). */
      const none = field ? h('p', { class: 'dm-menu-none', role: 'status', 'data-menu-none': '' }) : null;
      if (none) el.appendChild(none);
      const own = 'dm-menu-' + (++made);
      const tabButtons = /** @type {HTMLElement[]} */ (tabs ? tabs.list.map((x) => h('button', { type: 'button', class: 'dm-menu-tab', role: 'tab', id: `${own}-${x.id}`, 'aria-controls': own, 'data-menu-tab': x.id, text: x.label, onClick: () => showTab(x.id) })) : []);
      if (tabs) el.appendChild(h('div', { class: 'dm-menu-tabs', role: 'tablist', 'aria-label': options.label || null }, ...tabButtons));
      // Only names: each heading and its items are one box, which a column never splits.
      const cols = names ? h('div', { class: 'dm-menu-columns', role: tabs ? 'menu' : 'presentation', id: tabs ? own : null, 'aria-label': tabs ? options.label || null : null }) : null; if (cols) el.appendChild(cols);
      /** @type {HTMLElement[]} */ const groups = [];
      const put = (/** @type {HTMLElement} */ x) => { if (!cols) { el.appendChild(x); return; } if (!groups.length) begin(''); groups[groups.length - 1].appendChild(x); };
      const begin = (/** @type {string} */ label) => { const g = h('div', { class: 'dm-menu-part', role: 'group', 'aria-label': label || null }); groups.push(g); /** @type {HTMLElement} */ (cols).appendChild(g); };
      for (const it of items) {
        // A separator with a label is a section's heading (the menus of Modellera, B-139); without one, a line.
        if (it.separator && cols) begin(it.label);
        if (it.separator && it.label) { put(h('div', { class: 'dm-menu-heading', role: 'presentation', 'data-menu-heading': it.id || null, text: it.label })); continue; }
        if (it.separator) { put(h('div', { class: 'dm-menu-sep', role: 'separator' })); continue; }
        const b = h('button', {
          type: 'button', class: 'dm-menu-item' + (it.danger ? ' dm-menu-danger' : '') + (it.apart ? ' dm-menu-apart' : ''), role: typeof it.checked === 'boolean' ? 'menuitemcheckbox' : 'menuitem', tabindex: '-1',
          'aria-checked': typeof it.checked === 'boolean' ? String(it.checked) : null, 'aria-disabled': it.disabled ? 'true' : null, 'data-menu-item': it.id || null, 'aria-label': it.stay ? it.label : null, 'data-tip': it.tip || (names && it.hint) || null, 'aria-description': (names && it.hint) || null,
        }, it.icon ? icons.icon(it.icon, 16) : h('span', { class: 'dm-menu-gap', 'aria-hidden': 'true' }),
        h('span', { class: 'dm-menu-label', text: it.label }), names && it.keys ? h('span', { class: 'dm-menu-keys', 'aria-hidden': 'true', text: it.keys }) : null, it.hint && !names ? h('span', { class: 'dm-menu-hint', text: it.hint }) : null,
        typeof it.checked === 'boolean' ? h('span', { class: 'dm-menu-check', 'aria-hidden': 'true' }, it.checked ? icons.icon('check', 16) : null) : null);
        b.addEventListener('click', (e) => {
          e.preventDefault(); choose(it);
          // One that is off says why to who presses it, with a finger too.
          if (it.disabled && names && D.has('ui/tooltip')) D.require('ui/tooltip').show(b);
        });
        put(b);
        buttons.push(b);
      }
      let closed = false;
      const outside = (e) => { if (!el.contains(/** @type {Node} */ (e.target))) close(false, true); };
      const scrolled = (e) => { if (!el.contains(/** @type {Node} */ (e.target))) close(false); };
      const blurred = () => close(false);
      function close(refocus = true, pressed = false) {
        if (closed) return;
        closed = true;
        el.remove();
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('scroll', scrolled, true);
        window.removeEventListener('blur', blurred);
        window.removeEventListener('resize', blurred);
        if (current && current.el === el) current = null;
        if (refocus) comeBack();
        if (options.onClose) options.onClose(pressed);
      }
      function choose(it) {
        if (it.disabled) return;
        if (it.stay) { if (it.onSelect) it.onSelect(); return; }
        close(true);
        if (it.onSelect) it.onSelect();
      }
      const chosen = items.filter((x) => !x.separator);
      const shown = () => /** @type {HTMLElement[]} */ (Array.from(el.querySelectorAll('.dm-menu-item'))).filter((b) => !b.hidden);
      const focusAt = (i) => { const list = shown(); if (!list.length) { (field || el).focus(); return; } const n = list.length; list[((i % n) + n) % n].focus(); };
      const at = () => shown().indexOf(/** @type {HTMLElement} */ (document.activeElement));
      /** Only the items that have every word written, in the label, the explanation or people's own words for it, under the headings that still have some. */
      const ranks = buttons.map(() => 1); const away = (/** @type {number} */ i) => !!tabs && chosen[i].tab !== tabNow;
      /** The menu as it is written: headings and items. */ const written = Array.from(el.children);
      const narrow = () => {
        const query = field ? field.value.trim() : '';
        const found = query ? chosen.map((x) => findWords.rank(query, { name: x.label, words: x.words, more: x.hint })) : null;
        const scores = found ? findWords.sift(found) : null;
        buttons.forEach((b, i) => {
          const got = found ? found[i] : null; ranks[i] = scores ? scores[i] : away(i) ? 0 : 1; b.hidden = !ranks[i];
          // Without the explanations in sight, one found by its explanation shows it.
          const said = got ? findWords.why(got.by) || (names && ranks[i] && !got.named ? chosen[i].hint || '' : '') : ''; let line = b.querySelector('.dm-find-why');
          if (said && !line) { line = h('span', { class: 'dm-menu-hint dm-find-why' }); b.appendChild(line); }
          if (line) { if (said) line.textContent = said; else line.remove(); }
        });
        // What is written is sought under every tab: then none of them is the one shown.
        tabButtons.forEach((b) => { const on = b.dataset.menuTab === tabNow; b.setAttribute('aria-selected', String(on && !query)); b.tabIndex = on ? 0 : -1; });
        if (none) none.textContent = shown().length ? '' : D.t('menu.find.none');
        if (cols) { inColumns(query); el.scrollTop = 0; return; }
        // The best answers first, each under its own heading: a section stands where its best item puts it.
        const parts = /** @type {Array<{els: Element[], best: number}>} */ ([{ els: [], best: Infinity }]);
        for (const child of written) {
          if (child.matches('.dm-menu-heading, .dm-menu-sep')) parts.push({ els: [child], best: 0 });
          else { const last = parts[parts.length - 1]; last.els.push(child); const i = buttons.indexOf(/** @type {HTMLElement} */ (child)); if (i >= 0 && last.best !== Infinity) last.best = Math.max(last.best, ranks[i]); }
        }
        const rankOf = (/** @type {Element} */ x) => { const i = buttons.indexOf(/** @type {HTMLElement} */ (x)); return i < 0 ? Infinity : ranks[i]; };
        if (query) { parts.sort((a, b) => (a.best === b.best ? 0 : b.best - a.best)); for (const p of parts) p.els.sort((a, b) => (rankOf(a) === rankOf(b) ? 0 : rankOf(b) - rankOf(a))); }
        const order = parts.flatMap((p) => p.els);
        // Only what stands elsewhere is moved, so that the field keeps the focus.
        order.forEach((x, i) => { if (el.children[i] !== x) el.insertBefore(x, el.children[i] || null); });
        let heading = /** @type {HTMLElement|null} */ (null);
        for (const child of /** @type {HTMLElement[]} */ (Array.from(el.children))) {
          if (child.matches('.dm-menu-heading, .dm-menu-sep')) { heading = child; heading.hidden = true; } else if (heading && child.matches('.dm-menu-item') && !child.hidden) heading.hidden = false;
        }
        el.scrollTop = 0;
      };
      /** The same among the groups of a menu of names: the best first in one column while something is written, else as they were. */
      const inside = groups.map((g) => Array.from(g.children));
      const inColumns = (/** @type {string} */ query) => {
        const box = /** @type {HTMLElement} */ (cols); box.toggleAttribute('data-found', !!query);
        const rankOf = (/** @type {Element} */ x) => { const i = buttons.indexOf(/** @type {HTMLElement} */ (x)); return i < 0 ? Infinity : ranks[i]; };
        const best = groups.map((_g, k) => Math.max(0, ...inside[k].map(rankOf).filter((r) => r !== Infinity)));
        groups.forEach((g, k) => { g.hidden = !best[k]; g.append(...(query ? inside[k].slice().sort((a, b) => (rankOf(a) === rankOf(b) ? 0 : rankOf(b) - rankOf(a))) : inside[k])); });
        box.append(...groups.map((g, k) => ({ g, k })).sort((a, b) => (query ? best[b.k] - best[a.k] : 0) || a.k - b.k).map((x) => x.g));
      };
      /** Another tab: the menu stays where it is and as high, and the tab has the focus. @param {string} id */
      const showTab = (id) => { tabNow = id; if (field) field.value = ''; narrow(); const b = tabButtons.find((x) => x.dataset.menuTab === id); if (b) b.focus(); };
      /** The keys on a tab, and those between the field, the tabs and the list. @param {KeyboardEvent} e @returns {boolean} whether the key was one of them */
      const tabKey = (e) => {
        const now = tabButtons.findIndex((b) => b.dataset.menuTab === tabNow); const on = document.activeElement; const n = tabButtons.length; const k = e.key;
        if (tabButtons.includes(/** @type {HTMLElement} */ (on))) {
          const to = k === 'ArrowRight' ? (now + 1) % n : k === 'ArrowLeft' ? (now + n - 1) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
          if (to >= 0) showTab(String(tabButtons[to].dataset.menuTab));
          else if (k === 'Enter' || k === ' ') showTab(tabNow);
          else if (k === 'ArrowDown' || (k === 'Tab' && !e.shiftKey)) focusAt(0);
          else if (field && (k === 'ArrowUp' || k === 'Tab')) field.focus();
          else return false;
          return true;
        }
        if (k !== 'Tab' || (e.shiftKey ? on === field : on !== field)) return false;
        tabButtons[now].focus(); return true;
      };
      /** The item beside this one in the next column, the nearest in height; nothing where there is none. @param {number} way 1 to the right, -1 to the left */
      const across = (way) => {
        const from = shown()[at()]; if (!from) { focusAt(0); return; }
        const r = from.getBoundingClientRect(); let to = null; let far = Infinity;
        for (const b of shown()) { const o = b.getBoundingClientRect(); const d = Math.abs(o.top - r.top); if ((o.left - r.left) * way > r.width / 2 && d < far) { far = d; to = b; } }
        if (to) to.focus();
      };
      if (field) field.addEventListener('input', narrow);
      el.addEventListener('keydown', (e) => {
        const k = e.key;
        if (tabs && tabKey(e)) { e.preventDefault(); e.stopPropagation(); return; }
        if (field && document.activeElement === field && !['ArrowDown', 'ArrowUp', 'Escape', 'Tab', 'Enter'].includes(k)) { e.stopPropagation(); return; }
        if (field && k === 'Enter' && document.activeElement === field) { const first = shown().filter((b) => b.getAttribute('aria-disabled') !== 'true').sort((a, b) => ranks[buttons.indexOf(b)] - ranks[buttons.indexOf(a)])[0]; if (first && field.value.trim()) choose(chosen[buttons.indexOf(first)]); }
        // The letter lands in the field, which has the focus before the browser writes it.
        else if (field && k.length === 1 && k !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { field.focus(); e.stopPropagation(); return; }
        else if (k === 'ArrowDown') focusAt(at() + 1);
        else if (k === 'ArrowUp') focusAt(at() < 0 ? -1 : at() - 1);
        else if (cols && (k === 'ArrowRight' || k === 'ArrowLeft')) across(k === 'ArrowRight' ? 1 : -1);
        else if (k === 'Home') focusAt(0);
        else if (k === 'End') focusAt(-1);
        else if (k === 'Escape') close(true);
        else if (k === 'Tab') close(true);
        else if (k === 'Enter' || k === ' ') { const i = at(); if (i >= 0) choose(chosen[buttons.indexOf(shown()[i])]); }
        else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const ch = k.toLowerCase();
          const list = items.filter((x) => !x.separator);
          for (let s = 1; s <= list.length; s++) { const i = (Math.max(at(), 0) + s) % list.length; if (list[i].label.toLowerCase().startsWith(ch)) { focusAt(i); break; } }
        } else return;
        e.preventDefault();
        e.stopPropagation();
      });
      // The menu key and Shift+F10 that opened the menu reach it as a contextmenu event: not the browser's own menu on top.
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      // A menu opened from inside a modal dialog lives in the dialog, which renders in the top layer.
      const host = /** @type {HTMLElement} */ ((options.anchor && options.anchor.closest('dialog')) || document.body);
      host.appendChild(el);
      // With tabs the menu is from the start as high as its longest tab, so that it stands still when another is shown.
      if (tabs) { let high = 0; const first = tabNow; for (const x of tabs.list) { tabNow = x.id; narrow(); high = Math.max(high, el.getBoundingClientRect().height); } tabNow = first; narrow(); el.style.minHeight = Math.round(high) + 'px'; }
      place(el, options);
      // Narrowed by the field, the menu keeps its height: it hangs by its button, and the field stays under the eye.
      if (field) { const box = el.getBoundingClientRect(); el.style.minHeight = Math.round(box.height) + 'px'; if (names) el.style.minWidth = Math.round(box.width) + 'px'; }
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('scroll', scrolled, true);
      window.addEventListener('blur', blurred);
      window.addEventListener('resize', blurred);
      current = { el, close };
      const first = shown().findIndex((b) => b.getAttribute('aria-disabled') !== 'true');
      focusAt(first < 0 ? 0 : first);
      return current;
    }

    /** Below the anchor (above it when there is no room), or at the point; always inside the window. */
    function place(el, options) {
      const margin = 8;
      el.style.left = '0px'; el.style.top = '0px';
      const box = el.getBoundingClientRect();
      let left; let top;
      if (options.anchor) {
        const r = options.anchor.getBoundingClientRect();
        left = r.left; top = r.bottom + 2;
        if (top + box.height > window.innerHeight - margin) top = r.top - box.height - 2;
      } else { left = options.x || 0; top = options.y || 0; if (top + box.height > window.innerHeight - margin) top = top - box.height; }
      left = Math.max(margin, Math.min(window.innerWidth - margin - box.width, left));
      top = Math.max(margin, Math.min(window.innerHeight - margin - box.height, top));
      el.style.left = Math.round(left) + 'px';
      el.style.top = Math.round(top) + 'px';
    }

    /** The menu that is open, or null. */
    const openMenu = () => current;

    /**
     * <dm-menu-button>: a dm-button that opens a menu of `items` (an array, or a function called when it opens). The arrow
     * down opens it too.
     */
    class DmMenuButton extends basic.DmButton {
      connectedCallback() {
        super.connectedCallback();
        if (this.wired) return;
        this.wired = true;
        this.btn.setAttribute('aria-haspopup', this.hasAttribute('tabbed') ? 'dialog' : 'menu');
        this.btn.setAttribute('aria-expanded', 'false');
        let closedAt = 0;
        const show = () => {
          const list = typeof this.items === 'function' ? this.items() : (this.items || []);
          this.btn.setAttribute('aria-expanded', 'true');
          open({ items: list, anchor: this.btn, label: this.getAttribute('label') || '', find: this.getAttribute('find') || '', names: this.hasAttribute('names-only'), tabs: typeof this.tabs === 'function' ? this.tabs() : this.tabs || null, onClose: (/** @type {boolean} */ pressed) => { if (pressed) closedAt = performance.now(); if (this.btn) this.btn.setAttribute('aria-expanded', 'false'); } });
        };
        // A press on the button while its menu is open closes the menu (a press outside it); the click that follows must not
        // open it again. One closed with Escape or a choice opens at once.
        this.btn.addEventListener('click', () => { if (performance.now() - closedAt > 250) show(); });
        this.btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); show(); } });
      }
    }
    define('dm-menu-button', DmMenuButton);

    /**
     * Keep a toolbar on one line: the dm-buttons that do not fit are hidden, and `more` (a dm-menu-button at its end) lists
     * them, enabled and disabled as they are. Measures again when the toolbar changes size.
     * @param {HTMLElement} bar @param {any} more @returns {{update: () => void, disconnect: () => void}}
     */
    function overflow(bar, more) {
      const tools = () => /** @type {any[]} */ (Array.from(bar.querySelectorAll(':scope > dm-button')));
      // The children that may show only their icon (a group's menu button), and whether this toolbar made them so.
      const compact = () => /** @type {any[]} */ (Array.from(bar.querySelectorAll(':scope > [data-compact]')));
      function update() {
        const list = tools(); const held = list.find((b) => b.contains(document.activeElement));
        for (const b of list) b.hidden = false;
        for (const c of compact()) if (c.hasAttribute('data-compacted')) { c.removeAttribute('icon-only'); c.removeAttribute('data-compacted'); }
        more.hidden = true;
        if (!bar.clientWidth) return;
        const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
        const width = (el) => (el.hidden ? 0 : el.getBoundingClientRect().width);
        // What else stands in the bar and is never moved (a menu button at its start) takes its room first.
        const fixedWidth = () => Array.from(bar.children).filter((el) => el !== more && !list.includes(/** @type {any} */ (el)) && !(/** @type {any} */ (el)).hidden).reduce((sum, el) => sum + width(el) + gap, 0);
        let room = bar.clientWidth - fixedWidth();
        let used = list.reduce((sum, b, i) => sum + width(b) + (i ? gap : 0), 0);
        if (used <= room + 0.5) return;
        // First the groups show only their icons, then the buttons from the end go into Fler alternativ.
        const shrink = compact().filter((c) => !c.hasAttribute('icon-only') && c.getAttribute('data-compact') !== 'last');
        if (shrink.length) {
          for (const c of shrink) { c.setAttribute('icon-only', ''); c.setAttribute('data-compacted', ''); }
          room = bar.clientWidth - fixedWidth();
          if (used <= room + 0.5) return;
        }
        more.hidden = false;
        const reserve = width(more) + gap;
        const names = compact().filter((c) => !c.hasAttribute('icon-only'));
        if (names.length && list.length && width(list[0]) + reserve > room + 0.5) {
          for (const c of names) { c.setAttribute('icon-only', ''); c.setAttribute('data-compacted', ''); }
          room = bar.clientWidth - fixedWidth();
          if (used <= room + 0.5) { more.hidden = true; return; }
        }
        // The first tool is the bar's most used and stays, however narrow the bar (a finding of the course rebuilt through the GUI).
        for (let i = list.length - 1; i >= 1 && used + reserve > room + 0.5; i--) {
          used -= width(list[i]) + (i ? gap : 0);
          list[i].hidden = true;
        }
        // Nothing that could move: no Fler alternativ with nothing in it.
        if (!list.some((b) => b.hidden)) more.hidden = true;
        // A tool with the focus that went into Fler alternativ leaves it to the menu's button.
        if (held && held.hidden && !more.hidden) more.querySelector('button').focus({ preventScroll: true });
      }
      more.items = () => itemsOf(tools().filter((b) => b.hidden), { all: true });
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => update()) : null;
      if (ro) ro.observe(bar);
      return { update, disconnect: () => { if (ro) ro.disconnect(); } };
    }

    /**
     * Buttons as a menu's items: each dm-button an item that presses it (its tip, enabled and disabled as it is; a button with
     * `pressed` or `data-toggle` a ticked item, on while it is pressed or `active`), each dm-menu-button its own items in its place
     * between separators, and a hidden one left out unless `all`. An element with `data-menu-heading` is a heading over what follows it,
     * left out when nothing does; a dm-menu-button with `data-menu-one` is one item, which opens its own menu at `anchor` (X3), and in its
     * place its items where there is no anchor (the command palette). @param {Element[]} buttons @param {{all?: boolean, anchor?: Element}} [o]
     * @returns {MenuItem[]}
     */
    function itemsOf(buttons, o = {}) {
      /** @type {MenuItem[]} */
      const out = [];
      for (const b of /** @type {any[]} */ (buttons)) {
        if (!b || (b.hidden && !o.all)) continue;
        if (b.hasAttribute('data-menu-heading')) { while (out.length && out[out.length - 1].separator) out.pop(); out.push({ separator: true, label: b.getAttribute('data-menu-heading') || '' }); continue; }
        if (b.tagName === 'DM-MENU-BUTTON' && o.anchor && b.hasAttribute('data-menu-one')) {
          const label = b.getAttribute('label') || ''; const own = () => (typeof b.items === 'function' ? b.items() : b.items || []);
          out.push({ id: b.getAttribute('data-menu-one') || undefined, label: label + ' …', icon: b.getAttribute('icon') || undefined, tip: b.tipText || b.getAttribute('title') || undefined, onSelect: () => open({ items: own(), anchor: o.anchor, label }) });
          continue;
        }
        if (b.tagName === 'DM-MENU-BUTTON') {
          const sub = (typeof b.items === 'function' ? b.items() : (b.items || [])).filter(Boolean);
          if (!sub.length) continue;
          if (out.length && !out[out.length - 1].separator) out.push({ separator: true, label: '' });
          out.push(...sub, { separator: true, label: '' });
          continue;
        }
        const toggle = b.hasAttribute('pressed') || b.hasAttribute('data-toggle');
        const tip = b.tipText || b.getAttribute('title') || '';
        out.push({
          id: b.getAttribute('data-tool') || b.getAttribute('data-menu-id') || undefined, label: b.getAttribute('label') || '', icon: b.getAttribute('icon') || undefined,
          tip: tip && tip !== b.getAttribute('label') ? tip : undefined, checked: toggle ? b.getAttribute('pressed') === 'true' || b.hasAttribute('active') : undefined,
          disabled: !!((b.btn && b.btn.disabled) || b.hasAttribute('disabled')), danger: b.getAttribute('variant') === 'danger', onSelect: () => { if (b.btn) b.btn.click(); },
        });
      }
      while (out.length && out[out.length - 1].separator) out.pop();
      return out;
    }

    let popSeq = 0; /** The least room between a panel and the window's left edge, in pixels. */ const EDGE = 8;
    /**
     * A panel that a button opens and closes under itself (the top bar's activity and notices, F587 a): not modal, its content
     * live elements that the caller keeps up to date, so that it is right while it is open. The panel lies in the button's own
     * parent (positioned by `.dm-popover`); a press outside it or Escape closes it, and the focus goes back to the button after
     * Escape. The arrows move between its buttons.
     * @param {HTMLElement} trigger a button or a dm-button  @param {HTMLElement} panel  @param {{label?: string}} [o]
     * @returns {{open: () => void, close: (refocus?: boolean) => void, isOpen: () => boolean}}
     */
    function popover(trigger, panel, o = {}) {
      const btn = /** @type {HTMLElement} */ (/** @type {any} */ (trigger).btn || trigger);
      panel.classList.add('dm-popover');
      panel.setAttribute('role', 'dialog');
      if (o.label) panel.setAttribute('aria-label', o.label);
      if (!panel.id) panel.id = 'dm-popover-' + (++popSeq);
      panel.hidden = true;
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', panel.id);
      const focusables = () => /** @type {HTMLElement[]} */ (Array.from(panel.querySelectorAll('button')).filter((b) => !(/** @type {any} */ (b)).disabled && b.getClientRects().length));
      const outside = (e) => { const target = /** @type {Node} */ (e.target); if (!panel.contains(target) && !trigger.contains(target)) close(false); };
      const isOpen = () => !panel.hidden;
      function open() {
        if (isOpen()) return;
        if (current) current.close(false);
        panel.hidden = false;
        // Its right edge is the button's: under a button near the window's left edge it is moved in, so that its text is not cut.
        panel.style.right = ''; const left = panel.getBoundingClientRect().left; if (left < EDGE) panel.style.right = `${Math.floor(left - EDGE)}px`;
        btn.setAttribute('aria-expanded', 'true');
        document.addEventListener('pointerdown', outside, true);
        const first = focusables()[0];
        if (first) first.focus();
      }
      function close(refocus = true) {
        if (!isOpen()) return;
        panel.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', outside, true);
        if (refocus && btn.isConnected) btn.focus();
      }
      btn.addEventListener('click', () => { if (isOpen()) close(false); else open(); });
      // The Tab key goes on into the page: a panel left open over it could not be closed with Escape any more.
      const left = (/** @type {FocusEvent} */ e) => { const to = /** @type {Node|null} */ (e.relatedTarget); if (to && !panel.contains(to) && !trigger.contains(to)) close(false); };
      for (const el of [panel, trigger]) el.addEventListener('focusout', left);
      panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const list = focusables();
        if (!list.length) return;
        const i = list.indexOf(/** @type {HTMLElement} */ (document.activeElement));
        const n = list.length;
        list[((e.key === 'ArrowDown' ? i + 1 : (i < 0 ? n - 1 : i - 1)) % n + n) % n].focus();
        e.preventDefault();
      });
      return { open, close, isOpen };
    }

    return { open, overflow, itemsOf, popover, current: openMenu, DmMenuButton };
  });
})();
