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
  D.define('data/commands', ['data/datasets', 'data/operations', 'data/recipes', 'data/flows', 'data/kinds', 'data/query', 'platform/storage/idb', 'viz/charts', 'viz/dashboards', 'docgen/documents', 'data/lists', 'platform/tier', 'data/command-register', 'data/country', 'data/check-answer', 'data/commands-places', 'data/commands-sources', 'data/commands-shared', 'data/operation-search', 'data/operation-help', 'data/commands-flows', 'data/command-files', 'data/commands-figures', 'data/commands-underlays', 'data/commands-sheets', 'data/commands-issues', 'data/ai-log', 'data/ai-changes', 'data/ai-marks', 'data/commands-scans', 'data/commands-maps', 'data/commands-proposals', 'data/picture-answers', 'data/commands-pictures', 'data/flow-check', 'data/commands-tables', 'data/commands-rules', 'data/commands-ground', 'data/commands-models', 'data/approval-words', 'data/commands-ready', 'data/ai-policy', 'data/python-ask', 'data/open-holes', 'data/commands-deliveries'],
    (datasets, ops, recipes, flows, kinds, query, idb, charts, dashboards, documents, lists, tier, register, country, checkAnswer, commandsPlaces, sourceCommands, sharedCommands, operationSearch, operationHelp, flowCommands, commandFiles, figureCommands, underlayCommands, sheetCommands, issueCommands, aiLog, aiChanges, aiMarks, scanCommands, mapCommands, proposalCommands, pictures, pictureCommands, flowCheck, tableCommands, ruleCommands, groundCommands, modelCommands, approvalWords, readyCommands, aiPolicy, python, openHoles, deliveryCommands) => {
      const t = (k, p) => D.t(k, p);
      const MAX_ROWS = 200; const MAX_PARTS = 500;
      const MAX_VERSIONS = 100;
      const MAX_TEXT = 8000;
      const MAX_FILES = 50;
      /** @type {Map<string, any>} */ const registry = new Map();
      /** What each file is made of is kept with it, for the review when a program fetches it. @type {Map<string, {blob: Blob, made: any}>} */ const outputs = new Map();
      /** In the tests: an answer that is not what the register says is an error. */
      let strict = false;

      // ---------------------------------------------------------------------------- schemas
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
        if (schema.enum && !schema.enum.includes(value)) return [`${at}: ${t('commands.arg.enum', { values: schema.enum.filter((v) => v !== null).join(', ') })}`];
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
            if (!sub) { if (schema.additionalProperties === false) out.push(`${path ? path + '.' : ''}${name}: ${t('commands.arg.unknown')} (${Object.keys(schema.properties).join(', ') || '–'})`); continue; }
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
      /** The datasets a command's arguments name, by the parameters that say they take one. @param {any} parameters @param {any} args @returns {string[]} */
      const datasetsNamed = (parameters, args) => Object.entries((parameters && parameters.properties) || {})
        .filter(([key, p]) => /** @type {any} */ (p).type === 'string' && /dataset id or exact name/.test(String(/** @type {any} */ (p).description)) && typeof (args && args[key]) === 'string').map(([key]) => args[key]);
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
      /** Keeps what a command made, under a name not yet taken; the person fetches it later. @param {any[]} files @param {any} [made] what they are made of (data/command-files origin), null when it is not known */
      function keep(files, made = null) {
        const names = [];
        for (const f of files || []) {
          let name = f.name; let n = 2;
          while (outputs.has(name)) { name = String(f.name).replace(/(\.[^.]+)?$/, ` ${n}$1`); n++; }
          outputs.set(name, { blob: f.blob, made });
          names.push(name);
        }
        while (outputs.size > MAX_FILES) outputs.delete(outputs.keys().next().value);
        return names;
      }
      /** The files commands have made and not yet handed over. */
      function files() { return Array.from(outputs.entries()).map(([name, { blob }]) => ({ name, size: blob.size, type: blob.type })); }
      /** A file a command made, handed to the person once. @param {string} name @returns {{name: string, blob: Blob}|null} */
      function take(name) { const kept = outputs.get(name); if (!kept) return null; outputs.delete(name); return { name, blob: kept.blob }; }

      // ---------------------------------------------------------------------------- the registry
      /**
       * Adds a command: its post in data/command-register (name, writes, texts, arguments, answer) with what it does. `attended`:
       * it may have to ask the person (signing in, a consent of its own), so a flow at start never runs it. The run's ctx says
       * `unattended` for a flow at start; whatever the command fetches then gets `ask: false`. `sends`: words of its arguments leave
       * the app, so it runs them through the review before sharing (`reviewed`) and must be attended.
       * @param {{name: string, run: (args: any, ctx: any) => Promise<any>, step?: any, writes?: boolean, description?: string, parameters?: any, returns?: any, attended?: boolean, sends?: boolean}} what
       */
      function define(what) {
        const cmd = /** @type {any} */ (Object.assign({}, register.entry(what.name), what));
        if (!/^[a-z][a-z0-9_]*$/.test(cmd.name)) throw new Error('A command name is snake_case: ' + cmd.name);
        if (!cmd.parameters || typeof cmd.description !== 'string') throw new Error('A command has its post in data/command-register: ' + cmd.name);
        if (cmd.sends && !(cmd.writes && cmd.attended)) throw new Error('A command that sends must be writing and attended: ' + cmd.name);
        registry.set(cmd.name, cmd);
        return cmd;
      }
      /** What was asked for as the command and its arguments of today (data/command-register `resolve`), JSON arguments as text. */
      function resolve(name, args) {
        const r = register.resolve(name, args); const cmd = registry.get(r.name);
        // Steps that another command answered by reference stand as themselves from here on: in the approval, the log and the run.
        if (r.args && /^(change_model|check_model_changes)$/.test(r.name) && proposalCommands.isKept(r.args.steps)) r.args = Object.assign({}, r.args, { steps: proposalCommands.stepsOf(r.args.steps) });
        if (cmd && cmd.json && r.args && typeof r.args === 'object') {
          const loose = cmd.json.filter((k) => r.args[k] && typeof r.args[k] === 'object');
          if (loose.length) r.args = Object.assign({}, r.args, Object.fromEntries(loose.map((k) => [k, JSON.stringify(r.args[k])])));
        }
        return r;
      }
      /** A command by its name, an old name or an address. @param {string} name */
      function get(name) { return registry.get(register.resolve(name).name) || null; }
      /** Whether the tier in effect shows a command (platform/tier, `cmd:<name>`). @param {string} name */
      const shown = (name) => tier.shows('cmd:' + name) && country.shows('cmd:' + name);
      /** The commands the tier in effect shows, as data; `all` lists the others too. @param {{writes?: boolean, all?: boolean}} [filter] */
      function list(filter = {}) {
        return Array.from(registry.values()).filter((c) => (filter.writes === undefined || c.writes === filter.writes) && (filter.all || shown(c.name)))
          .map((c) => ({ name: c.name, group: c.group, writes: c.writes, attended: !!c.attended, sends: !!c.sends, summary: c.summary, description: c.description, parameters: c.parameters, returns: c.returns }));
      }
      /** The commands as an AI provider's tools. @param {{writes?: boolean}} [filter] */
      function tools(filter = {}) { return list(filter).map((c) => ({ name: c.name, description: c.description + (c.writes ? ' Changes the app: the person approves it first.' : ''), parameters: c.parameters })); }
      /** @param {string} name @param {any} args @returns {string[]} */
      function validate(name, args) {
        const asked = resolve(name, args); const cmd = registry.get(asked.name);
        if (!cmd) return [t('commands.err.unknown', { name: String(name) })];
        return wrongIn(cmd, asked.args);
      }
      /** What is wrong with a command's arguments: in its own words where it has such (`faults`), else against its schema. @param {any} cmd @param {any} args @returns {string[]} */
      function wrongIn(cmd, args) { const own = cmd.faults && args && typeof args === 'object' ? cmd.faults(args) : []; return own.length ? own : check(cmd.parameters, args); }

      /**
       * The arguments of a command as a new step has them: an operation's parameters that were added after steps without them were
       * saved (`later` in data/operations) are written in it, so that the person sees them before they approve and the step does the
       * same whenever it is run again (P-2389). @param {string} name @param {any} args @returns {any}
       */
      function laid(name, args) {
        const asked = resolve(name, args); args = asked.args;
        if (asked.name === 'create_flow' && args && typeof args.steps === 'string') {
          // The steps of a flow are laid out one by one, so that the person approves what each will do.
          try {
            const steps = JSON.parse(args.steps); if (flows.check(steps)) return args;
            D.require('data/step-words').walk(steps, (s) => { if (s.type === 'command' && s.params.args && typeof s.params.args === 'object') s.params.args = laid(s.params.command, s.params.args); });
            return Object.assign({}, args, { steps: JSON.stringify(steps) });
          } catch (_e) { return args; } // the run says what is wrong with them
        }
        if (asked.name !== 'apply_operation' || !args) return args;
        let op; let params;
        try { op = ops.get(args.operation); params = JSON.parse(args.params || '{}'); } catch (_e) { return args; } // the run says what is wrong with them
        const missing = params && typeof params === 'object' && !Array.isArray(params) ? (op.params || []).filter((p) => p.later && p.default !== undefined && params[p.name] === undefined) : [];
        return missing.length ? Object.assign({}, args, { params: JSON.stringify(Object.assign(params, Object.fromEntries(missing.map((p) => [p.name, p.default])))) }) : args;
      }

      /** The commands with a status of an issue's. */
      const STATUS_COMMANDS = new Set(['create_issue', 'change_issue', 'cde_create_topic']);
      /** The operations that choose, order or name rows and columns, and write no value. */
      const CHOOSES = /^(regex_filter|delete_rows?|keep_top|sort_rows|remove_\w+|drop_columns|reorder_columns|sample_rows|set_type)$/;
      /**
       * Whether an operation on a table writes an approval: a value in a table of issues, which an export or a server takes as the issue's
       * status, or a table written in a model whose columns say it. What a formula puts together is not seen. @param {any} a apply_operation's arguments
       */
      async function tableApproves(a, dataset) {
        const id = String(a.operation).replace(/^table\./, ''); let params; try { params = operationParams(a); } catch (_e) { return false; }
        const texts = (/** @type {any} */ v) => (typeof v === 'string' ? (/^\s*[[{]/.test(v) ? (() => { try { return texts(JSON.parse(v)); } catch (_e) { return [v]; } })() : [v]) : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : []);
        if (id === 'ifc_apply_table') {
          const from = await dataset(params.table).catch(() => null); if (!from) return false; const { engine } = await datasets.ensureOpen(from.id);
          for (const c of await datasets.columns(from.id)) {
            const q = datasets.quoteIdent(c.name); const got = await engine.exec(`select distinct ${q} from data where ${q} is not null limit 5000`);
            const names = [c.name, c.sourceName, c.label].filter(Boolean).map((x) => String(x).split('.').pop());
            if ((got[0] ? got[0].values : []).some((/** @type {any[]} */ r) => names.some((n) => approvalWords.field(n, r[0], { own: true })))) return true;
          }
          return false;
        }
        const at = await dataset(a.dataset).catch(() => null); if (!at || CHOOSES.test(id) || !(at.source && at.source.format === 'bcf')) return false;
        return texts(params).some(approvalWords.approves);
      }
      /**
       * Why an AI may not run a command with these arguments: a step of theirs approves or signs, or changes an approval that is there
       * (ai/person-only), or it writes a status with the words that say so (data/approval-words): in an issue here or on a server, in a
       * table of issues, in what a table writes in a model, or in a sheet. Null when it may; what is wrong with the arguments otherwise, the run says.
       * @param {string} name @param {any} args @returns {Promise<string|null>}
       */
      async function personsPart(name, args, held) {
        // One that is held back is as one that is not there: the answer never tells them apart.
        const at_ = async (/** @type {any} */ ref) => { const d = await dataset(ref); if (held && held(d.id)) throw new Error('held back'); return d; };
        const asked = resolve(name, args); const a = asked.args || {}; let steps = null;
        if (STATUS_COMMANDS.has(asked.name) && approvalWords.approves(a.status)) return t('commands.issue.err.approve', { value: a.status });
        if (/_(sheets?|title_block)$/.test(asked.name) && approvalWords.sets(a)) return t('commands.err.person');
        if (asked.name === 'change_model' || asked.name === 'check_model_changes') steps = a.steps;
        else if (asked.name === 'apply_operation' && String(a.operation).replace(/^table\./, '') === 'ifc_changeset') steps = a.params;
        else if (asked.name === 'apply_operation' && await tableApproves(a, at_)) return t('commands.err.person');
        if (asked.name === 'create_flow') {
          const all = /** @type {any[]} */ ([]); try { const list = JSON.parse(a.steps); if (!flows.check(list)) D.require('data/step-words').walk(list, (s) => { if (s.type === 'command') all.push(s.params); }); } catch (_e) { return null; }
          for (const p of all) { let inner = p.args || {}; if (typeof inner === 'string') { try { inner = JSON.parse(inner); } catch (_e) { continue; } } const no = await personsPart(p.command, inner, held); if (no) return no; }
          return null;
        }
        if (!steps) return null;
        const personOnly = await D.ensure(['model-new'], () => D.require('ai/person-only'));
        const at = await at_(a.dataset).catch(() => null); // none: the run says so
        return (await personOnly.check(at ? at.id : '', personOnly.stepsIn(steps))) ? t('commands.err.person') : null;
      }

      /**
       * Runs a command. Never throws: the answer says what went wrong, so that a caller (or an AI) can act on it.
       * @param {string} name
       * @param {any} args
       * @param {{trusted?: boolean, approve?: (cmd: {name: string, description: string}, args: any) => Promise<boolean>, signal?: AbortSignal, unattended?: boolean, saved?: boolean, ai?: boolean, pictures?: any, by?: {way: string, name?: string, version?: string}}} [options]
       *   trusted: the person runs it themselves (a button, their own flow); approve: asked before a writing command otherwise;
       *   unattended: a flow at start, which nobody watches: the command asks for nothing (its steps, code and documents get
       *   `ask: false`), and a command that may have to ask (`attended`) is refused; saved: a step of a saved flow, which does what
       *   it did when it was saved (see `laid`); ai: an AI asked for it, or a program from outside, which may be one: approving and
       *   signing in a model are the person's, so such steps are refused before anyone is asked, in what it starts too;
       *   by: who it is run for (`way`: bridge, assistant), for the log of what an AI does (data/ai-log); who: which AI, one for each
       *   connection or run, for the session that its code has of its own (data/ai-engines);
       *   pictures: a caller that takes a picture in the answer, once the person has said yes (data/picture-answers); others get the file's name
       * @returns {Promise<{ok: boolean, result?: any, error?: string, refused?: boolean}>}
       */
      async function run(name, args, options = {}) {
        // What an AI or a program runs is logged and shown while it happens (data/ai-log), and the steps of a flow are logged under it;
        // the person's own hand is not.
        const parent = options.by ? null : options.ai ? aiLog.parent() : options.saved ? flowEntry : null;
        const by = options.by || (parent ? parent.by : options.ai ? { way: 'program' } : null);
        // For whom it runs in the end, for what the projects let an AI read: one that a model on this computer started stays with it.
        const asker = parent ? Object.assign({}, parent.by, { device: aiLog.running().every((e) => e.by.device) }) : options.ai && !options.by && flowEntry ? flowEntry.by : by;
        // Which AI: its connection where the caller says (`who`), what a command it has started is part of, else the way in and the name.
        const who = options.who || (parent && whose.get(parent)) || (by ? by.way + ' ' + (by.name || '') : '');
        return by ? logged(name, args, Object.assign({}, options, { asker, who }), by, parent) : runNow(name, args, options);
      }
      /** Which AI a command under way is run for. @type {WeakMap<any, string>} */ const whose = new WeakMap();
      /** The entry of the flow that runs: its own, or the command's that started it. @type {any} */ let flowEntry = null;
      let flowEnds = /** @type {((r: any) => void)|null} */ (null);
      flows.subscribe((type, x) => {
        if (type === 'start' && x) {
          flowEntry = aiLog.running(true).reverse().find((e) => /^run_(flow|plan)$/.test(e.command)) || null; if (flowEntry) return;
          const made = /** @type {any[]} */ ([]); const touched = new Map();
          const entry = flowEntry = aiLog.begin({ name: 'run_flow', title: t('ailog.flow', { name: x.name }), args: {}, by: { way: 'flow', name: x.name }, writes: true, mode: 'hantera' });
          const unfollow = datasets.subscribe((kind, d) => { if (!d || !d.id) return; if (kind === 'created' && !d.trashed) made.push({ id: d.id, name: d.name }); else if (kind === 'dirty') touched.set(d.id, ''); });
          flowEnds = async (r) => {
            unfollow(); for (const d of made) touched.delete(d.id); for (const id of touched.keys()) { const d = await datasets.get(id).catch(() => null); if (d) touched.set(id, d.name); else touched.delete(id); }
            const wrong = (r.steps || []).find((/** @type {any} */ s) => !s.ok);
            aiLog.end(entry, /** @type {any} */ ({ state: r.aborted ? 'stopped' : r.ok ? 'done' : 'error', error: r.ok ? '' : String((wrong && wrong.message) || ''), made, touched: Array.from(touched, ([id, name]) => ({ id, name })), writes: made.length + touched.size > 0 }));
          };
        } else if (type === 'end') { const ends = flowEnds; flowEntry = flowEnds = null; if (ends) ends(x || {}); }
      });
      /** What a command that is asked about does, in words, read once for the question and the log. @type {WeakMap<any, Promise<any>>} */ const told = new WeakMap();
      /** A look at what the last command changed, which the next one that changes something waits for. */
      let looking = /** @type {Promise<any>} */ (Promise.resolve());
      /** A command run for an AI or a program: its entry in the log, Stop, and what it changed. @param {string} name @param {any} args @param {any} options @param {any} by @param {any} parent */
      async function logged(name, args, options, by, parent) {
        const asked = resolve(name, args); const cmd = registry.get(asked.name); const a = asked.args && typeof asked.args === 'object' ? asked.args : {};
        const writes = !!(cmd && cmd.writes); const ref = a.dataset || a.to || (cmd && cmd.group === 'model' ? a.a : null);
        const ds = ref ? await dataset(String(ref)).catch(() => null) : null;
        const entry = aiLog.begin({ name: asked.name, operation: asked.address || a.operation || a.check || a.analysis || a.tool || '', title: D.require('data/step-words').title(asked.name, ds && a.dataset ? Object.assign({}, a, { dataset: ds.name }) : a), args: a, by, writes, mode: aiLog.modeOf(asked.name, a, ds), dataset: ds, parent }); whose.set(entry, options.who);
        const stopped = /** @type {AbortSignal} */ (aiLog.signalOf(entry)); const own = new AbortController(); const abort = () => own.abort();
        for (const s of [stopped, options.signal]) { if (s && s.aborted) abort(); else if (s) s.addEventListener('abort', abort, { once: true }); }
        let was = /** @type {any} */ (null); const touched = new Map(); const made = /** @type {any[]} */ ([]); const nested = /^(run_flow|run_plan|run_script|run_r|run_python)$/.test(asked.name);
        const look = async () => { if (!writes || !ds || was) return; await looking; was = await aiChanges.before(ds.id).catch((err) => { D.log('commands', 'nothing to compare with', err); return null; }); };
        const unfollow = !writes ? () => {} : datasets.subscribe((type, x) => { if (type === 'created' && x && x.id && !x.trashed) made.push({ id: x.id, name: x.name }); else if (nested && type === 'dirty' && x && x.id) touched.set(x.id, ''); });
        // What is asked for is marked in the views until it is refused, or done and marked as done.
        let asking = false; let proposed = ''; const letProposal = () => { if (proposed) aiMarks.propose(proposed, null); proposed = ''; };
        // The log says what a change does in the words of the approval (P-3117), read before it is made: what is taken away has its name then.
        const inWords = async (/** @type {any} */ args_, /** @type {boolean} */ kept) => {
          const said = explain(asked.name, args_); if (kept && args_ && typeof args_ === 'object') { told.set(args_, said); said.catch(() => {}); }
          const steps = ((await said.catch(() => null)) || {}).steps || []; const words = steps.filter((/** @type {any} */ s) => !s.error).map((/** @type {any} */ s) => String(s.title));
          if (words.length && words.length === steps.length) aiLog.change(entry, { title: words.length > 1 ? t('ailog.steps.more', { what: words[0], n: words.length - 1 }) : words[0], steps: words.slice(0, 50) });
        };
        const changes = /^change_(model|plan|layer|drawing)$/.test(asked.name); let worded = /** @type {Promise<any>} */ (Promise.resolve());
        const approve = options.approve ? async (/** @type {any} */ c, /** @type {any} */ shown) => {
          if (changes) worded = inWords(shown, true).catch((err) => D.log('commands', 'the words of the log', err));
          aiLog.change(entry, { asking: true }); let yes = false; asking = true;
          proposalOf(c.name, shown).then((p) => { if (p && asking) { proposed = p.id; aiMarks.propose(p.id, p.marks); if (p.later) p.later.then((warnings) => { if (warnings.length && asking && proposed === p.id) aiMarks.propose(p.id, Object.assign({}, p.marks, { warnings })); }); } }).catch((err) => D.log('commands', 'the proposal could not be shown', err));
          try { yes = (await options.approve(c, shown)) === true; } finally { asking = false; told.delete(shown); if (!yes) letProposal(); aiLog.change(entry, { asking: false, approved: entry.approved === false ? false : yes }); }
          if (yes) { await worded; await look(); }
          return yes;
        } : undefined;
        // A step of the person's own flow is not compared, which would take time from it: what it reached stands with the flow.
        if (options.trusted && by.way !== 'flow') { if (changes) await inWords(a, false).catch((err) => D.log('commands', 'the words of the log', err)); await look(); }
        /** @type {any} */ let out;
        try { out = await runNow(name, args, Object.assign({}, options, { signal: own.signal, entry }, approve ? { approve } : {})); } finally {
          unfollow(); for (const s of [stopped, options.signal]) if (s) s.removeEventListener('abort', abort);
        }
        // Only what the answer names was made by the command: the person may make something of their own meanwhile.
        const said = out.ok ? JSON.stringify(out.result) : ''; const own_ = made.filter((x) => !(ds && x.id === ds.id) && (nested || said.includes(x.id) || said.includes(JSON.stringify(String(x.name)).slice(1, -1))));
        for (const id of touched.keys()) { const d = await datasets.get(id).catch(() => null); if (d && !own_.some((x) => x.id === id)) touched.set(id, d.name); else touched.delete(id); }
        const missed = out.ok && out.result && out.result.done === false;
        aiLog.end(entry, { state: out.ok ? (missed ? 'error' : 'done') : own.signal.aborted ? 'stopped' : out.refused || out.person ? 'refused' : 'error', error: out.ok ? (missed ? notDone(out.result) : '') : String(out.error || ''), ...(out.held ? { held: aiLog.masked(String(out.held)).slice(0, 1000) } : {}), made: own_, touched: Array.from(touched, ([id, n]) => ({ id, name: n })) });
        // One that was stopped or went wrong may have done something first.
        if (was) {
          looking = aiChanges.after(was).then((found) => {
            if (!found.changed && !found.undo) return;
            // What Visa points out: the first of what is new or changed.
            aiLog.change(entry, { changed: found.changed, undo: found.undo, focus: found.marks ? Object.keys(found.marks.kinds).slice(0, 200).map(Number) : null });
            if (found.marks && !entry.own) aiMarks.add(was.id, found.marks);
          }).catch((err) => D.log('commands', 'what was changed could not be told', err)).then(letProposal);
        } else letProposal();
        return out;
      }
      /** The commands that change what is kept beside a model and never in its file, or beside a table's rows, and the fact of the dataset each changes: `undo` takes it back (data/recipes `beside`, P-2897). */
      const BESIDE = /** @type {Record<string, string>} */ ({ add_sheet: 'drawings', update_sheet: 'drawings', create_sheets: 'drawings', delete_sheet: 'drawings', update_title_block: 'drawings', change_drawing_look: 'drawings', add_underlay: 'underlays', delete_underlay: 'underlays',
        add_table_rule: 'rules', delete_table_rule: 'rules', update_schedule_rules: 'scheduleRules', create_design_question: 'alternatives', update_design_question: 'alternatives', delete_design_question: 'alternatives' });
      /** Runs a command, with what it changes beside the model kept for undo. @template T @param {any} cmd @param {any} args @param {() => Promise<T>} fn @returns {Promise<T>} */
      async function besides(cmd, args, fn) {
        const key = BESIDE[cmd.name]; if (!key) return fn();
        const d = await dataset(args.dataset); return recipes.beside(d.id, key, D.require('data/step-words').title(cmd.name, Object.assign({}, args, { dataset: d.name })), fn);
      }
      /** Throws when a step of a flow names a dataset that is not there; what a step takes from one before it is not known yet. @param {any} text the steps */
      async function namesThere(text) {
        let list = text; if (typeof text === 'string') { try { list = JSON.parse(text); } catch (_e) { return; } } if (!Array.isArray(list) || flows.check(list)) return; // the run says what is wrong with them
        const refs = /** @type {string[]} */ ([]);
        D.require('data/step-words').walk(list, (s) => {
          if (s.type !== 'command' || !s.params) return; let args = s.params.args || {}; if (typeof args === 'string') { try { args = JSON.parse(args); } catch (_e) { return; } }
          const asked = resolve(s.params.command, args); const cmd = registry.get(asked.name); if (cmd) refs.push(...datasetsNamed(cmd.parameters, asked.args));
        });
        for (const ref of refs) if (ref && !ref.includes('{{')) await dataset(ref);
      }
      /** The answer when what may be read could not be told: nothing of it, with the reason for the person alone. @param {any} err */
      function heldBack(err) {
        console.error('[commands] what an AI may read', err);
        return Object.defineProperty({ ok: false, refused: true, error: t('aipolicy.hidden') }, 'held', { value: D.require('data/query').words(err), configurable: true });
      }
      /** Runs a command, whoever asked for it. @param {string} name @param {any} args @param {any} options @returns {Promise<any>} */
      async function runNow(name, args, options) {
        const asked = resolve(name, args); const cmd = registry.get(asked.name);
        if (!cmd || !shown(cmd.name) || !aiPolicy.outside(options, options.asker)) return runChecked(name, args, options);
        // What is wrong whatever the names stand for is said first, so that it does not tell a name that is held back from one of nothing.
        const given = options.saved ? asked.args : laid(asked.name, asked.args);
        if (check(cmd.parameters, given).length || await personsPart(cmd.name, given, () => true).catch(() => null) || (asked.address && cmd.name === 'change_model' && !(await modelTool(asked.address.slice('model.'.length)).catch(() => null)))) return runChecked(name, args, options);
        // The one gate for data of a project that lets no AI outside the computer read it (data/ai-policy), before anything is looked up or asked.
        /** @type {any} */ let said; try { said = await aiPolicy.gate(cmd, asked.args, { lists: () => Promise.all(Object.values(ITEMS).map((f) => f())), files: outputs, project: cdeTies, server: cdeServer }); } catch (err) { return heldBack(err); }
        if (said.no) return said.no;
        // A flow is kept without a look at what its steps name: one that names nothing there is answered as one that names what is held back.
        if (said.view && cmd.name === 'create_flow') { try { await namesThere(given.steps); } catch (err) { return heldBack(err); } }
        const seen = said.view; const w = seen ? aiPolicy.watch(seen) : null; let out; try { out = await runChecked(name, args, seen ? Object.assign({}, options, { closed: (/** @type {string} */ id) => !!seen.dataset(id) }) : options); } finally { if (w) await w.end(); }
        try { return await aiPolicy.after(said, cmd, out, { files: outputs, read: w ? w.read : new Set(), left: w ? w.left : undefined }); } catch (err) { return heldBack(err); }
      }
      /**
       * A model's steps in Rita that are not approved are in no answer and no file (P-3182): a command that names the model says how many.
       * @param {any} cmd @param {any} given @returns {Promise<{waiting_steps: number, waiting_note: string}|null>}
       */
      async function unapproved(cmd, given) {
        try {
          const props = (cmd.parameters && cmd.parameters.properties) || {}; const many = Object.keys(props).find((k) => /^dataset ids or exact names/.test(String(props[k].description)));
          const refs = datasetsNamed(cmd.parameters, given).concat((many && given[many]) || []); const whole = !!many && !given[many] && /null for all/.test(props[many].description);
          if (!refs.length && !whole) return null;
          const every = await datasets.list(); const named = whole ? every : Array.from(new Set(refs.map((ref) => pick(every, ref, 'dataset')))); if (!named.some((d) => d.kind === 'model')) return null;
          const n = Array.from((await D.ensure(['model'], () => D.require('data/model-drafts').counts(named))).values()).reduce((sum, c) => sum + c, 0);
          return n ? { waiting_steps: n, waiting_note: t('commands.waiting', { n }) } : null;
        } catch (err) { D.log('commands', 'steps not approved', err); return null; } // the command has run; its answer stands without the line
      }
      async function runChecked(name, args, options) {
        const asked = resolve(name, args); const cmd = registry.get(asked.name);
        if (!cmd) return { ok: false, error: t('commands.err.unknown', { name: String(name) }) };
        // The one place every caller (flows, the bridge, the assistant) runs commands: what the tier hides is refused here.
        if (!shown(cmd.name)) return { ok: false, error: tier.hiddenText('cmd:' + cmd.name), tier: tier.keyOf(tier.tierOf('cmd:' + cmd.name)) };
        const given = options.saved ? asked.args : laid(asked.name, asked.args);
        const wrong = wrongIn(cmd, given);
        if (wrong.length) return { ok: false, error: t('commands.err.args', { name: cmd.name, detail: wrong.slice(0, 8).join('; ') }) };
        if (asked.address && cmd.name === 'change_model') {
          // An operation that does not exist is told before the person is asked to approve it.
          const id = asked.address.slice('model.'.length);
          try { if (!(await modelTool(id))) return { ok: false, error: await noModelTool(id) }; } catch (err) { return { ok: false, error: D.require('data/query').words(err) }; }
        }
        if (options.ai) {
          const persons = await personsPart(cmd.name, given, options.closed);
          if (persons) return { ok: false, person: true, error: persons };
        }
        if (asked.address && places.of(asked.address) && cmd.writes) { try { await places.guard(asked.address, given.dataset); } catch (err) { return { ok: false, error: D.require('data/query').words(err) }; } }
        // What is wrong with what is to be made is told before the person is asked.
        if (cmd.before) { try { await cmd.before(present(given), { ai: !!options.ai, closed: options.closed }); } catch (err) { return { ok: false, error: D.require('data/query').words(err) }; } }
        let shownAs = /** @type {any} */ (null);
        if (cmd.writes && !options.trusted) {
          if (!options.approve) return { ok: false, refused: true, error: t('commands.err.approval', { name: cmd.name }) };
          // A dataset that is not there, or a name that several have, is told now: nobody approves what cannot run.
          try { for (const ref of datasetsNamed(cmd.parameters, given)) await dataset(ref); } catch (err) { return { ok: false, error: D.require('data/query').words(err) }; }
          let yes = false;
          // A command that stands for others is shown with them (run_flow its steps), and what was shown is what may run.
          try { shownAs = cmd.shows ? await cmd.shows(given) : null; } catch (err) { return { ok: false, error: D.require('data/query').words(err) }; }
          try { yes = (await options.approve({ name: cmd.name, description: cmd.description }, shownAs ? shownAs.args : given)) === true; } catch (_e) { yes = false; }
          if (!yes) return { ok: false, refused: true, error: t('commands.err.refused', { name: cmd.name }) };
        }
        if (options.signal && options.signal.aborted) return { ok: false, error: t('commands.err.cancelled') };
        if (options.unattended && cmd.attended) return { ok: false, error: t('commands.err.attended', { name: cmd.name }) };
        try {
          // A picture goes in the answer after the person's yes: what it is of in their words, and the row it has in the log.
          const show = (/** @type {Blob|null} */ blob, /** @type {any} */ about) => pictures.show(blob, Object.assign({ shows: [D.require('data/step-words').title(cmd.name, Object.assign({}, given, about.datasets[0] ? { dataset: about.datasets[0].name } : {})), about.more].filter(Boolean).join(': ') }, about), options.pictures, { signal: options.signal, entry: options.entry });
          const progress = (/** @type {{done: number, total: number}} */ how) => { if (options.entry) aiLog.far(options.entry, how); };
          // A delivery plan with approvals in it is not made for an AI (data/delivery-marks).
          const held = (/** @type {() => Promise<any>} */ fn) => (options.ai && cmd.writes ? D.require('data/delivery-marks').guarded(fn, cmd.name === 'copy_dataset') : fn());
          const made = asked.form ? await modelOperations(args && args.name, !!options.ai) : await held(() => besides(cmd, given, () => cmd.run(present(given), { signal: options.signal, progress, unattended: !!options.unattended, ai: !!options.ai, who: options.who, trusted: !!options.trusted, approve: options.approve, closed: options.closed, approved: shownAs, show })));
          const result = made === undefined ? null : JSON.parse(JSON.stringify(made));
          if (strict && !asked.form && cmd.returns) { const off = check(cmd.returns, result); if (off.length) throw new Error('The answer of ' + cmd.name + ' is not what the register says: ' + off.slice(0, 5).join('; ')); }
          // One operation by its address either happened or did not; the steps of change_model say which of them was wrong.
          if (asked.address && result && result.done === false) return { ok: false, error: notDone(result) };
          // A saved flow keeps the answer it had; anyone else who used an old name is told the new one.
          if (asked.old && !options.saved && result && typeof result === 'object' && !Array.isArray(result)) result.renamed_to = cmd.name;
          if (result && typeof result === 'object' && !Array.isArray(result) && !('waiting_steps' in result)) Object.assign(result, await unapproved(cmd, given));
          return { ok: true, result };
        } catch (err) {
          console.error('[commands] ' + cmd.name, err);
          return Object.assign({ ok: false, error: D.require('data/query').words(err) }, err && err.refused ? { refused: true } : {});
        }
      }

      /** The version on its server a dataset is a copy of, null when it came from no server's document. @param {any} d */
      const serverVersion = (d) => { const cde = d.source && d.source.cde; return cde && cde.documentId && Number(cde.versionIndex) >= 1 ? Number(cde.versionIndex) : null; };
      // ---------------------------------------------------------------------------- reading
      define({
        name: 'list_datasets',
        async run() {
          return { datasets: (await datasets.list()).map((d) => ({ id: d.id, name: d.name, kind: d.kind || 'table', rows: d.rowCount || 0, columns: d.columnCount || 0, server_version: serverVersion(d) })) };
        },
      });
      define({
        name: 'describe_dataset',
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
        if (!names.includes(f.column)) throw new Error(checkAnswer.noColumn(f.column, names));
        const c = q(f.column); const params = /** @type {any[]} */ ([]); const held = (/** @type {'contains'|'startswith'} */ mode) => ({ sql: D.require('analysis/querybuilder').holds(`cast(${c} as text)`, f.value, mode, (/** @type {string} */ x) => { params.push(x); return '?'; }), params });
        switch (f.op) {
          case 'is_null': return { sql: `${c} is null`, params: [] };
          case 'not_null': return { sql: `${c} is not null`, params: [] };
          case 'contains': return held('contains');
          case 'starts_with': return held('startswith');
          // A missing value is not the one named, as in the questions of Söka (S5).
          default: return { sql: f.op === '!=' && f.value !== null && f.value !== undefined ? `(${c} is null or ${c} != ?)` : `${c} ${f.op} ?`, params: [typeof f.value === 'boolean' ? (f.value ? 1 : 0) : f.value] };
        }
      }
      define({
        name: 'read_rows',
        async run(a) {
          const d = await dataset(a.dataset);
          const all = await datasets.columns(d.id);
          const names = all.map((c) => c.name);
          const want = a.columns && a.columns.length ? a.columns : names;
          for (const n of want) if (!names.includes(n)) throw new Error(checkAnswer.noColumn(n, names));
          const parts = (a.filters || []).map((f) => filterSql(f, names));
          const where = parts.length ? { sql: parts.map((p) => p.sql).join(' and '), params: parts.flatMap((p) => p.params) } : undefined;
          if (a.order_by && !names.includes(a.order_by)) throw new Error(checkAnswer.noColumn(a.order_by, names));
          const limit = Math.max(1, Math.min(MAX_ROWS, Number(a.limit) || 50));
          const rows = await datasets.query(d.id, { where, orderBy: a.order_by, dir: a.descending ? 'desc' : 'asc', limit, offset: Math.max(0, Number(a.offset) || 0) });
          const total = await datasets.count(d.id, { where });
          const idx = want.map((n) => names.indexOf(n));
          const nots = (a.filters || []).filter((/** @type {any} */ f) => f.op === '!='); const none = nots.map((/** @type {any} */ f) => `${q(f.column)} is null or ${q(f.column)} = ''`).join(' or ');
          const empty = nots.length && where ? { empty: await datasets.count(d.id, { where: { sql: `${where.sql} and (${none})`, params: where.params } }) } : {};
          return { columns: want, rows: rows.map((r) => idx.map((i) => r[i])), total, truncated: total > (Number(a.offset) || 0) + rows.length, ...empty };
        },
      });
      define({
        name: 'search_rows',
        async run(a) {
          const list = a.datasets && a.datasets.length ? await Promise.all(a.datasets.map((/** @type {string} */ ref) => dataset(ref))) : await datasets.list();
          const search = D.require('analysis/search'); const limit = Math.max(1, Math.min(50, Number(a.limit) || 5)); const results = [];
          const short = (/** @type {any} */ v) => (typeof v === 'string' && v.length > 300 ? v.slice(0, 299) + '…' : v);
          if (!search.words(a.text).length) throw new Error(t('commands.err.words'));
          // Every dataset searched is listed, also one without a hit, so that what is held back from an AI says nothing of what it holds.
          for (const d of Array.from(new Map(list.map((x) => [x.id, x])).values())) {
            const r = await search.searchDataset(d.id, String(a.text), [], { limit, facets: false });
            results.push({ dataset: d.id, name: d.name, total: r.count, columns: r.count ? r.columns.map((/** @type {any} */ c) => c.name) : [], rows: r.rows.map((/** @type {any[]} */ row) => row.slice(1).map(short)) });
          }
          return { results };
        },
      });
      define({
        name: 'summarize_column',
        async run(a) {
          const d = await dataset(a.dataset);
          const s = await datasets.columnStats(d.id, a.column);
          if (!s || !s.column) throw new Error(checkAnswer.noColumn(a.column, (await datasets.columns(d.id)).map((c) => c.name)));
          return { column: a.column, type: s.column.type, rows: s.total, values: s.nonNull, missing: s.nulls, distinct: s.distinct, min: s.min, max: s.max, mean: s.mean, sum: s.sum, top: s.top };
        },
      });
      define({
        name: 'run_sql',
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
      /** list_operations with words to search for, in any of the three languages (data/operation-search): the best first, and without a group in all of them. */
      async function searchOperations(a, ctx) {
        const cmd = registry.get('list_operations'); const { text: _text, ...rest } = a; const first = await cmd.run(rest, ctx);
        const about = new Map(); const ownGroups = new Set(['table', ...TABLE_GROUPS()]); const lists = a.group ? [first] : [first].concat(await Promise.all(first.groups.filter((g) => !ownGroups.has(g)).map((g) => cmd.run({ group: g }, ctx))));
        // What an operation does stands in its description; the lists give only its first sentence.
        if (tier.shows('cmd:change_model') && (!a.group || a.group === 'model')) { const { ops: made, queries } = await modelCatalogue(ctx.ai); for (const x of made.concat(queries)) about.set('model.' + x.name, x); }
        const told = (/** @type {string} */ key) => { const said = t(key); return said === key ? '' : said.replace(/\{[^}]*\}/g, ' '); };
        const seen = new Set(); const all = lists.flatMap((l) => l.operations).filter((x) => !seen.has(x.address) && !!seen.add(x.address));
        const rows = all.map((x) => { const own = about.get(x.address); return { name: x.address, title: x.title, about: own ? own.description : /^table\./.test(x.address) ? told('op.' + x.id + '.help') : '', args: own ? Object.keys((own.parameters && own.parameters.properties) || {}) : [], said: own ? told('ai.change.' + x.id) : x.group || '', of: x }; });
        const { hits, partly } = operationSearch.search(a.text, rows);
        // What no operation is named for has its own, in the order they are used, with an example that is whole (P-3052).
        const how = operationHelp.how(a.text); const own = how ? how.operations.map((x) => all.find((y) => y.address === x)).filter(Boolean) : [];
        if (how && all.some((x) => x.address === how.operations[0])) return { operations: own.concat(partly ? [] : hits.map((x) => x.of).filter((x) => !own.includes(x)).slice(0, 10)), groups: first.groups, example: { command: 'change_model', about: t('commands.how.' + how.id), steps: how.steps } };
        return Object.assign({ operations: hits.map((x) => x.of), groups: first.groups }, partly ? { partly: true } : {});
      }
      define({
        name: 'list_operations',
        async run(a, ctx = {}) {
          if (a.text) return searchOperations(a, ctx);
          const groups = ['table'].concat(TABLE_GROUPS(), tier.shows('cmd:change_model') ? ['model'] : [], places.groups().filter((g) => !TABLE_GROUPS().includes(g)), ['check', 'analysis']);
          if (a.group === 'check' || a.group === 'analysis') return { operations: checkAnswer.listed(a.group).map(({ needs, ...x }) => x), groups };
          if (a.group === 'model') {
            const { ops: made, queries, catalogue } = await modelCatalogue(ctx.ai);
            return { form: catalogue.FORM, version: catalogue.VERSION, operations: made.map((x) => modelRow(x, true)).concat(queries.map((x) => modelRow(x, false))), groups };
          }
          const wanted = a.group && a.group !== 'table' ? a.group : '';
          return { operations: tableOps().filter((op) => !wanted || groupOf(op) === wanted).map(tableRow).concat(places.groups().includes(wanted) ? await places.rows(wanted) : []), groups };
        },
      });
      define({
        name: 'describe_operation',
        async run(a, ctx = {}) {
          const told = await registry.get('describe_operation').tell(a, ctx); const p = told.parameters;
          // The operations' schemas say what may be left out by null alone; the answer says it as JSON Schema does.
          return p && p.properties && !p.required ? Object.assign(told, { parameters: Object.assign({}, p, { required: Object.keys(p.properties).filter((k) => ![].concat(p.properties[k].type || []).includes('null')) }) }) : told;
        },
        async tell(a, ctx) {
          const own = /^(check|analysis)\./.exec(String(a.operation));
          if (own) { const e = checkAnswer.find(String(a.operation), /** @type {any} */ (own[1])); const { needs, ...x } = checkAnswer.rowOf(e); return Object.assign(x, { help: [e.description, needs.length ? `Needs ${needs.join(', ')}.` : ''].filter(Boolean).join(' ') || null, parameters: e.parameters }); }
          if (places.of(String(a.operation))) { const [group, name] = String(a.operation).split('.'); return places.describe(group, name); }
          const at = /^(table|model)\.(.+)$/.exec(String(a.operation)); const [id, part = ''] = at && at[1] === 'model' ? at[2].split('.') : [at ? at[2] : String(a.operation)];
          if (!at || at[1] === 'table') {
            try {
              const op = operation(id); const help = t('op.' + op.id + '.help');
              return Object.assign(tableRow(op), { help: help === 'op.' + op.id + '.help' ? null : help, parameters: operationSchema(op) });
            } catch (err) { if (at || !tier.shows('cmd:change_model')) throw err; if (!(await modelTool(id, ctx.ai))) { const list = await nearModel(id); throw list.length ? new Error(t('commands.err.operation', { name: id }) + ' ' + t('commands.err.near', { list: list.join(', ') })) : err; } }
          }
          const hit = await modelTool(id, ctx.ai);
          if (!hit) throw new Error(await noModelTool(id));
          const { arguments: _names, ...row } = modelRow(hit.tool, hit.writes);
          const schema = operationHelp.nowSchema(hit.tool.parameters); const told = operationHelp.told(hit.tool.name, hit.tool.description, operationHelp.namesIn(schema));
          if (!part) return Object.assign(row, { help: told.common, parameters: schema });
          const kind = told.parts.find((x) => x.key === part); if (!kind) throw new Error(told.parts.length ? t('commands.err.parts', { name: row.address, part, list: told.parts.map((x) => x.key).join(', ') }) : t('commands.err.operation', { name: String(a.operation) }));
          // Of the arguments only those that are another kind's own are left out.
          const others = operationHelp.others(hit.tool.name, part); const { parts: _parts, ...one } = row;
          return Object.assign(one, { address: row.address + '.' + part, help: kind.text, parameters: Object.assign({}, schema, { properties: Object.fromEntries(Object.entries(schema.properties || {}).filter(([k]) => !others.includes(k))) }, schema.required ? { required: schema.required.filter((/** @type {string} */ k) => !others.includes(k)) } : {}) });
        },
      });
      define({
        name: 'list_items',
        async run(a) {
          return { items: (await ITEMS[a.type]()).map((x) => Object.assign({ id: x.id, name: x.name }, x.language ? { language: x.language } : {}, x.datasetId ? { dataset: x.datasetId } : {})) };
        },
      });
      define({
        name: 'list_ai_log',
        async run(a) {
          const { entries, total, dropped } = await aiLog.list(Math.max(1, Math.min(MAX_ROWS, Number(a.limit) || 50)) + 1);
          // Its own reading is not told, and what the arguments held stays in the app: the names of datasets are what list_datasets gives.
          const shownNow = entries.filter((e) => !(e.command === 'list_ai_log' && e.live)).slice(0, Math.max(1, Math.min(MAX_ROWS, Number(a.limit) || 50)));
          return { entries: shownNow.map((e) => ({ time: e.at, way: e.by.way, program: e.by.name || null, command: e.command, operation: e.operation || null, dataset: e.dataset ? e.dataset.name : null, writes: e.writes, approved: e.approved, state: e.state, ms: e.ms, added: e.changed ? e.changed.added : null, changed: e.changed ? e.changed.changed : null, removed: e.changed ? e.changed.removed : null, undone: !!e.undone })), total, removed_before: dropped ? dropped.until : null };
        },
      });
      define({
        name: 'list_files',
        async run() { return { files: files() }; },
      });

      // ---------------------------------------------------------------------------- checks and analyses (F819 a)
      /** The arguments of a check or an analysis, checked against its post; what is wrong stands in the words of the commands. */
      function ownArguments(e, text) {
        let given; try { given = JSON.parse(text || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
        const wrong = check(e.parameters, given); if (wrong.length) throw new Error(t('commands.err.args', { name: e.address, detail: wrong.slice(0, 8).join('; ') }));
        return present(given);
      }
      for (const [list, listing, many] of [['check', 'list_checks', 'checks'], ['analysis', 'list_analyses', 'analyses']]) {
        define({ name: listing, async run(a) { const d = a.dataset ? await dataset(a.dataset) : null; return { [many]: checkAnswer.listed(/** @type {any} */ (list), d ? d.kind || 'table' : undefined) }; } });
        define({ name: 'run_' + list, async run(a, ctx = {}) { const e = checkAnswer.find(a[list], /** @type {any} */ (list)); const args = ownArguments(e, a.arguments); return checkAnswer[list + 'Of'](await dataset(a.dataset), e.address, args, { limit: a.limit, offset: a.offset }, ctx); } });
      }

      // ---------------------------------------------------------------------------- operations
      /** An operation by id; one the tier hides is refused in words that name its tier. */
      function operation(id) {
        let op;
        const none = () => { const list = operationSearch.near(String(id), tableOps().map((x) => ({ name: 'table.' + x.id, title: title(x.id) }))); return new Error(t('commands.err.operation', { name: String(id) }) + (list.length ? ' ' + t('commands.err.near', { list: list.join(', ') }) : '')); };
        try { op = ops.get(id); } catch (_e) { throw none(); }
        if (op.internal) throw none();
        tier.guard('op:' + op.id); if (!country.shows('op:' + op.id)) throw new Error(t('commands.err.operation', { name: String(id) }));
        return op;
      }
      const tableOps = () => ops.list().filter((op) => !op.internal && tier.shows('op:' + op.id) && country.shows('op:' + op.id));
      /** An operation's group; the ones that change a model's file through a table or code are model_file, since model is the core's. */
      const groupOf = (op) => (op.group === 'model' ? 'model_file' : op.group || null);
      const TABLE_GROUPS = () => Array.from(new Set(tableOps().map(groupOf).filter(Boolean)));
      const tableRow = (op) => ({ address: 'table.' + op.id, id: op.id, group: groupOf(op), for: forKind(op), title: title(op.id), writes: true });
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
      /** The parameters of apply_operation as they were given, held against the operation. @param {any} a */
      function operationParams(a) {
        const op = operation(a.operation); let params;
        try { params = JSON.parse(a.params || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
        const wrong = check(operationSchema(op), params);
        if (wrong.length) throw new Error(t('commands.err.args', { name: op.id, detail: wrong.slice(0, 8).join('; ') }));
        return params;
      }
      /** A model as it stands after a change, saved before the answer: what the next command reads of its file is kept by when it was saved, and would be the file before. @param {any} d */
      const stand = async (d) => { if (d.kind === 'model') await datasets.saveNow(d.id); };
      define({
        name: 'apply_operation',
        async run(a, ctx = {}) {
          const d = await dataset(a.dataset);
          const op = operation(a.operation);
          const params = operationParams(a);
          for (const p of op.params || []) if (params[p.name] === undefined && p.default !== undefined && !p.later) params[p.name] = p.default;
          // A new step on a model, as change_model's: the hole goes with its door or window (data/open-holes). A saved recipe is replayed as it is.
          const holes = op.id === 'ifc_changeset' ? await openHoles.inText(d.id, params.changes) : null; if (holes) params.changes = holes.changes;
          const result = await recipes.apply(d.id, op.id, params, Object.assign({ ai: !!(ctx && ctx.ai), who: ctx && ctx.who }, askOf(ctx))); await stand(d);
          const after = await datasets.get(d.id);
          return { done: recipes.describe(op.id, params, result), rows: after ? after.rowCount || 0 : null, columns: after ? after.columnCount || 0 : null, changed: typeof result.rows === 'number' ? result.rows : null, ...(holes && holes.words.length ? { note: holes.words.join(' ') } : {}) };
        },
      });
      define({
        name: 'undo',
        async run(a, ctx = {}) {
          const d = await dataset(a.dataset);
          await recipes.recall(d.id);
          if (!recipes.canUndo(d.id)) throw new Error(t('recipe.err.nothing.undo'));
          // What a person approved in a delivery plan is not taken back for an AI: the step is put back.
          const marks = ctx.ai ? D.require('data/delivery-marks') : null; const was = marks ? await marks.approvals(d.id) : '';
          const undone = await recipes.undo(d.id);
          if (marks && await marks.approvals(d.id) !== was) { await recipes.redo(d.id); throw new Error(t('commands.err.person')); }
          await stand(d); return { undone };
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
      const LOCAL_QUERIES = register.MODEL_READS;
      /** A model dataset of IFC (not DXF), by id or name. */
      async function modelDataset(ref) {
        const d = await dataset(ref);
        const model = D.require('data/model');
        if (!model.isModel(d) || model.isDxf(d)) throw new Error(t('commands.err.model', { name: d.name }));
        return d;
      }
      /** The core's operations and the read tools as the write tools and the model tools have them; an AI gets those that are not the person's own. */
      async function modelCatalogue(ai = false) {
        tier.guard('cmd:change_model');
        const [writeTools, modelTools] = await Promise.all([writeToolsOf(), modelToolsOf()]);
        // manage_changeset belongs to the AI panel's open change set; here each call is a change set of its own.
        return { ops: (ai ? writeTools.AI_TOOLS : writeTools.TOOLS).filter((x) => x.name !== 'manage_changeset'), queries: modelTools.TOOLS.filter((x) => LOCAL_QUERIES.includes(x.name)), catalogue: D.require('ai/model-ops') };
      }
      /** One of them by its name, or null. @param {string} id @returns {Promise<{tool: any, writes: boolean}|null>} */
      async function modelTool(id, ai = false) {
        const { ops: made, queries } = await modelCatalogue(ai);
        const hit = made.find((x) => x.name === id); const query = hit ? null : queries.find((x) => x.name === id);
        return hit ? { tool: hit, writes: true } : query ? { tool: query, writes: false } : null;
      }
      /** The words for a modelling operation or a read tool that does not exist: the command of that name, or the operations nearest to it (P-3030). @param {string} id @param {boolean} [reads] only the read tools */
      async function noModelTool(id, reads = false) {
        const own = registry.has(id) && shown(id); const list = own ? [] : await nearModel(id, reads);
        return t('commands.err.model.tool', { name: id }) + (own ? ' ' + t('commands.err.own', { name: id }) : list.length ? ' ' + t('commands.err.near', { list: list.join(', ') }) : '');
      }
      /** @param {string} id @param {boolean} [reads] @returns {Promise<string[]>} */
      async function nearModel(id, reads = false) {
        const { ops: made, queries } = await modelCatalogue(true);
        const rows = (reads ? queries : made.concat(queries)).map((/** @type {any} */ x) => ({ name: 'model.' + x.name, title: '', about: x.description, args: Object.keys((x.parameters || {}).properties || {}) }));
        return operationSearch.near(id, rows);
      }
      /** The kinds of building element a long operation is told by, each described by its own address (P-3026). @param {any} x */
      const partsOf = (x) => { const { parts } = operationHelp.told(x.name, x.description, operationHelp.namesIn(x.parameters)); return parts.length ? { parts: parts.map((p) => `model.${x.name}.${p.key}`) } : {}; };
      const modelRow = (x, writes) => Object.assign({ address: 'model.' + x.name, id: x.name, group: 'model', for: 'model', title: operationHelp.now(D.require('ai/model-ops').SUMMARIES[x.name] || firstSentence(x.description)), writes }, writes ? partsOf(x) : { arguments: Object.keys((x.parameters || {}).properties || {}) });
      /** The answer model_operations gave before list_operations and describe_operation took it over, for saved flows and programs. */
      async function modelOperations(name, ai = false) {
        const { ops: made, queries, catalogue } = await modelCatalogue(ai);
        const about = (x) => ({ name: x.name, about: catalogue.SUMMARIES[x.name] || firstSentence(x.description) });
        if (!name) return { form: catalogue.FORM, version: catalogue.VERSION, operations: made.map(about), queries: queries.map(about) };
        const hit = await modelTool(String(name), ai);
        if (!hit) throw new Error(await noModelTool(String(name)));
        return { name: hit.tool.name, kind: hit.writes ? 'operation' : 'query', description: hit.tool.description, parameters: hit.tool.parameters };
      }
      /** Why a change of one step was not made: what is wrong with the step, else what the schema check found. */
      function notDone(result) {
        const step = (result.steps || []).find((s) => s.error);
        return step ? step.error : (((result.preview || {}).findings) || []).map((f) => f.message).filter(Boolean).slice(0, 3).join('; ') || t('commands.err.steps');
      }
      /** The arguments of a step: beside its name as the core's catalogue has them, or in `arguments` or `args`. */
      function stepArgs(s) {
        for (const k of ['arguments', 'args']) if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) return s[k];
        const flat = Object.assign({}, s); delete flat.tool; delete flat.arguments; delete flat.args;
        return flat;
      }
      /** The first sentence of a description, for the list: a long one up to the end of a clause, with … after it, never inside one (P-3035). */
      const firstSentence = (text) => { const s = String(text || ''); const m = /^(.+?[.!?])(\s|$)/.exec(s); const one = m ? m[1] : s; if (one.length <= 240) return one; const cut = /^.{40,240}(?=[;:,] )/s.exec(one) || /^.{1,240}(?= )/s.exec(one); return (cut ? cut[0] : one.slice(0, 240)) + ' …'; };
      /**
       * The names of the model's storeys, for a step's `storey`. Null when they cannot be told, or when IFC 4.3's roads and bridges may
       * stand in a storey's place; the core then says what is wrong. @param {string} id @returns {Promise<string[]|null>}
       */
      async function storeyNames(id) {
        const facts = ((await datasets.get(id)) || {}).model || {}; if (/^IFC4X3/i.test(String(facts.schema || ''))) return null;
        try { const list = (await (await modelToolsOf()).call(id, 'list_storeys', {})).storeys.map((s) => String(s.storey || '').trim()).filter(Boolean); return list.length ? list : null; } catch (_e) { return null; }
      }
      /** The first storey a step names that is neither the model's nor one an earlier step made. @param {any} args @param {Set<string>} known @returns {string|null} */
      function strangeStorey(args, known) {
        const near = (/** @type {any} */ o) => (o && typeof o === 'object' ? [o.storey].concat(Array.isArray(o.storeys) ? o.storeys : []) : []);
        const given = near(args).concat(near(args && args.common), Array.isArray(args && args.items) ? args.items.flatMap(near) : []);
        return given.find((x) => {
          // A ref, an id and a GlobalId are the core's to look up.
          if (typeof x !== 'string' || !x.trim() || /^(new-)?\d+$/.test(x.trim()) || /^[0-3][\w$]{21}$/.test(x.trim())) return false;
          const name = x.trim().toLowerCase(); return !known.has(name) && !Array.from(name).some((c, i) => c === '/' && known.has(name.slice(i + 1).trim()));
        }) || null;
      }
      /** What an earlier step names among the storeys. @param {string} tool @param {any} args @returns {string[]} */
      const storeysMade = (tool, args) => (/storey|building|spatial/.test(tool) ? [args.name].concat(Array.isArray(args.storeys) ? args.storeys.map((s) => s && s.name) : []).filter((x) => typeof x === 'string').map((x) => x.trim().toLowerCase()) : []);
      /**
       * The steps as a change set of their own, each checked by the write tools as the AI panel's calls are; nothing is applied.
       * @param {string} datasetId @param {string} text @returns {Promise<{cs: any, steps: any[], wrong: number}>}
       */
      async function changeSetOf(datasetId, text) {
        let list; if (proposalCommands.isKept(text)) throw new Error(t('commands.err.steps.kept'));
        try { list = JSON.parse(text || '[]'); } catch (_e) { throw new Error(t('commands.err.steps')); }
        if (!Array.isArray(list) || !list.length || list.some((s) => !s || typeof s !== 'object' || Array.isArray(s) || typeof s.tool !== 'string')) throw new Error(t('commands.err.steps'));
        const writeTools = await writeToolsOf();
        if (list.length > writeTools.MAX_OPS) throw new Error(t('commands.err.steps.many', { n: writeTools.MAX_OPS }));
        const cs = writeTools.create(datasetId);
        if (list.some((s) => /^(model\.)?append_flat$/.test(s.tool))) await D.ensure(['model-new'], () => D.require('data/flat-source').ready(list.map((s) => ({ tool: s.tool, library: stepArgs(s).library }))));
        const words = await answerWords(); const steps = []; const storeys = await storeyNames(datasetId); const known = new Set((storeys || []).map((s) => s.toLowerCase()));
        let wrong = 0;
        list.forEach((s, i) => {
          const tool = s.tool.replace(/^model\./, ''); const args = stepArgs(s); const strange = storeys ? strangeStorey(args, known) : null;
          let out = tool === 'manage_changeset' ? { error: 'manage_changeset is not a step: send the steps you want' } : writeTools.call(cs, tool, args);
          if (!out.error && strange) out = { error: `there is no storey named ${strange.slice(0, 80)}; the storeys are ${/** @type {string[]} */ (storeys).slice(0, 20).join(', ')}` };
          if (!out.error) for (const name of storeysMade(tool, args)) known.add(name);
          if (out.error) wrong++;
          steps.push(Object.assign({ step: i + 1, tool: s.tool }, out.error ? words.error(out.error) : { description: out.description, ref: out.ref || null, refs: out.refs || null, note: out.note || null }));
        });
        if (!wrong && cs.ops.length === steps.length) { await gapsIn(datasetId, cs.ops, steps); await holesIn(datasetId, cs.ops, steps, writeTools.describe); }
        return { cs, steps, wrong };
      }
      /** The walls that the steps leave below a roof when all are done, told once a roof, on the step that drew or edited it last or else on the wall's (P-3067). @param {string} datasetId @param {any[]} ops @param {any[]} steps */
      async function gapsIn(datasetId, ops, steps) {
        if (!ops.some((op) => /^(create_roof|create_wall|edit_element)$/.test(op.tool))) return;
        try {
          const gaps = await D.ensure(['wall-tops'], () => D.require('data/roof-gaps')); const told = new Set();
          for (let i = ops.length - 1; i >= 0; i--) {
            const said = await gaps.told(datasetId, ops, ops[i]); if (!said) continue;
            const ids = said.next.args.ids.filter((/** @type {any} */ id) => !told.has(String(id))); if (!ids.length) continue;
            ids.forEach((/** @type {any} */ id) => told.add(String(id))); Object.assign(steps[i], { note: [steps[i].note, said.note].filter(Boolean).join('; '), next: said.next });
          }
        } catch (err) { D.log('commands', err); }
      }
      /** The holes of the doors and windows that the steps delete go with them, and each step says which went or stayed (B-456). @param {string} datasetId @param {any[]} ops @param {any[]} steps @param {(op: any) => string} describe */
      async function holesIn(datasetId, ops, steps, describe) {
        try {
          (await openHoles.take(datasetId, ops)).forEach((got, i) => { const said = openHoles.told(got); if (said) Object.assign(steps[i], said, { description: describe(ops[i]), note: [steps[i].note, said.note].filter(Boolean).join('; ') }); });
        } catch (err) { D.log('commands', err); }
      }
      /** What a change does to the ways into the rooms (P-3025); nothing when it cannot be told. @param {string} id @param {any} got the trial's @param {any[]} ops @returns {Promise<any[]>} */
      const reachIn = (id, got, ops) => D.ensure(['draw'], () => D.require('analysis/room-reach').told(id, got.bytes, ops)).catch((err) => { D.log('commands', 'the ways into the rooms', err); return []; });
      /**
       * The answers' next steps once the change is made: its refs are gone, so what it made is named by its GlobalId.
       * @param {any[]} steps @param {any} report
       */
      function nextMade(steps, report) {
        const guids = new Map(((report && report.created) || []).filter((/** @type {any} */ x) => x.ref && x.guid).map((/** @type {any} */ x) => [String(x.ref), x.guid])); const now = (/** @type {any} */ id) => guids.get(String(id)) || id;
        return steps.map((s) => (s.next ? Object.assign({}, s, { next: { tool: s.next.tool, args: Object.assign({}, s.next.args, { ids: s.next.args.ids.map(now), to: now(s.next.args.to) }) } }) : s));
      }
      /** A command in words with its dataset, for the question whether Python may start. @param {string} name @param {any} a @param {any} d */
      const titleOf = (name, a, d) => D.require('data/step-words').title(name, a) + ' · ' + d.name;
      /** The core's words as the answers tell them (ai/answer-words). */
      const answerWords = () => D.ensure(['ai'], () => D.require('ai/answer-words'));
      /** What a change set's report says, cut for an answer. @param {string} id the model @param {any} report */
      async function reportOf(id, report) {
        const r = report || {}; const words = await answerWords();
        const brief = (x) => ({ ref: x.ref || null, guid: x.guid || null, ifc_class: x.ifc_class || null, name: x.name || null });
        const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
        return {
          errors: Number(r.errors) || 0,
          findings: list(r.findings, 20).map((f) => ({ level: f.level || null, message: String(f.message || '').slice(0, 300), ifc_class: f.ifc_class || null, id: f.id === undefined ? null : f.id })),
          created: list(r.created, MAX_ROWS).map(brief), changed: list(r.changed, MAX_ROWS).map(brief), deleted: list(r.deleted, MAX_ROWS).map(brief),
          notes: words.notes(id, r.notes).slice(0, 20).map((/** @type {string} */ n) => n.slice(0, 300)),
          // What the steps put in the way of something (analysis/change-clashes); null when they made or moved nothing.
          // What IfcOpenShell could not read of the file and the new version therefore lacks (data/read-loss).
          clashes: r.clashes || null,
          losses: r.losses && D.require('data/read-loss').any(r.losses) ? { instances: Number(r.losses.instances) || 0, values: Number(r.losses.values) || 0, cut: !!r.losses.cut } : null,
        };
      }
      define({
        name: 'query_model',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset);
          if (!LOCAL_QUERIES.includes(a.tool)) throw new Error(await noModelTool(String(a.tool), true));
          let args;
          try { args = JSON.parse(a.arguments || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
          // An argument the tool does not have is told, with those it has (P-3035).
          const takes = Object.keys((((await modelTool(a.tool)) || { tool: {} }).tool.parameters || {}).properties || {}); const odd = Object.keys(args && typeof args === 'object' ? args : {}).filter((k) => !takes.includes(k));
          if (odd.length) throw new Error(t(takes.length ? 'commands.err.read.args' : 'commands.err.read.noargs', { name: a.tool, odd: odd.slice(0, 5).join(', '), args: takes.join(', ') }));
          const ask = async () => (await modelToolsOf()).call(d.id, a.tool, args && typeof args === 'object' ? args : {}, { closed: ctx.closed });
          let out = await ask();
          if (out && out.needs === 'python') { await python.need(ctx, titleOf('query_model', a, d)); out = await ask(); }
          // A read is no step: what the app has no words for is told as it is.
          if (out && out.error) { const said = (await answerWords()).error(out.error); throw new Error(said.core_error ? said.error : String(out.error)); }
          return out;
        },
      });
      /**
       * The core's reads (the catalogue's `reads`, B-404) by their own names and arguments, with a dataset for the model; the answer is
       * the core's. When Python does not run the person is asked whether it may start (data/python-ask, P-3023).
       * One of two versions can take minutes: it says how far it has come, and Stoppa AI:n ends it (P-2978). The others are too quick
       * for that, since where the page cannot interrupt Python its session goes with the job.
       * @param {string} name @param {string[]} given the arguments that are datasets @param {any} [preset] what the app gives when null
       */
      const defineRead = (name, given, preset) => define({
        name,
        async run(a, ctx = {}) {
          const of = []; for (const k of given) of.push(await modelDataset(a[k])); const ids = of.map((d) => d.id);
          await python.need(ctx, titleOf(name, a, of[0]));
          const rest = Object.assign({}, preset, a); for (const k of given) delete rest[k];
          try { return await D.require('data/ifc-ops').coreRead(name, ids, rest, given.length > 1 && ctx ? { signal: ctx.signal, onProgress: ctx.progress } : {}); } catch (err) {
            if (ctx && ctx.signal && ctx.signal.aborted) throw new Error(t('python.interrupted'));
            throw new Error(await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(err)));
          }
        },
      });
      for (const name of ['find_elements', 'read_element', 'list_rooms', 'suspect_classes', 'read_library_information']) defineRead(name, ['dataset']);
      defineRead('compare_versions', ['a', 'b'], { entries: MAX_ROWS });
      // The files the flats came from are found among the workspace's models by the names the steps gave them (P-3340).
      define({
        name: 'read_flat_sources',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset); await python.need(ctx, titleOf('read_flat_sources', a, d));
          try { return await D.ensure(['model-new'], () => D.require('data/flat-source').stateOf(d.id)); } catch (err) { throw new Error(await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(err))); }
        },
      });
      define({
        name: 'check_model_changes',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset);
          const { cs, steps, wrong } = await changeSetOf(d.id, a.steps);
          const out = { steps, wrong };
          if (a.preview && !wrong) {
            // The steps are checked whether Python may start or not; only the copy waits for it.
            if (!(await python.ready(ctx, titleOf('check_model_changes', a, d)))) out.preview = { error: t('commands.err.python.read') };
            else {
              const got = await preview(d.id, JSON.stringify((await writeToolsOf()).toModel(cs)), cs.id);
              out.preview = Object.assign(await reportOf(d.id, got.report), { warnings: await reachIn(d.id, got, cs.ops) });
            }
          }
          return out;
        },
      });
      /** The steps tried on a copy; what the core refuses is said in the app's words, without Python's traceback. @param {string} id @param {string} changes @param {string} changesetId */
      async function preview(id, changes, changesetId) {
        try { return await D.require('data/ifc-ops').previewChangeset(id, changes, { changesetId, near: true }); } catch (err) { throw Object.assign(new Error(await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(err))), { cause: err }); }
      }
      /** The steps of change_model tried on a copy. @param {string} id @param {string} text */
      async function tryModel(id, text) {
        const { cs, steps, wrong } = await changeSetOf(id, text); if (wrong) return { cs, steps, wrong };
        const changes = JSON.stringify((await writeToolsOf()).toModel(cs));
        const got = await preview(id, changes, cs.id);
        return { cs, steps, wrong, changes, got, reach: reachIn(id, got, cs.ops) };
      }
      const tryKey = (/** @type {string} */ id, /** @type {string} */ text) => id + ':' + datasets.contentMarker(id) + ':' + text;
      /** The last trial made while the person decided. @type {{key: string, done: Promise<any>}|null} */
      let trying = null;
      /**
       * What a command would change, for the views to mark while the person decides (data/ai-marks): the model tried on a copy, when
       * Python runs already (a question from outside never starts it), or the places on the map. Null when it cannot be told beforehand.
       * @param {string} name @param {any} a @returns {Promise<{id: string, marks: any, later?: Promise<any[]>}|null>} later: what it does to the ways into the rooms, which takes longer
       */
      async function proposalOf(name, a) {
        if (name === 'apply_operation') {
          const d = await dataset(a.dataset); let params = null; try { params = JSON.parse(a.params || '{}'); } catch (_e) { return null; }
          const op = operation(a.operation); for (const p of op.params || []) if (params[p.name] === undefined && p.default !== undefined && !p.later) params[p.name] = p.default;
          const found = await aiChanges.tried(d.id, op.id, params); return found && { id: d.id, marks: found };
        }
        const group = /^change_(model|plan|layer)$/.exec(name); if (!group) return null;
        if (group[1] !== 'model') { const got = await places.placed(/** @type {any} */ (group[1]), a.dataset, a.steps); return got && { id: got.id, marks: { by: 'rows', shapes: got.shapes } }; }
        if (!python.running()) return null;
        const d = await modelDataset(a.dataset); const mine = trying = { key: tryKey(d.id, a.steps), done: tryModel(d.id, a.steps) };
        mine.done.catch(() => { if (trying === mine) trying = null; });
        const { got, reach } = await mine.done; if (!got) return null;
        const kinds = /** @type {Record<string, string>} */ ({}); const list = (/** @type {any} */ x) => (Array.isArray(x) ? x : []); const r = got.report;
        for (const e of list(r.changed)) if (Number(e.id)) kinds[Number(e.id)] = 'changed';
        for (const e of list(r.created)) if (Number(e.id)) kinds[Number(e.id)] = 'added';
        return { id: d.id, later: reach, marks: { by: 'elements', kinds, bytes: got.bytes, removed: list(r.deleted).map((/** @type {any} */ e) => ({ id: Number(e.id) || 0, guid: e.guid || '', typ: e.ifc_class || '', namn: e.name || '', vaning: e.storey || '' })) } };
      }
      define({
        name: 'change_model',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset);
          // Tried already while the person decided, the same steps on the same file are not tried again.
          const { cs, steps, wrong, changes, got, reach } = trying && trying.key === tryKey(d.id, a.steps) ? await trying.done : await tryModel(d.id, a.steps);
          trying = null;
          if (wrong) return { done: false, steps, wrong };
          if (Number(got.report && got.report.errors)) return { done: false, steps, preview: await reportOf(d.id, got.report) };
          const provenance = { source: 'bridge', note: a.note ? String(a.note).slice(0, 500) : '', at: new Date().toISOString() };
          const warnings = (await reach) || []; // read of the model as it was, before it is changed
          const result = await recipes.apply(d.id, 'ifc_changeset', { changes, provenance: JSON.stringify(provenance), changeset_id: cs.id }, Object.assign({ ai: !!(ctx && ctx.ai) }, askOf(ctx))); await stand(d);
          return Object.assign({ done: true, changeset_id: cs.id, steps: nextMade(steps, result && result.report) }, await reportOf(d.id, Object.assign({}, result && result.report, { clashes: got.report.clashes, notes: (got.report.near_said || []).concat((result && result.report && result.report.notes) || []) })), warnings.length ? { warnings } : {});
        },
      });

      // Plans, map layers and drawings (data/commands-places).
      const places = commandsPlaces.add({ define, dataset, stepArgs, firstSentence, check });

      /** A model's steps with the names of what they are about (P-3051); as they were said when the names cannot be read. @param {string} id @param {any} got changeSetOf's */
      async function named(id, got) {
        const ops = got.cs.ops; const right = got.steps.filter((/** @type {any} */ s) => !s.error); if (right.length !== ops.length) return got.steps;
        try {
          const names = (await D.ensure(['model-new'], () => D.require('ui/bearbeta/change-steps'))).namer({ datasetId: id }); await names.ready(ops);
          return got.steps.map((/** @type {any} */ s) => { const op = s.error ? null : ops[right.indexOf(s)]; return op ? Object.assign({}, s, { description: names.text(op, ops), things: names.things(op, ops) }) : s; });
        } catch (err) { D.log('commands', 'the names of the steps', err); return got.steps; }
      }
      /**
       * What a step of a plan or a flow is about, by name as in a model's own approval (P-3083): the elements a model's steps name, and those another
       * command names by GlobalId. Nothing for what an earlier step fills in, or a dataset that is not there yet: the step tells of that when it runs.
       * @param {string} command @param {any} args @returns {Promise<{things?: Array<{text: string, id: string}>, note?: string}>}
       */
      async function stepAbout(command, args) {
        const is = resolve(command, args || {}); const a = is.args && typeof is.args === 'object' ? is.args : {}; const ref = String(a.dataset || ''); if (!ref || ref.includes('{{')) return {};
        try {
          const d = await dataset(ref); if (!D.require('data/model').isModel(d) || D.require('data/model').isDxf(d)) return {};
          if (is.name === 'change_model') {
            const said = await named(d.id, await changeSetOf(d.id, typeof a.steps === 'string' ? a.steps : JSON.stringify(a.steps))); const things = said.flatMap((/** @type {any} */ x) => x.things || []);
            const notes = said.map((/** @type {any} */ x) => openHoles.words(x)).filter(Boolean); return { things: Array.from(new Map(things.map((/** @type {any} */ x) => [x.id + x.text, x])).values()), ...(notes.length ? { note: Array.from(new Set(notes)).join('; ') } : {}) };
          }
          const holes = is.name === 'apply_operation' && /^(table\.)?ifc_changeset$/.test(String(a.operation)) ? (await openHoles.inText(d.id, String(operationParams(a).changes))).words : []; const note = holes.length ? { note: holes.join('; ') } : {};
          const guids = Array.from(new Set(JSON.stringify(a).match(/(?<![0-9A-Za-z_$])[0-3][0-9A-Za-z_$]{21}(?![0-9A-Za-z_$])/g) || [])); if (!guids.length) return note;
          const got = await (await D.ensure(['model-new'], () => D.require('data/element-names'))).read(d.id, guids); const words = D.require('ui/thing-words');
          return { things: guids.filter((g) => got.has(g)).map((g) => { const x = /** @type {any} */ (got.get(g)); return { text: words.wordsOf({ cls: x.cls, name: x.name || x.type }), id: 'GlobalId ' + g }; }), ...note };
        } catch (err) { D.log('commands', 'the names of a step', err); return {}; }
      }
      /**
       * What a command holds, for the person who approves it (ui/approve): every step in words with all it was sent with, or the code
       * a saved script runs. A step that cannot be done has its error. Null for a command without steps. Nothing is changed.
       * @param {string} name @param {any} args @returns {Promise<{steps?: Array<{n: string, title: string, error?: string, things?: Array<{text: string, id: string}>, args: any}>, code?: string}|null>}
       */
      async function explain(name, args) {
        if (args && typeof args === 'object' && told.has(args)) return told.get(args);
        const asked = resolve(name, args); const a = asked.args || {}; const like = registry.get(asked.name); if (like && like.explain) return like.explain(present(laid(asked.name, a))); const kind = /^change_(model|plan|layer|drawing)$/.exec(asked.name);
        if (kind) {
          const list = JSON.parse(a.steps); const d = kind[1] === 'model' ? await modelDataset(a.dataset) : null;
          const said = d ? await named(d.id, await changeSetOf(d.id, a.steps)) : await places.said(kind[1], a.dataset, a.steps);
          return { steps: list.map((s, i) => { const { tool, ...rest } = s; const x = said[i] || {}; return { n: String(i + 1), title: x.description || String(tool), said: !!x.description, error: x.error, ...(openHoles.words(x) ? { note: openHoles.words(x) } : {}), things: x.things, args: rest }; }) };
        }
        if (/^(run_plan|run_flow|create_flow)$/.test(asked.name)) {
          // The places are the log's (2, 2.1); a step of a flow that is made asks again when it runs.
          const steps = /** @type {any[]} */ ([]); const D_ = flows.STEPS;
          // A command's own arguments one by one, so that the code in one stands in its lines.
          const laidOut = (s, rest) => (s.type === 'command' && rest.args && typeof rest.args === 'object' && !Array.isArray(rest.args) && !Object.keys(rest.args).some((k) => k !== 'args' && k in rest) ? (({ args, ...more }) => Object.assign(more, args))(rest) : rest);
          const walk = (list, before, under = '') => (Array.isArray(list) ? list : []).forEach((s, i) => {
            const n = before + (i + 1); const branches = ((D_[s.type] || {}).branches || []); const rest = Object.assign({}, s.params, Object.fromEntries(Object.entries(s).filter(([k]) => !['type', 'params', 'id'].includes(k) && !branches.includes(k))));
            const like = s.type === 'command' && s.params ? get(resolve(String(s.params.command || ''), s.params.args || {}).name) : null; const command = s.type === 'command' && s.params ? D.require('data/step-words').title(s.params.command, s.params.args) + (asked.name === 'create_flow' && like && like.writes ? ' · ' + t('flows.step.asks') : '') : '';
            steps.push({ n, title: [under, D_[s.type] ? t('flows.step.' + s.type) : String(s.type), command].filter(Boolean).join(': '), args: laidOut(s, rest), step: s });
            branches.forEach((b) => walk(s[b], n + '.', t('flows.branch.' + (branches.length > 1 ? b : 'loop'))));
          });
          walk(asked.name !== 'run_flow' ? JSON.parse(a.steps) : (await flows.get((await item('flows', a.flow, 'flow')).id)).steps, '');
          for (const x of steps) { const s = x.step; delete x.step; if (s.type === 'command' && s.params) Object.assign(x, await stepAbout(String(s.params.command || ''), s.params.args)); }
          return { steps };
        }
        if (asked.name === 'replay_recipe') return { steps: (await recipes.steps((await dataset(a.from)).id)).map((s, i) => ({ n: String(i + 1), title: s.description || String(s.op), args: s.params })) };
        if (asked.name === 'run_script') return { code: String((await item('scripts', a.script, 'script')).code || '') };
        return null;
      }

      // ---------------------------------------------------------------------------- the steps of flows
      /**
       * A command from a flow step: the same code, with references by id or name and the files kept here. `step` tells data/flows
       * which step it is, so that a flow at start checks what that step needs.
       */
      /** What a step's file is made of, before it is made. A chart of code or a map, and a document with its charts, may hold more than their dataset. @param {string} type @param {any} p */
      async function madeOf(type, p) {
        if (type === 'export') {
          // Reviewed as it was made (io/exporters/bcf-file), so it is not asked about again when it is fetched.
          if (p.format === 'bcf') return { reviewed: true };
          // `original` is the format the dataset's own file has.
          const own = p.format === 'original' ? D.require('io/export').originalFormat(await datasets.get(p.datasetId)) : null;
          const chosen = ['sheets', 'storeys', 'paper', 'scale'].some((k) => p[k]) ? await D.ensure(['export'], () => D.require('io/export-choice').of(p.datasetId, p.format, p)) : null;
          return commandFiles.origin([p.datasetId], { format: p.format === 'original' ? (own && own.id) || '' : p.format, chosen });
        }
        if (type === 'document') return commandFiles.origin([p.datasetId]);
        if (type === 'chart') { const c = await charts.get(p.chartId); return commandFiles.origin([(c && c.datasetId) || ''], { all: !!(c && c.datasetId && ['vega', 'd3'].includes(c.kind)) }); }
        return null;
      }
      /** An error whose words point at the app's buttons, with what does the same as a command. @param {any} err */
      const HINTS = { 'plan.dp.export.err.boundary': 'commands.hint.boundary' };
      const withHint = (err) => { const hit = Object.entries(HINTS).find(([k]) => err && err.message === t(k)); return hit ? new Error(err.message + ' ' + t(hit[1])) : err; };
      function fromStep(type, name, toParams, picture) {
        define({
          name, step: { type, toParams },
          async run(a, ctx) {
            const params = await toParams(a); const from = await madeOf(type, params);
            const out = await flows.STEPS[type].run(params, { signal: ctx.signal, step: {}, unattended: !!ctx.unattended, ai: !!ctx.ai, who: ctx.who }).catch((/** @type {any} */ err) => { throw withHint(err); });
            const shown = picture ? await picture(params, out, ctx) : {}; const made = keep(out.files, from);
            return Object.assign({ done: out.message || '' }, made.length ? { files: made } : {}, out.problems && out.problems.length ? { problems: out.problems } : {}, shown);
          },
        });
      }
      /** The command that does what a kind of step does, or null for what steers a flow. @param {string} type */
      const stepCommand = (type) => Array.from(registry.values()).find((c) => c.step && c.step.type === type) || null;
      const OF_STEP = { datasetId: 'dataset', scriptId: 'script', listId: 'list', chartId: 'chart', dashboardId: 'dashboard', documentId: 'document', groupColumn: 'group_column' };
      /** A step as that command with its arguments, what it points at by name, for the approval. @param {string} type @param {any} params @returns {Promise<{cmd: any, args: any}|null>} */
      async function stepAs(type, params) {
        const cmd = stepCommand(type); if (!cmd) return null; const args = /** @type {any} */ ({});
        for (const [k, v] of Object.entries(params)) {
          const name = OF_STEP[k] || k; const kept = name !== 'dataset' && k !== name && ITEMS[name + 's'] ? (await ITEMS[name + 's']()).find((x) => x.id === v) : null;
          if (v !== '' && v !== null && v !== undefined) args[name] = kept ? kept.name : v;
        }
        return { cmd, args };
      }
      fromStep('refresh', 'refresh_dataset',
        async (a) => ({ datasetId: a.dataset ? (await dataset(a.dataset)).id : '' }));
      fromStep('recipe', 'replay_recipe',
        async (a) => ({ from: (await dataset(a.from)).id, to: (await dataset(a.to)).id }));
      fromStep('code', 'run_script',
        async (a) => ({ scriptId: (await item('scripts', a.script, 'script')).id }));
      fromStep('list', 'run_list',
        async (a) => ({ listId: (await item('lists', a.list, 'list')).id, name: a.name || '' }));
      fromStep('chart', 'render_chart',
        async (a) => ({ chartId: (await item('charts', a.chart, 'chart')).id, format: a.format, groupColumn: a.group_column || '' }),
        async (p, out, ctx) => { const blob = await pictureCommands.pictureOf(out.files || []); if (!blob) return {}; const chart = await charts.get(p.chartId); return ctx.show(blob, Object.assign({ more: chart.name }, await pictureCommands.chartFacts(chart))); });
      fromStep('dashboard', 'render_dashboard',
        async (a) => ({ dashboardId: (await item('dashboards', a.dashboard, 'dashboard')).id }));
      fromStep('document', 'generate_document',
        async (a) => ({ documentId: (await item('documents', a.document, 'document')).id, datasetId: (await dataset(a.dataset)).id, format: a.format, groupColumn: a.group_column || '' }));
      fromStep('export', 'export_dataset',
        async (a) => Object.assign({ datasetId: (await dataset(a.dataset)).id, format: a.format }, Object.fromEntries(['sheets', 'storeys', 'paper', 'scale'].filter((k) => a[k] && (!Array.isArray(a[k]) || a[k].length)).map((k) => [k, a[k]]))));
      define({ name: 'import_file', attended: true, run: (a, ctx = {}) => commandFiles.bring(a, ctx) });
      define({
        name: 'fetch_file', attended: true, sends: true,
        async run(a, ctx = {}) {
          const kept = outputs.get(String(a.file));
          if (!kept) throw new Error(t('commands.err.missing', { what: t('commands.what.file'), ref: String(a.file) }));
          return commandFiles.handOut(String(a.file), kept, ctx);
        },
      });
      /** What a yes to a flow is given to: which flow, its steps and how it goes on. @param {any} flow */
      const markOf = (flow) => JSON.stringify([flow.id, flow.steps.map((s) => bare(s)), !!flow.continueOnError, !!flow.asks]);
      /** A step without the target a run finds, which is no change of the person's. @param {any} s @returns {any} */
      const bare = (s) => ({ type: s.type, id: s.id, params: s.params, steps: (s.steps || []).map(bare), otherwise: (s.otherwise || []).map(bare) });
      /** A run stopped by whoever asked for it is an error that names the steps that were done: each is whole and stays. @param {any} r @param {AbortSignal} [signal] */
      function halted(r, signal) {
        if (!r.aborted || !signal || !signal.aborted) return;
        const done = r.steps.filter((s) => s.ok).map((s) => s.message); const shown = done.slice(0, 10).map((x, i) => `${i + 1}. ${x}`).join(' ');
        throw new Error(done.length ? t('commands.err.aborted.steps', { n: done.length, list: shown + (done.length > 10 ? ' …' : '') }) : t('commands.err.aborted'));
      }
      define({
        name: 'run_flow',
        /** Every step in the words of the command it is, for the approval of the whole, and the mark of what was shown. */
        async shows(a) {
          const flow = await flows.get((await item('flows', a.flow, 'flow')).id); const all = await datasets.list(); const steps = JSON.parse(JSON.stringify(flow.steps));
          const every = /** @type {any[]} */ ([]); D.require('data/step-words').walk(steps, (s) => every.push(s));
          for (const s of every) {
            const as = s.type === 'command' ? null : await stepAs(s.type, s.params || {});
            if (as) { s.type = 'command'; s.params = { command: as.cmd.name, args: as.args }; }
            if (s.type !== 'command') continue;
            let args = s.params.args; if (typeof args === 'string') { try { args = JSON.parse(args); } catch (_e) { continue; } }
            const at = args && all.find((d) => d.id === args.dataset); if (at) s.params.args = Object.assign({}, args, { dataset: at.name });
          }
          return { mark: markOf(flow), args: { flow: flow.name, description: flow.description || undefined, continue_on_error: !!flow.continueOnError, asks: !!flow.asks, steps } };
        },
        async run(a, ctx = {}) {
          const flow = await flows.get((await item('flows', a.flow, 'flow')).id);
          // A yes is to the steps that were shown: a flow changed since then is asked about anew.
          if (!ctx.trusted && (!ctx.approved || ctx.approved.mark !== markOf(flow))) throw Object.assign(new Error(t('commands.err.flow.changed', { name: flow.name })), { refused: true });
          const r = await flows.run(flow, { signal: ctx.signal, unattended: !!ctx.unattended, ai: !!ctx.ai, who: ctx.who, asks: ctx.trusted ? false : 'unseen', approve: ctx.approve });
          halted(r, ctx.signal);
          const out = await flows.output(flow.id);
          return { ok: r.ok, steps: r.steps.map((s) => ({ type: s.type, ok: s.ok, remark: s.warn || undefined, message: s.message })), files: out ? keep([out]) : [] };
        },
      });

      define({
        name: 'run_plan',
        async run(a, options = {}) {
          let steps;
          try { steps = JSON.parse(a.steps); } catch (_e) { throw new Error(t('commands.err.json')); }
          const problem = flows.check(steps);
          if (problem) throw new Error(problem);
          // A plan is a flow that is never stored: its own id keeps its files apart, and run() writes nothing back for it.
          const flow = Object.assign(flows.blank(String(a.name || '')), { id: 'plan_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), steps });
          const r = await flows.run(flow, { signal: options.signal, unattended: !!options.unattended, ai: !!options.ai, who: options.who, asks: options.trusted ? false : 'unseen', approve: options.approve });
          halted(r, options.signal);
          const out = await flows.output(flow.id);
          return { ok: r.ok, stopped: r.stopped || null, steps: r.steps.map((s) => ({ path: s.path, type: s.type, ok: s.ok, remark: s.warn || undefined, message: s.message })), files: out ? keep([out]) : [] };
        },
      });

      // ---------------------------------------------------------------------------- charts, maps and documents from scratch (decision F42 b)
      const CHART_TYPES = ['bar', 'barh', 'line', 'timeseries', 'area', 'point', 'histogram', 'heatmap', 'boxplot', 'pie'];
      const COUNT = { field: null, type: 'quantitative', aggregate: 'count', bin: false, timeUnit: '', sort: '', title: '', format: '' };
      /** A name none in the list has, numbered when one has it: what is saved is asked for by its name. @param {any[]} list @param {any} name */
      const freeOf = (list, name) => { const own = String(name || ''); const taken = new Set(list.map((x) => String(x.name).toLowerCase())); let out = own; for (let k = 2; out && taken.has(out.toLowerCase()); k++) out = `${own} (${k})`; return out; };
      define({
        name: 'create_chart',
        async run(a) {
          const d = await dataset(a.dataset);
          const type = String(a.type || '');
          if (!CHART_TYPES.includes(type)) throw new Error(t('commands.err.chart.type', { types: CHART_TYPES.join(', ') }));
          const columns = await datasets.columns(d.id);
          const col = (n) => { const c = columns.find((x) => x.name === n); if (!c) throw new Error(checkAnswer.noColumn(n, columns.map((x) => x.name))); return c; };
          const builder = D.require('viz/vega-builder');
          const state = builder.defaultState(type, columns);
          state.x = builder.channel(col(a.x));
          if (a.y) state.y = builder.channel(col(a.y), a.aggregate ? { aggregate: String(a.aggregate) } : {});
          else state.y = Object.assign({}, COUNT);
          state.color = a.color ? builder.channel(col(a.color)) : null;
          const chart = charts.create('vega', d, freeOf(await charts.list(), a.name));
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
        name: 'create_map',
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
        name: 'add_map_layer',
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
        name: 'create_document',
        async run(a) {
          // A section that is never closed fails every document made of it: said while it is written.
          const made = documents.create(freeOf(await documents.list(), a.name), String(a.body || '')); await D.ensure(['docgen'], () => D.require('docgen/template').parsed(made.body));
          const saved = await documents.save(made);
          return { id: saved.id, name: saved.name };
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
      /** The server a command names, as a tie without a project; null when the command itself will say what is wrong. @param {any} a */
      async function cdeServer(a) {
        const opencde = await openCde(); let c; try { c = pick(await cdeSources(), a.source, 'connector'); } catch (_e) { return null; }
        return opencde.signedIn(c) ? { connectorId: c.id, connectorName: c.name, host: hostOf(c.baseUrl) } : null;
      }
      /** The project a command names on a server, for its policy: every one of that name, or that there is none. @param {any} a @returns {Promise<{ties: any[], missing?: string}|null>} */
      async function cdeTies(a) {
        const server = await cdeServer(a); if (!server) return null; const opencde = await openCde(); const c = pick(await cdeSources(), a.source, 'connector');
        const unread = { ties: [Object.assign({}, server, { projectId: String(a.project), projectName: String(a.project) })] };
        if (await D.require('platform/consent').state('opencde') !== 'granted') return unread;
        let list; try { list = await opencde.projects(c); } catch (_e) { return unread; }
        const byId = list.filter((x) => x.project_id === a.project); const those = byId.length ? byId : list.filter((x) => sameName(x.name, a.project));
        return { ties: those.map((p) => Object.assign({}, server, { projectId: p.project_id, projectName: p.name || p.project_id })), missing: those.length ? '' : t('commands.err.missing', { what: t('commands.what.project'), ref: String(a.project) }) };
      }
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
      define({
        name: 'cde_list_sources',
        async run() { const opencde = await openCde(); return { sources: (await cdeSources()).map((c) => ({ id: c.id, name: c.name, host: hostOf(c.baseUrl), signed_in: opencde.signedIn(c) })) }; },
      });
      define({
        name: 'cde_list_projects',
        async run(a) { const { opencde, connector } = await cde(a.source); return { projects: (await opencde.projects(connector)).map((p) => ({ id: p.project_id, name: p.name })) }; },
      });
      define({
        name: 'cde_list_topics',
        async run(a) {
          const { opencde, connector } = await cde(a.source, 'cmd:cde_list_topics');
          const p = await cdeProject(opencde, connector, a.project);
          const tbl = await opencde.fetchTopics(connector, p.project_id);
          return { columns: tbl.columns, rows: tbl.rows.slice(0, MAX_ROWS), total: tbl.rows.length, truncated: tbl.rows.length > MAX_ROWS };
        },
      });
      define({
        name: 'cde_read_topic',
        async run(a) {
          const { opencde, connector } = await cde(a.source, 'cmd:cde_read_topic'); const p = await cdeProject(opencde, connector, a.project);
          const tp = one(await opencde.allTopics(connector, p.project_id), a.topic, (x) => x.guid, (x) => x.title, 'topic'); const list = [Object.assign({}, tp, { title: tp.title || '' })];
          const [said, about] = await Promise.all([opencde.fetchComments(connector, p.project_id, list), opencde.fetchComponents(connector, p.project_id, list)]);
          const rows = (tb) => tb.rows.map((r) => Object.fromEntries(tb.columns.map((c, i) => [c, r[i] === undefined ? null : r[i]]))); const comments = rows(said); const parts = rows(about).filter((x) => x.ifc_guid);
          return { topic: tp, comments: comments.slice(0, MAX_ROWS).map((c) => ({ guid: c.guid, author: c.author, date: c.date, comment: c.comment || '', viewpoint: c.viewpoint_guid })),
            elements: parts.slice(0, MAX_PARTS).map((x) => ({ guid: x.ifc_guid, role: x.role, color: x.color, viewpoint: x.viewpoint_guid })),
            viewpoints: new Set(parts.map((x) => x.viewpoint_guid)).size, truncated: comments.length > MAX_ROWS || parts.length > MAX_PARTS };
        },
      });
      define({
        name: 'cde_create_topic',
        async run(a, ctx = {}) {
          const { opencde, connector } = await cde(a.source, 'cmd:cde_create_topic');
          const p = await cdeProject(opencde, connector, a.project);
          const { texts, changed } = await reviewed({ title: a.title, description: a.description, topic_status: a.status, priority: a.priority, topic_type: a.type }, connector, p, ctx);
          const topic = await opencde.createTopic(connector, p.project_id, Object.assign({ title: '' }, texts));
          return Object.assign({ guid: topic.guid, number: topic.server_assigned_id || null, title: topic.title }, changed.length ? { changed_in_review: changed } : {});
        },
      });
      define({
        name: 'cde_add_comment',
        async run(a, ctx = {}) {
          const { opencde, connector } = await cde(a.source, 'cmd:cde_add_comment');
          const p = await cdeProject(opencde, connector, a.project);
          const tp = one(await opencde.allTopics(connector, p.project_id), a.topic, (x) => x.guid, (x) => x.title, 'topic');
          const { texts, changed } = await reviewed({ comment: a.comment }, connector, p, ctx);
          const c = await opencde.createComment(connector, p.project_id, tp.guid, { comment: texts.comment || '' });
          return Object.assign({ guid: c.guid, topic: tp.guid }, changed.length ? { changed_in_review: changed } : {});
        },
      });
      define({
        name: 'cde_list_files',
        async run(a) {
          const { opencde, connector } = await cde(a.source);
          const p = await cdeProject(opencde, connector, a.project);
          return { files: (await opencde.filesList(connector, p.project_id)).map((f) => ({ name: f.filename, model: !!f.model, version: f.versionIndex || null, date: f.date || null, document_id: f.documentId || null })) };
        },
      });
      define({
        name: 'cde_list_versions',
        async run(a, ctx = {}) {
          const { opencde, connector } = await cde(a.source); const p = await cdeProject(opencde, connector, a.project); const points = D.require('data/version-history');
          const file = one(await opencde.filesList(connector, p.project_id), a.file, (f) => f.documentId, (f) => f.filename, 'file');
          const page = file.documentId ? await opencde.history(connector, file.documentId, { top: Math.min(MAX_VERSIONS, Math.max(1, Math.floor(Number(a.limit) || 20))), signal: ctx.signal }) : null;
          if (!page) throw new Error(t('elhistory.server.none'));
          // Dataregium 0.5.0 gives a version's message with its commit only: one at a time, for the versions asked about.
          for (const e of page.entries) if (e.kind === 'version' && e.versionIndex && !e.messaged && !(ctx.signal && ctx.signal.aborted)) { const c = await opencde.versionCommit(connector, file.documentId, e.versionIndex); if (c) e.message = c.message; }
          const total = page.total === null ? page.entries.length : page.total;
          // The versions the panel says are left out, in its words: which of the two reasons it is, is not told apart.
          const steps = await D.ensure(['bearbeta'], () => D.require('data/element-history')); const unlisted = steps.unchangedOf(page.entries, await steps.latestOf(opencde, connector, file.documentId));
          return { file: file.filename, document_id: file.documentId, entries: points.told(page.entries).map(({ entry: e, builtOn, into, met }) => ({ kind: e.kind, version: e.versionIndex, author: e.author, date: e.date, built_on: builtOn, merged_with: met,
            resolves_conflict: e.resolves, became: into, kept_until: e.kind === 'conflict' ? e.expiresAt : null, message: points.words(e).slice(0, MAX_TEXT) })), total, truncated: page.more,
            unlisted, unlisted_note: unlisted.length ? t('elhistory.server.unchanged', { n: unlisted.length, list: D.require('ui/i18n').listOf(steps.rangesOf(unlisted)) }) : null };
        },
      });
      define({
        name: 'cde_fetch_file',
        async run(a) {
          const { opencde, connector } = await cde(a.source);
          const p = await cdeProject(opencde, connector, a.project);
          const latest = one(await opencde.filesList(connector, p.project_id), a.file, (f) => f.documentId, (f) => f.filename, 'file');
          // The list has the latest versions: another one is asked for by itself, and the latest never stands in for it.
          const wanted = Number(a.version) || 0; const entry = !wanted || Number(latest.versionIndex) === wanted ? latest : latest.documentId ? await opencde.versionEntry(connector, latest.documentId, wanted) : null;
          if (!entry) throw new Error(t('commands.err.cde.version', { version: wanted, name: latest.filename }));
          // The copies there are of the same document: this one lies beside them and changes none (P-3085).
          const copies = entry.documentId ? (await datasets.list()).filter((d) => d.source && d.source.cde && d.source.cde.documentId === entry.documentId && d.source.cde.connectorId === connector.id).map((d) => ({ id: d.id, name: d.name, server_version: serverVersion(d) })) : [];
          const meta = await opencde.importFile(connector, p, entry); const at = Number(entry.versionIndex);
          return { id: meta.id, name: meta.name, kind: meta.kind || 'table', server_version: at >= 1 ? at : null, other_copies: copies };
        },
      });
      /** The model a command is to bring to its server's latest version, and what stops it, told before the person is asked. @param {any} a */
      async function toUpdate(a) {
        const d = await modelDataset(a.dataset); await openCde(); const work = D.require('data/work-copies'); const cde = work.documentOf(d);
        if (!cde || !work.mergeable(d)) throw new Error(t('commands.err.cde.copy', { name: d.name }));
        const connector = await work.sourceOf(cde); const steps = await work.unsent(d);
        if (steps && a.own_changes !== 'replace') throw new Error(t('commands.err.cde.own', { name: d.name, n: steps }));
        return { d, cde, work, connector, steps };
      }
      define({
        name: 'cde_update_dataset',
        async before(a) { await toUpdate(a); },
        async run(a) {
          const { d, cde, work, connector, steps } = await toUpdate(a); const from = Number(cde.versionIndex); const { newer, version } = await (await openCde()).newerVersion(connector, d);
          if (!version) throw new Error(t('work.err.gone'));
          const told = { id: d.id, name: d.name, from, own_changes: steps };
          if (!newer) return Object.assign(told, { updated: false, server_version: from, saved_version: null, note: null });
          const got = await work.adopt(connector, d.id, version, steps);
          return Object.assign(told, { updated: true, server_version: Number(version.version_index), saved_version: got.saved, note: got.ownNames || null });
        },
      });

      /** The copy a command is to join with its server's latest version, and what stops it, told before the person is asked. @param {any} a */
      async function toJoin(a) {
        const d = await dataset(a.dataset); await openCde(); const work = D.require('data/work-copies'); const cde = work.documentOf(d);
        if (!cde || !work.mergeable(d)) throw new Error(t('commands.err.cde.join', { name: d.name }));
        await work.sourceOf(cde); return { d, work };
      }
      define({
        name: 'cde_merge_dataset',
        async before(a) { await toJoin(a); },
        async run(a, ctx = {}) {
          const { d, work } = await toJoin(a); const r = await work.join(d.id, Object.assign({ python: () => python.ready(ctx, titleOf('cde_merge_dataset', a, d)) }, a.key ? { key: a.key } : {}, ctx.progress ? { onProgress: ctx.progress } : {}));
          const cut = (/** @type {any} */ v) => (v === null || v === undefined ? null : (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 200));
          const left = r.rooms; const wait = !!left && left.rooms.length > 0 && left.state === 'due';
          return { id: d.id, name: d.name, state: r.state, from: r.from, server_version: r.to, rooms: { state: !left ? 'none' : left.rooms.length || left.state === 'failed' ? left.state : 'none', count: left ? left.rooms.length : 0, names: left ? left.rooms.slice(0, 20).map((x) => x.name) : [], nameless: left ? left.nameless : 0, through: left ? left.through.slice(0, 20) : [], reason: wait ? t('commands.err.python.read') : (left && left.state === 'failed' && left.detail) || null }, conflicts: { count: r.conflicts.length, list: r.conflicts.slice(0, 20).map((x) => ({ key: String(x.key), ifc_class: x.entity || null, attribute: x.attribute === null || x.attribute === undefined ? null : String(x.attribute), base: cut(x.base), ours: cut(x.ours), theirs: cut(x.theirs), property: x.record ? String(x.record) : null, said: r.table || x.table ? null : D.require('ui/thing-words').valueLine(x, t('cde.merge.side.theirs', { latest: String(r.to) })) || null })) },
            keys: r.keys || [], drafts: r.drafts, saved_version: r.saved || null, said: work.words(d.name, r) + (wait ? ' ' + t('commands.err.python.read') : '') };
        },
      });

      /** What the server said of a version it merged, for the two commands of it (data/stale-values). @param {any} a */
      async function staleOf(a) {
        const d = await modelDataset(a.dataset); await openCde(); const stale = D.require('data/stale-values'); const cde = D.require('data/work-copies').documentOf(d);
        if (!cde) throw new Error(t('commands.err.cde.join', { name: d.name }));
        return { d, cde, stale };
      }
      /** The reason in words where the server could not say, or not of everything. @param {any} stale @param {any} got */
      const staleReason = (stale, got) => (got.state === 'unasked' ? t('stalevalues.unasked') : ['untried', 'partly', 'pending'].includes(got.state) ? stale.words(got) : stale.rest(got) || null);
      define({
        name: 'cde_check_quantities',
        async run(a) {
          const { d, cde, stale } = await staleOf(a); const got = await stale.ask(d.id); const list = got.left ? got.left.rooms : [];
          return { id: d.id, name: d.name, server_version: Number(cde.versionIndex), state: got.state, count: got.count, untried: got.untried, elements: list.map((/** @type {any} */ x) => ({ guid: x.guid, name: x.name, room: !!x.bounds })), truncated: got.guids.length >= stale.NAMED, reason: staleReason(stale, got) };
        },
      });
      define({
        name: 'cde_compute_quantities',
        async before(a) { await staleOf(a); },
        async run(a, ctx = {}) {
          const { d, cde, stale } = await staleOf(a); const rooms = D.require('data/merge-rooms'); const got = await stale.ask(d.id); const kept = got.left ? null : await rooms.due(d.id);
          const left = got.left || (kept && kept.length ? { rooms: kept, nameless: 0, through: [], state: 'due', detail: '' } : null);
          if (left && (rooms.ready() || (await python.ready(ctx, titleOf('cde_compute_quantities', a, d))))) await rooms.recompute(d.id, left, null);
          const list = left ? left.rooms : [];
          return { id: d.id, name: d.name, server_version: Number(cde.versionIndex), state: left ? left.state : got.state, count: got.count, names: list.slice(0, 20).map((/** @type {any} */ x) => x.name), elements: list.length, nameless: left ? left.nameless : 0, truncated: got.guids.length >= stale.NAMED,
            reason: !left ? staleReason(stale, got) : left.state === 'due' ? t('commands.err.python.read') : left.state === 'failed' ? left.detail || null : null };
        },
      });

      define({
        name: 'check_library_version',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.library); const versions = await D.ensure(['ai', 'bearbeta'], () => D.require('data/library-version'));
          const got = await versions.look(d.id, { signal: ctx.signal });
          return { id: d.id, name: d.name, address: got.address, state: got.state, here: got.here, there: got.there, same_version: got.same_version, older: got.older, license_changed: got.license_changed, own_changes: got.own_changes };
        },
      });
      define({
        name: 'cde_send_library',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.library); const { opencde, connector } = await cde(a.source); const p = await cdeProject(opencde, connector, a.project);
          const sending = await D.ensure(['ai', 'share', 'bearbeta'], () => D.require('ui/share/library-send'));
          const list = await datasets.list(); const ui = { ui: D.require('ui/overlays'), store: { get: () => ({ datasets: list, trash: [] }) }, services: { exporter: D.require('io/export'), files: D.require('platform/files') } };
          // The same review as the button's, whoever asked: personal data is kept, replaced or taken out by the person.
          const r = await sending.to(ui, d.id, { connector, project: p.project_id }, { level: a.level, library: a.next_version_of, name: a.name }, ctx.signal);
          if (!r) throw Object.assign(new Error(t('commands.err.review')), { refused: true });
          return { level: r.level, library: r.library, name: r.name, version: r.version, same_file: r.same, missing: r.missing };
        },
      });

      // ---------------------------------------------------------------------------- code
      /** What a run of R or Python gave, as data: text, the error, new datasets and the number of plots. */
      async function codeAnswer(res) {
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
        name: 'run_r',
        async run(a, ctx = {}) { return codeAnswer(await (await D.require('data/ai-engines').of('r', !!ctx.ai, { code: String(a.code), who: ctx.who })).run(String(a.code), Object.assign({ commands: true, ai: !!ctx.ai, who: ctx.who }, askOf(ctx)))); },
      });
      define({
        name: 'start_python',
        // Its yes is the person's already, so what remains is the start.
        async run(_a, ctx = {}) { await python.ready(Object.assign({}, ctx, { trusted: true }), ''); return { running: true, version: await D.ensure(['engines'], () => String(D.require('data/python-bridge').bridge.version || '')) }; },
      });
      define({
        name: 'run_python',
        async run(a, ctx = {}) { return codeAnswer(await (await D.require('data/ai-engines').of('python', !!ctx.ai, { code: String(a.code), who: ctx.who })).run(String(a.code), Object.assign({ commands: true, ai: !!ctx.ai, who: ctx.who }, askOf(ctx)))); },
      });

      // The sources, new datasets and their care, the package, the lookups of modelling and the pictures (data/commands-sources).
      sourceCommands.add({ define, dataset, modelDataset, pick, keep, ownArguments });
      // The checks the server has by the same names (data/commands-shared).
      sharedCommands.add({ define, dataset, modelDataset });
      // A drawing under a model and the parts read out of it (data/commands-underlays).
      underlayCommands.add({ define, dataset, modelDataset });
      // The issues kept in the app (data/commands-issues).
      issueCommands.add({ define, dataset, modelDataset });
      // A new table out of others (data/commands-tables).
      tableCommands.add({ define, dataset });
      // A table's own rules (data/commands-rules).
      ruleCommands.add({ define, dataset });
      // A delivery plan that is ticked off (data/commands-deliveries).
      deliveryCommands.add({ define, dataset });
      // Drawings, models and the ground (data/commands-ground).
      groundCommands.add({ define, dataset, modelDataset });
      // What is kept beside a model (data/commands-models).
      modelCommands.add({ define, dataset, modelDataset });
      // What is made ready in one go: a dashboard, a height profile, inspections compared, files a search points at (data/commands-ready).
      readyCommands.add({ define, dataset, modelDataset });
      // The model's sheets and their title block (data/commands-sheets).
      sheetCommands.add({ define, dataset, modelDataset, keep, origin: commandFiles.origin });
      // An older plan digitised: its map in place, its areas and provisions as proposals (data/commands-scans).
      scanCommands.add({ define, dataset });
      // A saved map's colours, labels, order, legend, extent and scale (data/commands-maps).
      mapCommands.add({ define, item });
      // A place by its name, two copies of a plan made one, and what the map and a study propose (data/commands-proposals).
      proposalCommands.add({ define, dataset, modelDataset });
      // Pictures of plans, maps, drawings and pages (data/commands-pictures), and a plan of many commands tried without running it (data/flow-check).
      pictureCommands.add({ define, dataset, keep, origin: commandFiles.origin });
      flowCheck.add({
        define, item, dataset, resolve, laid, personsPart, against: check, command: (name) => registry.get(name) || null, hidden: (name) => (shown(name) ? '' : tier.hiddenText('cmd:' + name)),
        /** What is told before the person is asked, as in `run`. */
        async before(asked, args) {
          if (asked.address && asked.name === 'change_model') { const id = asked.address.slice('model.'.length); if (!(await modelTool(id))) throw new Error(await noModelTool(id)); }
          const cmd = registry.get(asked.name); if (asked.address && places.of(asked.address) && cmd.writes) await places.guard(asked.address, args.dataset);
          if (cmd.before) await cmd.before(present(args), { ai: true });
        },
        /** The arguments inside an argument: an operation's, a check's and an analysis's; and the columns they name, which the dataset has to have. @param {string} [id] the dataset */
        async own(name, args, id) {
          if (name === 'run_check' || name === 'run_analysis') { const list = name.slice(4); ownArguments(checkAnswer.find(args[list], /** @type {any} */ (list)), args.arguments); }
          const named = /** @type {[string, any][]} */ ([]);
          if (name === 'apply_operation') { const params = operationParams(args); for (const p of operation(args.operation).params || []) if (p.type === 'column' || p.type === 'columns') named.push([p.name, params[p.name]]); }
          if (name === 'read_rows') named.push(['columns', args.columns], ['order_by', args.order_by]); if (name === 'summarize_column') named.push(['column', args.column]);
          if (!id || !named.length) return; const have = new Set((await datasets.columns(id)).map((/** @type {any} */ x) => x.name));
          for (const [arg, v] of named) for (const x of Array.isArray(v) ? v : [v]) if (typeof x === 'string' && x && !have.has(x)) throw new Error(t('checkflow.err.column', { arg, column: x }));
        },
      });
      // A flow and a dashboard from scratch (data/commands-flows).
      flowCommands.add({ define, pick, get, validate, resolve });
      // A dataset against its saved versions, a model's quantities and its climate impact (data/commands-figures).
      figureCommands.add({ define, dataset, modelDataset, fileAt: async (/** @type {any} */ a) => {
        const { opencde, connector } = await cde(a.source); const p = await cdeProject(opencde, connector, a.project);
        return { opencde, connector, file: one(await opencde.filesList(connector, p.project_id), a.file, (f) => f.documentId, (f) => f.filename, 'file') };
      } });

      return { looked: () => looking, define, get, list, tools, validate, run, explain, stepCommand, stepAs, personsPart, resolve, laid, check, present, files, take, operationSchema, MAX_ROWS, ITEM_TYPES: Object.keys(ITEMS), CHART_TYPES,
        /** The answers checked against the register, for the tests. @param {boolean} on */ setStrict: (on) => { strict = !!on; } };
    });
})();
