// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A house from an empty model to the permit's files, through what a person sees and does alone (B-168): clicks where the pointer
 * would be, names read on the buttons and the fields, keys. Modules are called only to read the outcome. Each part is a test, and a
 * part whose model is missing goes on with a small house read from a file, so that a failure says where it is.
 *
 * What a new user would stumble on is written to the run's log as `RESA | <part> | <what>`: something in the way of a click, a
 * control without a name, a text whose key shows, a control outside its panel, a refusal and focus that is lost. Needs Python
 * (?python=1), which writes the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const a11y = D.require('tests/a11y');
  const t = (key, more) => D.require('ui/i18n').t(key, more);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const NAME = 'Resans hus';
  /** The journey: the app on the page, the model made, what was noted, the last file given to the browser to save. */
  const j = { root: /** @type {any} */ (null), shell: /** @type {any} */ (null), id: '', part: '', notes: /** @type {string[]} */ ([]), saved: /** @type {Blob|null} */ (null), made: /** @type {string[]} */ ([]), lastPoint: 0, sheets: 0, urls: /** @type {any} */ (null), file: /** @type {File|null} */ (null), counts: /** @type {any} */ (null) };
  const log = (text) => console.log(`DATASPATIUM-LOG: RESA | ${j.part} | ${text}`.replace(/\s*\n\s*/g, ' ').slice(0, 900));
  const note = (text) => { const line = `${j.part} | ${text}`; if (!j.notes.includes(line)) { j.notes.push(line); log('NOTE ' + text); } };

  // ---- What a person sees --------------------------------------------------------------------------------------------
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  /** Drawn, not hidden and with a size. @param {Element} el */
  const seen = (el) => { if (!el || !a11y.exposed(el)) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const topDialog = () => Array.from(document.querySelectorAll('dialog[open]')).pop() || null;
  /** The parts on the screen: a dialog alone when one is open, else the app and the menus over it. @returns {Element[]} */
  const screen = () => { const d = topDialog(); return d ? [d, ...document.querySelectorAll('.dm-menu')] : [j.root, ...document.querySelectorAll('.dm-menu')]; };
  const PRESSED = 'button, a[href], summary, [role="button"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="treeitem"]';
  /** The names on the screen of what can be pressed, for a failure's message. */
  const names = (sel = PRESSED, from = screen()) => Array.from(new Set(from.flatMap((r) => Array.from(r.querySelectorAll(sel))).filter(seen).map((el) => squash(a11y.nameOf(el)).slice(0, 50)))).filter(Boolean);
  const inside = (sel) => /** @type {Element[]} */ (Array.from(j.root.querySelectorAll(sel)));
  const hint = () => { const el = j.root.querySelector('[data-model-tools-card]'); return el && seen(el) ? squash(el.textContent) : ''; };
  const refusal = () => { const el = j.root.querySelector('[data-model-tools-error], [data-changes-error]'); return el && seen(el) ? squash(el.textContent) : ''; };
  /** What is said on the screen now, for a failure's message. */
  function said() {
    const d = topDialog();
    return [['dialog', d ? squash(d.textContent).slice(0, 300) : ''], ['line', hint()], ['errors', inside('.dm-error, [role="alert"]').filter(seen).map((e) => squash(e.textContent)).join(' / ').slice(0, 400)],
      ['toasts', Array.from(document.querySelectorAll('.dm-toast')).map((e) => squash(e.textContent)).join(' / ').slice(0, 300)], ['log', inside('li[data-kind="error"]').slice(-2).map((e) => squash(e.textContent)).join(' / ').slice(0, 400)]]
      .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');
  }
  async function until(fn, ms, what) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error(`waited ${Math.round(ms / 1000)} s for ${what}`); await wait(50); }
  }
  /** Something that can be pressed, by the name a person reads. @param {string} name @param {{in?: string, start?: boolean, sel?: string}} [o] @returns {any} */
  function find(name, o = {}) {
    const from = o.in ? screen().flatMap((r) => [...(r.matches(o.in || '') ? [r] : []), ...r.querySelectorAll(o.in || '')]) : screen();
    const all = from.flatMap((r) => Array.from(r.querySelectorAll(o.sel || PRESSED))).filter(seen);
    const label = (el) => squash(a11y.nameOf(el));
    const want = squash(name);
    return all.find((el) => label(el) === want) || (o.start ? all.find((el) => label(el).startsWith(want)) : null) || null;
  }

  // ---- What a person does --------------------------------------------------------------------------------------------
  /** The element at the middle of another, scrolled into view first; what lies over it is noted. @param {any} el */
  async function reach(el) {
    const middle = () => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; return { x, y, top: document.elementFromPoint(x, y) }; };
    if (!el.contains(middle().top)) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); await wait(20); }
    for (let i = 0; ; i++) {
      const { x, y, top } = middle();
      // A switch's own box lies under its drawn track, in the same label.
      if (top && (el.contains(top) || (el.closest('label') && el.closest('label').contains(top)))) return { x, y, top: el.contains(top) ? top : el };
      if (i === 0) note(`"${squash(a11y.nameOf(el)) || el.className}" is under ${top ? `${top.tagName.toLowerCase()}.${top.getAttribute('class') || ''} "${squash(top.textContent).slice(0, 60)}"` : `nothing: outside the window, at ${Math.round(x)}, ${Math.round(y)} of ${innerWidth} × ${innerHeight}${el.isConnected ? '' : ', and drawn anew since'}`}`);
      if (i > 80) throw new Error(`"${squash(a11y.nameOf(el))}" cannot be reached by the pointer`);
      await wait(100);
      // What has come in above it may have pushed it out of the window, and a person scrolls to it again (P-2760); the note stands.
      if (!top && i % 10 === 9) el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }
  const event = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: x, clientY: y }));
  /** @param {any} el */
  async function press(el) {
    const name = squash(a11y.nameOf(el));
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') throw new Error(`"${name}" is off: ${el.getAttribute('data-tip') || 'without a reason'}`);
    const { x, y, top } = await reach(el);
    event(top, 'pointermove', x, y); event(top, 'pointerdown', x, y);
    el.focus({ preventScroll: true });
    event(top, 'pointerup', x, y);
    el.click();
    await wait(60);
  }
  /** Presses what has a name, waited for. @param {string} name @param {any} [o] with ms */
  async function click(name, o = {}) {
    const el = await until(() => { const x = find(name, o); return x && !x.disabled ? x : null; }, o.ms || 15000, `"${name}"`).catch((err) => {
      const off = find(name, o);
      throw new Error(`${err.message}${off ? ` (off: ${off.getAttribute('data-tip') || 'without a reason'})` : `; there is: ${names(o.sel || PRESSED, o.in ? screen().flatMap((r) => Array.from(r.querySelectorAll(o.in))) : screen()).slice(0, 70).join(' | ')}`}`);
    });
    await press(el);
  }
  const FIELDS = 'input, select, textarea';
  /** A field by its label. @param {string} label @param {string} [where] */
  const field = (label, where) => find(label, { in: where, sel: FIELDS });
  async function fill(label, value, where) {
    // In a narrow window a tool's fields are folded into a row (R3): a person opens it first.
    const row = () => /** @type {any} */ (inside('[data-model-tools-fold]:not([open]) > summary').find(seen)); if (where === FORM) { await until(() => field(label, where) || row(), 8000, `the field "${label}" or its row`).catch(() => null); if (!field(label, where) && row()) await press(row()); }
    const el = await until(() => field(label, where), 8000, `the field "${label}"`).catch((err) => { throw new Error(`${err.message}; there is: ${names(FIELDS).join(' | ')}`); });
    if (el.disabled) throw new Error(`the field "${label}" is off`);
    if (el.tagName === 'SELECT') {
      const all = /** @type {HTMLOptionElement[]} */ (Array.from(el.options));
      const option = all.find((x) => squash(x.textContent) === value) || all.find((x) => squash(x.textContent).startsWith(value));
      if (!option) throw new Error(`"${label}" has no "${value}" but ${all.map((x) => squash(x.textContent)).join(' | ')}`);
      await reach(el); el.focus(); el.value = option.value;
    } else { await reach(el); el.focus(); el.select(); el.value = String(value); el.dispatchEvent(new Event('input', { bubbles: true })); }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(60);
  }
  async function key(name, more = {}) {
    const el = document.activeElement || document.body;
    el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: name, bubbles: true, cancelable: true }, more)));
    el.dispatchEvent(new KeyboardEvent('keyup', Object.assign({ key: name, bubbles: true }, more)));
    await wait(60);
  }
  /** Where a tool's options stand: the inspector, or in a narrow window the dock between the plan and the tool row. */
  const FORM = '.dm-right, .dm-model-tool-dock';
  /**
   * A side panel shown or put away with its button in the top bar, as in a narrow window, where it is a sheet; a column stays.
   * How often is counted, as one who works should not have to. @param {'left'|'right'} side @param {boolean} [on]
   */
  async function panel(side, on = true) {
    const is = j.shell.el.getAttribute('data-' + side);
    if ((is !== 'closed') === on || is === 'open') return;
    j.sheets += 1; await click(t(side === 'left' ? 'shell.toggle.left' : 'shell.toggle.right')); await wait(350);
  }
  /** A menu's button and then one of its items. @param {string} button @param {string} item @param {any} [o] */
  async function menu(button, item, o = {}) {
    if (!find(button, o) && find(t('common.more'), { in: '.dm-toolrow' })) { note(`"${button}" is in Fler alternativ`); await click(t('common.more'), { in: '.dm-toolrow' }); await click(button, { in: '.dm-menu', start: true }); } else await click(button, o);
    const rows = () => Array.from(document.querySelectorAll('.dm-menu [data-menu-item]'));
    const label = (el) => squash((el.querySelector('.dm-menu-label') || el).textContent);
    const row = await until(() => rows().find((el) => label(el) === item), 8000, `"${item}" in "${button}"`).catch((err) => { throw new Error(`${err.message}; there is: ${rows().map(label).join(' | ')}`); });
    await press(row);
  }
  /** The model's tools as one list, as a narrow window has them, when it has a tool or a group of that name. @param {string} name @returns {any} */
  const toolList = (name) => inside('.dm-tool-pick select').filter(seen).find((el) => Array.from(el.querySelectorAll('option, optgroup')).some((x) => squash(/** @type {any} */ (x).label) === name)) || null;
  const lines = (/** @type {string} */ name) => inside('.dm-left [data-tool-list] [data-part="main"]').filter((x) => seen(x) && !x.hasAttribute('data-tool-recent') && (x.hasAttribute('data-tool') || x.hasAttribute('aria-expanded')) && squash((x.querySelector('.dm-tree-label') || x).textContent) === name);
  /** How many times a tool or a group is offered on the screen, as a tab or in the list. @param {string} name */
  const offered = (name) => lines(name).length + inside('[role="tab"]').filter((x) => seen(x) && squash(x.textContent) === name).length + inside('.dm-tool-pick select').filter(seen).flatMap((el) => Array.from(el.querySelectorAll('option, optgroup'))).filter((x) => squash(/** @type {any} */ (x).label) === name).length;
  /** A tab, or the same in the list the last ones go into when the row is too narrow for them (dm-tabs), or in the list of tools. @param {string} name */
  async function tab(name) {
    // In Analysera the tools are a list in the object panel, in groups (A1): a group is unfolded, and a tool pressed.
    const line = lines(name)[0]; if (line) { if (line.getAttribute('aria-expanded') !== 'true') await press(line); return; }
    const list = find(name, { sel: '[role="tab"]' }) ? null : toolList(name);
    if (list) {
      const option = Array.from(list.options).find((/** @type {any} */ x) => squash(x.label) === name); await press(list); if (!option) return; // a group's name is a heading there
      list.value = /** @type {any} */ (option).value; list.dispatchEvent(new Event('change', { bubbles: true })); await wait(60); return;
    }
    const more = () => inside('[data-tabs-more] button').filter(seen);
    if (!find(name, { sel: '[role="tab"]' })) for (const b of more()) {
      await press(b); const row = Array.from(document.querySelectorAll('.dm-menu [data-menu-item]')).find((el) => squash((el.querySelector('.dm-menu-label') || el).textContent) === name);
      if (row) { await press(row); return; }
      await key('Escape');
    }
    await click(name, { sel: '[role="tab"]' });
  }
  const mode = (id) => click(t('mode.' + id), { in: 'nav.dm-modes', start: true });

  // ---- The plan -----------------------------------------------------------------------------------------------------
  const plan = () => { const el = j.root.querySelector('[data-model-plan] .dm-model-plan-map'); return el && seen(el) ? /** @type {any} */ (el)._dmStorey : null; };
  /** Where a point of the storey stands on the screen now, and whether a mouse can point at it there. @param {number[]} q */
  function spotOf(q) {
    const view = plan(); const el = j.root.querySelector('[data-model-plan] .dm-model-plan-map');
    view.map.renderSync(); const p = view.pixelOf(q); const r = el.getBoundingClientRect(); const x = r.left + p[0]; const y = r.top + p[1];
    // The plan's own buttons (north, zoom) lie over a corner of it: what is under them is moved out from there first.
    const over = document.elementFromPoint(x, y);
    return { x, y, in: p[0] > 4 && p[1] > 4 && p[0] < r.width - 4 && p[1] < r.height - 4 && !(over && el.contains(over) && over.closest('button')) };
  }
  /** A turn of the mouse wheel towards oneself, over the middle of the plan: it zooms out. @param {any} el */
  function wheel(el) {
    const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const top = document.elementFromPoint(x, y);
    (top && el.contains(top) ? top : el.querySelector('canvas')).dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, deltaY: 120, deltaMode: 0 }));
  }
  /** Zooms out until the point can be pointed at. @param {number[]} q */
  async function intoPlan(q) {
    const el = j.root.querySelector('[data-model-plan] .dm-model-plan-map');
    for (let i = 0; !spotOf(q).in; i++) { if (i > 12) throw new Error(`the point ${q} does not come into the plan`); if (!i) note(`zooms out to see ${q}`); wheel(el); await wait(350); }
  }
  /** A click in the plan at a point of the storey in metres, as a mouse gives it: not twice within a double click. @param {number[]} q */
  async function at(q) {
    if (!plan()) { const t0 = performance.now(); await until(plan, 20000, 'a plan on the screen'); note(`the plan was away for ${Math.round(performance.now() - t0)} ms or more`); }
    let view = plan();
    let el = j.root.querySelector('[data-model-plan] .dm-model-plan-map');
    const spot = () => spotOf(q); await intoPlan(q);
    const left = 320 - (performance.now() - j.lastPoint);
    if (left > 0) await wait(left);
    if (plan() !== view) { note(`the plan was drawn anew before the click at ${q}`); view = await until(plan, 20000, 'the plan drawn anew'); el = j.root.querySelector('[data-model-plan] .dm-model-plan-map'); }
    const s = spot(); const top = document.elementFromPoint(s.x, s.y);
    if (!top || !el.contains(top)) note(`the point ${q} is under ${top ? `${top.tagName.toLowerCase()}.${top.getAttribute('class') || ''} "${squash(top.textContent).slice(0, 60)}"` : 'nothing'}`);
    const target = top && el.contains(top) ? top : view.map.getViewport().querySelector('canvas') || view.map.getViewport();
    event(target, 'pointermove', s.x, s.y); event(target, 'pointerdown', s.x, s.y); el.focus({ preventScroll: true }); event(target, 'pointerup', s.x, s.y);
    j.lastPoint = performance.now();
    await wait(40);
    // Neither the tool's line nor the text of an empty storey may move the plan under the mouse.
    if (plan() === view) { const n = spot(); const moved = Math.hypot(n.x - s.x, n.y - s.y); if (moved > 1.5) throw new Error(`the plan moved ${moved.toFixed(1)} px under the mouse at ${q}`); }
  }
  /** The steps of Ändringar, as its heading counts them. */
  const steps = () => { const el = j.root.querySelector('dm-collapsible[data-model-inspector-section="changes"]'); return el ? Number(String(el.getAttribute('count') || '0').replace(/\D/g, '')) : 0; };
  const tool = (name, group = 'build') => menu(t('model.edit.group.' + group), t('model.edit.tool.' + name));
  /** The storey the tools stand on, as the tool row's button says. */
  const storeyButton = () => String(names(PRESSED, inside('.dm-toolrow')).find((x) => x.startsWith(t('model.edit.storey.now', { name: '' }).trim())) || t('model.edit.nostorey.short'));
  /** Points with a tool, and that they made a number of steps. */
  async function draw(what, points, more = 1) {
    const before = steps();
    const map = j.root.querySelector('[data-model-plan] .dm-model-plan-map').getBoundingClientRect();
    if (map.height < innerHeight * 0.4) note(`the plan has ${Math.round(map.height)} of ${innerHeight} px left while ${what} is drawn`);
    if (!plan()) await until(plan, 20000, 'a plan on the screen');
    for (const q of points) await intoPlan(q);
    for (const q of points) { await at(q); if (refusal()) { note(`${what} at ${q}: "${refusal()}"`); break; } }
    await until(() => steps() >= before + more, 5000, `${what} as ${more} step(s)`).catch((err) => { throw new Error(`${err.message}, ${before} became ${steps()}`); });
  }

  // ---- The journey's parts ------------------------------------------------------------------------------------------
  /** What the whole screen shows that a person would stumble on. @param {string} where */
  async function look(where) {
    for (const r of screen()) for (const p of a11y.audit(r)) note(`${p.rule} ${p.element}`);
    const walker = document.createTreeWalker(j.root, NodeFilter.SHOW_TEXT); let n;
    while ((n = walker.nextNode())) {
      const text = squash(n.textContent);
      if (/^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9_]+){2,}$/.test(text) && n.parentElement && seen(n.parentElement) && !n.parentElement.closest('table, code, pre')) note(`a key shows: ${text}`);
    }
    for (const side of inside('.dm-left, .dm-right').filter(seen)) {
      const r = side.getBoundingClientRect();
      for (const el of side.querySelectorAll('button, input, select')) { const b = el.getBoundingClientRect(); if (seen(el) && !el.closest('table, [role="tablist"]') && (b.right > r.right + 2 || b.left < r.left - 2)) note(`"${squash(a11y.nameOf(el)).slice(0, 50)}" goes outside its panel`); }
    }
    // What is drawn anew has half a second to take the focus back, as in tests/walk.
    for (let i = 0; i < 20 && document.activeElement === document.body && !topDialog(); i++) await new Promise((r) => setTimeout(r, 30));
    if (document.activeElement === document.body && !topDialog()) throw new Error(`the focus is lost after "${where}"`);
  }
  /** A part's steps: each failing one is kept, and the part goes on unless the step is needed for the rest. */
  function part(name) {
    j.part = name;
    const failed = [];
    const end = () => { if (failed.length) throw new Error(`${failed.length} step(s): ${failed.join(' ;; ').slice(0, 2500)}`); };
    return {
      end,
      async step(what, fn, needed = false) {
        const t0 = performance.now();
        try { await fn(); log(`${what}: ok, ${Math.round(performance.now() - t0)} ms`); await look(what); } catch (err) {
          failed.push(`${what}: ${(err && err.message) || err} [${said()}]`); log(`${what}: FAILED ${failed[failed.length - 1]}`);
          for (let i = 0; i < 3 && topDialog(); i++) { await key('Escape'); const d = /** @type {any} */ (topDialog()); if (d) d.close(); }
          if (needed) end();
        }
      },
    };
  }
  const python = async () => { try { if (new URLSearchParams(location.search).get('python') === '1') return true; } catch (_e) { /* no address */ } return !!(await D.require('engines/python/catalog').cachedRuntime()); };
  const SKIPPED = 'skipped: Python components not cached (open the page with ?python=1)';
  const countsOf = async (id) => Object.fromEntries((await D.require('data/model').rowsOf(id, 'select typ, count(*) as n from data group by typ')).map((r) => [String(r.typ), Number(r.n)]));
  async function start() {
    if (j.root) return;
    for (const x of document.querySelectorAll('.dm-toast')) x.remove(); // what a test before this one said, which would lie over the plan
    history.replaceState(null, '', location.pathname + location.search);
    j.root = document.createElement('div');
    j.root.style.cssText = 'position:fixed; inset:0; z-index:1; background:white;';
    document.body.appendChild(j.root);
    j.shell = await D.require('app').start(j.root);
    // What the app gives the browser to save, read where the address of the file is made.
    // A worker's script and a picture get addresses too, so a file is one whose link was followed.
    j.urls = URL.createObjectURL;
    URL.createObjectURL = function (blob) { const url = j.urls.call(URL, blob); if (blob instanceof Blob) addresses.set(url, blob); return url; };
    document.addEventListener('click', followed, true);
  }
  const addresses = new Map();
  // Nothing reaches the browser's downloads: Firefox opens a saved PDF in a tab of its own, which hides this page and slows its timers.
  const followed = (e) => { const a = e.target && e.target.closest && e.target.closest('a[download]'); if (a && addresses.has(a.href)) { j.saved = addresses.get(a.href); e.preventDefault(); } };
  /** The model the later parts work with: the journey's own, or a small house read as a file when it was never built. */
  async function house() {
    await start();
    if (j.id && j.counts) return;
    note('the journey\'s own house is missing: a small one from a file instead');
    const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, NAME + ' (reserv)');
    j.id = ds.id; j.made.push(ds.id); j.counts = await countsOf(ds.id);
    await until(() => j.shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
    j.shell.store.set({ selectedId: ds.id });
  }
  /** Förhandsvisa and Godkänn, with what they answer. */
  async function approve() {
    log(`until here the sheets were opened and closed ${j.sheets} times`);
    await panel('right');
    await click(t('ai.change.preview'), { in: '.dm-right' });
    await until(() => { const b = find(t('ai.change.approve'), { in: '.dm-right' }); return (b && !b.disabled) || refusal() || j.root.querySelector('[data-ai-findings]:not([data-ai-findings="0"])'); }, 400000, 'the preview');
    const report = j.root.querySelector('[data-ai-report]');
    if (report) log('the preview says: ' + squash(report.textContent));
    await click(t('ai.change.approve'), { in: '.dm-right', ms: 3000 });
    const d = topDialog();
    if (d) { log('asked: ' + squash(d.textContent)); const ok = Array.from(d.querySelectorAll('button')).filter(seen).pop(); if (ok) await press(ok); }
    await until(() => steps() === 0, 60000, 'the approval');
    // The storey stays on the screen, as a picture while it is drawn anew.
    const shown = j.root.querySelector('[data-model-plan]');
    if (!shown || !seen(shown) || !(plan() || shown.querySelector('.dm-model-still'))) throw new Error(`the approval leaves the plan: ${squash(shown && shown.textContent) || 'nothing'}`);
    await until(plan, 30000, 'the plan drawn anew');
    await until(() => { const at = document.activeElement; return at && at !== document.body; }, 3000, 'the focus somewhere after the approval');
    log(`after the approval the focus is on ${document.activeElement.tagName}.${document.activeElement.className}`);
    await panel('right', false);
    j.counts = await countsOf(j.id);
    log('the model holds ' + JSON.stringify(j.counts));
  }
  /** The grids of the model, which are no elements of its table: read in the file. */
  const grids = async () => { const o = await D.require('data/model').original(j.id); return (new TextDecoder('latin1').decode(o.bytes).match(/=\s*IFCGRID\(/g) || []).length; };
  const has = (cls, n = 1) => { const k = Object.keys(j.counts || {}).filter((x) => x.toUpperCase().startsWith(cls.toUpperCase())).reduce((a, x) => a + j.counts[x], 0); if (k < n) throw new Error(`${n} ${cls} wanted, the model has ${k}: ${JSON.stringify(j.counts)}`); };

  test('journey 1: a new model from Hantera, opened in Rita', async () => {
    if (!(await python())) return SKIPPED;
    await start();
    const p = part('1 ny modell');
    await p.step('Ny datamängd', async () => { await mode('hantera'); if (!find(t('newdataset.button'))) await panel('left'); await menu(t('newdataset.button'), t('import.sources.newmodel')); await until(() => field(t('newmodel.name')), 8000, 'the form'); if (document.activeElement !== field(t('newmodel.name'))) throw new Error('the form opens without the focus in its first field'); }, true);
    await p.step('formuläret', async () => {
      await fill(t('newmodel.name'), NAME); await fill(t('newmodel.building'), 'Huset'); await fill(t('newmodel.storey'), 'Plan 1');
      await click(t('newmodel.create'));
      await until(() => find(t('newmodel.draw')) || j.root.querySelector('[data-newmodel-error]'), 400000, 'the model made');
      const ds = (await D.require('data/datasets').list()).find((x) => x.name === NAME);
      if (!ds) throw new Error('no dataset with the name given');
      j.id = ds.id; j.made.push(ds.id);
    }, true);
    await p.step('öppnas', async () => { await click(t('newmodel.draw')); await until(() => find(t('model.edit.group.build')), 60000, 'Bygg in the tool row'); }, true);
    p.end();
    return j.id;
  }, 900000);

  test('journey 2: a storey more, a grid, walls taken back and made again, openings and slabs, approved', async () => {
    if (!(await python())) return SKIPPED;
    await start();
    if (!j.id) return 'skipped: no model from journey 1';
    const p = part('2 stomme');
    await p.step('2D', async () => { await click(t('model.tab.2d')); await until(plan, 30000, 'the plan'); }, true);
    await p.step('Ny våning', async () => {
      await menu(storeyButton(), t('model.edit.storey.new'));
      const form = '[data-model-tools-storey-form]';
      await fill(t('model.edit.storey.name'), 'Plan 2', form); await fill(t('model.edit.storey.elevation'), '3', form);
      await click(t('model.edit.storey.add'), { in: form });
      await until(() => steps() === 1, 20000, 'the storey as a step');
      { const at = document.activeElement; if (!at || !at.closest('[data-model-tools-storey]')) throw new Error(`the focus is on ${at && at.tagName}, not on the storey's button`); }
      log(`after it the tools stand on: ${storeyButton()}; the form is ${j.root.querySelector(form) ? 'open' : 'closed'}`);
    });
    // The new storey may have become the one the tools work on: the walls go on Plan 1.
    await p.step('tillbaka till Plan 1', async () => {
      const now = t('model.edit.storey.now', { name: 'Plan 1' });
      if (storeyButton() !== now) { if (!/Plan 2/.test(Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join(' '))) note(`Ny våning moves the tools to ${storeyButton()} without a word`); await menu(storeyButton(), 'Plan 1'); }
      await until(() => storeyButton() === now, 5000, 'the tools on Plan 1');
      if (j.root.querySelector('[data-model-tools-storey-form]')) await click(t('common.close'), { in: '[data-model-tools-storey-form]' });
    });
    await p.step('Rutnät', async () => {
      await tool('grid');
      await fill(t('model.edit.grid.x_count'), '2', FORM); await fill(t('model.edit.grid.y_count'), '2', FORM);
      await fill(t('model.edit.grid.x_spacing'), '5', FORM); await fill(t('model.edit.grid.y_spacing'), '3.5', FORM);
      await draw('the grid', [[0, 0]]);
    });
    await p.step('Vägg', async () => {
      await tool('wall'); await fill(t('model.edit.thickness'), '0.3', FORM);
      await draw('the outer walls', [[0, 0], [10, 0], [10, 7], [0, 7], [0, 0]], 4);
    });
    await p.step('Ctrl+Z och Ctrl+Y', async () => {
      const n = steps(); const on = document.activeElement;
      await key('z', { ctrlKey: true });
      const less = steps();
      if (less >= n) throw new Error(`Ctrl+Z in the plan took nothing back (${n} → ${less}), the focus on ${on && on.className}`);
      log(`Ctrl+Z takes back ${n - less} step(s)`);
      await key('y', { ctrlKey: true });
      if (steps() !== n) throw new Error(`Ctrl+Y does not give them back (${n} → ${less} → ${steps()})`);
    });
    await p.step('innervägg', async () => {
      log('after the closed ring the line says: ' + hint());
      if (!field(t('model.edit.thickness'), FORM) && !inside('[data-model-tools-fold]').some(seen)) await tool('wall');
      await fill(t('model.edit.thickness'), '0.1', FORM);
      await draw('the inner wall', [[6, 0], [6, 7]]);
      await key('Escape');
    });
    await p.step('Dörr', async () => { await tool('door'); await draw('the front door', [[3, 0]]); await draw('the inner door', [[6, 3.5]]); });
    await p.step('Fönster', async () => { await tool('window'); await draw('three windows', [[2, 7], [8, 7], [10, 3.5]], 3); });
    await p.step('Bjälklag', async () => { await tool('slab'); await draw('the slab', [[0, 0], [10, 0], [10, 7], [0, 7], [0, 0]]); await key('Escape'); });
    await p.step('Förhandsvisa och Godkänn', approve, true);
    await p.step('modellen', async () => { has('IfcWall', 5); if (j.counts.IfcWall !== 5) throw new Error(`five walls were drawn, the model has ${j.counts.IfcWall}`); has('IfcDoor', 2); has('IfcWindow', 3); has('IfcSlab'); const n = await grids(); if (n !== 1) throw new Error(`${n} grids in the file`);
      const own = (await D.require('data/model').rowsOf(j.id, "select distinct namn from data where typ in ('IfcWall', 'IfcDoor', 'IfcWindow', 'IfcSlab')")).map((r) => String(r.namn)).sort();
      const wanted = ['wall', 'door', 'window', 'slab'].map((k) => t('model.name.' + k)).sort(); if (own.join() !== wanted.join()) throw new Error(`the names ${own.join(', ')}, not ${wanted.join(', ')}`); });
    p.end();
    return JSON.stringify(j.counts);
  }, 900000);

  test('journey 3: rooms, a stair, a pipe, the upper floor and the roof, approved, and the choice after it', async () => {
    if (!(await python())) return SKIPPED;
    await start();
    if (!j.counts) return 'skipped: no house from journey 2';
    const p = part('3 rum, trappa, tak');
    await p.step('planen finns kvar', async () => { await until(plan, 30000, 'the plan'); }, true);
    await p.step('Rum', async () => {
      await tool('space'); await fill(t('model.edit.space.name'), 'Vardagsrum', FORM); await fill(t('model.edit.space.number'), '101', FORM);
      await draw('the living room', [[4.5, 5]]);
      await fill(t('model.edit.space.name'), 'Kök', FORM);
      await draw('the kitchen', [[8, 5]]);
      const num = field(t('model.edit.space.number'), FORM);
      if (!num || num.value !== '103') throw new Error(`the number should count up to 103, it is ${num && num.value}`);
    });
    await p.step('Trappa', async () => { await tool('stair'); await draw('the stair', [[1, 1.2], [5, 1.2]]); });
    await p.step('Rör', async () => { await tool('pipe'); await fill(t('model.edit.pipe.type'), t('model.edit.pipe.system.DOMESTICCOLDWATER'), FORM); await draw('the pipe', [[7, 1], [9, 1], [9, 5], [9, 5]]); });
    await p.step('Plan 2', async () => {
      await key('Escape');
      await menu(storeyButton(), 'Plan 2');
      await until(() => { const v = plan(); return v && v.name === 'Plan 2'; }, 20000, 'Plan 2 shown').catch((err) => { const v = plan(); throw new Error(`${err.message}, it shows ${v && v.name}`); });
      const at = document.activeElement; if (!at || !at.closest('[data-model-tools-storey]')) throw new Error(`the storey's button has lost the focus to ${at ? at.tagName : 'nothing'}`);
    });
    await p.step('bjälklaget däruppe', async () => { await tool('slab'); await draw('the upper floor', [[0, 0], [10, 0], [10, 7], [0, 7], [0, 0]]); });
    await p.step('Tak', async () => {
      await tool('roof'); await fill(t('model.edit.roof.shape'), t('model.edit.roof.shape.gable'), FORM); await fill(t('model.edit.roof.pitch'), '30', FORM);
      await draw('the roof', [[0, 0], [10, 0], [10, 7], [0, 7], [0, 0]]);
      await key('Escape');
    });
    await p.step('Förhandsvisa och Godkänn', async () => {
      const el = j.root.querySelector('[data-model-plan] .dm-model-plan-map'); el.focus({ preventScroll: true }); await key('-'); await wait(400);
      const was = plan().map.getView().getResolution(); const stood = spotOf([5, 3.5]);
      await approve();
      await until(plan, 30000, 'the plan after it');
      const now = plan().map.getView().getResolution();
      if (Math.abs(now / was - 1) > 0.01) throw new Error(`the plan was zoomed to ${was.toFixed(4)} m a pixel and is ${now.toFixed(4)} after the approval`);
      const stands = spotOf([5, 3.5]); const off = [stands.x - stood.x, stands.y - stood.y];
      if (Math.hypot(...off) > 2) throw new Error(`the plan moved ${off.map((c) => c.toFixed(1)).join(', ')} px on the screen with the approval`);
    }, true);
    await p.step('modellen', async () => { has('IfcSpace', 2); has('IfcStair'); has('IfcRoof'); has('IfcSlab', 2); has('IfcPipeSegment'); });
    await p.step('ett element väljs och hålls', async () => {
      await key('Escape');
      if (storeyButton() !== t('model.edit.storey.now', { name: 'Plan 1' })) await menu(storeyButton(), 'Plan 1');
      await until(() => { const v = plan(); return v && v.name === 'Plan 1'; }, 20000, 'Plan 1 shown');
      await at([8, 0]);
      const wall = () => /IfcWall/.test(inside('.dm-right').map((x) => x.textContent).join(' '));
      await panel('right'); await until(wall, 8000, 'the wall in the inspector');
      await panel('right', false); await click(t('bearbeta.tab.model')); await until(() => j.root.querySelector('.dm-model-canvas'), 30000, 'the 3D view'); await wait(800);
      if (!wall()) throw new Error('from 2D to 3D the wall is no longer chosen');
    });
    p.end();
    return JSON.stringify(j.counts);
  }, 900000);

  test('journey 4: Kontrollera: every check on the model, and what each says', async () => {
    if (!(await python())) return SKIPPED;
    await house();
    const p = part('4 kontroll');
    await p.step('öppnas', async () => { await mode('kontrollera'); await until(() => j.root.querySelector('[data-kontrollera-model]'), 30000, 'the model\'s cards'); }, true);
    for (const attr of ['data-defects-run', 'data-health-run', 'data-design-run', 'data-furniture-run', 'data-rooms-run', 'data-network-run', 'data-model-quality-run', 'data-rules-run', 'data-designations-run']) {
      const id = attr.slice(5, -4);
      await p.step(attr.slice(5, -4), async () => {
        await until(() => D.require('tests/open-check').step(j.root, id), 10000, 'the check ' + id);
        const host = () => j.root.querySelector(`[${attr}]`); const btn = () => { const el = host(); return el ? (el.matches('button') ? el : el.querySelector('button')) : null; };
        await until(() => btn() && seen(btn()), 10000, 'its button');
        const cardOf = () => btn() && (btn().closest('[data-card]') || btn().closest('dm-collapsible'));
        const title = squash((cardOf() && cardOf().querySelector('h2, h3, h4, summary') || {}).textContent);
        const quiet = () => host() && !host().hasAttribute('loading') && btn() && !btn().disabled;
        await until(quiet, 60000, `"${title}" to have read what it shows`);
        const card0 = cardOf();
        // Kvalitetsrapport reads the results itself when it opens: it has said it all before the press.
        const before = id === 'model-quality' ? '' : squash(card0 && card0.textContent);
        await press(btn()); await wait(200);
        await until(quiet, 120000, `"${title}" to finish`);
        // The page may have been drawn anew under the press, with nothing said in the card any more.
        if (cardOf() !== card0 && squash(cardOf().textContent) === before) { note(`${title}: the card was drawn anew and what it had begun is gone; pressed again`); await press(btn()); await wait(200); await until(quiet, 120000, `"${title}" to finish`); }
        const after = cardOf();
        if (squash(after && after.textContent) === before) throw new Error(`"${title}" says nothing new when it is done`);
        log(`${title} says: ${squash(after && after.textContent)}`);
        const errors = Array.from(after ? after.querySelectorAll('p.dm-error') : []).filter(seen).map((e) => squash(e.textContent));
        if (errors.length) note(`${title}: ${errors.join(' / ')}`);
      });
    }
    p.end();
    return 'ok';
  }, 900000);

  test('journey 5: Analysera: the areas of the rooms and the energy', async () => {
    if (!(await python())) return SKIPPED;
    await house();
    const p = part('5 areor och energi');
    await p.step('öppnas', async () => { await mode('analysera'); await until(() => offered(t('model.toolgroup.amounts')), 30000, 'the group'); await tab(t('model.toolgroup.amounts')); await until(() => offered(t('model.tool.areas')), 30000, 'the tab Areor').catch((err) => { throw new Error(`${err.message}; there is: ${names('[role="tab"]').join(' | ')}`); }); }, true);
    for (const id of ['areas', 'energy', 'quantities']) {
      await p.step(id, async () => {
        await tab(t('model.toolgroup.' + D.require('ui/analysis/model-panel').groupOf(id)));
        if (offered(t('model.tool.' + id)) !== 1) note(`more than one tab is named ${t('model.tool.' + id)}`);
        await tab(t('model.tool.' + id));
        const body = await until(() => { const el = j.root.querySelector(`[data-model-result="${id}"]`); return el && !el.querySelector('dm-spinner, dm-progress') && squash(el.textContent) ? el : null; }, 60000, 'its result')
          .catch((err) => { const el = j.root.querySelector('.dm-tool-result'); throw new Error(`${err.message}; it says: ${squash(el && el.textContent).slice(0, 300)}`); });
        log(`${id} says: ${squash(body.textContent)}`);
      });
    }
    p.end();
    return 'ok';
  }, 600000);

  /** Exportera with a format chosen by its name; the file the browser is given. @param {string} format @returns {Promise<Blob>} */
  async function save(format) {
    await mode('exportera');
    for (const x of /** @type {any} */ (document.querySelectorAll('[data-format-more]'))) x.open = true; // Fler alternativ has every format (X3)
    await fill(t('export.format'), format);
    j.saved = null;
    await click(t('export.run'));
    for (let i = 0; i < 1200 && !j.saved; i++) { const d = topDialog(); if (d) throw new Error('asked: ' + squash(d.textContent).slice(0, 300)); await wait(100); }
    if (!j.saved) throw new Error('no file');
    return /** @type {Blob} */ (j.saved);
  }

  test('journey 6: a drawing of the house seen in Visualisera and all of them saved as a PDF', async () => {
    if (!(await python())) return SKIPPED;
    await house();
    const p = part('6 ritning');
    await p.step('Ritningar ur modellen', async () => {
      await mode('bearbeta'); await until(() => find(t('model.group.view')), 30000, 'Visa in the tool row');
      await menu(t('model.group.view'), t('model.drawings'));
      await until(() => { const img = j.root.querySelector('[data-drawing-preview]'); return img && seen(img) && img.getAttribute('src'); }, 90000, 'the drawing');
      log('the drawing\'s fields: ' + names(FIELDS, inside('[data-drawing-form]')).join(' | '));
    });
    await p.step('PDF', async () => { const b = await save(t('export.format.model-drawings')); const head = await b.slice(0, 5).text(); if (head !== '%PDF-') throw new Error(`no PDF but "${head}", ${b.size} bytes`); log(`${b.size} bytes`); });
    p.end();
    return 'ok';
  }, 600000);

  test('journey 7: the permit\'s documents from Kontrollera', async () => {
    if (!(await python())) return SKIPPED;
    await house();
    const p = part('7 bygglov');
    const card = () => { const el = j.root.querySelector('[data-permit-run]'); return el ? el.closest('[data-card]') : null; };
    await p.step('Redo för bygglov', async () => {
      await mode('kontrollera');
      await until(() => D.require('tests/open-check').step(j.root, 'permit'), 30000, 'Redo för bygglov');
      const host = await until(() => j.root.querySelector('[data-permit-run]'), 30000, 'Pröva'); await press(host.querySelector('button') || host);
      await until(() => j.root.querySelector('[data-permit-ready], [data-permit-error]'), 120000, 'the answer');
      log('the card says: ' + squash(card().textContent));
    }, true);
    await p.step('paketet', async () => {
      const name = [t('permitpkg.save.permit'), t('permitpkg.save.notice')].find((x) => find(x));
      if (!name) throw new Error('no package to save; there is: ' + names(PRESSED, [card()]).join(' | '));
      j.saved = null; await click(name);
      for (let i = 0; i < 1200; i++) {
        const d = topDialog();
        if (!d && j.saved && !(await D.require('platform/storage/zip').readZip(j.saved).then(() => false, () => true))) break;
        if (d) { log(`asked: ${squash(d.textContent).slice(0, 500)}; buttons: ${names('button', [d]).join(' | ')}`); await look('granskningen'); const ok = Array.from(d.querySelectorAll('dm-button[variant="primary"] button')).filter(seen).pop() || Array.from(d.querySelectorAll('button')).filter(seen).pop(); if (ok) await press(ok); }
        await wait(100);
      }
      if (!j.saved) throw new Error('no file');
      const files = Object.keys(await D.require('platform/storage/zip').readZip(j.saved));
      log('the package holds: ' + files.join(' | '));
      if (!files.some((f) => /\.ifc$/i.test(f)) || !files.some((f) => /\.pdf$/i.test(f))) throw new Error('the model and a PDF wanted: ' + files.join(' | '));
    });
    p.end();
    return 'ok';
  }, 600000);

  test('journey 8: the model saved as IFC and opened again holds the same', async (assert) => {
    if (!(await python())) return SKIPPED;
    await house();
    const p = part('8 IFC ut och in');
    await p.step('exporten', async () => { const b = await save(t('export.format.model-original')); const text = await b.text(); if (!text.startsWith('ISO-10303-21;')) throw new Error('no STEP file: ' + text.slice(0, 40)); j.file = new File([b], 'resans-hus-ater.ifc'); }, true);
    await p.step('importen', async () => {
      await mode('inhamta');
      const zone = () => /** @type {any} */ (j.root.querySelector('dm-dropzone input[type="file"]'));
      if (!zone()) await click(t('import.sources.files'), { in: '.dm-left', start: true });
      const input = await until(zone, 10000, 'the drop zone');
      const before = new Set((await D.require('data/datasets').list()).map((x) => x.id));
      const files = new DataTransfer(); files.items.add(/** @type {File} */ (j.file)); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      await click(t('common.import'), { in: '.dm-center', ms: 30000 });
      const ds = await until(async () => { const d = topDialog(); if (d) throw new Error('asked: ' + squash(d.textContent).slice(0, 300)); return (await D.require('data/datasets').list()).find((x) => !before.has(x.id)); }, 60000, 'the new dataset');
      j.made.push(ds.id);
      assert.deepEqual(Object.entries(await countsOf(ds.id)).sort(), Object.entries(j.counts).sort(), 'the same elements');
      await until(() => { const at = document.activeElement; return at && at.closest('.dm-success'); }, 5000, 'the focus on the way to what was imported');
    });
    p.end();
    return 'ok';
  }, 300000);

  test('journey: what a new user would stumble on, gathered', async () => {
    const n = j.notes.length;
    if (j.urls) { URL.createObjectURL = j.urls; document.removeEventListener('click', followed, true); addresses.clear(); }
    for (let i = 0; i < 3 && topDialog(); i++) /** @type {any} */ (topDialog()).close();
    if (j.root) j.root.remove();
    j.root = null;
    D.require('viz/model-draw').clearCache();
    await D.require('data/datasets').flushSaves();
    for (const id of j.made) await D.require('data/datasets').remove(id).catch(() => {});
    return `${n} notes`;
  }, 60000);
})();
