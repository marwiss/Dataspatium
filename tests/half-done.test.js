// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a person is in the middle of (ui/components/typing) and of work that fails half way: a text half typed when its
 * part of the page is drawn anew, a button pressed straight from a field, a dialog whose check throws, days that could not be kept,
 * the next dataset written while the first is made, a line's step not sent twice, lines read again, and the name of an export.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } };
  /** The focus in a field, also where the page is not the active one and the browser says nothing of it. */
  const into = (el) => { el.focus(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); };
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

  test('typing: a text half typed stays when something else draws its part anew, and counts when the field is left', async (assert) => {
    const { h, replace } = D.require('ui/base'); const typing = D.require('ui/typing'); D.require('ui/components');
    const host = h('div'); document.body.appendChild(host); const st = { name: 'Vägg', other: '' }; const taken = /** @type {string[]} */ ([]); let shown = 'a';
    const draw = (more = '') => {
      const name = /** @type {any} */ (h('dm-input', { label: 'Namn', value: st.name })); name.addEventListener('change', () => { st.name = name.value; taken.push(name.value); draw(); });
      const other = /** @type {any} */ (h('dm-input', { label: 'Annat', value: st.other })); other.addEventListener('input', () => { st.other = other.value; });
      replace(host, more ? h('p', { text: more }) : null, name, other);
    };
    const field = (n) => /** @type {HTMLInputElement} */ (host.querySelectorAll('input')[n]);
    try {
      draw(); into(field(0)); field(0).value = 'Vägg 1'; field(0).setSelectionRange(2, 3); const before = field(0); draw('svaret kom');
      assert.ok(field(0) !== before && field(0).value === 'Vägg 1' && document.activeElement === field(0), 'still being typed'); assert.deepEqual([field(0).selectionStart, field(0).selectionEnd], [2, 3], 'with its caret'); assert.equal(taken.length, 0, 'not taken in yet');
      draw('ett till'); assert.equal(field(0).value, 'Vägg 1', 'also the second time');
      const left = field(0); left.blur(); left.dispatchEvent(new Event('blur')); assert.deepEqual(taken, ['Vägg 1'], 'taken in once when the field is left');
      // Sent with Enter, or let go with Esc, what is drawn is meant.
      into(field(0)); field(0).value = 'Bort'; key(field(0), 'Enter'); draw(); assert.equal(field(0).value, 'Vägg 1', 'after Enter');
      into(field(0)); field(0).value = 'Bort'; key(field(0), 'Escape'); draw(); assert.equal(field(0).value, 'Vägg 1', 'after Esc');
      // What the field's own typing draws is meant too, a moment later it is not.
      into(field(0)); field(0).value = 'Bo'; field(0).dispatchEvent(new Event('input', { bubbles: true })); draw(); assert.equal(field(0).value, 'Vägg 1', 'drawn by the typing itself');
      into(field(1)); field(1).value = 'halv'; field(1).dispatchEvent(new Event('input', { bubbles: true })); await wait(20); draw(); assert.ok(field(1).value === 'halv' && document.activeElement === field(1), 'one kept letter by letter keeps the focus');
      // The value changed meanwhile, or another dataset's form: the text is not put there.
      field(1).blur(); into(field(0)); field(0).value = 'Min'; st.name = 'Från servern'; draw(); assert.equal(field(0).value, 'Från servern', 'changed by something else');
      typing.within('prov', () => shown); into(field(0)); field(0).blur(); into(field(1)); into(field(0)); field(0).value = 'Min'; shown = 'b'; draw(); assert.equal(field(0).value, 'Från servern', 'another dataset\'s form');
    } finally { typing.within('prov', null); host.remove(); }
  });

  test('typing: a text a measure would not take stands with its reason when the form is drawn anew, and is said once (P-2335)', async (assert) => {
    await new Promise((resolve, reject) => { D.ensure(['bearbeta'], resolve).catch(reject); });
    const { h, replace } = D.require('ui/base'); const { t } = D.require('ui/i18n'); const typing = D.require('ui/typing'); const measure = D.require('ui/bearbeta/measure-input'); D.require('ui/components');
    const host = h('div'); document.body.appendChild(host); const st = { thick: 0.02, high: 2.5, free: 'x' }; let shown = 'a'; let label = 'Tjocklek (m)'; const why = t('model.edit.exact.err.number'); const both = t('model.edit.exact.err.applies', { why, value: '0,02' });
    const parts = () => [measure.field(label, st.thick, {}, (v) => { st.thick = v; }), measure.field('Höjd (m)', st.high, {}, (v) => { st.high = v; }), measure.wire(h('dm-input', { label: 'Djup (m)', value: String(st.free) }))]; const draw = () => replace(host, ...parts());
    const field = (n) => /** @type {any} */ (host.querySelectorAll('dm-input')[n]); const toasts = () => Array.from(document.querySelectorAll('.dm-toast'), (x) => x.textContent).filter((x) => x.includes('Provtext'));
    const write = (n, v) => { const el = field(n).control; into(el); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    typing.within('prov', () => shown);
    try {
      // Left with a word in it, the focus elsewhere; and while the focus is still there, after Enter.
      draw(); write(0, 'Provtext'); assert.equal(field(0).error, why); field(0).control.blur(); const old = field(0); draw();
      assert.ok(field(0) !== old); assert.deepEqual([field(0).value, field(0).error, field(1).value, field(1).error], ['Provtext', both, '2,5', ''], 'the text, why, and the measure that applies'); draw(); assert.deepEqual([field(0).value, field(0).error], ['Provtext', both], 'also the second time');
      let said = 0; const look = new MutationObserver((list) => { said += list.length; }); look.observe(host, { subtree: true, attributes: true, attributeFilter: ['error'] });
      into(field(0).control); field(0).control.blur(); field(0).control.dispatchEvent(new FocusEvent('blur')); await wait(20); assert.equal(said, 0, 'gone into and left without a letter: nothing is said again'); look.disconnect();
      write(0, '0,3'); assert.deepEqual([field(0).error, st.thick], ['', 0.3]); draw(); assert.deepEqual([field(0).value, field(0).error], ['0,3', ''], 'a number ends it');
      write(0, 'Provtext'); key(field(0).control, 'Enter'); draw(); assert.ok(field(0).value === 'Provtext' && document.activeElement === field(0).control, 'after Enter the focus stays with it'); key(field(0).control, 'Escape'); draw(); assert.deepEqual([field(0).value, field(0).error], ['0,3', ''], 'after Esc the text is let go');
      // Refused first as the field is taken out of the page, where the browser says change of it then: once, and not again when it is left.
      field(0).control.blur(); into(field(0).control); const el = field(0).control; await wait(5); el.value = 'Provtext'; const put = typing.hold(host); host.replaceChildren(); el.dispatchEvent(new Event('change')); el.parentElement.dispatchEvent(new Event('change')); host.append(...parts()); /** @type {any} */ (put)();
      assert.deepEqual([field(0).value, field(0).error], ['Provtext', t('model.edit.exact.err.applies', { why, value: '0,3' })]); let changes = 0; field(0).addEventListener('change', () => { changes += 1; }); field(0).control.blur(); field(0).control.dispatchEvent(new FocusEvent('blur')); assert.equal(changes, 0, 'not refused twice');
      // A field whose form keeps the text itself has its reason again.
      write(2, 'halv'); st.free = 'halv'; draw(); assert.deepEqual([field(2).value, field(2).error], ['halv', why]);
      await wait(600); assert.deepEqual(toasts(), [], 'it stands in the field, so nothing is said beside it');
      // Another value now, another element's form, or no such field: the text is not put there, and the last is said beside the view.
      st.thick = 0.4; draw(); assert.deepEqual([field(0).value, field(0).error], ['0,4', ''], 'changed by something else'); write(0, 'Provtext'); shown = 'b'; draw(); assert.deepEqual([field(0).value, field(0).error], ['0,4', ''], 'another element\'s form');
      await wait(600); for (const x of document.querySelectorAll('.dm-toast')) x.remove(); write(0, 'Provtext'); label = 'Bredd (m)'; draw(); assert.equal(field(0).value, '0,4'); await waitFor(() => toasts().length === 1, 3000, 'said beside the view');
    } finally { typing.within('prov', null); host.remove(); for (const x of document.querySelectorAll('.dm-toast')) x.remove(); }
  });

  test('typing: a number taken in with Enter or an arrow keeps the focus where it is drawn again, and what a shortcut or a paste draws is meant', async (assert) => {
    const { h, replace } = D.require('ui/base');
    const host = h('div'); document.body.appendChild(host); const st = { width: '1', name: 'a' };
    const draw = () => {
      const width = /** @type {HTMLInputElement} */ (h('input', { inputmode: 'decimal', 'aria-label': 'Bredd' })); width.value = st.width; width.addEventListener('change', () => { st.width = width.value; draw(); });
      const name = /** @type {HTMLInputElement} */ (h('input', { type: 'text', 'aria-label': 'Namn' })); name.value = st.name; name.addEventListener('change', () => { st.name = name.value; draw(); });
      replace(host, width, name);
    };
    const field = (n) => /** @type {HTMLInputElement} */ (host.querySelectorAll('input')[n]); const change = (el) => el.dispatchEvent(new Event('change', { bubbles: true }));
    try {
      for (const [k, v] of [['Enter', '2'], ['ArrowUp', '3'], ['ArrowDown', '2']]) { draw(); into(field(0)); const old = field(0); old.value = v; key(old, k); change(old); assert.ok(field(0) !== old && document.activeElement === field(0) && field(0).value === v, k); }
      field(0).value = '4'; key(field(0), '4'); change(field(0)); assert.ok(document.activeElement !== field(0), 'not when the number is taken in by leaving the field');
      into(field(1)); field(1).value = 'b'; key(field(1), 'Enter'); change(field(1)); assert.ok(document.activeElement !== field(1), 'a text is let go');
      into(field(1)); field(1).value = 'halv'; field(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); draw(); assert.equal(field(1).value, 'b', 'undone in the same moment');
      into(field(1)); field(1).value = 'klistrat'; field(1).dispatchEvent(new Event('paste', { bubbles: true })); draw(); assert.equal(field(1).value, 'b', 'taken as pasted');
      into(field(1)); field(1).value = 'halv'; key(field(1), 'f'); draw(); assert.equal(field(1).value, 'halv', 'a letter is no shortcut');
    } finally { host.remove(); }
  });

  test('typing: a text written for one thing never lands in the next one\'s form when that comes late', async (assert) => {
    const { h, replace } = D.require('ui/base'); D.require('ui/components'); const panes = D.require('ui/pane-sections');
    const host = h('div', { role: 'dialog' }); document.body.appendChild(host); let how = 'item';
    const forms = { item: (id) => h('div', { 'data-item': id }, h('dm-input', { type: 'textarea', label: 'Kommentar' })), heading: (id) => [h('h3', { text: id }), h('h4', { text: 'Kommentarer (2)' }), h('dm-input', { type: 'textarea', label: 'Kommentar' })],
      section: (id) => h('dm-collapsible', { heading: id }, h('dm-input', { type: 'textarea', label: 'Kommentar' })), one: (id) => h('div', null, h('h4', { text: id === 'A' ? 'Kommentarer (2)' : 'Kommentarer (3)' }), h('dm-input', { type: 'textarea', label: 'Kommentar' })) };
    const box = () => /** @type {HTMLTextAreaElement} */ (host.querySelector('textarea')); const draw = (id) => replace(host, forms[how](id));
    const type = (v) => { box().value = v; box().dispatchEvent(new Event('input', { bubbles: true })); };
    /** B is chosen while A's comment is being written, and its form comes when the slow answer does. */
    const choose = async (id) => { let answer = /** @type {any} */ (null); const slow = new Promise((resolve) => { answer = resolve; }); const shown = slow.then(() => draw(id)); type('Till A'); await wait(10); type('Till A, mer'); await wait(10); answer(); await shown; };
    try {
      for (how of ['item', 'heading', 'section']) {
        replace(host); draw('A'); into(box()); await choose('B'); assert.equal(box().value, '', how + ': B\'s own is empty');
        replace(host); draw('A'); into(box()); await choose('A'); assert.ok(box().value === 'Till A, mer' && document.activeElement === box(), how + ': A drawn again keeps it');
      }
      how = 'one'; replace(host); draw('A'); into(box()); await choose('B'); assert.equal(box().value, 'Till A, mer', 'one more comment in the heading\'s count is the same thing');
      // A panel that says what it shows (ui/pane-sections), and rows that change places.
      replace(host); const pane = h('div'); host.appendChild(pane); const show = (id) => panes.render(pane, 'pane.prov', [{ id: 'c', content: h('dm-input', { type: 'textarea', label: 'Kommentar' }) }], id);
      show('A'); into(box()); type('Till A'); await wait(10); show('A'); assert.equal(box().value, 'Till A', 'the same in the panel'); show('B'); assert.equal(box().value, '', 'another in the panel'); show(); assert.ok(!pane.hasAttribute('data-item'), 'the name goes with what it named');
      const find = h('input', { type: 'text', 'aria-label': 'Sök' }); const beside = (id) => panes.render(pane, 'pane.prov2', [{ id: 'f', content: [find, h('p', { text: id })] }], id);
      beside('A'); into(find); find.value = 'vä'; beside('B'); assert.ok(document.activeElement === find && find.value === 'vä', 'a search kept in the panel is still being written in');
      const row = (id) => h('div', { 'data-item': id }, h('input', { type: 'text', 'aria-label': 'Not' })); const rows = (...ids) => replace(host, ids.map(row)); const at = (id) => /** @type {HTMLInputElement} */ (host.querySelector(`[data-item="${id}"] input`));
      rows('A', 'B'); into(at('A')); at('A').value = 'Till A'; rows('B', 'A'); assert.deepEqual([at('A').value, at('B').value], ['Till A', ''], 'it follows its row');
      rows('B', 'C'); assert.deepEqual([at('B').value, at('C').value], ['', ''], 'and goes with it');
    } finally { host.remove(); }
  });

  test('comments: a comment half written for one element is not in the box of the next one, whose comments come late', async (assert) => {
    await D.ensure(['cards']); const { h, replace } = D.require('ui/base'); const comments = D.require('data/comments'); const real = comments.list; const late = /** @type {Array<() => void>} */ ([]);
    const host = h('div', { role: 'dialog' }); document.body.appendChild(host); const ds = { id: 'prov' };
    const show = (key) => replace(host, D.require('ui/kinds/comment-block').create({ ui: { button: D.require('ui/basic').button }, shell: { log() {} } }, ds, { key, label: key, open: {} }));
    const box = () => /** @type {HTMLTextAreaElement} */ (host.querySelector('textarea'));
    try {
      comments.list = () => new Promise((resolve) => { late.push(() => resolve([])); });
      show('A'); late.shift()(); await waitFor(box, 3000, 'A\'s box'); into(box()); box().value = 'Till A'; box().dispatchEvent(new Event('input', { bubbles: true })); await wait(10);
      show('B'); late.shift()(); await waitFor(box, 3000, 'B\'s box'); assert.equal(box().value, '');
    } finally { comments.list = real; host.remove(); }
  });

  test('typing: a button pressed straight from a field is pressed also when leaving the field draws it anew, once, and only when it is the only one', async (assert) => {
    const { h, replace } = D.require('ui/base'); const basic = D.require('ui/basic');
    const host = h('div'); document.body.appendChild(host); let pressed = 0; let off = false; let two = false;
    const draw = () => {
      const name = /** @type {any} */ (h('dm-input', { label: 'Mått', value: '1' })); name.addEventListener('change', draw);
      const go = () => basic.button({ label: 'Lägg till', 'data-half-go': '', disabled: off, onClick: () => { pressed++; } });
      replace(host, name, go(), two ? go() : null);
    };
    const mouse = (el, type, x = 5) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 5 }));
    const button = () => /** @type {HTMLButtonElement} */ (host.querySelector('[data-half-go] button'));
    /** A press the way the browser does it: down, the field left with its change, up on what lies there now. */
    const press = async (x = 5) => { const f = /** @type {HTMLInputElement} */ (host.querySelector('input')); into(f); f.value = '2'; const b = button(); mouse(b, 'mousedown'); f.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(!b.isConnected || off, 'drawn anew'); mouse(button(), 'mouseup', x); await wait(20); };
    try {
      draw(); await press(); assert.equal(pressed, 1, 'pressed once');
      await press(80); assert.equal(pressed, 1, 'not when the pointer was drawn away');
      two = true; draw(); await press(); assert.equal(pressed, 1, 'not when there are two alike');
      two = false; draw(); const b = button(); mouse(b, 'mousedown'); mouse(b, 'mouseup'); await wait(20); assert.equal(pressed, 1, 'a press without a field is the browser\'s own');
    } finally { host.remove(); }
  });

  test('fields: a line that says what is wrong goes and comes after the press that left the field, so that the button under it stays under the pointer (G539)', async (assert) => {
    const { h } = D.require('ui/base'); const basic = D.require('ui/basic'); D.require('ui/components');
    const field = /** @type {any} */ (h('dm-input', { label: 'Höjd', value: 'x' })); field.addEventListener('change', () => { field.error = field.value === '3' ? '' : 'Skriv ett tal'; });
    const button = basic.button({ label: 'Lägg till', onClick: () => {} }); const host = h('div', { style: 'position:fixed;left:0;top:0;width:300px;z-index:9999' }, field, button); document.body.appendChild(host);
    const input = /** @type {HTMLInputElement} */ (host.querySelector('input')); const top = () => button.getBoundingClientRect().top; const say = (type) => button.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0 }));
    const leave = async (value) => { into(input); input.value = value; const was = top(); say('pointerdown'); input.blur(); input.dispatchEvent(new Event('change', { bubbles: true })); const during = top(); say('pointerup'); await wait(20); return [during - was, Math.sign(top() - was)]; };
    try {
      field.error = 'Skriv ett tal'; assert.equal(host.querySelector('.dm-field-error').textContent, 'Skriv ett tal', 'said at once when nobody presses');
      assert.deepEqual(await leave('3'), [0, -1], 'the line goes after the click'); assert.equal(input.getAttribute('aria-invalid'), 'false');
      assert.deepEqual(await leave('y'), [0, 1], 'and comes after it'); assert.ok(!host.querySelector('.dm-field-error').hidden);
      into(input); input.value = '3'; input.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(host.querySelector('.dm-field-error').hidden, 'at once with the keys');
    } finally { host.remove(); }
  });

  test('fields: a form\'s own line of what is wrong neither goes nor comes while the press lasts, so that the button under it stays (P-2102)', async (assert) => {
    const { h } = D.require('ui/base'); const basic = D.require('ui/basic'); D.require('ui/components'); let pressed = 0;
    const field = /** @type {any} */ (h('dm-input', { label: 'Höjd', value: 'x' })); const line = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true });
    const tell = (text) => { line.textContent = text; line.hidden = !text; }; field.addEventListener('change', () => tell(field.value === '3' ? '' : 'Höjden är inget tal'));
    const button = basic.button({ label: 'Lägg till', onClick: () => { pressed++; } }); const host = h('div', { style: 'position:fixed;left:0;top:0;width:300px;z-index:9999' }, field, line, button); document.body.appendChild(host);
    const input = /** @type {HTMLInputElement} */ (host.querySelector('input')); const top = () => button.getBoundingClientRect().top; const say = (type) => button.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0 }));
    const leave = async (value) => { into(input); input.value = value; const was = top(); say('pointerdown'); input.blur(); input.dispatchEvent(new Event('change', { bubbles: true })); await Promise.resolve(); const during = top(); say('pointerup'); await wait(20); return [Math.round(during - was), Math.sign(top() - was)]; };
    try {
      tell('Höjden är inget tal'); assert.deepEqual(await leave('3'), [0, -1], 'the line goes after the click');
      assert.deepEqual(await leave('y'), [0, 1], 'and comes after it'); assert.ok(!line.hidden && !line.hasAttribute('data-held') && line.getBoundingClientRect().height > 5, 'seen as before');
      /** @type {any} */ (button.querySelector('button')).click(); assert.equal(pressed, 1);
    } finally { host.remove(); }
  });

  test('typing: the next field, gone to with Tab or a press, has the focus also when leaving the one before draws it anew, and a tick is ticked', async (assert) => {
    const { h, replace } = D.require('ui/base');
    const host = h('div'); document.body.appendChild(host); const st = { east: '', north: '7', on: false };
    const field = (k) => { const i = /** @type {any} */ (h('dm-input', { label: k, value: st[k], 'data-half-field': k })); i.addEventListener('change', () => { st[k] = i.value; draw(); }); return i; };
    const draw = () => { const on = h('dm-switch', { label: 'Med', checked: st.on ? '' : null }); on.addEventListener('change', () => { st.on = /** @type {any} */ (on).checked; }); replace(host, field('east'), field('north'), on); };
    const input = (k) => /** @type {HTMLInputElement} */ (host.querySelector(`[data-half-field="${k}"] input`));
    const mouse = (el, type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: 5, clientY: 5 }));
    /** Typed in, and then left the way a browser does it: the change first, which draws the next field anew before it has the focus. */
    const leave = async (k, v, go) => { const f = input(k); into(f); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); go(f); f.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(!f.isConnected, 'drawn anew'); if (document.activeElement) /** @type {any} */ (document.activeElement).blur(); await wait(20); };
    try {
      draw(); await leave('east', '1', (f) => key(f, 'Tab'));
      assert.ok(document.activeElement === input('north'), 'Tab goes to the next field'); assert.deepEqual([input('north').selectionStart, input('north').selectionEnd], [0, 1], 'with its text marked, as Tab does');
      into(input('north')); draw(); assert.ok(document.activeElement === input('north'), 'and it stays there when the part is drawn again a moment later');
      await leave('north', '8', (f) => f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))); assert.ok(document.activeElement === input('east'), 'and back');
      await leave('east', '2', () => mouse(input('north'), 'mousedown')); assert.ok(document.activeElement === input('north'), 'a press does the same'); assert.deepEqual(st, { east: '2', north: '8', on: false });
      const tick = () => /** @type {HTMLInputElement} */ (host.querySelector('dm-switch input'));
      await leave('north', '9', () => mouse(tick(), 'mousedown')); mouse(tick(), 'mouseup'); await wait(20); assert.equal(st.on, true, 'a tick pressed straight from a field is ticked');
    } finally { host.remove(); }
  });

  test('dialog: a check that throws says why, keeps the dialog and can be pressed again, and one that is waited for is asked once', async (assert) => {
    const { h } = D.require('ui/base'); const overlays = D.require('ui/overlays'); let asked = 0; let answer = /** @type {any} */ (null);
    const checks = [() => { throw new Error('Kunde inte räkna'); }, () => Promise.reject(new Error('Servern svarar inte')), () => new Promise((resolve) => { answer = resolve; })];
    const done = overlays.dialog.open({ title: 'Prov', body: h('p', { text: 'Prov' }), actions: [{ label: 'Spara', variant: 'primary', value: 'ok', primary: true, check: () => checks[asked++]() }] });
    const dlg = /** @type {HTMLDialogElement} */ (await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the dialog')); const save = () => /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-actions button')).click();
    try {
      for (const text of ['Kunde inte räkna', 'Servern svarar inte']) { save(); await waitFor(() => Array.from(document.querySelectorAll('.dm-toasts')).some((x) => x.textContent.includes(text)), 3000, text); assert.ok(dlg.open, 'still open'); }
      save(); save(); assert.equal(asked, 3, 'asked once while it is waited for'); answer(true); assert.equal(await done, 'ok');
      // An error stands for nine seconds, over the next test's plan in a narrow window.
    } finally { if (dlg.open) dlg.close(); for (const x of document.querySelectorAll('.dm-toast')) x.remove(); }
  });

  test('messages: none lies over a button of the work area, not when the page under it is drawn anew either, and it stands in its corner when that is free (P-2516)', async (assert) => {
    const { h, replace } = D.require('ui/base'); const overlays = D.require('ui/overlays'); for (const x of document.querySelectorAll('.dm-toast')) x.remove();
    // A shell that was watched and left the page while a message stood does not keep the watch from the next one.
    const gone = h('div', { class: 'dm-shell' }, h('main', { class: 'dm-center' })); document.body.prepend(gone); const last = overlays.toast.show('Förra.', { timeout: 0 }); gone.remove(); last.remove();
    const center = h('main', { class: 'dm-center', style: 'position:absolute; inset:0; overflow:auto; background:var(--dm-bg);' }); const shell = h('div', { class: 'dm-shell', style: 'position:fixed; inset:0; display:block; z-index:1;' }, center); document.body.prepend(shell);
    const button = (/** @type {string} */ place) => h('button', { type: 'button', style: `position:absolute; height:32px; ${place}`, text: 'Visa filer' }); const said = [overlays.toast.show('Kvarnen ligger nu i Dataregium.', { kind: 'ok', timeout: 0 })]; const box = () => /** @type {HTMLElement} */ (said[0].parentElement);
    const apart = () => Array.from(center.querySelectorAll('button')).every((b) => { const x = b.getBoundingClientRect(); const y = box().getBoundingClientRect(); return y.right <= x.left || x.right <= y.left || y.bottom <= x.top || x.bottom <= y.top; });
    const hit = () => Array.from(center.querySelectorAll('button')).every((b) => { const x = b.getBoundingClientRect(); return document.elementFromPoint((x.left + x.right) / 2, (x.top + x.bottom) / 2) === b; });
    try {
      const corner = box().getBoundingClientRect(); assert.ok(corner.right > innerWidth - 60 && !box().style.translate, 'in its corner when nothing lies there'); const foot = innerHeight - corner.bottom;
      replace(center, button(`right:24px; bottom:${Math.round(foot + 8)}px; width:140px;`)); await waitFor(() => apart() && hit(), 3000, 'the message off the button, which was drawn after it'); assert.ok(box().getBoundingClientRect().left < innerWidth / 2 || box().getBoundingClientRect().bottom < corner.bottom, 'moved');
      said.push(overlays.toast.show('Ett till.', { kind: 'ok', timeout: 0 })); assert.ok(apart() && hit(), 'a new one does not go back over it');
      replace(center, button(`left:0; right:0; bottom:${Math.round(foot)}px;`), button(`left:0; right:0; bottom:${Math.round(foot + 90)}px;`)); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))); await waitFor(() => apart() && hit(), 3000, 'over rows as wide as the page');
      center.replaceChildren(); await new Promise((r) => setTimeout(r, 250)); box().style.translate = ''; replace(center, button(`right:24px; bottom:${Math.round(foot + 8)}px; width:140px;`)); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))); assert.ok(apart() && hit(), 'off a button in the frames after it is drawn, not a while later (P-2617)');
      const now = box().getBoundingClientRect(); assert.ok(now.top >= 0 && now.left >= 0 && now.right <= innerWidth, 'in the window');
      replace(center, h('p', { text: 'Klart' })); said.push(overlays.toast.show('Och ett.', { kind: 'ok', timeout: 0 })); assert.equal(box().style.translate, '', 'back in the corner'); return 'ok';
    } finally { for (const x of said) x.remove(); shell.remove(); }
  });

  test('dialog: the messages that move into it lie over none of its buttons, and a reminder goes when there is no room (P-2346)', async (assert) => {
    const { h } = D.require('ui/base'); const overlays = D.require('ui/overlays'); for (const x of document.querySelectorAll('.dm-toast')) x.remove();
    const said = [overlays.toast.show('Arbetsytan har aldrig säkerhetskopierats.', { kind: 'warn', timeout: 0, reminder: true }), overlays.toast.show('Datamängden sparades i en annan flik.', { kind: 'warn', timeout: 0 })]; const box = /** @type {HTMLElement} */ (said[0].parentElement);
    const open = (/** @type {any} */ more) => { const done = overlays.dialog.open({ title: 'Prov', body: h('div', { style: 'height:80px' }, h('p', { text: 'Prov' }), more), actions: ['Senare', 'Ta den andras', 'Behåll min'].map((label) => ({ label, value: label })) }); return { done, dlg: /** @type {HTMLDialogElement} */ (Array.from(document.querySelectorAll('dialog[open]')).pop()) }; };
    const hit = (/** @type {HTMLElement} */ dlg) => Array.from(dlg.querySelectorAll('.dm-dialog-actions button')).every((b) => { const r = b.getBoundingClientRect(); const x = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!x && (b.contains(x) || x.contains(b)); });
    try {
      const first = open(null); assert.ok(first.dlg.contains(said[1]) && hit(first.dlg), 'each button takes the press'); const now = box.getBoundingClientRect(); assert.ok(now.top >= 0 && now.left >= 0 && now.right <= innerWidth && now.bottom <= innerHeight, 'in the window');
      /** @type {HTMLElement} */ (first.dlg.querySelector('.dm-dialog-actions button')).click(); await first.done; assert.ok(said.every((x) => x.isConnected) && box.parentElement === document.body, 'both stand on the page again');
      // A dialog whose rows of fields fill the window: no place is free.
      const full = open(h('button', { type: 'button', style: 'position:fixed; inset:0; opacity:0; pointer-events:none;', text: 'Allt' })); assert.ok(!said[0].isConnected && said[1].isConnected, 'the reminder goes, which stands in the log, and the message stays');
      full.dlg.close(); await full.done; return 'ok';
    } finally { for (const d of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (d).close(); for (const x of said) x.remove(); }
  });

  test('half done: a folded message is no wider than a phone\'s window', async (assert) => {
    const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute; left:-20000px; width:390px; height:600px; border:0'; document.body.appendChild(frame);
    try {
      const doc = /** @type {Document} */ (frame.contentDocument); const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((x) => { const l = doc.createElement('link'); l.rel = 'stylesheet'; const there = new Promise((r) => { l.onload = l.onerror = () => r(null); }); l.href = /** @type {HTMLLinkElement} */ (x).href; doc.head.appendChild(l); return there; });
      await Promise.all(links); const long = 'Två väggar slutar under taket. Dra upp dem till taket eller låt dem stå som de är. '.repeat(3);
      doc.body.innerHTML = '<div class="dm-toasts" data-folded><div class="dm-toast"><span>i</span><div class="dm-toast-text"></div><dm-button><button type="button">Dra upp väggarna</button></dm-button></div></div>'; /** @type {Element} */ (doc.querySelector('.dm-toast-text')).textContent = long;
      const b = /** @type {Element} */ (doc.querySelector('.dm-toasts')).getBoundingClientRect(); const text = /** @type {Element} */ (doc.querySelector('.dm-toast-text'));
      assert.equal(/** @type {Window} */ (frame.contentWindow).getComputedStyle(/** @type {Element} */ (doc.querySelector('.dm-toasts'))).position, 'fixed', 'the styles are there'); assert.ok(b.left >= 0 && b.right <= 390, `${b.left} to ${b.right}`); assert.ok(text.scrollWidth > text.clientWidth && text.clientWidth > 40, 'the text is shortened, not pushed out');
    } finally { frame.remove(); }
    return 'ok';
  });

  test('messages: an error lies over no row of the object panel, when that comes as a sheet over the view it stands on (G1)', async (assert) => {
    const { h, replace } = D.require('ui/base'); const overlays = D.require('ui/overlays'); for (const x of document.querySelectorAll('.dm-toast')) x.remove();
    const left = h('aside', { class: 'dm-left', style: 'position:absolute; left:0; top:0; bottom:0; width:360px; transition:none;' }); const center = h('main', { class: 'dm-center', style: 'position:absolute; inset:0; overflow:auto; background:var(--dm-bg);' });
    const shell = h('div', { class: 'dm-shell', 'data-left': 'closed', style: 'position:fixed; inset:0; display:block; z-index:1;' }, center, left); document.body.prepend(shell); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    const rows = (/** @type {number} */ from) => replace(left, ...Array.from({ length: Math.ceil((innerHeight - from) / 44) }, (_, i) => h('div', { 'data-part': 'main', style: `position:absolute; left:0; right:0; top:${from + i * 44}px; height:44px;`, text: 'Datamängd ' + i })));
    const free = () => Array.from(left.children).filter((x) => x.getBoundingClientRect().bottom <= innerHeight).every((x) => { const r = x.getBoundingClientRect(); return x.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); });
    rows(0); const said = overlays.toast.show('Värdet stor går inte att tolka som number.', { kind: 'error' }); const box = () => /** @type {HTMLElement} */ (said.parentElement).getBoundingClientRect(); const foot = innerHeight - box().bottom; const told = /** @type {string[]} */ ([]); const tell = (/** @type {string} */ when) => told.push(`${when} ${Math.round(box().left)}-${Math.round(box().right)}, ${Math.round(box().top)}`);
    try {
      replace(center, h('button', { type: 'button', style: `position:absolute; height:32px; right:24px; bottom:${Math.round(foot + 8)}px; width:140px;`, text: 'Visa filer' })); await wait(300); tell('shut');
      if (innerWidth >= 660) { shell.setAttribute('data-left', 'sheet'); await wait(300); tell('beside'); assert.ok(free() && box().left >= 360 && box().right <= innerWidth, 'beside the panel: ' + told.join('; ')); shell.setAttribute('data-left', 'closed'); await wait(300); }
      // As wide as on a phone, where nothing is left beside it: the message goes up to where no row lies.
      left.style.width = `${innerWidth - 40}px`; rows(Math.round(innerHeight / 2)); shell.setAttribute('data-left', 'sheet'); await wait(300); tell('over'); assert.ok(free() && box().top >= 0, 'above the rows: ' + told.join('; ')); return told.join('; ');
    } finally { said.remove(); shell.remove(); }
  });

  test('messages: an error lies over no row of the object panel as a column either, when the inspector lies as a sheet over the view (P-3357)', async (assert) => {
    const { h, replace } = D.require('ui/base'); const overlays = D.require('ui/overlays'); for (const x of document.querySelectorAll('.dm-toast')) x.remove(); const LEFT = 250;
    const left = h('aside', { class: 'dm-left', style: `position:fixed; left:0; top:0; bottom:0; width:${LEFT}px; transform:none; display:block;` }); const center = h('main', { class: 'dm-center', style: `position:fixed; left:${LEFT}px; right:0; top:0; bottom:0; background:var(--dm-bg);` });
    const right = h('aside', { class: 'dm-right', style: 'position:absolute; right:0; top:0; bottom:0; transform:none; transition:none;' }); const shell = h('div', { class: 'dm-shell', 'data-left': 'open', 'data-right': 'closed', style: 'position:fixed; inset:0; display:block; z-index:1;' }, center, left, right); document.body.prepend(shell);
    const rows = (/** @type {number} */ from) => replace(left, ...Array.from({ length: Math.ceil((innerHeight - from) / 44) }, (_, i) => h('div', { 'data-part': 'main', style: `position:absolute; left:0; right:0; top:${from + i * 44}px; height:44px;`, text: 'Datamängd ' + i })));
    const free = () => Array.from(left.children).filter((x) => x.getBoundingClientRect().bottom <= innerHeight).every((x) => { const r = x.getBoundingClientRect(); return [0.1, 0.5, 0.9].every((n) => x.contains(document.elementFromPoint(r.left + r.width * n, (r.top + r.bottom) / 2))); });
    rows(Math.round(innerHeight / 2)); const said = overlays.toast.show('Värdet stor går inte att tolka som number.', { kind: 'error' }); const box = () => /** @type {HTMLElement} */ (said.parentElement).getBoundingClientRect(); const told = /** @type {string[]} */ ([]); const tell = (/** @type {string} */ when) => told.push(`${when} ${Math.round(box().left)}-${Math.round(box().right)}, ${Math.round(box().top)}`);
    const sheet = async (/** @type {number} */ gap) => { shell.setAttribute('data-right', 'closed'); right.style.width = `${innerWidth - LEFT - gap}px`; shell.setAttribute('data-right', 'sheet'); await new Promise((r) => setTimeout(r, 300)); };
    try {
      // No room between the two: the message goes up to where no row lies.
      await sheet(180); tell('over'); assert.ok(free() && box().top >= 0 && box().right <= innerWidth - right.getBoundingClientRect().width, 'above the rows: ' + told.join('; '));
      if (innerWidth >= LEFT + 360) { rows(0); await sheet(340); tell('between'); assert.ok(free() && box().left >= LEFT && box().right <= innerWidth - right.getBoundingClientRect().width, 'between the two: ' + told.join('; ')); }
      return told.join('; ');
    } finally { said.remove(); shell.remove(); }
  });

  test('messages: where no place is free a reminder and a receipt go, which the log is told of, and an error and one with Undo stay, folded to a line', async (assert) => {
    const { h, replace } = D.require('ui/base'); const overlays = D.require('ui/overlays'); for (const x of document.querySelectorAll('.dm-toast')) x.remove();
    const center = h('main', { class: 'dm-center', style: 'position:absolute; inset:0; overflow:auto; background:var(--dm-bg);' }); const shell = h('div', { class: 'dm-shell', style: 'position:fixed; inset:0; display:block; z-index:1;' }, center); document.body.prepend(shell);
    const rows = (/** @type {number} */ gap) => replace(center, ...Array.from({ length: Math.ceil(innerHeight / (32 + gap)) }, (_, i) => h('button', { type: 'button', style: `position:absolute; left:0; right:0; top:${i * (32 + gap)}px; height:32px;`, text: 'Rad ' + i })));
    const told = /** @type {string[]} */ ([]); const before = overlays.toast.keptBy((/** @type {string} */ text) => told.push(text)); const said = /** @type {HTMLElement[]} */ ([]); const say = (/** @type {string} */ text, /** @type {any} */ o) => { const el = overlays.toast.show(text, Object.assign({ timeout: 0 }, o)); said.push(el); return el; };
    const long = 'Servern tog inte emot filen, och det här är en lång förklaring av varför, som i sin helhet behöver flera rader i en smal ruta. '.repeat(2); const undo = { label: 'Ångra', onClick: () => {} };
    const text = (/** @type {HTMLElement} */ el) => /** @type {HTMLElement} */ (el.querySelector('.dm-toast-text')); const box = () => /** @type {HTMLElement} */ (document.querySelector('.dm-toasts'));
    try {
      rows(0); const reminder = say('Säkerhetskopiera.', { kind: 'warn', reminder: true, action: { label: 'Nu', onClick: () => {} } }); const first = say('Sparat.', { kind: 'ok' }); assert.ok(!reminder.isConnected && first.isConnected, 'the reminder gave way, and the receipt is seen'); const receipt = say('Sparat igen.', { kind: 'ok' }); assert.ok(!first.isConnected && receipt.isConnected, 'the next receipt is seen at once, in the place of the one before'); assert.deepEqual(told, ['Säkerhetskopiera.', 'Sparat.'], 'and the log was told'); const where = () => box().getBoundingClientRect(); const under = () => { const r = receipt.getBoundingClientRect(); return document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); }; assert.ok(center.contains(under()), 'a press goes through it to the button'); const r0 = where(); const px = (r0.left + r0.right) / 2; const py = (r0.top + r0.bottom) / 2; window.dispatchEvent(new PointerEvent('pointermove', { clientX: px, clientY: py })); const r1 = where(); assert.ok(receipt.isConnected && (px < r1.left || px > r1.right || py < r1.top || py > r1.bottom), 'it moves from where the pointer comes'); const goal = Array.from(center.querySelectorAll('button')).find((b) => { const b1 = b.getBoundingClientRect(); return b1.top < r1.bottom && r1.top < b1.bottom; }); /** @type {HTMLElement} */ (goal).focus(); const r2 = where(); const g2 = goal.getBoundingClientRect(); assert.ok(receipt.isConnected && (r2.bottom <= g2.top || g2.bottom <= r2.top), 'and from the button with the focus'); goal.blur(); await new Promise((r) => setTimeout(r, 1000)); assert.ok(receipt.isConnected, 'there to be read'); await new Promise((r) => setTimeout(r, 1300)); assert.ok(!receipt.isConnected, 'then it gives way'); assert.deepEqual(told, ['Säkerhetskopiera.', 'Sparat.', 'Sparat igen.']); window.dispatchEvent(new PointerEvent('pointermove', { clientX: -999, clientY: -999 }));
      const error = say(long, { kind: 'error' }); const back = say('Raden togs bort.', { kind: 'ok', action: undo }); const warn = say('Två rader saknas.', { kind: 'warn' }); assert.ok(error.isConnected && back.isConnected && warn.isConnected, 'an error, a warning and one with Undo stay'); assert.equal(told.length, 3);
      const line = parseFloat(getComputedStyle(text(error)).fontSize) * 2; assert.ok(box().hasAttribute('data-folded') && text(error).getBoundingClientRect().height < line && text(error).scrollWidth > text(error).clientWidth, 'the error is one line');
      for (const b of [...error.querySelectorAll('button'), ...back.querySelectorAll('button')]) { const r = b.getBoundingClientRect(); const x = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); assert.ok(!!x && (b.contains(x) || x.contains(b)), 'its buttons take a press'); }
      /** @type {HTMLElement} */ (error.querySelector('button')).focus(); assert.ok(text(error).getBoundingClientRect().height > line, 'whole under the focus'); /** @type {HTMLElement} */ (document.activeElement).blur();
      // Folded there is room for a reminder, so it stays; it goes only when another message needs the place (P-2346).
      for (const x of said.splice(0)) x.remove(); told.length = 0; rows(72); const kept = say(long, { kind: 'warn', reminder: true }); assert.ok(kept.isConnected && box().hasAttribute('data-folded') && !told.length, 'the reminder is folded, not taken away');
      const other = say('Två rader saknas.', { kind: 'warn' }); assert.ok(!kept.isConnected && other.isConnected, 'then it goes, and the other stays'); assert.equal(told.length, 1); other.remove();
      const again = say(long, { kind: 'error' });
      // A gap that holds the folded line but not the whole message: it lies there, off the buttons, and is whole again when there is room.
      rows(72); await new Promise((r) => setTimeout(r, 300)); const at = box().getBoundingClientRect(); assert.ok(box().hasAttribute('data-folded') && Array.from(center.querySelectorAll('button')).every((b) => { const r = b.getBoundingClientRect(); return at.bottom <= r.top || r.bottom <= at.top; }), 'in the gap, folded');
      replace(center, h('p', { text: 'Klart' })); await new Promise((r) => setTimeout(r, 300)); assert.ok(!box().hasAttribute('data-folded') && text(again).getBoundingClientRect().height > line, 'whole again'); return 'ok';
    } finally { overlays.toast.keptBy(before); for (const x of said) x.remove(); shell.remove(); }
  });

  test('dialog: what was said just before a form opens again lies over it, not behind its backdrop, and stays when it closes', async (assert) => {
    const { h } = D.require('ui/base'); const overlays = D.require('ui/overlays'); const said = overlays.toast.show('Ange organisationens namn.', { kind: 'warn' });
    const done = overlays.dialog.open({ title: 'Prov', body: h('p', { text: 'Prov' }), actions: [{ label: 'Spara', variant: 'primary', value: 'ok', primary: true }] }); const dlg = /** @type {HTMLDialogElement} */ (document.querySelector('dialog[open]'));
    try {
      assert.ok(dlg.contains(said), 'in the dialog'); /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-actions button')).click(); assert.equal(await done, 'ok'); assert.ok(said.isConnected, 'and on the page afterwards');
    } finally { if (dlg.open) dlg.close(); said.remove(); }
  });

  test('messages: one with a button waits ten seconds, the time stands still under the pointer and the focus, and an error stands until it is closed, three at most (G1)', async (assert) => {
    const overlays = D.require('ui/overlays'); const { toast } = overlays; const w = /** @type {any} */ (window); const real = [w.setTimeout, w.clearTimeout]; const all = () => Array.from(document.querySelectorAll('.dm-toast')); for (const x of all()) x.remove();
    let now = performance.now(); let last = 1e9; const due = /** @type {Map<number, {at: number, fn: Function}>} */ (new Map()); const logged = /** @type {string[]} */ ([]); const before = toast.keptBy((/** @type {string} */ text) => logged.push(text));
    /** The clock goes on. @param {number} ms */
    const pass = (ms) => { const end = now + ms; for (;;) { const next = Array.from(due).filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; due.delete(next[0]); now = Math.max(now, next[1].at); next[1].fn(); } now = end; };
    const on = (/** @type {Element} */ el, /** @type {string} */ type) => { el.dispatchEvent(new Event(type, { bubbles: type.startsWith('focus') })); pass(0); };
    // The whole test is one turn of the page: no timer but the messages' own is held up.
    try {
      w.setTimeout = (/** @type {Function} */ fn, ms = 0) => { due.set(++last, { at: now + ms, fn }); return last; }; w.clearTimeout = (/** @type {number} */ id) => { if (!due.delete(id)) real[1].call(w, id); }; performance.now = () => now;
      const plain = toast.show('Sparat.', { kind: 'ok' }); const undo = toast.show('Datamängden är borttagen.', { kind: 'ok', action: { label: 'Ångra', onClick() {} } }); const longer = toast.show('Taket.', { timeout: 15000, action: { label: 'Dra upp', onClick() {} } });
      pass(4600); assert.ok(!plain.isConnected && undo.isConnected, 'one that only tells goes as before; one with a button stands'); pass(5000); assert.ok(undo.isConnected, 'still there after 9,6 seconds'); pass(500); assert.ok(!undo.isConnected && longer.isConnected, 'gone after ten; one that asked for longer has it'); longer.remove();
      const held = toast.show('Raden är borttagen.', { kind: 'ok', action: { label: 'Ångra', onClick() {} } }); pass(9000); on(held, 'pointerenter'); pass(60000); assert.ok(held.isConnected, 'the time stands still under the pointer'); on(held, 'pointerleave'); pass(900); assert.ok(held.isConnected, 'and goes on where it stopped'); pass(200); assert.ok(!held.isConnected, 'to its end');
      const keyed = toast.show('Kolumnen är borttagen.', { kind: 'ok', action: { label: 'Ångra', onClick() {} } }); const button = /** @type {HTMLElement} */ (keyed.querySelector('button')); on(button, 'focusin'); pass(60000); assert.ok(keyed.isConnected, 'and under the focus'); on(button, 'focusout'); pass(10100); assert.ok(!keyed.isConnected, 'which leaves it');
      const err = toast.show('Kunde inte läsa filen.', { kind: 'error', timeout: 8000 }); pass(3600000); assert.ok(err.isConnected, 'an error stands until it is closed');
      const again = toast.show('Kunde inte läsa filen.', { kind: 'error' }); assert.ok(!err.isConnected && again.isConnected, 'the same one is said once'); for (const x of ['Två', 'Tre', 'Fyra']) toast.show(x, { kind: 'error' });
      assert.deepEqual(all().map((x) => /** @type {any} */ (x.querySelector('.dm-toast-text')).textContent), ['Två', 'Tre', 'Fyra'], 'three at most, the newest'); assert.deepEqual(logged, ['Kunde inte läsa filen.'], 'and the oldest stands in the log');
      /** @type {HTMLElement} */ (Array.from(all()[0].querySelectorAll('button')).pop()).click(); assert.equal(all().length, 2, 'its cross takes one away');
    } finally { [w.setTimeout, w.clearTimeout] = real; delete (/** @type {any} */ (performance)).now; toast.keptBy(before); for (const x of all()) x.remove(); }
  });

  test('permit time: days that could not be kept are said to be so, until they are', async (assert) => {
    await D.ensure(['kontrollera']); let full = true; const { h } = D.require('ui/base'); const kept = /** @type {any[]} */ ([]);
    const s = D.require('ui/kinds/permit-time').section({ received: '2026-12-01' }, async (days) => { if (full) throw new Error('fullt'); kept.push(days); }, () => '2026-12-23'); const host = h('div', null, s.el); document.body.appendChild(host);
    try {
      await s.set({ order: '2026-12-10' }); const line = host.querySelector('[data-permit-time-line="unkept"]'); assert.ok(line && line.textContent.includes('fullt') && line.getAttribute('role') === 'alert', host.textContent);
      full = false; await s.set({ completed: '2026-12-12' }); assert.ok(!host.querySelector('[data-permit-time-line="unkept"]') && kept.length === 1 && kept[0].order === '2026-12-10' && kept[0].completed === '2026-12-12', 'all of them kept with the next change');
    } finally { host.remove(); }
  });

  test('new dataset: what is written for the next one while the first is made stays', async (assert) => {
    await D.ensure(['field']); const overlays = D.require('ui/overlays'); const { h } = D.require('ui/base'); const collect = D.require('data/field-collect'); const real = collect.createEmpty; let finish = /** @type {any} */ (null); const names = /** @type {string[]} */ ([]);
    const center = h('div'); const right = h('div'); document.body.append(center, right);
    const form = D.require('ui/datasets/new-dataset').create({ ui: Object.assign({ button: D.require('ui/basic').button, icon: D.require('ui/icons').icon }, overlays), store: { set() {}, get: () => ({}) }, shell: { log() {}, activate() {}, partFailed() {} } });
    const field = (k) => /** @type {any} */ (center.querySelector(`[data-newtable="${k}"]`)); const write = (k, v) => { field(k).value = v; field(k).dispatchEvent(new Event('input')); };
    try {
      collect.createEmpty = (name) => { names.push(name); return new Promise((resolve) => { finish = () => resolve({ id: 'x', name }); }); };
      assert.ok(form.render('newtable', { center, right })); await waitFor(() => field('name'), 5000, 'the form'); write('name', 'Ett'); write('columns', 'a');
      /** @type {HTMLElement} */ (center.querySelector('[data-newtable-create] button')).click(); await waitFor(() => finish, 3000, 'the making'); write('name', 'Två'); finish();
      await waitFor(() => center.querySelector('[data-newtable-done]'), 3000, 'the first one made'); assert.deepEqual([names, field('name').value, field('columns').value], [['Ett'], 'Två', ''], 'the next one\'s name stays, the first one\'s columns go');
    } finally { collect.createEmpty = real; form.destroy(); center.remove(); right.remove(); }
  });

  test('line forms: a line whose stations are refused gets its own step once, and lines that could not be read are read again', async (assert) => {
    await D.ensure(['ai', 'bearbeta']); const { t } = D.require('ui/i18n'); const sent = /** @type {string[]} */ ([]); let refuse = true;
    const done = D.require('ui/bearbeta/line-form').edit({ ref: 7, name: 'Spår', draft: { name: 'Spår', horizontal: [{ type: 'line', length: 200 }], referents: [{ distance: 0, station: 0 }] } }, (tool) => { sent.push(tool); return tool === 'set_stationing' && refuse ? { error: 'Nej' } : {}; });
    const dlg = /** @type {HTMLDialogElement} */ (await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the dialog'));
    try {
      const name = /** @type {any} */ (dlg.querySelector('[data-line-field="name"]')); name.value = 'Spår 2'; name.dispatchEvent(new Event('input', { bubbles: true })); /** @type {HTMLElement} */ (dlg.querySelector('[data-line-add="stations.0"] button')).click();
      const save = () => /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"] button')).click();
      save(); await waitFor(() => dlg.querySelector('[data-line-error]').textContent === 'Nej', 3000, 'the refusal'); refuse = false; save(); assert.equal(await done, true);
      assert.deepEqual(sent, ['edit_alignment', 'set_stationing', 'set_stationing']);
    } finally { if (dlg.open) dlg.close(); }
    let reads = 0; const s = /** @type {any} */ ({ tool: 'alignment', chain: [], drawn: [], hover: null, error: '', grid: 0 });
    const kit = { s, add: () => true, addAll: () => true, options: { schema: () => 'IFC4X3_ADD2', ops: () => [], alignments: () => ({ key: 'fil', read: async () => { reads++; if (reads === 1) throw new Error('avbruten'); return []; } }) }, storeyArg: () => null, render() {}, toModel: (p) => p, fromModel: (p) => p, num: () => null, optionalNumber: () => null, textField: () => null };
    const tools = D.require('ui/bearbeta/line-tools').create(kit); tools.lines(); await waitFor(() => s.error, 3000, 'the fault'); tools.lines(); assert.equal(reads, 1, 'not read over and over');
    const again = () => tools.alignment.fields().find((x) => x && x.getAttribute('data-model-tools-build') === 'alignment.again'); const host = document.createElement('div'); document.body.appendChild(host);
    try { const b = again(); assert.ok(b, 'a button'); host.appendChild(b); assert.ok(b.textContent.includes(t('model.edit.alignment.again'))); b.querySelector('button').click(); tools.lines(); await wait(20); assert.equal(reads, 2); assert.equal(s.error, ''); assert.ok(!again(), 'read'); } finally { host.remove(); }
  });

  test('export: a name with a dot gets the format\'s extension, and one with a file\'s own ending keeps it', async (assert) => {
    await D.ensure(['exportera']); const name = D.require('ui/modes/exportera').withExtension;
    assert.deepEqual(['Plan.nord', 'Hus v1.2', 'karta', 'karta.csv', 'KARTA.CSV', 'lista.tsv', 'stad.city.json', 'fil.'].map((x) => name(x, 'csv')), ['Plan.nord.csv', 'Hus v1.2.csv', 'karta.csv', 'karta.csv', 'KARTA.CSV', 'lista.tsv', 'stad.city.json', 'fil.csv']);
    assert.equal(name('', 'csv'), undefined);
  });
})();
