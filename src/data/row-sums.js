// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sums of a model's tables, by class and column, in which the order between the elements does not count (P-3179). The worker that has just read the
 * file makes them of its rows and the worker that has the dataset makes them of the tables, each where its rows are and a slice at a time,
 * and only the sums meet (data/tables-later). Two tables with the same sums are the same, but for one chance in 2^64 or so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * Standalone: it goes into both workers as text. `add(table, rows)` takes rows in the order of the table, those of one id together, each beginning with
   * the id; `done()` gives {table: {rows, sums: {class: a list of numbers, two for each column}}}. The long tables have no class of their own:
   * there it is one of 64 parts of the ids. @param {Record<string, number>} classAt the place of the class in the rows of the tables that have one
   */
  function dataspatiumRowSums(classAt) {
    var out = {}; var last = {}; var nth = {};
    return {
      add: function (table, rows) {
        var t = out[table] || (out[table] = { rows: 0, sums: {} }); var at = classAt[table];
        for (var r = 0; r < rows.length; r++) {
          var row = rows[r]; var id = row[0]; t.rows++;
          if (last[table] === id) nth[table]++; else { last[table] = id; nth[table] = 0; }
          var key = at === undefined ? '#' + (id % 64) : String(row[at]); var sum = t.sums[key];
          if (!sum) { sum = t.sums[key] = []; for (var z = 0; z < row.length * 2; z++) sum.push(0); }
          for (var c = 0; c < row.length; c++) {
            var v = row[c]; var a = Math.imul(id, 0x9E3779B1) ^ Math.imul(nth[table] + 1, 0x85EBCA6B) ^ c; var b = Math.imul(a, 0xC2B2AE35) ^ id;
            // Nothing, a truth value and a number are told as the database keeps them, and a number in a column of text as its text.
            var s = v === null || v === undefined ? '\u0000' : v === true ? '1' : v === false ? '0' : typeof v === 'string' ? v : String(v);
            for (var i = 0; i < s.length; i++) { var k = s.charCodeAt(i); a = Math.imul(a ^ k, 0x01000193); b = Math.imul(b + k, 0x5BD1E995) ^ (b >>> 15); }
            a ^= a >>> 16; a = Math.imul(a, 0x85EBCA6B); a ^= a >>> 13; b ^= s.length; b = Math.imul(b ^ (b >>> 16), 0xC2B2AE35); b ^= b >>> 14;
            sum[2 * c] = (sum[2 * c] + a) | 0; sum[2 * c + 1] = (sum[2 * c + 1] + b) | 0;
          }
        }
      },
      done: function () { return out; },
    };
  }

  D.define('data/row-sums', [], () => ({ rowSums: dataspatiumRowSums, workerSource: () => dataspatiumRowSums.toString() + '\n' }));
})();
