// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What frames the modes (B-433): the top bar with its menus, the panels, the dialogs, the help and the AI's panels. The faults found on
 * the way, each with its test, and a measuring of what a person meets in each: words, controls and how far there is to scroll.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { V, begin, calm, open, end } = D.require('tests/walk');
  void open;
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 10000) {
    const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const dialogs = () => /** @type {any[]} */ (Array.from(document.querySelectorAll('dialog[open]')));
  const shut = async () => { for (const d of dialogs().reverse()) { const x = d.querySelector('.dm-dialog-close button, button.dm-dialog-close'); if (x) x.click(); else d.close(); await wait(60); } };
  const start = async () => { if (!V.p) await begin(); await calm(); return V.p; };

  test('frame: a mode chosen in Ctrl+K closes the side sheet that lay open, as one chosen in the top bar does', async (assert) => {
    const { shell } = await start(); await shell.activate('hantera'); const el = shell.el; const was = el.getAttribute('data-right');
    try {
      el.setAttribute('data-right', 'sheet'); await shell.palette.run(shell.builtinCommands().find((/** @type {any} */ c) => c.id === 'mode:exportera'));
      await until(() => shell.store.get().mode === 'exportera', 'Exportera', 30000); assert.ok(el.getAttribute('data-right') !== 'sheet', 'the sheet still lies over Exportera');
    } finally { el.setAttribute('data-right', was); }
    return 'ok';
  }, 60000);

  test('frame: where the browser has no clipboard (http on another computer) the log and the link say so instead of doing nothing', async (assert) => {
    const { shell } = await start(); const said = /** @type {string[]} */ ([]); const toast = shell.toast; const own = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    shell.toast = (/** @type {string} */ text) => { said.push(text); };
    try {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      let failed = ''; try { await shell.copyLog(); } catch (err) { failed = String(err); } assert.equal(failed, ''); assert.deepEqual(said, [D.t('shell.log.copy.failed')]);
      try { await shell.builtinCommands().find((/** @type {any} */ c) => c.id === 'link').run(); } catch (err) { failed = String(err); } await wait(20);
      assert.equal(failed, ''); assert.ok(/#\//.test(said[1] || ''), 'the address to copy by hand: ' + said[1]);
    } finally { shell.toast = toast; if (own) Object.defineProperty(navigator, 'clipboard', own); else delete (/** @type {any} */ (navigator)).clipboard; }
    return 'ok';
  }, 60000);

  test('frame: the activity\'s panel closes when the Tab key goes on from it, and stays while the focus is inside', async (assert) => {
    const { shell } = await start(); shell.activityPop.open(); const [first, second] = Array.from(shell.activityPanel.querySelectorAll('button')).filter((b) => /** @type {any} */ (b).getClientRects().length);
    try {
      first.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: second })); assert.ok(shell.activityPop.isOpen(), 'within it');
      second.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null })); assert.ok(shell.activityPop.isOpen(), 'the window left');
      second.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: shell.helpBtn.querySelector('button') })); assert.ok(!shell.activityPop.isOpen(), 'it still lies over the page');
    } finally { shell.activityPop.close(false); }
    return 'ok';
  }, 60000);

  test('frame: the help asked for twice while it is read opens once', async (assert) => {
    await start(); const help = await D.ensure(['help'], () => D.require('ui/help'));
    try { await Promise.all([help.open({ doc: 'dela' }), help.open({ doc: 'soka' })]); assert.equal(document.querySelectorAll('dialog[open] .dm-help-panel').length, 1); assert.equal(help.current().state.doc, 'soka', 'the later asked for is shown'); } finally { await shut(); }
    return 'ok';
  }, 60000);

  test('frame: Enter answers a question with an answer of one\'s own, in the dialog and in the AI\'s panel, and a question already taken back is not asked', async (assert) => {
    await start(); const ask = D.require('ui/ask').ask; const enter = (/** @type {any} */ el) => (el.querySelector('input') || el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    try {
      const answer = ask({ question: 'Vilken våning?', free: true }); const field = await until(() => /** @type {any} */ (document.querySelector('dialog[open] [data-ask] dm-input')), 'the field'); field.value = 'Plan 2'; enter(field);
      assert.deepEqual(await Promise.race([answer, wait(1500).then(() => 'nothing happened')]), { answer: 'Plan 2', index: null, free: true });
      let got = /** @type {any} */ (null); const box = (await D.ensure(['ai'], () => D.require('ui/bearbeta/ai-run'))).questionBox({ question: 'Vilken våning?', free: true }, (/** @type {any} */ v) => { got = v; }); document.body.append(box);
      const own = box.querySelector('dm-input'); own.value = 'Plan 3'; enter(own); box.remove(); assert.equal(got && got.answer, 'Plan 3');
      await shut(); const gone = new AbortController(); gone.abort(); assert.equal(await Promise.race([ask({ question: 'För sent', signal: gone.signal }), wait(1000).then(() => 'it is asked all the same')]), null);
    } finally { await shut(); }
    return 'ok';
  }, 60000);

  test('frame: the key of an AI service never goes to another address than the one it was given for', async (assert) => {
    const providers = await D.ensure(['ai-tools'], () => D.require('ai/providers')); const http = D.require('api/http'); const real = http.request; const sent = /** @type {any[]} */ ([]); const consent = D.require('platform/consent'); const asked = consent.require; consent.require = async () => {};
    http.request = async (/** @type {any} */ req) => { sent.push(req); return { ok: true, status: 200, text: '{"data":[{"id":"m"}]}', headers: {} }; }; const KEY = 'prov-nyckel-ram'; const keyed = () => sent.some((r) => JSON.stringify(r).includes(KEY));
    const p = await providers.save({ id: 'ai-prov-ram', kind: 'openai', name: 'Prov', baseUrl: 'https://en.exempel.invalid/v1', model: 'm' });
    try {
      providers.setKey(p.id, KEY); await providers.testKey(p); assert.ok(keyed(), 'its own address gets it'); sent.length = 0;
      const moved = Object.assign({}, p, { baseUrl: 'https://annan.exempel.invalid/v1' }); await providers.testKey(moved).catch(() => {}); await providers.fetchModels(moved).catch(() => {}); assert.ok(!keyed(), 'the form with another address sent it there');
      await providers.save(Object.assign({}, p, { baseUrl: 'https://en.exempel.invalid/v2' })); assert.ok(providers.hasKey(p.id), 'another path of the same host keeps it');
      await providers.save(moved); assert.ok(!providers.hasKey(p.id), 'saved with another address it still has the key');
      providers.setKey(p.id, KEY); sent.length = 0; await providers.chat(p, { messages: [{ role: 'user', content: 'x' }], stream: false }).catch(() => {}); assert.ok(!keyed(), 'a panel that knows the old address sent the new key there');
    } finally { http.request = real; consent.require = asked; await providers.remove(p.id); }
    return 'ok';
  }, 60000);

  /** What is met in a part: the words and the controls in sight, and how many windows of its own it is high. @param {any} el */
  function measure(el) {
    const shown = (/** @type {any} */ x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(x).visibility !== 'hidden' && !x.closest('.dm-visually-hidden'); };
    const text = /** @type {string[]} */ ([]); const all = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = all.nextNode(); n; n = all.nextNode()) if (n.parentElement && shown(n.parentElement) && !n.parentElement.closest('option, script, style')) text.push(String(n.nodeValue));
    const boxes = [el].concat(Array.from(el.querySelectorAll('*'))).filter((x) => x.clientHeight > 40 && x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY));
    const count = (/** @type {string} */ s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return { words: count(text.join(' ')), whole: count(el.innerText || ''), controls: Array.from(el.querySelectorAll('button, input, select, textarea, a[href], summary')).filter(shown).length, high: Math.max(1, ...boxes.map((x) => Math.round(10 * x.scrollHeight / x.clientHeight) / 10)) };
  }
  test('frame: what is met in the top bar, the dialogs, the help and the AI\'s panels, measured', async (assert) => {
    const { shell, root } = await start(); const said = /** @type {string[]} */ ([]); const take = (/** @type {string} */ name, /** @type {any} */ el) => { assert.ok(el, name + ' is there'); const m = measure(el); said.push(name); console.log(`DATASPATIUM-LOG: RAM | ${innerWidth} | ${name} | words ${m.words} of ${m.whole} | controls ${m.controls} | high ${m.high}`); };
    const table = V.ids.table; const overlays = D.require('ui/overlays'); const providers = await D.ensure(['ai-tools', 'ai', 'flows', 'share', 'help'], () => D.require('ai/providers'));
    const people = await D.require('data/datasets').create({ name: 'Boende', columns: [{ name: 'namn', type: 'text' }, { name: 'e-post', type: 'text' }, { name: 'rum', type: 'integer' }], rows: [['Anna Provsson', 'anna@exempel.invalid', 1], ['Bo Provman', 'bo@exempel.invalid', 2]] });
    try {
      shell.store.set({ selectedId: table }); await shell.activate('hantera'); await wait(800); take('toppraden', root.querySelector('.dm-topbar'));
      shell.activityPop.open(); take('aktivitet', shell.activityPanel); shell.activityPop.close(false);
      const inPart = async (/** @type {string} */ name, /** @type {() => any} */ go) => { void go(); const d = await until(() => dialogs().pop(), name, 30000); await wait(700); take(name, d); await shut(); };
      await inPart('språk', () => shell.chooseLanguage());
      await inPart('internetfrågan', () => shell.askConsent('basemaps', { host: 'tile.openstreetmap.org', label: 'Prov' }));
      await inPart('granskning före delning', () => D.require('ui/share/review').review(shell.ctx, [people.id], { to: { kind: 'bundle' } }));
      await inPart('godkännande', () => D.require('ui/approve').approve({ name: 'apply_operation' }, { dataset: people.id, operation: 'rename_column', params: JSON.stringify({ column: 'rum', name: 'rumsnummer' }) }));
      await inPart('bekräftelse', () => overlays.dialog.confirm(D.t('ailog.clear.text'), { title: D.t('ailog.clear'), okLabel: D.t('ailog.clear'), danger: true }));
      await inPart('hjälpen', () => shell.showHelp()); await inPart('hjälpen, en sökning', async () => { const p = await shell.showHelp(); p.search('spara'); });
      await inPart('lämna förslag', () => D.require('ui/help/feedback').open()); await inPart('AI-tjänster', () => D.require('ui/bearbeta/ai-providers').manage(shell.ctx)); await inPart('AI-tjänst, ny', () => D.require('ui/bearbeta/ai-providers').edit(null));
      shell.toggle('drawer'); await wait(300); take('loggen', root.querySelector('.dm-drawer')); await shell.logTab('ai'); await wait(300); take('loggen, AI', root.querySelector('.dm-drawer')); await shell.logTab('events'); shell.toggle('drawer');
      const assistant = D.require('ui/assistant').open(shell.ctx); await wait(800); take('AI-assistenten utan AI', assistant.panel.el); assistant.panel.close();
      const p = await providers.save({ id: 'ai-prov-matt', kind: 'openai', name: 'På datorn', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' });
      try { const a = D.require('ui/assistant').open(shell.ctx); await until(() => a.state.providers.length, 'the service'); await wait(300); take('AI-assistenten med AI', a.panel.el); a.panel.close(); } finally { await providers.remove(p.id); }
    } finally { await shut(); await D.require('data/datasets').remove(people.id).catch(() => {}); }
    return said.length + ' parts at ' + innerWidth;
  }, 240000);

  test('frame: done', async () => { await end(); return 'ok'; }, 60000);
})();
