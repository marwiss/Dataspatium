// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person at the app, for the journeys (tests/journey-*.test.js): the whole app started once and driven only by what a person does,
 * presses on what can be pressed, text in fields, choices among those offered and clicks in the map. Each refuses what a person could
 * not do (a button that is off or not there, a choice not offered), so that a failure says what was in the way. The files the app
 * gives out are caught instead of downloaded.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/person', ['tests/ol-helpers'], (olh) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    async function waitFor(fn, ms, label) {
      const t0 = performance.now();
      for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); }
    }
    /** @returns {Promise<any>} the person, with the app started; `leave()` puts everything back. */
    async function start() {
      const root = document.createElement('div');
      root.style.cssText = 'position:absolute; left:-10000px; top:0; width:1400px; height:900px;';
      document.body.appendChild(root);
      history.replaceState(null, '', location.pathname + location.search);
      const consent = D.require('platform/consent'); const files = D.require('platform/files'); const idb = D.require('platform/storage/idb');
      const memory = D.require('ui/viz/basemap-memory');
      const kept = await idb.getSetting(memory.SETTING, null); await idb.deleteSetting(memory.SETTING); memory.reset();
      /** What the app asked to fetch (all refused), and the files it gave out. */
      const asked = []; const saved = [];
      consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false, remember: false }; });
      const realDownload = files.download;
      files.download = (blob, name) => { saved.push({ blob, name }); };
      const shell = await D.require('app').start(root);

      const all = (sel) => Array.from(root.querySelectorAll(sel)).concat(Array.from(document.querySelectorAll('dialog[open] ' + sel)));
      const see = (sel) => /** @type {any} */ (all(sel).pop() || null);
      const until = (sel, label, ms = 10000) => waitFor(() => see(sel), ms, label || sel);
      /** Press a button, a switch, a tab or a row of a tree (its name, `data-part="main"`, never the eye beside it) that is there and on. @param {any} what a selector or an element @param {string} [label] */
      async function press(what, label, ms = 10000) {
        const name = label || String(what);
        // Pressed in the same breath as it is found: what is drawn anew in between would leave the press on a button that is gone.
        await waitFor(() => {
          const el = typeof what === 'string' ? see(what) : typeof what === 'function' ? what() : what;
          const btn = el && (el.matches('button, [role="tab"], [data-part="main"]') ? el : el.querySelector('button') || el.querySelector('input[role="switch"]'));
          if (!btn || btn.disabled || !btn.isConnected) return false;
          // A page held while the next one is read answers nothing (shell.holdView): a person waits for it too.
          if (btn.closest('[data-held]') || (btn.closest('[data-view-part]') && root.querySelector('.dm-center[data-held]'))) return false;
          btn.click();
          return true;
        }, ms, name + ' to press');
      }
      /** The button with a text, in a part of the page. */
      const named = (text, inside = '.dm-center') => () => all(inside + ' dm-button').reverse().find((b) => b.getAttribute('label') === text || b.textContent.trim() === text) || null;
      /** Write in a field, as typed and left. */
      async function write(sel, value, label, ms = 10000) {
        const f = await until(sel, label, ms);
        f.value = String(value);
        f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true }));
      }
      /** Choose in a list one of what it offers, by value or by a pattern of its text. */
      async function choose(sel, want, label, ms = 10000) {
        const hit = await waitFor(() => { const f = see(sel); const o = f && (f.options || []).find((x) => (want instanceof RegExp ? want.test(x.label) : String(x.value) === String(want)) && !x.disabled); return o ? { f, o } : null; }, ms, (label || sel) + ' offering ' + want);
        hit.f.value = hit.o.value;
        hit.f.dispatchEvent(new Event('change', { bubbles: true }));
        return hit.o;
      }
      const mode = async (id) => { await press(`.dm-mode-btn[data-mode="${id}"]`); await waitFor(() => shell.store.get().mode === id, 15000, 'the mode ' + id); };
      /** Open a menu and press the item with a text. */
      async function menu(sel, text) {
        await press(sel);
        const item = await waitFor(() => Array.from(document.querySelectorAll('.dm-menu .dm-menu-item')).find((b) => (b.querySelector('.dm-menu-label') || b).textContent.trim() === text), 5000, `the item ${text} in the menu`);
        if (item.getAttribute('aria-disabled') === 'true') throw new Error(text + ' is off in the menu');
        /** @type {HTMLElement} */ (item).click();
      }
      /** A dataset in the list to the left, by its name; the only button in its row is the eye that shows it over the map. */
      async function pick(id) {
        await press(`.dm-left [data-part="main"][data-id="${id}"]`, 'the dataset in the list');
        await waitFor(() => shell.store.get().selectedId === id, 5000, 'the dataset chosen');
      }
      /** Leave files in the drop zone and take them in with the main button until it is done. @returns {Promise<any>} the dataset made */
      async function takeIn(list) {
        const before = new Set(shell.store.get().datasets.map((d) => d.id));
        await mode('inhamta');
        // Another import's result, or a source's page, gives way to the drop zone.
        if (!see('.dm-center dm-dropzone')) await press(() => named(D.t('import.another'))() || see('.dm-left [data-source="file"]'), 'the drop zone\'s page');
        const dz = await until('.dm-center dm-dropzone', 'the drop zone');
        // What an earlier press left on the page (an empty paste) is not said of these files.
        const old = see('.dm-center .dm-error');
        dz.dispatchEvent(new CustomEvent('dm-files', { detail: { files: list }, bubbles: true }));
        const t0 = performance.now(); let pressed = null;
        for (;;) {
          if (see('.dm-center .dm-success')) break;
          const error = see('.dm-center .dm-error');
          if (error && error !== old) throw new Error('refused at the import: ' + error.textContent);
          const b = [D.t('common.import'), D.t('import.sort.run'), D.t('common.next')].map((x) => named(x)()).find(Boolean);
          const btn = b && b.querySelector('button');
          if (btn && !btn.disabled && b !== pressed && !b.hasAttribute('loading')) { pressed = b; btn.click(); }
          if (performance.now() - t0 > 40000) throw new Error('timeout waiting for the file to be taken in');
          await wait(60);
        }
        return waitFor(() => shell.store.get().datasets.find((d) => !before.has(d.id)), 8000, 'the dataset made');
      }

      // ---- a plan in Bearbeta ----
      /** The plan map drawn, as ol-helpers takes a view. */
      const map = async () => { const el = await waitFor(() => { const m = see('.dm-center .dm-plan-view'); return m && m._dmPlan && m._dmPlan.alive() && m.hasAttribute('data-plan-layers-drawn') ? m : null; }, 20000, 'the plan map'); return { handle: el._dmPlan }; };
      const tool = (id) => olh.tool(root, id);
      /** Edit mode, begun if it is not; in Rita the plan is open for editing already. */
      async function edit() { await map(); if (shell.store.get().mode !== 'rita' && !see('.dm-center [data-plan-edit="done"]')) { if (see('.dm-center [data-plan-edit="start"]')) await press('.dm-center [data-plan-edit="start"]'); else await mode('rita'); } await until('[data-plan-edit-bar]', 'the edit bar', 15000); await map(); }
      /** Edit mode ended: with Klar, or by leaving Rita for Bearbeta. */
      async function editDone() { if (shell.store.get().mode === 'rita') await mode('bearbeta'); else await press('.dm-center [data-plan-edit="done"]'); await waitFor(() => see('.dm-center [data-plan-draw-mode]'), 15000, 'editing ended'); }
      /** The map drawn again after a change of the plan. @param {() => Promise<any>} change */
      async function drawnAgain(change, label) { const old = (await map()).handle; await change(); await waitFor(async () => (await map()).handle !== old, 20000, label + ' drawn'); }
      /** Draw a shape by its corners in N and E of the plan's grid (Exakta mått), and finish it. @param {'drawArea'|'drawLine'} how @param {number[][]} corners [E, N] */
      async function drawExact(how, corners, label) {
        await tool(how);
        await waitFor(() => see('.dm-plan-view[data-plan-drawing]'), 5000, 'drawing ' + label);
        if (!see('[data-plan-exact-field="n"]')) await press('[data-plan-exact]');
        for (const [e, n] of corners) { await write('[data-plan-exact-field="n"]', n); await write('[data-plan-exact-field="e"]', e); await press('[data-plan-exact-point]'); }
        await drawnAgain(() => press('[data-plan-draw-finish]'), label);
      }
      /** A dataset made by a module, opened in Bearbeta. @param {string} id */
      async function open(id) { shell.store.set({ selectedId: id }); await mode('bearbeta'); }
      const clickMap = async (lonLat) => olh.clickAt(await map(), lonLat);
      /** What the app says in passing now (toasts). */
      const told = () => Array.from(document.querySelectorAll('.dm-toast, dm-toast')).map((x) => x.textContent.trim());

      async function leave() {
        for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
        files.download = realDownload; consent.setAsker(null);
        if (kept === null) await idb.deleteSetting(memory.SETTING); else await idb.setSetting(memory.SETTING, kept);
        memory.reset();
        history.replaceState(null, '', location.pathname + location.search);
        root.remove();
      }
      return { root, shell, asked, saved, see, all, until, press, named, write, choose, mode, menu, pick, takeIn, open, map, tool, edit, editDone, drawnAgain, drawExact, clickMap, told, leave };
    }
    /**
     * A journey: parts in order that share the app and what they made. After a part that failed, `from` makes with modules what the
     * parts before the next one would have left (their number, counted from 0) and opens it, so that one run shows every part; without
     * it, or when it fails, the next part names the part that failed.
     * @param {string} name @param {(name: string, fn: any, ms: number) => void} test @param {(n: number, p: any, at: any) => Promise<any>} [from]
     */
    function journey(name, test, from) {
      const at = { p: /** @type {any} */ (null), failed: '', made: /** @type {any[]} */ ([]) };
      let parts = 0;
      const part = (title, fn, ms = 90000) => { const n = parts++; test(`${name}: ${title}`, async (assert) => {
        if (typeof document === 'undefined') return 'ok';
        const stopped = at.failed;
        if (stopped && !from) return assert.ok(false, 'not reached: the journey stopped at "' + stopped + '"');
        at.failed = title;
        if (!at.p) at.p = await start();
        if (stopped && n) {
          for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
          at.p.asked.length = 0; at.p.saved.length = 0;
          try { await from(n, at.p, at); } catch (err) { throw new Error('not reached: the journey stopped at "' + stopped + '", and its start could not be made: ' + ((err && err.message) || err)); }
        }
        await fn(assert, at.p, at);
        at.failed = '';
        return 'ok';
      }, ms); };
      const end = () => test(`${name}: cleanup`, async () => {
        if (at.p) await at.p.leave();
        const datasets = D.require('data/datasets');
        for (const id of at.made) await datasets.remove(id).catch(() => {});
        return 'ok';
      });
      return { part, end };
    }
    /**
     * Choose what the chosen dataset is to become in Dela, Publicera, and get the button that makes it. @param {ParentNode} root @param {string} id
     * @param {string} [name] the dataset's name, waited for @returns {Promise<HTMLElement>}
     */
    async function publishAs(root, id, name) {
      const as = await waitFor(() => { const card = root.querySelector('.dm-center .dm-card:has([data-publish-as])'); const el = /** @type {any} */ (card && card.querySelector('[data-publish-as]')); return el && el.options.some((/** @type {any} */ o) => o.value === id) && (!name || card.querySelector('h3').textContent === name) ? el : null; }, 15000, 'the choice ' + id);
      as.value = id; as.dispatchEvent(new Event('change', { bubbles: true }));
      return waitFor(() => root.querySelector(`.dm-center [data-publish-make="${id}"] button`), 5000, 'the button for ' + id);
    }

    /**
     * What is pressed for a part of Dela (X5): its button under Vem ska få det?, else its choice under Fler alternativ. Null until the question is there.
     * @param {ParentNode} root @param {string} id @returns {{click: () => void, focus: () => void}|null}
     */
    function shareWay(root, id) {
      const own = /** @type {HTMLElement|null} */ (root.querySelector(`.dm-center [data-share-to="${id}"] button`)); if (own) return own;
      const more = /** @type {any} */ (root.querySelector('.dm-center [data-share-more]')); if (!more || !more.items) return null;
      return { click: () => more.items().find((/** @type {any} */ x) => x.id === id).onSelect(), focus: () => more.querySelector('button').focus() };
    }

    return { start, journey, waitFor, wait, publishAs, shareWay };
  });
})();
