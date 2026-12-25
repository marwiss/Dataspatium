// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Commands: what the app can do without its UI, as one registry (decision F30 a). A command has a name, a description for people
 * and for an AI, parameters as JSON Schema, whether it writes, and an answer that is data. It is built from what the app already
 * has: reading datasets, the operations of Bearbeta (through the recipes, with undo), the steps of flows and the code engines.
 * Every caller (flows, the AI in the app, later the bridge) runs the same commands under the same rules:
 * - a name that is not in the registry is refused, and the arguments are checked against the schema before anything runs;
 * - a writing command needs the person's approval, unless the person runs it themselves (`trusted`);
 * - the network goes through consent inside the steps, and the files a command makes stay in memory until the person fetches
 *   them: nothing leaves the app here;
 * - no caller's code is ever evaluated: SQL that reads runs with the database locked against writes, R and Python run in their
 *   engines' workers;
 * - a command of a tier above the one in effect (platform/tier, the entries `cmd:<name>`: the maps, the BCF topics) is left out of
 *   the lists and refused, in words that name its tier; so is an operation the tier hides.
 * The schemas follow the providers' strict modes: every field is listed, the ones that may be left out take null, and nested
 * objects name all their fields. Free-form parameters (an operation's) travel as JSON text.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands', ['data/datasets', 'data/operations', 'data/recipes', 'data/flows', 'data/kinds', 'data/query', 'platform/storage/idb', 'viz/charts', 'viz/dashboards', 'docgen/documents', 'data/lists', 'platform/tier'],
    (datasets, ops, recipes, flows, kinds, query, idb, charts, dashboards, documents, lists, tier) => {
      const t = (k, p) => D.t(k, p);
      const MAX_ROWS = 200;
      const MAX_TEXT = 8000;
      const MAX_FILES = 50;
      /** @type {Map<string, any>} */ const registry = new Map();
      /** @type {Map<string, Blob>} */ const outputs = new Map();

      // ---------------------------------------------------------------------------- schemas
      const nullable = (type) => ({ type: [type, 'null'] });
      const S = {
        str: (description) => ({ type: 'string', description }),
        strOrNull: (description) => Object.assign(nullable('string'), { description }),
        intOrNull: (description) => Object.assign(nullable('integer'), { description }),
        boolOrNull: (description) => Object.assign(nullable('boolean'), { description }),
        oneOf: (values, description) => ({ type: 'string', enum: values, description }),
        obj: (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false }),
      };
      const FILTER = S.obj({
        column: S.str('column name'),
        op: S.oneOf(['=', '!=', '<', '<=', '>', '>=', 'contains', 'starts_with', 'is_null', 'not_null'], 'comparison'),
        value: { type: ['string', 'number', 'boolean', 'null'], description: 'value to compare with; null for is_null and not_null' },
      });

      /** The JSON type of a value as the schema names it. */
      function typeOf(v) {
        if (v === null) return 'null';
        if (Array.isArray(v)) return 'array';
        if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
        return typeof v;
      }
      const fits = (type, v) => { const got = typeOf(v); return got === type || (type === 'number' && got === 'integer'); };
      /**
       * Checks a value against the subset of JSON Schema the commands use (type, enum, properties, required,
       * additionalProperties false, items, minimum, maximum).
       * @param {any} schema @param {any} value @param {string} [path]
       * @returns {string[]} what is wrong, as "path: reason"; empty when the value fits
       */
      function check(schema, value, path = '') {
        const at = path || t('commands.arg.root');
        const types = schema.type ? [].concat(schema.type) : null;
        if (types && !types.some((type) => fits(type, value))) return [`${at}: ${t('commands.arg.type', { type: types.join(' | ') })}`];
        if (value === null) return [];
        if (schema.enum && !schema.enum.includes(value)) return [`${at}: ${t('commands.arg.enum', { values: schema.enum.join(', ') })}`];
        if (typeof value === 'number' && ((schema.minimum !== undefined && value < schema.minimum) || (schema.maximum !== undefined && value > schema.maximum))) {
          return [`${at}: ${t('commands.arg.range', { min: schema.minimum !== undefined ? schema.minimum : '', max: schema.maximum !== undefined ? schema.maximum : '' })}`];
        }
        const out = [];
        if (typeOf(value) === 'object' && schema.properties) {
          // A field that may be null may also be left out: the strict modes send it as null, a person writing a plan may not.
          const mayBeNull = (name) => [].concat((schema.properties[name] || {}).type || []).includes('null');
          for (const name of schema.required || []) if (!(name in value) && !mayBeNull(name)) out.push(`${path ? path + '.' : ''}${name}: ${t('commands.arg.missing')}`);
          for (const [name, v] of Object.entries(value)) {
            const sub = schema.properties[name];
            if (!sub) { if (schema.additionalProperties === false) out.push(`${path ? path + '.' : ''}${name}: ${t('commands.arg.unknown')}`); continue; }
            out.push(...check(sub, v, (path ? path + '.' : '') + name));
          }
        }
        if (Array.isArray(value) && schema.items) value.forEach((v, i) => out.push(...check(schema.items, v, `${path}[${i}]`)));
        return out;
      }
      /** What a run nobody watches (a flow at start, ctx.unattended) passes on: `ask: false`, so nothing is asked. */
      const askOf = (ctx) => (ctx && ctx.unattended ? { ask: false } : {});
      /** Arguments without the fields left out (null), as the steps expect them. */
      function present(args) {
        const out = {};
        for (const [k, v] of Object.entries(args || {})) if (v !== null && v !== undefined) out[k] = v;
        return out;
      }

      // ---------------------------------------------------------------------------- references
      const sameName = (a, b) => String(a).trim().toLocaleLowerCase('sv') === String(b).trim().toLocaleLowerCase('sv');
      /** One record by id, else by its name (case-insensitive) when only one has it. */
      function pick(list, ref, what) {
        const byId = list.find((x) => x.id === ref);
        if (byId) return byId;
        const named = list.filter((x) => x.name !== undefined && sameName(x.name, ref));
        if (named.length === 1) return named[0];
        throw new Error(t(named.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('commands.what.' + what), ref: String(ref) }));
      }
      const dataset = async (ref) => pick(await datasets.list(), ref, 'dataset');
      const ITEMS = {
        flows: () => flows.list(),
        charts: () => charts.list(),
        dashboards: () => dashboards.list(),
        documents: () => documents.list(),
        scripts: async () => (await idb.listScripts()).filter((s) => s.language === 'r' || s.language === 'python'),
        lists: () => lists.list(),
      };
      const item = async (type, ref, what) => pick(await ITEMS[type](), ref, what);

      // ---------------------------------------------------------------------------- files
      /** Keeps what a command made, under a name not yet taken; the person fetches it later. */
      function keep(files) {
        const names = [];
        for (const f of files || []) {
          let name = f.name; let n = 2;
          while (outputs.has(name)) { name = String(f.name).replace(/(\.[^.]+)?$/, ` ${n}$1`); n++; }
          outputs.set(name, f.blob);
          names.push(name);
        }
        while (outputs.size > MAX_FILES) outputs.delete(outputs.keys().next().value);
        return names;
      }
      /** The files commands have made and not yet handed over. */
      function files() { return Array.from(outputs.entries()).map(([name, blob]) => ({ name, size: blob.size, type: blob.type })); }
      /** A file a command made, handed to the person once. @param {string} name @returns {{name: string, blob: Blob}|null} */
      function take(name) { const blob = outputs.get(name); if (!blob) return null; outputs.delete(name); return { name, blob }; }

      // ---------------------------------------------------------------------------- the registry
      /**
       * Adds a command. `attended`: it may have to ask the person (signing in, a consent of its own), so a flow at start never
       * runs it. The run's ctx says `unattended` for a flow at start; whatever the command fetches then gets `ask: false`.
       * `sends`: words of its arguments leave the app, so it runs them through the review before sharing (`reviewed`) and must be attended.
       * @param {{name: string, writes: boolean, description: string, parameters: any, attended?: boolean, sends?: boolean, run: (args: any, ctx: any) => Promise<any>}} cmd
       */
      function define(cmd) {
        if (!/^[a-z][a-z0-9_]*$/.test(cmd.name)) throw new Error('A command name is snake_case: ' + cmd.name);
        if (cmd.sends && !(cmd.writes && cmd.attended)) throw new Error('A command that sends must be writing and attended: ' + cmd.name);
        registry.set(cmd.name, cmd);
        return cmd;
      }
      /** @param {string} name */
      function get(name) { return registry.get(String(name)) || null; }
      /** Whether the tier in effect shows a command (platform/tier, `cmd:<name>`). @param {string} name */
      const shown = (name) => tier.shows('cmd:' + name);
      /** The commands the tier in effect shows, as data; `all` lists the others too. @param {{writes?: boolean, all?: boolean}} [filter] */
      function list(filter = {}) {
        return Array.from(registry.values()).filter((c) => (filter.writes === undefined || c.writes === filter.writes) && (filter.all || shown(c.name)))
          .map((c) => ({ name: c.name, writes: c.writes, description: c.description, parameters: c.parameters }));
      }
      /** The commands as an AI provider's tools. @param {{writes?: boolean}} [filter] */
      function tools(filter = {}) { return list(filter).map((c) => ({ name: c.name, description: c.description + (c.writes ? ' Changes the app: the person approves it first.' : ''), parameters: c.parameters })); }
      /** @param {string} name @param {any} args @returns {string[]} */
      function validate(name, args) {
        const cmd = get(name);
        if (!cmd) return [t('commands.err.unknown', { name: String(name) })];
        return check(cmd.parameters, args === undefined ? {} : args);
      }

      /**
       * The arguments of a command as a new step has them: an operation's parameters that were added after steps without them were
       * saved (`later` in data/operations) are written in it, so that the person sees them before they approve and the step does the
       * same whenever it is run again (P-2389). @param {string} name @param {any} args @returns {any}
       */
      function laid(name, args) {
        if (name !== 'apply_operation' || !args) return args;
        let op; let params;
        try { op = ops.get(args.operation); params = JSON.parse(args.params || '{}'); } catch (_e) { return args; } // the run says what is wrong with them
        const missing = params && typeof params === 'object' && !Array.isArray(params) ? (op.params || []).filter((p) => p.later && p.default !== undefined && params[p.name] === undefined) : [];
        return missing.length ? Object.assign({}, args, { params: JSON.stringify(Object.assign(params, Object.fromEntries(missing.map((p) => [p.name, p.default])))) }) : args;
      }

      /**
       * Runs a command. Never throws: the answer says what went wrong, so that a caller (or an AI) can act on it.
       * @param {string} name
       * @param {any} args
       * @param {{trusted?: boolean, approve?: (cmd: {name: string, description: string}, args: any) => Promise<boolean>, signal?: AbortSignal, unattended?: boolean, saved?: boolean}} [options]
       *   trusted: the person runs it themselves (a button, their own flow); approve: asked before a writing command otherwise;
       *   unattended: a flow at start, which nobody watches: the command asks for nothing (its steps, code and documents get
       *   `ask: false`), and a command that may have to ask (`attended`) is refused; saved: a step of a saved flow, which does what
       *   it did when it was saved (see `laid`)
       * @returns {Promise<{ok: boolean, result?: any, error?: string, refused?: boolean}>}
       */
      async function run(name, args, options = {}) {
        const cmd = get(name);
        if (!cmd) return { ok: false, error: t('commands.err.unknown', { name: String(name) }) };
        // The one place every caller (flows, the bridge, the assistant) runs commands: what the tier hides is refused here.
        if (!shown(cmd.name)) return { ok: false, error: tier.hiddenText('cmd:' + cmd.name), tier: tier.keyOf(tier.tierOf('cmd:' + cmd.name)) };
        const given = options.saved ? args || {} : laid(name, args === undefined ? {} : args);
        const wrong = check(cmd.parameters, given);
        if (wrong.length) return { ok: false, error: t('commands.err.args', { name: cmd.name, detail: wrong.slice(0, 8).join('; ') }) };
        if (cmd.writes && !options.trusted) {
          if (!options.approve) return { ok: false, refused: true, error: t('commands.err.approval', { name: cmd.name }) };
          let yes = false;
          try { yes = (await options.approve({ name: cmd.name, description: cmd.description }, given)) === true; } catch (_e) { yes = false; }
          if (!yes) return { ok: false, refused: true, error: t('commands.err.refused', { name: cmd.name }) };
        }
        if (options.signal && options.signal.aborted) return { ok: false, error: t('commands.err.cancelled') };
        if (options.unattended && cmd.attended) return { ok: false, error: t('commands.err.attended', { name: cmd.name }) };
        try {
          const result = await cmd.run(present(given), { signal: options.signal, unattended: !!options.unattended });
          return { ok: true, result: result === undefined ? null : JSON.parse(JSON.stringify(result)) };
        } catch (err) {
          console.error('[commands] ' + cmd.name, err);
          return Object.assign({ ok: false, error: D.require('data/query').words(err) }, err && err.refused ? { refused: true } : {});
        }
      }

      // ---------------------------------------------------------------------------- reading
      const DATASET = S.str('dataset id or exact name, from list_datasets');
      define({
        name: 'list_datasets', writes: false,
        description: 'The datasets in the workspace: id, name, kind (table, graph, document, images, model, plan …), rows and columns.',
        parameters: S.obj({}),
        async run() {
          return { datasets: (await datasets.list()).map((d) => ({ id: d.id, name: d.name, kind: d.kind || 'table', rows: d.rowCount || 0, columns: d.columnCount || 0 })) };
        },
      });
      define({
        name: 'describe_dataset', writes: false,
        description: 'One dataset: its kind and facts, the columns with their types and labels, the number of rows, and the recipe steps done so far.',
        parameters: S.obj({ dataset: DATASET }),
        async run(a) {
          const d = await dataset(a.dataset);
          const columns = (await datasets.columns(d.id)).map((c) => ({ name: c.name, type: c.type, label: c.label || null }));
          const facts = kinds.facts(d).filter(Boolean).map((f) => ({ label: f.label, value: String(f.value) }));
          const steps = (await recipes.steps(d.id)).map((s) => ({ operation: s.op, description: s.description }));
          return { id: d.id, name: d.name, kind: d.kind || 'table', rows: d.rowCount || 0, columns, facts, recipe: steps };
        },
      });
      const q = (ident) => '"' + String(ident).replace(/"/g, '""') + '"';
      /** A filter as SQL with its values as parameters; the column must exist, so nothing else reaches the statement. */
      function filterSql(f, names) {
        if (!names.includes(f.column)) throw new Error(t('commands.err.column', { name: f.column }));
        const c = q(f.column);
        switch (f.op) {
          case 'is_null': return { sql: `${c} is null`, params: [] };
          case 'not_null': return { sql: `${c} is not null`, params: [] };
          case 'contains': return { sql: `cast(${c} as text) like ? escape '\\'`, params: ['%' + String(f.value).replace(/[\\%_]/g, (x) => '\\' + x) + '%'] };
          case 'starts_with': return { sql: `cast(${c} as text) like ? escape '\\'`, params: [String(f.value).replace(/[\\%_]/g, (x) => '\\' + x) + '%'] };
          default: return { sql: `${c} ${f.op} ?`, params: [typeof f.value === 'boolean' ? (f.value ? 1 : 0) : f.value] };
        }
      }
      define({
        name: 'read_rows', writes: false,
        description: `Rows of a dataset that match every filter, in the order asked for. columns null gives all columns; limit at most ${MAX_ROWS} (default 50). Answers columns, rows (each a list in the order of the columns), total (rows that match) and truncated.`,
        parameters: S.obj({
          dataset: DATASET,
          columns: Object.assign(nullable('array'), { items: { type: 'string' }, description: 'column names, or null for all' }),
          filters: Object.assign(nullable('array'), { items: FILTER, description: 'conditions that must all hold, or null' }),
          order_by: S.strOrNull('column to sort by'),
          descending: S.boolOrNull('sort from the largest'),
          limit: S.intOrNull(`rows to return, 1–${MAX_ROWS}`),
          offset: S.intOrNull('rows to skip'),
        }),
        async run(a) {
          const d = await dataset(a.dataset);
          const all = await datasets.columns(d.id);
          const names = all.map((c) => c.name);
          const want = a.columns && a.columns.length ? a.columns : names;
          for (const n of want) if (!names.includes(n)) throw new Error(t('commands.err.column', { name: n }));
          const parts = (a.filters || []).map((f) => filterSql(f, names));
          const where = parts.length ? { sql: parts.map((p) => p.sql).join(' and '), params: parts.flatMap((p) => p.params) } : undefined;
          if (a.order_by && !names.includes(a.order_by)) throw new Error(t('commands.err.column', { name: a.order_by }));
          const limit = Math.max(1, Math.min(MAX_ROWS, Number(a.limit) || 50));
          const rows = await datasets.query(d.id, { where, orderBy: a.order_by, dir: a.descending ? 'desc' : 'asc', limit, offset: Math.max(0, Number(a.offset) || 0) });
          const total = await datasets.count(d.id, { where });
          const idx = want.map((n) => names.indexOf(n));
          return { columns: want, rows: rows.map((r) => idx.map((i) => r[i])), total, truncated: total > (Number(a.offset) || 0) + rows.length };
        },
      });
      define({
        name: 'column_stats', writes: false,
        description: 'Summary of one column: rows, values, missing, distinct values, min, max, mean, sum and the most common values.',
        parameters: S.obj({ dataset: DATASET, column: S.str('column name') }),
        async run(a) {
          const d = await dataset(a.dataset);
          const s = await datasets.columnStats(d.id, a.column);
          if (!s || !s.column) throw new Error(t('commands.err.column', { name: a.column }));
          return { column: a.column, type: s.column.type, rows: s.total, values: s.nonNull, missing: s.nulls, distinct: s.distinct, min: s.min, max: s.max, mean: s.mean, sum: s.sum, top: s.top };
        },
      });
      define({
        name: 'run_sql', writes: false,
        description: `One SQLite statement that only reads (SELECT, WITH … SELECT or VALUES) on a dataset's table "data"; other datasets can be named by their short names. Anything that would change data is refused. At most ${MAX_ROWS} rows come back.`,
        parameters: S.obj({ dataset: DATASET, sql: S.str('the statement') }),
        async run(a) {
          const d = await dataset(a.dataset);
          try {
            const r = await query.select(d.id, String(a.sql).trim().replace(/;\s*$/, ''), { limit: MAX_ROWS, readOnly: true });
            return { columns: r.columns, rows: r.values, truncated: r.truncated };
          } catch (err) {
            if (/DM_READ_ONLY|readonly|query_only/i.test(String(err && err.message))) throw new Error(t('commands.err.readonly'));
            throw err;
          }
        },
      });
      define({
        name: 'list_operations', writes: false,
        description: 'The operations of Bearbeta that apply_operation can run: id, group, what kind of dataset they are for, and their title. group null lists all.',
        parameters: S.obj({ group: S.strOrNull('only this group (column, values, rows, structure, calc, timeseries, regex, geo, graph, model, plan, code)') }),
        async run(a) {
          return { operations: ops.list().filter((op) => !op.internal && (!a.group || op.group === a.group) && tier.shows('op:' + op.id)).map((op) => ({ id: op.id, group: op.group || null, for: forKind(op), title: title(op.id) })) };
        },
      });
      define({
        name: 'describe_operation', writes: false,
        description: 'One operation: what it does and its parameters as JSON Schema, for the params of apply_operation.',
        parameters: S.obj({ operation: S.str('operation id from list_operations') }),
        async run(a) {
          const op = operation(a.operation);
          const help = t('op.' + op.id + '.help');
          return { id: op.id, group: op.group || null, for: forKind(op), title: title(op.id), help: help === 'op.' + op.id + '.help' ? null : help, parameters: operationSchema(op) };
        },
      });
      define({
        name: 'list_items', writes: false,
        description: 'Saved things by type: flows, charts, dashboards, documents (templates), scripts (R and Python) or lists (from Söka), with id and name.',
        parameters: S.obj({ type: S.oneOf(Object.keys(ITEMS), 'what to list') }),
        async run(a) {
          return { items: (await ITEMS[a.type]()).map((x) => Object.assign({ id: x.id, name: x.name }, x.language ? { language: x.language } : {}, x.datasetId ? { dataset: x.datasetId } : {})) };
        },
      });
      define({
        name: 'list_files', writes: false,
        description: 'The files the commands have made in this session (exports, charts, documents), which the person fetches from the app.',
        parameters: S.obj({}),
        async run() { return { files: files() }; },
      });

      // ---------------------------------------------------------------------------- operations
      /** An operation by id; one the tier hides is refused in words that name its tier. */
      function operation(id) {
        let op;
        try { op = ops.get(id); } catch (_e) { throw new Error(t('commands.err.operation', { name: String(id) })); }
        if (op.internal) throw new Error(t('commands.err.operation', { name: String(id) }));
        tier.guard('op:' + op.id);
        return op;
      }
      function title(id) { const s = t('op.' + id); return s === 'op.' + id ? id : s; }
      const forKind = (op) => (op.group === 'graph' ? 'graph' : op.group === 'model' ? 'model' : op.group === 'plan' ? 'plan' : 'table');
      const PARAM_TYPES = { column: { type: 'string', description: 'column name' }, columns: { type: 'array', items: { type: 'string' }, description: 'column names' }, number: { type: 'number' }, switch: { type: 'boolean' } };
      /** An operation's parameters as JSON Schema. */
      function operationSchema(op) {
        const properties = {}; const required = [];
        for (const p of op.params || []) {
          const base = p.type === 'select' ? { type: 'string', enum: (p.options || []).map((o) => (o && typeof o === 'object' ? o.value : o)) } : Object.assign({}, PARAM_TYPES[p.type] || { type: 'string' });
          const label = t('op.' + op.id + '.' + p.name);
          if (label !== 'op.' + op.id + '.' + p.name) base.description = label;
          if (p.default !== undefined) base.default = p.default;
          properties[p.name] = base;
          if (p.required) required.push(p.name);
        }
        return { type: 'object', properties, required, additionalProperties: false };
      }
      define({
        name: 'apply_operation', writes: true,
        description: 'Runs one operation of Bearbeta on a dataset, as a recipe step that can be undone. params is a JSON object as text, with the parameters describe_operation gives; what is left out gets its default. remove_duplicates with columns leaves rows where a chosen column is empty (leaveBlank true), since two empty cells are not the same value: give leaveBlank false only when the person wants them removed too.',
        parameters: S.obj({ dataset: DATASET, operation: S.str('operation id'), params: S.str('the parameters as a JSON object, e.g. {"column": "a", "name": "b"}') }),
        async run(a, ctx = {}) {
          const d = await dataset(a.dataset);
          const op = operation(a.operation);
          let params;
          try { params = JSON.parse(a.params || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
          const wrong = check(operationSchema(op), params);
          if (wrong.length) throw new Error(t('commands.err.args', { name: op.id, detail: wrong.slice(0, 8).join('; ') }));
          for (const p of op.params || []) if (params[p.name] === undefined && p.default !== undefined && !p.later) params[p.name] = p.default;
          const result = await recipes.apply(d.id, op.id, params, askOf(ctx));
          const after = await datasets.get(d.id);
          return { done: recipes.describe(op.id, params, result), rows: after ? after.rowCount || 0 : null, columns: after ? after.columnCount || 0 : null, changed: typeof result.rows === 'number' ? result.rows : null };
        },
      });
      define({
        name: 'undo', writes: true,
        description: 'Undoes the last recipe step on a dataset in this session.',
        parameters: S.obj({ dataset: DATASET }),
        async run(a) {
          const d = await dataset(a.dataset);
          await recipes.recall(d.id);
          if (!recipes.canUndo(d.id)) throw new Error(t('recipe.err.nothing.undo'));
          return { undone: await recipes.undo(d.id) };
        },
      });

      // ---------------------------------------------------------------------------- the modelling operations (PLAN AE)
      /**
       * ifc-model-ops's catalogue for programs on the computer (the bridge's MCP server): the operations, the model's read tools that
       * stay in the app, a change set tried without changing anything, and one applied as the AI panel applies it (the recipe step
       * ifc_changeset, undoable), after the person's approval and a preview with no errors. Nothing here reaches the network: the read
       * tools that ask a service (the statute book, bSDD, the server's graph and libraries) and the picture tools are left out, and
       * the steps run in the app's own Python. The modules load with their groups the first time a command needs them.
       */
      const writeToolsOf = () => D.ensure(['model-new'], () => D.require('ai/write-tools'));
      const modelToolsOf = () => D.ensure(['ai-tools'], () => D.require('ai/model-tools'));
      const LOCAL_QUERIES = ['get_model_overview', 'list_storeys', 'query_elements', 'get_element', 'get_view_context', 'get_site_rules', 'check_plan',
        'check_rules', 'get_topology', 'get_parameters', 'search_ifc_class', 'get_class_report', 'get_class_suspects'];
      const STEPS = S.str('the steps as a JSON array of {"tool": operation name, "arguments": its arguments}; refs new-1, new-2 … name what earlier steps made');
      /** A model dataset of IFC (not DXF), by id or name. */
      async function modelDataset(ref) {
        const d = await dataset(ref);
        const model = D.require('data/model');
        if (!model.isModel(d) || model.isDxf(d)) throw new Error(t('commands.err.model', { name: d.name }));
        return d;
      }
      /** The first sentence of a description, for the list. */
      const firstSentence = (text) => { const s = String(text || ''); const m = /^(.+?[.!?])(\s|$)/.exec(s); return (m ? m[1] : s).slice(0, 240); };
      /**
       * The steps as a change set of their own, each checked by the write tools as the AI panel's calls are; nothing is applied.
       * @param {string} datasetId @param {string} text @returns {Promise<{cs: any, steps: any[], wrong: number}>}
       */
      async function changeSetOf(datasetId, text) {
        let list;
        try { list = JSON.parse(text || '[]'); } catch (_e) { throw new Error(t('commands.err.steps')); }
        if (!Array.isArray(list) || !list.length || list.some((s) => !s || typeof s !== 'object' || Array.isArray(s) || typeof s.tool !== 'string')) throw new Error(t('commands.err.steps'));
        const writeTools = await writeToolsOf();
        if (list.length > writeTools.MAX_OPS) throw new Error(t('commands.err.steps.many', { n: writeTools.MAX_OPS }));
        const cs = writeTools.create(datasetId);
        const steps = [];
        let wrong = 0;
        list.forEach((s, i) => {
          // manage_changeset belongs to the AI panel's open change set; here each call is a change set of its own.
          const out = s.tool === 'manage_changeset' ? { error: 'manage_changeset is not a step: send the steps you want' } : writeTools.call(cs, s.tool, s.arguments && typeof s.arguments === 'object' ? s.arguments : {});
          if (out.error) wrong++;
          steps.push(Object.assign({ step: i + 1, tool: s.tool }, out.error ? { error: out.error } : { description: out.description, ref: out.ref || null, refs: out.refs || null, note: out.note || null }));
        });
        return { cs, steps, wrong };
      }
      /** What a change set's report says, cut for an answer. */
      function reportOf(report) {
        const r = report || {};
        const brief = (x) => ({ ref: x.ref || null, guid: x.guid || null, ifc_class: x.ifc_class || null, name: x.name || null });
        const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
        return {
          errors: Number(r.errors) || 0,
          findings: list(r.findings, 20).map((f) => ({ level: f.level || null, message: String(f.message || '').slice(0, 300), ifc_class: f.ifc_class || null, id: f.id === undefined ? null : f.id })),
          created: list(r.created, MAX_ROWS).map(brief), changed: list(r.changed, MAX_ROWS).map(brief), deleted: list(r.deleted, MAX_ROWS).map(brief),
          notes: list(r.notes, 20).map((n) => String(n).slice(0, 300)),
          // What IfcOpenShell could not read of the file and the new version therefore lacks (data/read-loss).
          losses: r.losses && D.require('data/read-loss').any(r.losses) ? { instances: Number(r.losses.instances) || 0, values: Number(r.losses.values) || 0, cut: !!r.losses.cut } : null,
        };
      }
      define({
        name: 'model_operations', writes: false,
        description: 'The modelling operations of ifc-model-ops (the same as the app\'s AI panel and Python use) and the model\'s read tools. name null lists them with a sentence each; a name gives its whole description and its JSON Schema. Lengths are metres, angles degrees, and elements are named by STEP id, GlobalId or a ref (new-1) of an earlier step.',
        parameters: S.obj({ name: S.strOrNull('an operation or read tool, or null for the list') }),
        async run(a) {
          const [writeTools, modelTools] = await Promise.all([writeToolsOf(), modelToolsOf()]);
          const ops = writeTools.TOOLS.filter((x) => x.name !== 'manage_changeset');
          const queries = modelTools.TOOLS.filter((x) => LOCAL_QUERIES.includes(x.name));
          const catalogue = D.require('ai/model-ops');
          if (!a.name) {
            return { form: catalogue.FORM, version: catalogue.VERSION, operations: ops.map((x) => ({ name: x.name, about: firstSentence(x.description) })),
              queries: queries.map((x) => ({ name: x.name, about: firstSentence(x.description) })) };
          }
          const hit = ops.find((x) => x.name === a.name) || queries.find((x) => x.name === a.name);
          if (!hit) throw new Error(t('commands.err.model.tool', { name: String(a.name) }));
          return { name: hit.name, kind: ops.includes(hit) ? 'operation' : 'query', description: hit.description, parameters: hit.parameters };
        },
      });
      define({
        name: 'query_model', writes: false,
        description: 'Runs one of the model\'s read tools (model_operations lists them under queries) on an IFC model dataset and answers its data. arguments is a JSON object as text. Tools that need the app\'s Python say so when it is not running.',
        parameters: S.obj({ dataset: DATASET, tool: S.str('a read tool, such as get_model_overview or query_elements'), arguments: S.strOrNull('its arguments as a JSON object, or null') }),
        async run(a) {
          const d = await modelDataset(a.dataset);
          if (!LOCAL_QUERIES.includes(a.tool)) throw new Error(t('commands.err.model.tool', { name: String(a.tool) }));
          let args;
          try { args = JSON.parse(a.arguments || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
          const out = await (await modelToolsOf()).call(d.id, a.tool, args && typeof args === 'object' ? args : {});
          if (out && out.error) throw new Error(String(out.error));
          return out;
        },
      });
      define({
        name: 'check_model_changes', writes: false,
        description: 'Checks modelling steps as change_model would take them, without changing anything: per step its description in words and the ref it gets, or what is wrong with it. With preview true, and the app\'s Python already running, the steps are also applied to a copy of the model and the schema\'s findings and what they create, change and delete are answered.',
        parameters: S.obj({ dataset: DATASET, steps: STEPS, preview: S.boolOrNull('also try the steps on a copy of the model (needs the app\'s Python running)') }),
        async run(a) {
          const d = await modelDataset(a.dataset);
          const { cs, steps, wrong } = await changeSetOf(d.id, a.steps);
          const out = { steps, wrong };
          if (a.preview && !wrong) {
            // Python starts only on the person's action, and a read from outside is none: the preview waits for it.
            const python = D.groups.loaded('engines') ? D.require('data/python-bridge').bridge : null;
            if (!python || !(python.state === 'ready' || python.state === 'busy')) out.preview = { error: t('commands.err.python') };
            else out.preview = reportOf((await D.require('data/ifc-ops').previewChangeset(d.id, JSON.stringify((await writeToolsOf()).toModel(cs)), { changesetId: cs.id })).report);
          }
          return out;
        },
      });
      define({
        name: 'change_model', writes: true, attended: true,
        description: 'Changes an IFC model dataset with modelling steps, as the AI panel\'s approved change set does: the steps are checked, tried on a copy, and applied only when nothing is wrong and the schema check finds no errors; the result is a recipe step that can be undone (undo) and a new version of the model. Answers what was created, changed and deleted with their GlobalIds, and the findings. Check the steps with check_model_changes first.',
        parameters: S.obj({ dataset: DATASET, steps: STEPS, note: S.strOrNull('why, in a sentence, kept with the step') }),
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset);
          const { cs, steps, wrong } = await changeSetOf(d.id, a.steps);
          if (wrong) return { done: false, steps, wrong };
          const writeTools = await writeToolsOf();
          const changes = JSON.stringify(writeTools.toModel(cs));
          const ifcOps = D.require('data/ifc-ops');
          const tried = reportOf((await ifcOps.previewChangeset(d.id, changes, { changesetId: cs.id })).report);
          if (tried.errors) return { done: false, steps, preview: tried };
          const provenance = { source: 'bridge', note: a.note ? String(a.note).slice(0, 500) : '', at: new Date().toISOString() };
          const result = await recipes.apply(d.id, 'ifc_changeset', { changes, provenance: JSON.stringify(provenance), changeset_id: cs.id }, askOf(ctx));
          return Object.assign({ done: true, changeset_id: cs.id, steps }, reportOf(result && result.report));
        },
      });

      // ---------------------------------------------------------------------------- the steps of flows
      /**
       * A command from a flow step: the same code, with references by id or name and the files kept here. `step` tells data/flows
       * which step it is, so that a flow at start checks what that step needs.
       */
      function fromStep(type, name, description, parameters, toParams) {
        define({
          name, writes: true, description, parameters, step: { type, toParams },
          async run(a, ctx) {
            const out = await flows.STEPS[type].run(await toParams(a), { signal: ctx.signal, step: {}, unattended: !!ctx.unattended });
            const made = keep(out.files);
            return Object.assign({ done: out.message || '' }, made.length ? { files: made } : {}, out.problems && out.problems.length ? { problems: out.problems } : {});
          },
        });
      }
      fromStep('refresh', 'refresh_dataset', 'Fetches a dataset again from its source and replays its recipe, as the button Uppdatera; dataset null fetches every dataset from an API. Asks for consent to the network.',
        S.obj({ dataset: Object.assign(nullable('string'), { description: 'dataset id or name, or null for all' }) }),
        async (a) => ({ datasetId: a.dataset ? (await dataset(a.dataset)).id : '' }));
      fromStep('recipe', 'replay_recipe', 'Does the recipe of one dataset again on another.',
        S.obj({ from: S.str('dataset whose recipe is used'), to: S.str('dataset it is done on') }),
        async (a) => ({ from: (await dataset(a.from)).id, to: (await dataset(a.to)).id }));
      fromStep('code', 'run_script', 'Runs a saved R or Python script from Analysera; datasets it writes with dm_write() become datasets.',
        S.obj({ script: S.str('script id or name, from list_items scripts') }),
        async (a) => ({ scriptId: (await item('scripts', a.script, 'script')).id }));
      fromStep('list', 'list_to_dataset', 'Runs a saved list or question from Söka and keeps its hits as a dataset.',
        S.obj({ list: S.str('list id or name'), name: S.strOrNull('the new dataset\'s name, or null for the list\'s') }),
        async (a) => ({ listId: (await item('lists', a.list, 'list')).id, name: a.name || '' }));
      fromStep('chart', 'render_chart', 'Draws a saved chart with today\'s data as a file; with group_column one chart per value, in a ZIP.',
        S.obj({ chart: S.str('chart id or name'), format: S.oneOf(['png', 'svg', 'pdf'], 'file format'), group_column: S.strOrNull('column to make one chart per value of') }),
        async (a) => ({ chartId: (await item('charts', a.chart, 'chart')).id, format: a.format, groupColumn: a.group_column || '' }));
      fromStep('dashboard', 'dashboard_html', 'Writes a saved dashboard as a standalone HTML file.',
        S.obj({ dashboard: S.str('dashboard id or name') }),
        async (a) => ({ dashboardId: (await item('dashboards', a.dashboard, 'dashboard')).id }));
      fromStep('document', 'generate_document', 'Fills a document template with a dataset\'s data; with group_column one document per value, in a ZIP.',
        S.obj({ document: S.str('template id or name'), dataset: DATASET, format: S.oneOf(['docx', 'pdf', 'html', 'md', 'tex'], 'file format'), group_column: S.strOrNull('column to make one document per value of') }),
        async (a) => ({ documentId: (await item('documents', a.document, 'document')).id, datasetId: (await dataset(a.dataset)).id, format: a.format, groupColumn: a.group_column || '' }));
      fromStep('export', 'export_dataset', 'Writes a dataset as a file.',
        S.obj({ dataset: DATASET, format: S.oneOf(['csv', 'xlsx', 'ods', 'json', 'geojson', 'xml', 'sqlite'], 'file format') }),
        async (a) => ({ datasetId: (await dataset(a.dataset)).id, format: a.format }));
      define({
        name: 'run_flow', writes: true,
        description: 'Runs a saved flow from start to end; answers how each step went and the files it made.',
        parameters: S.obj({ flow: S.str('flow id or name') }),
        async run(a, ctx = {}) {
          const flow = await item('flows', a.flow, 'flow');
          const r = await flows.run(await flows.get(flow.id), { unattended: !!ctx.unattended });
          const out = await flows.output(flow.id);
          return { ok: r.ok, steps: r.steps.map((s) => ({ type: s.type, ok: s.ok, remark: s.warn || undefined, message: s.message })), files: out ? keep([out]) : [] };
        },
      });

      define({
        name: 'run_plan', writes: true,
        description: 'Runs a plan once without saving it: steps as flows store them (command, if, each over a list or a dataset, repeat, stop, ask) as a JSON array in text. Answers how each step went and the files it made. The person approves the whole plan once.',
        parameters: S.obj({ name: S.str('what the plan is called'), steps: S.str('the steps as a JSON array') }),
        async run(a, options = {}) {
          let steps;
          try { steps = JSON.parse(a.steps); } catch (_e) { throw new Error(t('commands.err.json')); }
          const problem = flows.check(steps);
          if (problem) throw new Error(problem);
          // A plan is a flow that is never stored: its own id keeps its files apart, and run() writes nothing back for it.
          const flow = Object.assign(flows.blank(String(a.name || '')), { id: 'plan_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), steps });
          const r = await flows.run(flow, { signal: options.signal, unattended: !!options.unattended });
          if (r.aborted && options.signal && options.signal.aborted) throw new Error(t('commands.err.aborted'));
          const out = await flows.output(flow.id);
          return { ok: r.ok, stopped: r.stopped || null, steps: r.steps.map((s) => ({ path: s.path, type: s.type, ok: s.ok, remark: s.warn || undefined, message: s.message })), files: out ? keep([out]) : [] };
        },
      });

      // ---------------------------------------------------------------------------- charts, maps and documents from scratch (decision F42 b)
      const CHART_TYPES = ['bar', 'barh', 'line', 'timeseries', 'area', 'point', 'histogram', 'heatmap', 'boxplot', 'pie'];
      const COUNT = { field: null, type: 'quantitative', aggregate: 'count', bin: false, timeUnit: '', sort: '', title: '', format: '' };
      define({
        name: 'create_chart', writes: true,
        description: `Makes and saves a chart of a dataset in the chart builder (Vega-Lite): type one of ${CHART_TYPES.join(', ')}; x and y are column names (y null counts the rows for bar, barh, histogram and pie), color a column that gives one series per value or null, aggregate sum, mean, median, min, max, count, distinct or none for y (null: the type's own). Answers the chart's id; the person finds it under Visualisera.`,
        parameters: S.obj({ dataset: DATASET, name: S.str('the chart\'s name'), type: S.oneOf(CHART_TYPES, 'the chart type'), x: S.str('the column on the x axis'), y: S.strOrNull('the column on the y axis, or null to count rows'), color: S.strOrNull('the column that colours the series, or null'), aggregate: S.strOrNull('the aggregate for y, or null') }),
        async run(a) {
          const d = await dataset(a.dataset);
          const type = String(a.type || '');
          if (!CHART_TYPES.includes(type)) throw new Error(t('commands.err.chart.type', { types: CHART_TYPES.join(', ') }));
          const columns = await datasets.columns(d.id);
          const col = (n) => { const c = columns.find((x) => x.name === n); if (!c) throw new Error(t('commands.err.column', { name: String(n) })); return c; };
          const builder = D.require('viz/vega-builder');
          const state = builder.defaultState(type, columns);
          state.x = builder.channel(col(a.x));
          if (a.y) state.y = builder.channel(col(a.y), a.aggregate ? { aggregate: String(a.aggregate) } : {});
          else state.y = Object.assign({}, COUNT);
          state.color = a.color ? builder.channel(col(a.color)) : null;
          const chart = charts.create('vega', d, String(a.name || ''));
          chart.vega.type = type; chart.vega.state = state;
          const saved = await charts.save(chart);
          return { id: saved.id, name: saved.name, type };
        },
      });
      const mapLayerFor = (leaflet, columns, d, index) => {
        if (!leaflet.mappable(columns)) throw new Error(t('commands.err.map.places', { name: d.name }));
        return leaflet.layerFor(columns, d, index);
      };
      define({
        name: 'create_map', writes: true,
        description: 'Makes and saves a map chart with one layer from a dataset that has geometry or coordinates; basemap none or osm (OpenStreetMap, drawn after the person\'s consent). Answers the chart\'s id.',
        parameters: S.obj({ dataset: DATASET, name: S.str('the map\'s name'), basemap: S.strOrNull('none (also null) or osm') }),
        async run(a) {
          const d = await dataset(a.dataset);
          const leaflet = D.require('viz/leaflet');
          const columns = await datasets.columns(d.id);
          const layer = mapLayerFor(leaflet, columns, d, 0);
          const chart = charts.create('map', d, String(a.name || ''));
          chart.map = Object.assign(leaflet.defaultMap(columns, null), { layers: [layer], basemap: a.basemap === 'osm' ? 'osm' : 'none' });
          const saved = await charts.save(chart);
          return { id: saved.id, name: saved.name, layers: 1 };
        },
      });
      define({
        name: 'add_map_layer', writes: true,
        description: 'Adds a layer from a dataset with geometry or coordinates to a saved map chart (by id or exact name). Answers the number of layers.',
        parameters: S.obj({ chart: S.str('the map chart\'s id or exact name'), dataset: DATASET }),
        async run(a) {
          const chart = await item('charts', a.chart, 'chart');
          if (chart.kind !== 'map') throw new Error(t('commands.err.map.chart', { name: chart.name }));
          const d = await dataset(a.dataset);
          const leaflet = D.require('viz/leaflet');
          const columns = await datasets.columns(d.id);
          if (!chart.map) chart.map = leaflet.defaultMap(columns, null);
          chart.map.layers.push(mapLayerFor(leaflet, columns, d, chart.map.layers.length));
          await charts.save(chart);
          return { id: chart.id, layers: chart.map.layers.length };
        },
      });
      define({
        name: 'create_document', writes: true,
        description: 'Saves a document template (Markdown with the app\'s tags, such as {{tabell}}, {{diagram:namn}} or {{antal}}) under Dokument; make_document renders it with a dataset. Answers the template\'s id.',
        parameters: S.obj({ name: S.str('the template\'s name'), body: S.str('the template: Markdown with tags') }),
        async run(a) {
          const saved = await documents.save(documents.create(String(a.name || ''), String(a.body || '')));
          return { id: saved.id, name: saved.name };
        },
      });
      define({
        name: 'make_document', writes: true,
        description: 'Renders a document template (by id or exact name) with a dataset into a file: format docx, pdf, html, md, or tex (LaTeX with its pictures, in a ZIP). The file stays in the app until the person fetches it (list_files). Answers the file\'s name.',
        parameters: S.obj({ document: S.str('the template\'s id or exact name'), dataset: DATASET, format: S.oneOf(['docx', 'pdf', 'html', 'md', 'tex'], 'file format') }),
        async run(a, ctx = {}) {
          const doc = await item('documents', a.document, 'document');
          const d = await dataset(a.dataset);
          const out = await D.require('docgen/generate').generate(doc, d.id, String(a.format || 'html'), askOf(ctx));
          return Object.assign({ files: keep([{ name: out.filename, blob: out.blob }]) }, out.problems.length ? { problems: out.problems } : {});
        },
      });

      // ---------------------------------------------------------------------------- the CDE (decision F42 b): OpenCDE sources signed in under Inhämta
      const hostOf = (url) => { try { return new URL(String(url)).host; } catch (_e) { return String(url || ''); } };
      /** The OpenCDE family, with the group 'cde' (src/boot.js) loaded the first time a CDE command runs. */
      const openCde = () => D.ensure(['cde'], () => D.require('api/families/opencde'));
      const cdeSources = async () => { const opencde = await openCde(); return (await D.require('api/connectors').list()).filter((c) => opencde.isOpenCde(c)); };
      /**
       * A signed-in OpenCDE source by id or name; signing in happens under Inhämta, never through a command. A command that needs a
       * feature of the server (the BCF topics) is refused when the server's own tier does not offer it (what its capabilities
       * announced, which the source's view in Inhämta read before the sign-in).
       * @param {string} ref @param {string} [entry] the command's entry in platform/tier
       */
      async function cde(ref, entry) {
        const opencde = await openCde();
        const connector = pick(await cdeSources(), ref, 'connector');
        if (!opencde.signedIn(connector)) throw new Error(t('commands.err.cde.signin', { name: connector.name }));
        if (entry) tier.guard(entry, { server: connector.id });
        return { opencde, connector };
      }
      const one = (list, ref, idOf, nameOf, what) => {
        const byId = list.find((x) => idOf(x) === ref);
        if (byId) return byId;
        const named = list.filter((x) => sameName(nameOf(x), ref));
        if (named.length === 1) return named[0];
        throw new Error(t(named.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('commands.what.' + what), ref: String(ref) }));
      };
      const cdeProject = async (opencde, connector, ref) => one(await opencde.projects(connector), ref, (p) => p.project_id, (p) => p.name, 'project');
      /**
       * The words a command writes to a server, through the review of personal data that the issues panel uses (ui/share/issue-review):
       * masked unless the person keeps them, whoever asked for the command. Cancelled there or stopped meanwhile, nothing is sent.
       * @param {Record<string, any>} given the texts by field; empty ones are left out @param {any} connector @param {any} project @param {any} ctx
       * @returns {Promise<{texts: Record<string, string>, changed: string[]}>} changed: the fields the review changed
       */
      async function reviewed(given, connector, project, ctx) {
        const texts = Object.fromEntries(Object.entries(given).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
        const out = await D.ensure(['share'], () => D.require('ui/share/issue-review').issue(null, { texts, server: connector.name, project: project.name }));
        if (ctx && ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
        if (!out) throw Object.assign(new Error(t('commands.err.review')), { refused: true });
        return { texts: out.texts, changed: Object.keys(texts).filter((k) => out.texts[k] !== texts[k]) };
      }
      const SENT = ' The texts go through the review of personal data first: the person may have e-mail addresses, phone and identity numbers masked, and changed_in_review then names the fields.';
      const SOURCE = S.str('the OpenCDE source\'s id or name (list_cde_sources); it must be signed in under Inhämta');
      const PROJECT = S.str('the project\'s id or exact name (cde_projects)');
      define({
        name: 'list_cde_sources', writes: false,
        description: 'The OpenCDE sources the app knows (Dataregium and other servers): id, name, host, and whether each is signed in. Signing in happens under Inhämta, never here.',
        parameters: S.obj({}),
        async run() { const opencde = await openCde(); return { sources: (await cdeSources()).map((c) => ({ id: c.id, name: c.name, host: hostOf(c.baseUrl), signed_in: opencde.signedIn(c) })) }; },
      });
      define({
        name: 'cde_projects', attended: true, writes: false,
        description: 'The projects of a signed-in OpenCDE source: id and name.',
        parameters: S.obj({ source: SOURCE }),
        async run(a) { const { opencde, connector } = await cde(a.source); return { projects: (await opencde.projects(connector)).map((p) => ({ id: p.project_id, name: p.name })) }; },
      });
      define({
        name: 'cde_topics', attended: true, writes: false,
        description: `The BCF topics (issues) of a project as a table: number, guid, title, type, status, priority, assigned to and dates; at most ${MAX_ROWS} rows.`,
        parameters: S.obj({ source: SOURCE, project: PROJECT }),
        async run(a) {
          const { opencde, connector } = await cde(a.source, 'cmd:cde_topics');
          const p = await cdeProject(opencde, connector, a.project);
          const tbl = await opencde.fetchTopics(connector, p.project_id);
          return { columns: tbl.columns, rows: tbl.rows.slice(0, MAX_ROWS), total: tbl.rows.length, truncated: tbl.rows.length > MAX_ROWS };
        },
      });
      define({
        name: 'cde_create_topic', attended: true, sends: true, writes: true,
        description: 'Creates a BCF topic (issue) in a project: a title, and optionally a description, a status, a priority and a type among the values the server allows. Answers the topic\'s guid and number.' + SENT,
        parameters: S.obj({ source: SOURCE, project: PROJECT, title: S.str('the title'), description: S.strOrNull('the description'), status: S.strOrNull('topic_status'), priority: S.strOrNull('priority'), type: S.strOrNull('topic_type') }),
        async run(a, ctx = {}) {
          const { opencde, connector } = await cde(a.source, 'cmd:cde_create_topic');
          const p = await cdeProject(opencde, connector, a.project);
          const { texts, changed } = await reviewed({ title: a.title, description: a.description, topic_status: a.status, priority: a.priority, topic_type: a.type }, connector, p, ctx);
          const topic = await opencde.createTopic(connector, p.project_id, Object.assign({ title: '' }, texts));
          return Object.assign({ guid: topic.guid, number: topic.server_assigned_id || null, title: topic.title }, changed.length ? { changed_in_review: changed } : {});
        },
      });
      define({
        name: 'cde_comment', attended: true, sends: true, writes: true,
        description: 'Adds a comment to a BCF topic (by guid or exact title) in a project. Answers the comment\'s guid.' + SENT,
        parameters: S.obj({ source: SOURCE, project: PROJECT, topic: S.str('the topic\'s guid or exact title'), comment: S.str('the comment') }),
        async run(a, ctx = {}) {
          const { opencde, connector } = await cde(a.source, 'cmd:cde_comment');
          const p = await cdeProject(opencde, connector, a.project);
          const tp = one(await opencde.allTopics(connector, p.project_id), a.topic, (x) => x.guid, (x) => x.title, 'topic');
          const { texts, changed } = await reviewed({ comment: a.comment }, connector, p, ctx);
          const c = await opencde.createComment(connector, p.project_id, tp.guid, { comment: texts.comment || '' });
          return Object.assign({ guid: c.guid, topic: tp.guid }, changed.length ? { changed_in_review: changed } : {});
        },
      });
      define({
        name: 'cde_files', attended: true, writes: false,
        description: 'The files of a project on the server: name, whether it is a model, its version, date and document id.',
        parameters: S.obj({ source: SOURCE, project: PROJECT }),
        async run(a) {
          const { opencde, connector } = await cde(a.source);
          const p = await cdeProject(opencde, connector, a.project);
          return { files: (await opencde.filesList(connector, p.project_id)).map((f) => ({ name: f.filename, model: !!f.model, version: f.versionIndex || null, date: f.date || null, document_id: f.documentId || null })) };
        },
      });
      define({
        name: 'cde_fetch_file', attended: true, writes: true,
        description: 'Fetches a project file (by exact name or document id) into the app as a dataset of its kind: a model, a document, a table. Answers the dataset\'s id and name.',
        parameters: S.obj({ source: SOURCE, project: PROJECT, file: S.str('the file\'s exact name or document id') }),
        async run(a) {
          const { opencde, connector } = await cde(a.source);
          const p = await cdeProject(opencde, connector, a.project);
          const entry = one(await opencde.filesList(connector, p.project_id), a.file, (f) => f.documentId, (f) => f.filename, 'file');
          const meta = await opencde.importFile(connector, p, entry);
          return { id: meta.id, name: meta.name, kind: meta.kind || 'table' };
        },
      });

      // ---------------------------------------------------------------------------- code
      /** What a run of R or Python gave, as data: text, the error, new datasets and the number of plots. */
      function codeAnswer(res) {
        const entries = (res && res.entries) || [];
        const error = entries.find((e) => e.kind === 'error');
        if (error) throw new Error(String(error.text || '').slice(0, MAX_TEXT));
        const text = entries.filter((e) => e.kind === 'stdout' || e.kind === 'stderr' || e.kind === 'text').map((e) => e.text).join('');
        return {
          output: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text, cut: text.length > MAX_TEXT,
          datasets: entries.filter((e) => e.kind === 'dataset' && e.meta).map((e) => ({ id: e.meta.id, name: e.meta.name })),
          plots: entries.filter((e) => e.kind === 'plot' || e.kind === 'image').length,
        };
      }
      define({
        name: 'run_r', writes: true,
        description: 'Runs R code in the app\'s R (WebR) with the datasets under /data, as the R console in Analysera; tables written with dm_write() become datasets. Answers the printed output, new datasets and the number of plots.',
        parameters: S.obj({ code: S.str('R code') }),
        async run(a, ctx = {}) { return codeAnswer(await D.ensure(['engines'], () => D.require('data/r-bridge').bridge.run(String(a.code), askOf(ctx)))); },
      });
      define({
        name: 'run_python', writes: true,
        description: 'Runs Python code in the app\'s Python (Pyodide) with the datasets under /data, as the Python console in Analysera; tables written with dm_write() become datasets. Python starts when the person approves. Answers the printed output, new datasets and the number of plots.',
        parameters: S.obj({ code: S.str('Python code') }),
        async run(a, ctx = {}) { return codeAnswer(await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.run(String(a.code), askOf(ctx)))); },
      });

      return { define, get, list, tools, validate, run, laid, check, present, files, take, operationSchema, MAX_ROWS };
    });
})();
