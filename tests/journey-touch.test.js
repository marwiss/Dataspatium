// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app with a finger (B-168): a tablet of 768 × 1024 whose pointer is coarse, and Dataspatium Mobil. Only taps, long presses,
 * drags and pinches where a finger would be, and names read on the buttons; modules are called only to read the outcome.
 *
 * The app's part needs a page narrower than 1 100 px with a coarse pointer (tools/run-tests.ps1 -Width 768 -Height 1024 -Touch) and is
 * skipped elsewhere (under 700 px only the skeleton and the object panel are tried, which is a sheet under 760 px), except when the address says ?touch=1: then such a page was meant. Mobil's part runs everywhere.
 * What a person would stumble on is written to the run's log as `RESA | <part> | NOTE <what>`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const a11y = D.require('tests/a11y');
  const t = (key, more) => D.require('ui/i18n').t(key, more);
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const j = { root: /** @type {any} */ (null), shell: /** @type {any} */ (null), id: '', part: '', notes: /** @type {string[]} */ ([]), made: /** @type {string[]} */ ([]), next: 40, lastTap: 0 };
  const log = (text) => console.log(`DATASPATIUM-LOG: RESA | ${j.part} | ${text}`.replace(/\s*\n\s*/g, ' ').slice(0, 900));
  const note = (text) => { const line = `${j.part} | ${text}`; if (!j.notes.includes(line)) { j.notes.push(line); log('NOTE ' + text); } };

  /** Whether this page is a tablet's; an error when the address says that it is meant to be. @param {boolean} [narrow] also under 760 px */
  function tablet(narrow = false) {
    const is = innerWidth < 1100 && matchMedia('(pointer: coarse)').matches;
    let meant = false; try { meant = new URLSearchParams(location.search).get('touch') === '1'; } catch (_e) { /* no address */ }
    if (!is && meant) throw new Error(`a page for a finger was meant: ${innerWidth} px wide, pointer coarse: ${matchMedia('(pointer: coarse)').matches}`);
    return is && (narrow || innerWidth >= 700);
  }
  const SKIPPED = 'skipped: needs a narrow page with a coarse pointer (tools/run-tests.ps1 -Width 768 -Height 1024 -Touch)';

  // ---- What a person sees --------------------------------------------------------------------------------------------
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const seen = (el) => { if (!el || !a11y.exposed(el)) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const topDialog = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open]')).pop() || null);
  const screen = () => { const d = topDialog(); return d ? [d, ...document.querySelectorAll('.dm-menu')] : [j.root, ...document.querySelectorAll('.dm-menu')]; };
  const PRESSED = 'button, a[href], summary, [role="button"], [role="tab"], [role="menuitem"]';
  const nameOf = (el) => squash(a11y.nameOf(el));
  async function until(fn, ms, what) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error(`waited ${Math.round(ms / 1000)} s for ${what}`); await wait(40); }
  }
  /** What can be pressed, by the name a person reads. @param {string} name @param {string} [where] @param {boolean} [start] @returns {any} */
  function find(name, where, start) {
    const from = where ? screen().flatMap((r) => [...(r.matches(where) ? [r] : []), ...r.querySelectorAll(where)]) : screen();
    const all = from.flatMap((r) => Array.from(r.querySelectorAll(PRESSED))).filter(seen);
    return all.find((el) => nameOf(el) === squash(name)) || (start ? all.find((el) => nameOf(el).startsWith(squash(name))) : null) || null;
  }

  // ---- What a finger does --------------------------------------------------------------------------------------------
  const send = (el, type, x, y, id, first = true) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: type !== 'pointercancel', composed: true, view: window, pointerId: id, pointerType: 'touch', isPrimary: first,
    button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0, width: 24, height: 24, clientX: x, clientY: y }));
  const under = (x, y) => document.elementFromPoint(x, y) || document.body;
  /**
   * A finger put down and lifted, with the click the browser makes of it. A second tap never comes within a double tap.
   * @param {number} x @param {number} y @param {number} [ms] how long it is held @param {(() => void)|null} [held] called before it is lifted
   */
  async function tap(x, y, ms = 0, held = null) {
    const left = 350 - (performance.now() - j.lastTap); if (left > 0) await wait(left);
    const el = under(x, y); const id = j.next++;
    send(el, 'pointerover', x, y, id); send(el, 'pointerdown', x, y, id);
    if (ms) await wait(ms);
    if (held) held();
    // A finger is never quite still.
    send(el, 'pointermove', x + 3, y + 2, id); send(el, 'pointerup', x + 3, y + 2, id); send(el, 'pointerout', x + 3, y + 2, id);
    const focus = /** @type {any} */ (el.closest('button, a[href], input, select, textarea, [tabindex]'));
    if (focus) focus.focus({ preventScroll: true });
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: x, clientY: y }));
    j.lastTap = performance.now();
    await wait(60);
  }
  /** One finger along points. @param {number[][]} points */
  async function drag(points) {
    const id = j.next++; const el = under(points[0][0], points[0][1]);
    send(el, 'pointerdown', points[0][0], points[0][1], id); await wait(20);
    for (let i = 1; i < points.length; i++) for (let k = 1; k <= 4; k++) { send(el, 'pointermove', points[i - 1][0] + (points[i][0] - points[i - 1][0]) * k / 4, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * k / 4, id); await wait(20); }
    const last = points[points.length - 1]; send(el, 'pointerup', last[0], last[1], id); j.lastTap = performance.now(); await wait(80);
  }
  /** Two fingers either side of a point, moved from one distance to another. */
  async function pinch(x, y, from, to) {
    const a = j.next++; const b = j.next++; const el = under(x, y);
    send(el, 'pointerdown', x - from, y, a); await wait(20); send(el, 'pointerdown', x + from, y, b, false); await wait(20);
    for (let k = 1; k <= 6; k++) { const d = from + (to - from) * k / 6; send(el, 'pointermove', x - d, y, a); send(el, 'pointermove', x + d, y, b, false); await wait(25); }
    send(el, 'pointerup', x + to, y, b, false); await wait(20); send(el, 'pointerup', x - to, y, a); j.lastTap = performance.now(); await wait(150);
  }
  /** The middle of an element, scrolled into view; an error when something else lies there. @param {any} el */
  async function reach(el) {
    const middle = () => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const hit = () => { const m = middle(); const top = document.elementFromPoint(m.x, m.y); return !!top && (el.contains(top) || !!(el.closest('label') && el.closest('label').contains(top))); };
    if (!hit()) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); await wait(30); }
    await until(hit, 8000, `"${nameOf(el)}" to be reached by a finger (${(() => { const m = middle(); const top = document.elementFromPoint(m.x, m.y); return top ? 'under ' + (top.getAttribute('class') || top.tagName) : 'outside the window'; })()})`);
    return middle();
  }
  async function press(el) {
    if (el.disabled) throw new Error(`"${nameOf(el)}" is off: ${el.getAttribute('data-tip') || 'without a reason'}`);
    const m = await reach(el); await tap(m.x, m.y);
  }
  async function click(name, where, start, ms = 15000) {
    const el = await until(() => { const x = find(name, where, start); return x && !x.disabled ? x : null; }, ms, `"${name}"`).catch((err) => {
      throw new Error(`${err.message}; there is: ${Array.from(new Set(screen().flatMap((r) => Array.from(r.querySelectorAll(PRESSED))).filter(seen).map((x) => nameOf(x).slice(0, 40)))).slice(0, 60).join(' | ')}`);
    });
    await press(el);
  }
  /** The tool row, and the row of what is chosen or in hand over it. */ const ROWS = '.dm-toolrow, .dm-near-row';
  /** A tool of the tool row, or behind Fler alternativ when the row is short. */
  async function rowTool(name) {
    if (find(name, ROWS)) { await click(name, ROWS); return; }
    log(`"${name}" is in Fler alternativ`); await click(t('common.more'), '.dm-toolrow'); await click(name, '.dm-menu', true);
  }
  async function menu(button, item) {
    await rowTool(button);
    const rows = () => Array.from(document.querySelectorAll('.dm-menu [data-menu-item]'));
    const label = (el) => squash((el.querySelector('.dm-menu-label') || el).textContent);
    await press(await until(() => rows().find((el) => label(el) === item), 8000, `"${item}" in "${button}"`));
  }

  /** The controls in a part of the page a finger does not hit: under 44 px. A table's own rows keep their height. */
  const small = (root, sel) => Array.from(root.querySelectorAll(sel)).filter((el) => seen(el) && !el.closest('dm-table, table, .dm-viewcube-stage')).map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.height < 43.5 || r.width < 43.5).map(({ el, r }) => `${nameOf(el).slice(0, 40) || el.className} ${Math.round(r.width)}×${Math.round(r.height)}`);
  const inside = (sel) => Array.from(j.root.querySelectorAll(sel));
  const crosses = (a, b) => { const p = a.getBoundingClientRect(); const q = b.getBoundingClientRect(); return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1; };
  /** What every view must keep: nothing sideways, the skeleton's targets for a finger; the rest is noted. */
  function look(where) {
    if (document.documentElement.scrollWidth > innerWidth + 1) note(`${where}: the page scrolls sideways (${document.documentElement.scrollWidth} px)`);
    const few = small(j.root, '.dm-topbar-right button, .dm-toolrow button, .dm-near-row button').concat(inside('nav.dm-modes button').filter((el) => seen(el) && Math.min(el.getBoundingClientRect().height, el.getBoundingClientRect().width) < 43.5).map(nameOf));
    if (few.length) throw new Error(`under 44 px in ${where}: ${few.join(', ')}`);
    const hint = inside('.dm-model-hint, .dm-view-hint').filter(seen);
    for (const el of inside('.dm-ol .ol-scale-line, .dm-ol .ol-attribution').filter(seen)) if (hint.some((x) => crosses(x, el))) throw new Error(`the hint line covers the map's ${el.className} in ${where}`);
    const rest = small(j.root, 'button, select, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), summary, [role="tab"]');
    if (rest.length) note(`${where}: under 44 px: ${rest.join(', ')}`);
  }
  /** A part's steps: each failing one is kept, and the part goes on unless the step is needed for the rest. */
  function part(name) {
    j.part = name; const failed = [];
    const end = () => { if (failed.length) throw new Error(`${failed.length} step(s): ${failed.join(' ;; ').slice(0, 2500)}`); };
    return { end, async step(what, fn, needed = false) {
      const t0 = performance.now();
      try { await fn(); log(`${what}: ok, ${Math.round(performance.now() - t0)} ms`); } catch (err) {
        failed.push(`${what}: ${(err && err.message) || err}`); log(`${what}: FAILED ${failed[failed.length - 1]}`);
        for (let i = 0; i < 3 && topDialog(); i++) topDialog().close();
        if (needed) end();
      }
    } };
  }
  const mode = (id) => click(t('mode.' + id), 'nav.dm-modes', true);
  // A made pointer cannot be captured; the browser captures a finger by itself.
  const capture = Element.prototype.setPointerCapture; const release = Element.prototype.releasePointerCapture;
  function loose() {
    Element.prototype.setPointerCapture = function (id) { try { capture.call(this, id); } catch (_e) { /* a made pointer */ } };
    Element.prototype.releasePointerCapture = function (id) { try { release.call(this, id); } catch (_e) { /* a made pointer */ } };
  }
  function tight() { Element.prototype.setPointerCapture = capture; Element.prototype.releasePointerCapture = release; }
  async function start() {
    if (j.root) return;
    loose();
    history.replaceState(null, '', location.pathname + location.search);
    j.root = document.createElement('div'); j.root.style.cssText = 'position:fixed; inset:0; z-index:1; background:white;';
    document.body.appendChild(j.root);
    j.shell = await D.require('app').start(j.root);
    const text = D.require('tests/house-fixture').house().text;
    const ds = await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Fingrarnas hus');
    j.id = ds.id; j.made.push(ds.id);
    await until(() => j.shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
    j.shell.store.set({ selectedId: ds.id });
  }
  const state = (side) => j.root.querySelector('.dm-shell').getAttribute('data-' + side);

  test('touch 1: the modes at a tablet\'s size, 44 px for the finger, and the inspector as a sheet', async () => {
    if (!tablet(true)) return SKIPPED;
    await start();
    const p = part('1 skelettet');
    for (const id of ['inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela']) {
      await p.step(t('mode.' + id), async () => { await mode(id); await until(() => j.shell.store.get().mode === id, 20000, 'the mode'); await wait(400); look(t('mode.' + id)); });
    }
    await p.step('egenskapspanelen', async () => {
      await mode('hantera');
      const right = /** @type {any} */ (j.root.querySelector('.dm-right')); const open = () => state('right') === 'sheet';
      if (open()) throw new Error('the sheet is open from the start');
      await click(t('shell.toggle.right'), '.dm-topbar'); await until(open, 3000, 'the sheet'); await wait(400);
      if (right.getBoundingClientRect().right > innerWidth + 1) throw new Error('the sheet goes outside the window');
      look('egenskapspanelen');
      await click(t('shell.sheet.close'), '.dm-right'); await until(() => !open(), 3000, 'closed by its button');
      await click(t('shell.toggle.right'), '.dm-topbar'); await until(open, 3000, 'the sheet again'); await wait(400);
      const c = j.root.querySelector('.dm-center').getBoundingClientRect();
      await tap(c.left + 10, c.bottom - 10); await until(() => !open(), 3000, 'closed by a tap beside it');
      await click(t('shell.toggle.right'), '.dm-topbar'); await until(open, 3000, 'the sheet once more');
      history.back(); await until(() => !open(), 3000, 'closed by Back');
      if (j.shell.store.get().mode !== 'hantera') throw new Error('Back changed the mode');
    });
    await p.step('objektpanelen', async () => {
      const was = state('left');
      await click(t('shell.toggle.left'), '.dm-topbar'); await until(() => state('left') !== was, 3000, 'the object panel turned');
      await click(t('shell.toggle.left'), '.dm-topbar'); await until(() => state('left') === was, 3000, 'and back');
    });
    p.end();
    return 'ok';
  }, 180000);

  test('touch: under 760 px the object panel is a sheet: its button, a tap beside it, Back and a choice in it close it, folding a group does not', async (assert) => {
    if (!tablet(true) || innerWidth >= 760) return 'skipped: needs a page narrower than 760 px with a coarse pointer (tools/run-tests.ps1 -Width 600 -Height 1024 -Touch)';
    await start();
    const p = part('objektpanelen smalt');
    const left = /** @type {any} */ (j.root.querySelector('.dm-left')); const open = () => state('left') === 'sheet';
    const show = async () => { await click(t('shell.toggle.left'), '.dm-topbar'); await until(open, 3000, 'the sheet'); await wait(400); };
    const shut = (how) => until(() => state('left') === 'closed', 3000, 'closed by ' + how);
    const row = (sel, what) => until(() => Array.from(left.querySelectorAll(sel)).find(seen), 10000, what);
    await mode('hantera'); await wait(300);
    if (open()) { await click(t('shell.sheet.close'), '.dm-left'); await shut('its button'); }
    await p.step('öppna', async () => {
      await show(); const r = left.getBoundingClientRect();
      assert.ok(r.left >= -1 && r.right < innerWidth - 40, `inside the window, with the workspace beside it: ${Math.round(r.left)}–${Math.round(r.right)}`);
      look('objektpanelen'); await click(t('shell.sheet.close'), '.dm-left'); await shut('its button');
    }, true);
    await p.step('bredvid', async () => {
      await show(); const chosen = j.shell.store.get().selectedId; const c = j.root.querySelector('.dm-center').getBoundingClientRect();
      await tap(c.right - 12, c.top + c.height / 2); await shut('a tap beside it');
      assert.deepEqual([j.shell.store.get().mode, j.shell.store.get().selectedId], ['hantera', chosen], 'and nothing else done');
    });
    await p.step('Bakåt', async () => { await show(); history.back(); await shut('Back'); assert.equal(j.shell.store.get().mode, 'hantera', 'the same mode'); });
    await p.step('välj en datamängd', async () => {
      const ds = await datasets.create({ name: 'Fingrarnas tabell', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] }); j.made.push(ds.id);
      await until(() => j.shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      await show(); await press(await row(`[data-key="d:${ds.id}"] [data-part="main"]`, 'the dataset in the tree'));
      await until(() => j.shell.store.get().selectedId === ds.id, 5000, 'chosen'); await shut('the choice');
      j.shell.store.set({ selectedId: j.id });
    });
    await p.step('källorna i Inhämta', async () => {
      await mode('inhamta'); await show(); look('källorna');
      const group = () => row('[data-key^="group:"] [data-part="main"][aria-expanded]', 'a group'); const was = (await group()).getAttribute('aria-expanded');
      await press(await group()); await until(async () => (await group()).getAttribute('aria-expanded') !== was, 3000, 'the group folded or unfolded'); assert.ok(open(), 'the sheet stays');
      if (was === 'true') { await press(await group()); await until(async () => (await group()).getAttribute('aria-expanded') === 'true', 3000, 'unfolded'); }
      await press(await row('[data-tree-row]:not([data-key^="group:"]):not([data-key="added:none"]) [data-part="main"]', 'a source')); await shut('the source chosen');
    });
    await p.step('båda panelerna', async () => {
      await show(); await click(t('shell.toggle.right'), '.dm-topbar'); await wait(400);
      assert.deepEqual([state('left'), state('right')], ['closed', 'sheet'], 'the inspector in the object panel\'s place');
      await show(); assert.deepEqual([state('left'), state('right')], ['sheet', 'closed'], 'and the other way');
      const before = JSON.stringify(history.state); history.back();
      try { await until(() => state('left') !== 'sheet' && state('right') !== 'sheet', 3000, 'closed by Back'); } catch (err) {
        // What tells a step the browser never took from one the app did not answer (P-3283).
        throw new Error(`${err.message}: ${state('left')}/${state('right')}, ${before} to ${JSON.stringify(history.state)}, guard ${j.shell.onGuard}, ${document.querySelectorAll('dialog[open]').length} dialogs, ${location.hash}`);
      }
    });
    p.end();
    return 'ok';
  }, 90000);

  test('touch 2: a finger held on a button shows what it does and does not press it, a tap presses it', async (assert) => {
    if (!tablet()) return SKIPPED;
    await start();
    const p = part('2 tips');
    const tip = () => { const el = document.getElementById(D.require('ui/tooltip').ID); return el && seen(el) ? squash(el.textContent) : ''; };
    await p.step('långt tryck', async () => {
      const b = await until(() => find(t('shell.toggle.right'), '.dm-topbar'), 5000, 'the button'); const was = state('right');
      const m = await reach(b); let held = '';
      await tap(m.x, m.y, 800, () => { held = tip(); });
      assert.ok(held.includes(t('shell.toggle.right')), 'the tip under the finger: ' + held);
      assert.equal(state('right'), was, 'nothing pressed');
      assert.ok(tip(), 'it stays a moment after the finger');
      await until(() => !tip(), 4000, 'and goes');
    });
    await p.step('tryck', async () => { const was = state('right'); await wait(500); await click(t('shell.toggle.right'), '.dm-topbar'); assert.ok(state('right') !== was, 'pressed'); await click(t('shell.sheet.close'), '.dm-right'); assert.equal(tip(), '', 'no tip after a tap'); });
    p.end();
    return 'ok';
  }, 60000);

  test('touch 3: the model in 3D turned with one finger, pinched with two, and an element chosen with a tap', async (assert) => {
    if (!tablet()) return SKIPPED;
    await start();
    const p = part('3 3D');
    let box = /** @type {any} */ (null); const view = () => { for (const el of j.root.querySelectorAll('.dm-center *')) if (/** @type {any} */ (el)._dmModel && seen(el)) { box = el; return /** @type {any} */ (el)._dmModel; } return null; };
    const middle = () => { const r = box.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    await p.step('modellen', async () => { await mode('bearbeta'); await until(view, 60000, 'the model drawn'); await wait(500); look('3D'); }, true);
    await p.step('vykuben', async () => {
      await press(j.root.querySelector('.dm-viewcube-iso')); await wait(900);
      const cube = j.root.querySelector('dm-viewcube'); const stage = cube.querySelector('.dm-viewcube-stage'); const r = stage.getBoundingClientRect();
      const b = box.getBoundingClientRect(); const got = /** @type {Record<string, number[]>} */ ({});
      for (let x = r.left - 30; x < r.right + 30; x++) for (let y = r.top - 30; y < r.bottom + 30; y++) {
        const el = document.elementFromPoint(x, y); if (!el || !stage.contains(el)) continue;
        assert.ok(x > b.left && x < b.right && y >= b.top - 1, 'inside the view');
        const name = el.getAttribute('data-view') || cube.faceNear(x, y); const g = got[name] = got[name] || [x, x, y, y];
        g[0] = Math.min(g[0], x); g[1] = Math.max(g[1], x); g[2] = Math.min(g[2], y); g[3] = Math.max(g[3], y);
      }
      const sizes = Object.entries(got).map(([name, g]) => ({ name, w: g[1] - g[0] + 1, h: g[3] - g[2] + 1 }));
      assert.ok(sizes.length === 3 && sizes.every((s) => s.w >= 44 && s.h >= 44), 'three faces, each 44 px for the finger: ' + JSON.stringify(sizes));
      // Beside the cube, up in the corner: the top.
      const seenView = []; const on = (e) => seenView.push(e.detail.view); cube.addEventListener('dm-view', on);
      await tap(r.left + r.width / 2, r.top - 16); cube.removeEventListener('dm-view', on); assert.deepEqual(seenView, ['top'], 'a press over the cube gives the view from above');
      await press(j.root.querySelector('.dm-viewcube-iso')); await wait(900);
    });
    const far = (v) => Math.hypot(...v.position.map((c, i) => c - v.target[i]));
    await p.step('vrid', async () => {
      const [x, y] = middle(); const a = view().view(); await drag([[x, y], [x + 120, y + 30]]); await wait(300); const b = view().view();
      assert.ok(Math.hypot(...a.position.map((c, i) => c - b.position[i])) > 0.5, 'turned'); assert.deepEqual(view().marked(), [], 'and nothing chosen');
    });
    await p.step('nyp', async () => {
      const [x, y] = middle(); const a = far(view().view()); await pinch(x, y, 40, 160); await wait(300); const b = far(view().view());
      assert.ok(b < a * 0.8, `nearer: ${a} → ${b}`); assert.deepEqual(view().marked(), [], 'and nothing chosen');
      await pinch(x, y, 160, 40); await wait(300);
    });
    await p.step('ett tryck som stänger panelen', async () => {
      await click(t('shell.toggle.right'), '.dm-topbar'); await until(() => state('right') === 'sheet', 3000, 'the sheet'); await wait(400);
      // Beside the sheet, over the model where it reaches there.
      const r = box.getBoundingClientRect(); await tap(r.left + 20, r.top + r.height / 2);
      await until(() => state('right') === 'closed', 3000, 'closed'); await wait(300); assert.deepEqual(view().marked(), [], 'and nothing chosen');
    });
    await p.step('välj', async () => { const [x, y] = middle(); await tap(x, y); await until(() => view() && view().marked().length === 1, 5000, 'the element under the finger chosen'); });
    p.end();
    return 'ok';
  }, 180000);

  const plan = () => { const el = j.root.querySelector('[data-model-plan] .dm-model-plan-map'); return el && seen(el) ? /** @type {any} */ (el) : null; };
  test('touch 4: a slab drawn in the plan with taps, a pinch between two of them, and the last corner taken back', async (assert) => {
    if (!tablet()) return SKIPPED;
    await start();
    const p = part('4 plan');
    const steps = () => { const el = j.root.querySelector('dm-collapsible[data-model-inspector-section="changes"]'); return el ? Number(String(el.getAttribute('count') || '0').replace(/\D/g, '')) : 0; };
    const at = async (q) => {
      const el = await until(plan, 10000, 'the plan'); const view = el._dmStorey; view.map.renderSync(); const px = view.pixelOf(q); const r = el.getBoundingClientRect(); const x = r.left + px[0]; const y = r.top + px[1];
      if (!el.contains(under(x, y))) { const u = under(x, y); const c = u.getBoundingClientRect(); note(`the point ${q} at ${Math.round(x)}, ${Math.round(y)} in the plan ${Math.round(r.top)} to ${Math.round(r.bottom)} is under ${u.className} "${squash(u.textContent).slice(0, 80)}" ${Math.round(c.left)}, ${Math.round(c.top)} ${Math.round(c.width)}×${Math.round(c.height)} in ${u.parentElement ? u.parentElement.className : ''}`); }
      await tap(x, y);
      // What the hint line says must not move the plan under the finger.
      if (plan() === el) { const now = view.pixelOf(q); const s = el.getBoundingClientRect(); const moved = Math.hypot(s.left + now[0] - x, s.top + now[1] - y); if (moved > 1.5) throw new Error(`the plan moved ${moved.toFixed(1)} px under the finger at ${q}`); }
    };
    await p.step('2D', async () => { if (j.shell.store.get().mode !== 'rita') await mode('rita'); await click(t('model.tab.2d'), undefined, false, 60000); await until(plan, 30000, 'the plan'); await wait(400); look('2D'); }, true);
    await p.step('nyp', async () => {
      const el = plan(); const r = el.getBoundingClientRect(); const v = el._dmStorey.map.getView(); const a = v.getResolution();
      await pinch(r.left + r.width / 2, r.top + r.height / 2, 60, 90); await wait(400);
      assert.ok(v.getResolution() < a * 0.95, `nearer: ${a} → ${v.getResolution()}`);
      await pinch(r.left + r.width / 2, r.top + r.height / 2, 90, 60); await wait(400);
    });
    await p.step('bjälklag', async () => {
      const before = steps();
      await menu(t('model.edit.group.build'), t('model.edit.tool.slab'));
      look('Bjälklag');
      await at([1, 1]); await at([3, 1]);
      const r = plan().getBoundingClientRect(); await pinch(r.left + r.width / 2, r.top + r.height / 2, 60, 66); await wait(400);
      await rowTool(t('model.edit.undo'));
      assert.equal(steps(), before, 'a corner taken back, no step'); const high = plan().clientHeight;
      await at([3, 1]); await at([3, 3]);
      // The hint may reach over the foot of the tool's card, which is then scrolled clear of it (P-2564): with a finger each field comes out whole. The note beside the step has the width of the hint, or it grows high over the fields.
      const fold4 = inside('[data-model-tools-fold]')[0]; if (fold4 && !fold4.open) { await press(inside('[data-model-tools-fold] > summary')[0]); await wait(300); }
      const note4 = inside('[data-model-tools-dropped]').find(seen); assert.ok(note4, 'with the long note beside the step'); const hint = inside('.dm-model-hint')[0]; assert.ok(note4.clientWidth > hint.clientWidth * 0.9, `the note ${note4.clientWidth} px wide of ${hint.clientWidth}`);
      const dock = inside('.dm-model-tool-dock')[0]; const under4 = () => inside('.dm-model-tool-dock :is(button, summary, input, select)').filter((el) => seen(el) && el.getBoundingClientRect().bottom > hint.getBoundingClientRect().top + 1);
      assert.ok(!inside('.dm-model-hint-snap').some(seen), 'the snap, named at the pointer too, gives way to the note'); const label = inside('.dm-model-tool-dock [data-model-tools-more] > summary')[0].getBoundingClientRect(); assert.ok((label.top + label.bottom) / 2 + 9 <= hint.getBoundingClientRect().top + 1, `the words Fler alternativ are read before the card is scrolled: ${Math.round(label.top)} to ${Math.round(label.bottom)}, the hint from ${Math.round(hint.getBoundingClientRect().top)}`);
      const low = under4(); dock.scrollTop = dock.scrollHeight; await wait(100); assert.deepEqual(under4().map(nameOf), [], 'scrolled to its foot, the card shows its last fields whole over the hint'); const top4 = dock.getBoundingClientRect().top;
      assert.deepEqual(low.filter((el) => el.getBoundingClientRect().top < top4 - 1).map(nameOf), [], 'and those the hint lay over are not scrolled past'); dock.scrollTop = 0; await wait(100);
      const mark = inside('.dm-model-tool-dock button').find((el) => nameOf(el) === 'Lägg efter det markerade'); await reach(mark); const more = inside('.dm-model-tool-dock [data-model-tools-more] > summary')[0]; const open = more.parentElement.open; await press(more); assert.equal(more.parentElement.open, !open, 'Fler alternativ answers'); await press(more); await wait(200);
      if (fold4) { await press(inside('[data-model-tools-fold] > summary')[0]); await wait(300); }
      await at([1, 3]); assert.equal(plan().clientHeight, high, 'the plan as high at the last corner as at the second: a longer hint takes nothing from it'); await at([1, 1]);
      await until(() => steps() === before + 1, 5000, 'the slab as a step');
      await rowTool(t('model.edit.undo')); await until(() => steps() === before, 5000, 'and taken back when nothing is being drawn');
    });
    p.end();
    return 'ok';
  }, 180000);

  test('touch: a flat of another file is fetched with a finger: its tool, its fields, a tap where it is to lie, and at the place it has in its file (P-3340)', async (assert) => {
    if (!tablet()) return SKIPPED;
    await start();
    const p = part('lägenhet från annan fil'); const house = D.require('tests/fixtures/flat-house').start;
    const steps = () => { const el = j.root.querySelector('dm-collapsible[data-model-inspector-section="changes"]'); return el ? Number(String(el.getAttribute('count') || '0').replace(/\D/g, '')) : 0; };
    try {
      await p.step('modellerna', async () => {
        for (const name of ['Typlägenheter', 'Lägenhetshuset']) { const ds = await D.require('io/import').run(new File([house], name + '.ifc'), { format: 'model' }, null, name); j.made.push(ds.id); await until(() => j.shell.store.get().datasets.some((d) => d.id === ds.id), 5000, name); j.shell.store.set({ selectedId: ds.id }); }
        if (j.shell.store.get().mode !== 'rita') await mode('rita'); await wait(600); await click(t('model.tab.2d'), undefined, false, 60000); await until(plan, 30000, 'the plan'); await wait(600);
      }, true);
      await p.step('verktyget', async () => {
        await menu(t('model.edit.group.build'), t('model.edit.tool.flatin')); const file = () => /** @type {any} */ (inside('[data-model-tools-build="flatin.library"]').find(seen));
        // The models of the tests before this one stand in the list too, and have no flats.
        await until(file, 20000, 'the files'); const own = file().options.find((/** @type {any} */ o) => o.label === 'Typlägenheter'); assert.ok(own, 'the file in the list: ' + file().options.map((/** @type {any} */ o) => o.label).join(', ')); file().value = own.value; file().dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => inside('[data-model-tools-build="flatin.zone"]').find(seen), 20000, 'the flats of the file; ' + inside('.dm-model-tool-dock')[0].textContent.slice(0, 300)); await wait(300); look('Lägenhet från annan fil');
        assert.deepEqual(small(inside('.dm-model-tool-dock')[0], 'button, select, input, summary'), [], 'every field is for a finger');
      }, true);
      await p.step('tryck i planen', async () => {
        const before = steps(); const el = plan(); const view = el._dmStorey; view.map.renderSync(); const px = view.pixelOf([9, 1]); const r = el.getBoundingClientRect(); const x = r.left + px[0]; const y = r.top + px[1]; assert.ok(el.contains(under(x, y)), 'the place is in sight');
        await tap(x, y); await until(() => steps() === before + 1, 5000, 'the flat as one step'); await rowTool(t('model.edit.undo')); await until(() => steps() === before, 5000, 'and taken back whole');
      });
      await p.step('samma plats', async () => {
        const before = steps(); await click(t('flatin.same')); await until(() => steps() === before + 1, 5000, 'the flat as one step'); await rowTool(t('model.edit.undo')); await until(() => steps() === before, 5000, 'and taken back whole');
      });
      p.end();
    } finally { j.shell.store.set({ selectedId: j.id }); }
    return 'ok';
  }, 180000);

  test('touch 5: a line drawn on the map with taps, a pinch, and the line chosen again', async (assert) => {
    if (!tablet()) return SKIPPED;
    await start();
    const p = part('5 karta');
    let id = '';
    const box = () => { for (const el of j.root.querySelectorAll('.dm-center .dm-map-view, .dm-center .dm-map-view *')) if (/** @type {any} */ (el)._dmMap && seen(el)) return /** @type {any} */ (el); return null; };
    const consent = D.require('platform/consent'); consent.setAsker(async () => ({ allow: false, remember: false }));
    try {
      await p.step('lagret', async () => {
        const ds = await D.require('data/layer-new').create({ name: 'Stig', geometry: 'line' }); id = ds.id; j.made.push(id);
        await until(() => j.shell.store.get().datasets.some((d) => d.id === id), 5000, 'the layer'); j.shell.store.set({ selectedId: id });
        if (j.shell.store.get().mode !== 'bearbeta') await mode('bearbeta');
        await until(box, 30000, 'the map'); look('kartan');
      }, true);
      await p.step('rita', async () => {
        // The button Rita in the head, and the layer is open for drawing there (P-1066).
        await click(t('rita.open')); await until(() => j.shell.store.get().mode === 'rita', 5000, 'Rita'); await until(() => find(t('viewbar.edit'), '.dm-toolrow'), 10000, 'the drawing tools'); await wait(300);
        // Under 1 100 px the drawing tools are in the menu Redigera.
        await menu(t('viewbar.edit'), t('viewbar.drawLine'));
        const r = (await until(box, 5000, 'the map')).getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
        await tap(x - 90, y - 40); await tap(x, y + 40);
        await pinch(x, y, 80, 100); await tap(x + 90, y - 30);
        await click(t('plan.edit.draw.finish'));
        await until(async () => (await datasets.get(id)).rowCount === 1, 10000, 'the line saved');
        const rows = (await (await datasets.ensureOpen(id)).engine.exec('select geometri from data'))[0].values;
        assert.equal(JSON.parse(String(rows[0][0])).coordinates.length, 3, 'three taps, and the pinch gave no point');
      });
    } finally { consent.setAsker(null); }
    p.end();
    return 'ok';
  }, 180000);

  test('touch: a tap on a picture in Bearbeta shows its details in the sheet', async () => {
    if (!tablet()) return SKIPPED;
    await start();
    const p = part('bilder');
    await p.step('bilden', async () => {
      const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#336699'; g.fillRect(0, 0, 300, 200);
      const file = new File([/** @type {any} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9)))], 'fasad.jpg', { type: 'image/jpeg' });
      const ds = await D.require('io/import').runFiles([file], { format: 'images' }, 'Fingrarnas bilder'); j.made.push(ds.id);
      await until(() => j.shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the pictures'); j.shell.store.set({ selectedId: ds.id });
      if (j.shell.store.get().mode !== 'bearbeta') await mode('bearbeta');
      const item = await until(() => j.root.querySelector('.dm-photos-item'), 15000, 'the picture'); await wait(300);
      if (state('right') === 'sheet') throw new Error('the sheet is open before');
      await press(item); await until(() => state('right') === 'sheet', 3000, 'the sheet');
      await until(() => find(t('gallery.open.large'), '.dm-right'), 5000, 'the picture\'s details'); look('bilderna');
    });
    p.end();
    return 'ok';
  }, 60000);

  test('touch: a finger held on a corner takes it away, a tap does not, and a mouse needs Alt', async (assert) => {
    const drops = D.require('viz/ol').dropsCorner({ events: { condition: { altKeyOnly: (e) => e.originalEvent.altKey, singleClick: (e) => e.type === 'singleclick' } } });
    // The page is slow to answer: only the time from the press to the lifting counts.
    const up = new PointerEvent('pointerup', { pointerType: 'touch' }); window.dispatchEvent(up); await wait(600);
    const e = (pointerType, held, more = {}) => ({ type: 'singleclick', originalEvent: Object.assign({ pointerType, altKey: false, timeStamp: up.timeStamp - held }, more) });
    assert.deepEqual([drops(e('touch', 300)), drops(e('touch', 900)), drops(e('mouse', 900)), drops(e('mouse', 300, { altKey: true }))], [false, true, false, true]);
    return 'ok';
  });

  const python = async () => { try { if (new URLSearchParams(location.search).get('python') === '1') return true; } catch (_e) { /* no address */ } return !!(await D.require('engines/python/catalog').cachedRuntime()); };
  test('touch: a small house from an empty model with the finger: walls, a door and a room, approved, and the plan still there', async (assert) => {
    if (!tablet()) return SKIPPED;
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await start();
    const p = part('husbygget');
    const NAME = 'Fingrarnas nybygge'; const FORM = '.dm-model-tool-dock, .dm-right';
    let id = ''; let sheets = 0;
    const steps = () => { const el = j.root.querySelector('dm-collapsible[data-model-inspector-section="changes"]'); return el ? Number(String(el.getAttribute('count') || '0').replace(/\D/g, '')) : 0; };
    const refusal = () => { const el = j.root.querySelector('[data-model-tools-error], [data-changes-error]'); return el && seen(el) ? squash(el.textContent) : ''; };
    const field = (label, where) => screen().flatMap((r) => (where ? Array.from(r.querySelectorAll(where)) : [r])).flatMap((r) => Array.from(r.querySelectorAll('input, select, textarea'))).filter(seen).find((el) => nameOf(el) === label) || null;
    const fill = async (label, value, where) => {
      // On a phone a tool's fields are one row until they are asked for (R3).
      const fold = inside('[data-model-tools-fold]')[0]; if (fold && !fold.open && !field(label, where)) { await press(fold.querySelector('summary')); await wait(300); }
      const el = /** @type {any} */ (await until(() => field(label, where), 8000, `the field "${label}"`)); const m = await reach(el); await tap(m.x, m.y);
      if (document.activeElement !== el) throw new Error(`a tap on "${label}" does not put the cursor there`);
      el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await wait(60);
    };
    const sheet = async (side) => { if (state(side) === 'closed') { sheets += 1; await click(t('shell.toggle.' + side), '.dm-topbar'); await until(() => state(side) !== 'closed', 3000, 'the sheet'); await wait(400); } };
    const counts = async () => Object.fromEntries((await D.require('data/model').rowsOf(id, 'select typ, count(*) as n from data group by typ')).map((r) => [String(r.typ), Number(r.n)]));
    const held = (where) => { const at = document.activeElement; if (!at || at === document.body) throw new Error(`the focus is lost after ${where}`); };
    /** Taps in the plan, brought into view with a pinch as a person does. */
    const draw = async (what, points, more = 1) => {
      const before = steps();
      for (const q of points) {
        const el = await until(plan, 20000, 'the plan'); const view = el._dmStorey;
        const spot = () => { view.map.renderSync(); const px = view.pixelOf(q); const r = el.getBoundingClientRect(); return { x: r.left + px[0], y: r.top + px[1], in: px[0] > 12 && px[1] > 12 && px[0] < r.width - 12 && px[1] < r.height - 12, mx: r.left + r.width / 2, my: r.top + r.height / 2 }; };
        for (let i = 0; !spot().in; i++) { if (i > 8) throw new Error(`${q} does not come into the plan`); log(`pinches to see ${q}`); const s = spot(); await pinch(s.mx, s.my, 110, 60); await wait(350); }
        const s = spot(); if (!el.contains(under(s.x, s.y))) throw new Error(`${what}: the point ${q} is under ${under(s.x, s.y).className}`);
        await tap(s.x, s.y); if (refusal()) throw new Error(`${what} at ${q}: ${refusal()}`);
        if (plan() === el) { const n = spot(); const moved = Math.hypot(n.x - s.x, n.y - s.y); if (moved > 1.5) throw new Error(`the plan moved ${moved.toFixed(1)} px under the finger at ${q}`); }
      }
      await until(() => steps() >= before + more, 5000, `${what} as ${more} step(s), ${before} became ${steps()}`);
    };
    const tool = (name) => menu(t('model.edit.group.build'), t('model.edit.tool.' + name));
    try {
      await p.step('ny modell', async () => {
        await mode('hantera'); if (!find(t('newdataset.button'))) await sheet('left');
        await click(t('newdataset.button'));
        await press(await until(() => Array.from(document.querySelectorAll('.dm-menu [data-menu-item]')).find((el) => squash((el.querySelector('.dm-menu-label') || el).textContent) === t('import.sources.newmodel')), 8000, 'the new model in the menu'));
        await until(() => field(t('newmodel.name')), 8000, 'the form'); 
        // A column from 760 px (Firefox's page is as wide as its window, Edge's is narrower) stays; a sheet makes way for the form.
        assert.ok(state('left') !== 'sheet', 'the sheet put away for the form');
        look('Ny modell');
        await fill(t('newmodel.name'), NAME); await fill(t('newmodel.storey'), 'Plan 1'); await click(t('newmodel.create'));
        await until(() => find(t('newmodel.draw')) || j.root.querySelector('[data-newmodel-error]'), 400000, 'the model made');
        const ds = (await datasets.list()).find((x) => x.name === NAME); if (!ds) throw new Error('no dataset with the name given');
        id = ds.id; j.made.push(id);
        await click(t('newmodel.draw')); await until(() => find(t('model.edit.group.build')) || find(t('common.more'), '.dm-toolrow'), 60000, 'the tool row');
        await click(t('model.tab.2d'), undefined, false, 60000); await until(plan, 30000, 'the plan').catch((err) => {
          // What stands there instead, for a runner where it cannot be looked at.
          const el = j.root.querySelector('[data-model-plan]'); const map = el && el.querySelector('.dm-model-plan-map'); const box = map && map.getBoundingClientRect();
          throw new Error(`${err.message}; tabs: ${inside('[role="tab"][aria-selected="true"]').filter(seen).map(nameOf).join(' | ')}; the plan's part: ${el ? `hidden ${el.hidden}, map ${box ? `${Math.round(box.width)}×${Math.round(box.height)}` : 'none'}, "${squash(el.textContent).slice(0, 200)}"` : 'none'}; the panels: ${state('left')}, ${state('right')}; errors: ${inside('.dm-error').filter(seen).map((x) => squash(x.textContent)).join(' / ').slice(0, 300)}`);
        }); look('2D');
      }, true);
      await p.step('väggar', async () => {
        await tool('wall'); await fill(t('model.edit.thickness'), '0.2', FORM);
        // A third of the window: the modes' names have a row of their own under the bar's buttons, 41 px (P-2401).
        const h = plan().getBoundingClientRect().height; log(`the plan has ${Math.round(h)} of ${innerHeight} px while the walls are drawn`); assert.ok(h > innerHeight / 3, `room for the plan: ${Math.round(h)} px`);
        look('Vägg'); await draw('the walls', [[0, 0], [5, 0], [5, 4], [0, 4], [0, 0]], 4); held('the walls');
      }, true);
      await p.step('dörr', async () => { await tool('door'); await draw('the door', [[2, 0]]); held('the door'); });
      // The door drawn is taken with a finger and set beside the wall: it goes along it, and so does a copy (P-2038).
      await p.step('dörren längs väggen', async () => {
        const change = async (/** @type {string} */ name) => menu(t('model.edit.group.modify'), t('model.edit.tool.' + name));
        await change('move'); await draw('the door moved', [[2, 0], [2, 0], [3.5, 0.6]]); await change('copy'); await draw('the door copied', [[3.5, 0], [3.5, 0], [1.2, 0.6]]);
      });
      await p.step('rum', async () => { await tool('space'); await fill(t('model.edit.space.name'), 'Stuga', FORM); await draw('the room', [[2.5, 2]]); held('the room'); });
      await p.step('godkänn', async () => {
        await sheet('right'); look('ändringarna');
        await click(t('ai.change.preview'), '.dm-right');
        await until(() => { const b = find(t('ai.change.approve'), '.dm-right'); return (b && !b.disabled) || refusal() || j.root.querySelector('[data-ai-findings]:not([data-ai-findings="0"])'); }, 400000, 'the preview');
        await click(t('ai.change.approve'), '.dm-right', false, 3000);
        const d = topDialog(); if (d) { const ok = Array.from(d.querySelectorAll('button')).filter(seen).pop(); if (ok) await press(ok); }
        await until(() => steps() === 0, 60000, 'the approval');
        await until(plan, 30000, 'the plan after the approval'); assert.equal(state('right'), 'closed', 'the sheet put away, the plan in view');
        await wait(200); held('the approval');
      }, true);
      await p.step('modellen', async () => {
        const n = await counts(); log(`${JSON.stringify(n)}; the sheets were opened ${sheets} times`);
        assert.deepEqual([n.IfcWall, n.IfcDoor, n.IfcSpace], [4, 2, 1], JSON.stringify(n));
        const read = await D.require('data/ifc-step').plan((await D.require('data/model').original(id)).bytes); const doors = read.storeys.flatMap((/** @type {any} */ x) => x.fills); log(`the doors: ${JSON.stringify(doors.map((/** @type {any} */ x) => x.origin))}`);
        const x = doors.map((/** @type {any} */ d) => d.origin[0]).sort((/** @type {number} */ c, /** @type {number} */ d) => c - d); assert.ok(doors.every((/** @type {any} */ d) => Math.abs(d.origin[1]) < 0.11) && Math.abs(x[1] - x[0] - 2.3) < 0.25, 'in the wall, 2.3 m apart');
        const el = plan(); el._dmStorey.map.renderSync(); const px = el._dmStorey.pixelOf([5, 1]); const r = el.getBoundingClientRect(); await tap(r.left + px[0], r.top + px[1]);
        await sheet('right'); await until(() => /IfcWall/.test(j.root.querySelector('.dm-right').textContent), 8000, 'the wall tapped in the inspector');
      });
      p.end();
    } finally { if (state('right') === 'sheet') await click(t('shell.sheet.close'), '.dm-right').catch(() => {}); j.shell.store.set({ selectedId: j.id }); }
    return 'ok';
  }, 900000);

  test('touch: the app taken down', async () => {
    if (!j.root) return 'ok';
    for (let i = 0; i < 3 && topDialog(); i++) topDialog().close();
    const m = D.require('ui/menu').current(); if (m) m.close(false);
    j.root.remove(); j.root = null; tight();
    D.require('viz/model-draw').clearCache();
    await datasets.flushSaves();
    for (const id of j.made.splice(0)) await datasets.remove(id).catch(() => {});
    history.replaceState(null, '', location.pathname + location.search);
    return `${j.notes.length} notes`;
  }, 60000);

  test('touch 6: Mobil receives a form, a row lacks what it must have, is filled in with photo and place, waits without a network, Back goes one step, and the row goes to the computer', async (assert) => {
    await D.ensure(['mobile', 'field', 'families']);
    const mobile = D.require('mobile/app'); const p2p = D.require('platform/p2p'); const fieldForm = D.require('data/field-form'); const idb = D.require('platform/storage/idb');
    const p = part('6 Mobil');
    const storey = { name: 'Plan 1', floor: 0, box: [0, 0, 10, 8], walls: [0, 0, 10, 0, 10, 0, 10, 8, 10, 8, 0, 8, 0, 8, 0, 0], rooms: [] };
    const guid = '0FingerElement00000001';
    const forms = [
      { id: 'touch_foto', title: 'Fotorunda', datasetId: 'x', datasetName: 'x', position: 'required', photo: 'required', maxPhotos: 2, photoMaxSide: 800, photoModel: { id: 'm', name: 'Huset' }, plans: { version: 1, cut: 1.2, north: { rotation: 0, from: 'model' }, storeys: [storey] },
        fields: [{ name: 'anteckning', type: 'text', label: 'Anteckning', required: true }].concat(Array.from({ length: 8 }, (_x, i) => /** @type {any} */ ({ name: 'falt' + i, type: 'text', label: 'Fält ' + (i + 1) }))), rules: [] },
      { id: 'touch_check', title: 'Kontrollrunda', datasetId: 'y', datasetName: 'y', position: 'off', photo: 'optional', maxPhotos: 2, rules: [],
        fields: ['globalid', 'objekt', 'klass', 'plan', 'kontroll'].map((name) => /** @type {any} */ ({ name, type: 'text', label: name })).concat([{ name: 'resultat', type: 'text', label: 'Resultat', options: ['ok', 'avvikelse', 'ej_aktuellt'].map((v) => ({ value: v, label: v })) }, { name: 'anmarkning', type: 'text', label: 'Anmärkning', long: true }, { name: 'status', type: 'text', label: 'Status', options: [{ value: 'installed', label: 'Monterad' }] }]),
        checklist: { modelId: 'm', name: 'Huset', lists: { IfcDoor: ['Går den att öppna?'] }, codes: [{ code: 'installed', title: 'Monterad' }], elements: [{ guid, typ: 'IfcDoor', name: 'Entré', storey: 'Plan 1' }] } },
    ];
    const peers = new Set((await p2p.peers()).map((x) => x.id));
    for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
    loose();
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; top:0; left:0; right:0; min-height:100vh; z-index:1; background:white;';
    document.body.appendChild(root);
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = new URL('../src/mobile/mobile.css', location.href).href;
    await new Promise((resolve) => { sheet.onload = resolve; sheet.onerror = resolve; document.head.appendChild(sheet); });
    j.root = root; let app = /** @type {any} */ (null); let computer = /** @type {any} */ (null);
    const certificate = await RTCPeerConnection.generateCertificate(/** @type {any} */ ({ name: 'ECDSA', namedCurve: 'P-256' }));
    const connect = async () => {
      computer = p2p.offer(); await until(() => computer.offerPayload, 10000, 'the computer\'s code');
      await app.connectTo(computer.offerPayload);
      await until(() => app.state.session && app.state.session.answerCode, 10000, 'the phone\'s code');
      computer.on('offer', (o) => o.accept());
      await computer.acceptAnswer(app.state.session.answerCode);
      await until(() => computer.state === 'connected' && app.state.session.state === 'connected' && computer.peerInfo && app.state.session.peerInfo, 15000, 'the connection');
    };
    const fill = async (name, value) => { const el = /** @type {any} */ (root.querySelector(`[data-field="${name}"] :is(input, textarea)`)); await reach(el); el.focus({ preventScroll: true }); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await wait(40); };
    const lookPhone = (where) => { const few = small(root, 'dm-button > button, .dm-m-item, summary'); if (few.length && matchMedia('(pointer: coarse)').matches) throw new Error(`under 44 px in ${where}: ${few.join(', ')}`); if (few.length) note(`${where}: under 44 px: ${few.join(', ')}`); if (root.scrollWidth > root.clientWidth + 1) note(`${where}: scrolls sideways`); };
    const at = (name) => app.state.screen === name;
    try {
      app = await mobile.start(root, { hash: '', page: true, certificate, geolocation: { getCurrentPosition: (ok) => { setTimeout(() => ok({ coords: { latitude: 63.8258, longitude: 20.263, accuracy: 7 }, timestamp: Date.now() }), 0); } } });
      await p.step('ta emot', async () => {
        lookPhone('startsidan');
        await connect();
        const packs = []; for (const form of forms) packs.push(await fieldForm.packForm(form));
        const sending = computer.send(packs.map((x) => ({ name: x.name, type: 'application/zip', data: x.blob, kind: 'field-form' })));
        await until(topDialog, 8000, 'the question'); await click(t('mobile.incoming.accept'));
        assert.equal((await sending).confirmed.length, 2, 'both forms');
        await until(() => app.field.forms().length === 2, 8000, 'the forms kept');
        computer.close(); computer = null;
        await click(t('mobile.back')); await until(() => at('start'), 3000, 'the start page'); await wait(200);
      }, true);
      await p.step('en rad utan det som krävs', async () => {
        await click('Fotorunda', undefined, true); await until(() => at('field'), 3000, 'the form');
        await click(t('field.row.add')); await until(() => at('fieldrow'), 3000, 'the row'); await wait(200);
        assert.ok(window.scrollY < 2, 'a new screen from its top: ' + window.scrollY);
        lookPhone('raden');
        await click(t('common.save'));
        const first = await until(() => Array.from(root.querySelectorAll('.dm-field-error')).find((e) => !(/** @type {any} */ (e).hidden) && e.textContent), 3000, 'what is missing said');
        await wait(100); const r = first.getBoundingClientRect(); assert.ok(r.bottom > 0 && r.top < innerHeight, 'and in sight: ' + Math.round(r.top));
        assert.equal(app.field.rows.length, 0, 'nothing kept');
      });
      await p.step('foto med plats', async () => {
        const drawing = /** @type {any} */ (root.querySelector('svg[data-photo-m-plan]')); await reach(drawing);
        const b = drawing.getBoundingClientRect(); const x = b.left + b.width / 2; const y = b.top + b.height / 2;
        await drag([[x, y], [x + 60, y]]);
        const e = app.field.edit.place; assert.ok(e && Math.abs(e.x - 5) < 0.6 && Math.abs(e.y - 4) < 0.6 && Math.abs(e.heading - 90) < 3, 'placed and aimed in one stroke: ' + JSON.stringify(e));
        const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#884422'; g.fillRect(100, 100, 500, 500);
        await app.field.addPhotos([new File([/** @type {any} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9)))], 'IMG.jpg', { type: 'image/jpeg' })]);
        await until(() => root.querySelector('.dm-m-photo img'), 3000, 'the photo shown');
        await fill('anteckning', 'Fukt vid fönstret'); await fill('falt7', 'sist');
      });
      await p.step('Bakåt behåller utkastet', async () => {
        history.back(); await until(() => at('field'), 5000, 'one step back, still in the app'); await wait(200);
        // The photo comes from the phone's memory a moment after the page: the finger is then on its way to Spara, which stands where it stood (run 51788304238). Safari, and a browser late with its frames, does not hold the page still by itself.
        const read = idb.loadBlob; idb.loadBlob = async (...a) => { await wait(200); return read(...a); }; const still = document.createElement('style'); still.textContent = '* { overflow-anchor: none !important; }'; document.head.appendChild(still);
        try {
        await click(t('field.draft.resume')); await until(() => at('fieldrow'), 3000, 'the row again');
        assert.equal(app.field.edit.raw.anteckning, 'Fukt vid fönstret'); assert.ok(app.field.edit.photos.length === 1 && app.field.edit.place, 'photo and place kept');
        await click(t('common.save')); await until(() => at('field') && app.field.rows.length === 1, 5000, 'the row kept');
        } finally { idb.loadBlob = read; still.remove(); }
      });
      await p.step('kön utan nät', async () => {
        await click(t('field.send', { n: '1' })); await until(() => at('start') && app.state.queue.length === 1, 3000, 'waiting on the start page');
        assert.ok(root.querySelector('.dm-m-queue').textContent.includes('Fotorunda'), 'named');
        await click('Kontrollrunda', undefined, true); await until(() => at('field'), 3000, 'the other form');
        await press(await until(() => root.querySelector(`[data-site-element="${guid}"]`), 3000, 'the element')); await until(() => root.querySelector('[data-site-open]'), 3000, 'its questions'); lookPhone('checklistan');
        await press(await until(() => root.querySelector('[data-site-result="ok"] button'), 3000, 'OK')); await until(() => app.field.rows.length === 1, 3000, 'the answer');
        const pick = /** @type {any} */ (root.querySelector('dm-select select')); await reach(pick); pick.value = 'installed'; pick.dispatchEvent(new Event('change', { bubbles: true })); await until(() => app.field.rows.length === 2, 3000, 'the status');
        history.back(); await until(() => !root.querySelector('[data-site-open]') && at('field'), 5000, 'back at the list'); await wait(200);
        await click(t('field.send', { n: '2' })); await until(() => at('start') && app.state.queue.length === 2, 3000, 'both wait');
        assert.ok(/Fotorunda.*Kontrollrunda/.test(squash(root.querySelector('.dm-m-queue').textContent)), 'both named');
        await click(t('mobile.queue.drop')); assert.equal(app.state.queue.length, 0, 'Skicka inte');
        for (const [name, n] of /** @type {Array<[string, string]>} */ ([['Fotorunda', '1'], ['Kontrollrunda', '2']])) { await click(name, undefined, true); await until(() => at('field'), 3000, name); await click(t('field.send', { n })); await until(() => at('start'), 3000, 'the start page'); await wait(150); }
      });
      await p.step('skicka tillbaka', async () => {
        const got = /** @type {any[]} */ ([]); const offer = p2p.offer;
        try { p2p.offer = (...a) => { const c = offer(...a); c.on('item', (x) => got.push(x)); return c; }; await connect(); } finally { p2p.offer = offer; }
        await until(() => got.length === 2, 20000, 'both packages on the computer').catch((err) => { const s = app.state.session; throw new Error(`${err.message}: ${got.length} there, ${app.state.queue.length} waiting, the phone ${s && s.state}, the computer ${computer && computer.state}, ${root.querySelector('.dm-m-queue') ? 'the queue shown' : 'no queue shown'}`); });
        const read = []; for (const item of got) read.push(await fieldForm.readPackage(item.blob));
        const photo = read.find((x) => x.manifest.rows.some((r) => r.values.anteckning === 'Fukt vid fönstret')); const list = read.find((x) => x !== photo);
        assert.ok(photo && photo.manifest.rows[0].photos.length === 1 && photo.manifest.rows[0].place && photo.manifest.rows[0].position, 'the note, the photo, the place and the position');
        assert.deepEqual(list && list.manifest.rows.map((r) => r.values.resultat || r.values.status).sort(), ['installed', 'ok'], 'the answer and the status');
        await until(async () => { for (const f of forms) for (const r of await idb.getSetting('mobile.field.rows.' + f.id, [])) if (!r.sentAt) return false; return true; }, 8000, 'the rows marked as sent');
        assert.equal(app.state.queue.length, 0, 'nothing waits');
      });
      p.end();
    } finally {
      for (let i = 0; i < 3 && topDialog(); i++) topDialog().close();
      if (computer) computer.close();
      if (app) app.destroy();
      if (history.state && history.state.dmMobile) { const back = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true })); history.back(); await Promise.race([back, wait(2000)]); }
      for (const f of forms) {
        for (const r of (await idb.getSetting('mobile.field.rows.' + f.id, [])) || []) for (const x of r.photos || []) await idb.deleteBlob('mfield:' + x.name);
        for (const key of ['rows', 'draft']) await idb.deleteSetting(`mobile.field.${key}.${f.id}`).catch(() => {});
      }
      for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
      for (const x of await p2p.peers()) if (!peers.has(x.id)) await p2p.forget(x.id);
      root.remove(); sheet.remove(); j.root = null; tight(); window.scrollTo(0, 0);
    }
    return 'ok';
  }, 180000);
})();
