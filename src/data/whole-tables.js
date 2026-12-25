// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tables written anew so that nobody sees them half written (P-2597). A dataset has one connection to its file, so a reader sees what a step has
 * written before the step is done, whatever savepoint is open: tables emptied first and filled in many messages stood empty meanwhile, and an
 * export of a model in that moment had no elements. Here the new rows are gathered in temporary tables beside the old, and all of them change
 * place in one message to the worker, together with what belongs to them (the file, the facts): who asks gets the old rows or the new.
 * The old rows are deleted before the new are copied in, so the file does not grow; the indexes are made once, when the rows are there.
 *
 * A reader that asks several questions could still get the old answer to one and the new to the next. `engine.epoch` counts the changes, and
 * data/datasets `whole` reads again when one came in between. Nobody waits for a lock, so a step can read what it writes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/whole-tables', [], () => {
    const q = (/** @type {string} */ name) => '"' + String(name).replace(/"/g, '""') + '"'; let turn = 0;
    /**
     * @param {any} engine @param {Record<string, string[]>} tables each table with the columns that are written
     * @param {Record<string, string[]>} [made] the tables that are made anew with other columns: their definitions, as SQL
     * @returns {Promise<{name: (table: string) => string, add: () => Promise<any>, insert: (table: string, rows: any[][]) => Promise<any>, swap: (more?: Statements|(() => Statements)) => Promise<any>, drop: () => Promise<any>}>}
     *   `name` is where the new rows of a table are meanwhile, `insert` puts rows beside the old ones, `swap` lets them take their place, with `more` in the same moment (a function is asked just then, and
     *   may set what the page itself holds of the tables), `add` puts them after the old ones instead, and `drop` lets go of them: what fails outside a savepoint does that itself
     * @typedef {Array<string|{sql: string, params?: any[]}>} Statements
     */
    async function staged(engine, tables, made = {}) {
      const names = Object.keys(tables); const own = '_ny' + ++turn + '_'; const besides = (/** @type {string} */ table) => 'temp.' + q(own + table);
      const list = (/** @type {string} */ table) => tables[table].map(q).join(', '); const gone = names.map((x) => `drop table if exists ${besides(x)}`);
      await engine.execMany(names.map((x) => `create temp table ${q(own + x)} ${made[x] ? `(${made[x].join(', ')})` : `as select ${list(x)} from main.${q(x)} limit 0`}`));
      return {
        name: besides,
        insert: (table, rows) => engine.insertRows(own + table, tables[table], rows),
        async swap(more) {
          const kept = names.filter((x) => !made[x]);
          const got = await engine.exec(`select name, sql from main.sqlite_master where type = 'index' and sql is not null and tbl_name in (${kept.map(() => '?').join(', ')})`, kept);
          const indexes = got[0] ? got[0].values : [];
          engine.epoch++; const last = typeof more === 'function' ? more() : more || [];
          await engine.execMany([
            ...indexes.map((/** @type {any[]} */ x) => `drop index main.${q(x[0])}`),
            ...names.flatMap((x) => (made[x] ? [`drop table if exists main.${q(x)}`, `create table main.${q(x)} (${made[x].join(', ')})`] : [`delete from main.${q(x)}`])),
            ...names.map((x) => `insert into main.${q(x)} (${list(x)}) select ${list(x)} from ${besides(x)} order by _rowid_`),
            ...indexes.map((/** @type {any[]} */ x) => String(x[1])), ...last, ...gone]);
        },
        add() { engine.epoch++; return engine.execMany(names.map((x) => `insert into main.${q(x)} (${list(x)}) select ${list(x)} from ${besides(x)} order by _rowid_`).concat(gone)); },
        async drop() { try { await engine.execMany(gone); } catch (_e) { /* the engine is closed */ } },
      };
    }
    return { staged };
  });
})();
