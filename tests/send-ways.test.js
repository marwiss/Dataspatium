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
      const shown = () => p.root.querySelector('.dm-center [data-share-part]').getAttribute('data-share-part'); const more = () => p.root.querySelector('[data-share-more]'); const own = () => Array.from(p.root.querySelectorAll('[data-share-to]'), (x) => x.getAttribute('data-share-to'));
      assert.ok(card && !p.root.querySelector('.dm-center > dm-tabs'), 'no tabs beside the question'); assert.deepEqual(own().slice(0, 4).concat(more().items().map((/** @type {any} */ x) => x.id)).sort(), D.require('ui/modes/dela').TABS.slice().sort(), 'every part, once');
      for (const to of ['publish', 'cde', 'paket']) {
        /** @type {HTMLElement} */ (p.root.querySelector(`[data-share-to="${to}"] button`)).click();
        await waitFor(() => shown() === to, 5000, to);
        assert.equal(Array.from(p.root.querySelectorAll('[data-share-to]')).filter((x) => x.getAttribute('pressed') === 'true').map((x) => x.getAttribute('data-share-to')).join(), to, 'the one shown is pressed in');
      }
      // One of the rest has a button of its own from then on, and Dela begins with the one used last (X5).
      more().items().find((/** @type {any} */ x) => x.id === 'github').onSelect(); await waitFor(() => shown() === 'github', 5000, 'github'); assert.deepEqual(own(), ['publish', 'paket', 'devices', 'cde', 'github']); assert.ok(p.root.querySelector('[data-share-to="github"]').contains(document.activeElement), 'the focus on it');
      /** @type {HTMLElement} */ (p.root.querySelector('[data-share-to="publish"] button')).click(); await waitFor(() => shown() === 'publish', 5000, 'publish'); assert.ok(own().includes('github'), 'still one press away'); assert.deepEqual(JSON.parse(localStorage.getItem('dataspatium.dela.last') || '{}'), { tab: 'publish', other: 'github' }, 'kept for the next time');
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
