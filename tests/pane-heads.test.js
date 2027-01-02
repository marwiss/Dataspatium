// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the side panels without heads (B-152): no visible head in any mode, the panels' names for screen readers (B-81.2),
 * Urval in the object panel's foot only while there is a selection, the sheets' close buttons at 1 000 and 700 px, and the
 * panels' sections (F589, ui/pane-sections): one part alone has no section, several fold and remember their folds per mode, also in
 * the inspector of every mode (B-154, B-151).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); D.require('tests/harness').restores('dataspatium.document.template');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }

  /** What a side panel shows above its content: nothing but the sheet's close button, which is hidden outside sheets. */
  const headless = (aside) => {
    const first = Array.from(aside.children).find((el) => el.tagName !== 'DM-SPLITTER');
    return !aside.querySelector('.dm-pane-head') && (first.classList.contains('dm-pane-body') || first.classList.contains('dm-sheet-close'));
  };

  test('panels: no visible head on the object panel or the inspector in any of the ten modes, each named for screen readers', async (assert) => {
    const { MODES } = D.require('ui/shell');
    const names = {};
    await withApp(async (shell, root) => {
      const left = /** @type {HTMLElement} */ (root.querySelector('aside.dm-left'));
      const right = /** @type {HTMLElement} */ (root.querySelector('aside.dm-right'));
      for (const mode of MODES) {
        await shell.activate(mode);
        await wait(0);
        assert.ok(headless(left) && headless(right), mode + ': no head');
        for (const aside of [left, right]) {
          const text = Array.from(aside.children).filter((el) => !el.classList.contains('dm-pane-body') && !el.classList.contains('dm-pane-foot')).map((el) => (el.getClientRects().length ? el.textContent.trim() : '')).join('');
          assert.equal(text, '', mode + ': no text outside the content and the foot');
        }
        names[mode] = [left.getAttribute('aria-label'), right.getAttribute('aria-label')];
        assert.equal(names[mode][0], t(mode === 'inhamta' ? 'import.sources' : 'shell.datasets'), mode + ': the object panel\'s name (B-81.2)');
        assert.equal(names[mode][1], t('shell.inspector'), mode + ': the inspector\'s name');
      }
      // The names follow the mode when it changes back.
      await shell.activate('inhamta');
      assert.equal(left.getAttribute('aria-label'), t('import.sources'));
      await shell.activate('hantera');
      assert.equal(left.getAttribute('aria-label'), t('shell.datasets'));
    });
    return MODES.length + ' modes';
  }, 60000);

  test('panels: Urval is in a foot under the object panel only while something is selected, and keeps its menu', async (assert) => {
    const selection = D.require('data/selection');
    selection.clear();
    await withApp(async (shell, root) => {
      const foot = /** @type {HTMLElement} */ (root.querySelector('aside.dm-left > .dm-pane-foot'));
      const btn = /** @type {HTMLElement} */ (foot && foot.querySelector('.dm-pane-selection'));
      assert.ok(foot && btn, 'the foot holds Urval');
      assert.ok(foot.nextElementSibling && foot.nextElementSibling.tagName === 'DM-SPLITTER' && foot.previousElementSibling.classList.contains('dm-pane-body'), 'under the content');
      // The panel shown, as a column or (under 760 px) as a sheet.
      shell.el.setAttribute('data-left', matchMedia('(max-width: 759px)').matches ? 'sheet' : 'open');
      assert.ok(foot.hidden && !foot.getClientRects().length, 'no foot without a selection');
      try {
        selection.set({ datasetId: 'urval-prov', rowids: [3, 5] });
        assert.ok(!foot.hidden && foot.getClientRects().length && !btn.hidden, 'shown with a selection');
        assert.ok(btn.textContent.includes('2'), btn.textContent);
        assert.ok(btn.getAttribute('aria-label') && (btn.getAttribute('data-tip') || btn.getAttribute('title')), 'a name and a tip');
        btn.click();
        const dlg = await (async () => { for (let i = 0; i < 50; i++) { const d = document.querySelector('dialog[open]'); if (d) return d; await wait(20); } return null; })();
        assert.ok(dlg && dlg.querySelector('[data-action="clear"]'), 'its menu');
        /** @type {HTMLElement} */ (dlg.querySelector('[data-action="clear"]')).click();
        await (async () => { for (let i = 0; i < 50 && selection.get(); i++) await wait(20); })();
        assert.equal(selection.get(), null, 'Rensa clears it');
        assert.ok(foot.hidden && btn.hidden, 'and the foot goes');
      } finally { selection.clear(); }
    });
    return 'ok';
  }, 30000);

  test('panels: a side panel shown as a sheet has a close button in its corner, which closes it and gives the focus back', async (assert) => {
    await withApp(async (shell, root) => {
      for (const side of /** @type {Array<'left'|'right'>} */ (['left', 'right'])) {
        const aside = root.querySelector('aside.dm-' + side);
        const close = /** @type {any} */ (aside.querySelector(`:scope > .dm-sheet-close[data-sheet-close="${side}"]`));
        assert.ok(close, side + ': the button');
        shell.el.setAttribute('data-' + side, 'open');
        assert.ok(!close.getClientRects().length, side + ': hidden in a column');
        shell.el.setAttribute('data-' + side, 'sheet');
        assert.ok(close.getClientRects().length, side + ': shown in a sheet');
        const b = close.querySelector('button');
        assert.ok(b.getAttribute('aria-label') === t('shell.sheet.close') && b.getAttribute('data-tip') === t('shell.sheet.close'), side + ': a name and a tip');
        b.click();
        await wait(0);
        assert.equal(shell.el.getAttribute('data-' + side), 'closed', side + ': closed');
        assert.equal(document.activeElement, shell.panelToggles[side].querySelector('button'), side + ': the focus on the top bar\'s button for the panel');
        shell.el.setAttribute('data-' + side, 'open');
      }
    });
    return 'ok';
  }, 30000);

  /**
   * The shell's markup in a frame of the given width with the app's style sheets, so that the breakpoints apply as in a window
   * that wide (the frame has this page's origin; the copy has no handlers, which the test above covers).
   */
  async function inFrame(shellEl, width, fn, height = 800) {
    // Within the window, though not seen: Safari gives a frame outside it one animation frame every tenth second.
    const frame = document.createElement('iframe');
    frame.style.cssText = `position:fixed; left:0; top:0; opacity:0; pointer-events:none; width:${width}px; height:${height}px; border:0;`;
    document.body.appendChild(frame);
    try {
      const doc = frame.contentDocument;
      const sheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => /** @type {HTMLLinkElement} */ (l).href);
      await Promise.all(sheets.map((href) => new Promise((resolve) => { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.onload = resolve; l.onerror = resolve; doc.head.appendChild(l); })));
      const copy = doc.importNode(shellEl, true);
      doc.body.appendChild(copy);
      return await fn(copy, frame.contentWindow);
    } finally { frame.remove(); }
  }

  test('panels: the sheets\' close buttons at 1 000 px (the inspector) and 700 px (both panels) are 44 px in the sheet\'s top corner', async (assert) => {
    const out = [];
    await withApp(async (shell) => {
      for (const [width, sides] of /** @type {Array<[number, Array<'left'|'right'>]>} */ ([[1000, ['right']], [700, ['left', 'right']]])) {
        await inFrame(shell.el, width, async (copy, win) => {
          assert.ok(win.matchMedia('(max-width: 1099px)').matches, width + ': under the inspector\'s breakpoint');
          for (const side of sides) {
            const shown = /** @type {HTMLElement} */ (copy.querySelector('.dm-toolrow')); shown.style.display = 'flex'; shown.style.minHeight = '44px';
            copy.setAttribute('data-left', 'closed');
            copy.setAttribute('data-right', 'closed');
            copy.setAttribute('data-' + side, 'sheet');
            await new Promise((r) => win.requestAnimationFrame(() => r(null)));
            await wait(200);
            const aside = copy.querySelector('aside.dm-' + side);
            const box = aside.getBoundingClientRect();
            assert.ok(win.getComputedStyle(aside).position === 'absolute' && box.left >= -1 && box.right <= width + 1, `${width} ${side}: a sheet in view (${Math.round(box.left)}–${Math.round(box.right)})`);
            const row = copy.querySelector('.dm-toolrow'); const top = copy.querySelector('.dm-topbar');
            assert.ok(row && row.getBoundingClientRect().height > 0 && box.bottom <= row.getBoundingClientRect().top + 1, `${width} ${side}: ends at the tool row, not on it (P-284): ${box.bottom} and ${row.getBoundingClientRect().top}`);
            assert.ok(top && Math.abs(box.top - top.getBoundingClientRect().bottom) < 2, `${width} ${side}: right under the top bar`);
            const b = aside.querySelector(':scope > .dm-sheet-close button');
            const r = b.getBoundingClientRect();
            assert.ok(r.width >= 44 && r.height >= 44, `${width} ${side}: 44 px (${r.width}×${r.height})`);
            assert.ok(r.top - box.top < 16 && box.right - r.right < 16, `${width} ${side}: in the top corner`);
            const content = aside.querySelector(':scope > .dm-pane-body').getBoundingClientRect();
            assert.ok(content.top >= r.bottom - 1, `${width} ${side}: above the content, not over it`);
            out.push(width + ' ' + side);
          }
          copy.setAttribute('data-right', 'open');
          copy.setAttribute('data-left', 'open');
          if (width === 1000) assert.ok(!copy.querySelector('aside.dm-left > .dm-sheet-close').getClientRects().length, '1000: the object panel is a column, without the button');
        });
      }
    });
    return out.join(', ');
  }, 30000);
  test('panels: a press beside a sheet closes it and never reaches the view, and Back closes an open sheet before it leaves (B-168)', async (assert) => {
    await withApp(async (shell) => {
      const view = document.createElement('button'); view.type = 'button'; view.textContent = 'Vy'; shell.slots.center.appendChild(view);
      const heard = /** @type {string[]} */ ([]); for (const type of ['pointerdown', 'pointerup', 'click']) view.addEventListener(type, () => heard.push(type));
      const press = () => { for (const type of ['pointerdown', 'pointerup']) view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 5 })); view.click(); };
      const state = () => shell.el.getAttribute('data-right');
      const open = async () => { shell.el.setAttribute('data-right', 'sheet'); await wait(0); };
      const back = () => new Promise((resolve) => { window.addEventListener('popstate', () => setTimeout(resolve, 30), { once: true }); history.back(); });
      await open(); press();
      assert.deepEqual([state(), heard.length], ['closed', 0], 'closed, and nothing more');
      press();
      assert.deepEqual(heard, ['pointerdown', 'pointerup', 'click'], 'the next press is the view\'s');
      // The mode changes under the sheet: Back closes the sheet, and neither the mode nor the address goes back.
      await shell.activate('hantera'); await open(); await shell.activate('soka'); await back();
      assert.deepEqual([state(), shell.store.get().mode, location.hash], ['closed', 'soka', '#/soka']);
      await wait(100); assert.equal(shell.store.get().mode, 'soka', 'nor a moment later');
      await open(); await back(); assert.equal(state(), 'closed', 'again');
    });
    return 'ok';
  }, 30000);

  test('panels: a sheet opened while the browser is on its way back, or left open by a link, is closed by the next Back (P-3283)', async (assert) => {
    await withApp(async (shell) => {
      const state = () => shell.el.getAttribute('data-left'); const guarded = () => !!(history.state && history.state.dmSheet);
      const set = async (/** @type {string} */ to) => { shell.el.setAttribute('data-left', to); await wait(0); };
      const step = (/** @type {() => void} */ go) => new Promise((resolve) => { window.addEventListener('popstate', () => setTimeout(resolve, 30), { once: true }); go(); });
      const real = history.back; const back = () => step(() => real.call(history));
      // The app's own steps are held, so that the order is the test's and not the machine's.
      let held = 0; history.back = () => { held++; };
      // Nor does the shell's own second of waiting for a step that never comes run out meanwhile.
      const timer = globalThis.setTimeout; /** @type {any} */ (globalThis).setTimeout = (/** @type {any} */ fn, /** @type {number} */ ms, /** @type {any[]} */ ...rest) => (ms === 1000 ? 0 : timer(fn, ms, ...rest));
      try {
        await shell.activate('hantera'); await shell.activate('soka');
        await set('sheet'); await set('closed'); await back();
        assert.equal(held, 1, 'no sheet: the app goes on to what lay before'); await set('sheet'); await back();
        assert.deepEqual([state(), guarded(), shell.store.get().mode], ['sheet', true, 'hantera'], 'opened before the step was taken: it stays, over the mode before');
        await back(); assert.deepEqual([state(), shell.store.get().mode], ['closed', 'hantera'], 'and Back closes it');
        // The same with the step that takes the settings' entry away.
        shell.openSettings(); const page = () => document.querySelector('dialog[open] [data-page="settings"]');
        for (let i = 0; i < 200 && !(page() && history.state && history.state.dmSettings); i++) await wait(25);
        /** @type {any} */ (page()).closest('dialog').querySelector('.dm-dialog-actions button').click();
        for (let i = 0; i < 200 && held < 2; i++) await wait(5);
        assert.equal(held, 2, 'the settings are closed'); await set('sheet'); await back();
        assert.deepEqual([state(), guarded()], ['sheet', true], 'opened as the settings closed: it stays'); await back(); assert.equal(state(), 'closed', 'and Back closes it');
        // A link followed with a sheet open has an entry of its own.
        await set('sheet'); await step(() => { location.hash = '#/soka'; }); await wait(50);
        assert.deepEqual([state(), guarded(), shell.store.get().mode], ['sheet', true, 'soka'], 'after a link'); await back();
        assert.deepEqual([state(), shell.store.get().mode, location.hash], ['closed', 'soka', '#/soka'], 'Back closes the sheet and not the mode');
      } finally { delete (/** @type {any} */ (history)).back; globalThis.setTimeout = timer; }
    });
    return 'ok';
  }, 30000);

  test('panels: ordinary buttons, small ones and fields are 44 px in a narrow window whatever points, and so are the modes at 768 px; a wide window keeps them compact', async (assert) => {
    await withApp(async (shell) => {
      for (const width of [1400, 1000, 768]) {
        await inFrame(shell.el, width, (copy, win) => {
          const box = copy.ownerDocument.createElement('div'); copy.ownerDocument.body.appendChild(box);
          box.innerHTML = '<dm-button><button>A</button></dm-button><dm-button size="sm"><button>B</button></dm-button><dm-button size="sm" icon-only><button>C</button></dm-button><input class="dm-field"><dm-table style="height:auto"><dm-button size="sm"><button>D</button></dm-button></dm-table>';
          const sizes = Array.from(box.querySelectorAll('button, input')).map((el) => Math.round(el.getBoundingClientRect().height));
          // Wide, the size depends on what points at this machine's screen.
          if (width < 1100) assert.deepEqual(sizes, [44, 44, 44, 44, 26], width + ' px'); else if (!win.matchMedia('(pointer: coarse)').matches) assert.deepEqual(sizes, [32, 26, 26, 32, 26], width + ' px');
          if (width < 1100) assert.ok(box.querySelector('[icon-only] button').getBoundingClientRect().width >= 43.5, 'as wide');
          const tab = copy.ownerDocument.createElement('div'); tab.innerHTML = '<dm-tabs class="dm-tabs-tight"><div role="tablist"><button role="tab">R</button></div></dm-tabs>'; box.append(tab);
          if (width < 1100 || win.matchMedia('(any-pointer: coarse)').matches) { const r = tab.querySelector('[role="tab"]').getBoundingClientRect(); assert.ok(r.width >= 43.5 && r.height >= 43.5, `a tab of one letter at ${width} px: ${r.width} x ${r.height}`); }
          const nav = copy.querySelector('nav.dm-modes'); const modes = Array.from(nav.children);
          if (width < 1100) assert.ok(modes.length === 10 && modes.every((b) => b.getBoundingClientRect().width >= 43.5 && b.getBoundingClientRect().height >= 43.5), width + ' px: ' + modes.map((b) => Math.round(b.getBoundingClientRect().width)).join(', '));
          console.log(`DATASPATIUM-LOG: the modes at ${width} px: ${nav.scrollWidth} px in ${nav.clientWidth}`);
        });
      }
    });
    return 'ok';
  }, 30000);


  test('top bar: under 1 100 px every mode has its name under its icon at the same place whichever is chosen, in a row of its own under the buttons (P-1647, P-2401)', async (assert) => {
    const out = /** @type {string[]} */ ([]);
    await withApp(async (shell) => {
      for (const width of [1000, 768, 700, 390, 360]) await inFrame(shell.el, width, (copy) => {
        const bar = copy.querySelector('.dm-topbar'); const nav = copy.querySelector('nav.dm-modes'); const modes = Array.from(nav.children); const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
        /** @type {number[][]} */ const stood = [];
        for (const cur of modes) {
          for (const b of modes) if (b === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
          shell.fitTopbar.call({ topbar: bar, modeNav: nav, markMore() {} }); const at = `${width} px, ${cur.textContent}: `; const n = box(nav);
          for (const b of modes) { const i = box(b.querySelector('dm-icon')); const r = box(b.querySelector('span')); const f = box(b); assert.ok(r.width > 0 && r.top >= i.bottom - 0.5 && r.bottom <= f.bottom + 0.5 && r.left >= f.left && r.right <= f.right, at + b.textContent + ' under its icon'); assert.ok(f.width >= 43.5 && f.height >= 43.5, at + '44 px'); }
          assert.ok(box(cur).left >= n.left - 1 && box(cur).right <= n.right + 1, at + 'the chosen one in sight');
          stood.push(modes.map((b) => Math.round(box(b).left - n.left + nav.scrollLeft)));
        }
        assert.ok(stood.every((x) => String(x) === String(stood[0])), `${width} px: none moves when another is chosen`);
        const buttons = box(copy.querySelector('.dm-topbar-right')); const n = box(nav); nav.scrollLeft = 0; const seen = modes.filter((b) => box(b).right <= n.right + 1).length;
        out.push(`${width} px: ${seen} modes, ${nav.scrollWidth} px in ${nav.clientWidth}, the bar ${Math.round(box(bar).height)} px`);
        assert.ok(n.top >= buttons.bottom - 1 && box(bar).height <= 96, 'two rows: ' + out.at(-1)); assert.ok(seen >= (width >= 700 ? 10 : 5), out.at(-1));
        assert.ok(buttons.right <= width + 1, 'the buttons lie in the window'); assert.ok(box(copy.querySelector('.dm-center')).top >= box(bar).bottom - 1, 'the view under the bar');
      });
      // A phone on its side has no height to spare: one row, scrolled, with the names.
      await inFrame(shell.el, 844, (copy) => {
        const bar = copy.querySelector('.dm-topbar'); const nav = copy.querySelector('nav.dm-modes'); const box = (/** @type {Element} */ el) => el.getBoundingClientRect(); const cur = nav.lastElementChild;
        for (const b of nav.children) if (b === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        shell.fitTopbar.call({ topbar: bar, modeNav: nav, markMore() {} });
        assert.ok(box(bar).height <= 49 && box(cur).right <= box(nav).right + 1 && box(cur.querySelector('span')).bottom <= box(bar).bottom, `on its side: ${Math.round(box(bar).height)} px, ${nav.scrollWidth} px in ${nav.clientWidth}`);
      }, 390);
    });
    console.log('DATASPATIUM-LOG: the names under the icons: ' + out.join('; ')); return out.join('; ');
  }, 60000);

  test('top bar: the modes\' names are whole in all languages and at every text size, on a tablet and a phone (P-2401)', async (assert) => {
    const i18n = D.require('ui/i18n'); const theme = D.require('ui/theme'); const had = new Set(i18n.loaded()); /** @type {string[]} */ const out = []; const codes = i18n.LANGUAGES.map((/** @type {any} */ l) => l.code); assert.equal(codes.length, 3);
    try {
      for (const code of codes) await i18n.loadLanguage(code);
      await withApp(async (shell) => {
        for (const width of [1000, 768, 390]) await inFrame(shell.el, width, (copy) => {
          const bar = copy.querySelector('.dm-topbar'); const nav = copy.querySelector('nav.dm-modes'); const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
          for (const size of theme.TEXT_SIZES) {
            const html = copy.ownerDocument.documentElement; if (size === 'normal') html.removeAttribute('data-text'); else html.setAttribute('data-text', size);
            let most = 0;
            for (const code of codes) {
              for (const b of nav.children) b.querySelector('span').textContent = i18n.tIn(code, 'mode.' + b.getAttribute('data-mode'));
              shell.fitTopbar.call({ topbar: bar, modeNav: nav, markMore() {} }); most = Math.max(most, nav.scrollWidth);
              for (const b of nav.children) { const r = box(b.querySelector('span')); const f = box(b); assert.ok(r.width > 0 && r.left >= f.left && r.right <= f.right && r.bottom <= f.bottom + 0.5 && r.top >= box(b.querySelector('dm-icon')).bottom - 0.5 && f.height <= 45, `${width} px, ${size}, ${code}: ${b.textContent} ${Math.round(r.width)}x${Math.round(r.height)} in ${Math.round(f.width)}x${Math.round(f.height)}`); }
              if (width >= 768) assert.ok(nav.scrollWidth <= nav.clientWidth + 1, `${width} px, ${size}, ${code}: all ten without scrolling: ${nav.scrollWidth} in ${nav.clientWidth}`);
            }
            out.push(`${width} ${size}: ${most}`);
          }
          // A typeface wider than this engine's: the measuring holds, whatever the letters' width (P-3011). In the language with the
          // longest row, its letters set further apart until the row is too long for the steps.
          if (width === 768) {
            const fit = () => shell.fitTopbar.call({ topbar: bar, modeNav: nav, markMore() {} }); let tried = 0; /** @type {Set<string>} */ const steps = new Set(); let widest = 0; let longest = '';
            const say = (/** @type {string} */ code) => { for (const b of nav.children) b.querySelector('span').textContent = i18n.tIn(code, 'mode.' + b.getAttribute('data-mode')); };
            for (const code of codes) { say(code); const sum = Array.from(nav.children, (b) => box(b.querySelector('span')).width).reduce((a, x) => a + x, 0); if (sum > widest) { widest = sum; longest = code; } }
            say(longest); let natural = 0;
            for (let space = 0; natural <= nav.clientWidth + 50 && space < 6; space += 0.05) {
              for (const b of nav.children) b.style.letterSpacing = space + 'px';
              fit(); const now = nav.scrollWidth; const used = ['1', '2'].filter((n) => bar.classList.contains('dm-fit-modes-' + n)); const first = Array.from(nav.children, (b) => box(b).left);
              for (const n of used) bar.classList.remove('dm-fit-modes-' + n); natural = nav.scrollWidth;
              if (natural <= nav.clientWidth + 1) { if (natural <= nav.clientWidth) assert.equal(used.length, 0, `${natural} px has room as it is`); continue; } // one more may be rounding
              if (natural > nav.clientWidth + 50) { if (!used.length) assert.ok(now > nav.clientWidth, 'what cannot be shown whole keeps its size and is scrolled'); continue; }
              tried++; steps.add(used.join('+')); assert.ok(used.length && now <= nav.clientWidth + 1, `letters ${space.toFixed(2)} px apart: ${natural} px made ${now} in ${nav.clientWidth}`);
              fit(); assert.deepEqual(Array.from(nav.children, (b) => box(b).left), first, 'fitted again it stands as it stood');
            }
            for (const b of nav.children) b.style.letterSpacing = ''; assert.ok(tried > 2, `rows a little too long were tried: ${tried}, ${longest} up to ${natural} px in ${nav.clientWidth}`); out.push(`wider letters in ${longest}: ${tried} rows made to fit by the steps ${[...steps].join(' and ')}`);
          }
        });
      });
    } finally { for (const code of codes) if (!had.has(code)) i18n.unloadLanguage(code); }
    console.log('DATASPATIUM-LOG: the widest row of modes: ' + out.join(', ')); return 'ok';
  }, 60000);

  test('top bar: the magnifying glass stands beside the assistant at 1 400 px, and is in sight down to a phone, in every language (B-439)', async (assert) => {
    const i18n = D.require('ui/i18n'); const had = new Set(i18n.loaded()); /** @type {string[]} */ const out = []; const codes = i18n.LANGUAGES.map((/** @type {any} */ l) => l.code);
    try {
      for (const code of codes) await i18n.loadLanguage(code);
      await withApp(async (shell) => {
        for (const width of [1400, 1280, 1100, 1000, 768, 390, 360]) await inFrame(shell.el, width, (copy) => {
          const bar = copy.querySelector('.dm-topbar'); const nav = copy.querySelector('nav.dm-modes'); const ai = bar.querySelector('.dm-tb-assistant'); ai.hidden = false; const glass = bar.querySelector('.dm-tb-palette'); const seen = (/** @type {Element} */ el) => el.getClientRects().length > 0;
          for (const code of codes) {
            for (const b of nav.children) b.querySelector('span').textContent = i18n.tIn(code, 'mode.' + b.getAttribute('data-mode'));
            shell.fitTopbar.call({ topbar: bar, modeNav: nav, markMore() {} }); const steps = Array.from(bar.classList).filter((c) => /^dm-fit-\d/.test(c)).length; const r = glass.getBoundingClientRect();
            out.push(`${width} ${code}: ${steps} steps, the glass ${seen(glass) ? 'seen' : 'away'}, the assistant ${seen(ai) ? 'seen' : 'away'}`);
            for (const x of ['language', 'settings']) { const el = bar.querySelector('[data-topbar-' + x + ']'); const q = el.getBoundingClientRect(); assert.ok(seen(el) && q.left >= 0 && q.right <= width, x + ', ' + out.at(-1)); }
            assert.ok(seen(glass) && r.left >= 0 && r.right <= width, out.at(-1)); if (width === 1400 || width === 768) assert.ok(seen(ai), out.at(-1));
          }
        });
      });
    } finally { for (const code of codes) if (!had.has(code)) i18n.unloadLanguage(code); }
    console.log('DATASPATIUM-LOG: the magnifying glass: ' + out.join('; ')); return out.join('; ');
  }, 60000);

  test('panels: Inhämta is no wider than a phone\'s screen: its steps go on to a second row, each still named (P-2386)', async (assert) => {
    await withApp(async (shell, root) => {
      await shell.activate('inhamta'); const until = Date.now() + 5000;
      while (!root.querySelector('.dm-center dm-stepper .dm-step') && Date.now() < until) await wait(30);
      for (const width of [390, 360]) await inFrame(shell.el, width, (copy) => {
        const center = copy.querySelector('.dm-center'); const steps = Array.from(center.querySelectorAll('dm-stepper .dm-step'));
        assert.ok(steps.length >= 3, 'the steps'); assert.ok(center.scrollWidth <= center.clientWidth + 1, `${width} px: ${center.scrollWidth} in ${center.clientWidth}`);
        for (const x of steps) { const r = x.getBoundingClientRect(); assert.ok(r.right <= width + 1 && x.lastElementChild.getBoundingClientRect().width > 0, width + ' px: ' + x.textContent); }
      });
    });
    return 'ok';
  }, 30000);

  test('top bar: every mode is named at 1 280 px, and a row too short for the modes says at its edges that there are more (P-1505)', async (assert) => {
    if (innerWidth < 1100) return 'skipped in a narrow window';
    await withApp(async (shell, root) => {
      const nav = /** @type {HTMLElement} */ (root.querySelector('nav.dm-modes')); const frame = /** @type {HTMLElement} */ (nav.parentElement);
      const named = () => Array.from(nav.children).filter((b) => b.querySelector('span').getBoundingClientRect().width > 0).length;
      const signs = () => Array.from(frame.querySelectorAll('.dm-modes-more')).filter((x) => x.getClientRects().length).map((x) => x.getAttribute('data-side'));
      // The bar itself too: with a touch screen the panes under it do not get as narrow as this in a wide window.
      const at = (/** @type {number} */ px) => { root.style.width = px + 'px'; shell.topbar.style.width = px + 'px'; shell.fitTopbar(); };
      await shell.activate('inhamta');
      for (const px of [1400, 1280]) { at(px); console.log(`DATASPATIUM-LOG: the modes in ${px} px: ${nav.scrollWidth} px, ${shell.topbar.className}`); assert.equal(named(), 10, px + ' px: every name'); assert.deepEqual(signs(), [], px + ' px: no more to the side'); }
      // With a touch screen the buttons beside the row are 44 px each: the narrowest bar whose row has room for a mode between its signs.
      let narrow = 420; at(narrow); while (nav.clientWidth < 140 && narrow < 800) at(narrow += 40);
      console.log(`DATASPATIUM-LOG: the short row: ${nav.clientWidth} of ${nav.scrollWidth} px in a bar of ${narrow} px`);
      assert.deepEqual(signs(), ['end'], 'more to the right');
      await shell.activate('dela'); assert.deepEqual(signs(), ['start'], 'and to the left from the last');
      nav.scrollLeft = (nav.scrollWidth - nav.clientWidth) / 2; shell.markMore(); assert.deepEqual(signs(), ['start', 'end'], 'both from the middle');
      await shell.activate('kontrollera'); const n = nav.getBoundingClientRect(); const c = nav.querySelector('[aria-current="page"]').getBoundingClientRect();
      assert.ok(c.left >= n.left + 23 && c.right <= n.right - 23, 'the active one clear of the edges');
    });
    return 'ok';
  }, 30000);

  test('touch targets: a table\'s column heads, and Tidplan\'s rows, folds and steps, are 44 px in narrow windows and with a touch screen (P-761)', async (assert) => {
    const { h } = D.require('ui/base'); const { button } = D.require('ui/basic');
    const table = /** @type {any} */ (h('dm-table', { style: { display: 'block', height: '200px' } }));
    const box = h('div', null, table, h('section', { class: 'dm-model-strip' }, h('div', { class: 'dm-model-strip-head' }, button({ label: 'Nästa', icon: 'chevron-right', 'icon-only': true, size: 'sm' })),
      h('div', { class: 'dm-gantt' }, h('div', { class: 'dm-gantt-row' }, h('div', { class: 'dm-gantt-name' }, h('button', { type: 'button', class: 'dm-gantt-fold' }, h('dm-icon', { name: 'chevron-down' })), h('button', { type: 'button', class: 'dm-gantt-label', text: 'Moment' }))))));
    document.body.appendChild(box);
    const out = [];
    try {
      table.setData({ columns: [{ key: 'a', label: 'a', type: 'text' }, { key: 'b', label: 'b', type: 'text' }], rowCount: 1, rowProvider: async () => [['1', '2']] });
      await wait(50);
      for (const width of [1300, 1000, 700]) {
        await inFrame(box, width, async (copy, win) => {
          const wide = !win.matchMedia('(max-width: 1099px), (any-pointer: coarse)').matches;
          const size = (sel) => { const el = copy.querySelector(sel); assert.ok(el, sel); const r = el.getBoundingClientRect(); return [r.width, r.height]; };
          const head = size('.dm-th:not(.dm-rownum)')[1]; const fold = size('.dm-gantt-fold'); const step = size('.dm-model-strip-head dm-button > button'); const row = size('.dm-gantt-row')[1];
          out.push(`${width}: ${[head, row, ...fold, ...step].map(Math.round).join(' ')}`);
          if (wide) assert.ok(head === 34 && fold[0] < 30 && row < 30, `${width}: as before with a mouse: ${out[out.length - 1]}`);
          else assert.ok([head, ...fold, ...step].every((v) => v >= 43.5) && row >= 43.5, `${width}: 44 px: ${out[out.length - 1]}`);
          assert.ok(size('.dm-gantt-label')[0] > 0 && copy.querySelector('.dm-gantt-label').getBoundingClientRect().left >= copy.querySelector('.dm-gantt-fold').getBoundingClientRect().right - 1, width + ': the name beside the fold');
        });
      }
    } finally { box.remove(); }
    return out.join(', ');
  }, 30000);
  test('pane sections: one part alone is shown as it is, several are sections that fold, with their buttons beside the heading', async (assert) => {
    const sections = D.require('ui/pane-sections');
    const tree = D.require('ui/tree');
    const memory = 'pane.test.' + Date.now();
    const box = document.createElement('div');
    document.body.appendChild(box);
    try {
      const a = document.createElement('p'); a.textContent = 'A';
      const b = document.createElement('p'); b.textContent = 'B';
      assert.deepEqual(sections.render(box, memory, [{ id: 'a', title: 'Första', content: a }, null, { id: 'empty', title: 'Tom', content: [] }]), [], 'one with content: no sections');
      assert.ok(box.firstChild === a && box.childNodes.length === 1 && !box.querySelector('dm-collapsible, summary'), 'the part alone, without a heading');
      const btn = D.require('ui/basic').button({ label: 'Ny', icon: 'plus', 'icon-only': true, variant: 'ghost', onClick: () => {} });
      const drawn = sections.render(box, memory, [{ id: 'a', title: 'Första', content: a }, { id: 'b', title: 'Andra', content: b, actions: [btn], count: 2 }]);
      assert.equal(drawn.length, 2, 'two sections');
      const [sa, sb] = /** @type {any[]} */ (drawn);
      assert.ok(sa.tagName === 'DM-COLLAPSIBLE' && sa.bodyEl.contains(a) && sb.bodyEl.contains(b), 'each part in its section');
      assert.equal(sa.querySelector('.dm-collapsible-title').textContent, 'Första');
      assert.ok(sb.querySelector('.dm-collapsible-count').textContent === '2', 'the count after the heading');
      assert.ok(sb.contains(btn) && !btn.closest('summary') && sb.hasAttribute('data-actions'), 'the button on the heading\'s row, not inside the summary');
      const head = sb.querySelector('summary').getBoundingClientRect(); const br = btn.getBoundingClientRect();
      assert.ok(br.top >= head.top - 1 && br.bottom <= head.bottom + 1, `on the same row (${Math.round(br.top)}–${Math.round(br.bottom)} in ${Math.round(head.top)}–${Math.round(head.bottom)})`);
      assert.ok(sa.open && sb.open, 'open from the start');
      /** @type {HTMLElement} */ (sb.querySelector('summary')).click();
      await wait(0);
      assert.ok(!sb.open, 'folded by its heading');
      // Drawn again: the same sections, still folded; the parts may change.
      const c = document.createElement('p'); c.textContent = 'C';
      const again = sections.render(box, memory, [{ id: 'a', title: 'Första', content: a }, { id: 'b', title: 'Andra', content: c }]);
      assert.ok(again[1] === sb && !sb.open && sb.bodyEl.contains(c) && !sb.bodyEl.contains(b), 'kept, folded, with the new part');
      assert.ok(!sb.hasAttribute('data-actions') && !sb.contains(btn), 'no buttons when none are given');
      // Out of the panel a section lets go of its part (P-3177); drawn again it has the part it is given, with the fold it had.
      sections.render(box, memory, [{ id: 'a', title: 'Första', content: a }]); assert.ok(!c.parentNode && !sb.bodyEl.firstChild, 'not drawn: nothing is kept in it');
      const back = sections.render(box, memory, [{ id: 'a', title: 'Första', content: a }, { id: 'b', title: 'Andra', content: c }]); assert.ok(back[1] === sb && !sb.open && sb.bodyEl.firstChild === c && sa.bodyEl.firstChild === a, 'drawn again as it was');
      sections.render(box, memory + '.other', [{ id: 'x', title: 'X', content: b }]); assert.ok(!c.parentNode && !a.parentNode, 'nor when another mode fills the panel'); sections.render(box, memory, [{ id: 'a', title: 'Första', content: a }, { id: 'b', title: 'Andra', content: c }]);
      // Another panel with the same memory: the fold is remembered (ui/tree's memory, kept in the browser).
      const other = document.createElement('div');
      document.body.appendChild(other);
      try {
        const fresh = /** @type {any[]} */ (sections.render(other, memory, [{ id: 'a', title: 'Första', content: document.createElement('p') }, { id: 'b', title: 'Andra', content: document.createElement('p') }]));
        assert.ok(fresh[0].open && !fresh[1].open, 'remembered: the second folded');
        assert.ok(!tree.memory(memory, true).isOpen('b'), 'in the memory');
        // Drawn again in the same moment as the press, before the browser has told of the fold (its event comes in a later task).
        /** @type {HTMLElement} */ (fresh[1].querySelector('summary')).click();
        const third = document.createElement('div');
        other.appendChild(third);
        const at = /** @type {any[]} */ (sections.render(third, memory, [{ id: 'a', title: 'Första', content: document.createElement('p') }, { id: 'b', title: 'Andra', content: document.createElement('p') }]));
        assert.ok(at[1].open, 'remembered at the press');
        /** @type {HTMLElement} */ (at[1].querySelector('summary')).click();
      } finally { other.remove(); }
      // Back to one part: shown alone again.
      sections.render(box, memory, [{ id: 'a', title: 'Första', content: a }]);
      assert.ok(box.firstChild === a && box.childNodes.length === 1, 'alone again');
      assert.ok(sections.host(box, 'x') === sections.host(box, 'x') && sections.host(box, 'x') !== sections.host(document.createElement('div'), 'x'), 'a host stays the same per panel and id');
    } finally { box.remove(); }
    return 'ok';
  });

  test('pane sections: a mode with the list alone has no section headings; Visualisera\'s three fold and keep their folds per mode', async (assert) => {
    await withApp(async (shell, root) => {
      const left = /** @type {HTMLElement} */ (root.querySelector('aside.dm-left .dm-pane-body'));
      shell.store.set({ selectedId: null });
      for (const mode of ['inhamta', 'hantera', 'soka', 'kontrollera', 'exportera', 'dela', 'bearbeta']) {
        await shell.activate(mode);
        await wait(50);
        assert.ok(!left.querySelector(':scope > dm-collapsible, :scope > hr'), mode + ': one part alone, without a section or a heading');
        assert.ok(left.querySelector('[role="tree"], [role="group"]'), mode + ': the tree');
      }
      await shell.activate('visualisera');
      const ids = () => Array.from(left.querySelectorAll(':scope > dm-collapsible')).map((el) => el.getAttribute('data-pane-section'));
      await (async () => { for (let i = 0; i < 100 && ids().length < 3; i++) await wait(30); })();
      assert.deepEqual(ids(), ['datasets', 'charts', 'dashboards'], 'Visualisera: the datasets, the charts and the dashboards');
      const charts = /** @type {any} */ (left.querySelector('[data-pane-section="charts"]'));
      assert.ok(charts.querySelector('.dm-collapsible-actions dm-button') && charts.querySelector('.dm-collapsible-actions').textContent.includes(t('viz.new')), 'Nytt diagram on the heading\'s row');
      assert.ok(left.querySelector('[data-pane-section="datasets"] :is([role="tree"], [role="group"])'), 'the tree in its section');
      if (!charts.open) { charts.querySelector('summary').click(); await wait(0); }
      charts.querySelector('summary').click();
      await wait(0);
      assert.ok(!charts.open, 'folded');
      await shell.activate('hantera');
      await wait(50);
      await shell.activate('visualisera');
      await wait(100);
      const back = /** @type {any} */ (left.querySelector('[data-pane-section="charts"]'));
      assert.ok(back && !back.open, 'still folded when the mode comes back');
      assert.ok(!D.require('ui/tree').memory('pane.left.visualisera', true).isOpen('charts'), 'kept per mode');
      back.querySelector('summary').click();
      await wait(0);
      assert.ok(back.open, 'unfolded again');
      // Analysera: the datasets and the tab's scripts.
      await shell.activate('analysera');
      await (async () => { for (let i = 0; i < 100 && left.querySelectorAll(':scope > dm-collapsible').length < 2; i++) await wait(30); })();
      const n = left.querySelectorAll(':scope > dm-collapsible').length;
      assert.ok(n === 0 ? !!left.querySelector(':scope > .dm-pane-section-host') : !!left.querySelector('[data-pane-section="datasets"]'), 'Analysera: the datasets alone, or in their section beside the tab\'s lists');
    });
    return 'ok';
  }, 60000);

  /**
   * The inspector's rules (B-154, F589, B-151): two or more parts are dm-collapsible sections and nothing else stands beside them
   * (no paragraph, no hint, no heading); one part alone has no section and no heading. Returns what it found, for the message.
   */
  function inspectorRules(assert, right, where) {
    const children = Array.from(right.children);
    const sections = children.filter((el) => el.tagName === 'DM-COLLAPSIBLE');
    if (sections.length) {
      assert.ok(sections.length >= 2, where + ': two or more sections (' + sections.length + ')');
      assert.deepEqual(children.filter((el) => el.tagName !== 'DM-COLLAPSIBLE').map((el) => el.tagName.toLowerCase() + '.' + el.className), [], where + ': nothing outside the sections (B-154)');
      assert.ok(!right.querySelector(':scope > p, :scope > .dm-help, :scope > h4'), where + ': no paragraph between the sections (B-151)');
    } else {
      assert.ok(!right.querySelector(':scope > h3, :scope > h4, :scope > dm-collapsible'), where + ': one part alone, without a heading (F589)');
    }
    assert.ok(!right.querySelector('h4'), where + ': no old-style heading anywhere in the inspector');
    const hints = right.querySelectorAll(':scope > [data-pane-hint]');
    assert.ok(hints.length <= 1, where + ': at most one short line');
    return sections.length ? sections.map((el) => el.getAttribute('data-pane-section')).join('+') : 'alone';
  }

  test('inspector: in every mode the inspector is sections that fold, or one part alone without a heading (B-154, F589, B-151)', async (assert) => {
    const datasets = D.require('data/datasets');
    const meta = await datasets.create({ name: 'Inspektörsprov', columns: [{ name: 'kommun', type: 'text' }, { name: 'folk', type: 'integer' }], rows: [['Lund', 1], ['Malmö', 2], ['Lund', 3]] });
    const seen = [];
    try {
      await withApp(async (shell, root) => {
        const right = /** @type {HTMLElement} */ (root.querySelector('aside.dm-right .dm-pane-body'));
        const settle = () => wait(150);
        // The mode's tab of that name (not a tool's tabs inside the page).
        const tabTo = async (label) => {
          const btn = /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-center [role="tab"]')).find((b) => b.textContent.trim() === label));
          assert.ok(btn, 'the tab ' + label);
          btn.click();
          await settle();
        };
        const check = async (where, until) => {
          if (until) await (async () => { for (let i = 0; i < 100 && !until(); i++) await wait(30); })();
          seen.push(where + ' ' + inspectorRules(assert, right, where));
        };
        // Nothing chosen: one short line in each mode.
        shell.store.set({ selectedId: null });
        for (const mode of ['hantera', 'bearbeta', 'kontrollera', 'exportera', 'soka', 'visualisera', 'inhamta']) {
          await shell.activate(mode);
          await settle();
          await check(mode + ' (none)');
        }
        shell.store.set({ selectedId: meta.id });
        // Hantera: the details alone; what the person says of the dataset is in its card (H1).
        await shell.activate('hantera');
        const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center')); await check('hantera', () => right.querySelector('dm-kv code') && center.querySelector('[data-sensitivity]'));
        assert.ok(!right.querySelector('dm-collapsible, textarea, [data-sensitivity]'), 'Hantera: one part alone, and nothing to write in');
        assert.ok(!center.querySelector('[data-sensitivity-offer]'), 'no mark is offered without a marked source');
        // Made of an internal one before the mark was passed on: it is offered, and given when the person says so (P-3190).
        const kept = D.require('data/datasets'); const src = await kept.create({ name: 'Internt underlag', columns: [{ name: 'ort', type: 'text' }], rows: [['Lund']] }); const one = await kept.createFromQuery(src.id, 'select ort from data', { name: 'Gammalt urval' });
        try {
          await kept.updateMeta(src.id, { sensitivity: 'internal' }); const has = () => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === src.id && d.sensitivity === 'internal');
          for (let i = 0; i < 100 && !has(); i++) await wait(30); shell.store.set({ selectedId: one.id }); const offer = () => center.querySelector('[data-sensitivity-offer="internal"]');
          for (let i = 0; i < 100 && !offer(); i++) await wait(30); assert.ok(offer() && offer().textContent.includes('Internt underlag'), 'the mark is offered'); assert.equal((await kept.get(one.id)).sensitivity || '', '', 'and not given');
          offer().querySelector('dm-button').click(); for (let i = 0; i < 100 && (offer() || !(await kept.get(one.id)).sensitivity); i++) await wait(30);
          assert.equal((await kept.get(one.id)).sensitivity, 'internal'); assert.ok(!offer(), 'answered');
        } finally { shell.store.set({ selectedId: meta.id }); await kept.remove(one.id); await kept.remove(src.id); }
        // Exportera: the dataset's facts alone, without a heading; the templates' syntax as sections.
        await shell.activate('exportera');
        await check('exportera data', () => right.querySelector('dm-kv'));
        assert.ok(!right.querySelector('dm-collapsible') && right.firstElementChild.tagName === 'DM-KV', 'Exportera: one part alone, the facts');
        await tabTo(t('doc.tab.charts'));
        await check('exportera charts', () => right.querySelector('[data-pane-hint]'));
        const hint = right.querySelector('[data-pane-hint]');
        assert.ok(hint.textContent === t('export.charts.right') && (hint.getAttribute('title') || hint.getAttribute('data-tip')) === t('export.charts.help'), 'one short line, the rest in its tip (B-151)');
        await tabTo(t('doc.tab.documents'));
        await check('exportera documents', () => right.querySelector('dm-kv')); const editor = () => /** @type {any} */ (shell.el.querySelector('[data-doc-edit] button'));
        for (let i = 0; i < 100 && !editor(); i++) await wait(30); editor().click(); try { await check('exportera a template', () => right.querySelector('[data-pane-section="doc-vars"]')); } finally { editor().click(); }
        // Dela: each tab's part alone.
        await shell.activate('dela');
        for (const id of ['paket', 'github', 'share', 'publish', 'cde', 'receive']) {
          D.require('tests/person').shareWay(root, id).click(); await settle();
          await check('dela ' + id, () => right.firstElementChild);
        }
        // Analysera: the statistics' tool and dataset, SQL's columns, short names and functions, Regex's syntax.
        await shell.activate('analysera');
        await check('analysera stats', () => right.querySelector('[data-pane-section="dataset"]'));
        await D.require('tests/open-check').analysis(root, 'sql'); await settle();
        await check('analysera sql', () => right.querySelector('[data-pane-section="shortnames"]'));
        const short = /** @type {any} */ (right.querySelector('[data-pane-section="shortnames"]'));
        assert.ok(short, 'SQL\'s short names');
        assert.equal(short.querySelector('summary').getAttribute('data-tip'), t('sql.shortnames.hint'), 'the explanation in the heading\'s tip');
        await D.require('tests/open-check').analysis(root, 'regex'); await settle();
        await check('analysera regex', () => right.querySelector('.dm-regex-syntax'));
        await D.require('tests/open-check').analysis(root, 'stats'); await settle();
        // Bearbeta's table: a line until a column is chosen, then the column, Snabbåtgärder, the top values and the comments.
        await shell.activate('bearbeta');
        const table = await (async () => { for (let i = 0; i < 100; i++) { const el = root.querySelector('.dm-center dm-table'); if (el) return el; await wait(30); } return null; })();
        assert.ok(table, 'the table');
        await check('bearbeta table');
        table.dispatchEvent(new CustomEvent('dm-column', { detail: { column: { key: 'kommun' } } }));
        await check('bearbeta column', () => right.querySelector('[data-pane-section="comments"]'));
        assert.deepEqual(Array.from(right.querySelectorAll(':scope > dm-collapsible')).map((el) => el.getAttribute('data-pane-section')), ['column', 'quick', 'top', 'comments', 'rows'], 'the column\'s sections, then the filter (P-3257)');
        // Kontrollera's table: the finding alone.
        await shell.activate('kontrollera');
        await check('kontrollera', () => right.querySelector('[data-kontrollera-finding]') || right.querySelector('[data-pane-hint]'));
        // Söka and Visualisera.
        await shell.activate('soka');
        await check('soka');
        await shell.activate('visualisera');
        await check('visualisera');
        // Inhämta.
        await shell.activate('inhamta');
        await check('inhamta');
      });
    } finally { await datasets.remove(meta.id); }
    return seen.join(', ');
  }, 90000);

  test('inspector: in Exportera its column makes way while it says only what the tree says, is there for the help of a template, and stays as the person turns it (N2)', async (assert) => {
    const datasets = D.require('data/datasets'); const meta = await datasets.create({ name: 'Smalprov', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] }); const wide = !matchMedia('(max-width: 1099px)').matches; const KEY = 'dataspatium.document.template'; localStorage.removeItem(KEY);
    try {
      await withApp(async (shell, root) => {
        const at = () => shell.el.getAttribute('data-right'); const was = at(); const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 400; i++) { if (fn()) return; await wait(30); } throw new Error('timeout: ' + what); };
        shell.store.set({ selectedId: meta.id }); await shell.activate('exportera'); assert.equal(at(), 'closed', 'rows, columns and size stand in the tree'); assert.ok(root.querySelector('.dm-right dm-kv'), 'and in the panel for who opens it');
        if (wide) {
          shell.togglePanel('right'); shell.store.set({ datasets: shell.store.get().datasets.slice() }); await wait(100); assert.equal(at(), 'open', 'turned on by the person it stands, also when the page is drawn again');
          await shell.activate('hantera'); assert.equal(at(), 'open'); await shell.activate('exportera'); assert.equal(at(), 'closed', 'and makes way at the next visit');
          const tab = (/** @type {number} */ n) => /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center dm-tabs [role="tab"]')[n]).click(); tab(2); await until(() => root.querySelector('[data-doc-edit] button'), 'the documents'); assert.equal(at(), 'closed');
          /** @type {HTMLElement} */ (root.querySelector('[data-doc-edit] button')).click(); await until(() => root.querySelector('.dm-right [data-pane-section="doc-vars"]'), 'the help'); assert.equal(at(), 'open', 'how a template is written stands nowhere else');
          /** @type {HTMLElement} */ (root.querySelector('[data-doc-edit] button')).click(); await until(() => at() === 'closed', 'closed with the template');
        }
        await shell.activate('hantera'); assert.equal(at(), was, 'another mode has its panel as it was');
      });
    } finally { localStorage.removeItem(KEY); await datasets.remove(meta.id); }
    return 'ok';
  }, 90000);

  test('inspector: its sections keep their folds per mode, and a heading\'s tip says what the section is (B-151)', async (assert) => {
    const datasets = D.require('data/datasets');
    const tree = D.require('ui/tree');
    const meta = await datasets.create({ name: 'Vikprov', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] });
    try {
      await withApp(async (shell, root) => {
        const right = /** @type {HTMLElement} */ (root.querySelector('aside.dm-right .dm-pane-body'));
        shell.store.set({ selectedId: D.require('ui/modes/hantera').WORKSPACE });
        await shell.activate('hantera');
        const facts = await (async () => { for (let i = 0; i < 100; i++) { const el = /** @type {any} */ (right.querySelector('[data-pane-section="storage"]')); if (el) return el; await wait(30); } return null; })();
        assert.ok(facts && facts.open, 'Lagring, open');
        if (!facts.open) { facts.querySelector('summary').click(); await wait(0); }
        facts.querySelector('summary').click();
        await wait(0);
        assert.ok(!facts.open, 'folded');
        await shell.activate('exportera');
        await wait(100);
        await shell.activate('hantera');
        const back = await (async () => { for (let i = 0; i < 100; i++) { const el = /** @type {any} */ (right.querySelector('[data-pane-section="storage"]')); if (el) return el; await wait(30); } return null; })();
        assert.ok(back && !back.open, 'still folded when the mode comes back');
        assert.ok(!tree.memory('pane.right.hantera', true).isOpen('storage'), 'kept under pane.right.hantera');
        back.querySelector('summary').click();
        await wait(0);
        assert.ok(back.open, 'unfolded again');
        // Arbetsyta: where the workspace is kept, explained in the tip of the section's heading rather than a paragraph.
        shell.store.set({ selectedId: D.require('ui/modes/hantera').WORKSPACE });
        const storage = await (async () => { for (let i = 0; i < 100; i++) { const el = right.querySelector('[data-pane-section="storage"]'); if (el) return el; await wait(30); } return null; })();
        assert.ok(storage, 'the section Lagring');
        const tip = storage.querySelector('summary').getAttribute('data-tip') || '';
        assert.ok(tip.length > 40 && !Array.from(right.querySelectorAll('p')).some((p) => p.textContent === tip), 'the explanation is the heading\'s tip, not a paragraph');
        inspectorRules(assert, right, 'hantera workspace');
      });
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  }, 60000);
})();
