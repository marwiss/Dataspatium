// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person with a pointer, for the walks tests/gang-*.test.js: tests/person's app put where it is seen, and everything pressed at its
 * place on the screen, by the name it shows. What lies under something else, outside the window or switched off is not pressed, and
 * the error says what was in the way. Each step is told in the log with what the screen says.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/gang', ['tests/person', 'tests/a11y'], (person, a11y) => {
    const { waitFor, wait } = person;
    const squash = (/** @type {any} */ s) => String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
    const say = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: GANG | ' + squash(text).slice(0, 1500));
    /** The text a button, a tab, a switch or a menu's item shows, else the name it is read by. @param {any} el */
    const nameOf = (el) => squash(el.querySelector && el.querySelector('.dm-menu-label') ? el.querySelector('.dm-menu-label').textContent : el.textContent) || squash(el.getAttribute('aria-label')) || squash(el.labels && el.labels[0] ? el.labels[0].textContent : '') || squash(el.getAttribute('data-tip')) || squash(el.getAttribute('title'));
    const PRESS = 'button, summary, a[href], [role="tab"], [role="menuitem"], [role="switch"], [role="option"], [role="treeitem"], .dm-menu-item, label:has(input[type="checkbox"]), label:has(input[type="radio"]), input[type="checkbox"], input[type="radio"], [data-part="main"]';
    /** @returns {Promise<any>} tests/person's person with the pointer */
    async function start() {
      // The sections folded as they are at first: what an earlier test in the browser left folded or open is not this person's.
      const folds = D.require('ui/tree').asAtFirst(); let p = /** @type {any} */ (null); try { p = await person.start(); } catch (e) { folds(); throw e; }
      // Nothing goes to the network, though the test page has said yes to everything: what would is refused and told.
      // With ?python=1 the pinned files of Python come from their own addresses, as in the other runs with Python.
      const python = new URLSearchParams(location.search).get('python') === '1'; const pinned = (/** @type {string} */ url) => python && /^https:\/\/(cdn\.jsdelivr\.net\/pyodide|files\.pythonhosted\.org|ifcopenshell\.github\.io)\//.test(url);
      const stopped = /** @type {string[]} */ ([]); const real = globalThis.fetch;
      globalThis.fetch = /** @type {any} */ ((/** @type {any} */ input, /** @type {any} */ init) => { const url = String((input && input.url) || input); if (/^(https?|wss?):/i.test(url) && !url.startsWith(location.origin + '/') && !pinned(url)) { stopped.push(url); say('NETWORK refused: ' + url); return Promise.reject(new TypeError('no network in this walk')); } return real(input, init); });
      // An error stands until it is closed, and is kept off the rows of the app it was told in only: one left here would lie over those of the next test's app.
      const leaveFirst = p.leave; p.leave = async () => { for (const m of Array.from(document.querySelectorAll('.dm-toasts > .dm-toast'))) { const cross = Array.from(m.querySelectorAll('button')).pop(); if (cross) cross.click(); } globalThis.fetch = real; folds(); return leaveFirst(); };
      p.root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:50; background:var(--dm-bg, #fff);`;
      window.dispatchEvent(new Event('resize')); await wait(50);
      const top = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open]')).pop() || null);
      /** What is on the screen and can be used: a menu that is open first, else the dialog on top, else the app. */
      const scopes = () => { const menus = Array.from(document.querySelectorAll('.dm-menu')).filter((x) => x.getClientRects().length); const toasts = Array.from(document.querySelectorAll('.dm-toasts, .dm-toast')); return menus.concat(top() ? [top()] : [p.root], toasts); };
      const shown = (/** @type {any} */ el) => !!el && el.isConnected && a11y.exposed(el) && Array.from(el.getClientRects()).some((/** @type {any} */ r) => r.width > 0 && r.height > 0);
      const state = (/** @type {string} */ side) => p.shell.el.getAttribute('data-' + side);
      /** Shows or hides a side panel by its button in the top bar, as a person does in a narrow window, where it is a sheet over the view. @param {'left'|'right'} side @returns {boolean} */
      const turn = (side) => {
        const b = p.shell.panelToggles[side] && p.shell.panelToggles[side].querySelector('button'); const r = b && b.getBoundingClientRect(); const hit = r && r.width && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!hit || !b.contains(hit)) return false; b.click(); say(`${state(side) === 'closed' ? 'closed' : 'opened'} the ${side} panel`); return true;
      };
      /** Opens the closed panel that holds what is looked for, and says whether it did. @param {(panel: any) => any} holds */
      const unfold = (holds) => /** @type {Array<'left'|'right'>} */ (['left', 'right']).some((side) => { const panel = state(side) === 'closed' && p.root.querySelector('.dm-shell > .dm-' + side); return !!panel && !!holds(panel) && turn(side); });
      const inside = (/** @type {any} */ x, /** @type {string} */ sel) => (x.matches(sel) ? [x] : []).concat(Array.from(x.querySelectorAll(sel)));
      const seenNow = (/** @type {string} */ sel) => Array.from(new Set(scopes().flatMap((x) => inside(x, sel)))).filter(shown);
      const all = (/** @type {string} */ sel) => { const got = seenNow(sel); return got.length || !unfold((panel) => inside(panel, sel).length) ? got : seenNow(sel); };
      const fits = (/** @type {string|RegExp} */ want, /** @type {string} */ text) => (want instanceof RegExp ? want.test(text) : text === want);
      /** The names that can be pressed now, for the log and for an error. */
      const names = (/** @type {string} */ inside = '') => Array.from(new Set((inside ? all(inside).flatMap((x) => Array.from(x.querySelectorAll(PRESS)).filter(shown)) : all(PRESS)).map(nameOf).filter(Boolean)));
      /** What is pressed at a place. @param {any} el @param {{x?: number, y?: number}} [at] parts of its box */
      async function at(el, at = {}) {
        if (!el.isConnected) return 'drawn anew';
        // Over the view a sheet takes the first press for itself: it is closed first.
        if (p.root.contains(el) && !el.closest('.dm-topbar')) for (const side of /** @type {Array<'left'|'right'>} */ (['left', 'right'])) if (state(side) === 'sheet' && !el.closest('.dm-' + side) && turn(side)) await wait(200);
        const own = el.closest('.dm-shell > .dm-left, .dm-shell > .dm-right'); if (own) { const side = own.matches('.dm-left') ? 'left' : 'right'; if (state(side) === 'closed') turn(side); if (state(side) === 'sheet') await wait(200); }
        // The panel may have been drawn anew in the waits above; what is gone lies at 0, 0, where the top bar is.
        if (!el.isConnected) return 'drawn anew'; if (!el.getClientRects().length) return 'not shown';
        const before = el.getBoundingClientRect(); el.scrollIntoView({ block: 'center', inline: 'center' }); const after = el.getBoundingClientRect();
        // A person presses once the page stands still. The browser tells of a scroll in the frame after, and a menu opened meanwhile would close by it.
        if (before.top !== after.top || before.left !== after.left) { await wait(60); if (!el.isConnected) return 'drawn anew'; if (!el.getClientRects().length) return 'not shown'; }
        // A script can scroll what a person cannot: a box that hides what flows over is put back, and told once.
        for (let up = el.parentElement; up; up = up.parentElement) { const o = getComputedStyle(up); if ((/hidden|clip/.test(o.overflowY) && up.scrollTop) || (/hidden|clip/.test(o.overflowX) && up.scrollLeft)) { say(`moved a box no person scrolls: ${up.tagName.toLowerCase()}.${up.className} by ${up.scrollLeft}, ${up.scrollTop}, ${up.clientHeight} high with ${up.scrollHeight} in it`); up.scrollTop = 0; up.scrollLeft = 0; } }
        const place = () => { const r = el.getBoundingClientRect(); const px = r.left + r.width * (at.x === undefined ? 0.5 : at.x); const py = r.top + r.height * (at.y === undefined ? 0.5 : at.y); return { x: px, y: py, hit: /** @type {any} */ (document.elementFromPoint(px, py)) }; };
        let { x, y, hit } = place(); const message = () => (hit && !hit.contains(el) && !el.contains(hit) ? hit.closest('.dm-toast') : null);
        // A message moves off the buttons in the frame after what was scrolled there; where it has no room to, a person waits or closes it by its cross.
        if (message()) { await wait(400); ({ x, y, hit } = place()); if (!message()) say(`a message moved off "${nameOf(el)}"`); }
        for (let left = 5, m = message(); m && left > 0; left--, m = message()) { const cross = Array.from(m.querySelectorAll('button')).pop(); say(`CLOSED a message over "${nameOf(el)}": ${squash(m.textContent)}`); if (cross) cross.click(); await wait(30); if (!el.isConnected) return 'drawn anew'; ({ x, y, hit } = place()); }
        if (!hit) return 'outside the window at ' + Math.round(x) + ', ' + Math.round(y);
        const label = el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
        if (hit !== el && !el.contains(hit) && !hit.contains(el) && !(label && label.contains(hit))) return 'under ' + hit.tagName.toLowerCase() + '.' + hit.className + ' "' + squash(hit.textContent).slice(0, 60) + '"';
        const target = hit.contains(el) ? el : hit; const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, detail: 1, view: window };
        target.dispatchEvent(new PointerEvent('pointerover', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, o)));
        target.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }, o))); target.dispatchEvent(new MouseEvent('mousedown', Object.assign({ buttons: 1 }, o)));
        const focus = target.closest && target.closest('button, input, select, textarea, a[href], [tabindex]'); if (focus) /** @type {any} */ (focus).focus({ preventScroll: true });
        target.dispatchEvent(new PointerEvent('pointerup', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, o))); target.dispatchEvent(new MouseEvent('mouseup', o)); target.dispatchEvent(new MouseEvent('click', o));
        return '';
      }
      /** As a person who waits a moment when something is in the way; a list drawn anew meanwhile has another element in the same place, so it is found again. @param {any} find an element, or what finds it */
      async function reach(find) {
        let why = 'not there'; const t0 = performance.now(); let told = false;
        for (;;) {
          const el = typeof find === 'function' ? await find() : find; why = el ? await at(el) : 'not there'; if (!why) return '';
          if (!told && el && el.isConnected) { told = true; const r = el.getBoundingClientRect(); say(`IN THE WAY: ${why}; ${el.tagName.toLowerCase()}.${el.className} at ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} in ${innerWidth}x${innerHeight}`); }
          if (performance.now() - t0 > 5000) return why; await wait(100);
        }
      }
      /** Tabs that do not fit in a narrow window are in the list Fler flikar beside them: opened when what is looked for is there. @param {string|RegExp} want @param {string} [sel] the part it is in @returns {Promise<boolean>} */
      async function listed(want, sel) {
        if (document.querySelector('.dm-menu')) return false;
        const row = seenNow('dm-tabs').find((x) => (!sel || x.closest(sel) || x.querySelector(sel)) && x.more && shown(x.more) && x.more.items().some((/** @type {any} */ i) => fits(want, squash(i.label))));
        const door = row && row.more.querySelector('button'); if (!door || await at(door)) return false;
        say('opened Fler flikar'); await wait(100); return !!document.querySelector('.dm-menu');
      }
      /**
       * The model's tools in Analysera are one list in a narrow window, with the groups as its headings: a tool is chosen in it, and a
       * group's name leads a person to the list. @param {string|RegExp} want @param {string} [sel] the part it is in @returns {Promise<any>} the list, when it has that name
       */
      async function picked(want, sel) {
        const heads = (/** @type {any} */ x) => Array.from(x.querySelectorAll('optgroup')); const offers = (/** @type {any} */ x) => x.options.some((/** @type {any} */ o) => fits(want, squash(o.label)));
        const list = seenNow('.dm-tool-pick').find((x) => (!sel || x.closest(sel)) && (offers(x) || heads(x).some((g) => fits(want, squash(g.label))))); if (!list) return null;
        if (offers(list)) { await choose(list, want); return list; }
        const why = await reach(list.querySelector('select')); if (why) throw new Error(`the list of tools is ${why}`);
        const group = heads(list).find((g) => fits(want, squash(g.label))); say(`"${squash(group.label)}" is a heading in the list of tools: ${Array.from(group.children, (/** @type {any} */ o) => squash(o.textContent)).join(', ')}`); await wait(30); return list;
      }
      /** Press what has a name. @param {string|RegExp} want @param {{inside?: string, ms?: number, last?: boolean}} [o] inside: a selector of the part it is in */
      async function press(want, o = {}) {
        let why = 'not on the screen'; const t0 = performance.now(); let menu = false;
        for (;;) {
          const from = o.inside && !menu ? all(o.inside).flatMap((x) => (x.matches(PRESS) ? [x] : []).concat(Array.from(x.querySelectorAll(PRESS)))).filter(shown) : all(PRESS);
          const hits = from.filter((x) => fits(want, nameOf(x))); const el = o.last ? hits.pop() : hits[0];
          if (el) {
            if (/** @type {any} */ (el).disabled || el.getAttribute('aria-disabled') === 'true') why = 'switched off' + (el.getAttribute('data-tip') ? ': ' + el.getAttribute('data-tip') : '');
            else { why = await at(el); if (!why) { say(`pressed "${nameOf(el)}"`); await wait(30); return el; } }
          }
          if (!el && !menu) { const list = await picked(want, o.inside); if (list) return list; }
          if (!el && !menu && await listed(want, o.inside)) { menu = true; continue; }
          if (!el && performance.now() - t0 > 1000) unfold((panel) => (!o.inside || inside(panel, o.inside).length || panel.closest(o.inside)) && Array.from(panel.querySelectorAll(PRESS)).some((x) => fits(want, nameOf(x))));
          if (performance.now() - t0 > (o.ms || 10000)) { const e = new Error(`"${want}": ${why}. There are: ${names(o.inside && all(o.inside).length ? o.inside : '').join(' | ').slice(0, 1500)}`); /** @type {any} */ (e).why = why; throw e; }
          await wait(60);
        }
      }
      /** A field by its label. @param {string|RegExp} label @param {number} [ms] */
      const field = (label, ms = 8000) => waitFor(() => {
        const FIELDS = 'dm-input, dm-select, dm-textarea, dm-switch, dm-combo, input, select, textarea'; const named = (/** @type {any} */ el) => {
          const own = squash(el.getAttribute('label') || /** @type {any} */ (el).label || el.getAttribute('aria-label') || (el.id && (document.querySelector(`label[for="${CSS.escape(el.id)}"]`) || { textContent: '' }).textContent) || (el.closest('label') || { textContent: '' }).textContent);
          return !!own && fits(label, own);
        };
        const el = all(FIELDS).find(named); if (!el) unfold((panel) => Array.from(panel.querySelectorAll(FIELDS)).some(named)); return el || null;
      }, ms, `the field "${label}" among ${all('label, [aria-label]').map((x) => squash(x.textContent) || x.getAttribute('aria-label')).filter(Boolean).slice(0, 60).join(' | ').slice(0, 900)}`);
      /** Write in a field: pressed first, then typed and left. */
      async function write(label, value) {
        let f = /** @type {any} */ (null); let inner = /** @type {any} */ (null); const why = await reach(async () => { f = typeof label === 'object' && label.nodeType ? label : await field(label); inner = f.matches('input, textarea') ? f : f.querySelector('input, textarea') || f; return inner; }); if (why) throw new Error(`the field "${label}" is ${why}`);
        const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(inner), 'value'); if (set && set.set && inner.matches('input, textarea')) set.set.call(inner, String(value)); else inner.value = String(value);
        inner.dispatchEvent(new Event('input', { bubbles: true })); inner.dispatchEvent(new Event('change', { bubbles: true })); say(`wrote "${value}" in "${typeof label === 'object' ? squash(f.getAttribute('label')) : label}"`); await wait(30); return f;
      }
      /** Choose what a list offers, by what it says. */
      async function choose(label, want) {
        let f = /** @type {any} */ (typeof label === 'object' && label.nodeType ? label : await field(label)); const offers = () => Array.from((f.querySelector && f.querySelector('select') ? f.querySelector('select') : f).options || []).map((/** @type {any} */ x) => ({ value: x.value, label: squash(x.label || x.textContent), off: !!x.disabled }));
        const hit = await waitFor(() => offers().find((x) => fits(want, x.label) && !x.off), 8000, `"${want}" in "${label}", which offers ${offers().map((x) => x.label).join(' | ').slice(0, 900)}`);
        let inner = /** @type {any} */ (null); const why = await reach(async () => { if (!f.isConnected && !(typeof label === 'object' && label.nodeType)) f = await field(label); inner = f.querySelector && f.querySelector('select') ? f.querySelector('select') : f; return (f.querySelector && f.querySelector('.dm-select-face')) || inner; }); if (why) throw new Error(`the list "${label}" is ${why}`);
        // A list with symbols is opened by the press, and its row is pressed as a person does.
        const pictured = f.querySelector && f.querySelector('.dm-select-face'); if (pictured) /** @type {any} */ (await waitFor(() => document.querySelector(`.dm-menu [data-menu-item="${CSS.escape(hit.value)}"]`), 3000, 'the open list')).click();
        else { inner.value = hit.value; inner.dispatchEvent(new Event('input', { bubbles: true })); inner.dispatchEvent(new Event('change', { bubbles: true })); }
        say(`chose "${hit.label}" in "${typeof label === 'object' ? squash(f.getAttribute('label')) : label}"`); await wait(30); return hit;
      }
      /** The text a part of the screen shows. @param {string} [sel] */
      const read = (sel) => squash(all(sel || (top() ? 'dialog[open]' : '.dm-center')).map((x) => /** @type {any} */ (x).innerText).join(' '));
      /** Waits for words on the screen, there where they are looked for. @param {string|RegExp} want @param {string} [sel] */
      const says = async (want, sel, ms = 10000) => { try { await waitFor(() => { const text = sel ? read(sel) : squash(scopes().concat([p.root]).map((x) => /** @type {any} */ (x).innerText).join(' ')); const has = (/** @type {string} */ x) => (want instanceof RegExp ? want.test(x) : x.includes(want)); if (!has(text) && !sel) unfold((panel) => has(squash(panel.textContent))); return has(text); }, ms, 'x'); } catch (_e) { throw new Error(`the screen never said "${want}"; it says: ${read(sel).slice(0, 1200)}`); } const text = sel ? read(sel) : read(); say('the screen says: ' + text.slice(0, 700)); return text; };
      /** The mode by its button. @param {string} id */
      const mode = async (id) => { const b = await waitFor(() => p.root.querySelector(`.dm-mode-btn[data-mode="${id}"]`), 5000, id); const why = await reach(b); if (why) throw new Error('the mode ' + id + ' is ' + why); await waitFor(() => p.shell.store.get().mode === id, 20000, 'the mode ' + id); say('mode ' + id); };
      /** The file last given out, when it comes. */
      const file = async (/** @type {number} */ from = 0, ms = 30000) => waitFor(() => (p.saved.length > from ? p.saved[p.saved.length - 1] : null), ms, 'a file; the screen says: ' + read().slice(0, 500));
      const g = Object.assign({}, p, { stopped, at, reach, unfold, press, field, write, choose, read, says, mode, file, names, shown, seen: all, say, top });
      /** The review before something is sent: what is found stays as it is, chosen in each of its lists. @param {any} d the dialog */
      g.keep = async (/** @type {any} */ d) => { for (const s of Array.from(d.querySelectorAll('dm-select'))) if (s.value !== 'keep' && (s.options || []).some((/** @type {any} */ o) => o.value === 'keep')) await choose(s, s.options.find((/** @type {any} */ o) => o.value === 'keep').label); };
      /** A dataset made by code, chosen by its row in the list to the left. */
      g.show = async (/** @type {any} */ ds, /** @type {string} */ id = 'bearbeta') => { await waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 10000, 'the dataset'); await mode(id); const row = () => { const r = seenNow(`.dm-left [data-part="main"][data-id="${ds.id}"]`)[0]; if (!r) unfold((panel) => panel.matches('.dm-left')); return r && r.getClientRects().length ? r : null; }; await waitFor(row, 10000, 'its row'); const why = await reach(row); if (why) throw new Error('the row is ' + why); await waitFor(() => p.shell.store.get().selectedId === ds.id, 10000, 'the dataset chosen'); say(`chose ${ds.name} in ${id}`); };
      return g;
    }
    /** A dataset taken in from a file's text. */
    const take = (/** @type {string|Uint8Array} */ bytes, /** @type {string} */ name, /** @type {any} */ options, /** @type {string} */ title) => { const file = new File([/** @type {any} */ (bytes)], name); return options && options.format === 'documents' ? D.require('io/import').runFiles([file], options, title || name) : D.require('io/import').run(file, options || {}, null, title || name); };
    /** One name's walk: what it showed or what stopped it, each told in one line; a stop is no failure of the file but is counted at its end. */
    function walk(test, title, o = /** @type {{python?: boolean}} */ ({})) {
      const at = { g: /** @type {any} */ (null), made: /** @type {string[]} */ ([]), kept: /** @type {any[]} */ ([]), stopped: /** @type {string[]} */ ([]) };
      const step = (name, fn, ms = 120000) => test(`gang ${title}: ${name}`, async (assert) => {
        if (o.python && new URLSearchParams(location.search).get('python') !== '1') return 'skipped: tried with ?python=1';
        if (!at.g) { at.kept = await D.require('tests/harness').kept(); at.g = await start(); }
        try { const said = await fn(assert, at.g, at); say(`WORKS ${name}: ${said || ''}`); return String(said || 'ok'); }
        catch (err) { say(`STOP ${name}: ${(err && err.message) || err}`); const g = at.g; if (g.top()) say('SCREEN dialog: ' + g.read('dialog[open]')); for (const part of ['.dm-center', '.dm-right', '.dm-toast', '.dm-menu']) { const text = g.read(part); if (text) say(`SCREEN ${part}: ${text.length > 1400 ? text.slice(0, 500) + ' … ' + text.slice(-850) : text}`); } throw err; } finally {
          for (const el of Array.from(document.querySelectorAll('dialog[open]')).reverse()) /** @type {any} */ (el).close();
          for (const el of Array.from(document.querySelectorAll('.dm-menu'))) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        }
      }, ms);
      const end = () => test(`gang ${title}: cleanup`, async () => { if (at.g) { await at.g.leave(); await D.require('tests/harness').takeAway(at.kept); } for (const id of at.made.reverse()) await D.require('data/datasets').remove(id).catch(() => {}); return 'ok'; });
      return { step, end, at };
    }
    return { start, walk, take, waitFor, wait, say, squash };
  });
})();
