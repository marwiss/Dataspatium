// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Validation rules ("förväntningar") per dataset: not null, unique, range, allowed and forbidden values,
 * patterns and ready-made formats, length, surplus whitespace, values that can be read as a type, Nordic
 * identity numbers, comparisons between columns, values found in another dataset, completeness, outliers
 * and free SQL conditions. Rules are stored in the dataset's metadata (`_meta.rules`), so they travel with
 * the SQLite file, bundles and backups. Running them counts the rows that break each rule, keeps a few
 * examples, logs a `validate` entry and can turn the failing rows into a new dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rules', ['data/datasets', 'data/profile', 'analysis/regex', 'engines/sqlite', 'data/column-names'], (datasets, profile, regex, sqlite, colNames) => {
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const TYPES = ['notnull', 'unique', 'range', 'inset', 'not_in', 'regex', 'format', 'length', 'whitespace', 'parsable', 'identifier', 'compare', 'reference', 'completeness', 'outliers', 'sql'];
    /** Ready-made patterns for the format rule (JavaScript regular expressions, as in the regex rule). */
    const FORMATS = {
      email: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
      url: '^https?://[^\\s/$.?#][^\\s]*$',
      iso_date: '^\\d{4}-\\d{2}-\\d{2}$',
      se_postnr: '^\\d{3} ?\\d{2}$',
      se_kommunkod: '^\\d{4}$',
      se_lanskod: '^\\d{2}$',
      postnr4: '^\\d{4}$',
      fi_postnr: '^\\d{5}$',
      is_postnr: '^\\d{3}$',
    };
    /** Identity numbers checked by dm_valid_id() in the SQLite engine. */
    const ID_KINDS = ['se_pnr', 'se_orgnr', 'no_fnr', 'dk_cpr', 'fi_hetu', 'is_kt', 'de_idnr', 'de_stnr', 'de_svnr'];
    const OPERATORS = { lt: '<', le: '<=', eq: '=', ne: '!=', ge: '>=', gt: '>' };
    const PARSERS = { number: 'dm_parse_number(%s, NULL)', integer: 'dm_parse_number(%s, NULL)', date: 'dm_parse_date(%s, NULL)', datetime: 'dm_parse_datetime(%s, NULL)', boolean: 'dm_parse_bool(%s)' };
    /** A value as the text it is known by in another dataset: 180 is the same number whether its column holds whole numbers, decimals or text. @param {string} c */
    const keyOf = (c) => `case when typeof(${c}) = 'real' and ${c} = round(${c}) and abs(${c}) < 1e15 then cast(cast(${c} as integer) as text) else cast(${c} as text) end`;
    const newId = () => 'rule_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    // Where semicolons or lines part the values, a comma belongs to one of them (1,5; Kungsgatan 5, Umeå).
    const splitValues = (text, numeric = false) => String(text || '').split(/[\n;]/.test(String(text || '')) ? /[\n;]/ : numeric && /,\s/.test(String(text)) ? /,\s+/ : /,/).map((s) => s.trim()).filter(Boolean);
    const BOOL = { ja: 1, sant: 1, true: 1, yes: 1, 1: 1, nej: 0, falskt: 0, false: 0, no: 0, 0: 0 };
    const isNumeric = (columns, name) => { const c = (columns || []).find((x) => x.name === name); return !!c && (c.type === 'integer' || c.type === 'number'); };
    // A limit as people write it, 2 600,5 too; what is no number is said, for as text every row would break the rule.
    const bound = (v, numeric, type = '') => {
      if (!numeric && (type === 'date' || type === 'datetime') && !/^\d{4}(-\d{2}(-\d{2}([ T].*)?)?)?$/.test(String(v).trim())) throw new Error(D.t('rules.err.date', { value: String(v) }));
      if (!numeric) return String(v).trim();
      const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
      if (!Number.isFinite(n)) throw new Error(D.t('rules.err.number', { value: String(v) }));
      return n;
    };

    /** The values of a list rule as the column holds them (1 811,2 for a number, Ja for yes/no), with the SQL that compares them. */
    function valuesOf(rule, columns) {
      const c = (columns || []).find((x) => x.name === rule.column); const type = c ? c.type : 'text'; const values = splitValues(rule.values, isNumeric(columns, rule.column));
      const text = !['integer', 'number', 'boolean'].includes(type);
      const params = values.map((v) => {
        if (text) return bound(v, false, type);
        if (type !== 'boolean') return bound(v, true);
        const yes = BOOL[v.toLowerCase()];
        if (yes === undefined) throw new Error(D.t('rules.err.boolean', { value: v }));
        return yes;
      });
      return { left: text ? `cast(${q(rule.column)} as text)` : q(rule.column), marks: values.map(() => '?').join(', ') || "''", params };
    }
    /** The limits given, in the column's own type; the lower one over the upper would let no row through. */
    function limits(rule, numeric, type) {
      const of = (v) => (v === undefined || v === null || v === '' ? null : bound(v, numeric, type));
      const min = of(rule.min); const max = of(rule.max);
      if (min !== null && max !== null && min > max) throw new Error(D.t('rules.err.order'));
      return { min, max };
    }

    async function list(id) { const meta = await datasets.get(id); return Array.isArray(meta && meta.rules) ? meta.rules : []; }
    async function save(id, rules) { await datasets.updateMeta(id, { rules }); return rules; }
    async function add(id, rule) {
      const rules = await list(id);
      const record = Object.assign({ id: newId() }, rule);
      rules.push(record);
      await save(id, rules);
      return record;
    }
    /** Whether two rules are of the same kind on the same columns, as a suggestion may be of one there is. @param {any} a @param {any} b */
    const same = (a, b) => a.type === b.type && (a.column || '') === (b.column || '') && JSON.stringify(a.columns || []) === JSON.stringify(b.columns || []);
    async function remove(id, ruleId) { const rules = (await list(id)).filter((r) => r.id !== ruleId); await save(id, rules); return rules; }
    /** A rule taken away put back where it stood, beside what has been added since (B7). @param {string} id @param {any} rule @param {number} at its place in the list @returns {Promise<any[]>} */
    async function putBack(id, rule, at) { const rules = (await list(id)).slice(); if (!rules.some((r) => r.id === rule.id)) { rules.splice(Math.min(Math.max(at, 0), rules.length), 0, rule); await save(id, rules); } return rules; }

    /** SQL condition of a value that is missing: none, or only blanks. The one Kontrollera counts by too (K2, P-3326). @param {string} name the column's */
    const missing = (name) => `(${q(name)} is null or trim(cast(${q(name)} as text), char(9, 10, 13, 32, 160)) = '')`;

    /**
     * SQL condition (with params) that is true for the rows that BREAK the rule. `prepared` carries what
     * prepare() worked out from the data: the lookup table of a reference rule, the limits of an outlier rule.
     */
    function violation(rule, columns, prepared = {}) {
      const col = rule.column ? q(rule.column) : null;
      const filled = `${col} is not null and cast(${col} as text) != ''`;
      switch (rule.type) {
        case 'not_in': { const l = valuesOf(rule, columns); return { sql: `(${col} is not null and ${l.left} in (${l.marks}))`, params: l.params }; }
        case 'format': return { sql: `(${filled} and not (cast(${col} as text) regexp ?))`, params: [FORMATS[rule.format] || FORMATS.email] };
        case 'whitespace': return { sql: `(${col} is not null and cast(${col} as text) != dm_squish(cast(${col} as text)))`, params: [] };
        case 'parsable': {
          const parse = (PARSERS[rule.target] || PARSERS.number).replace('%s', col);
          const integer = rule.target === 'integer' ? ` or ${parse} != round(${parse})` : '';
          return { sql: `(${filled} and (${parse} is null${integer}))`, params: [] };
        }
        case 'identifier': return { sql: `(${filled} and dm_valid_id(${col}, ?) = 0)`, params: [ID_KINDS.includes(rule.kind) ? rule.kind : 'se_pnr'] };
        case 'compare': return { sql: `(${col} is not null and ${q(rule.column2)} is not null and not (${col} ${OPERATORS[rule.operator] || '<='} ${q(rule.column2)}))`, params: [] };
        case 'reference': return { sql: `(${filled} and ${keyOf(col)} not in (select v from temp.${prepared.table}))`, params: [] };
        case 'outliers': return { sql: `(${col} is not null and (${col} < ? or ${col} > ?))`, params: [prepared.low, prepared.high] };
        case 'completeness': case 'notnull': return { sql: missing(rule.column), params: [] };
        case 'unique': {
          const cols = (rule.columns && rule.columns.length ? rule.columns : [rule.column]).map(q);
          return { sql: `(${cols.join(', ')}) in (select ${cols.join(', ')} from data group by ${cols.join(', ')} having count(*) > 1)`, params: [] };
        }
        case 'range': {
          const numeric = isNumeric(columns, rule.column);
          const parts = []; const params = []; const c = (columns || []).find((x) => x.name === rule.column); const lim = limits(rule, numeric, c ? c.type : '');
          if (lim.min !== null) { parts.push(`${col} < ?`); params.push(lim.min); }
          if (lim.max !== null) { parts.push(`${col} > ?`); params.push(/^date/.test(c ? c.type : '') ? lim.max + '\uffff' : lim.max); } // the whole of the last month or day
          return { sql: `(${col} is not null and (${parts.join(' or ') || '0'}))`, params };
        }
        case 'inset': { const l = valuesOf(rule, columns); return { sql: `(${col} is not null and ${l.left} not in (${l.marks}))`, params: l.params }; }
        case 'regex':
          try { RegExp(String(rule.pattern || '')); } catch (_err) { throw new Error(D.t('rules.err.pattern', { value: String(rule.pattern) })); }
          return { sql: `(${col} is not null and not (cast(${col} as text) regexp ?))`, params: [String(rule.pattern || '')] };
        case 'length': {
          const parts = []; const params = []; const lim = limits(rule, true);
          if (lim.min !== null) { parts.push(`length(cast(${col} as text)) < ?`); params.push(lim.min); }
          if (lim.max !== null) { parts.push(`length(cast(${col} as text)) > ?`); params.push(lim.max); }
          return { sql: `(${col} is not null and (${parts.join(' or ') || '0'}))`, params };
        }
        case 'sql': return { sql: `not (${rule.expression || '1'})`, params: [] };
        default: throw new Error(D.t('rules.err.type', { type: rule.type }));
      }
    }

    /**
     * Human-readable rule text in the UI language (dialogs, logs and reports). `read` says a column by the heading people see (`readerOf`, K5);
     * without it the name code uses stands. @param {any} rule @param {(name: string) => string} [read]
     */
    function describe(rule, read = (name) => name) {
      // A short list is written out, for a number of values says little.
      const listed = () => { const v = splitValues(rule.values); return v.length <= 4 ? { n: v.length, values: v.join('; ') } : { n: v.length, values: v.slice(0, 3).join('; ') + ' …' }; };
      const cols = (rule.columns && rule.columns.length ? rule.columns : [rule.column]).map((c) => read(c)).join(' + ');
      const none = (v) => v === undefined || v === null || v === ''; const bound = (v) => (none(v) ? '…' : v);
      switch (rule.type) {
        case 'notnull': return D.t('rules.describe.notnull', { column: read(rule.column) });
        case 'unique': return D.t('rules.describe.unique', { cols });
        case 'range': if (none(rule.min) !== none(rule.max)) return D.t(none(rule.max) ? 'rules.describe.least' : 'rules.describe.most', { column: read(rule.column), value: none(rule.max) ? rule.min : rule.max });
          return D.t('rules.describe.range', { column: read(rule.column), min: bound(rule.min), max: bound(rule.max) });
        case 'inset': return D.t('rules.describe.inset', Object.assign({ column: read(rule.column) }, listed()));
        case 'regex': return D.t('rules.describe.regex', { column: read(rule.column), pattern: rule.pattern });
        case 'length': return D.t('rules.describe.length', { column: read(rule.column), min: bound(rule.min), max: bound(rule.max) });
        case 'sql': return D.t('rules.describe.sql', { expression: rule.expression });
        case 'not_in': return D.t('rules.describe.not_in', Object.assign({ column: read(rule.column) }, listed()));
        case 'format': return D.t('rules.describe.format', { column: read(rule.column), format: D.t('rules.format.' + (rule.format || 'email')) });
        case 'whitespace': return D.t('rules.describe.whitespace', { column: read(rule.column) });
        case 'parsable': return D.t('rules.describe.parsable', { column: read(rule.column), target: D.t('type.' + (rule.target || 'number')) });
        case 'identifier': return D.t('rules.describe.identifier', { column: read(rule.column), kind: D.t('rules.id.' + (rule.kind || 'se_pnr')) });
        case 'compare': return D.t('rules.describe.compare', { column: read(rule.column), op: (OPERATORS[rule.operator] || '<=').replace('<=', '≤').replace('>=', '≥').replace('!=', '≠'), column2: read(rule.column2) });
        case 'reference': return D.t('rules.describe.reference', { column: read(rule.column), dataset: rule.datasetName || '', refColumn: rule.refColumn });
        case 'completeness': return D.t('rules.describe.completeness', { column: read(rule.column), share: Number(rule.minShare) || 0 });
        case 'outliers': return D.t(rule.method === 'iqr' ? 'rules.describe.outliers.iqr' : 'rules.describe.outliers.sd', { column: read(rule.column), factor: Number(rule.factor) || (rule.method === 'iqr' ? 1.5 : 3) });
        default: return String(rule.type);
      }
    }

    /** What the columns of a rule are called in SQL, R and Python, as the tip of its words, where that is another name than the one read (K5). @param {any} rule @param {(name: string) => string} read @returns {string|null} */
    const codeNames = (rule, read) => { const other = Array.from(new Set([...(rule.columns || []), rule.column, rule.column2])).filter((c) => c && read(c) !== c); return other.length ? D.t('colname.code', { name: other.join(', ') }) : null; };
    /** The columns of an open dataset by their headings. @param {any} handle */
    const readerOf = (handle) => colNames.readerOf(handle.columns, handle.meta);

    /** How long a condition in SQL may take over a copy of the dataset, in milliseconds. */
    const LIMITS = { sql: 10000 };
    /** What can go on without an end in a condition: a pattern, or a question of its own (WITH RECURSIVE). Others are done after one round of the rows. */
    const ENDLESS = /regex|select/i;
    /**
     * A rule goes along with a dataset that is received and is tried as soon as the table is shown, while a pattern such as (a+)+$ may take
     * for ever and cannot be stopped where the dataset stands open. So it is tried beside it first (P-3209): a pattern in the matching worker
     * (analysis/regex), a condition over a copy of the file. What takes too long is ended there, and the dataset, with what is not saved, is
     * never in it. The answer holds until the content is another. @param {any} rule @param {any} handle
     */
    async function endsInTime(rule, handle) {
      const sql = rule.type === 'sql'; if (sql ? !ENDLESS.test(String(rule.expression || '')) : rule.type !== 'regex') return;
      const now = datasets.contentMarker(handle.meta.id); const key = JSON.stringify([rule.type, rule.column, sql ? rule.expression : rule.pattern]);
      if (!handle.tried || handle.tried.content !== now) handle.tried = { content: now, rules: new Map() };
      const known = handle.tried.rules;
      if (!known.has(key)) known.set(key, (sql ? overCopy(rule, handle) : regex.guard({ engine: handle.engine }, rule.column, String(rule.pattern || ''), '')).then(() => null, (/** @type {any} */ err) => {
        if (err && (err.name === 'RegexTimeout' || err.code === 'slow')) return Object.assign(new Error(D.t('rules.err.slow')), { code: 'slow' });
        known.delete(key); return err;
      }));
      const err = await known.get(key); if (err) throw err;
    }
    async function overCopy(rule, handle) {
      const copy = new sqlite.SqliteEngine(); let timer = 0;
      try {
        const bytes = await datasets.bytesOf(handle.meta.id); await copy.start(); await copy.open(bytes);
        await Promise.race([copy.query(`select count(*) from data where ${violation(rule, handle.columns).sql}`, undefined, undefined, undefined, true),
          new Promise((_ok, no) => { timer = setTimeout(() => no(Object.assign(new Error('slow'), { code: 'slow' })), LIMITS.sql); })]);
      } finally { clearTimeout(timer); copy.terminate(); }
    }

    /**
     * What a rule needs from the data before it can be checked: a reference rule copies the other dataset's
     * values into a temporary table, an outlier rule computes its limits (mean ± k standard deviations, or
     * the quartiles ± k interquartile ranges).
     */
    async function prepare(rule, handle) {
      // A condition in SQL goes along with a dataset that is received, and is tried as soon as the table is shown: it is to read, never to change.
      if (rule.type === 'sql') {
        try { await endsInTime(rule, handle); await handle.engine.query(`select 1 from data where ${violation(rule, handle.columns).sql} limit 0`, undefined, undefined, undefined, true); }
        catch (err) { throw /DM_READ_ONLY/.test(String((err && err.message) || err)) ? new Error(D.t('rules.err.reads')) : err; }
      } else await endsInTime(rule, handle);
      if (rule.type === 'reference') {
        const other = await datasets.ensureOpen(rule.dataset);
        if (!other.columns.some((c) => c.name === rule.refColumn)) throw new Error(D.t('op.err.unknown.column', { name: rule.refColumn }));
        const res = await other.engine.exec(`select distinct ${keyOf(q(rule.refColumn))} from data where ${q(rule.refColumn)} is not null`);
        const table = '__dm_ref_' + String(rule.id || 'x').replace(/[^A-Za-z0-9_]/g, '');
        await handle.engine.execMany([`drop table if exists temp.${table}`, `create temp table ${table} (v text primary key)`]);
        const values = res[0] ? res[0].values.map((r) => r[0]) : [];
        for (let i = 0; i < values.length; i += 400) {
          const chunk = values.slice(i, i + 400);
          await handle.engine.run(`insert or ignore into temp.${table} (v) values ${chunk.map(() => '(?)').join(', ')}`, chunk);
        }
        return { table };
      }
      if (rule.type === 'outliers') {
        const c = q(rule.column);
        const [n, mean, sumSq] = (await handle.engine.exec(`select count(${c}), avg(${c}), sum(${c} * ${c}) from data`))[0].values[0].map(Number);
        if (!n) return { low: -Infinity, high: Infinity };
        if (rule.method === 'iqr') {
          const k = Number(rule.factor) || 1.5;
          const at = async (p) => { const r = await handle.engine.exec(`select ${c} from data where ${c} is not null order by ${c} limit 1 offset ${Math.floor((n - 1) * p)}`); return Number(r[0].values[0][0]); };
          const q1 = await at(0.25); const q3 = await at(0.75);
          return { low: q1 - k * (q3 - q1), high: q3 + k * (q3 - q1) };
        }
        const k = Number(rule.factor) || 3;
        const sd = n > 1 ? Math.sqrt(Math.max(0, (sumSq - n * mean * mean) / (n - 1))) : 0;
        return { low: mean - k * sd, high: mean + k * sd };
      }
      return {};
    }
    /** Whether a rule passes: no breaking rows, except completeness, which allows a share of empty values. */
    function passes(rule, failures, total) {
      if (rule.type === 'completeness') return !total || ((total - failures) / total) * 100 >= (Number(rule.minShare) || 0);
      return failures === 0;
    }

    /** An error in words the person can act on where the engine's says that a column is missing. @param {any} err */
    function wordsOf(err) {
      const text = String((err && err.message) || err); const m = /no such column: (.+?)\s*$/i.exec(text);
      return m ? D.t('op.err.unknown.column', { name: m[1] }) : /syntax error|incomplete input|unrecognized token/i.test(text) ? D.t('rules.err.sql', { message: text }) : text;
    }

    /**
     * Run rules (the stored ones by default) against the dataset.
     * @returns {Promise<{results: any[], summary: {rules: number, passed: number, failed: number, ran: string}, total: number}>}
     */
    async function run(id, rules, options = {}) {
      const handle = await datasets.ensureOpen(id);
      const all = rules || (await list(id));
      const total = Number((await handle.engine.exec('select count(*) from data'))[0].values[0][0]);
      const results = [];
      for (const rule of all) {
        try {
          const v = violation(rule, handle.columns, await prepare(rule, handle));
          // A condition of somebody's own is asked with the database locked, each time.
          const ask = (/** @type {string} */ sql) => (rule.type === 'sql' ? handle.engine.query(sql, v.params, undefined, undefined, true) : handle.engine.exec(sql, v.params));
          const failures = Number((await ask(`select count(*) from data where ${v.sql}`))[0].values[0][0]);
          const sampleColumns = rule.columns && rule.columns.length ? rule.columns : (rule.column ? [rule.column].concat(rule.type === 'compare' && rule.column2 ? [rule.column2] : []) : handle.columns.slice(0, 3).map((c) => c.name));
          const res = failures ? await ask(`select ${sampleColumns.map(q).join(', ')} from data where ${v.sql} limit 5`) : [];
          results.push({ rule, failures, total, share: total ? failures / total : 0, sample: res[0] ? res[0].values : [], sampleColumns, ok: passes(rule, failures, total) });
        } catch (err) { results.push({ rule, failures: null, total, share: 0, sample: [], sampleColumns: [], ok: false, error: wordsOf(err) }); }
      }
      const summary = { rules: all.length, passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, ran: new Date().toISOString() };
      // `quiet`: the rules are looked at beside another check (Kontrollera), which is no run to note in the history. The note is no change of the data: it goes along with the next save.
      if (all.length && !options.quiet) await datasets.appendLog(handle, 'validate', { summary, results: results.map((r) => ({ rule: r.rule.id, text: describe(r.rule, readerOf(handle)), failures: r.failures, ok: r.ok })) }, true);
      return { results, summary, total, read: readerOf(handle) };
    }

    /** New dataset with the rows that break a rule. */
    async function failingRows(id, rule, name) {
      const handle = await datasets.ensureOpen(id);
      const v = violation(rule, handle.columns, await prepare(rule, handle));
      return datasets.createFromQuery(id, `select * from data where ${v.sql}`, { params: v.params, name: name || D.t('rules.failing.name', { name: handle.meta.name, rule: describe(rule, readerOf(handle)) }), description: D.t('rules.failing.description', { name: handle.meta.name, rule: describe(rule, readerOf(handle)) }), source: { kind: 'derived', op: 'rules', parent: id, rule: describe(rule) } });
    }

    /** Column names that hint at an identity number, and the kind a name points to when it is specific. */
    const ID_NAME = /personnummer|personnr|samordningsnummer|^pnr$|organisationsnummer|orgnr|org_nr|cpr|f(ø|o|oe)dselsnummer|^fnr$|henkil(ö|o)tunnus|^hetu$|kennitala|^kt$|steuer-?\s?_?(id|nr|nummer)|^st\.?-?\s?nr\.?$|^id-?nr\.?$|(sozial|renten)versicherungs-?\s?(nr|nummer)|^(sv|rv|vs)-?\s?(nr|nummer)\.?$/i;
    const ID_HINTS = [[/organisationsnummer|orgnr|org_nr/i, 'se_orgnr'], [/cpr/i, 'dk_cpr'], [/f(ø|o|oe)dselsnummer|^fnr$/i, 'no_fnr'], [/henkil(ö|o)tunnus|^hetu$/i, 'fi_hetu'], [/kennitala|^kt$/i, 'is_kt'],
      [/steuer-?\s?_?id|^id-?nr/i, 'de_idnr'], [/steuer-?\s?_?n|^st\.?-?\s?nr/i, 'de_stnr'], [/versicherungs|^(sv|rv|vs)-?\s?n/i, 'de_svnr']];
    /** Kinds from the strictest check to the loosest, to break ties (a valid kennitala is also a valid CPR date). */
    const ID_STRICT = ['de_svnr', 'de_idnr', 'is_kt', 'no_fnr', 'fi_hetu', 'se_pnr', 'se_orgnr', 'de_stnr', 'dk_cpr'];
    /** Postcode formats a "postnummer" column may follow. */
    const POSTCODES = ['se_postnr', 'postnr4', 'fi_postnr', 'is_postnr'];

    /** Number of sampled non-empty values and how many pass each SQL test. */
    async function sampleHits(id, column, tests) {
      const handle = await datasets.ensureOpen(id);
      const sample = `(select ${q(column)} as v from data where ${q(column)} is not null limit 500)`;
      const res = await handle.engine.exec(`select count(*), ${tests.map((t) => `coalesce(sum(${t.sql}), 0)`).join(', ')} from ${sample}`, tests.flatMap((t) => t.params || []));
      const row = res[0] ? res[0].values[0].map(Number) : [0];
      return { total: row[0], hits: tests.map((t, i) => row[i + 1]) };
    }
    /** The identity number kind that at least half of a column's values pass, or null. */
    async function likelyIdKind(id, column) {
      const { total, hits } = await sampleHits(id, column, ID_KINDS.map((k) => ({ sql: `dm_valid_id(v, '${k}')` })));
      const passing = ID_KINDS.filter((k, i) => total > 0 && hits[i] >= total / 2);
      const hint = ID_HINTS.find(([re, k]) => re.test(column) && passing.includes(k));
      if (hint) return hint[1];
      const count = (k) => hits[ID_KINDS.indexOf(k)];
      passing.sort((a, b) => count(b) - count(a) || ID_STRICT.indexOf(a) - ID_STRICT.indexOf(b));
      return passing[0] || null;
    }
    /** The postcode format that most of a column's values follow, or null. */
    async function likelyPostcode(id, column) {
      const { total, hits } = await sampleHits(id, column, POSTCODES.map((f) => ({ sql: '(cast(v as text) regexp ?)', params: [FORMATS[f]] })));
      let best = null; let most = 0;
      POSTCODES.forEach((f, i) => { if (hits[i] > most) { best = f; most = hits[i]; } });
      return best && most >= total / 2 ? best : null;
    }

    /** Suggested rules from the profile: non-null and unique columns, fixed-width codes. */
    async function suggest(id) {
      const prof = await profile.profile(id);
      const out = [];
      for (const c of prof.columns) {
        if (prof.rows > 0 && c.nulls === 0) out.push({ type: 'notnull', column: c.name });
        // Measured values differ as a rule: that decimals happen to be unique is no demand on them.
        if (c.unique && prof.rows > 1 && c.type !== 'number') out.push({ type: 'unique', columns: [c.name] });
        if (c.type === 'text' && /kod|code|nummer|nr$/i.test(c.name) && typeof c.min === 'string' && /^\d+$/.test(c.min) && typeof c.max === 'string' && c.max.length === c.min.length) out.push({ type: 'regex', column: c.name, pattern: `^\\d{${c.min.length}}$` });
        // Identity numbers recognised by the column name, of the kind most values pass; e-mail addresses and
        // postcodes by the column name.
        if (c.type === 'text' && ID_NAME.test(c.name)) {
          const kind = await likelyIdKind(id, c.name);
          if (kind) out.push({ type: 'identifier', column: c.name, kind });
        }
        if (c.type === 'text' && /e-?post|e-?mail|mejl|s(ä|a)hk(ö|o)posti|netfang/i.test(c.name)) out.push({ type: 'format', column: c.name, format: 'email' });
        if (/postnummer|postnr|postkod|postinumero|póstnúmer/i.test(c.name)) {
          const format = await likelyPostcode(id, c.name);
          if (format) out.push({ type: 'format', column: c.name, format });
        }
      }
      return out;
    }

    /** Markdown report of a run (the caller renders it with the document builders). */
    function toMarkdown(result, meta) {
      const esc = D.require('platform/text').markdownLine; const name = esc(meta && meta.name ? meta.name : D.t('datasets.default.name'));
      const lines = [D.t('rules.report.title', { name }), '', D.t('rules.report.summary', { total: result.total, rules: result.summary.rules, passed: result.summary.passed, failed: result.summary.failed, ran: result.summary.ran.slice(0, 16).replace('T', ' ') }), '', D.t('rules.report.header'), '|---|---|---|---|'];
      for (const r of result.results) lines.push(`| ${esc(describe(r.rule, result.read))} | ${r.error ? esc(D.t('rules.report.error', { error: r.error })) : r.ok ? 'OK' : D.t('rules.broken')} | ${r.failures === null ? '' : r.failures} | ${r.failures ? (100 * r.share).toFixed(1) + ' %' : ''} |`);
      for (const r of result.results) {
        if (!r.sample || !r.sample.length) continue;
        lines.push('', D.t('rules.report.sample', { rule: esc(describe(r.rule, result.read)) }), '', `| ${r.sampleColumns.map((c) => esc(result.read ? result.read(c) : c)).join(' | ')} |`, `|${r.sampleColumns.map(() => '---').join('|')}|`);
        for (const row of r.sample) lines.push(`| ${row.map(esc).join(' | ')} |`);
      }
      return lines.join('\n') + '\n';
    }

    return { splitValues, TYPES, FORMATS, ID_KINDS, ID_NAME, likelyIdKind, OPERATORS, list, save, add, remove, putBack, same, run, suggest, failingRows, describe, codeNames, toMarkdown, missing, violation, prepare, limits: LIMITS };
  });
})();
