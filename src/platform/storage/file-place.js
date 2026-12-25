// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One SQLite file on the computer as a storage place (P-325, F131 b): every dataset of the place in the same file, in the open form
 * of the SQLite project's own archives (the table `sqlar`: name, mode, mtime, sz, data; https://sqlite.org/sqlar.html), so that
 * `sqlite3 file -Ax` takes the datasets out without the app. The files in it have the names they have in a folder
 * (platform/storage/places), and those in the place's trash lie under `Papperskorg/`.
 *
 * The file is read whole and written whole. A write goes beside the file and takes its place when it is complete (File System
 * Access), so one that is broken off leaves the file as it was, and what is held in memory is then read again. Before every step
 * the file is looked at: one changed since by another tab or another program is read again first, and one tab at a time writes. It is
 * looked at once more when the new file is written and is to take its place: one that another computer wrote meanwhile is read, and the
 * change is done to that (P-2347), so that the other datasets in the file are as the other left them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/file-place', ['platform/sync'], (sync) => {
    const BIN = 'Papperskorg/';
    /** The largest file written: it is held in memory as it is put together. Tests lower it. */
    const limits = { bytes: 1024 * 1024 * 1024, idle: 30000 };
    const CREATE = 'create table if not exists sqlar (name text primary key, mode int, mtime int, sz int, data blob)';
    /** The files open, by place: {engine, stamp, timer}. @type {Map<string, any>} */
    const open = new Map();
    const stampOf = (file) => file.size + ':' + file.lastModified;

    function drop(id) {
      const o = open.get(id);
      if (!o) return;
      open.delete(id);
      clearTimeout(o.timer);
      o.engine.terminate();
    }
    /** The file's database, read again when the file is another than the one held. @param {string} id @param {any} handle */
    async function database(id, handle) {
      const file = await handle.getFile();
      const held = open.get(id);
      if (held && held.stamp === stampOf(file)) { clearTimeout(held.timer); return held; }
      if (held && !file.size) throw new Error(D.t('places.file.err.emptied', { name: file.name }));
      drop(id);
      const { SqliteEngine } = D.require('engines/sqlite');
      const engine = new SqliteEngine();
      await engine.start();
      try {
        await engine.open(file.size ? await file.arrayBuffer() : undefined);
        const tables = (await engine.exec("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'"))[0];
        const names = tables ? tables.values.map((v) => String(v[0])) : [];
        // Another program's database is not written in: it is brought in as a table in Inhämta.
        if (names.length && !names.includes('sqlar')) throw new Error('foreign');
        if (names.length) await engine.exec('select name, mtime, sz, data from sqlar limit 1');
      } catch (_err) { engine.terminate(); throw new Error(D.t('places.file.err.foreign', { name: file.name })); }
      const o = { engine, stamp: stampOf(file), timer: 0, fresh: !file.size };
      open.set(id, o);
      return o;
    }
    /** Do something with the file, one step at a time over all tabs; closed when nobody has asked for it for a while. */
    function use(id, handle, fn) {
      return sync.withLock('place:' + id, async () => {
        const o = await database(id, handle);
        try { return await fn(o); } finally { if (open.get(id) === o) o.timer = setTimeout(() => drop(id), limits.idle); }
      });
    }
    /** How many times a change is done again on a file that another computer has just written. */
    const TRIES = 3;
    /** Change the file: the statements, and then the whole file written; when that fails the change is forgotten here too. Gives the file's mark. */
    async function change(id, handle, fn) {
      for (let left = TRIES; ; left--) {
        try { return await changeOnce(id, handle, fn); } catch (err) { if (!err || /** @type {any} */ (err).code !== 'overtaken') throw err; if (left <= 1) throw new Error(D.t('places.file.err.busy', { name: handle.name })); D.log('places', 'the file was written by another meanwhile: read again', handle.name); }
      }
    }
    function changeOnce(id, handle, fn) {
      return use(id, handle, async (o) => {
        try {
          await o.engine.run(CREATE);
          await fn(o.engine, o.stamp);
          const bytes = new Uint8Array(await o.engine.export());
          if (bytes.byteLength > limits.bytes) throw new Error(D.t('places.file.err.large', { mb: Math.round(limits.bytes / 1048576) }));
          const w = await handle.createWritable();
          try {
            await w.write(bytes);
            if (stampOf(await handle.getFile()) !== o.stamp) throw Object.assign(new Error('overtaken'), { code: 'overtaken' });
          } catch (err) { if (w.abort) await w.abort().catch(() => {}); throw err; }
          await w.close();
          const now = await handle.getFile();
          // Another size than what was written: another has written since, and the next step reads it.
          o.stamp = now.size === bytes.byteLength ? stampOf(now) : '';
          return o.stamp;
        } catch (err) { drop(id); throw err; }
      });
    }
    const missing = (name) => Object.assign(new Error(D.t('places.file.err.missing', { name })), { name: 'NotFoundError' });
    const one = async (engine, sql, params) => { const r = await engine.exec(sql, params); return r[0] && r[0].values.length ? r[0].values[0] : null; };
    const now = () => Math.floor(Date.now() / 1000);

    /** The files at the top or in the trash. @param {string} id @param {any} handle @param {boolean} trash */
    const list = (id, handle, trash) => use(id, handle, async ({ engine, fresh }) => {
      if (fresh && !(await one(engine, "select 1 from sqlite_master where name = 'sqlar'"))) return [];
      const r = await engine.exec('select name, sz, mtime from sqlar where data is not null order by name');
      return (r[0] ? r[0].values : []).map(([name, size, mtime]) => ({ name: String(name), size: Number(size) || 0, modified: (Number(mtime) || 0) * 1000 }))
        .filter((f) => f.name.startsWith(BIN) === !!trash).map((f) => (trash ? Object.assign(f, { name: f.name.slice(BIN.length) }) : f)).filter((f) => !f.name.includes('/'));
    });
    /** A file's bytes, uncompressed also when another program packed it (raw size and stored size differ). */
    const read = (id, handle, name) => use(id, handle, async ({ engine }) => { const bytes = await row(engine, name); if (!bytes) throw missing(name); return bytes; });
    /** @param {any} engine @param {string} name @returns {Promise<Uint8Array|null>} */
    async function row(engine, name) {
      const r = await one(engine, 'select data, sz from sqlar where name = ?', [name]).catch(() => null);
      if (!r || !r[0]) return null;
      const bytes = r[0] instanceof Uint8Array ? r[0] : new Uint8Array(r[0]);
      if (bytes.byteLength === Number(r[1])) return bytes;
      return new Uint8Array(await new Response((await D.require('platform/turns').blob(bytes)).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    }
    /** A file in it as it lies: the mark is the whole file's, so another dataset written gives another one. @param {any} engine @param {string} stamp @param {string} name @param {() => Promise<Uint8Array>} bytes */
    async function lookOf(engine, stamp, name, bytes) {
      const r = await one(engine, 'select mtime from sqlar where name = ? and length(data) > 0', [name]).catch(() => null);
      return r ? { mark: stamp, modified: (Number(r[0]) || 0) * 1000, bytes } : null;
    }
    const stat = (id, handle, name) => use(id, handle, ({ engine, stamp }) => lookOf(engine, stamp, name, () => read(id, handle, name)));
    /** `before` is given the file as it lies in the file about to be changed, and what it throws gives up the write. @param {(look: any) => Promise<void>} [before] */
    const write = (id, handle, name, bytes, before) => change(id, handle, async (/** @type {any} */ engine, /** @type {string} */ stamp) => {
      if (before) await before(await lookOf(engine, stamp, name, async () => /** @type {any} */ (await row(engine, name))));
      await engine.run('insert or replace into sqlar (name, mode, mtime, sz, data) values (?, 33188, ?, ?, ?)', [name, now(), bytes.byteLength, bytes]);
    });
    /** Into the trash, or back out of it; a file of the name already there is replaced, as in a folder. */
    const trash = (id, handle, name, back) => change(id, handle, async (engine) => {
      const [from, to] = back ? [BIN + name, name] : [name, BIN + name];
      if (!(await one(engine, 'select 1 from sqlar where name = ?', [from]))) throw missing(name);
      await engine.run('delete from sqlar where name = ?', [to]);
      await engine.run('update sqlar set name = ? where name = ?', [to, from]);
    });
    /** Gone for good, only from the trash; the file is packed, so that nothing of it stays in its free pages. */
    const purge = (id, handle, name) => change(id, handle, async (engine) => {
      if (!(await one(engine, 'select 1 from sqlar where name = ?', [BIN + name]))) throw missing(name);
      await engine.run('delete from sqlar where name = ?', [BIN + name]);
      await engine.run('vacuum');
    });
    /** Whether a file can be a place: an empty one, or one that holds such an archive; throws the reason when not. */
    const look = (id, handle) => use(id, handle, async () => true);

    return { list, read, stat, write, trash, purge, look, drop, limits };
  });
})();
