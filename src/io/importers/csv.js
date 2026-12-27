// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Delimited text importer (CSV, TSV, TXT) built on PapaParse. Handles Swedish conventions: semicolon
 * delimiters, Windows-1252 encoding and decimal commas (the latter is resolved in data/types).
 * `preview()` reads the first 2 MB; `parse()` reads the whole file, a large one
 * in a worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /** What becomes of the rows Papa Parse gives, without the page: it runs in the worker of a large file too (inWorker). */
  function dataspatiumCsvRows() {
    /** Header heuristic: the first row is a header when it looks less numeric than the second. */
    function guessHeader(rows) {
      if (rows.length < 2) return true;
      const numeric = (v) => { const s = String(v === null || v === undefined ? '' : v).trim(); return s !== '' && /^[+-]?[\d.,  ]+$/.test(s) && /\d/.test(s); };
      const first = rows[0].filter(numeric).length;
      const second = rows[1].filter(numeric).length;
      // Statistics often have a column per year: words and different years, over numbers that are not all years, are names.
      const isYear = (v) => /^(1[5-9]|20|21)\d\d$/.test(String(v).trim());
      const years = rows[0].filter(numeric).map((v) => String(v).trim());
      if (years.length && first < rows[0].length && years.every(isYear) && new Set(years).size === years.length && !(second && rows[1].filter(numeric).every(isYear))) return true;
      return first === 0 || first < second;
    }

    /** The apostrophe the app's own CSV puts before a text a spreadsheet would run (io/export csvSafe) taken off again. */
    const bare = (v) => (typeof v === 'string' && v.charCodeAt(0) === 39 && /^'+[=+\-@\t\r]/.test(v) ? v.slice(1) : v);
    /** The rows as the parser gave them, but for that apostrophe and, unless asked for, rows without a value. */
    function cleaned(rows, options = {}) {
      if (options.exact) return rows;
      return rows.filter((r) => !(r.length === 1 && String(r[0]).trim() === '')).map((r) => (r.some((v) => bare(v) !== v) ? r.map(bare) : r));
    }
    function normalise(rows, width) {
      return rows.map((r) => (r.length === width ? r : (r.length > width ? r.slice(0, width) : r.concat(new Array(width - r.length).fill('')))));
    }

    /** The table of what the parser gave: its header and its rows, each as wide as the header. */
    function split(parsed, header, options) {
      const rows = cleaned(parsed.data, options);
      const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
      const columns = header && rows.length ? rows[0].map((c) => String(c === null || c === undefined ? '' : c)) : Array.from({ length: width }, (_, i) => `kolumn_${i + 1}`);
      const dataRows = normalise(header ? rows.slice(1) : rows, columns.length);
      return { columns, dataRows };
    }

    /**
     * A whole text read. @param {any} Papa @param {string} text
     * @param {{delimiter?: string, header?: boolean, exact?: boolean, guess: string[]}} options @returns {{columns: string[], dataRows: any[][], delimiter: string, header: boolean}}
     */
    function whole(Papa, text, options) {
      const parsed = Papa.parse(text, {
        delimiter: options.delimiter && options.delimiter !== 'auto' ? options.delimiter : '',
        delimitersToGuess: options.guess, skipEmptyLines: options.exact ? false : 'greedy',
      });
      // The line end that closes the last row is no row.
      if (options.exact && parsed.data.length && parsed.data[parsed.data.length - 1].join('') === '' && /[\r\n]$/.test(text)) parsed.data.pop();
      const header = options.header === undefined ? guessHeader(parsed.data) : !!options.header;
      return Object.assign(split(parsed, header, options), { delimiter: parsed.meta.delimiter, header });
    }
    /** The letters read at a time by `pieces`. */
    const PIECE = 1024 * 1024;
    /**
     * The same as `whole`, a piece of the text at a time: first what is known of the table, then its rows as they are read. A text whose
     * width shows only in its last row (no header), or that is kept exactly, is read whole. @param {any} Papa @param {string} text @param {any} options as for `whole`
     * @returns {Generator<{head?: {columns: string[], delimiter: string, header: boolean}, rows?: any[][]}, void, any>}
     */
    function* pieces(Papa, text, options) {
      const first = options.exact || options.header === false ? null : Papa.parse(text, { delimiter: options.delimiter && options.delimiter !== 'auto' ? options.delimiter : '', delimitersToGuess: options.guess, skipEmptyLines: 'greedy', preview: 100 });
      if (!first || first.data.length < 2 || !(options.header === undefined ? guessHeader(first.data) : options.header)) {
        const got = whole(Papa, text, options); yield { head: { columns: got.columns, delimiter: got.delimiter, header: got.header } }; yield { rows: got.dataRows }; return;
      }
      const { delimiter, linebreak } = first.meta; const parser = new Papa.Parser({ delimiter, newline: linebreak }); let columns = null;
      for (let at = text.charCodeAt(0) === 0xfeff ? 1 : 0, size = PIECE; at < text.length;) {
        // The last row of a piece may go on in the next: it is left for it. A piece within one long value is read again, twice as long.
        const last = at + size >= text.length; const got = parser.parse(text.slice(at, at + size), 0, !last);
        if (last) at = text.length; else if (got.meta.cursor) { at += got.meta.cursor; size = PIECE; } else size *= 2;
        let rows = cleaned(got.data.filter((r) => r.join('').trim() !== '')); if (!rows.length) continue;
        if (!columns) { columns = rows[0].map((c) => String(c === null || c === undefined ? '' : c)); rows = rows.slice(1); yield { head: { columns, delimiter, header: true } }; }
        yield { rows: normalise(rows, columns.length) };
      }
    }
    return { guessHeader, cleaned, normalise, split, whole, pieces };
  }
  /**
   * The worker of a large file: its bytes in, the header out, and then the rows as they are read, in portions that the page takes in without
   * a stop. No more than `ahead` of them wait for the page at a time.
   */
  function dataspatiumCsvWorker(rows, Papa) {
    let out = 0; let go = /** @type {(() => void)|null} */ (null);
    self.onmessage = async (ev) => {
      const m = ev.data || {}; if (m.took) { out--; if (go) { const f = go; go = null; f(); } return; }
      const { bytes, encoding, options, cells, ahead } = m; if (!bytes) return;
      try {
        let step = 1;
        for (const x of rows.pieces(Papa, new TextDecoder(encoding).decode(bytes), options)) {
          if (x.head) { step = Math.max(1, Math.floor(cells / Math.max(1, x.head.columns.length))); self.postMessage({ head: x.head }); }
          for (let i = 0; x.rows && i < x.rows.length; i += step) {
            while (out >= ahead) await new Promise((resolve) => { go = () => resolve(undefined); });
            out++; self.postMessage({ rows: x.rows.slice(i, i + step) });
          }
        }
        self.postMessage({ done: true });
      } catch (err) { self.postMessage({ error: String((err && err.message) || err) }); }
    };
  }
  D.define('io/importers/csv', ['data/encoding'], (encoding) => {
    const EXT = /\.(csv|tsv|txt|tab|dat)$/i;
    const GUESS = [';', ',', '\t', '|'];
    const DELIMITERS = [
      { value: 'auto', key: 'import.delimiter.auto' },
      { value: ';', key: 'import.delimiter.semicolon' },
      { value: ',', key: 'import.delimiter.comma' },
      { value: '\t', key: 'import.delimiter.tab' },
      { value: '|', key: 'import.delimiter.pipe' },
    ];

    async function papa() {
      await D.assets.loadVendorScript('vendor/papaparse/papaparse.min.js');
      return /** @type {any} */ (globalThis).Papa;
    }

    /** @param {File} file */
    function detect(file) { return EXT.test(file.name) || /^text\/(csv|plain|tab-separated-values)/.test(file.type || ''); }

    const { guessHeader, cleaned, normalise, split, whole } = dataspatiumCsvRows();
    /** Files larger than this (bytes) are read in a worker: Papa Parse takes some 50 ms a megabyte, and holds the page meanwhile (P-3157). */
    const limits = { page: 512 * 1024 };

    /**
     * @param {File} file
     * @param {{encoding?: string, delimiter?: string, header?: boolean, previewRows?: number}} [options]
     */
    async function preview(file, options = {}) {
      const Papa = await papa();
      const read = await encoding.readText(file, { encoding: options.encoding, maxBytes: 2 * 1024 * 1024 });
      const parsed = Papa.parse(read.text, {
        delimiter: options.delimiter && options.delimiter !== 'auto' ? options.delimiter : '',
        delimitersToGuess: GUESS, skipEmptyLines: 'greedy', preview: (options.previewRows || 100) + 1,
      });
      const header = options.header === undefined ? guessHeader(parsed.data) : !!options.header;
      const { columns, dataRows } = split(parsed, header);
      return {
        kind: 'csv', columns, dataRows: dataRows.slice(0, options.previewRows || 100), header,
        encoding: read.encoding, encodingDetected: read.detected, delimiter: parsed.meta.delimiter, truncated: read.truncated,
        errors: parsed.errors.slice(0, 5),
      };
    }

    /**
     * @param {File} file
     * @param {{encoding?: string, delimiter?: string, header?: boolean, exact?: boolean}} options `exact`: every row and text as
     *   written, for a file whose own description says how it is (io/datapackage)
     * @param {{begin: (columns: string[], rows: any[][], meta: any) => void, more: () => void}} [beside] told of the table while a large file is
     *   still read: `begin` with its first rows, in the list that grows and that the answer has, and `more` when there are more
     * @returns {Promise<{columns: string[], rows: any[][], meta: any}>}
     */
    async function parse(file, options, beside) {
      const Papa = await papa();
      if (file.size > limits.page) {
        try { return await inWorker(file, options, beside); } catch (err) { D.log('csv', 'the worker', err); }
      }
      const read = await encoding.readText(file, { encoding: options.encoding });
      const { columns, dataRows, delimiter, header } = whole(Papa, read.text, Object.assign({ guess: GUESS }, options));
      return { columns, rows: dataRows, meta: { format: 'csv', encoding: read.encoding, delimiter, header } };
    }

    /** The most values taken from the worker at once: a few milliseconds of the page's time. */
    const CELLS = 40000;
    /** The most portions on their way from the worker at once: more would only be held twice. */
    const AHEAD = 4;
    /** `parse` in a worker, with the same answer. @param {File} file @param {any} options @param {any} [beside] */
    async function inWorker(file, options, beside) {
      const factory = await D.assets.vendorFactory('vendor/papaparse/papaparse.min.js'); const buffer = await file.arrayBuffer(); const used = options.encoding || encoding.detect(new Uint8Array(buffer)).encoding;
      const source = `const Papa = (${factory})();\n(${dataspatiumCsvWorker.toString()})((${dataspatiumCsvRows.toString()})(), Papa);`;
      const worker = D.workers.create({ namespace: 'csv', source, name: 'csv', net: 'none' }); const rows = /** @type {any[][]} */ ([]); let head = /** @type {any} */ (null); let begun = false;
      const metaOf = () => ({ format: 'csv', encoding: used, delimiter: head.delimiter, header: head.header });
      try {
        await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const m = ev.data || {};
            if (m.rows) { for (const r of m.rows) rows.push(r); worker.postMessage({ took: true }); if (beside && rows.length) { if (begun) beside.more(); else { begun = true; beside.begin(head.columns, rows, metaOf()); } } } else if (m.head) head = m.head; else if (m.done) resolve(undefined); else if (m.error) reject(new Error(m.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'worker')));
          worker.postMessage({ bytes: buffer, encoding: used, cells: CELLS, ahead: AHEAD, options: { delimiter: options.delimiter, header: options.header, exact: options.exact, guess: GUESS } }, [buffer]);
        });
        return { columns: head.columns, rows, meta: metaOf() };
      } finally { worker.terminate(); }
    }

    /**
     * Stream a large file in chunks (PapaParse reads the File slice by slice with FileReader), so the
     * whole text never sits in memory. `onChunk(rows, info)` is awaited per chunk (backpressure via
     * pause/resume); info = {columns, total}. The encoding is detected from the first bytes unless given.
     * Resolves {columns, meta, rows: total rows}.
     * @param {File} file
     * @param {{encoding?: string, delimiter?: string, header?: boolean, chunkSize?: number}} options
     * @param {(rows: any[][], info: {columns: string[], total: number}) => any} onChunk
     */
    async function parseStream(file, options, onChunk) {
      const Papa = await papa();
      const delimiter = options.delimiter && options.delimiter !== 'auto' ? options.delimiter : '';
      const head = await encoding.readText(file, { encoding: options.encoding, maxBytes: 256 * 1024 });
      const header = options.header === undefined ? guessHeader(Papa.parse(head.text, { delimiter, delimitersToGuess: GUESS, skipEmptyLines: 'greedy', preview: 3 }).data) : !!options.header;
      // Line endings are decided from the sample, so that the guess does not depend on what the first chunk happens to hold.
      const newline = /\r\n/.test(head.text) ? '\r\n' : (/\r/.test(head.text) ? '\r' : '\n');
      let columns = null; let total = 0; let used = ''; let failed = null; let pending = Promise.resolve();
      await new Promise((resolve, reject) => {
        Papa.parse(file, {
          delimiter, delimitersToGuess: GUESS, skipEmptyLines: 'greedy', encoding: head.encoding, newline,
          // Small chunks keep each main-thread parse well under 50 ms; the engine inserts while the next chunk is read.
          chunkSize: options.chunkSize || 512 * 1024,
          chunk: (results, parser) => {
            used = results.meta.delimiter || used;
            let rows = cleaned(results.data);
            if (!columns) {
              if (!rows.length) return; // no complete line yet (tiny chunk or a very long header): wait for the next chunk
              if (typeof rows[0][0] === 'string') rows[0][0] = rows[0][0].replace(/^﻿/, '');
              const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
              columns = header && rows.length ? rows[0].map((c) => String(c === null || c === undefined ? '' : c)) : Array.from({ length: width }, (_, i) => `kolumn_${i + 1}`);
              if (header) rows = rows.slice(1);
            }
            rows = normalise(rows, columns.length);
            total += rows.length;
            parser.pause();
            // A timer between parsing and typing the rows splits the work into two tasks, so the page stays responsive.
            pending = new Promise((r) => setTimeout(r, 0)).then(() => onChunk(rows, { columns, total })).then(() => parser.resume(), (err) => { failed = err; parser.abort(); });
          },
          complete: () => resolve(undefined),
          error: (err) => reject(err instanceof Error ? err : new Error(String(err && err.message || err))),
        });
      });
      await pending;
      if (failed) throw failed;
      return { columns: columns || [], meta: { format: 'csv', encoding: head.encoding, delimiter: used, header, streamed: true }, rows: total };
    }

    /** Parse pasted text (tab- or delimiter-separated). */
    async function parseText(text, options = {}) {
      const Papa = await papa();
      const parsed = Papa.parse(text.replace(/^﻿/, ''), { delimiter: options.delimiter && options.delimiter !== 'auto' ? options.delimiter : '', delimitersToGuess: ['\t', ';', ',', '|'], skipEmptyLines: 'greedy' });
      const header = options.header === undefined ? guessHeader(parsed.data) : !!options.header;
      const { columns, dataRows } = split(parsed, header);
      return { columns, rows: dataRows, meta: { format: 'text', delimiter: parsed.meta.delimiter, header } };
    }

    return { id: 'csv', detect, preview, parse, parseStream, parseText, DELIMITERS, guessHeader, limits };
  });
})();
