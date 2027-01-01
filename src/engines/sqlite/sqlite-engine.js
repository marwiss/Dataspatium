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
  /** The calls that change the database; a question (`query`) cannot. */
  const WRITES = new Set(['open', 'run', 'insertRows', 'updateRows', 'execMany', 'mendFile', 'patch']);
  const DML = /^\s*(insert|update|delete|replace)\b/i;
  /** Statements that leave nothing to save: an index, a table for the moment, a setting, and a side table or a column in one that is made ready while it is read. */
  const BESIDE = /^\s*(create\s+(unique\s+)?index|drop\s+index|reindex|analyze|vacuum|pragma|attach|detach|create\s+temp(orary)?|create\s+table\s+if\s+not\s+exists|alter\s+table\s+"?_\w+"?\s+add\s+column)\b/i;
  const POINT = /^\s*(savepoint|release|rollback\s+to)\s+(\w+)\s*;?\s*$/i;
  const TEMP = /^\s*create\s+temp(?:orary)?\s+table\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/i;
  /** What a statement writes in: a schema of its own, and the table. */
  const TARGET = /^\s*(?:(?:insert|replace)\s+(?:or\s+\w+\s+)?into|update|delete\s+from|drop\s+table(?:\s+if\s+exists)?)\s+(?:(\w+)\.)?"?(\w+)"?/i;
  const several = (/** @type {string} */ sql) => /;\s*\S/.test(sql);
  /** Whether a call may alter the files that lie in the dataset (_files): all but one plain SELECT that names them does, and what lays rows back or opens something else. @param {string} op @param {any} args */
  const onFiles = (op, args) => {
    if (op === 'open' || op === 'patch' || op === 'mendFile') return true;
    const texts = !args ? [] : op === 'execMany' ? args.statements.map((/** @type {any} */ x) => (typeof x === 'string' ? x : x.sql)) : [args.table || args.sql || ''];
    return texts.some((/** @type {any} */ x) => /^\s*rollback\b/i.test(x) || (/_files/i.test(x) && (several(x) || !/^\s*select\b/i.test(x))));
  };
  /** A model's tables, and what stands in the same names. */ const ROWS = /\b(data|_properties|_quantities|_entities)\b/i;
  D.define('engines/sqlite', ['engines/sqlite/worker-source', 'data/ifc-names', 'data/row-sums'], (workerFn, ifcNames, rowSums) => {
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
        // Whether something is changed here that the stored file lacks (data/datasets `changing`): told by the calls' own numbers, which the worker answers in order.
        /** The changes under way. */ this.writing = 0; /** The last call that changed something and stands. */ this.changed = 0; /** The last that wrote in a model's tables (data/tables-later). */ this.tabled = 0; /** Another number each time the files in it may have altered, as a call that may do it is sent and as it is answered: as long as it is the same, so are they. */ this.filed = 0; /** The last call that may have altered them, when it was answered. */ this.altered = 0; /** The last call whose changes are stored. */ this.stored = 0; /** The call that gave the last file out. */ this.exported = 0;
        /** The savepoints that are open, with the last change before each. @type {Array<{name: string, was: number}>} */ this.points = [];
        /** The tables that were made for the moment. @type {Set<string>} */ this.moment = new Set();
        /** When somebody last asked for something, the sums that nobody waits for apart (sums). */ this.asked = 0;
      }

      /** Start the worker (idempotent). */
      async start() {
        if (this.worker) return;
        this.worker = D.workers.create({ namespace: 'sqljs', source: rowSums.workerSource() + D.workers.functionSource(workerFn) });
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
          // One that never got its files answers nothing: the next start makes another.
          const dead = this.worker; if (dead && dead.dmFailed) { dead.terminate(); this.worker = null; this.ended = err; }
          for (const p of this.pending.values()) p.reject(err);
          this.pending.clear();
        };
      }

      /** @returns {Promise<any>} */
      call(op, args, transfer, beside = false) {
        if (!this.worker) throw this.ended || new Error('SqliteEngine not started');
        if (op !== 'sums') this.asked = performance.now();
        return new Promise((resolve, reject) => {
          const id = ++this.seq; let answer = { resolve, reject };
          if (onFiles(op, args)) { this.filed++; answer = { resolve: (/** @type {any} */ v) => { this.filed++; this.altered = id; resolve(v); }, reject: (/** @type {any} */ err) => { this.filed++; this.altered = id; reject(err); } }; }
          this.pending.set(id, this.counted(id, op, args, beside, answer));
          this.worker.postMessage({ id, op, args }, transfer || []);
        });
      }

      /** Whether a statement leaves nothing to save. @param {string} sql @returns {boolean} */
      leaves(sql) {
        if (several(sql)) return false;
        const made = TEMP.exec(sql); if (made) this.moment.add(made[1]);
        if (BESIDE.test(sql)) return true;
        const at = TARGET.exec(sql); return !!at && (at[1] ? at[1].toLowerCase() === 'temp' : this.moment.has(at[2]));
      }
      /**
       * Keeps count of what is changed: a call that failed, a statement that met no row and a step rolled back have changed nothing.
       * @param {number} id @param {string} op @param {any} args @param {boolean} beside @param {{resolve: Function, reject: Function}} answer @returns {{resolve: Function, reject: Function}}
       */
      counted(id, op, args, beside, answer) {
        const sql = args && typeof args.sql === 'string' ? args.sql : '';
        if (op === 'export' || (op === 'changes' && args.take)) return { resolve: (/** @type {any} */ v) => { this.exported = id; answer.resolve(v); }, reject: answer.reject };
        const point = op === 'run' ? POINT.exec(sql) : null;
        if (point) { this.writing++; return { resolve: (/** @type {any} */ v) => { this.writing--; this.pointed(point[1].toLowerCase(), point[2]); answer.resolve(v); }, reject: (/** @type {any} */ err) => { this.writing--; answer.reject(err); } }; }
        if (beside || (op === 'exec' ? !DML.test(sql) : !WRITES.has(op))) return answer;
        if (op === 'execMany' ? args.statements.map((/** @type {any} */ x) => this.leaves(typeof x === 'string' ? x : x.sql)).every(Boolean) : args.table ? this.moment.has(args.table) : sql && this.leaves(sql)) return answer;
        this.writing++; const tabled = op === 'open' || op === 'patch' || ROWS.test(args && args.table ? args.table : op === 'execMany' ? args.statements.map((/** @type {any} */ x) => (typeof x === 'string' ? x : x.sql)).join(' ') : sql);
        return {
          resolve: (/** @type {any} */ v) => { this.writing--; if (tabled) this.tabled = id; if (op === 'open') this.points = []; if (!(op === 'run' && v === 0 && DML.test(sql) && !several(sql))) this.changed = id; answer.resolve(v); },
          // Of several statements in one the first may stand.
          reject: (/** @type {any} */ err) => { this.writing--; if (sql && several(sql)) this.changed = id; answer.reject(err); },
        };
      }
      /** @param {string} what @param {string} name */
      pointed(what, name) {
        if (what === 'savepoint') { this.points.push({ name, was: this.changed }); return; }
        const at = this.points.map((p) => p.name).lastIndexOf(name); if (at < 0) return;
        if (what === 'release') this.points.length = at; else { this.changed = this.points[at].was; this.points.length = at + 1; }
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
      /** @param {string} sql @param {any[]} [params] @param {boolean} [beside] what is written is nobody's change (a viewing aid) @returns {Promise<number>} rows modified */
      run(sql, params, beside = false) { return this.call('run', { sql, params }, undefined, beside); }
      /**
       * Bulk insert rows (arrays in column order), in chunks to bound message size.
       * @param {string} table @param {string[]} columns @param {any[][]} rows @param {number} [chunk]
       * @param {Transferable[]} [transfer] buffers among the values that are handed over instead of copied, when the rows are one chunk
       * @param {boolean} [beside] the table is one for the moment
       */
      async insertRows(table, columns, rows, chunk = 20000, transfer = undefined, beside = false) {
        let inserted = 0;
        for (let i = 0; i < rows.length; i += chunk) {
          inserted += await this.call('insertRows', { table, columns, rows: rows.slice(i, i + chunk) }, rows.length <= chunk ? transfer : undefined, beside);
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
      /**
       * From now on every row that changes is written down as it was, until the changes are taken (the worker's watch, P-3179).
       * @returns {Promise<{fresh: boolean, at: number}|null>} `fresh`: nothing was watched before; `at` where the next change comes; null when it cannot be done
       */
      watch() { return this.call('watch'); }
      unwatch() { return this.call('unwatch'); }
      /** What has changed since a place in the journal, as patches both ways; null when it cannot be told row by row. @param {number} from @param {boolean} [take] the watch ends @returns {Promise<{at: number, forth: any, back: any}|null>} */
      changes(from, take = false) { return this.call('changes', { from, take }); }
      /**
       * The sums of some tables by class and column (data/row-sums), a slice at a time so that whoever else asks gets an answer between two.
       * @param {Record<string, string[]>} tables their columns @param {() => boolean} [going] false to stop
       * @param {() => boolean} [pressed] whether somebody waits for them. Else they stand still while the dataset is used: a step asks some twenty short questions, and each would wait
       *   for a slice, which made an approval three quarters of a second longer. Half a minute at the most. @returns {Promise<{tables: any, typeParts: number, longest: number}|null>} null when it was stopped
       */
      async sums(tables, going = () => true, pressed = () => true) {
        let longest = 0; const until = performance.now() + 30000;
        for (let first = true; ; first = false) {
          while (going() && !pressed() && this.worker && performance.now() - this.asked < 200 && performance.now() < until) await new Promise((done) => setTimeout(done, 25));
          if (!going()) return null; const t0 = performance.now(); const got = await this.call('sums', first ? { tables } : {}); longest = Math.max(longest, performance.now() - t0);
          if (got) return Object.assign(got, { longest });
          await new Promise((done) => setTimeout(done, 0));
        }
      }
      /** A file in the dataset becomes a new version of itself: [where, how many bytes went, what came]. @param {number} rid @param {Array<[number, number, Uint8Array]>} splices @param {Uint8Array} bytes the new version, which they have to give @param {boolean} [given] they are given away: a large file is then neither cloned nor does it hold the page @returns {Promise<boolean>} false when they do not, and nothing is changed */
      mendFile(rid, splices, bytes, given = false) { return this.call('mendFile', { rid, splices, bytes }, given ? [bytes.buffer] : []); }
      /** Lays a patch on the dataset, all of it or nothing. @param {any} patch @param {string[]} [but] the tables left as they are @param {string[]} [keys] the facts in _meta left as they are */
      patch(patch, but, keys) { this.epoch++; return this.call('patch', { patch, but, keys }); }
      /** What takes the last patch laid back again, once; null without one. @returns {Promise<any|null>} */
      laid() { return this.call('laid'); }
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
