// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The three-way merge of a table (P-772): the version of a server's document the table was fetched as (base), the table as it is here
 * (ours) and the server's latest (theirs), row by row on a key column and cell by cell. A cell only one side changed takes that side's
 * value; one both changed differently is a conflict, as is a row or a column one side changed and the other took away. Values are
 * compared as the column's type, so that 1,50 and 1.5 are one number, and a value the type cannot hold is never dropped: the column
 * becomes wider (a whole number a number, anything else text).
 *
 * `merge`, `keys`, `fit` and `mapColumns` are pure. `mergeDataset` reads the two files into the dataset's own columns (by name, else
 * the name in the file it was imported from, else the heading) and merges; nothing is changed before `adopt`, which writes only the
 * cells, rows and columns that differ, as the undoable step `table_stored`: in the history, never in a recipe, since its values come
 * from the server and not from the step. Rows keep their numbers.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/table-merge', ['data/datasets', 'data/types', 'data/operations'], (datasets, types, ops) => {
    const t = (k, p) => D.t(k, p);
    /** Rows worked through between two pauses, and key values longer than this name no row. */
    const BATCH = 2000;
    const LONGEST_KEY = 200;
    const sided = (v) => v === 'ours' || v === 'theirs';
    const none = (v) => v === null || v === undefined || v === '';
    const pause = () => new Promise((r) => setTimeout(r, 0));

    // ---- values ------------------------------------------------------------------------------------------------------
    /** Whether two values are the same, a number to its last digits and a text without regard to how its lines end. */
    function same(a, b) {
      if (none(a) || none(b)) return none(a) && none(b);
      if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));
      return String(a).replace(/\r\n?/g, '\n') === String(b).replace(/\r\n?/g, '\n');
    }
    /** Whether a value is written as a whole number with zeros first. */
    const coded = (raw) => typeof raw === 'string' && /^\s*[+-]?0\d+\s*$/.test(raw);
    /**
     * A value of a file as a column of `type` holds it; one the type cannot hold comes back as it is written, for the column to widen.
     * Leading zeros belong to a code (007), which a number would lose, so such a value stays text unless `zeros` says that this column's
     * were numbers already in the version the table was fetched as.
     * @param {any} raw @param {string} type @param {'comma'|'point'} [decimal] @param {boolean} [zeros]
     */
    function fit(raw, type, decimal = 'point', zeros = false) {
      if (types.isBlank(raw)) return null;
      const asText = () => String(types.parseValue(raw, 'text')).trim();
      if (type === 'integer' || type === 'number') { const n = types.tooBig(raw) || (!zeros && coded(raw)) ? null : types.parseNumber(raw, decimal); return n === null ? asText() : n; }
      if (type === 'date') { const whole = types.parseDateTime(raw); return whole === null ? asText() : whole.endsWith(' 00:00:00') ? whole.slice(0, 10) : whole; }
      const v = types.parseValue(raw, type, { decimal });
      return v === null ? asText() : v;
    }
    /** The type a column needs to hold a value besides those it has. @param {string} type @param {any} v */
    function typeFor(type, v) {
      if (none(v) || type === 'text') return type;
      if (type === 'integer' || type === 'number' || type === 'boolean') return typeof v !== 'number' ? 'text' : type === 'integer' && !Number.isInteger(v) ? 'number' : type;
      return (type === 'date' ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/).test(String(v)) ? type : 'text';
    }

    // ---- the merge ---------------------------------------------------------------------------------------------------
    /** @typedef {{columns: {name: string, type: string, label?: string}[], rows: any[][], ids?: number[]}} Side ids: the rows' numbers in the dataset */
    const at = (side, name) => side.columns.findIndex((c) => c.name === name);
    /** The rows of a side by a column's value, or null when one is empty, comes twice or is too long to name a row. */
    function byKey(side, name) {
      const i = at(side, name); const out = new Map();
      if (i < 0) return null;
      for (let r = 0; r < side.rows.length; r++) {
        const v = side.rows[r][i];
        if (none(v)) return null;
        const k = String(v);
        if (k.length > LONGEST_KEY || !k.trim() || out.has(k)) return null;
        out.set(k, r);
      }
      return out;
    }
    /**
     * The columns that can tell which row is which: in all three versions, filled in and different on every row; those whose values
     * most rows of the base still have come first. @param {Side} base @param {Side} ours @param {Side} theirs @returns {string[]}
     */
    function keys(base, ours, theirs) {
      const out = [];
      for (const c of ours.columns) {
        const sides = [ours, theirs, base].map((s) => byKey(s, c.name));
        if (sides.some((m) => !m)) continue;
        const [o, th, b] = /** @type {Map<string, number>[]} */ (sides);
        let kept = 0;
        for (const k of b.keys()) kept += (o.has(k) ? 1 : 0) + (th.has(k) ? 1 : 0);
        out.push({ name: c.name, kept });
      }
      return out.sort((x, y) => y.kept - x.kept).map((x) => x.name);
    }

    /**
     * Merge what theirs changed since the base into ours.
     * @param {Side} base @param {Side} ours @param {Side} theirs their columns under ours' names where they are the same
     * @param {{key: string, choices?: Record<string, string>|null, leftOut?: string[], tick?: () => Promise<void>}} o choices: a side by a
     *   conflict's key, '*' for the rest; leftOut: the columns the person left out at the import, which are not taken in again
     * @returns {Promise<{ok: boolean, conflicts: any[], chosen: {key: string, kind: string, chosen: string}[], patch: any, counts: {cells: number, added: number, removed: number}, aside: string[], own: string[]}>}
     *   conflicts: those without a choice, in the form of data/ifc-merge's details with `table`; patch: what `adopt` writes; aside: the
     *   left-out columns the server's version has; own: columns only ours has, which are empty in the rows that came in
     */
    async function merge(base, ours, theirs, o) {
      const B = byKey(base, o.key); const O = byKey(ours, o.key); const T = byKey(theirs, o.key);
      if (!B || !O || !T) throw new Error(t('tablemerge.err.key', { column: o.key }));
      const tick = o.tick || pause; const choices = o.choices || {};
      let n = 0;
      const turn = async () => { if (++n % BATCH === 0) await tick(); };
      const conflicts = []; const chosen = [];
      const settle = (c) => {
        const side = choices[c.key] || choices['*'];
        if (sided(side)) { chosen.push({ key: c.key, kind: c.kind, chosen: side }); return side; }
        conflicts.push(c);
        return '';
      };
      const label = (name) => { const c = ours.columns.find((x) => x.name === name) || theirs.columns.find((x) => x.name === name); return (c && c.label) || name; };
      const lies = (k, id) => ({ table: true, guid: k, elements: [{ id: id || 0, guid: k, type: label(o.key), name: k }], elementsTotal: 1 });
      const op = (v, was) => (none(v) ? (none(was) ? 'keep' : 'delete') : none(was) ? 'add' : 'set');

      // The columns: the ones both have, and what one side added or took away.
      const names = ours.columns.map((c) => c.name);
      const iB = new Map(base.columns.map((c, i) => [c.name, i])); const iO = new Map(names.map((c, i) => [c, i])); const iT = new Map(theirs.columns.map((c, i) => [c.name, i]));
      const left = new Set((o.leftOut || []).map((x) => x.toLowerCase()));
      const patch = { cells: /** @type {Map<string, [number, any][]>} */ (new Map()), removed: /** @type {number[]} */ ([]), added: /** @type {any[][]} */ ([]), addColumns: /** @type {any[]} */ ([]), dropColumns: /** @type {string[]} */ ([]), widen: /** @type {Record<string, string>} */ ({}) };
      /** Whether a side has another value than the base in a column, in a row both have. */
      const changedIn = async (side, map, i, b) => {
        for (const [k, r] of B) { await turn(); const s = map.get(k); if (s !== undefined && !same(side.rows[s][i], base.rows[r][b])) return true; }
        return false;
      };
      const column = (name, gone) => settle({ key: JSON.stringify(['column', name, 0]), kind: 'column', table: true, attribute: name, guid: null, elements: [{ id: 0, guid: 'column:' + name, type: t('tablemerge.column'), name: label(name) }], elementsTotal: 1,
        op: gone === 'ours' ? 'delete' : 'set', ops: { ours: gone === 'ours' ? 'delete' : 'set', theirs: gone === 'ours' ? 'set' : 'delete' }, base: null, ours: null, theirs: null, deletedBy: gone });
      const aside = []; const news = /** @type {string[]} */ ([]);
      for (const name of names) {
        if (iT.has(name) || !iB.has(name) || name === o.key) continue;
        if (!(await changedIn(ours, O, iO.get(name), iB.get(name))) || column(name, 'theirs') === 'theirs') patch.dropColumns.push(name);
      }
      for (const c of theirs.columns) {
        if (iO.has(c.name)) continue;
        if (left.has(c.name.toLowerCase())) { aside.push(c.name); continue; }
        if (iB.has(c.name) && (!(await changedIn(theirs, T, iT.get(c.name), iB.get(c.name))) || column(c.name, 'ours') !== 'theirs')) continue;
        patch.addColumns.push({ name: c.name, type: c.type, label: c.label || c.name }); news.push(c.name);
      }
      const both = names.filter((c) => iT.has(c)); const shared = both.filter((c) => iB.has(c) && c !== o.key);
      const types_ = new Map(ours.columns.concat(patch.addColumns).map((c) => [c.name, c.type]));
      const widen = (name, v) => { const was = types_.get(name) || 'text'; const now = typeFor(was, v); if (now !== was) { types_.set(name, now); patch.widen[name] = now; } return v; };
      const put = (name, id, v) => { const list = patch.cells.get(name) || []; list.push([id, widen(name, v)]); patch.cells.set(name, list); };
      const counts = { cells: 0, added: 0, removed: 0 };
      const cellOf = (side, r, map, name) => (r === undefined || !map.has(name) ? null : side.rows[r][map.get(name)]);
      const take = (k, r) => {
        patch.added.push(names.filter((c) => !patch.dropColumns.includes(c)).concat(news).map((c) => { const v = cellOf(theirs, r, iT, c); return none(v) ? null : widen(c, v); }));
        counts.added++;
      };
      /** The columns only ours has: what is written in them goes with a row that is taken away, so it counts as a change here. */
      const only = names.filter((c) => !iT.has(c) && !patch.dropColumns.includes(c));
      const unlike = (side, map, r, b) => (side === ours ? shared.concat(only) : shared).filter((c) => !same(cellOf(side, r, map, c), cellOf(base, b, iB, c)));
      /** A row one side took away and the other changed: what was changed, in words, for the side that has it. */
      const row = (k, gone, side, map, r, b) => {
        const what = unlike(side, map, r, b);
        const said = what.map((c) => `${label(c)}: ${none(cellOf(side, r, map, c)) ? '–' : cellOf(side, r, map, c)}`).join(', ').slice(0, 300);
        return settle(Object.assign({ key: JSON.stringify([k]), kind: 'row', attribute: null, op: gone === 'ours' ? 'delete' : 'set', ops: { ours: gone === 'ours' ? 'delete' : 'set', theirs: gone === 'ours' ? 'set' : 'delete' },
          base: null, ours: gone === 'ours' ? null : said, theirs: gone === 'ours' ? said : null, deletedBy: gone }, lies(k, gone === 'ours' ? 0 : (ours.ids || [])[r])));
      };

      for (const [k, r] of O) {
        await turn();
        const b = B.get(k); const th = T.get(k); const id = ours.ids ? ours.ids[r] : r + 1;
        if (th === undefined) {
          // Only ours has it: a new row stays; one theirs took away goes, unless it was changed here.
          if (b !== undefined && (!unlike(ours, iO, r, b).length || row(k, 'theirs', ours, iO, r, b) === 'theirs')) { patch.removed.push(id); counts.removed++; }
          continue;
        }
        for (const name of both) {
          if (name === o.key) continue;
          const mine = ours.rows[r][iO.get(name)]; const other = theirs.rows[th][iT.get(name)];
          if (same(mine, other)) continue;
          const known = b !== undefined && iB.has(name); const was = known ? cellOf(base, b, iB, name) : null;
          if (known && same(other, was)) continue;
          if (!(known && same(mine, was)) && settle(Object.assign({ key: JSON.stringify([k, name]), kind: 'attribute', attribute: label(name), op: op(mine, was), ops: { ours: op(mine, was), theirs: op(other, was) }, base: was, ours: mine, theirs: other, deletedBy: null }, lies(k, id))) !== 'theirs') continue;
          put(name, id, none(other) ? null : other); counts.cells++;
        }
        for (const name of news) { const v = cellOf(theirs, th, iT, name); if (!none(v)) put(name, id, v); }
      }
      for (const [k, th] of T) {
        await turn();
        if (O.has(k)) continue;
        const b = B.get(k);
        if (b === undefined || (unlike(theirs, iT, th, b).length && row(k, 'ours', theirs, iT, th, b) === 'theirs')) take(k, th);
      }
      const own = counts.added ? only : [];
      return { ok: !conflicts.length, conflicts, chosen, patch, counts, aside, own };
    }

    // ---- a server's file in the dataset's columns --------------------------------------------------------------------
    /**
     * The dataset's name for each column of a file: the same name, else the name it had in the file it was imported from, else its
     * heading; a column the dataset does not have keeps its own. @param {string[]} names @param {any[]} columns @returns {{names: string[], found: number}}
     */
    function mapColumns(names, columns) {
      const out = new Array(names.length).fill(''); const taken = new Set();
      const low = (v) => String(v || '').trim().toLowerCase();
      for (const by of ['name', 'sourceName', 'label']) {
        names.forEach((name, i) => {
          if (out[i]) return;
          const c = columns.find((x) => !taken.has(x.name) && low(x[by]) === low(name));
          if (c) { out[i] = c.name; taken.add(c.name); }
        });
      }
      return { names: out.map((x, i) => x || names[i]), found: taken.size };
    }
    /** The decimal sign a column's numbers are written with, where the reader did not say. */
    function decimalOf(rows, i) {
      for (const r of rows) { const v = r[i]; if (typeof v === 'string') { if (/,\d*$/.test(v) && !/^\d{1,3}(,\d{3})+$/.test(v.trim())) return 'comma'; if (/\.\d*$/.test(v)) return 'point'; } }
      return 'point';
    }
    /**
     * A parsed table as a side of the merge. @param {{columns: string[], rows: any[][]}} table @param {any[]} columns the dataset's @param {string} [decimal]
     * @param {Side|null} [base] the version the table was fetched as, when this is a later one: where its codes were numbers, this one's are
     * @returns {Promise<Side>}
     */
    async function sideOf(table, columns, decimal, base = null) {
      const mapped = mapColumns(types.cleanColumnNames(table.columns), columns);
      const guessed = types.inferColumns(mapped.names, table.rows, { decimal });
      const cols = mapped.names.map((name, i) => {
        const own = columns.find((c) => c.name === name);
        return { name, type: own ? own.type : guessed[i].type, label: own ? own.label : table.columns[i], decimal: /** @type {any} */ (decimal && decimal !== 'auto' ? decimal : guessed[i].decimal || decimalOf(table.rows, i)), coded: table.rows.some((r) => coded(r[i])) };
      });
      const zeros = cols.map((c) => !base || base.columns.some((x) => x.name === c.name && /** @type {any} */ (x).coded));
      const rows = [];
      for (let r = 0; r < table.rows.length; r++) { if (r && r % BATCH === 0) await pause(); rows.push(cols.map((c, i) => fit(table.rows[r][i], c.type, c.decimal, zeros[i]))); }
      return { columns: cols, rows };
    }
    const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(String(name || '')) || ['', ''])[1].toLowerCase();
    /**
     * A version's file read as the dataset was imported, or, when that finds fewer of its columns (it was sent in another format), as
     * the file itself says. @param {any} meta the dataset @param {any[]} columns @param {{bytes: Uint8Array, name: string}} file @param {Side|null} [base] as in `sideOf` @returns {Promise<Side>}
     */
    async function read(meta, columns, file, base = null) {
      const importer = await D.ensure(['import'], () => D.require('io/import'));
      const given = Object.assign({}, meta.importOptions || {});
      for (const k of ['leftOut', 'linked', 'pasted', 'stream', 'reproject', 'previewRows', 'declaredTypes']) delete given[k];
      const plain = {}; for (const k of ['sheet', 'path', 'table', 'crs']) if (given[k] !== undefined) plain[k] = given[k];
      const like = !!meta.source && extOf(meta.source.fileName) === extOf(file.name);
      let best = /** @type {any} */ (null); let failed = /** @type {any} */ (null);
      for (const options of like ? [given, plain] : [plain, given]) {
        try {
          const table = await importer.parse(new File([/** @type {any} */ (file.bytes)], file.name), options);
          const found = mapColumns(types.cleanColumnNames(table.columns), columns).found;
          if (!best || found > best.found) best = { table, found, decimal: options.decimal };
          if (found === columns.length) break;
        } catch (err) { failed = err; D.log('table-merge', file.name, err); }
      }
      if (!best || !best.found) throw new Error(t('tablemerge.err.read', { name: file.name, detail: String((failed && failed.message) || t('tablemerge.err.columns')) }));
      return sideOf(best.table, columns, best.decimal, base);
    }
    /**
     * Merge a table dataset with a server's version, both from base. The dataset is not changed; `adopt` writes the result.
     * @param {string} id @param {{base: {bytes: Uint8Array, name: string}, theirs: {bytes: Uint8Array, name: string}}} files
     * @param {{key?: string, choices?: Record<string, string>|null, onProgress?: (share: number) => void}} [options] key: the column that
     *   tells the rows, else the one remembered in the dataset (`source.mergeKey`)
     * @returns {Promise<any>} as `merge`; or {ok: false, keys} when no key is known that tells the rows in all three versions: the
     *   columns that can, for the person to choose among
     */
    async function mergeDataset(id, files, options = {}) {
      const step = (share) => { if (options.onProgress) options.onProgress(share); };
      const meta = await datasets.get(id); const columns = await datasets.columns(id);
      step(0.1);
      const base = await read(meta, columns, files.base); step(0.35);
      const theirs = await read(meta, columns, files.theirs, base); step(0.6);
      const got = await datasets.query(id, { withRowId: true });
      const ours = { columns: columns.map((c) => ({ name: c.name, type: c.type, label: c.label })), rows: got.map((r) => r.slice(1)), ids: got.map((r) => Number(r[0])) };
      const key = options.key || (meta.source && meta.source.mergeKey) || '';
      if (!key || [base, ours, theirs].some((s) => !byKey(s, key))) return { ok: false, keys: keys(base, ours, theirs), conflicts: [], chosen: [] };
      const result = await merge(base, ours, theirs, { key, choices: options.choices, leftOut: (meta.importOptions && meta.importOptions.leftOut) || [] });
      step(1);
      return Object.assign(result, { key });
    }
    /** What a merge took in, in words. @param {any} r of `merge` */
    function note(r) {
      const c = r.counts; const cols = r.patch.addColumns.map((x) => x.name); const wide = Object.keys(r.patch.widen);
      return [t('tablemerge.done', { cells: c.cells, added: c.added, removed: c.removed }), cols.length ? t('tablemerge.columns.new', { names: cols.join(', ') }) : '', r.patch.dropColumns.length ? t('tablemerge.columns.gone', { names: r.patch.dropColumns.join(', ') }) : '',
        wide.length ? t('tablemerge.widened', { names: wide.join(', ') }) : '', r.own.length ? t('tablemerge.own', { names: r.own.join(', ') }) : '', r.aside.length ? t('tablemerge.aside', { names: r.aside.join(', ') }) : ''].filter(Boolean).join(' ');
    }

    // ---- the merge into the dataset ----------------------------------------------------------------------------------
    /** The merges held for the next `table_stored` step on a dataset, by its id. */
    const held = new Map();
    const q = ops.q;
    ops.define({
      id: 'table_stored', group: 'rows', manualPreview: true, internal: true,
      params: [{ name: 'version', type: 'number' }],
      async prepare(ctx) {
        ctx._patch = held.get(ctx.datasetId);
        held.delete(ctx.datasetId);
        if (!ctx._patch) throw new Error(t('op.err.table_stored.nofile'));
      },
      async apply(ctx) {
        const p = ctx._patch; const e = ctx.engine;
        for (const name of p.dropColumns) { await e.run(`alter table data drop column ${q(name)}`); ctx.dropColumn(name); }
        for (const c of p.addColumns) { await e.run(`alter table data add column ${q(c.name)} ${types.sqlType(c.type)}`); ctx.addColumn({ name: c.name, type: c.type, label: c.label }); }
        for (const [name, type] of Object.entries(p.widen)) {
          // A whole number kept as a real is written without its .0, as the exports write it.
          const c = q(name);
          await ctx.rebuildColumn(name, type, type === 'text' ? `case when typeof(${c}) = 'real' and ${c} = cast(${c} as integer) then cast(cast(${c} as integer) as text) else cast(${c} as text) end` : c);
        }
        const kindOf = new Map(ctx.columns.map((c) => [c.name, c.type]));
        const value = (name, v) => (v === null || v === undefined ? null : kindOf.get(name) === 'text' ? String(v) : v);
        for (const [name, pairs] of p.cells) if (kindOf.has(name)) await e.updateRows('data', name, pairs.map(([id, v]) => [id, value(name, v)]));
        for (let i = 0; i < p.removed.length; i += 500) { const some = p.removed.slice(i, i + 500); await e.run(`delete from data where rowid in (${some.map(() => '?').join(', ')})`, some); }
        const names = ctx.columns.map((c) => c.name);
        if (p.added.length) await e.insertRows('data', names, p.added.map((r) => r.map((v, i) => value(names[i], v))));
        return { rows: p.added.length + p.removed.length };
      },
      toSQL: () => ['-- ' + t('op.table_stored.note')], toR: () => '# ' + t('op.table_stored.note'),
    });
    /**
     * A finished merge becomes the dataset's content, as one undoable step; an undo moves the dataset back to the version it built on
     * as well. @param {string} id @param {any} result of mergeDataset @param {{version?: number, description?: string}} [options]
     */
    async function adopt(id, result, options = {}) {
      if (!result || !result.ok || !result.patch) throw new Error(t('ifcmerge.err.notmerged'));
      const recipes = D.require('data/recipes');
      const source = (await datasets.get(id)).source;
      held.set(id, result.patch);
      try { await recipes.apply(id, 'table_stored', { version: Number(options.version) || 0 }, { logAction: 'refresh', description: options.description }); } finally { held.delete(id); }
      const mark = recipes.undoMark(id);
      if (mark) mark.source = source;
      await datasets.save(id);
      return datasets.get(id);
    }
    /** Remember the column that tells the rows. @param {string} id @param {string} key */
    async function remember(id, key) {
      const meta = await datasets.get(id);
      if (!meta.source || meta.source.mergeKey !== key) await datasets.updateMeta(id, { source: Object.assign({}, meta.source, { mergeKey: key }) });
    }
    return { merge, keys, fit, typeFor, mapColumns, sideOf, mergeDataset, adopt, remember, note };
  });
})();
