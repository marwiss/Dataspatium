// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Word files, and those in OpenDocument and RTF (P-1727), of a dataset that goes to outsiders (P-1708): its originals and the attachments of a model's control plan and of its diary. `look` tells
 * what a cleaned copy of each leaves behind (docgen/word-clean) and which files cannot be cleaned, `apply` puts the cleaned copies in the
 * dataset's copy, where a file that cannot be cleaned is left out, and `cleaned` does the same with files in hand. The dataset itself is
 * never changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/word-files', ['docgen/word-clean', 'data/dataset-files'], (wordClean, datasetFiles) => {
    /** The most that is looked through before the person is asked; the rest are cleaned all the same when the copy is made. */
    const MOST = { files: 40, bytes: 80 * 1024 * 1024 };
    const NAME = /\.(?:docx?|docm|dotx?|dotm|odt|ott|fodt|odm|rtf)$/i;
    /** @param {string} name @returns {boolean} */
    const isWord = (name) => NAME.test(name);
    const bytesOf = (raw) => (raw instanceof Uint8Array ? raw : new Uint8Array(raw));
    /** The column with a file's name, where it is not `name`. */ const NAMED = { _logbook_files: 'namn' };
    /** The tables that hold files, those that are there. @param {any} engine @returns {Promise<Array<{table: string, sized: boolean, rows: any[][]}>>} */
    async function places(engine) {
      const out = []; const there = await engine.exec("select name from sqlite_master where type = 'table' and name in ('_files', '_control_files', '_logbook_files')");
      for (const [table] of there[0] ? there[0].values : []) {
        const sized = table === '_files'; const where = sized ? `kind in (${datasetFiles.ORIGINAL_KINDS.map((k) => `'${k}'`).join(', ')})` : 'bytes is not null';
        const r = await engine.exec(`select rowid, ${NAMED[table] || 'name'}, length(bytes) from ${table} where ${where} order by 2`); out.push({ table, sized, rows: (r[0] ? r[0].values : []).filter((x) => isWord(String(x[1]))) });
      }
      return out;
    }
    const readRow = async (engine, table, rowid) => { const r = await engine.exec(`select bytes from ${table} where rowid = ?`, [rowid]); const raw = r[0] && r[0].values[0] && r[0].values[0][0]; return raw ? bytesOf(raw) : new Uint8Array(0); };
    /**
     * Files one by one: what a cleaned copy leaves behind. @param {Array<{name: string, size: number, read: () => Promise<Uint8Array>}>} files
     * @returns {Promise<{n: number, files: Array<{name: string, stop: string, what: string, still: string}>, unread: number}|null>} files: those with something to tell; null when there is nothing to tell of any
     */
    async function lookAll(files) {
      const out = { n: files.length, files: /** @type {any[]} */ ([]), unread: 0 }; let size = 0; let n = 0;
      for (const f of files) {
        if (n >= MOST.files || size + f.size > MOST.bytes) { out.unread++; continue; }
        n++; size += f.size; const got = await wordClean.clean(await f.read()); const what = wordClean.listWords(got); const still = wordClean.still(got);
        if (got.stop || what || still) out.files.push({ name: f.name, stop: got.stop, what, still });
      }
      return out.files.length || out.unread ? out : null;
    }
    /** The dataset's own. @param {any} engine */
    async function look(engine) {
      const list = []; for (const p of await places(engine)) for (const [rowid, name, size] of p.rows) list.push({ name: String(name), size: Number(size) || 0, read: () => readRow(engine, p.table, rowid) });
      return lookAll(list);
    }
    /** The cleaned copies in place of the files. @param {any} engine of the copy @returns {Promise<string[]>} the names of those left out */
    async function apply(engine) {
      const left = [];
      for (const p of await places(engine)) for (const [rowid, name] of p.rows) {
        const got = await wordClean.clean(await readRow(engine, p.table, rowid));
        if (!got.bytes) { left.push(String(name)); await engine.run(`delete from ${p.table} where rowid = ?`, [rowid]); continue; }
        await engine.run(p.sized ? `update ${p.table} set bytes = ?, size = ? where rowid = ?` : `update ${p.table} set bytes = ? where rowid = ?`, p.sized ? [got.bytes, got.bytes.byteLength, rowid] : [got.bytes, rowid]);
      }
      return left;
    }
    /** Files in hand, with the Word files cleaned and those that cannot be left out. @template {{name?: string, bytes: Uint8Array}} T @param {T[]} files @returns {Promise<T[]>} */
    async function cleaned(files) {
      const out = []; for (const f of files) { if (!f.bytes || !isWord(String(f.name || ''))) { out.push(f); continue; } const got = await wordClean.clean(f.bytes); if (got.bytes) out.push(Object.assign({}, f, { bytes: got.bytes })); }
      return out;
    }
    return { MOST, isWord, look, lookAll, apply, cleaned };
  });
})();
