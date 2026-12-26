// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands that make a new table out of others (P-2872): grouped, joined or put together, as Räkna ihop per grupp, Koppla ihop två
 * listor and Lägg ihop datamängder do (data/derive), and the search for spellings of the same value that Rensa kategorier starts with.
 * The datasets they are made of are not changed. The posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-tables', ['data/datasets'], (datasets) => {
    const t = (k, p) => D.t(k, p);

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset }) {
      const deriving = () => D.ensure(['recipes'], () => D.require('data/derive'));
      const columnsOf = async (d) => (await datasets.columns(d.id)).map((c) => c.name);
      /** A column named in the call must be there: SQLite reads a name it does not know as a text. */
      const known = (names, wanted, d) => { const none = wanted.find((n) => !names.includes(n)); if (none !== undefined) throw new Error(D.require('data/check-answer').noColumn(none, names, d.name)); };
      const nameOf = (v) => String(v || '').trim();
      const made = async (meta) => ({ id: meta.id, name: meta.name, rows: meta.rowCount || 0, columns: (await datasets.columns(meta.id)).map((c) => ({ name: c.name, type: c.type })) });

      define({
        name: 'create_grouped_table',
        async run(a) {
          const derive = await deriving(); const d = await dataset(a.dataset); const names = await columnsOf(d); const by = Array.from(new Set(a.group_by || []));
          const measures = a.measures.map((m) => ({ fn: m.function, column: m.column || undefined, as: nameOf(m.name) || undefined }));
          known(names, by.concat(measures.map((m) => m.column).filter((c) => c !== undefined)), d);
          return made(await derive.aggregate(d.id, { groupBy: by, aggregations: measures, name: nameOf(a.name) }));
        },
      });
      define({
        name: 'create_joined_table',
        async run(a) {
          const derive = await deriving(); const left = await dataset(a.left); const right = await dataset(a.right); const there = await columnsOf(right);
          known(await columnsOf(left), a.keys.map((k) => k.left), left); known(there, a.keys.map((k) => k.right).concat(a.columns || []), right);
          const meta = await derive.join(left.id, right.id, { keys: a.keys.map((k) => /** @type {[string, string]} */ ([k.left, k.right])), type: a.type || 'left', rightColumns: a.columns || undefined, name: nameOf(a.name) || await derive.freeName(t('derive.joined.name')) });
          return Object.assign(await made(meta), { unmatched: meta.unmatched });
        },
      });
      define({
        name: 'create_combined_table',
        async run(a) {
          const derive = await deriving(); const list = []; for (const ref of a.datasets) list.push(await dataset(ref));
          const from = nameOf(a.source_column); const taken = from ? (await Promise.all(list.map(columnsOf))).flat().find((n) => n.toLowerCase() === from.toLowerCase()) : undefined; if (taken !== undefined) throw new Error(t('op.err.column.exists', { name: taken }));
          return made(await derive.append(list.map((d) => d.id), nameOf(a.name) || await derive.freeName(t('derive.appended.name')), from ? { column: from, names: list.map((d) => d.name) } : undefined));
        },
      });
      define({
        name: 'find_similar_values',
        async run(a) {
          const derive = await deriving(); const d = await dataset(a.dataset); known(await columnsOf(d), [a.column], d);
          const most = a.limit || 50; const got = await derive.clusters(d.id, a.column, most + 1);
          return { column: a.column, groups: got.slice(0, most).map((g) => ({ suggested: g.suggested, rows: g.total, values: g.values.map((v) => ({ value: v.value, rows: v.count })) })), truncated: got.length > most };
        },
      });
    }
    return { add };
  });
})();
