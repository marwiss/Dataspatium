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
 *   dialogs   How many dialogs of the app were opened. Menus are not dialogs. Files chosen in the system's window: `files`.
 *   modes     How many times the mode changed, by the person or by the app itself.
 *   scrolls   Presses on something that could not be seen until it was scrolled to.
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
    const RULES = 1; const CALM = 250;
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
    /** Listens to everything a person does on the page until `stop`. @param {any} g */
    function meter(g) {
      const presses = /** @type {any[]} */ ([]); const sum = { clicks: 0, typed: 0, dialogs: 0, files: 0, modes: 0, messages: 0 };
      const m = { presses, sum, last: 0, changed: 0, give: /** @type {File[]} */ ([]), pick: 0 }; let down = false; let hidden = false;
      const press = (/** @type {any} */ target, /** @type {string} */ kind) => {
        const own = target.closest(PRESSED) || target; const field = own.querySelector && target.closest('input, select, textarea'); const word = field ? squash((field.labels && field.labels[0] && field.labels[0].textContent) || field.getAttribute('aria-label')) : target.matches('canvas') ? '' : squash(own.textContent);
        const now = seen(); presses.push({ on: word || (target.matches('canvas') ? '(i vyn)' : squash(own.getAttribute('aria-label') || own.getAttribute('data-tip')) + ' (utan ord)'), kind, part: partName(target.closest(PARTS)), words: now.words, data: now.data, read: toRead(target), wordless: !word, scrolled: hidden }); sum.clicks++; hidden = false;
      };
      const onDown = (/** @type {any} */ e) => { down = true; press(e.target, 'press'); };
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
        if (o && o.block === 'center' && o.inline === 'center') hidden = !hit || (hit.closest(PARTS) === this.closest(PARTS) && !this.contains(hit) && !hit.contains(this) && !(this.closest('label') && this.closest('label').contains(hit))); return scroll.call(this, o);
      };
      // A made pointer cannot be captured.
      const cap = Element.prototype.setPointerCapture; const let_ = Element.prototype.releasePointerCapture; Element.prototype.setPointerCapture = () => {}; Element.prototype.releasePointerCapture = () => {};
      addEventListener('pointerdown', onDown, true); addEventListener('click', onClick, true); addEventListener('change', onChange, true);
      const stop = () => { removeEventListener('pointerdown', onDown, true); removeEventListener('click', onClick, true); removeEventListener('change', onChange, true); watch.disconnect(); if (typeof off === 'function') off(); Element.prototype.scrollIntoView = scroll; Element.prototype.setPointerCapture = cap; Element.prototype.releasePointerCapture = let_; };
      return Object.assign(m, { stop });
    }
    const BUSY = '[data-mode-loading], dm-progress, dm-button[loading], .dm-model-loading, .dm-model-still, [aria-busy="true"]';
    /** The time until what is waited for is there and the page is quiet. @param {any} m @param {() => any} ready @param {string} label */
    async function calm(m, ready, label) {
      const from = m.last; const end = performance.now() + 90000; let at = 0;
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
      services: () => D.require('tests/fixtures/service-house').text(),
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
    /**
     * Each task: `id`, `name` in the person's words, `from` what is there at the start, and `run`, whose steps are `step(label, do, ready)`:
     * what is done, and what is on the screen when the app has done its part.
     * @type {Array<{id: string, name: string, from: string, run: (g: any, x: {step: (label: string, act: () => Promise<any>, ready: () => any) => Promise<void>, m: any, store: () => any}) => Promise<string>}>}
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
        await step('rita ett hus', () => g.press(/^Rita ett hus/, { inside: '.dm-center' }), () => q('[data-model-tool="house"][pressed="true"]') && Array.from(document.querySelectorAll('[data-model-tools-build="house.width"]')).some(drawn));
        await step('bredd', async () => { await g.write(t('house.width'), '11'); }, () => true);
        await step('djup', async () => { await g.write(t('house.depth'), '7'); }, () => true);
        await step('tryck i planen', async () => { const el = await waitFor(() => g.seen('.dm-center .ol-viewport')[0] || g.seen('.dm-center canvas')[0], 10000, 'the plan'); const why = await g.at(el, { x: 0.4, y: 0.6 }); if (why) throw new Error('the plan is ' + why); }, () => { const el = q('[data-model-waits]'); return el && !el.hidden && drawn(el); });
        return squash(q('[data-model-waits]').textContent);
      } },
    ];

    /**
     * Walks a task once from an empty app and puts everything back.
     * @param {typeof TASKS[number]} task @param {{before?: (label: string) => Promise<any>}} [o] before: called when a step is about to be done, and at the end (the pictures)
     */
    async function measure(task, o = {}) {
      const datasets = D.require('data/datasets'); const tier = D.require('platform/tier'); const idb = D.require('platform/storage/idb'); const was = await idb.getSetting('ui.tier', null); const kept = await harness.kept();
      const had = await datasets.list('all'); if (had.length) throw new Error('the workspace is not empty: ' + had.map((/** @type {any} */ d) => d.name).join(', '));
      const yes = localStorage.getItem('dataspatium.consent'); localStorage.removeItem('dataspatium.consent'); await tier.set(tier.DEFAULT); let g = /** @type {any} */ (null); let m = /** @type {any} */ (null); const steps = /** @type {any[]} */ ([]);
      try {
        g = await gang.start(); await waitFor(() => q('[data-first]') && !g.root.querySelector('[data-mode-loading]'), 20000, 'the first page'); await wait(300); m = meter(g);
        // What is written and chosen passes through tests/gang by the names of the fields: counted there, not by the events, which the app repeats.
        const write = g.write; const choose = g.choose; g.write = async (/** @type {any} */ f, /** @type {any} */ v) => { m.sum.typed += String(v).length; return write(f, v); };
        g.choose = async (/** @type {any} */ f, /** @type {any} */ want) => { const n = m.presses.length; const hit = await choose(f, want); m.sum.clicks++; const el = typeof f === 'string' ? await g.field(f) : f; const all = Array.from((el.querySelector('select') || el).options, (/** @type {any} */ x) => ({ v: x.value, words: wordsIn(x.label).length })); const at = all.findIndex((x) => x.v === hit.value); if (m.presses[n]) m.presses[n].read += all.slice(0, at + 1).reduce((s, x) => s + x.words, 0); if (m.presses[n]) m.presses[n].chosen = hit.label; return hit; };
        const step = async (/** @type {string} */ label, /** @type {() => Promise<any>} */ act, /** @type {() => any} */ ready) => { if (o.before) await o.before(label); const n = m.presses.length; await act(); const ms = await calm(m, ready, label); steps.push({ label, ms, presses: m.presses.slice(n) }); };
        const said = await task.run(g, { step, m, store: () => g.shell.store.get() }); const end = seen(); if (o.before) await o.before('klart');
        const p = m.presses; const total = (/** @type {string} */ k) => p.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + Number(x[k]), 0);
        return { id: task.id, name: task.name, from: task.from, said, steps, clicks: m.sum.clicks, typed: m.sum.typed, dialogs: m.sum.dialogs, files: m.sum.files, modes: m.sum.modes, scrolls: total('scrolled'), wordless: total('wordless'), read: total('read'), seenMean: Math.round(total('words') / p.length), seenMost: Math.max(...p.map((/** @type {any} */ x) => x.words)), endWords: end.words, endData: end.data, ms: steps.reduce((s, x) => s + x.ms, 0), slowest: steps.slice().sort((a, b) => b.ms - a.ms)[0], stopped: g.stopped.length, messages: m.sum.messages, asked: g.asked.slice() };
      } finally {
        if (m) m.stop(); if (g) await g.leave(); if (yes !== null) localStorage.setItem('dataspatium.consent', yes); for (const d of await datasets.list('all')) await datasets.remove(d.id).catch(() => {}); await harness.takeAway(kept); await tier.set(was === null ? tier.DEFAULT : was); if (was === null) await idb.deleteSetting('ui.tier');
      }
    }
    return { RULES, TASKS, FILES, measure, seen, toRead, wordsIn };
  });
})();
