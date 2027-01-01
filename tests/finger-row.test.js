// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The row of what is chosen or in hand, for the finger (F878 a, ui/bearbeta/near-row, ui/finger), and that a swipe or a pinch never draws or moves anything.
 * It runs at the page's own width: 390, 768 and 1 200 px with a touch screen on GitHub ([touch]), and with a mouse in a wide window, where a finger is told.
 * Every finger here is a made one: no real touch screen has been tried. What is counted is written to the log as `RAD | …`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (/** @type {string} */ key) => D.require('ui/i18n').t(key);
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const seen = (/** @type {any} */ el) => !!el && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
  const boxes = (/** @type {any} */ row) => Array.from(row.querySelectorAll('button')).filter(seen).map((b) => ({ name: b.getAttribute('aria-label') || String(b.textContent).trim(), r: b.getBoundingClientRect() }));

  test('the row of what is chosen: at 390, 768 and 1200 px every tool is in sight or in Fler alternativ, 44 px with room between, words where there is room, and nothing to scroll sideways (F878 a)', async (assert) => {
    await D.ensure(['draw']); const { button } = D.require('ui/basic'); const got = /** @type {any} */ ({});
    const names = { shape: 'Redigera form', ends: 'Ändpunkter', split: 'Dela', flip: 'Vänd', extend: 'Förläng', move: 'Flytta', copy: 'Kopiera', delete: 'Ta bort' };
    for (const width of [390, 768, 1200]) {
      const box = document.createElement('div'); box.style.cssText = `position:fixed; left:0; top:0; width:${width}px; z-index:9000;`; document.body.appendChild(box);
      const row = D.require('ui/bearbeta/near-row').create({ changed: () => {} }); box.appendChild(row.el);
      try {
        const make = (/** @type {string} */ id) => button({ label: /** @type {any} */ (names)[id], icon: 'move', size: 'sm', variant: 'ghost', 'data-model-own-tool': id });
        row.show({ label: 'Väggens verktyg', mark: 'chosen', first: [button({ label: 'Avmarkera', icon: 'x', size: 'sm', variant: 'ghost' })], tools: Object.keys(names).map(make), rest: () => [{ id: 'rotate', label: 'Vrid' }] });
        await wait(80); row.fit(); const all = boxes(row.el); const right = row.el.getBoundingClientRect().right;
        assert.ok(row.el.scrollWidth <= row.el.clientWidth + 1, `${width}: nothing to scroll`); assert.ok(all.every((x) => x.r.width >= 43.5 && x.r.height >= 43.5 && x.r.right <= right + 0.5), `${width}: 44 px and inside: ${JSON.stringify(all)}`);
        for (let i = 1; i < all.length; i++) assert.ok(all[i].r.left - all[i - 1].r.right >= 7.5, `${width}: room between ${all[i - 1].name} and ${all[i].name}`);
        const shown = all.map((x) => x.name); const more = /** @type {any} */ (row.el.querySelector('[data-near-more]')); const folded = more.items().filter((/** @type {any} */ x) => !x.separator).map((/** @type {any} */ x) => x.label);
        assert.equal(shown[0], 'Avmarkera', 'the way out first'); assert.equal(shown[shown.length - 1], t('common.more'), 'Fler alternativ last');
        for (const name of Object.values(names)) assert.ok(shown.includes(name) !== folded.includes(name), `${width}: ${name} in sight or in the menu, once`);
        assert.ok(['Flytta', 'Kopiera', 'Ta bort'].every((x) => shown.includes(x)) && folded.includes('Vrid'), `${width}: what is used most stays: ${shown}`);
        got[width] = shown.length; if (width >= 768) assert.equal(folded.join(), 'Vrid', `${width}: all of them in sight`);
        assert.equal(!!row.el.querySelector('[data-model-own-tool="split"] .dm-btn-label:not([hidden])'), width === 1200, `${width}: words where there is room`);
        row.show(null); assert.ok(!seen(row.el), 'gone with the choice');
      } finally { row.destroy(); box.remove(); }
    }
    return JSON.stringify(got);
  });

  test('a tool\'s fields in one row: the type and the numbers in the fields\' order, folded for each tool anew, opened by what is wrong (R3)', async (assert) => {
    await D.ensure(['draw']); const basic = D.require('ui/basic'); const { h } = D.require('ui/base'); const fold = D.require('ui/bearbeta/tool-fold').create({ changed: () => {} });
    const type = basic.select('Typ', [{ value: '', label: 'Ingen typ' }, { value: 'a', label: 'Yttervägg 300' }], 'a', () => {}, { 'data-model-tools-type': '' }); const high = h('dm-input', { label: 'Höjd (m)', inputmode: 'decimal', value: '3' }); const way = basic.select('Hörn', [{ value: '', label: 'Automatiskt' }], '', () => {});
    const fields = h('div', null, h('div', { 'data-model-tools-fields': 'wall' }, type, high, way, h('dm-input', { label: 'Lutning (°)', inputmode: 'decimal', value: '' }))); const box = document.createElement('div'); document.body.append(box);
    try {
      box.append(fold.show(h('h4', { text: 'Ny vägg' }), 'wall', fields)); const el = box.querySelector('details'); const said = () => el.querySelector('[data-model-tools-values]').textContent; fold.sync();
      assert.ok(!el.open && el.contains(fields)); assert.equal(said(), 'Yttervägg 300 · Höjd 3 m'); high.value = '2,5'; high.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(said(), 'Yttervägg 300 · Höjd 2,5 m');
      el.open = true; fold.show(null, 'wall', fields); assert.ok(el.open, 'the same tool drawn anew stays open'); fold.show(null, 'roof', fields); assert.ok(!el.open, 'another starts folded');
      el.open = true; fold.off(); fold.show(null, 'roof', fields); assert.ok(!el.open, 'and the same one taken again'); high.error = 'Skriv ett tal'; fold.show(null, 'stair', fields); assert.ok(el.open, 'what is wrong is seen');
    } finally { fold.destroy(); box.remove(); }
  });

  test('what points: a finger, a mouse or the device\'s own, told of when the press is over', async (assert) => {
    const finger = D.require('ui/finger'); const at = (/** @type {string} */ type, /** @type {string} */ pointerType) => window.dispatchEvent(new PointerEvent(type, { pointerType, pointerId: 3, isPrimary: true })); let n = 0; const off = finger.listen(() => { n++; });
    try {
      finger.set('mouse'); n = 0; at('pointerdown', 'touch'); await wait(500); assert.deepEqual([finger.on(), n], [false, 0], 'nothing moves under a finger that is down');
      at('pointerup', 'touch'); assert.equal(n, 0); await wait(500); assert.deepEqual([finger.on(), n], [true, 1]);
      at('pointerdown', 'pen'); at('pointerup', 'pen'); await wait(450); assert.deepEqual([finger.on(), n], [true, 1], 'a pen changes nothing');
      at('pointerdown', 'mouse'); at('pointerup', 'mouse'); await wait(450); assert.deepEqual([finger.on(), n], [false, 2]);
    } finally { off(); finger.set(''); }
  });

  const down = Element.prototype.setPointerCapture; const up = Element.prototype.releasePointerCapture; let next = 60; let lastTap = 0;
  function loose() {
    Element.prototype.setPointerCapture = function (id) { try { down.call(this, id); } catch (_e) { /* a made pointer */ } }; Element.prototype.releasePointerCapture = function (id) { try { up.call(this, id); } catch (_e) { /* a made pointer */ } };
  }
  const send = (/** @type {any} */ el, /** @type {string} */ type, /** @type {number[]} */ p, /** @type {number} */ id, first = true) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, pointerId: id, pointerType: 'touch', isPrimary: first,
    button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, width: 24, height: 24, clientX: p[0], clientY: p[1] }));
  const under = (/** @type {number[]} */ p) => /** @type {any} */ (document.elementFromPoint(p[0], p[1]) || document.body);
  async function tap(/** @type {number[]} */ p) {
    const left = 400 - (performance.now() - lastTap); if (left > 0) await wait(left);
    const el = under(p); const id = next++; send(el, 'pointerdown', p, id); send(el, 'pointerup', p, id); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: p[0], clientY: p[1] })); lastTap = performance.now(); await wait(120);
  }
  async function swipe(/** @type {number[]} */ a, /** @type {number[]} */ b) {
    const el = under(a); const id = next++; send(el, 'pointerdown', a, id); await wait(20);
    for (let k = 1; k <= 6; k++) { send(el, 'pointermove', [a[0] + (b[0] - a[0]) * k / 6, a[1] + (b[1] - a[1]) * k / 6], id); await wait(20); } send(el, 'pointerup', b, id); lastTap = performance.now(); await wait(200);
  }
  /** Two fingers, the first at `a`, the second at `b`, both moved by `d` away from each other. */
  async function pinch(/** @type {number[]} */ a, /** @type {number[]} */ b, d = 40) {
    const one = next++; const two = next++; const el = under(a); send(el, 'pointerdown', a, one); await wait(30); send(el, 'pointermove', [a[0] - 14, a[1]], one); await wait(20); const other = under(b); send(other, 'pointerdown', b, two, false); await wait(20);
    for (let k = 1; k <= 5; k++) { send(el, 'pointermove', [a[0] - 14 - d * k / 5, a[1]], one); send(other, 'pointermove', [b[0] + d * k / 5, b[1]], two, false); await wait(20); }
    send(other, 'pointerup', [b[0] + d, b[1]], two, false); await wait(20); send(el, 'pointerup', [a[0] - 14 - d, a[1]], one); lastTap = performance.now(); await wait(250);
  }

  test('Rita with a finger at the page\'s own width: a wall chosen has its tools and Ångra in sight, a tool in hand its way out, no swipe or pinch draws or moves anything, and a mouse in a wide window has the row it had (F878 a)', async (assert) => {
    await D.ensure(['ai', 'kontrollera', 'draw', 'bearbeta']); const datasets = D.require('data/datasets'); const finger = D.require('ui/finger'); let id = null;
    const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const end = performance.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (performance.now() > end) throw new Error('waited for ' + what); await wait(40); } };
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; inset:0; z-index:9000; background:white;'; document.body.appendChild(root); loose();
    const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const press = async (/** @type {any} */ el) => { const r = el.getBoundingClientRect(); const p = [r.left + r.width / 2, r.top + r.height / 2]; assert.ok(el.contains(under(p)), `${el.getAttribute('aria-label') || el.textContent} is reached`); await tap(p); };
    const steps = () => { const el = q('dm-collapsible[data-model-inspector-section="changes"]'); return el ? Number(String(el.getAttribute('count') || '0').replace(/\D/g, '')) : 0; };
    const near = () => { const el = q('[data-near-row]'); return el && seen(el) ? el : null; }; const bar = () => q('.dm-toolrow'); const own = (/** @type {string} */ name) => { const b = near() && near().querySelector(`[data-model-own-tool="${name}"] button`); return seen(b) ? b : null; };
    try {
      history.replaceState(null, '', location.pathname + location.search); finger.set('touch');
      const shell = await D.require('app').start(root); id = (await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile(), { format: 'model' }, null, 'Fingrarnas rad')).id;
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'the model in the store'); shell.store.set({ selectedId: id }); shell.activate('rita');
      await waitFor(() => q('[data-model-tools-group="build"]'), 60000, 'Lägg till'); for (const side of ['left', 'right']) if (/sheet|open/.test(q('.dm-shell').getAttribute('data-' + side) || '') && innerWidth < 1100) { const b = q(`.dm-${side} .dm-sheet-close button`); if (b) b.click(); }
      const box3 = () => { for (const el of root.querySelectorAll('.dm-center *')) if (/** @type {any} */ (el)._dmModel && seen(el)) return /** @type {any} */ (el); return null; }; await waitFor(box3, 60000, 'the 3D view'); await wait(600);

      // Markera med rektangel in 3D: two fingers mark nothing.
      const cube = box3(); const c = cube.getBoundingClientRect(); const mid = [c.left + c.width / 2, c.top + c.height / 2]; const marked = () => cube._dmModel.marked().length;
      q('.dm-toolrow [data-view-tool="selectBox"] button').click(); await wait(100); await pinch([mid[0] - 60, mid[1] - 40], [mid[0] + 60, mid[1] + 60]);
      assert.deepEqual([marked(), root.querySelectorAll('[data-model-dragbox]').length], [0, 0], 'a pinch with the rectangle on marks nothing'); q('.dm-toolrow [data-view-tool="select"] button').click(); await wait(100);

      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const planEl = () => q('[data-model-plan] .dm-model-plan-map'); await waitFor(() => planEl() && planEl()._dmStorey && seen(planEl()), 30000, 'the plan'); await wait(900);
      const view = () => planEl()._dmStorey; const at = (/** @type {number[]} */ p) => { const px = view().pixelOf(p); const r = planEl().getBoundingClientRect(); return [r.left + px[0], r.top + px[1]]; };
      const spread = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

      // A wall chosen: the row comes, the plan stands, and all that was two presses away is one.
      assert.equal(near(), null, 'no row before anything is chosen'); const was = at([4, 3]); await tap(at([4, 0.1])); await waitFor(near, 8000, 'the row of the wall'); await wait(300);
      assert.ok(spread(at([4, 3]), was) < 1.5, `the plan stands under the finger: ${was} → ${at([4, 3])}`); assert.equal(near().getAttribute('data-near-row'), 'chosen');
      const r = near().getBoundingClientRect(); const tools = bar().getBoundingClientRect(); assert.ok(Math.abs(r.bottom - tools.top) < 2 && r.top > innerHeight * 0.7, `just over the tool row, at the window's foot: ${r.top}–${r.bottom}, ${tools.top}`);
      const undo = () => { const b = bar().querySelector('[data-model-tools-undo] button'); return seen(b) ? b : null; };
      assert.ok(undo() && ['move', 'copy', 'delete', 'split'].every(own), 'Ångra, Flytta, Kopiera, Ta bort and Dela in sight: ' + boxes(near()).map((x) => x.name)); assert.ok(near().querySelector('[data-near-more]').items().length > 5, 'the rest in Fler alternativ');
      for (const x of boxes(near()).concat(boxes(bar()))) assert.ok(x.r.right <= innerWidth + 0.5 && x.r.left >= -0.5, `${x.name} inside the window`);
      if (matchMedia('(max-width: 1099px), (any-pointer: coarse)').matches) for (const x of boxes(near()).concat(boxes(bar()))) assert.ok(x.r.width >= 43.5 && x.r.height >= 43.5, `${x.name}: ${x.r.width}×${x.r.height}`);
      console.log(`DATASPATIUM-LOG: RAD | ${innerWidth} px, en vägg vald | knappar framme ${boxes(near()).length} + ${boxes(bar()).length}, höjd ${Math.round(r.height)} + ${Math.round(tools.height)} px`);

      // On the row itself a swipe is nobody's: neither the plan nor a tool.
      const held = String(view().map.getView().getCenter()); await swipe([r.left + r.width * 0.75, r.top + r.height / 2], [r.left + 30, r.top + r.height / 2]); assert.deepEqual([String(view().map.getView().getCenter()), steps()], [held, 0], 'a swipe over the row does nothing');

      // One finger moves the plan; two that begin on the wall's end move it too, and never the wall.
      const centre = view().map.getView().getCenter().slice(); await swipe(at([4, 3]), [at([4, 3])[0] + 40, at([4, 3])[1] + 20]); assert.ok(spread(view().map.getView().getCenter(), centre) > 0.1 && steps() === 0 && near(), 'the plan moved, the wall is chosen still');
      const one = view().marked()[0]; const end = view().axisOf(one)[0]; const p = at(end); await pinch(p, [p[0] + 130, p[1] - 90], 20); await wait(300);
      assert.deepEqual([steps(), q('[data-model-tools-card]') ? q('[data-model-tools-card]').getAttribute('data-model-tools-card') : 'none'], [0, 'none'], 'a pinch that begins on the wall\'s end moves no wall and leaves no tool in hand');

      // A tool in hand: its way out with its word, Klar when something is begun, Ångra beside, and a pinch between two points gives none.
      const wall = q('[data-model-tools-group="build"]').items().find((/** @type {any} */ x) => x.id === 'wall'); wall.onSelect(); await waitFor(() => near() && near().getAttribute('data-near-row') === 'tool', 5000, 'the tool\'s row'); await wait(500);
      const out = () => near().querySelector('[data-near-out] button'); assert.equal(out().textContent.trim(), t('model.near.leave'), 'said in a word'); assert.ok(undo(), 'Ångra in sight'); if (view().fit) { view().fit(); await wait(400); }
      console.log(`DATASPATIUM-LOG: RAD | ${innerWidth} px, Vägg i handen | knappar framme ${boxes(near()).length} + ${boxes(bar()).length}, planen ${Math.round(planEl().getBoundingClientRect().height)} px`);
      // On a phone the wall's fields are one row with their measures until Ändra is pressed, and the plan keeps the height (R3).
      const folded = q('[data-model-tools-fold]'); assert.equal(!!folded, innerWidth < 760, 'folded on a phone alone');
      if (folded) {
        const plan = () => planEl().getBoundingClientRect().height; const before = plan(); const bar4 = folded.querySelector('summary'); const box4 = bar4.getBoundingClientRect(); const field = () => q('[data-model-tools-thickness] input'); const shown = () => (field().checkVisibility ? field().checkVisibility() : seen(field())); assert.ok(!folded.open && !shown() && box4.height >= 43.5 && box4.height < 64, `one row: ${box4.height} px`); const dock4 = folded.parentElement; assert.ok(dock4.scrollHeight <= dock4.clientHeight + 1, `nothing to scroll in the row: ${dock4.scrollHeight} in ${dock4.clientHeight}`);
        assert.ok(/Tjocklek 0,2 m · Höjd 3 m/.test(bar4.textContent) && bar4.textContent.includes(t('model.edit.new.wall')) && plan() > innerHeight * 0.45, `${bar4.textContent}, the plan ${Math.round(plan())} of ${innerHeight} px`);
        await press(bar4); await waitFor(shown, 3000, 'the fields'); field().value = '0,3'; field().dispatchEvent(new Event('input', { bubbles: true })); field().dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => /0,3 m/.test(bar4.textContent), 3000, 'the measure in the row');
        assert.ok(folded.isConnected && folded.open, 'open still'); await press(bar4); await waitFor(() => !shown(), 3000, 'folded again'); await wait(300); assert.ok(Math.abs(plan() - before) < 1.5, 'the plan as high as before'); if (view().fit) { view().fit(); await wait(400); }
      }
      const line = [[2, 1.4], [2, 3.1]]; const first = at(line[0]); await tap(first); await wait(200); assert.ok(near().querySelector('[data-model-tools-finish] button'), 'Klar'); const said = near().querySelector('.dm-model-hint'); if (said) assert.ok(said.offsetHeight <= near().offsetHeight + 1, `the line stays in its row: ${said.offsetHeight} of ${near().offsetHeight} px`); assert.ok(spread(at(line[0]), first) < 1.5, 'the plan stands at the first point');
      const m = planEl().getBoundingClientRect(); const y = m.top + m.height / 2; await pinch([m.left + m.width / 2 - 40, y], [m.left + m.width / 2 + 40, y], 10); await swipe([m.left + m.width / 2, y], [m.left + m.width / 2 + 30, y + 15]); assert.equal(steps(), 0, 'neither a pinch nor a swipe gives a point');
      await tap(at(line[1])); await waitFor(() => steps() === 1, 8000, 'the wall between the two taps'); await wait(300);
      // What waits for Godkänn lies over the plan's corner, not over the middle of it, where the next point is pressed.
      const strip = q('[data-model-waits]').getBoundingClientRect(); const over = document.elementFromPoint(at(line[1])[0], at(line[1])[1]); assert.ok(over && planEl().contains(over), `${innerWidth} px: under the finger lies ${over ? over.tagName + ' "' + String(over.textContent).trim().slice(0, 40) + '"' : 'nothing'}, the strip ${Math.round(strip.width)}×${Math.round(strip.height)} px of the plan's ${planEl().clientWidth}×${planEl().clientHeight}`);
      const low = Math.round(strip.bottom - planEl().getBoundingClientRect().top); if (innerWidth < 760) assert.ok(low <= planEl().clientHeight * 0.4, `${innerWidth} px: the strip ends ${low} px down in a plan ${planEl().clientHeight} px high`);
      await press(undo()); await waitFor(() => steps() === 0, 5000, 'taken back with one press');
      await press(out()); await waitFor(() => !near() || near().getAttribute('data-near-row') !== 'tool', 5000, 'the tool put down');

      // A tool from the wall's own: Avbryt goes back to the wall.
      if (view().fit) view().fit(); await wait(400); if (!near()) { await tap(at([4, 0.1])); await waitFor(near, 8000, 'the wall again'); await wait(300); }
      await press(own('move')); await waitFor(() => near() && near().getAttribute('data-near-row') === 'tool', 5000, 'Flytta in hand'); assert.equal(out().textContent.trim(), t('common.cancel')); await press(out()); await waitFor(() => own('delete'), 5000, 'back at the wall'); assert.equal(steps(), 0);

      // With a mouse in a wide window nothing has changed; in a narrow one the row stays.
      finger.set('mouse'); await wait(300);
      if (innerWidth >= 1100) { assert.equal(near(), null, 'no row for the mouse'); assert.ok(seen(bar().querySelector('[data-model-own-tool="delete"] button')) && seen(bar().querySelector('[data-model-tools-snapping] button')), 'the wall\'s tools in the tool row'); } else assert.ok(own('delete'), 'narrow, the row stays');
      finger.set('touch'); await wait(300); await press(near().querySelector('[data-near-out] button')); await waitFor(() => !near(), 5000, 'let go of'); return `${innerWidth} px`;
    } finally { Element.prototype.setPointerCapture = down; Element.prototype.releasePointerCapture = up; finger.set(''); root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 180000);
})();
