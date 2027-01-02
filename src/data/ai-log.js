// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The log of what an AI does in the app (P-2839, B-413): one entry for each command that somebody else than the person's own hand runs,
 * an AI program or the command line through the bridge or the app's own assistant, with what those start in turn. data/commands writes
 * it, in the one place every caller passes. What the person has set going is there too (P-2885): their own code's dm_run, their flows and
 * the model's AI panel; those are `own`: nothing is shown at work for them, and Stop, which is the AI's, does not end them. An entry has when, who, what in words, where, the arguments cut short, whether the person
 * approved, how it went, how long it took and what was changed.
 *
 * It stays in this browser (a setting each, `ailog:`), up to MAX entries: the oldest that only read go first, and what has been taken
 * away is counted and said (`dropped`). Secrets are masked before anything is kept. No command clears or changes it, turns the
 * following off or presses Stop: those are the person's (tools/ways.json).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-log', ['platform/storage/idb', 'data/datasets', 'data/recipes', 'data/ai-changes', 'data/ai-marks'], (idb, datasets, recipes, changes, marks) => {
    const PREFIX = 'ailog:'; const DROPPED = 'ailogDropped';
    const tuning = { max: 2000, every: 50 };
    const HIDDEN = '•••';
    /** The ways that are the person's own doing: code they run, a flow, the steps they approve in the model's AI panel. */
    const OWN = ['code', 'flow', 'panel'];
    const listeners = new Set();
    /** The commands under way, in the order they began. @type {Map<string, {entry: any, controller: AbortController}>} */
    const live = new Map();
    /** What Stop does beyond the commands under way: the bridge's switch, the assistant's run. @type {Set<() => any>} */
    const stoppers = new Set();
    let seq = 0; let sinceTrim = tuning.every; let writing = Promise.resolve();
    function tell(type, entry) { for (const fn of Array.from(listeners)) { try { fn(type, entry); } catch (err) { console.error('[ai-log]', err); } } }
    /** @param {(type: 'begin'|'change'|'end'|'cleared'|'dropped', entry?: any) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    // ---------------------------------------------------------------------------- secrets and length
    const SECRET_NAME = /(?:^|[_\-. ]|[a-zåäö])(?:api[_-]?key|key|nyckel|token|secret|hemlighet|passw(?:or)?d|pwd|l[oö]senord|l[oö]senfras|passphrase|salt|authorization|credential|cookie|signature)s?$/i;
    const RULES = /** @type {Array<[RegExp, string]>} */ ([
      [/\b(bearer|basic)\s+[\w.\-+/=]{8,}/gi, '$1 ' + HIDDEN],
      [/\b(?:sk|pk|rk|ghp|gho|ghs|ghu|glpat|xox[abprs]|github_pat)[-_][\w-]{8,}/g, HIDDEN],
      [/\b(?:AIza[\w-]{20,}|AKIA[A-Z0-9]{12,}|eyJ[\w-]{10,}(?:\.[\w-]+)*)/g, HIDDEN],
      [/([\w-]*(?:key|nyckel|token|secret|hemlighet|passw(?:or)?d|pwd|l[oö]senord|l[oö]senfras|passphrase|signature|credential)s?["']?\s*(?:=|:|<-)\s*)(["']?)[^\s"'&,;)}\]]+/gi, '$1$2' + HIDDEN],
      [/(\/\/)[^/\s:@]+:[^/\s@]+@/g, '$1' + HIDDEN + '@'],
    ]);
    /** A text without keys, tokens and passwords, as far as they can be recognised. @param {any} text */
    function masked(text) { let s = String(text); for (const [re, to] of RULES) s = s.replace(re, to); return s; }
    const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
    /** A value for the log: secrets by their name and by their look, long ones cut. @param {string} name @param {any} value */
    function brief(name, value, most = 200) {
      if (SECRET_NAME.test(name) && value !== null && typeof value !== 'boolean') return HIDDEN;
      if (/^(content_base64|text)$/.test(name) && typeof value === 'string' && value.length > most) return D.t('ailog.size', { n: value.length });
      let v = value;
      if (typeof v === 'string' && /^\s*[[{]/.test(v)) { try { v = JSON.parse(v); } catch (_e) { v = value; } }
      const text = typeof v === 'string' ? v : JSON.stringify(v, (k, x) => (k && SECRET_NAME.test(k) && x !== null && typeof x !== 'object' && typeof x !== 'boolean' ? HIDDEN : x));
      return cut(masked(text === undefined ? '' : text).replace(/\s+/g, ' '), most);
    }
    /** An operation's own secret parameters (a salt) are named by the operation. */
    function secretsOf(args) {
      if (!args || !args.operation) return [];
      try { return (D.require('data/operations').get(String(args.operation).replace(/^table\./, '')).params || []).filter((p) => p.secret).map((p) => p.name); } catch (_e) { return []; }
    }
    /** The arguments as [name, value], a dozen at most. @param {any} args */
    function short(args) {
      const a = args && typeof args === 'object' ? args : {}; const secret = secretsOf(a); const out = [];
      const put = (k, v) => { if (v !== null && v !== undefined && v !== '' && out.length < 12) out.push([k, secret.includes(k) ? HIDDEN : brief(k, v)]); };
      for (const [k, v] of Object.entries(a)) {
        if (k === 'dataset') continue;
        if (k === 'params' && a.operation) { let p = v; if (typeof p === 'string') { try { p = JSON.parse(p); } catch (_e) { p = null; } } if (p && typeof p === 'object') { for (const [n, x] of Object.entries(p)) put(n, x); continue; } }
        put(k, v);
      }
      return out;
    }

    // ---------------------------------------------------------------------------- where
    /** The mode that shows what a command is about, where the dataset does not decide it. */
    const MODES = /** @type {Record<string, string>} */ ({ list_sources: 'inhamta', fetch_source: 'inhamta', list_linked_files: 'inhamta', fetch_linked_files: 'inhamta', import_file: 'inhamta', cde_fetch_file: 'inhamta', cde_update_dataset: 'hantera', cde_merge_dataset: 'hantera', cde_check_quantities: 'dela', cde_compute_quantities: 'dela', cde_list_sources: 'inhamta', cde_list_projects: 'inhamta', cde_list_files: 'inhamta', cde_list_versions: 'inhamta', cde_compare_versions: 'bearbeta', cde_list_topics: 'inhamta', cde_query_graph: 'inhamta', cde_create_topic: 'dela', cde_add_comment: 'dela', cde_send_library: 'dela',
      list_datasets: 'hantera', create_dataset: 'hantera', update_dataset: 'hantera', copy_dataset: 'hantera', delete_dataset: 'hantera', refresh_dataset: 'hantera', compare_saved_version: 'hantera', run_flow: 'hantera', run_plan: 'hantera', create_flow: 'hantera',
      run_list: 'soka', run_sql: 'analysera', run_r: 'analysera', run_python: 'analysera', start_python: 'analysera', run_script: 'analysera', list_analyses: 'analysera', run_analysis: 'analysera', list_quantities: 'analysera', create_quantity_list: 'analysera', compute_climate: 'analysera', compute_climate_life_cycle: 'analysera', change_climate_life_cycle: 'analysera',
      list_checks: 'kontrollera', run_check: 'kontrollera', check_ids: 'kontrollera', check_plan_schema: 'kontrollera', check_schema: 'kontrollera', find_clashes: 'kontrollera', suspect_classes: 'kontrollera', read_library_information: 'hantera', read_flat_sources: 'rita', check_library_version: 'hantera', compare_versions: 'kontrollera', compare_model_groups: 'kontrollera', compare_inspections: 'kontrollera', create_inspection_comparison: 'kontrollera', read_section: 'kontrollera',
      create_chart: 'visualisera', create_map: 'visualisera', add_map_layer: 'visualisera', render_chart: 'visualisera', create_dashboard: 'visualisera', create_model_dashboard: 'visualisera', create_height_profile: 'visualisera', render_dashboard: 'visualisera',
      create_document: 'exportera', generate_document: 'exportera', export_dataset: 'exportera', list_files: 'exportera', fetch_file: 'exportera', export_package: 'dela', export_logbook: 'dela', export_logbook_calendar: 'rita', export_ventilation_basis: 'kontrollera', list_control_points: 'kontrollera', add_control_point: 'kontrollera', change_control_point: 'kontrollera', delete_control_point: 'kontrollera' });
    /** @param {string} name the command @param {any} args @param {any} [ds] the dataset it is for @returns {string|null} */
    function modeOf(name, args, ds) {
      if (MODES[name]) return MODES[name];
      if (!ds) return null;
      const draws = /^(change|check)_(model|plan|layer|drawing)(_changes)?$/.test(name) || (name === 'apply_operation' && /changeset$/.test(String(args && args.operation)));
      return D.require('data/open-in').modeFor(draws ? 'draw' : 'look', ds);
    }

    // ---------------------------------------------------------------------------- keeping
    const plain = (e) => { const { live: _live, far: _far, ...rest } = e; return rest; };
    const save = (e) => { writing = writing.then(() => idb.setSetting(PREFIX + e.id, plain(e))).catch((err) => D.log('ai-log', 'an entry was not kept', err)); return writing; };
    /** The oldest that only read go first; what is taken away is counted, and a change that goes is said (`dropped`). */
    async function trim() {
      const all = await idb.listSettings(PREFIX); const over = all.length - tuning.max; if (over <= 0) return;
      const old = all.filter((r) => !live.has(r.value.id)); const gone = old.filter((r) => !r.value.writes).concat(old.filter((r) => r.value.writes)).slice(0, over);
      const wrote = gone.filter((r) => r.value.writes).length;
      for (const r of gone) await idb.deleteSetting(r.key);
      const was = await idb.getSetting(DROPPED, null) || { read: 0, wrote: 0, until: '' };
      const now = { read: was.read + gone.length - wrote, wrote: was.wrote + wrote, until: gone.map((r) => r.value.at).concat(was.until).sort().pop() };
      await idb.setSetting(DROPPED, now);
      tell('dropped', Object.assign({ now: wrote }, now));
    }

    /**
     * A command begins. @param {{name: string, operation?: string, title: string, args: any, by: any, writes: boolean, mode?: string|null, dataset?: any, parent?: any}} o
     * @returns {any} the entry
     */
    function begin(o) {
      const at = new Date();
      const entry = { id: at.toISOString() + '-' + String(++seq).padStart(4, '0') + Math.random().toString(36).slice(2, 5), at: at.toISOString(), ms: 0, by: { way: o.by.way, name: cut(masked(o.by.name || ''), 100), version: cut(masked(o.by.version || ''), 60), ...(o.by.device ? { device: true } : {}) },
        command: o.name, operation: o.operation || '', title: cut(masked(o.title), 300), args: short(o.args), writes: !!o.writes, mode: o.mode || null, dataset: o.dataset ? { id: o.dataset.id, name: o.dataset.name } : null,
        own: OWN.includes(o.by.way), parent: o.parent ? o.parent.id : null, approved: null, state: 'running', error: '', changed: null, made: [], undo: null, undone: null, live: true };
      live.set(entry.id, { entry, controller: new AbortController() });
      void save(entry); tell('begin', entry);
      return entry;
    }
    /** @param {any} entry @param {Record<string, any>} patch */
    function change(entry, patch) { Object.assign(entry, patch); if (patch.title) entry.title = cut(masked(patch.title), 300); if (patch.steps) entry.steps = patch.steps.map((/** @type {string} */ s) => cut(masked(s), 300)); if (entry.error) entry.error = cut(masked(entry.error), 400); void save(entry); tell('change', entry); }
    /** @param {any} entry @param {{state: string, error?: string, made?: any[]}} how */
    function end(entry, how) {
      Object.assign(entry, how, { ms: Date.now() - Date.parse(entry.at), live: false }); if (entry.error) entry.error = cut(masked(entry.error), 400);
      live.delete(entry.id); void save(entry); tell('end', entry);
      if (++sinceTrim >= tuning.every) { sinceTrim = 0; writing = writing.then(trim).catch((err) => D.log('ai-log', 'old entries', err)); }
    }
    /** How far a command under way has come, for those who show it (`far`, never kept). @param {any} entry @param {{done: number, total: number}} how */
    function far(entry, how) { if (live.has(entry.id) && how.total > 0) { entry.far = Math.min(1, how.done / how.total); tell('far', entry); } }
    const signalOf = (entry) => { const x = live.get(entry.id); return x ? x.controller.signal : null; };
    /** An AI's commands under way; with `all` the person's own too. @param {boolean} [all] */
    const running = (all) => Array.from(live.values(), (x) => x.entry).filter((e) => all || !e.own);
    /** The command of an AI that started one whose caller does not say who it is for. */
    const parent = () => running().pop() || null;

    /** The entries, newest first, and what is no longer there. @param {number} [limit] @returns {Promise<{entries: any[], total: number, dropped: {read: number, wrote: number, until: string}|null}>} */
    async function list(limit = Infinity) {
      await writing;
      const all = (await idb.listSettings(PREFIX)).map((r) => (live.has(r.value.id) ? live.get(r.value.id).entry : r.value.state === 'running' ? Object.assign({}, r.value, { state: 'lost', live: false }) : r.value)).sort((a, b) => (a.id < b.id ? 1 : -1));
      return { entries: all.slice(0, limit), total: all.length, dropped: await idb.getSetting(DROPPED, null) };
    }
    /** The person empties the log. */
    async function clear() {
      await writing;
      for (const r of await idb.listSettings(PREFIX)) if (!live.has(r.value.id)) await idb.deleteSetting(r.key);
      await idb.deleteSetting(DROPPED); tell('cleared');
    }

    // ---------------------------------------------------------------------------- stop and undo
    /** @param {() => any} fn what else is to end when the person stops the AI */
    function onStop(fn) { stoppers.add(fn); return () => stoppers.delete(fn); }
    /** The person stops the AI: what goes on ends at its next check, and the way in is closed. */
    function stop() {
      for (const x of live.values()) if (!x.entry.own) x.controller.abort();
      for (const fn of Array.from(stoppers)) { try { fn(); } catch (err) { console.error('[ai-log] stop', err); } }
    }
    /** What can be taken back of an entry: its steps while they are the last ones, or what it made. @param {any} entry @returns {Promise<'steps'|'made'|null>} */
    async function undoable(entry) {
      if (entry.state !== 'done' || entry.undone) return null;
      if (entry.undo && entry.dataset) return (await changes.canUndo(entry.dataset.id, entry.undo).catch(() => false)) ? 'steps' : null;
      if (entry.made.length) { for (const x of entry.made) { const d = await datasets.get(x.id).catch(() => null); if (d && !d.trashed) return 'made'; } }
      return null;
    }
    /** Take it back: its steps, or what it made into the trash. @param {any} entry @returns {Promise<boolean>} */
    async function undo(entry) {
      const how = await undoable(entry); if (!how) return false;
      if (how === 'made') await datasets.trash(entry.made.map((x) => x.id));
      else {
        const id = entry.dataset.id;
        for (let i = 0; i < entry.undo.n; i++) await recipes.undo(id);
        marks.clear(id);
        // The entry before it is the last one now, though the undoing stands in the dataset's log.
        const log = await changes.lastLog(id);
        for (const x of (await list()).entries) if (x.id !== entry.id && x.dataset && x.dataset.id === id && x.undo && !x.undone && x.undo.log === entry.undo.from) change(x, { undo: Object.assign({}, x.undo, { log }) });
      }
      change(entry, { undone: new Date().toISOString() });
      return true;
    }
    return { PREFIX, tuning, HIDDEN, modeOf, masked, brief, short, begin, change, far, end, signalOf, running, parent, list, clear, subscribe, onStop, stop, undoable, undo };
  });
})();
