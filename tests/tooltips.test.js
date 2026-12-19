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

  test('tooltips: an icon-only button shows its label after a hover delay, at once on focus, and hides on pointer out and Escape', async (assert) => {
    // A focus left by an earlier test would show its own tooltip on every redraw.
    if (document.activeElement && document.activeElement !== document.body) /** @type {any} */ (document.activeElement).blur();
    const host = h('div', null);
    document.body.appendChild(host);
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
      assert.ok(tip() && !tip().hidden && tip().textContent === 'Spara allt', 'shown after the delay: ' + JSON.stringify({ exists: !!tip(), hidden: tip() && tip().hidden, text: tip() && tip().textContent, described: inner.getAttribute('aria-describedby') }));
      assert.equal(inner.getAttribute('aria-describedby'), tooltip.ID);
      out(inner);
      assert.ok(tip().hidden, 'hidden on pointer out');
      assert.ok(!inner.hasAttribute('aria-describedby'));
      inner.focus();
      inner.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      assert.ok(!tip().hidden, 'shown at once on focus');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.ok(tip().hidden, 'Escape hides');
      // A labelled button with an explicit title shows the title.
      const labelled = basic.button({ label: 'Kör', icon: 'play', title: 'Kör koden (Ctrl+Enter)' });
      host.appendChild(labelled);
      assert.equal(labelled.querySelector('button').getAttribute('data-tip'), 'Kör koden (Ctrl+Enter)');
      return 'ok';
    } finally { tooltip.hide(); host.remove(); }
  }, 20000, { serial: true });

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
