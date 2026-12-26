// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * From a file to an answer (P-2397): one press takes a table or a model in as the preview shows it, how it is read lies folded, and
 * Vad vill du göra? leads on to what it was brought in for. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');

  /** A person takes a file in, and gets the drop zone back for the next. */
  async function taken(p, file, part) {
    const { waitFor } = D.require('tests/person'); await p.mode('inhamta');
    if (!p.see('.dm-center dm-dropzone')) await p.press(() => p.named(t('import.another'))() || p.see('.dm-left [data-source="file"]'), 'the drop zone');
    (await p.until('.dm-center dm-dropzone', 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
    const go = await waitFor(() => { const b = p.named(t('common.import'))(); return b && !b.querySelector('button').disabled ? b : null; }, 60000, 'Importera at once'); if (part) await part();
    const before = new Set(p.shell.store.get().datasets.map((/** @type {any} */ d) => d.id)); go.querySelector('button').click();
    await p.until('.dm-center .dm-success [data-ways-on]', 'the ways on', 60000);
    return waitFor(() => p.shell.store.get().datasets.find((/** @type {any} */ d) => !before.has(d.id)), 8000, 'the dataset');
  }
  const ways = (/** @type {any} */ p) => p.all('.dm-center [data-way-on]').map((/** @type {any} */ b) => b.getAttribute('data-way-on'));

  test('import ways: a table comes in with one press, and leads on to adding up, a chart and another list (P-2397)', async (assert) => {
    const person = D.require('tests/person'); const { waitFor } = person; const p = await person.start(); const made = [];
    const csv = () => new File(['ort;kronor\nLund;1\nLund;2\nUmeå;3\n'], 'kassa.csv', { type: 'text/csv' });
    const dialog = () => /** @type {any} */ (document.querySelector('dialog[open]'));
    try {
      made.push((await taken(p, csv(), async () => {
        const how = p.see('.dm-center [data-import-how]'); assert.ok(!how.open && how.querySelector('summary').textContent === t('import.how'), 'folded');
        assert.ok(how.querySelector(`dm-select[label="${t('import.delimiter')}"]`) && how.querySelector('[data-import-columns]'), 'with what changes the reading');
        assert.equal(p.all('.dm-center dm-button[variant="primary"]').length, 1, 'one thing to press');
        // Between two open side panels the middle is narrow in a wide window too: Importera stays within its column.
        const box = p.see('.dm-center .dm-two-col-box'); box.style.width = '440px'; const press = p.see('.dm-center dm-button[variant="primary"] button').getBoundingClientRect(); const table = box.querySelector('.dm-table-wrap').getBoundingClientRect(); box.style.width = '';
        assert.ok(press.right <= table.left || press.bottom <= table.top, `Importera ends at ${Math.round(press.right)}, ${Math.round(press.bottom)}, the preview begins at ${Math.round(table.left)}, ${Math.round(table.top)}`);
      })).id);
      assert.deepEqual(ways(p), ['look', 'sum', 'chart', 'join']); assert.equal(p.all('.dm-center dm-button[variant="primary"]').length, 1); assert.equal(p.see('.dm-center [data-way-on="look"]').textContent.trim(), t('import.then.table'));
      await p.press('.dm-center [data-way-on="sum"]'); await waitFor(() => dialog() && dialog().textContent.includes(t('op.aggregate')), 20000, 'Räkna ihop'); assert.equal(p.shell.store.get().mode, 'bearbeta'); dialog().close();
      made.push((await taken(p, csv())).id);
      // A choice of the reading and Importera in the same moment: the file is read with the choice, not as it was shown before.
      const once = await taken(p, csv(), async () => { const x = p.see(`.dm-center [data-import-how] dm-select[label="${t('import.delimiter')}"]`); x.value = ','; x.dispatchEvent(new Event('change', { bubbles: true })); });
      made.push(once.id); assert.deepEqual((await D.require('data/datasets').columns(once.id)).map((/** @type {any} */ c) => c.label), ['ort;kronor'], 'one column with the comma');
      made.push((await taken(p, csv())).id);
      await p.press('.dm-center [data-way-on="chart"]'); await waitFor(() => p.shell.store.get().mode === 'visualisera' && dialog(), 30000, 'the charts to choose among'); assert.equal(p.shell.store.get().openNewChart, null, 'asked once'); dialog().close();
    } finally { if (dialog()) dialog().close(); await p.leave(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('import ways: a model leads on to looking, measuring and a drawing (P-2397)', async (assert) => {
    const person = D.require('tests/person'); const { waitFor } = person; const p = await person.start(); let id = '';
    try {
      id = (await taken(p, D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }))).id;
      assert.deepEqual(ways(p), ['look', 'measure', 'drawing']);
      await p.press('.dm-center [data-way-on="measure"]'); await waitFor(() => p.see('[data-model-tool="measure"][pressed="true"]'), 60000, 'the measuring tool'); assert.equal(p.shell.store.get().mode, 'bearbeta');
    } finally { await p.leave(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
