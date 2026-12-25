// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Excel and OpenDocument workbooks written by SheetJS in a worker (P-440): a workbook of tens of thousands of rows held the page
 * for seconds. The library is one classic script around one function, whose own text is the worker's source, so nothing is shipped
 * twice; the rows go over a few thousand cells at a time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumSpreadsheetWorker() {
    /** @type {any} */ const X = /** @type {any} */ (self).DM_XLSX;
    /** @type {Array<{name: string, rows: any[][]}>} */ const sheets = [];
    self.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.sheet) { sheets.push({ name: m.sheet, rows: [] }); return; }
      if (m.rows) { for (const r of m.rows) sheets[sheets.length - 1].rows.push(r); return; }
      try {
        const book = X.utils.book_new();
        // The library writes a control character into OpenDocument's XML as it is, and the file could not be opened.
        if (m.bookType === 'ods') for (const s of sheets) for (const r of s.rows) for (let i = 0; i < r.length; i++) if (typeof r[i] === 'string') r[i] = r[i].replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
        for (const s of sheets) X.utils.book_append_sheet(book, X.utils.aoa_to_sheet(s.rows, { cellDates: true }), s.name);
        const out = X.write(book, { bookType: m.bookType, type: 'array', cellDates: true });
        const bytes = out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;
        /** @type {any} */ (self).postMessage({ ok: true, bytes }, [bytes]);
      } catch (err) { self.postMessage({ ok: false, error: String((err && /** @type {any} */ (err).message) || err) }); }
    };
  }

  D.define('io/spreadsheet-writer', ['platform/turns'], (turns) => {
    const TYPES = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ods: 'application/vnd.oasis.opendocument.spreadsheet' };
    const CELLS = 30000;
    /**
     * @param {Array<{name: string, rows: any[][], cellOf?: (v: any, column: number) => any}>} sheets the head as the first row;
     *   `cellOf` makes a cell of a value of the rows below it (never named valueOf: every object has one) @param {'xlsx'|'ods'} [bookType]
     * @returns {Promise<Blob>}
     */
    async function write(sheets, bookType = 'xlsx') {
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js');
      const library = /** @type {any} */ (globalThis).make_xlsx_lib;
      const source = 'self.DM_XLSX={};\n' + library.toString() + '\n;' + library.name + '(self.DM_XLSX);\n' + D.workers.functionSource(dataspatiumSpreadsheetWorker);
      const worker = D.workers.create({ namespace: 'spreadsheet', source, name: 'spreadsheet', net: 'none' });
      try {
        const done = new Promise((resolve, reject) => {
          worker.onmessage = (ev) => { const m = ev.data || {}; if (m.ok) resolve(m.bytes); else if (m.ok === false) reject(new Error(m.error)); };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'spreadsheet')));
        });
        done.catch(() => {});
        for (const s of sheets) {
          worker.postMessage({ sheet: s.name });
          const size = Math.max(1, Math.floor(CELLS / Math.max(1, (s.rows[0] || []).length)));
          for (let i = 0; i < s.rows.length; i += size) {
            const part = s.rows.slice(i, i + size); const of = s.cellOf;
            worker.postMessage({ rows: of ? part.map((r, n) => (i + n ? r.map((v, c) => of(v, c)) : r)) : part });
            await turns.next();
          }
        }
        worker.postMessage({ bookType });
        return new Blob([await done], { type: TYPES[bookType] });
      } finally { worker.terminate(); }
    }
    return { write };
  });
})();
