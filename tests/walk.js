// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A walk through a mode with a dataset: every button of the workspace and the side panels pressed once and every item of the menus
 * they open (tests/journey-modes, -work, -work-model and -code; tests/person). A fault is an error nobody caught, a text key that
 * shows, a dialog without a way out, the focus lost, a press that nothing answers to and a field that loses what was typed when the
 * person goes to another tab of the view and back. Nothing is fetched (every question about the network is answered with no, but for
 * the purposes a walk names in V.allow), and the datasets are the walk's own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/walk', ['tests/person', 'tests/a11y', 'ui/i18n', 'data/datasets'], ({ start, waitFor, wait }, a11y, { t }, datasets) => {
    const say = (text) => console.log(`DATASPATIUM-LOG: VANDRING | ${text}`.replace(/\s*\n\s*/g, ' ').slice(0, 1200));
    const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    /** Left alone: what starts a heavy engine or a device, prints, or starts the app anew. */
    const ALONE = /spela in|kamera|\bVR\b|ege[nt] fönster|helskärm|skriv ut|starta om|ladda om|exempel/i;
    const V = { folders: /** @type {string[]} */ ([]), p: /** @type {any} */ (null), ids: /** @type {Record<string, string>} */ ({}), before: /** @type {Set<string>} */ (new Set()), undo: /** @type {Array<() => any>} */ ([]), stray: /** @type {string[]} */ ([]), doors: 0, browser: /** @type {Map<string, string>} */ (new Map()), kept: /** @type {any[]} */ ([]), allow: /** @type {Set<string>} */ (new Set()) };

    const roots = () => [V.p.root].concat(Array.from(document.querySelectorAll('dialog[open], .dm-menu, .dm-toasts, body > .dm-floating')));
    const shown = (el) => { if (!el || !el.isConnected || !a11y.exposed(el)) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const dialogs = () => /** @type {any[]} */ (Array.from(document.querySelectorAll('dialog[open]')));
    const name = (el) => squash(a11y.nameOf(el)).replace(/\d+/g, '#').slice(0, 80);
    let keys = /** @type {Set<string>|null} */ (null);
    /** Text keys that show. @returns {string[]} */
    function rawKeys() {
      if (!keys) keys = new Set(Object.keys(D.require('i18n/sv')).filter((k) => k.includes('.')));
      const found = [];
      for (const root of roots()) {
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) { const s = String(n.nodeValue).trim(); if (/^[a-z][\w-]*(\.[\w-]+)+$/.test(s) && keys.has(s) && n.parentElement && !n.parentElement.closest('pre, code, textarea, .CodeMirror') && a11y.exposed(n.parentElement)) found.push(s); }
      }
      return found;
    }
    /** Waits until nothing in the page is loading, `ms` at most. */
    async function calm(ms = 4000) {
      const t0 = performance.now(); let still = 0;
      while (still < 2 && performance.now() - t0 < ms) {
        const busy = Array.from(V.p.root.querySelectorAll('[data-mode-loading], .dm-center dm-progress, .dm-center dm-spinner, dm-button[loading]')).some(shown);
        still = busy ? 0 : still + 1; await wait(30);
      }
    }
    /** A dialog left with Escape, else with its close button; what cannot be left is a fault. @param {(what: string) => void} fault */
    async function leaveDialogs(fault) {
      for (let i = 0; i < 6 && dialogs().length; i++) {
        const d = dialogs().pop(); const title = squash((d.querySelector('h1, h2, h3') || d).textContent).slice(0, 60);
        const buttons = Array.from(d.querySelectorAll('button')).filter((b) => shown(b) && !b.disabled);
        if (!buttons.length) fault(`the dialog "${title}" has no button to leave it with`);
        // Escape, as the browser gives it to an open dialog.
        if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close();
        await wait(60);
        if (d.open) { const close = d.querySelector('.dm-dialog-close button, .dm-dialog-close') || buttons[0]; if (close) /** @type {any} */ (close).click(); await wait(60); }
        if (d.open) { fault(`the dialog "${title}" stays open after Escape and its close button`); d.close(); }
        V.doors += 1;
      }
    }
    /** What a press put over the page in a panel of its own (the table loose over the view) is closed with its close button. @param {(what: string) => void} fault */
    async function leaveFloating(fault) {
      for (const el of Array.from(document.querySelectorAll('body > .dm-floating')).filter(shown)) {
        const close = /** @type {any} */ (Array.from(el.querySelectorAll('.dm-floating-head button')).pop());
        if (close) { close.focus({ preventScroll: true }); close.click(); await wait(60); await calm(); }
        if (el.isConnected && shown(el)) fault(`the panel "${squash(el.textContent).slice(0, 60)}" stays open after its close button`); else V.doors += 1;
      }
    }
    async function leaveMenus() {
      for (let i = 0; i < 6 && document.querySelector('.dm-menu'); i++) { document.querySelector('.dm-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(20); }
    }
    const signal = { n: 0 };
    /** Everything that can answer a press: the page, the choice, a file, a question, the clipboard, a window. */
    function listen() {
      const seen = new MutationObserver((list) => { signal.n += list.filter((m) => !(m.type === 'attributes' && (m.attributeName === 'aria-describedby' || (/** @type {any} */ (m.target)).closest && /** @type {any} */ (m.target).closest('.dm-tooltip')))).length; });
      seen.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      const put = (o, k, fn) => { const was = o[k]; const own = Object.prototype.hasOwnProperty.call(o, k); try { o[k] = fn(was); } catch (_e) { return; } V.undo.push(() => { if (own) o[k] = was; else delete o[k]; }); };
      const files = D.require('platform/files');
      put(files, 'pick', () => async () => { signal.n++; return []; });
      put(window, 'open', () => () => { signal.n++; return null; });
      put(window, 'print', () => () => { signal.n++; });
      put(HTMLInputElement.prototype, 'click', (was) => function () { if (this.type === 'file') signal.n++; else was.call(this); });
      put(Element.prototype, 'requestFullscreen', () => async () => { signal.n++; });
      for (const k of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) if (/** @type {any} */ (globalThis)[k]) put(globalThis, k, () => async () => { signal.n++; throw new DOMException('closed', 'AbortError'); });
      if (navigator.clipboard) for (const k of ['writeText', 'write']) put(navigator.clipboard, k, () => async () => { signal.n++; });
      const off = (e) => { e.preventDefault(); V.stray.push(String((e.reason && (e.reason.stack || e.reason.message)) || e.message || e.reason).slice(0, 400)); };
      const error = (e) => { if (!/ResizeObserver loop/.test(e.message || '')) off(e); };
      window.addEventListener('unhandledrejection', off); window.addEventListener('error', error);
      V.undo.push(() => { seen.disconnect(); window.removeEventListener('unhandledrejection', off); window.removeEventListener('error', error); });
    }
    async function open(mode, id) {
      const { shell } = V.p;
      if (shell.store.get().selectedId !== id) shell.store.set({ selectedId: id });
      await shell.activate(mode); await waitFor(() => shell.store.get().mode === mode, 15000, 'the mode ' + mode); await wait(60); await calm();
      // What the mode loads and draws in turns has come when its buttons are the same three times in a row.
      for (let i = 0, n = -1, same = 0; i < 40 && same < 3; i++) { const now = pressable().length; same = now === n && now ? same + 1 : 0; n = now; await wait(80); }
      await calm();
    }
    async function pdf() {
      const make = (line) => { const body = `BT /F1 18 Tf 60 700 Td (${line}) Tj ET`; const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
        let out = '%PDF-1.4\n'; const at = objs.map((x, i) => { const n = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return n; }); const xref = out.length;
        return new File([out + `xref\n0 6\n0000000000 65535 f \n${at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`], 'protokoll.pdf', { type: 'application/pdf' }); };
      return make('Protokoll fran motet i Umea');
    }
    /**
     * The answer to every question about the network is no, but for the purposes a walk needs. The test page allows everything, so that
     * switch and the answers kept are taken away while the walks go on.
     */
    async function refuse() {
      const consent = D.require('platform/consent'); const key = 'dataspatium.consent'; const was = localStorage.getItem(key);
      localStorage.removeItem(key);
      const kept = []; for (const p of consent.PURPOSES) { kept.push([p, await D.require('tests/harness').consentKept(p)]); await consent.set(p, null); }
      consent.setAsker(async (purpose) => { V.p.asked.push(purpose); signal.n++; return { allow: V.allow.has(purpose), remember: false }; });
      V.undo.push(async () => { for (const [p, v] of kept) await consent.set(p, v); if (was !== null) localStorage.setItem(key, was); });
    }
    /** What the app keeps beside the datasets, which stays when a dataset goes: the assistant's memory is a notebook, a map of two datasets a chart. */
    async function begin() {
      if (V.p) return;
      V.before = new Set((await datasets.list('all')).map((d) => d.id)); V.sources = await sources(); V.browser = new Map(Object.entries(localStorage)); const earlier = V.kept = await D.require('tests/harness').kept();
      // It shows in the lists the walk looks at: a fault that names one of these is an earlier test's, which did not take it away.
      if (earlier.length) say('LEFT by an earlier test: ' + earlier.map((x) => `${x.k} "${x.name}"`).join(', '));
      V.folders = Array.from(D.require('ui/dataset-list').folders.list());
      V.p = await start();
      await refuse(); listen();
      // On the screen, so that what is hidden behind something counts as it would for a person.
      V.p.root.style.cssText = 'position:fixed; inset:0; z-index:1; background:white;';
    }
    async function picture() {
      const c = document.createElement('canvas'); c.width = 160; c.height = 120; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = 'steelblue'; g.fillRect(0, 0, 160, 120);
      return new File([/** @type {Blob} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/png')))], 'huset.png', { type: 'image/png' });
    }
    /** A detailed plan of an area and its use, in Umeå. */
    async function plan() {
      await D.ensure(['recipes']);
      const edit = D.require('data/plan-edit'); const { id } = await D.require('data/plan-new').createDetailed({ name: 'Kvarteret Knappen', beteckning: 'DP 2026:9', kommunkod: '2480', syfte: 'Bostäder' });
      const box = (e) => ({ type: 'Polygon', coordinates: [[[20.26, 63.825], [e, 63.825], [e, 63.826], [20.26, 63.826], [20.26, 63.825]]] });
      await edit.addProvision(id, { objekttyp: 'planomrade', geometry: box(20.264) });
      await edit.addProvision(id, { objekttyp: 'anvandning', geometry: box(20.262), entry: (await D.require('data/plan-catalog').common('anvandning'))[0] });
      await waitFor(() => V.p.shell.store.get().datasets.some((d) => d.id === id), 10000, 'the plan among the datasets');
      return id;
    }
    /** Five stations and the lines between them. */
    const graph = () => new File([JSON.stringify({ directed: false, multigraph: false, nodes: ['Norr', 'Syd', 'Öst', 'Väst', 'Mitt'].map((namn, i) => ({ id: 's' + i, namn, label: 'Station', resande: 100 * (i + 1) })), links: [[0, 4], [1, 4], [2, 4], [3, 4], [0, 2]].map(([a, b], i) => ({ source: 's' + a, target: 's' + b, langd: i + 1, type: 'LINJE' })) })], 'linjer.json', { type: 'application/json' });
    /** Two blocks and a path in Umeå, as a map layer. */
    const layer = () => { const box = (e, n) => ({ type: 'Polygon', coordinates: [[[e, n], [e + 0.002, n], [e + 0.002, n + 0.001], [e, n + 0.001], [e, n]]] }); const f = (geometry, namn, area) => ({ type: 'Feature', properties: { namn, area }, geometry });
      return new File([JSON.stringify({ type: 'FeatureCollection', features: [f(box(20.26, 63.825), 'Knappen', 1200), f(box(20.263, 63.825), 'Nålen', 900), f({ type: 'LineString', coordinates: [[20.26, 63.8255], [20.265, 63.8255]] }, 'Stigen', null)] })], 'kvarter.geojson', { type: 'application/geo+json' }); };
    /** The dataset a walk works with: made when it is missing, as a walk may have removed it. */
    async function dataset(kind) {
      const has = V.ids[kind] && V.p.shell.store.get().datasets.some((d) => d.id === V.ids[kind]);
      if (has) return V.ids[kind];
      if (kind === 'plan') { V.ids.plan = await plan(); return V.ids.plan; }
      if (kind === 'graph' || kind === 'layer') { V.ids[kind] = (await V.p.takeIn([kind === 'graph' ? graph() : layer()])).id; return V.ids[kind]; }
      const file = kind === 'table' ? new File(['Ort;Invånare;Datum;Lat;Lon\nUmeå;91916;2026-01-05;63.8258;20.263\nLuleå;49123;2026-01-06;65.5848;22.1547\nBoden;28048;2026-01-07;65.8252;21.6887\n'], 'orter.csv', { type: 'text/csv' })
        : kind === 'images' ? await picture() : kind === 'model' ? new File([D.require('tests/fixtures/ifc').ifcText({ spaces: true, doors: true })], 'huset.ifc') : await pdf();
      V.ids[kind] = (await V.p.takeIn([file])).id;
      return V.ids[kind];
    }
    const AREAS = '.dm-left, .dm-center, .dm-right, .dm-toolrow';
    /** The modes whose bars tests/journey-first-visit.test.js presses; in Bearbeta it leaves the menus' items to the walks. */
    const BARS = ['hantera', 'visualisera'];
    /** What can be pressed in the workspace, the panels and the bars. */
    const pressable = () => /** @type {any[]} */ (Array.from(V.p.root.querySelectorAll(AREAS)).flatMap((r) => Array.from(r.querySelectorAll('button, summary, [role="button"]')))
      .filter((el) => shown(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !(BARS.includes(V.p.shell.store.get().mode) && el.closest('.dm-view-head, dm-view-bar, .dm-toolrow')) && !el.closest('dm-table, table, .CodeMirror, [data-dm-splitter], dm-splitter') && el.getAttribute('role') !== 'tab'));
    /** A button's place, so that two of the same name in two cards are two. */
    const place = (el) => { const card = el.closest('[data-pane-section], dm-collapsible, .dm-card, details'); const head = card && card.querySelector('h2, h3, h4, summary'); return `${el.closest('.dm-left') ? 'vänster' : el.closest('.dm-right') ? 'höger' : 'mitten'}${head ? ' · ' + squash(head.textContent).replace(/\d+/g, '#').slice(0, 40) : ''}`; };

    /**
     * One walk. `only` is the view (the tab's text) it goes through, `prepare` is done each time the view is back (something chosen, an
     * engine ready), `leave` replaces the buttons left alone.
     * @param {string} mode @param {string} kind @param {{only?: string, prepare?: () => Promise<any>, leave?: RegExp}} [o]
     * @returns {Promise<{faults: string[], pressed: number, missing?: boolean}>}
     */
    async function walk(mode, kind, o = {}) {
      await begin();
      const faults = []; const fault = (where) => (what) => { const line = `${where}: ${what}`; if (!faults.includes(line)) { faults.push(line); say('FEL ' + line); } };
      let id = await dataset(kind); const { shell } = V.p; const done = new Set(); let pressed = 0; const t0 = performance.now(); const LIMIT = 200000; const LEAVE = o.leave || ALONE;
      const tabs = () => /** @type {HTMLElement[]} */ (Array.from(V.p.root.querySelectorAll('.dm-center [role="tab"]')).filter(shown));
      // In Inhämta each source to the left is a view of its own, gone through once, with the table.
      const sources = mode === 'inhamta' && kind === 'table'; let source = '';
      const rows = () => /** @type {HTMLElement[]} */ (Array.from(V.p.root.querySelectorAll('.dm-left [data-tree-row][data-key]'))).filter((r) => shown(r) && !/^(group:|added:none)/.test(r.getAttribute('data-key') || ''));
      const own = () => { const el = V.p.root.querySelector('.dm-center dm-tabs'); return el && shown(el) ? /** @type {HTMLElement[]} */ (Array.from(el.querySelectorAll('[role="tab"]'))) : []; };
      await open(mode, id);
      // Over http the first visit loads the mode's own files, and until then only the panels' buttons are there, the same three times in a row.
      if (o.only) for (let i = 0; i < 150 && !own().length; i++) await wait(100);
      if (sources) for (let i = 0; i < 20; i++) { const folded = Array.from(V.p.root.querySelectorAll('.dm-left [data-key^="group:"] [data-part="main"][aria-expanded="false"], .dm-left [data-key^="group:"][aria-expanded="false"] [data-part="main"]')).find(shown); if (!folded) break; /** @type {HTMLElement} */ (folded).click(); await wait(60); }
      const ways = mode === 'analysera' ? D.require('tests/open-check').tabs(V.p.root) : null;
      const views = ways ? ways.map((x) => x.name).filter((x) => o.only || (x !== t('analysera.tabs.python') && x !== t('analysera.tabs.r'))) : sources ? rows().map((r) => String(r.getAttribute('data-key'))) : own().map((x) => squash(x.textContent));
      if (o.only && !views.includes(o.only)) return { faults: [`${kind}, ${mode}: no view "${o.only}" among ${views.join(', ')}`], pressed: 0, missing: true };
      /** The view as it was before a press that led somewhere else. */
      const back = async (view) => {
        if (!shell.store.get().datasets.some((d) => d.id === id)) id = await dataset(kind);
        if (shell.store.get().mode !== mode || shell.store.get().selectedId !== id) { await open(mode, id); source = ''; }
        if (sources) {
          // Always by its row: a button of a source's page may have led to another source.
          const row = rows().find((r) => r.getAttribute('data-key') === view);
          if (row) { /** @type {any} */ (row.querySelector('[data-part="main"]') || row).click(); await wait(source === view ? 40 : 120); await calm(); source = view; }
          return;
        }
        if (ways) { await /** @type {any} */ (ways.find((x) => x.name === view)).go(); await wait(60); await calm(); if (o.prepare) await o.prepare(); return; }
        const tab = own().find((x) => squash(x.textContent) === view);
        if (tab && tab.getAttribute('aria-selected') !== 'true') { tab.click(); await wait(60); await calm(); }
        if (o.prepare) await o.prepare();
      };
      for (const view of o.only ? [o.only] : views.length ? views : ['']) {
        await back(view); let empty = 0;
        while (performance.now() - t0 < LIMIT) {
          const b = pressable().find((x) => !done.has(`${view}|${place(x)}|${name(x)}`));
          if (!b) { if (empty++ < 1) { await back(view); await wait(100); continue; } break; }
          const label = name(b); const where = [kind, mode, view, place(b), `"${label}"`].filter(Boolean).join(', ');
          done.add(`${view}|${place(b)}|${label}`);
          if (LEAVE.test(label) || LEAVE.test(b.getAttribute('data-tip') || '')) continue;
          const say_ = fault(where);
          if (!label) say_('a button without a name');
          await press(b, say_);
          // A menu: each of its items once.
          const items = () => /** @type {any[]} */ (Array.from(document.querySelectorAll('.dm-menu [data-menu-item], .dm-menu .dm-menu-item')));
          const text = (el) => squash((el.querySelector('.dm-menu-label') || el).textContent).replace(/\d+/g, '#');
          const list = items().filter((x) => x.getAttribute('aria-disabled') !== 'true').map(text).filter((x) => !LEAVE.test(x)).slice(0, 25);
          await leaveMenus();
          for (const item of list) {
            if (done.has(`${view}|${label}|${item}`) || performance.now() - t0 > LIMIT) continue;
            done.add(`${view}|${label}|${item}`);
            await back(view);
            const again = pressable().find((x) => name(x) === label); if (!again) break;
            again.click(); await wait(40);
            // Off by now (nothing left to undo after the item before): an item that is off answers nothing, as it should.
            const row = items().find((x) => text(x) === item); if (!row || row.getAttribute('aria-disabled') === 'true') { await leaveMenus(); continue; }
            await press(row, fault(`${where} → "${item}"`), true); await leaveMenus();
          }
          await back(view);
        }
        if (performance.now() - t0 < LIMIT) await typed(view, back, (field) => fault([kind, mode, view, `fältet "${field}"`].filter(Boolean).join(', ')));
      }
      async function press(el, complain, item = false) {
        // An item that is ticked shows its answer in the menu, the next time it is opened.
        const ticked = el.getAttribute('role') === 'menuitemcheckbox';
        // What a menu's item changes on the map alone shows in what the toolbar's tools say of themselves (Ångra, Fäst).
        const tools = () => JSON.stringify(Array.from(V.p.root.querySelectorAll('dm-view-bar')).map((b) => { const st = (/** @type {any} */ (b)._state && /** @type {any} */ (b)._state()) || {}; return [Array.from(st.off || []), Array.from(st.pressed || [])]; }));
        const was = item ? tools() : '';
        const on = signal.n; const asks = V.p.asked.length; const files = V.p.saved.length; const state = shell.store.get();
        const open = () => el.getAttribute('aria-expanded') === 'true' || (el.localName === 'summary' && el.parentElement.open); const wasOpen = open();
        el.focus({ preventScroll: true }); el.click(); pressed++;
        await wait(70); await calm();
        // A map that stands as it was fitted has nothing to answer: it is zoomed first, and then the press must show.
        if (signal.n === on && el.classList.contains('dm-ol-fit')) { el.closest('.ol-viewport').querySelector('.ol-zoom-in').click(); await wait(400); await calm(); const moved = signal.n; el.click(); await wait(100); await calm(); if (signal.n === moved) complain('nothing answers to the press on a zoomed map'); return; }
        if (signal.n === on && V.p.asked.length === asks && V.p.saved.length === files && shell.store.get() === state && (!item || tools() === was)) { for (let i = 0; i < (ticked ? 4 : 30) && signal.n === on && (!item || tools() === was); i++) await wait(100); if (signal.n === on && (!item || tools() === was) && !ticked && el.getAttribute('aria-pressed') !== 'true' && el.getAttribute('aria-selected') !== 'true') complain('nothing answers to the press'); }
        if (V.stray.length) { for (const x of V.stray.splice(0)) complain('not caught: ' + x); }
        for (const k of rawKeys()) complain(`the text key ${k}`);
        const had = dialogs().length;
        await leaveDialogs(complain); await leaveFloating(complain);
        if (had) { await wait(40); for (const x of V.stray.splice(0)) complain('not caught after the dialog: ' + x); }
        // A button that is off while its work goes on gets the focus back when it is done; what is drawn anew has half a second.
        for (let i = 0; i < 20 && !item && document.activeElement === document.body && !document.querySelector('.dm-menu'); i++) await wait(30);
        if (!item && !document.querySelector('.dm-menu') && document.activeElement === document.body && !Array.from(V.p.root.querySelectorAll('dm-button[loading]')).some(shown)) complain(had ? 'the focus is lost after its dialog' : `the focus is lost${el.isConnected ? '' : ', the button is drawn anew'}`);
        // A section folded by its heading is opened again, so that what stands in it is pressed too.
        if (wasOpen && el.isConnected && !open()) { el.click(); await wait(40); await calm(); }
      }
      async function typed(view, back_, complain) {
        const fields = () => /** @type {any[]} */ (Array.from(V.p.root.querySelectorAll('.dm-center input:not([type]), .dm-center input[type="text"], .dm-center textarea')).filter((x) => shown(x) && !x.disabled && !x.readOnly && !x.closest('dm-table, table, .CodeMirror, [type="search"]')));
        const wrote = [];
        for (const label of fields().map(name).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 12)) {
          const f = fields().find((x) => name(x) === label); if (!f || f.type === 'search' || f.getAttribute('list') || f.getAttribute('role') === 'combobox') continue;
          const value = 'Provtext'; f.focus({ preventScroll: true }); f.value = value; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true }));
          await wait(60); await calm(1500);
          const now = fields().find((x) => name(x) === label);
          if (now && now.value !== value) complain(label)(`loses what was typed at once: "${now.value.slice(0, 40)}"`); else if (now) {
            // A measure keeps a number; words are refused there, with the reason under the field, and need not outlive the view.
            const measure = (now.inputMode || (now.closest('[inputmode]') || now).getAttribute('inputmode')) === 'decimal';
            if (measure) { now.focus({ preventScroll: true }); now.value = '0,35'; now.dispatchEvent(new Event('input', { bubbles: true })); now.dispatchEvent(new Event('change', { bubbles: true })); await wait(60); await calm(1500); }
            const last = fields().find((x) => name(x) === label); if (measure && last && last.value !== '0,35' && !last.closest('dm-input[error]')) complain(label)(`loses the number typed at once: "${last.value.slice(0, 40)}"`);
            wrote.push([label, measure && last ? last.value : value]);
          }
          for (const x of V.stray.splice(0)) complain(label)('not caught: ' + x);
        }
        await leaveDialogs(complain('')); if (!wrote.length || views.length < 2) return;
        await back_(views.find((x) => x !== view) || view); await back_(view);
        for (const [label, value] of wrote) { const f = fields().find((x) => name(x) === label); if (f && f.value !== value) complain(label)(`has lost what was typed after another tab: "${f.value.slice(0, 40)}"`); }
      }
      const over = performance.now() - t0 >= LIMIT;
      say(`${kind}, ${mode}: ${pressed} presses in ${o.only || views.length + ' views'}, ${Math.round((performance.now() - t0) / 1000)} s${over ? `, STOPPED BY TIME with ${pressable().filter((x) => !done.has(`${o.only || views[views.length - 1] || ''}|${place(x)}|${name(x)}`)).length} buttons left` : ''}`);
      say(`${kind}, ${mode}${o.only ? ', ' + o.only : ''} pressed: ${Array.from(done).map((x) => x.split('|').slice(1).join(' ')).join(' | ')}`);
      return { faults, pressed };
    }
    /** The sources the person has: those of their own and the presets that were added. */
    async function sources() {
      const connectors = D.require('api/connectors');
      return { own: new Set((await connectors.list()).filter((/** @type {any} */ c) => !c.preset).map((/** @type {any} */ c) => c.id)), added: await connectors.added() };
    }
    async function end() {
      if (!V.p) return 'ok';
      for (const d of dialogs()) d.close();
      await leaveMenus();
      for (const undo of V.undo.reverse()) await undo();
      V.undo = [];
      await V.p.leave(); D.require('viz/model-draw').clearCache(); await datasets.flushSaves();
      for (const d of await datasets.list('all')) if (!V.before.has(d.id)) await datasets.remove(d.id).catch(() => {});
      // The sources the walk added, each with a press on a ready-made service: the files after this one have their own list.
      const now = await sources(); const connectors = D.require('api/connectors');
      for (const id of now.own) if (!V.sources.own.has(id)) await connectors.remove(id);
      for (const id of now.added) if (!V.sources.added.has(id)) await connectors.setAdded(id, false);
      // The folders the walk made with Ny mapp: they hold nothing, so they do not go with the datasets.
      const made = D.require('ui/dataset-list').folders; made.swap(made.list(), V.folders);
      await D.require('tests/harness').takeAway(V.kept);
      // A start of Python that was refused stands in its status, in the language it was refused in, until the page is loaded anew.
      if (D.has('data/python-bridge')) { const { bridge } = D.require('data/python-bridge'); if (bridge.state === 'error') { bridge.error = null; bridge.setState('idle'); } }
      // What the browser keeps of the presses (the tool row loose, widths, headings unfolded) is the walk's own too.
      for (const k of Object.keys(localStorage)) if (!V.browser.has(k)) localStorage.removeItem(k);
      for (const [k, v] of V.browser) if (localStorage.getItem(k) !== v) localStorage.setItem(k, v);
      V.p = null; V.ids = {}; V.allow.clear();
      return `${V.doors} dialogs left`;
    }
    return { V, begin, calm, dataset, open, walk, end };
  });
})();
