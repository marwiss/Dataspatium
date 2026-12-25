// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the shared tooltip: hover and focus, title conversion, Escape, dialogs, and the rule that every button without text has a name and a tooltip. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('ui/components');
  const tooltip = D.require('ui/tooltip');
  const basic = D.require('ui/basic');
  const { h } = D.require('ui/base');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tip = () => document.getElementById(tooltip.ID);
  const over = (el) => el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  const out = (el) => el.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: document.body }));

  test('tooltips: a menu item\'s tip lies beside the menu, to the right or to the left, never over its items, also when reached by the arrows', async (assert) => {
    if (document.activeElement && document.activeElement !== document.body) /** @type {any} */ (document.activeElement).blur();
    tooltip.install();
    // A finger in the test before keeps the tips away until a key or a mouse is used.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    const menu = D.require('ui/menu');
    const long = 'Skär modellen med en snittlåda eller vid en våning; snittet följer med diagram och viewpoints';
    const items = [{ id: 'a', label: 'Snitt', tip: long }, { id: 'b', label: 'Isolera', tip: long }, { id: 'c', label: 'Genomskinligt', tip: long }];
    const apart = (a, b) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
    // An anchor at the left (room to the right) and at the right edge (room only to the left), as the head's groups.
    for (const side of ['left', 'right']) {
      const anchor = h('button', { type: 'button', text: 'Visa' });
      anchor.style.cssText = `position:fixed; top:80px; ${side}:8px;`;
      document.body.appendChild(anchor);
      let m = null;
      try {
        // Opened with the mouse: after a finger, which a test before this one may have used last, the focus shows no tip.
        anchor.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', isPrimary: true }));
        anchor.focus();
        m = menu.open({ items, anchor });
        const box = m.el.getBoundingClientRect();
        // The menu gives its first item the focus when it opens: its tip at once, beside the menu.
        const first = /** @type {HTMLElement} */ (m.el.querySelector('[data-menu-item="a"]'));
        first.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        assert.ok(tip() && !tip().hidden && tip().textContent === long, side + ': the first item\'s tip shown');
        let r = tip().getBoundingClientRect();
        assert.ok(apart(r, box), `${side}: the tip beside the menu, not over it: tip ${Math.round(r.left)}-${Math.round(r.right)}, menu ${Math.round(box.left)}-${Math.round(box.right)}`);
        assert.ok(side === 'left' ? r.left >= box.right : r.right <= box.left, side + ': on the side with room');
        assert.ok(Math.abs(r.top - first.getBoundingClientRect().top) < 1, side + ': level with the item');
        // The arrow down moves to the next item, whose tip shows the same way.
        m.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        const second = /** @type {HTMLElement} */ (m.el.querySelector('[data-menu-item="b"]'));
        second.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        assert.ok(!tip().hidden && tip().getAttribute('id') === tooltip.ID && second.getAttribute('aria-describedby') === tooltip.ID, side + ': the second item\'s tip by the arrow');
        r = tip().getBoundingClientRect();
        assert.ok(apart(r, box) && Math.abs(r.top - second.getBoundingClientRect().top) < 1, side + ': beside the menu, level with the second item');
      } finally { if (m) m.close(false); tooltip.hide(); anchor.remove(); }
    }
    return 'ok';
  });

  test('tooltips: a field shows its tip on focus only after Tab, and in STEP-kod\'s box the tip lies above the box, not over its buttons', async (assert) => {
    if (document.activeElement && document.activeElement !== document.body) /** @type {any} */ (document.activeElement).blur();
    tooltip.install();
    const field = h('input', { type: 'text', 'data-tip': 'Ett tal med punkt, till exempel 2.5' });
    const box = h('div', { class: 'dm-step-edit' }, field, h('button', { type: 'button', text: 'Avbryt' }));
    box.style.cssText = 'position:fixed; top:120px; left:40px;';
    document.body.appendChild(box);
    const shown = () => !!tip() && !tip().hidden;
    const focus = () => field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    try {
      document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
      focus();
      assert.ok(!shown(), 'no tip when a click or a dialog gave the focus');
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      focus();
      assert.ok(shown(), 'a tip after Tab');
      assert.ok(tip().getBoundingClientRect().bottom <= box.getBoundingClientRect().top, 'above the box');
    } finally { document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' })); tooltip.hide(); box.remove(); }
    return 'ok';
  });

  test('tooltips: an icon-only button shows its label after a hover delay, at once on focus, and hides on pointer out and Escape', async (assert) => {
    // A focus left by an earlier test would show its own tooltip on every redraw.
    if (document.activeElement && document.activeElement !== document.body) /** @type {any} */ (document.activeElement).blur();
    // In view: a tip belongs to an element that is seen.
    const host = h('div', null); host.style.cssText = 'position:fixed; top:80px; left:40px;';
    document.body.appendChild(host);
    // A page that a test before this one left scrolled settles first: its scroll would take the tip away. What else comes is told of when it fails.
    window.scrollTo(0, 0); await wait(100);
    const came = /** @type {string[]} */ ([]); const kinds = ['scroll', 'pointerover', 'pointerout', 'pointerdown', 'pointercancel', 'focusin', 'keydown'];
    const note = (/** @type {any} */ e) => { came.push(`${e.type} ${e.isTrusted ? 'real' : 'made'} ${e.target === document ? 'document' : (e.target.tagName || '') + '.' + String(e.target.className || '')}`); };
    for (const kind of kinds) document.addEventListener(kind, note, true);
    try {
      const btn = basic.button({ label: 'Spara allt', icon: 'save', 'icon-only': true });
      host.appendChild(btn);
      const inner = btn.querySelector('button');
      assert.equal(inner.getAttribute('data-tip'), 'Spara allt', 'label as tooltip text');
      assert.equal(inner.getAttribute('aria-label'), 'Spara allt', 'and as accessible name');
      assert.ok(!inner.hasAttribute('title'), 'no native title');
      over(inner);
      await wait(100);
      assert.ok(!tip() || tip().hidden, 'not yet shown after 100 ms');
      await wait(tooltip.HOVER_DELAY);
      assert.ok(tip() && !tip().hidden && tip().textContent === 'Spara allt', 'shown after the delay: ' + JSON.stringify({ exists: !!tip(), hidden: tip() && tip().hidden, text: tip() && tip().textContent, described: inner.getAttribute('aria-describedby'), came: came.slice(0, 12) }));
      assert.equal(inner.getAttribute('aria-describedby'), tooltip.ID);
      out(inner);
      assert.ok(tip().hidden, 'hidden on pointer out');
      assert.ok(!inner.hasAttribute('aria-describedby'));
      inner.focus();
      inner.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      assert.ok(!tip().hidden, 'shown at once on focus');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.ok(tip().hidden, 'Escape hides');
      // A press that draws the button anew under the resting mouse asks nothing; the mouse moved does.
      const at = (type, x) => inner.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', clientX: x, clientY: 90 }));
      at('pointerdown', 60); at('pointerover', 60); inner.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); await wait(tooltip.HOVER_DELAY + 100);
      assert.ok(tip().hidden, 'no tip over the answer to a press');
      at('pointerover', 66); await wait(tooltip.HOVER_DELAY + 100);
      assert.ok(!tip().hidden, 'shown when the mouse moves again'); out(inner);
      // A labelled button with an explicit title shows the title.
      const labelled = basic.button({ label: 'Kör', icon: 'play', title: 'Kör koden (Ctrl+Enter)' });
      host.appendChild(labelled);
      assert.equal(labelled.querySelector('button').getAttribute('data-tip'), 'Kör koden (Ctrl+Enter)');
      return 'ok';
    } finally { for (const kind of kinds) document.removeEventListener(kind, note, true); tooltip.hide(); host.remove(); }
  }, 20000, { serial: true });

  test('tooltips: a finger held on a button shows its tip and does not press it, a tap presses it, and a finger that moves shows nothing', async (assert) => {
    const host = h('div', null); host.style.cssText = 'position:fixed; top:80px; left:40px;'; document.body.appendChild(host);
    let pressed = 0;
    const btn = basic.button({ label: 'Spara allt', icon: 'save', 'icon-only': true, onClick: () => { pressed++; } }); host.appendChild(btn);
    const inner = btn.querySelector('button');
    const finger = (type, x = 5) => inner.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: true, pointerId: 9, clientX: x, clientY: 5 }));
    const shown = () => !!tip() && !tip().hidden;
    try {
      tooltip.hide();
      finger('pointerdown'); await wait(tooltip.PRESS_DELAY + 150);
      assert.ok(shown() && tip().textContent === 'Spara allt', 'held');
      finger('pointerup'); finger('pointerout'); inner.focus(); inner.click();
      assert.equal(pressed, 0, 'the click that ends it is no press'); assert.ok(shown(), 'the tip stays to be read');
      for (let i = 0; i < 60 && shown(); i++) await wait(50);
      assert.ok(!shown(), 'the tip goes, though the button has the focus');
      inner.blur(); finger('pointerdown'); finger('pointerup'); finger('pointerout'); inner.focus(); inner.click();
      assert.equal(pressed, 1, 'a tap presses'); assert.ok(!shown(), 'without a tip');
      finger('pointerdown'); finger('pointermove', 30); await wait(tooltip.PRESS_DELAY + 150);
      assert.ok(!shown(), 'a drag shows nothing'); finger('pointerup', 30);
      // A key puts the focus' tip back.
      inner.blur(); inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); inner.focus(); assert.ok(shown(), 'the keyboard\'s focus shows it');
      return 'ok';
    } finally { tooltip.hide(); host.remove(); }
  }, 20000, { serial: true });

  test('tooltips: the tip goes when its element scrolls away, leaves the page or is hidden, follows it when it moves, and a focus given back out of view shows none (P-895)', async (assert) => {
    if (document.activeElement && document.activeElement !== document.body) /** @type {any} */ (document.activeElement).blur();
    tooltip.install();
    const btn = (label) => /** @type {HTMLButtonElement} */ (h('button', { type: 'button', text: label, 'data-tip': 'Tips ' + label }));
    const one = btn('ett'); const two = btn('två');
    const box = h('div', null, one, h('div', { style: 'height:600px;' }), two);
    box.style.cssText = 'position:fixed; top:80px; left:40px; width:200px; height:120px; overflow:auto;';
    document.body.appendChild(box);
    const shown = () => !!tip() && !tip().hidden; const gone = async () => { for (let i = 0; i < 40 && shown(); i++) await wait(50); return !shown(); };
    const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    const focus = (el) => el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    try {
      key('Enter'); focus(one);
      assert.ok(shown() && tip().textContent === 'Tips ett', 'seen: at once');
      // Moved without a scroll, as when the window changes: the tip goes along.
      const before = tip().getBoundingClientRect().left; box.style.left = '240px';
      for (let i = 0; i < 40 && tip().getBoundingClientRect().left === before; i++) await wait(50);
      assert.ok(shown() && Math.abs(tip().getBoundingClientRect().left - before - 200) < 3, 'follows its element');
      box.scrollTop = 300;
      assert.ok(await gone(), 'gone when scrolled');
      // Hovered, and scrolled away before the tip has come.
      box.scrollTop = 0; await wait(60); over(one); await wait(50); box.scrollTop = 300; await wait(tooltip.HOVER_DELAY + 100);
      assert.ok(!shown(), 'a tip on its way stops too');
      focus(one); await wait(300);
      assert.ok(!shown(), 'a focus given back to an element that the box cuts off shows nothing');
      one.style.cssText = 'position:fixed; top:-300px; left:40px;'; focus(one); await wait(300);
      assert.ok(!shown(), 'nor to one outside the window'); one.style.cssText = '';
      // Tab moves the focus first and the browser scrolls after it.
      box.scrollTop = 0; await wait(60); key('Tab'); focus(two);
      assert.ok(!shown(), 'not before it is seen'); box.scrollTop = 600;
      for (let i = 0; i < 40 && !shown(); i++) await wait(50);
      assert.ok(shown() && tip().textContent === 'Tips två', 'after Tab the tip comes when the element is in view');
      two.style.display = 'none'; assert.ok(await gone(), 'gone when its element is hidden'); two.style.display = '';
      // Hidden, it made the box's content shorter, and the box scrolled up with it.
      box.scrollTop = 600; await wait(60); focus(two); assert.ok(shown()); two.remove();
      assert.ok(await gone() && !two.hasAttribute('aria-describedby'), 'gone when its element leaves the page');
    } finally { document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' })); tooltip.hide(); box.remove(); }
    return 'ok';
  }, 30000, { serial: true });

  test('tooltips: a plain element with a title gets data-tip (and an aria-label when it had no name); inside a dialog the tooltip renders in the dialog', async (assert) => {
    const host = h('div', null);
    document.body.appendChild(host);
    try {
      const plain = h('button', { type: 'button', title: 'Fäll ihop' });
      host.appendChild(plain);
      assert.equal(tooltip.textFor(plain), 'Fäll ihop');
      assert.ok(!plain.hasAttribute('title'), 'title removed');
      assert.equal(plain.getAttribute('data-tip'), 'Fäll ihop');
      assert.equal(plain.getAttribute('aria-label'), 'Fäll ihop', 'the title was the only name');
      const named = h('button', { type: 'button', title: 'Mer om detta', text: 'Hjälp' });
      host.appendChild(named);
      tooltip.textFor(named);
      assert.ok(!named.hasAttribute('aria-label'), 'a button with text keeps its text as the name');
      const dlg = /** @type {HTMLDialogElement} */ (h('dialog', null, h('button', { type: 'button', 'data-tip': 'I dialogen', text: 'x' })));
      document.body.appendChild(dlg);
      dlg.showModal();
      try {
        tooltip.show(dlg.querySelector('button'));
        assert.equal(tip().parentElement, dlg, 'tooltip lives in the open dialog');
        assert.equal(tip().textContent, 'I dialogen');
      } finally { tooltip.hide(); dlg.close(); dlg.remove(); }
      return 'ok';
    } finally { host.remove(); }
  });

  test('tooltips: the tip of a row in a button\'s panel lies beside the panel, not over the rows under it', (assert) => {
    const row = () => h('button', { type: 'button', class: 'dm-pop-row', 'data-tip': 'Vad raden gör', text: 'Rad' });
    const panel = /** @type {HTMLElement} */ (h('div', { class: 'dm-popover', style: 'position:fixed; left:300px; top:40px; width:200px;' }, row(), row()));
    document.body.appendChild(panel);
    try {
      assert.equal(tooltip.show(panel.querySelector('button')), true);
      const a = tip().getBoundingClientRect(); const b = panel.getBoundingClientRect();
      assert.ok(a.left >= b.right || a.right <= b.left, 'beside: ' + [a.left, a.right, b.left, b.right].join());
      return 'ok';
    } finally { tooltip.hide(); panel.remove(); }
  });

  test('tooltips: a button whose menu is open has no tip, which would lie over the menu\'s items', (assert) => {
    const button = /** @type {HTMLElement} */ (h('button', { type: 'button', 'data-tip': 'Granska', 'aria-haspopup': 'menu', 'aria-expanded': 'false', style: 'position:fixed; left:40px; top:40px;', text: 'x' }));
    document.body.appendChild(button);
    try {
      assert.equal(tooltip.show(button), true, 'closed: the tip is shown');
      button.setAttribute('aria-expanded', 'true');
      assert.equal(tooltip.show(button), false, 'open: no tip');
      assert.equal(tip().hidden, true, 'the tip shown before goes');
      return 'ok';
    } finally { tooltip.hide(); button.remove(); }
  });

  test('tooltips: in every mode, every button without visible text has an accessible name and a tooltip', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const meta = await shell.ctx.services.importer.run(new File(['a;b\n1;2\n'], 'tips.csv', { type: 'text/csv' }), {}, null, 'Tooltips');
    try {
      await wait(50);
      shell.store.set({ selectedId: meta.id });
      const problems = [];
      for (const mode of D.require('ui/shell').MODES) {
        shell.activate(mode);
        await wait(250);
        for (const b of Array.from(root.querySelectorAll('button'))) {
          if ((b.textContent || '').trim()) continue;
          if (!b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby')) problems.push(`${mode}: button without name (${b.className})`);
          if (!b.getAttribute('data-tip') && !b.getAttribute('title')) problems.push(`${mode}: button without tooltip (${b.className})`);
        }
      }
      assert.deepEqual(problems, []);
      return 'ok';
    } finally { await shell.ctx.services.datasets.remove(meta.id); root.remove(); }
  });
})();
