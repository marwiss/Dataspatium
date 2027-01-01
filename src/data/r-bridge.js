// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bridge between the workspace and the R session.
 *
 * Datasets are mirrored into webR's virtual filesystem as SQLite files (/data/<id>.sqlite) plus an
 * index (/data/index.json) that r/dataspatium.R reads. Before each command the datasets referenced with
 * dm_read("…") are mirrored (if changed), the command runs through captureR, plots drawn on the canvas
 * device are collected and recorded for export, and files written by dm_write() in /data/out are
 * imported back as new datasets.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/r-bridge', ['engines/r', 'engines/r/packages', 'data/datasets', 'engines/r/remote-packages', 'data/selected-frame', 'data/code-commands', 'data/code-origin'], (rmod, packages, datasets, remote, selectedFrame, codeCommands, codeOrigin) => {
    const DATA_DIR = '/data';
    const OUT_DIR = '/data/out';
    const MIRROR_LIMIT = 50 * 1024 * 1024;
    /** What R answers a command with, on its way in. */
    const ANSWER = `${DATA_DIR}/answer.json`;
    const ASKS = /\bdm_(?:run|commands|help)\b/;
    /** An R error as webR prints it. */
    const isError = (o) => o.type === 'stderr' && /^(Error|Fel)\b/.test(String(o.data));

    /** What an engine does, or an error (`closed`) once its session is closed: webR answers nothing then. @template T @param {any} engine @param {Promise<T>} work @returns {Promise<T>} */
    function ending(engine, work) { return engine.gone ? Promise.race([work, engine.gone.then(() => { throw Object.assign(new Error(D.t('r.err.closed')), { closed: true }); })]) : work; }

    class RBridge {
      constructor() {
        /** @type {any} */ this.engine = null;
        /** @type {Promise<void>|null} */ this.ready = null;
        /** @type {'idle'|'starting'|'ready'|'busy'|'error'} */ this.state = 'idle';
        /** The big asset loading right now ({name, size, count}) or null; R's first start decodes about 50 MB. */
        this.progress = null;
        this.unsubProgress = null;
        this.error = null;
        this.version = '';
        this.startupMs = 0;
        /** @type {Map<string, string>} dataset id -> its version mirrored */ this.mirrored = new Map();
        /** What the session's code has read (data/code-origin). */ this.origin = codeOrigin.session();
        /** Only what an AI's run named is mirrored; the next run of a person's brings the rest (data/code-origin). */ this.narrow = false;
        /** An AI started the code that runs, and the models of its that were refused. */ this.ai = false; this.refused = /** @type {string[]} */ ([]);
        /** An AI's code has run in this session: what it left behind, a task or a changed function, may act in the person's next run, so that files are tried and commands are answered as an AI's until the engine starts anew. It lives here alone: the code can neither read nor change it. */ this.aiRan = false; /** The steps of recipes run, by which data/commands sees that an AI's command ran one. */ this.steps = 0;
        /**
         * Images of the current run, one array per device page. webR's canvas device sends one
         * incremental ImageBitmap (transparent except for the newly drawn marks) per drawing batch and a
         * canvasNewPage event between pages, so a page is the composite of all its images.
         * @type {ImageBitmap[][]}
         */
        this.pages = [[]];
        this.plotSeq = 0;
        /** The way to the app's commands of the code that runs, when it has one (data/code-commands). @type {any} */ this.calls = null; /** What it has to tell the person of the run. @type {(() => any[])|null} */ this.told = null;
        /** The session that has jsonlite, which carries the answers. @type {any} */ this.jsonlite = null;
        /** The session whose code has mentioned a command: its later runs may ask for one through a function. @type {any} */ this.asking = null;
        this.listeners = new Set();
      }

      on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
      emit(type, payload) { for (const fn of Array.from(this.listeners)) { try { fn(type, payload); } catch (err) { console.error(err); } } }
      setState(state) { this.state = state; this.emit('state', { state }); }

      /** Start R and load the Dataspatium helpers (idempotent). */
      start() {
        if (this.ready) return this.ready;
        this.setState('starting');
        if (!this.unsubProgress && D.assets && D.assets.onProgress) {
          this.unsubProgress = D.assets.onProgress((info, active) => {
            const big = active.filter((x) => /^webr\//.test(x.name) || x.name === 'r/dataspatium.R');
            this.progress = big.length ? { name: big[big.length - 1].name, size: big.reduce((a, x) => a + (x.size || 0), 0), count: big.length } : null;
            this.emit('progress', this.progress);
          });
        }
        this.ready = (async () => {
          let own = /** @type {any} */ (null);
          try {
            const t0 = performance.now();
            this.engine = new rmod.REngine();
            this.engine.on('canvasImage', (img) => this.onImage(img));
            this.engine.on('canvasNewPage', () => this.onNewPage());
            this.engine.on('stdout', (text) => this.emit('stream', { kind: 'stdout', text }));
            this.engine.on('stderr', (text) => this.emit('stream', { kind: 'stderr', text }));
            // A session that was closed to start anew says so late, when the new one has begun: only the session of now has ended.
            own = this.engine;
            own.on('closed', () => { if (this.engine !== own) return; this.error = D.t('r.err.closed'); this.setState('error'); });
            await ending(own, (async () => {
              await own.start();
              const src = await D.assets.loadText('r/dataspatium.R');
              await this.engine.mkdir(DATA_DIR);
              await this.engine.mkdir(OUT_DIR);
              await this.engine.writeFile('/home/web_user/dataspatium.R', new TextEncoder().encode(src));
              // User-facing R messages follow the app's language (see .dm_msg in r/dataspatium.R).
              await this.engine.evalRVoid('source("/home/web_user/dataspatium.R"); dm_setup(lang = "' + D.require('ui/i18n').language() + '")');
              // A start that an AI asked for reads nothing that it did not name.
              if (datasets.watched()) { this.narrow = true; await this.mirror([], { only: true }); } else await this.mirrorAll();
              this.version = await own.evalRString('R.version.string');
            })());
            this.startupMs = performance.now() - t0;
            this.setState('ready');
            // Loading the RSQLite namespace takes a few seconds in WebAssembly; do it now, while the user
            // is still typing, so the first dm_read() is quick. Commands wait for it in run().
            this.warmup = this.engine.evalRVoid('suppressMessages(suppressWarnings(requireNamespace("RSQLite", quietly = TRUE)))').catch((err) => D.log('r', 'warmup failed', err));
          } catch (err) {
            if (this.engine !== own) throw err; // closed on the way, and perhaps started anew since
            this.error = (err && err.message) || String(err);
            this.setState('error');
            // A failed start is not replayed forever: the next start() tries again with a fresh engine.
            const failed = this.engine;
            this.engine = null; this.ready = null; this.aiRan = false; this.mirrored.clear(); this.origin.clear();
            if (failed) { try { await failed.close(); } catch (_err) { /* already gone */ } }
            throw err;
          }
        })();
        return this.ready;
      }

      onImage(image) {
        // A browser whose graphics card gives no canvas hands over nothing: said once per run, and the rest of the code goes on.
        if (!image) { this.lostPicture = true; return; }
        const page = this.pages[this.pages.length - 1];
        page.push(image);
        if (this.state !== 'busy') this.emit('plot', { canvas: compositePage(page), key: null });
      }
      onNewPage() {
        if (this.pages[this.pages.length - 1].length) this.pages.push([]);
      }

      /** Write the dataset index and the given datasets into /data; `only`: the index has these alone. */
      async mirror(ids, options = {}) {
        const list = await datasets.list();
        let labelled = false;
        for (const id of ids) {
          const meta = list.find((d) => d.id === id);
          if (!meta) continue;
          // dm_read() turns columns with value labels into haven::labelled, reading the labels with jsonlite.
          if (!labelled) { try { labelled = (await datasets.columns(id)).some((c) => c.valueLabels); } catch (_err) { /* not open */ } }
          // As it stands now: an edit reaches `updatedAt` first when it is saved, a moment later.
          const at = (await datasets.version(id)).replace(/#0$/, ''); if (this.mirrored.get(id) === at) continue;
          let bytes;
          try { bytes = await datasets.exportBytes(id); }
          catch (err) {
            // Removed between list() and here (a batch delete, another tab): leave it out instead of failing the run. At the start nobody has
            // asked for it, and one that is on its way out, or cannot be read, must not keep the engine from starting (P-2498).
            if (options.start || !(await datasets.get(id))) { this.mirrored.delete(id); D.log('r', 'mirror skipped a dataset', id, err); continue; }
            throw err;
          }
          await this.engine.writeFile(`${DATA_DIR}/${id}.sqlite`, bytes);
          this.mirrored.set(id, at);
        }
        if (labelled) await this.engine.ensurePackages(['haven', 'jsonlite']);
        // The steps of a model in Rita that are not approved are not in its file, and the helpers say so (P-3182).
        const waiting = list.some((m) => m.kind === 'model') ? await D.ensure(['model'], () => D.require('data/model-drafts').counts(list)).catch((err) => { D.log('r', 'steps not approved', err); return new Map(); }) : new Map();
        const index = (options.only ? list.filter((m) => ids.includes(m.id)) : list).map((m) => ({ id: m.id, name: m.name, shortName: m.shortName || '', folder: m.folder || '', file: `${DATA_DIR}/${m.id}.sqlite`, rowCount: m.rowCount || 0, columnCount: m.columnCount || 0, updatedAt: m.updatedAt, mirrored: this.mirrored.has(m.id), waiting: waiting.get(m.id) || 0 }));
        // Tab-separated so that r/dataspatium.R can read it with base R only.
        const clean = (v) => String(v === null || v === undefined ? '' : v).replace(/[\t\r\n]+/g, ' ');
        const lines = ['id\tname\tshortName\tfolder\tfile\trowCount\tcolumnCount\tupdatedAt\tmirrored\twaiting'];
        for (const m of index) lines.push([m.id, m.name, m.shortName, m.folder, m.file, m.rowCount, m.columnCount, m.updatedAt, m.mirrored ? 'TRUE' : 'FALSE', m.waiting].map(clean).join('\t'));
        await this.engine.writeFile(`${DATA_DIR}/index.tsv`, new TextEncoder().encode(lines.join('\n') + '\n'));
        return index;
      }

      /** Mirror every dataset below the size limit, as the engine starts. */
      async mirrorAll() {
        const list = await datasets.list(); this.narrow = false;
        return this.mirror(list.filter((m) => (m.byteSize || 0) <= MIRROR_LIMIT).map((m) => m.id), { start: true });
      }
      /** The engine's name, as the button that starts it again has it. */ get called() { return 'R'; }
      /** Take a dataset's file away from /data. @param {string} id */
      async unmirror(id) { await this.engine.webR.FS.unlink(`${DATA_DIR}/${id}.sqlite`); this.mirrored.delete(id); }

      /** Dataset names referenced with dm_read("…") in a piece of code. */
      referencedNames(code) {
        const names = [];
        const re = /dm_read(?:_edges|_nodes|_properties|_quantities)?\(\s*(["'])([^"']+)\1/g;
        let m;
        while ((m = re.exec(code))) names.push(m[2]);
        return names;
      }

      /**
       * Packages that are not bundled come from webR's repository after consent and are shipped together with the
       * extended package index. A refusal or a network error only leaves R to report the missing package. With
       * `ask: false` (a flow at start) only a consent already kept lets them be fetched, and a package it may not fetch
       * fails the command with that ConsentError before any code runs, so the flow's log says why. A package that fails its
       * pinned sum, or that the app cannot check, fails the command the same way, also with someone at the keyboard.
       * @param {string[]} names @param {{ask?: boolean}} [options]
       */
      async ensureRemote(names, options = {}) {
        if (!remote.missing(names).length) return;
        // A session started again has none of the packages the one before it was given.
        if (this.remoteFor !== this.engine) { if (this.remoteFor) remote.again(); this.remoteFor = this.engine; }
        try {
          const res = await remote.ensure(names, { ask: options.ask });
          if (res.assets.length) {
            this.emit('stream', { kind: 'stderr', text: D.t('r.remote.packages', { names: res.packages.join(', ') }) + '\n' });
            await this.engine.shipAssets(res.assets);
            if (res.indexAsset) await this.engine.shipAssets([res.indexAsset, res.indexAsset + '.gz'], { force: true });
            // R keeps the package index it has read (available.packages, an hour), without the packages just added to it.
            await this.engine.evalRVoid('unlink(list.files(tempdir(), "^repos_.*[.]rds$", full.names = TRUE))');
          }
        } catch (err) {
          D.log('r-bridge', err && err.name === 'ConsentError' ? 'remote packages not allowed' : 'remote packages failed', err);
          if (err && err.integrity) throw err;
          if (options.ask === false && err && err.name === 'ConsentError') throw err;
        }
      }

      /** library() installs a package on its first use; `dplyr::mutate` does not, so the packages code names in that way are installed before it runs (P-3214). @param {string} code */
      async installWritten(code) {
        const there = remote.provided(); const names = packages.qualified(code).filter((n) => packages.has(n) || there.includes(n));
        if (names.length) await this.engine.evalRVoid(`for (p in c(${names.map((n) => JSON.stringify(n)).join(', ')})) .dm_need(p)`);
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
       * Run user code. Resolves with the console entries to display. `ask: false` (a flow at start): packages from webR's
       * repository come only with a consent already kept. `frame`: the dataset chosen, which code that uses `df` without making it
       * gets as df (data/selected-frame). `commands`: code that somebody runs as code, which may ask for the app's commands with
       * dm_run (data/code-commands); any other code is refused them. `ai`: an AI started it.
       * @param {string} code @param {{ask?: boolean, commands?: boolean, ai?: boolean, frame?: {id: string, name: string}|null}} [options]
       * @returns {Promise<{entries: any[], ms: number}>}
       */
      async run(code, options = {}) {
        await this.start(); const t0 = performance.now();
        // A session that is closed answers nothing: the code that ran in it is told as ended.
        return ending(this.engine, this.runHere(code, options)).catch((err) => { if (!err.closed) throw err; return { entries: [{ kind: 'input', text: code }, { kind: 'error', text: err.message }], ms: performance.now() - t0 }; });
      }
      /** As run, in the session there is. @param {string} code @param {any} options @returns {Promise<{entries: any[], ms: number}>} */
      async runHere(code, options) {
        await this.start(); const engine = this.engine;
        if (this.state === 'busy') throw new Error(D.t('r.err.busy'));
        this.setState('busy');
        const t0 = performance.now();
        this.pages = [[]]; this.lostPicture = false;
        const entries = [{ kind: 'input', text: code }];
        const installed = [];
        this.interrupted = false; this.ai = !!options.ai; if (this.ai) this.aiRan = true; this.refused = []; this.told = null;
        const made = /** @type {any[]} */ ([]);
        try {
          if (this.warmup) { await this.warmup; this.warmup = null; }
          const list = await datasets.list();
          const ids = this.resolveIds(this.referencedNames(code), list);
          const found = ids.length; const frame = options.frame && selectedFrame.wants(code) ? options.frame : null;
          if (frame) ids.push(frame.id);
          await codeOrigin.bring(this, code, ids, found, list);
          // Ship bundled packages the code mentions before R asks for them; packages that are not bundled come
          // from webR's repository after consent (a refusal just leaves R to report the missing package).
          const referenced = packages.referenced(code);
          await this.engine.ensurePackages(referenced);
          await this.ensureRemote(referenced, options); await this.installWritten(code);
          if (frame && (await this.engine.evalRString(`.dm_offer_df(${JSON.stringify(frame.id)})`)) === 'given') entries.push({ kind: 'meta', text: D.t('analysera.df.given', { name: frame.name }) });
          if (options.commands && ASKS.test(code)) this.asking = this.engine;
          const output = options.commands && this.asking === this.engine ? await this.inTurn(code, options, made) : (await this.engine.capture(code, { captureConditions: false })).output;
          for (const o of output) {
            const text = String(o.data);
            if (o.type === 'stderr') {
              // library() installs bundled packages on first use; collapse the progress lines.
              const dl = /^Downloading webR package: (\S+)/.exec(text);
              if (dl) { installed.push(dl[1]); continue; }
              if (!text.trim()) continue;
              // With captureConditions off, R prints errors to stderr ("Error in …: …"); show those as errors.
              entries.push({ kind: /^(Error|Fel)\b/.test(text) ? 'error' : 'stderr', text });
            } else {
              entries.push({ kind: 'stdout', text });
            }
          }
        } catch (err) {
          entries.push({ kind: 'error', text: this.interrupted ? D.t('r.interrupted') : cleanError(err) });
        }
        if (this.interrupted && !entries.some((e) => e.kind === 'error')) entries.push({ kind: 'error', text: D.t('r.interrupted') });
        if (installed.length) entries.splice(1, 0, { kind: 'packages', names: installed });
        try {
          await this.collectPages(entries);
          for (const meta of made.concat(await this.collectOutputs())) entries.push({ kind: 'dataset', meta });
          for (const name of this.refused) entries.push({ kind: 'stderr', text: D.t('python.model.person', { name }) + '\n' });
          if (!options.ai && this.refused.length) entries.push(codeCommands.restarts('r'));
          if (this.told) entries.push(...this.told());
        } finally { if (this.engine === engine) this.setState('ready'); } // whatever the pictures and the files came to, the next command is let in
        return { entries, ms: performance.now() - t0 };
      }

      /**
       * Code that may ask for the app's commands: one expression at a time (r/dataspatium.R `.dm_go`). One that asks is stopped, what
       * it printed and drew is left out, the command runs, and the expression is evaluated again with the answer.
       * @param {string} code @param {{ask?: boolean, ai?: boolean}} options @param {any[]} made the datasets that came in on the way
       * @returns {Promise<Array<{type: string, data: string}>>}
       */
      async inTurn(code, options, made) {
        const engine = this.engine; const out = /** @type {any[]} */ ([]); let line = '';
        if (this.jsonlite !== engine) { await engine.installPackages(['jsonlite']); this.jsonlite = engine; }
        const calls = codeCommands.session({ unattended: options.ask === false, ai: !!options.ai, who: options.who, after: () => this.aiRan, language: 'r', around: (run, writes) => this.lend(run, writes, made) });
        this.calls = calls; this.told = calls.told;
        const capture = async (r) => (await engine.capture(r, { captureConditions: false })).output;
        try {
          out.push(...await capture(`.dm_start(${JSON.stringify(code)})`));
          for (let then = out.some(isError) ? {} : { more: true }; then.more || then.name;) {
            const pages = this.pages.map((p) => p.slice());
            const said = await capture('.dm_go()');
            then = JSON.parse(await engine.evalRString('.dm_then()'));
            if (then.name) {
              const answer = await calls.ask(then.name, then.args);
              if (this.interrupted) break;
              this.pages = pages;
              await engine.writeFile(ANSWER, new TextEncoder().encode(JSON.stringify(answer)));
              await engine.evalRVoid(`.dm_answer("${ANSWER}")`);
              continue;
            }
            for (const o of said) {
              // The call is the app's own way of evaluating, nothing the person wrote.
              if (o.type === 'stderr') { out.push({ type: o.type, data: o.data.replace(/^(Error|Warning) in (?:eval|withVisible|withRestarts)\(.*?\.dm_calls.*?\) ?:\s*/s, '$1: ') }); continue; }
              const ends = o.data.endsWith('\u0001'); const text = line + (ends ? o.data.slice(0, -1) : o.data); line = '';
              if (ends) line = text; else out.push({ type: o.type, data: text });
            }
          }
        } finally {
          if (line) out.push({ type: 'stdout', data: line });
          await calls.end(); if (this.calls === calls) this.calls = null;
          if (this.engine === engine) await engine.evalRVoid('.dm_done()').catch(() => {});
        }
        return out;
      }

      /**
       * One of the app's commands for the code that runs: what the code has written with dm_write() comes in first, so that the command
       * finds it, and what the command changed is there to read afterwards.
       * @param {() => Promise<any>} run @param {boolean} writes @param {any[]} made
       */
      async lend(run, writes, made) {
        const before = await this.collectOutputs(); made.push(...before);
        const out = await run();
        if ((writes && out.ok) || before.length) {
          // What was done is done, whether R gets to see it at once or at the next command.
          try {
            const list = await datasets.list();
            await this.mirror(list.filter((m) => (m.byteSize || 0) <= MIRROR_LIMIT || this.mirrored.has(m.id)).map((m) => m.id), { start: true });
          } catch (err) { D.log('r', 'mirror after a command failed', err); }
        }
        return out;
      }

      /** The plots of a run, one entry per page. @param {any[]} entries */
      async collectPages(entries) {
        // Canvas images arrive through the message pump; give them a moment to flush.
        await new Promise((r) => setTimeout(r, 80));
        const pages = this.pages.filter((p) => p.length);
        if (pages.length) {
          const key = ++this.plotSeq;
          try { await this.engine.evalRVoid(`dm_plot_record(${key})`); } catch (err) { D.log('r', 'recordPlot failed', err); }
          pages.forEach((images, i) => {
            const canvas = compositePage(images);
            // Only the last page is still in the device's display list, so only it can be exported.
            entries.push({ kind: 'plot', canvas, width: canvas.width, height: canvas.height, key: i === pages.length - 1 ? key : null });
          });
          this.pages = [[]];
        }
        if (this.lostPicture) entries.push({ kind: 'error', text: D.t('r.err.picture') });
      }

      /** What a step's code has read beside the dataset it is given (data/code-origin). @param {string} code @returns {Promise<string[]>} */
      async stepRead(code) { const list = await datasets.list(); this.origin.note(code, this.resolveIds(this.referencedNames(code), list), list); return this.origin.step([...this.mirrored.keys()]); }

      /**
       * A code step in a recipe: run `function(df) {...}` on the dataset bytes (a SQLite file) and return the resulting
       * file. Used by data/code-steps; an R error is thrown with its message. `ask: false`: a recipe replayed by a flow at start,
       * which asks for nothing (see ensureRemote()).
       * @param {string} code @param {ArrayBuffer|Uint8Array} bytes @param {{limit?: number, name?: string, ask?: boolean, ai?: boolean}} [options] ai: an AI's step, after which the session counts as one it has run code in
       * @returns {Promise<{bytes: ArrayBuffer, log: string[], read: string[]}>}
       */
      async runStep(code, bytes, options = {}) {
        await this.start();
        return ending(this.engine, this.runStepHere(code, bytes, options));
      }
      /** As runStep, in the session there is. @param {string} code @param {ArrayBuffer|Uint8Array} bytes @param {any} options @returns {Promise<{bytes: ArrayBuffer, log: string[], read: string[]}>} */
      async runStepHere(code, bytes, options) {
        await this.start(); const engine = this.engine;
        if (this.state === 'busy') throw new Error(D.t('r.err.busy'));
        this.setState('busy'); this.steps++; if (options.ai) this.aiRan = true;
        try {
          if (this.warmup) { await this.warmup; this.warmup = null; }
          await this.engine.mkdir('/data/step');
          await this.engine.writeFile('/data/step/in.sqlite', bytes); await codeOrigin.bringStep(this, code);
          const referenced = packages.referenced(code);
          await this.engine.ensurePackages(referenced);
          await this.ensureRemote(referenced, options); await this.installWritten(code);
          const q = (s) => JSON.stringify(String(s));
          const res = await this.engine.capture(`.dm_run_step(${q(code)}, "/data/step/in.sqlite", "/data/step/out.sqlite", ${options.limit ? Number(options.limit) : 'NULL'}, ${q(options.name || '')})`, { captureConditions: false });
          const failed = res.output.find(isError);
          if (failed) throw new Error(cleanError(String(failed.data)));
          const out = await this.engine.readFile('/data/step/out.sqlite');
          for (const p of ['/data/step/in.sqlite', '/data/step/out.sqlite']) await this.removeFile(p);
          return { bytes: await D.require('platform/turns').own(out), log: res.output.filter((o) => !isError(o)).map((o) => String(o.data)), read: await this.stepRead(code) };
        } finally {
          if (this.state === 'busy' && this.engine === engine) this.setState('ready');
        }
      }

      /** Import SQLite files written by dm_write() and remove them from the virtual filesystem; a model an AI's code made is tried for approvals (data/approval-guard). */
      async collectOutputs() {
        let node;
        try { node = await this.engine.webR.FS.lookupPath(OUT_DIR); } catch (_err) { return []; }
        const names = Object.keys((node && node.contents) || {}).filter((n) => n.endsWith('.sqlite'));
        const created = [];
        for (const name of names) {
          const path = `${OUT_DIR}/${name}`;
          try {
            const bytes = await this.engine.readFile(path);
            const meta = await datasets.importBytes(bytes);
            if ((this.ai || this.aiRan) && !(await D.ensure(['draw'], () => D.require('data/approval-guard').stays(meta, [...this.mirrored.keys()])))) this.refused.push(meta.name); else created.push(await datasets.tieTo(meta.id, this.origin.wrote([...this.mirrored.keys()])));
          } catch (err) { D.log('r', 'import from R failed', err); }
          try { await this.engine.webR.FS.unlink(path); } catch (_err) { /* ignore */ }
        }
        return created;
      }

      /**
       * Export a recorded plot.
       * @param {number} key @param {'svg'|'png'|'pdf'} format
       * @returns {Promise<Blob>}
       */
      async exportPlot(key, format, options = {}) {
        const file = `/tmp/dataspatium-plot-${key}.${format}`;
        const width = Number(options.width) || 7; const height = Number(options.height) || 5; const dpi = Number(options.dpi) || 150;
        if (format === 'svg') await this.engine.ensurePackages(['svglite']);
        await this.engine.evalRVoid(`dm_plot_export(${Number(key)}, "${format}", "${file}", width = ${width}, height = ${height}, dpi = ${dpi})`);
        const bytes = await this.engine.readFile(file);
        const type = format === 'svg' ? 'image/svg+xml' : format === 'png' ? 'image/png' : 'application/pdf';
        return new Blob([bytes], { type });
      }

      /** File helpers on the R session's virtual filesystem (used by R-based importers and exporters). */
      async writeFile(path, bytes) { await this.start(); const dir = path.slice(0, path.lastIndexOf('/')); if (dir) await this.engine.mkdir(dir); await this.engine.writeFile(path, bytes); }
      async readFile(path) { await this.start(); return this.engine.readFile(path); }
      async mkdir(path) { await this.start(); await this.engine.mkdir(path); }
      async removeFile(path) { try { await this.engine.webR.FS.unlink(path); } catch (_err) { /* ignore */ } }

      async installedPackages() {
        const res = await this.engine.capture('cat(sort(rownames(installed.packages())), sep = "\\n")');
        return res.text.split('\n').map((s) => s.trim()).filter(Boolean);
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
        const old = this.engine; if (this.unsubProgress) { this.unsubProgress(); this.unsubProgress = null; }
        if (this.calls) this.calls.end();
        this.calls = null; this.asking = null;
        this.engine = null; this.ready = null; this.aiRan = false; this.mirrored.clear(); this.origin.clear(); this.pages = [[]]; this.error = null; this.warmup = null;
        if (old) { try { await old.close(); } catch (_err) { /* ignore */ } }
        this.setState('idle');
      }
      /** Stop and start a fresh session. */
      async restart() { await this.close(); return this.start(); }
    }

    /** Draw a page's incremental images onto one white canvas. @param {ImageBitmap[]} images */
    function compositePage(images) {
      const canvas = document.createElement('canvas');
      canvas.width = images[0].width;
      canvas.height = images[0].height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (const img of images) ctx.drawImage(img, 0, 0);
      }
      return canvas;
    }

    function cleanError(err) {
      let msg = String((err && err.message) || err);
      msg = msg.replace(/^Error:\s*/, '');
      // What Safari's worker says when it cannot hand over the picture R has drawn; it has nothing to do with the memory (P-1974).
      if (/unknown transient reason/.test(msg)) return D.t('r.err.picture.stopped');
      return msg;
    }

    const bridge = new RBridge();
    return { bridge, RBridge };
  });
})();
