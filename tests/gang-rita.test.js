// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Rita: a beginner from empty paper to an approved storey with a roof (?python=1), every tool of Lägg till used wrongly first and
 * then on a wall, every tool of Ändra with nothing chosen and with a wall, and what each of the other menus opens. What a tool asks for, how
 * much one has to read and scroll, and what it answers is told in the log. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, waitFor, wait, squash } = D.require('tests/gang'); const own = D.require('tests/gang-steps');
  const w = walk(test, 'rita'); const { step, end } = w;
  const map = (/** @type {any} */ g) => { const el = g.root.querySelector('[data-model-plan] .dm-model-plan-map'); return el && el.getClientRects().length && el._dmStorey && el.querySelector('canvas') ? el : null; };
  const steps = (/** @type {any} */ g) => { const el = g.root.querySelector('dm-collapsible[data-model-inspector-section="changes"]'); return el ? Number(String(el.getAttribute('count') || '0').replace(/\D/g, '')) : 0; };
  const text = (/** @type {any} */ el) => squash(el ? el.innerText : '');
  const hint = (/** @type {any} */ g) => text(g.root.querySelector('[data-model-tools-card]')); const refused = (/** @type {any} */ g) => text(g.root.querySelector('[data-model-tools-error]'));
  /** The words of what one part holds, and how many times what is seen of it one has to go through. */
  const size = (/** @type {any} */ el) => (el ? `${text(el).split(' ').filter(Boolean).length} words, ${(el.scrollHeight / Math.max(1, el.clientHeight)).toFixed(1)} times what is seen` : 'none');
  const right = (/** @type {any} */ g) => { const x = g.root.querySelector('.dm-shell > .dm-right'); return x ? Array.from(x.querySelectorAll('*')).concat(x).find((/** @type {any} */ e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || x : null; };
  /** A click of the mouse in the plan, at metres. @param {any} g @param {number[]} q @param {boolean} [twice] */
  async function at(g, q, twice = false) {
    const el = await waitFor(() => map(g), 20000, 'the plan'); const spot = () => { el._dmStorey.map.renderSync(); const p = el._dmStorey.pixelOf(q); const r = el.getBoundingClientRect(); return { x: r.left + p[0], y: r.top + p[1], in: p[0] > 40 && p[1] > 40 && p[0] < r.width - 40 && p[1] < r.height - 40 }; };
    for (let i = 0; !spot().in && i < 12; i++) { const r = el.getBoundingClientRect(); el.querySelector('canvas').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaY: 120 })); await wait(300); }
    const s = spot(); const over = document.elementFromPoint(s.x, s.y); const hit = over && el.contains(over) ? over : el.querySelector('canvas'); if (!over || !el.contains(over)) g.say(`the point ${q} lies under ${over && over.tagName}.${over && over.className}`);
    for (let n = 0; n < (twice ? 2 : 1); n++) for (const type of ['pointermove', 'pointerdown', 'pointerup', 'click']) hit.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: s.x, clientY: s.y }));
    if (twice) hit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, clientX: s.x, clientY: s.y })); el.focus({ preventScroll: true }); await wait(340);
  }
  const key = async (/** @type {any} */ g, /** @type {string} */ k, more = {}) => { const el = map(g) || document.activeElement || document.body; el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, more))); await wait(80); };
  /** Everything taken back, as a person does with Ctrl+Z. */
  const back = async (/** @type {any} */ g) => { await key(g, 'Escape'); for (let i = 0; steps(g) && i < 30; i++) await key(g, 'z', { ctrlKey: true }); if (steps(g)) g.say(`Ctrl+Z leaves ${steps(g)} steps`); };
  /** The items of one of the tool row's menus. */
  async function open(/** @type {any} */ g, /** @type {string} */ name) {
    await g.press(new RegExp('^' + name), { inside: '.dm-toolrow' }); await waitFor(() => document.querySelector('.dm-menu [data-menu-item]'), 5000, 'the menu ' + name); await wait(150); const menu = /** @type {any} */ (document.querySelector('.dm-menu'));
    return { size: size(menu), items: /** @type {any[]} */ (Array.from(menu.querySelectorAll('[data-menu-item]'))).map((x) => ({ name: squash((x.querySelector('.dm-menu-label') || x).textContent), off: x.disabled || x.getAttribute('aria-disabled') === 'true', tip: x.getAttribute('data-tip') || text(x.querySelector('.dm-menu-hint')) })) };
  }
  /** One of the open menu's items pressed, under the tab it stands under (Lägg till has two). @param {any} g @param {string} name */
  async function choose(g, name) {
    const item = Array.from(document.querySelectorAll('.dm-menu [data-menu-item]')).find((x) => squash((x.querySelector('.dm-menu-label') || x).textContent) === name);
    if (item && !item.getClientRects().length) { const other = Array.from(document.querySelectorAll('.dm-menu [data-menu-tab]')).find((x) => x.getAttribute('aria-selected') !== 'true'); if (other) await g.press(squash(other.textContent), { inside: '.dm-menu' }); }
    await g.press(name, { inside: '.dm-menu' });
  }
  const shut = () => { for (const el of Array.from(document.querySelectorAll('.dm-menu'))) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); };
  /** What was opened instead of a tool in the plan: closed again, and back in Rita with the plan. */
  async function home(/** @type {any} */ g, /** @type {any} */ ds) {
    shut(); for (const d of Array.from(document.querySelectorAll('dialog[open]')).reverse()) /** @type {any} */ (d).close(); if (g.shell.store.get().mode !== 'rita' || g.shell.store.get().selectedId !== ds.id) await g.show(ds, 'rita');
    await wait(150); if (!map(g)) { await g.press(t('model.tab.2d'), { inside: '.dm-center' }); await waitFor(() => map(g), 20000, 'the plan again'); await wait(400); }
  }
  let house = /** @type {any} */ (null);
  const model = async (/** @type {any} */ g) => { if (!house) house = await own.draw(g, w, D.require('tests/fixtures/drawing-house').ifcText({}), 'rita.ifc', 'Gångens hus'); await home(g, house); return house; };

  step('Nybörjaren: från tomt papper till en godkänd våning med tak', async (assert, g) => {
    if (!own.python()) return 'skipped: tried with ?python=1';
    const t0 = performance.now(); const now = (/** @type {string} */ what) => g.say(`${Math.round((performance.now() - t0) / 1000)} s ${what} | steps ${steps(g)} | hint: ${hint(g).slice(0, 260)} | error: ${refused(g)} | right: ${size(right(g))}: ${g.read('.dm-right').slice(0, 420)}`);
    await g.mode('rita'); if (g.shell.store.get().selectedId) g.shell.store.set({ selectedId: null }); await wait(400); g.say('first: ' + g.read()); await g.press(new RegExp('^' + t('rita.start.paper'))); await waitFor(() => map(g), 280000, 'the paper; ' + g.read()); await wait(1200); const ds = g.shell.store.get().datasets.find((/** @type {any} */ x) => x.id === g.shell.store.get().selectedId); w.at.made.push(ds.id); now('paper');
    g.say('presses: ' + g.names('.dm-toolrow').join(' | ') + ' || ' + g.names('.dm-center').join(' | ')); if (!/wall/.test(String((g.root.querySelector('[data-model-tools-card]') || { getAttribute: () => '' }).getAttribute('data-model-tools-card')))) { await open(g, 'Lägg till'); await g.press(/^Vägg/, { inside: '.dm-menu' }); await wait(500); } now('wall');
    for (const q of [[0, 0], [8, 0], [8, 6], [0, 6], [0, 0]]) await at(g, q); now('four walls'); await open(g, 'Lägg till'); await g.press(/^Dörr/, { inside: '.dm-menu' }); await wait(500); now('door in hand'); await at(g, [4, 3]); now('a door beside the wall'); await at(g, [3, 0]); now('a door in the wall');
    await open(g, 'Lägg till'); await g.press(/^Tak(?!kupa)/, { inside: '.dm-menu' }); await wait(500); now('roof in hand'); for (const q of [[0, 0], [8, 0], [8, 6], [0, 6], [0, 0]]) await at(g, q); now('a roof'); await key(g, 'Escape');
    const n = steps(g); await key(g, 'z', { ctrlKey: true }); g.say(`Ctrl+Z: ${n} to ${steps(g)}`); await key(g, 'y', { ctrlKey: true }); g.say(`Ctrl+Y: ${steps(g)}`); await at(g, [0, 3]); now('a wall pressed'); await open(g, '(Våning|Plan 1)'); await g.press(/^Ny våning/, { inside: '.dm-menu' }); await wait(600); now('a storey more'); g.say('its form: ' + g.read('[data-model-tools-storey-form]')); await key(g, 'Escape'); shut();
    const said = await own.approve(g, ds.id); now('approved'); assert.ok(!steps(g), 'no step waits'); return said;
  }, 900000);

  step('Lägg till: varje verktyg, först i tomma luften och sedan på en vägg', async (assert, g) => {
    const ds = await model(g); const first = await open(g, 'Lägg till'); g.say(`MENU Lägg till: ${first.items.length} items, ${first.size}`); shut(); const wrong = [];
    const clock = {}; const timed = async (what, work) => { const at0 = performance.now(); try { return await work(); } finally { clock[what] = (clock[what] || 0) + Math.round(performance.now() - at0); } };
    for (const it of first.items) {
      if (it.off) { g.say(`TOOL ${it.name}: off, ${it.tip}`); continue; }
      try {
        await timed('home', () => home(g, ds)); await timed('open', () => open(g, 'Lägg till')); await timed('choose', () => choose(g, it.name)); await wait(450); const where = `${g.shell.store.get().mode}${g.top() ? ', a dialog' : ''}${map(g) ? '' : ', no plan'}`; const asks = hint(g); const form = size(right(g));
        if (g.top() || !map(g) || g.shell.store.get().mode !== 'rita') { g.say(`TOOL ${it.name}: ${where}; ${g.read().slice(0, 500)}`); continue; }
        await timed('key', () => key(g, 'Enter')); const none = refused(g); for (const q of [[14, 1], [17, 1], [17, 4]]) await timed('at', () => at(g, q)); const air = steps(g); const airSaid = refused(g); await timed('back', () => back(g));
        await timed('home', () => home(g, ds)); await timed('open', () => open(g, 'Lägg till')); await timed('choose', () => choose(g, it.name)); await wait(300); await timed('at', () => at(g, [3, 0])); const wall = steps(g); const wallSaid = refused(g) || (wall ? '' : hint(g));
        g.say(`TOOL ${it.name}: ${where}; form ${form}; asks: ${asks.slice(0, 260)}; Enter at once: ${none || 'nothing said'}; three points in the air: ${air} steps ${airSaid}; on a wall: ${wall} steps ${wallSaid.slice(0, 240)}`); await timed('back', () => back(g)); g.say('CLOCK ' + JSON.stringify(clock)); for (const k of Object.keys(clock)) delete clock[k];
        if (!asks) wrong.push(it.name + ' says nothing');
      } catch (err) { wrong.push(`${it.name}: ${String(/** @type {any} */ (err).message).slice(0, 200)}`); g.say(`TOOL ${it.name}: STOP ${String(/** @type {any} */ (err).message).slice(0, 400)}`); await back(g).catch(() => {}); }
    }
    assert.deepEqual(wrong, []); return `${first.items.length} tools`;
  }, 900000);

  step('Ändra: varje verktyg utan något valt och med en vägg', async (assert, g) => {
    const ds = await model(g); await key(g, 'Escape'); await key(g, 'Escape'); const first = await open(g, 'Ändra'); g.say(`MENU Ändra: ${first.items.length} items, ${first.size}`); shut(); const wrong = [];
    for (const chosen of [false, true]) for (const it of first.items) {
      try {
        await home(g, ds); await key(g, 'Escape'); await key(g, 'Escape'); if (chosen) await at(g, [5, 0]); const m = await open(g, 'Ändra'); const now = m.items.find((x) => x.name === it.name); if (!now || now.off) { g.say(`CHANGE ${it.name}${chosen ? ' with a wall' : ''}: ${now ? 'off, ' + now.tip : 'not there'}`); shut(); continue; }
        await g.press(it.name, { inside: '.dm-menu' }); await wait(450); const asks = hint(g); const form = size(right(g)); const where = `${g.shell.store.get().mode}${g.top() ? ', a dialog: ' + g.read().slice(0, 300) : ''}`; if (g.top()) { g.say(`CHANGE ${it.name}${chosen ? ' with a wall' : ''}: ${where}`); continue; }
        await key(g, 'Enter'); const none = refused(g); for (const q of [[14, 1], [17, 1]]) await at(g, q); g.say(`CHANGE ${it.name}${chosen ? ' with a wall' : ''}: ${where}; form ${form}; asks: ${asks.slice(0, 260)}; Enter at once: ${none || 'nothing said'}; two points: ${steps(g)} steps ${refused(g)}`); await back(g); if (!asks) wrong.push(it.name + ' says nothing');
      } catch (err) { wrong.push(`${it.name}: ${String(/** @type {any} */ (err).message).slice(0, 200)}`); g.say(`CHANGE ${it.name}: STOP ${String(/** @type {any} */ (err).message).slice(0, 400)}`); await back(g).catch(() => {}); }
    }
    assert.deepEqual(wrong, []); return `${first.items.length} tools`;
  }, 900000);

  step('Visa, Granska och Data: vad varje val öppnar', async (assert, g) => {
    const ds = await model(g); const wrong = [];
    for (const menu of ['Visa', 'Granska', 'Data']) {
      await home(g, ds); const first = await open(g, menu); g.say(`MENU ${menu}: ${first.items.length} items, ${first.size}: ${first.items.map((x) => x.name + (x.off ? ' (off: ' + x.tip + ')' : '')).join(' | ')}`); shut();
      for (const it of first.items) {
        if (it.off || /^(Lossa|Till kalkylark)/.test(it.name)) continue;
        try {
          await home(g, ds); const was = { center: g.read('.dm-center'), right: g.read('.dm-right'), files: g.saved.length }; await open(g, menu); await g.press(it.name, { inside: '.dm-menu' }); await wait(1300);
          const more = (/** @type {string} */ sel, /** @type {string} */ old) => { const x = g.read(sel); return x === old ? 'as it was' : x.slice(0, 260); };
          g.say(`OPEN ${menu} > ${it.name}: ${g.shell.store.get().mode}${g.top() ? ' dialog ' + size(g.top()) + ': ' + g.read().slice(0, 400) : ` centre: ${more('.dm-center', was.center)} || right ${size(right(g))}: ${more('.dm-right', was.right)}`}${g.read('.dm-toast') ? ' || told: ' + g.read('.dm-toast') : ''}${g.saved.length > was.files ? ' || gave a file' : ''}`);
          if (!g.top() && g.read('.dm-center') === was.center && g.read('.dm-right') === was.right && !g.read('.dm-toast') && g.saved.length === was.files && g.shell.store.get().mode === 'rita') g.say(`SILENT ${menu} > ${it.name}`);
        } catch (err) { wrong.push(`${it.name}: ${String(/** @type {any} */ (err).message).slice(0, 200)}`); }
      }
    }
    assert.deepEqual(wrong, []); return 'ok';
  }, 900000);
  end();
})();
