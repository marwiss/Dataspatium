// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The files attached to events of the building's diary (P-2001), kept beside the model in its own SQLite file (`_logbook_files`), as an IFC file
 * cannot hold them. The event's IfcDocumentInformation names one by its sum (`sha256:<sum>`), the key here. A photo is kept without where, when
 * and with what it was taken (data/exif), and the sum is that of the file as it is kept. An undo of the model keeps them (data/datasets
 * KEPT_TABLES), and the review before sharing names them (data/share-scan).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/log-files', ['data/datasets', 'data/exif', 'platform/digest'], (datasets, exif, digest) => {
    const TABLE = '_logbook_files';
    /** The most a file may hold. */ const MOST = 50 * 1024 * 1024;
    const rowsOf = (res) => (res[0] ? res[0].values : []);
    const there = async (handle) => rowsOf(await handle.engine.exec("select 1 from sqlite_master where type = 'table' and name = ?", [TABLE])).length > 0;
    /** @typedef {{sum: string, name: string, type: string, size: number}} LogFile */
    /** @param {any[]} r @returns {LogFile} */ const fileOf = (r) => ({ sum: String(r[0]), name: String(r[1]), type: String(r[2] || ''), size: Number(r[3]) || 0 });
    /** One change after the other. @type {Promise<any>} */ let turn = Promise.resolve();
    function inTurn(fn) { const next = turn.then(fn); turn = next.catch(() => {}); return next; }
    /** Saved as it is, without a new `updatedAt`: the model has not changed. @param {string} id */
    const keep = (id) => datasets.updateMeta(id, {}, { quiet: true });

    /** Keeps a file; one that is there already stays, with its first name. @param {string} id the model's dataset @param {{name: string, type?: string, bytes: Uint8Array}} file @returns {Promise<LogFile>} */
    const put = (id, file) => inTurn(async () => {
      if (file.bytes.byteLength > MOST) throw new Error(D.t('logbook.files.err.large', { name: file.name, n: MOST / (1024 * 1024) }));
      const bytes = exif.strip(file.bytes); const sum = await digest.sha256Hex(bytes);
      const handle = await datasets.ensureOpen(id);
      await handle.engine.run(`create table if not exists ${TABLE} (summa text primary key, namn text, typ text, bytes blob)`);
      await handle.engine.run(`insert or ignore into ${TABLE} (summa, namn, typ, bytes) values (?, ?, ?, ?)`, [sum, String(file.name || '').trim().slice(0, 255) || sum.slice(0, 12), String(file.type || '').slice(0, 120), bytes]);
      await keep(id);
      return fileOf(rowsOf(await handle.engine.exec(`select summa, namn, typ, length(bytes) from ${TABLE} where summa = ?`, [sum]))[0]);
    });
    /** A file with its bytes, or null: an event read from another's model names files that are not here. @param {string} id @param {string} sum @returns {Promise<(LogFile & {bytes: Uint8Array})|null>} */
    const get = (id, sum) => inTurn(async () => {
      const handle = await datasets.ensureOpen(id); if (!(await there(handle))) return null;
      const r = rowsOf(await handle.engine.exec(`select summa, namn, typ, length(bytes), bytes from ${TABLE} where summa = ?`, [String(sum).toLowerCase()]))[0];
      return r ? Object.assign(fileOf(r), { bytes: r[4] instanceof Uint8Array ? r[4] : new Uint8Array(r[4] || 0) }) : null;
    });
    /** @param {string} id @returns {Promise<LogFile[]>} */
    const list = (id) => inTurn(async () => {
      const handle = await datasets.ensureOpen(id); if (!(await there(handle))) return [];
      return rowsOf(await handle.engine.exec(`select summa, namn, typ, length(bytes) from ${TABLE} order by namn, summa`)).map(fileOf);
    });
    /** Takes a file away, such as one whose event was never made. @param {string} id @param {string} sum */
    const remove = (id, sum) => inTurn(async () => { const handle = await datasets.ensureOpen(id); if (!(await there(handle))) return; await handle.engine.run(`delete from ${TABLE} where summa = ?`, [String(sum).toLowerCase()]); await keep(id); });
    /** Files kept while their steps are tried: those that were not there before go again when `fn` says what is wrong. @param {string} id @param {any[]} files @param {(kept: LogFile[]) => Promise<string>} fn */
    async function within(id, files, fn) {
      const before = new Set(files.length ? (await list(id)).map((f) => f.sum) : []); const kept = /** @type {LogFile[]} */ ([]);
      const undo = async () => { for (const f of kept) if (!before.has(f.sum)) await remove(id, f.sum).catch((err) => D.log('log-files', 'a file was left', err)); };
      try { for (const f of files) kept.push(await put(id, f)); const error = await fn(kept); if (error) await undo(); return error; } catch (err) { await undo(); throw err; }
    }
    return { TABLE, MOST, within, put, get, list, remove };
  });
})();
