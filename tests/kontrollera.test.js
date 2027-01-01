// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Kontrollera: the mode in the switcher, a table tried against the rules (type and empty values per column,
 * duplicate rows) with the finding in the inspector, a large table that waits for the button, and a model's checks.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** The app in a hidden root, as the other mode tests start it. */
  async function startShell() {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    return { root, shell };
  }
  const stop = (root) => { history.replaceState(null, '', location.pathname + location.search); root.remove(); };
  const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();

  test('kontrollera: the mode follows Bearbeta in the switcher, reached by Alt and its digit, the palette and a link, and draws the three slots', async (assert) => {
    const { root, shell } = await startShell();
    try {
      const MODES = D.require('ui/shell').MODES;
      assert.deepEqual(MODES, ['inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela']);
      assert.deepEqual(Array.from(root.querySelectorAll('.dm-mode-btn')).map((b) => b.getAttribute('data-mode')), D.require('ui/shell').MODES, 'the switcher follows the order');
      assert.ok(shell.modes.get('kontrollera'), 'registered');
      assert.equal(root.querySelector('.dm-mode-btn[data-mode="kontrollera"]').textContent.trim(), t('mode.kontrollera'));
      shell.activate('kontrollera');
      assert.equal(shell.store.get().mode, 'kontrollera');
      assert.equal(location.hash, '#/kontrollera');
      assert.equal(root.querySelector('aside.dm-left').getAttribute('aria-label'), t('shell.datasets'), 'the object panel is headed Datamängder');
      assert.ok(root.querySelector('.dm-left .dm-pane-body'), 'the object panel');
      const empty = root.querySelector('.dm-center dm-empty-state');
      assert.ok(empty && empty.textContent.includes(t('kontrollera.empty')), 'the empty state in the work area');
      assert.ok(root.querySelector('.dm-right .dm-help'), 'a hint in the inspector');
      // Alt+6 (Alt+5 without Rita), the palette and a deep link reach the mode as well.
      shell.activate('hantera');
      shell.onKey(new KeyboardEvent('keydown', { key: '6', altKey: true, cancelable: true }));
      assert.equal(shell.store.get().mode, 'kontrollera', 'Alt+6');
      assert.ok(shell.builtinCommands().some((c) => c.id === 'mode:kontrollera'), 'in the palette');
      assert.ok(shell.link('kontrollera', 'x').endsWith('#/kontrollera/x'), 'the link');
      return 'ok';
    } finally { stop(root); }
  });

  test('kontrollera: a table is tried against the rules, type and empty values per column and duplicate rows, and the inspector shows the finding', async (assert) => {
    const { root, shell } = await startShell();
    let meta = null;
    try {
      meta = await datasets.create({
        name: 'Kontroll tabell', columns: [{ name: 'kommun', type: 'text' }, { name: 'kod', type: 'text' }, { name: 'antal', type: 'integer' }],
        rows: [['Stockholm', '0180', 10], ['Göteborg', '', 20], ['Stockholm', '0180', 10], ['Malmö', '1280', null], [' malmö', '  ', 30], ['Malmö', '1290', 5]],
      });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('kontrollera');
      // A small table is checked as soon as it is chosen.
      const summary = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-summary]'), 8000, 'the summary');
      assert.equal(summary.getAttribute('data-kontrollera-rows'), '6');
      assert.equal(summary.getAttribute('data-kontrollera-duplicates'), '1', 'one row is a copy of another');
      assert.equal(summary.getAttribute('data-kontrollera-empty'), '3', 'an empty text, a blank text and a null');
      // Three questions (K6), each with its answer: one press on one is the rows.
      const ask = (/** @type {string} */ id) => root.querySelector(`.dm-center [data-kontrollera-ask="${id}"]`); const said = ['empty', 'variants', 'duplicates'].map((id) => ask(id).textContent.trim());
      assert.deepEqual(said, [`${t('kontrollera.ask.empty')} ${t('kontrollera.ask.cells', { n: '3' })}`, `${t('kontrollera.ask.variants')} 1`, `${t('kontrollera.ask.duplicates')} 1`]);
      for (const [id, n] of /** @type {Array<[string, number]>} */ ([['empty', 3], ['variants', 1], ['duplicates', 1]])) {
        press(await waitFor(() => ask(id), 8000, id)); await waitFor(() => shell.store.get().mode === 'bearbeta' && root.querySelectorAll('.dm-center dm-table .dm-tr').length === n, 8000, `${n} rows of ${id}`);
        shell.activate('kontrollera'); await waitFor(() => ask(id) && root.querySelector('.dm-center [data-kontrollera-rules] .dm-tr'), 8000, 'back from ' + id);
      }
      const table = root.querySelector('.dm-center dm-table[data-kontrollera-rules]');
      await waitFor(() => table.querySelectorAll('.dm-tr').length === 3, 5000, 'one row per column');
      // The cells of each row, without the row number that dm-table draws first.
      const rows = Array.from(table.querySelectorAll('.dm-tr')).map((tr) => Array.from(tr.querySelectorAll('[role="gridcell"]')).map((td) => td.textContent));
      assert.deepEqual(rows, [['kommun', t('type.text'), '0', '1'], ['kod', t('type.text'), '2', '0'], ['antal', t('type.integer'), '1', '0']], JSON.stringify(rows));
      // The inspector shows the table's duplicates until a row is chosen, then the column's empty values with their share.
      assert.ok(root.querySelector('.dm-right [data-kontrollera-finding=""]'), 'the whole table first');
      assert.ok(root.querySelector('.dm-right').textContent.includes(t('kontrollera.rule.duplicates')), 'the duplicates rule');
      /** @type {HTMLElement} */ (table.querySelectorAll('.dm-tr')[1]).click();
      await waitFor(() => root.querySelector('.dm-right [data-kontrollera-finding="kod"]'), 3000, 'the column kod in the inspector');
      const right = root.querySelector('.dm-right').textContent;
      assert.ok(right.includes(t('kontrollera.rule.empty')) && right.includes('33,3'), 'the rule and the share, 2 of 6 rows: ' + right);
      // The rows of a finding open in Bearbeta's table narrowed to them, and a value written in another way is named with the commoner one.
      const back = async (button, n) => {
        press(await waitFor(() => root.querySelector(`.dm-right [data-kontrollera-show="${button}"]`), 5000, button));
        await waitFor(() => shell.store.get().mode === 'bearbeta' && root.querySelectorAll('.dm-center dm-table .dm-tr').length === n, 8000, `${n} rows of ${button}`);
        assert.equal(root.querySelector('.dm-right [data-table-list]').value, '__selection', 'the selection is said');
        shell.activate('kontrollera'); await waitFor(() => root.querySelector('.dm-center [data-kontrollera-rules] .dm-tr'), 8000, 'back');
      };
      // The finding made a rule of (K2): tried at once, blank counted as the finding counts it, the column still chosen and nothing checked anew.
      const found = () => root.querySelector('.dm-right [data-kontrollera-finding="kod"]'); const mine = () => root.querySelector('.dm-center [data-kontrollera-own]'); const rules = D.require('data/rules'); const asked = root.querySelector('.dm-center [data-kontrollera-summary]');
      press(found().querySelector('[data-kontrollera-require]')); await waitFor(() => mine().getAttribute('data-kontrollera-own-broken') === '1', 8000, 'the rule, tried');
      assert.deepEqual((await rules.list(meta.id)).map((r) => [r.type, r.column]), [['notnull', 'kod']]); assert.ok(mine().textContent.includes(t('kontrollera.own.line', { rule: rules.describe({ type: 'notnull', column: 'kod' }), n: 2 })), 'two rows, as the finding says: ' + mine().textContent);
      await wait(600); assert.ok(found() && !found().querySelector('[data-kontrollera-require]'), 'kod is still chosen and not asked for twice'); assert.equal(root.querySelector('.dm-center [data-kontrollera-summary]'), asked, 'not checked anew');
      press(await waitFor(() => Array.from(document.querySelectorAll('.dm-toast button')).find((b) => b.textContent.trim() === t('common.undo')), 3000, 'Ångra')); await waitFor(() => mine().getAttribute('data-kontrollera-own-rules') === '0' && found().querySelector('[data-kontrollera-require]'), 8000, 'taken back'); assert.equal((await rules.list(meta.id)).length, 0);
      await back('empty', 2); assert.ok(!root.querySelector('.dm-right [data-kontrollera-require]'), 'not for the duplicates'); await back('duplicates', 1);
      /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center [data-kontrollera-rules] .dm-tr')[0]).click();
      const spelled = await waitFor(() => root.querySelector('.dm-right [data-kontrollera-spelled]'), 3000, 'the spellings');
      assert.ok(spelled.textContent.includes('” malmö”') && spelled.textContent.includes('”Malmö”'), spelled.textContent);
      await back('variants', 1);
      const again = root.querySelector('.dm-center [data-kontrollera-summary]');
      // The button runs the check again.
      press(root.querySelector('.dm-center [data-kontrollera-run]'));
      await waitFor(() => { const s = root.querySelector('.dm-center [data-kontrollera-summary]'); return s && s !== again; }, 8000, 'checked again');
      assert.equal(root.querySelector('.dm-center [data-kontrollera-summary]').getAttribute('data-kontrollera-duplicates'), '1');
      // The link #/kontrollera/<short name> chooses the dataset.
      shell.store.set({ selectedId: null });
      await shell.openRoute({ mode: 'kontrollera', object: meta.shortName });
      assert.equal(shell.store.get().selectedId, meta.id, 'the link chooses the dataset');
      return 'ok';
    } finally { if (meta) await datasets.remove(meta.id); stop(root); }
  });

  test('kontrollera: a large table waits for the button', async (assert) => {
    const { root, shell } = await startShell();
    let meta = null;
    try {
      const rows = [];
      for (let i = 0; i < 10000; i++) rows.push([i, i % 2 ? 'a' : 'b']);
      meta = await datasets.create({ name: 'Kontroll stor', columns: [{ name: 'nr', type: 'integer' }, { name: 'grupp', type: 'text' }], rows });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id && d.rowCount === 10000), 5000, 'dataset in store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('kontrollera');
      const waiting = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-waiting]'), 5000, 'the hint');
      assert.ok(waiting.textContent.includes(t('kontrollera.run')), 'tells about the button: ' + waiting.textContent);
      await wait(500);
      assert.ok(!root.querySelector('.dm-center [data-kontrollera-summary]'), 'not checked by itself');
      press(root.querySelector('.dm-center [data-kontrollera-run]'));
      const summary = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-summary]'), 15000, 'the summary');
      assert.equal(summary.getAttribute('data-kontrollera-rows'), '10000');
      assert.equal(summary.getAttribute('data-kontrollera-duplicates'), '0');
      assert.equal(summary.getAttribute('data-kontrollera-empty'), '0');
      return 'ok';
    } finally { if (meta) await datasets.remove(meta.id); stop(root); }
  });

  test('kontrollera: an IFC model shows its checks, the validation card and the version comparison, and a collection has none yet', async (assert) => {
    const { root, shell } = await startShell();
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    let model = null; let doc = null;
    try {
      model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kontroll modell');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'model in store');
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      const box = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-model]'), 8000, 'the model checks');
      assert.ok(root.querySelector('.dm-right [data-card="defects"]'), 'Brister in the inspector to begin with');
      const chooser = await D.require('tests/open-check').open(root, 'compare');
      assert.ok(chooser.closest('.dm-center') && chooser.querySelector('[data-compare-panel]') || chooser.matches('[data-compare-panel]'), 'the panel Jämför versioner, reused from Bearbeta, in the work area');
      await waitFor(() => root.querySelector('.dm-center [data-compare-with]') || root.querySelector('.dm-center [data-compare-none]'), 5000, 'the comparison loaded its choices');
      assert.ok(box.hidden && root.querySelector('.dm-right [data-check-about="compare"]'), 'the list gives way, and the inspector tells of the check');
      const valid = await D.require('tests/open-check').open(root, 'validation');
      assert.ok(valid.closest('.dm-right') && !box.hidden, 'the card Validera modellen, reused from Hantera, beside the list');
      assert.ok(valid.querySelector('[data-validation-local]') && valid.querySelector('[data-validation-ids]') && valid.querySelector('[data-validation-clash]'), 'the schema, IDS and clash checks reachable from the card');
      // The clash check opens here as a tool in place of the cards, with schema and IDS beside it, and goes back (B-143).
      press(valid.querySelector('[data-validation-clash]'));
      const checks = await waitFor(() => root.querySelector('.dm-center [data-model-checks] [data-clash-run]') && root.querySelector('.dm-center'), 8000, 'the clash check in Kontrollera');
      assert.equal(shell.store.get().mode, 'kontrollera', 'Kontrollera stays');
      assert.deepEqual(Array.from(checks.querySelectorAll('dm-tabs [role="tab"]')).map((x) => x.textContent.trim()), ['validate', 'ids', 'clash'].map((x) => t('model.tool.' + x)), 'the three checks');
      assert.ok(!root.querySelector('[data-kontrollera-model]'), 'the cards give way');
      press(await waitFor(() => root.querySelector('[data-model-checks-back]'), 3000, 'the way back'));
      await waitFor(() => root.querySelector('.dm-center [data-kontrollera-model]') && root.querySelector('.dm-right [data-card="validation"]'), 5000, 'the list again, at the same check');
      // The days of a permit are kept one by one, and the cards stay as they are while they are filled in.
      await datasets.updateMeta(model.id, { source: Object.assign({}, model.source, { permit: { format: 'dataspatium-permit-package/1', kind: 'permit', ok: true, ready: true, model: 'modell.ifc', received: '2026-12-01', files: [], extra: [] } }) });
      const day = /** @type {any} */ (await waitFor(() => D.require('tests/open-check').step(root, 'permit-review') && root.querySelector('.dm-right [data-permit-time="order"]'), 8000, 'the days of the permit'));
      const more = day.closest('details'); more.open = true;
      day.value = '2026-12-10'; day.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => { const d = shell.store.get().datasets.find((x) => x.id === model.id); return d && d.source.permit && d.source.permit.time && d.source.permit.time.order === '2026-12-10'; }, 8000, 'the day kept');
      await wait(300);
      assert.ok(day.isConnected && more.open, 'the same field, still open, once its day is kept');
      // Analysera keeps the other tools: a check asked of it opens here.
      shell.store.set({ openModelTool: { datasetId: model.id, tool: 'ids' } });
      shell.activate('analysera');
      await waitFor(() => shell.store.get().mode === 'kontrollera' && root.querySelector('.dm-center [data-model-checks] [data-ifc-ids-pick]'), 8000, 'IDS opened in Kontrollera');
      shell.activate('analysera');
      const tools = await waitFor(() => { const list = D.require('tests/open-check').offers(root); return list.includes('model:summary') ? list : null; }, 8000, 'the model tools in Analysera');
      assert.ok(!tools.includes('model:clash') && !tools.includes('model:validate'), tools.join(', '));
      // A document collection has the checks of its kind (F169 b).
      doc = await datasets.create({ name: 'Kontroll dokument', kind: 'document', columns: [{ name: 'text', type: 'text' }], rows: [['x']] });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === doc.id), 3000, 'document in store');
      shell.store.set({ selectedId: doc.id });
      shell.activate('kontrollera');
      await waitFor(() => root.querySelector('.dm-center [data-kontrollera-kind="document"]'), 5000, 'the checks of the document');
      return 'ok';
    } finally { for (const m of [model, doc]) if (m) await datasets.remove(m.id); stop(root); }
  }, 60000);
})();
