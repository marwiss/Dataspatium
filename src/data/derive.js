// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Operations that produce a new dataset from one or two existing ones: aggregate, join, append and
 * category clustering helpers. In-place operations live in operations.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/derive', ['data/datasets', 'data/operations', 'data/types'], (datasets, ops, types) => {
    const { q, lit } = ops;
    const AGG_FUNCTIONS = ['sum', 'avg', 'min', 'max', 'count', 'count_distinct', 'median'];

    function aggExpr(fn, column, groupBy = []) {
      const c = q(column);
      switch (fn) {
        case 'count': return column ? `count(${c})` : 'count(*)';
        case 'count_distinct': return `count(distinct ${c})`;
        // The middle of the values the group has: those missing are left out, and the inner rows are the outer group's own.
        case 'median': return `(select avg(v) from (select m.${c} as v, row_number() over (order by m.${c}) as nr, count(*) over () as n from data m where m.${c} is not null${groupBy.map((g) => ` and m.${q(g)} is data.${q(g)}`).join('')}) where nr in ((n + 1) / 2, (n + 2) / 2))`;
        default: return `${fn}(${c})`;
      }
    }

    /** A name no dataset has, numbered when one has it. @param {string} name @returns {Promise<string>} */
    async function freeName(name) {
      const taken = new Set((await datasets.list()).map((d) => String(d.name).toLowerCase())); let out = name;
      for (let k = 2; taken.has(out.toLowerCase()); k++) out = `${name} (${k})`;
      return out;
    }

    /**
     * Group and aggregate into a new dataset.
     * @param {string} id
     * @param {{groupBy: string[], aggregations: Array<{column?: string, fn: string, as?: string}>, name: string}} spec
     */
    async function aggregate(id, spec) {
      const groupBy = spec.groupBy || [];
      const aggs = (spec.aggregations || []).filter((a) => AGG_FUNCTIONS.includes(a.fn));
      if (!aggs.length) throw new Error(D.t('derive.err.aggs'));
      const none = aggs.find((a) => a.fn !== 'count' && !a.column); if (none) throw new Error(D.t('derive.err.agg.column', { fn: D.t('agg.' + none.fn) }));
      const handle = await datasets.ensureOpen(id);
      const typeOf = (name) => { const c = handle.columns.find((x) => x.name === name); return c ? c.type : 'text'; };
      const selects = groupBy.map(q);
      const outTypes = {}; const labels = /** @type {Record<string, string>} */ ({});
      for (const g of groupBy) outTypes[g] = typeOf(g);
      for (const a of aggs) {
        const alias = a.as || `${a.fn}_${a.column || 'rader'}`;
        // Read as Summa Kronor; the column's own name stays sum_Kronor, which steps, SQL and scripts already point at (P-2392).
        const from = a.as ? null : handle.columns.find((x) => x.name === a.column); if (!a.as) labels[alias] = from ? D.t('derive.agg.name', { fn: D.t('agg.' + a.fn), column: from.label || from.name }) : D.t('agg.count');
        selects.push(`${aggExpr(a.fn, a.column, groupBy)} as ${q(alias)}`);
        outTypes[alias] = a.fn === 'count' || a.fn === 'count_distinct' ? 'integer' : (a.fn === 'avg' || a.fn === 'median' ? 'number' : typeOf(a.column || ''));
      }
      const sql = `select ${selects.join(', ')} from data${groupBy.length ? ' group by ' + groupBy.map(q).join(', ') : ''} order by ${groupBy.length ? groupBy.map(q).join(', ') : '1 limit 1'}`; // a median alone would answer once for every row
      return datasets.createFromQuery(id, sql, { name: spec.name || await freeName(D.t('derive.default.name')), types: outTypes, labels, source: { kind: 'aggregate', from: id, groupBy, aggregations: aggs } });
    }

    /**
     * Join two datasets on key pairs into a new dataset.
     * @param {string} leftId @param {string} rightId
     * @param {{keys: Array<[string, string]>, type: 'left'|'inner', rightColumns?: string[], name: string}} spec
     */
    async function join(leftId, rightId, spec) {
      if (!spec.keys || !spec.keys.length) throw new Error(D.t('derive.err.keys'));
      const left = await datasets.ensureOpen(leftId);
      const rightCols = await datasets.copyInto(left, rightId, 'dm_right');
      try {
        const leftNames = left.columns.map((c) => c.name);
        const chosen = (spec.rightColumns && spec.rightColumns.length ? spec.rightColumns : rightCols.map((c) => c.name)).filter((n) => !spec.keys.some(([, r]) => r === n));
        const selects = leftNames.map((n) => `a.${q(n)} as ${q(n)}`);
        const outTypes = Object.fromEntries(left.columns.map((c) => [c.name, c.type]));
        const used = new Set(leftNames.map((n) => n.toLowerCase()));
        for (const n of chosen) {
          let alias = n; for (let k = 2; used.has(alias.toLowerCase()); k++) alias = `${n}_${k}`;
          used.add(alias.toLowerCase());
          selects.push(`b.${q(n)} as ${q(alias)}`);
          const rc = rightCols.find((c) => c.name === n);
          outTypes[alias] = rc ? rc.type : 'text';
        }
        const on = spec.keys.map(([l, r]) => `a.${q(l)} = b.${q(r)}`).join(' and ');
        const sql = `select ${selects.join(', ')} from data a ${spec.type === 'inner' ? 'inner' : 'left'} join dm_right b on ${on}`;
        // How many rows found nothing to join: said to the person, since a blank before a name is enough.
        const unmatched = Number((await left.engine.exec(`select count(*) from data a where not exists (select 1 from dm_right b where ${on})`))[0].values[0][0]);
        const meta = await datasets.createFromQuery(leftId, sql, { name: spec.name || D.t('derive.joined.name'), types: outTypes, source: { kind: 'join', left: leftId, right: rightId, keys: spec.keys, type: spec.type } });
        return Object.assign({}, meta, { unmatched });
      } finally {
        await left.engine.run('drop table if exists dm_right');
      }
    }

    /** Append rows of other datasets to a copy of the first (columns matched by name). @param {string[]} ids @param {string} [name] @param {{column: string, names: string[]}} [from] a first column with the name of the dataset each row came from */
    async function append(ids, name, from) {
      if (!ids || ids.length < 2) throw new Error(D.t('derive.err.two'));
      const base = await datasets.ensureOpen(ids[0]);
      const baseNames = base.columns.map((c) => c.name);
      /** The columns of each part, by the name the first one with it has: a column only some have is empty in the others. */
      const all = base.columns.map((c) => ({ name: c.name, type: c.type })); const parts = [{ from: 'data', names: baseNames }];
      const same = (a, b) => a.toLowerCase() === b.toLowerCase();
      const temps = [];
      try {
        for (let i = 1; i < ids.length; i++) {
          const tmp = `dm_append_${i}`;
          const cols = await datasets.copyInto(base, ids[i], tmp);
          temps.push(tmp);
          parts.push({ from: tmp, names: cols.map((c) => c.name) });
          for (const c of cols) {
            const had = all.find((x) => same(x.name, c.name));
            if (!had) all.push({ name: c.name, type: c.type });
            else if (had.type !== c.type) had.type = [had.type, c.type].every((k) => k === 'integer' || k === 'number') ? 'number' : 'text';
          }
        }
        const sql = parts.map((p, i) => `select ${from ? `${lit(from.names[i])} as ${q(from.column)}, ` : ''}${all.map((c) => { const own = p.names.find((n) => same(n, c.name)); return `${own ? q(own) : 'NULL'} as ${q(c.name)}`; }).join(', ')} from ${q(p.from)}`).join(' union all ');
        return await datasets.createFromQuery(ids[0], sql, { name: name || D.t('derive.appended.name'), types: Object.fromEntries((from ? [[from.column, 'text']] : []).concat(all.map((c) => [c.name, c.type]))), source: { kind: 'append', from: ids } });
      } finally {
        for (const t of temps) await base.engine.run(`drop table if exists ${q(t)}`);
      }
    }

    /**
     * Cluster similar values of a text column (OpenRefine-style key collision on fingerprints).
     * @returns {Promise<Array<{key: string, values: Array<{value: string, count: number}>, suggested: string, total: number}>>}
     */
    async function clusters(id, column, limit = 50) {
      const handle = await datasets.ensureOpen(id);
      const res = await handle.engine.exec(`select ${q(column)}, count(*) as n, dm_fingerprint(${q(column)}) as k from data where ${q(column)} is not null and cast(${q(column)} as text) != '' group by ${q(column)} order by k, n desc`);
      const groups = new Map();
      for (const [value, n, key] of (res[0] ? res[0].values : [])) {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ value: String(value), count: Number(n) });
      }
      const out = [];
      for (const [key, values] of groups) {
        if (values.length < 2) continue;
        const suggested = values.slice().sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'sv'))[0].value;
        out.push({ key, values, suggested, total: values.reduce((s, v) => s + v.count, 0) });
      }
      out.sort((a, b) => b.total - a.total);
      return out.slice(0, limit);
    }

    return { freeName, aggregate, join, append, clusters, AGG_FUNCTIONS, lit };
  });
})();
