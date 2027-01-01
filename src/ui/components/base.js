// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Shared helpers for the dm-* component library: a small DOM builder, a base element class with
 * event helpers, and safe custom-element registration. Components use light DOM (no shadow roots) so
 * that the design tokens and component stylesheet apply everywhere without duplication.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/base', ['ui/i18n', 'ui/typing'], (i18n, typing) => {
    /**
     * A day (2026-12-24), which Chromium breaks after its hyphens (P-2321). Every text drawn here holds it together: an element that is a day
     * and nothing else does not break, and in a longer text the day is a `dm-date` (base.css) in a `dm-dated` of its own, so that a flex row
     * still has one item. The text itself is unchanged, also when it is copied. A dm-* element gets its text as it is and draws it with `write`.
     */
    const DAY = /(?<![\w-])\d{4}-\d{2}-\d{2}(?![\w-])/; const PLAIN = new Set(['OPTION', 'TEXTAREA', 'TITLE', 'STYLE', 'SCRIPT', 'PRE', 'CODE']);
    const holdsDay = (/** @type {Element} */ el, /** @type {string} */ text) => text.length >= 10 && DAY.test(text) && !PLAIN.has(el.tagName) && !el.localName.includes('-');
    /** @param {string} text @returns {HTMLElement} */
    function dated(text) {
      const out = document.createElement('dm-dated'); let at = 0;
      for (const m of text.matchAll(new RegExp(DAY, 'g'))) {
        if (m.index > at) out.append(text.slice(at, m.index));
        const day = document.createElement('dm-date'); day.textContent = m[0]; out.append(day); at = m.index + 10;
      }
      if (at < text.length) out.append(text.slice(at));
      return out;
    }
    /** Put a text in an element instead of what it has, its days unbroken. @param {HTMLElement} el @param {any} value */
    function write(el, value) {
      const text = value === null || value === undefined ? '' : String(value);
      if (!holdsDay(el, text)) { el.textContent = text; return; }
      if (text.length === 10) { el.textContent = text; el.classList.add('dm-nowrap'); } else el.replaceChildren(dated(text));
    }

    /**
     * Build an element: `h('button', {class: 'x', onclick: fn, text: 'Spara'}, child, ...)`.
     * Children may be nodes, strings (text nodes), arrays, or null/false (skipped). Text is always
     * inserted as text nodes, never as HTML.
     * @param {string} tag
     * @param {Record<string, any>|null} [attrs]
     * @param {...any} children
     */
    function h(tag, attrs, ...children) {
      const el = document.createElement(tag); let said = /** @type {any} */ (null);
      if (attrs) {
        for (const [key, value] of Object.entries(attrs)) {
          if (value === null || value === undefined || value === false) continue;
          if (key === 'class') el.className = String(value);
          else if (key === 'text') said = value;
          else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
          else if (key === 'data' && typeof value === 'object') for (const [k, v] of Object.entries(value)) el.dataset[k] = String(v);
          else if (key === 'props' && typeof value === 'object') Object.assign(el, value);
          else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
          else if (key === 'href' && !safeHref(value)) continue;
          else if (value === true) el.setAttribute(key, '');
          else el.setAttribute(key, String(value));
        }
      }
      // Last, so that a class given does not take away the day's.
      if (said !== null) write(el, said);
      append(el, children);
      return el;
    }

    /** The schemes a link built here may have; an address with any other (javascript:, data:, vbscript:, file: …) gets no href. */
    const HREF_SCHEMES = ['http', 'https', 'mailto', 'tel', 'blob'];
    /**
     * Whether an address may be a link's href: relative (a path, a query or a fragment) or with one of HREF_SCHEMES. The browser
     * leaves out tabs and line breaks and leading control characters and spaces, and so does the check.
     * @param {any} value
     */
    function safeHref(value) {
      const s = String(value).replace(/^[\u0000-\u0020]+/, '').replace(/[\t\n\r]/g, '');
      const scheme = /^([^:/?#]*):/.exec(s);
      return !scheme || HREF_SCHEMES.includes(scheme[1].toLowerCase());
    }

    function append(parent, children) {
      for (const child of children) {
        if (child === null || child === undefined || child === false) continue;
        if (Array.isArray(child)) append(parent, child);
        else if (child instanceof Node) parent.appendChild(child);
        else { const text = String(child); parent.appendChild(holdsDay(parent, text) ? dated(text) : document.createTextNode(text)); }
      }
      return parent;
    }

    /** What keeps its focus when it is drawn anew: what is pressed or chosen from. A text field has its caret and is left alone, but for a text half typed (ui/typing). */
    const KEPT = 'button, summary, select, [role="tab"], input[type="checkbox"], input[type="radio"]';
    /** The control that had the focus and came back switched off (a button while its work goes on), until it is on again. @type {any} */
    let waiting = null;
    /** A press or a click elsewhere is a new place to be: nothing is taken back to the old one. */
    document.addEventListener('pointerdown', () => { waiting = null; pressed = null; }, true);
    document.addEventListener('keydown', (e) => { pressed = null; if (e.key === 'Tab') waiting = null; }, true);
    /**
     * The control pressed last, for a press whose answer leaves the focus nowhere whichever way the page is drawn anew after it (a
     * part moved to another place, a panel closed, the change set approved and its section gone): looked at soon after and after each
     * later redraw, until the person does something else. @type {{mark: any, el: any}|null}
     */
    let pressed = null; let landing = 0;
    /** The part of the page that is drawn anew around a control. @param {Element} el */
    const partOf = (el) => el.closest('.dm-pane-body, .dm-toolrow, .dm-shell main[tabindex], .dm-shell');
    document.addEventListener('click', (e) => {
      const el = e.target instanceof Element ? /** @type {any} */ (e.target.closest(KEPT)) : null; const part = el && el === document.activeElement ? partOf(el) : null;
      const mine = pressed = part ? { mark: markOf(part), el } : null;
      if (mine) for (const ms of [100, 400, 1500]) setTimeout(() => { if (pressed === mine) land(); }, ms);
    }, true);
    /** The focus put down again after a press, when it is nowhere and nothing lies over the page. */
    function land() {
      landing = 0; const at = document.activeElement;
      if (!pressed || !pressed.mark || (at && at !== document.body) || document.querySelector('dialog[open], .dm-menu')) return;
      const { el, mark } = pressed;
      if (el.isConnected && shows(el)) { if (!el.disabled) el.focus({ preventScroll: true }); return; }
      refocus(mark, true);
    }
    /** The work area given the focus in place of a control that went. @type {Element|null} */
    let parked = null;
    /** Whether the focus is nowhere the person has put it: on nothing, or on the work area that took it over from a control that went. */
    const nowhere = () => !document.activeElement || document.activeElement === document.body || document.activeElement === parked;
    /** The work area holds the focus until the control it came from is back. @param {Element|null} [main] */
    function park(main) {
      const area = /** @type {HTMLElement|null} */ (main || document.querySelector('.dm-center'));
      if (area) { parked = area; area.focus({ preventScroll: true }); }
    }
    /** A control's words. Its icon comes a moment after it, with line breaks of its own, which are no part of them. @param {Element} el */
    const wordsOf = (el) => `${el.getAttribute('aria-label') || ''}|${(el.textContent || '').replace(/\s+/g, ' ').trim()}`;
    /** Whether a control can take the focus where it stands: what lies in a folded part has a place but is not shown. @param {any} el */
    const shows = (el) => el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility({ visibilityProperty: true }));
    /** The controls that show in a part of the page, in order. @param {Element} parent @returns {any[]} */
    const controls = (parent) => Array.from(parent.querySelectorAll(KEPT)).filter((/** @type {any} */ el) => !el.disabled && shows(el));
    /**
     * What tells the control with the focus from the others in a part of the page: its data attributes, else its words, and its
     * place among those alike. @param {Element} parent @returns {any} null when the focus is not on such a control there
     */
    function markOf(parent) {
      const at = document.activeElement;
      if (!at || at === document.body || at === parent || !parent.contains(at) || !at.matches(KEPT)) return null;
      const own = at.closest('dm-button, dm-menu-button'); const host = own && own !== parent && parent.contains(own) ? own : at;
      const data = host.getAttributeNames().filter((n) => n.startsWith('data-') && n !== 'data-tip');
      const sel = host.localName + data.map((n) => `[${n}="${CSS.escape(host.getAttribute(n) || '')}"]`).join('');
      const words = data.length ? '' : wordsOf(host);
      const mark = { parent, sel, words, i: 0, loose: '', at: parent.closest('main[tabindex]') ? 0 : controls(parent).indexOf(at) };
      mark.i = alike(mark).indexOf(host);
      // One of a kind by the names of its attributes is known also when their values change (the storey's button in Bearbeta).
      const loose = host.localName + data.map((n) => `[${n}]`).join('');
      if (data.length && parent.querySelectorAll(loose).length === 1) mark.loose = loose;
      return mark;
    }
    const alike = (mark) => Array.from(mark.parent.querySelectorAll(mark.sel)).filter((el) => !mark.words || wordsOf(el) === mark.words);
    /** The focus back on the control marked, now that it is drawn anew; one that is switched off is waited for. @param {any} mark */
    function refocus(mark, last = false) {
      waiting = null;
      if (!nowhere()) return;
      // Its whole part of the page is gone (Ändringar as its steps are approved): the work area has the focus.
      if (!mark.parent.isConnected) { waiting = mark; const main = /** @type {HTMLElement|null} */ (document.querySelector('.dm-shell main[tabindex]')); if (main) { parked = main; main.focus({ preventScroll: true }); } return; }
      const list = alike(mark); const like = list.length || !mark.loose ? [] : mark.parent.querySelectorAll(mark.loose);
      const host = list[mark.i] || list[0] || (like.length === 1 ? like[0] : null);
      const found = /** @type {any} */ (host && /^dm-(menu-)?button$/.test(host.localName) ? host.querySelector('button') : host); const el = found && shows(found) ? found : null;
      // Gone with its page: the work area has the focus, as after the skip link. In a panel beside it the panel may have a better
      // place of its own (the chosen row); after a press that nobody answered so (`last`), the control that took its place has it,
      // or the last one. The control itself gets it if it comes back.
      if (!el) {
        waiting = mark; const main = /** @type {HTMLElement|null} */ (mark.parent.closest('main[tabindex]')); const list = main || !last ? [] : controls(mark.parent);
        for (const next of [main, list[Math.min(Math.max(mark.at, 0), list.length - 1)], last ? document.querySelector('.dm-shell main[tabindex]') : null]) {
          if (next && nowhere()) { parked = next; /** @type {any} */ (next).focus({ preventScroll: true }); if (document.activeElement === next) return; }
        }
        return;
      }
      if (!el.disabled) { el.focus({ preventScroll: true }); return; }
      waiting = mark; const own = el.closest('dm-button'); if (own && own.stepAside) { own.back = true; own.stepAside(); }
      // Off for good after its press, outside a toolbar (Lägg på, once nothing is marked any more): the control nearest it has the focus.
      if (!last || !nowhere() || (own && own.loading)) return;
      const all = Array.from(mark.parent.querySelectorAll(KEPT)); const i = all.indexOf(el); const can = (/** @type {any} */ x) => !x.disabled && shows(x);
      const next = /** @type {any} */ (all.slice(i + 1).find(can) || all.slice(0, Math.max(i, 0)).reverse().find(can)); if (next) { parked = next; next.focus({ preventScroll: true }); }
    }
    /**
     * The control with the focus, before a menu takes it: what is given back puts the focus on it again, or, when its part of the page
     * was drawn anew meanwhile, on the one that took its place (the storey's button, as the plan was drawn behind its open menu).
     * @returns {() => void}
     */
    function comeBack() {
      const el = /** @type {HTMLElement|null} */ (document.activeElement); const part = el && (el.closest('dialog') || partOf(el)); const mark = part ? markOf(part) : null;
      return () => { if (el && el.isConnected) el.focus(); if (mark && document.activeElement === document.body) refocus(mark, true); };
    }
    /** Replace all children. A button, a tab or a choice that had the focus and is there again keeps it (B-168); in the work area the focus else goes to the area. */
    function replace(parent, ...children) {
      let mark = markOf(parent) || (waiting && nowhere() && (parent.contains(waiting.parent) || waiting.parent.contains(parent) || !waiting.parent.isConnected) ? waiting : null);
      const typed = typing.hold(parent);
      parent.replaceChildren(); append(parent, children);
      // The page was drawn into a new element while the control waited (Öppna federerad, as its models come in): it is looked for here.
      if (mark && !mark.parent.isConnected && parent.isConnected && (mark.words || mark.sel.includes('[')) && mark.words !== '|') { const here = Object.assign({}, mark, { parent }); if (alike(here).length) mark = here; }
      if (mark) refocus(mark);
      if (typed) typed();
      if (pressed && !landing && document.activeElement === document.body) landing = setTimeout(land, 60);
      return parent;
    }

    /**
     * Draw a part anew that takes its own kept nodes out and in again (a view bar with the view's tools): a node loses the focus as it
     * is moved, before replace could see it. @param {Element} parent @param {() => void} draw
     */
    function keepFocus(parent, draw) {
      const at = /** @type {any} */ (document.activeElement);
      const held = !!at && at !== parent && parent.contains(at); const mark = held ? markOf(parent) : null;
      draw();
      if (held && at.isConnected && nowhere()) at.focus({ preventScroll: true });
      if (mark && nowhere()) refocus(mark);
    }

    /**
     * What the keyboard goes to in a list with its buttons at the foot (dm-row-stuck) is scrolled whole into view: the browsers do not
     * reckon with the row over it, and Firefox leaves what shows by an edge. A press never moves what is under the pointer.
     */
    let held = false;
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'dragend']) document.addEventListener(type, () => { held = type === 'pointerdown'; }, true);
    document.addEventListener('focusin', (e) => {
      const el = /** @type {any} */ (e.target); if (held || !el || !el.closest) return;
      const row = Array.from((el.closest(':has(> .dm-row-stuck)') || document.createElement('p')).children).find((x) => x.matches('.dm-row-stuck')); if (!row || row.contains(el)) return;
      let box = row.parentElement; while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
      if (!box) return;
      const r = el.getBoundingClientRect(); const top = box.getBoundingClientRect().top; const under = !!(row.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING); const foot = Math.min(under ? row.getBoundingClientRect().top : Infinity, top + box.clientHeight);
      // One taller than the room keeps its top in view.
      if (r.top < top || r.bottom - r.top > foot - top) box.scrollTop += Math.floor(r.top - top); else if (r.bottom > foot) box.scrollTop += Math.ceil(r.bottom - foot);
    });

    /** What is written and not yet added or saved, by key, while the app is open: another tab or another object does not lose it. @type {Map<string, string>} */
    const unsent = new Map();
    /** A field that holds what was typed in it before, else what is saved. @param {string} key @param {any} el @param {string} [saved] @returns {any} the field */
    function keepText(key, el, saved = '') {
      el.value = unsent.has(key) ? unsent.get(key) : saved;
      const note = () => { if (el.value === saved) unsent.delete(key); else unsent.set(key, el.value); };
      el.addEventListener('input', note); el.addEventListener('change', note); el._remembered = true;
      return el;
    }
    /** Added or saved: nothing is kept for these. @param {...string} keys */
    const forgetText = (...keys) => { for (const k of keys) unsent.delete(k); };

    class DmElement extends HTMLElement {
      /** Dispatch a bubbling, composed custom event. */
      emit(name, detail) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
      }
      /** Attribute value with fallback. */
      attr(name, fallback = '') { const v = this.getAttribute(name); return v === null ? fallback : v; }
      /** Reflect a boolean attribute. */
      setFlag(name, on) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); }
      hasFlag(name) { return this.hasAttribute(name); }
    }

    /** Register a custom element once (test pages may load the library twice). */
    function define(name, cls) { if (!customElements.get(name)) customElements.define(name, cls); }

    let seq = 0;
    /** Unique id for label/control association. */
    function uid(prefix = 'dm') { return `${prefix}-${++seq}`; }

    /**
     * An IFC name (GrossFootPrintArea, Pset_WallCommon) as parts it may break between, so that it wraps in a narrow panel instead of
     * lying over its value (P-42); its text is unchanged. @param {string} name @returns {Array<string|HTMLElement>}
     */
    function breakable(name) {
      return String(name === null || name === undefined ? '' : name).split(/(?<=[a-zåäö0-9])(?=[A-ZÅÄÖ])|(?<=[_./])/).flatMap((part, i) => (i ? [h('wbr'), part] : [part]));
    }
    /**
     * Names that begin alike, such as the layers of one model, as elements that in a narrow panel are cut in what they share and keep what
     * tells them apart (G520); the text is unchanged. @param {string[]} names @returns {HTMLElement[]}
     */
    function apart(names) {
      let n = names.length > 1 ? names[0].length : 0;
      for (const name of names) { let i = 0; while (i < n && i < name.length && name[i] === names[0][i]) i++; n = i; }
      // Only whole words are shared.
      const shared = (/^.*[\s_./-]/.exec((names[0] || '').slice(0, n)) || [''])[0].length;
      return names.map((name) => h('span', { class: 'dm-apart' }, shared ? h('span', { text: name.slice(0, shared) }) : null, h('span', { text: name.slice(shared) })));
    }
    return { h, write, append, replace, nowhere, park, comeBack, keepFocus, keepText, forgetText, breakable, apart, DmElement, define, uid, safeHref, t: i18n.t, i18n };
  });
})();
