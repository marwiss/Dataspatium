// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela begins with whom it is for, over the tabs, which keep their order; Exportera writes a table as a PDF, whole or as much as a
 * paper holds, with what is left out said (P-2399).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');

  test('dela: whom it is for leads to the tab that sends it there, and the tabs keep their order (P-2399)', async (assert) => {
    const person = D.require('tests/person'); const { waitFor } = person; const p = await person.start();
    try {
      await p.shell.activate('dela');
      const card = await waitFor(() => p.root.querySelector('.dm-center [data-share-who]'), 10000, 'the question');
      const tabs = () => /** @type {any} */ (p.root.querySelector('.dm-center dm-tabs'));
      assert.ok(card.compareDocumentPosition(tabs()) & Node.DOCUMENT_POSITION_FOLLOWING, 'over the tabs');
      assert.deepEqual(tabs().tabs.map((/** @type {any} */ x) => x.id), ['paket', 'github', 'devices', 'share', 'publish', 'cde', 'issues', 'receive']);
      for (const to of ['publish', 'cde', 'paket']) {
        /** @type {HTMLElement} */ (p.root.querySelector(`[data-share-to="${to}"] button`)).click();
        await waitFor(() => tabs().active === to, 5000, to);
        assert.equal(Array.from(p.root.querySelectorAll('[data-share-to]')).filter((x) => x.getAttribute('pressed') === 'true').map((x) => x.getAttribute('data-share-to')).join(), to, 'the one shown is pressed in');
      }
    } finally { await p.leave(); }
  }, 60000);

  test('export: a table as a PDF, whole or its first rows, which is said (P-2399)', async (assert) => {
    const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const exporter = D.require('io/export');
    /** @type {string[]} */ const made = [];
    const table = async (/** @type {number} */ n) => { const ds = await importer.run(new File(['ort;antal;kyrka\n' + Array.from({ length: n }, (_x, i) => `Ort ${i};${i};Å kyrka`).join('\n') + '\n'], `orter${n}.csv`, { type: 'text/csv' }), {}, null, `Orter ${n}`); made.push(ds.id); return ds; };
    try {
      const few = await exporter.exportDataset((await table(3)).id, 'pdf');
      assert.equal(few.filename, 'Orter 3.pdf'); assert.equal((await few.blob.slice(0, 5).text()), '%PDF-'); assert.equal(/** @type {any} */ (few).note, '');
      const rows = D.require('docgen/table-pdf').ROWS; const many = await exporter.exportDataset((await table(rows + 5)).id, 'pdf'); const { formatNumber } = D.require('ui/i18n');
      assert.equal(/** @type {any} */ (many).note, t('export.pdf.rows', { n: formatNumber(rows), all: formatNumber(rows + 5) }));
      assert.ok(many.blob.size > few.blob.size);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
