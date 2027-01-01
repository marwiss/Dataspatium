// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every mode and every one of its views in English, in the dark theme and with the keyboard, in the window the page has: run at 768 × 1024
 * it is the narrow layout, with the object panel and the inspector as sheets (P-1126). In each view nothing may be cut off, lie over
 * something else, be faint or too small for a finger (tests/screen-audit), no text may be left in Swedish, names and fields follow
 * tests/a11y, and what the Tab key stops at is in sight, shows that it has the focus and comes in the order it stands on the screen.
 * The datasets have names without å, ä and ö, so that what is left of those is the app's own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const { waitFor, wait } = D.require('tests/person');
  const { V, begin, calm, open, end } = D.require('tests/walk');
  const a11y = D.require('tests/a11y');
  const i18n = D.require('ui/i18n'); const theme = D.require('ui/theme');
  const MODES = ['inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
  const squash = (/** @type {any} */ x) => String(x || '').replace(/\s+/g, ' ').trim();
  const STOPS = 'a[href], button, input, select, textarea, summary, [tabindex]';
  const seen = (/** @type {any} */ el) => { if (!a11y.exposed(el)) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const was = { language: i18n.language(), theme: theme.get() };
  /** Each Swedish text that English says otherwise, and the English texts. @type {{swedish: Map<string, string>, english: Set<string>}|null} */ let words = null;

  async function start() {
    if (words) return;
    await i18n.loadLanguage('sv'); await i18n.loadLanguage('en');
    const [sv, en] = [D.require('i18n/sv'), D.require('i18n/en')]; const english = new Set(Object.values(en).map(squash));
    words = { english, atStart: Object.keys(sv).filter((k) => AT_START.some((p) => k.startsWith(p))).flatMap((k) => String(sv[k]).split(/\{\{[^}]*\}\}|\*+|#+|\n/)).map(squash).filter((x) => x.length > 2), swedish: new Map(Object.keys(sv).filter((k) => squash(sv[k]) !== squash(en[k]) && squash(sv[k]).length > 1 && !english.has(squash(sv[k]))).map((k) => [squash(sv[k]), k])) };
    i18n.setLanguage('en', { persist: false }); theme.set('dark');
    await begin();
    const take = async (/** @type {string} */ kind, /** @type {File} */ file, /** @type {any} */ how, /** @type {string} */ name) => { const ds = await D.require('io/import').run(file, how, null, name); V.p.made = (V.p.made || []).concat(ds.id); V.ids[kind] = ds.id; await waitFor(() => V.p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 8000, name); };
    await take('table', new File(['Town;People;Day;Lat;Lon\nOrebro;91916;2026-01-05;63.8258;20.263\nBoden;28048;2026-01-07;65.8252;21.6887\nKiruna;22000;2026-01-06;67.85;20.22\n'], 'towns.csv', { type: 'text/csv' }), {}, 'Towns');
    await take('model', new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'mill.ifc'), { format: 'model' }, 'Mill');
    // A kept chart, so that the lists of Visualisera and Exportera have something in them.
    const charts = D.require('viz/charts'); V.chart = await charts.save(charts.create('vega', V.p.shell.store.get().datasets.find((/** @type {any} */ d) => d.id === V.ids.table), 'People by town'));
  }

  /**
   * Texts that a module makes when it is loaded. The app reloads the page when the language is changed; this page changes it in place, so
   * they stay Swedish here unless the page was opened with ?lang=en, where they are asked for as well.
   */
  const AT_START = ['import.step.', 'doc.builtin.', 'starter.', 'site.codebook', 'modeldesc.card'];
  const english = new URLSearchParams(location.search).get('lang') === 'en';
  /** Names of others, as they are written. */
  const NAMES = ['Boverket Planbestämmelsekatalogen', 'Statistiska centralbyrån'];
  /** The models' own words: the site, a storey, a roof and the columns of the tables read from a model. */
  const DATA = ['Tomten', 'Plan 1', 'Tak', 'namn', 'typ', 'klassificering', 'egenskaper', 'beskrivning'];
  const left = (/** @type {string} */ x) => NAMES.some((n) => x.includes(n)) || DATA.includes(x) || (!english && /** @type {any} */ (words).atStart.some((/** @type {string} */ y) => x === y || (y.length > 5 && x.includes(y)) || (y.length > 200 && y.includes(x))));

  /** What is still in Swedish in a part of the page: its texts, tips and names. @param {Element} root @returns {string[]} */
  function swedish(root) {
    const out = new Set(); const own = 'table, dm-table, pre, code, .CodeMirror, [data-user-text]';
    const look = (/** @type {string} */ text, /** @type {Element} */ el, /** @type {string} */ how) => { const x = squash(text); if (!x || left(x)) return; const key = /** @type {any} */ (words).swedish.get(x); if (key) out.add(`SWEDISH ${how} "${x.slice(0, 80)}" (${key})`); else if (/[åäöÅÄÖ]/.test(x) && !/** @type {any} */ (words).english.has(x)) out.add(`SWEDISH? ${how} "${x.slice(0, 120)}" in ${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`); };
    for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
      // A dataset's and a folder's name in the list is the person's own.
      if (el.closest(own) || !seen(el) || el.closest(':is([data-key^="f:"], [data-key^="d:"]) .dm-tree-label')) continue;
      for (const n of Array.from(el.childNodes)) if (n.nodeType === 3) look(String(n.nodeValue), el, 'text');
      for (const name of ['data-tip', 'aria-label', 'placeholder', 'title']) if (el.hasAttribute(name)) look(String(el.getAttribute(name)), el, name);
    }
    return Array.from(out);
  }

  const word = (/** @type {any} */ el) => { const host = el.closest('[data-card], [data-pane-section], .dm-topbar, .dm-modebar, .dm-toolrow, .dm-left, .dm-right, .dm-center'); return `${el.tagName.toLowerCase()} "${(a11y.nameOf(el) || squash(el.textContent)).slice(0, 50)}" in ${host ? (host.getAttribute('data-card') || host.getAttribute('data-pane-section') || String(host.className).split(' ')[0]) : 'the page'}`; };
  /** Where what holds an element ends downwards: the panels that scroll it, and the window. @param {any} el */
  const edgeOf = (el) => { let out = innerHeight; for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) out = Math.min(out, p.getBoundingClientRect().bottom); return out; };
  /**
   * What hides an element that has the focus, in words, or ''. A browser may leave the lower part of what has the focus below the window's edge or the
   * panel's (WCAG 2.4.11 asks that it is not all hidden). @param {any} el @param {DOMRect} r
   */
  function coveredBy(el, r) {
    const middle = r.top + Math.min(r.height / 2, 40); const edge = edgeOf(el); const [x, y] = [r.left + r.width / 2, middle > edge && r.top < edge - 8 ? r.top + 4 : middle];
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return `OUTSIDE the window with the focus ${word(el)} ${Math.round(x)},${Math.round(y)}`;
    const at = document.elementFromPoint(x, y); if (!at || el.contains(at) || at.contains(el) || (el.localName === 'summary' && at.closest('.dm-collapsible-actions')) || at.closest('.dm-tooltip, .dm-toasts')) return '';
    if ((el.labels && Array.from(el.labels).some((/** @type {any} */ l) => l.contains(at))) || (el.closest('label') && el.closest('label').contains(at))) return '';
    return `COVERED with the focus ${word(el)} by ${word(at)} at ${Math.round(x)},${Math.round(y)}, from ${Math.round(r.top)} to ${Math.round(r.bottom)} in a panel that ends at ${Math.round(edge)}`;
  }
  /** Goes from stop to stop as the Tab key does. @param {Element} root @returns {Promise<string[]>} */
  async function keyboard(root) {
    const out = new Set(); let last = /** @type {{el: any, r: DOMRect}|null} */ (null);
    const look = (/** @type {any} */ el) => { const s = getComputedStyle(el); return [s.left, s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join('|'); };
    const about = (/** @type {any} */ el) => { const list = []; for (let p = el, i = 0; p && i < 3; p = p.parentElement, i++) list.push(look(p)); return list; };
    const stops = /** @type {any[]} */ (Array.from(root.querySelectorAll(STOPS))).filter((el) => el.tabIndex >= 0 && !el.disabled && seen(el) && !el.closest('[inert], .CodeMirror, .ol-viewport') && !(el.type === 'radio' && !el.checked));
    for (const el of stops) {
      if (!el.isConnected || !seen(el)) continue;
      if (document.activeElement && document.activeElement !== document.body) /** @type {any} */ (document.activeElement).blur();
      const before = about(el); el.focus({ focusVisible: true });
      if (document.activeElement !== el) { if (el.isConnected && seen(el)) out.add('NOFOCUS ' + word(el)); continue; }
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      let r = el.getBoundingClientRect(); const after = about(el);
      if (!after.some((x, i) => x !== before[i])) out.add('UNSEEN focus ' + word(el));
      let hidden = coveredBy(el, r);
      // The pane above it may still have been growing: a stop that is covered when all is calm is a fault.
      if (hidden) { await calm(); await wait(250); if (!el.isConnected || !seen(el)) continue; el.blur(); el.focus({ focusVisible: true }); await new Promise((f) => requestAnimationFrame(() => f(null))); r = el.getBoundingClientRect(); hidden = coveredBy(el, r); }
      if (hidden) out.add(hidden);
      // In one row the focus goes from left to right.
      if (last && last.el.isConnected && Math.abs(last.r.top - r.top) < 3 && Math.abs(last.r.height - r.height) < 3 && r.left < last.r.left - 2 && last.el.closest('.dm-topbar, .dm-toolrow, .dm-row-wrap, .dm-row') === el.closest('.dm-topbar, .dm-toolrow, .dm-row-wrap, .dm-row') && el.closest('.dm-topbar, .dm-toolrow, .dm-row-wrap, .dm-row')) out.add(`ORDER ${word(el)} stands before ${word(last.el)}`);
      last = { el, r };
    }
    if (document.activeElement) /** @type {any} */ (document.activeElement).blur();
    return Array.from(out);
  }

  /** @param {string} where @param {Set<string>} faults */
  async function check(where, faults, side = '') {
    // Under an open sheet the workspace is covered, and the Tab key does not stop there: the sheet is what is looked at.
    const root = side ? V.p.root.querySelector('.dm-' + side) : V.p.root; const add = (/** @type {string} */ x) => { if (!Array.from(faults).some((y) => y.endsWith(': ' + x))) faults.add(`${where}: ${x}`); };
    await calm(); await wait(150);
    for (const x of D.require('tests/screen-audit').audit(root)) if (!/^(SCROLL|TALL|PAGE)/.test(x)) add(x);
    // The page of the tests has its own list under the app, so the app's part is what is measured.
    if (V.p.root.scrollWidth > innerWidth + 1) add(`PAGE scrolls sideways ${V.p.root.scrollWidth} > ${innerWidth}`);
    for (const x of swedish(root)) add(x);
    for (const x of a11y.audit(root)) add(`${x.rule} ${x.element}`);
    for (const x of await keyboard(root)) add(x);
  }

  for (const kind of ['table', 'model']) for (const mode of MODES) {
    test(`narrow: ${mode} with the ${kind} in English, dark and by the keyboard (P-1126)`, async (assert) => {
      await start(); await open(mode, V.ids[kind]); const { root, shell } = V.p; const faults = /** @type {Set<string>} */ (new Set()); const shellEl = root.querySelector('.dm-shell');
      const tabs = () => { const el = root.querySelector('.dm-center dm-tabs'); return el ? /** @type {any[]} */ (Array.from(el.querySelectorAll('[role="tab"]'))).filter(seen) : []; };
      const way = mode === 'analysera' ? D.require('tests/open-check').tabs(root) : null; const names = way ? way.map((x) => x.name) : tabs().map((x) => squash(x.textContent)); const small = innerWidth < 1100;
      for (const name of names.length ? names : ['']) {
        const tab = way ? null : tabs().find((x) => squash(x.textContent) === name); if (way) { await /** @type {any} */ (way.find((x) => x.name === name)).go(); await wait(200); } if (tab && tab.getAttribute('aria-selected') !== 'true') { tab.click(); await wait(200); }
        if (shell.store.get().mode !== mode) { await open(mode, V.ids[kind]); continue; }
        if (small && shellEl.getAttribute('data-right') === 'sheet') shellEl.setAttribute('data-right', 'closed');
        await check(name || mode, faults);
        if (small) for (const side of ['right', 'left']) {
          if (side === 'left' && innerWidth >= 760) continue;
          const b = root.querySelector(`[data-panel-toggle="${side}"] button`) || root.querySelector(`[data-panel-toggle="${side}"]`); if (!b || !seen(b)) continue;
          b.click(); await wait(400); if (shellEl.getAttribute('data-' + side) !== 'sheet') { faults.add(`${name || mode}: the ${side} panel did not open`); continue; }
          await check(`${name || mode}, ${side} sheet`, faults, side); shellEl.setAttribute('data-' + side, 'closed'); await wait(100);
        }
      }
      assert.deepEqual(Array.from(faults), [], `${names.length || 1} views at ${innerWidth} px`);
      return `${names.length || 1} views`;
    }, 240000);
  }

  test('narrow: a column chosen in the table opens the panel with its answer in a narrow window, and leaves a hidden one hidden in a wide (P-3183)', async (assert) => {
    await start(); await open('bearbeta', V.ids.table); const { root, shell } = V.p; const el = root.querySelector('.dm-shell'); const was = el.getAttribute('data-right');
    try {
      // The tests before may have left the dataset on its map.
      await waitFor(() => root.querySelector('.dm-center dm-table, .dm-center [data-view-tabs]'), 15000, 'the dataset shown'); const views = root.querySelector('.dm-center [data-view-tabs]'); if (views) views.dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'table' } }));
      const table = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center dm-table'), 15000, 'the table')); await waitFor(() => table.columns && table.columns.length, 10000, 'its columns');
      el.setAttribute('data-right', 'closed'); const column = table.columns.find((c) => !/^rowid$/.test(c.key));
      table.dispatchEvent(new CustomEvent('dm-column', { detail: { column } })); await wait(300);
      assert.equal(el.getAttribute('data-right'), innerWidth < 1100 ? 'sheet' : 'closed');
    } finally { if (shell.closeSheets) shell.closeSheets(); el.setAttribute('data-right', innerWidth < 1100 ? 'closed' : was || 'open'); }
    return `at ${innerWidth} px`;
  }, 60000);

  test('narrow: the Tab key takes an open sheet before what lies under it, and closes it on the way out (P-1126)', async (assert) => {
    if (innerWidth >= 1100) return 'the panels are columns';
    await start(); await open('hantera', V.ids.table); const { root, shell } = V.p; const el = root.querySelector('.dm-shell');
    const tab = () => document.activeElement && document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    const toggle = root.querySelector('[data-panel-toggle="right"] button'); const under = Array.from(root.querySelectorAll('.dm-center button')).find((x) => seen(x) && !(/** @type {any} */ (x).disabled));
    toggle.click(); await wait(300); assert.equal(el.getAttribute('data-right'), 'sheet');
    toggle.focus(); tab(); under.focus(); const at = document.activeElement;
    assert.ok(at && at.closest('[data-sheet-close="right"]'), 'the sheet comes first'); assert.equal(el.getAttribute('data-right'), 'sheet');
    tab(); under.focus(); assert.equal(el.getAttribute('data-right'), 'closed', 'on the way out the sheet closes'); assert.equal(document.activeElement, under);
    // The app's own moves of the focus close nothing.
    shell.showInspector(); await wait(100); under.blur(); document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); under.focus(); assert.equal(el.getAttribute('data-right'), 'sheet'); shell.closeSheets();
    return undefined;
  }, 60000);

  test('narrow: what takes the focus with only a few pixels in sight at the edge of a panel or a view is scrolled into it, from above and from below', async (assert) => {
    const { h } = D.require('ui/base');
    for (const kind of ['dm-pane-body', 'dm-center', 'dm-view-body', 'dm-fill', 'dm-board', 'dm-plan-text', 'dm-viz-side']) {
      const rows = Array.from({ length: 12 }, (_, i) => h('button', { type: 'button', style: 'flex:none; height:40px;', text: 'Row ' + i })); const pane = h('div', { class: kind, style: 'position:fixed; display:flex; flex-direction:column; left:0; top:0; width:200px; height:200px; min-height:0; max-height:none; padding:0; gap:0; z-index:9;' }, rows); const root = h('div', { class: 'dm-view-frame', style: 'position:static; height:0; min-height:0;' }, pane); document.body.append(root);
      const whole = (/** @type {HTMLElement} */ el) => { const a = el.getBoundingClientRect(); const b = pane.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; };
      try {
        pane.scrollTop = 45; rows[6].focus(); await wait(60); assert.ok(whole(rows[6]), `${kind}: the next one below: ${pane.scrollTop}`); rows[6].blur();
        pane.scrollTop = 195; rows[4].focus(); await wait(60); assert.ok(whole(rows[4]), `${kind}: the one before, above: ${pane.scrollTop}`);
      } finally { root.remove(); }
    }
    return 'ok';
  });

  test('narrow: cleanup', async () => {
    const made = (V.p && V.p.made) || []; i18n.setLanguage(was.language, { persist: false }); theme.set(was.theme); const said = await end(); if (V.chart) await D.require('viz/charts').remove(V.chart.id);
    for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    return said;
  }, 60000);
})();
