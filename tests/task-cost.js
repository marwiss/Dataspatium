// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the common tasks cost a person (P-3145): each task is walked by the shortest way the interface shows, with tests/gang's
 * pointer, and every press is counted and measured where it is made. The same tasks and the same counting are run before and after a
 * change, so that the figures can be held against each other. Nothing here decides whether a figure is good.
 *
 * DEFINITIONS (change one, and the figures before it can no longer be compared: raise RULES)
 *   start     An app as a new visitor meets it: the tier with no choice made, Swedish, no dataset, every section folded as at first,
 *             nothing agreed to about the network (what is asked is answered no and told as `asked`).
 *             What a task needs beyond that is a file the person has (the task takes it in itself) or is named in the task's `from`.
 *   click     One press with the pointer on the screen, whatever it hits: a button, a tab, a field to write in, a place in a view, the
 *             button of a side panel that is shut in a narrow window, the cross of a message in the way. A choice in a list is two:
 *             the list and the row. What is done in the system's own file window is not counted here but told as `file`.
 *   typed     The characters written in fields. Marking the old value first is not counted.
 *   keys      Shortcuts and single keys that are not writing (Ctrl+K, Enter, Escape, Alt+5): each chord is one. A task whose id ends in + is the
 *             same task done by one who knows the app; there a file dropped in the window is one click and one file, a press with
 *             the right button one click, a double click two.
 *   dialogs   How many dialogs of the app were opened. Menus are not dialogs. Files chosen in the system's window: `files`.
 *   modes     How many times the mode changed, by the person or by the app itself.
 *   scrolls   Presses on something that could not be seen until it was scrolled to.
 *   far       How far those had to be scrolled, in heights (or widths) of the box they lie in: from where it stood until the middle of what is
 *             pressed comes inside. The rows of a list the browser itself draws (a choice in a select) are not in it.
 *             (Rules 2: the page itself is no such box. The app's page never scrolls, but the test page does, and up to rules 1 its height was
 *             taken for what is pressed in a menu that is all in sight: longest was then 7 to 13 for every task with a menu.)
 *   longest   The longest box anything was pressed in, in its own heights: 1 is all in sight, 3 is three screenfuls to look through. Tables apart.
 *   wordless  Presses on something that shows no word of its own (an icon, or a place in a view).
 *   seen      The words that can be seen at the moment of a press: text and the values of fields inside the window, not hidden, not
 *             cut off by the box they are in and not under something else (under a dialog the page counts as covered). A word is what
 *             stands between spaces and has a letter or a digit. The cells of a table are told apart, as `data`. Text drawn in a
 *             canvas (a map, a plan, a model) is not counted, nor tips, which show only when the pointer rests. The messages that pass
 *             (toasts) are looked through, since they are there or gone by the clock; how many came is told as `messages`.
 *   to read   The words from the beginning of the part of the screen where the press is made (menu, dialog, message, tool row, top
 *             bar, left, right, middle), in the order of the page, up to and with the words of what is pressed, the scrolled away
 *             too, without cells of tables; for a choice in a list also the rows down to the chosen one. It is what one who does not
 *             know the place passes on the way: more than an expert reads, and the same rule before and after. In a view: none.
 *   app       From the last event of a step (the press or the choice) until what the step waits for is there and the page has not
 *             changed for CALM ms, that quiet time not counted. The test page has loaded all of the app's scripts, so the first loading is not in it, and a machine on GitHub is slower than most: read it as before against after.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/task-cost', ['tests/gang', 'tests/harness', 'tests/fixtures/small-ifc'], (gang, harness, smallIfc) => {
    const RULES = 2; const CALM = 250;
    const { waitFor, wait, squash } = gang; const t = (/** @type {string} */ k) => D.t(k);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (Array.from(document.querySelectorAll(sel)).pop() || null);

    // ---- words ----
    const PARTS = '.dm-menu, dialog[open], .dm-toast, .dm-floating, .dm-toolrow, .dm-topbar, .dm-shell > .dm-left, .dm-shell > .dm-right, .dm-center';
    const PRESSED = 'button, summary, a[href], [role="tab"], [role="menuitem"], [role="option"], [role="treeitem"], [role="button"], .dm-menu-item, label, [data-part="main"]';
    const CELLS = 'tbody, .dm-table td, [role="gridcell"]';
    const FIELDS = 'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="file"]):not([type="range"]):not([type="color"]), textarea, select';
    const wordsIn = (/** @type {any} */ s) => (String(s || '').match(/\S+/g) || []).filter((w) => /[\p{L}\p{N}]/u.test(w));
    const partName = (/** @type {any} */ el) => (!el ? '?' : el.matches('dialog') ? 'dialog' : (/dm-(menu|toast|floating|toolrow|topbar|left|right|center)\b/.exec(el.className) || ['', '?'])[1]);
    const valueOf = (/** @type {any} */ el) => (el.tagName === 'SELECT' ? Array.from(el.selectedOptions, (/** @type {any} */ o) => o.label).join(' ') : el.value || el.placeholder);
    const drawn = (/** @type {any} */ el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true });
    /** Texts and fields of a part in the order of the page. @param {any} root @param {(node: any, el: any, text: string) => boolean|void} each answers true to stop */
    function walkText(root, each) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = /** @type {any} */ (w.nextNode()); n; n = w.nextNode()) {
        if (n.nodeType === 3 ? n.nodeValue.trim() && !n.parentElement.closest('select, script, style, textarea') : n.matches(FIELDS)) { if (each(n, n.nodeType === 3 ? n.parentElement : n, n.nodeType === 3 ? n.nodeValue : valueOf(n))) return; }
      }
    }
    /** The words that can be seen now: those of the interface and those in tables. */
    function seen() {
      const known = new Map(); const count = { words: 0, data: 0 };
      /** The boxes that cut off what an element holds, or null when it is not drawn. */
      const clips = (/** @type {any} */ el) => {
        if (known.has(el)) return known.get(el);
        const boxes = /** @type {any} */ (drawn(el) ? [] : null);
        for (let up = el; boxes && up && up !== document.body; up = up.parentElement) if (getComputedStyle(up).overflow !== 'visible' && !up.matches('input, select, textarea')) boxes.push(up.getBoundingClientRect());
        const got = boxes && { boxes, through: getComputedStyle(el).pointerEvents === 'none' }; known.set(el, got); return got;
      };
      const there = (/** @type {any} */ el, /** @type {any} */ clip, /** @type {any} */ r) => {
        const x = r.left + r.width / 2; const y = r.top + r.height / 2; if (r.width < 1 || r.height < 1 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
        if (clip.boxes.some((/** @type {any} */ b) => x < b.left || x > b.right || y < b.top || y > b.bottom)) return false;
        const hit = document.elementsFromPoint(x, y).find((h) => !h.closest('.dm-toasts, .dm-toast')); return !!hit && (clip.through || hit === el || el.contains(hit) || hit.contains(el));
      };
      walkText(document.body, (n, el, text) => {
        if (el.closest('.dm-toasts, .dm-toast')) return;
        const clip = clips(el); if (!clip) return; const key = el.closest(CELLS) ? 'data' : 'words';
        if (n.nodeType !== 3) { if (there(el, clip, el.getBoundingClientRect())) count[key] += wordsIn(text).length; return; }
        const range = document.createRange();
        for (const m of text.matchAll(/\S+/g)) { if (!/[\p{L}\p{N}]/u.test(m[0])) continue; range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); if (there(el, clip, range.getBoundingClientRect())) count[key]++; }
      });
      return count;
    }
    /** The words passed on the way to what is pressed. @param {any} target */
    function toRead(target) {
      const part = target.closest(PARTS); if (!part || target.matches('canvas')) return 0; const own = target.closest(PRESSED) || target; let n = 0;
      walkText(part, (node, el, text) => {
        if (!own.contains(node) && own.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) return true;
        if (el.closest(CELLS) || !drawn(el)) return false; const r = el.getBoundingClientRect(); if (r.width > 1 && r.height > 1) n += wordsIn(text).length; return false;
      });
      return n;
    }

    // ---- the meter ----
    /** The nearest box around an element that has more in it than it shows. @param {any} el */
    const boxOf = (el) => { for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) { const o = getComputedStyle(up); if ((/auto|scroll/.test(o.overflowY) && up.scrollHeight > up.clientHeight + 2) || (/auto|scroll/.test(o.overflowX) && up.scrollWidth > up.clientWidth + 2)) return up; } return null; };
    /** Listens to everything a person does on the page until `stop`. @param {any} g */
    function meter(g) {
      const presses = /** @type {any[]} */ ([]); const sum = { clicks: 0, typed: 0, keys: 0, dialogs: 0, files: 0, modes: 0, messages: 0 };
      const m = { presses, sum, last: 0, changed: 0, give: /** @type {File[]} */ ([]), pick: 0 }; let down = false; let hidden = false; let far = 0;
      const long = (/** @type {any} */ target) => { const box = target.closest('dm-table, canvas') ? null : boxOf(target); return box ? Math.max(1, box.scrollHeight / Math.max(1, box.clientHeight)) : 1; };
      const press = (/** @type {any} */ target, /** @type {string} */ kind) => {
        const own = target.closest(PRESSED) || target; const field = own.querySelector && target.closest('input, select, textarea'); const word = field ? squash((field.labels && field.labels[0] && field.labels[0].textContent) || field.getAttribute('aria-label')) : target.matches('canvas') ? '' : squash(own.textContent);
        const now = seen(); presses.push({ on: word || (target.matches('canvas') ? '(i vyn)' : squash(own.getAttribute('aria-label') || own.getAttribute('data-tip')) + ' (utan ord)'), kind, part: partName(target.closest(PARTS)), words: now.words, data: now.data, read: toRead(target), wordless: !word, scrolled: hidden, far: hidden ? far : 0, long: long(target) }); sum.clicks++; hidden = false; far = 0;
      };
      const onDown = (/** @type {any} */ e) => { down = e.button !== 2; press(e.target, 'press'); };
      const onClick = (/** @type {any} */ e) => {
        // The system's file window: the person chooses the file there.
        if (e.target.matches('input[type="file"]')) { e.preventDefault(); if (!m.give.length) return; const input = e.target; const box = new DataTransfer(); for (const f of m.give) box.items.add(f); m.give = []; sum.files++; setTimeout(() => { input.files = box.files; m.last = performance.now(); input.dispatchEvent(new Event('change', { bubbles: true })); }, 0); return; }
        m.last = performance.now(); if (down) { down = false; return; }
        // tests/gang opens a shut panel and closes a message by the button itself, as a person has to.
        if (e.detail === 0 && e.target.closest('.dm-topbar, .dm-toast')) { press(e.target, e.target.closest('.dm-toast') ? 'message' : 'panel'); m.last = performance.now(); }
      };
      const onChange = (/** @type {any} */ e) => { if (e.target.matches('input, select, textarea')) m.last = performance.now(); };
      const ignore = (/** @type {any} */ n) => { const el = n.nodeType === 1 ? n : n.parentElement; return !!el && !!el.closest('.dm-tooltip, #results, #summary'); };
      const watch = new MutationObserver((list) => {
        for (const x of list) { if (ignore(x.target)) continue; m.changed = performance.now(); for (const n of /** @type {any} */ (x.addedNodes)) if (n.nodeType === 1 && n.matches('.dm-toast')) sum.messages++; if (x.type === 'attributes' && x.attributeName === 'open' && /** @type {any} */ (x.target).matches('dialog') && /** @type {any} */ (x.target).open) sum.dialogs++; }
      });
      watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      let mode = g.shell.store.get().mode; const off = g.shell.store.subscribe((/** @type {any} */ s) => { const now = (s && s.mode) || g.shell.store.get().mode; if (now !== mode) { mode = now; sum.modes++; } });
      // tests/gang scrolls to everything it presses: only what was out of sight is a scroll of the person's.
      const scroll = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (/** @type {any} */ o) {
        const r = this.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);
        if (o && o.block === 'center' && o.inline === 'center') hidden = !hit || (hit.closest(PARTS) === this.closest(PARTS) && !this.contains(hit) && !hit.contains(this) && !(this.closest('label') && this.closest('label').contains(hit)));
        if (hidden && o && o.block === 'center') { const box = boxOf(this); const b = box && box.getBoundingClientRect(); far = box ? Math.max(Math.max(0, y - b.bottom, b.top - y) / Math.max(1, box.clientHeight), Math.max(0, x - b.right, b.left - x) / Math.max(1, box.clientWidth)) : 0; } return scroll.call(this, o);
      };
      // A made pointer cannot be captured.
      const cap = Element.prototype.setPointerCapture; const let_ = Element.prototype.releasePointerCapture; Element.prototype.setPointerCapture = () => {}; Element.prototype.releasePointerCapture = () => {};
      addEventListener('pointerdown', onDown, true); addEventListener('click', onClick, true); addEventListener('change', onChange, true);
      const stop = () => { removeEventListener('pointerdown', onDown, true); removeEventListener('click', onClick, true); removeEventListener('change', onChange, true); watch.disconnect(); if (typeof off === 'function') off(); Element.prototype.scrollIntoView = scroll; Element.prototype.setPointerCapture = cap; Element.prototype.releasePointerCapture = let_; };
      return Object.assign(m, { stop, press });
    }
    const BUSY = '[data-mode-loading], dm-progress, dm-button[loading], .dm-model-loading, .dm-model-still, [aria-busy="true"]';
    /** The time until what is waited for is there and the page is quiet. @param {any} m @param {() => any} ready @param {string} label */
    async function calm(m, ready, label, ms = 90000) {
      const from = m.last; const end = performance.now() + ms; let at = 0;
      for (;;) {
        const now = performance.now(); if (now > end) throw new Error('timeout waiting for ' + label);
        const ok = !Array.from(document.querySelectorAll(BUSY)).some(drawn) && await ready(); if (!ok) at = 0; else if (!at) at = performance.now();
        if (ok && performance.now() - Math.max(at, m.changed) >= CALM) return Math.round(Math.max(at, m.changed) - from); await wait(15);
      }
    }

    // ---- the tasks ----
    const BUY = () => { const rows = [['Mat', 412.5], ['Resor', 890], ['Mat', 129], ['Hyra', 7200], ['Nöje', 240], ['Mat', 655.25], ['Resor', 64], ['Kläder', 799]]; return new File(['Datum;Text;Kategori;Kronor\n' + Array.from({ length: 48 }, (_x, i) => { const [k, v] = rows[i % rows.length]; return `2026-${String(1 + Math.floor(i / 4)).padStart(2, '0')}-${String(3 + (i % 4) * 7).padStart(2, '0')};Köp ${i + 1};${k};${String(v).replace('.', ',')}`; }).join('\n') + '\n'], 'utgifter.csv', { type: 'text/csv' }); };
    /** A house of four walls and a flat roof slab away, with a door a hand out from the wall towards the first view. */
    function house() {
      const f = smallIfc.start({ name: 'huset.ifc' }); const wall = (/** @type {string} */ n, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ dx, /** @type {number} */ dy) => f.add(`IFCWALL('${f.G()}',$,'${n}',$,$,#${f.place(x, y, 0)},#${f.box(dx, dy, 2.6)},$,.STANDARD.)`);
      const door = f.add(`IFCDOOR('${f.G()}',$,'Entre',$,$,#${f.place(2, -0.08, 0)},#${f.box(0.9, 0.12, 2.1)},$,2.1,0.9,.DOOR.,$,$)`);
      f.contain(f.storeys[0], [wall('S', 4, 0, 8, 0.2), wall('N', 4, 6, 8, 0.2), wall('V', 0, 3, 0.2, 6), wall('O', 8, 3, 0.2, 6), door]); return { file: f.file('huset.ifc'), door };
    }
    // What the other tasks have in the app or in a file before they begin. All of it is made up.
    const NAMES = ['Anna Berg', 'Bo Lind', 'Cecilia Holm', 'David Ek', 'Eva Sund', 'Filip Ask', 'Greta Dal', 'Hugo Moe'];
    const FILES = {
      buy: BUY,
      MEMBERS: 'Medlemsnummer;Namn;Ort\n' + NAMES.map((n, i) => `${101 + i};${n};${['Borås', 'Örebro', 'Umeå'][i % 3]}`).join('\n') + '\n',
      PAID: 'Medlemsnummer;Betalt;Avgift\n' + NAMES.slice(0, 6).map((_n, i) => `${101 + i};2026-0${1 + i}-15;${300 + (i % 2) * 50}`).join('\n') + '\n',
      TOWNS: 'Ort;Latitud;Longitud;Medlemmar\nBorås;57.721;12.940;42\nÖrebro;59.275;15.213;118\nUmeå;63.826;20.263;75\nGävle;60.675;17.141;31\nVäxjö;56.879;14.806;64\n',
      /** The drawings' house; `later`: as the next version of it, with a wider door and a wall that has got another name. @param {boolean} [later] */
      house: (later) => { const text = D.require('tests/fixtures/drawing-house').ifcText(); return later ? text.replace("'D1',2.1,0.9,", "'D1',2.1,1.0,").replace("$,'V5',$,$", "$,'V5 ny',$,$") : text; },
      /** The house with ducts and pipes in it. */
      services: () => D.require('tests/fixtures/service-house').text().text,
      /** A detailed plan: housing, at most 8 m high and 200 m², and no building in the east. */
      async plan() {
        await D.ensure(['recipes', 'export']); const edit = D.require('data/plan-edit'); const catalog = D.require('data/plan-catalog'); const geo = D.require('data/geo');
        const ll = (/** @type {number} */ e, /** @type {number} */ n) => geo.toWgs84({ type: 'Point', coordinates: [512000 + e, 6571000 + n] }, 'EPSG:3006').coordinates; const box = (/** @type {number} */ w, /** @type {number} */ x) => ({ type: 'Polygon', coordinates: [[ll(w, 0), ll(x, 0), ll(x, 100), ll(w, 100), ll(w, 0)]] });
        const meta = await D.require('data/plan-new').createDetailed({ name: 'Kvarteret Lovet', beteckning: 'DP 2020:4', kommunkod: '1880', syfte: 'Bostäder' });
        await edit.addProvision(meta.id, { objekttyp: 'planomrade', geometry: box(0, 60) }); await edit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: box(0, 60), entry: await catalog.get('f9e056a6-cda8-4b92-a15d-dc70d61dfa36') });
        for (const [id, v] of [['ee5f8de3-89b0-479a-a5cb-7439d40623e8', '8'], ['2bd7f01b-ac79-45b4-a24d-093620e7e2f2', '200']]) { const entry = await catalog.get(id); await edit.addProvision(meta.id, { objekttyp: 'egenskap', geometry: box(0, 60), entry, values: Object.fromEntries(edit.variablesOf(entry.formulering).slice(0, 1).map((/** @type {any} */ x) => [x.name, v])) }); }
        const no = (await catalog.common('egenskap')).find((/** @type {any} */ x) => /får inte förses med byggnad/i.test(x.formulering)); await edit.addProvision(meta.id, { objekttyp: 'egenskap', geometry: box(30, 60), entry: no });
        await edit.setFacts(meta.id, { status: 'laga kraft', datumStatusforandring: '2020-06-01', datumLagakraft: '2020-06-01', genomforandetid: '60' }); return meta;
      },
    };
    /** The view of the model in the middle, drawn. */
    const model = () => { const box = q('.dm-center .dm-model-host:not(.dm-model-plan)'); return box && box._dmModel && box.querySelector('dm-viewcube') && !box.querySelector('.dm-model-still') ? box._dmModel : null; };
    /** Where in the view a part can be pressed as it stands: the middle of the places where it is what the pointer meets. */
    function placeOf(/** @type {any} */ hd, /** @type {number} */ id) {
      const canvas = hd.renderer.domElement; const w = canvas.clientWidth; const h = canvas.clientHeight; const hits = [];
      for (let y = 4; y < h; y += 6) for (let x = 4; x < w; x += 6) if (Number(hd.pickAt(x, y)) === id) hits.push([x, y]);
      if (!hits.length) return null; const mid = [0, 1].map((k) => hits.reduce((s, p) => s + p[k], 0) / hits.length); const near = hits.sort((a, b) => Math.hypot(a[0] - mid[0], a[1] - mid[1]) - Math.hypot(b[0] - mid[0], b[1] - mid[1]))[0]; return { canvas, x: near[0] / w, y: near[1] / h };
    }
    // ---- what the tasks share ----
    const put = (/** @type {File} */ file, /** @type {string} */ title = '', /** @type {any} */ o = {}) => D.require('io/import').run(file, o, null, title || (file.name[0].toUpperCase() + file.name.slice(1)).replace(/\.\w+$/, ''));
    const givenHouse = async () => ({ house: await put(new File([FILES.house()], 'huset.ifc'), 'Huset', { format: 'model' }) });
    const givenLists = async () => { const paid = await put(new File([FILES.PAID], 'betalt.csv')); return { paid, members: await put(new File([FILES.MEMBERS], 'medlemmar.csv')) }; };
    const givenAll = async () => { await put(BUY()); await put(new File([FILES.TOWNS], 'orter.csv')); return Object.assign(await givenHouse(), await givenLists()); };
    /** A tool of the row at the bottom, by its id: its button where it stands, else the menu of the row that has it, and there the item. @param {any} g @param {string} id */
    async function inRow(g, id) {
      const press = async (/** @type {any} */ el) => { const why = await g.at(el.querySelector('button') || el); if (why) throw new Error(`${id} is ${why}`); };
      const row = '.dm-toolrow'; const own = q(`${row} [data-view-tool="${id}"], ${row} [data-model-tool="${id}"]`); if (own && g.shown(own)) { await press(own); return; }
      const name = t((['measure', 'walldims'].includes(id) ? 'model.edit.tool.' : 'viewbar.') + id); const is = (/** @type {any} */ x) => !!x && x.label === name;
      const item = () => Array.from(document.querySelectorAll('.dm-menu .dm-menu-item')).find((x) => Array.from(x.querySelectorAll('*')).concat(x).some((e) => squash(e.textContent) === name));
      if (item()) { await press(item()); return; } // The menu stands open since the last press.
      const menu = /** @type {any} */ (Array.from(document.querySelectorAll(row + ' dm-menu-button')).find((/** @type {any} */ b) => g.shown(b) && (typeof b.items === 'function' ? b.items() : b.items || []).some(is))); if (!menu) throw new Error(`the row has no ${id}`);
      await press(menu); await waitFor(item, 5000, name + ' in the menu'); await press(item());
    }
    /** A tool in Lägg till, by its id: under its tab, which is pressed first where another one is shown. @param {any} g @param {string} id */
    async function fromBuild(g, id) {
      const press = async (/** @type {any} */ el, /** @type {string} */ what) => { const why = await g.at(el); if (why) throw new Error(`${what} is ${why}`); };
      const item = () => q(`.dm-menu [data-menu-item="${id}"]`); await press(q('.dm-toolrow [data-model-tools-group="build"] button'), 'Lägg till'); await waitFor(item, 5000, id + ' in the menu');
      if (!g.shown(item())) { await press(Array.from(document.querySelectorAll('.dm-menu [data-menu-tab]')).find((x) => x.getAttribute('aria-selected') !== 'true'), 'the other tab'); await waitFor(() => g.shown(item()), 5000, id + ' under the other tab'); }
      await press(item(), id);
    }
    const BUILDS = ['wall', 'door', 'window', 'slab', 'roof', 'space', 'alignment', 'terrain'];
    /** Every tool of BUILDS taken from Lägg till and put down again, in plan. @param {any} g @param {any} step */
    async function builds(g, step) { for (const id of BUILDS) { await step(id, () => fromBuild(g, id), () => q('.dm-toolrow [data-model-tools-group="build"]') && !q('.dm-menu')); await step('Markera', () => inRow(g, 'select'), () => model() || storey()); } return 'alla fanns'; }
    /** A dataset by its row in the panel to the left. @param {any} g @param {string} name */
    const row = (g, name) => g.press(new RegExp('^' + name + '(?=[a-zåäö_0-9]+ ·)'), { inside: '.dm-left' });
    const chosen = (/** @type {any} */ g, /** @type {any} */ ds) => () => g.shell.store.get().selectedId === ds.id && (g.shell.store.get().mode !== 'hantera' || q('.dm-center [data-dataset-open]'));
    /** A field by its label, without opening a panel. @param {string} label */
    const field = (label) => /** @type {any} */ (Array.from(document.querySelectorAll('dm-input, dm-select, dm-textarea, select, input')).find((/** @type {any} */ x) => drawn(x) && x.getClientRects().length && squash(x.getAttribute('label') || x.label || x.getAttribute('aria-label')) === label) || null);
    const cell = (/** @type {string} */ text) => /** @type {any} */ (Array.from(document.querySelectorAll('.dm-center dm-table .dm-td')).find((x) => squash(x.textContent) === text) || null);
    const storey = () => { const el = q('[data-model-plan] .dm-model-plan-map'); return el && drawn(el) && el.getClientRects().length ? el._dmStorey : null; };
    const waiting = () => { const el = q('[data-model-waits]'); return el && !el.hidden && drawn(el) ? squash(el.textContent) : ''; };
    /** A press in the storey's plan at a place in metres. @param {any} g @param {number[]} at */
    async function planAt(g, at) { const el = q('[data-model-plan] .dm-model-plan-map'); const view = storey(); view.map.renderSync(); const p = view.pixelOf(at); const r = el.getBoundingClientRect(); if (p[0] < 3 || p[1] < 3 || p[0] > r.width - 3 || p[1] > r.height - 3) throw new Error(`the place ${at} is outside the plan, at ${p.map(Math.round)} of ${Math.round(r.width)}x${Math.round(r.height)}`); const why = await g.at(el, { x: p[0] / r.width, y: p[1] / r.height }); if (why) throw new Error('the plan is ' + why); }
    const clashed = () => { const s = squash((q('.dm-center') || {}).innerText); const m = /\d+ krock(?:ar)?\.[^.]*\./.exec(s) || /(Inga krockar|Nej, inga krockar)[^.]*\./.exec(s); return m ? m[0] : ''; };
    /** The answer stands in the panel to the right: opened by its button where it is shut. @param {any} g @param {any} step */
    const panel = async (g, step) => { if (g.shell.el.getAttribute('data-right') === 'closed') await step('öppna panelen till höger', async () => { g.shell.panelToggles.right.querySelector('button').click(); }, () => g.shell.el.getAttribute('data-right') !== 'closed'); };
    async function chart(/** @type {any} */ g, /** @type {any} */ step, /** @type {number} */ n) {
      await step('Summan av Kronor per Kategori', () => g.press(/^Summan av Kronor per Kategori/, { inside: 'dialog[open]' }), () => !g.top() && q('.dm-center .vega-embed svg, .dm-center .vega-embed canvas, .dm-center svg.marks, .dm-center canvas.marks')); await step('exportera', () => g.press(t('viz.export'), { inside: '.dm-toolrow' }), () => g.top()); await step('ladda ned', () => g.press(t('common.download'), { inside: 'dialog[open]' }), () => g.saved.length > n); return String(g.saved[n].name || g.saved[n].blob.type);
    }
    async function colours(/** @type {any} */ g, /** @type {any} */ step) { await step('platserna på en karta', () => g.press(/^Platserna på en karta/, { inside: 'dialog[open]' }), () => !g.top() && q('.dm-center .ol-viewport canvas')); await panel(g, step); await step('färg efter', () => g.choose(t('map.colorby'), /^Medlemmar/), () => field(t('map.colorby.mode')) || q('.dm-center .ol-viewport canvas')); return 'kartan med färger'; }
    async function mend(/** @type {any} */ g, /** @type {any} */ step, /** @type {any} */ double, /** @type {any} */ key) {
      await step('dubbelklicka på cellen', () => double(cell('890')), () => q('.dm-cell-editor')); const editor = q('.dm-cell-editor'); const input = editor.matches('input, textarea') ? editor : editor.querySelector('input, textarea') || editor; await step('skriv', async () => { g.typed('980'); input.value = '980'; input.dispatchEvent(new Event('input', { bubbles: true })); }, () => true); await step('Enter', () => key('Enter', {}, input), () => cell('980')); return '980';
    }
    async function join(/** @type {any} */ g, /** @type {any} */ step) {
      const other = field(t('join.other')); const now = other.options.find((/** @type {any} */ o) => o.value === other.value); if (!now || !/Betalt/.test(now.label)) await step('välj Betalt', () => g.choose(t('join.other'), /^Betalt/), () => true);
      await step('skapa', () => g.press(t('derive.create'), { inside: 'dialog[open]' }), () => !g.top() && cell('Anna Berg') && cell('300')); return squash((q('.dm-center') || {}).innerText).slice(0, 300);
    }
    /**
     * Each task: `id`, `name` in the person's words, `from` what is there at the start, and `run`, whose steps are `step(label, do, ready)`:
     * what is done, and what is on the screen when the app has done its part.
     * @type {Array<{id: string, name: string, from: string, python?: boolean, given?: () => Promise<any>, before?: (g: any, given: any) => Promise<any>, after?: () => any, run: (g: any, x: any) => Promise<string>}>}
     */
    const TASKS = [
      { id: 'summa', name: 'Hur mycket har vi lagt på mat? (summera en lista per grupp)', from: 'en CSV-fil', async run(g, { step, m, store }) {
        await step('öppna filen', async () => { m.give = [BUY()]; await g.press(/^Öppna en fil/, { inside: '.dm-center' }); }, () => { const b = g.seen('.dm-center dm-button[variant="primary"] button')[0]; return b && !b.disabled && g.read('.dm-center').includes('Kategori'); });
        await step('importera', () => g.press(t('common.import'), { inside: '.dm-center' }), () => q('.dm-center [data-ways-on]'));
        await step('räkna ihop', () => g.press(t('import.then.sum'), { inside: '.dm-center' }), () => g.top());
        await step('gruppera på Kategori', () => g.press('Kategori', { inside: 'dialog[open]' }), () => true);
        await step('välj Summa', () => g.choose(t('aggregate.fn'), t('agg.sum')), () => true);
        await step('välj Kronor', () => g.choose(t('param.column'), 'Kronor'), () => true);
        await step('skapa', () => g.press(t('derive.create'), { inside: 'dialog[open]' }), () => !g.top() && store().datasets.some((/** @type {any} */ d) => d.id === store().selectedId && d.name.startsWith(t('aggregate.default.name'))) && /Mat/.test(g.read('.dm-center')) && /7\s?180/.test(g.read('.dm-center')));
        return 'Mat 7 180,5';
      } },
      { id: 'dorr', name: 'Hur bred är dörren? (öppna en modell och läs ett mått)', from: 'en IFC-fil', async run(g, { step, m }) {
        const made = house();
        await step('öppna filen', async () => { m.give = [made.file]; await g.press(/^Öppna en fil/, { inside: '.dm-center' }); }, () => { const b = g.seen('.dm-center dm-button[variant="primary"] button')[0]; return b && !b.disabled && squash(b.textContent) === t('common.import'); });
        await step('importera', () => g.press(t('common.import'), { inside: '.dm-center' }), () => q('.dm-center [data-ways-on]'));
        await step('titta på den', () => g.press(t('import.then.model'), { inside: '.dm-center' }), model);
        const id = Number((await D.require('data/model').rowsOf(g.shell.store.get().selectedId, "select id from data where typ = 'IfcDoor'"))[0].id); const at = await waitFor(() => placeOf(model(), id), 10000, 'the door in sight in the first view');
        await step('tryck på dörren', async () => { const why = await g.at(at.canvas, { x: at.x, y: at.y }); if (why) throw new Error('the door is ' + why); }, () => { const el = q('[data-model-said]'); return el && !el.hidden && /0,9/.test(el.textContent); });
        return squash(q('[data-model-said]').textContent);
      } },
      { id: 'hus', name: 'Rita ett hus, 11 gånger 7 meter', from: 'ingenting', async run(g, { step }) {
        await step('rita ett hus', () => g.press(/^Rita ett hus/, { inside: '.dm-center' }), () => q('[data-model-tool="house"]:is([pressed="true"], [data-near-out])') && Array.from(document.querySelectorAll('[data-model-tools-build="house.width"]')).some(drawn));
        await step('bredd', async () => { await g.write(t('house.width'), '11'); }, () => true);
        await step('djup', async () => { await g.write(t('house.depth'), '7'); }, () => true);
        await step('tryck i planen', async () => { const el = await waitFor(() => g.seen('.dm-center .ol-viewport')[0] || g.seen('.dm-center canvas')[0], 10000, 'the plan'); const why = await g.at(el, { x: 0.4, y: 0.6 }); if (why) throw new Error('the plan is ' + why); }, () => { const el = q('[data-model-waits]'); return el && !el.hidden && drawn(el); });
        return squash(q('[data-model-waits]').textContent);
      } },
      // ---- the tasks that begin with what is in the app already ----
      { id: 'excel', name: 'Få ut listan i Excel', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given, store }) {
        const n = g.saved.length; await step('välj listan', () => row(g, 'Utgifter'), chosen(g, given.buy)); await step('gå till Exportera', () => g.mode('exportera'), () => field(t('export.format')));
        await step('välj Excel', () => g.choose(t('export.format'), /^Excel/), () => true); await step('exportera', () => g.press(t('export.run'), { inside: '.dm-center' }), () => g.saved.length > n); return `${g.saved[n].name || 'en fil'}; ${store().mode}`;
      } },
      { id: 'excel+', name: 'Få ut listan i Excel', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given, palette }) {
        const n = g.saved.length; await step('Ctrl+K, listan', () => palette('utg', /^Utgifter/), chosen(g, given.buy)); await step('Ctrl+K, exportera', () => palette('exp', /^Exportera Utgifter/), () => field(t('export.format')));
        await step('välj Excel', () => g.choose(t('export.format'), /^Excel/), () => true); await step('exportera', () => g.press(t('export.run'), { inside: '.dm-center' }), () => g.saved.length > n); return String(g.saved[n].name || 'en fil');
      } },
      { id: 'tillbaka', name: 'Hitta tillbaka till det jag gjorde sist', from: 'tre listor, en av dem ändrad sist', given: async () => { const buy = await put(BUY()); await put(new File([FILES.MEMBERS], 'medlemmar.csv')); await put(new File([FILES.PAID], 'betalt.csv')); return { buy }; }, async run(g, { step, given }) {
        await step('välj listan', () => row(g, 'Utgifter'), chosen(g, given.buy)); await step('öppna', () => g.press(t('import.open.bearbeta'), { inside: '.dm-center' }), () => cell('Mat')); return 'tabellen';
      } },
      { id: 'tillbaka+', name: 'Hitta tillbaka till det jag gjorde sist', from: 'tre listor', given: async () => { const buy = await put(BUY()); await put(new File([FILES.MEMBERS], 'medlemmar.csv')); await put(new File([FILES.PAID], 'betalt.csv')); return { buy }; }, async run(g, { step, given, palette, key, store }) {
        await step('Ctrl+K, listan', () => palette('utg', /^Utgifter/), chosen(g, given.buy)); if (!cell('Mat')) await step('Alt+5', () => key('5', { altKey: true }), () => cell('Mat')); return 'tabellen i ' + store().mode;
      } },
      { id: 'diagram', name: 'Göra ett diagram och spara bilden', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given }) {
        const n = g.saved.length; await step('välj listan', () => row(g, 'Utgifter'), chosen(g, given.buy)); await step('gå till Visualisera', () => g.mode('visualisera'), () => g.names('.dm-center').includes(t('viz.new')));
        await step('nytt diagram', () => g.press(t('viz.new'), { inside: '.dm-center' }), () => g.top()); return chart(g, step, n);
      } },
      { id: 'diagram+', name: 'Göra ett diagram och spara bilden', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given, palette }) {
        const n = g.saved.length; await step('Ctrl+K, listan', () => palette('utg', /^Utgifter/), chosen(g, given.buy)); await step('Ctrl+K, nytt diagram', () => palette('nytt', /^Nytt diagram/), () => g.top() && !g.top().matches('.dm-palette')); return chart(g, step, n);
      } },
      { id: 'mangd', name: 'Hur mycket finns det av varje sort i huset?', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('gå till Analysera', () => g.mode('analysera'), () => g.read('.dm-center').includes('Sammanfattning'));
        await step('mängder och listor', () => g.press(t('model.toolgroup.amounts'), { inside: '.dm-center' }), () => true); await step('mängder', () => g.press(t('model.tool.quantities'), { inside: '.dm-center' }), () => q('[data-model-result="quantities"]') && /IfcWall|Vägg/.test(q('[data-model-result="quantities"]').textContent)); return squash(q('[data-model-result="quantities"]').textContent).slice(0, 300);
      } },
      { id: 'krock', name: 'Krockar något? (rör och väggar)', from: 'modellen med installationer finns i appen', given: async () => ({ house: await put(new File([FILES.services()], 'installationer.ifc'), 'Huset med rör', { format: 'model' }) }), async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset med rör'), chosen(g, given.house)); await step('gå till Kontrollera', () => g.mode('kontrollera'), () => q('[data-check-ask="clash"]')); await step('Krockar något?', () => g.press(t('checks.ask.clash'), { inside: '.dm-center' }), clashed); return clashed();
      } },
      { id: 'krock+', name: 'Krockar något? (rör och väggar)', from: 'modellen med installationer finns i appen', given: async () => ({ house: await put(new File([FILES.services()], 'installationer.ifc'), 'Huset med rör', { format: 'model' }) }), async run(g, { step, given, palette, key }) {
        await step('Ctrl+K, huset', () => palette('huset', /^Huset med rör/), chosen(g, given.house)); await step('Alt+6', () => key('6', { altKey: true }), () => q('[data-check-ask="clash"]')); await step('Krockar något?', () => g.press(t('checks.ask.clash'), { inside: '.dm-center' }), clashed); return clashed();
      } },
      { id: 'version', name: 'Vad har ändrats sedan förra versionen?', from: 'båda versionerna finns i appen', given: async () => ({ house: await put(new File([FILES.house()], 'huset.ifc'), 'Huset', { format: 'model' }), later: await put(new File([FILES.house(true)], 'huset2.ifc'), 'Nya huset', { format: 'model' }) }), async run(g, { step, given }) {
        await step('välj den nya', () => row(g, 'Nya huset'), chosen(g, given.later)); await step('gå till Kontrollera', () => g.mode('kontrollera'), () => q('[data-check-ask="clash"]'));
        await step('fäll ut alla kontroller', () => g.press(t('kontrollera.checks.back'), { inside: '.dm-center' }), () => q('[data-checks-every][data-open]'));
        if (!q('[data-check-open="compare"]')) await step('öppna gruppen', () => g.press(t('checks.group.versions'), { inside: '.dm-center' }), () => q('[data-check-open="compare"]')); // the groups start folded since P-3195
        await step('jämför versioner', () => g.press(new RegExp('^' + t('compare.title')), { inside: '.dm-center' }), () => field(t('compare.with')));
        const said = () => { const s = squash([q('.dm-shell > .dm-right'), q('.dm-center')].map((x) => x && /** @type {any} */ (x).innerText).join(' ')); return /\bV5\b/.test(s) && s; }; if (!said()) { await step('välj Huset', () => g.choose(t('compare.with'), /^Huset/), () => true); await step('jämför', () => g.press(t('compare.run')), said); } return String(said()).slice(0, 500);
      } },
      { id: 'ritning', name: 'Få en ritning att skriva ut', from: 'en IFC-fil', async run(g, { step, m }) {
        const n = g.saved.length; await step('öppna filen', async () => { m.give = [new File([FILES.house()], 'huset.ifc')]; await g.press(/^Öppna en fil/, { inside: '.dm-center' }); }, () => { const b = g.seen('.dm-center dm-button[variant="primary"] button')[0]; return b && !b.disabled && squash(b.textContent) === t('common.import'); });
        await step('importera', () => g.press(t('common.import'), { inside: '.dm-center' }), () => q('.dm-center [data-ways-on]')); await step('skriva ut en ritning', () => g.press(t('import.then.drawing'), { inside: '.dm-center' }), () => q('[data-drawing-preview] svg, .dm-center [data-drawing-preview]'));
        await step('exportera', () => g.press('Exportera', { inside: '.dm-toolrow' }), () => g.top()); await step('välj PDF', () => g.choose(field('Format'), /^PDF/), () => true); await step('ladda ned', () => g.press(t('common.download'), { inside: 'dialog[open]' }), () => g.saved.length > n); return `${g.saved[n].name || ''} ${g.saved[n].blob.type}`;
      } },
      { id: 'regler', name: 'Följer huset byggreglerna?', from: 'modellen finns i appen, Python tillåtet sedan tidigare', python: true, given: givenHouse, async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('gå till Kontrollera', () => g.mode('kontrollera'), () => q('[data-check-ask="rules"]')); const said = () => { const el = q('[data-check-asked="rules"]'); return el && el.getAttribute('data-check-answer') && squash(el.textContent); };
        await step('Följer huset byggreglerna?', () => g.press(t('checks.ask.rules'), { inside: '.dm-center' }), said); return String(said()).slice(0, 400);
      } },
      { id: 'husklart', name: 'Rita ett hus och godkänna det', from: 'ingenting, Python tillåtet sedan tidigare', python: true, async run(g, x) {
        await /** @type {any} */ (TASKS.find((y) => y.id === 'hus')).run(g, x); const wall = async () => (await D.require('data/model').rowsOf(x.store().selectedId, "select id from data where typ like 'IfcWall%'")).length; if (await wall()) throw new Error('the walls are there before the approval');
        await x.step('godkänn', () => g.press('Godkänn', { inside: '[data-model-waits]' }), async () => g.top() || (await wall()) > 3); if (g.top()) { await x.step('godkänn i dialogen', () => g.press(/^(Godkänn|Ja)/, { inside: 'dialog[open]' }), async () => (await wall()) > 3); } return squash(g.read('.dm-center')).slice(0, 200);
      } },
      { id: 'satt', name: 'Sätta in en dörr', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('gå till Rita', () => g.mode('rita'), () => (model() || storey()) && q('[data-model-tools-group="build"]')); await step('lägg till', () => g.press(t('model.edit.group.build'), { inside: '.dm-toolrow' }), () => q('.dm-menu')); await step('dörr', () => g.press(t('model.edit.tool.door'), { inside: '.dm-menu' }), storey);
        await step('tryck på väggen', () => planAt(g, [7, 7.8]), waiting); return waiting();
      } },
      { id: 'satt+', name: 'Sätta in en dörr', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given, palette, key }) {
        await step('Ctrl+K, huset', () => palette('huset', /^Huset/), chosen(g, given.house)); await step('Alt+4', () => key('4', { altKey: true }), () => (model() || storey()) && q('[data-model-tools-group="build"]')); await step('Ctrl+K, dörr', () => palette('dörr', /^Modellera: Dörr/), () => /Klicka på väggen/.test((q('.dm-center') || {}).innerText)); if (!storey()) await step('2D', () => g.press('2D', { inside: '.dm-center' }), storey); await step('tryck på väggen', () => planAt(g, [7, 7.8]), waiting); return waiting();
      } },
      { id: 'vagg', name: 'Flytta en vägg', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('gå till Rita', () => g.mode('rita'), () => (model() || storey()) && q('[data-model-tools-group="modify"]')); await step('2D', () => g.press('2D', { inside: '.dm-center' }), storey);
        await step('ändra', () => g.press(t('model.edit.group.modify'), { inside: '.dm-toolrow' }), () => q('.dm-menu')); await step('flytta', () => g.press(t('model.edit.tool.move'), { inside: '.dm-menu' }), storey); await step('tryck på väggen', () => planAt(g, [6.05, 3]), storey); await wait(350); if (!waiting()) { await step('från', () => planAt(g, [6.05, 5]), storey); await wait(350); } if (!waiting()) await step('till', () => planAt(g, [4.8, 5]), waiting); return waiting();
      } },
      { id: 'vagg+', name: 'Flytta en vägg', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given, palette, key }) {
        await step('Ctrl+K, huset', () => palette('huset', /^Huset/), chosen(g, given.house)); await step('Alt+4', () => key('4', { altKey: true }), () => (model() || storey()) && q('[data-model-tools-group="modify"]')); await step('2D', () => g.press('2D', { inside: '.dm-center' }), storey); await step('tryck på väggen', () => planAt(g, [6.05, 3]), () => q('[data-model-own-tool="move"]')); await wait(350);
        if (!g.names('.dm-toolrow').includes(t('model.edit.tool.move'))) { await step('ändra', () => g.press(t('model.edit.group.modify'), { inside: '.dm-toolrow' }), () => q('.dm-menu')); await step('flytta', () => g.press(t('model.edit.tool.move'), { inside: '.dm-menu' }), storey); } else await step('flytta', () => g.press(t('model.edit.tool.move'), { inside: '.dm-toolrow' }), storey); await step('från', () => planAt(g, [6.05, 5]), storey); await wait(350); if (!waiting()) await step('till', () => planAt(g, [4.8, 5]), waiting); return waiting();
      } },
      { id: 'ratta', name: 'Rätta ett värde i en lista', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given, double, key }) {
        await step('välj listan', () => row(g, 'Utgifter'), chosen(g, given.buy)); await step('öppna', () => g.press(t('import.open.bearbeta'), { inside: '.dm-center' }), () => cell('Mat')); return mend(g, step, double, key);
      } },
      { id: 'ratta+', name: 'Rätta ett värde i en lista', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given, double, key, palette }) {
        await step('Ctrl+K, listan', () => palette('utg', /^Utgifter/), chosen(g, given.buy)); if (!cell('Mat')) await step('Alt+5', () => key('5', { altKey: true }), () => cell('Mat')); return mend(g, step, double, key);
      } },
      { id: 'medel', name: 'Medelvärde och spridning', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given }) {
        await step('välj listan', () => row(g, 'Utgifter'), chosen(g, given.buy)); await step('gå till Analysera', () => g.mode('analysera'), () => g.read('.dm-center').includes('Beskrivande') || g.names('.dm-center').includes('Statistik')); if (!g.names('.dm-center').includes('Beskrivande')) await step('statistik', () => g.press('Statistik', { inside: '.dm-center' }), () => g.names('.dm-center').includes('Beskrivande'));
        await step('beskrivande', () => g.press('Beskrivande', { inside: '.dm-center' }), () => g.names('.dm-center').includes(t('stats.run'))); const said = () => { const s = g.read('.dm-center'); return /(1[\s ]?298[,.]7|1,3e|1298)/.test(s) && s; }; await step('kör', () => g.press(t('stats.run'), { inside: '.dm-center' }), said); return String(said()).slice(-500);
      } },
      { id: 'medel1', name: 'Bara medelvärdet (kolumnens rubrik)', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given }) {
        await step('välj listan', () => row(g, 'Utgifter'), chosen(g, given.buy)); await step('öppna', () => g.press(t('import.open.bearbeta'), { inside: '.dm-center' }), () => cell('Mat')); await step('kolumnens rubrik', () => g.press(/^Kronor/, { inside: '.dm-center' }), () => { const r = q('.dm-shell > .dm-right'); return r && r.textContent.includes(t('table.stats.mean')); }); await panel(g, step); const state = g.shell.el.getAttribute('data-right'); return `panelen är ${state}; ${squash(q('.dm-shell > .dm-right').textContent).slice(0, 200)}`;
      } },
      { id: 'koppla', name: 'Koppla ihop två listor (vem har betalt?)', from: 'båda listorna finns i appen', given: givenLists, async run(g, { step, given }) {
        await step('välj listan', () => row(g, 'Medlemmar'), chosen(g, given.members)); await step('öppna', () => g.press(t('import.open.bearbeta'), { inside: '.dm-center' }), () => cell('Anna Berg')); await step('åtgärder', () => g.press(t('bearbeta.actions'), { inside: '.dm-center' }), () => g.top()); await step('koppla ihop två listor', () => g.press(/^Koppla ihop två listor/, { inside: 'dialog[open]' }), () => field(t('join.other'))); return join(g, step);
      } },
      { id: 'koppla+', name: 'Koppla ihop två listor (vem har betalt?)', from: 'båda listorna finns i appen', given: givenLists, async run(g, { step, given, palette }) {
        await step('Ctrl+K, listan', () => palette('medl', /^Medlemmar/), chosen(g, given.members)); await step('Ctrl+K, koppla', () => palette('kopp', /^Koppla ihop två listor/), () => g.top() && !g.top().matches('.dm-palette') && field(t('join.other'))); return join(g, step);
      } },
      { id: 'karta', name: 'Visa platserna på en karta, färgade efter värde', from: 'en lista med koordinater finns i appen', given: async () => ({ towns: await put(new File([FILES.TOWNS], 'orter.csv')) }), async run(g, { step, given }) {
        await step('välj listan', () => row(g, 'Orter'), chosen(g, given.towns)); await step('gå till Visualisera', () => g.mode('visualisera'), () => g.names('.dm-center').includes(t('viz.new'))); await step('nytt diagram', () => g.press(t('viz.new'), { inside: '.dm-center' }), () => g.top()); return colours(g, step);
      } },
      { id: 'karta+', name: 'Visa platserna på en karta, färgade efter värde', from: 'en lista med koordinater finns i appen', given: async () => ({ towns: await put(new File([FILES.TOWNS], 'orter.csv')) }), async run(g, { step, given, palette }) {
        await step('Ctrl+K, listan', () => palette('orter', /^Orter/), chosen(g, given.towns)); await step('Ctrl+K, nytt diagram', () => palette('nytt', /^Nytt diagram/), () => g.top() && !g.top().matches('.dm-palette')); return colours(g, step);
      } },
      { id: 'tomt', name: 'Vad gäller på min tomt?', from: 'detaljplanen finns i appen', given: async () => ({ plan: await FILES.plan() }), async run(g, { step, given }) {
        await step('välj planen', () => row(g, 'Kvarteret Lovet'), chosen(g, given.plan)); await step('öppna', () => g.press(/^(Visa modell|Visa plan)/, { inside: '.dm-center' }), () => { const el = q('.dm-center .dm-plan-view'); return el && el.hasAttribute('data-plan-layers-drawn'); });
        await step('tryck på tomten', async () => { const why = await g.at(g.seen('.dm-center .ol-viewport')[0], { x: 0.45, y: 0.5 }); if (why) throw new Error('the plan is ' + why); }, () => { const r = q('.dm-shell > .dm-right'); return r && /Egenskapsområden/.test(r.textContent) && /Avmarkera områdena/.test(r.textContent); }); await panel(g, step); return `panelen är ${g.shell.el.getAttribute('data-right')}; ${squash(q('.dm-shell > .dm-right').textContent).slice(0, 300)}`;
      } },
      { id: 'sok', name: 'Hitta en person i alla listor', from: 'fyra listor och en modell finns i appen', given: givenAll, async run(g, { step }) {
        await step('gå till Söka', () => g.mode('soka'), () => field(t('soka.query'))); await step('skriv', () => g.write(t('soka.query'), 'anna'), () => true); await step('sök', () => g.press(t('soka.run'), { inside: '.dm-center', last: true }), () => /Anna Berg/.test(g.read('.dm-center'))); return g.read('.dm-center').slice(-200);
      } },
      { id: 'sok+', name: 'Hitta en person i alla listor', from: 'fyra listor och en modell finns i appen', given: givenAll, async run(g, { step, key, m }) {
        await step('Alt+3', () => key('3', { altKey: true }), () => field(t('soka.query'))); const input = field(t('soka.query')).querySelector('input') || field(t('soka.query')); const there = document.activeElement === input; await step('skriv', async () => { if (!there) await g.write(t('soka.query'), 'anna'); else { m.sum.typed += 4; input.value = 'anna'; input.dispatchEvent(new Event('input', { bubbles: true })); m.last = performance.now(); } }, () => true); await step('Enter', () => key('Enter', {}, input), () => /Anna Berg/.test(g.read('.dm-center'))); return there ? 'fältet hade fokus' : 'fältet hade inte fokus';
      } },
      { id: 'visa', name: 'Visa listan för någon som inte har appen', from: 'listan finns i appen', given: async () => ({ buy: await put(BUY()) }), async run(g, { step, given }) {
        const n = g.saved.length; await step('välj listan', () => row(g, 'Utgifter'), chosen(g, given.buy)); await step('gå till Dela', () => g.mode('dela'), () => q('[data-share-to="publish"]')); await step('någon utan appen', () => g.press(t('dela.who.without'), { inside: '.dm-center' }), () => g.names('.dm-center').includes(t('dela.publish.html')));
        await step('skapa HTML', () => g.press(t('dela.publish.html'), { inside: '.dm-center' }), () => g.top() || g.saved.length > n); for (let i = 0; i < 3 && g.saved.length <= n && g.top(); i++) { const d = g.top(); await step('i dialogen', () => g.press(squash(Array.from(d.querySelectorAll('dm-button[variant="primary"] button')).pop()?.textContent), { inside: 'dialog[open]' }), () => g.top() !== d || g.saved.length > n); } if (g.saved.length <= n) await waitFor(() => g.saved.length > n, 20000, 'the page'); return String(g.saved[n].name || g.saved[n].blob.type);
      } },
      { id: 'klimat', name: 'Räkna ut husets klimatpåverkan', from: 'modellen finns i appen och klimatdatabasen är hämtad förut', given: async () => { const f = (/** @type {string} */ id, /** @type {string} */ name, /** @type {number} */ density, /** @type {number} */ a) => ({ id, name, nameEn: name, synonyms: '', unit: 'kg', density, areal: null, waste: 1.05, category: 'Prov', group: '1', a1a3: { typical: a, conservative: a }, a4: 0.01, a5: 0.01, transport: [] }); await D.require('api/klimatdatabas').store({ version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources: [f('1', 'Betong, prov', 2400, 0.1), f('2', 'Mineralull, prov', 20, 1.2), f('3', 'Tegel, prov', 1700, 0.25), f('4', 'Gips, prov', 700, 0.25), f('5', 'Träreglar, prov', 450, 0.07), f('6', 'Cellplast, prov', 20, 3)], energy: [] }); return givenHouse(); }, after: () => D.require('api/klimatdatabas').forget(), async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('gå till Analysera', () => g.mode('analysera'), () => g.read('.dm-center').includes('Sammanfattning')); await step('energi, klimat och livslängd', () => g.press(/^Energi, klimat/, { inside: '.dm-center' }), () => true); await step('klimatdeklaration', () => g.press(/^Klimatdeklaration/, { inside: '.dm-center' }), () => q('[data-climate-result]') && /\d/.test(q('[data-climate-result]').textContent)); return squash(q('[data-climate-result]').textContent).slice(0, 600);
      } },
      { id: 'arende', name: 'Skriva ett ärende om en byggdel', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given }) {
        const n = g.saved.length; await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('öppna', () => g.press(/^(Visa modell|Visa plan)/, { inside: '.dm-center' }), model); const id = Number((await D.require('data/model').rowsOf(given.house.id, "select id from data where typ = 'IfcSlab' and namn = 'Tak'"))[0].id); const at = await waitFor(() => placeOf(model(), id), 10000, 'the roof in sight');
        await step('tryck på taket', async () => { const why = await g.at(at.canvas, { x: at.x, y: at.y }); if (why) throw new Error('the roof is ' + why); }, () => { const el = q('[data-model-said]'); return el && !el.hidden; });
        await step('menyn Granska', () => g.press(/^Granska/, { inside: '.dm-toolrow' }), () => q('.dm-menu')); await step('ärenden', () => g.press(new RegExp('^' + t('issues.title')), { inside: '.dm-menu' }), () => q('[data-issue-file]')); await step('ärenden till BCF-fil', () => g.press(t('issues.file')), () => g.top());
        await step('rubrik', () => g.write(t('issues.new.title'), 'Taket saknar takfot'), () => true); const save = () => g.press(t('issues.file.save'), { inside: 'dialog[open]' }); const left = () => q('dialog[open] [data-issue-left]'); await step('spara', save, () => g.saved.length > n || left());
        if (left()) { g.say('the issue lacks: ' + g.read('dialog[open]').slice(-300)); await step('beskrivning', () => g.write(t('common.description'), 'Rita takfot 0,6 m.'), () => true); await step('spara igen', save, () => g.saved.length > n); } return String(g.saved[n].name || g.saved[n].blob.type);
      } },
      // Every way to measure, mark and move the view that the tool row has, each a step: the steps' presses are the figures (P-3262).
      { id: 'raden', name: 'Mäta, markera och flytta vyn med verktygsraden, i 3D och 2D', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('gå till Rita', () => g.mode('rita'), () => (model() || storey()) && q('[data-model-tools-group="build"]'));
        const some = async (/** @type {string} */ at, /** @type {string[]} */ ids, /** @type {() => any} */ ready) => { for (const id of ids) await step(`${at} ${id}`, () => inRow(g, id), ready); };
        await some('3D', ['measure', 'select', 'walldims', 'select', 'selectBox', 'select', 'selectMany', 'selectMany', 'zoomIn', 'zoomOut', 'panLeft', 'panRight', 'panUp', 'panDown', 'rotate', 'rotateBack', 'fit'], () => model() || storey());
        await step('2D', () => g.press('2D', { inside: '.dm-center' }), storey); await some('2D', ['measure', 'select', 'walldims', 'select', 'selectMany', 'selectMany', 'zoomIn', 'zoomOut', 'panLeft', 'panRight', 'panUp', 'panDown', 'fit'], storey); return 'allt gick att göra';
      } },
      // Eight tools of Lägg till, each a step, in a house and in a model of a road and its ground alone (P-3263).
      { id: 'verktyg', name: 'Ta åtta verktyg i Lägg till, i ett hus', from: 'modellen finns i appen', given: givenHouse, async run(g, { step, given }) {
        await step('välj huset', () => row(g, 'Huset'), chosen(g, given.house)); await step('gå till Rita', () => g.mode('rita'), () => (model() || storey()) && q('[data-model-tools-group="build"]')); await step('2D', () => g.press('2D', { inside: '.dm-center' }), storey); return builds(g, step);
      } },
      { id: 'verktyg-vag', name: 'Ta åtta verktyg i Lägg till, i en väg', from: 'vägens modell finns i appen', given: async () => ({ road: await put(new File([D.require('tests/fixtures/road-fixture').text(2)], 'vagen.ifc'), 'Vägen', { format: 'model' }) }), async run(g, { step, given }) {
        await step('välj vägen', () => row(g, 'Vägen'), chosen(g, given.road)); await step('gå till Rita', () => g.mode('rita'), () => (model() || storey()) && q('[data-model-tools-group="build"]')); return builds(g, step);
      } },
      { id: 'dorr+', name: 'Hur bred är dörren?', from: 'en IFC-fil', async run(g, { step, drop }) {
        const made = house(); await step('släpp filen', () => drop([made.file]), () => { const b = g.seen('.dm-center dm-button[variant="primary"] button')[0]; return b && !b.disabled && squash(b.textContent) === t('common.import'); }); await step('importera', () => g.press(t('common.import'), { inside: '.dm-center' }), () => q('.dm-center [data-ways-on]')); await step('titta på den', () => g.press(t('import.then.model'), { inside: '.dm-center' }), model);
        const at = await waitFor(() => placeOf(model(), made.door), 10000, 'the door in sight'); await step('tryck på dörren', async () => { const why = await g.at(at.canvas, { x: at.x, y: at.y }); if (why) throw new Error('the door is ' + why); }, () => { const el = q('[data-model-said]'); return el && !el.hidden && /0,9/.test(el.textContent); }); return squash(q('[data-model-said]').textContent);
      } },
    ];

    /** What the screen holds, part by part, in the log: where a task stopped. @param {any} g @param {string} label */
    function screen(g, label) {
      const names = (/** @type {any} */ x) => Array.from(x.querySelectorAll('button, summary, select, input, [role="tab"], [role="menuitem"]')).filter(g.shown).map((/** @type {any} */ b) => (b.tagName === 'SELECT' ? `[${squash(b.getAttribute('aria-label') || (b.labels && b.labels[0] && b.labels[0].textContent))}: ${Array.from(b.options, (/** @type {any} */ o) => o.label).join('/').slice(0, 200)}]` : squash(b.textContent) || squash(b.getAttribute('aria-label') || (b.labels && b.labels[0] && b.labels[0].textContent) || b.placeholder)) + (b.disabled ? ' (av)' : ''));
      for (const sel of ['dialog[open]', '.dm-menu', '.dm-toast', '.dm-center', '.dm-right', '.dm-left', '.dm-toolrow']) for (const x of Array.from(document.querySelectorAll(sel)).filter((/** @type {any} */ e) => e.getClientRects().length)) { console.log(`DATASPATIUM-LOG: SKARM | ${label} | ${sel} TEXT ${squash(/** @type {any} */ (x).innerText).slice(0, 1300)}`); console.log(`DATASPATIUM-LOG: SKARM | ${label} | ${sel} KNAPPAR ${names(x).join(' | ').slice(0, 1500)}`); }
    }
    /** The ways of one who knows the app: keys, the palette, a dropped file, the right button. @param {any} g @param {any} m */
    function hands(g, m) {
      const active = () => /** @type {any} */ (document.activeElement || document.body);
      const key = async (/** @type {string} */ k, /** @type {any} */ o = {}, /** @type {any} */ at = null) => { m.sum.keys++; m.last = performance.now(); (at || active()).dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o))); (at || active()).dispatchEvent(new KeyboardEvent('keyup', Object.assign({ key: k, bubbles: true }, o))); await wait(30); };
      /** Ctrl+K, some letters and Enter. @param {string} text @param {RegExp} want what is to stand first in the list */
      const palette = async (text, want) => {
        await key('k', { ctrlKey: true }); const input = await waitFor(() => q('dialog.dm-palette .dm-palette-input'), 8000, 'the palette'); input.value = text; m.sum.typed += text.length; input.dispatchEvent(new Event('input', { bubbles: true })); await wait(60);
        const rows = Array.from(document.querySelectorAll('.dm-palette-item')); const at = rows.findIndex((x) => want.test(squash(x.textContent))); if (at < 0) throw new Error(`the palette has no ${want} for "${text}": ${rows.slice(0, 8).map((x) => squash(x.textContent)).join(' | ')}`);
        for (let i = 0; i < at; i++) await key('ArrowDown', {}, input); await key('Enter', {}, input);
      };
      const drop = async (/** @type {File[]} */ files) => {
        const box = new DataTransfer(); for (const f of files) box.items.add(f); const at = /** @type {any} */ (document.elementFromPoint(innerWidth / 2, innerHeight / 2) || document.body); m.press(at, 'släpp'); m.presses[m.presses.length - 1].read = 0; m.sum.files++; m.last = performance.now();
        for (const type of ['dragenter', 'dragover', 'drop']) at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: box, clientX: innerWidth / 2, clientY: innerHeight / 2 })); await wait(30);
      };
      const right = async (/** @type {any} */ el, /** @type {{x?: number, y?: number}} */ p = {}) => {
        el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width * (p.x === undefined ? 0.5 : p.x), clientY: r.top + r.height * (p.y === undefined ? 0.5 : p.y), button: 2, pointerId: 1, pointerType: 'mouse', isPrimary: true, view: window };
        const at = document.elementFromPoint(o.clientX, o.clientY); if (!at || !(at === el || el.contains(at))) throw new Error('something is in the way of a right click'); at.dispatchEvent(new PointerEvent('pointerdown', o)); at.dispatchEvent(new PointerEvent('pointerup', o)); at.dispatchEvent(new MouseEvent('contextmenu', o)); m.last = performance.now(); await waitFor(() => q('.dm-menu'), 5000, 'the menu of the right click');
      };
      const double = async (/** @type {any} */ el) => { for (let i = 0; i < 2; i++) { const why = await g.at(el); if (why) throw new Error('the double click is ' + why); } const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); m.last = performance.now(); await wait(30); };
      return { key, palette, drop, right, double };
    }

    /**
     * Walks a task once from an empty app and puts everything back.
     * @param {typeof TASKS[number]} task @param {{before?: (label: string) => Promise<any>}} [o] before: called when a step is about to be done, and at the end (the pictures)
     */
    async function measure(task, o = {}) {
      if (task.python && new URLSearchParams(location.search).get('python') !== '1') return null;
      const datasets = D.require('data/datasets'); const tier = D.require('platform/tier'); const idb = D.require('platform/storage/idb'); const was = await idb.getSetting('ui.tier', null); const kept = await harness.kept();
      const had = await datasets.list('all'); if (had.length) throw new Error('the workspace is not empty: ' + had.map((/** @type {any} */ d) => d.name).join(', '));
      const yes = localStorage.getItem('dataspatium.consent'); localStorage.removeItem('dataspatium.consent'); await tier.set(tier.DEFAULT); if (task.python) localStorage.setItem('dataspatium.consent', 'granted'); let g = /** @type {any} */ (null); let m = /** @type {any} */ (null); const steps = /** @type {any[]} */ ([]); let doing = 'the start';
      try {
        const given = task.given ? await task.given() : {};
        g = await gang.start(); await waitFor(() => (task.given ? g.shell.store.get().datasets.length : q('[data-first]')) && !g.root.querySelector('[data-mode-loading]'), 20000, 'the first page'); await wait(task.given ? 1000 : 300);
        // What the person did before the task, not counted.
        if (task.before) await task.before(g, given); m = meter(g); g.typed = (/** @type {string} */ s) => { m.sum.typed += s.length; m.last = performance.now(); };
        // What is written and chosen passes through tests/gang by the names of the fields: counted there, not by the events, which the app repeats.
        const write = g.write; const choose = g.choose; g.write = async (/** @type {any} */ f, /** @type {any} */ v) => { m.sum.typed += String(v).length; return write(f, v); };
        g.choose = async (/** @type {any} */ f, /** @type {any} */ want) => { const n = m.presses.length; const hit = await choose(f, want); m.sum.clicks++; const el = typeof f === 'string' ? await g.field(f) : f; const all = Array.from((el.querySelector('select') || el).options, (/** @type {any} */ x) => ({ v: x.value, words: wordsIn(x.label).length })); const at = all.findIndex((x) => x.v === hit.value); if (m.presses[n]) m.presses[n].read += all.slice(0, at + 1).reduce((s, x) => s + x.words, 0); if (m.presses[n]) m.presses[n].chosen = hit.label; return hit; };
        const step = async (/** @type {string} */ label, /** @type {() => Promise<any>} */ act, /** @type {() => any} */ ready) => { doing = label; if (o.before) await o.before(label); const n = m.presses.length; await act(); const ms = await calm(m, ready, label, task.python ? 280000 : 90000); steps.push({ label, ms, presses: m.presses.slice(n) }); };
        const said = await task.run(g, Object.assign({ step, m, given, store: () => g.shell.store.get() }, hands(g, m))); const end = seen(); if (o.before) await o.before('klart');
        const p = m.presses; const total = (/** @type {string} */ k) => p.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + Number(x[k]), 0);
        return { id: task.id, name: task.name, from: task.from, said, steps, clicks: m.sum.clicks, typed: m.sum.typed, keys: m.sum.keys, dialogs: m.sum.dialogs, files: m.sum.files, modes: m.sum.modes, scrolls: total('scrolled'), far: Math.round(total('far') * 10) / 10, longest: Math.round(Math.max(1, ...p.map((/** @type {any} */ x) => x.long)) * 10) / 10, wordless: total('wordless'), read: total('read'), seenMean: Math.round(total('words') / Math.max(1, p.length)), seenMost: Math.max(0, ...p.map((/** @type {any} */ x) => x.words)), endWords: end.words, endData: end.data, ms: steps.reduce((s, x) => s + x.ms, 0), slowest: steps.slice().sort((a, b) => b.ms - a.ms)[0], stopped: g.stopped.length, messages: m.sum.messages, asked: g.asked.slice() };
      } catch (err) {
        const told = new Error(`${task.id}, ${doing}: ${(err && err.message) || err}`); if (g) screen(g, task.id + ' | ' + doing); throw told;
      } finally {
        for (const d of Array.from(document.querySelectorAll('dialog[open]')).reverse()) /** @type {any} */ (d).close(); for (const el of Array.from(document.querySelectorAll('.dm-menu'))) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        if (m) m.stop(); if (g) await g.leave(); if (task.after) await task.after(); if (yes !== null) localStorage.setItem('dataspatium.consent', yes); for (const d of await datasets.list('all')) await datasets.remove(d.id).catch(() => {}); await harness.takeAway(kept); await tier.set(was === null ? tier.DEFAULT : was); if (was === null) await idb.deleteSetting('ui.tier');
      }
    }
    return { RULES, TASKS, FILES, measure, seen, toRead, wordsIn };
  });
})();
