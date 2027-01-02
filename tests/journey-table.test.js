// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A long journey through the app as a person makes it (B-168), in parts so that a failure says where: untidy files in, the table
 * cleaned and worked on, found, checked, asked, drawn, reported, packed, and opened again in an empty workspace. Every step is a
 * press, a key or a field; the modules are only asked what came of it. The parts build on each other and share one app; what a part
 * that failed would have left is put there from fixtures before the next (`MEND`), so that one stop does not hide the rest.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); D.require('tests/harness').restores('dataspatium.document.template');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const filesMod = D.require('platform/files');

  /** What the parts share. */
  const J = {
    /** @type {any} */ root: null, /** @type {any} */ shell: null, /** @type {Record<string, string>} */ ids: {}, done: 0, at: 0, before: /** @type {Set<string>} */ (new Set()),
    /** @type {Array<{blob: Blob, name: string}>} */ files: [], /** @type {Array<() => void>} */ undo: [], /** @type {any} */ facts: null, made: /** @type {Record<string, string[]>} */ ({}),
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, label, ms = 15000) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** Finds something and does something to it at once: between the two nothing may be drawn anew. */
  const act = (find, how, label) => until(() => { const x = find(); if (!x) return null; how(x); return x; }, label);
  const all = (sel, scope) => Array.from((scope || J.root).querySelectorAll(sel));
  const one = (sel, scope) => (scope || J.root).querySelector(sel);
  /** The dialog on top, or null. */
  const dialog = () => all('dialog.dm-dialog', document).filter((d) => d.open).pop() || null;
  const toasts = () => all('.dm-toast', document).map((x) => x.textContent).join('|');
  /** A button on and answering: a page held while the next one is read answers nothing (shell.holdView), and a person waits for it. */
  const usable = (b) => !b.disabled && !b.hasAttribute('disabled') && !!b.querySelector('button') && !b.closest('[data-held]');
  /** Presses the button with this text, or matching this selector, as soon as it can be pressed. */
  async function press(what, scope) {
    const find = () => { const s = typeof scope === 'function' ? scope() : scope; if (scope && !s) return null; const list = /^[[.]/.test(what) ? all(what, s) : all('dm-button', s).filter((b) => b.getAttribute('label') === what); return list.find((b) => (/^dm-button$/i.test(b.tagName) ? usable(b) : !b.disabled && !b.closest('[data-held]'))); };
    return act(find, (b) => (/^dm-button$/i.test(b.tagName) ? b.querySelector('button') : b).click(), 'the button ' + what);
  }
  /** The field with this label. */
  const field = (label, scope) => until(() => all('dm-input, dm-select', typeof scope === 'function' ? scope() || document.createElement('i') : scope).find((x) => x.getAttribute('label') === label && x.control), 'the field ' + label);
  /** Writes in a field or chooses in it, as the keys do. */
  function write(el, value) {
    const c = el.control || el;
    c.value = value;
    c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const fill = async (label, value, scope) => { const el = await field(label, scope); write(el, value); return el; };
  const enter = (el) => (el.control || el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  /** Flips the switch whose label starts so. */
  function flip(label, scope) {
    return act(() => all('dm-switch', typeof scope === 'function' ? scope() || document.createElement('i') : scope).find((x) => String(x.getAttribute('label') || '').startsWith(label)), (sw) => sw.querySelector('input').click(), 'the switch ' + label);
  }
  const mode = async (id) => { one(`.dm-mode-btn[data-mode="${id}"]`).click(); await until(() => J.shell.store.get().mode === id, 'the mode ' + id); };
  /** Chooses a dataset in the panel to the left. */
  const choose = async (key) => {
    await act(() => one(`.dm-left [data-part="main"][data-id="${J.ids[key]}"]`), (el) => el.click(), 'the dataset in the list: ' + key);
    await until(() => J.shell.store.get().selectedId === J.ids[key], 'the dataset chosen: ' + key);
  };
  const tab = (label, scope) => act(() => all('dm-tabs [role="tab"]', scope).find((x) => x.textContent.trim() === label), (x) => x.click(), 'the tab ' + label);
  /** Gives files to the drop zone, as the file dialog does. */
  async function give(file) {
    const zone = await until(() => { const z = one('.dm-center dm-dropzone, dm-dropzone'); return z && z.input ? z : null; }, 'the drop zone');
    const box = new DataTransfer(); box.items.add(file);
    zone.input.files = box.files;
    zone.input.dispatchEvent(new Event('change'));
  }
  const rows = async (key, sql) => { const r = await (await datasets.ensureOpen(J.ids[key])).engine.exec(sql); return r[0] ? r[0].values : []; };
  const table = async (key) => rows(key, 'select * from data order by rowid');
  const known = async () => new Set((await datasets.list()).map((d) => d.id));
  /** Does something that makes a dataset, and remembers it. */
  async function making(key, act) {
    const had = await known();
    await act();
    const made = await until(async () => (await datasets.list()).find((d) => !had.has(d.id)), 'a new dataset: ' + key, 20000);
    J.ids[key] = made.id;
    return made;
  }
  /** An action from the palette in Bearbeta: its dialog. */
  async function action(id) {
    await press(t('bearbeta.actions'));
    const list = await until(() => { const d = dialog(); return d && d.querySelector('[data-op-find]') ? d : null; }, 'the actions'); let what = `[data-op-common="${id}"]`;
    // One of the most common stands on top; the others lie in their group, which is opened first.
    if (!list.querySelector(what)) { what = `[data-op="${id}"]`; const group = list.querySelector(what).closest('[data-op-group]').getAttribute('data-op-group'); await press(`[data-op-group="${group}"] summary`, dialog); }
    await press(what, dialog);
    return until(() => { const d = dialog(); return d && !d.querySelector('.dm-op-tile') ? d : null; }, 'the dialog of ' + id);
  }
  const primary = () => press('.dm-dialog-actions dm-button[variant="primary"]', dialog);
  const closed = () => until(() => !dialog(), 'the dialog closed');
  const part = (n, name, fn, ms = 90000) => test(`the journey of a table ${n}: ${name}`, async (assert) => {
    if (J.at < n - 1) {
      for (const d of all('dialog.dm-dialog', document).reverse()) d.dispatchEvent(new Event('cancel', { cancelable: true }));
      await open();
      for (let k = J.at + 1; k < n; k++) { await MEND[k](); J.at = k; }
    }
    const said = await fn(assert);
    J.at = n; J.done++;
    return said || 'ok';
  }, ms);

  const JANUARY = 'Ort;Vara;Datum;Antal;Belopp kr\n Umeå ;Äpplen;2026-01-05;3;1 200,50\numeå;Päron;2026-01-06;;900,00\nLuleå;Äpplen;2026-01-07;4;450,25\nLuleå;Äpplen;2026-01-07;4;450,25\nUmeå;Päron;2026-01-09;2;80,00\nBoden;Äpplen;2026-01-12;5;300,00\n';
  const FEBRUARY = 'Ort;Vara;Datum;Antal;Belopp kr\numeå ;Äpplen;2026-02-02;1;100,00\nUmeå;Päron;2026-02-03;8;160,00\nUmeå;Päron;2026-02-03;8;160,00\n';
  /** As Excel saves a CSV in Swedish: Windows-1252. */
  const latin = (text, name) => new File([Uint8Array.from(text, (c) => c.charCodeAt(0))], name, { type: 'text/csv' });
  const CLEAN = 'Ort;Vara;Datum;Antal;Belopp kr\nUmeå;Äpplen;2026-01-05;3;1200,50\nUmeå;Päron;2026-01-06;7;900,00\nLuleå;Äpplen;2026-01-07;4;450,25\nUmeå;Päron;2026-01-09;2;80,00\nBoden;Äpplen;2026-01-12;5;300,00\n';
  const TOWNS = 'Ort;Län;Lat;Lon\nUmeå;Västerbotten;63,8258;20,263\nLuleå;Norrbotten;65,5848;22,1547\nBoden;Norrbotten;65,8252;21,6887\n';
  /** A table in place of what is left of the journey's own. */
  async function put(key, meta) { if (J.ids[key]) await datasets.remove(J.ids[key]).catch(() => {}); J.ids[key] = (await meta).id; }
  const read = (text, name) => D.require('io/import').run(new File([text], name + '.csv', { type: 'text/csv' }), {}, null, name);
  /** What each part leaves behind, made without the interface. @type {Record<number, () => Promise<any>>} */
  const MEND = {
    1: () => put('jan', read(JANUARY, 'Januari')),
    2: () => put('orter', read(TOWNS, 'Orter')),
    3: () => put('jan', read(CLEAN, 'Januari')),
    4: async () => {
      await put('jan', read(CLEAN, 'Januari'));
      await D.require('data/recipes').apply(J.ids.jan, 'add_column', { name: 'Styckpris', type: 'number', expression: 'round("Belopp kr" / Antal, 2)' });
      await put('ihop', D.require('data/derive').join(J.ids.jan, J.ids.orter, { keys: [['Ort', 'Ort']], type: 'left', name: 'Januari med län' }));
      await put('pivot', read('Ort;Äpplen;Päron\nBoden;5;\nLuleå;4;\nUmeå;3;9\n', 'Antal per ort'));
      await put('feb', read(FEBRUARY, 'Februari'));
    },
    5: async () => { await drop('lists', 'data/lists'); await D.require('data/lists').save({ name: 'Umeålistan', datasetId: J.ids.jan, text: 'umeå', filters: [] }); },
    6: async () => { const rules = D.require('data/rules'); await rules.save(J.ids.jan, []); await rules.add(J.ids.jan, { type: 'range', column: 'Antal', min: 3 }); },
    7: async () => { await drop('notebooks', 'analysis/notebooks'); const books = D.require('analysis/notebooks'); await books.save(books.create('Resans bok', await datasets.get(J.ids.jan))); },
    8: async () => {
      await drop('dashboards', 'viz/dashboards'); await drop('charts', 'viz/charts');
      const charts = D.require('viz/charts'); const boards = D.require('viz/dashboards');
      const bar = await charts.save(charts.create('vega', await datasets.get(J.ids.jan), 'Resans stapel'));
      const map = await charts.save(charts.create('map', await datasets.get(J.ids.ihop), 'Resans karta'));
      await boards.save(Object.assign(boards.create('Resans översikt'), { items: [{ chartId: bar.id, span: 1 }, { chartId: map.id, span: 1 }] }));
    },
    9: async () => { await drop('documents', 'docgen/documents'); const docs = D.require('docgen/documents'); await docs.save(docs.create('Resans rapport', '# Resans rapport\n\nText.')); },
  };
  /** Takes away what a part that failed had made of this kind. */
  async function drop(kind, mod) { await remember(); for (const id of J.made[kind] || []) await D.require(mod).remove(id).catch(() => {}); }
  /** Through Inhämta's steps: the preview and the import. `look` sees the columns between them. */
  async function bringIn(file, name, look) {
    await give(file);
    await until(() => one('.dm-center .dm-form-grid, .dm-center dm-select'), 'the options');
    return async () => {
      // Straight on with Importera; the columns are looked at only by the one who wants to (P-2397).
      if (look) { await press(t('import.columns.open')); await until(() => one('.dm-center table.dm-columns-table'), 'the columns'); await look(); }
      await fill(t('import.name'), name, () => one('.dm-center'));
      await press(t('common.import'), () => one('.dm-center'));
      await until(() => one('.dm-success'), 'the import done', 30000);
    };
  }

  /** The app, started once. */
  async function open() {
    if (J.shell) return;
    J.before = await known();
    J.root = document.createElement('div');
    J.root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(J.root);
    // No background map is fetched, and what is saved lands here instead of in the downloads.
    const olMap = D.require('viz/ol-map'); const make = olMap.create;
    olMap.create = (el, chart, options) => make(el, chart, Object.assign({}, options, { noTiles: true }));
    const save = filesMod.download;
    filesMod.download = (blob, name) => { J.files.push({ blob, name }); };
    J.undo.push(() => { olMap.create = make; filesMod.download = save; });
    history.replaceState(null, '', location.pathname + location.search);
    J.shell = await D.require('app').start(J.root);
  }

  part(1, 'an untidy CSV comes in with its types read', async (assert) => {
    await open();
    await mode('inhamta');
    const on = await bringIn(latin(JANUARY, 'forsaljning.csv'), 'Januari', () => {
      const line = (name) => all('.dm-center table.dm-columns-table tbody tr').find((tr) => tr.querySelector('dm-input').value === name);
      const type = (name) => line(name).querySelector('dm-select').value;
      assert.deepEqual(['Ort', 'Vara', 'Datum', 'Antal', 'Belopp kr'].map(type), ['text', 'text', 'date', 'integer', 'number'], 'the types proposed');
      assert.ok(all('.dm-center table.dm-columns-table dm-input').every((x) => x.getAttribute('aria-label')), 'every field has a name');
    });
    await making('jan', on);
    const got = await table('jan');
    assert.equal(got.length, 6);
    assert.equal(got[0][4], 1200.5, 'a number with a space and a comma');
    assert.equal(got[1][0], 'umeå', 'the letters å, ä and ö');
    assert.equal(got[1][3], null, 'an empty value stays empty');
  });

  part(2, 'an Excel file comes in from the sheet chosen', async (assert) => {
    await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js');
    const X = /** @type {any} */ (globalThis).XLSX;
    const book = X.utils.book_new();
    X.utils.book_append_sheet(book, X.utils.aoa_to_sheet([['Orter i norr'], ['Se nästa blad']]), 'Läs mig');
    X.utils.book_append_sheet(book, X.utils.aoa_to_sheet([['Ort', 'Län', 'Lat', 'Lon'], ['Umeå', 'Västerbotten', 63.8258, 20.263], ['Luleå', 'Norrbotten', 65.5848, 22.1547], ['Boden', 'Norrbotten', 65.8252, 21.6887]]), 'Orter');
    const file = new File([X.write(book, { bookType: 'xlsx', type: 'array' })], 'orter.xlsx');
    await mode('inhamta');
    if (!one('dm-dropzone')) await press(t('import.another'));
    const on = await bringIn(file, 'Orter');
    await fill(t('import.sheet'), 'Orter');
    await until(() => one('.dm-center').textContent.includes('Norrbotten'), 'the preview of the sheet chosen');
    // Back to the choice of a file and on again: the sheet chosen is still the one.
    await press(t('common.back'), () => one('.dm-center'));
    await until(() => one('[data-import-kept]') && one('[data-import-kept]').textContent.includes('orter.xlsx') && one('dm-dropzone'), 'the file is still there, beside the choice of another');
    await press('[data-import-on]');
    assert.equal((await field(t('import.sheet'))).value, 'Orter', 'the sheet is as it was');
    await making('orter', on);
    assert.deepEqual((await table('orter')).map((r) => [r[0], r[2]]), [['Umeå', 63.8258], ['Luleå', 65.5848], ['Boden', 65.8252]]);
    assert.deepEqual((await datasets.columns(J.ids.orter)).map((c) => c.type), ['text', 'text', 'number', 'number']);
  });

  part(3, 'the table is cleaned, and every step can be taken back and done again', async (assert) => {
    await mode('bearbeta');
    await choose('jan');
    await until(() => all('dm-table .dm-tr').length === 6, 'the rows in the table');
    // Nothing chosen: the dialog stays and says what is missing.
    await action('trim');
    await primary();
    await until(() => dialog() && !dialog().querySelector('[data-op-error]').hidden, 'what is missing, in the dialog');
    assert.ok(dialog().querySelector('[data-op-error]').textContent.includes(t('param.columns')), dialog().querySelector('[data-op-error]').textContent);
    await flip('Ort', dialog);
    await primary(); await closed();
    await until(async () => (await table('jan'))[0][0] === 'Umeå', 'the spaces gone');
    // The spellings are merged, and one press of Ångra takes all of it back.
    await action('clusters');
    await until(() => one('.dm-card', dialog() || document.createElement('i')), 'the group of spellings');
    await primary(); await closed();
    const towns = async () => (await table('jan')).map((r) => r[0]).filter((x) => /ume/i.test(x)).join();
    await until(async () => (await towns()) === 'Umeå,Umeå,Umeå', 'one spelling');
    await press('[data-table-tool="undo"]');
    await until(async () => (await towns()) === 'Umeå,umeå,Umeå', 'the spellings back');
    await press('[data-table-tool="redo"]');
    await until(async () => (await towns()) === 'Umeå,Umeå,Umeå', 'one spelling again');
    // The keys do as the buttons, from anywhere but a field.
    const key = (k, on) => (on || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, composed: true, cancelable: true }));
    await until(() => !one('[data-table-tool="undo"]').disabled, 'Ångra ready');
    key('z');
    await until(async () => (await towns()) === 'Umeå,umeå,Umeå', 'the spellings back by the keys');
    await until(() => !one('[data-table-tool="redo"]').disabled, 'Gör om ready');
    key('y');
    await until(async () => (await towns()) === 'Umeå,Umeå,Umeå', 'one spelling again by the keys');
    await action('remove_duplicates');
    await primary(); await closed();
    await until(async () => (await table('jan')).length === 5, 'the double row gone');
    // A cell is filled in by hand.
    const cell = await until(() => { const tr = all('dm-table .dm-tr').find((r) => /06/.test((r.querySelector('.dm-td:nth-child(4)') || {}).textContent || '')); return all('dm-table .dm-tr').length === 5 && tr ? tr.querySelector('.dm-td:nth-child(5)') : null; }, 'the empty cell');
    cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const editor = await until(() => one('dm-table .dm-cell-editor'), 'the cell open');
    editor.value = '7'; enter(editor);
    const value = async () => (await rows('jan', "select Antal from data where Datum = '2026-01-06'"))[0][0];
    await until(async () => (await value()) === 7, 'the cell written');
    await press('[data-table-tool="undo"]');
    await until(async () => (await value()) === null, 'the cell empty again');
    const recipes = D.require('data/recipes');
    // The cell has its value back before the undoing stands in the log.
    const written = async () => (await recipes.steps(J.ids.jan)).filter((s) => s.op === 'edit_cell').length;
    await until(async () => (await written()) === 0, 'a step taken back out of the recipe');
    await press('[data-table-tool="redo"]');
    await until(async () => (await value()) === 7, 'the cell written again');
    await until(async () => (await written()) > 0, 'one done again in it');
    assert.equal(await written(), 1, 'and once');
  });

  part(4, 'a calculated column, a join, a pivot, and the recipe on next month\'s file', async (assert) => {
    await mode('bearbeta');
    await choose('jan');
    await until(() => all('dm-table .dm-tr').length === 5, 'the rows in the table');
    await action('add_column');
    await primary();
    const lacks = await until(() => dialog() && all('dm-input', dialog()).filter((x) => x.getAttribute('error')), 'the fields that lack something');
    assert.equal(lacks.length, 2, 'the name and the expression are marked');
    await fill(t('op.add_column.name'), 'Styckpris', dialog);
    const expression = all('dm-input[type="textarea"]', dialog())[0];
    write(expression, '"Belopp kr" / Antall');
    await primary();
    await until(() => { const e = dialog() && dialog().querySelector('[data-op-error]'); return e && !e.hidden && /Antall/.test(e.textContent); }, 'the error in the dialog');
    assert.equal(all('dm-input', dialog()).find((x) => x.getAttribute('label') === t('op.add_column.name')).value, 'Styckpris', 'what was typed is left');
    write(all('dm-input[type="textarea"]', dialog())[0], 'round("Belopp kr" / Antal, 2)');
    await primary(); await closed();
    await until(async () => (await datasets.columns(J.ids.jan)).some((c) => c.name === 'Styckpris'), 'the new column');
    assert.equal((await rows('jan', "select Styckpris from data where Datum = '2026-01-09'"))[0][0], 40);

    await making('ihop', async () => {
      await action('join');
      await fill(t('join.other'), J.ids.orter, dialog);
      await fill(t('join.left.key'), 'Ort', dialog);
      await until(async () => (await field(t('join.right.key'), dialog)).value === 'Ort', 'the key of the same name');
      await fill(t('derive.name'), 'Januari med län', dialog);
      await primary();
    });
    assert.deepEqual((await rows('ihop', 'select "Län", count(*) from data group by 1 order by 1')), [['Norrbotten', 2], ['Västerbotten', 3]]);

    // The new table is chosen when its dialog has closed; it has places, so it comes as a map. Then back to January.
    await closed();
    await until(() => J.shell.store.get().selectedId === J.ids.ihop, 'the joined table shown');
    await choose('jan');
    await making('pivot', async () => {
      await action('aggregate');
      await flip('Ort', dialog); await flip('Vara', dialog);
      const [fn, column] = all('.dm-row dm-select', dialog());
      write(column, 'Antal'); write(fn, 'sum');
      write(all('.dm-row dm-input', dialog())[0], 'Summa');
      await fill(t('derive.name'), 'Antal per ort', dialog);
      await primary();
    });
    await until(() => J.shell.store.get().selectedId === J.ids.pivot, 'the new table shown');
    await action('pivot_wider');
    await fill(t('param.names'), 'Vara', dialog); await fill(t('param.values'), 'Summa', dialog);
    await primary(); await closed();
    await until(async () => (await datasets.columns(J.ids.pivot)).some((c) => c.name === 'Päron'), 'a column a kind');
    assert.deepEqual(await rows('pivot', "select \"Äpplen\", \"Päron\" from data where Ort = 'Umeå'"), [[3, 9]]);

    // Next month's file, through the same steps.
    await mode('inhamta');
    if (!one('dm-dropzone')) await press(t('import.another'));
    await making('feb', await bringIn(latin(FEBRUARY, 'forsaljning-feb.csv'), 'Februari'));
    await mode('bearbeta');
    await choose('jan');
    await press('[data-table-tool="recipe"]');
    await fill(t('recipe.replay.target'), J.ids.feb, dialog);
    assert.ok(dialog().querySelector('[data-recipe-rows]') && !dialog().querySelector('[data-recipe-rows]').checked, 'the change to one cell stays behind unless chosen');
    await press('[data-recipe-replay]', dialog);
    await until(async () => (await datasets.columns(J.ids.feb)).some((c) => c.name === 'Styckpris'), 'the steps on the new file');
    await until(() => /Visa datamängden/.test(toasts()), 'the way to the dataset');
    assert.ok(dialog().contains(one('.dm-toasts', document)), 'the message is seen over the dialog');
    assert.deepEqual((await rows('feb', 'select Ort, Antal, Styckpris from data order by rowid')), [['Umeå', 1, 100], ['Umeå', 8, 20]], 'cleaned as January was, and no cell of its own changed');
    await press(t('common.close'), () => one('.dm-dialog-actions', dialog() || document.createElement('i')));
    await closed();
  }, 150000);

  part(5, 'the rows are found, narrowed and kept as a list', async (assert) => {
    await mode('soka');
    const box = () => one('[data-course="search"]');
    await until(box, 'the search field');
    write(box(), 'umeå');
    // Another dataset chosen on the way: what was typed stays.
    await choose('ihop');
    await until(() => box() && box().control, 'the field drawn again');
    assert.equal(box().value, 'umeå', 'the words are left');
    await choose('jan');
    await until(() => box() && box().control, 'the field drawn again');
    enter(box());
    const card = () => one(`.dm-search-result[data-dataset="${J.ids.jan}"]`);
    await until(card, 'the hits in January');
    const facet = await until(() => all('.dm-facet .dm-chip', card()).find((x) => /^Päron/.test(x.textContent)), 'a value to narrow by');
    facet.click();
    await until(() => card() && one('.dm-chip[aria-pressed="true"]', card()), 'the filter on');
    // The filter with words that find nothing: it is named and can be taken away.
    write(box(), 'ananas'); enter(box());
    await until(() => one('[data-soka-nohits] .dm-chip'), 'the filter named where nothing is found');
    await press('[data-soka-clear]');
    await until(() => one('[data-soka-nohits]') && !one('[data-soka-nohits] .dm-chip'), 'the filter gone');
    write(box(), 'umeå'); enter(box());
    await press(t('soka.save.list'), () => card());
    const name = await field(t('soka.list.name'), dialog);
    write(name, ''); await primary();
    assert.ok(dialog() && name.getAttribute('error'), 'a list needs a name');
    write(name, 'Umeålistan'); await primary(); await closed();
    await tab(t('soka.tabs.sok')); write(one('.dm-center dm-input[data-course="search"]'), ''); // the lists stand there while the field is empty
    await press(t('soka.lists.run'), () => all('[data-list]').find((x) => x.textContent.includes('Umeålistan')));
    await until(card, 'the list run again');
  });

  part(6, 'the values are checked against the person\'s own rules', async (assert) => {
    await mode('kontrollera');
    await choose('jan');
    await until(() => one('[data-kontrollera-summary]'), 'the check of the table');
    assert.equal(one('[data-kontrollera-summary]').getAttribute('data-kontrollera-duplicates'), '0');
    await press('[data-kontrollera-own-open]');
    await fill(t('rules.type'), 'range', dialog);
    await fill(t('rules.column'), 'Antal', dialog);
    await press(t('rules.add'), dialog);
    assert.ok((await field(t('rules.min'), dialog)).getAttribute('error'), 'a range needs a limit');
    await fill(t('rules.min'), '3', dialog);
    await press(t('rules.add'), dialog);
    await until(() => dialog() && dialog().querySelector('.dm-columns-table'), 'the rule in the list');
    await fill(t('rules.type'), 'unique', dialog);
    assert.ok(dialog().querySelector('[data-rule-columns] dm-switch'), 'the columns are chosen, not typed');
    await press(t('common.close'), () => one('.dm-dialog-actions', dialog() || document.createElement('i')));
    await until(() => { const c = one('[data-kontrollera-own]'); return c && c.getAttribute('data-kontrollera-own-broken') === '1'; }, 'the rule tried with the rest');
    // The rows that break it become a table, and the check stays in view with a way there.
    await making('fel', () => press('[data-kontrollera-own-rows]'));
    assert.deepEqual((await rows('fel', 'select Datum, Antal from data')), [['2026-01-09', 2]], 'the row under the limit');
    await until(() => /Visa datamängden/.test(toasts()), 'the way to them');
    await until(() => J.shell.store.get().datasets.some((d) => d.id === J.ids.fel), 'the table listed'); await wait(100);
    assert.equal(J.shell.store.get().selectedId, J.ids.jan, 'the table checked is still the one chosen');
  });

  part(7, 'a question in SQL and a notebook', async (assert) => {
    await mode('analysera');
    await choose('jan');
    await tab(t('analysera.tabs.code')); await tab(t('analysera.tabs.sql'));
    const typed = async (sel, text) => { const el = await until(() => { const x = all(sel).pop(); return x && x.cm ? x : null; }, 'the editor', 20000); el.cm.focus(); el.cm.setValue(text); };
    await typed('dm-code[language="sql"]', 'select Ort, sum(Antal) as Antal from data group by Ort order by 2 desc');
    await press(t('sql.run'));
    await until(() => all('.dm-sql-result dm-table .dm-tr').length === 3, 'the answer');
    await tab(t('analysera.tabs.notebook'));
    await press(t('nb.new'));
    await fill(t('nb.new.prompt'), 'Resans bok', dialog); await primary(); await closed();
    // A new notebook starts with cells for the table; this one is written from the beginning.
    await until(() => { const b = one('.dm-nb-cell dm-button[label="' + t('nb.cell.delete') + '"] button'); if (b) { b.click(); return false; } return !!one('.dm-nb-cells') && !one('.dm-nb-cell'); }, 'the notebook emptied');
    await press(t('nb.add.markdown'));
    write(await until(() => one('.dm-nb-cell[data-type="markdown"] dm-input'), 'the text cell'), '# Vad såldes?');
    await press(t('nb.add.sql'));
    await typed('.dm-nb-cell[data-type="sql"] dm-code', 'select Vara, count(*) as n from data group by Vara order by Vara');
    await press(t('nb.run.all'));
    await until(() => all('.dm-nb-cell[data-type="sql"] .dm-nb-table tbody tr').length === 2, 'the answer in the notebook');
    const books = D.require('analysis/notebooks');
    await until(async () => { const b = (await books.list()).find((x) => x.name === 'Resans bok'); return b && b.cells.length === 2 && b.cells[1].outputs.length; }, 'the notebook saved');
    assert.ok(one('.dm-nb-md h1, .dm-nb-md h2, .dm-nb-md h3'), 'the heading is drawn');
  });

  part(8, 'a chart, a map and a dashboard', async (assert) => {
    const charts = D.require('viz/charts');
    const saved = (name) => until(async () => (await charts.list()).find((c) => c.name === name), 'the chart saved: ' + name, 20000);
    const draw = async (key, kind, name, drawn) => {
      await choose(key);
      await press('[data-course="new-chart"]');
      await press(`.dm-op-tile[data-kind="${kind}"]`, dialog);
      await closed();
      await until(() => one(`[data-chart-frame="${kind}"]`) && one(drawn), 'drawn: ' + kind, 30000);
      write(await until(() => one('[data-chart-name]'), 'the name of the chart'), name);
      return saved(name);
    };
    await mode('visualisera');
    await draw('jan', 'vega', 'Resans stapel', '.dm-chart-preview svg, .dm-chart-preview canvas');
    const map = await draw('ihop', 'map', 'Resans karta', '[data-chart-frame="map"] .ol-viewport');
    assert.equal(map.map.layers.length, 1, 'the places on the map');
    await press(t('dash.new'));
    await primary();
    const name = await field(t('dash.new.prompt'), dialog);
    assert.ok(name.getAttribute('error'), 'a dashboard needs a name');
    write(name, 'Resans översikt'); enter(name); await closed();
    await press('[data-dash-add]');
    await flip('Resans stapel', dialog); await flip('Resans karta', dialog);
    await primary(); await closed();
    const boards = D.require('viz/dashboards');
    await until(async () => { const d = (await boards.list()).find((x) => x.name === 'Resans översikt'); return d && d.items.length === 2; }, 'both on the dashboard');
  }, 150000);

  part(9, 'a report and a file', async (assert) => {
    await mode('exportera');
    await choose('jan');
    await tab(t('doc.tab.documents'));
    const template = await field(t('doc.template'));
    const body = () => all('dm-input').find((x) => x.getAttribute('label') === t('doc.body'));
    if (!body()) await press(t('doc.edit'));
    write(await until(body, 'the text of the template'), '# Resans rapport\n\n' + body().value);
    // Another template by mistake: what was written is not thrown away without a question.
    const first = template.value;
    write(template, 'builtin-kodbok');
    await until(dialog, 'the question');
    await press(t('common.cancel'), dialog); await closed();
    assert.ok(body().value.startsWith('# Resans rapport') && template.value === first, 'the text and the template are left');
    await press(t('doc.save.copy'));
    await until(async () => (await D.require('docgen/documents').list()).some((d) => !d.builtin && d.body.startsWith('# Resans rapport')), 'the template saved');
    J.files.length = 0;
    await fill(t('doc.format'), 'html'); // Word is the first choice, then the last one used (E3)
    await press(t('doc.create'));
    const report = await until(() => J.files[0], 'the report', 60000);
    const html = await report.blob.text();
    assert.ok(/\.html$/.test(report.name) && html.includes('Resans rapport') && html.includes('Januari'), report.name);
    await tab(t('doc.tab.data'));
    for (const x of /** @type {any} */ (document.querySelectorAll('[data-format-more]'))) x.open = true; // Fler alternativ has every format (X3)
    await fill(t('export.format'), 'csv');
    await fill(t('export.filename'), 'min fil');
    J.files.length = 0;
    await press('[data-course="export"]');
    const csv = await until(() => J.files[0], 'the file', 30000);
    assert.equal(csv.name, 'min fil.csv', 'the extension is added');
    assert.ok((await csv.blob.text()).includes('Umeå;Päron'), 'the table in it');
    await choose('feb');
    await until(async () => (await field(t('export.filename'))).value === 'Februari.csv', 'the other dataset has its own file name');
  }, 150000);

  const own = (list) => list.filter((x) => /^(Resans|Umeålistan)/.test(x.name));
  /** What stands beside the tables, and which of it is the journey's (for clearing). */
  async function remember() {
    const list = (mod) => D.require(mod).list();
    const [charts, boards, books, lists, docs] = [await list('viz/charts'), await list('viz/dashboards'), await list('analysis/notebooks'), await list('data/lists'), await list('docgen/documents')];
    const report = docs.filter((d) => !d.builtin && d.body.startsWith('# Resans rapport'));
    J.made = { charts: own(charts).map((x) => x.id), dashboards: own(boards).map((x) => x.id), notebooks: own(books).map((x) => x.id), lists: own(lists).map((x) => x.id), documents: report.map((x) => x.id) };
    return { charts, boards, books, lists, report };
  }
  /** What the workspace holds of the journey, told without the times. */
  async function facts() {
    const out = { tables: {}, rules: [], steps: 0 };
    for (const key of Object.keys(J.ids)) {
      const meta = await datasets.get(J.ids[key]);
      out.tables[key] = { name: meta.name, columns: (await datasets.columns(meta.id)).map((c) => [c.name, c.type]), rows: await table(key) };
    }
    out.rules = (await D.require('data/rules').list(J.ids.jan)).map((r) => [r.type, r.column, r.min]);
    out.steps = (await D.require('data/recipes').steps(J.ids.jan)).length;
    const { charts, boards, books, lists, report } = await remember();
    return Object.assign(out, {
      charts: own(charts).map((c) => [c.name, c.kind, c.datasetId]).sort(), boards: own(boards).map((d) => [d.name, d.items.length, d.items.every((i) => charts.some((c) => c.id === i.chartId))]),
      books: own(books).map((b) => [b.name, b.datasetId, b.cells.map((c) => c.source)]), lists: own(lists).map((l) => [l.name, l.datasetId, l.text]), documents: report.map((d) => [d.name, d.body]),
    });
  }
  /** Takes away everything the journey made. */
  async function clear() {
    for (const [kind, mod] of [['dashboards', 'viz/dashboards'], ['charts', 'viz/charts'], ['notebooks', 'analysis/notebooks'], ['lists', 'data/lists'], ['documents', 'docgen/documents']]) for (const id of J.made[kind] || []) await D.require(mod).remove(id).catch(() => {});
    for (const d of await datasets.list('all')) if (!J.before.has(d.id)) await datasets.remove(d.id).catch(() => {});
  }

  part(10, 'the package opens in an empty workspace with the same in it', async (assert) => {
    J.facts = await facts();
    assert.ok(J.facts.charts.length === 2 && J.facts.boards.length === 1 && J.facts.books.length === 1 && J.facts.lists.length === 1 && J.facts.documents.length === 1, JSON.stringify([J.facts.charts, J.facts.boards, J.facts.books.length, J.facts.lists, J.facts.documents.length]));
    await mode('dela');
    J.files.length = 0;
    await press(t('bundle.whole'));
    await fill(t('bundle.name'), 'Resans paket', dialog);
    await primary();
    // The review asks only when something calls for it.
    const pack = await until(async () => { if (J.files[0]) return J.files[0]; const d = dialog(); if (d && d.querySelector('h2').textContent === t('review.title')) await primary(); return null; }, 'the package', 60000);
    await clear();
    await until(() => !J.shell.store.get().datasets.some((d) => Object.values(J.ids).includes(d.id)), 'the empty workspace');
    (await until(() => D.require('tests/person').shareWay(J.root, 'receive'), 'Ta emot')).click();
    await give(new File([pack.blob], pack.name, { type: 'application/zip' }));
    await until(dialog, 'what the package holds');
    assert.ok(dialog().textContent.includes('Januari med län'), 'its datasets are named');
    await primary();
    await until(() => toasts().includes(t('bundle.open.show')), 'the package in', 60000);
    await press(t('bundle.open.show'), () => one('.dm-toasts', document));
    await until(() => J.shell.store.get().mode === 'hantera', 'the way on to what came');
    const back = await facts();
    for (const key of Object.keys(J.facts)) assert.deepEqual(back[key], J.facts[key], 'the same ' + key);
    // The list that came with it runs.
    await mode('soka');
    await tab(t('soka.tabs.sok')); write(one('.dm-center dm-input[data-course="search"]'), ''); // the lists stand there while the field is empty
    await press(t('soka.lists.run'), () => all('[data-list]').find((x) => x.textContent.includes('Umeålistan')));
    await until(() => one(`.dm-search-result[data-dataset="${J.ids.jan}"]`), 'the list run in the new workspace');
  }, 150000);

  test('the journey of a table: afterwards the workspace is as it was before', async (assert) => {
    for (const d of all('dialog.dm-dialog', document)) d.remove();
    if (J.root) { await remember(); await clear(); J.root.remove(); }
    for (const back of J.undo.splice(0)) back();
    const left = Array.from(await known()).filter((id) => !J.before.has(id));
    assert.deepEqual(left, []);
    return `${J.done} of 10 parts came through`;
  }, 60000);
})();
