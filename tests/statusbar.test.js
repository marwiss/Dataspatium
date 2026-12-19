// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the shell: the top bar's status (F587 a), nine modes with Alt+1..9, the panel buttons per breakpoint, the tool row (F588 a, B-149) and the splitters. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function startApp() {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    return { root, shell };
  }

  test('shell: the skeleton is as tall as the part the browser leaves free (dvh), so its bars never hide the top or the bottom', async (assert) => {
    // From file:// the style sheets' rules cannot be read, and on a desktop 100vh and 100dvh agree; the skeleton is measured
    // against the window's inner height, which is what the browser's bars leave free on a tablet too.
    const probe = document.createElement('div');
    probe.className = 'dm-shell';
    probe.style.cssText = 'position:absolute; left:-10000px; top:0; width:100px;';
    document.body.appendChild(probe);
    try {
      assert.ok(Math.abs(probe.getBoundingClientRect().height - window.innerHeight) < 2, 'the skeleton as tall as the free part of the window');
    } finally { probe.remove(); }
    return 'ok';
  });

  test('shell: the top bar shows the save state and the network; there is no status bar', async (assert) => {
    const { root, shell } = await startApp();
    try {
      assert.ok(!root.querySelector('.dm-statusbar, footer'), 'no status bar');
      const right = root.querySelector('.dm-topbar-right');
      const save = right.querySelector('.dm-tb-save[data-state="saved"]');
      assert.ok(save && save.getAttribute('data-tip') === t('shell.status.saved'), 'the save state as a symbol with its tip');
      assert.ok(save.textContent.includes(t('shell.status.saved')), 'and its text for screen readers');
      shell.setStatus('saving');
      assert.equal(save.getAttribute('data-state'), 'saving');
      assert.equal(save.getAttribute('data-tip'), t('shell.status.saving'));
      shell.setStatus('saved');
      const net = right.querySelector('.dm-tb-activity [data-net]');
      assert.ok(net && net.getAttribute('data-net') === 'idle', 'the network\'s own mark on the activity symbol, at rest');
      shell.setNet(2);
      assert.equal(net.getAttribute('data-net'), 'active', 'lit while requests are in flight');
      assert.equal(net.getAttribute('data-tip'), t('shell.net.active', { n: 2 }));
      assert.ok(shell.activityBtn.getAttribute('aria-label').includes(t('shell.net.active', { n: 2 })), 'named for screen readers');
      assert.equal(shell.netEl.getAttribute('data-net'), 'active', 'and the row in the panel');
      shell.setNet(0);
      assert.equal(net.getAttribute('data-net'), 'idle');
      // The engines: a row each in the activity panel, which opens Analysera; a dot on the symbol while one works.
      shell.setEngine('r', 'ready');
      assert.equal(shell.engineEls.r.getAttribute('data-engine'), 'ready');
      assert.ok(shell.engineEls.r.textContent.startsWith(t('shell.engine.r')) && shell.engineEls.r.textContent.includes(t('shell.engine.state.ready')));
      assert.equal(shell.activityBtn.getAttribute('data-activity'), 'idle');
      shell.setEngine('r', 'busy');
      assert.equal(shell.activityBtn.getAttribute('data-activity'), 'busy', 'a dot while R works');
      shell.setEngine('r', 'idle');
      // Every button in the top bar has a name and a tip.
      for (const b of Array.from(right.querySelectorAll('button')).filter((x) => x.getClientRects().length && !x.closest('.dm-popover'))) {
        assert.ok(b.getAttribute('aria-label') || b.textContent.trim(), 'a name: ' + b.outerHTML.slice(0, 80));
        assert.ok(b.getAttribute('data-tip') || b.getAttribute('title'), 'a tip: ' + b.outerHTML.slice(0, 80));
      }
      return 'ok';
    } finally { root.remove(); }
  });

  test('shell: the activity panel lists the network, R, the load with Avbryt, the flow with Stoppa and Logg', async (assert) => {
    const { root, shell } = await startApp();
    try {
      const panel = shell.activityPanel;
      assert.ok(panel.hidden, 'closed at first');
      shell.activityBtn.click();
      assert.ok(!panel.hidden && shell.activityBtn.getAttribute('aria-expanded') === 'true', 'opened by its symbol');
      assert.ok(panel.querySelector('[data-net]'), 'the network');
      assert.ok(panel.querySelector('[data-engine]'), 'R');
      shell.showLoading([{ name: 'webr/R.wasm', size: 16 * 1024 * 1024 }]);
      const loading = panel.querySelector('[data-loading]');
      assert.ok(loading && !loading.hidden, 'the load');
      assert.equal(shell.activityBtn.getAttribute('data-activity'), 'busy', 'the symbol says that something works');
      assert.ok(loading.querySelector('[data-loading-abort]'), 'with Avbryt');
      shell.showLoading([]);
      assert.ok(loading.hidden);
      assert.ok(panel.querySelector('.dm-tb-flow-stop'), 'Stoppa for a flow');
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.ok(panel.hidden, 'Escape closes it');
      shell.activityBtn.click();
      const log = /** @type {HTMLElement} */ (panel.querySelector('[data-shell-log]'));
      assert.ok(log && log.textContent.includes(t('shell.log')), 'Logg');
      log.click();
      assert.equal(shell.el.getAttribute('data-drawer'), 'open', 'Logg opens the drawer');
      assert.ok(panel.hidden, 'and closes the panel');
      shell.toggle('drawer');
      return 'ok';
    } finally { root.remove(); }
  });

  test('shell: the notices symbol counts the comments, watches and remote control, and is hidden with none', async (assert) => {
    const { root, shell } = await startApp();
    try {
      // The start's own counts may come in a moment after the start.
      await wait(200);
      const before = { ...shell.notices };
      shell.setNotice('comments', 0); shell.setNotice('watches', 0); shell.setNotice('remote', 0);
      assert.ok(shell.noticeBtn.hidden, 'hidden with nothing');
      shell.setNotice('comments', 2);
      shell.setNotice('watches', 1);
      assert.ok(!shell.noticeBtn.hidden, 'shown');
      assert.equal(shell.noticeCount.textContent, '3', 'the number');
      assert.ok(shell.noticeBtn.getAttribute('aria-label').includes('3'), 'named with it');
      shell.noticeBtn.click();
      assert.ok(!shell.noticePanel.hidden, 'its panel opens');
      assert.ok(shell.noticePanel.contains(shell.commentsEl) && shell.noticePanel.contains(shell.watchEl) && shell.noticePanel.contains(shell.remoteEl), 'a row per kind');
      shell.setNotice('comments', 0); shell.setNotice('watches', 0);
      assert.ok(shell.noticeBtn.hidden && shell.noticePanel.hidden, 'hidden again, the panel closed');
      for (const [k, v] of Object.entries(before)) shell.setNotice(/** @type {any} */ (k), v);
      return 'ok';
    } finally { root.remove(); }
  });

  test('shell: nine modes in order, Alt+1..9 and #/mode hashes', async (assert) => {
    const { root, shell } = await startApp();
    try {
      const ids = Array.from(root.querySelectorAll('.dm-mode-btn')).map((b) => b.getAttribute('data-mode'));
      assert.deepEqual(ids, ['inhamta', 'hantera', 'soka', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela']);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', altKey: true, bubbles: true }));
      assert.equal(shell.store.get().mode, 'soka');
      assert.equal(location.hash, '#/soka');
      assert.ok(root.querySelector('.dm-center dm-empty-state'), 'Söka frame');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '9', altKey: true, bubbles: true }));
      assert.equal(shell.store.get().mode, 'dela');
      assert.ok(root.querySelector('.dm-center h1').textContent.includes(t('dela.title')));
      return 'ok';
    } finally { root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  });

  test('shell: the panel buttons in the top bar hide and show the panels, and open the sheets under the breakpoints', async (assert) => {
    const { root, shell } = await startApp();
    try {
      const narrowRight = matchMedia('(max-width: 1099px)').matches;
      const narrowLeft = matchMedia('(max-width: 759px)').matches;
      const btn = (side) => /** @type {any} */ (root.querySelector(`.dm-topbar [data-panel-toggle="${side}"]`));
      const press = (side) => btn(side).btn.click();
      const pressed = (side) => btn(side).btn.getAttribute('aria-pressed');
      assert.ok(btn('left') && btn('right') && btn('left').getClientRects().length && btn('right').getClientRects().length, 'both in the top bar, at every width');
      assert.equal(shell.el.getAttribute('data-right'), narrowRight ? 'closed' : 'open', 'initial right');
      assert.equal(shell.el.getAttribute('data-left'), narrowLeft ? 'closed' : 'open', 'initial left');
      assert.equal(pressed('right'), narrowRight ? 'false' : 'true', 'the button says whether the panel shows');
      press('right');
      await wait(0);
      assert.equal(shell.el.getAttribute('data-right'), narrowRight ? 'sheet' : 'closed', 'right after one press');
      assert.equal(pressed('right'), narrowRight ? 'true' : 'false');
      if (narrowRight) {
        shell.closeSheets();
        await wait(0);
        assert.equal(shell.el.getAttribute('data-right'), 'closed', 'sheet closed by the workspace');
        assert.equal(pressed('right'), 'false', 'and the button follows');
      } else {
        press('right');
        assert.equal(shell.el.getAttribute('data-right'), 'open', 'back');
      }
      press('left');
      assert.equal(shell.el.getAttribute('data-left'), narrowLeft ? 'sheet' : 'closed', 'left after one press');
      press('left');
      assert.equal(shell.el.getAttribute('data-left'), narrowLeft ? 'closed' : 'open', 'left back');
      shell.toggle('drawer');
      assert.equal(shell.el.getAttribute('data-drawer'), 'open');
      shell.toggle('drawer');
      assert.equal(shell.el.getAttribute('data-drawer'), 'closed');
      return narrowRight ? 'narrow window: sheets' : 'wide window: columns';
    } finally { root.remove(); }
  });

  test('shell: the tool row takes the bar of a view\'s frame, empties when the frame or the mode goes, and takes no room empty', async (assert) => {
    const viewBar = D.require('ui/view-bar');
    const { root, shell } = await startApp();
    try {
      await shell.activate('hantera');
      const row = root.querySelector('.dm-toolrow');
      assert.ok(row, 'the row at the bottom');
      assert.equal(row.getBoundingClientRect().height, 0, 'empty: no room');
      const target = document.createElement('div');
      const bar = viewBar.create({ actions: { zoomIn: () => {}, zoomOut: () => {}, fit: () => {} }, target });
      const frame = viewBar.frame({ head: viewBar.head({ icon: 'box', title: 'Prov' }), body: target, bar, attrs: { 'data-test-frame': '' } });
      shell.slots.center.append(frame);
      assert.ok(row.contains(bar), 'the frame handed its bar to the row');
      assert.ok(!frame.contains(bar), 'not under the view');
      assert.ok(row.getBoundingClientRect().height > 0, 'the row takes room with a bar');
      assert.ok(Math.abs(row.getBoundingClientRect().width - shell.el.getBoundingClientRect().width) < 2, 'in the full width');
      assert.equal(shell.toolRow.owner(), bar);
      bar.hidden = true;
      assert.equal(row.getBoundingClientRect().height, 0, 'a hidden bar: no room');
      bar.hidden = false;
      // Keys in the view still reach the bar.
      let fits = 0;
      bar.actions = { zoomIn: () => {}, fit: () => { fits++; } };
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true }));
      assert.equal(fits, 1, 'the view\'s keys after the move');
      frame.remove();
      await wait(0);
      assert.equal(shell.toolRow.owner(), null, 'the frame gone: the row empty');
      assert.ok(!bar.isConnected, 'the bar gone with it');
      // A mode's leaving empties the row.
      const bar2 = viewBar.create({ actions: { fit: () => {} } });
      shell.slots.center.append(viewBar.frame({ head: viewBar.head({ icon: 'box', title: 'Prov 2' }), body: document.createElement('div'), bar: bar2 }));
      assert.equal(shell.toolRow.owner(), bar2, 'a second frame');
      await shell.activate('soka');
      assert.equal(shell.toolRow.owner(), null, 'another mode: empty');
      // A frame outside the shell keeps its bar.
      const loose = viewBar.create({ actions: { fit: () => {} } });
      const looseFrame = viewBar.frame({ head: viewBar.head({ icon: 'box', title: 'Lös' }), body: document.createElement('div'), bar: loose });
      document.body.append(looseFrame);
      assert.ok(looseFrame.contains(loose), 'no shell: under the view');
      looseFrame.remove();
      return 'ok';
    } finally { root.remove(); }
  });

  test('shell: the tool row detaches, moves with the grip\'s keys, docks back, is remembered, stays in the window and never floats when narrow', async (assert) => {
    const toolRow = D.require('ui/tool-row');
    const KEY = 'tests.toolrow';
    localStorage.removeItem(KEY);
    const fakeMedia = () => { const l = new Set(); return { matches: false, addEventListener: (_n, f) => l.add(f), removeEventListener: (_n, f) => l.delete(f), fire() { for (const f of l) f(); } }; };
    const media = fakeMedia();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const rows = [];
    const make = (m) => { const r = toolRow.create({ key: KEY, media: m }); rows.push(r); host.appendChild(r.el); return r; };
    try {
      const row = make(media);
      const content = document.createElement('div');
      content.textContent = 'verktyg';
      row.set(content);
      const grip = /** @type {any} */ (row.el.querySelector('[data-toolrow-grip]'));
      assert.ok(grip.btn.getAttribute('aria-label') === t('toolrow.grip') && grip.btn.getAttribute('data-tip'), 'the grip has a name and a tip');
      assert.ok(!row.floating(), 'docked at first');
      grip.btn.click();
      assert.ok(row.floating(), 'Enter or a click on the grip detaches it');
      const r0 = row.el.getBoundingClientRect();
      assert.ok(r0.left >= 0 && r0.top >= 0 && r0.right <= innerWidth && r0.bottom <= innerHeight, 'inside the window');
      const p0 = row.position();
      grip.btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      grip.btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true, cancelable: true }));
      const p1 = row.position();
      assert.equal(p1.x, p0.x - 16, 'an arrow moves 16 px');
      assert.equal(p1.y, p0.y - 64, 'Shift and an arrow 64 px');
      assert.equal(Math.round(row.el.getBoundingClientRect().left), p1.x, 'where it is drawn');
      // Remembered: a new row with the same key floats where this one was.
      const again = make(media);
      again.set(document.createElement('span'));
      again.place();
      assert.ok(again.floating(), 'floating after a new start');
      assert.deepEqual(again.position(), p1, 'at the same place');
      again.el.remove();
      // Kept inside the window, also when it changes size.
      row.move(100000, 100000);
      let r = row.el.getBoundingClientRect();
      assert.ok(r.right <= innerWidth && r.bottom <= innerHeight, 'not beyond the window: ' + JSON.stringify(row.position()));
      window.dispatchEvent(new Event('resize'));
      r = row.el.getBoundingClientRect();
      assert.ok(r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, 'after a resize');
      // Docka puts it back, and that is remembered too.
      /** @type {any} */ (row.el.querySelector('[data-toolrow-dock]')).btn.click();
      assert.ok(!row.floating(), 'docked by Docka');
      assert.equal(JSON.parse(localStorage.getItem(KEY)).floating, false, 'remembered');
      // Under 760 px it never floats: a narrow window docks it, and a wide one lets it float again.
      row.float();
      assert.ok(row.floating());
      media.matches = true; media.fire();
      assert.ok(!row.floating(), 'narrow: docked');
      assert.equal(row.float(), false, 'and it cannot float');
      grip.btn.click();
      assert.ok(!row.floating(), 'not by the grip either');
      media.matches = false; media.fire();
      assert.ok(row.floating(), 'wide again: floating as wanted');
      row.dock();
      return 'ok';
    } finally { for (const r of rows) r.destroy(); host.remove(); localStorage.removeItem(KEY); }
  });

  test('shell: the splitters resize the panels with keyboard and pointer, remember the width and reset on double click', async (assert) => {
    const idb = D.require('platform/storage/idb');
    const { root, shell } = await startApp();
    try {
      const left = /** @type {any} */ (root.querySelector('dm-splitter[for="left"]'));
      assert.ok(left && left.getAttribute('role') === 'separator', 'left splitter is a separator');
      const before = left.current();
      left.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      assert.equal(left.current(), before + 16, 'arrow widens by 16');
      left.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
      assert.equal(left.current(), before + 80, 'shift arrow widens by 64');
      await wait(60);
      assert.equal(await idb.getSetting('ui.panel.left', null), before + 80, 'width persisted');
      left.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      assert.equal(left.current(), 560, 'End goes to the maximum');
      left.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      assert.equal(left.current(), 200, 'Home goes to the minimum');
      // Pointer drag: the width follows the pointer relative to the shell's left edge.
      const rect = shell.el.getBoundingClientRect();
      left.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientX: rect.left + 200, bubbles: true }));
      left.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: rect.left + 333, bubbles: true }));
      left.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: rect.left + 333, bubbles: true }));
      assert.equal(left.current(), 333, 'dragged to 333');
      left.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      assert.equal(shell.el.style.getPropertyValue('--dm-panel-w'), '', 'reset removes the override');
      await wait(60);
      assert.equal(await idb.getSetting('ui.panel.left', null), null, 'setting removed');
      const right = /** @type {any} */ (root.querySelector('dm-splitter[for="right"]'));
      const rightBefore = right.current();
      right.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      assert.equal(right.current(), rightBefore + 16, 'the inspector grows towards the left');
      right.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      return 'ok';
    } finally { root.remove(); await idb.deleteSetting('ui.panel.left').catch(() => {}); await idb.deleteSetting('ui.panel.right').catch(() => {}); }
  });
})();
