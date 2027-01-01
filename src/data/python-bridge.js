// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bridge between the workspace and the Python session, the counterpart of data/r-bridge.js.
 *
 * Datasets are mirrored into Pyodide's file system as SQLite files (/data/<id>.sqlite) plus an index
 * (/data/index.tsv) that python/dataspatium.py reads. Before each command the datasets referenced with
 * dm_read("…") are mirrored (if changed) and the wheels the code imports are fetched (after consent) and
 * shipped; the command runs in the worker; matplotlib figures are collected as SVG and PNG and kept for
 * export; files written by dm_write() in /data/out are imported back as new datasets. The core that python/dataspatium.py imports
 * (the change set, the topology and the guard of the STEP ids) is ifc-model-ops's ifc_model_ops.py, an unchanged copy (CORE), written
 * beside it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/python-bridge', ['engines/python', 'engines/python/catalog', 'data/datasets', 'data/selected-frame', 'platform/turns', 'data/code-commands', 'data/code-origin', 'platform/consent', 'platform/digest'], (pymod, catalog, datasets, selectedFrame, turns, codeCommands, codeOrigin, consent, digest) => {
    const DATA_DIR = '/data';
    const OUT_DIR = '/data/out';
    const HELPER_DIR = '/home/pyodide';
    /** Where the model a job works on lies: its IFC file itself, or its dataset as a SQLite file. */
    const MODEL = '/data/step/model.in';
    /** The rows of a tool's answer: a JSON list of rows on each line, read in turns. @param {Uint8Array} bytes @returns {Promise<any[][]>} */
    async function rowsOf(bytes) {
      const out = /** @type {any[][]} */ ([]); const decoder = new TextDecoder(); const turn = turns.pace();
      for (let at = 0; at < bytes.length;) {
        const end = bytes.indexOf(10, at); for (const row of JSON.parse(decoder.decode(bytes.subarray(at, end)))) out.push(row);
        at = end + 1; if (turn.due()) await turn.rest();
      }
      return out;
    }
    const MIRROR_LIMIT = 50 * 1024 * 1024;
    /** A change set from dm_changeset(): at most as many steps as the AI panel's (ai/write-tools MAX_OPS) and this many bytes. */
    const CHANGESET_STEPS = 200;
    const CHANGESET_BYTES = 4 * 1024 * 1024;
    /** The core's copy (python/ifc-model-ops/LICENSE): ifc-model-ops at this commit, byte for byte (B-113, F190 a). */
    const CORE = Object.freeze({ asset: 'python/ifc-model-ops/ifc_model_ops.py', module: 'ifc_model_ops.py', repository: 'https://github.com/marwiss/IFC-Model-Ops',
      commit: '7b0b6abafe0e484bef2d108547914f668a6f0d3b', sha256: '4af8ef83f92d8c9948d133e67efc14f8173e4bdf6d2d31d4a2381626d845f81d', version: '1.178.0',
      conformance: 'python/ifc-model-ops/conformance/provhuset.json', planning: 'python/ifc-model-ops/conformance/planering.json' });
    /**
     * The wheels a change set needs: IfcOpenShell, and ifc5d when a step measures base quantities on the geometry
     * (compute_quantities, PLAN 19 a), so that it is fetched with consent only by the change sets that use it.
     * @param {any[]} changes @returns {string[]}
     */
    const changesetPackages = (changes) => ['ifcopenshell'].concat((changes || []).some((op) => op && op.tool === 'compute_quantities') ? ['ifc5d'] : []);
    /** The steps whose old quantities the core counts anew with ifc5d when an opening or a wall is of a form it does not reckon itself (P-3140, core 1.168.0). */
    const MAY_MEASURE = new Set(['edit_type', 'swap_fill', 'move_opening', 'edit_element']);
    /**
     * What a change set does better with and goes without: ifc5d for the steps of MAY_MEASURE, as Dataregium has it. Without it the core counts the volume,
     * and takes the other old quantities away with a note. @param {any[]} changes @returns {string[]}
     */
    const asidePackages = (changes) => (!changesetPackages(changes).includes('ifc5d') && (changes || []).some((op) => op && MAY_MEASURE.has(op.tool)) ? ['ifc5d'] : []);

    class PythonBridge {
      /** @param {{createEngine?: () => any}} [options] a factory for tests */
      constructor(options = {}) {
        this.createEngine = options.createEngine || (() => new pymod.PythonEngine());
        /** @type {any} */ this.engine = null;
        /** @type {Promise<void>|null} */ this.ready = null;
        /** @type {'idle'|'starting'|'ready'|'busy'|'error'} */ this.state = 'idle';
        this.error = null;
        this.version = '';
        this.startupMs = 0;
        /** Download progress while starting: {received, total} or null. */
        this.progress = null;
        /** @type {Map<string, string>} dataset id -> its version mirrored */ this.mirrored = new Map();
        /** What the session's code has read (data/code-origin). */ this.origin = codeOrigin.session();
        /** Only what an AI's run named is mirrored; the next run of a person's brings the rest (data/code-origin). */ this.narrow = false;
        /** stdout/stderr lines of the running command, in order. @type {Array<{kind: string, text: string}>} */
        this.streams = [];
        /** An AI started the code that runs, and the models of its that were refused. */ this.ai = false; this.refused = /** @type {string[]} */ ([]);
        /** An AI's code has run in this session: what it left behind, a task or a changed function, may act in the person's next run, so that files are tried and commands are answered as an AI's until the engine starts anew. It lives here alone: the code can neither read nor change it. */ this.aiRan = false; /** The steps of recipes run, by which data/commands sees that an AI's command ran one. */ this.steps = 0;
        this.mplReady = false; this.asideSettled = false;
        this.plotlyReady = false;
        /** plotly figures shown this session (key -> figure JSON), exported by viz/plotly on the main thread. */
        this.plotlyFigures = new Map();
        this.interrupted = false;
        /** The way to the app's commands of the code that runs, when it has one (data/code-commands). @type {any} */ this.calls = null;
        /** A command the code asked for is under way and may use Python meanwhile, since the code only waits. */ this.lent = false;
        /** What the code's run had when such a command's job took Python: put back when the job is done. @type {any} */ this.inner = null;
        /** @type {((info: {done: number, total: number}) => void)|null} who hears how far the job under way has come */ this.telling = null;
        /** The change whose file is given and whose checks are left (runIfcChangeset's `first`), with the files that wait for them. @type {{token: string, files: string[]}|null} */ this.begun = null;
        /** The file that the last change gave of the model Python keeps open (followed). @type {{token: string, sum: Promise<string>}|null} */ this.made = null;
        /** The reading of a preview's model that is to come (openAgain), and what it gives when done. @type {{}|null} */ this.again = null; /** @type {Promise<any>|null} */ this.opened = null;
        /** Those who stand in line for Python: work that nobody waits for gives way to them (`behind`). */ this.waiting = 0;
        /** When somebody's own work last ended, and whether the job under way is one that nobody waits for (`behind`). */ this.used = 0; this.aside = false;
        /** Whether Python was started ahead (data/ifc-ops startAhead) and nobody has asked for it since. */ this.unused = false;
        /** The trial of the whole file's rules under way (rulesBehind), and how long Python is to have been left alone before a slice of it, in ms. @type {{}|null} */ this.rules = null; this.rulesRest = 4000;
        this.listeners = new Set();
      }

      on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
      emit(type, payload) { for (const fn of Array.from(this.listeners)) { try { fn(type, payload); } catch (err) { console.error(err); } } }
      /**
       * Python for one command. The app's own jobs are short and stand in line; behind the user's code, which may go on for
       * ever, a command is refused at once. The state is taken in the same step as it is found free, so two can never both have it.
       * A job of a command the code itself has asked for (dm_run) is let in while the code waits for the answer.
       * @param {any} [options] as for start(); job: one of the app's own (ifcJob)
       */
      async take(options) {
        this.waiting++;
        try { await this.wait(options); } finally { this.waiting--; }
      }
      /** @param {any} [options] take's */
      async wait(options) {
        await this.start(options);
        const lent = () => this.lent && !!(options && options.job);
        while (this.state === 'busy' && !(lent() && !this.inner)) {
          if (this.userCode && !lent()) throw new Error(D.t('python.err.busy'));
          await new Promise((resolve) => setTimeout(resolve, 25));
          // Stopped or broken while this one stood in line: Python is not started again behind the person's back.
          if (this.state !== 'busy' && this.state !== 'ready') throw new Error(D.t('python.interrupted'));
        }
        if (this.state === 'busy') this.inner = { calls: this.calls, streams: this.streams, netRefused: this.engine.netRefused, unattended: this.engine.unattended };
        else { this.userCode = false; this.setState('busy'); }
        // The job's own code (a recipe step's) reaches no command, though the code that waits does.
        if (this.inner) this.calls = null;
        // The models of the last preview stay open for the next change alone; before anything else they go (P-2312).
        if (this.modelsOpen && !(options && options.models)) {
          this.modelsOpen = false; this.made = null;
          // A model that will not go is no fault of this job's: it goes on, and the next one tries again. A session that died of it is told of.
          try { await this.engine.evalJson('_dataspatium._ifc_let_go()'); } catch (err) { if (this.state !== 'busy') throw err; this.modelsOpen = true; D.log('python', 'the model kept open', err); }
          await this.dropBegun();
        }
      }

      /**
       * Python for work that nobody waits for: only while it runs, and only when it is free and nobody stands in line. It is asked for anew
       * for every slice, so that what the person does next waits for one slice at the most.
       * @param {() => boolean} wanted false ends the wait with an AbortError
       */
      async behind(wanted) {
        while (this.state !== 'ready' || this.waiting || this.lent) {
          if (!wanted() || !['ready', 'busy'].includes(this.state)) break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        if (!wanted() || this.state !== 'ready') throw Object.assign(new Error(D.t('python.interrupted')), { name: 'AbortError' });
        this.userCode = false; this.aside = true; this.setState('busy');
      }

      /** A job is done: Python is free, or the code's again when the job was one of a command it waits for. */
      release() {
        const was = this.inner; this.inner = null; if (!this.aside) this.used = performance.now(); this.aside = false;
        if (!was) { if (this.state === 'busy') this.setState('ready'); return; }
        this.streams = was.streams; this.calls = was.calls;
        if (this.engine) { this.engine.netRefused = was.netRefused; this.engine.unattended = was.unattended; }
      }

      /**
       * One of the app's commands for the code that runs: what the code has written with dm_write() comes in first, so that the command
       * finds it, and what the command changed is there to read afterwards.
       * @param {() => Promise<any>} run @param {boolean} writes @param {any[]} made the datasets that came in, for the run's entries
       */
      async lend(run, writes, made) {
        const before = await this.collectOutputs(); made.push(...before);
        this.lent = true;
        let out; try { out = await run(); } finally { this.lent = false; }
        if ((writes && out.ok) || before.length) {
          // What was done is done, whether Python gets to see it at once or at the next command.
          try {
            const list = await datasets.list();
            await this.mirror(list.filter((m) => (m.byteSize || 0) <= MIRROR_LIMIT || this.mirrored.has(m.id)).map((m) => m.id), { start: true });
          } catch (err) { D.log('python', 'mirror after a command failed', err); }
        }
        return out;
      }

      setState(state) { this.state = state; this.emit('state', { state }); }

      /**
       * Start Python (fetching the runtime the first time) and load the Dataspatium helpers (idempotent). `ask: false` (a flow at
       * start): the runtime and the startup wheels come only from the cache or with a consent already kept. A start that may ask
       * and finds one made with `ask: false` under way asks for itself when that one could not.
       * @param {{ask?: boolean, ahead?: boolean}} [options] ahead: nobody has asked for it yet
       */
      start(options = {}) {
        this.unused = !!options.ahead && (this.unused || !this.ready);
        if (this.ready) return options.ask === false ? this.ready : this.ready.catch((err) => (unattendedRefusal(err) ? this.start(options) : Promise.reject(err)));
        this.setState('starting');
        this.ready = (async () => {
          try {
            const t0 = performance.now();
            this.engine = this.createEngine();
            this.engine.on('stdout', (text) => this.onStream('stdout', text));
            this.engine.on('stderr', (text) => this.onStream('stderr', text));
            this.engine.on('progress', (info) => { this.progress = info; this.emit('progress', info); });
            this.engine.on('command', async (name, args) => (this.calls ? this.calls.ask(name, args) : { ok: false, error: D.t('code.command.none') }));
            this.engine.on('told', (info) => { if (this.telling) this.telling(info); });
            // A session that has died is let go, so that the next command starts a new one.
            this.engine.on('closed', (err) => { const said = D.t('python.err.fatal'); this.forget(); this.error = err && err.message === said ? said : D.t('python.err.closed'); this.setState('error'); D.log('python', 'worker closed', err); });
            await this.engine.start({ ask: options.ask });
            this.progress = null;
            const [src, core] = await Promise.all([D.assets.loadText('python/dataspatium.py'), D.assets.loadText(CORE.asset)]);
            await this.engine.mkdir(DATA_DIR);
            await this.engine.mkdir(OUT_DIR);
            await this.engine.mkdir(HELPER_DIR);
            // The core first: dataspatium.py imports it.
            await this.engine.writeFile(`${HELPER_DIR}/${CORE.module}`, new TextEncoder().encode(core).buffer);
            await this.engine.writeFile(`${HELPER_DIR}/dataspatium.py`, new TextEncoder().encode(src).buffer);
            // User-facing messages follow the app's language (see MESSAGES in python/dataspatium.py).
            const lang = D.require('ui/i18n').language();
            // __dm_format_result lets the worker show figures as plots instead of their repr (see python-engine.js). The app's version
            // goes into the header of the IFC files the wheel writes (_ifc_header).
            const setup = await this.engine.run(`import sys\nif ${JSON.stringify(HELPER_DIR)} not in sys.path: sys.path.insert(0, ${JSON.stringify(HELPER_DIR)})\nimport dataspatium as _dataspatium\nfrom dataspatium import *\n__dm_format_result = _dataspatium._format_result\n_dataspatium.dm_setup(lang=${JSON.stringify(lang)}, version=${JSON.stringify(String(D.version || ''))})\n`);
            if (!setup.ok) throw new Error(setup.error);
            this.streams = [];
            // A start that an AI asked for reads nothing that it did not name.
            if (datasets.watched()) { this.narrow = true; await this.mirror([], { only: true }); } else await this.mirrorAll();
            this.version = `Python ${this.engine.python} (Pyodide ${this.engine.version})`;
            this.startupMs = performance.now() - t0;
            this.setState('ready');
          } catch (e) {
            // The browser's own words for a fetch that did not come through say nothing to a person.
            const lost = e instanceof TypeError && /fetch|NetworkError|Load failed/i.test(e.message); if (lost) D.log('python', 'fetch', e);
            const err = lost ? Object.assign(new Error(D.t('python.err.offline')), { cause: e }) : e;
            // A start at start that found something missing is no fault of Python's: the person's own start then asks.
            const quiet = unattendedRefusal(err);
            this.error = quiet ? null : (err && err.message) || String(err);
            this.setState(quiet ? 'idle' : 'error');
            // A failed start is not replayed forever: the next start() tries again with a fresh engine.
            const failed = this.engine;
            this.engine = null; this.ready = null; this.aiRan = false; this.mirrored.clear(); this.origin.clear(); this.progress = null;
            if (failed) { try { await failed.close(); } catch (_err) { /* already gone */ } }
            throw err;
          }
        })();
        return this.ready;
      }

      onStream(kind, text) {
        this.streams.push({ kind, text });
        this.emit('stream', { kind, text });
      }

      /**
       * Tells the engine whose command comes now: one nobody watches (`ask: false`, a flow at start) or someone's own. The
       * engine's own wheel requests and internet questions follow it until the next command (engines/python `unattended`).
       * @param {{ask?: boolean}} [options]
       */
      attend(options = {}) { if (this.engine) this.engine.unattended = options.ask === false; }

      /** Write the dataset index and the given datasets into /data; `only`: the index has these alone. */
      async mirror(ids, options = {}) {
        const list = await datasets.list();
        for (const id of ids) {
          const meta = list.find((d) => d.id === id);
          if (!meta) continue;
          // As it stands now: an edit reaches `updatedAt` first when it is saved, a moment later.
          const at = (await datasets.version(id)).replace(/#0$/, ''); if (this.mirrored.get(id) === at) continue;
          let bytes;
          try { bytes = await datasets.exportBytes(id); }
          catch (err) {
            // Removed between list() and here (a batch delete, another tab): leave it out instead of failing the run. At the start nobody has
            // asked for it, and one that is on its way out, or cannot be read, must not keep the engine from starting (P-2498).
            if (options.start || !(await datasets.get(id))) { this.mirrored.delete(id); D.log('python', 'mirror skipped a dataset', id, err); continue; }
            throw err;
          }
          await this.engine.writeFile(`${DATA_DIR}/${id}.sqlite`, bytes);
          this.mirrored.set(id, at);
        }
        // The steps of a model in Rita that are not approved are not in its file, and the helpers say so (P-3182).
        const waiting = list.some((m) => m.kind === 'model') ? await D.ensure(['model'], () => D.require('data/model-drafts').counts(list)).catch((err) => { D.log('python', 'steps not approved', err); return new Map(); }) : new Map();
        const index = (options.only ? list.filter((m) => ids.includes(m.id)) : list).map((m) => ({ id: m.id, name: m.name, shortName: m.shortName || '', folder: m.folder || '', file: `${DATA_DIR}/${m.id}.sqlite`, rowCount: m.rowCount || 0, columnCount: m.columnCount || 0, updatedAt: m.updatedAt || '', mirrored: this.mirrored.has(m.id), waiting: waiting.get(m.id) || 0 }));
        // Tab-separated, the same file r/dataspatium.R reads; python/dataspatium.py uses the csv module.
        const clean = (v) => String(v === null || v === undefined ? '' : v).replace(/[\t\r\n]+/g, ' ');
        const lines = ['id\tname\tshortName\tfolder\tfile\trowCount\tcolumnCount\tupdatedAt\tmirrored\twaiting'];
        for (const m of index) lines.push([m.id, m.name, m.shortName, m.folder, m.file, m.rowCount, m.columnCount, m.updatedAt, m.mirrored ? 'TRUE' : 'FALSE', m.waiting].map(clean).join('\t'));
        await this.engine.writeFile(`${DATA_DIR}/index.tsv`, new TextEncoder().encode(lines.join('\n') + '\n').buffer);
        return index;
      }

      /** Mirror every dataset below the size limit, as the engine starts. */
      async mirrorAll() {
        const list = await datasets.list(); this.narrow = false;
        return this.mirror(list.filter((m) => (m.byteSize || 0) <= MIRROR_LIMIT).map((m) => m.id), { start: true });
      }
      /** The engine's name, as the button that starts it again has it. */ get called() { return 'Python'; }
      /** Take a dataset's file away from /data. @param {string} id */
      async unmirror(id) { await this.engine.unlink(`${DATA_DIR}/${id}.sqlite`); this.mirrored.delete(id); }

      /** Packages a piece of code imports, with the package index loaded first (the scan needs the lock's import names). */
      async referencedPackages(code, options = {}) {
        try { await catalog.load({ ask: options.ask }); } catch (err) { D.log('python-bridge', 'package index not available', err); }
        return catalog.referenced(code);
      }

      /** Dataset names referenced with dm_read("…") in a piece of code. */
      referencedNames(code) {
        const names = [];
        const re = /dm_(?:read(?:_edges|_nodes|_properties|_quantities)?|ifc)\(\s*(["'])([^"']+)\1/g;
        let m;
        while ((m = re.exec(code))) names.push(m[2]);
        return names;
      }

      resolveIds(names, list) {
        const ids = [];
        for (const n of names) {
          const lower = n.toLowerCase();
          // "Mapp/Namn" and "mapp/kortnamn" address a dataset through its folder.
          const qualified = (d) => ((d.folder ? d.folder + '/' : '') + d.name).toLowerCase();
          const qualifiedShort = (d) => (d.folder ? d.folder.toLowerCase() + '/' : '') + (d.shortName || '');
          const exact = list.find((d) => d.id === n || d.name === n || d.shortName === lower || qualified(d) === lower || qualifiedShort(d) === lower);
          const ci = list.filter((d) => d.name.toLowerCase() === lower);
          const prefix = list.filter((d) => d.name.toLowerCase().startsWith(lower));
          const hit = exact || (ci.length === 1 ? ci[0] : null) || (prefix.length === 1 ? prefix[0] : null);
          if (hit) ids.push(hit.id);
        }
        return ids;
      }

      /**
       * Fetch (after consent) and ship the wheels of the packages the code imports. A refusal or a network error
       * only leaves Python to report the missing module. matplotlib gets the Agg backend and the app's theme before
       * it is first used. With `ask: false` (a flow at start) only a consent already kept lets wheels be fetched, and a wheel
       * it may not fetch fails the command with that ConsentError before any code runs, so the flow's log says why.
       * @param {string[]} names package names from catalog.referenced() @param {{ask?: boolean, aside?: boolean}} [options] aside: a failure is always thrown (ensureAside)
       * @returns {Promise<string[]>} packages newly made available
       */
      async ensurePackages(names, options = {}) {
        if (!names.length) return [];
        let fetched = [];
        try {
          const res = await catalog.ensurePackages(names, { onProgress: (info) => this.emit('progress', info), ask: options.ask, why: options.why });
          if (res.assets.length) await this.engine.shipAssets(res.assets);
          fetched = res.packages;
        } catch (err) {
          D.log('python-bridge', err && err.name === 'ConsentError' ? 'packages not allowed' : 'packages failed', err);
          if (options.aside || (options.ask === false && err && err.name === 'ConsentError')) throw err;
          return fetched;
        }
        const closure = catalog.closure(names);
        // Wheels outside Pyodide's distribution (seaborn, plotly) are installed by their asset address, after their
        // dependencies from the distribution: a wheel given as an address does not pull those in by itself.
        const extras = closure.map((n) => catalog.info(n)).filter((e) => e && (e.url || e.asset)).sort((a, b) => (a.order || 0) - (b.order || 0));
        if (extras.length) {
          try {
            const deps = closure.filter((n) => { const e = catalog.info(n); return e && !e.url && !e.asset; });
            if (deps.length) await this.engine.loadPackages(deps);
            // One at a time, in order: IfcOpenShell's plug-ins link against the wheels installed before them.
            for (const e of extras) await this.engine.loadPackages([catalog.INDEX_URL + e.file]);
          } catch (err) { D.log('python', 'extra wheels failed', err); }
        }
        if (!this.mplReady && closure.includes('matplotlib')) {
          try {
            await this.engine.loadPackages(['matplotlib']);
            const r = await this.engine.run('_dataspatium._matplotlib_setup()');
            if (r.ok) this.mplReady = true; else D.log('python', 'matplotlib setup failed', r.error);
          } catch (err) { D.log('python', 'matplotlib setup failed', err); }
        }
        if (!this.plotlyReady && closure.includes('plotly')) {
          try {
            const r = await this.engine.run('_dataspatium._plotly_setup()');
            if (r.ok) this.plotlyReady = true; else D.log('python', 'plotly setup failed', r.error);
          } catch (err) { D.log('python', 'plotly setup failed', err); }
        }
        return fetched;
      }

      /**
       * Packages that a job goes on without: a no, no network or a run that may not ask stops nothing. What a person said no to, or could not be fetched, is
       * not asked for again before Python starts anew. @param {string[]} names @param {{ask?: boolean}} [options]
       */
      async ensureAside(names, options = {}) {
        if (!names.length || this.asideSettled) return;
        try { await this.ensurePackages(names, Object.assign({}, options, { aside: true })); this.asideSettled = true; } catch (err) { this.asideSettled = options.ask !== false; D.log('python-bridge', 'the change goes on without ' + names.join(', '), err); }
      }

      /** What a step's code has read beside the dataset it is given (data/code-origin). @param {string} code @returns {Promise<string[]>} */
      async stepRead(code) { const list = await datasets.list(); this.origin.note(code, this.resolveIds(this.referencedNames(code), list), list); return this.origin.step([...this.mirrored.keys()]); }

      /**
       * A code step in a recipe: run `def step(df): ...` on the dataset bytes (a SQLite file) and return the resulting
       * file. Used by data/code-steps; a Python error is thrown with its traceback. `ask: false`: a recipe replayed by a flow at
       * start, which asks for nothing (see run()).
       * @param {string} code @param {ArrayBuffer|Uint8Array} bytes @param {{limit?: number, name?: string, ask?: boolean, ai?: boolean}} [options] ai: an AI's step, after which the session counts as one it has run code in
       * @returns {Promise<{bytes: ArrayBuffer, rows: number, columns: string[], log: Array<{kind: string, text: string}>, read: string[]}>}
       */
      async runStep(code, bytes, options = {}) {
        await this.take(options); this.userCode = true; this.steps++; if (options.ai) this.aiRan = true;
        this.attend(options);
        try {
          await this.engine.mkdir('/data/step');
          await this.engine.writeFile('/data/step/in.sqlite', bytes); await codeOrigin.bringStep(this, code);
          await this.ensurePackages((await this.referencedPackages(code, options)), options);
          this.streams = [];
          const info = await this.engine.evalJson(`_dataspatium._run_step(${JSON.stringify(String(code))}, "/data/step/in.sqlite", "/data/step/out.sqlite", ${options.limit ? Number(options.limit) : 'None'}, ${JSON.stringify(String(options.name || ''))})`);
          const out = await this.engine.readFile('/data/step/out.sqlite');
          for (const p of ['/data/step/in.sqlite', '/data/step/out.sqlite']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          return { bytes: await turns.own(out), rows: Number(info && info.rows) || 0, columns: (info && info.columns) || [], log: this.streams.slice(), read: await this.stepRead(code) };
        } finally {
          this.streams = [];
          if (this.state === 'busy') this.setState('ready');
        }
      }

      /**
       * Run user code. Resolves with the console entries to display. `ask: false` (a flow at start): nothing is asked. Python's
       * start, the wheels the code needs and the wheels and addresses the code itself fetches come only from the cache or with a
       * consent already kept; a wheel it may not fetch ends the run with that refusal as its error. `frame`: the dataset chosen, which code
       * that uses `df` without making it gets as df (data/selected-frame). `commands`: code that somebody runs as code, which may ask for
       * the app's commands with dm_run (data/code-commands); any other code is refused them. `ai`: an AI started it.
       * @param {string} code @param {{ask?: boolean, commands?: boolean, ai?: boolean, frame?: {id: string, name: string}|null}} [options]
       * @returns {Promise<{entries: any[], ms: number}>}
       */
      async run(code, options = {}) {
        await this.take(options); const engine = this.engine;
        this.userCode = true;
        this.attend(options);
        const t0 = performance.now();
        const entries = [{ kind: 'input', text: code }];
        let installed = [];
        this.interrupted = false;
        this.streams = []; this.ai = !!options.ai; if (this.ai) this.aiRan = true; this.refused = [];
        const made = /** @type {any[]} */ ([]);
        const calls = options.commands ? codeCommands.session({ unattended: options.ask === false, ai: !!options.ai, who: options.who, after: () => this.aiRan, language: 'python', around: (run, writes) => this.lend(run, writes, made) }) : null;
        this.calls = calls;
        try {
          const list = await datasets.list();
          const ids = this.resolveIds(this.referencedNames(code), list);
          const found = ids.length; const frame = options.frame && selectedFrame.wants(code) ? options.frame : null;
          if (frame) ids.push(frame.id);
          await codeOrigin.bring(this, code, ids, found, list);
          installed = await this.ensurePackages((await this.referencedPackages(frame ? `${code}\ndm_read("")` : code, options)), options);
          if (frame && (await this.engine.evalJson(`_dataspatium._offer_df(${JSON.stringify(frame.id)}, globals())`)) === 'given') entries.push({ kind: 'meta', text: D.t('analysera.df.given', { name: frame.name }) });
          this.streams = [];
          const res = await this.engine.run(code);
          for (const s of this.streams) entries.push({ kind: s.kind, text: s.text });
          this.streams = [];
          if (res.ok) {
            if (res.value !== null && res.value !== undefined) entries.push({ kind: 'stdout', text: String(res.value) + '\n' });
          } else {
            const stopped = this.interrupted || /KeyboardInterrupt/.test(String(res.error));
            entries.push({ kind: 'error', text: stopped ? D.t('python.interrupted') : String(res.error) });
          }
        } catch (err) {
          for (const s of this.streams) entries.push({ kind: s.kind, text: s.text });
          this.streams = [];
          entries.push({ kind: 'error', text: this.interrupted ? D.t('python.interrupted') : cleanError(err) });
        } finally { if (calls) await calls.end(); if (this.calls === calls) this.calls = null; }
        if (this.engine !== engine) return { entries, ms: performance.now() - t0 }; // closed while the code ran: it left nothing
        if (installed.length) entries.splice(1, 0, { kind: 'packages', names: installed });
        try {
          for (const f of await this.collectPlots()) {
            if (f.plotly) { this.plotlyFigures.set(f.key, f.plotly); entries.push({ kind: 'plot', plotly: f.plotly, width: f.width, height: f.height, key: f.key }); }
            else entries.push({ kind: 'plot', svg: f.svg, png: f.png, width: f.width, height: f.height, key: f.key });
          }
        } catch (err) { D.log('python', 'plot collection failed', err); }
        for (const meta of made.concat(await this.collectOutputs())) entries.push({ kind: 'dataset', meta });
        const sets = await this.changesetEntries(this.ai || this.aiRan);
        entries.push(...sets, ...this.refused.map((name) => ({ kind: 'stderr', text: D.t('python.model.person', { name }) + '\n' })));
        if (!options.ai && (this.refused.length || sets.some((e) => e.kind === 'stderr'))) entries.push(codeCommands.restarts('python'));
        if (calls) entries.push(...calls.told());
        this.ai = false;
        if (this.state === 'busy') this.setState('ready');
        return { entries, ms: performance.now() - t0 };
      }

      /**
       * Open matplotlib figures as {key, svg, png (base64), width, height} and shown plotly figures as {key, plotly};
       * matplotlib figures stay in Python for export, plotly figures are exported by viz/plotly.
       */
      async collectPlots() {
        if (!this.engine || (!this.mplReady && !this.plotlyReady)) return [];
        // Part of the command that drew them: collecting does not end a refusal of the worker's internet questions.
        return (await this.engine.evalJson('_dataspatium._plot_collect()', { sameCommand: true })) || [];
      }

      /**
       * What code an AI started leaves is tried for approvals that it made, changed or tied (data/approval-guard), and refused with a word of it.
       * Import what the command left in /data/out and remove it from the virtual filesystem: SQLite files written by dm_write()
       * become datasets, IFC files written by dm_ifc_write() (with their .json sidecar: name, description, file) become model datasets.
       */
      async collectOutputs() {
        if (!this.engine) return [];
        const names = (await this.engine.listdir(OUT_DIR)).filter((n) => n.endsWith('.sqlite') || n.endsWith('.ifc'));
        const created = [];
        for (const name of names) {
          const path = `${OUT_DIR}/${name}`;
          try {
            const bytes = await this.engine.readFile(path);
            if (name.endsWith('.ifc')) {
              let info = {};
              try { info = JSON.parse(new TextDecoder().decode(await this.engine.readFile(path + '.json'))) || {}; } catch (_err) { info = {}; }
              if (this.ai || this.aiRan) { const guard = await D.ensure(['draw'], () => D.require('data/approval-guard')); try { await guard.made(bytes, [info.from, ...this.mirrored.keys()]); } catch (err) { this.refused.push(String(info.name || name)); throw err; } }
              const meta = await D.ensure(['model'], () => D.require('data/model').createIfcDataset({ name: String(info.name || name.replace(/\.ifc$/, '')), fileName: String(info.file || name), bytes, description: String(info.description || ''), source: { kind: 'python', from: info.from || null } }));
              created.push(await datasets.tieTo(meta.id, this.origin.wrote([...this.mirrored.keys()])));
              try { await this.engine.unlink(path + '.json'); } catch (_err) { /* ignore */ }
            } else {
              const meta = await datasets.importBytes(bytes);
              if ((this.ai || this.aiRan) && !(await D.ensure(['draw'], () => D.require('data/approval-guard').stays(meta, [...this.mirrored.keys()])))) this.refused.push(meta.name); else created.push(await datasets.tieTo(meta.id, this.origin.wrote([...this.mirrored.keys()])));
            }
          } catch (err) { D.log('python', 'import from Python failed', err); }
          try { await this.engine.unlink(path); } catch (_err) { /* ignore */ }
        }
        return created;
      }

      /**
       * The change sets a run left, as what it gave. The steps of code an AI started are the AI's own: a change set that approves or signs
       * is the person's to make (ai/person-only), so it is told of and not taken. @param {boolean} ai @returns {Promise<any[]>}
       */
      async changesetEntries(ai) {
        const out = [];
        for (const changeset of await this.collectChangesets()) {
          const only = ai ? await D.ensure(['model-new'], () => D.require('ai/person-only')) : null;
          const no = only && await only.check(changeset.dataset, only.stepsIn(changeset.steps));
          out.push(no ? { kind: 'stderr', text: D.t('python.changeset.person', { name: changeset.name }) + '\n' } : { kind: 'changeset', changeset });
        }
        return out;
      }

      /**
       * The change sets that dm_changeset().preview() left in /data/out (*.changeset.json), read and removed: each names its
       * dataset and holds its steps as {tool, args}. They are not applied here; Analysera hands them to the model's AI panel,
       * whose checks (ai/write-tools) take them step by step (fas 1 c, B-113).
       * @returns {Promise<Array<{dataset: string, name: string, steps: Array<{tool: string, args: Record<string, any>}>}>>}
       */
      async collectChangesets() {
        if (!this.engine) return [];
        let names = [];
        try { names = (await this.engine.listdir(OUT_DIR)).filter((n) => n.endsWith('.changeset.json')).sort(); } catch (_err) { return []; }
        const out = [];
        for (const name of names) {
          const path = `${OUT_DIR}/${name}`;
          try {
            const bytes = await this.engine.readFile(path);
            if (bytes.byteLength > CHANGESET_BYTES) throw new Error('too large');
            const cs = JSON.parse(new TextDecoder().decode(bytes));
            const steps = cs && Array.isArray(cs.steps) ? cs.steps : null;
            if (!cs || typeof cs.dataset !== 'string' || !cs.dataset || !steps || !steps.length || steps.length > CHANGESET_STEPS) throw new Error('not a change set');
            if (!steps.every((st) => st && typeof st.tool === 'string' && st.args && typeof st.args === 'object' && !Array.isArray(st.args))) throw new Error('not a change set');
            out.push({ dataset: cs.dataset, name: String(cs.name || cs.dataset), steps: steps.map((st) => ({ tool: st.tool, args: st.args })) });
          } catch (err) { D.log('python', 'change set from Python refused', err); }
          try { await this.engine.unlink(path); } catch (_err) { /* ignore */ }
        }
        return out;
      }

      /**
       * One of the model tools of Analysera on a model dataset (python/dataspatium.py `_ifc_tool`): Python is given the model's IFC file
       * alone, as large as the one a change takes (data/model-size, P-2142), IfcOpenShell is fetched after consent, and the result comes
       * back as a table, read a piece at a time from a file, since every element can have a row for each requirement.
       * @param {string} datasetId @param {string} tool validate | ids | structure | psets | select | elements | geometry
       * @param {Record<string, any>} [params] @param {{signal?: AbortSignal, onProgress?: (info: {done: number, total: number}) => void}} [options]
       *   signal stops it (`endJob`), with an AbortError; onProgress is told of the instances tried by the schema check
       * @returns {Promise<{columns: Array<{name: string, type: string}>, rows: any[][], total: number}>}
       */
      async ifcTool(datasetId, tool, params = {}, options = {}) {
        const given = await D.require('data/model').forPython((await datasets.ensureOpen(datasetId)).engine);
        let mine = false;
        try {
          return await this.stoppable(options.signal, async () => {
            mine = true; this.telling = options.onProgress || null;
            await this.give(MODEL, given);
            await this.ensurePackages(['ifcopenshell'].concat(tool === 'ids' ? ['ifctester'] : []).concat(params.express ? ['pytest'] : []));
            this.streams = [];
            const res = await this.engine.evalJson(`_dataspatium._ifc_tool("${MODEL}", ${JSON.stringify(String(tool))}, ${JSON.stringify(JSON.stringify(params))}, "/data/step/tool.json")`);
            const found = await this.engine.readFile('/data/step/tool.json'); await this.engine.unlink('/data/step/tool.json');
            return Object.assign(res, { rows: await rowsOf(found) });
          });
        } finally {
          if (mine) { this.telling = null; if (this.engine && this.engine.settle) this.engine.settle(); }
        }
      }

      /**
       * A model job (`ifcJob`) that `signal` stops, with an AbortError: only the job itself, not another that it stands in line behind.
       * @param {AbortSignal|undefined} signal @param {() => Promise<any>} fn
       */
      async stoppable(signal, fn) {
        if (!signal) return this.ifcJob(fn);
        const go = () => { if (signal.aborted) throw Object.assign(new Error(D.t('python.interrupted')), { name: 'AbortError' }); };
        const stop = () => { this.endJob(); };
        try {
          go();
          return await this.ifcJob(async () => { go(); signal.addEventListener('abort', stop); return fn(); });
        } catch (err) { go(); throw err; } finally { signal.removeEventListener('abort', stop); }
      }

      /**
       * Ends the job under way: interrupted where the page can (the session stays), else with its session, which starts anew with the
       * next command, since a worker that calculates hears nothing.
       */
      endJob() {
        if (this.state !== 'busy' || this.interrupt()) return;
        this.letGo();
      }
      /** The session goes with its memory; the next command starts a new one. */
      letGo() {
        const engine = this.engine; this.forget(); this.engine = null; this.error = null; this.streams = []; this.setState('idle');
        if (engine) engine.close().catch((err) => D.log('python', 'close', err));
      }
      /** Ends a session that was started ahead and that nobody has used. @returns {boolean} false while it is starting or at work, so that it is tried again */
      endUnused() {
        if (!this.unused) return true; if (this.state !== 'ready' || this.waiting) return !['starting', 'busy', 'ready'].includes(this.state);
        this.letGo(); return true;
      }

      /**
       * The recipe step "Python på modellen": `def step(model): ...` on the model kept in a dataset file; the changed model
       * comes back as IFC bytes with counts for the log (data/ifc-ops). `ask: false`: replayed by a flow at start (see run()).
       * @param {string} code @param {any} bytes the model as `give` takes it @param {{name?: string, ask?: boolean, ai?: boolean}} [options] ai: as for runStep
       * @returns {Promise<{bytes: Uint8Array, info: any, log: Array<{kind: string, text: string}>}>}
       */
      async runIfcStep(code, bytes, options = {}) {
        return this.ifcJob(async () => {
          this.steps++; if (options.ai) this.aiRan = true; await this.give(MODEL, bytes); await codeOrigin.bringStep(this, code);
          await this.ensurePackages((await this.referencedPackages(code, options)).concat(['ifcopenshell']), options);
          this.streams = [];
          const info = await this.engine.evalJson(`_dataspatium._ifc_step(${JSON.stringify(String(code))}, "/data/step/model.in", "/data/step/model-out.ifc", ${JSON.stringify(String(options.name || ''))})`);
          return Object.assign(await this.takeIfc('/data/step/model-out.ifc', info, [MODEL, MODEL + '.json', '/data/step/step-in.ifc']), { read: await this.stepRead(code) });
        }, options);
      }

      /**
       * The recipe step "Skriv tabell till modellen": a table dataset's values into the model (dm_ifc_set).
       * @param {any} bytes the model as `give` takes it @param {ArrayBuffer|Uint8Array} tableBytes @param {string} key
       * @param {{ask?: boolean}} [options] `ask: false`: replayed by a flow at start (see run())
       */
      async runIfcApply(bytes, tableBytes, key, options = {}) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          await this.engine.writeFile('/data/step/table.sqlite', tableBytes);
          await this.ensurePackages(['ifcopenshell'], options);
          this.streams = [];
          const info = await this.engine.evalJson(`_dataspatium._ifc_apply("/data/step/model.in", "/data/step/table.sqlite", ${JSON.stringify(String(key || 'guid'))}, "/data/step/model-out.ifc")`);
          return this.takeIfc('/data/step/model-out.ifc', info, [MODEL, MODEL + '.json', '/data/step/table.sqlite', '/data/step/apply-in.ifc']);
        }, options);
      }

      /**
       * The recipe step "AI-ändring" and its preview: a change set (the operations of ai/write-tools, JSON) on the model kept in a
       * dataset file; the written IFC comes back with the wheel's report (created with refs, changed, deleted, findings, errors).
       * `express` also runs the schema's EXPRESS rules (at approval; pytest is fetched for them as a component) and `ids` tries the
       * candidate against an IDS file given as its name and text (ifctester), both reported by the wheel (`express`, `ids`).
       * @param {any[]} changes @param {any} bytes the model as `give` takes it
       * @param {{name?: string, express?: boolean, ids?: {name: string, text: string}|null, ask?: boolean, changesetId?: string|null, written?: {core: string|null, named: any[]|null, kept?: number}|null, keep?: boolean|'open'}} [options]
       *   `part`: the report also tells what the change reached, for the tables (data/model-part); `keep`: the model stays open for the next change, with 'open' (an approval) only when it was open before; `ask: false`: replayed by a flow at start (see run()); `changesetId`: the change set's id, from which the core derives the
       *   GlobalIds its steps make (ifc-model-ops 1.2.0); `written`: a replay, with what the steps named when they were first applied
       *   (1.82.0; data/ifc-ops toldOf)
       *   `first`: answered once the file is written and what the picture is drawn by is told, with nothing of it tried (`info.begun`); the answer's `rest` gives the report (B-437). `topology: false`: left out of the report;
       *   `sum`: the SHA-256 of the file given, when it is known
       * @returns {Promise<{bytes: Uint8Array, info: any, log: Array<{kind: string, text: string}>, rest?: (() => Promise<any|null>)|null, sums?: {was: string, now: string|Promise<string>}}>} sums: of the file given and of the one made;
       *   rest: the wheel's whole report, null when another change or job came before it
       */
      async runIfcChangeset(changes, bytes, options = {}) {
        this.again = null; const sized = bytes && bytes.ifc ? bytes.ifc.byteLength : 0;  // before the bytes are handed over
        return this.ifcJob(async () => {
          const wheel = /** @type {Record<string, any>} */ ({ pieces: true }); const keep = options.keep === 'open' ? !!this.modelsOpen : !!options.keep;
          await this.dropBegun(); if (keep) await this.followed(bytes, wheel, options.sum || '');
          await this.give(MODEL, bytes);
          // Beside a large model the IDS checker is there before the model is opened: once Python's memory has passed 2 GB, Pyodide may leave a package out without a word (P-2087).
          const large = sized > 50e6;
          const idsPath = options.ids && options.ids.text ? '/data/ids/' + String(options.ids.name || 'krav.ids').replace(/[^\w.-]+/g, '_') : '';
          if (idsPath) { await this.engine.mkdir('/data/ids'); await this.engine.writeFile(idsPath, new TextEncoder().encode(String(options.ids.text))); wheel.ids = idsPath; }
          if (options.express) wheel.express = true;
          if (keep) { wheel.keep = true; this.modelsOpen = true; }
          if (options.part) wheel.part = true;
          if (options.shape) wheel.shape = true;
          if (options.topology === false) wheel.topology = false;
          if (options.changesetId) wheel.changeset_id = String(options.changesetId).slice(0, 200);
          if (options.written) wheel.written = options.written;
          // The libraries the steps name (append_type, update_type; data/type-library): each an IFC file, by its key.
          const libPaths = [];
          if ((options.libraries || []).length) wheel.libraries = await this.giveLibraries(options.libraries, libPaths);
          await consent.during(async () => { await this.ensurePackages(changesetPackages(changes).concat(options.express ? ['pytest'] : [], idsPath || large ? ['ifctester'] : []), options.express ? Object.assign({ why: D.t('consent.why.express') }, options) : options); await this.ensureAside(asidePackages(changes), options); });
          this.streams = [];
          const info = await this.engine.evalJson(`_dataspatium.${options.first ? '_ifc_changeset_first' : '_ifc_changeset'}("/data/step/model.in", ${JSON.stringify(JSON.stringify(changes))}, "/data/step/model-out.ifc", ${JSON.stringify(JSON.stringify(wheel))})`);
          const files = [MODEL, MODEL + '.json', '/data/step/changeset-in.ifc'].concat(idsPath ? [idsPath] : [], libPaths); const begun = info && info.begun ? String(info.begun) : '';
          const readLater = async (/** @type {any} */ told) => { if (options.keep === true && sized && told && told.kept && told.kept.left === 0 && await this.engine.evalJson(`_dataspatium._ifc_open_later(${JSON.stringify(MODEL)})`)) this.openAgain(options.wanted); };
          // The new file is put together out of the one it was, which readLater may take away.
          const out = /** @type {any} */ (await this.takeIfc('/data/step/model-out.ifc', Object.assign({ name: options.name || '' }, info || {}), []));
          await readLater(info); if (!begun) for (const p of files) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          const token = begun || keep && info && info.kept && info.kept.token;
          const sum = token || info && info.shape && info.shape.ids ? digest.sha256Hex(await turns.copy(out.bytes), { given: true }).catch(() => '') : '';
          this.made = token && !begun ? { token, sum } : null; out.sums = { was: wheel.sum || '', now: sum }; out.rest = null;
          if (begun) {
            this.begun = { token: begun, files };
            // Behind the next change, which the person waits for: when that one has come, this one's checks are of nothing that is shown.
            const mine = () => !!this.begun && this.begun.token === begun;
            out.rest = () => this.ifcJob(async () => {
              const told = await this.engine.evalJson(`_dataspatium._ifc_changeset_rest(${JSON.stringify(begun)})`);
              if (told) await readLater(told);
              await this.dropBegun();
              if (told && keep && told.kept && told.kept.token) this.made = { token: told.kept.token, sum };
              return told ? Object.assign({ name: options.name || '' }, told) : null;
            }, { models: true, ask: false, behind: mine }).catch((/** @type {any} */ err) => { if (err && err.name === 'AbortError') return null; throw err; });
          }
          return out;
        }, Object.assign({ models: true }, options));
      }

      /** The files of a change whose checks are done, or not wanted any longer. */
      async dropBegun() { const { begun } = this; this.begun = null; for (const p of begun ? begun.files : []) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } } }

      /**
       * Which file a change is made in, for the model that Python keeps open (P-3166): its sum, and the token of the last change when the file is
       * the very one that change gave, which is so when it was approved. The wheel makes a token of its own for each change, and a sum is of the
       * file's bytes, so that neither can mean another file later. @param {any} given what `give` takes @param {Record<string, any>} wheel @param {string} [sum] its SHA-256, when it is known
       */
      async followed(given, wheel, sum = '') {
        const made = this.made; this.made = null;
        if (!given || !given.ifc) return;
        wheel.sum = sum || await digest.sha256Hex(given.ifc);
        if (made && await made.sum === wheel.sum) wheel.follows = made.token;
      }

      /**
       * The model that a preview changed and could not take back is read once more while nobody waits, so that the next change of the same file finds
       * it open (P-2940): reading takes longer than most steps. Whatever comes before it takes its place.
       * @param {() => boolean} [open] false when nobody has the model open any longer, and it is not read
       */
      openAgain(open = () => true) {
        const mine = this.again = {}; const wanted = () => this.again === mine && this.modelsOpen && !this.waiting && open();
        this.opened = new Promise((resolve) => setTimeout(resolve, 200)).then(() => this.ifcJob(() => this.engine.evalJson('_dataspatium._ifc_open_again()'), { ask: false, behind: wanted }))
          .catch((err) => { if (err && err.name !== 'AbortError') D.log('python', 'the model could not be read again', err); return false; });
      }

      /**
       * The schema's rules on every instance of the model that Python keeps open, in slices of a fifth of a second behind everything else, each once
       * Python has been left alone for a while (the wheel's `_ifc_rules_later`; P-3166). A new run takes the place of the one before, and goes on
       * where it was as long as the model is the same.
       * @param {{token: string|null, changed: boolean, file: (() => Promise<any>)|null, wanted: () => boolean}} o `token` the approved change's, `changed` that a change is
       *   to be answered for, and `file` gives the model to read when Python has let go of it on the way; without it the run then ends
       * @returns {Promise<any|null>} the wheel's answer when all is tried, null when it could not be
       */
      async rulesBehind(o) {
        const mine = this.rules = {}; const on = () => this.rules === mine && o.wanted(); let token = o.token; let file = o.file;
        for (;;) {
          while (on() && performance.now() - this.used < this.rulesRest) await new Promise((resolve) => setTimeout(resolve, Math.min(250, this.rulesRest)));
          if (!on() || !['ready', 'busy'].includes(this.state)) return null;
          const got = await this.ifcJob(() => this.engine.evalJson(`_dataspatium._ifc_rules_later(${token ? JSON.stringify(token) : 'None'}, 0.2, ${o.changed ? 'True' : 'False'})`), { ask: false, behind: on });
          if (got.done) return got;
          if (!got.gone) continue;
          if (!file) return null;
          const bytes = await file(); file = null; token = null;
          await this.ifcJob(async () => {
            await this.ensurePackages(['ifcopenshell'], { ask: false }); await this.give(MODEL, bytes);
            try { this.modelsOpen = true; await this.engine.evalJson('_dataspatium._ifc_topology_open("/data/step/model.in")'); } finally {
              for (const p of [MODEL, MODEL + '.json', '/data/step/topology-in.ifc']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
            }
          }, { ask: false, behind: on });
        }
      }

      /**
       * What old change sets named, read from the model they were made in, one list per change set (the wheel's `_ifc_named_file`).
       * @param {any} bytes the model as `give` takes it @param {any[][]} changesets @param {{ask?: boolean}} [options]
       * @returns {Promise<any[][]>}
       */
      async runIfcNamed(bytes, changesets, options = {}) {
        return this.ifcJob(async () => {
          const path = '/data/step/named.in';
          await this.give(path, bytes);
          await this.ensurePackages(['ifcopenshell'], options);
          try { return await this.engine.evalJson(`_dataspatium._ifc_named_file(${JSON.stringify(path)}, ${JSON.stringify(JSON.stringify(changesets))})`); }
          finally { for (const p of [path, path + '.json']) await this.engine.unlink(p).catch(() => {}); }
        }, options);
      }

      /**
       * What changed from a model's base version to its current file, in Dataregium's change proposal form (decision F123 a; the
       * wheel's `_ifc_proposal_files`): `changes`, `truncated`, `instances` and `unexpressed` (created, deleted, relations, geometry).
       * Both are IFC files, not dataset files. Read-only: nothing is written back, and the engine gets copies, since it takes over
       * what it is given and the caller may compare the same base again.
       * @param {ArrayBuffer|Uint8Array} baseBytes the base version as the server keeps it @param {ArrayBuffer|Uint8Array} modelBytes the model's file now
       * @param {{signal?: AbortSignal, onProgress?: (info: {done: number, total: number}) => void}} [options] as for runIfcRead
       * @returns {Promise<{changes: any[], truncated: boolean, instances: number, unexpressed: {created: number, deleted: number, relations: number, geometry: number}}>}
       */
      async runIfcProposal(baseBytes, modelBytes, options = {}) {
        return this.stoppable(options.signal, async () => {
          this.telling = options.onProgress || null;
          const paths = ['/data/step/proposal-base.ifc', '/data/step/proposal-model.ifc'];
          await this.engine.writeFile(paths[0], await turns.copy(baseBytes));
          await this.engine.writeFile(paths[1], await turns.copy(modelBytes));
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson(`_dataspatium._ifc_proposal_files("${paths[0]}", "${paths[1]}")`);
          } finally {
            this.telling = null;
            for (const p of paths) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * The basic requirements of the model kept in a dataset file (the card Grunduppgifter; the wheel's `_ifc_basics_file`): the
       * header, the coordinate system, names, room numbers, the naming of one's own sets and units in values. Read-only.
       * @param {any} bytes the model as `give` takes it
       * @returns {Promise<any>}
       */
      async runIfcBasics(bytes) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson('_dataspatium._ifc_basics_file("/data/step/model.in", "/data/step/basics.json")');
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/basics-in.ifc', '/data/step/basics.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /** Libraries of types put where the wheel opens them (`_ifc_libraries`), each an IFC file; their paths go in `paths`, to be removed after. @param {any[]} libraries @param {string[]} paths */
      async giveLibraries(libraries, paths) {
        const out = /** @type {Record<string, any>} */ ({});
        for (const [i, lib] of libraries.entries()) {
          const path = `/data/step/library-${i}.in`; await this.engine.writeFile(path, lib.bytes);
          paths.push(path, `/data/step/library-${i}.ifc`);  // the wheel's copy of its IFC file
          out[String(lib.key)] = { path, name: lib.name || null, uri: lib.uri || null, version: lib.version || null, date: lib.date || null, terms: lib.terms || null };
        }
        return out;
      }

      /**
       * What making a type as its library's is would do (P-2640; the wheel's `_ifc_library_update_file`): the core's facts, or {refused, step?}.
       * Read-only. @param {any} bytes the model as `give` takes it @param {{id: number|string, library: string, steps: any[]}} given
       * @param {any[]} libraries data/type-library forChanges' @returns {Promise<any>}
       */
      async runIfcLibraryUpdate(bytes, given, libraries) {
        return this.ifcJob(async () => {
          const paths = /** @type {string[]} */ ([]);
          await this.give(MODEL, bytes);
          try {
            const all = Object.assign({}, given, { libraries: await this.giveLibraries(libraries, paths) });
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson(`_dataspatium._ifc_library_update_file("/data/step/model.in", ${JSON.stringify(JSON.stringify(all))}, "/data/step/update.json")`);
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/update-in.ifc', '/data/step/update.json', ...paths]) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * What making a type of parts like one of its occurrences would do (P-2636; the wheel's `_ifc_type_follow_file`): the core's facts, or
       * {refused, step?}; with ask 'origin' what moving its origin would do (P-2707); with fill that of a door or window type divided into parts, or drawn as one again. Read-only. @param {any} bytes the model as `give` takes it
       * @param {{id: number|string, steps: any[], type?: number|string|null, fill?: boolean, ask?: string, share?: number[], x_axis?: number[]|null}} given @returns {Promise<any>}
       */
      async runIfcTypeFollow(bytes, given) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson(`_dataspatium._ifc_type_follow_file("/data/step/model.in", ${JSON.stringify(JSON.stringify(given))}, "/data/step/follow.json")`);
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/follow-in.ifc', '/data/step/follow.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * The phases and statuses of the model kept in a dataset file (the panel Faser in Bearbeta; the wheel's `_ifc_phases_file`,
       * the core's phase_facts): {schedules, phases, elements}. Read-only.
       * @param {any} bytes the model as `give` takes it @returns {Promise<any>}
       */
      async runIfcPhases(bytes) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson('_dataspatium._ifc_phases_file("/data/step/model.in", "/data/step/phases.json")');
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/phases-in.ifc', '/data/step/phases.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * What the rule library measures in the model kept in a dataset file (the card Regler med paragraf; the wheel's
       * `_ifc_rule_measures_file`): ramp flights' slopes and clear widths, doors' widths and heights. Read-only.
       * @param {any} bytes the model as `give` takes it
       * @returns {Promise<any>}
       */
      async runIfcRuleMeasures(bytes) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson('_dataspatium._ifc_rule_measures_file("/data/step/model.in", "/data/step/rules.json")');
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/rules-in.ifc', '/data/step/rules.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * The building's topology (decision F46 a) of the model kept in a dataset file: per storey the rooms the walls enclose, which
       * rooms border which, the external walls with the façade they face and the open wall ends (the wheel's `_ifc_topology_file`).
       * Read-only: nothing is written back.
       * @param {any} bytes the model as `give` takes it
       * @returns {Promise<any[]>} one entry per storey
       */
      async runIfcTopology(bytes, options = {}) {
        return this.ifcJob(async () => {
          // A figure that nobody asked for by a button never asks for packages: without a yes already given this fails before the model is handed over.
          if (options.ask === false) await this.ensurePackages(['ifcopenshell'], { ask: false });
          await this.give(MODEL, bytes);
          try {
            if (options.ask !== false) await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson('_dataspatium._ifc_topology_file("/data/step/model.in", "/data/step/topology.json")');
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/topology-in.ifc', '/data/step/topology.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * The same behind everything else (`behind`): the model is opened as one job, and then each storey is read as a job of its own. The open
       * model is the one a preview keeps (P-2312), so that opening it is work the person's next preview does not have to do again.
       * @param {any} bytes the model as `give` takes it @param {() => boolean} wanted false once the answer is of no use
       * @returns {Promise<any[]|null>} null when the model was let go for another job on the way
       */
      async runIfcTopologyBehind(bytes, wanted) {
        const job = (/** @type {() => Promise<any>} */ fn) => this.ifcJob(fn, { ask: false, behind: wanted });
        const open = await job(async () => {
          await this.ensurePackages(['ifcopenshell'], { ask: false }); await this.give(MODEL, bytes);
          try { this.modelsOpen = true; return await this.engine.evalJson('_dataspatium._ifc_topology_open("/data/step/model.in")'); } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/topology-in.ifc']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
        const out = []; let walls = 0;
        for (const storey of open.storeys) {
          const part = await job(() => this.engine.evalJson(`_dataspatium._ifc_topology_storey(${JSON.stringify(JSON.stringify(open.key))}, ${Number(storey)})`));
          if (!part) return null;
          for (const x of part) walls += x.walls + x.lines;
          if (walls > open.most) throw new Error(`the topology reads at most ${open.most} walls`);
          out.push(...part);
        }
        return out.sort((a, b) => a.elevation - b.elevation);
      }

      /**
       * Something read of the model in Python, which keeps it open for the change that often comes next (the wheel's `_ifc_reading`): opening a large one takes most of the time.
       * @param {any} bytes the model as `give` takes it @param {(how: string) => string} call the wheel's function, given what is known of the file as a Python text @param {string[]} files what it leaves
       * @param {{sum?: string, ask?: boolean, behind?: () => boolean}} [options] the file's SHA-256, when it is known
       * @returns {Promise<any>}
       */
      async readOpen(bytes, call, files, options = {}) {
        return this.ifcJob(async () => {
          const wheel = {}; await this.dropBegun();
          try {
            await this.ensurePackages(['ifcopenshell'], options);
            await this.followed(bytes, wheel, options.sum || ''); await this.give(MODEL, bytes);
            this.streams = []; this.modelsOpen = true;
            return await this.engine.evalJson(call(JSON.stringify(JSON.stringify(wheel))));
          } finally {
            for (const p of [MODEL, MODEL + '.json'].concat(files)) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        }, Object.assign({ models: true }, options));
      }
      /** The model opened before it is changed, while nobody waits for Python. @param {any} bytes @param {{sum: string, behind: () => boolean}} options @returns {Promise<any>} */
      async openAhead(bytes, options) { return this.readOpen(bytes, (how) => `_dataspatium._ifc_open_ahead("/data/step/model.in", ${how})`, [], Object.assign({ ask: false }, options)); }

      /**
       * The measures edit_element reads of elements of the model kept in a dataset file, for the read tool get_parameters (the
       * wheel's `_ifc_parameters_file`). Read-only: nothing is written back.
       * @param {any} bytes the model as `give` takes it @param {Array<number|string>} ids STEP ids or GlobalIds
       * @returns {Promise<any[]>} one entry per id
       */
      async runIfcParameters(bytes, ids, options = {}) {
        return this.readOpen(bytes, (/** @type {string} */ how) => `_dataspatium._ifc_parameters_file("/data/step/model.in", ${JSON.stringify(JSON.stringify(ids))}, "/data/step/parameters.json", ${how})`, ['/data/step/parameters-in.ifc', '/data/step/parameters.json'], options);
      }

      /**
       * What it takes to make elements of the model kept in a dataset file anew in another model, and the model's storeys (P-433; the
       * wheel's `_ifc_copy_file`, for data/model-copy). Read-only.
       * @param {any} bytes the model as `give` takes it @param {Array<number|string>} ids STEP ids or GlobalIds
       * @returns {Promise<{schema: string, storeys: any[], elements: any[]}>}
       */
      async runIfcCopy(bytes, ids) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson(`_dataspatium._ifc_copy_file("/data/step/model.in", ${JSON.stringify(JSON.stringify(ids))}, "/data/step/copy.json")`);
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/copy-in.ifc', '/data/step/copy.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * What the inspector's Ändra needs of one element of the model kept in a dataset file (phase 3 a; the wheel's `_ifc_edit_file`):
       * its parameters, the types it may take and its class's property set templates. Read-only: nothing is written back.
       * @param {any} bytes the model as `give` takes it @param {number|string} id a STEP id or a GlobalId
       * @returns {Promise<any>}
       */
      async runIfcEdit(bytes, id, options = {}) {
        return this.readOpen(bytes, (/** @type {string} */ how) => `_dataspatium._ifc_edit_file("/data/step/model.in", ${JSON.stringify(typeof id === 'number' ? id : String(id))}, "/data/step/edit.json", ${how})`, ['/data/step/edit-in.ifc', '/data/step/edit.json'], options);
      }

      /**
       * The property set templates of several elements, from one reading of the model (P-1408; the wheel's `_ifc_templates_file`).
       * @param {any} bytes the model as `give` takes it @param {number[]} ids STEP ids @returns {Promise<any[][]>} per id, in order
       */
      async runIfcTemplates(bytes, ids, options = {}) {
        return this.readOpen(bytes, (/** @type {string} */ how) => `_dataspatium._ifc_templates_file("/data/step/model.in", ${JSON.stringify(JSON.stringify(ids))}, "/data/step/templates.json", ${how})`, ['/data/step/templates-in.ifc', '/data/step/templates.json'], options);
      }

      /**
       * The IFC classes of a schema for a thing named in English words (decision B-57.2; the wheel's `_ifc_class_search` on
       * IfcOpenShell's documentation of the schema). No model is read.
       * @param {string} schema the model's schema, such as IFC4 @param {string} query @param {number} [limit]
       * @returns {Promise<any[]>} the hits, best first
       */
      async runIfcClassSearch(schema, query, limit = 12) {
        return this.ifcJob(async () => {
          await this.ensurePackages(['ifcopenshell']);
          this.streams = [];
          return await this.engine.evalJson(`__import__("json").dumps(_dataspatium._ifc_class_search(${JSON.stringify(String(schema))}, ${JSON.stringify(String(query))}, ${Number(limit) || 12}), ensure_ascii=False)`);
        });
      }

      /**
       * The standard's property and quantity sets of a schema with their properties' data types and lists of values (the wheel's `_ifc_template_table` on
       * IfcOpenShell's templates; data/ids-lint). No model is read.
       * @param {string} schema IFC2X3, IFC4 or IFC4X3_ADD2 @returns {Promise<Record<string, Record<string, string[]|{types: string[], values: string[]}>>>}
       */
      async runIfcTemplateTable(schema) {
        return this.ifcJob(async () => {
          await this.ensurePackages(['ifcopenshell']);
          this.streams = [];
          return await this.engine.evalJson(`__import__("json").dumps(_dataspatium._ifc_template_table(${JSON.stringify(String(schema))}))`);
        });
      }

      /**
       * A file against the schema files a person chose (the wheel's `_xsd_check` on xmlschema; data/xplan-schema). No address in them is fetched.
       * @param {Uint8Array} bytes handed over @param {Array<{path: string, bytes: Uint8Array}>} files their places in the folder, none of which leads out of it @param {number} limit
       * @returns {Promise<any>}
       */
      async runXsd(bytes, files, limit) {
        return this.ifcJob(async () => {
          await this.ensurePackages(['xmlschema']);
          await this.engine.writeFile('/data/step/xsd.xml', bytes); const made = new Set();
          try {
            for (const f of files) { const at = '/data/xsd/' + f.path; const dir = at.slice(0, at.lastIndexOf('/')); if (!made.has(dir)) { await this.engine.mkdir(dir); made.add(dir); } await this.engine.writeFile(at, f.bytes.slice()); }
            return await this.engine.evalJson(`__import__("json").dumps(_dataspatium._xsd_check("/data/step/xsd.xml", "/data/xsd", ${Number(limit) || 500}), ensure_ascii=False)`);
          } finally { await this.engine.evalJson('__import__("json").dumps([__import__("shutil").rmtree("/data/xsd", True), __import__("os").path.exists("/data/step/xsd.xml") and __import__("os").remove("/data/step/xsd.xml")])').catch(() => {}); }
        });
      }

      /**
       * The standard's sets that go on each class with their properties, data types and releases (the wheel's `_ifc_class_sets`;
       * data/requirement-sheet). No model is read.
       * @param {string[]} classes as IfcDoor or IfcCovering.CEILING
       * @returns {Promise<Record<string, Record<string, Record<string, {types: string[], versions: string[]}>>>>}
       */
      async runIfcClassSets(classes) {
        return this.ifcJob(async () => {
          await this.ensurePackages(['ifcopenshell']);
          this.streams = [];
          return await this.engine.evalJson(`__import__("json").dumps(_dataspatium._ifc_class_sets(__import__("json").loads(${JSON.stringify(JSON.stringify(classes.map(String)))})))`);
        });
      }

      /**
       * One of the core's reads by its name (the wheel's `_ifc_read_files`; the commands find_elements, read_element, list_rooms,
       * suspect_classes, read_library_information and compare_versions). @param {string} name @param {any[]} models as `give` takes them @param {any} args
       * @param {{signal?: AbortSignal, onProgress?: (info: {done: number, total: number}) => void}} [options] signal stops it, with an AbortError; onProgress is told of the elements compare_versions has read
       * @returns {Promise<any>}
       */
      async runIfcRead(name, models, args, options = {}) {
        return this.stoppable(options.signal, async () => {
          this.telling = options.onProgress || null;
          const paths = models.map((_m, i) => `/data/step/read-${i}.in`);
          try {
            for (let i = 0; i < models.length; i++) await this.give(paths[i], models[i]);
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson(`_dataspatium._ifc_read_files(${JSON.stringify(name)}, ${JSON.stringify(paths)}, __import__("json").loads(${JSON.stringify(JSON.stringify(args || {}))}))`);
          } finally {
            this.telling = null;
            for (const p of paths) for (const q of [p, p + '.json', p + '.ifc']) { try { await this.engine.unlink(q); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * The class report of the model kept in a dataset file (decision B-57.2; the wheel's `_ifc_class_report_file`): proxies,
       * USERDEFINED without a name, untyped elements, type and occurrence conflicts and elements outside the spatial structure.
       * @param {any} bytes the model as `give` takes it
       * @returns {Promise<any>}
       */
      async runIfcNativeReport(bytes) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson('_dataspatium._ifc_native_report_file("/data/step/model.in", "/data/step/native.json")');
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/native-in.ifc', '/data/step/native.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }
      async runIfcClassReport(bytes) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            return await this.engine.evalJson('_dataspatium._ifc_class_report_file("/data/step/model.in", "/data/step/classes.json")');
          } finally {
            for (const p of [MODEL, MODEL + '.json', '/data/step/classes-in.ifc', '/data/step/classes.json']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * A new, empty model written by the wheel (OB-06 Schemaval för nya modeller): project, units, contexts, site, building and a
       * first storey in the schema chosen.
       * The optional names (site_long_name, land_id, building_long_name, building_id, storey_description, author, organization)
       * are documented at _ifc_new_model; options.fileName is the name the file's header gives.
       * @param {string} schema IFC4X3_ADD2, IFC4 or IFC2X3 @param {{project: string, site: string, building: string, storey: string, elevation: number}} names
       * @param {{fileName?: string}} [options]
       * @returns {Promise<{bytes: Uint8Array, info: any, log: Array<{kind: string, text: string}>}>}
       */
      async runIfcNewModel(schema, names, options = {}) {
        return this.ifcJob(async () => {
          await this.ensurePackages(['ifcopenshell']);
          this.streams = [];
          const settings = Object.assign({}, names || {}, options.fileName ? { file_name: String(options.fileName) } : {});
          const info = await this.engine.evalJson(`_dataspatium._ifc_new_model(${JSON.stringify(String(schema))}, ${JSON.stringify(JSON.stringify(settings))}, "/data/step/new-model.ifc")`);
          return this.takeIfc('/data/step/new-model.ifc', info, []);
        });
      }

      /**
       * An IFC file in a later schema (B-182; the wheel's `_ifc_upgrade`, the core's migrate_schema): the bytes and what became other
       * classes, went or was lost.
       * @param {Uint8Array} bytes the IFC file @param {string} fileName the name its header gives @param {string} [schema] IFC4 or IFC4X3_ADD2
       * @param {{signal?: AbortSignal, onProgress?: (info: {done: number, total: number}) => void}} [options] signal stops it, with an AbortError; onProgress is told of the records made anew
       * @returns {Promise<{bytes: Uint8Array, info: any, log: Array<{kind: string, text: string}>}>}
       */
      async runIfcUpgrade(bytes, fileName, schema = 'IFC4', options = {}) {
        return this.stoppable(options.signal, async () => {
          this.telling = options.onProgress || null;
          await this.engine.writeFile('/data/step/upgrade-in.ifc', await turns.copy(bytes));  // a copy: the original is kept
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            const from = performance.now(); const info = await this.engine.evalJson(`_dataspatium._ifc_upgrade("/data/step/upgrade-in.ifc", "/data/step/upgrade-out.ifc", ${JSON.stringify(String(fileName || ''))}, ${JSON.stringify(String(schema))})`);
            return await this.takeIfc('/data/step/upgrade-out.ifc', Object.assign(info, { ms: Math.round(performance.now() - from) }), []);
          } finally {
            this.telling = null;
            for (const p of ['/data/step/upgrade-in.ifc', '/data/step/upgrade-out.ifc']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * A copy of an IFC4 file after one of buildingSMART's model views (P-1515; the wheel's `_ifc_view`, the core's to_view).
       * @param {Uint8Array} bytes the IFC file, which is left as it is @param {string} view ReferenceView or DesignTransferView
       * @param {string} [fileName] the name its header gives
       * @returns {Promise<{bytes: Uint8Array, info: any, log: Array<{kind: string, text: string}>}>} info: the core's report
       */
      async runIfcView(bytes, view, fileName = '') {
        return this.ifcJob(async () => {
          await this.engine.writeFile('/data/step/view-in.ifc', await turns.copy(bytes));
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            const info = await this.engine.evalJson(`_dataspatium._ifc_view("/data/step/view-in.ifc", "/data/step/view-out.ifc", ${JSON.stringify(String(view))}, ${JSON.stringify(String(fileName || ''))})`);
            return await this.takeIfc('/data/step/view-out.ifc', info, []);
          } finally {
            for (const p of ['/data/step/view-in.ifc', '/data/step/view-out.ifc']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * Personal data out of a model's copy before it leaves the app (the review before sharing, data/share-scan; the wheel's
       * `_ifc_scrub`): per part ('persons', 'organizations', 'owner', 'header', 'actors', 'consumption', 'text') 'hash' writes codes (salted SHA-256,
       * as dm_hash) and 'remove' takes it away; `matches` are the pieces of free text the app's detectors found. The options go
       * through a file, never through the code, and are removed with it. GlobalIds and the model's parts stay.
       * @param {ArrayBuffer|Uint8Array} bytes the copy's SQLite file
       * @param {{persons?: string, organizations?: string, owner?: string, header?: string, actors?: string, consumption?: string, text?: string, matches?: string[], salt?: string, standIns?: Record<string, number>, codes?: Record<string, string>}} options
       *   standIns, codes: the ids and codes of the version sent before (data/review-memory); info.standIns has those of this one
       * @returns {Promise<{bytes: Uint8Array, info: any, log: Array<{kind: string, text: string}>}>}
       */
      async runIfcScrub(bytes, options) {
        return this.ifcJob(async () => {
          await this.give(MODEL, bytes);
          await this.engine.writeFile('/data/step/scrub.json', new TextEncoder().encode(JSON.stringify(options || {})).buffer);
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            const info = await this.engine.evalJson('_dataspatium._ifc_scrub("/data/step/model.in", "/data/step/scrub.json", "/data/step/scrub-out.ifc")');
            return await this.takeIfc('/data/step/scrub-out.ifc', info, [MODEL, MODEL + '.json', '/data/step/scrub-in.ifc']);
          } finally {
            for (const p of ['/data/step/scrub.json', MODEL, MODEL + '.json', '/data/step/scrub-in.ifc', '/data/step/scrub-out.ifc']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * The model's triangles made by IfcOpenShell (IB-02; the wheel's `_ifc_meshes`), for the 3D view when the IFC engine misses an
       * element or draws it wrongly; engines/ifc `packed` reads the file.
       * @param {ArrayBuffer|Uint8Array} bytes the IFC file
       * @returns {Promise<{bin: Uint8Array, info: {elements: number, failed: number[], vertices: number, triangles: number}}>}
       */
      /**
       * A model and its linked models as one IFC file (federation step 3, B-199): the core's merge_models in IfcOpenShell.
       * @param {Uint8Array} base the model's file @param {Uint8Array[]} others the linked models' files
       * @param {'new'|'base'|'other'} [guidConflict] a GlobalId the files hold with different content
       * @param {'map'|'origin'} [placement] by both files' map conversions (refused with a `code` when they cannot tell), or origin to origin
       * @param {boolean} [named] materials, their sets, types and classifications of the same name and content merged as well (core 1.56.0)
       * @param {boolean} [convert] a file with other units converted to the model's (core 1.77.0), else refused with the code units
       * @returns {Promise<{ok: boolean, bytes?: Uint8Array, report: any, error?: string, code?: string}>}
       */
      async runIfcMerge(base, others, guidConflict = 'new', placement = 'map', named = false, convert = false) {
        const choice = ['new', 'base', 'other'].includes(guidConflict) ? guidConflict : 'new';
        const paths = others.map((_b, i) => `/data/step/merge-${i + 1}.ifc`);
        return this.ifcJob(async () => {
          await this.engine.writeFile('/data/step/merge-0.ifc', await turns.copy(base));
          for (let i = 0; i < others.length; i++) await this.engine.writeFile(paths[i], await turns.copy(others[i]));
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            const out = await this.engine.evalJson(`_dataspatium._ifc_merge("/data/step/merge-0.ifc", ${JSON.stringify(JSON.stringify(paths))}, "/data/step/merged.ifc", ${JSON.stringify(choice)}, ${JSON.stringify(placement === 'origin' ? 'origin' : 'map')}, ${named ? 'True' : 'False'}, ${convert ? 'True' : 'False'})`);
            if (!out || !out.ok) return { ok: false, error: (out && out.error) || 'merge failed', code: (out && out.code) || '', report: out ? out.report : null };
            return { ok: true, bytes: await this.engine.readFile('/data/step/merged.ifc'), report: out.report };
          } finally {
            for (const p of ['/data/step/merge-0.ifc', '/data/step/merged.ifc'].concat(paths)) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      async runIfcMeshes(bytes) {
        return this.ifcJob(async () => {
          await this.engine.writeFile('/data/step/meshes-in.ifc', await turns.copy(bytes));  // a copy: the view keeps the file
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            const info = await this.engine.evalJson('_dataspatium._ifc_meshes("/data/step/meshes-in.ifc", "/data/step/meshes.bin")');
            return { bin: await this.engine.readFile('/data/step/meshes.bin'), info: info || {} };
          } finally {
            for (const p of ['/data/step/meshes-in.ifc', '/data/step/meshes.bin']) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * The model written by IfcOpenShell's own serializers (IB-03; the wheel's `_ifc_export`): binary glTF, or OBJ with its .mtl,
       * each element named by its GlobalId and moved by whole kilometres when it lies far from the origin.
       * @param {ArrayBuffer|Uint8Array} bytes the IFC file
       * @param {'glb'|'obj'} kind
       * @returns {Promise<{files: {name: string, bytes: Uint8Array}[], info: {elements: number, failed: number[], offset: number[]}}>}
       */
      async runIfcExport(bytes, kind) {
        if (kind !== 'glb' && kind !== 'obj') throw new Error('kind is glb or obj');
        const out = '/data/step/export/model.' + kind;
        return this.ifcJob(async () => {
          await this.engine.writeFile('/data/step/export-in.ifc', await turns.copy(bytes));
          await this.engine.mkdir('/data/step/export');
          try {
            await this.ensurePackages(['ifcopenshell']);
            this.streams = [];
            const info = (await this.engine.evalJson('_dataspatium._ifc_export("/data/step/export-in.ifc", ' + JSON.stringify(out) + ', ' + JSON.stringify(kind) + ')')) || {};
            const files = [];
            for (const name of ['model.' + kind].concat(kind === 'obj' ? ['model.mtl'] : [])) {
              files.push({ name, bytes: await this.engine.readFile('/data/step/export/' + name) });
            }
            return { files, info };
          } finally {
            for (const p of ['/data/step/export-in.ifc', out, out.replace(/\.obj$/, '.mtl')]) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
          }
        });
      }

      /**
       * A model for a job: its IFC file alone, with its name and the highest STEP id the dataset has kept in a file beside it, or the
       * bytes of a whole dataset file. The rest of a dataset's file is half as large again as the model, and Python reads none of it (P-2040).
       * @param {string} path @param {ArrayBuffer|Uint8Array|{ifc: Uint8Array, name: string, maxId: number}} model handed over: the caller's bytes are gone afterwards
       */
      async give(path, model) {
        const own = /** @type {any} */ (model); const alone = !!(own && own.ifc);
        await this.engine.writeFile(path, alone ? own.ifc : own);
        if (alone) await this.engine.writeFile(path + '.json', new TextEncoder().encode(JSON.stringify({ name: String(own.name || ''), maxId: Number(own.maxId) || 0 })));
      }

      /** One model job at a time; `options.ask` as for run(). @param {() => Promise<any>} fn @param {{ask?: boolean, behind?: () => boolean}} [options] `behind`: only when nobody else wants Python */
      async ifcJob(fn, options = {}) {
        if (options.behind) await this.behind(options.behind); else await this.take(Object.assign({}, options, { job: true }));
        this.attend(options);
        try {
          await this.engine.mkdir('/data/step');
          this.streams = [];
          return await fn();
        } catch (err) {
          // What a failed job left is as large as the model.
          if (this.engine) for (const n of await this.engine.listdir('/data/step')) await this.engine.unlink('/data/step/' + n).catch(() => {});
          throw D.require('data/model-size').told(err);
        } finally {
          this.streams = [];
          this.release();
        }
      }

      async takeIfc(path, info, cleanup) {
        const { pieces } = info || {}; if (pieces) delete info.pieces;
        const out = await (pieces ? this.engine.readSpliced(pieces, path) : this.engine.readFile(path));
        const log = this.streams.slice();
        for (const p of [path].concat(cleanup)) { try { await this.engine.unlink(p); } catch (_err) { /* ignore */ } }
        return { bytes: out, info: info || {}, log };
      }

      /**
       * Export a kept figure. `ask: false` (a flow at start): a plotly figure is drawn with the consents already kept only.
       * @param {number} key @param {'svg'|'png'|'pdf'} format @param {{width?: number|string, height?: number|string, dpi?: number, ask?: boolean}} [options]
       * @returns {Promise<Blob>}
       */
      async exportPlot(key, format, options = {}) {
        const width = Number(options.width) || 7; const height = Number(options.height) || 5; const dpi = Number(options.dpi) || 150;
        // plotly figures are drawn by plotly.js on the main thread; sizes in inches become pixels at 96 per inch.
        // viz/plotly is the group 'draw' (src/boot.js).
        if (this.plotlyFigures.has(Number(key))) return D.ensure(['draw'], () => D.require('viz/plotly').toBlob(this.plotlyFigures.get(Number(key)), format, { width: Math.round(width * 96), height: Math.round(height * 96), scale: 2, ask: options.ask }));
        const file = `/tmp/dataspatium-plot-${Number(key)}.${format}`;
        await this.engine.evalJson(`_dataspatium._plot_export(${Number(key)}, ${JSON.stringify(format)}, ${JSON.stringify(file)}, ${width}, ${height}, ${dpi})`);
        const bytes = await this.engine.readFile(file);
        try { await this.engine.unlink(file); } catch (_err) { /* ignore */ }
        const type = format === 'svg' ? 'image/svg+xml' : format === 'png' ? 'image/png' : 'application/pdf';
        return new Blob([bytes], { type });
      }

      /** File helpers on the Python session's virtual filesystem. */
      async writeFile(path, bytes) { await this.start(); const dir = path.slice(0, path.lastIndexOf('/')); if (dir) await this.engine.mkdir(dir); await this.engine.writeFile(path, bytes); }
      async readFile(path) { await this.start(); return this.engine.readFile(path); }

      /** Packages (with versions) made available in this session. */
      async loadedPackages() {
        if (!this.engine) return [];
        return (await this.engine.evalJson('__import__("json").dumps(sorted(__import__("pyodide_js").loadedPackages.to_py().keys()))')) || [];
      }

      /** Whether running code can be stopped with interrupt() (the page is cross-origin isolated, see src/boot.js). */
      get canInterrupt() { return !!(D.capabilities && D.capabilities.sharedArrayBuffer); }

      /** Stop the code that is running; the session and its objects stay. */
      interrupt() {
        if (!this.engine || this.state !== 'busy' || !this.canInterrupt) return false;
        this.interrupted = true;
        if (this.calls) this.calls.end();
        this.engine.interrupt();
        return true;
      }

      /** Stop the session: the code that runs is ended, and the memory is let go. */
      async close() {
        if (this.engine) { try { await this.engine.close(); } catch (_err) { /* ignore */ } }
        this.forget(); this.engine = null; this.error = null; this.streams = [];
        this.setState('idle');
      }
      /** Stop and start a fresh session. */
      async restart() { await this.close(); return this.start(); }
      /** What only the session that has ended had. */
      forget() { if (this.calls) this.calls.end(); this.calls = null; this.lent = false; this.inner = null; this.ready = null; this.unused = false; this.aiRan = false; this.modelsOpen = false; this.made = null; this.mirrored.clear(); this.origin.clear(); this.mplReady = false; this.asideSettled = false; this.plotlyReady = false; this.plotlyFigures.clear(); this.progress = null; }
    }

    function cleanError(err) {
      return String((err && err.message) || err).replace(/^Error:\s*/, '');
    }
    /** A consent that a run nobody watches (`ask: false`) did not find kept: platform/consent's reason 'unattended'. */
    function unattendedRefusal(err) { return !!(err && err.name === 'ConsentError' && err.reason === 'unattended'); }

    const bridge = new PythonBridge();
    return { bridge, PythonBridge, CORE, changesetPackages, asidePackages };
  });
})();
