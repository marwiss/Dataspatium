// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether the tables of a model are what its file says, tried when nobody waits (P-3179). An approved change, and one that is taken back or made
 * again, is written into the tables by the rows it reached (data/model-part). That those are all the rows it should have reached nobody can see
 * there, so the whole file is read again in a worker of its own once the model has been left alone for a while, and its rows are compared with
 * those of the tables by sums for each class and column (data/row-sums). Where the two differ the tables are made anew from the file and it is
 * written in the log which class and column it was, for then a row was forgotten. What the person has changed in the tables by hand differs too
 * and is left alone: it differed in the same way before the change.
 *
 * Until they are compared the rows stay beside the dataset's file (data/datasets `settle`), so that a page that is closed before does it at the next opening.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/tables-later', ['data/datasets', 'data/model', 'data/ifc-step'], (datasets, model, step) => {
    /** How long a model is left alone first, and from which size it waits longer: reading 290 MB takes a processor for seconds, and memory. */
    let rest = 4000; const LARGE = 100e6; const LONGER = 5;
    /** What is not compared yet: the patches that give back what was, newest last. @type {Map<string, {backs: any[], timer: any, turn: number, work?: Promise<any>|null, pressed?: boolean}>} */
    const owed = new Map(); /** The differences that are the person's own, as they were found. @type {Map<string, string>} */ const own = new Map();
    /** The comparison under way, or the last one. @type {Map<string, Promise<any>>} */ const last = new Map();

    /** Something has been written into a model's tables by its rows. @param {string} id @param {any} back the patch that takes it back */
    function begin(id, back) {
      const x = owed.get(id) || { backs: [], timer: null, turn: 0 }; owed.set(id, x); x.backs.push(back); x.turn += 1;
      const handle = datasets.handleOf(id); if (handle) handle.unproved = true;
      wait(id);
    }
    /** The tables have been made from the whole file: there is nothing to compare. @param {string} id */
    function forget(id) { const x = owed.get(id); if (x) clearTimeout(x.timer); owed.delete(id); own.delete(id); const handle = datasets.handleOf(id); if (handle) handle.unproved = false; }
    /** @param {string} id */
    function wait(id) {
      const x = owed.get(id); if (!x) return; clearTimeout(x.timer); const handle = datasets.handleOf(id); if (!handle) { owed.delete(id); own.delete(id); return; }
      x.timer = setTimeout(() => { if (x.work || datasets.busy(id)) wait(id); else void run(id, x); }, Math.min(2e9, rest * (Number(handle.meta.byteSize) > LARGE ? LONGER : 1)));
    }
    /** Compares at once what is not compared; resolves at once when there is nothing. @param {string} id @returns {Promise<{same: boolean, where?: string[], own?: boolean, longest: number}|null>} null when it could not be done or something came between */
    function now(id) {
      const x = owed.get(id); if (!x) return last.get(id) || Promise.resolve(null); clearTimeout(x.timer); x.pressed = true;
      // One under way is not begun a second time: the two would share what the worker has counted. When something came between, it is done once more.
      return x.work ? x.work.then((got) => (got || owed.get(id) !== x ? got : now(id))) : run(id, x);
    }
    /** @param {string} id @param {any} x @returns {Promise<any>} */
    function run(id, x) {
      const work = datasets.during(id, () => compare(id, x)).catch((/** @type {any} */ err) => { D.log('tables-later', 'the tables could not be compared with the file', err); if (datasets.handleOf(id)) wait(id); else owed.delete(id); return null; }).finally(() => { x.work = null; x.pressed = false; });
      x.work = work; last.set(id, work); return work;
    }
    /** What differs between two sets of sums: "table: class, columns". @param {any} a @param {any} b @returns {{where: string[], mark: string}} */
    function differs(a, b) {
      const where = []; const mark = /** @type {any[]} */ ([]);
      for (const table of Object.keys(model.TABLE_FIELDS)) {
        const x = a.tables[table] || { rows: 0, sums: {} }; const y = b.tables[table] || { rows: 0, sums: {} };
        for (const key of new Set([...Object.keys(x.sums), ...Object.keys(y.sums)])) {
          const p = x.sums[key] || []; const s = y.sums[key] || []; const by = Array.from({ length: Math.max(p.length, s.length) }, (_, i) => ((p[i] || 0) - (s[i] || 0)) | 0);
          if (!by.some((n) => n !== 0)) continue;
          const columns = model.TABLE_FIELDS[table].filter((/** @type {string} */ _c, /** @type {number} */ i) => by[2 * i] || by[2 * i + 1]); mark.push([table, key, by]);
          where.push(`${table}: ${key.startsWith('#') ? '' : key + ', '}${columns.length === model.TABLE_FIELDS[table].length ? 'rows' : columns.join(', ')}`);
        }
      }
      if (a.typeParts !== b.typeParts) { where.push('_entities: parts of types'); mark.push(a.typeParts - b.typeParts); }
      return { where: Array.from(new Set(where)), mark: JSON.stringify(mark) };
    }
    /** What the facts say otherwise than the file. @param {any} said @param {any} read @returns {string[]} */
    function facts(said, read) {
      const list = (/** @type {any[]} */ l) => JSON.stringify((l || []).map((x) => [x.id || x.name, Number(x.count) || 0]).sort((p, q) => (String(p[0]) < String(q[0]) ? -1 : 1)));
      return ['elements', 'rooms', 'rows', 'properties', 'quantities', 'records', 'entities', 'provisions'].filter((k) => (Number(said[k]) || 0) !== (Number(read[k]) || 0))
        .concat(['types', 'elementTypes', 'storeys'].filter((k) => list(said[k]) !== list(read[k]))).map((k) => 'facts: ' + k);
    }
    /** @param {string} id @param {{backs: any[], turn: number}} x */
    async function compare(id, x) {
      const handle = await datasets.ensureOpen(id); const { engine } = handle; while (handle.stepping && !handle.removed) await new Promise((done) => setTimeout(done, 50));
      const { turn } = x; const at = engine.tabled; const file = await model.original(id); if (!file) { forget(id); return null; }
      const still = () => owed.get(id) === x && x.turn === turn && engine.tabled === at; const t0 = performance.now();
      const [read, mine] = await Promise.all([step.tableSums(file.bytes), engine.sums(model.TABLE_FIELDS, still, () => !!x.pressed)]);
      if (!mine || !still()) { if (owed.get(id) === x) wait(id); return null; }
      const { longest } = mine; const { where, mark } = differs(mine, read); const other = facts(handle.meta.model || {}, read.summary);
      D.log('tables-later', `${where.length + other.length ? 'another' : 'the same'} in the tables as in the file`, `${Math.round(performance.now() - t0)} ms, the longest slice ${Math.round(mine.longest)} ms`);
      if (!where.length && !other.length) { forget(id); return { same: true, longest }; }
      if (where.length && !other.length && (own.get(id) === mark || await before(handle, x.backs) === mark)) { forget(id); own.set(id, mark); return { same: true, own: true, where, longest }; }
      if (!still()) { wait(id); return null; }
      const alone = (own = 0) => still() && (handle.stepping || 0) === own && !engine.writing && !engine.points.length;
      // Only what is said of the model is wrong: that is put right, and the rows stay where they stand.
      if (!where.length) { if (!(await told(handle, read.summary, other, alone))) { if (owed.get(id) === x) wait(id); return null; } if (owed.get(id) === x && x.turn === turn) forget(id); return { same: false, where: other, longest }; }
      D.log('tables-later', 'a row was forgotten; the tables are made anew from the file', where.concat(other).join('; '));
      // The tables of this file are not put in the place of those of another: when a step has begun meanwhile it is compared once more after it.
      try { await model.rebuildTables(id, file, alone); } catch (err) { if (!err || /** @type {any} */ (err).code !== 'moved') throw err; if (owed.get(id) === x) wait(id); return null; }
      if (owed.get(id) === x && x.turn === turn) forget(id); return { same: false, where: where.concat(other), longest };
    }
    /** Where the tables say otherwise than the file, as they stand now: what the person has changed in them by hand, when no change waits to be compared. @param {string} id @returns {Promise<string[]>} */
    async function byHand(id) {
      if (owed.has(id)) await now(id); const { engine } = await datasets.ensureOpen(id); const file = await model.original(id); if (!file) return [];
      const [read, mine] = await Promise.all([step.tableSums(file.bytes), engine.sums(model.TABLE_FIELDS)]); return differs(mine, read).where;
    }
    /** The facts that differ as the file has them, saved by their row. @param {any} handle @param {any} summary @param {string[]} other what `facts` found @param {(own?: number) => boolean} alone @returns {Promise<boolean>} false when a step came between */
    async function told(handle, summary, other, alone) {
      const { id } = handle.meta; const rows = await datasets.follow(handle);
      try {
        if (!alone(rows ? 1 : 0)) return false; const now = Object.assign({}, handle.meta.model); for (const k of other.map((x) => x.replace('facts: ', ''))) { if (summary[k] === undefined) delete now[k]; else now[k] = summary[k]; }
        D.log('tables-later', 'what is said of the model is put right', other.join('; '));
        handle.meta.model = now; await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['model', JSON.stringify(now)]);
      } finally { if (rows) rows.done(); }
      datasets.scheduleSave(id, 0); return true;
    }
    /** How the tables differed from their file before the changes that are not compared. @param {any} handle @param {any[]} backs @returns {Promise<string>} */
    async function before(handle, backs) {
      if (backs.some((b) => !b)) return '';
      const engine = new (D.require('engines/sqlite').SqliteEngine)();
      try {
        await engine.start(); await engine.open(await handle.engine.export());
        for (const back of backs.slice().reverse()) await engine.patch(back);
        const [file] = await engine.exec("select bytes from _files where kind = 'original' order by name limit 1");
        const [read, mine] = await Promise.all([step.tableSums(file.values[0][0]), engine.sums(model.TABLE_FIELDS)]);
        return differs(mine, read).mark;
      } finally { engine.terminate(); }
    }
    // A version is kept of a model whose tables are known to be right, and one from elsewhere brings its own.
    datasets.provedBy(now); datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'replaced' && x) forget(x.id); });
    return { begin, forget, now, byHand, owes: (/** @type {string} */ id) => owed.has(id), restFor: (/** @type {number} */ ms) => { const was = rest; rest = ms; return was; } };
  });
})();
