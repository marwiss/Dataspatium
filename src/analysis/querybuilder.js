// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The visual query (the Fråga tab in Söka): a small model of a question over one or several datasets that
 * compiles to the SQL the SQL console would run (data/query resolves other datasets by their short names). The
 * generated SQL is shown to the user and can be opened in Analysera, so everything here produces plain, readable
 * SQLite with literals inlined.
 *
 * spec = {
 *   from: { datasetId },
 *   joins: [{ datasetId, type: 'inner'|'left', on: [{ left: column, right: column }] }],
 *   columns: [{ source: 0, column, agg: null|'count'|'count_distinct'|'sum'|'avg'|'min'|'max', alias }],
 *   where: { op: 'and'|'or', items: [{ source, column, cmp, value } | { op, items }] },
 *   orderBy: [{ alias, dir: 'asc'|'desc' }],
 *   limit: 1000, limitOwn: true when the person wrote it
 * }
 * source 0 is the primary dataset (`data`), source n the n-th join.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/querybuilder', ['data/datasets', 'data/query'], (datasets, query) => {
    const q = datasets.quoteIdent;
    const AGGS = ['count', 'count_distinct', 'sum', 'avg', 'min', 'max'];
    const AGG_SQL = { count: 'count', count_distinct: 'count(distinct', sum: 'sum', avg: 'avg', min: 'min', max: 'max' };
    const CMP = ['=', '!=', '>', '>=', '<', '<=', 'contains', 'startswith', 'in', 'between', 'empty', 'notempty'];
    const NUMERIC = /^(integer|number|float|real)$/;
    const DEFAULT_LIMIT = 1000;
    const MAX_STEPS = 6;

    function literal(value) {
      if (value === null || value === undefined) return 'null';
      if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
      if (typeof value === 'boolean') return value ? '1' : '0';
      return "'" + String(value).replace(/'/g, "''") + "'";
    }
    /** A typed literal: numbers stay numbers for numeric columns when the text parses as one. */
    function typed(value, type) {
      if (value === null || value === undefined || value === '') return 'null';
      if (NUMERIC.test(type || '')) { const n = numberOf(value); if (n !== null) return String(n); }
      if (type === 'boolean') { const s = String(value).toLowerCase(); if (TRUE_WORDS.includes(s)) return '1'; if (FALSE_WORDS.includes(s)) return '0'; }
      return literal(typeof value === 'number' ? value : String(value));
    }
    const TRUE_WORDS = ['1', 'true', 'ja', 'yes', 'sant'];
    /** A date or the beginning of one, as they are kept. */
    const DATE_TEXT = /^\d{4}(-\d{2}(-\d{2}([T ][\d:.Z+-]*)?)?)?$/;
    const FALSE_WORDS = ['0', 'false', 'nej', 'nein', 'no', 'falskt'];
    /** A number as it is typed, with a decimal comma or a point and spaces between the thousands; null when it is not one. */
    function numberOf(value) {
      const s = String(value === undefined || value === null ? '' : value).replace(/\s/g, '').replace(',', '.');
      return s !== '' && Number.isFinite(Number(s)) ? Number(s) : null;
    }
    /**
     * The values typed for "is any of" and "is between": parted by a semicolon (and two points for a span), else by a comma. A comma
     * within a number is a decimal comma when there is a comma with a space after it as well, as in "1,5, 3".
     * @param {any} value @param {boolean} numeric @param {boolean} [span] @returns {string[]}
     */
    function partsOf(value, numeric, span = false) {
      const s = String(value === undefined || value === null ? '' : value);
      const list = Array.isArray(value) ? value : span && s.includes('..') ? s.split('..') : s.includes(';') ? s.split(';') : numeric && /,\s/.test(s) ? s.split(/,\s+/) : s.split(',');
      return list.map((x) => String(x).trim()).filter((x) => x !== '');
    }
    /**
     * What is wrong with the value of a condition on a column of a type, or '': a value left out, or one the column cannot hold, which
     * would find nothing without saying why.
     * @param {any} it @param {string} type @returns {string}
     */
    function valueError(it, type) {
      if (it.cmp === 'empty' || it.cmp === 'notempty') return '';
      const name = it.column;
      const text = it.cmp === 'contains' || it.cmp === 'startswith';
      const numeric = NUMERIC.test(type || '');
      const many = it.cmp === 'in' || it.cmp === 'between';
      const values = many ? partsOf(it.value, numeric, it.cmp === 'between') : [String(it.value === undefined || it.value === null ? '' : it.value).trim()].filter(Boolean);
      if (!values.length) return D.t('fraga.err.value', { column: name });
      if (it.cmp === 'between' && values.length !== 2) return D.t('fraga.err.between', { column: name });
      if (text) return '';
      if (numeric) { const bad = values.find((v) => numberOf(v) === null); return bad === undefined ? '' : D.t('fraga.err.number', { column: name, value: bad }); }
      if (type === 'boolean') { const bad = values.find((v) => !TRUE_WORDS.concat(FALSE_WORDS).includes(v.toLowerCase())); return bad === undefined ? '' : D.t('fraga.err.boolean', { column: name, value: bad }); }
      if (/^date/.test(type || '')) { const bad = values.find((v) => !DATE_TEXT.test(v)); return bad === undefined ? '' : D.t('fraga.err.date', { column: name, value: bad }); }
      return '';
    }
    /** What is wrong with a condition of a kind (specialCondition), or ''. @param {any} it @returns {string} */
    function specialError(it) {
      const what = D.t('fraga.special.' + it.special);
      if (it.special === 'neighbour' || it.special === 'within') return String(it.of || '').trim() ? '' : D.t('fraga.err.value', { column: what });
      if (it.special === 'place') return D.require('ui/soka/place-form').complete(it.place || {}) ? '' : D.t('fraga.err.place');
      if (it.special !== 'property') return '';
      const v = String(it.value === undefined || it.value === null ? '' : it.value).trim();
      if (!v) return D.t('fraga.err.value', { column: it.name || what });
      return /^[<>]/.test(it.cmp || '') && numberOf(v) === null ? D.t('fraga.err.number', { column: it.name || what, value: v }) : '';
    }
    /** A text that holds or begins with another, whatever the case (data/datasets). @param {string} expr @param {any} value @param {'contains'|'startswith'} mode @param {(text: string) => string} [write] */
    const holds = (expr, value, mode, write = literal) => datasets.holdsText(expr, value, mode, write);

    /** Metadata the compiler needs: short names and columns of the primary and joined datasets. */
    async function metasFor(spec) {
      const ids = [spec.from && spec.from.datasetId].concat((spec.joins || []).map((j) => j.datasetId)).filter(Boolean);
      const out = new Map();
      for (const id of ids) {
        if (out.has(id)) continue;
        const meta = await datasets.get(id);
        if (!meta) throw new Error(D.t('fraga.err.missing'));
        out.set(id, { id, name: meta.name, shortName: meta.shortName || '', kind: meta.kind || '', columns: await datasets.columns(id) });
      }
      return out;
    }

    /** Problems a spec has before it can run; an empty list means it compiles. */
    function validate(spec, metas) {
      const errors = [];
      if (!spec || !spec.from || !metas.get(spec.from.datasetId)) { errors.push(D.t('fraga.err.nofrom')); return errors; }
      const sources = [metas.get(spec.from.datasetId)].concat((spec.joins || []).map((j) => metas.get(j.datasetId)));
      (spec.joins || []).forEach((j, i) => {
        if (!sources[i + 1]) errors.push(D.t('fraga.err.missing'));
        else if (!sources[i + 1].shortName) errors.push(D.t('fraga.err.shortname', { name: sources[i + 1].name }));
        if (!j.on || !j.on.length || j.on.some((o) => !o.left || !o.right)) errors.push(D.t('fraga.err.join', { name: sources[i + 1] ? sources[i + 1].name : '' }));
      });
      const has = (c) => { const s = sources[c.source || 0]; return !!s && s.columns.some((x) => x.name === c.column); };
      if (!spec.columns || !spec.columns.length) errors.push(D.t('fraga.err.nocolumns'));
      for (const c of spec.columns || []) if (!has(c)) errors.push(D.t('fraga.err.column', { column: c.column }));
      const walk = (g) => {
        for (const it of (g && g.items) || []) {
          if (it.items) { walk(it); continue; }
          if (!it.special && !has(it)) { errors.push(D.t('fraga.err.column', { column: it.column })); continue; }
          const wrong = it.special ? specialError(it) : valueError(it, sources[it.source || 0].columns.find((x) => x.name === it.column).type);
          if (wrong) errors.push(wrong);
        }
      };
      walk(spec.where);
      return errors;
    }

    /** The nodes a text points at: its id, or its name. */
    const nodesNamed = (text) => `(select id from data where id = ${literal(String(text))} or namn = ${literal(String(text))})`;
    /**
     * A condition that belongs to a kind of dataset, on the main table.
     * property: an element with a value in a property set; neighbour: a node one step from another; within: a node some steps
     * away; place: a row inside an area, and bcf: an issue in a state (open, progress, done, notdone, overdue), whose rows `prepare`
     * has found.
     * @param {any} it @returns {string}
     */
    function specialCondition(it) {
      switch (it.special) {
        case 'property': {
          const v = it.value === undefined || it.value === null ? '' : String(it.value);
          const n = numberOf(v);
          // A yes or no is kept as true or false, and a number may be written in more than one way.
          const word = TRUE_WORDS.slice(1).includes(v.toLowerCase()) ? 'true' : FALSE_WORDS.slice(1).includes(v.toLowerCase()) ? 'false' : '';
          const same = `(varde = ${literal(v)}${word ? ` or lower(varde) = '${word}'` : ''}${n === null ? '' : ` or tal = ${n}`})`;
          const test = it.cmp === 'contains' ? holds('varde', v, 'contains')
            : it.cmp === '>' || it.cmp === '<' || it.cmp === '>=' || it.cmp === '<=' ? `tal ${it.cmp} ${n === null ? 'null' : n}`
              : it.cmp === '!=' ? `not coalesce(${same}, 0)` : same;
          return `t0.${q('id')} in (select id from _properties where uppsattning = ${literal(String(it.set || ''))} and namn = ${literal(String(it.name || ''))} and ${test})`;
        }
        case 'neighbour': {
          const nodes = nodesNamed(it.of);
          return `t0.${q('id')} in (select mal from _edges where kalla in ${nodes} union select kalla from _edges where mal in ${nodes})`;
        }
        case 'within': {
          const steps = Math.max(1, Math.min(MAX_STEPS, Math.trunc(Number(it.steps) || 1)));
          return `t0.${q('id')} in (with recursive narhet(id, steg) as (select id, 0 from data where id = ${literal(String(it.of))} or namn = ${literal(String(it.of))} union select case when e.kalla = n.id then e.mal else e.kalla end, n.steg + 1 from _edges e join narhet n on e.kalla = n.id or e.mal = n.id where n.steg < ${steps}) select id from narhet)`;
        }
        case 'place':
        case 'bcf': return `t0.rowid in (${(it.rowids || []).map(Number).join(',')})`;
        // What is marked in the model now (data/selection, from the 3D view, Söka or the AI), as the rows it was when the question ran.
        case 'selection': return `t0.rowid in (${(it.rowids || []).map(Number).filter(Number.isFinite).join(',')})`;
        default: return '';
      }
    }
    /** The states an issue can be asked for: what its status means (data/issues rank), and overdue. */
    const ISSUE_STATES = ['open', 'progress', 'done', 'notdone', 'overdue'];
    /**
     * The rows of a dataset of BCF topics whose issue is in a state. What a status means is data/issues' (also the Swedish review
     * statuses), so it is read here rather than written as SQL; overdue is a due date before today on an issue not done.
     * @param {string} id @param {string} state @returns {Promise<number[]>}
     */
    async function issueRows(id, state) {
      const datasets = D.require('data/datasets');
      const names = (await datasets.columns(id)).map((c) => c.name);
      const rows = await datasets.query(id, { withRowId: true });
      const si = names.indexOf('topic_status') + 1;
      const di = names.indexOf('due_date') + 1;
      const today = new Date().toISOString().slice(0, 10);
      return D.ensure(['issues'], () => {
        const issues = D.require('data/issues');
        // An issue whose status says nothing the app knows is open until it is said to be done.
        const want = { open: [0, 3], progress: [1], done: [2], notdone: [0, 1, 3] }[state];
        return rows.filter((r) => {
          const rank = issues.rank(si > 0 ? r[si] : null);
          if (state === 'overdue') return rank !== 2 && di > 0 && !!r[di] && String(r[di]).slice(0, 10) < today;
          return (want || [0, 3]).includes(rank);
        }).map((r) => Number(r[0]));
      });
    }
    /**
     * Find the rows of the conditions that need more than SQL. Done on a copy, so that the rows are not kept in a saved list.
     * @param {any} spec @returns {Promise<any>} the spec to compile
     */
    async function prepare(spec) {
      const copy = JSON.parse(JSON.stringify(spec));
      const walk = async (g) => {
        for (const it of (g && g.items) || []) {
          if (it.items) await walk(it);
          else if (it.special === 'selection') {
            const sel = D.require('data/selection').get();
            it.rowids = sel && sel.datasetId === spec.from.datasetId ? sel.rowids.slice() : [];
          } else if (it.special === 'place') {
            const area = D.require('ui/soka/place-form').areaOf(it.place || {});
            // The search by place is the group 'maps' (src/boot.js).
            it.rowids = (await D.ensure(['maps'], () => D.require('data/spatial-search').rowsWithin(spec.from.datasetId, area))) || [];
          } else if (it.special === 'bcf') it.rowids = await issueRows(spec.from.datasetId, it.state);
        }
      };
      await walk(copy.where);
      return copy;
    }

    /** The conditions of a question that say what a value is not. @param {any} spec @returns {any[]} */
    function notsOf(spec) {
      const walk = (/** @type {any} */ g) => ((g && g.items) || []).flatMap((/** @type {any} */ it) => (it.items ? walk(it) : it.cmp === '!=' && (!it.special || it.special === 'property') ? [it] : []));
      return walk(spec && spec.where);
    }
    /** The name of the column that says whether a row has no value where the question says what it is not (countEmpties). */
    const NO_VALUE = '_no_value';
    /**
     * The SQL of a spec. Column references use t0 (data) and t1… (joined short names). A value that is missing is not the one a
     * condition of `!=` names, so its row is found too, in a column as in a property (S5).
     * @param {any} spec @param {Map<string, any>} metas @param {{empties?: boolean}} [options] empties: also the column NO_VALUE
     */
    function compile(spec, metas, options = {}) {
      const errors = validate(spec, metas);
      if (errors.length) throw new Error(errors[0]);
      const sources = [metas.get(spec.from.datasetId)].concat((spec.joins || []).map((j) => metas.get(j.datasetId)));
      const ref = (c) => `t${c.source || 0}.${q(c.column)}`;
      const typeOf = (c) => { const s = sources[c.source || 0]; const col = s && s.columns.find((x) => x.name === c.column); return col ? col.type : 'text'; };
      const anyAgg = (spec.columns || []).some((c) => c.agg);
      const used = new Set();
      const aliasOf = (c) => {
        let base = c.alias || (c.agg ? `${c.agg}_${c.column}` : c.column);
        let alias = base; let n = 2;
        while (used.has(alias)) alias = `${base}_${n++}`;
        used.add(alias);
        return alias;
      };
      const selectParts = []; const groupParts = []; const aliases = [];
      for (const c of spec.columns || []) {
        const alias = aliasOf(c);
        aliases.push(alias);
        if (c.agg) {
          const fn = AGG_SQL[c.agg] || 'count';
          selectParts.push(`${fn}(${ref(c)}${c.agg === 'count_distinct' ? ')' : ''}) as ${q(alias)}`);
        } else {
          selectParts.push(`${ref(c)} as ${q(alias)}`);
          if (anyAgg) groupParts.push(ref(c));
        }
      }
      const fromParts = [`${q('data')} t0`];
      (spec.joins || []).forEach((j, i) => {
        const s = sources[i + 1];
        const on = j.on.map((o) => `t0.${q(o.left)} = t${i + 1}.${q(o.right)}`).join(' and ');
        fromParts.push(`${j.type === 'left' ? 'left join' : 'join'} ${q(s.shortName)} t${i + 1} on ${on}`);
      });
      const cond = (it) => {
        if (it.special) return specialCondition(it);
        if (it.items) { const inner = it.items.map(cond).filter(Boolean); return inner.length ? '(' + inner.join(it.op === 'or' ? ' or ' : ' and ') + ')' : ''; }
        const r = ref(it); const ty = typeOf(it); const v = it.value;
        switch (it.cmp) {
          case 'empty': return `(${r} is null or cast(${r} as text) = '')`;
          case 'notempty': return `(${r} is not null and cast(${r} as text) != '')`;
          case 'contains': return holds(`cast(${r} as text)`, v, 'contains');
          case 'startswith': return holds(`cast(${r} as text)`, v, 'startswith');
          case 'in': { const list = partsOf(v, NUMERIC.test(ty || '')); return list.length ? `${r} in (${list.map((s) => typed(s, ty)).join(', ')})` : ''; }
          case 'between': { const pair = partsOf(v, NUMERIC.test(ty || ''), true); return pair.length >= 2 ? `${r} between ${typed(pair[0], ty)} and ${typed(pair[1], ty)}` : ''; }
          case '!=': return `(${r} is null or ${r} != ${typed(v, ty)})`;
          case '>': case '>=': case '<': case '<=': return `${r} ${it.cmp} ${typed(v, ty)}`;
          default: return `${r} = ${typed(v, ty)}`;
        }
      };
      const where = spec.where ? cond(spec.where) : '';
      const without = (/** @type {any} */ it) => (it.special ? `t0.${q('id')} in (select id from _properties where uppsattning = ${literal(String(it.set || ''))} and namn = ${literal(String(it.name || ''))} and coalesce(varde, '') = '')` : cond(Object.assign({}, it, { cmp: 'empty' })));
      if (options.empties) selectParts.push(`(${notsOf(spec).map(without).join(' or ') || '0'}) as ${q(NO_VALUE)}`);
      const order = (spec.orderBy || []).filter((o) => aliases.includes(o.alias)).map((o) => `${q(o.alias)} ${o.dir === 'desc' ? 'desc' : 'asc'}`);
      let sql = `select ${selectParts.join(', ')}\nfrom ${fromParts.join('\n  ')}`;
      if (where) sql += `\nwhere ${where}`;
      if (groupParts.length) sql += `\ngroup by ${groupParts.join(', ')}`;
      if (order.length) sql += `\norder by ${order.join(', ')}`;
      const limit = spec.limit === null || spec.limit === undefined ? DEFAULT_LIMIT : Number(spec.limit);
      if (limit > 0) sql += `\nlimit ${Math.floor(limit)}`;
      return { sql, aliases, sources: sources.map((s) => s.id) };
    }

    /**
     * The rows of the main dataset that the question finds, as SQL that gives their rowids (for marking them in the model). The
     * columns, grouping, order and limit of the question play no part. @param {any} spec @param {Map<string, any>} metas
     */
    function rowidsSql(spec, metas) {
      const plain = Object.assign({}, spec, { columns: [{ source: 0, column: (metas.get(spec.from.datasetId).columns[0] || {}).name }], orderBy: [], limit: 0 });
      const { sql } = compile(plain, metas);
      return sql.replace(/^select [^\n]*\n/, 'select distinct t0.rowid\n');
    }
    /** Mark the question's rows in its main dataset (data/selection); the 3D view of a model shows them. @param {any} spec */
    async function markRows(spec) {
      const metas = await metasFor(spec);
      const sql = rowidsSql(await prepare(spec), metas);
      // data/query resolves the joined datasets by their short names, as the question itself runs.
      const res = await query.select(spec.from.datasetId, sql, { limit: 1000000 });
      return D.require('data/selection').set({ datasetId: spec.from.datasetId, rowids: (res.values || []).map((r) => Number(r[0])), label: D.t('soka.tabs.fraga') });
    }
    /** Compile and run; the result has the same shape as data/query.select plus the SQL. One row more than the question's limit is asked for, so that `truncated` tells when there are more. */
    async function run(spec, options = {}) {
      const metas = await metasFor(spec);
      const ready = await prepare(spec); const { sql, aliases } = compile(ready, metas);
      const limit = options.limit || Math.floor(Number(spec.limit)) || DEFAULT_LIMIT;
      const res = await query.select(spec.from.datasetId, compile(Object.assign(ready, { limit: limit + 1 }), metas).sql, { limit });
      return Object.assign({ sql, aliases }, res);
    }
    /**
     * How many rows of the main dataset find nothing in each joined one (P-1206): a join leaves them out without a word, often for a
     * space or a capital. The question's conditions play no part. @param {any} spec
     * @returns {Promise<Array<{name: string, type: string, rows: number, missed: number, near: number}>>} for the joins that miss some;
     *   near: how many of them would find one if spaces at the ends and capitals did not count
     */
    async function unmatched(spec) {
      const metas = await metasFor(spec); const out = [];
      if (validate(spec, metas).length) return out;
      for (const j of spec.joins || []) {
        const meta = metas.get(j.datasetId); const plain = (r) => `lower(trim(cast(${r} as text)))`;
        const side = (as, key) => `left join (select distinct ${j.on.map((o, i) => `${key(q(o.right))} as k${i}`).join(', ')}, 1 as hit from ${q(meta.shortName)}) ${as} on ${j.on.map((o, i) => `${key('t0.' + q(o.left))} = ${as}.k${i}`).join(' and ')}`;
        const res = await query.select(spec.from.datasetId, `select count(*), sum(x.hit is null), sum(x.hit is null and n.hit is not null)\nfrom "data" t0 ${side('x', (r) => r)} ${side('n', plain)}`, { limit: 1 });
        const [rows, missed, near] = ((res.values || [])[0] || []).map(Number);
        if (missed) out.push({ name: meta.shortName || meta.name, type: j.type || 'inner', rows, missed, near: near || 0 });
      }
      return out;
    }
    /** The question without the limit on what is shown, which cuts what is kept only when the person wrote it. @param {any} spec */
    const whole = (spec) => (spec.limitOwn || (spec.limit && Number(spec.limit) !== DEFAULT_LIMIT) ? spec : Object.assign({}, spec, { limit: 0 }));
    /** How many rows the question keeps as a dataset. @param {any} spec @returns {Promise<number>} */
    async function count(spec) {
      const { sql } = compile(await prepare(whole(spec)), await metasFor(spec));
      return Number(((await query.select(spec.from.datasetId, `select count(*) from (${sql})`, { limit: 1 })).values[0] || [0])[0]);
    }
    /**
     * How many of the question's rows have no value where it says what the value is not. A question that sums or counts has no such
     * rows of its own, and gives 0. @param {any} spec @returns {Promise<number>}
     */
    async function countEmpties(spec) {
      if (!notsOf(spec).length || (spec.columns || []).some((/** @type {any} */ c) => c.agg)) return 0;
      const { sql } = compile(await prepare(whole(spec)), await metasFor(spec), { empties: true });
      return Number(((await query.select(spec.from.datasetId, `select sum(${q(NO_VALUE)}) from (${sql})`, { limit: 1 })).values[0] || [0])[0]) || 0;
    }
    /** The result as a new dataset: every row, or as many as the person asked for. */
    async function toDataset(spec, name) {
      const metas = await metasFor(spec);
      const { sql } = compile(await prepare(whole(spec)), metas);
      return query.createDataset(spec.from.datasetId, sql, { name, source: { kind: 'derived', op: 'query', sql, spec } });
    }
    /** The comparisons' names in the texts (fraga.cmp.*). @type {Record<string, string>} */
    const CMP_KEYS = { '=': 'eq', '!=': 'ne', '>': 'gt', '>=': 'ge', '<': 'lt', '<=': 'le', contains: 'contains', startswith: 'startswith', in: 'in', between: 'between', empty: 'empty', notempty: 'notempty' };
    const compared = (name, it) => `${name} ${D.t('fraga.cmp.' + (CMP_KEYS[it.cmp] || 'eq'))}${it.value === undefined || it.value === null || it.value === '' || /empty/.test(it.cmp) ? '' : ' ' + (Array.isArray(it.value) ? it.value.join('; ') : it.value)}`;
    /**
     * Values to choose from for a condition: those of a property, or of a column of text with few of them. @param {string} id
     * @param {any} it a condition @returns {Promise<string[]>}
     */
    async function valuesFor(id, it) {
      const MAX = 40;
      const handle = await datasets.ensureOpen(id);
      const col = it.special ? null : handle.columns.find((c) => c.name === it.column);
      if (!it.special && (!col || col.type !== 'text')) return [];
      const res = it.special
        ? await handle.engine.exec(`select varde, count(*) from _properties where uppsattning = ? and namn = ? and varde is not null group by 1 order by 2 desc, 1 limit ${MAX}`, [String(it.set || ''), String(it.name || '')])
        : await handle.engine.exec(`select ${q(it.column)}, count(*) from data where ${q(it.column)} is not null group by 1 order by 2 desc, 1 limit ${MAX + 1}`);
      const values = (res[0] ? res[0].values : []).map((r) => String(r[0])).filter((v) => v.length <= 80);
      return !it.special && values.length > MAX ? [] : values.map((v) => (it.special && /^(true|false)$/i.test(v) ? D.t(/true/i.test(v) ? 'common.yes' : 'common.no') : v));
    }
    /** The question in words: "befolkning + kommuner: region, Summa av antal; antal är större än 1". */
    function describe(spec, metas) {
      const names = [spec.from && metas.get(spec.from.datasetId)].concat((spec.joins || []).map((j) => metas.get(j.datasetId))).filter(Boolean).map((m) => m.shortName || m.name);
      const cols = (spec.columns || []).map((c) => (c.agg ? D.t('fraga.agg.on', { agg: D.t('fraga.agg.' + c.agg), column: c.column }) : c.column));
      const special = (it) => (it.special === 'property' ? compared(it.name, it) : it.special === 'place' ? D.t('fraga.special.place') + ' ' + D.require('ui/soka/place-form').describe(it.place || {}) : D.t('fraga.special.' + it.special) + (it.of ? ' ' + it.of : ''));
      // A group within another says with its brackets what goes together.
      const said = (g, inner) => { const parts = ((g && g.items) || []).map((it) => (it.items ? said(it, true) : it.special ? special(it) : compared(it.column, it))).filter(Boolean); const text = parts.join(` ${D.t(g && g.op === 'or' ? 'fraga.join.or' : 'fraga.join.and')} `); return inner && parts.length > 1 ? `(${text})` : text; };
      const top = spec.where && (spec.where.items || []).length === 1 && spec.where.items[0].items ? spec.where.items[0] : spec.where; const conds = said(top, false);
      return `${names.join(' + ')}: ${cols.join(', ')}${conds ? '; ' + conds : ''}`;
    }
    /** An empty spec for a dataset. */
    function empty(datasetId) { return { from: { datasetId }, joins: [], columns: [], where: { op: 'and', items: [] }, orderBy: [], limit: DEFAULT_LIMIT }; }

    return { count, countEmpties, unmatched, AGGS, CMP, CMP_KEYS, valuesFor, valueError, holds, DEFAULT_LIMIT, MAX_STEPS, ISSUE_STATES, issueRows, prepare, compile, validate, metasFor, run, toDataset, describe, empty, literal, typed, rowidsSql, markRows };
  });
})();
