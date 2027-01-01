// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an AI may read of the data that comes from a project on a server. A project on Dataregium allows either any AI
 * (`cloud`) or only a model on the person's own computer (`local`; api/families/opencde aiPolicyRead). A program from outside (the
 * bridge, the extension for Claude Desktop, the relay) counts as a cloud service, for the app cannot know where its model runs; so does
 * a provider in the app that is not on this computer.
 * - A dataset belongs to the projects it names and to those of the datasets it was made from (data/project-ties); what is saved about it
 *   (a chart, a list, a document, a script, a flow) follows it.
 * - The policy is read with the sign-in there is, never with a new question: without the consent, the sign-in or an answer the project
 *   counts as local. An answer is kept for two minutes, and a failure for fifteen seconds, in memory; before anybody is refused for an
 *   answer that was kept, the project is asked once more, so that a policy just changed holds at once (P-3071).
 * - `gate` is the one place in the way of the commands (data/commands runNow): before the arguments are looked at and before anybody is
 *   asked it refuses what names such data, and code that could read all of it. `after` looks at the answer: lists are given without what
 *   belongs to the project, and an answer that names or was read out of it is held back. What the app says in words of its own (a summary,
 *   a note, a reason) is given with the name taken out.
 * - Whoever asks from outside is told that something is held back and how many entries, never which project or server. What is not there
 *   and what is held back have the same answer, so that a guessed name is not confirmed. The person reads the project, the server and who
 *   can change it in the AI log (`held` on an answer, which is not copied when the answer is sent).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-policy', ['data/datasets', 'data/project-ties', 'platform/consent'], (datasets, ties, consent) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** How long an answer and a failure are kept, and how long a server may take, in ms; the tests shorten them. */
    const tuning = { keep: 120000, retry: 15000, again: 3000, wait: 10000, all: 20000, atOnce: 6 };
    /** @typedef {{local: boolean, read: boolean, project: string, server: string}} Said */
    /** @type {Map<string, {until: number, at?: number, shut?: boolean, said: Promise<Said>}>} */ const kept = new Map();
    const hostOf = (/** @type {any} */ c) => { try { return new URL(String(c.baseUrl)).host; } catch (_e) { return ''; } };

    /** What a project says, read now. @param {any} tie @returns {Promise<Said>} */
    async function read(tie) {
      const said = { local: true, read: false, project: tie.projectName || tie.projectId, server: tie.connectorName || tie.host || '?' };
      let timer = /** @type {any} */ (0);
      try {
        const all = await D.require('api/connectors').list();
        const c = all.find((/** @type {any} */ x) => x.id === tie.connectorId) || (tie.host ? all.find((/** @type {any} */ x) => (x.family || {}).type === 'opencde' && hostOf(x) === tie.host) : null);
        if (!c) return said;
        said.server = c.name || said.server;
        if ((c.family || {}).type !== 'opencde') return Object.assign(said, { read: true, local: false });
        if (await consent.state('opencde') !== 'granted') return said;
        const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
        const policy = await Promise.race([opencde.aiPolicyRead(c, tie.projectId), new Promise((_ok, no) => { timer = setTimeout(() => no(new Error('no answer in time')), tuning.wait); })]);
        return Object.assign(said, { read: true, local: policy !== null && policy !== 'cloud' });
      } catch (err) { D.log('ai-policy', 'the policy of a project could not be read', err); return said; } finally { clearTimeout(timer); }
    }
    /** What a project says, kept for a while. @param {any} tie @returns {Promise<Said>} */
    async function ask(tie) {
      const key = ties.keyOf(tie); const hit = kept.get(key);
      if (!hit || Date.now() > hit.until) {
        const entry = /** @type {any} */ ({ until: Infinity, said: read(tie) }); kept.set(key, entry);
        entry.said.then((s) => { entry.at = Date.now(); entry.shut = s.read && s.local; entry.until = entry.at + (s.read ? tuning.keep : tuning.retry); });
      }
      const said = await /** @type {any} */ (kept.get(key)).said;
      return tie.projectName ? Object.assign({}, said, { project: tie.projectName }) : said;
    }
    /**
     * What many projects of one server say, a few at a time. When the server has failed that many times in a row, or the time is out, the
     * rest count as local without being asked. @param {any[]} list @returns {Promise<Said[]>}
     */
    async function askAll(list) {
      const out = /** @type {Said[]} */ ([]); let next = 0; let failed = 0; const until = Date.now() + tuning.all;
      await Promise.all(Array.from({ length: Math.min(tuning.atOnce, list.length) }, async () => {
        while (next < list.length) {
          const n = next++; const tie = list[n];
          if (failed >= tuning.atOnce || Date.now() > until) { out[n] = { local: true, read: false, project: tie.projectName || tie.projectId, server: tie.connectorName || tie.host || '?' }; continue; }
          out[n] = await ask(tie); failed = out[n].read ? 0 : failed + 1;
        }
      }));
      return out;
    }
    /** Forgets the noes that were kept, other than those just read, so that they are asked for again before anybody is refused. @returns {boolean} whether there were any */
    function renew() {
      let some = false; for (const [k, x] of kept) if (x.shut && Date.now() - Number(x.at) >= tuning.again) { kept.delete(k); some = true; }
      return some;
    }
    /** Forgets what was read. */
    function forget() { kept.clear(); }
    /** Why something is not handed out, in words for the person: which project, and who can change it. @param {Said} said */
    const refusal = (said) => t(said.read ? 'aipolicy.refused' : 'aipolicy.unread', { project: said.project, server: said.server });
    /** The same for several, each once. @param {Said[]} list */
    const refusals = (list) => Array.from(new Set(list.map(refusal))).slice(0, 5).join(' ');
    /** An answer with what the person alone is to read beside it: not enumerable, so that it follows neither a copy nor what is sent. @template {object} T @param {T} out @param {string} held @returns {T} */
    const tell = (out, held) => Object.defineProperty(out, 'held', { value: held, configurable: true });

    // ---------------------------------------------------------------------------- what belongs to such a project
    const low = (/** @type {any} */ s) => String(s).trim().toLocaleLowerCase('sv');
    const wordy = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    /** The words of the app's own texts, in the language it is in. @type {{code: string, words: Set<string>}|null} */ let spoke = null;
    /** Whether a name is one such word, with or without figures ("Byggnad", "Plan 2"), which says nothing of a dataset. @param {string} name */
    function everyday(name) {
      const i18n = D.require('ui/i18n'); const code = i18n.language();
      if (!spoke || spoke.code !== code) { const words = new Set(); for (const key of i18n.keys(code)) for (const w of low(t(key)).match(/\p{L}+/gu) || []) words.add(w); spoke = { code, words }; }
      const of = low(name).match(/\p{L}+/gu) || []; return !of.length || (of.length === 1 && spoke.words.has(of[0]));
    }
    /** The project whose geodata a source of its own serves (api/families/opencde-geo), or null. @param {any} c @returns {any} */
    const serves = (c) => (c && c.cde && c.cde.projectId ? { connectorId: String(c.cde.connectorId || ''), connectorName: '', host: '', projectId: String(c.cde.projectId), projectName: String(c.cde.projectName || '') } : null);
    /**
     * The datasets that no AI outside this computer may read, or null when there are none. The trash is part of it.
     * @returns {Promise<null|View>}
     * @typedef {{current: (name: any) => boolean, dataset: (id: any) => Said|null, named: (ref: any) => Said|null, titled: (name: string) => Said|null, inText: (text: string) => Said|null, worded: (text: string, mask: string) => string, project: (text: string) => Said|null, item: (x: any) => Said|null, exists: (id: any) => boolean, follow: (lists: any[][]) => void, any: Said}} View
     */
    async function view() {
      const all = await datasets.list('all'); const services = new Map((await D.require('api/connectors').list()).filter(serves).map((/** @type {any} */ c) => [c.id, serves(c)]));
      const own = new Map(all.map((d) => { const from = d.source && services.get(d.source.connectorId); return [d.id, ties.of(d).concat(from ? [from] : [])]; }));
      const every = new Map(); for (const list of own.values()) for (const tie of list) { const was = every.get(ties.keyOf(tie)); if (!was || (!was.projectName && tie.projectName)) every.set(ties.keyOf(tie), tie); }
      if (!every.size) return null;
      const said = new Map(await Promise.all(Array.from(every, async ([k, tie]) => /** @type {[string, Said]} */ ([k, await ask(tie)]))));
      /** @type {Map<string, Said>} */ const closed = new Map();
      for (const [id, list] of own) { const hit = list.map((tie) => said.get(ties.keyOf(tie))).find((s) => s && s.local); if (hit) closed.set(id, hit); }
      if (!closed.size) return null;
      const refs = new Map(all.map((d) => [d.id, ties.refs(d)]));
      for (let more = true; more;) { more = false; for (const [id, list] of refs) if (!closed.has(id)) { const from = list.find((x) => closed.has(x)); if (from) { closed.set(id, /** @type {Said} */ (closed.get(from))); more = true; } } }
      const known = new Set(all.map((d) => d.id)); const called = new Set(all.map((d) => d.name));
      const titles = new Map(all.filter((d) => closed.has(d.id)).map((d) => [d.name, /** @type {Said} */ (closed.get(d.id))])); /** @type {Map<string, Said>} */ const names = new Map(); /** @type {Map<string, Said>} */ const items = new Map();
      const name = (/** @type {any} */ x, /** @type {Said} */ s) => { for (const n of [x.name, x.shortName]) if (n && low(n)) names.set(low(n), s); };
      for (const d of all) if (closed.has(d.id)) name(d, /** @type {Said} */ (closed.get(d.id)));
      let words = /** @type {RegExp|null} */ (null); let said_ = /** @type {{list: Map<string, boolean>, re: RegExp}|null} */ (null);
      const inText = (/** @type {string} */ text) => {
        for (const id of text.match(/\bds_[a-z0-9]{8,}\b/g) || []) if (closed.has(id)) return /** @type {Said} */ (closed.get(id));
        for (const [id, s] of items) if (text.includes(id)) return s;
        if (!words) words = new RegExp('(?<![\\p{L}\\p{N}_])(' + Array.from(names.keys()).sort((a, b) => b.length - a.length).map(wordy).join('|') + ')(?![\\p{L}\\p{N}_])', 'u');
        const m = words.exec(low(text)); return m ? names.get(m[1]) || null : null;
      };
      return {
        any: /** @type {Said} */ (closed.values().next().value), exists: (id) => known.has(id), current: (n) => called.has(n), dataset: (id) => closed.get(String(id)) || null,
        named: (ref) => closed.get(String(ref)) || items.get(String(ref)) || names.get(low(ref)) || null, titled: (n) => titles.get(n) || null, inText,
        worded(text, mask) {
          if (!said_) {
            // A name inside the longer one of a dataset that is open is that one's, and one word that the app uses itself tells nothing.
            const own = all.filter((d) => !closed.has(d.id)).flatMap((d) => [d.name, d.shortName]).filter((n) => n && inText(n)).map(low);
            const list = new Map(Array.from(names.keys(), (n) => [n, true])); for (const s of closed.values()) if (s.project.length > 2) list.set(low(s.project), true); for (const n of own) list.set(n, false);
            said_ = { list, re: new RegExp('(?<![\\p{L}\\p{N}_])(?:' + Array.from(list.keys()).sort((a, b) => b.length - a.length).map(wordy).join('|') + ')(?![\\p{L}\\p{N}_])', 'giu') };
          }
          const { list, re } = said_; return text.replace(re, (m) => (list.get(low(m)) === false || everyday(m) ? m : mask));
        },
        project: (text) => Array.from(closed.values()).find((s) => s.project.length > 2 && low(text).includes(low(s.project))) || null, item: (x) => (x && items.get(x.id)) || null,
        /** What is saved about the datasets, list by list; one may name another. */
        follow(lists) {
          const list = lists.flat().filter((x) => x && x.id);
          for (let more = true; more;) { more = false; for (const x of list) if (!items.has(x.id)) { const s = inText(JSON.stringify(x).replace(/\\[nrt"\\]/g, ' ')); if (s) { items.set(x.id, s); name(x, s); words = said_ = null; more = true; } } }
        },
      };
    }

    // ---------------------------------------------------------------------------- the commands
    /** Whoever asks and is not known to run on this computer: not the person's own flow or code (unless an AI's code has run in its session, `after`), nor the app's assistant with a model here. @param {any} options @param {any} by */
    const outside = (options, by) => !!options.ai && !(by && (by.way === 'flow' || (by.way === 'code' && !by.after) || by.device === true));
    /** Commands about the app itself or the public's data: their words never name a dataset. */
    const OPEN = new Set(['start_python', 'list_operations', 'describe_operation', 'find_place', 'read_section', 'search_bsdd', 'compute_georeference', 'list_sheet_settings', 'list_sources', 'cde_list_sources', 'cde_list_projects']);
    /** Words that are written or looked for and point at nothing; an id in them counts all the same. */
    const FREE = new Set(['name', 'title', 'description', 'text', 'comment', 'note', 'message', 'label', 'labels', 'author', 'responsible', 'assigned_to', 'drawn', 'tags', 'folder', 'storey', 'storeys', 'rooms', 'column', 'columns', 'ifc_class', 'type_name', 'content_base64', 'type', 'kind', 'format', 'status', 'priority']);
    /** Code, where a name stands among other words, and SQL, where it is an identifier. */
    const CODE = new Set(['code', 'body', 'expression']); const SQL = new Set(['sql', 'statement']);
    /** Code reads every dataset there is, so nothing says what it takes. */
    const CODES = /^(run_r|run_python|run_script)$/; const CODE_STEP = /"(run_r|run_python|run_script|r_step|python_step|table\.r_step|table\.python_step)"|"type":"code"|"scriptId":/;
    /** Without a dataset these are about all of them. */
    const WHOLE = new Set(['export_package', 'refresh_dataset']);
    /** Lists are given without what belongs to such a project. */
    const LISTS = new Set(['list_datasets', 'search_rows', 'list_items', 'list_ai_log', 'list_files', 'list_issues', 'list_coordination_models']);

    /** What the arguments point at, if it is such data. @param {View} v @param {any} args @returns {Said|null} */
    function pointed(v, args) {
      const walk = (/** @type {any} */ x, /** @type {string} */ key, /** @type {number} */ depth) => {
        if (x && typeof x === 'object') { for (const [k, y] of Object.entries(x)) { const s = depth < 40 ? walk(y, Array.isArray(x) ? key : k, depth + 1) : v.any; if (s) return s; } return null; }
        if (typeof x !== 'string' || !x) return null;
        if (/^\s*[[{]/.test(x)) { let inner; try { inner = JSON.parse(x); } catch (_e) { inner = null; } if (inner) return walk(inner, key, depth + 1); }
        // What a rule against another dataset took from it lies in a table of its own while this one is open (data/rules prepare): it may be of a closed one.
        if ((CODE.has(key) || SQL.has(key)) && /__dm_ref/i.test(x)) return v.any;
        if (CODE.has(key)) return v.inText(x);
        for (const id of x.match(/\bds_[a-z0-9]{8,}\b/g) || []) { const s = v.dataset(id); if (s) return s; }
        if (SQL.has(key)) { for (const word of D.require('data/query').identifiers(x)) { const s = v.named(word); if (s) return s; } return null; }
        return FREE.has(key) ? null : v.named(x);
      };
      return walk(args, '', 0);
    }
    /**
     * Before a command from outside runs. @param {any} cmd its post @param {any} args @param {{lists: () => Promise<any[][]>, files: Map<string, any>, project: (args: any) => Promise<any>, server: (args: any) => Promise<any>}} own
     *   lists: what is saved about the datasets; files: what commands have made; project: the ties of a command to a server's project
     *   (`missing` in words when there is none); server: the server alone, as a tie without a project
     * @returns {Promise<Gate>}
     * @typedef {{no: any, view: View|null, tidy: null|((result: any) => Promise<any>), shut: string[]}} Gate no: the answer when it is
     *   refused; tidy: what takes the closed ones out of a list; shut: what kinds a missing name of may be one that is held back
     */
    async function gate(cmd, args, own) { const g = await judged(cmd, args, own); return g.no && renew() ? judged(cmd, args, own) : g; }
    /** `gate` with what is known of the projects now. @param {any} cmd @param {any} args @param {any} own @returns {Promise<Gate>} */
    async function judged(cmd, args, own) {
      const a = args && typeof args === 'object' ? args : {}; const shut = /** @type {string[]} */ ([]); let tidy = /** @type {any} */ (null);
      const no = (/** @type {string} */ held, key = 'aipolicy.hidden') => ({ no: tell({ ok: false, refused: true, error: t(key) }, held), view: null, tidy: null, shut });
      if (cmd.group === 'server' && a.project) {
        const at = await own.project(a); if (at && at.missing) return no(at.missing);
        const said = at ? (await askAll(at.ties)).find((s) => s.local) : null; if (said) return no(refusal(said));
      }
      if (cmd.name === 'cde_list_projects') {
        const server = await own.server(a);
        if (server) tidy = async (/** @type {any} */ r) => { const said = await askAll(r.projects.map((/** @type {any} */ p) => Object.assign({}, server, { projectId: String(p.id), projectName: String(p.name || '') }))); return without(r, 'projects', (/** @type {any} */ _p, /** @type {number} */ i) => (said[i].local ? said[i] : null)); };
      } else if (cmd.group !== 'server' && (typeof a.source === 'string' || cmd.name === 'list_sources')) {
        const list = (await D.require('api/connectors').list()).filter(serves); const said = await Promise.all(list.map((/** @type {any} */ c) => ask(serves(c)))); /** @type {Map<string, Said>} */ const by = new Map();
        list.forEach((/** @type {any} */ c, /** @type {number} */ i) => { if (said[i].local) by.set(c.id, said[i]).set(low(c.name), said[i]); });
        const hit = typeof a.source === 'string' && (by.get(a.source) || by.get(low(a.source))); if (hit) return no(refusal(hit));
        if (by.size) { shut.push('source'); if (cmd.name === 'list_sources') tidy = async (/** @type {any} */ r) => without(r, 'sources', (/** @type {any} */ s) => by.get(s.id) || null); }
      }
      const v = await view(); if (v) shut.push('dataset', 'script', 'list', 'chart', 'dashboard', 'document', 'flow'); if (v && cmd.name === 'fetch_file') shut.push('file');
      if (!v || OPEN.has(cmd.name)) return { no: null, view: v, tidy, shut };
      v.follow(await own.lists());
      let hit = pointed(v, a);
      const flow = cmd.name === 'run_flow' || (cmd.name === 'check_flow' && a.flow) ? (await own.lists()).flat().find((x) => x && x.steps && (x.id === a.flow || low(x.name) === low(a.flow))) : null;
      if (!hit && (CODES.test(cmd.name) || CODE_STEP.test(JSON.stringify([a.steps && typeof a.steps === 'string' ? parsed(a.steps) : a.steps, a.operation, flow && flow.steps])))) return no(refusal(v.any), 'aipolicy.code');
      if (!hit && WHOLE.has(cmd.name) && !a.dataset && !(a.datasets && a.datasets.length)) return no(refusal(v.any), 'aipolicy.whole');
      if (!hit && cmd.name === 'fetch_file' && own.files.has(String(a.file))) hit = fileOf(v, own.files.get(String(a.file)));
      return hit ? no(refusal(hit)) : { no: null, view: v, tidy, shut };
    }
    const parsed = (/** @type {string} */ s) => { try { return JSON.parse(s); } catch (_e) { return s; } };
    /** A file a command made: whose data is in it. One that nothing is known of counts as such a project's. @param {View} v @param {any} f */
    const fileOf = (v, f) => (f.of ? f.of.map((/** @type {string} */ id) => v.dataset(id)).find(Boolean) || (f.of.every((/** @type {string} */ id) => v.exists(id)) ? null : v.any) : v.any);

    /** A list of an answer without some of its rows, how many that were, and for the person whose they are. @param {any} r @param {string} key @param {(x: any, i: number) => Said|null} whose */
    function without(r, key, whose) {
      const gone = /** @type {Said[]} */ ([]); const list = r[key].filter((/** @type {any} */ x, /** @type {number} */ i) => { const s = whose(x, i); if (s) gone.push(s); return !s; });
      return gone.length ? tell(Object.assign({}, r, { [key]: list, withheld: t('aipolicy.withheld', { n: gone.length }) }), refusals(gone)) : r;
    }
    /** A list without what belongs to such a project, and how many were left out. @param {View} v @param {string} name @param {any} result @param {Map<string, any>} files */
    function sieved(v, name, result, files) {
      if (!result || typeof result !== 'object') return result; const gone = /** @type {Said[]} */ ([]);
      const mine = (/** @type {any} */ x) => {
        if (name === 'list_files') return files.has(x.name) ? fileOf(v, files.get(x.name)) : null;
        if (name === 'list_items') return v.item(x) || (x.dataset && v.dataset(x.dataset)) || null;
        for (const k of ['id', 'dataset']) if (x[k] && typeof x[k] === 'string') { const s = v.dataset(x[k]) || (k === 'dataset' ? v.named(x[k]) : null); if (s) return s; }
        if (x.model && typeof x.model === 'object' && v.dataset(x.model.id)) return v.dataset(x.model.id);
        return Array.isArray(x.files) ? x.files.map((/** @type {any} */ f) => v.dataset(f && f.dataset)).find(Boolean) || null : null;
      };
      const out = Object.assign({}, result);
      for (const [k, list] of Object.entries(out)) {
        if (!Array.isArray(list)) continue;
        // What was refused stands in the log without the name, as it does when the name was of nothing.
        const kept = (/** @type {any} */ x) => { const s = x && typeof x === 'object' ? mine(x) : null; if (s && name === 'list_ai_log' && x.state === 'refused') return Object.assign({}, x, { dataset: null }); if (s) gone.push(s); return s ? null : x; };
        out[k] = list.map((x) => ({ x: kept(x), was: x })).filter((y) => y.x !== null || y.was === null).map(({ x }) => (name === 'list_ai_log' && x.dataset && !v.current(x.dataset) ? Object.assign({}, x, { dataset: null }) : x));
      }
      if (gone.length) { if (name !== 'list_issues' && typeof out.total === 'number') out.total = Math.max(0, out.total - gone.length); out.withheld = t('aipolicy.withheld', { n: gone.length }); tell(out, refusals(gone)); }
      return out;
    }
    /** Whether an answer names such a dataset, by its id or by its name in a field that names one. @param {View} v @param {any} x @param {string} key @param {number} depth @param {boolean} [own] the app's own AI, whose tools are about one dataset: a storey called "Plan 1" is not another dataset of that name @returns {Said|null} */
    function spoken(v, x, key, depth, own) {
      if (x && typeof x === 'object') { for (const [k, y] of Object.entries(x)) { const s = depth < 40 ? spoken(v, y, Array.isArray(x) ? key : k, depth + 1, own) : v.any; if (s) return s; } return null; }
      if (typeof x !== 'string' || !x) return null;
      for (const id of x.match(/\bds_[a-z0-9]{8,}\b/g) || []) { const s = v.dataset(id); if (s) return s; }
      if (own && everyday(x)) return null;
      return /^(name|dataset|datasets|model|models|plan|source|from|title|drawing|raster|sheet|schedule|library|host|against|with|copy|table|chart|dashboard|flow|missing)$/.test(key) ? v.titled(x) : null;
    }
    /** Where an answer has the app's own words, not what a dataset holds. */
    const WORDED = /^(summary|notes|message|why|reasons?|fix|hint|warnings?|next|problems?|errors?|wrong|unread|unreadable|unresolved|uncertain|skipped|left_out|not_read|not_compared|missing|shows)$/;
    /** An answer with the names of such data taken out of the app's own words; the same object when there is none. @param {View} v @param {any} x @param {string} [key] @param {number} [depth] @returns {any} */
    function bare(v, x, key = '', depth = 0) {
      if (typeof x === 'string') return x && WORDED.test(key) ? v.worded(x, t('aipolicy.name')) : x;
      if (!x || typeof x !== 'object' || depth > 40) return x;
      let out = x; for (const [k, y] of Object.entries(x)) { const z = bare(v, y, Array.isArray(x) || WORDED.test(key) ? key : k, depth + 1); if (z !== y) { if (out === x) out = Array.isArray(x) ? x.slice() : Object.assign({}, x); out[k] = z; } }
      return out;
    }
    /** Whether an answer says in the app's words that a name is of nothing, where it may as well be held back. @param {string[]} shut @param {any} x @param {string} [key] @param {number} [depth] @returns {boolean} */
    const vain = (shut, x, key = '', depth = 0) => (typeof x === 'string' ? WORDED.test(key) && nothing(shut, x) : !!x && typeof x === 'object' && depth < 40 && Object.entries(x).some(([k, y]) => vain(shut, y, Array.isArray(x) || WORDED.test(key) ? key : k, depth + 1)));
    /** Whether an error says that a name is of nothing, of the kinds where it may as well be held back. @param {string[]} shut @param {string} error */
    function nothing(shut, error) {
      if (!shut.length) return false; const mark = '\u0001'; const like = (/** @type {string} */ s) => wordy(s).split(mark).join('[^\\n]*');
      const said = shut.map((k) => t('commands.err.missing', { what: t('commands.what.' + k), ref: mark })); if (shut.includes('dataset')) said.push(t('sql.err.table', { name: mark }));
      return new RegExp(said.map(like).join('|')).test(error);
    }
    /**
     * What a command from outside answers, looked at before it is handed out. @param {{view: View|null, tidy?: any, shut?: string[]}} g what the gate gave @param {any} cmd @param {any} out its answer @param {{files: Map<string, any>, read: Set<string>, left?: Map<string, string>}} own read: the datasets that were read meanwhile; left: as `watch` has it
     * @returns {Promise<any>}
     */
    async function after(g, cmd, out, own) {
      const v = g.view; const touched = v && touchedBy(v, own);
      const held = (/** @type {Said} */ s) => tell({ ok: false, error: t(cmd.writes && out.ok ? 'aipolicy.held.done' : 'aipolicy.held') }, refusal(s) + (s === touched ? advice(/** @type {View} */ (v), own) : ''));
      if (!out.ok) {
        if (touched) return held(touched); const error = String(out.error || ''); const s = v && (v.inText(error) || v.project(error));
        return s || nothing(g.shut || [], error) ? tell({ ok: false, refused: true, error: t('aipolicy.hidden') }, s ? refusal(s) : error) : out;
      }
      const listed = (/** @type {any} */ result) => { const r = Object.assign({}, out, { result }); return result && result.held ? tell(r, result.held) : r; };
      if (g.tidy) return listed(await g.tidy(out.result));
      if (!v) return out; if (LISTS.has(cmd.name)) { const r = sieved(v, cmd.name, out.result, own.files); return listed(r && r.held ? tell(Object.assign({}, bare(v, r)), r.held) : bare(v, r)); }
      const s = touched || spoken(v, out.result, '', 0); if (s) return held(s);
      if (!OPEN.has(cmd.name) && vain(g.shut || [], out.result)) return tell({ ok: false, refused: true, error: t('aipolicy.hidden') }, refusal(v.any));
      const result = bare(v, out.result); return result === out.result ? out : Object.assign({}, out, { result });
    }
    /** Whose data of what was read meanwhile may not be handed out. @param {View} v @param {{read: Set<string>}} own @returns {Said|null} */
    const touchedBy = (v, own) => Array.from(own.read).map((id) => v.dataset(id)).find(Boolean) || null;
    /** For the person alone: when only an engine's session had such data, from what ran in it before, a new session is what helps; an AI's own is begun anew at once. @param {View} v @param {{read: Set<string>, left?: Map<string, string>}} own */
    function advice(v, own) {
      const by = Array.from(own.read).filter((id) => v.dataset(id)).map((id) => (own.left && own.left.get(id)) || '');
      const sessions = D.has('data/ai-engines') ? D.require('data/ai-engines') : null; if (sessions && by.includes(sessions.AI)) sessions.renew();
      return by.length && by.every(Boolean) ? ' ' + Array.from(new Set(by), (engine) => (sessions && engine === sessions.AI ? t('aipolicy.session.ai') : t('aipolicy.session', { engine }))).join(' ') : '';
    }
    /**
     * Follows what is read while something runs. A dataset made of such data meanwhile is tied to its project.
     * @param {View} v @returns {{read: Set<string>, left: Map<string, string>, end: () => Promise<void>}}
     */
    function watch(v) {
      const read = new Set(); /** What only an engine's session had, by the engine. @type {Map<string, string>} */ const left = new Map(); const made = /** @type {string[]} */ ([]);
      const stop = datasets.onRead((/** @type {string} */ id, engine = '') => { if (!engine) left.delete(id); else if (!read.has(id)) left.set(id, engine); read.add(id); });
      const leave = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'created' && x && x.id) made.push(x.id); });
      return { read, left, async end() {
        stop(); leave(); const from = Array.from(read).filter((id) => v.dataset(id)); if (!from.length) return;
        for (const id of made) if (await datasets.get(id).catch(() => null)) await datasets.tieTo(id, from);
      } };
    }

    // ---------------------------------------------------------------------------- the app's own AI
    const service = () => D.ensure(['ai-tools'], () => D.require('ai/providers'));
    /**
     * What a provider may not read: null for a model on this computer, and when nothing is closed. Throws when one of the datasets the
     * question is about may not go there. @param {any} provider @param {string[]} ids @returns {Promise<View|null>}
     */
    async function closedTo(provider, ids) {
      const providers = await service(); if (providers.isLocal(provider.baseUrl)) return null;
      const hit = (/** @type {View|null} */ w) => (w && ids.map((id) => w.dataset(id)).find(Boolean)) || null;
      let v = await view(); let said = hit(v); if (said && renew()) { v = await view(); said = hit(v); } if (!said) return v;
      throw new Error(said.read ? t('ai.err.policy.project', { project: said.project, host: providers.hostOf(provider.baseUrl) }) + ' ' + t('aipolicy.who', { server: said.server }) : refusal(said));
    }
    /** A tool of the app's own AI: an answer read out of what the provider may not have is held back. @template T @param {View|null} v @param {() => Promise<T>} fn @returns {Promise<T|{error: string}>} */
    async function around(v, fn) {
      if (!v) return fn();
      const w = watch(v); let out; try { out = await fn(); } finally { await w.end(); }
      const s = touchedBy(v, w); const hit = s || spoken(v, out, '', 0, true); if (hit) return tell({ error: t('aipolicy.held') }, refusal(hit) + (s ? advice(v, w) : ''));
      return bare(v, out);
    }
    /** Whether what is said with a provider stays on this computer: a model here, while there is data that no other may read. @param {any} provider */
    const keepsHere = async (provider) => (await service()).isLocal(provider.baseUrl) && !!(await view());
    /** An earlier conversation as a provider may have it: what was said with a model on this computer about such data (`local`) goes to no other. @param {any} provider @param {any[]} messages */
    const past = async (provider, messages) => ((await service()).isLocal(provider.baseUrl) ? messages : messages.filter((m) => !m.local));
    return { keepsHere, past, tuning, ask, view, gate, after, watch, outside, closedTo, around, refusal, forget };
  });
})();
