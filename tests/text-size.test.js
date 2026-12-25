// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the text size beside the theme and of the help in the top bar at every width (F692 a, P-2403). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.textsize');
  const t = D.require('ui/i18n').t;
  const theme = D.require('ui/theme');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:' + innerWidth + 'px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const was = theme.textSize();
    const shell = await D.require('app').start(root);
    try { return await fn(shell, root); } finally {
      theme.setTextSize(was);
      const menu = D.require('ui/menu').current(); if (menu) menu.close(false);
      shell.activate('hantera'); history.replaceState(null, '', location.pathname + location.search); root.remove();
    }
  }
  const seen = (/** @type {Element} */ el) => el.getClientRects().length > 0;

  test('text size: Vanlig, Större and Störst scale the whole page, and the choice is kept', async (assert) => {
    const was = theme.textSize(); const html = document.documentElement;
    const p = document.createElement('p'); p.style.fontSize = 'var(--dm-text-sm)'; document.body.appendChild(p);
    try {
      const sizes = theme.TEXT_SIZES.map((/** @type {string} */ size) => { theme.setTextSize(size); assert.equal(theme.textSize(), size); return parseFloat(getComputedStyle(p).fontSize); });
      assert.ok(sizes[0] === 13 && sizes[1] > sizes[0] && sizes[2] > sizes[1], 'larger each time: ' + sizes.join(', '));
      assert.equal(html.getAttribute('data-text'), 'largest');
      const wide = () => D.require('ui/table').fitWidths([{ key: 'uppgift', type: 'text' }], [['Egenskapsuppsättningar']])[0].width; const big = wide(); theme.setTextSize('normal'); assert.ok(big > wide() * 1.15, 'a table\'s columns grow with the text'); theme.setTextSize('largest');
      assert.equal(localStorage.getItem('dataspatium.textsize'), 'largest', 'kept for the next visit');
      theme.setTextSize('huge'); assert.ok(theme.textSize() === 'normal' && !html.hasAttribute('data-text'), 'an unknown size is the ordinary one');
    } finally { theme.setTextSize(was); p.remove(); }
    return 'ok';
  });

  test('text size: it is chosen beside the theme, or in Fler alternativ when the bar is short', async (assert) => {
    await withApp(async (shell) => {
      const inBar = seen(shell.textBtn);
      const owner = inBar ? shell.textBtn : shell.moreBtn;
      owner.querySelector('button').click();
      const items = () => Array.from(document.querySelectorAll('.dm-menu [data-menu-item^="text-"]'));
      assert.deepEqual(items().map((x) => x.querySelector('.dm-menu-label').textContent), ['normal', 'large', 'largest'].map((s) => t('shell.textsize.' + s)));
      assert.equal(items().filter((x) => x.getAttribute('aria-checked') === 'true').length, 1, 'the one in use is ticked');
      /** @type {HTMLElement} */ (items()[2]).click();
      assert.equal(theme.textSize(), 'largest');
      const commands = shell.builtinCommands().filter((/** @type {any} */ c) => c.id.startsWith('text:'));
      assert.equal(commands.length, 3, 'and in the command palette');
    });
    return 'ok';
  }, 30000);

  test('text size: at Störst no button in any mode is cut off, and a tree\'s rows hold their two lines', async (assert) => {
    /** @type {string[]} */ const cut = [];
    await withApp(async (shell, root) => {
      theme.setTextSize('largest'); shell.fitTopbar();
      for (const mode of D.require('ui/shell').shownModes()) {
        await shell.activate(mode); await wait(300);
        for (const b of /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('dm-button > button, dm-menu-button > button, .dm-mode-btn, .dm-chip')))) {
          if (!seen(b)) continue;
          const label = b.querySelector('.dm-btn-label'); const box = b.getBoundingClientRect();
          // The active mode's name may hang under its icon, over its neighbours' edges but clear of their icons (P-2387).
          const hung = /** @type {HTMLElement|null} */ (b.matches('.dm-fit-9 .dm-mode-btn[aria-current="page"]') ? b.querySelector('span') : null);
          if (hung) {
            const n = hung.getBoundingClientRect(); const bar = /** @type {HTMLElement} */ (b.closest('.dm-topbar')).getBoundingClientRect();
            const hit = Array.from(/** @type {HTMLElement} */ (b.parentElement).querySelectorAll('.dm-mode-btn:not([aria-current="page"]) dm-icon')).some((i) => { const r = i.getBoundingClientRect(); return r.width > 0 && r.left < n.right && r.right > n.left; });
            if (hit || n.top < bar.top || n.bottom > bar.bottom + 1) cut.push(`${mode}: the name under the icon ${Math.round(n.width)} px ${hit ? 'reaches another icon' : 'leaves the bar'}`);
          } else if (b.scrollWidth > b.clientWidth + 2 || b.scrollHeight > b.clientHeight + 2) cut.push(`${mode}: ${b.textContent.trim() || b.getAttribute('aria-label')} ${b.scrollWidth}x${b.scrollHeight} in ${b.clientWidth}x${b.clientHeight}`);
          else if (label && seen(label) && label.getBoundingClientRect().right > box.right + 1) cut.push(`${mode}: ${b.textContent.trim()} runs out of its button`);
        }
        /** Whether a word is broken over two lines, or stands under what is to the right of it. @param {Node} text @param {number} right */
        const words = (text, right) => Array.from(String(text.nodeValue || '').matchAll(/\S+/g)).filter((m) => { const r = document.createRange(); r.setStart(text, m.index); r.setEnd(text, m.index + m[0].length); const at = Array.from(r.getClientRects()).filter((x) => x.width > 0); return new Set(at.map((x) => Math.round(x.top))).size > 1 || at.some((x) => x.right > right + 1); }).map((m) => m[0]);
        for (const el of /** @type {any[]} */ (Array.from(root.querySelectorAll('dm-collapsible[data-actions], .dm-right dm-kv dt')))) {
          const dt = el.matches('dt'); const title = dt ? el : el.querySelector('.dm-collapsible-title'); if (!title || !seen(title) || !title.firstChild) continue;
          const bad = words(title.firstChild, dt ? Infinity : el.querySelector('.dm-collapsible-actions').getBoundingClientRect().left); if (bad.length) cut.push(`${mode}: ${bad.join(' ')} is broken or covered`);
        }
        for (const row of /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('.dm-tree-row')))) if (seen(row) && row.scrollHeight > row.clientHeight + 2) cut.push(`${mode}: a row of ${row.clientHeight} px holds ${row.scrollHeight}`);
      }
    });
    assert.deepEqual(cut, [], 'nothing cut off');
    return 'ok';
  }, 60000);

  test('top bar: the help is in sight at every width, and the bar\'s buttons stay in the window at every text size', async (assert) => {
    /** @type {string[]} */ const said = [];
    await withApp(async (shell) => {
      for (const size of theme.TEXT_SIZES) for (const width of [1280, 1000, 768, 390, 360]) {
        const frame = document.createElement('iframe'); frame.style.cssText = `position:absolute; left:-20000px; width:${width}px; height:800px; border:0`;
        document.body.appendChild(frame);
        try {
          const doc = /** @type {Document} */ (frame.contentDocument);
          if (size !== 'normal') doc.documentElement.setAttribute('data-text', size);
          await Promise.all(Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => new Promise((resolve) => { const c = /** @type {HTMLLinkElement} */ (doc.importNode(l, true)); c.href = /** @type {HTMLLinkElement} */ (l).href; c.onload = c.onerror = () => resolve(null); doc.head.appendChild(c); })));
          const copy = /** @type {Element} */ (doc.importNode(shell.el, true)); doc.body.appendChild(copy);
          const bar = /** @type {Element} */ (copy.querySelector('.dm-topbar')); for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) bar.classList.add('dm-fit-' + n);
          const right = /** @type {Element} */ (copy.querySelector('.dm-topbar-right')); const help = Array.from(right.querySelectorAll('dm-button')).find((b) => b.getAttribute('icon') === 'circle-help');
          const r = /** @type {Element} */ (help).getBoundingClientRect(); const edge = right.getBoundingClientRect().right;
          said.push(`${size} ${width}: help ${Math.round(r.left)}-${Math.round(r.right)}, bar to ${Math.round(edge)}`);
          assert.ok(r.width > 0 && r.right <= width + 1 && edge <= width + 1, said[said.length - 1]);
        } finally { frame.remove(); }
      }
    });
    return said.join('; ');
  }, 60000);
})();
