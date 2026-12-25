// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a person is in the middle of when a part of the page is drawn anew (ui/base `replace`):
 * - a text half typed stays in its field, with the caret, when something else than the field draws it again (a late answer, a
 *   calculation that is ready). It counts when the field is left, as it would have;
 * - a button pressed straight from a field: leaving the field takes its value, which may draw the button anew between the press and
 *   the release, and the browser then makes no click of the two. The same button, when there is only one of its kind, gets it;
 * - the next field, gone to with Tab or a press: leaving the first one may draw it anew before it has the focus, and what is written
 *   then would go nowhere. The same field gets the focus.
 * Neither goes over to another thing's form: a part that shows one thing at a time (an issue, an element, a dataset) says which in
 * `data-item`, on itself or on its form; where nothing says it, the headings the field stands under must be the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/typing', [], () => {
    const TEXT = 'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="number"], input[type="email"], input[type="url"], input[type="tel"], input[type="password"]';
    /** How far (pixels) the pointer may move between a press and its release and still be a click. */
    const STILL = 6;
    /** Fields of numbers, which are changed on the spot and stay the place one works in. */
    const NUMBER = 'input[type="number"], input[inputmode="decimal"], input[inputmode="numeric"]';
    /**
     * The field being typed in: its text as last taken in (`was`), and as it was when the person last did something with it other than
     * type (`settled`); `stay` in a field just gone to, and after Enter or an arrow in a field of
     * numbers, which takes the number in and leaves the person there.
     */
    let at = /** @type {{el: any, was: string, settled: string, scope: string, about: string, stay: boolean}|null} */ (null);
    /** What is shown (the mode and the dataset; the element of a model): a text never goes over to another one's form. */
    const shown = /** @type {Map<string, () => string>} */ (new Map());
    const scope = () => Array.from(shown.values(), (f) => f()).join('|');
    const HEADS = 'h1, h2, h3, h4, h5, h6, legend, summary, dm-collapsible[heading]';
    /** What a field belongs to: the things named by `data-item` around it, or else the headings it stands under, without their counts. @param {Element} el */
    function aboutOf(el) {
      const items = []; for (let e = el.closest('[data-item]'); e; e = e.parentElement && e.parentElement.closest('[data-item]')) items.push(e.getAttribute('data-item'));
      if (items.length) return 'item:' + items.join('/');
      const heads = Array.from((el.closest('dialog, [role="dialog"], aside, main') || document.body).querySelectorAll(HEADS)); const out = []; let level = 7;
      for (let i = heads.length - 1; i >= 0 && level > 1; i--) {
        const x = heads[i]; const n = /^h\d$/.test(x.localName) ? Number(x.localName[1]) : 6.5;
        if (n >= level && n !== 6.5) continue;
        if (!(x.compareDocumentPosition(el) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY))) continue;
        // A section's heading, and one in a section, is only for what is in that section.
        const around = n === 6.5 ? (x.localName === 'dm-collapsible' ? x : x.parentElement) : x.closest('dm-collapsible, details, fieldset');
        if (around && !around.contains(el)) continue;
        if (x.localName === 'summary' && x.closest('dm-collapsible')) continue;
        out.push(String((x.localName === 'dm-collapsible' ? x.getAttribute('heading') : x.textContent) || '').replace(/\s*\([\d\s.,]+\)/g, '').trim());
        if (n < 6.5) level = n;
      }
      return 'under:' + out.join('/');
    }
    const begin = (el, was) => { at = { el, was, settled: was, scope: scope(), about: aboutOf(el), stay: !at || at.el !== el || at.stay }; };
    let soon = 0;
    /** What is drawn in the same moment is meant by the person; a moment later it is not. */
    const moment = () => { const now = at; if (!now) return; const about = aboutOf(now.el); now.settled = now.el.value; clearTimeout(soon);
      // A heading that follows what is typed under it (a name) is still the same thing's.
      soon = window.setTimeout(() => { now.settled = now.was; if (about === now.about && now.el.isConnected) now.about = aboutOf(now.el); }, 0); };
    document.addEventListener('focusin', (e) => { const el = /** @type {any} */ (e.target); if (el && el.matches && el.matches(TEXT)) { if (!at || at.el !== el) begin(el, el.value); } else at = null; }, true);
    document.addEventListener('change', (e) => { if (at && at.el === e.target) begin(at.el, at.el.value); }, true);
    // What a field draws of its own accord while it is typed in (a word made into a chip at its comma) is meant.
    for (const type of ['input', 'paste', 'drop']) document.addEventListener(type, (e) => { if (at && at.el === e.target) { at.stay = false; moment(); } }, true);
    // Enter sends or takes in, Esc lets go, and a press elsewhere is a new thing: what they draw is meant, and nothing is put back.
    document.addEventListener('keydown', (e) => {
      if (!at || at.el !== e.target) return;
      at.stay = /^(Enter|ArrowUp|ArrowDown)$/.test(e.key) && at.el.matches(NUMBER);
      // A shortcut (undo, another view) draws in the same moment.
      if (e.key === 'Enter' || e.key === 'Escape') { clearTimeout(soon); at.settled = at.el.value; } else if (e.ctrlKey || e.metaKey) moment();
    }, true);
    document.addEventListener('pointerdown', (e) => { if (at && at.el !== e.target) { clearTimeout(soon); at.settled = at.el.value; } }, true);

    /** An element known by its data attributes and its words, not by its place. @param {Element} el @param {string[]} words attributes */
    function keyOf(el, words) {
      const names = el.getAttributeNames().filter((n) => (n.startsWith('data-') && n !== 'data-tip') || words.includes(n));
      return el.localName + names.map((n) => `[${n}="${CSS.escape(el.getAttribute(n) || '')}"]`).join('');
    }
    /** Fields taken out of the page while they had the focus. @type {WeakSet<Element>} */
    const gone = new WeakSet();
    const FIELD = ['label', 'name', 'placeholder', 'aria-label', 'type'];
    const list = (/** @type {ParentNode} */ parent, /** @type {string} */ key) => /** @type {any[]} */ (Array.from(parent.querySelectorAll(key)));

    // ---- a text that was refused
    /**
     * Fields that still show a text they would not take, with why; `kept` is what the field shows when it is drawn anew, for that is what
     * holds. @type {Map<any, {el: any, text: string, kept: string, error: string, later: string, scope: string, dropped: boolean}>}
     */
    const refused = new Map();
    /**
     * A field has refused its text and says why: both stand there also when the form is drawn anew.
     * @param {any} el the dm-input, with its error @param {string} kept @param {string} [later] what is said in the field drawn anew
     * @returns {{el: any, dropped: boolean}} the field where the text stands now, and whether the person has let it go or written another
     */
    function refuse(el, kept, later = '') { const r = { el, text: String(el.value), kept, error: el.error, later: later || el.error, scope: scope(), dropped: false }; const before = refused.get(el); if (before) before.dropped = true; refused.set(el, r); return r; }
    // Esc lets the text go.
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && refused.size) { const el = /** @type {any} */ (e.target); const host = el && el.closest ? el.closest('dm-input') : null; const r = refused.get(host); if (r) { r.dropped = true; refused.delete(host); } } }, true);
    /** The refused texts in a part about to be drawn anew. @param {Element} parent @returns {(() => void)|null} puts them back */
    function holdRefused(parent) {
      // The one typed in may be refused first as it is taken out of the page, when some browsers say change of it.
      const now = at && at.el === document.activeElement && parent.contains(at.el) ? at.el.closest('dm-input') : null;
      for (const [el, r] of refused) if (!el.isConnected || el.error !== r.error || el.value !== r.text) { if (el.isConnected) r.dropped = true; refused.delete(el); }
      const found = Array.from(new Set([...refused.keys(), now])).filter((el) => el && el !== parent && parent.contains(el)).map((el) => {
        const key = keyOf(el, FIELD); const about = aboutOf(el); const its = () => list(parent, key).filter((x) => aboutOf(x) === about); const alike = its(); return { el, its, n: alike.length, i: alike.indexOf(el) };
      });
      return !found.length ? null : () => {
        for (const f of found) {
          const r = refused.get(f.el); if (!r || f.el.isConnected) continue;
          refused.delete(f.el); const again = f.its(); const x = again.length === f.n ? again[f.i] : null;
          if (!x || r.scope !== scope() || (x.error && x.error !== r.later) || (x.value !== r.kept && x.value !== r.text)) continue;
          x.value = r.text; x.error = r.later; r.error = r.later; r.el = x; refused.set(x, r);
        }
      };
    }

    /**
     * Before a part is drawn anew: remembers a text half typed in it, and those refused. @param {Element} parent
     * @returns {(() => void)|null} puts them back where the same field is there again with the text it had before; null when there are none
     */
    function hold(parent) {
      const told = holdRefused(parent); const typed = holdTyped(parent);
      return !told ? typed : () => { told(); if (typed) typed(); };
    }
    /** The text half typed. @param {Element} parent */
    function holdTyped(parent) {
      const el = document.activeElement; const now = at;
      if (!now || now.el !== el || el === parent || !parent.contains(el)) return null;
      // Taken out of the page is not left: some browsers say blur of it.
      const { was } = now; const { value, selectionStart, selectionEnd } = now.el; const old = now.el; gone.add(old);
      const back = () => {
        if (!old.isConnected) return;
        gone.delete(old);
        // The field itself put in again (a panel's own search) is the same one, whatever is shown beside it.
        if (!document.activeElement || document.activeElement === document.body) { old.focus({ preventScroll: true }); if (selectionStart !== null) old.setSelectionRange(selectionStart, selectionEnd); }
      };
      const same = now.scope === scope(); const taken = value === now.settled || value === was;
      if (!same || (taken && !now.stay)) return back;
      const own = now.el.closest('dm-input'); const host = own && own !== parent && parent.contains(own) ? own : now.el;
      const key = keyOf(host, FIELD); const its = () => list(parent, key).filter((x) => aboutOf(x) === now.about); const alike = its(); const i = alike.indexOf(host);
      // Another thing's already, by its heading or its name: the text was for the one before.
      if (i < 0) return back;
      return () => {
        back(); if (old.isConnected) return;
        const again = its(); const x = again.length === alike.length && again[i] ? again[i].control || again[i] : null;
        if (!x || !x.isConnected || x.disabled) return;
        if (taken) {
          // Taken in: the number stands as it is written now, and the next arrow or digit goes to the same field.
          if (document.activeElement && document.activeElement !== document.body) return;
          x.focus({ preventScroll: true }); at = { el: x, was: x.value, settled: x.value, scope: now.scope, about: now.about, stay: true };
          if (selectionStart !== null) { if (value && selectionStart === 0 && selectionEnd === value.length) x.select(); else x.setSelectionRange(x.value.length, x.value.length); }
          return;
        }
        if (x.value !== was && x.value !== value) return;
        // Refused already, as it was taken out: it is not said again when the field is left.
        const before = refused.has(x.closest('dm-input')) ? value : was;
        x.focus({ preventScroll: true }); x.value = value; at = { el: x, was: before, settled: before, scope: now.scope, about: now.about, stay: false };
        if (selectionStart !== null) x.setSelectionRange(selectionStart, selectionEnd);
        // The browser says nothing of a text put there by code: said here when the field is left without more typed in it.
        let said = false; x.addEventListener('change', () => { said = true; });
        x.addEventListener('blur', () => { if (!said && !gone.has(x) && x.isConnected && x.value !== before) x.dispatchEvent(new Event('change', { bubbles: true })); }, { once: true });
      };
    }

    // ---- the next field, drawn anew as the one before is left
    const PLACES = 'input, select, textarea, button, a[href], summary, [tabindex]';
    const OWN = 'dm-input, dm-select, dm-switch, dm-button';
    const seen = (/** @type {any} */ el) => !el.disabled && el.type !== 'hidden' && el.tabIndex >= 0 && el.getClientRects().length > 0;
    /** The focus is on its way from the field typed in to this place. @param {any} el @param {boolean} tab */
    function goingTo(el, tab) {
      const host = el.closest(OWN) || el; const key = keyOf(host, FIELD.concat('icon')); const about = aboutOf(host);
      const its = () => list(document, key).filter((x) => x.isConnected && aboutOf(x) === about); const alike = its(); const i = alike.indexOf(host); const where = scope();
      setTimeout(() => {
        if (el.isConnected || where !== scope() || (document.activeElement && document.activeElement !== document.body)) return;
        const again = its(); const x = again.length === alike.length && again[i] ? again[i].control || (again[i].matches('dm-button') ? again[i].querySelector('button') : again[i]) : null;
        if (!x || x.disabled) return;
        x.focus({ preventScroll: true });
        if (x.matches(TEXT) && x.type !== 'number' && x.type !== 'email') { if (tab) x.select(); else x.setSelectionRange(x.value.length, x.value.length); } else if (tab && x.matches(TEXT)) x.select();
      }, 0);
    }
    const typedIn = () => at && document.activeElement === at.el && at.el.value !== at.was;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey || !typedIn()) return;
      const el = /** @type {any} */ (at).el; const all = list(el.closest('dialog') || document, PLACES).filter((x) => x === el || seen(x)); const next = all[all.indexOf(el) + (e.shiftKey ? -1 : 1)];
      if (next) goingTo(next, true);
    }, true);
    document.addEventListener('mousedown', (e) => {
      const el = /** @type {any} */ (e.target); const field = e.button === 0 && typedIn() && el && el.closest ? el.closest('input, select, textarea') || (el.closest('label') || {}).control : null;
      if (field && field !== /** @type {any} */ (at).el && !field.disabled) goingTo(field, false);
    }, true);

    // ---- a press that leaves a field
    let press = /** @type {{el: Element, key: string, words: string, x: number, y: number, scope: string, about: string}|null} */ (null);
    const wordsOf = (/** @type {Element} */ el) => `${el.getAttribute('aria-label') || ''}|${el.textContent}`;
    const same = (/** @type {{key: string, words: string, about: string}} */ p) => list(document, p.key).filter((el) => wordsOf(el) === p.words && aboutOf(el) === p.about);
    /** A tick or a switch pressed, by itself or by its words. @param {Element} el */
    const ticked = (el) => { const x = /** @type {any} */ (el.closest('label') || {}).control || el; return x.matches('input[type="checkbox"], input[type="radio"]') ? x : null; };
    document.addEventListener('mousedown', (e) => {
      press = null; const el = /** @type {any} */ (e.target); const button = e.button === 0 && at && document.activeElement === at.el && at.el.value !== at.was && el && el.closest ? el.closest('button') || ticked(el) : null;
      if (!button || button.disabled) return;
      const host = button.closest('dm-button, dm-switch') || (button.localName === 'input' && button.closest('label')) || button; const p = { el: button, key: keyOf(host, ['label', 'icon']), words: wordsOf(host), x: e.clientX, y: e.clientY, scope: scope(), about: aboutOf(host) };
      if (same(p).length === 1) press = p;
    }, true);
    document.addEventListener('mouseup', (e) => {
      const p = press; press = null;
      if (!p || p.el.isConnected || p.scope !== scope() || Math.hypot(e.clientX - p.x, e.clientY - p.y) > STILL) return;
      let hit = /** @type {any} */ (null); const see = (/** @type {Event} */ c) => { hit = c.target; };
      document.addEventListener('click', see, true);
      setTimeout(() => {
        document.removeEventListener('click', see, true);
        const now = same(p); const button = now.length === 1 ? (now[0].matches('button, input') ? now[0] : now[0].querySelector('button, input')) : null;
        if (!button || button.disabled || button.contains(hit)) return;
        button.focus({ preventScroll: true }); button.click();
      }, 0);
    }, true);

    /** What is shown, as a text, told by the part that shows it; null when it is gone. @param {string} name @param {(() => string)|null} f */
    function within(name, f) { if (f) shown.set(name, f); else shown.delete(name); }
    return { hold, within, refuse };
  });
})();
