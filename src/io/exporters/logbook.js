// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's logbook as files (P-1999): Word, PDF and HTML (docgen/logbook-report), Excel with a sheet per list, CSV as a ZIP with a file per
 * list, and JSON. Every copy says which version of which model it was made of (`sourceOf`): the model is the logbook, a copy is never read back
 * into it. What is written is the logbook as the review let it leave (ui/share/logbook `cleaned`); nothing is sent anywhere.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/logbook', ['data/datasets', 'data/model', 'analysis/climate-declaration', 'analysis/schedule', 'analysis/logbook', 'platform/digest', 'io/spreadsheet-writer', 'ui/i18n'], (datasets, model, declaration, schedule, logbook, digest, spreadsheet, i18n) => {
    const t = i18n.t;
    /** The formats of the lists themselves; the linked container is made by the dialog, as it holds the model too. */
    const FORMATS = ['docx', 'pdf', 'html', 'xlsx', 'csv', 'json'];
    /** What each is saved as. */ const ENDINGS = { csv: 'zip' };
    /** What Excel takes: rows in a sheet, characters in a cell. */ const ROWS = 1048576; const CELL = 32767;

    /**
     * The model a logbook is made of: its file, version and schema, the project's GlobalId and the file's sum. @param {string} id
     * @returns {Promise<{file: string, version: string, saved: string, schema: string, guid: string, sum: string, sent: string}>} sent: the sum of the copy that went along, when the review changed it
     */
    async function sourceOf(id) {
      const [version, meta, file, open] = await Promise.all([declaration.versionOf(id), datasets.get(id), model.original(id), datasets.ensureOpen(id)]);
      const r = await open.engine.exec("select attribut from _entities where upper(typ) = 'IFCPROJECT' order by id limit 1"); const guid = r[0] ? schedule.argsOf(String(r[0].values[0][0] || ''))[0] : '';
      return { file: version.file, version: version.version, saved: version.saved ? i18n.formatDateTime(version.saved) : '', schema: String((meta && meta.model && meta.model.schema) || ''), guid: typeof guid === 'string' ? guid : '', sum: file ? await digest.sha256Hex(file.bytes) : '', sent: '' };
    }
    /** The lists by the names they have in the files, no two alike and none that Excel refuses. @param {any} L */
    function named(L) {
      const had = new Set();
      return logbook.tables(L).map((x) => {
        const label = t('logbook.table.' + x.id); const plain = label.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28); let name = plain;
        for (let n = 2; had.has(name.toLowerCase()); n++) name = `${plain} ${n}`;
        had.add(name.toLowerCase()); return Object.assign({ name }, x);
      });
    }
    const cell = (v) => (v === undefined ? null : typeof v === 'string' && v.length > CELL ? v.slice(0, CELL - 1) + '…' : v);
    /** @param {any} L */
    async function toXlsx(L) {
      const sheets = named(L); const big = sheets.find((x) => x.rows.length >= ROWS);
      if (big) throw new Error(t('export.err.xlsx.size', { rows: ROWS - 1, columns: 16384 }));
      return spreadsheet.write(sheets.map((x) => ({ name: x.name, rows: [x.columns.map((c) => c.name)].concat(x.rows.map((r) => r.map(cell))) })));
    }
    /** @param {any} L */
    async function toCsv(L) {
      const files = {}; const { csvOf } = D.require('io/export');
      for (const x of named(L)) files[x.name + '.csv'] = await csvOf(x.columns, x.rows);
      return D.require('platform/storage/zip').createZip(files);
    }
    /** @param {any} L analysis/logbook build, as the review let it leave @param {string} format one of FORMATS @returns {Promise<{blob: Blob, ending: string}>} */
    async function write(L, format) {
      if (!FORMATS.includes(format)) throw new Error(t('export.err.format', { format }));
      const blob = format === 'xlsx' ? await toXlsx(L) : format === 'csv' ? await toCsv(L) : format === 'json' ? new Blob([JSON.stringify(logbook.dataOf(L))], { type: 'application/json' }) : await D.require('docgen/logbook-report').toBlob(L, format);
      return { blob, ending: ENDINGS[format] || format };
    }
    return { FORMATS, sourceOf, write };
  });
})();
