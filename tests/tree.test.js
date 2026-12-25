// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the tree (ui/tree, F127 a): the keys and ARIA of the WAI-ARIA tree pattern, check boxes in three states, the filter,
 * the folds kept under a key, renaming in place, moving with the keys, Flytta till … and dragging with a finger, the snabbmeny,
 * the simple mode, lazy children and 20 000 nodes drawn only in view; and the dataset list on top of it (ui/dataset-list).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const tree = D.require('ui/tree');
  const menu = D.require('ui/menu');
  const idb = D.require('platform/storage/idb');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const key = (el, k, extra) => el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra || {})));
  const click = (el, extra) => el.dispatchEvent(new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, extra || {})));
  /** Arkiv (Anteckningar, Bilder, Byggnad (Plan 1)) and Ceder. */
  const sample = () => [
    { id: 'A', label: 'Arkiv', children: [
      { id: 'a1', label: 'Anteckningar', sub: 'text' },
      { id: 'a2', label: 'Bilder' },
      { id: 'B', label: 'Byggnad', children: [{ id: 'b1', label: 'Plan 1' }] },
    ] },
    { id: 'c', label: 'Ceder' },
  ];
  /** A tree in a box of its own; `onScreen` puts it where the pointer can reach it (elementFromPoint). */
  function mount(opts, onScreen) {
    const host = document.createElement('div');
    host.style.cssText = onScreen ? 'position:fixed; left:0; top:0; width:320px; z-index:9999; background:var(--dm-surface);' : 'position:absolute; left:-10000px; top:0; width:320px;';
    document.body.appendChild(host);
    const view = tree.create(Object.assign({ label: 'Prov', nodes: sample() }, opts || {}));
    host.appendChild(view.el);
    view.refresh();
    const main = (id) => /** @type {HTMLElement} */ (view.el.querySelector(`[data-key="${CSS.escape(id)}"] > [data-part="main"]`));
    const row = (id) => /** @type {HTMLElement} */ (view.el.querySelector(`[data-key="${CSS.escape(id)}"]`));
    const ids = () => view.rows().map((r) => r.id);
    return {
      host, view, main, row, ids,
      done: () => {
        if (host.contains(document.activeElement)) /** @type {any} */ (document.activeElement).blur();
        const m = menu.current(); if (m) m.close(false);
        for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
        view.destroy(); host.remove();
      },
    };
  }
  const centre = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; };
  const pointer = (el, type, at, id = 7) => el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, isPrimary: true, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }));

  test('tree: a press on a row that is drawn anew before the release still chooses it, once, and never another row', async (assert) => {
    const activated = [];
    const m = mount({ onActivate: (n) => { activated.push(n.id); return true; } });
    const mouse = (el, type) => el.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', pointerId: 1, isPrimary: true, button: 0, bubbles: true, cancelable: true }));
    try {
      mouse(m.main('c'), 'pointerdown'); m.view.refresh(); mouse(m.main('c'), 'pointerup');
      await wait(30);
      assert.deepEqual(activated, ['c'], 'the release on the row drawn anew');
      mouse(m.main('c'), 'pointerdown'); m.view.refresh(); mouse(m.main('A'), 'pointerup');
      await wait(30);
      assert.deepEqual(activated, ['c'], 'released on another row: nothing');
      mouse(m.main('A'), 'pointerdown'); mouse(m.main('A'), 'pointerup'); click(m.main('A'));
      await wait(30);
      assert.deepEqual(activated, ['c', 'A'], 'an ordinary press once');
      mouse(m.main('c'), 'pointerdown'); m.view.refresh(); mouse(m.main('c'), 'pointerup'); click(m.main('c'));
      await wait(30);
      assert.deepEqual(activated, ['c', 'A', 'c'], 'and once when the browser gives its click all the same');
      return 'ok';
    } finally { m.done(); }
  });

  test('tree: the keys and ARIA follow the WAI-ARIA tree pattern (arrows, Home, End, Enter, a letter, *) with one tab stop', async (assert) => {
    const activated = [];
    const m = mount({ activeId: 'a2', onActivate: (n) => { activated.push(n.id); return n.id === 'A' ? undefined : true; } });
    try {
      const el = m.view.el;
      assert.equal(el.getAttribute('role'), 'tree');
      assert.equal(el.getAttribute('aria-label'), 'Prov');
      assert.equal(m.main('A').getAttribute('role'), 'treeitem');
      assert.deepEqual(['aria-level', 'aria-setsize', 'aria-posinset', 'aria-expanded'].map((a) => m.main('A').getAttribute(a)), ['1', '2', '1', 'true']);
      assert.deepEqual(['aria-level', 'aria-setsize', 'aria-posinset'].map((a) => m.main('B').getAttribute(a)), ['2', '3', '3']);
      assert.equal(m.main('b1').getAttribute('aria-level'), '3');
      assert.equal(m.main('c').getAttribute('aria-expanded'), null, 'an item has no expanded state');
      assert.equal(m.main('a2').getAttribute('aria-selected'), 'true', 'the active item is the selected one');
      assert.equal(m.main('a2').getAttribute('aria-current'), 'true');
      assert.equal(m.main('a1').getAttribute('aria-selected'), 'false');
      assert.equal(el.querySelectorAll('[tabindex="0"]').length, 1, 'one tab stop');
      assert.equal(m.main('a2').getAttribute('tabindex'), '0', 'on the active item');
      assert.ok(m.row('A').classList.contains('dm-tree-folder-row') && m.row('c').classList.contains('dm-tree-row'), 'folders and items');
      m.main('A').focus();
      key(m.main('A'), 'ArrowDown');
      assert.equal(document.activeElement, m.main('a1'), 'Down');
      key(document.activeElement, 'End');
      assert.equal(document.activeElement, m.main('c'), 'End');
      key(document.activeElement, 'Home');
      assert.equal(document.activeElement, m.main('A'), 'Home');
      assert.equal(el.querySelectorAll('[tabindex="0"]').length, 1, 'still one tab stop');
      key(document.activeElement, 'ArrowLeft');
      assert.equal(m.main('A').getAttribute('aria-expanded'), 'false', 'Left closes');
      assert.deepEqual(m.ids(), ['A', 'c']);
      assert.equal(document.activeElement, m.main('A'), 'the focus stays on the row drawn again');
      key(document.activeElement, 'ArrowRight');
      assert.equal(m.main('A').getAttribute('aria-expanded'), 'true', 'Right opens');
      key(document.activeElement, 'ArrowRight');
      assert.equal(document.activeElement, m.main('a1'), 'Right goes in');
      key(document.activeElement, 'ArrowLeft');
      assert.equal(document.activeElement, m.main('A'), 'Left goes up');
      key(m.main('a1'), 'Enter');
      assert.deepEqual(activated, ['a1'], 'Enter activates');
      key(m.main('A'), 'Enter');
      assert.equal(m.main('A').getAttribute('aria-expanded'), 'false', 'Enter on a folder its handler leaves alone opens or closes it');
      key(m.main('A'), ' ');
      assert.equal(m.main('A').getAttribute('aria-expanded'), 'true', 'Space too, without check boxes');
      // A letter jumps to the next name that starts with it; the same letter again goes on.
      m.main('A').focus();
      key(document.activeElement, 'b');
      assert.equal(document.activeElement, m.main('a2'), 'b: Bilder');
      key(document.activeElement, 'b');
      assert.equal(document.activeElement, m.main('B'), 'b again: Byggnad');
      await wait(800);
      key(document.activeElement, 'C', { shiftKey: true });
      assert.equal(document.activeElement, m.main('c'), 'a capital letter too');
      // *: the folders beside the row open.
      m.view.setOpen('B', false);
      key(m.main('a1'), '*', { shiftKey: true });
      assert.equal(m.main('B').getAttribute('aria-expanded'), 'true', '* opens the siblings');
      // The chevron opens and closes, and does not take the focus.
      m.main('c').focus();
      const chevron = /** @type {HTMLElement} */ (m.row('B').querySelector('.dm-tree-toggle'));
      assert.equal(chevron.getAttribute('aria-hidden'), 'true', 'the chevron is for the pointer; the row carries the state');
      chevron.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      chevron.click();
      assert.equal(m.main('B').getAttribute('aria-expanded'), 'false');
      assert.equal(document.activeElement, m.main('c'), 'the focus stays where it was');
      assert.ok(!m.main('B').hasAttribute('data-tip') && !m.main('B').hasAttribute('title'), 'no tip on a row (it would cover the next one)');
      return 'ok';
    } finally { m.done(); }
  });

  test('tree: check boxes in three states, Space, Ctrl and Shift, Ctrl+A, Shift+Down, and Välj, where a tap checks', async (assert) => {
    const changes = []; const activated = [];
    const m = mount({ checkable: true, checked: [], onCheckedChange: (ids) => changes.push(ids.slice().sort()), onActivate: (n) => { activated.push(n.id); return true; } });
    try {
      const box = (id) => /** @type {HTMLInputElement} */ (m.row(id).querySelector('input[type="checkbox"]'));
      box('B').click();
      assert.deepEqual(changes.pop(), ['b1'], 'a folder checks what it holds');
      assert.equal(m.main('B').getAttribute('aria-checked'), 'true');
      assert.equal(m.main('A').getAttribute('aria-checked'), 'mixed', 'the folder above is partly checked');
      assert.ok(box('A').indeterminate && !box('A').checked, 'and its box shows it');
      assert.ok(!box('c').checked && m.main('c').getAttribute('aria-checked') === 'false');
      assert.ok(m.row('B').classList.contains('dm-tree-checked'), 'a checked row looks checked');
      assert.equal(m.main('A').getAttribute('aria-selected'), null, 'a tree with check boxes uses aria-checked');
      assert.equal(m.row('A').querySelector('.dm-tree-check').getAttribute('aria-hidden'), 'true', 'the box is for the pointer');
      key(m.main('a1'), ' ');
      assert.deepEqual(changes.pop(), ['a1', 'b1'], 'Space checks');
      click(m.main('a2'), { ctrlKey: true });
      assert.deepEqual(changes.pop(), ['a1', 'a2', 'b1'], 'Ctrl and a click checks one more');
      assert.equal(m.main('A').getAttribute('aria-checked'), 'true', 'all of Arkiv');
      click(m.main('c'), { shiftKey: true });
      assert.deepEqual(changes.pop(), ['a1', 'a2', 'b1', 'c'], 'Shift and a click checks from the last one checked');
      key(m.main('c'), 'a', { ctrlKey: true });
      assert.deepEqual(changes.pop(), [], 'Ctrl+A with everything checked clears it');
      key(m.main('c'), 'a', { ctrlKey: true });
      assert.deepEqual(changes.pop(), ['a1', 'a2', 'b1', 'c'], 'and checks everything');
      assert.deepEqual(activated, [], 'checking activates nothing');
      m.main('c').click();
      assert.deepEqual(activated, ['c'], 'a plain click activates');
      key(m.main('c'), 'a', { ctrlKey: true });
      changes.length = 0;
      m.main('a1').focus();
      key(m.main('a1'), 'ArrowDown', { shiftKey: true });
      assert.equal(document.activeElement, m.main('a2'), 'Shift+Down moves');
      assert.deepEqual(changes.pop(), ['a2'], 'and checks the row it comes to');
      m.view.setSelecting(true);
      assert.ok(m.view.el.hasAttribute('data-selecting'), 'Välj');
      m.main('c').click();
      assert.deepEqual(changes.pop(), ['a2', 'c'], 'in Välj a tap checks');
      assert.deepEqual(activated, ['c'], 'and activates nothing');
      m.view.update({ checked: ['b1'] });
      assert.deepEqual(['A', 'B', 'b1', 'c'].map((id) => m.main(id).getAttribute('aria-checked')), ['mixed', 'true', 'true', 'false'], 'the caller sets what is checked');
      return 'ok';
    } finally { m.done(); }
  });

  test('tree: a filter shows the matches with their folders, and the folds are kept under the key the caller gives', async (assert) => {
    const KEY = 'test.tree.folds';
    await idb.deleteSetting(KEY).catch(() => {});
    const m = mount({ memory: KEY });
    try {
      await tree.memory(KEY).ready;
      m.view.setOpen('B', false);
      assert.deepEqual(m.ids(), ['A', 'a1', 'a2', 'B', 'c']);
      m.view.update({ filter: 'plan' });
      assert.deepEqual(m.ids(), ['A', 'B', 'b1'], 'the match with its folders, open while filtering');
      m.view.update({ filter: 'ARK' });
      assert.deepEqual(m.ids(), ['A'], 'in any case');
      m.view.update({ filter: '' });
      assert.deepEqual(m.ids(), ['A', 'a1', 'a2', 'B', 'c'], 'Byggnad is folded again');
      const again = mount({ memory: KEY });
      try { assert.equal(again.main('B').getAttribute('aria-expanded'), 'false', 'another tree with the key'); } finally { again.done(); }
      const other = mount({ memory: 'test.tree.other' });
      try { assert.equal(other.main('B').getAttribute('aria-expanded'), 'true', 'a tree with another key has its own folds'); } finally { other.done(); }
      const saved = await waitFor(async () => { const v = await idb.getSetting(KEY, null); return Array.isArray(v) && v.includes('B') ? v : null; }, 3000, 'the setting');
      assert.deepEqual(saved, ['B'], 'kept in the browser');
      const back = tree.asAtFirst();
      try {
        const fresh = mount({ memory: KEY }); try { await tree.memory(KEY).ready; assert.equal(fresh.main('B').getAttribute('aria-expanded'), 'true', 'as at first, whatever is remembered'); fresh.view.setOpen('A', false); } finally { fresh.done(); }
      } finally { back(); }
      assert.ok(!tree.memory(KEY).isOpen('B') && tree.memory(KEY).isOpen('A'), 'what was remembered comes back'); assert.deepEqual(await idb.getSetting(KEY, null), ['B'], 'and nothing was kept meanwhile');
      const closed = mount({ memory: 'test.tree.closed', defaultOpen: false });
      try { assert.deepEqual(closed.ids(), ['A', 'c'], 'folders can start folded'); } finally { closed.done(); }
      return 'ok';
    } finally { m.done(); for (const k of [KEY, 'test.tree.other', 'test.tree.closed']) await idb.deleteSetting(k).catch(() => {}); }
  });

  test('tree: F2 and Byt namn in the snabbmeny name a row in place; Enter keeps the name, Escape leaves it', async (assert) => {
    const renamed = []; const cancelled = [];
    const m = mount({ onRename: (n, name) => renamed.push([n.id, name]), onRenameCancel: (n) => cancelled.push(n.id) });
    try {
      m.main('a1').focus();
      key(m.main('a1'), 'F2');
      let field = /** @type {any} */ (m.row('a1').querySelector('dm-input.dm-tree-edit'));
      assert.ok(field, 'a field in the row');
      assert.equal(field.value, 'Anteckningar');
      assert.equal(document.activeElement, field.control, 'with the focus');
      assert.equal(field.control.selectionStart, 0, 'and the name chosen');
      key(field.control, 'Escape');
      assert.ok(!m.view.el.querySelector('dm-input'), 'Escape leaves it');
      assert.deepEqual(cancelled, ['a1']);
      assert.equal(document.activeElement, m.main('a1'), 'the focus is back on the row');
      key(m.main('a1'), 'F2');
      field = m.row('a1').querySelector('dm-input');
      field.value = 'Noter';
      field.control.dispatchEvent(new Event('input', { bubbles: true }));
      m.view.refresh();
      field = m.row('a1').querySelector('dm-input');
      assert.equal(field.value, 'Noter', 'what is typed stays when the tree draws again');
      key(field.control, 'Enter');
      assert.deepEqual(renamed, [['a1', 'Noter']], 'Enter keeps it');
      assert.equal(document.activeElement, m.main('a1'));
      // The same from the snabbmeny.
      m.main('c').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
      const item = await waitFor(() => document.querySelector('.dm-menu [data-menu-item="rename"]'), 2000, 'Byt namn in the menu');
      /** @type {HTMLElement} */ (item).click();
      field = await waitFor(() => m.row('c').querySelector('dm-input'), 2000, 'the field');
      field.value = 'Cypress';
      field.control.dispatchEvent(new Event('input', { bubbles: true }));
      key(field.control, 'Enter');
      assert.deepEqual(renamed.pop(), ['c', 'Cypress']);
      key(m.main('c'), 'F2');
      key(m.row('c').querySelector('dm-input').control, 'Enter');
      assert.deepEqual(renamed, [['a1', 'Noter']], 'the same name is no change');
      return 'ok';
    } finally { m.done(); }
  });

  test('tree: moves with Ctrl+X and Ctrl+V, with Flytta till …, and with the browser\'s drag and drop on a folder or beside an item', async (assert) => {
    const drops = [];
    const m = mount({ onDrop: (payload, target) => drops.push([payload.ids.join(','), target ? target.id : null]) });
    try {
      key(m.main('c'), 'x', { ctrlKey: true });
      assert.ok(m.row('c').classList.contains('dm-tree-cut'), 'what is cut is faded');
      key(m.main('b1'), 'v', { ctrlKey: true });
      assert.deepEqual(drops.pop(), ['c', 'B'], 'Ctrl+V beside an item puts it in that folder');
      assert.ok(!m.row('c').classList.contains('dm-tree-cut'));
      key(m.main('a2'), 'x', { ctrlKey: true });
      key(m.main('a2'), 'Escape');
      assert.ok(!m.row('a2').classList.contains('dm-tree-cut'), 'Escape forgets it');
      key(m.main('B'), 'v', { ctrlKey: true });
      assert.equal(drops.length, 0, 'nothing to paste');
      key(m.main('B'), 'x', { ctrlKey: true });
      key(m.main('b1'), 'v', { ctrlKey: true });
      assert.equal(drops.length, 0, 'a folder does not go into itself');
      key(m.main('c'), 'v', { ctrlKey: true });
      assert.deepEqual(drops.pop(), ['B', null], 'but to the top level');
      // Flytta till …: the folders it can go to, in a dialog.
      m.view.moveTo(sample()[0].children[0]);
      let dlg = await waitFor(() => document.querySelector('dialog[open]'), 2000, 'the dialog');
      let sel = /** @type {any} */ (dlg.querySelector('[data-tree-move]'));
      assert.deepEqual(sel.options.map((o) => o.label), [t('tree.root'), 'Arkiv', 'Arkiv / Byggnad']);
      sel.value = 'B';
      /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"] button')).click();
      await waitFor(() => drops.length, 2000, 'the move');
      assert.deepEqual(drops.pop(), ['a1', 'B']);
      m.main('A').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
      /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu [data-menu-item="move"]'), 2000, 'Flytta till in the menu')).click();
      dlg = await waitFor(() => document.querySelector('dialog[open]'), 2000, 'the dialog for a folder');
      sel = dlg.querySelector('[data-tree-move]');
      assert.deepEqual(sel.options.map((o) => o.label), [t('tree.root')], 'a folder cannot go into itself or below itself');
      /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-actions dm-button:not([variant="primary"]) button')).click();
      await waitFor(() => !document.querySelector('dialog[open]'), 2000, 'closed');
      assert.equal(drops.length, 0, 'Avbryt moves nothing');
      // The browser's drag and drop (a mouse): on a folder, beside an item, and in an element made a drop zone.
      const dt = () => { const d = new DataTransfer(); d.setData('text/plain', JSON.stringify({ ids: ['c'] })); return d; };
      m.main('B').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt() }));
      assert.deepEqual(drops.pop(), ['c', 'B'], 'on a folder');
      m.main('a2').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt() }));
      assert.deepEqual(drops.pop(), ['c', 'A'], 'beside an item: its folder');
      const zone = document.createElement('div');
      m.host.appendChild(zone);
      m.view.dropZone(zone, null);
      zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt() }));
      assert.deepEqual(drops.pop(), ['c', null], 'a drop zone: the top level');
      const start = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() });
      m.main('a1').dispatchEvent(start);
      assert.equal(m.main('a1').getAttribute('draggable'), 'true');
      assert.equal(JSON.parse(start.dataTransfer.getData('text/plain')).ids[0], 'a1', 'a drag carries the row');
      return 'ok';
    } finally { m.done(); }
  });

  test('tree: a finger drags after a long press (pointer events): into a folder, out of it to the top level, with a ghost and a drop target', async (assert) => {
    const drops = [];
    const m = mount({ onDrop: (payload, target) => drops.push([payload.ids.join(','), target ? target.id : null]) }, true);
    const zone = document.createElement('div');
    zone.style.cssText = 'height:40px;';
    m.host.insertBefore(zone, m.view.el);
    m.view.dropZone(zone, null);
    try {
      const t0 = performance.now();
      pointer(m.main('c'), 'pointerdown', centre(m.main('c')));
      await wait(650);
      assert.ok(m.main('c').classList.contains('dm-tree-pressed'), 'the long press is felt');
      const over = centre(m.main('B'));
      pointer(m.main('c'), 'pointermove', { x: over.x, y: over.y - 20 });
      pointer(m.main('c'), 'pointermove', over);
      assert.ok(document.querySelector('.dm-tree-ghost'), 'a ghost follows the finger');
      assert.ok(m.row('B').classList.contains('dm-drop-target'), 'the folder under the finger is the target');
      assert.ok(m.view.el.hasAttribute('data-dragging'));
      pointer(m.main('c'), 'pointerup', over);
      assert.deepEqual(drops.pop(), ['c', 'B'], 'dropped into the folder');
      assert.ok(!document.querySelector('.dm-tree-ghost') && !m.view.el.querySelector('.dm-drop-target'), 'the ghost and the mark are gone');
      // A click right after the drag does nothing.
      const before = drops.length;
      m.main('c').click();
      assert.equal(drops.length, before);
      // Out of a folder: from Plan 1 to the zone (the top level).
      await wait(650);
      pointer(m.main('b1'), 'pointerdown', centre(m.main('b1')), 8);
      await wait(650);
      pointer(m.main('b1'), 'pointermove', centre(zone), 8);
      assert.ok(zone.classList.contains('dm-drop-target'), 'the zone is the target');
      pointer(m.main('b1'), 'pointerup', centre(zone), 8);
      assert.deepEqual(drops.pop(), ['b1', null], 'out to the top level');
      // A finger that moves at once scrolls: no drag.
      await wait(650);
      pointer(m.main('a1'), 'pointerdown', centre(m.main('a1')), 9);
      pointer(m.main('a1'), 'pointermove', { x: centre(m.main('a1')).x, y: centre(m.main('a1')).y + 30 }, 9);
      await wait(650);
      pointer(m.main('a1'), 'pointermove', centre(m.main('B')), 9);
      pointer(m.main('a1'), 'pointerup', centre(m.main('B')), 9);
      assert.equal(drops.length, 0, 'a swipe is a scroll');
      // A folder is not dropped into itself.
      await wait(650);
      pointer(m.main('A'), 'pointerdown', centre(m.main('A')), 10);
      await wait(650);
      pointer(m.main('A'), 'pointermove', centre(m.main('B')), 10);
      assert.ok(!m.row('B').classList.contains('dm-drop-target'), 'no target inside the folder dragged');
      pointer(m.main('A'), 'pointercancel', centre(m.main('B')), 10);
      assert.equal(drops.length, 0, 'cancelled');
      return `ok in ${Math.round(performance.now() - t0)} ms (four presses of 650 ms)`;
    } finally { m.done(); }
  });

  test('tree: the snabbmeny opens with a right click, the menu key, Shift+F10 and a long press, with the menu\'s keys', async (assert) => {
    const chosen = [];
    const m = mount({ menu: (n) => [{ id: 'open', label: 'Öppna', icon: 'folder-open', onSelect: () => chosen.push(['open', n.id]) }, { id: 'off', label: 'Av', disabled: true, onSelect: () => chosen.push(['off', n.id]) }, { separator: true }, { id: 'drop', label: 'Ta bort', danger: true, onSelect: () => chosen.push(['drop', n.id]) }] }, true);
    try {
      m.main('a1').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
      let el = /** @type {HTMLElement} */ (document.querySelector('.dm-menu'));
      assert.ok(el && el.getAttribute('role') === 'menu', 'a menu');
      assert.equal(el.getAttribute('aria-label'), t('tree.menu', { name: 'Anteckningar' }));
      assert.deepEqual(Array.from(el.querySelectorAll('[role="menuitem"]')).map((b) => b.textContent), ['Öppna', 'Av', 'Ta bort']);
      assert.equal(document.activeElement, el.querySelector('[data-menu-item="open"]'), 'the focus on the first item');
      key(document.activeElement, 'ArrowDown');
      assert.equal(document.activeElement, el.querySelector('[data-menu-item="off"]'), 'Down');
      key(document.activeElement, 'Enter');
      assert.deepEqual(chosen, [], 'a disabled item does nothing');
      key(document.activeElement, 'End');
      key(document.activeElement, 'Enter');
      assert.deepEqual(chosen.pop(), ['drop', 'a1'], 'Enter chooses');
      assert.ok(!document.querySelector('.dm-menu'), 'and closes');
      assert.equal(document.activeElement, m.main('a1'), 'the focus back on the row');
      key(m.main('c'), 'F10', { shiftKey: true });
      el = /** @type {HTMLElement} */ (document.querySelector('.dm-menu'));
      assert.ok(el, 'Shift+F10');
      key(document.activeElement, 'Escape');
      assert.ok(!document.querySelector('.dm-menu') && document.activeElement === m.main('c'), 'Escape closes it');
      key(m.main('c'), 'ContextMenu');
      assert.ok(document.querySelector('.dm-menu'), 'the menu key');
      key(document.activeElement, 'ö');
      assert.equal(document.activeElement, document.querySelector('.dm-menu [data-menu-item="open"]'), 'a letter jumps');
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      assert.ok(!document.querySelector('.dm-menu'), 'a press outside closes it');
      // A long press without moving opens it where the finger is, and the click after it does nothing.
      pointer(m.main('B'), 'pointerdown', centre(m.main('B')));
      await wait(650);
      pointer(m.main('B'), 'pointerup', centre(m.main('B')));
      el = await waitFor(() => document.querySelector('.dm-menu'), 2000, 'the menu after a long press');
      assert.equal(el.getAttribute('aria-label'), t('tree.menu', { name: 'Byggnad' }));
      const open = m.main('B').getAttribute('aria-expanded');
      m.main('B').click();
      assert.equal(m.main('B').getAttribute('aria-expanded'), open, 'the click after the press is not a tap');
      /** @type {HTMLElement} */ (el.querySelector('[data-menu-item="open"]')).click();
      assert.deepEqual(chosen.pop(), ['open', 'B']);
      return 'ok';
    } finally { m.done(); }
  });

  test('tree: the simple mode (Inhämta\'s groups, Mobil\'s list) has no check boxes, dragging, renaming or snabbmeny, and buttons for screen readers on phones', async (assert) => {
    const KEY = 'test.tree.simple';
    await idb.deleteSetting(KEY).catch(() => {});
    const activated = [];
    const m = mount({ simple: true, memory: KEY, checkable: true, onDrop: () => activated.push('drop'), onRename: () => activated.push('rename'), onActivate: (n) => { activated.push(n.id); return isLeaf(n); } });
    function isLeaf(n) { return !n.children; }
    try {
      assert.ok(!m.view.el.querySelector('input[type="checkbox"]'), 'no check boxes');
      assert.ok(!m.view.el.querySelector('[draggable]'), 'no dragging');
      key(m.main('a1'), 'F2');
      assert.ok(!m.view.el.querySelector('dm-input'), 'no renaming');
      m.main('a1').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }));
      assert.ok(!document.querySelector('.dm-menu'), 'no snabbmeny');
      m.main('A').click();
      assert.deepEqual(m.ids(), ['A', 'c'], 'a tap on a group folds it');
      m.main('c').click();
      assert.deepEqual(activated, ['A', 'c'], 'and a tap on an item opens it');
      await tree.memory(KEY).ready;
      const again = mount({ simple: true, memory: KEY });
      try { assert.deepEqual(again.ids(), ['A', 'c'], 'the fold is remembered'); } finally { again.done(); }
      // As buttons (phones' screen readers): each row a button with its open or closed state.
      m.view.update({ aria: 'buttons' });
      assert.equal(m.view.el.getAttribute('role'), 'group');
      assert.equal(m.main('A').getAttribute('role'), 'button');
      assert.equal(m.main('A').getAttribute('aria-expanded'), 'false');
      assert.equal(m.main('A').getAttribute('aria-level'), null);
      const toggleOf = (id) => /** @type {HTMLElement} */ (m.row(id).querySelector('[data-part="toggle"]'));
      assert.equal(toggleOf('A').getAttribute('aria-hidden'), 'true', 'the row folds, so its fold button is hidden from screen readers');
      // A folder whose tap opens a page (Hantera's Webbläsaren and Arbetsyta): the row is a plain button, and the fold is its own.
      const opening = sample().map((n) => (n.id === 'A' ? Object.assign({}, n, { opens: true }) : n));
      m.view.update({ nodes: opening });
      assert.equal(m.main('A').getAttribute('aria-expanded'), null, 'the row says nothing of folding');
      assert.equal(toggleOf('A').getAttribute('aria-hidden'), null, 'the fold button is there for screen readers');
      assert.equal(toggleOf('A').getAttribute('aria-expanded'), 'false');
      assert.ok(toggleOf('A').getAttribute('aria-label') === t('tree.expand', { name: m.row('A').querySelector('.dm-tree-label').textContent }), 'with its name');
      toggleOf('A').click();
      assert.ok(m.ids().includes('a1') && toggleOf('A').getAttribute('aria-expanded') === 'true', 'and it folds out');
      toggleOf('A').click();
      m.view.update({ nodes: sample() });
      m.view.update({ aria: 'tree' });
      assert.equal(m.main('A').getAttribute('role'), 'treeitem');
      assert.deepEqual(D.require('tests/a11y').audit(m.host), [], 'the accessibility check');
      return 'ok';
    } finally { m.done(); await idb.deleteSetting(KEY).catch(() => {}); }
  });

  test('tree: how a folder starts may depend on its id (Mobil: a bundle folded, the folders in it open), and a fold is kept from there', async (assert) => {
    const KEY = 'test.tree.starts';
    await idb.deleteSetting(KEY).catch(() => {});
    const starts = (id) => id !== 'A';
    const m = mount({ simple: true, memory: KEY, defaultOpen: starts });
    try {
      assert.deepEqual(m.ids(), ['A', 'c'], 'A starts folded');
      m.main('A').click();
      assert.deepEqual(m.ids(), ['A', 'a1', 'a2', 'B', 'b1', 'c'], 'and B in it open');
      m.main('B').click();
      assert.deepEqual(m.ids(), ['A', 'a1', 'a2', 'B', 'c'], 'B folded');
      await waitFor(async () => { const v = (await idb.getSetting(KEY, [])) || []; return v.length === 2 && v.includes('A') && v.includes('B'); }, 2000, 'both folds kept, each the other way than it starts');
      m.main('A').click();
      assert.deepEqual(m.ids(), ['A', 'c']);
      await waitFor(async () => { const v = (await idb.getSetting(KEY, [])) || []; return v.length === 1 && v[0] === 'B'; }, 2000, 'A back as it starts: nothing kept for it');
      const local = mount({ simple: true, defaultOpen: starts });
      try { assert.deepEqual(local.ids(), ['A', 'c'], 'the same without a key'); } finally { local.done(); }
      return 'ok';
    } finally { m.done(); await idb.deleteSetting(KEY).catch(() => {}); }
  });

  test('tree: children load lazily through the caller\'s function, with a row that says so meanwhile', async (assert) => {
    let release = null; const asked = [];
    const nodes = [{ id: 'site', label: 'Plats', lazy: true }, { id: 'x', label: 'Annat' }];
    const m = mount({ nodes, defaultOpen: false, loadChildren: (n) => { asked.push(n.id); return new Promise((r) => { release = () => r([{ id: 'b0', label: 'Byggnad 0', lazy: true }, { id: 'b1', label: 'Byggnad 1' }]); }); } });
    try {
      assert.deepEqual(m.ids(), ['site', 'x']);
      assert.equal(m.main('site').getAttribute('aria-expanded'), 'false', 'a lazy folder is a folder');
      assert.deepEqual(asked, [], 'nothing asked before it opens');
      key(m.main('site'), 'ArrowRight');
      assert.deepEqual(asked, ['site']);
      const wait1 = m.view.el.querySelector('.dm-tree-placeholder');
      assert.ok(wait1 && wait1.textContent.includes(t('tree.loading')), 'Läser in …');
      release();
      await waitFor(() => m.ids().includes('b0'), 2000, 'the children');
      assert.deepEqual(m.ids(), ['site', 'b0', 'b1', 'x']);
      assert.ok(!m.view.el.querySelector('.dm-tree-placeholder'));
      m.view.setOpen('site', false);
      m.view.setOpen('site', true);
      assert.deepEqual(asked, ['site'], 'asked once');
      return 'ok';
    } finally { m.done(); }
  });

  test('tree: several marked rows are coloured beside the current one, and let go again (G357)', async (assert) => {
    const view = tree.create({ label: 'Modell', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }] }); document.body.appendChild(view.el); view.refresh();
    const marked = () => Array.from(view.el.querySelectorAll('[data-tree-row]')).filter((x) => x.classList.contains('dm-tree-marked') || x.classList.contains('dm-tree-current')).map((x) => x.getAttribute('data-key'));
    const chosen = () => Array.from(view.el.querySelectorAll('[aria-selected="true"]')).length;
    try {
      view.follow('c', false); view.markRows(['a', 'c']); assert.deepEqual([marked(), chosen(), view.el.getAttribute('aria-multiselectable')], [['a', 'c'], 2, 'true']);
      const ground = (id) => getComputedStyle(/** @type {Element} */ (view.el.querySelector(`[data-key="${id}"]`))).backgroundColor; assert.deepEqual([ground('a') === ground('c'), ground('a') === ground('b')], [true, false]);
      view.refresh(); assert.deepEqual(marked(), ['a', 'c'], 'kept through a redrawing');
      view.follow('b', false); view.markRows([]); assert.deepEqual([marked(), chosen(), view.el.hasAttribute('aria-multiselectable')], [['b'], 1, false]);
    } finally { view.el.remove(); }
  });

  test('tree: 20 000 nodes of a model\'s spatial structure draw only the rows in view, and the keys reach every row', async (assert) => {
    // 1 site, 2 buildings, 10 storeys each, 50 spaces each, 19 elements each.
    const nodes = [];
    let n = 0;
    const site = { id: 's', label: 'Plats', children: [] };
    nodes.push(site); n++;
    for (let b = 0; b < 2; b++) {
      const bu = { id: 'b' + b, label: 'Byggnad ' + b, children: [] }; site.children.push(bu); n++;
      for (let f = 0; f < 10; f++) {
        const st = { id: `b${b}f${f}`, label: 'Våning ' + f, children: [] }; bu.children.push(st); n++;
        for (let r = 0; r < 50; r++) {
          const sp = { id: `b${b}f${f}r${r}`, label: 'Rum ' + r, children: [] }; st.children.push(sp); n++;
          for (let e = 0; e < 19; e++) { sp.children.push({ id: `b${b}f${f}r${r}e${e}`, label: 'Element ' + e, icon: 'box' }); n++; }
        }
      }
    }
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; top:0; width:320px; height:480px; overflow:auto;';
    document.body.appendChild(host);
    let t0 = performance.now();
    const view = tree.create({ label: 'Modell', nodes });
    host.appendChild(view.el);
    view.refresh();
    const build = performance.now() - t0;
    try {
      assert.ok(n >= 20000, n + ' nodes');
      assert.equal(view.rows().length, n, 'all open: every node is a row');
      assert.ok(view.el.classList.contains('dm-tree-virtual'));
      const drawn = view.drawn();
      assert.ok(drawn > 5 && drawn < 120, 'only the rows in view are drawn: ' + drawn);
      const rowH = parseFloat(getComputedStyle(view.el).getPropertyValue('--dm-tree-row-h'));
      assert.equal(Math.round(view.el.getBoundingClientRect().height), Math.round(n * rowH), 'the tree is as tall as all its rows');
      const first = /** @type {HTMLElement} */ (view.el.querySelector('[data-key="s"] > [data-part="main"]'));
      assert.deepEqual(['aria-level', 'aria-setsize', 'aria-posinset'].map((a) => first.getAttribute(a)), ['1', '1', '1']);
      first.focus();
      t0 = performance.now();
      key(first, 'End');
      const end = performance.now() - t0;
      const last = /** @type {HTMLElement} */ (view.el.querySelector('[data-key="b1f9r49e18"] > [data-part="main"]'));
      assert.ok(last && document.activeElement === last, 'End reaches the last of ' + n);
      assert.equal(last.getAttribute('aria-level'), '5');
      assert.ok(host.scrollTop > 0, 'scrolled to it');
      assert.ok(view.drawn() < 120, 'still only the rows in view');
      key(last, 'ArrowUp');
      assert.equal(document.activeElement.closest('[data-key]').getAttribute('data-key'), 'b1f9r49e17', 'Up from there');
      // A person scrolls back later, not in the same task as End: Firefox sends no scroll event when the position is back where
      // it was at the last frame.
      await wait(50);
      host.scrollTop = 0;
      await waitFor(() => view.el.querySelector('[data-key="s"]'), 2000, 'the top drawn after a scroll');
      assert.ok(view.el.querySelector('[data-key="b1f9r49e17"]'), 'the row with the focus stays drawn');
      t0 = performance.now();
      view.setOpen('b0', false);
      const fold = performance.now() - t0;
      assert.equal(view.rows().length, n - 10010, 'Byggnad 0 folded: ' + view.rows().length + ' rows');
      t0 = performance.now();
      view.update({ filter: 'element 18' });
      const filter = performance.now() - t0;
      assert.equal(view.rows().filter((r) => !r.folder).length, 1000, 'the filter finds the 1 000 matches');
      view.update({ filter: '' });
      return `${n} nodes: drawn in ${Math.round(build)} ms (${drawn} rows in the DOM), End in ${Math.round(end)} ms, a fold in ${Math.round(fold)} ms, a filter in ${Math.round(filter)} ms`;
    } finally { view.destroy(); host.remove(); }
  }, 30000);

  test('tree: a row followed into a storey of 2 000 walls draws only the rows in view, also in an area that says auto but does not scroll (P-440)', async (assert) => {
    const rowH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dm-tree-row-h'));
    const walls = Array.from({ length: 2000 }, (_, i) => ({ id: 'w' + i, label: 'Vägg ' + i }));
    // Between the tree and what scrolls it: an area a scrollbar's height lower than the tree. Then nothing that scrolls at all.
    for (const [name, height] of /** @type {Array<[string, string]>} */ ([['scrolled', 'height:400px; overflow:auto;'], ['nothing scrolls', '']])) {
      const host = document.createElement('div'); const middle = document.createElement('div');
      host.style.cssText = 'position:absolute; left:-10000px; top:0; width:320px;' + height;
      middle.style.cssText = `overflow:auto; height:${2001 * rowH - (height ? 10 : 0)}px;`;
      host.appendChild(middle); document.body.appendChild(host);
      const view = tree.create({ label: 'Modell', nodes: [{ id: 'plan', label: 'Plan 1', children: walls }], defaultOpen: false });
      middle.appendChild(view.el); view.refresh(); view.setOpen('plan', false);
      try {
        assert.equal(view.rows().length, 1, 'folded');
        view.follow('w1500', true);
        assert.equal(view.rows().length, 2001, 'opened');
        assert.ok(view.drawn() > 0 && view.drawn() < 120, `${name}: only the rows in view are drawn: ${view.drawn()}`);
        if (height) {
          const row = view.el.querySelector('[data-key="w1500"]'); const at = row && row.getBoundingClientRect(); const box = host.getBoundingClientRect();
          assert.ok(at && at.top >= box.top - 1 && at.bottom <= box.bottom + 1, 'and the row followed is in view');
        }
      } finally { view.destroy(); host.remove(); }
    }
    return 'ok';
  });

  // ---- the dataset list on top of the tree ----
  function listFixture(width) {
    const list = D.require('ui/dataset-list');
    const container = document.createElement('div');
    container.style.cssText = `position:absolute; left:-10000px; top:0; width:${width || 320}px;`;
    document.body.appendChild(container);
    const calls = { toggled: [], removed: [], pasted: [], selected: [] };
    const ds = [
      { id: 'ta', name: 'Alfa', shortName: 'alfa', folder: 'X', rowCount: 1, columnCount: 1, updatedAt: '2026-01-03' },
      { id: 'tb', name: 'Beta', shortName: 'beta', folder: 'X/Y', rowCount: 2, columnCount: 1, updatedAt: '2026-01-02' },
      { id: 'tc', name: 'Gamma', shortName: 'gamma', folder: '', rowCount: 3, columnCount: 1, updatedAt: '2026-01-01' },
    ];
    const opts = {
      datasets: ds, selectedId: null, onSelect: (id) => calls.selected.push(id), multi: true, selectedIds: [], onToggle: (ids) => { calls.toggled.push(ids.slice().sort()); },
      actions: { remove: async (u) => { calls.removed.push(u); return true; }, paste: async (clip, target) => { calls.pasted.push({ clip, target }); return []; }, rename: async () => true },
    };
    list.render(container, opts);
    return {
      list, container, calls, again: (patch) => list.render(container, Object.assign(opts, patch)),
      main: (sel) => /** @type {HTMLElement} */ (container.querySelector(sel + ' [data-part="main"]')),
      done: () => { if (container.contains(document.activeElement)) /** @type {any} */ (document.activeElement).blur(); const m = menu.current(); if (m) m.close(false); list.clip.set(null); container.remove(); },
    };
  }

  test('dataset list: one row height for folders and datasets, the focus ring inside the row, no tips on rows, and the tools as icons on one line', async (assert) => {
    const f = listFixture();
    try {
      const folderRow = /** @type {HTMLElement} */ (f.container.querySelector('[data-folder-row="X"]'));
      const dsRow = /** @type {HTMLElement} */ (f.container.querySelector('.dm-tree-row[data-id="ta"]'));
      assert.equal(Math.round(folderRow.getBoundingClientRect().height), Math.round(dsRow.getBoundingClientRect().height), 'the same height');
      assert.equal(getComputedStyle(folderRow).backgroundColor, getComputedStyle(dsRow).backgroundColor, 'the same background');
      const main = f.main('[data-folder-row="X"]');
      assert.ok(!main.hasAttribute('title') && !main.hasAttribute('data-tip'), 'no tip on a folder (it covered the next row)');
      const ring = getComputedStyle(main);
      main.focus();
      key(main, 'ArrowDown'); key(document.activeElement, 'ArrowUp');
      assert.equal(document.activeElement, f.main('[data-folder-row="X"]'));
      assert.ok(parseFloat(getComputedStyle(document.activeElement).outlineOffset) <= 0, 'the focus ring lies inside the row: ' + ring.outlineOffset);
      const bar = /** @type {HTMLElement} */ (f.container.querySelector('.dm-tree-toolbar'));
      const tops = new Set(Array.from(bar.querySelectorAll('dm-button')).map((b) => Math.round(b.getBoundingClientRect().top)));
      assert.equal(tops.size, 1, 'one line');
      for (const b of Array.from(bar.querySelectorAll('dm-button'))) {
        assert.ok(b.getAttribute('icon'), 'an icon on ' + b.getAttribute('data-tool'));
        assert.ok(b.getBoundingClientRect().width < 50, 'an icon button: ' + b.getAttribute('data-tool'));
      }
      assert.ok(f.container.querySelector('.dm-tree-more').hidden, 'Fler alternativ only when the tools do not fit');
      assert.equal(f.container.querySelector('.dm-tree').getAttribute('role'), 'tree');
      assert.deepEqual(D.require('tests/a11y').audit(f.container), [], 'the accessibility check');
      return 'ok';
    } finally { f.done(); }
  });

  test('tree: the toggles stand in one column left of the guide lines, which run under each folder\'s icon, with the check boxes in one column (P-1137)', async (assert) => {
    const f = mount({ guides: true, checkable: true, expansion: { isOpen: () => true, setOpen() {} } });
    try {
      await waitFor(() => f.row('b1'), 2000, 'the open tree');
      const guides = (id) => Array.from(f.row(id).querySelectorAll('.dm-tree-guide')).map((g) => g.style.getPropertyValue('--dm-guide') + ':' + g.getAttribute('data-guide'));
      assert.deepEqual(guides('A'), ['0:stem'], 'an open folder starts its line under its icon');
      assert.deepEqual(guides('a1'), ['0:tee'], 'a branch to a child with more after it');
      assert.deepEqual(guides('B'), ['0:elbow', '1:stem'], 'the last child ends the line, and starts its own');
      assert.deepEqual(guides('b1'), ['1:elbow'], 'no line on in the column of a folder that has no more children');
      assert.deepEqual(guides('c'), [], 'none at the top level');
      // Every toggle stands at the left edge, and the line under the parent's icon; the check boxes stand in one column.
      const toggleA = /** @type {HTMLElement} */ (f.row('A').querySelector('.dm-tree-toggle')).getBoundingClientRect();
      const lineA = /** @type {HTMLElement} */ (f.row('a1').querySelector('.dm-tree-guide')).getBoundingClientRect();
      const toggleB = /** @type {HTMLElement} */ (f.row('B').querySelector('.dm-tree-toggle')).getBoundingClientRect();
      assert.ok(Math.abs(toggleA.left - toggleB.left) <= 0.5, 'the toggles in one column whatever the depth: ' + toggleA.left + ' and ' + toggleB.left);
      const iconOf = (id) => /** @type {HTMLElement} */ (f.main(id).querySelector('dm-icon')).getBoundingClientRect();
      const iconA = iconOf('A');
      assert.ok(Math.abs(lineA.left - (iconA.left + iconA.width / 2)) <= 1.5, "under the folder's icon: " + lineA.left + ' and ' + (iconA.left + iconA.width / 2));
      assert.ok(iconA.left < iconOf('B').left && iconOf('B').left < iconOf('b1').left && Math.abs(iconOf('a1').left - iconOf('B').left) <= 0.5, 'the depth shows in the icons, a folder and an item alike');
      assert.ok(lineA.right <= iconOf('a1').left + 0.5, 'the branch ends at the icon: ' + lineA.right + ' and ' + iconOf('a1').left);
      // The lines are as bright as the name and the icon, and a branch turns in a rounded corner.
      const drawn = (id, part) => getComputedStyle(f.row(id).querySelector('.dm-tree-guide:not([data-guide="stem"])'), part);
      const name = getComputedStyle(f.row('a1').querySelector('.dm-tree-label')).color;
      assert.deepEqual([drawn('a1', '::before').borderLeftColor, drawn('a1', '::after').borderBottomColor, drawn('b1', '::after').borderLeftColor], [name, name, name], 'the colour of the names');
      assert.equal(getComputedStyle(f.main('a1').querySelector('dm-icon')).color, name, 'and of the icons');
      for (const id of ['a1', 'b1']) assert.ok(parseFloat(drawn(id, '::after').borderBottomLeftRadius) >= 4 && lineA.width >= 6, 'a rounded corner with room for it: ' + drawn(id, '::after').borderBottomLeftRadius + ', ' + lineA.width);
      const box = (id) => /** @type {HTMLElement} */ (f.row(id).querySelector('.dm-tree-check')).getBoundingClientRect().left;
      assert.ok(Math.abs(box('A') - box('b1')) <= 0.5, 'the check boxes in one column');
      // The toggle first at the left, the box in its own column right of the name (decided 2026-12-04).
      const rowA = f.row('A').getBoundingClientRect();
      assert.ok(toggleA.left - rowA.left <= 1, "the top level's toggle at the row's left edge: " + (toggleA.left - rowA.left));
      const label = /** @type {HTMLElement} */ (f.row('b1').querySelector('.dm-tree-label')).getBoundingClientRect();
      assert.ok(box('b1') >= label.right, 'the box right of the name');
      assert.equal(f.row('b1').lastElementChild.classList.contains('dm-tree-check'), true, 'last in the row');
      // On a touch screen the toggle's hit area is wider than its arrow, so it is the arrow the line must clear.
      const arrowB = /** @type {HTMLElement} */ (f.row('B').querySelector('.dm-tree-toggle').firstElementChild).getBoundingClientRect();
      assert.ok(arrowB.width > 0 && lineA.left > arrowB.right, 'the lines run right of the arrows: ' + lineA.left + ' and ' + arrowB.right);
      // The arrow's target ends before the icon on every level, also where it is 44 px (P-1195).
      for (const id of ['A', 'B']) assert.ok(/** @type {HTMLElement} */ (f.row(id).querySelector('.dm-tree-toggle')).getBoundingClientRect().right <= iconOf(id).left + 0.5, 'the target beside the icon of ' + id);
      // Without the option there are none.
      f.view.update({ guides: false });
      assert.equal(f.view.el.querySelectorAll('.dm-tree-guide').length, 0, 'off without the option');
    } finally { f.done(); }
    return 'ok';
  });

  test('dataset list: in a narrow panel the tools that do not fit are under Fler alternativ, and Välj, the snabbmeny and dm-choose work', async (assert) => {
    const f = listFixture(150);
    try {
      const more = /** @type {any} */ (await waitFor(() => { const m = f.container.querySelector('.dm-tree-more'); return m && !m.hidden ? m : null; }, 3000, 'Fler alternativ'));
      const hidden = Array.from(f.container.querySelectorAll('.dm-tree-toolbar > dm-button')).filter((b) => /** @type {any} */ (b).hidden).map((b) => b.getAttribute('data-tool'));
      assert.ok(hidden.length && hidden.includes('delete'), 'the last tools are hidden: ' + hidden.join(', '));
      more.querySelector('button').click();
      const el = await waitFor(() => document.querySelector('.dm-menu'), 2000, 'the menu');
      assert.deepEqual(Array.from(el.querySelectorAll('[role="menuitem"]')).map((b) => b.getAttribute('data-menu-item')), hidden, 'they are in the menu');
      assert.equal(el.querySelector('[data-menu-item="delete"]').getAttribute('aria-disabled'), 'true', 'disabled as the tool is');
      key(document.activeElement, 'Escape');
      // The snabbmeny on a row acts on that row.
      f.main('.dm-tree-row[data-id="tc"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
      const ctx = await waitFor(() => document.querySelector('.dm-menu'), 2000, 'the snabbmeny');
      assert.deepEqual(Array.from(ctx.querySelectorAll('[role="menuitem"]')).map((b) => b.getAttribute('data-menu-item')), ['newfolder', 'rename', 'cut', 'copy', 'paste', 'move', 'delete'], 'the same as the tools');
      /** @type {HTMLElement} */ (ctx.querySelector('[data-menu-item="cut"]')).click();
      assert.deepEqual(f.list.clip.get(), { mode: 'cut', ids: ['tc'], folders: [] }, 'Klipp ut on the row');
      f.main('[data-folder-row="X/Y"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
      /** @type {HTMLElement} */ ((await waitFor(() => document.querySelector('.dm-menu [data-menu-item="paste"]'), 2000, 'Klistra in')).click());
      await waitFor(() => f.calls.pasted.length, 2000, 'pasted');
      assert.deepEqual(f.calls.pasted.pop(), { clip: { mode: 'cut', ids: ['tc'], folders: [] }, target: 'X/Y' }, 'into the folder pressed');
      // Välj: a tap checks.
      const select = /** @type {HTMLElement} */ (f.container.querySelector('.dm-list-tools .dm-tree-select button'));
      assert.ok(select && !f.container.querySelector('.dm-list-head .dm-tree-select'), 'Välj on the filter\'s row (shown on touch screens, P-1138)');
      select.click();
      assert.ok(f.container.querySelector('.dm-tree').hasAttribute('data-selecting'));
      f.main('.dm-tree-row[data-id="ta"]').click();
      assert.deepEqual(f.calls.toggled.pop(), ['ta'], 'a tap checks in Välj');
      assert.deepEqual(f.calls.selected, [], 'and opens nothing');
      /** @type {HTMLElement} */ (f.container.querySelector('.dm-list-tools .dm-tree-select button')).click();
      let chose = null;
      f.container.addEventListener('dm-choose', (e) => { chose = /** @type {CustomEvent} */ (e).detail.id; });
      f.main('.dm-tree-row[data-id="tb"]').click();
      assert.deepEqual(f.calls.selected, ['tb'], 'a tap opens again');
      assert.equal(chose, 'tb', 'and tells the panel (a sheet closes)');
      return 'ok';
    } finally { f.done(); }
  });

  test('dataset list: Avmarkera alla and Flytta hit, which go with their press, leave the focus in the panel, also where Flytta lies under Fler alternativ', async (assert) => {
    for (const width of [150, 600]) {
      const f = listFixture(width);
      try {
        const clear = document.createElement('button'); clear.textContent = 'Avmarkera alla'; clear.onclick = () => f.again({ selectedIds: [], tools: [] });
        f.again({ selectedId: 'tb', selectedIds: ['ta'], tools: [clear] }); clear.focus(); clear.click();
        assert.ok(!clear.isConnected, 'the button went with what was checked');
        assert.equal(document.activeElement, f.main('.dm-tree-row[data-id="tb"]'), 'the chosen row has the focus');
        f.main('[data-folder-row="X/Y"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
        /** @type {HTMLElement} */ ((await waitFor(() => document.querySelector('.dm-menu [data-menu-item="move"]'), 2000, 'Flytta')).click());
        const here = /** @type {HTMLElement} */ (await waitFor(() => f.container.querySelector('[data-tool="move-here"] button'), 2000, 'Flytta hit'));
        here.focus(); here.click();
        await waitFor(() => f.calls.pasted.length && !f.container.querySelector('[data-move]'), 2000, 'moved'); await wait(120);
        assert.ok(f.container.contains(document.activeElement), `at ${width} px the focus is in the panel, not on ${document.activeElement && document.activeElement.localName}`);
      } finally { f.done(); }
    }
    return 'ok';
  });

  test('dataset list: the open one has a bar and a bold name, the checked ones only their box, which then shows on touch screens too (P-1138)', async (assert) => {
    const f = listFixture();
    try {
      f.again({ selectedId: 'tb', selectedIds: ['tc'] });
      const row = (id) => /** @type {HTMLElement} */ (f.container.querySelector(`.dm-tree-row[data-id="${id}"]`));
      const look = (id) => getComputedStyle(row(id)); const weight = (id) => Number(getComputedStyle(row(id).querySelector('.dm-tree-label')).fontWeight);
      assert.ok(look('tb').boxShadow !== 'none' && look('ta').boxShadow === 'none' && look('tc').boxShadow === 'none', 'the bar on the open one alone');
      assert.ok(weight('tb') > weight('ta') && weight('tc') === weight('ta'), 'and the bold name');
      assert.equal(look('tc').backgroundColor, look('ta').backgroundColor, 'a checked row has no colour of its own');
      assert.ok(row('tc').querySelector('input').checked, 'its box says it');
      const el = f.container.querySelector('.dm-tree');
      assert.ok(el.hasAttribute('data-checked') && getComputedStyle(row('tc').querySelector('.dm-tree-check')).display !== 'none', 'the boxes show while something is checked');
      f.again({ selectedIds: [] });
      assert.ok(!el.hasAttribute('data-checked'));
      // The order is an icon with its name in the tip, so that no name is cut (P-1196).
      const sort = () => /** @type {HTMLElement} */ (f.container.querySelector('.dm-list-sort button'));
      const order = () => Array.from(f.container.querySelectorAll('.dm-tree-row[data-id]')).map((r) => r.getAttribute('data-id')).filter((id) => id === 'tc' || id === 'tb');
      const by = (s) => t('datasets.sort.by', { by: t('datasets.sort.' + s) });
      assert.equal(sort().getAttribute('data-tip') || sort().getAttribute('title'), by('updated'), 'the tip says the order');
      sort().click();
      const item = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu [data-menu-item="name"]'), 2000, 'the orders'));
      assert.equal(document.querySelector('.dm-menu [data-menu-item="updated"]').getAttribute('aria-checked'), 'true', 'the menu marks it');
      item.click(); await wait(60);
      assert.equal(sort().getAttribute('data-tip') || sort().getAttribute('title'), by('name'), 'by name');
      assert.deepEqual(order(), ['tb', 'tc']); assert.equal(document.activeElement, sort(), 'the focus stays on it');
      // One dataset has no filter: Välj then stands alone above the tree.
      f.again({ datasets: [{ id: 'ta', name: 'Alfa', shortName: 'alfa', folder: '', rowCount: 1, columnCount: 1, updatedAt: '2026-01-03' }] });
      assert.ok(!f.container.querySelector('.dm-list-tools') && f.container.querySelector('.dm-list-head .dm-tree-select'), 'Välj without a filter row');
      return 'ok';
    } finally { f.done(); }
  });

  test('dataset list: the versions fold out under their dataset, newest first; a tap opens one, and they are neither checked, dragged, counted nor opened by the filter (P-1140)', async (assert) => {
    const f = listFixture();
    const opened = [];
    try {
      const versions = [{ n: 1, label: 'Version 1', ts: '2026-01-01T10:00:00Z' }, { n: 2, label: 'Före städning', ts: '2026-01-02T10:00:00Z' }];
      const ds = [
        { id: 'va', name: 'Alfa', shortName: 'alfa', folder: 'X', rowCount: 1, columnCount: 1, updatedAt: '2026-01-03', versions, tags: ['ett', 'två'] },
        { id: 'vb', name: 'Beta', shortName: 'beta', folder: 'X', rowCount: 2, columnCount: 1, updatedAt: '2026-01-02' },
      ];
      f.again({ datasets: ds });
      const row = () => /** @type {HTMLElement} */ (f.container.querySelector('[data-id="va"][data-tree-row]'));
      const shown = () => Array.from(f.container.querySelectorAll('.dm-tree-version')).map((r) => r.getAttribute('data-version'));
      const fold = () => /** @type {HTMLElement} */ (row().querySelector('.dm-tree-toggle')).click();
      assert.ok(!row().querySelector('.dm-tree-toggle'), 'no arrow where Versioner is not at hand');
      f.again({ onVersion: (id, n) => opened.push([id, n]) });
      assert.ok(row().querySelector('.dm-tree-toggle') && !f.container.querySelector('[data-id="vb"] .dm-tree-toggle'), 'an arrow only where there are versions');
      assert.deepEqual(shown(), [], 'folded from the start');
      assert.ok(row().classList.contains('dm-tree-row'), 'still an item, not a folder');
      f.main('[data-id="va"][data-tree-row]').click();
      assert.deepEqual([f.calls.selected.pop(), shown()], ['va', []], 'the name opens the dataset and folds nothing');
      fold();
      assert.deepEqual(shown(), ['2', '1'], 'the arrow folds them out, newest first');
      assert.equal(row().querySelector('.dm-tree-toggle').getAttribute('aria-label'), t('tree.collapse', { name: t('datasets.tree.versions', { name: 'Alfa' }) }), 'the arrow says what it folds');
      assert.deepEqual(Array.from(f.container.querySelectorAll('.dm-tree-version .dm-tree-label')).map((x) => x.textContent), ['2. Före städning', t('versions.default.label', { n: 1 })]);
      assert.equal(f.container.querySelector('[data-folder-row="X"] .dm-tree-count').textContent, '2', 'the folder counts its datasets');
      const version = f.main('[data-version="1"]');
      assert.ok(!version.hasAttribute('draggable') && !f.container.querySelector('.dm-tree-version input') && version.getAttribute('data-tip'), 'neither dragged nor checked, and a tip');
      version.click();
      assert.deepEqual([opened.pop(), f.calls.selected], [['va', 1], []], 'a tap opens Versioner at it');
      key(version, 'Delete'); key(version, 'x', { ctrlKey: true });
      assert.ok(!f.calls.removed.length && !f.list.clip.get(), 'the tools\' keys do nothing on it');
      version.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
      assert.ok(!menu.current(), 'and it has no snabbmeny');
      version.focus(); key(version, 'a', { ctrlKey: true });
      assert.deepEqual(f.calls.toggled.pop(), ['va', 'vb'], 'Ctrl+A checks the datasets');
      f.again({ selectedIds: [] });
      // A drop on a version, or on its dataset, is beside the dataset: in its folder.
      const dt = new DataTransfer(); dt.setData('text/plain', JSON.stringify({ dataspatium: 'datasets', ids: ['vb'], folders: [] }));
      f.main('[data-version="1"]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await waitFor(() => f.calls.pasted.length, 2000, 'the drop');
      assert.equal(f.calls.pasted.pop().target, 'X', 'the dataset\'s folder');
      await wait(60);
      fold();
      const filter = /** @type {any} */ (f.container.querySelector('.dm-list-filter'));
      filter.value = 'alfa'; filter.dispatchEvent(new Event('input', { bubbles: true }));
      assert.ok(row() && !shown().length, 'the filter opens the folders, not the versions');
      return 'ok';
    } finally { f.done(); }
  });

  test('dataset list: datasets of the same name say when they were saved, others do not (K26)', async (assert) => {
    const f = listFixture(); const at = '2026-05-03T10:15:00Z';
    try {
      const one = (id, name, createdAt) => ({ id, name, shortName: id, folder: '', rowCount: 4, columnCount: 7, updatedAt: at, createdAt });
      f.again({ datasets: [one('na', 'Inspektion 2026-05-03', at), one('nb', 'Inspektion 2026-05-03', '2026-05-03T14:40:00Z'), one('nc', 'Inspektion 2026-04-01', at)] });
      const said = (id, when) => f.container.querySelector(`[data-id="${id}"][data-tree-row]`).textContent.includes(D.require('ui/i18n').formatDateTime(when));
      assert.deepEqual([said('na', at), said('nb', '2026-05-03T14:40:00Z'), said('nc', at)], [true, true, false], f.container.textContent);
    } finally { f.done(); }
    return 'ok';
  });
  test('dataset list: a drag with a finger moves a dataset out of its folder to the top level, as Klipp ut and Klistra in', async (assert) => {
    const list = D.require('ui/dataset-list');
    const container = document.createElement('div');
    container.style.cssText = 'position:fixed; left:0; top:0; width:320px; z-index:9999; background:var(--dm-surface);';
    document.body.appendChild(container);
    const moved = [];
    const ds = [
      { id: 'pa', name: 'Alfa', shortName: 'alfa', folder: 'X', rowCount: 1, columnCount: 1, updatedAt: '2026-01-03' },
      { id: 'pc', name: 'Gamma', shortName: 'gamma', folder: '', rowCount: 3, columnCount: 1, updatedAt: '2026-01-01' },
    ];
    list.render(container, { datasets: ds, selectedId: null, onSelect() {}, multi: true, selectedIds: [], onToggle() {}, onMove: (ids, folder) => moved.push([ids, folder]) });
    try {
      const main = (sel) => /** @type {HTMLElement} */ (container.querySelector(sel + ' [data-part="main"]'));
      // The heading takes no room but on touch screens (B-81.3): the filter row at the top of the panel is the top level.
      assert.equal(getComputedStyle(container.querySelector('.dm-list-head')).display, 'none');
      const top = /** @type {HTMLElement} */ (container.querySelector('.dm-list-tools'));
      pointer(main('.dm-tree-row[data-id="pa"]'), 'pointerdown', centre(main('.dm-tree-row[data-id="pa"]')), 11);
      await wait(650);
      pointer(main('.dm-tree-row[data-id="pa"]'), 'pointermove', centre(top), 11);
      assert.ok(top.classList.contains('dm-drop-target'), 'the top of the panel is the top level');
      pointer(main('.dm-tree-row[data-id="pa"]'), 'pointerup', centre(top), 11);
      assert.deepEqual(moved.pop(), [['pa'], ''], 'out of the folder');
      await wait(650);
      pointer(main('.dm-tree-row[data-id="pc"]'), 'pointerdown', centre(main('.dm-tree-row[data-id="pc"]')), 12);
      await wait(650);
      pointer(main('.dm-tree-row[data-id="pc"]'), 'pointermove', centre(main('[data-folder-row="X"]')), 12);
      pointer(main('.dm-tree-row[data-id="pc"]'), 'pointerup', centre(main('[data-folder-row="X"]')), 12);
      assert.deepEqual(moved.pop(), [['pc'], 'X'], 'into a folder');
      return 'ok';
    } finally { container.remove(); }
  });
})();
