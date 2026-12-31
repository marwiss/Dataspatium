// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a search looks (B-439): the app's functions, every dataset or those ticked, in the command palette and in the mode Söka. What
 * the datasets hold is read only when the person has chosen it, by one engine for both, and a hit opens the row.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const idb = D.require('platform/storage/idb'); const datasets = D.require('data/datasets');
  const person = D.require('tests/person');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 15000) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('never: ' + what); await wait(30); } };
  const q = (/** @type {string} */ sel) => /** @type {any} */ (document.querySelector('dialog.dm-palette ' + sel));
  const towns = (/** @type {string} */ name, /** @type {string[]} */ list) => datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'not', type: 'text' }], rows: list.map((x, i) => [x, 'post ' + i]) });
  const key = (/** @type {any} */ el, /** @type {string} */ k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const write = (/** @type {string} */ text) => { const f = q('.dm-palette-input'); f.value = text; f.dispatchEvent(new Event('input')); };
  /** Fresh choices, and what was chosen before put back. */
  async function fresh() {
    const keys = ['palette:where', 'search:datasets', 'palette:recent']; const was = await Promise.all(keys.map((k) => idb.getSetting(k, null)));
    for (const k of keys) await idb.deleteSetting(k);
    return async () => { for (const [i, k] of keys.entries()) if (was[i] === null) await idb.deleteSetting(k); else await idb.setSetting(k, was[i]); };
  }

  test('search scope: Ctrl+K looks among the functions until the person chooses the datasets, by keys alone; the hits come under their datasets, Enter opens the row, and the choice is remembered (B-439)', async (assert) => {
    const back = await fresh(); const a = await towns('Orter norr', ['Kiruna', 'Gällivare', 'Kirunavaara']); const b = await towns('Orter söder', ['Ystad', 'Nära Kiruna']); const search = D.require('analysis/search');
    const p = await person.start(); const real = search.searchDataset; const read = /** @type {string[]} */ ([]);
    search.searchDataset = (/** @type {any[]} */ ...args) => { read.push(args[0]); return real(...args); };
    try {
      await until(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === b.id), 'the datasets'); p.shell.store.set({ selectedId: a.id });
      await p.shell.palette.open(); const chips = () => /** @type {any[]} */ (Array.from(document.querySelectorAll('dialog.dm-palette [data-scope]')));
      assert.deepEqual(chips().map((c) => [c.dataset.scope, c.getAttribute('aria-checked')]), [['app', 'true'], ['all', 'false'], ['some', 'false']]);
      assert.equal(document.activeElement, q('.dm-palette-input'), 'the field has the focus'); assert.equal(q('.dm-scope').compareDocumentPosition(q('.dm-palette-input')) & 4, 4, 'the choice stands over the field');
      write('Kiruna'); await wait(600); assert.deepEqual(read, [], 'nothing is read before the choice');
      const only = p.shell.palette.current(); assert.deepEqual(only.map((/** @type {any} */ c) => c.id), ['data:try'], 'no function is called so; the data is offered');
      // By keys: to the chips, one step to the right.
      const first = chips()[0]; first.focus(); key(first, 'ArrowRight'); assert.equal(document.activeElement, chips()[1], 'the focus goes with the choice'); assert.equal(chips()[1].getAttribute('aria-checked'), 'true');
      await until(() => p.shell.palette.current().length === 3 && !q('.dm-palette-said').hidden, 'three hits'); await until(() => q('.dm-palette-said').textContent === t('palette.data.done', { n: 3, hits: '3', datasets: 2, of: p.shell.store.get().datasets.length }), 'the sum');
      const rows = () => /** @type {any[]} */ (Array.from(document.querySelectorAll('dialog.dm-palette [role="option"]')));
      assert.deepEqual(rows().map((r) => [r.querySelector('.dm-truncate').textContent, r.querySelector('.dm-palette-group').textContent]), [['Kiruna', 'Orter norr'], ['Kirunavaara', 'Orter norr'], ['Nära Kiruna', 'Orter söder']]);
      // What is written over is not searched further; one letter is too few.
      const n = read.length; write('Ys'); write('Yst'); write('K'); await wait(600); assert.equal(read.length, n, 'nothing for one letter'); assert.equal(q('.dm-palette-said').textContent, t('palette.data.start', { n: p.shell.store.get().datasets.length }));
      write('nära kiruna'); await until(() => p.shell.palette.current().length === 1, 'one hit'); key(q('.dm-palette-input'), 'Enter');
      await until(() => p.shell.store.get().selectedId === b.id && p.shell.store.get().mode === 'bearbeta', 'the dataset opened'); assert.ok(!p.shell.palette.isOpen(), 'closed');
      await until(() => { const row = p.root.querySelector('.dm-center dm-table .dm-tr[aria-selected="true"], .dm-center dm-table .dm-tr.is-selected, .dm-center dm-table .dm-tr[data-selected]'); return row && row.textContent.includes('Nära Kiruna'); }, 'the row shown');
      assert.ok(!(await idb.getSetting('palette:recent', [])).some((/** @type {string} */ id) => id.startsWith('hit:')), 'a hit is no command to remember');
      await p.shell.palette.open(); assert.equal(chips().find((c) => c.getAttribute('aria-checked') === 'true').dataset.scope, 'all', 'the choice is remembered'); assert.equal(q('.dm-palette-input').getAttribute('placeholder'), t('palette.placeholder.data'));
      key(q('.dm-palette-input'), 'Escape'); assert.ok(!p.shell.palette.isOpen());
    } finally { search.searchDataset = real; p.shell.palette.close(); await p.leave(); await datasets.remove(a.id); await datasets.remove(b.id); await back(); }
    return 'ok';
  }, 60000);

  test('search scope: hits alike are told apart by the column found in and the row\'s name or number, and a command says the mode it leads to (B-439)', async (assert) => {
    await D.ensure(['soka']); const hits = D.require('ui/soka/hits'); const ds = { kind: 'table' }; const columns = ['Våning', 'Anmärkning', 'Yta', 'Rumsnummer', 'Data'].map((name) => ({ name }));
    const say = (/** @type {any[]} */ row, text = 'plan') => hits.describe(ds, { columns, row }, text); const row = (/** @type {number} */ n) => t('soka.hit.row', { n: String(n) });
    assert.deepEqual(say([1, 'Plan 1', null, 14, '101', '{}']), { label: 'Plan 1', hint: 'Våning · Rumsnummer: 101 · Yta: 14 · ' + row(1) });
    assert.deepEqual(say([2, 'Plan 1', 'Plan 1', 12, '102', '{}']), { label: 'Plan 1', hint: 'Våning · Rumsnummer: 102 · Yta: 12 · ' + row(2) }, 'a value shown already is not said twice');
    assert.deepEqual(hits.describe(ds, { columns: [{ name: 'Namn' }, { name: 'Våning' }, { name: 'Kod' }], row: [3, 'Kök', 'Plan 1', 'K1'] }, 'plan'), { label: 'Kök', hint: 'Våning: Plan 1 · Kod: K1 · ' + row(3) }, 'a row with a name');
    assert.deepEqual(hits.describe(ds, { columns: [{ name: 'Våning' }], row: [4, 'Plan 1'] }, 'plan'), { label: 'Plan 1', hint: 'Våning · ' + row(4) }, 'nothing more to say');
    await D.ensure(['bearbeta']); const mv = D.require('ui/bearbeta/model-view'); const modes = [t('mode.rita'), t('mode.bearbeta')];
    const groupOf = (/** @type {string} */ id) => mv.paletteHead('').find((/** @type {any} */ c) => c.id === id).group;
    assert.deepEqual(['model-head:data:labels', 'model-head:view:section', 'model-head:data:schedule4d'].map(groupOf), [t('mode.bearbeta'), t('mode.bearbeta'), t('mode.rita')], 'the head\'s commands lead to Bearbeta, those that draw to Rita'); assert.ok(mv.paletteTools('').every((/** @type {any} */ c) => modes.includes(c.group)), 'the tools say a mode');
    return 'ok';
  });

  test('search scope: a hit is opened with the words it answered, whatever is written in the field since, in Söka and in Ctrl+K (B-439)', async (assert) => {
    const back = await fresh(); const a = await towns('Gatorna', ['Ekvägen 1', 'Ekvägen 2']); const p = await person.start(); await D.ensure(['soka']); const hits = D.require('ui/soka/hits'); const real = hits.open; const asked = /** @type {string[]} */ ([]); hits.open = (/** @type {any} */ _c, /** @type {any} */ _d, /** @type {any} */ _f, /** @type {string} */ text) => { asked.push(text); };
    const field = () => /** @type {any} */ (p.root.querySelector('.dm-center [data-course="search"]')); const type = (/** @type {string} */ v) => { field().value = v; field().dispatchEvent(new Event('input', { bubbles: true })); };
    try {
      await until(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === a.id), 'the dataset'); await p.shell.loadMode('soka'); p.shell.store.set({ selectedId: a.id }); await p.mode('soka'); await until(field, 'the field'); type('ekvägen');
      Array.from(p.root.querySelectorAll('.dm-center dm-button')).find((x) => /** @type {any} */ (x).getAttribute('label') === t('soka.run')).querySelector('button').click(); const table = await until(() => p.root.querySelector(`.dm-search-result[data-dataset="${a.id}"] dm-table`), 'the hits');
      type('annat'); table.dispatchEvent(new CustomEvent('dm-row', { detail: { index: 0 }, bubbles: true })); const way = await until(() => Array.from(p.root.querySelectorAll('.dm-right dm-button')).find((x) => /** @type {any} */ (x).getAttribute('label') === t('soka.open.row')), 'the way to the row'); type('något helt annat'); way.querySelector('button').click();
      assert.deepEqual(asked, ['ekvägen'], 'what was searched, not what stands in the field');
      await p.shell.palette.open(); q('[data-scope="all"]').click(); write('ekvägen'); await until(() => p.shell.palette.current().length === 2, 'two hits'); const one = p.shell.palette.current()[0]; write('annat'); await one.run(); assert.deepEqual(asked, ['ekvägen', 'ekvägen'], 'the same from Ctrl+K');
      assert.equal(hits.describe({ kind: 'table' }, { columns: [{ name: 'Yta' }, { name: 'Rum' }], row: [1, 12.5, 'Kök'] }, '12,5').hint, 'Yta · Rum: Kök · ' + t('soka.hit.row', { n: '1' }), 'a number asked for with a comma is found where it stands');
      const typed = [{ name: 'Yta', type: 'number' }, { name: 'Rum', type: 'text' }, { name: 'Bredd', type: 'number' }]; const inTable = (/** @type {number} */ v) => D.require('ui/table').formatCell(v, 'number');
      const said = hits.describe({ kind: 'table' }, { columns: typed, row: [1, 12.5, 'Kök', 2.25] }, '12,5'); assert.equal(said.label, inTable(12.5), 'the number as the table shows it'); assert.ok(said.hint.includes('Bredd: ' + inTable(2.25)), said.hint);
    } finally { hits.open = real; p.shell.palette.close(); await p.leave(); await datasets.remove(a.id); await back(); }
    return 'ok';
  }, 60000);

  test('search scope: only the datasets ticked are searched, the same ones in Ctrl+K and in Söka, and all the hits of one open in Söka (B-439)', async (assert) => {
    const back = await fresh(); const list = /** @type {any[]} */ ([]); for (const [name, rows] of /** @type {Array<[string, string[]]>} */ ([['Lista ett', Array.from({ length: 9 }, (_x, i) => 'Ekvägen ' + i)], ['Lista två', ['Ekvägen 90']], ['Lista tre', ['Ekvägen 91']]])) list.push(await towns(name, rows));
    const [one, two, three] = list; const p = await person.start();
    try {
      await until(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === three.id), 'the datasets'); p.shell.store.set({ selectedId: one.id }); await p.shell.palette.open();
      q('[data-scope="some"]').click(); const box = (/** @type {any} */ d, inside = 'dialog.dm-palette') => /** @type {any} */ (document.querySelector(`${inside} [data-scope-dataset="${d.id}"] input`));
      assert.ok(box(one).checked && !box(two).checked, 'the one chosen in the app is ticked first'); box(one).click(); write('ekvägen'); assert.equal(q('.dm-palette-said').textContent, t('soka.scope.tick'), 'none ticked: said');
      box(one).click(); box(three).click(); assert.ok(q('[data-scope="some"]').textContent.includes('(2)'), 'how many are ticked');
      await until(() => p.shell.palette.current().some((/** @type {any} */ c) => c.group === 'Lista tre'), 'the last one searched'); const got = p.shell.palette.current();
      assert.deepEqual(got.map((/** @type {any} */ c) => c.group), ['Lista ett', 'Lista ett', 'Lista ett', 'Lista ett', 'Lista ett', 'Lista ett', 'Lista tre'], 'five hits and the way to all of them, and nothing of the one not ticked');
      await p.shell.palette.run(got[5]); await until(() => p.root.querySelector(`.dm-search-result[data-dataset="${one.id}"] dm-badge`), 'the hits in Söka'); assert.ok(p.root.querySelector('.dm-search-result dm-badge').textContent.includes('9'));
      // Söka has the same choice with the same ticks.
      const scope = '.dm-center [data-search-scope]'; assert.deepEqual(Array.from(p.root.querySelectorAll(scope + ' [data-scope]')).map((x) => /** @type {any} */ (x).dataset.scope), ['all', 'selected', 'some']); p.root.querySelector(scope + ' [data-scope="some"]').click();
      assert.deepEqual([one, two, three].map((d) => box(d, scope).checked), [true, false, true]); box(two, scope).click(); box(one, scope).click();
      Array.from(p.root.querySelectorAll('.dm-center dm-button')).find((x) => /** @type {any} */ (x).getAttribute('label') === t('soka.run')).querySelector('button').click();
      await until(() => { const ids = Array.from(p.root.querySelectorAll('.dm-search-result')).map((x) => /** @type {any} */ (x).dataset.dataset); return ids.length === 2 && ids.includes(two.id) && ids.includes(three.id); }, 'the two ticked');
      assert.deepEqual((await idb.getSetting('search:datasets', [])).filter((/** @type {string} */ id) => list.some((d) => d.id === id)).sort(), [two.id, three.id].sort(), 'kept for the next time');
    } finally { p.shell.palette.close(); await p.leave(); for (const d of list) await datasets.remove(d.id); await back(); }
    return 'ok';
  }, 60000);

  test('search scope: a big dataset is searched without a stop of the page, and Esc or a new word leaves the search (B-439)', async (assert) => {
    const back = await fresh(); const big = await datasets.create({ name: 'Stor lista', columns: [{ name: 'namn', type: 'text' }, { name: 'tal', type: 'integer' }], rows: Array.from({ length: 120000 }, (_x, i) => ['Rad nummer ' + i, i]) }); const p = await person.start();
    try {
      await until(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === big.id), 'the dataset'); await idb.setSetting('palette:where', 'some'); await idb.setSetting('search:datasets', [big.id]);
      await p.shell.palette.open(); await D.ensure(['soka']); await wait(800);
      let longest = 0; let last = performance.now(); let live = true; const beat = () => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (live) channel.port2.postMessage(0); }; const channel = new MessageChannel(); channel.port1.onmessage = beat;
      write('nummer 1199'); beat(); await until(() => p.shell.palette.current().length === 6, 'the hits', 30000); live = false; channel.port1.close();
      // The time between two turns of the page; 50 ms is the aim, and a machine of the tests may add as much itself.
      assert.ok(longest < 150, `the page was held ${Math.round(longest)} ms`);
      write('nummer 7'); await wait(300); key(q('.dm-palette-input'), 'Escape'); await wait(500); assert.ok(!p.shell.palette.isOpen() && !document.querySelector('dialog.dm-palette'));
      return Math.round(longest) + ' ms at most';
    } finally { p.shell.palette.close(); await p.leave(); await datasets.remove(big.id); await back(); }
  }, 90000);

  test('search scope: a hundred everyday words, in the three languages, give the right command first with a model chosen, and an answer with a table or nothing chosen; excel and pdf give both to open and to save (B-439)', async (assert) => {
    const back = await fresh(); const { WORDS } = D.require('tests/fixtures/palette-words'); const i18n = D.require('ui/i18n'); const lang = i18n.language(); const p = await person.start(); const wrong = /** @type {string[]} */ ([]); let asked = 0;
    const house = await p.shell.ctx.services.importer.run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'hus.ifc'), {}, null, 'Huset'); const table = await towns('Tabellen', ['Ett']);
    try {
      await until(() => [house.id, table.id].every((id) => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id)), 'the datasets'); for (const m of ['bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela', 'hantera', 'soka', 'inhamta', 'rita']) await p.shell.loadMode(m); await p.mode('hantera');
      for (const [state, id] of /** @type {Array<[string, string|null]>} */ ([['a model', house.id], ['a table', table.id], ['nothing', null]])) {
        p.shell.store.set({ selectedId: id }); await wait(300);
        for (const [i, code] of ['sv', 'en', 'de'].entries()) {
          await i18n.loadLanguage(code); i18n.setLanguage(code, { persist: false }); await p.shell.palette.open();
          for (const row of WORDS) {
            write(row[i]); asked += 1; const got = p.shell.palette.current().map((/** @type {any} */ c) => c.id); const one = (/** @type {string} */ want, /** @type {string[]} */ ids) => ids.some((x) => want.split('|').some((w) => (w.endsWith(':') ? x.startsWith(w) : x === w)));
            const want = row[3]; const ok = state !== 'a model' ? got.length && got[0] !== 'data:try' : want.split('+').every((w) => one(w, got.slice(0, want.includes('+') ? 4 : 1)));
            if (!ok) wrong.push(`${state} ${code} ${row[i]}: ${got.slice(0, 3).join(', ') || 'nothing'}`);
          }
          p.shell.palette.close();
        }
      }
      assert.deepEqual(wrong, [], 'the first answers');
    } finally { i18n.setLanguage(lang, { persist: false }); p.shell.palette.close(); await p.leave(); await datasets.remove(house.id); await datasets.remove(table.id); await back(); }
    return asked + ' words asked';
  }, 180000);

  test('search scope: what the palette could not find leads all the way: a check, an analysis, a format, a tab of Dela, the history, the trash and a setting (B-439)', async (assert) => {
    const back = await fresh(); const p = await person.start(); const house = await p.shell.ctx.services.importer.run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'hus.ifc'), {}, null, 'Huset'); const id = house.id || house.ids[0]; const center = (/** @type {string} */ s) => p.root.querySelector('.dm-center ' + s);
    const run = async (/** @type {string} */ what) => { const c = (await p.shell.palette.collect()).find((/** @type {any} */ x) => x.id === what); assert.ok(c, what + ' is listed'); assert.ok(!c.off, what + ': ' + c.off); await c.run(); };
    try {
      await until(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 'the model'); p.shell.store.set({ selectedId: id }); for (const m of ['kontrollera', 'analysera', 'exportera', 'dela', 'hantera']) await p.shell.loadMode(m);
      await run('check:rooms'); await until(() => p.shell.store.get().mode === 'kontrollera' && p.root.querySelector('[data-kontrollera-model] .dm-tree-current [data-check-open="rooms"]'), 'the check Rum chosen');
      await run('check:clash'); await until(() => p.shell.store.get().mode === 'kontrollera' && center('[data-clash-run]'), 'the clashes');
      await run('analysis:model:energy'); await until(() => p.shell.store.get().mode === 'analysera' && Array.from(p.root.querySelectorAll('.dm-center [role="tab"][aria-selected="true"]')).some((x) => /** @type {any} */ (x).textContent.trim() === t('model.tool.energy')), 'Energi');
      await run('export:format:model-ifczip'); await until(() => p.shell.store.get().mode === 'exportera' && Array.from(p.root.querySelectorAll('.dm-center dm-select')).some((x) => /** @type {any} */ (x).value === 'model-ifczip'), 'the format chosen');
      await run('share:share'); await until(() => p.shell.store.get().mode === 'dela' && Array.from(p.root.querySelectorAll('.dm-center [role="tab"][aria-selected="true"]')).some((x) => /** @type {any} */ (x).textContent.trim() === t('dela.tabs.share')), 'Delningsmeny');
      await run('dataset-page:log'); await until(() => p.shell.store.get().mode === 'hantera' && Array.from(p.root.querySelectorAll('.dm-center [role="tab"][aria-selected="true"]')).some((x) => /** @type {any} */ (x).textContent.trim() === t('datasets.log')), 'Historik');
      await run('model-head:data:schedule4d'); await until(() => p.shell.store.get().mode === 'rita' && center('[data-schedule4d]'), 'Tidplan, from another mode, in Rita', 40000); await p.mode('hantera'); await run('model-head:data:logbook'); await until(() => p.shell.store.get().mode === 'bearbeta' && center('[data-logbook]'), 'Loggbok, which looks, in Bearbeta', 40000);
      await p.mode('hantera'); await run('model-storey:new'); await until(() => p.shell.store.get().mode === 'rita' && p.root.querySelector('[data-model-tools-storey-name]'), 'the form of a new storey, from Hantera', 40000);
      await run('hantera:flows'); await until(() => p.shell.store.get().mode === 'hantera' && p.shell.store.get().selectedId === '__flows', 'Flöden'); p.shell.store.set({ selectedId: id });
      await run('trash'); await until(() => { const e = document.activeElement; return e && e.closest('[data-node="trash"]') || p.root.querySelector('.dm-left [data-node="trash"]'); }, 'the trash in the tree');
      await run('setting:backup'); await until(() => { const c = center('[data-settings="backup"]'); return c && document.activeElement === c; }, 'the backup in view');
    } finally { await p.leave(); await datasets.remove(id); await back(); }
    return 'ok';
  }, 120000);

  test('search scope: a command of the model view asked for while the view is made, or drawn anew, waits until its page stands and is then carried out (P-3271)', async (assert) => {
    const back = await fresh(); const turns = D.require('platform/turns'); const real = turns.next; const p = await person.start(); const house = await p.shell.ctx.services.importer.run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'hus.ifc'), {}, null, 'Huset'); const id = house.id || house.ids[0];
    const book = () => p.root.querySelector('.dm-center [data-logbook]'); const said = /** @type {string[]} */ ([]);
    const command = async () => { const c = (await p.shell.palette.collect()).find((/** @type {any} */ x) => x.id === 'model-head:data:logbook'); assert.ok(c && !c.off, 'Loggbok is listed'); return c; };
    // The turn between the head's buttons made and their page in place, long enough for the command to be asked for in it.
    let held = 0; const hold = () => { turns.next = async () => { held += 1; await real(); await wait(400); }; };
    try {
      await until(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 'the model'); p.shell.store.set({ selectedId: id }); await p.mode('hantera');
      const first = await command(); hold(); await first.run(); turns.next = real; assert.ok(held > 0, 'the view was held');
      await until(book, 'Loggbok in the view just made').catch((err) => { said.push(err.message); });
      if (!book()) { await (await command()).run(); await until(book, 'Loggbok in the view that stands'); }
      // Drawn anew, as after a saved table: the same command puts Loggbok away.
      await until(() => p.root.querySelector('.dm-center canvas'), 'the model drawn', 40000); const again = await command(); held = 0; hold();
      p.shell.store.set({ datasets: p.shell.store.get().datasets.map((/** @type {any} */ d) => (d.id === id ? Object.assign({}, d, { updatedAt: new Date(Date.now() + 1000).toISOString() }) : d)) });
      await until(() => held > 0, 'the view drawn anew'); await again.run(); turns.next = real;
      await until(() => !book(), 'Loggbok put away in the view drawn anew').catch((err) => { said.push(err.message); });
      assert.deepEqual(said, [], 'the commands carried out');
    } finally { turns.next = real; await p.leave(); await datasets.remove(id); await back(); }
    return 'ok';
  }, 120000);
})();
