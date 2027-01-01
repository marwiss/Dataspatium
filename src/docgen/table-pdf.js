// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A dataset's table as a PDF to read or print (P-2399): its name, how many rows it has and the table, with the numbers written as the
 * person's language has them and the page lying when the columns are many. A paper holds so much and no more: the first rows and
 * columns, and what is left out is said on the page and beside the file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/table-pdf', ['data/datasets', 'ui/i18n'], (datasets, i18n) => {
    const { t } = i18n;
    /** What the pages hold: a table wider than this cannot be read on an A4, and a longer one is a file for a spreadsheet. */
    const ROWS = 2000; const COLUMNS = 14; const STANDING = 6; const CELL = 200;
    /** @param {any} v @param {any} col */
    function textOf(v, col) {
      if (v === null || v === undefined) return '';
      if (col.type === 'boolean' || typeof v === 'boolean') return t(v ? 'common.yes' : 'common.no');
      // A year or a number that names something is written without spaces between its thousands.
      if (typeof v === 'number') return i18n.formatNumber(v, { useGrouping: !Number.isInteger(v) || Math.abs(v) >= 10000, maximumFractionDigits: 6 });
      const s = String(v); return s.length > CELL ? s.slice(0, CELL - 1) + '…' : s;
    }
    /** What the pages leave out, in words. @param {number} rows @param {number} columns @returns {string} */
    const leftOut = (rows, columns) => [rows > ROWS ? t('export.pdf.rows', { n: i18n.formatNumber(ROWS), all: i18n.formatNumber(rows) }) : '', columns > COLUMNS ? t('export.pdf.columns', { n: COLUMNS, all: i18n.formatNumber(columns) }) : ''].filter(Boolean).join(' ');
    /** @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function make(id) {
      const meta = await datasets.get(id); const all = await datasets.columns(id); const rows = await datasets.allRows(id);
      const cols = all.slice(0, COLUMNS); const some = rows.slice(0, ROWS); const name = meta ? meta.name : '';
      const note = leftOut(rows.length, all.length);
      const para = (/** @type {string} */ text) => ({ type: 'paragraph', runs: [{ text }] });
      const ast = { blocks: [{ type: 'heading', level: 1, runs: [{ text: name }] }, para(t('export.pdf.count', { n: rows.length === 1 ? 1 : i18n.formatNumber(rows.length) })), note ? para(note) : null,
        { type: 'table', caption: '', columns: cols.map((c) => String(c.label || c.name)), rows: some.map((r) => cols.map((c, i) => textOf(r[i], c))), numeric: cols.map((c) => c.type === 'number' || c.type === 'integer') }].filter(Boolean) };
      return { blob: await D.require('docgen/builders-office').toPdf(ast, { title: name, landscape: cols.length > STANDING }), note };
    }
    return { make, leftOut, ROWS, COLUMNS };
  });
})();
