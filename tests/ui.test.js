// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the component library and the application shell (end-to-end in the DOM). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;
  D.require('ui/components'); // registers every dm-* element

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) {
      if (fn()) return;
      if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label);
      await wait(50);
    }
  }

  test('ui: a heading whose word would run in under its button takes the room, and the button shows its symbol alone', async (assert) => {
    D.require('ui/components'); const { button: make } = D.require('ui/basic'); const box = document.createElement('div'); box.style.cssText = 'position:fixed; left:0; top:0;'; document.body.append(box);
    try {
      const el = D.require('ui/collapsible').create({ heading: 'Georeferenzierung (H02)', count: '1 Befund', level: 1, actions: [make({ label: 'Auf der Karte platzieren', icon: 'map-pin', size: 'sm' })] }, 'x'); box.append(el);
      const title = el.querySelector('.dm-collapsible-title'); const count = el.querySelector('.dm-collapsible-count'); const button = el.querySelector('.dm-collapsible-actions dm-button');
      // The observer comes with a frame, however late a loaded machine draws it: wait for the state, and say the measures where it never comes.
      const said = () => `word ${Math.round(word)}, heading ${title.scrollWidth}/${title.clientWidth}, buttons ${el.actionsEl.offsetWidth}, section ${el.clientWidth}`;
      const settle = async (/** @type {number} */ width, /** @type {boolean} */ alone) => { box.style.width = width + 'px'; const end = performance.now() + 5000; while (button.hasAttribute('icon-only') !== alone && performance.now() < end) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); };
      // The widths come from the word as this browser draws it: just too narrow for it beside the whole button, and room for all.
      let word = 0; box.style.width = '900px'; await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      const range = document.createRange(); range.setStart(title.firstChild, 0); range.setEnd(title.firstChild, 'Georeferenzierung'.length); word = range.getBoundingClientRect().width;
      const beside = title.getBoundingClientRect().left - el.getBoundingClientRect().left + count.getBoundingClientRect().right - title.getBoundingClientRect().right + el.actionsEl.offsetWidth; const narrow = Math.floor(beside + word) - 10; const wide = Math.ceil(beside + title.getBoundingClientRect().width) + 20;
      for (const [width, alone] of /** @type {Array<[number, boolean]>} */ ([[wide, false], [narrow, true], [wide, false]])) {
        await settle(width, alone);
        assert.equal(button.hasAttribute('icon-only'), alone, `at ${width}: ${said()}`); assert.ok(title.scrollWidth <= title.clientWidth + 1, `the heading whole at ${width}: ${said()}`);
        assert.ok(count.getBoundingClientRect().right <= button.getBoundingClientRect().left + 1, 'clear of the button at ' + width); assert.equal(count.getClientRects().length && Math.round(count.getBoundingClientRect().height / parseFloat(getComputedStyle(count).lineHeight)), 1, 'the number on one line at ' + width);
      }
      assert.ok(button.querySelector('button').getAttribute('data-tip') === null || button.querySelector('button').getAttribute('data-tip') !== '', 'its tip'); await settle(narrow, true); assert.equal(button.querySelector('button').getAttribute('aria-label'), 'Auf der Karte platzieren', 'and its name');
    } finally { box.remove(); }
  });

  test('base: a day in a text is never broken after its hyphens, wherever a text is drawn, and the text is unchanged (P-2321)', (assert) => {
    const { h, write } = D.require('ui/base'); const said = 'Gäller från 2026-01-15 och läst 2026-12-24, i plan-2026-12-24.gml.'; const host = h('div', { style: { width: '1px' } }); document.body.appendChild(host);
    try {
      const lines = (/** @type {Element} */ x) => new Set(Array.from(x.getClientRects()).map((r) => Math.round(r.top))).size;
      for (const p of [h('p', { text: said }), h('p', null, h('strong', { text: 'Källa' }), ' ', said), (() => { const x = h('p'); write(x, said); return x; })()]) {
        host.replaceChildren(p); assert.ok(p.textContent.endsWith(said), p.textContent); const days = Array.from(p.querySelectorAll('dm-date')); assert.deepEqual(days.map((x) => x.textContent), ['2026-01-15', '2026-12-24']); for (const x of days) assert.equal(lines(x), 1, 'on one line');
      }
      const row = h('div', { class: 'dm-row', text: said }); assert.equal(row.childNodes.length, 1, 'still one item in a flex row');
      const cell = h('td', { text: '2026-12-24', class: 'dm-small' }); assert.ok(cell.classList.contains('dm-nowrap') && cell.classList.contains('dm-small') && !cell.children.length, 'a day alone needs no element of its own');
      for (const x of [h('option', { text: said }), h('textarea', { text: said }), h('pre', { text: said }), h('p', { text: '2026-12-24T10:00 och 12-24' })]) assert.equal(x.children.length, 0, x.localName);
      const badge = h('dm-badge', { text: said }); assert.equal(badge.textContent, said);
    } finally { host.remove(); }
    return 'ok';
  });

  test('i18n: Swedish strings and formatting', (assert) => {
    assert.equal(t('mode.inhamta'), 'Inhämta');
    assert.equal(t('common.rows', { n: 3 }), '3 rader');
    assert.equal(t('missing.key.x'), 'missing.key.x');
    assert.equal(i18n.formatNumber(1234567.891, { maximumFractionDigits: 1 }).replace(/ /g, ' '), '1 234 567,9');
    assert.equal(i18n.formatBytes(1536).replace(/ /g, ' '), '1,5 kB');
    assert.equal(i18n.formatDateTime('2026-11-02T17:45:00'), '2026-11-02 17:45');
  });

  test('headings: none of them has a margin of its own, the smallest neither (P-1560)', (assert) => {
    const { h } = D.require('ui/base'); const host = h('div', {}, ...['h1', 'h2', 'h3', 'h4', 'h5'].map((x) => h(x, { text: x }))); document.body.appendChild(host);
    try { assert.deepEqual(Array.from(host.children).map((x) => { const c = getComputedStyle(x); return [x.localName, c.marginTop, c.marginBottom]; }), ['h1', 'h2', 'h3', 'h4', 'h5'].map((x) => [x, '0px', '0px'])); } finally { host.remove(); }
  });

  test('components: a button, a tab or a choice drawn anew keeps the focus, also after it was switched off while its work went on (B-168)', async (assert) => {
    const { h, replace } = D.require('ui/base'); const ui = D.require('ui/basic');
    const host = h('div'); const card = h('div'); host.appendChild(card); document.body.appendChild(host);
    const draw = (busy, more) => replace(card, more ? ui.button({ label: 'Före', 'data-focus-before': '', onClick() {} }) : null, ui.button({ label: 'Kör', loading: busy, 'data-focus-run': '', onClick() {} }), h('button', { type: 'button', text: 'Ett' }), h('input', { type: 'text' }));
    const run = () => card.querySelector('[data-focus-run] button');
    try {
      draw(false); run().focus();
      const first = run(); draw(false, true);
      assert.ok(run() !== first && document.activeElement === run(), 'the button drawn anew has the focus');
      draw(true, true); assert.equal(document.activeElement, document.body, 'switched off it cannot have it');
      draw(true, true); draw(false, true);
      assert.equal(document.activeElement, run(), 'and it gets it back when its work is done');
      draw(true, true); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); draw(false, true);
      assert.equal(document.activeElement, document.body, 'not when the person has pressed somewhere else meanwhile');
      card.querySelector(':scope > button').focus(); draw(false);
      assert.equal(document.activeElement && document.activeElement.textContent, 'Ett', 'one without data attributes by its words');
      card.querySelector('input').focus(); draw(false);
      assert.equal(document.activeElement, card.querySelector('input'), 'a text field just gone to keeps it too, with the caret (ui/typing)');
      const tabs = /** @type {any} */ (h('dm-tabs')); tabs.tabs = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]; replace(card, tabs);
      const b = tabs.querySelectorAll('[role="tab"]')[1]; b.focus(); b.click();
      assert.ok(document.activeElement && document.activeElement.textContent === 'B' && document.activeElement.getAttribute('aria-selected') === 'true', 'a tab pressed keeps it');
      const main = h('main', { tabindex: '-1' }); const page = h('div'); main.appendChild(page); host.appendChild(main);
      const step = (busy) => replace(page, busy ? h('p', { text: '…' }) : ui.button({ label: 'Vidare', 'data-focus-on': '', onClick() {} }));
      step(false); page.querySelector('button').focus(); step(true);
      assert.equal(document.activeElement, main, 'gone from the work area: the area has the focus');
      step(false); assert.equal(document.activeElement, page.querySelector('button'), 'and the button when it is there again');
      const own = ui.button({ label: 'Själv', onClick() {} }); replace(card, own); own.focus(); own.loading = true; await wait(60); own.loading = false;
      assert.equal(document.activeElement, own.querySelector('button'), 'a button that stays gets it back too');
      const storey = (name) => replace(card, h('dm-menu-button', { label: name, 'data-focus-storey': name }));
      storey('Plan 1'); card.querySelector('button').focus(); storey('Plan 2');
      assert.ok(document.activeElement === card.querySelector('[data-focus-storey="Plan 2"] button'), 'a menu\'s button whose name says what was chosen keeps it');
      // The part is drawn anew while its menu is open (the plan of a new storey comes in): the button that took its place has the focus.
      const menu = D.require('ui/menu'); const pick = () => /** @type {HTMLElement} */ (document.querySelector('.dm-menu [data-menu-item="one"]')).click();
      host.className = 'dm-pane-body'; card.querySelector('button').focus();
      const open = (onSelect) => menu.open({ items: [{ id: 'one', label: 'Plan 1', onSelect }], anchor: card.querySelector('button') });
      open(() => {}); storey('Plan 3'); pick();
      assert.ok(document.activeElement === card.querySelector('[data-focus-storey="Plan 3"] button'), 'after a choice in the menu');
      open(() => storey('Plan 1')); storey('Plan 2'); pick();
      assert.ok(document.activeElement === card.querySelector('[data-focus-storey="Plan 1"] button'), 'and when the choice draws it once more');
      const m = open(() => {}); storey('Plan 2'); m.close(true);
      assert.ok(document.activeElement === card.querySelector('[data-focus-storey="Plan 2"] button'), 'and after Escape');
    } finally { host.remove(); }
  });

  test('components: a long menu with hints keeps every row whole, each hint under its label, so a press lands on the row it aims at', async (assert) => {
    const menu = D.require('ui/menu');
    const long = 'En lång förklaring som bryts över flera rader i menyn och inte får lägga sig över nästa rad när menyn är högre än fönstret.';
    const chosen = [];
    const items = [];
    for (let i = 0; i < 30; i++) {
      if (i % 5 === 0) items.push({ id: 'section:' + i, separator: true, label: 'Avsnitt ' + i });
      items.push({ id: 'row' + i, label: 'Rad ' + i, icon: 'square', hint: long, onSelect: () => chosen.push(i) });
    }
    // The page of the test before is gone and may scroll the page a moment later, and a menu closes when the page scrolls.
    await wait(100);
    const m = menu.open({ items, x: 10, y: 10 });
    try {
      await wait(50);
      const rows = Array.from(document.querySelectorAll('.dm-menu [data-menu-item]'));
      assert.equal(rows.length, 30);
      const box = document.querySelector('.dm-menu').getBoundingClientRect();
      for (const row of rows) {
        const r = row.getBoundingClientRect(); const hint = row.querySelector('.dm-menu-hint').getBoundingClientRect(); const label = row.querySelector('.dm-menu-label').getBoundingClientRect();
        assert.ok(hint.top >= label.bottom - 1 && hint.bottom <= r.bottom + 1, row.getAttribute('data-menu-item') + ': the hint under its label, inside its row');
        assert.ok(label.width > 20, 'the label is not squeezed away');
      }
      // A row in the middle, scrolled into view, takes the press at its middle.
      const target = rows[17];
      target.scrollIntoView({ block: 'center' });
      const r = target.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      assert.equal(at && at.closest('[data-menu-item]'), target, 'the middle of a row is that row');
      assert.ok(box.height <= window.innerHeight, 'the menu scrolls within the window');
    } finally { m.close(false); }
  });

  test('components: a long menu has a search field: the words written narrow it, Enter takes the first left, and the headings go with their items', async (assert) => {
    const menu = D.require('ui/menu'); let chosen = '';
    const item = (id, label, hint) => ({ id, label, hint, onSelect: () => { chosen = id; } });
    const items = [{ id: 'a', separator: true, label: 'Väggar' }, item('wall', 'Vägg', 'Klicka där väggen börjar'), item('curtain', 'Glasfasad', 'Rutor och poster'), { id: 'b', separator: true, label: 'Mark' }, item('terrain', 'Terräng', 'Ur höjder')];
    const m = menu.open({ items, x: 10, y: 10, find: 'Sök verktyg' });
    try {
      const field = /** @type {HTMLInputElement} */ (m.el.querySelector('.dm-menu-find'));
      const shown = () => Array.from(m.el.querySelectorAll('[data-menu-item]:not([hidden]), [data-menu-heading]:not([hidden])')).map((x) => x.getAttribute('data-menu-item') || x.getAttribute('data-menu-heading'));
      const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      assert.equal(document.activeElement, m.el.querySelector('[data-menu-item="wall"]'), 'the first item has the focus, as in every menu');
      key(document.activeElement, 'p');
      assert.equal(document.activeElement, field, 'a letter goes to the field');
      field.value = 'poster rut'; field.dispatchEvent(new Event('input'));
      assert.deepEqual(shown(), ['a', 'curtain'], 'both words, in the explanation too');
      key(field, 'ArrowDown'); assert.equal(document.activeElement, m.el.querySelector('[data-menu-item="curtain"]'), 'the arrow goes to the first left');
      field.focus(); field.value = ''; field.dispatchEvent(new Event('input')); assert.equal(shown().length, 5, 'all again');
      const none = () => m.el.querySelector('[data-menu-none]').textContent; assert.equal(none(), '');
      field.value = 'altan'; field.dispatchEvent(new Event('input')); assert.deepEqual([shown(), none()], [[], D.t('menu.find.none')], 'nothing found is said (P-2373)');
      field.value = 'höjd'; field.dispatchEvent(new Event('input')); key(field, 'Enter');
      assert.deepEqual([chosen, document.querySelector('.dm-menu')], ['terrain', null], 'Enter takes it');
    } finally { m.close(false); }
  });

  test('components: a tab and a button whose icons are in keep the focus when they are drawn anew, before the new icons are', async (assert) => {
    const { h, replace } = D.require('ui/base'); const basic = D.require('ui/basic');
    const main = h('main', { tabindex: '-1' }); document.body.appendChild(main);
    const draw = () => { const tabs = /** @type {any} */ (h('dm-tabs')); tabs.tabs = [{ id: 'a', label: 'Data', icon: 'table' }, { id: 'b', label: 'Dokument', icon: 'file-text' }]; tabs.active = 'b'; replace(main, tabs, basic.button({ label: 'Rensa', icon: 'trash-2' })); };
    try {
      draw();
      for (const pick of [() => main.querySelectorAll('[role="tab"]')[1], () => main.querySelector('dm-button button')]) {
        for (let i = 0; i < 100 && main.querySelectorAll('dm-icon svg').length < 3; i++) await wait(20);
        assert.equal(main.querySelectorAll('dm-icon svg').length, 3, 'the icons are in');
        /** @type {HTMLElement} */ (pick()).focus(); draw();
        assert.equal(document.activeElement, pick(), 'the new one has the focus');
      }
    } finally { main.remove(); }
    return 'ok';
  });

  test('components: an arrow key in tabs that a mode draws anew, once more at once and again a moment later, leaves the focus on the chosen tab (B-168)', async (assert) => {
    const card = document.createElement('div'); document.body.appendChild(card); let active = 'a';
    const draw = () => { const el = /** @type {any} */ (document.createElement('dm-tabs')); el.tabs = ['a', 'b', 'c'].map((id) => ({ id, label: id.toUpperCase() })); el.active = active; el.addEventListener('dm-change', (e) => { active = e.detail.id; draw(); Promise.resolve().then(draw); setTimeout(draw, 15); }); D.require('ui/base').replace(card, el); };
    try {
      draw(); /** @type {any} */ (card.querySelector('[role="tab"]')).focus();
      for (const [key, want] of [['ArrowRight', 'B'], ['ArrowRight', 'C'], ['ArrowRight', 'A'], ['ArrowLeft', 'C'], ['Home', 'A'], ['End', 'C']]) {
        /** @type {any} */ (document.activeElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 80));
        const at = /** @type {any} */ (document.activeElement); assert.ok(card.contains(at), key + ': the focus is in the tabs');
        assert.deepEqual([at.textContent, at.getAttribute('aria-selected')], [want, 'true'], key);
      }
    } finally { card.remove(); }
    return 'ok';
  });

  test('components: a button whose page is drawn into a new element while it works gives the focus to the work area and has it back; one gone from a side panel never leaves it on what a folded part hides (P-871)', async (assert) => {
    const { h, replace } = D.require('ui/base'); const basic = D.require('ui/basic');
    const main = h('main', { tabindex: '-1' }); const side = h('div', { class: 'dm-pane-body' });
    const shell = h('div', { class: 'dm-shell' }, main, side);
    // First in the document, so that this is the work area that is found.
    document.body.prepend(shell);
    try {
      let page = h('div'); main.append(page);
      const draw = (loading) => replace(page, basic.button({ label: 'Other', onClick: () => {} }), basic.button({ label: 'Open the set', loading, 'data-open-set': 's' }));
      const button = () => /** @type {HTMLButtonElement} */ (page.querySelector('[data-open-set] button'));
      draw(false); button().focus(); assert.equal(document.activeElement, button());
      draw(true); assert.ok(button().disabled, 'off while it works');
      page.remove(); page = h('div'); main.append(page);
      replace(side, h('p', { text: 'Something else is drawn meanwhile' }));
      assert.equal(document.activeElement, main, 'the work area has the focus');
      draw(true); draw(false);
      assert.equal(document.activeElement, button(), 'and the button has it again when it is on');
      const folded = h('details', null, h('summary', { text: 'Folded' }), h('button', { text: 'Hidden' }));
      const clear = h('button', { text: 'Clear', onclick: () => replace(side, h('div', null, 'Nothing chosen'), folded) });
      replace(side, h('button', { text: 'First' }), clear); clear.focus(); clear.click(); assert.ok(!clear.isConnected);
      const t0 = performance.now(); while (document.activeElement === document.body && performance.now() - t0 < 2500) await wait(30);
      assert.equal(document.activeElement, folded.querySelector('summary'), 'the last control that shows in the panel has the focus');
    } finally { shell.remove(); }
    return 'ok';
  });

  test('components: a link built with h() keeps its address only when it is relative or http(s), mailto, tel or blob', (assert) => {
    const { h, safeHref } = D.require('ui/base');
    const bad = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', '\u0001javascript:alert(1)', 'java\nscript:x', 'vbscript:x', 'data:text/html,<b>x</b>', 'file:///C:/x', 'dataspatium-asset://x/y'];
    for (const href of bad) {
      assert.equal(safeHref(href), false, JSON.stringify(href));
      assert.ok(!h('a', { href, text: 'x' }).hasAttribute('href'), 'no href: ' + JSON.stringify(href));
    }
    const good = ['https://example.org/a?b#c', 'HTTP://example.org/', 'mailto:a@example.org', 'tel:+4612345', 'blob:https://example.org/1', '#/hantera/x', '/docs/a.md', '../images/x.png', 'rapport.html?x=a:b', '?q=1'];
    for (const href of good) assert.equal(h('a', { href, text: 'x' }).getAttribute('href'), href, href);
    return 'ok';
  });

  test('components: an empty state shows its text under the heading and its buttons on a row of their own, and a dialog drops the dots of the menu item that opened it', async (assert) => {
    const { h } = D.require('ui/base');
    const empty = h('dm-empty-state', { heading: 'Tomt', text: 'Hämta en fil.' }, h('button', { type: 'button', text: 'Inhämta' }));
    document.body.appendChild(empty);
    try {
      assert.equal(empty.querySelector(':scope > p').textContent, 'Hämta en fil.');
      assert.equal(empty.querySelector('.dm-empty-actions').textContent, 'Inhämta', 'only the buttons on their row');
    } finally { empty.remove(); }
    const done = D.require('ui/overlays').dialog.open({ title: 'Ny modell…', body: 'x', actions: [{ label: 'Stäng', value: 1 }] });
    const dlg = /** @type {HTMLElement} */ (Array.from(document.querySelectorAll('dialog[open]')).pop());
    assert.equal(dlg.querySelector('.dm-dialog-head h2').textContent, 'Ny modell');
    /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === 'Stäng').querySelector('button')).click();
    await done;
    return 'ok';
  });

  test('dialogs: a press beside closes one that is untouched, not a text marked and let go outside, nor one with something written', async (assert) => {
    const { dialog } = D.require('ui/overlays');
    const { h } = D.require('ui/base');
    const last = () => /** @type {HTMLDialogElement} */ (Array.from(document.querySelectorAll('dialog[open]')).pop());
    const make = () => { const done = dialog.open({ title: 'Prov', body: h('input', { type: 'text', value: 'text' }), actions: [{ label: 'Avbryt', value: false }] }); return { done, dlg: last() }; };
    const down = (el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const one = make();
    const field = /** @type {HTMLInputElement} */ (one.dlg.querySelector('input'));
    down(field); click(one.dlg);  // what the browser sends when the text is marked with the mouse and let go beside the dialog
    assert.ok(one.dlg.isConnected, 'marked and let go outside: still there');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    down(one.dlg); click(one.dlg);
    assert.ok(one.dlg.isConnected, 'something written: still there');
    /** @type {HTMLElement} */ (one.dlg.querySelector('.dm-dialog-actions dm-button button')).click();
    assert.equal(await one.done, false);
    const two = make();
    down(two.dlg); click(two.dlg);
    assert.ok(!two.dlg.isConnected, 'untouched: closed');
    assert.equal(await two.done, undefined);
    return 'ok';
  });
  test('dialogs: a longer text written is asked about before the cross or Escape takes it away; an untouched one, an emptied one, a short field and one the app remembers are not (G3, B-441)', async (assert) => {
    const { dialog } = D.require('ui/overlays'); const { h, t, keepText, forgetText } = D.require('ui/base');
    const all = () => /** @type {HTMLDialogElement[]} */ (Array.from(document.querySelectorAll('dialog[open]'))); const n = all().length;
    const make = (/** @type {any} */ attrs, /** @type {string} */ saved = '', key = '') => { const el = /** @type {any} */ (h('dm-input', attrs)); if (key) keepText(key, el, saved); else el.value = saved; let gone = false; const done = dialog.open({ title: 'Prov', body: el, actions: [{ label: 'Avbryt', value: false }] }).then((v) => { gone = true; return v; }); return { el, done, dlg: all()[n], isGone: () => gone }; };
    const write = (/** @type {any} */ el, /** @type {string} */ text) => { const c = el.querySelector('textarea, input'); c.focus(); c.dispatchEvent(new Event('beforeinput', { bubbles: true })); c.value = text; c.dispatchEvent(new Event('input', { bubbles: true })); };
    const cross = (/** @type {any} */ d) => d.querySelector('.dm-dialog-close button').click(); const button = (/** @type {any} */ d, /** @type {string} */ label) => Array.from(d.querySelectorAll('.dm-dialog-actions dm-button')).find((/** @type {any} */ b) => b.textContent.trim() === label).querySelector('button').click();
    const LONG = { type: 'textarea', rows: '3', label: 'Text' }; const settle = () => new Promise((r) => setTimeout(r, 20));
    const a = make(LONG, 'från början'); write(a.el, 'från början och mer'); cross(a.dlg); await settle(); assert.equal(all().length, n + 2, 'the cross asks'); assert.ok(all()[n + 1].textContent.includes(t('dialog.unsaved')));
    cross(a.dlg); await settle(); assert.equal(all().length, n + 2, 'once, though it is pressed again');
    button(all()[n + 1], t('dialog.unsaved.stay')); await settle(); assert.ok(a.dlg.open && a.el.value === 'från början och mer', 'goes on, with the text'); assert.ok(a.el.contains(document.activeElement), 'in the field');
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); a.el.querySelector('textarea').dispatchEvent(key); await settle(); assert.ok(key.defaultPrevented && all().length === n + 2, 'Escape asks');
    all()[n + 1].dispatchEvent(new Event('cancel', { cancelable: true })); await settle(); assert.ok(a.dlg.open && all().length === n + 1, 'Escape in the question goes on writing');
    a.dlg.dispatchEvent(new Event('cancel', { cancelable: true })); await settle(); button(all()[n + 1], t('common.close')); await settle(); assert.ok(a.isGone() && !a.dlg.isConnected, 'closed'); assert.equal(await a.done, undefined);
    const b = make(LONG, 'från början'); cross(b.dlg); await settle(); assert.ok(b.isGone(), 'untouched');
    const c = make(LONG, 'från början'); write(c.el, 'x'); write(c.el, 'från början'); cross(c.dlg); await settle(); assert.ok(c.isGone(), 'as it was again');
    const d = make(LONG); write(d.el, '  '); cross(d.dlg); await settle(); assert.ok(d.isGone(), 'nothing in it');
    const e = make({ label: 'Namn' }); write(e.el, 'Ett namn'); cross(e.dlg); await settle(); assert.ok(e.isGone(), 'a field of one line');
    const f = make(LONG, '', 'prov.g3'); write(f.el, 'kvar till nästa gång'); cross(f.dlg); await settle(); assert.ok(f.isGone(), 'remembered by the app'); forgetText('prov.g3');
    const g = make(LONG); write(g.el, 'bort'); button(g.dlg, 'Avbryt'); assert.equal(await g.done, false, 'Avbryt says what it does'); assert.equal(all().length, n);
    return 'ok';
  });
  test('dialogs: the focus on the first field, on the main button without fields, never on one that takes something away', async (assert) => {
    const { dialog } = D.require('ui/overlays');
    const { h } = D.require('ui/base');
    const ok = { label: 'Spara', variant: 'primary', value: true, primary: true };
    const no = { label: 'Avbryt', value: false };
    /** Open a dialog, say where the focus is, and close it. */
    const focused = async (opts) => {
      const done = dialog.open({ title: 'Prov', body: 'x', ...opts });
      const dlg = /** @type {HTMLDialogElement} */ (Array.from(document.querySelectorAll('dialog[open]')).pop());
      const at = /** @type {any} */ (document.activeElement);
      const name = at && dlg.contains(at) ? at.id || at.textContent.trim() : 'outside';
      dlg.querySelector('.dm-dialog-actions dm-button button').click();
      await done;
      return name;
    };
    assert.equal(await focused({ body: h('div', null, h('input', { type: 'text', id: 'f-hidden', hidden: true }), h('input', { type: 'text', id: 'f-ro', readonly: true }), h('select', { id: 'f-first' }), h('input', { id: 'f-second' })), actions: [no, ok] }), 'f-first', 'the first field that can be used');
    assert.equal(await focused({ body: h('div', null, h('input', { type: 'radio', name: 'f-r', id: 'f-a' }), h('input', { type: 'radio', name: 'f-r', id: 'f-b', checked: true })), actions: [no, ok] }), 'f-b', 'the chosen one of a group');
    assert.equal(await focused({ actions: [no, ok] }), 'Spara', 'no field: the main button');
    assert.equal(await focused({ actions: [no, { ...ok, label: 'Ta bort', variant: 'danger' }] }), 'Avbryt', 'never the one that takes away');
    // A table's column is wide enough for its title.
    const table = /** @type {any} */ (document.createElement('dm-table'));
    assert.ok(table.widthOf({ key: 'g', label: 'Konstruktören granskar', type: 'boolean' }) >= 200 && table.widthOf({ key: 'g', label: 'Ja', type: 'boolean' }) === 90 && table.widthOf({ key: 'g', label: 'Konstruktören granskar', width: 60 }) === 60, 'the column title');
    return 'ok';
  });

  test('components: a table brings a column outside it into view, and leaves one that shows', (assert) => {
    const el = /** @type {any} */ (document.createElement('dm-table')); el.style.cssText = 'display:block; width:400px; height:200px;'; document.body.appendChild(el);
    try {
      const columns = Array.from({ length: 9 }, (_x, i) => ({ key: 'k' + i, label: 'Kolumn ' + i, type: 'text' }));
      el.setData({ columns, rowCount: 1, rowProvider: async () => [columns.map((c) => c.key)] });
      const seen = (i) => { const r = el.querySelectorAll('.dm-th:not(.dm-rownum)')[i].getBoundingClientRect(); const b = el.scroller.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1; };
      el.showColumn('k0'); assert.equal(el.scroller.scrollLeft, 0);
      assert.ok(!seen(8)); el.showColumn('k8'); assert.ok(seen(8), 'the last one shows'); el.showColumn('k0'); assert.ok(seen(0), 'and the first again');
    } finally { el.remove(); }
    return 'ok';
  });

  test('components: where a column can be chosen its heading only chooses it, and the arrow beside the name sorts (B4)', async (assert) => {
    const table = /** @type {any} */ (document.createElement('dm-table')); table.style.cssText = 'display:block; width:500px; height:200px;'; table.picks = true; document.body.appendChild(table);
    try {
      const rows = [['Ö', 3], ['a', 1], ['B', 2]]; const chosen = []; table.addEventListener('dm-column', (/** @type {any} */ e) => chosen.push(e.detail.column.key));
      table.setData({ columns: [{ key: 'n', label: 'Namn', type: 'text' }, { key: 'v', label: 'Värde', type: 'boolean' }], rowCount: 3, rowProvider: async (/** @type {number} */ s, /** @type {number} */ c) => rows.slice(s, s + c) });
      const shown = () => Array.from(table.querySelectorAll('.dm-tr')).sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map((r) => r.querySelector('.dm-td:nth-child(2)').textContent).join('');
      const arrow = () => table.querySelectorAll('.dm-th-sort')[1]; const head = () => table.querySelectorAll('.dm-th:not(.dm-rownum)')[1];
      await waitFor(() => shown() === 'ÖaB', 3000, 'as given'); table.querySelectorAll('.dm-th-pick')[1].click(); head().click(); await wait(200);
      assert.deepEqual(chosen, ['v', 'v']); assert.equal(shown(), 'ÖaB', 'the rows lie as they did'); assert.ok(!head().hasAttribute('aria-sort'));
      for (const [want, sort] of [['aBÖ', 'ascending'], ['ÖBa', 'descending'], ['ÖaB', null]]) {
        arrow().focus(); arrow().click(); await waitFor(() => shown() === want, 3000, `${want}, not ${shown()}`);
        assert.equal(head().getAttribute('aria-sort'), sort); assert.ok(document.activeElement === arrow(), 'the keyboard stays on the arrow');
      }
      // The column chosen is seen and heard, also when the rows are sorted, and the keyboard stays where it was.
      const marks = () => Array.from(table.querySelectorAll('.dm-th[data-picked]')).map((/** @type {any} */ x) => x.textContent.trim()); const heard = () => Array.from(table.querySelectorAll('.dm-th-pick[aria-current="true"]')).map((/** @type {any} */ x) => x.textContent.trim());
      assert.deepEqual(marks(), []); const plain = getComputedStyle(head()).backgroundColor; table.querySelectorAll('.dm-th-pick')[1].focus(); table.picked = 'v'; assert.deepEqual([marks(), heard()], [['Värde'], ['Värde']]); assert.ok(getComputedStyle(head()).backgroundColor !== plain, 'another colour'); assert.ok(document.activeElement === table.querySelectorAll('.dm-th-pick')[1], 'the keyboard stays');
      arrow().click(); await waitFor(() => shown() === 'aBÖ', 3000, 'sorted'); assert.deepEqual([marks(), heard()], [['Värde'], ['Värde']], 'kept when sorted'); table.picked = 'n'; assert.deepEqual([marks(), heard()], [['Namn'], ['Namn']]); table.picked = null; assert.deepEqual([marks(), heard()], [[], []]); for (const want of ['ÖBa', 'ÖaB']) { arrow().click(); await waitFor(() => shown() === want, 3000, want); }
      assert.equal(chosen.length, 2, 'sorting chooses nothing'); assert.ok(arrow().getAttribute('aria-label').includes('Värde') && arrow().dataset.tip, 'the arrow says what it does');
      const th = head().getBoundingClientRect(); const td = table.querySelector('.dm-tr .dm-td:nth-child(3)').getBoundingClientRect(); assert.ok(Math.abs(th.left - td.left) < 1 && Math.abs(th.width - td.width) < 1, 'the cells stand under their heading');
      const label = head().querySelector('.dm-th-label'); assert.ok(label.scrollWidth <= label.clientWidth, 'the name is whole beside the arrow'); const coarse = matchMedia('(max-width: 1099px), (any-pointer: coarse)').matches; const r = arrow().getBoundingClientRect(); if (coarse) assert.ok(r.width >= 43.5 && r.height >= 42.5, `a finger's size: ${r.width} x ${r.height}`);
      table.rowProvider = async () => []; table.updateData({ rowCount: 20001 }); assert.equal(table.querySelectorAll('.dm-th-sort').length, 0, 'no arrow where the rows cannot be sorted');
      table.picks = false; table.setData({ columns: [{ key: 'n', label: 'Namn', type: 'text' }], rowCount: 3, rowProvider: async () => rows }); table.querySelector('.dm-th:not(.dm-rownum)').click(); await waitFor(() => shown() === 'aBÖ', 3000, 'a list with no columns to choose sorts by its heading');
    } finally { table.remove(); }
    return 'ok';
  });

  test('components: a day half typed is said under its field, and the word goes when the day is whole', async (assert) => {
    const el = document.createElement('dm-input'); el.setAttribute('type', 'date'); document.body.appendChild(el);
    try {
      const x = /** @type {any} */ (el); let bad = true; Object.defineProperty(x.control, 'validity', { configurable: true, get: () => ({ badInput: bad }) });
      x.control.dispatchEvent(new Event('blur')); assert.ok(x.half && x.error === t('field.date.half'), x.error);
      bad = false; x.control.dispatchEvent(new Event('input')); assert.ok(!x.half && !x.error, 'whole');
    } finally { el.remove(); }
    return 'ok';
  });

  test('components: button, input, select, switch, table', async (assert) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; width:800px; height:400px;';
    document.body.appendChild(host);
    try {
      let clicks = 0;
      const btn = D.require('ui/basic').button({ label: 'Spara', icon: 'save', variant: 'primary', onClick: () => clicks++ });
      host.appendChild(btn);
      btn.querySelector('button').click();
      assert.equal(clicks, 1);
      assert.equal(btn.querySelector('button').textContent.trim(), 'Spara');
      const input = document.createElement('dm-input'); input.setAttribute('label', 'Namn'); input.setAttribute('maxlength', '20'); host.appendChild(input);
      assert.equal(input.querySelector('input').maxLength, 20, 'the longest text is the control\'s too');
      input.value = 'abc'; assert.equal(input.value, 'abc');
      // Off the page it already says what it will show: the first choice, or the value set.
      const early = /** @type {any} */ (document.createElement('dm-select')); early.options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }];
      assert.equal(early.value, 'a'); early.value = 'b'; assert.equal(early.value, 'b');
      const select = document.createElement('dm-select'); host.appendChild(select);
      select.options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]; select.value = 'b';
      assert.equal(select.value, 'b');
      const sw = document.createElement('dm-switch'); sw.setAttribute('label', 'På'); host.appendChild(sw);
      sw.checked = true; assert.equal(sw.checked, true);
      const table = document.createElement('dm-table');
      table.style.height = '300px';
      host.appendChild(table);
      const rows = Array.from({ length: 5000 }, (_, i) => [i + 1, 'rad ' + i, i * 1.5]);
      let calls = 0;
      table.setData({ columns: [{ key: 'id', label: 'Id', type: 'integer' }, { key: 'namn', label: 'Namn', type: 'text' }, { key: 'v', label: 'Värde', type: 'number' }], rowCount: rows.length, rowProvider: async (start, count) => { calls++; return rows.slice(start, start + count); } });
      await waitFor(() => table.querySelectorAll('.dm-tr').length > 5, 8000, 'table rows');
      const drawn = table.querySelectorAll('.dm-tr').length;
      assert.ok(drawn < 100, 'virtualised: drawn ' + drawn + ' of 5000');
      assert.equal(calls, 1, 'one block fetched');
      assert.equal(table.querySelector('.dm-tr .dm-td:nth-child(3)').textContent, 'rad 0');
      table.scroller.scrollTop = 30 * 4000;
      table.render();
      await waitFor(() => table.querySelector('.dm-tr[style*="120000px"]'), 8000, 'scrolled rows');
      assert.ok(calls >= 2, 'second block fetched after scroll');
      // A provider that takes no sorting: the table sorts all its rows itself, and says the row's own place at the provider.
      const small = [['Ö', 3], ['a', null], ['B', 20], ['c', 100]]; let picked = -1;
      table.scroller.scrollTop = 0; table.addEventListener('dm-row', (e) => { picked = e.detail.index; });
      table.setData({ columns: [{ key: 'n', label: 'N', type: 'text' }, { key: 'v', label: 'V', type: 'integer' }], rowCount: 4, rowProvider: async (start, count) => small.slice(start, start + count) });
      const shown = () => Array.from(table.querySelectorAll('.dm-tr')).sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map((r) => r.querySelector('.dm-td:nth-child(2)').textContent).join('');
      const press = async (n, want) => { table.querySelectorAll('.dm-th:not(.dm-rownum)')[n].click(); await waitFor(() => shown() === want, 3000, `${want}, not ${shown()}`); };
      await waitFor(() => shown() === 'ÖaBc', 3000, 'as given');
      table.querySelector('.dm-tr').click(); assert.equal(picked, 0);
      await press(1, 'ÖBca'); await press(1, 'cBÖa');
      assert.equal(table.querySelector('.dm-tr[aria-selected] .dm-td:nth-child(2)').textContent, 'Ö', 'the chosen row follows');
      table.querySelectorAll('.dm-tr')[0].click(); assert.equal(small[picked][0], table.querySelector('.dm-tr[aria-selected] .dm-td:nth-child(2)').textContent, 'the row is the provider\'s');
      await press(1, 'ÖaBc'); await press(0, 'aBcÖ');
      return `drawn ${drawn} rows, ${calls} block fetches`;
    } finally { host.remove(); }
  }, 20000);

  test('components: a view bar drawn anew moves the view\'s own tools and leaves the focus on the one that had it (B-168)', (assert) => {
    const { h } = D.require('ui/base');
    const bar = /** @type {any} */ (h('dm-view-bar')); const strip = h('div', null, h('dm-menu-button', { label: 'Plan 1', icon: 'layers', 'icon-only': true, 'data-storey': '1' }));
    document.body.appendChild(bar);
    try {
      bar.lead = [strip];
      const own = /** @type {any} */ (strip.querySelector('button')); own.focus();
      bar.actions = { zoomIn() {}, zoomOut() {} };
      assert.ok(strip.isConnected && document.activeElement === own, 'a tool of the view\'s own');
      const zoom = /** @type {any} */ (bar.querySelector('[data-view-tool="zoomIn"] button')); zoom.focus();
      // The same tools for another view stand as they are, focus and all, and do what that view does (P-893).
      let pressed = 0; bar.actions = { zoomIn() { pressed++; }, zoomOut() {} };
      assert.ok(zoom.isConnected && document.activeElement === zoom, 'the same tools: the button and its focus stand');
      zoom.click(); assert.equal(pressed, 1, 'and it does what the new view gave it');
      bar.actions = { zoomIn() {}, zoomOut() {}, fit() {} };
      assert.deepEqual(Array.from(bar.querySelectorAll('dm-button[data-view-tool]')).map((x) => x.getAttribute('data-view-tool')).sort(), ['fit', 'zoomIn', 'zoomOut'], 'another tool: all of them are there');
      const now = document.activeElement;
      assert.ok(now !== zoom && now && now.closest('[data-view-tool="zoomIn"]'), 'a tool of the bar, made anew');
    } finally { bar.remove(); }
    return 'ok';
  });

  test('components: an open menu lies over the messages, and a tip over the menu', (assert) => {
    const { h } = D.require('ui/base'); const parts = ['dm-toasts', 'dm-menu', 'dm-tooltip'].map((c) => h('div', { class: c }));
    document.body.append(...parts);
    try { const [toast, menu, tip] = parts.map((el) => Number(getComputedStyle(el).zIndex)); assert.ok(toast < menu && menu < tip, `${toast} < ${menu} < ${tip}`); } finally { for (const el of parts) el.remove(); }
    return 'ok';
  });

  test('components: a message beside the floating panel is whole, and stands over it where the room beside it is too small (P-1247)', (assert) => {
    const { h } = D.require('ui/base'); const { toast } = D.require('ui/overlays');
    const place = (/** @type {number} */ width) => {
      const panel = h('div', { class: 'dm-floating', style: `width:${width}px; height:120px;` }); document.body.appendChild(panel);
      const el = toast.show('Arbetsytan har aldrig säkerhetskopierats. Datamängderna finns bara i den här webbläsaren.', { kind: 'warn', timeout: 0, action: { label: 'Säkerhetskopiera nu', onClick() {} } });
      try { return { at: el.getBoundingClientRect(), panel: panel.getBoundingClientRect() }; } finally { el.remove(); panel.remove(); }
    };
    // As the course's card at 768: some 350 px are left.
    const beside = place(innerWidth - 350); assert.ok(beside.at.left >= 0 && beside.at.right <= beside.panel.left + 1, JSON.stringify(beside));
    const over = place(innerWidth - 120); assert.ok(over.at.left >= 0 && over.at.right <= innerWidth + 1 && over.at.bottom <= over.panel.top + 1, JSON.stringify(over));
    // The same words twice are said once.
    const once = [1, 2].map(() => toast.show('Samma sak', { kind: 'warn', timeout: 0 })); assert.deepEqual(once.map((x) => x.isConnected), [false, true]); once[1].remove();
    toast.show('', { timeout: 1 }).remove();
    return 'ok';
  });

  test('components: a button made with ui/basic carries the key of its label, one with a label of its own none', (assert) => {
    const basic = D.require('ui/basic'); const i18n = D.require('ui/i18n');
    const save = basic.button({ label: i18n.t('common.close'), title: i18n.t('common.loading') });
    assert.equal(save.getAttribute('data-text-key'), 'common.close');
    assert.ok(!basic.button({ label: 'Provhus 7, version 3' }).hasAttribute('data-text-key'), 'a name is no key');
    assert.equal(basic.button({ label: i18n.t('common.close'), 'data-text-key': 'own' }).getAttribute('data-text-key'), 'own');
    return 'ok';
  });

  test('components: dm-code editor loads CodeMirror 5 with the R mode and runs on Ctrl+Enter', async (assert) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; width:600px;';
    document.body.appendChild(host);
    try {
      const editor = document.createElement('dm-code');
      editor.setAttribute('language', 'r');
      host.appendChild(editor);
      await new Promise((resolve, reject) => { editor.addEventListener('dm-ready', resolve, { once: true }); setTimeout(() => reject(new Error('editor did not load')), 10000); });
      editor.value = 'x <- c(1, 2)\nsum(x)';
      assert.equal(editor.value, 'x <- c(1, 2)\nsum(x)');
      assert.ok(host.querySelector('.CodeMirror'), 'CodeMirror element');
      assert.ok(host.querySelector('.cm-keyword, .cm-number'), 'syntax highlighting tokens');
      let ran = null;
      editor.addEventListener('dm-run', (e) => { ran = e.detail; });
      editor.cm.getOption('extraKeys')['Ctrl-Enter'](editor.cm);
      assert.ok(ran && ran.code.startsWith('x <- c'), 'dm-run fired');
      return 'CodeMirror ' + globalThis.CodeMirror.version;
    } finally { host.remove(); }
  }, 20000);

  test('app: shell renders its modes, imports a dataset and shows it in the table', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search); // earlier tests may have left a #/mode hash
      const shell = await D.require('app').start(root);
      assert.equal(root.querySelectorAll('.dm-mode-btn').length, D.require('ui/shell').MODES.length);
      assert.equal(shell.store.get().mode, 'inhamta');
      assert.ok(root.querySelector('dm-dropzone'), 'dropzone in Inhämta');
      const file = new File(['kommun;befolkning;andel\nStockholm;984748;9,37\nGöteborg;596841;5,68\n'], 'test.csv', { type: 'text/csv' });
      meta = await shell.ctx.services.importer.run(file, {}, null, 'UI-test');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.activate('bearbeta');
      shell.store.set({ selectedId: meta.id });
      shell.store.set({ selectedId: null }); sessionStorage.setItem('dataspatium.open', meta.id);
      shell.reopen('navigate'); assert.equal(shell.store.get().selectedId, null, 'a page opened begins with no dataset');
      shell.reopen('reload'); assert.equal(shell.store.get().selectedId, meta.id, 'a page loaded anew opens the one that was open');
      await waitFor(() => root.querySelector('dm-table .dm-tr'), 5000, 'table rows in Bearbeta');
      assert.equal(root.querySelectorAll('dm-table .dm-tr').length, 2);
      assert.equal(root.querySelector('dm-table .dm-tr .dm-td:nth-child(2)').textContent, 'Stockholm');
      shell.activate('hantera');
      await waitFor(() => root.querySelector('.dm-center dm-tabs'), 3000, 'dataset tabs in Hantera');
      shell.activate('exportera');
      await waitFor(() => root.querySelector('dm-select'), 3000, 'export form');
      shell.activate('analysera');
      // Opens in the dataset's own tool; the R console is under Kod.
      await D.require('tests/open-check').analysis(root, 'r');
      await waitFor(() => root.querySelector('dm-code') && root.querySelector('.dm-console'), 5000, 'R console in Analysera');
      shell.activate('visualisera');
      await waitFor(() => root.querySelector('dm-empty-state, .dm-gallery, [data-viz-suggested]'), 5000, 'visualisera gallery');
      assert.ok(root.querySelector('.dm-log li'), 'log has entries');
      return 'ok';
    } finally {
      if (meta) await D.require('data/datasets').remove(meta.id);
      root.remove();
    }
  }, 60000);

  test('app: the language chooser saves the clicked language and reloads; cancelling or keeping it does not', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const before = i18n.language();
    const option = (code) => document.querySelector(`dialog.dm-dialog .dm-list-item[lang="${code}"]`);
    const actionButton = () => document.querySelector('dialog.dm-dialog .dm-dialog-actions dm-button button');
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      let reloads = 0;
      shell.reload = () => { reloads++; };
      // The ordinary chooser: clicking German saves it and reloads the page.
      let pending = shell.chooseLanguage();
      await waitFor(() => option('de'), 3000, 'language list');
      option('de').click();
      assert.equal(await pending, 'de');
      assert.equal(reloads, 1, 'page reloaded');
      assert.equal(localStorage.getItem(i18n.KEY), 'de', 'choice saved');
      assert.ok(!document.querySelector('dialog.dm-dialog'), 'dialog closed');
      i18n.setLanguage(before);
      // Cancel changes nothing.
      pending = shell.chooseLanguage();
      await waitFor(actionButton, 3000, 'cancel button');
      actionButton().click();
      assert.equal(await pending, null);
      assert.equal(reloads, 1, 'no reload after cancel');
      // The first start: another language reloads, keeping the proposed one only records the choice.
      pending = shell.chooseLanguage({ required: true });
      await waitFor(() => option('en'), 3000, 'first-start list');
      option('en').click();
      assert.equal(await pending, 'en');
      assert.equal(reloads, 2, 'reloaded for English');
      i18n.setLanguage(before);
      pending = shell.chooseLanguage({ required: true });
      await waitFor(actionButton, 3000, 'keep button');
      actionButton().click();
      assert.equal(await pending, before);
      assert.equal(reloads, 2, 'keeping the language does not reload');
      assert.equal(localStorage.getItem(i18n.KEY), before);
      // A ?lang= parameter would win over the new choice at the reload, so the reload drops it.
      const strip = D.require('ui/shell').withoutLangParam;
      assert.equal(strip('file:///C:/app/index.html?lang=en#/inhamta'), 'file:///C:/app/index.html#/inhamta');
      assert.equal(strip('file:///C:/app/index.html?course=off&lang=da'), 'file:///C:/app/index.html?course=off');
      assert.equal(strip('file:///C:/app/index.html#/hantera'), null);
      return 'ok';
    } finally {
      i18n.setLanguage(before);
      for (const dlg of Array.from(document.querySelectorAll('dialog.dm-dialog'))) dlg.remove();
      root.remove();
    }
  }, 30000);

  test('app: cell editing with undo, operations palette and the SQL console', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const datasets = D.require('data/datasets');
    const recipes = D.require('data/recipes');
    let meta = null;
    const toolbarButton = (label) => Array.from(root.querySelectorAll('.dm-view-head dm-button, .dm-toolrow dm-button, .dm-page-head dm-button')).find((b) => b.getAttribute('label') === label);
    try {
      const shell = await D.require('app').start(root);
      const file = new File(['kommun;befolkning;andel\nStockholm;984748;9,37\nGöteborg;596841;5,68\nMalmö;362133;3,45\n'], 'edit.csv', { type: 'text/csv' });
      meta = await shell.ctx.services.importer.run(file, {}, null, 'Redigeringstest');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.activate('bearbeta');
      shell.store.set({ selectedId: meta.id });
      await waitFor(() => root.querySelector('dm-table .dm-tr'), 5000, 'table rows');
      const table = /** @type {any} */ (root.querySelector('dm-table'));
      assert.ok(table.editable, 'table is editable');
      // Edit a cell: double-click, type, Enter.
      root.querySelector('dm-table .dm-tr .dm-td:nth-child(2)').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const input = /** @type {HTMLInputElement} */ (root.querySelector('dm-table .dm-cell-editor'));
      assert.ok(input, 'inline editor opened');
      input.value = 'Stockholms stad';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      let rows = [];
      for (let i = 0; i < 50; i++) { rows = await datasets.query(meta.id, { limit: 1 }); if (rows[0][0] === 'Stockholms stad') break; await wait(100); }
      assert.equal(rows[0][0], 'Stockholms stad', 'edit written to SQLite');
      await waitFor(() => { const cell = root.querySelector('dm-table .dm-tr .dm-td:nth-child(2)'); return !!cell && cell.textContent === 'Stockholms stad'; }, 5000, 'cell redrawn');
      assert.ok(recipes.canUndo(meta.id), 'undo available');
      const undoBtn = toolbarButton(t('common.undo'));
      assert.ok(undoBtn && !undoBtn.disabled, 'undo button enabled');
      undoBtn.querySelector('button').click();
      for (let i = 0; i < 50; i++) { rows = await datasets.query(meta.id, { limit: 1 }); if (rows[0][0] === 'Stockholm') break; await wait(100); }
      assert.equal(rows[0][0], 'Stockholm', 'undo restored the value');
      assert.ok((await recipes.steps(meta.id)).every((s) => s.op !== 'undo'), 'undo is not a recipe step');
      // Operations palette opens, a tile opens the operation dialog with a preview.
      toolbarButton(t('bearbeta.actions')).querySelector('button').click();
      await waitFor(() => document.querySelector('dialog .dm-op-tile'), 3000, 'palette dialog');
      const tiles = document.querySelectorAll('dialog .dm-op-tile').length; const inSight = () => /** @type {HTMLElement[]} */ (Array.from(document.querySelectorAll('dialog .dm-op-tile'))).filter((x) => x.checkVisibility());
      assert.ok(tiles >= 20, 'palette lists operations: ' + tiles);
      // The words written narrow the tiles, in the names and the explanations; the groups left empty go too.
      const find = /** @type {any} */ (document.querySelector('dialog [data-op-find]'));
      find.value = 'blanksteg trimma'; find.dispatchEvent(new Event('input'));
      const left = inSight().map((x) => x.getAttribute('data-op'));
      if (D.require('ui/i18n').language() === 'sv') assert.deepEqual(left, ['trim'], 'only the one that has both words');
      find.value = 'zzzz'; find.dispatchEvent(new Event('input'));
      assert.ok(!inSight().length && !document.querySelector('dialog [data-op-group]:not([hidden])'), 'none, and no group stands empty');
      find.value = ''; find.dispatchEvent(new Event('input'));
      /** @type {HTMLElement} */ (document.querySelector('dialog [data-op-group="values"] summary')).click();
      /** @type {HTMLElement} */ (inSight().find((x) => x.dataset.op === 'trim')).click();
      await waitFor(() => document.querySelector('dialog dm-switch'), 3000, 'trim dialog with column switches');
      /** @type {HTMLElement} */ (document.querySelector('dialog .dm-dialog-actions dm-button button')).click();
      await waitFor(() => !document.querySelector('dialog'), 3000, 'dialog closed');
      // SQL console: SELECT shows rows, UPDATE becomes a recipe step.
      shell.activate('analysera');
      await D.require('tests/open-check').analysis(root, 'sql');
      await waitFor(() => root.querySelector('dm-code[language="sql"]'), 3000, 'sql editor');
      const sqlEditor = /** @type {any} */ (root.querySelector('dm-code[language="sql"]'));
      await new Promise((resolve, reject) => { if (sqlEditor.cm) return resolve(undefined); sqlEditor.addEventListener('dm-ready', resolve, { once: true }); setTimeout(() => reject(new Error('sql editor did not load')), 10000); });
      sqlEditor.value = 'select kommun, befolkning from data order by befolkning desc';
      toolbarButton(t('sql.run')).querySelector('button').click();
      await waitFor(() => root.querySelector('.dm-sql-result dm-table .dm-tr'), 5000, 'sql result rows');
      assert.equal(root.querySelectorAll('.dm-sql-result dm-table .dm-tr').length, 3);
      assert.equal(root.querySelector('.dm-sql-result dm-table .dm-tr .dm-td:nth-child(2)').textContent, 'Stockholm');
      sqlEditor.value = "update data set andel = 0 where kommun = 'Malmö'";
      toolbarButton(t('sql.run')).querySelector('button').click();
      await waitFor(() => root.querySelector('.dm-sql-result .dm-console-dataset'), 5000, 'sql mutation message');
      assert.ok((await recipes.steps(meta.id)).some((s) => s.op === 'sql'), 'sql step logged');
      assert.equal((await datasets.query(meta.id, { limit: 1, offset: 2 }))[0][2], 0, 'update applied');
      return `${tiles} operations in palette`;
    } finally {
      for (const dlg of document.querySelectorAll('dialog')) dlg.remove();
      if (meta) await datasets.remove(meta.id);
      root.remove();
    }
  }, 60000);

  test('ui: names with spaces and brackets go into the code and the files as they must', async (assert) => {
    await D.ensure(['visualisera']);
    const files = D.require('platform/files');
    const kept = D.require('data/recipes').describe('regex_filter', { pattern: 'Kir', column: 'Ort' }, { rows: 202 });
    assert.ok(kept.includes(D.t('recipe.rows.gone', { n: 202 })), 'what a step that keeps rows says of them: ' + kept);
    assert.equal(files.safeName('Kopplad datamängd: Ort', 'png'), 'Kopplad datamängd - Ort.png');
    assert.equal(files.safeName('a/b:c'), 'a-b-c');
    const r = D.require('ui/viz/r-panel').template('energi "24"', [{ name: 'Ort', type: 'text' }, { name: 'Energi (kWh)', type: 'number' }]);
    assert.ok(r.includes('sum(`Energi (kWh)`') && r.includes('group_by(Ort)') && r.includes('y = "Energi (kWh)"') && r.includes('title = "energi \\"24\\""'), r);
    const said = D.require('data/changelog').describe({ action: 'meta', details: { folder: 'Skolan' } });
    assert.ok(!/folder/.test(said), 'the field by its name in the interface: ' + said);
    const d3 = D.require('ui/viz/d3-controls').create({ columns: [{ name: 'Ort', type: 'text' }, { name: 'Antal', type: 'integer' }], template: 'lollipop', params: {}, filters: [], onChange: () => {} });
    assert.ok(Object.values(d3.params).includes('Ort') && Object.values(d3.params).includes('Antal'), 'the columns proposed are there from the start');
  }, 30000);

  test('ui: the views of a model stay on one row and give up their icons when the head is narrow, and get them back (P-2740)', (assert) => {
    const { h } = D.require('ui/base'); const tabs = /** @type {any} */ (h('dm-tabs', { class: 'dm-view-tabs' }));
    const head = h('header', { class: 'dm-view-head dm-model-head' }, h('span', { class: 'dm-view-tabs-wrap' }, tabs)); const box = h('div', { style: 'position:fixed; left:0; top:0; width:900px;' }, head); document.body.appendChild(box);
    try {
      tabs.tabs = ['3D', '2D', '3D + 2D', 'STEP', 'Graph', 'Tabelle'].map((label, i) => ({ id: 't' + i, label, icon: 'package' })); const last = () => tabs.list.lastElementChild.getBoundingClientRect(); const lines = () => new Set(Array.from(tabs.list.children, (/** @type {any} */ b) => Math.round(b.getBoundingClientRect().height))).size;
      tabs.fit(); assert.ok(!tabs.classList.contains('dm-tabs-tight'), 'with room the icons stay');
      const full = last().right - tabs.getBoundingClientRect().left; box.style.width = Math.round(full - 20) + 'px'; tabs.fit();
      assert.ok(tabs.classList.contains('dm-tabs-tight') && last().right <= head.getBoundingClientRect().right + 1 && lines() === 1, `the last tab ends at ${last().right} of ${head.getBoundingClientRect().right}`);
      box.style.width = '900px'; tabs.fit(); assert.ok(!tabs.classList.contains('dm-tabs-tight'), 'and back');
    } finally { box.remove(); }
  });

  test('ui: tabs that would need a second row give up their icons when that is enough for one', (assert) => {
    const { h } = D.require('ui/base');
    const box = /** @type {HTMLElement} */ (h('div', { style: 'position:absolute; left:0; top:0; width:2000px;' }));
    document.body.appendChild(box);
    try {
      const tabs = /** @type {any} */ (h('dm-tabs')); box.appendChild(tabs);
      tabs.tabs = ['Paket', 'GitHub', 'Enheter', 'Delningsmeny', 'Publicera', 'Ärenden'].map((label, i) => ({ id: 't' + i, label, icon: 'package' }));
      const all = () => /** @type {HTMLElement[]} */ (Array.from(tabs.list.children));
      const wide = all().reduce((n, x) => n + x.offsetWidth, 0) + 60;
      const lines = () => new Set(all().map((x) => x.offsetTop)).size;
      tabs.fit();
      assert.ok(!tabs.classList.contains('dm-tabs-tight') && all()[0].querySelector('dm-icon').getBoundingClientRect().width > 0, 'with room the icons stay');
      box.style.width = (wide - 100) + 'px'; tabs.fit();
      assert.equal(lines(), 1, 'one row'); assert.ok(tabs.classList.contains('dm-tabs-tight'), 'without the icons');
      tabs.narrow = () => false; box.style.width = '200px'; tabs.fit();
      assert.ok(lines() > 1 && !tabs.classList.contains('dm-tabs-tight'), 'where it is not enough the icons stay');
      return 'ok';
    } finally { box.remove(); }
  });

  test('ui: files dropped beside a place for them come to Inhämta, and the browser does not open them', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    try {
      shell.activate('soka');
      const transfer = new DataTransfer();
      transfer.items.add(new File(['ort;antal\nUmeå;3\n'], 'slappt.csv', { type: 'text/csv' }));
      const fire = (type) => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }); root.querySelector('.dm-center').dispatchEvent(e); return e.defaultPrevented; };
      assert.ok(fire('dragover'), 'the drop is taken');
      assert.ok(fire('drop'), 'the browser leaves it');
      const t0 = performance.now();
      while (!(shell.store.get().mode === 'inhamta' && root.querySelector('.dm-center').textContent.includes('slappt'))) { if (performance.now() - t0 > 15000) throw new Error('the file in Inhämta'); await new Promise((r) => setTimeout(r, 40)); }
      assert.equal(shell.store.get().pendingFiles, null, 'taken once');
      return 'ok';
    } finally { shell.activate('hantera'); root.remove(); }
  });
  test('ui: what a press failed at is in the log and in one toast, but not a no to the network, a stop or what was told already (P-1984)', async (assert) => {
    const { failed } = D.require('ui/overlays'); const said = /** @type {string[][]} */ ([]); const log = (/** @type {string} */ text, /** @type {string} */ kind) => { said.push([text, kind]); };
    const shown = (/** @type {string} */ text) => Array.from(document.querySelectorAll('.dm-toast')).filter((el) => el.getAttribute('data-kind') === 'error' && (el.textContent || '').includes(text)); const word = 'P1984-' + Date.now();
    try {
      failed({ log }, new Error(word)); failed({ log }, new Error(word));
      assert.deepEqual(said, [[word, 'error'], [word, 'error']], 'logged each time'); assert.equal(shown(word).length, 1, 'shown once while it stands there');
      failed({ log }, new Error(word + 'b'), 'Python'); assert.equal(said[2][0], `Python: ${word}b`); assert.equal(shown(`Python: ${word}b`).length, 1);
      for (const more of [{ name: 'ConsentError' }, { name: 'AbortError' }, { kind: 'aborted' }, { told: true }]) failed({ log }, Object.assign(new Error(word + 'c'), more));
      assert.equal(said.length, 7, 'in the log'); assert.equal(shown(word + 'c').length, 0, 'and no toast');
      failed(null, word + 'd'); assert.equal(shown(word + 'd').length, 1, 'without a shell, a text');
    } finally { shown(word).forEach((el) => el.remove()); }
  });

  test('table: yes and no are chosen in the words shown and found by them in the filter, and a choice stepped to waits for Enter (B6)', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:0; top:0; width:1300px; height:800px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
    const ds = await datasets.create({ name: 'Ja och nej', columns: [{ name: 'rum', type: 'text' }, { name: 'klart', type: 'boolean' }], rows: [['Kök', 1], ['Hall', 0], ['Jarl', null], ['Bad', 1]] });
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (const end = performance.now() + 8000; performance.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timed out: ' + what); };
    const kept = async () => (await datasets.query(ds.id, { limit: 10 })).map((/** @type {any[]} */ r) => r[1]); const found = async (/** @type {string} */ search) => (await datasets.query(ds.id, { limit: 10, search })).map((/** @type {any[]} */ r) => r[0]);
    try {
      const yes = t('common.yes'); const no = t('common.no');
      assert.deepEqual([await found(yes), await found(no.toLowerCase()), await found('bad')], [D.require('ui/i18n').language() === 'en' ? ['Kök', 'Bad'] : ['Kök', 'Jarl', 'Bad'], ['Hall'], ['Bad']], 'the words, and the texts that hold them');
      assert.equal(await datasets.count(ds.id, { search: yes }), (await found(yes)).length, 'counted alike');
      const shell = await D.require('app').start(root); await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 'the dataset in the list'); shell.store.set({ selectedId: ds.id }); await shell.activate('bearbeta');
      const cells = () => Array.from(root.querySelectorAll('.dm-center dm-table .dm-tr'), (r) => r.querySelectorAll('[role="gridcell"]')[1]); await until(() => cells().length === 4, 'the rows'); const at = (/** @type {number} */ i) => cells()[i]; assert.deepEqual([at(0).textContent, at(1).textContent], [yes, no]);
      const open = async (/** @type {number} */ i) => { at(i).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return until(() => root.querySelector('.dm-center dm-table .dm-cell-editor'), 'the editor'); }; const turn = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const first = await open(0); assert.deepEqual([first.tagName, first.selectedOptions[0].textContent, Array.from(first.options, (/** @type {any} */ o) => o.textContent)], ['SELECT', yes, ['', yes, no]], 'opens on what the cell shows');
      turn(first, '0'); await until(async () => (await kept())[0] === 0, 'a choice pressed is made'); await until(() => at(0).textContent === no, 'and shown');
      const key = (/** @type {any} */ el, /** @type {string} */ k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); const second = await open(1); key(second, 'ArrowUp'); turn(second, '1'); await new Promise((r) => setTimeout(r, 200)); assert.ok(second.isConnected, 'still open'); assert.equal((await kept())[1], 0, 'not yet'); key(second, 'Enter'); await until(async () => (await kept())[1] === 1, 'Enter');
      const third = await open(2); assert.equal(third.value, '', 'empty is empty'); turn(third, '1'); await until(async () => (await kept())[2] === 1, 'filled in'); await until(() => at(2).textContent === yes, 'and shown there too'); turn(await open(2), ''); await until(async () => (await kept())[2] === null, 'and emptied'); const last = await open(3); last.value = '0'; key(last, 'Escape'); await new Promise((r) => setTimeout(r, 200)); assert.equal((await kept())[3], 1, 'Esc leaves it');
    } finally { history.replaceState(null, '', location.pathname + location.search); root.remove(); await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
