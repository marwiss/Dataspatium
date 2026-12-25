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
    const q = (/** @type {string} */ name) => '"' + String(name).replace(/"/g, '""') + '"';
    const besides = (/** @type {string} */ table) => 'temp.' + q('_ny_' + table);
    /**
     * @param {any} engine @param {Record<string, string[]>} tables each table with the columns that are written
     * @returns {Promise<{insert: (table: string, rows: any[][]) => Promise<any>, swap: (more?: Array<string|{sql: string, params?: any[]}>) => Promise<any>}>}
     *   `insert` puts rows beside the old ones, `swap` lets them take their place, with `more` in the same moment
     */
    async function staged(engine, tables) {
      const names = Object.keys(tables); const list = (/** @type {string} */ table) => tables[table].map(q).join(', ');
      await engine.execMany(names.flatMap((x) => [`drop table if exists ${besides(x)}`, `create temp table ${q('_ny_' + x)} as select ${list(x)} from main.${q(x)} limit 0`]));
      return {
        insert: (table, rows) => engine.insertRows('_ny_' + table, tables[table], rows),
        async swap(more = []) {
          const got = await engine.exec(`select name, sql from main.sqlite_master where type = 'index' and sql is not null and tbl_name in (${names.map(() => '?').join(', ')})`, names);
          const indexes = got[0] ? got[0].values : [];
          engine.epoch++;
          await engine.execMany([
            ...indexes.map((/** @type {any[]} */ x) => `drop index main.${q(x[0])}`),
            ...names.map((x) => `delete from main.${q(x)}`),
            ...names.map((x) => `insert into main.${q(x)} (${list(x)}) select ${list(x)} from ${besides(x)} order by rowid`),
            ...indexes.map((/** @type {any[]} */ x) => String(x[1])), ...more, ...names.map((x) => `drop table ${besides(x)}`)]);
        },
      };
    }
    return { staged };
  });
})();
