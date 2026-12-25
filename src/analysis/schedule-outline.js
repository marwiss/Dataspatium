// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A schedule with headings and subtotals (P-817, the definition's `headings`): its rows kept under a heading per value of the
 * `groupBy` columns, one level per column, each group closed by a row with its totals and its number of elements (`headings: 'only'`
 * leaves those out). A column that the ones before it decide, such as a room's name after its number, shares their level. The first
 * column, `radslag`, says what each row is, so that it can be filtered in a spreadsheet; on paper (the PDF, a sheet) the heading
 * spans the table instead, and the columns it names are left out. Pure but for the words.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/schedule-outline', ['data/heading-rows'], (headingRows) => {
    const t = (k, p) => D.t(k, p);
    /** The column that says what a row is, and its words (data/heading-rows). */
    const { KIND, wordOf } = headingRows;
    /** @typedef {'heading'|'item'|'subtotal'|'total'} Kind */
    const empty = (v) => v === null || v === undefined || v === '';

    /**
     * The rows in their order with the headings and the subtotals between them.
     * @param {number[]} list the rows' indices, sorted
     * @param {number[]} keys the group columns' places, the outermost first
     * @param {(n: number) => any[]} rowOf @param {(list: number[]) => any[]} sumOf a group's totals, its group columns left empty
     * @param {boolean} [sums] whether each group ends with its subtotal
     * @returns {{rows: any[][], kinds: Kind[], opens: Map<number, number[]>}} opens the group columns that a heading's row names
     */
    function build(list, keys, rowOf, sumOf, sums = true) {
      const rows = []; const kinds = /** @type {Kind[]} */ ([]); const opens = new Map();
      const put = (kind, row) => { rows.push(row); kinds.push(kind); };
      const keyOf = (row, some) => JSON.stringify(some.map((i) => (empty(row[i]) ? null : row[i])));
      const levels = /** @type {number[][]} */ ([]);
      keys.forEach((key, at) => {
        const before = keys.slice(0, at); const seen = new Map();
        const decided = at > 0 && list.every((n) => { const row = rowOf(n); const k = keyOf(row, before); const v = keyOf(row, [key]); if (!seen.has(k)) seen.set(k, v); return seen.get(k) === v; });
        if (decided) levels[levels.length - 1].push(key); else levels.push([key]);
      });
      const under = (part, level) => {
        if (level === levels.length) { for (const n of part) put('item', rowOf(n)); return; }
        /** The groups in the order their first rows come; an empty value is one group however it is written. */
        const groups = new Map();
        for (const n of part) { const key = keyOf(rowOf(n), levels[level]); const g = groups.get(key); if (g) g.push(n); else groups.set(key, [n]); }
        for (const group of groups.values()) {
          const first = rowOf(group[0]); const sum = sumOf(group);
          const above = levels.slice(0, level + 1).flat(); const named = (row) => row.map((v, i) => (above.includes(i) ? first[i] : v));
          opens.set(rows.length, levels[level]);
          put('heading', named(sum.map(() => null)));
          under(group, level + 1);
          if (sums) put('subtotal', named(sum));
        }
      };
      under(list, 0);
      return { rows, kinds, opens };
    }

    /**
     * A table with a `radslag` column for paper: the texts without that column and those the headings name, what each row is and how
     * deep a heading stands. A row's `texts[0]` is the whole text of a heading. Null for a table without the column.
     * @param {any} def @param {Array<{name: string, label?: string, type?: string}>} cols @param {any[][]} rows
     * @param {(rows: any[][], dash: boolean) => string[][]} write the rows as texts
     * @returns {{columns: any[], rows: string[][], kinds: Kind[], levels: number[]}|null}
     */
    function forPaper(def, cols, rows, write) {
      const at = cols.findIndex((c) => c.name === KIND);
      if (at < 0) return null;
      const place = (id) => cols.findIndex((c) => c.name === id);
      const keys = ((def && def.groupBy) || []).map(place).filter((i) => i >= 0);
      const totals = (def && def.totals) || {};
      const rest = cols.map((_c, i) => i).filter((i) => i !== at && !keys.includes(i));
      // Where a subtotal's word goes: a column without a sum, a text before a number; without one the group's own column stays.
      const free = rest.filter((i) => !totals[cols[i].name] && cols[i].name !== 'antal' && cols[i].name !== 'ur_geometrin');
      const label = free.length ? (free.find((i) => cols[i].type === 'text') ?? free[0]) : keys.length ? keys[keys.length - 1] : rest[0];
      const kept = free.length || !keys.length ? rest : cols.map((_c, i) => i).filter((i) => i !== at);
      const known = new Map(/** @type {Kind[]} */ (['heading', 'item', 'subtotal', 'total']).map((k) => [wordOf(k), k]));
      const kinds = rows.map((r) => known.get(r[at]) || 'item');
      const plain = write(rows, false); const dashed = write(rows, true);
      const summed = kinds.includes('subtotal');
      const levels = []; const open = /** @type {Array<{name: string, from: number, to: number, row: any[]}>} */ ([]);
      const texts = rows.map((r, k) => {
        const kind = kinds[k];
        if (kind === 'heading') {
          // Without subtotals a group ends where a heading changes what it, or one above it, names.
          if (!summed && kinds[k - 1] !== 'heading' && open.length) { const d = open.findIndex((o) => keys.slice(o.from, o.to + 1).some((i) => r[i] !== o.row[i])); open.length = d < 0 ? open.length - 1 : d; }
          const from = open.length ? open[open.length - 1].to + 1 : 0; const to = Math.max(from, keys.reduce((m, i, n) => (empty(r[i]) ? m : n), 0));
          const own = keys.slice(from, to + 1);
          const said = own.filter((i) => !empty(r[i])).map((i) => (cols[i].type === 'text' ? plain[k][i] : `${cols[i].label || cols[i].name}: ${plain[k][i]}`));
          const name = said.join(' ') || (own.length ? t('schedule.group.none', { column: cols[own[0]].label || cols[own[0]].name }) : '');
          levels.push(open.length); open.push({ name, from, to, row: r });
          return kept.map((_i, n) => (n ? '' : name));
        }
        const ends = kind === 'subtotal' ? open.pop() : null; const name = ends ? ends.name : '';
        levels.push(open.length);
        if (kind === 'item') return kept.map((i) => (cols[i].name === 'antal' ? plain : dashed)[k][i]);
        return kept.map((i) => (i === label ? (kind === 'total' ? t('schedule.total') : t('schedule.subtotal.of', { name }).trim()) : keys.includes(i) ? '' : plain[k][i]));
      });
      return { columns: kept.map((i) => cols[i]), rows: texts, kinds, levels };
    }
    return { KIND, wordOf, build, forPaper };
  });
})();
