// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A table whose rows stand under headings of their own (a schedule's, analysis/schedule-outline): the column `radslag` says what each
 * row is. Sorting such a table, in Bearbeta or with the step `sort_rows`, orders the rows under each heading and leaves the headings,
 * the subtotals and the total where they are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/heading-rows', [], () => {
    /** The column that says what a row is. */
    const KIND = 'radslag';
    /** @typedef {'heading'|'item'|'subtotal'|'total'} Kind */
    /** What a row is, as the table writes it. @param {Kind} kind @returns {string} */
    const wordOf = (kind) => (kind === 'total' ? D.t('schedule.total') : D.t('schedule.row.' + kind));
    /** Whether a table has such rows. @param {Array<{name: string}>} columns */
    const has = (columns) => columns.some((c) => c.name === KIND);
    /** The words of the rows that stay where they are. */
    const fixed = () => /** @type {Kind[]} */ (['heading', 'subtotal', 'total']).map(wordOf);
    /**
     * The table `data` in SQL with each row's place kept: `join` adds the row's block (`_dm_block`: a fixed row and those after it) and
     * whether it is the block's fixed row (`_dm_fixed`), and `order` begins an ORDER BY with them.
     * @returns {{join: string, order: string}}
     */
    function sql() {
      const is = `coalesce("${KIND}" in (${fixed().map((w) => `'${w.replace(/'/g, "''")}'`).join(', ')}), 0)`;
      return { join: `join (select rowid as _dm_row, ${is} as _dm_fixed, sum(${is}) over (order by rowid rows unbounded preceding) as _dm_block from data) as _dm on _dm._dm_row = data.rowid`,
        order: '_dm._dm_block, _dm._dm_fixed desc' };
    }
    return { KIND, wordOf, has, fixed, sql };
  });
})();
