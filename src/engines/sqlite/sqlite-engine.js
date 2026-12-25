// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Main-thread client for the SQLite worker. One engine instance holds one open database.
 * Databases are plain SQLite files (ArrayBuffer) that can be stored in IndexedDB, downloaded, or
 * handed to R (RSQLite) through webR's virtual filesystem.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('engines/sqlite', ['engines/sqlite/worker-source', 'data/ifc-names'], (workerFn, ifcNames) => {
    D.workers.provider('sqljs', { initial: async () => D.assets.names('sqljs/') });

    class SqliteEngine {
      constructor() {
        /** @type {any} */
        this.worker = null;
        this.seq = 0;
        /** The dataset it was open for, said when it is shut under a reader (data/datasets). */ this.dataset = '';
        /** What a reader is told once it has been shut. @type {Error|null} */ this.ended = null;
        /** @type {Map<number, {resolve: Function, reject: Function, parts?: Map<number, any[][]>}>} */
        this.pending = new Map();
        /** How many times the tables have changed place as a whole (data/whole-tables, another file, a step taken back): data/datasets `whole`. */ this.epoch = 0;
      }

      /** Start the worker (idempotent). */
      async start() {
        if (this.worker) return;
        this.worker = D.workers.create({ namespace: 'sqljs', source: D.workers.functionSource(workerFn) });
        this.worker.onmessage = (ev) => {
          const m = ev.data;
          const p = this.pending.get(m.id);
          if (!p) return;
          // A large answer comes in parts before its end (the worker's inParts).
          if (m.part !== undefined) {
            const parts = p.parts || (p.parts = new Map()); let rows = parts.get(m.part);
            if (!rows) parts.set(m.part, rows = []);
            for (const row of m.rows) rows.push(row);
            return;
          }
          this.pending.delete(m.id);
          if (m.ok && p.parts) for (const [n, rows] of p.parts) m.value[n].values = rows;
          if (m.ok) p.resolve(m.value); else p.reject(Object.assign(new Error(m.error), /busy or locked/.test(m.error) ? { code: 'busy' } : {}));
        };
        this.worker.onerror = (ev) => {
          const err = new Error('SQLite worker error: ' + (ev.message || 'unknown'));
          for (const p of this.pending.values()) p.reject(err);
          this.pending.clear();
        };
      }

      /** @returns {Promise<any>} */
      call(op, args, transfer) {
        if (!this.worker) throw this.ended || new Error('SqliteEngine not started');
        return new Promise((resolve, reject) => {
          const id = ++this.seq;
          this.pending.set(id, { resolve, reject });
          this.worker.postMessage({ id, op, args }, transfer || []);
        });
      }

      /** Open a database from bytes, or a new empty one. A model's class names are put right in the opened copy (data/ifc-names). @param {ArrayBuffer} [bytes] */
      async open(bytes) {
        this.epoch++;
        const done = await this.call('open', { bytes }, bytes ? [bytes] : []);
        if (bytes) await ifcNames.heal(this).catch((/** @type {any} */ err) => D.log('sqlite', 'the class names stay as they are', err));
        return done;
      }
      /** @returns {Promise<Array<{columns: string[], values: any[][]}>>} */
      exec(sql, params) { return this.call('exec', { sql, params }); }
      /** @returns {Promise<number>} rows modified */
      run(sql, params) { return this.call('run', { sql, params }); }
      /**
       * Bulk insert rows (arrays in column order), in chunks to bound message size.
       * @param {string} table @param {string[]} columns @param {any[][]} rows @param {number} [chunk]
       * @param {Transferable[]} [transfer] buffers among the values that are handed over instead of copied, when the rows are one chunk
       */
      async insertRows(table, columns, rows, chunk = 20000, transfer = undefined) {
        let inserted = 0;
        for (let i = 0; i < rows.length; i += chunk) {
          inserted += await this.call('insertRows', { table, columns, rows: rows.slice(i, i + chunk) }, rows.length <= chunk ? transfer : undefined);
        }
        return inserted;
      }
      /**
       * Set one column for many rows: pairs of [rowid, value].
       * @param {string} table @param {string} column @param {Array<[number, any]>} pairs
       */
      async updateRows(table, column, pairs, chunk = 20000) {
        let updated = 0;
        for (let i = 0; i < pairs.length; i += chunk) {
          updated += await this.call('updateRows', { table, column, pairs: pairs.slice(i, i + chunk) });
        }
        return updated;
      }
      /** Run several statements atomically. @param {Array<string|{sql: string, params?: any[]}>} statements */
      execMany(statements) { return this.call('execMany', { statements }); }
      /** Load boundary polygons ([{geometry, props}] in WGS 84) for the SQL function dm_region(lon, lat, field). */
      regions(features) { return this.call('regions', { features }); }
      /** Mount another dataset's SQLite bytes under a short name for cross-dataset queries (see data/query). */
      mount(name, bytes, version) { return this.call('mount', { name, bytes, version }, [bytes]); }
      unmount(name) { return this.call('unmount', { name }); }
      /** Mounted short names -> version marker. */
      mounted() { return this.call('mounted'); }
      /** Make the short names usable in the current connection (views on data and on mounted datasets). */
      attach(names, self) { return this.call('attach', { names, self }); }
      /**
       * exec() with the short names attached first. With `readOnly` the worker runs one statement that reads (SELECT, WITH, VALUES)
       * with the database locked against writes (PRAGMA query_only), and refuses anything else.
       */
      query(sql, params, names, self, readOnly) { return this.call('query', { sql, params, names, self, readOnly: !!readOnly }); }
      /** @returns {Promise<ArrayBuffer>} the database file */
      export() { return this.call('export'); }
      /** @returns {Promise<string>} */
      version() { return this.call('version'); }
      close() { return this.call('close'); }
      terminate() {
        if (this.worker) this.worker.terminate();
        this.worker = null;
        // Callers waiting for a reply would otherwise hang forever.
        const err = this.ended = Object.assign(new Error('SqliteEngine terminated'), { code: 'ended', dataset: this.dataset });
        for (const p of this.pending.values()) p.reject(err);
        this.pending.clear();
      }
    }
    return { SqliteEngine };
  });
})();
