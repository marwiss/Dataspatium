// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Overlays: modal dialogs (confirm, prompt, custom) built on <dialog>, toasts and a non-modal floating panel.
 * Usage:
 *   const ok = await dialog.confirm('Ta bort datamängden?', {danger: true});
 *   const name = await dialog.prompt('Nytt namn', {value: 'Befolkning'});
 *   const result = await dialog.open({title, body: node, actions: [{label, variant, value}]});
 *   toast.show('Sparat', {kind: 'ok'});
 *   const panel = floating({onClose}); panel.update({title, meta, body: [nodes], actions: [buttons]});
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /* loaded only: ui/fields */
  D.define('ui/overlays', ['ui/base', 'ui/icons', 'ui/basic', 'ui/careful', 'ui/fields'], (base, icons, basic, careful) => {
    const { h, t, write, replace, uid } = base;

    /**
     * The first field of a dialog's body that can be written in or chosen from, as it stands when the dialog opens: none that is
     * hidden, locked or below what is seen, so that the text above it is not scrolled away.
     * @param {HTMLElement} body @returns {HTMLElement|null}
     */
    function firstField(body) {
      const end = body.getBoundingClientRect().bottom;
      for (const el of /** @type {NodeListOf<any>} */ (body.querySelectorAll('input, select, textarea'))) {
        if (el.disabled || el.readOnly || el.closest('[hidden], details:not([open])') || !el.getClientRects().length || el.getBoundingClientRect().top >= end) continue;
        return el.type === 'radio' && el.name ? body.querySelector(`input[type="radio"][name="${CSS.escape(el.name)}"]:checked`) || el : el;
      }
      return null;
    }

    /** The browser gives the focus back to what opened a dialog; when that has left the page meanwhile, the workspace takes it instead of nothing. */
    function keepPlace() {
      if ((document.activeElement && document.activeElement !== document.body) || document.querySelector('dialog[open]')) return;
      base.park();
    }

    /**
     * A body given as a function receives `done(value)`, which closes the dialog with that value (choices made
     * inside the body, such as a list of languages). An action's `check` that answers false, or a promise of false, keeps the dialog open.
     * A `careful` dialog, one whose yes hands something out or lets something be done for the person, is named by the list in ui/careful and starts on its no, also when it has fields: an Enter or a
     * space on its way when the dialog came up is never a yes.
     * A `still` dialog, one whose body folds out or is searched, stands with its top where it is when the body is at its tallest, so nothing moves under the pointer: it grows downwards only.
     * @param {{careful?: string, title?: string, body?: Node|string|((done: (value?: any) => void) => Node), actions?: Array<{label: string, variant?: string, value?: any, primary?: boolean, close?: boolean, attrs?: Record<string, string>, check?: () => boolean|Promise<boolean>}>, size?: string, still?: boolean, closable?: boolean, help?: string}} options
     * @returns {Promise<any>} resolves with the chosen action's value (undefined when dismissed)
     */
    function open(options) {
      if (options.careful && !careful.has(options.careful)) throw new Error('ui/careful has no question ' + options.careful);
      return new Promise((resolve) => {
        // Every dialog has its own title id, so that a dialog opened from another one is announced by its own title.
        const titleId = uid('dm-dialog-title');
        const dlg = /** @type {HTMLDialogElement} */ (h('dialog', { class: 'dm-dialog', 'data-size': options.size || 'md', 'data-careful': options.careful || null, 'aria-labelledby': titleId }));
        let settled = false; let checking = false;
        const finish = (value) => { if (settled) return; settled = true; const back = !!container && dlg.contains(container); if (back) document.body.appendChild(container); dlg.close(); dlg.remove(); keepPlace(); if (back) placeToasts(); resolve(value); };
        const actions = options.actions || [{ label: t('common.ok'), variant: 'primary', value: true }];
        const actionEls = actions.map((a) => basic.button({ title: a.title, label: a.label, variant: a.variant || 'default', ...(a.attrs || {}), onClick: () => {
          if (!a.check) { finish(a.value); return; }
          // Pressed twice, the answer waited for is asked for once; one that fails says why, and the dialog is still there.
          if (checking) return;
          const errors = () => /** @type {HTMLElement[]} */ (Array.from(dlg.querySelectorAll('[role="alert"]:not(:empty), .dm-error:not(:empty)'))); const before = new Map(errors().map((el) => [el, el.textContent]));
          checking = true; const failed = (/** @type {any} */ err) => { checking = false; D.log('dialog', err); show(String((err && err.message) || err), { kind: 'error' }); };
          const answered = (/** @type {any} */ v) => { checking = false; if (v) { finish(a.value); return; }
            // What is wrong is said in the body: seen also when that is below the fold of a long form, and before an error that stood there already.
            const list = errors(); const said = list.find((el) => before.get(el) !== el.textContent) || list[0]; if (said) said.scrollIntoView({ block: 'nearest' }); };
          try { const ok = /** @type {any} */ (a.check()); if (ok && typeof ok.then === 'function') ok.then(answered).catch(failed); else answered(ok); } catch (err) { failed(err); }
        } }));
        dlg.append(
          h('div', { class: 'dm-dialog-head' },
            // Named by the menu item that opened it: without the item's dots.
            h('h2', { id: titleId, text: String(options.title || '').replace(/(\S)…$/, '$1') }),
            h('div', { class: 'dm-row' },
              // `help: 'doc#section'` adds a button that opens the handbook (ui/help) at that section.
              // The handbook is the group 'help' (src/boot.js), loaded on this click; the mobile page has neither.
              options.help && (D.has('ui/help') || (D.groups && D.groups.has('help'))) ? basic.button({ label: t('help.open'), icon: 'circle-help', 'icon-only': true, variant: 'ghost', class: 'dm-dialog-help', onClick: () => D.ensure(['help'], () => { const help = D.require('ui/help'); return help.open(help.parseRef(options.help)); }).catch((err) => console.error(err)) }) : null,
              options.closable === false ? null : basic.button({ label: t('common.close'), icon: 'x', 'icon-only': true, variant: 'ghost', class: 'dm-dialog-close', onClick: () => leave() }))),
          h('div', { class: 'dm-dialog-body' }, (typeof options.body === 'function' ? options.body(finish) : options.body) || null),
          h('div', { class: 'dm-dialog-actions' }, actionEls),
        );
        dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (options.closable !== false) leave(); });
        // A browser closes a dialog on the second Escape in a row whatever the first one was answered, so the key is taken before that.
        dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && options.closable !== false && unsaved()) { e.preventDefault(); leave(); } });
        /** The longer texts the person has written in, with what stood there before (G3). @type {Map<any, string>} */
        const texts = new Map();
        const note = (/** @type {any} */ el, /** @type {string} */ before) => { if (el.localName === 'textarea' && !texts.has(el)) texts.set(el, before); };
        dlg.addEventListener('beforeinput', (e) => { const el = /** @type {any} */ (e.target); note(el, String(el.value || '')); }); dlg.addEventListener('input', (e) => note(e.target, ''));
        /** The one that would be lost if the dialog closed: not one left empty or as it was, nor one the app remembers (ui/base keepText). */
        const unsaved = () => Array.from(texts.keys()).find((el) => el.isConnected && !el.readOnly && el.value.trim() && el.value !== texts.get(el) && !(el.closest('dm-input') || {})._remembered);
        let asking = false;
        /** The cross or Escape: asks first when a longer text would be lost. */
        function leave() {
          const el = unsaved(); if (!el) { finish(undefined); return; }
          if (asking) return; asking = true;
          void open({ title: t('dialog.unsaved'), size: 'sm', actions: [{ label: t('common.close'), value: true }, { label: t('dialog.unsaved.stay'), variant: 'primary', value: false, primary: true }] })
            .then((gone) => { asking = false; if (gone) finish(undefined); else if (!settled && el.isConnected) el.focus(); });
        }
        // A press beside the dialog closes it, but not a text marked with the mouse and let go outside, and not once something is written.
        let began = /** @type {any} */ (dlg); let written = false;
        dlg.addEventListener('pointerdown', (e) => { began = e.target; });
        dlg.addEventListener('input', () => { written = true; });
        dlg.addEventListener('click', (e) => { if (e.target === dlg && began === dlg && !written && options.closable !== false) finish(undefined); });
        // A dialog closed in any other way still settles its promise.
        dlg.addEventListener('close', () => finish(undefined));
        document.body.appendChild(dlg);
        dlg.showModal();
        if (options.still) { dlg.style.setProperty('--dm-dialog-rest', (dlg.offsetHeight - /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-body')).offsetHeight) + 'px'); dlg.setAttribute('data-still', ''); }
        // What was just said, as why a form opens again, lies over the dialog and not behind its backdrop.
        if (container && container.childElementCount) { dlg.appendChild(container); placeToasts(); follow(); }
        const field = firstField(/** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-body')));
        // A field beside a careful question is not where it starts: the yes and the no are what is asked.
        if (field && !options.careful) { field.focus({ preventScroll: true }); return; }
        // Without a field the main button, but never one that takes something away: then the next one, or Stäng.
        const safe = (i) => actions[i].variant !== 'danger';
        const primary = actionEls.find((_, i) => safe(i) && (actions[i].primary || actions[i].variant === 'primary'));
        const no = options.careful ? actionEls.find((_, i) => !actions[i].value && !actions[i].primary) || /** @type {any} */ (dlg.querySelector('.dm-dialog-close')) : null;
        const button = no || primary || actionEls.find((_, i) => safe(i)) || /** @type {any} */ (dlg.querySelector('.dm-dialog-close'));
        if (button) button.focus();
      });
    }

    /**
     * @param {string} message
     * @param {{title?: string, okLabel?: string, cancelLabel?: string, danger?: boolean, careful?: string}} [opts]
     * @returns {Promise<boolean>}
     */
    async function confirm(message, opts = {}) {
      const result = await open({
        title: opts.title || t('dialog.confirm.title'), careful: opts.careful,
        // Each line of the question is a paragraph of its own.
        body: h('div', { class: 'dm-stack-xs' }, String(message).split(/\n+/).map((line) => h('p', { text: line }))),
        actions: [
          { label: opts.cancelLabel || t('common.cancel'), value: false },
          { label: opts.okLabel || t('common.ok'), variant: opts.danger ? 'danger' : 'primary', value: true, primary: true, ...(opts.check ? { check: opts.check } : {}) },
        ],
      });
      return result === true;
    }

    /**
     * @param {string} label
     * @param {{title?: string, value?: string, placeholder?: string, okLabel?: string, required?: boolean}} [opts] required: an empty answer keeps the dialog open and says so
     * @returns {Promise<string|null>}
     */
    async function prompt(label, opts = {}) {
      const input = /** @type {any} */ (h('dm-input', { label, placeholder: opts.placeholder || '', value: opts.value || '' }));
      const p = open({
        title: opts.title || t('dialog.prompt.title'),
        body: input,
        actions: [{ label: t('common.cancel'), value: null }, { label: opts.okLabel || t('common.ok'), variant: 'primary', value: 'ok', primary: true, check: () => { const ok = !opts.required || !!String(input.value || '').trim(); input.error = ok ? '' : t('field.err.required'); if (!ok) input.focus(); return ok; } }],
      });
      setTimeout(() => { input.focus(); input.select(); }, 0);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const dlg = input.closest('dialog'); dlg?.querySelector('.dm-dialog-actions dm-button[variant="primary"] button')?.click(); } });
      const result = await p;
      return result === 'ok' ? input.value : null;
    }

    /**
     * Asks for the passphrase of the saved keys, hidden while it is written; null when the person closes the dialog. A new one
     * (`fresh`, api/secrets isNew) is written twice, since a slip of the finger would lock the keys for good. Enter goes on to the second
     * field and then presses OK. What is written is kept nowhere: the fields are emptied when the dialog closes.
     * @param {string} title @param {{fresh?: boolean, least?: number}} [opts] @returns {Promise<string|null>}
     */
    async function passphrase(title, opts = {}) {
      const field = (/** @type {string} */ label, /** @type {string} */ help, /** @type {string} */ attr) => /** @type {any} */ (h('dm-input', { type: 'password', label, help, autocomplete: 'off', [attr]: '' }));
      const first = field(t('api.key.passphrase'), t(opts.fresh ? 'api.key.passphrase.help.new' : 'api.key.passphrase.help'), 'data-passphrase');
      const again = opts.fresh ? field(t('api.key.passphrase.again'), '', 'data-passphrase-again') : null;
      const check = () => {
        const short = !!again && String(first.value || '').length < (opts.least || 6); const other = !!again && !short && again.value !== first.value;
        first.error = short ? t('api.err.passphrase.short') : ''; if (again) again.error = other ? t('api.err.passphrase.differ') : '';
        if (short) first.focus(); else if (other) again.focus();
        return !short && !other;
      };
      const p = open({ title, body: h('div', { class: 'dm-stack-sm' }, first, again), actions: [{ label: t('common.cancel'), value: null }, { label: t('common.ok'), variant: 'primary', value: 'ok', primary: true, check }] });
      setTimeout(() => first.focus(), 0);
      for (const el of [first, again]) if (el) el.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (el === first && again && !again.value) { again.focus(); return; }
        const dlg = el.closest('dialog'); const ok = dlg && dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"] button'); if (ok) ok.click();
      });
      const result = await p; const value = String(first.value || '');
      first.value = ''; if (again) again.value = '';
      return result === 'ok' ? value : null;
    }

    /**
     * Runs something that may take a while: past `after` ms (a second) a dialog shows how far it has come, with Avbryt. `run` gets a
     * signal and tells its share, 0 to 1, or in words what is waited for when nobody knows the share (`say`). @template T
     * @param {{title: string, label: string, after?: number}} options @param {(signal: AbortSignal, onProgress: (share: number) => void, say: (text: string) => void) => Promise<T>} run
     * @returns {Promise<T|undefined>} what `run` gave; undefined when it was stopped
     */
    async function waiting(options, run) {
      const stop = new AbortController(); let over = false; let close = /** @type {any} */ (null);
      const bar = /** @type {any} */ (h('dm-progress', { value: '0', label: options.label, 'data-waiting': '' })); const line = h('p', { text: options.label });
      const timer = setTimeout(() => {
        open({ title: options.title, size: 'sm', body: (done) => { close = done; return h('div', { class: 'dm-stack-sm' }, line, bar); }, actions: [{ label: t('common.cancel'), value: null }] })
          .then(() => { if (!over) stop.abort(); });
      }, options.after === undefined ? 1000 : options.after);
      try {
        return await run(stop.signal, (share) => bar.setAttribute('value', String(Math.round(share * 100))), (text) => { line.textContent = text; bar.setAttribute('indeterminate', ''); });
      } catch (err) {
        if (stop.signal.aborted) return undefined;
        throw err;
      } finally { over = true; clearTimeout(timer); if (close) close(); }
    }

    // ---- toasts ----
    let container = null;
    /** The shell whose inspector the toasts follow. @type {Element|null} */ let watched = null;
    /** Fields and lines at a view's foot that the toasts stand over. @type {Set<Element>} */ const feet = new Set();
    /** @type {ResizeObserver|null} */ let feetSizes = null;
    /** The least room beside a sheet that a toast is put in, in pixels. */
    const TOAST_ROOM = 280;
    const ICONS = { info: 'info', ok: 'circle-check', warn: 'triangle-alert', error: 'circle-alert' };
    /**
     * @param {string} text
     * @param {{kind?: 'info'|'ok'|'warn'|'error', timeout?: number, reminder?: boolean, action?: {label: string, onClick: Function}}} [opts] reminder: one that
     *   goes when the person takes a drawing tool (`clearReminders`); its text stands in the log.
     */
    /**
     * The toasts stand left of the open inspector and of the floating panel, so that they never cover the buttons there (a press
     * on Ändra under a toast went to the toast, B-168), and left of the inspector as a sheet where a toast has room there (P-42);
     * on a phone, whose sheet fills the window, at the edge. Where the floating panel leaves too little room beside it they stand over
     * it (P-1247), and nowhere are they wider than the room there is. Placed again when the inspector opens or closes.
     */
    function placeToasts() {
      if (!container) return;
      container.style.translate = '';
      // Over the lines at the view's foot that say what a tool wants next (above), as far as they show; their text may reach up over the view.
      // What a dock has scrolled away above itself is not in sight and moves nothing.
      const tops = Array.from(feet).filter((el) => el.isConnected && el.getClientRects().length).flatMap((el) => [el.getBoundingClientRect().top, (el.firstElementChild || el).getBoundingClientRect().top + el.scrollTop]);
      const floating = document.querySelector('body > .dm-floating'); const panel = floating && floating.getClientRects().length ? floating.getBoundingClientRect() : null;
      const over = !!panel && panel.left < TOAST_ROOM;
      if (panel && over) tops.push(panel.top);
      container.style.bottom = tops.length ? `calc(${Math.round(innerHeight - Math.min(...tops))}px + var(--dm-s-4))` : '';
      const right = document.querySelector('.dm-shell:is([data-right="open"], [data-right="sheet"]) > .dm-right');
      const sheet = !!right && getComputedStyle(right).position === 'absolute';
      const inspector = right && !(sheet && innerWidth - right.getBoundingClientRect().width < TOAST_ROOM) ? right : null;
      const w = Math.max(inspector ? inspector.getBoundingClientRect().width : 0, panel && !over ? innerWidth - panel.left : 0);
      container.style.right = w > 0 ? `calc(${Math.round(w)}px + var(--dm-s-4))` : '';
      container.style.maxWidth = '';
      const used = w + besideLeft(w);
      if (used > 0) container.style.maxWidth = `min(${getComputedStyle(container).maxWidth}, calc(${Math.round(innerWidth - used)}px - 2 * var(--dm-s-4)))`;
      offButtons();
    }
    /** The object panel while it is seen, as a sheet over the view or as the column beside it (P-3357: an open inspector moved an error over its rows). @returns {Element|null} */
    function leftPanel() { const el = document.querySelector('.dm-shell:is([data-left="open"], [data-left="sheet"]) > .dm-left'); return el && el.getClientRects().length && (/** @type {Element} */ (el.parentElement).getAttribute('data-left') === 'sheet') === (getComputedStyle(el).position === 'absolute') ? el : null; }
    /** How far from the left edge the messages begin: right of the object panel, where they have room there. @param {number} taken what is taken at the right edge */
    function besideLeft(taken) { const el = leftPanel(); const w = el ? el.getBoundingClientRect().width : 0; return innerWidth - w - taken < TOAST_ROOM ? 0 : w; }
    /** The receipts of what was sent, which stand in the page and are read there (P-3141). */ const RECEIPTS = '[data-cde-done], [data-github-propose-done]';
    /** How near a button a message may come, in pixels, and how far it is moved at a time to be off them. */ const CLEAR = 4; const RISE = 24;
    /**
     * The messages lie over no button, field or receipt of the work area, and over no row of the object panel (G1: an error stands until it is closed) (P-2516: a page's button at its right edge took no press while one lay there):
     * where they do they move to its left edge, else up along either edge to the first free place, never right of where they began: the inspector lies there.
     * Over a dialog they lie over none of its buttons and fields either, beside it if need be.
     * Where no place is free they give way (P-2346: a reminder took the press of the choice between two tabs): every message is folded to its
     * first line, and where that is not enough the reminders go, then the plain receipts, the newest of them once it has stood long enough to be read (stand).
     * What goes stands in the log. A warning, an error and a message with a
     * button of its own (Undo) are never taken away unread: they stay, folded, and open under the pointer and the focus.
     */
    function offButtons() {
      const dlg = container && container.closest('dialog'); const shell = document.querySelector('.dm-shell'); const center = dlg || (shell && shell.querySelector(':scope > .dm-center'));
      if (!container || !(dlg || container.parentNode === document.body) || !container.childElementCount || !center || container.matches(':hover') || container.contains(document.activeElement)) return;
      const kept = container.hasAttribute('data-over') ? container.style.translate : null; container.removeAttribute('data-over'); container.style.translate = kept === null ? container.style.translate : '';
      container.removeAttribute('data-folded');
      const now = container.getBoundingClientRect(); const room = dlg ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth } : center.getBoundingClientRect(); const panel = dlg ? null : leftPanel(); const over = panel && panel.getBoundingClientRect(); if (!now.width || !room.width) return;
      const PRESSED = 'button, a[href], input, select, textarea, summary, '; const boxes = (/** @type {Element} */ el, /** @type {string} */ which) => Array.from(el.querySelectorAll(which)).filter((x) => !container.contains(x)).map((x) => x.getBoundingClientRect());
      const shown = boxes(center, PRESSED + RECEIPTS).filter((b) => b.right > Math.max(room.left, over ? over.right : 0) && b.left < room.right).concat(panel ? boxes(panel, PRESSED + '[data-part="main"]') : [])
        .filter((b) => b.width > 0 && b.height > 0 && b.bottom > room.top && b.top < room.bottom);
      const free = (/** @type {number} */ x, /** @type {number} */ y, size = now) => !shown.some((b) => x - CLEAR < b.right && b.left < x + size.width + CLEAR && y - CLEAR < b.bottom && b.top < y + size.height + CLEAR);
      if (free(now.left, now.top)) return;
      const settle = () => {
        container.style.translate = ''; const home = container.getBoundingClientRect(); const gap = innerWidth - home.right > 0 ? Math.min(16, innerWidth - home.right) : 16; const sides = [home.left, Math.max(room.left, dlg ? 0 : besideLeft(innerWidth - home.right)) + gap].filter((x, i) => !i || x + home.width <= Math.min(room.right, home.right + 1));
        for (let y = dlg ? Math.max(home.top, innerHeight - home.height - gap) : home.top; y >= room.top; y -= RISE) for (const x of sides) if (free(x, y, home)) { if (x !== home.left || y !== home.top) container.style.translate = `${Math.round(x - home.left)}px ${Math.round(y - home.top)}px`; return true; }
        return false;
      };
      const fits = () => { container.removeAttribute('data-folded'); if (settle()) return true; container.setAttribute('data-folded', ''); return settle(); };
      if (fits() || (giveWay('[data-reminder]') && fits())) return;
      const plain = '[data-passing]:is([data-kind="ok"], [data-kind="info"])'; const last = Array.from(container.querySelectorAll(plain)).pop(); const young = !!last && performance.now() - (shownAt.get(last) || 0) < READ;
      // The one that was told last stands at once; those before it do not make it wait.
      if (giveWay(plain, young ? last : null) && fits()) return;
      if (young && !stand(room, shown, kept) && giveWay(plain)) fits();
    }
    /** How long a receipt stands where no place is free, in milliseconds; how near it the pointer comes before it moves away, in pixels. */ const READ = 2000; const NEAR = 48;
    /** When each message was shown. @type {WeakMap<Element, number>} */ const shownAt = new WeakMap(); /** @type {{x: number, y: number}|null} */ let pointer = null;
    /** Whether the person is at a place: the pointer is there or close by, or the field or button with the focus is. @param {{left: number, top: number, right: number, bottom: number}} a */
    function atHand(a) {
      const f = document.activeElement; const b = f && f.matches('button, a[href], input, select, textarea, summary') ? f.getBoundingClientRect() : null;
      return (!!pointer && pointer.x > a.left - NEAR && pointer.x < a.right + NEAR && pointer.y > a.top - NEAR && pointer.y < a.bottom + NEAR) || (!!b && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
    }
    /**
     * Where no place is free, the place for a receipt while it is read: over the fewest buttons and never where the person is. A press goes through
     * it to the button under it, and it moves when the pointer or the focus comes near.
     * @param {{left: number, top: number, right: number, bottom: number}} room @param {DOMRect[]} shown the buttons and fields @param {string|null} kept where it stands already @returns {boolean} whether there was one
     */
    function stand(room, shown, kept) {
      container.style.translate = ''; const home = container.getBoundingClientRect(); const lefts = [home.left, Math.max(room.left, besideLeft(innerWidth - home.right)) + 16].filter((x, i) => !i || x + home.width <= Math.min(room.right, home.right + 1));
      const at = (/** @type {number} */ x, /** @type {number} */ y) => ({ left: x, top: y, right: x + home.width, bottom: y + home.height });
      if (kept !== null) { container.style.translate = kept; if (!atHand(container.getBoundingClientRect())) { container.setAttribute('data-over', ''); return true; } container.style.translate = ''; }
      let best = null; let fewest = Infinity;
      for (let y = home.top; y >= room.top; y -= RISE) for (const x of lefts) { const a = at(x, y); if (atHand(a)) continue; const n = shown.filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).length; if (n < fewest) { fewest = n; best = a; } }
      if (!best) return false;
      container.style.translate = `${Math.round(best.left - home.left)}px ${Math.round(best.top - home.top)}px`; container.setAttribute('data-over', ''); return true;
    }
    const comes = () => { if (container && container.hasAttribute('data-over') && atHand(container.getBoundingClientRect())) offButtons(); };
    for (const type of ['pointermove', 'pointerdown']) addEventListener(type, (e) => { pointer = { x: /** @type {PointerEvent} */ (e).clientX, y: /** @type {PointerEvent} */ (e).clientY }; comes(); }, { capture: true, passive: true });
    addEventListener('focusin', comes, true);
    /** Takes away the messages of a kind that find no free place; the log is told of each. @param {string} which @param {Element|null} [but] one that stays @returns {boolean} whether any went */
    function giveWay(which, but = null) {
      const gone = Array.from(container.querySelectorAll('.dm-toast')).filter((el) => el !== but && el.matches(which));
      for (const el of gone) { el.remove(); if (keeper) keeper(el.querySelector('.dm-toast-text').textContent, el.dataset.kind); }
      return gone.length > 0;
    }
    /** @type {((text: string, kind: string) => void)|null} */ let keeper = null;
    /** Who writes down a message that had to give way (the shell's log). @param {((text: string, kind: string) => void)|null} fn @returns {((text: string, kind: string) => void)|null} who did before */
    function keptBy(fn) { const before = keeper; keeper = fn; return before; }
    /** While messages stand, the page under them may be drawn anew, scrolled or another: they are held off its buttons then too. */
    let looking = false; /** @type {MutationObserver|null} */ let watch = null;
    function follow() {
      const phone = document.querySelector('.dm-m'); const shell = document.querySelector('.dm-shell') || (phone && phone.parentElement); const dlg = container && container.closest('dialog'); if (!shell || typeof MutationObserver !== 'function') return;
      // The shell and the dialog that are there now, also when an earlier one was watched and has left the page.
      const both = () => { for (const el of [shell, dlg]) if (el && watch) watch.observe(el, { childList: true, subtree: true }); };
      if (looking) { both(); return; } looking = true; let waits = 0; let again = false;
      // Off what was drawn or scrolled there in the next frame, so that a press at once does not go to the message (P-2617); then at most ten times a second.
      const look = () => {
        if (waits) { again = true; return; } again = false;
        waits = window.setTimeout(() => { waits = 0; if (again) look(); }, 100);
        requestAnimationFrame(() => { if (container && container.childElementCount) { offButtons(); offFields(); } else stop(); });
      };
      const seen = watch = new MutationObserver(look); const stop = () => { looking = false; watch = null; seen.disconnect(); removeEventListener('scroll', look, true); removeEventListener('resize', look); };
      both(); addEventListener('scroll', look, true); addEventListener('resize', look);
    }
    /** Keeps the toasts over an element at the foot of a view while it shows (a tool's options in the narrow layout, P-42). @param {Element} el */
    function above(el) {
      for (const old of feet) if (!old.isConnected && old !== el) { feet.delete(old); if (feetSizes) feetSizes.unobserve(old); }
      feet.add(el);
      if (!feetSizes && typeof ResizeObserver === 'function') feetSizes = new ResizeObserver(placeToasts);
      if (feetSizes) feetSizes.observe(el);
    }
    /** The elements given to `above` in a view that is taken down are let go of: each knows of its view, and through it of all that was drawn there (P-3177). @param {Element} view */
    function past(view) { for (const old of feet) if (!old.isConnected || view.contains(old)) { feet.delete(old); if (feetSizes) feetSizes.unobserve(old); } }
    /** Whether an element stands in sight: in the window and in every box it is scrolled in. @param {Element|null|undefined} el */
    function inSight(el) {
      if (!el || !el.isConnected || !el.getClientRects().length) return false;
      const a = el.getBoundingClientRect(); let top = 0; let foot = innerHeight; let left = 0; let right = innerWidth;
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) { const style = getComputedStyle(up); if (style.overflow !== 'visible') { const b = up.getBoundingClientRect(); top = Math.max(top, b.top); foot = Math.min(foot, b.bottom); left = Math.max(left, b.left); right = Math.min(right, b.right); } if (style.position === 'fixed') break; }
      return a.top >= top - 1 && a.top + Math.min(a.height, 24) <= foot + 1 && a.right > left && a.left < right;
    }
    /** @param {any} text @param {any} [opts] `seenIn`: the receipt that may say the same; in sight it is enough, and nothing is shown */
    function show(text, opts = {}) {
      if (opts.seenIn && String(opts.seenIn.textContent).includes(String(text)) && inSight(opts.seenIn)) return null;
      if (!container) { container = h('div', { class: 'dm-toasts', role: 'status', 'aria-live': 'polite' }); }
      // Over a modal dialog, whose backdrop would hide them and which alone can be pressed: the toasts stand in it while it is open.
      const home = Array.from(document.querySelectorAll('dialog.dm-dialog')).filter((d) => /** @type {HTMLDialogElement} */ (d).open).pop() || document.body;
      if (container.parentNode !== home) home.appendChild(container);
      container.removeAttribute('data-foot');
      const shell = document.querySelector('.dm-shell');
      if (shell && watched !== shell && typeof MutationObserver === 'function') { watched = shell; new MutationObserver(placeToasts).observe(shell, { attributes: true, attributeFilter: ['data-left', 'data-right'] }); shell.addEventListener('transitionend', (e) => { if (e.target === leftPanel()) placeToasts(); }); }
      const kind = opts.kind || 'info';
      const el = h('div', { class: 'dm-toast', 'data-kind': kind, 'data-reminder': opts.reminder ? '' : null, 'data-passing': kind === 'error' || opts.action ? null : '' },
        icons.icon(ICONS[kind] || 'info', 16),
        h('div', { class: 'dm-toast-text', text }),
        opts.action ? basic.button({ title: opts.action.title, label: opts.action.label, size: 'sm', onClick: () => { opts.action.onClick(); el.remove(); } }) : null,
        basic.button({ label: t('common.close'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: () => el.remove() }));
      // The same words twice, as of two plans opened after one another, are said once: the later takes the earlier's place.
      for (const was of Array.from(container.querySelectorAll('[data-passing]'))) if (was.getAttribute('data-kind') === kind && (was.querySelector('.dm-toast-text') || was).textContent === String(text)) was.remove();
      container.appendChild(el); shownAt.set(el, performance.now());
      placeToasts(); follow(); if (container.hasAttribute('data-over')) setTimeout(() => { if (el.isConnected) offButtons(); }, READ + 20);
      // What the message speaks of stays in sight: over it, the messages go to the window's foot (the phone's form, J175).
      if (opts.clearOf) { const a = container.getBoundingClientRect(); const b = opts.clearOf.getBoundingClientRect(); container.toggleAttribute('data-foot', a.top < b.bottom && b.top < a.bottom); } else offFields();
      const timeout = opts.timeout === undefined ? 4500 : opts.timeout;
      if (kind === 'error') fewErrors(el); else if (timeout > 0) lasts(el, opts.action ? Math.max(timeout, WITH_BUTTON) : timeout);
      return el;
    }
    /** How long a message with a button of its own stands at least, in milliseconds; how many errors stand at once (G1). */ const WITH_BUTTON = 10000; const ERRORS = 3;
    /** Takes a message away when its time is out; the time stands still while the pointer or the focus is on it (WCAG 2.2.1). @param {HTMLElement} el @param {number} left milliseconds */
    function lasts(el, left) {
      let timer = 0; let since = 0;
      const run = () => { if (timer || el.matches(':hover') || el.contains(document.activeElement)) return; since = performance.now(); timer = window.setTimeout(() => el.remove(), left); };
      const hold = () => { if (!timer) return; clearTimeout(timer); timer = 0; left = Math.max(0, left - (performance.now() - since)); };
      for (const type of ['pointerenter', 'focusin']) el.addEventListener(type, hold);
      for (const type of ['pointerleave', 'focusout']) el.addEventListener(type, () => setTimeout(run, 0));
      run();
    }
    /** An error stands until it is closed: the same one is said once, and of more than three the oldest goes to the log. @param {HTMLElement} el the one just shown */
    function fewErrors(el) {
      const words = (/** @type {Element} */ x) => x.querySelector('.dm-toast-text').textContent; const all = Array.from(container.querySelectorAll('.dm-toast[data-kind="error"]'));
      for (const x of all) if (x !== el && words(x) === words(el)) x.remove();
      for (const x of all.filter((y) => y.isConnected).slice(0, -ERRORS)) { x.remove(); if (keeper) keeper(words(x), 'error'); }
    }

    /**
     * On the phone, whose messages stand under the head: where they lie on fields or buttons they go to the window's foot, or back, to where they cover
     * fewer (P-2091). At an end of the page what lies there cannot be scrolled clear of them, so there they stand at the other end; anywhere else a
     * scroll brings it out (G1: a message can stand long). While something is written they stay up, over the keyboard, unless they would lie on it.
     */
    function offFields() {
      const main = container && container.childElementCount && document.querySelector('.dm-m-main'); if (!main || !main.getClientRects().length || container.closest('dialog')) return;
      const box = () => container.getBoundingClientRect(); const was = container.hasAttribute('data-foot');
      const covered = (/** @type {boolean} */ foot) => { container.toggleAttribute('data-foot', foot); const a = box(); return Array.from(main.querySelectorAll('input, textarea, select, button, summary, a[href]')).filter((x) => { const b = x.getBoundingClientRect(); return b.width > 0 && a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right; }); };
      const at = document.activeElement;
      if (at && main.contains(at) && at.matches('input:not([type="checkbox"], [type="radio"]), textarea')) { container.toggleAttribute('data-foot', covered(false).includes(at)); return; }
      const here = covered(was).length; if (!here) return;
      const page = document.documentElement; const reach = box().height + 100; const below = page.scrollHeight - innerHeight - window.scrollY;
      const foot = below + window.scrollY < 2 || (below >= reach && window.scrollY >= reach) ? (covered(!was).length < here ? !was : was) : window.scrollY <= below;
      container.toggleAttribute('data-foot', foot);
    }
    /** On the phone a new screen has other buttons where the messages stand: their place is chosen anew. */
    function placeAnew() { if (!container || !container.childElementCount) return; container.removeAttribute('data-foot'); offFields(); }
    /** Takes the messages away that only tell; an error, and one with a button of its own, stands its time (the phone's fields, J157). */
    function clearPassing() { if (container) for (const el of container.querySelectorAll('[data-passing]')) el.remove(); }
    /** Takes the reminders away: they lay over the plan where the person draws (B-168). */
    function clearReminders() { if (container) for (const el of container.querySelectorAll('[data-reminder]')) el.remove(); }

    // ---- floating panel ----
    /**
     * The log opens at the window's foot, where a floating panel stands: the panel stands over it while it is open, so that neither
     * covers the other's buttons (K36). @param {HTMLElement} el the panel @returns {() => void} stops following the log
     */
    function overLog(el) {
      const drawer = document.querySelector('.dm-shell > .dm-drawer');
      if (!drawer || typeof ResizeObserver !== 'function') return () => {};
      const sizes = new ResizeObserver(() => {
        const up = drawer.getClientRects().length ? Math.max(0, Math.round(innerHeight - drawer.getBoundingClientRect().top)) : 0;
        el.style.bottom = up ? `calc(${up}px + var(--dm-s-4))` : '';
        el.style.maxHeight = up ? `min(70vh, var(--dm-floating-max-h), calc(100vh - ${up}px - 2 * var(--dm-s-4)))` : '';
        placeToasts();
      });
      sizes.observe(drawer);
      return () => sizes.disconnect();
    }
    /**
     * Non-modal panel docked at the bottom right (the beginner's course). The page stays usable behind it,
     * and the panel can be collapsed to its header.
     * @param {{label?: string, collapseLabel?: string, expandLabel?: string, onClose?: Function}} [options]
     * @returns {{el: HTMLElement, update: (content: {title?: string, meta?: string, body?: Array<Node|string>, actions?: Node[]}) => void, collapse: (on: boolean) => void, collapsed: () => boolean, focus: () => void, close: () => void}}
     */
    function floating(options = {}) {
      // Every floating panel has its own title id: the course and the AI assistant can be open at once.
      const titleId = uid('dm-floating-title');
      const titleEl = h('h2', { class: 'dm-floating-title', id: titleId, tabindex: '-1' });
      const metaEl = h('span', { class: 'dm-floating-meta' });
      const body = h('div', { class: 'dm-floating-body' });
      const actions = h('div', { class: 'dm-floating-actions' });
      let collapsed = false; let closed = false;
      const collapseLabel = options.collapseLabel || t('floating.collapse');
      const toggle = basic.button({ label: collapseLabel, icon: 'chevron-down', 'icon-only': true, variant: 'ghost', size: 'sm', onClick: () => collapse(!collapsed) });
      const el = h('section', { class: 'dm-floating', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleId },
        h('div', { class: 'dm-floating-head' },
          h('div', { class: 'dm-floating-titles' }, metaEl, titleEl),
          toggle,
          basic.button({ label: t('common.close'), icon: 'x', 'icon-only': true, variant: 'ghost', size: 'sm', onClick: () => close() })),
        body, actions);
      function update(content) {
        const at = document.activeElement;
        const hadFocus = (!!content.body && body.contains(at)) || (!!content.actions && actions.contains(at));
        if (content.title !== undefined) write(titleEl, content.title);
        if (content.meta !== undefined) write(metaEl, content.meta);
        if (content.body) replace(body, content.body);
        if (content.actions) replace(actions, content.actions);
        // The next step is read from its title; the button that led there was drawn anew.
        if (hadFocus) titleEl.focus();
      }
      function collapse(on) {
        collapsed = !!on;
        el.toggleAttribute('data-collapsed', collapsed);
        toggle.setAttribute('icon', collapsed ? 'chevron-up' : 'chevron-down');
        toggle.setAttribute('label', collapsed ? (options.expandLabel || t('floating.expand')) : collapseLabel);
      }
      function close() { if (closed) return; closed = true; unfollow(); el.remove(); if (options.onClose) options.onClose(); }
      document.body.appendChild(el); const unfollow = overLog(el);
      return { el, update, collapse, collapsed: () => collapsed, focus: () => titleEl.focus(), close };
    }

    /**
     * What a press asked for did not go: in the log, and in a toast where it was pressed. A question about the network answered no, and
     * what the person stopped, are only logged; so is what has been told already, or still stands there (a save tried again and again). `plain` on the
     * error is an answer in the app's own words, such as why two files are not joined: shown without "something went wrong".
     * @param {{log: (text: string, kind: string) => void}|null} to the shell, or null for the console @param {any} err an error, or its text @param {string} [who] a word before it, such as the engine's
     */
    function failed(to, err, who) {
      const text = (who ? who + ': ' : '') + String((err && err.message) || err);
      if (to) to.log(text, 'error'); else D.log('ui', err);
      if (err && (['ConsentError', 'AbortError'].includes(err.name) || err.kind === 'aborted' || err.told)) return;
      const said = err && err.plain ? text : t('common.error') + ': ' + text;
      if (!container || !Array.from(container.querySelectorAll('.dm-toast-text')).some((el) => el.textContent === said || el.textContent === text)) show(said, { kind: 'error' });
    }

    return { dialog: { open, confirm, prompt, passphrase, waiting }, toast: { show, above, past, over: () => Array.from(feet), placeAnew, clearReminders, clearPassing, keptBy }, floating, failed };
  });
})();
