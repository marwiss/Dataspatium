// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Registry of in-place dataset operations ("recept"-steg). Each operation declares its parameters
 * (for forms and validation), runs as SQL against the dataset's SQLite engine, and can describe
 * itself as SQL and as R for recipe export.
 *
 * Operation contract:
 *   { id, group, params: [{name, type, required?, options?, default?, later?, kinds?, prefer?, labelled?, language?}],
 *     (later: added after steps without it were saved, which go on doing what they did; a new step has it written in it)
 *     apply(ctx, p) -> Promise<{rows?: number}>, toSQL(p, ctx) -> string[], toR(p, ctx) -> string,
 *     prepare?(ctx, p) (before the savepoint), preview?(ctx, p), manualPreview? (preview on request only) }
 *   Param types: column (kinds limits the types, prefer a RegExp on the name, labelled puts columns with value
 *   labels first), columns, select, switch, lines, expression, pattern, code (language: python|r), text, number.
 * ctx: { engine, columns, q(ident), lit(value), column(name), setType(name, type), rename(old, new),
 *        addColumn({name, type, label}), dropColumn(name), rebuildColumn(name, type, expr) }
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/operations', ['data/types', 'data/boundaries', 'data/regex-syntax'], (types, boundaries, regexSyntax) => {
    const q = (ident) => '"' + String(ident).replace(/"/g, '""') + '"';
    const lit = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
    const rstr = (s) => JSON.stringify(String(s));
    /**
     * A comment in the SQL or R of a recipe: every line of the text starts with the mark, whatever line breaks a value or a description
     * holds, so that data never becomes a line of the script. @param {string} mark '-- ' or '# ' @param {any} text @returns {string}
     */
    const remark = (mark, text) => String(text).split(/\r\n?|[\n\v\f\u0085\u2028\u2029]/).map((l) => mark + l).join('\n');
    // The R of the steps (P-3214). It gives the answers the steps give, with the helpers of r/dataspatium.R (dm_…): a column in an
    // expression is .data[["c"]] and never the bare text, and a row keeps its number as row name, as the table keeps its rowid.
    const rdf = (c) => `df$${rstr(c)}`;
    const rdata = (c) => `.data[[${rstr(c)}]]`;
    const rnames = (list) => `c(${list.map(rstr).join(', ')})`;
    /** A column's new values with what it says of itself, its label among it, which R drops (P-3231). @param {string} expr @param {string} c */
    const rkept = (expr, c) => `dm_keep(${expr}, ${rdf(c)})`;
    /** A new column from an R expression over the columns (rdata), in each group for itself. @param {string} name @param {string[]} groups @param {string} expr */
    const rcolumn = (name, groups, expr) => (groups.length
      ? `${rdf(name)} <- (df |> dplyr::group_by(dplyr::across(dplyr::all_of(${rnames(groups)}))) |> dplyr::mutate(${rstr(name)} = dm_bare(${expr})))[[${rstr(name)}]]`
      : `df <- df |> dplyr::mutate(${rstr(name)} = dm_bare(${expr}))`);
    /** A line for each column, done only when the column is of the kind the step takes. @param {string[]} columns @param {string} is @param {(x: string) => string} expr */
    const reach = (columns, is, expr) => columns.map((c) => `if (${is}(${rdf(c)})) ${rdf(c)} <- ${rkept(expr(rdf(c)), c)}`).join('\n');
    /** @type {Map<string, any>} */
    const registry = new Map();
    function define(op) { registry.set(op.id, op); return op; }

    /** Build the SQL expression that converts a column to a type. */
    function conversionExpr(name, type, p) {
      const c = q(name);
      const decimal = p.decimal && p.decimal !== 'auto' ? lit(p.decimal) : 'NULL';
      const format = p.dateFormat ? lit(p.dateFormat) : 'NULL';
      switch (type) {
        case 'number': return `dm_parse_number(${c}, ${decimal})`;
        case 'integer': return `cast(round(dm_parse_number(${c}, ${decimal})) as integer)`;
        case 'date': return `dm_parse_date(${c}, ${format})`;
        case 'datetime': return `dm_parse_datetime(${c}, ${format})`;
        case 'boolean': return `dm_parse_bool(${c})`;
        default: return `cast(${c} as text)`;
      }
    }

    /** A value written in a form, as the column's type: one it cannot hold is refused, not kept as an empty cell. @param {any} ctx @param {string} column @param {any} raw */
    function typed(ctx, column, raw) {
      const col = ctx.column(column); const type = col ? col.type : 'text'; const value = types.parseValue(raw, type);
      if (value === null && String(raw === null || raw === undefined ? '' : raw).trim()) throw new Error(D.t('op.err.value.type', { value: String(raw), column, type: D.t('type.' + type) }));
      return value;
    }
    const TEXT_ONLY = (ctx, cols) => cols.filter((n) => { const c = ctx.column(n); return c && c.type === 'text'; });

    // ---- column metadata -------------------------------------------------------------------
    define({
      id: 'rename_column', group: 'column',
      params: [{ name: 'column', type: 'column', required: true }, { name: 'name', type: 'text', required: true }],
      async apply(ctx, p) {
        const name = String(p.name).trim();
        if (!name) throw new Error(D.t('op.err.name.empty'));
        if (!ctx.column(p.column)) throw new Error(D.t('op.err.column', { name: p.column }));
        if (ctx.taken(name) && !sameName(name, p.column)) throw new Error(D.t('op.err.column.exists', { name }));
        await ctx.engine.run(`alter table data rename column ${q(p.column)} to ${q(name)}`);
        ctx.rename(p.column, name);
        return {};
      },
      toSQL: (p) => [`ALTER TABLE data RENAME COLUMN ${q(p.column)} TO ${q(p.name)};`],
      toR: (p) => `names(df)[names(df) == ${rstr(p.column)}] <- ${rstr(p.name)}`,
    });

    define({
      id: 'set_label', group: 'column',
      // Label for headings and charts; description and unit for the codebook, the inspector and R (as attributes).
      params: [{ name: 'column', type: 'column', required: true }, { name: 'label', type: 'text' }, { name: 'description', type: 'text' }, { name: 'unit', type: 'text' }],
      async apply(ctx, p) {
        const col = ctx.column(p.column);
        if (col) {
          col.label = p.label || p.column;
          if (p.description !== undefined) col.description = String(p.description || '').trim() || null;
          if (p.unit !== undefined) col.unit = String(p.unit || '').trim() || null;
          ctx.columnsChanged = true;
        }
        return {};
      },
      // Taken back by what the column said before, not by a copy of the whole dataset.
      async inverse(ctx, p) { const col = ctx.column(p.column); return { op: 'set_label', params: { column: p.column, label: (col && col.label) || p.column, description: (col && col.description) || '', unit: (col && col.unit) || '' } }; },
      toSQL: () => [],
      toR: (p) => [`attr(df$${rstr(p.column)}, "label") <- ${rstr(p.label || '')}`].concat(['description', 'unit'].filter((a) => p[a] !== undefined).map((a) => `attr(df$${rstr(p.column)}, "${a}") <- ${p[a] ? rstr(p[a]) : 'NULL'}`)).join('\n'),
    });

    define({
      id: 'drop_columns', group: 'column',
      params: [{ name: 'columns', type: 'columns', required: true }],
      async apply(ctx, p) {
        if (p.columns.length >= ctx.columns.length) throw new Error(D.t('op.err.keep.one'));
        for (const name of p.columns) { await ctx.engine.run(`alter table data drop column ${q(name)}`); ctx.dropColumn(name); }
        return {};
      },
      toSQL: (p) => p.columns.map((c) => `ALTER TABLE data DROP COLUMN ${q(c)};`),
      toR: (p) => p.columns.map((c) => `df$${rstr(c)} <- NULL`).join('\n'),
    });

    define({
      id: 'reorder_columns', group: 'column',
      params: [{ name: 'order', type: 'columns', required: true }],
      async apply(ctx, p) {
        const names = ctx.columns.map((c) => c.name);
        // On another table (a recipe): with one of the columns or none there is nothing to put in order, and that is no step done.
        if (p.order.filter((n) => names.includes(n)).length < Math.min(2, p.order.length)) throw new Error(D.t('op.err.unknown.column', { name: p.order.filter((n) => !names.includes(n)).join(', ') }));
        const rest = names.filter((n) => !p.order.includes(n));
        const order = p.order.concat(rest);
        ctx.columns.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
        ctx.columns.forEach((c, i) => { c.position = i; });
        ctx.columnsChanged = true;
        return {};
      },
      toSQL: () => [],
      toR: (p) => `df <- df[, c(${p.order.map(rstr).join(', ')}, setdiff(names(df), ${rnames(p.order)})), drop = FALSE]`,
    });

    define({
      id: 'set_type', group: 'column',
      params: [{ name: 'column', type: 'column', required: true }, { name: 'type', type: 'select', required: true, options: types.TYPES }, { name: 'decimal', type: 'select', options: ['auto', 'comma', 'point'], default: 'auto' }, { name: 'dateFormat', type: 'text' }],
      async apply(ctx, p) {
        const col = ctx.column(p.column);
        if (!col) throw new Error(D.t('op.err.unknown.column', { name: p.column }));
        if (col.type === p.type) return { rows: 0 };
        const before = await ctx.engine.exec(`select count(${q(p.column)}) from data`);
        let expr = conversionExpr(p.column, p.type, p);
        // Times written with zones keep their instant in one of them: UTC when all are, else the first offset (data/types zoneFor).
        if (p.type === 'datetime' && col.type === 'text' && !p.dateFormat) {
          const found = await ctx.engine.exec(`select dm_zone(${q(p.column)}) z from data where dm_zone(${q(p.column)}) != '' group by z order by z = 'UTC', min(rowid) limit 1`);
          const zone = found[0] ? String(found[0].values[0][0]) : '';
          if (zone) { ctx.zones = [{ name: p.column, zone }]; expr = `dm_parse_datetime(dm_in_zone(${q(p.column)}, ${lit(zone)}), NULL)`; }
        }
        await ctx.rebuildColumn(p.column, p.type, expr);
        const after = await ctx.engine.exec(`select count(${q(p.column)}) from data`);
        return { rows: Number(after[0].values[0][0]), lost: Number(before[0].values[0][0]) - Number(after[0].values[0][0]) };
      },
      /** How many values the type can hold, and which ones would be left empty. */
      async preview(ctx, p) {
        const col = ctx.column(p.column); if (!col || col.type === p.type) return { rows: 0 };
        const c = q(p.column); const expr = conversionExpr(p.column, p.type, p);
        const [all, held] = (await ctx.engine.exec(`select count(${c}), count(${expr}) from data`))[0].values[0].map(Number);
        const bad = all > held ? (await ctx.engine.exec(`select distinct cast(${c} as text) from data where ${c} is not null and (${expr}) is null limit 5`))[0].values.map((r) => String(r[0])) : [];
        return { rows: held, note: bad.length ? D.t('op.set_type.lost', { n: all - held, type: D.t('type.' + p.type), values: bad.join(', ') }) : '' };
      },
      toSQL: (p) => [`ALTER TABLE data ADD COLUMN "__tmp" ${types.sqlType(p.type)};`, `UPDATE data SET "__tmp" = ${conversionExpr(p.column, p.type, p)};`, `ALTER TABLE data DROP COLUMN ${q(p.column)};`, `ALTER TABLE data RENAME COLUMN "__tmp" TO ${q(p.column)};`],
      toR(p) {
        const more = (p.type === 'number' || p.type === 'integer') && p.decimal && p.decimal !== 'auto' ? `, decimal = ${rstr(p.decimal)}` : (p.type === 'date' || p.type === 'datetime') && p.dateFormat ? `, pattern = ${rstr(p.dateFormat)}` : '';
        // The zone is said in the column's description first, which the next line keeps, as the app says it.
        const zoned = p.type === 'datetime' && !p.dateFormat ? `${rdf(p.column)} <- dm_one_zone(${rdf(p.column)}, ${rstr(D.t('import.zone.column', { zone: '{zone}' }))})\n` : '';
        return `${zoned}${rdf(p.column)} <- ${rkept(`dm_as(${rdf(p.column)}, ${rstr(p.type)}${more})`, p.column)}`;
      },
    });

    // ---- values ----------------------------------------------------------------------------
    define({
      id: 'replace_text', group: 'values',
      params: [{ name: 'columns', type: 'columns', required: true }, { name: 'find', type: 'text', required: true }, { name: 'replace', type: 'text', default: '' }, { name: 'regex', type: 'switch', default: false }, { name: 'caseInsensitive', type: 'switch', default: false }],
      expr(p, name) {
        const c = q(name);
        if (p.regex) return `regexp_replace(${c}, ${lit(p.find)}, ${lit(p.replace || '')}, ${lit(p.caseInsensitive ? 'gi' : 'g')})`;
        return `dm_replace(${c}, ${lit(p.find)}, ${lit(p.replace || '')}, ${p.caseInsensitive ? 1 : 0})`;
      },
      where(p, name) {
        const c = q(name);
        if (p.regex) return `${c} IS NOT NULL AND regexp(${lit(p.caseInsensitive ? '(?i)' + p.find : p.find)}, ${c})`;
        return `${c} IS NOT NULL AND instr(${p.caseInsensitive ? 'dm_lower(' + c + ')' : c}, ${lit(p.caseInsensitive ? String(p.find).toLowerCase() : p.find)}) > 0`;
      },
      async preview(ctx, p) {
        const cols = TEXT_ONLY(ctx, p.columns);
        let total = 0; const samples = [];
        for (const name of cols) {
          const res = await ctx.engine.exec(`select count(*) from data where ${this.where(p, name)}`);
          total += Number(res[0].values[0][0]);
          if (samples.length < 5) { const ex = await ctx.engine.exec(`select ${q(name)}, ${this.expr(p, name)} from data where ${this.where(p, name)} limit ${5 - samples.length}`); for (const r of (ex[0] ? ex[0].values : [])) samples.push({ column: name, before: r[0], after: r[1] }); }
        }
        return { rows: total, samples };
      },
      async apply(ctx, p) {
        let rows = 0;
        // A regular expression is first tried on every value within a time limit (see analysis/regex.js).
        if (p.regex) for (const name of TEXT_ONLY(ctx, p.columns)) await D.require('analysis/regex').guard({ engine: ctx.engine }, name, p.find, p.caseInsensitive ? 'i' : '');
        for (const name of TEXT_ONLY(ctx, p.columns)) rows += await ctx.engine.run(`update data set ${q(name)} = ${this.expr(p, name)} where ${this.where(p, name)}`);
        return { rows };
      },
      toSQL(p, ctx) { return TEXT_ONLY(ctx, p.columns).map((n) => `UPDATE data SET ${q(n)} = ${this.expr(p, n)} WHERE ${this.where(p, n)};`); },
      toR(p) {
        // A regex replacement's $1 and $<name> become R's \1; in plain text a backslash is doubled.
        const pat = p.regex ? p.find : String(p.find).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const repl = p.regex ? regexSyntax.rReplacement(p.replace || '', p.find) : String(p.replace || '').replace(/\\/g, '\\\\');
        return reach(p.columns, 'is.character', (x) => `gsub(${rstr(pat)}, ${rstr(repl)}, ${x}${p.caseInsensitive ? ', ignore.case = TRUE' : ''}${p.regex ? ', perl = TRUE' : ''})`);
      },
    });

    define({
      id: 'trim', group: 'values',
      params: [{ name: 'columns', type: 'columns', required: true }, { name: 'squish', type: 'switch', default: true }],
      expr(p, name) { return p.squish ? `dm_squish(${q(name)})` : `trim(${q(name)})`; },
      async preview(ctx, p) { let rows = 0; for (const n of TEXT_ONLY(ctx, p.columns)) { const r = await ctx.engine.exec(`select count(*) from data where ${q(n)} is not null and ${q(n)} != ${this.expr(p, n)}`); rows += Number(r[0].values[0][0]); } return { rows }; },
      async apply(ctx, p) { let rows = 0; for (const n of TEXT_ONLY(ctx, p.columns)) rows += await ctx.engine.run(`update data set ${q(n)} = ${this.expr(p, n)} where ${q(n)} is not null and ${q(n)} != ${this.expr(p, n)}`); return { rows }; },
      toSQL(p, ctx) { return TEXT_ONLY(ctx, p.columns).map((n) => `UPDATE data SET ${q(n)} = ${this.expr(p, n)};`); },
      toR: (p) => reach(p.columns, 'is.character', (x) => (p.squish ? `stringr::str_squish(${x})` : `trimws(${x}, whitespace = " ")`)),
    });

    define({
      id: 'change_case', group: 'values',
      params: [{ name: 'columns', type: 'columns', required: true }, { name: 'mode', type: 'select', required: true, options: ['upper', 'lower', 'title'] }],
      expr(p, name) { return `${p.mode === 'upper' ? 'dm_upper' : p.mode === 'lower' ? 'dm_lower' : 'dm_title'}(${q(name)})`; },
      async apply(ctx, p) { let rows = 0; for (const n of TEXT_ONLY(ctx, p.columns)) rows += await ctx.engine.run(`update data set ${q(n)} = ${this.expr(p, n)} where ${q(n)} is not null`); return { rows }; },
      toSQL(p, ctx) { return TEXT_ONLY(ctx, p.columns).map((n) => `UPDATE data SET ${q(n)} = ${this.expr(p, n)};`); },
      toR: (p) => reach(p.columns, 'is.character', (x) => `${p.mode === 'upper' ? 'toupper' : p.mode === 'lower' ? 'tolower' : 'dm_title'}(${x})`),
    });

    define({
      id: 'fix_encoding', group: 'values',
      params: [{ name: 'columns', type: 'columns', required: true }],
      async preview(ctx, p) { let rows = 0; for (const n of TEXT_ONLY(ctx, p.columns)) { const r = await ctx.engine.exec(`select count(*) from data where ${q(n)} is not null and ${q(n)} != dm_fix_encoding(${q(n)})`); rows += Number(r[0].values[0][0]); } return { rows }; },
      async apply(ctx, p) { let rows = 0; for (const n of TEXT_ONLY(ctx, p.columns)) rows += await ctx.engine.run(`update data set ${q(n)} = dm_fix_encoding(${q(n)}) where ${q(n)} is not null and ${q(n)} != dm_fix_encoding(${q(n)})`); return { rows }; },
      toSQL(p, ctx) { return TEXT_ONLY(ctx, p.columns).map((n) => `UPDATE data SET ${q(n)} = dm_fix_encoding(${q(n)});`); },
      toR: (p) => reach(p.columns, 'is.character', (x) => `dm_fix_encoding(${x})`),
    });

    define({
      id: 'replace_value', group: 'values',
      params: [{ name: 'column', type: 'column', required: true }, { name: 'from', type: 'text' }, { name: 'to', type: 'text' }, { name: 'fromEmpty', type: 'switch', default: false }, { name: 'toEmpty', type: 'switch', default: false }],
      where(p) { const c = q(p.column); return p.fromEmpty ? `(${c} IS NULL OR cast(${c} as text) = '')` : `cast(${c} as text) = ${lit(String(p.from))}`; },
      async preview(ctx, p) { const r = await ctx.engine.exec(`select count(*) from data where ${this.where(p)}`); return { rows: Number(r[0].values[0][0]) }; },
      async apply(ctx, p) { const value = p.toEmpty ? null : typed(ctx, p.column, p.to); const rows = await ctx.engine.run(`update data set ${q(p.column)} = ? where ${this.where(p)}`, [value]); return { rows }; },
      toSQL(p) { return [`UPDATE data SET ${q(p.column)} = ${p.toEmpty ? 'NULL' : lit(p.to)} WHERE ${this.where(p)};`]; },
      toR(p) {
        const x = rdf(p.column); const text = `dm_as(${x}, "text")`;
        return `${x}[${p.fromEmpty ? `is.na(${x}) | ${text} %in% ""` : `${text} %in% ${rstr(p.from)}`}] <- ${p.toEmpty ? 'NA' : `dm_value(${x}, ${rstr(p.to)})`}`;
      },
    });

    define({
      id: 'fill_missing', group: 'values',
      params: [{ name: 'column', type: 'column', required: true }, { name: 'mode', type: 'select', required: true, options: ['constant', 'previous', 'next', 'mean', 'median', 'mostcommon'], default: 'constant' }, { name: 'value', type: 'text' }],
      /** The value that fills the gaps for the mean, median and most common modes. */
      async statistic(ctx, p) {
        const c = q(p.column);
        const col = ctx.column(p.column);
        if ((p.mode === 'mean' || p.mode === 'median') && !(col && (col.type === 'integer' || col.type === 'number'))) throw new Error(D.t('op.err.numeric'));
        if (p.mode === 'mean') { const r = await ctx.engine.exec(`select avg(${c}) from data`); const v = r[0].values[0][0]; return v === null ? null : (col.type === 'integer' ? Math.round(v) : v); }
        if (p.mode === 'median') {
          const n = Number((await ctx.engine.exec(`select count(${c}) from data`))[0].values[0][0]);
          if (!n) return null;
          const r = await ctx.engine.exec(`select ${c} from data where ${c} is not null order by ${c} limit ${n % 2 ? 1 : 2} offset ${Math.floor((n - 1) / 2)}`);
          const vals = r[0].values.map((x) => Number(x[0]));
          const m = vals.reduce((a, b) => a + b, 0) / vals.length;
          return col.type === 'integer' ? Math.round(m) : m;
        }
        const r = await ctx.engine.exec(`select ${c} from data where ${c} is not null and cast(${c} as text) != '' group by ${c} order by count(*) desc, ${c} limit 1`);
        return r[0] ? r[0].values[0][0] : null;
      },
      async apply(ctx, p) {
        const filling = p.mode === 'constant' ? typed(ctx, p.column, p.value) : null;
        if (p.mode === 'constant' && filling === null) throw new Error(D.t('op.missing', { fields: D.t('op.fill_missing.value') }));
        if (p.mode === 'constant') return { rows: await ctx.engine.run(`update data set ${q(p.column)} = ? where ${q(p.column)} is null`, [filling]) };
        if (p.mode === 'mean' || p.mode === 'median' || p.mode === 'mostcommon') {
          const v = await this.statistic(ctx, p);
          return { rows: v === null ? 0 : await ctx.engine.run(`update data set ${q(p.column)} = ? where ${q(p.column)} is null or cast(${q(p.column)} as text) = ''`, [v]) };
        }
        // previous / next: carry the nearest non-empty value down (previous) or up (next) in row order
        const res = await ctx.engine.exec(`select rowid, ${q(p.column)} from data order by rowid ${p.mode === 'next' ? 'desc' : 'asc'}`);
        const pairs = []; let last = null;
        for (const [rowid, v] of (res[0] ? res[0].values : [])) { if (v === null || v === '') { if (last !== null) pairs.push([rowid, last]); } else last = v; }
        return { rows: await ctx.engine.updateRows('data', p.column, pairs) };
      },
      toSQL: (p) => p.mode === 'constant' ? [`UPDATE data SET ${q(p.column)} = ${lit(p.value)} WHERE ${q(p.column)} IS NULL;`] : ['-- ' + D.t('code.fill_down')],
      toR(p) {
        const x = rdf(p.column);
        return p.mode === 'constant' ? `${x}[is.na(${x})] <- dm_value(${x}, ${rstr(p.value)})` : `${x} <- ${rkept(`dm_fill(${x}, ${rstr(p.mode)})`, p.column)}`;
      },
    });

    // Pseudonymisation of identifiers (personnummer, customer ids) before sharing. Hashing with a salt is
    // pseudonymisation, not anonymisation: the same input gives the same output, and anyone who knows the salt
    // can test candidates. The salt is marked secret and never written to the log or the recipe.
    define({
      id: 'pseudonymize', group: 'values',
      params: [
        { name: 'columns', type: 'columns', required: true },
        { name: 'method', type: 'select', required: true, options: ['hash', 'mask', 'sequence'], default: 'hash' },
        { name: 'salt', type: 'text', secret: true },
        { name: 'length', type: 'number', default: 16 },
        { name: 'keepStart', type: 'number', default: 0 },
        { name: 'keepEnd', type: 'number', default: 0 },
        { name: 'prefix', type: 'text', default: 'P' },
      ],
      hashLength(p) { return Math.max(4, Math.min(64, Number(p.length) || 16)); },
      seqWidth(p) { return Math.max(1, Math.min(12, Number(p.length) || 6)); },
      expr(p, name) {
        const c = `cast(${q(name)} as text)`;
        if (p.method === 'mask') return `dm_mask(${c}, ${Number(p.keepStart) || 0}, ${Number(p.keepEnd) || 0}, '*')`;
        return `dm_hash(${c}, ${lit(p.salt || '')}, ${this.hashLength(p)})`;
      },
      async preview(ctx, p) { let rows = 0; for (const n of p.columns) { const r = await ctx.engine.exec(`select count(*) from data where ${q(n)} is not null`); rows += Number(r[0].values[0][0]); } return { rows, note: (p.method || 'hash') === 'hash' && !String(p.salt || '').trim() ? D.t('op.pseudonymize.nosalt') : '' }; },
      async apply(ctx, p) {
        let rows = 0;
        for (const n of p.columns) {
          if (p.method === 'sequence') {
            // Stable running numbers per distinct value, numbered in sorted order of the original values.
            const width = this.seqWidth(p);
            await ctx.engine.run('drop table if exists temp._dm_seq');
            await ctx.engine.run(`create temp table _dm_seq as select v, row_number() over (order by v) as r from (select distinct ${q(n)} as v from data where ${q(n)} is not null)`);
            await ctx.engine.run('create index temp._dm_seq_v on _dm_seq(v)');
            rows += await ctx.engine.run(`update data set ${q(n)} = (select ${lit(String(p.prefix || 'P'))} || substr('000000000000' || r, -${width}, ${width}) from _dm_seq where _dm_seq.v = data.${q(n)}) where ${q(n)} is not null`);
            await ctx.engine.run('drop table if exists temp._dm_seq');
          } else {
            rows += await ctx.engine.run(`update data set ${q(n)} = ${this.expr(p, n)} where ${q(n)} is not null`);
          }
          const col = ctx.column(n);
          if (col && col.type !== 'text') ctx.setType(n, 'text');
        }
        return { rows };
      },
      toSQL(p) {
        return p.columns.map((n) => (p.method === 'sequence'
          ? remark('-- ', D.t('code.sequence', { column: q(n) }))
          : `UPDATE data SET ${q(n)} = ${this.expr(p, n)};  -- ${D.t('code.hash.functions')}`));
      },
      toR(p) {
        const lines = [];
        for (const n of p.columns) {
          const col = `df$${rstr(n)}`;
          if (p.method === 'mask') lines.push(`${col} <- ${rkept(`dm_mask(${col}, ${Number(p.keepStart) || 0}, ${Number(p.keepEnd) || 0})`, n)}`);
          else if (p.method === 'sequence') lines.push(`${col} <- ${rkept(`ifelse(is.na(${col}), NA, paste0(${rstr(p.prefix || 'P')}, formatC(match(${col}, sort(unique(${col}), method = "radix")), width = ${this.seqWidth(p)}, flag = "0")))`, n)}`);
          else lines.push(`${col} <- ${rkept(`ifelse(is.na(${col}), NA, substr(vapply(${p.salt ? `paste0(${rstr(p.salt)}, "|", dm_as(${col}, "text"))` : `dm_as(${col}, "text")`}, digest::digest, "", algo = "sha256", serialize = FALSE, USE.NAMES = FALSE), 1, ${this.hashLength(p)}))`, n)}  # ${D.t('code.requires', { pkg: 'digest' })}`);
        }
        return lines.join('\n');
      },
    });

    define({
      id: 'edit_cell', group: 'values',
      params: [{ name: 'rowid', type: 'number', required: true }, { name: 'column', type: 'column', required: true }, { name: 'value', type: 'text' }],
      /** Cheap undo: remember the old value instead of snapshotting the whole file. */
      async inverse(ctx, p) {
        const r = await ctx.engine.exec(`select ${q(p.column)} from data where rowid = ?`, [Number(p.rowid)]);
        const old = r[0] && r[0].values[0] ? r[0].values[0][0] : null;
        // A stored number is written with a decimal point, whatever the language.
        return { op: 'edit_cell', params: { rowid: p.rowid, column: p.column, value: old === null || old === undefined ? '' : String(old), decimal: 'point' } };
      },
      async apply(ctx, p) {
        const col = ctx.column(p.column);
        const value = p.value === null || p.value === undefined || p.value === '' ? null : types.parseValue(p.value, col ? col.type : 'text', { decimal: p.decimal || cellDecimal(p.value) });
        if (value === null && p.value !== null && p.value !== undefined && p.value !== '' && col && col.type !== 'text') throw new Error(D.t('op.err.value.type', { value: p.value, type: col.type }));
        return { rows: await ctx.engine.run(`update data set ${q(p.column)} = ? where rowid = ?`, [value, Number(p.rowid)]), value };
      },
      toSQL: (p) => [`UPDATE data SET ${q(p.column)} = ${lit(p.value)} WHERE rowid = ${Number(p.rowid)};`],
      toR(p) {
        const empty = p.value === null || p.value === undefined || p.value === '';
        return `df[row.names(df) == "${Number(p.rowid)}", ${rstr(p.column)}] <- ${empty ? 'NA' : `dm_value(${rdf(p.column)}, ${rstr(p.value)}, decimal = ${rstr(p.decimal || cellDecimal(p.value))})`}  # ${D.t('code.rowid')}`;
      },
    });

    // ---- rows ------------------------------------------------------------------------------
    /** A row's values as {column: value} from JSON text or an object; a column the table lacks is refused. */
    function rowValues(ctx, v) {
      let o = v;
      if (typeof v === 'string') { try { o = v.trim() ? JSON.parse(v) : {}; } catch (_e) { throw new Error(D.t('op.err.row')); } }
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(D.t('op.err.row'));
      for (const k of Object.keys(o)) if (!ctx.column(k)) throw new Error(D.t('op.err.unknown.column', { name: k }));
      return o;
    }
    /** The rowid a new row gets: the one given (an undo puts a row back where it was), else the next. */
    async function nextRowid(ctx, p) {
      if (p.rowid !== undefined && p.rowid !== null && p.rowid !== '') return Number(p.rowid);
      const r = await ctx.engine.exec('select coalesce(max(rowid), 0) + 1 from data');
      return Number(r[0].values[0][0]);
    }
    define({
      id: 'add_row', group: 'rows',
      params: [{ name: 'values', type: 'lines' }, { name: 'rowid', type: 'number' }],
      /** A hand edit (a new row in the table, a feature drawn on the map): its undo takes the row away again. */
      async inverse(ctx, p) { return { op: 'delete_row', params: { rowid: await nextRowid(ctx, p) } }; },
      async apply(ctx, p) {
        const values = rowValues(ctx, p.values);
        const rowid = await nextRowid(ctx, p);
        const names = Object.keys(values);
        const cells = names.map((n) => { const col = ctx.column(n); const v = values[n]; return v === null || v === undefined || v === '' ? null : typeof v === 'number' || typeof v === 'boolean' ? v : types.parseValue(String(v), col.type, { decimal: 'point' }); });
        await ctx.engine.run(`insert into data (rowid${names.map((n) => ', ' + q(n)).join('')}) values (?${names.map(() => ', ?').join('')})`, [rowid].concat(cells));
        return { rows: 1, rowid };
      },
      toSQL: (p) => { const o = typeof p.values === 'string' ? JSON.parse(p.values || '{}') : (p.values || {}); const names = Object.keys(o); return [names.length ? `INSERT INTO data (${names.map(q).join(', ')}) VALUES (${names.map((n) => lit(o[n])).join(', ')});` : 'INSERT INTO data DEFAULT VALUES;']; },
      toR(p) {
        const o = typeof p.values === 'string' ? JSON.parse(p.values.trim() || '{}') : (p.values || {});
        return `df <- dm_add_row(df, list(${Object.keys(o).filter((n) => o[n] !== null && o[n] !== '').map((n) => `${rstr(n)} = ${rstr(o[n])}`).join(', ')}))`;
      },
    });
    define({
      id: 'delete_row', group: 'rows',
      params: [{ name: 'rowid', type: 'number', required: true }],
      /** The row's values, so that an undo puts it back with the same rowid. */
      async inverse(ctx, p) {
        const names = ctx.columns.map((c) => c.name);
        const r = await ctx.engine.exec(`select ${names.map(q).join(', ')} from data where rowid = ?`, [Number(p.rowid)]);
        const row = r[0] && r[0].values[0];
        if (!row) throw new Error(D.t('op.err.rowid', { rowid: String(p.rowid) }));
        const values = {};
        names.forEach((n, i) => { if (row[i] !== null && row[i] !== undefined) values[n] = row[i]; });
        return { op: 'add_row', params: { rowid: Number(p.rowid), values: JSON.stringify(values) } };
      },
      async apply(ctx, p) { return { rows: await ctx.engine.run('delete from data where rowid = ?', [Number(p.rowid)]) }; },
      toSQL: (p) => [`DELETE FROM data WHERE rowid = ${Number(p.rowid)};`],
      toR: (p) => `df <- dm_rows(df, row.names(df) != "${Number(p.rowid)}")  # ${D.t('code.rowid')}`,
    });
    define({
      id: 'delete_rows', group: 'rows',
      params: [{ name: 'where', type: 'expression', required: true }, { name: 'keep', type: 'switch', default: false }],
      cond(p) { return p.keep ? `NOT (${p.where})` : `(${p.where})`; },
      async preview(ctx, p) { const r = await ctx.engine.exec(`select count(*) from data where ${this.cond(p)}`); return { rows: Number(r[0].values[0][0]) }; },
      async apply(ctx, p) { return { rows: await ctx.engine.run(`delete from data where ${this.cond(p)}`) }; },
      toSQL(p) { return [`DELETE FROM data WHERE ${this.cond(p)};`]; },
      // The condition is asked as the SQL it is; a row where it is neither true nor false stays, as in the app.
      toR: (p) => `df <- dm_rows(df, !(dm_sql(df, ${rstr(p.where)}) %in% ${p.keep ? 'FALSE' : 'TRUE'}))`,
    });

    define({
      id: 'remove_duplicates', group: 'rows',
      // `leaveBlank`: a row where a chosen column is empty is nobody's double, since two people without an address are not one (P-2384).
      // A step kept from before has no such parameter and does what it did. With no column chosen whole rows are compared, empty cells too.
      params: [{ name: 'columns', type: 'columns' }, { name: 'leaveBlank', type: 'switch', default: true, later: true }],
      blank: (p) => (p.leaveBlank && p.columns && p.columns.length ? p.columns.map((c) => `${q(c)} is null or trim(cast(${q(c)} as text)) = ''`).join(' or ') : ''),
      /** The rows with an empty chosen column, which are left as they are. */
      async left(ctx, p) { const b = this.blank(p); const r = b ? await ctx.engine.exec(`select count(*) from data where ${b}`) : null; return r ? Number(r[0].values[0][0]) : 0; },
      keyCols(ctx, p) { return (p.columns && p.columns.length ? p.columns : ctx.columns.map((c) => c.name)).map(q).join(', '); },
      /** The rows that go: those that are the same as one before them. */
      gone(ctx, p) { const b = this.blank(p); return `${b ? `not (${b}) and ` : ''}rowid not in (select min(rowid) from data group by ${this.keyCols(ctx, p)})`; },
      // count(distinct …) takes one argument in SQLite, so distinct rows are counted through a subquery.
      async preview(ctx, p) {
        const b = this.blank(p); const from = b ? `data where not (${b})` : 'data'; const left = await this.left(ctx, p);
        const r = await ctx.engine.exec(`select (select count(*) from ${from}) - (select count(*) from (select distinct ${this.keyCols(ctx, p)} from ${from}))`);
        const rows = Number(r[0].values[0][0]); const names = ctx.columns.map((c) => c.name);
        // Which they are, the first of them, so that nobody goes unseen (P-2393).
        const first = rows ? (await ctx.engine.exec(`select ${names.map(q).join(', ')} from data where ${this.gone(ctx, p)} order by rowid limit 5`))[0] : null;
        return Object.assign({ rows }, first ? { gone: { columns: names, rows: first.values } } : {}, left ? { left, note: D.t('op.remove_duplicates.left', { n: left }) } : {});
      },
      async apply(ctx, p) {
        const left = await this.left(ctx, p);
        const rows = await ctx.engine.run(`delete from data where ${this.gone(ctx, p)}`);
        return Object.assign({ rows }, left ? { left } : {});
      },
      toSQL(p, ctx) { const b = this.blank(p); return [`DELETE FROM data WHERE ${b ? `NOT (${b}) AND ` : ''}rowid NOT IN (SELECT min(rowid) FROM data GROUP BY ${this.keyCols(ctx, p)});`]; },
      toR(p) {
        if (!p.columns || !p.columns.length) return 'df <- dm_rows(df, !duplicated(df))';
        const key = `df[, ${rnames(p.columns)}, drop = FALSE]`;
        return `df <- dm_rows(df, !duplicated(${key})${this.blank(p) ? ` | Reduce(\`|\`, lapply(${key}, dm_blank))` : ''})`;
      },
    });

    // ---- structure -------------------------------------------------------------------------
    define({
      id: 'add_column', group: 'structure',
      params: [{ name: 'name', type: 'text', required: true }, { name: 'type', type: 'select', required: true, options: types.TYPES, default: 'number' }, { name: 'expression', type: 'expression', required: true }],
      async apply(ctx, p) {
        const name = String(p.name).trim();
        if (!name) throw new Error(D.t('op.err.name.empty'));
        if (ctx.taken(name)) throw new Error(D.t('op.err.column.exists', { name }));
        await ctx.engine.exec(`select (${p.expression}) from data limit 1`); // validates the expression
        await ctx.engine.run(`alter table data add column ${q(name)} ${types.sqlType(p.type)}`);
        const rows = await ctx.engine.run(`update data set ${q(name)} = (${p.expression})`);
        ctx.addColumn({ name, type: p.type, label: name });
        return { rows };
      },
      toSQL: (p) => [`ALTER TABLE data ADD COLUMN ${q(p.name)} ${types.sqlType(p.type)};`, `UPDATE data SET ${q(p.name)} = (${p.expression});`],
      toR: (p) => `${rdf(p.name)} <- dm_sql(df, ${rstr(p.expression)}, ${rstr(p.type)})`,
    });

    define({
      id: 'combine_columns', group: 'structure',
      params: [{ name: 'columns', type: 'columns', required: true }, { name: 'separator', type: 'text', default: ' ' }, { name: 'name', type: 'text', required: true }],
      expr(p) { return p.columns.map((c) => `coalesce(cast(${q(c)} as text), '')`).join(` || ${lit(p.separator === undefined ? ' ' : p.separator)} || `); },
      async apply(ctx, p) {
        if (ctx.taken(p.name)) throw new Error(D.t('op.err.column.exists', { name: p.name }));
        await ctx.engine.run(`alter table data add column ${q(p.name)} TEXT`);
        const rows = await ctx.engine.run(`update data set ${q(p.name)} = ${this.expr(p)}`);
        ctx.addColumn({ name: p.name, type: 'text', label: p.name });
        return { rows };
      },
      toSQL(p) { return [`ALTER TABLE data ADD COLUMN ${q(p.name)} TEXT;`, `UPDATE data SET ${q(p.name)} = ${this.expr(p)};`]; },
      toR: (p) => `${rdf(p.name)} <- dm_join(df[${rnames(p.columns)}], sep = ${rstr(p.separator === undefined ? ' ' : p.separator)})`,
    });

    define({
      id: 'split_column', group: 'structure',
      params: [{ name: 'column', type: 'column', required: true }, { name: 'delimiter', type: 'text', required: true }, { name: 'parts', type: 'number', whole: true, default: 2 }],
      async apply(ctx, p) {
        const parts = Math.max(2, Math.min(20, Number(p.parts) || 2));
        const names = [];
        for (let i = 1; i <= parts; i++) { let n = `${p.column}_${i}`; let k = 2; while (ctx.taken(n)) n = `${p.column}_${i}_${k++}`; names.push(n); }
        for (const n of names) { await ctx.engine.run(`alter table data add column ${q(n)} TEXT`); ctx.addColumn({ name: n, type: 'text', label: n }); }
        const res = await ctx.engine.exec(`select rowid, ${q(p.column)} from data where ${q(p.column)} is not null`);
        const perPart = names.map(() => []);
        for (const [rowid, v] of (res[0] ? res[0].values : [])) {
          const pieces = String(v).split(p.delimiter);
          for (let i = 0; i < parts; i++) perPart[i].push([rowid, i < pieces.length ? (i === parts - 1 ? pieces.slice(i).join(p.delimiter) : pieces[i]) : null]);
        }
        let rows = 0;
        for (let i = 0; i < parts; i++) rows += await ctx.engine.updateRows('data', names[i], perPart[i]);
        return { rows: res[0] ? res[0].values.length : 0, columns: names };
      },
      toSQL: (p) => [remark('-- ', D.t('code.split', { column: q(p.column), delimiter: lit(p.delimiter), parts: p.parts }))],
      toR(p) {
        const parts = Math.max(2, Math.min(20, Number(p.parts) || 2));
        return `delar <- stringr::str_split(dm_as(${rdf(p.column)}, "text"), stringr::fixed(${rstr(p.delimiter)}), n = ${parts})\n${Array.from({ length: parts }, (_, i) => `${rdf(p.column + '_' + (i + 1))} <- vapply(delar, function(x) x[${i + 1}], character(1))`).join('\n')}`;
      },
    });

    define({
      id: 'pivot_longer', group: 'structure',
      params: [{ name: 'columns', type: 'columns', required: true }, { name: 'namesTo', type: 'text', default: D.t('op.pivot_longer.names.default') }, { name: 'valuesTo', type: 'text', default: D.t('op.pivot_longer.values.default') }],
      async apply(ctx, p) {
        const keep = ctx.columns.map((c) => c.name).filter((n) => !p.columns.includes(n));
        if (!p.columns.length) throw new Error(D.t('op.err.pivot.columns'));
        const namesTo = p.namesTo || 'variabel'; const valuesTo = p.valuesTo || 'varde';
        // The values keep their type when the columns share one, and whole numbers with decimals become decimal numbers.
        const kinds = Array.from(new Set(p.columns.map((c) => (ctx.column(c) || { type: 'text' }).type)));
        const type = kinds.length === 1 ? kinds[0] : kinds.every((k) => k === 'integer' || k === 'number') ? 'number' : 'text';
        const selects = p.columns.map((c) => `select ${keep.map(q).concat([`${lit(c)} as ${q(namesTo)}`, `${type === 'text' ? `cast(${q(c)} as text)` : q(c)} as ${q(valuesTo)}`]).join(', ')} from data`);
        await ctx.engine.execMany([`create table data_new as ${selects.join(' union all ')}`, 'drop table data', 'alter table data_new rename to data']);
        const keepCols = keep.map((n) => Object.assign({}, ctx.column(n)));
        ctx.replaceColumns(keepCols.concat([{ name: namesTo, type: 'text', label: namesTo }, { name: valuesTo, type, label: valuesTo }]));
        const count = await ctx.engine.exec('select count(*) from data');
        return { rows: Number(count[0].values[0][0]) };
      },
      toSQL: (p) => [remark('-- ', D.t('code.pivot_longer', { cols: p.columns.map(q).join(', '), names: p.namesTo || 'variabel', values: p.valuesTo || 'varde' }))],
      toR: (p) => `df <- dm_longer(df, ${rnames(p.columns)}, names_to = ${rstr(p.namesTo || 'variabel')}, values_to = ${rstr(p.valuesTo || 'varde')})`,
    });

    define({
      id: 'pivot_wider', group: 'structure',
      params: [{ name: 'names', type: 'column', required: true }, { name: 'values', type: 'column', required: true, prefer: /^(värde|varde|value|antal|belopp|count|amount)/i }],
      async apply(ctx, p) {
        const keep = ctx.columns.map((c) => c.name).filter((n) => n !== p.names && n !== p.values);
        const keysRes = await ctx.engine.exec(`select distinct cast(${q(p.names)} as text) from data where ${q(p.names)} is not null order by 1 limit 500`);
        const keys = (keysRes[0] ? keysRes[0].values : []).map((r) => String(r[0]));
        if (!keys.length) throw new Error(D.t('op.err.pivot.values'));
        const valueCol = ctx.column(p.values);
        const agg = valueCol && (valueCol.type === 'number' || valueCol.type === 'integer') ? 'sum' : 'max';
        const cols = keys.map((k) => `${agg}(case when cast(${q(p.names)} as text) = ${lit(k)} then ${q(p.values)} end) as ${q(k)}`);
        await ctx.engine.execMany([`create table data_new as select ${keep.map(q).concat(cols).join(', ')} from data${keep.length ? ' group by ' + keep.map(q).join(', ') : ''}`, 'drop table data', 'alter table data_new rename to data']);
        ctx.replaceColumns(keep.map((n) => Object.assign({}, ctx.column(n))).concat(keys.map((k) => ({ name: k, type: valueCol ? valueCol.type : 'text', label: k }))));
        const count = await ctx.engine.exec('select count(*) from data');
        return { rows: Number(count[0].values[0][0]), columns: keys };
      },
      toSQL: (p) => [remark('-- ', D.t('code.pivot_wider', { names: q(p.names), values: q(p.values) }))],
      toR: (p) => `df <- dm_wider(df, names = ${rstr(p.names)}, values = ${rstr(p.values)})`,
    });

    define({
      id: 'sql', group: 'structure',
      params: [{ name: 'statement', type: 'expression', required: true }],
      // Other datasets mentioned by short name are attached before the statement runs (see data/query).
      async prepare(ctx, p) { if (ctx.datasetId) ctx.readFrom = (await D.require('data/query').attach(ctx.datasetId, p.statement)).others.map((/** @type {any} */ d) => d.id); },
      async apply(ctx, p) {
        const own = async () => Number((await ctx.engine.exec("select count(*) from main.sqlite_master where type = 'table' and name in ('data', '_columns', '_meta', '_log')"))[0].values[0][0]);
        const before = await own();
        const rows = await ctx.engine.run(p.statement);
        // Without its own table the name data would mean another dataset's, attached beside it.
        if (await own() < before) throw new Error(D.t('op.sql.err.table'));
        // The statement may have changed the schema; re-read it.
        const info = await ctx.engine.exec('pragma main.table_info(data)');
        const names = (info[0] ? info[0].values : []).map((r) => String(r[1]));
        const next = names.map((n) => ctx.column(n) || { name: n, type: 'text', label: n });
        if (names.length !== ctx.columns.length || names.some((n, i) => ctx.columns[i].name !== n)) ctx.replaceColumns(next);
        return { rows };
      },
      toSQL: (p) => [p.statement.trim().replace(/;?$/, ';')],
      toR: (p) => remark('# ', `SQL: ${p.statement.replace(/\s+/g, ' ')}`) + `\n# ${D.t('code.sql.run')}`,
    });

    // ---- geodata ------------------------------------------------------------------------------
    // Geometry columns hold GeoJSON or WKT text; coordinates are longitude/latitude or SWEREF 99 TM metres.
    // The work is done by the engine's dm_geo_*, dm_to_* and dm_region() functions (sqlite-worker.js).
    async function addColumnOf(ctx, name, type) {
      const n = String(name || '').trim();
      if (!n) throw new Error(D.t('op.err.colname.empty'));
      if (ctx.taken(n)) throw new Error(D.t('op.err.column.exists', { name: n }));
      await ctx.engine.run(`alter table data add column ${q(n)} ${types.sqlType(type)}`);
      ctx.addColumn({ name: n, type, label: n });
      return n;
    }
    const GEO_SQL_NOTE = '  -- ' + D.t('code.geo.functions');
    // Column suggestions for the forms: geometry by name among text columns, coordinates among numeric ones.
    const GEOMETRY_PARAM = { name: 'column', type: 'column', required: true, kinds: ['text'], prefer: /^(geometry|geom|wkt|shape|the_geom|geometri)$/i };
    const NUMERIC = ['number', 'integer'];
    const PREFER_X = /^(lon|long|lng|longitude|longitud|x|e|east|easting|ost|öst|x_koord|xkoord)$/i;
    const PREFER_Y = /^(lat|latitude|latitud|y|n|north|northing|nord|norr|y_koord|ykoord)$/i;

    define({
      id: 'geo_centroid', group: 'geo',
      params: [GEOMETRY_PARAM, { name: 'lonName', type: 'text', default: 'lon' }, { name: 'latName', type: 'text', default: 'lat' }],
      names(p) { return [String(p.lonName || 'lon').trim(), String(p.latName || 'lat').trim()]; },
      async apply(ctx, p) {
        const [lon, lat] = this.names(p);
        await addColumnOf(ctx, lon, 'number'); await addColumnOf(ctx, lat, 'number');
        const rows = await ctx.engine.run(`update data set ${q(lon)} = dm_geo_lon(${q(p.column)}), ${q(lat)} = dm_geo_lat(${q(p.column)}) where ${q(p.column)} is not null`);
        return { rows };
      },
      toSQL(p) { const [lon, lat] = this.names(p); return [`ALTER TABLE data ADD COLUMN ${q(lon)} REAL;`, `ALTER TABLE data ADD COLUMN ${q(lat)} REAL;`, `UPDATE data SET ${q(lon)} = dm_geo_lon(${q(p.column)}), ${q(lat)} = dm_geo_lat(${q(p.column)});${GEO_SQL_NOTE}`]; },
      toR(p) { const [lon, lat] = this.names(p); return `# ${D.t('code.geo.centroid')}\ng <- sf::st_as_sfc(df$${rstr(p.column)}, GeoJSON = TRUE)\nxy <- sf::st_coordinates(sf::st_centroid(g))\ndf$${rstr(lon)} <- xy[, 1]\ndf$${rstr(lat)} <- xy[, 2]`; },
    });

    define({
      id: 'geo_area', group: 'geo',
      params: [GEOMETRY_PARAM, { name: 'name', type: 'text', default: 'area_km2' }],
      async apply(ctx, p) {
        const name = await addColumnOf(ctx, p.name || 'area_km2', 'number');
        const rows = await ctx.engine.run(`update data set ${q(name)} = dm_geo_area(${q(p.column)}) where ${q(p.column)} is not null`);
        return { rows };
      },
      toSQL: (p) => [`ALTER TABLE data ADD COLUMN ${q(p.name || 'area_km2')} REAL;`, `UPDATE data SET ${q(p.name || 'area_km2')} = dm_geo_area(${q(p.column)});${GEO_SQL_NOTE}`],
      toR: (p) => `# ${D.t('code.requires', { pkg: 'sf' })}\ng <- sf::st_as_sfc(df$${rstr(p.column)}, GeoJSON = TRUE)\ndf$${rstr(p.name || 'area_km2')} <- as.numeric(sf::st_area(g)) / 1e6`,
    });

    define({
      id: 'geo_length', group: 'geo',
      params: [GEOMETRY_PARAM, { name: 'name', type: 'text', default: 'length_km' }],
      async apply(ctx, p) {
        const name = await addColumnOf(ctx, p.name || 'length_km', 'number');
        const rows = await ctx.engine.run(`update data set ${q(name)} = dm_geo_length(${q(p.column)}) where ${q(p.column)} is not null`);
        return { rows };
      },
      toSQL: (p) => [`ALTER TABLE data ADD COLUMN ${q(p.name || 'length_km')} REAL;`, `UPDATE data SET ${q(p.name || 'length_km')} = dm_geo_length(${q(p.column)});${GEO_SQL_NOTE}`],
      toR: (p) => `# ${D.t('code.requires', { pkg: 'sf' })}\ng <- sf::st_as_sfc(df$${rstr(p.column)}, GeoJSON = TRUE)\ndf$${rstr(p.name || 'length_km')} <- ifelse(sf::st_dimension(g) == 2, as.numeric(sf::st_length(sf::st_boundary(g))), as.numeric(sf::st_length(g))) / 1000`,
    });

    define({
      id: 'geo_reproject', group: 'geo',
      params: [{ name: 'xColumn', type: 'column', required: true, kinds: NUMERIC, prefer: PREFER_X }, { name: 'yColumn', type: 'column', required: true, kinds: NUMERIC, prefer: PREFER_Y }, { name: 'direction', type: 'select', required: true, options: ['to_wgs84', 'to_sweref'], default: 'to_wgs84' }, { name: 'xName', type: 'text' }, { name: 'yName', type: 'text' }],
      names(p) { const sweref = p.direction === 'to_sweref'; return [String(p.xName || (sweref ? 'ost' : 'lon')).trim(), String(p.yName || (sweref ? 'norr' : 'lat')).trim()]; },
      exprs(p) { const x = q(p.xColumn); const y = q(p.yColumn); return p.direction === 'to_sweref' ? [`dm_to_east(${x}, ${y})`, `dm_to_north(${x}, ${y})`] : [`dm_to_lon(${x}, ${y})`, `dm_to_lat(${x}, ${y})`]; },
      async apply(ctx, p) {
        const [xn, yn] = this.names(p); const [ex, ey] = this.exprs(p);
        await addColumnOf(ctx, xn, 'number'); await addColumnOf(ctx, yn, 'number');
        const rows = await ctx.engine.run(`update data set ${q(xn)} = ${ex}, ${q(yn)} = ${ey} where ${q(p.xColumn)} is not null and ${q(p.yColumn)} is not null`);
        return { rows };
      },
      toSQL(p) { const [xn, yn] = this.names(p); const [ex, ey] = this.exprs(p); return [`ALTER TABLE data ADD COLUMN ${q(xn)} REAL;`, `ALTER TABLE data ADD COLUMN ${q(yn)} REAL;`, `UPDATE data SET ${q(xn)} = ${ex}, ${q(yn)} = ${ey};${GEO_SQL_NOTE}`]; },
      toR(p) { const [xn, yn] = this.names(p); const from = p.direction === 'to_sweref' ? 4326 : 3006; const to = p.direction === 'to_sweref' ? 3006 : 4326; return `# ${D.t('code.requires', { pkg: 'sf' })}\npts <- sf::st_transform(sf::st_as_sf(df, coords = c(${rstr(p.xColumn)}, ${rstr(p.yColumn)}), crs = ${from}, remove = FALSE), ${to})\nxy <- sf::st_coordinates(pts)\ndf$${rstr(xn)} <- xy[, 1]\ndf$${rstr(yn)} <- xy[, 2]`; },
    });

    define({
      id: 'geo_region', group: 'geo',
      params: [{ name: 'lonColumn', type: 'column', required: true, kinds: NUMERIC, prefer: PREFER_X }, { name: 'latColumn', type: 'column', required: true, kinds: NUMERIC, prefer: PREFER_Y }, { name: 'level', type: 'select', required: true, options: ['kommun', 'lan'], default: 'kommun' }],
      fields(p) { return p.level === 'lan' ? ['lanskod', 'lan'] : ['kommunkod', 'kommun', 'lanskod', 'lan']; },
      file(p) { return p.level === 'lan' ? 'lan' : 'kommuner'; },
      async apply(ctx, p) {
        const fields = this.fields(p);
        for (const f of fields) if (ctx.taken(f)) throw new Error(D.t('op.err.column.exists', { name: f }));
        const feats = await boundaries.features(this.file(p));
        await ctx.engine.regions(feats.map((f) => ({ geometry: f.geometry, props: f.props })));
        for (const f of fields) await addColumnOf(ctx, f, 'text');
        const lon = q(p.lonColumn); const lat = q(p.latColumn);
        const rows = await ctx.engine.run(`update data set ${fields.map((f) => `${q(f)} = dm_region(${lon}, ${lat}, ${lit(f)})`).join(', ')} where ${lon} is not null and ${lat} is not null`);
        const hit = await ctx.engine.exec(`select count(*) from data where ${q(fields[0])} is not null`);
        return { rows, matched: Number(hit[0].values[0][0]) };
      },
      toSQL(p) { const fields = this.fields(p); const lon = q(p.lonColumn); const lat = q(p.latColumn); return fields.map((f) => `ALTER TABLE data ADD COLUMN ${q(f)} TEXT;`).concat([`UPDATE data SET ${fields.map((f) => `${q(f)} = dm_region(${lon}, ${lat}, ${lit(f)})`).join(', ')};${GEO_SQL_NOTE} ${D.t('code.geo.region.lookup')}`]); },
      toR(p) { const file = `presets/geo/${this.file(p)}.geojson`; return remark('# ', D.t('code.geo.region.r', { file })) + `\ngranser <- sf::st_read(${rstr(file)}, quiet = TRUE)\npts <- sf::st_as_sf(df, coords = c(${rstr(p.lonColumn)}, ${rstr(p.latColumn)}), crs = 4326, remove = FALSE)\ndf <- sf::st_drop_geometry(sf::st_join(pts, granser[, c(${this.fields(p).map(rstr).join(', ')})], join = sf::st_within))`; },
    });

    define({
      id: 'geo_height', group: 'geo',
      params: [{ name: 'lonColumn', type: 'column', required: true, kinds: NUMERIC, prefer: PREFER_X }, { name: 'latColumn', type: 'column', required: true, kinds: NUMERIC, prefer: PREFER_Y }, { name: 'name', type: 'text', default: 'hojd' }],
      // Heights from Lantmäteriet's terrain model through the preset lantmateriet-stac (api/heights): the key and the
      // consent are asked for as for any fetch (never in a replay at start, ctx.ask), and a point outside the model gets no height.
      async apply(ctx, p) {
        const res = await ctx.engine.exec(`select rowid, ${q(p.lonColumn)}, ${q(p.latColumn)} from data`);
        const rows = res[0] ? res[0].values : [];
        // The heights are the group 'api' (src/boot.js).
        const { heights } = await D.ensure(['api'], () => D.require('api/heights').at(rows.map((r) => (r[1] === null || r[2] === null ? null : [Number(r[1]), Number(r[2])])), { ask: ctx.ask }));
        const name = await addColumnOf(ctx, p.name || 'hojd', 'number');
        await ctx.engine.run('create temp table if not exists _heights (id integer primary key, v real)');
        await ctx.engine.run('delete from _heights');
        const found = rows.map((r, i) => [r[0], heights[i]]).filter((x) => x[1] !== null);
        for (let k = 0; k < found.length; k += 400) {
          const part = found.slice(k, k + 400);
          await ctx.engine.run(`insert into _heights (id, v) values ${part.map(() => '(?, ?)').join(', ')}`, part.flat());
        }
        await ctx.engine.run(`update data set ${q(name)} = (select v from _heights where _heights.id = data.rowid)`);
        await ctx.engine.run('drop table _heights');
        return { rows: rows.length, matched: found.length };
      },
      toSQL(p) { return [`ALTER TABLE data ADD COLUMN ${q(p.name || 'hojd')} REAL;`, `-- ${D.t('code.geo.height')}`]; },
      toR(p) { return `# ${D.t('code.geo.height')}\ndf$${rstr(p.name || 'hojd')} <- NA_real_`; },
    });

    define({
      id: 'geo_height_along', group: 'geo',
      params: [GEOMETRY_PARAM, { name: 'step', type: 'number', default: 10 }, { name: 'prefix', type: 'text', default: 'hojd' }],
      names(p) { const s = String(p.prefix || 'hojd').trim() || 'hojd'; return [s + '_min', s + '_max', s + '_medel']; },
      // Heights along lines and polygons (api/heights.along): the lowest, highest and mean height every `step` metres.
      async apply(ctx, p) {
        const res = await ctx.engine.exec(`select rowid, ${q(p.column)} from data`);
        const rows = res[0] ? res[0].values : [];
        const stats = await D.ensure(['api'], () => D.require('api/heights').along(rows.map((r) => r[1]), { step: p.step, ask: ctx.ask }));
        const names = this.names(p);
        for (const n of names) await addColumnOf(ctx, n, 'number');
        await ctx.engine.run('create temp table if not exists _heights3 (id integer primary key, lo real, hi real, av real)');
        await ctx.engine.run('delete from _heights3');
        const found = rows.map((r, i) => [r[0], stats[i]]).filter((x) => x[1]);
        for (let k = 0; k < found.length; k += 200) {
          const part = found.slice(k, k + 200);
          await ctx.engine.run(`insert into _heights3 (id, lo, hi, av) values ${part.map(() => '(?, ?, ?, ?)').join(', ')}`, [].concat(...part.map(([id, s]) => [id, s.min, s.max, s.mean])));
        }
        await ctx.engine.run(`update data set ${q(names[0])} = (select lo from _heights3 where id = data.rowid), ${q(names[1])} = (select hi from _heights3 where id = data.rowid), ${q(names[2])} = (select av from _heights3 where id = data.rowid)`);
        await ctx.engine.run('drop table _heights3');
        return { rows: rows.length, matched: found.length };
      },
      toSQL(p) { return this.names(p).map((n) => `ALTER TABLE data ADD COLUMN ${q(n)} REAL;`).concat([`-- ${D.t('code.geo.height')}`]); },
      toR(p) { return `# ${D.t('code.geo.height')}\n` + this.names(p).map((n) => `df$${rstr(n)} <- NA_real_`).join('\n'); },
    });

    /**
     * How a number typed in a cell is meant. 3.14 cannot be a thousands separator, whatever the language, while 1.234 is one
     * thousand two hundred and thirty-four in the Nordic languages and a little over one in English.
     * @param {any} value @returns {'comma'|'point'}
     */
    function cellDecimal(value) {
      const text = String(value).trim();
      if (/^[-+]?\d+\.\d+$/.test(text) && !/^[-+]?\d{1,3}\.\d{3}$/.test(text)) return 'point';
      return D.require('ui/i18n').language() === 'en' ? 'point' : 'comma';
    }

    function get(id) { const op = registry.get(id); if (!op) throw new Error('Unknown operation: ' + id); return op; }
    function list() { return Array.from(registry.values()); }

    /** Two names SQLite holds for the same column (only a to z without regard to case). @param {string} a @param {string} b */
    function sameName(a, b) { const low = (s) => String(s).replace(/[A-Z]/g, (x) => x.toLowerCase()); return low(a) === low(b); }

    /**
     * The parameters with the columns' own names: SQLite takes Kategori for kategori, but the list of columns, the log and the recipe
     * hold the name as it is written in the table. A name no column has is left for the operation to answer.
     * @param {any} op @param {Record<string, any>} params @param {any[]} columns
     */
    function ownNames(op, params, columns) {
      const own = (/** @type {any} */ name) => {
        if (typeof name !== 'string' || columns.some((c) => c.name === name)) return name;
        const c = columns.find((x) => sameName(x.name, name)); return c ? c.name : name;
      };
      const out = Object.assign({}, params);
      for (const p of op.params || []) {
        if (p.type === 'column' && p.name in out) out[p.name] = own(out[p.name]);
        else if (p.type === 'columns' && Array.isArray(out[p.name])) out[p.name] = out[p.name].map(own);
      }
      return out;
    }

    /** Build an operation context for a dataset handle (engine + mutable columns copy). */
    function makeContext(engine, columns) {
      const ctx = {
        engine, columns: columns.map((c) => Object.assign({}, c)), columnsChanged: false, q, lit,
        column(name) { return ctx.columns.find((c) => c.name === name) || null; },
        /** Whether SQLite would take the name for one the table has: it does not tell a from A. @param {string} name */
        taken(name) { return ctx.columns.some((c) => sameName(c.name, name)); },
        rename(oldName, newName) { const c = ctx.column(oldName); if (c) { c.name = newName; if (c.label === oldName) c.label = newName; ctx.columnsChanged = true; } },
        setType(name, type) { const c = ctx.column(name); if (c) { c.type = type; ctx.columnsChanged = true; } },
        addColumn(col) { ctx.columns.push(Object.assign({ position: ctx.columns.length, format: null, sourceName: col.name }, col)); ctx.columnsChanged = true; },
        dropColumn(name) { ctx.columns = ctx.columns.filter((c) => c.name !== name); ctx.columns.forEach((c, i) => { c.position = i; }); ctx.columnsChanged = true; },
        replaceColumns(cols) { ctx.columns = cols.map((c, i) => Object.assign({ position: i, format: null, sourceName: c.name, label: c.name }, c, { position: i })); ctx.columnsChanged = true; },
        /** Replace a column with a converted copy (SQLite column affinity makes in-place type changes unreliable). */
        async rebuildColumn(name, type, expr) {
          const tmp = '__dm_tmp_' + Math.random().toString(36).slice(2, 7);
          await engine.execMany([
            `alter table data add column ${q(tmp)} ${types.sqlType(type)}`,
            `update data set ${q(tmp)} = ${expr}`,
            `alter table data drop column ${q(name)}`,
            `alter table data rename column ${q(tmp)} to ${q(name)}`,
          ]);
          ctx.setType(name, type);
        },
      };
      return ctx;
    }

    return { define, get, list, makeContext, ownNames, q, lit, rstr, remark, rdf, rdata, rnames, rcolumn, rkept, reach };
  });
})();
