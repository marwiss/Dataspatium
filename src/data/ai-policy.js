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
 *   counts as local. An answer is kept for two minutes, and a failure for fifteen seconds, in memory.
 * - `gate` is the one place in the way of the commands (data/commands runNow): before the arguments are looked at and before anybody is
 *   asked it refuses what names such data, and code that could read all of it. `after` looks at the answer: lists are given without what
 *   belongs to the project, and an answer that names or was read out of it is held back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-policy', ['data/datasets', 'data/project-ties', 'platform/consent'], (datasets, ties, consent) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** How long an answer and a failure are kept, and how long a server may take, in ms; the tests shorten them. */
    const tuning = { keep: 120000, retry: 15000, wait: 10000 };
    /** @typedef {{local: boolean, read: boolean, project: string, server: string}} Said */
    /** @type {Map<string, {until: number, said: Promise<Said>}>} */ const kept = new Map();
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
        const entry = { until: Infinity, said: read(tie) }; kept.set(key, entry);
        entry.said.then((s) => { entry.until = Date.now() + (s.read ? tuning.keep : tuning.retry); });
      }
      const said = await /** @type {any} */ (kept.get(key)).said;
      return tie.projectName ? Object.assign({}, said, { project: tie.projectName }) : said;
    }
    /** Forgets what was read. */
    function forget() { kept.clear(); }
    /** Why something is not handed out, in words: which project, and who can change it. @param {Said} said */
    const refusal = (said) => t(said.read ? 'aipolicy.refused' : 'aipolicy.unread', { project: said.project, server: said.server });

    // ---------------------------------------------------------------------------- what belongs to such a project
    const low = (/** @type {any} */ s) => String(s).trim().toLocaleLowerCase('sv');
    const wordy = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    /** The project whose geodata a source of its own serves (api/families/opencde-geo), or null. @param {any} c @returns {any} */
    const serves = (c) => (c && c.cde && c.cde.projectId ? { connectorId: String(c.cde.connectorId || ''), connectorName: '', host: '', projectId: String(c.cde.projectId), projectName: String(c.cde.projectName || '') } : null);
    /**
     * The datasets that no AI outside this computer may read, or null when there are none. The trash is part of it.
     * @returns {Promise<null|View>}
     * @typedef {{current: (name: any) => boolean, dataset: (id: any) => Said|null, named: (ref: any) => Said|null, titled: (name: string) => Said|null, inText: (text: string) => Said|null, item: (x: any) => Said|null, exists: (id: any) => boolean, follow: (lists: any[][]) => void, any: Said}} View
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
      let words = /** @type {RegExp|null} */ (null);
      const inText = (/** @type {string} */ text) => {
        for (const id of text.match(/\bds_[a-z0-9]{8,}\b/g) || []) if (closed.has(id)) return /** @type {Said} */ (closed.get(id));
        for (const [id, s] of items) if (text.includes(id)) return s;
        if (!words) words = new RegExp('(?<![\\p{L}\\p{N}_])(' + Array.from(names.keys()).sort((a, b) => b.length - a.length).map(wordy).join('|') + ')(?![\\p{L}\\p{N}_])', 'u');
        const m = words.exec(low(text)); return m ? names.get(m[1]) || null : null;
      };
      return {
        any: /** @type {Said} */ (closed.values().next().value), exists: (id) => known.has(id), current: (n) => called.has(n), dataset: (id) => closed.get(String(id)) || null,
        named: (ref) => closed.get(String(ref)) || items.get(String(ref)) || names.get(low(ref)) || null, titled: (n) => titles.get(n) || null, inText, item: (x) => (x && items.get(x.id)) || null,
        /** What is saved about the datasets, list by list; one may name another. */
        follow(lists) {
          const list = lists.flat().filter((x) => x && x.id);
          for (let more = true; more;) { more = false; for (const x of list) if (!items.has(x.id)) { const s = inText(JSON.stringify(x).replace(/\\[nrt"\\]/g, ' ')); if (s) { items.set(x.id, s); name(x, s); words = null; more = true; } } }
        },
      };
    }

    // ---------------------------------------------------------------------------- the commands
    /** Whoever asks and is not known to run on this computer: not the person's own flow or code, nor the app's assistant with a model here. @param {any} options @param {any} by */
    const outside = (options, by) => !!options.ai && !(by && (by.way === 'flow' || by.way === 'code' || by.device === true));
    /** Commands about the app itself or the public's data: their words never name a dataset. */
    const OPEN = new Set(['list_operations', 'describe_operation', 'find_place', 'read_section', 'search_bsdd', 'compute_georeference', 'list_sheet_settings', 'list_sources', 'cde_list_sources', 'cde_list_projects']);
    /** Words that are written or looked for and point at nothing; an id in them counts all the same. */
    const FREE = new Set(['name', 'title', 'description', 'text', 'comment', 'note', 'message', 'label', 'labels', 'author', 'responsible', 'assigned_to', 'drawn', 'tags', 'folder', 'storey', 'storeys', 'rooms', 'column', 'columns', 'ifc_class', 'type_name', 'content_base64', 'type', 'kind', 'format', 'status', 'priority']);
    /** Code and SQL, where a name stands among other words. */
    const CODE = new Set(['sql', 'code', 'body', 'expression']);
    /** Code reads every dataset there is, so nothing says what it takes. */
    const CODES = /^(run_r|run_python|run_script)$/; const CODE_STEP = /"(run_r|run_python|run_script|r_step|python_step|table\.r_step|table\.python_step)"|"type":"code"|"scriptId":/;
    /** Without a dataset these are about all of them. */
    const WHOLE = new Set(['export_package', 'refresh_dataset']);
    /** Lists are given without what belongs to such a project. */
    const LISTS = new Set(['list_datasets', 'list_items', 'list_ai_log', 'list_files', 'list_issues', 'list_coordination_models']);

    /** What the arguments point at, if it is such data. @param {View} v @param {any} args @returns {Said|null} */
    function pointed(v, args) {
      const walk = (/** @type {any} */ x, /** @type {string} */ key, /** @type {number} */ depth) => {
        if (x && typeof x === 'object') { for (const [k, y] of Object.entries(x)) { const s = depth < 40 ? walk(y, Array.isArray(x) ? key : k, depth + 1) : v.any; if (s) return s; } return null; }
        if (typeof x !== 'string' || !x) return null;
        if (/^\s*[[{]/.test(x)) { let inner; try { inner = JSON.parse(x); } catch (_e) { inner = null; } if (inner) return walk(inner, key, depth + 1); }
        if (CODE.has(key)) return v.inText(x);
        for (const id of x.match(/\bds_[a-z0-9]{8,}\b/g) || []) { const s = v.dataset(id); if (s) return s; }
        return FREE.has(key) ? null : v.named(x);
      };
      return walk(args, '', 0);
    }
    /**
     * Before a command from outside runs. @param {any} cmd its post @param {any} args @param {{lists: () => Promise<any[][]>, files: Map<string, any>, project: (args: any) => Promise<any>}} own
     *   lists: what is saved about the datasets; files: what commands have made; project: the tie of a command to a server's project
     * @returns {Promise<{no: string|null, view: View|null}>}
     */
    async function gate(cmd, args, own) {
      const a = args && typeof args === 'object' ? args : {};
      const tie = cmd.group === 'server' && a.project ? await own.project(a) : cmd.name === 'fetch_source' && a.source ? serves((await D.require('api/connectors').list()).find((/** @type {any} */ c) => c.id === a.source || low(c.name) === low(a.source))) : null;
      if (tie) { const said = await ask(tie); if (said.local) return { no: refusal(said), view: null }; }
      const v = await view(); if (!v || OPEN.has(cmd.name)) return { no: null, view: v };
      v.follow(await own.lists());
      let hit = pointed(v, a);
      const flow = cmd.name === 'run_flow' || (cmd.name === 'check_flow' && a.flow) ? (await own.lists()).flat().find((x) => x && x.steps && (x.id === a.flow || low(x.name) === low(a.flow))) : null;
      if (!hit && (CODES.test(cmd.name) || CODE_STEP.test(JSON.stringify([a.steps && typeof a.steps === 'string' ? parsed(a.steps) : a.steps, a.operation, flow && flow.steps])))) return { no: t('aipolicy.code', { why: refusal(v.any) }), view: v };
      if (!hit && WHOLE.has(cmd.name) && !a.dataset && !(a.datasets && a.datasets.length)) hit = v.any;
      if (!hit && cmd.name === 'fetch_file' && own.files.has(String(a.file))) hit = fileOf(v, own.files.get(String(a.file)));
      return { no: hit ? refusal(hit) : null, view: v };
    }
    const parsed = (/** @type {string} */ s) => { try { return JSON.parse(s); } catch (_e) { return s; } };
    /** A file a command made: whose data is in it. One that nothing is known of counts as such a project's. @param {View} v @param {any} f */
    const fileOf = (v, f) => (f.of ? f.of.map((/** @type {string} */ id) => v.dataset(id)).find(Boolean) || (f.of.every((/** @type {string} */ id) => v.exists(id)) ? null : v.any) : v.any);

    /** A list without what belongs to such a project, and how many were left out. @param {View} v @param {string} name @param {any} result @param {Map<string, any>} files */
    function sieved(v, name, result, files) {
      if (!result || typeof result !== 'object') return result; let gone = 0; let why = v.any;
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
        out[k] = list.filter((x) => { const s = x && typeof x === 'object' ? mine(x) : null; if (s) { gone++; why = s; } return !s; }).map((x) => (name === 'list_ai_log' && x.dataset && !v.current(x.dataset) ? Object.assign({}, x, { dataset: null }) : x));
      }
      if (gone) { if (typeof out.total === 'number') out.total = Math.max(0, out.total - gone); out.withheld = t('aipolicy.withheld', { n: gone, why: refusal(why) }); }
      return out;
    }
    /** Whether an answer names such a dataset, by its id or by its name in a field that names one. @param {View} v @param {any} x @param {string} key @param {number} depth @returns {Said|null} */
    function spoken(v, x, key, depth) {
      if (x && typeof x === 'object') { for (const [k, y] of Object.entries(x)) { const s = depth < 40 ? spoken(v, y, Array.isArray(x) ? key : k, depth + 1) : v.any; if (s) return s; } return null; }
      if (typeof x !== 'string' || !x) return null;
      for (const id of x.match(/\bds_[a-z0-9]{8,}\b/g) || []) { const s = v.dataset(id); if (s) return s; }
      return /^(name|dataset|datasets|model|models|plan|source|from|title)$/.test(key) ? v.titled(x) : null;
    }
    /**
     * What a command from outside answers, looked at before it is handed out. @param {View} v @param {any} cmd @param {any} out its answer @param {{files: Map<string, any>, read: Set<string>}} own read: the datasets that were read meanwhile
     */
    function after(v, cmd, out, own) {
      const touched = Array.from(own.read).map((id) => v.dataset(id)).find(Boolean) || null;
      const held = (/** @type {Said} */ s) => ({ ok: false, error: t(cmd.writes && out.ok ? 'aipolicy.held.done' : 'aipolicy.held', { why: refusal(s) }) });
      if (!out.ok) { const s = touched || v.inText(String(out.error || '')); return s ? Object.assign({}, out, { error: held(s).error }) : out; }
      if (LISTS.has(cmd.name)) return Object.assign({}, out, { result: sieved(v, cmd.name, out.result, own.files) });
      const s = touched || spoken(v, out.result, '', 0); return s ? held(s) : out;
    }
    /**
     * Follows what is read while something runs. A dataset made of such data meanwhile is tied to its project.
     * @param {View} v @returns {{read: Set<string>, end: () => Promise<void>}}
     */
    function watch(v) {
      const read = new Set(); const made = /** @type {string[]} */ ([]); const stop = datasets.onRead((/** @type {string} */ id) => { read.add(id); });
      const leave = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'created' && x && x.id) made.push(x.id); });
      return { read, async end() {
        stop(); leave(); const from = Array.from(read).filter((id) => v.dataset(id)); if (!from.length) return;
        for (const id of made) {
          const d = await datasets.get(id).catch(() => null); if (!d) continue;
          const source = await ties.inherit(Object.assign({}, d.source || {}, { read: from }), (x) => datasets.get(x)); await datasets.updateMeta(id, { source });
        }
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
      const v = await view(); const said = v && ids.map((id) => v.dataset(id)).find(Boolean); if (!said) return v;
      throw new Error(said.read ? t('ai.err.policy.project', { project: said.project, host: providers.hostOf(provider.baseUrl) }) + ' ' + t('aipolicy.who', { server: said.server }) : refusal(said));
    }
    /** A tool of the app's own AI: an answer read out of what the provider may not have is held back. @template T @param {View|null} v @param {() => Promise<T>} fn @returns {Promise<T|{error: string}>} */
    async function around(v, fn) {
      if (!v) return fn();
      const w = watch(v); let out; try { out = await fn(); } finally { await w.end(); }
      const s = Array.from(w.read).map((id) => v.dataset(id)).find(Boolean); return s ? { error: t('aipolicy.held', { why: refusal(s) }) } : out;
    }
    /** Whether what is said with a provider stays on this computer: a model here, while there is data that no other may read. @param {any} provider */
    const keepsHere = async (provider) => (await service()).isLocal(provider.baseUrl) && !!(await view());
    /** An earlier conversation as a provider may have it: what was said with a model on this computer about such data (`local`) goes to no other. @param {any} provider @param {any[]} messages */
    const past = async (provider, messages) => ((await service()).isLocal(provider.baseUrl) ? messages : messages.filter((m) => !m.local));
    return { keepsHere, past, tuning, ask, view, gate, after, watch, outside, closedTo, around, refusal, forget };
  });
})();
