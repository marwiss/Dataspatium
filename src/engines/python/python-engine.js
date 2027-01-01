// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Python engine: Pyodide in one of Dataspatium's own classic Blob workers (with the asset shim), following the
 * R engine's pattern. The runtime and the wheels are components fetched on demand (engines/python/catalog);
 * the worker loads them through `dataspatium-asset://pyodide/...`. Pyodide's loader wants to `import()` its
 * ES-module glue and refuses classic workers; the worker rewrites those three spots of the loader text at run
 * time (proven in the spike notes kept outside the repo, .claude/plans/underlag/spik-fas0-2.md, spike 5), the files themselves stay as published.
 *
 * Messages: main -> worker {id, type: init|run|eval|packages|fs}; worker -> main {type: 'result', id, ok, value|error} and
 * {type: 'stream', kind, text} for stdout/stderr lines.
 *
 * The code's own way to the app's commands (python/dataspatium.py dm_run): worker -> main {type: 'command', id, name, args as JSON text},
 * main -> worker {type: 'command-reply', id, answer as JSON text}. The Python that asked awaits a promise, so the worker goes on hearing
 * messages meanwhile, without a SharedArrayBuffer. Who may ask, and what is approved, data/code-commands says. A closed engine has no such way.
 *
 * Python code in this worker reaches the internet only through the worker's fetch, after the user's consent. The worker shim runs
 * with net 'fetch' (platform/worker-shim): a fetch to anything but an asset, a blob or a data URL asks this thread first (the
 * provider's `net`, allowNet below) and sends the very Request it asked about once the answer allows that address's host (F102 a:
 * Python code reaching the internet, per host; components only for Pyodide's and PyPI's pinned addresses). A redirect is not
 * followed, since the browser hides where it leads until it has gone there: the code gets an error that names the address and can
 * ask for the final one, whose host is then asked about. pyodide.http.pyfetch, micropip and js.fetch go that way, and so do
 * requests and urllib3 in code run through runPythonAsync (the console, notebooks, charts) where the browser has JSPI (Edge,
 * Chrome), since urllib3 then uses fetch. Sockets and XMLHttpRequest are refused with a message that points to pyfetch: socket, urllib.request and
 * http.client over http://, pyodide.http.open_url and pyxhr, js.XMLHttpRequest, importScripts with an address, and requests
 * without JSPI or in recipe and model steps, which run synchronously through runPython (urllib3 then falls back to
 * XMLHttpRequest). With https://, urllib.request stops at "unknown url type: https" and http.client has no HTTPSConnection, as
 * long as Pyodide's on-demand ssl is not loaded. WebSocket and the other constructors that could open a connection read as
 * undefined, Worker is a stand-in that starts nothing, and navigator is a frozen copy of what Pyodide reads. Emscripten's socket
 * emulation would turn a connect() into a browser WebSocket to ws://host:port/ (xmlschema tried www.w3.org that way while reading
 * ifctester's ids.xsd); without WebSocket it fails at once, and Python's socket functions raise an OSError with the same message.
 * Figures that Python hands to the page are drawn there, under the page's own rules.
 *
 * A `closed` engine is for code nobody has written by hand (ai/change-script): a worker of its own with net 'none', which asks about no
 * address and refuses them all, made in a hidden frame whose own policy reaches no address (platform/workers' closedFrame), the standard library only, and no wheel handed over after the start. Before any code runs the
 * worker's scope is sealed (platform/worker-shim's `seal`): what is not needed is gone, postMessage among it, so the only way out is this
 * file's own `post`, which lets a bounded text and result through (CLOSED).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Runs inside the worker. Standalone: no references to the main thread's scope. */
  function dataspatiumPythonWorker() {
    'use strict';
    var INDEX_URL = 'dataspatium-asset://pyodide/';
    var pyodide = null;
    var reprFn = null;
    // Taken once: a sealed worker has no postMessage of its own, and code in it cannot put another in its place.
    var send = self.postMessage.bind(self);
    /** For a closed engine: how much more it may print, and the most a result may hold. */
    var room = null;
    // As it is before the script's code runs, which could put another in its place.
    var cut = Function.prototype.call.bind(String.prototype.slice);
    function post(msg, transfer) {
      if (room) {
        if (msg.type === 'stream') {
          if (room.text <= 0) return;
          msg.text = cut(msg.text, 0, room.text); room.text -= msg.text.length;
        } else if (typeof msg.error === 'string') msg.error = cut(msg.error, -room.error);
        else if (typeof msg.value === 'string' && msg.value.length > room.value) msg = { type: 'result', id: msg.id, ok: false, error: 'the result is more than ' + room.value + ' characters' };
      }
      send(msg, transfer || []);
    }

    // Python's socket functions say why and name the way that asks for consent, with the shim's message (config.netText, in the
    // user's language). This runs in a namespace of its own before any package or the app's own code; _socket and C extensions
    // bypass it, and the missing WebSocket stops them.
    var NO_SOCKETS = [
      'import socket',
      'def blocked(*args, **kwargs):',
      '    raise OSError(text)',
      'for name in ("connect", "connect_ex", "sendto", "sendmsg"):',
      '    setattr(socket.socket, name, blocked)',
      'socket.create_connection = blocked',
      'socket.getaddrinfo = blocked',
    ].join('\n');
    function blockSockets() {
      var config = (self.__dataspatium && self.__dataspatium.config) || {};
      var ns = pyodide.toPy({ text: String(config.netText || 'Python has no network sockets ({api})').replace('{api}', 'sockets') });
      try { pyodide.runPython(NO_SOCKETS, { globals: ns }); } finally { ns.destroy(); }
    }

    // When pyodide.js reaches for its glue with import() (Pyodide 314 ships an ES module, pyodide.asm.mjs; the 0.29 line loads
    // the classic pyodide.asm.js with importScripts through the shim and only falls back to import()), the shim serves the text
    // and it becomes a classic script: only `export default` and import.meta.url need rewriting.
    self.__dmImportAsm = function (url) {
      return fetch(url).then(function (r) { return r.text(); }).then(function (text) {
        var classic = /export\s+default\s+_createPyodideModule/.test(text)
          ? text.replace(/import\.meta\.url/g, JSON.stringify(String(url))).replace(/export\s+default\s+_createPyodideModule;?\s*$/, '')
          : text;
        self.__dataspatium.runScript(classic, String(url));
        return { default: self._createPyodideModule };
      });
    };
    // Pyodide takes a JavaScript error for one only when it, or something it inherits from, has `stack` (or it is a DOMException), and a
    // promise rejected with anything else leaves the Python code that awaits it waiting for ever. Safari gives an error that the browser
    // itself makes, such as a fetch that cannot reach its address, no stack: it has an empty one to inherit (P-3282).
    if (!('stack' in Error.prototype)) Object.defineProperty(Error.prototype, 'stack', { value: '', writable: true, configurable: true });
    function loadLoader() {
      return fetch(INDEX_URL + 'pyodide.js').then(function (r) { return r.text(); }).then(function (src) {
        var patched = src.split('await import(/* webpackIgnore */e)').join('await self.__dmImportAsm(e)');
        if (patched === src) throw new Error('Pyodide loader: the import() call site was not found (pyodide.js changed?)');
        // Pyodide 314 refuses classic workers outright; the 0.29 line has no such check.
        var guarded = patched.replace(/if\((\w+)&&(\w+)\(\)\)throw new Error\("Classic web workers are not supported"\);/, '');
        self.__dataspatium.runScript(guarded, INDEX_URL + 'pyodide.js');
      });
    }

    // Python tracebacks without the frames of Pyodide's own evaluation helpers.
    function cleanTraceback(message) {
      var lines = String(message).split('\n');
      var out = [];
      for (var i = 0; i < lines.length; i++) {
        if (/^\s+File "[^"]*\/_pyodide\/[^"]*"/.test(lines[i])) {
          while (i + 1 < lines.length && /^\s{4,}/.test(lines[i + 1]) && !/^\s+File "/.test(lines[i + 1])) i++;
          continue;
        }
        out.push(lines[i]);
      }
      return out.join('\n').replace(/\n+$/, '');
    }
    // The console's view of a command's last value: the session's __dm_format_result (python/dataspatium.py) lets
    // figures go to the plot area; without it the plain repr is used.
    function reprOf(value) {
      if (value === undefined || value === null) return null;
      var text;
      if (pyodide.globals.has('__dm_format_result')) {
        var fmt = pyodide.globals.get('__dm_format_result');
        try { text = fmt(value); } finally { fmt.destroy(); }
      } else {
        if (!reprFn) reprFn = pyodide.runPython('repr');
        text = reprFn(value);
      }
      if (value && typeof value.destroy === 'function') { try { value.destroy(); } catch (e) { /* already gone */ } }
      if (text === undefined || text === null || text === 'None') return null;
      return String(text);
    }
    var quiet = function () {};
    /** How far long work has come, told by the Python that does it (python/dataspatium.py `_ifc_tell`). */
    self.dataspatiumTell = function (done, total) { post({ type: 'told', done: Number(done), total: Number(total) }); };

    /**
     * Whether each row of an IFC file is plainly well written, for the wheel's `_ifc_open_lazily`: how many there are, below 0 when some characters
     * need to be written otherwise before it is opened, and 0 when it is to be opened as ever (engines/python/row-check). The file is read where it lies.
     */
    /* global stepRowsOf, stepRootsOf */
    var seen = null; // with `known`: what the check saw of that file, for dataspatiumRoots, which asks once
    self.dataspatiumRows = function (path, known) {
      seen = known ? { path: String(path) } : null;
      var node = pyodide.FS.lookupPath(String(path)).node; var got = stepRowsOf(node.contents.subarray(0, node.usedBytes), seen || undefined); if (!got.rows) seen = null; return got.plain ? got.rows : -got.rows;
    };
    // The classes of the file that was looked through last, and with those of them that have a GlobalId what is known of the model (stepRootsOf).
    self.dataspatiumRoots = function (path, rooted) {
      if (!seen || seen.path !== String(path)) return null;
      if (rooted === undefined) return JSON.stringify(seen.names);
      var got = stepRootsOf(seen, JSON.parse(rooted)); seen = null; return got;
    };

    /** The app's answers to come, by the question's number. */
    var asked = new Map(); var askedSeq = 0;
    function askCommand(name, args) {
      return new Promise(function (resolve) { var id = ++askedSeq; asked.set(id, resolve); post({ type: 'command', id: id, name: String(name), args: String(args) }); });
    }

    var handlers = {
      init: function (msg) {
        return loadLoader().then(function () {
          return self.loadPyodide({
            indexURL: INDEX_URL,
            stdout: function (text) { post({ type: 'stream', kind: 'stdout', text: text + '\n' }); },
            stderr: function (text) { post({ type: 'stream', kind: 'stderr', text: text + '\n' }); },
          });
        }).then(function (py) {
          pyodide = py;
          // The policy refuses eval, so a wheel's EM_ASM pieces run as scripts in the global scope instead of the loader's
          // (P-192). PyNaCl's reach for Module only to keep their random source on it, so an empty object is enough.
          if (!self.Module) self.Module = {};
          blockSockets();
          if (msg.interrupt) pyodide.setInterruptBuffer(msg.interrupt);
          // The startup wheels (shipped as assets) are installed now; dataspatium.py imports pandas.
          return pyodide.loadPackage(msg.packages || [], { messageCallback: quiet, errorCallback: quiet });
        }).then(function () {
          var python = pyodide.runPython('import sys; sys.version.split(" ")[0]');
          // The last thing before the first code of the script: see `seal`.
          var value = { value: { version: String(pyodide.version), python: String(python) } };
          if (!msg.closed) { self.dataspatiumCommand = askCommand; return value; }
          // The policy of the closed frame is tried, not believed: the page's lets this address through, the frame's does not. A
          // browser that did not take it runs no script.
          return self.fetch('data:,').then(function () { return true; }, function () { return false; }).then(function (open) {
            if (open) throw new Error('the closed worker is not closed');
            room = msg.closed; self.__dataspatium.seal();
            return value;
          });
        });
      },
      run: function (msg) {
        // Wheels the code imports are fetched through the asset shim; a failure leaves Python to report the module.
        return pyodide.loadPackagesFromImports(msg.code, { messageCallback: quiet, errorCallback: quiet }).catch(quiet)
          .then(function () { return pyodide.runPythonAsync(msg.code); })
          .then(function (value) { return { value: reprOf(value) }; });
      },
      eval: function (msg) {
        var v = pyodide.runPython(msg.code);
        var text = v === undefined || v === null ? null : String(v);
        if (v && typeof v.destroy === 'function') { try { v.destroy(); } catch (e) { /* ignore */ } }
        return { value: text };
      },
      packages: function (msg) {
        return pyodide.loadPackage(msg.names, { messageCallback: quiet, errorCallback: quiet }).then(function (loaded) {
          var names = [];
          try { for (var i = 0; i < loaded.length; i++) names.push(String(loaded[i].name || loaded[i])); } catch (e) { /* older shape */ }
          return { value: names };
        });
      },
      fs: function (msg) {
        var FS = pyodide.FS;
        switch (msg.op) {
          // A model opened lazily goes on reading its file (_ifc_open_lazily): what is written at the same place is another file, never that one changed.
          case 'write': try { FS.unlink(msg.path); } catch (e) { /* nothing there */ } FS.writeFile(msg.path, new Uint8Array(msg.bytes), { canOwn: true }); return {}; // handed over: no second copy
          case 'read': { var bytes = FS.readFile(msg.path); var own = bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer; return { value: own, transfer: [own] }; }
          case 'splice': { // a file with pieces made in it (the wheel's _ifc_pieces): put together once, straight from the file it was
            var told = FS.readFile(msg.path); var cut = told.indexOf(10); var list = JSON.parse(new TextDecoder().decode(told.subarray(0, cut))); var node = FS.lookupPath(msg.from).node;
            var was = node.contents instanceof Uint8Array ? node.contents.subarray(0, node.usedBytes) : FS.readFile(msg.from);
            var made = new Uint8Array(list.reduce(function (n, x) { return n + x[2] - x[1]; }, was.length)); var to = 0; var at = 0; var came = cut + 1;
            list.concat([[was.length, 0, 0]]).forEach(function (x) {
              made.set(was.subarray(at, x[0]), to); to += x[0] - at; made.set(told.subarray(came, came + x[2]), to); to += x[2]; came += x[2]; at = x[0] + x[1];
            });
            return { value: made.buffer, transfer: [made.buffer] };
          }
          case 'mkdir': FS.mkdirTree(msg.path); return {};
          case 'list': return { value: FS.readdir(msg.path).filter(function (n) { return n !== '.' && n !== '..'; }) };
          case 'unlink': try { FS.unlink(msg.path); } catch (e) { /* missing */ } return {};
          case 'exists': return { value: !!FS.analyzePath(msg.path).exists };
          default: throw new Error('Unknown fs operation ' + msg.op);
        }
      },
    };

    // A native fault met outside a call's own answer (in a task Pyodide runs by itself) leaves that call waiting for ever.
    self.addEventListener('unhandledrejection', function (ev) {
      var err = ev.reason;
      if (err && (err.pyodide_fatal_error || err instanceof WebAssembly.RuntimeError)) post({ type: 'died', error: String(err.message || err) });
    });
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      // The worker shim takes the answers about the internet; one that reaches this handler was made in the worker, and an
      // "Unknown message" result for its id would fail an unrelated request.
      if (msg.type === 'net-reply') return;
      if (msg.type === 'command-reply') { var told = asked.get(msg.id); if (told) { asked.delete(msg.id); told(String(msg.answer)); } return; }
      var fn = handlers[msg.type];
      if (!fn) { post({ type: 'result', id: msg.id, ok: false, error: 'Unknown message ' + msg.type }); return; }
      Promise.resolve().then(function () { return fn(msg); }).then(function (res) {
        res = res || {};
        post({ type: 'result', id: msg.id, ok: true, value: res.value === undefined ? null : res.value }, res.transfer);
      }, function (err) {
        post({ type: 'result', id: msg.id, ok: false, error: cleanTraceback((err && err.message) || String(err)), errorType: (err && err.type) || '',
          // A native fault ends Pyodide for good: it says so on the error, and in words to every call after it.
          fatal: !!(err && err.pyodide_fatal_error) || /Pyodide already .*failed/.test(String((err && err.message) || '')) });
      });
    };
  }

  D.define('engines/python', ['engines/python/catalog', 'platform/consent', 'engines/python/wasm-locals', 'engines/python/row-check'], (catalog, consent, wasmLocals, rowCheck) => {
    /** The worker's script: first what keeps a huge function's compilation from taking gigabytes, then the worker itself. */
    const workerSource = (plain = false) => (plain ? '' : wasmLocals.source() + '\n') + rowCheck.source() + D.workers.functionSource(dataspatiumPythonWorker);
    /** Rough size of the startup wheels (numpy, pandas, micropip and their dependencies), for the progress text. */
    const STARTUP_SIZE = 8.2e6;
    /** What a closed engine lets out, in characters: printed text in all, an error, and one result. */
    const CLOSED = { text: 20000, error: 4000, value: 5e6 };
    /** What a worker says, when it is text; anything else it may send says nothing. @param {any} v */
    const textOf = (v) => (typeof v === 'string' ? v : '');

    class PythonEngine {
      /** @param {{closed?: boolean, plain?: boolean}} [options] closed: without internet and without packages (see the top of this file); plain: modules are compiled as they came (for the tests' comparison, see wasm-locals) */
      constructor(options = {}) {
        this.closed = !!options.closed; this.plain = !!options.plain;
        /** How many times it has been closed: a start under way sees that it is no longer wanted. */
        this.turn = 0;
        /** @type {any} */ this.worker = null;
        /** @type {Promise<PythonEngine>|null} */ this.ready = null;
        this.startupMs = 0;
        this.version = '';
        this.python = '';
        /** Whether running code can be interrupted (a cross-origin isolated page: SharedArrayBuffer). */
        this.interruptible = false;
        /** @type {Uint8Array|null} */ this.interruptBuffer = null;
        this.seq = 0;
        /** @type {Map<number, {resolve: Function, reject: Function}>} */ this.pending = new Map();
        /** @type {Set<string>} asset names already in the worker */ this.shipped = new Set();
        /**
         * Set when the person refuses one of the worker's questions about the internet: its further questions are refused unasked
         * until the next command (run or eval) or a restart, so a flood ends with one answer. A no for the session only.
         */
        this.netRefused = false;
        /**
         * Set by the bridge for a command nobody watches (a flow at start, `ask: false`), and cleared by the next command that
         * someone runs: until then the worker's wheel requests and internet questions are answered from the consents already
         * kept and never asked, also for tasks the command leaves running. data/python-bridge keeps one command at a time.
         */
        this.unattended = false;
        /** Its code is an AI's (data/ai-engines): every address it wants is asked about as such, also the pinned ones, and a yes holds for the host while that code runs. */ this.forAi = false; /** @type {Set<string>} */ this.allowed = new Set();
        this.handlers = {
          stdout: (/** @type {string} */ _text) => {},
          stderr: (/** @type {string} */ _text) => {},
          progress: (/** @type {{received: number, total: number}} */ _info) => {},
          told: (/** @type {{done: number, total: number}} */ _info) => {},
          closed: (/** @type {Error} */ _err) => {},
          // Nobody answers for the app's commands until the bridge says who does.
          command: async (/** @type {string} */ _name, /** @type {string} */ _args) => (/** @type {any} */ ({ ok: false, error: D.t('code.command.none') })),
        };
      }

      /** Register a handler: stdout, stderr, progress (downloads), told (how far a job has come), closed (the worker died), command (the code asks for one of the app's commands: answers it). */
      on(event, fn) { this.handlers[event] = fn; return this; }

      /**
       * Start Python (idempotent; a failed start is retried by the next call). `ask: false` (a flow at start): the runtime and
       * the startup wheels come only from the cache or with a consent already kept, and the start fails with a ConsentError
       * otherwise.
       * @param {{ask?: boolean}} [options]
       */
      start(options = {}) {
        if (!this.ready) {
          this.unattended = options.ask === false;
          const mine = this.ready = this.boot().catch((err) => { if (this.ready === mine) this.ready = null; throw err; });
        }
        return this.ready;
      }

      async boot() {
        const t0 = performance.now(); const turn = this.turn;
        const ask = this.unattended ? false : undefined;
        const files = new Map();
        const total = catalog.RUNTIME_SIZE + (this.closed ? 0 : STARTUP_SIZE);
        const onProgress = (info) => {
          files.set(info.id, info.received);
          let sum = 0;
          for (const v of files.values()) sum += v;
          this.handlers.progress({ received: sum, total });
        };
        // Runtime and startup wheels: from the component cache, or downloaded after consent.
        // One question for them all: it names the whole, so a yes that is not remembered holds for every one of the files.
        const [runtime, startup] = await consent.during(async () => [await catalog.ensureRuntime({ onProgress, ask }), this.closed ? { assets: [] } : await catalog.ensurePackages(catalog.STARTUP, { onProgress, ask })]);
        const initial = runtime.concat(startup.assets);
        const namespace = this.closed ? 'pyodide-closed' : 'pyodide';
        // The worker's own, not its namespace's: with another Python beside this one, each one's questions go to its own engine (P-3206).
        const provider = this.closed ? { initial: async () => initial, request: async () => false } : {
          initial: async () => initial,
          // A wheel the worker asks for later (an import the scanner did not see) is fetched the same way; while a command nobody
          // watches is the last one, only from the cache or with a consent already kept (unattended).
          request: (name) => catalog.provideFile(name, this.unattended ? { ask: false } : {}),
          // net 'fetch': the worker's fetch asks here before it reaches an address (see the top of this file).
          net: (url, options) => this.allowNet(url, options),
        };
        this.netRefused = false;
        const frame = this.closed ? await D.workers.closedFrame() : undefined;
        // Closed while the files or the frame were on their way: a worker made now would never be ended.
        if (turn !== this.turn) { if (frame) frame.remove(); throw new Error(D.t('python.err.closed')); }
        let made = /** @type {any} */ (null); let info = /** @type {any} */ (null);
        // A start that fails leaves neither a worker nor a hidden frame behind: the next one makes its own.
        try {
          made = this.worker = D.workers.create({ frame, namespace, provider, source: workerSource(this.plain), name: namespace === 'pyodide' ? 'python' : namespace, net: this.closed ? 'none' : 'fetch', netText: D.t('python.net.blocked'), redirectText: D.t('python.net.redirect'), evalAsScript: true });
          this.worker.onmessage = (ev) => this.onMessage(ev.data);
          this.worker.onerror = (ev) => this.fail(new Error('Python worker: ' + ((ev && ev.message) || 'error')));
          this.interruptible = !!(D.capabilities && D.capabilities.sharedArrayBuffer);
          if (this.interruptible) this.interruptBuffer = new Uint8Array(new SharedArrayBuffer(1));
          for (const n of initial) this.shipped.add(n);
          info = await this.request({ type: 'init', interrupt: this.interruptBuffer, packages: this.closed ? [] : catalog.STARTUP, closed: this.closed ? CLOSED : null });
        } catch (err) {
          if (made) { try { made.terminate(); } catch (_err) { /* ignore */ } if (this.worker === made) this.worker = null; } else if (frame) frame.remove();
          throw err;
        }
        this.version = info.value.version;
        this.python = info.value.python;
        this.startupMs = performance.now() - t0;
        D.log('python', 'Pyodide', this.version, '(Python', this.python + ') ready in', Math.round(this.startupMs), 'ms');
        return this;
      }

      onMessage(msg) {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'stream') { this.handlers[msg.kind === 'stderr' ? 'stderr' : 'stdout'](textOf(msg.text)); return; }
        if (msg.type === 'told') { if (Number.isFinite(msg.done) && msg.total > 0) this.handlers.told({ done: msg.done, total: msg.total }); return; }
        if (msg.type === 'died') { this.crash(textOf(msg.error)); return; }
        if (msg.type === 'command') { void this.answerCommand(msg); return; }
        if (msg.type !== 'result') return;
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.ok) { p.resolve(msg); return; }
        if (msg.fatal) { this.crash(textOf(msg.error), p); return; }
        const err = /** @type {any} */ (new Error(textOf(msg.error) || 'Python error'));
        err.pythonType = textOf(msg.errorType);
        p.reject(err);
      }

      /** The code's question for one of the app's commands, answered to the worker that asked. @param {any} msg */
      async answerCommand(msg) {
        if (this.closed) return;
        const worker = this.worker; let answer;
        try { answer = await this.handlers.command(textOf(msg.name), textOf(msg.args)); } catch (err) { answer = { ok: false, error: String((err && err.message) || err) }; }
        if (worker && this.worker === worker) worker.postMessage({ type: 'command-reply', id: msg.id, answer: JSON.stringify(answer) });
      }

      /**
       * Python code wants to fetch `url` (pyfetch, micropip, js.fetch, requests through fetch): allowed with the user's consent,
       * for its host. The worker then sends the very Request it asked about without following a redirect, since the browser would
       * not show where one leads before going there (platform/worker-shim); the call shows in the
       * network log (platform/workers), with the end and status the worker reports. After a refusal the worker's further questions
       * are refused unasked until the next command (see netRefused); `wanted()` drops a question whose worker has ended. While a
       * command nobody watches is the last one (unattended), nothing is asked: only a consent already kept lets it through.
       * @param {string} url @param {{wanted?: () => boolean}} [options] @returns {Promise<boolean>}
       */
      async allowNet(url, options = {}) {
        // An address only a person uses is not asked about: the code gets no, whoever wrote it.
        if (D.require('platform/person-addresses').isPersons(url)) { D.log('python', D.t('api.err.person'), url); return false; }
        if (this.netRefused) { D.log('python', 'internet access refused, as earlier in this command', url); return false; }
        // The one place that says which consent covers Python's internet (F102 a): components for the pinned addresses only, and
        // otherwise Python code reaching the internet, asked and remembered per host.
        const purpose = catalog.pinnedNet(url) && !this.forAi ? 'components' : 'python'; const host = consent.hostOf(url); const { allowed } = this; if (this.forAi && allowed.has(host)) return true;
        try { await consent.require(purpose, { host, label: String(url), wanted: options.wanted, ask: this.unattended ? false : undefined, ai: this.forAi }); allowed.add(host); return true; }
        catch (err) {
          if (err && err.name === 'ConsentError') this.netRefused = true;
          D.log('python', 'internet access refused', url, (err && err.message) || err);
          return false;
        }
      }

      /**
       * Send a request to the worker. A run or eval is the person's next command and ends a refusal of the worker's questions about
       * the internet, unless it is the tail of the previous one (`sameCommand`, as the plots collected after a run).
       */
      request(msg, transfer, options = {}) {
        if (!this.worker) return Promise.reject(new Error(D.t('python.err.closed')));
        if ((msg.type === 'run' || msg.type === 'eval') && !options.sameCommand) { this.netRefused = false; this.allowed = new Set(); }
        const id = ++this.seq;
        return new Promise((resolve, reject) => {
          this.pending.set(id, { resolve, reject });
          this.worker.postMessage(Object.assign({ id }, msg), transfer || []);
        });
      }

      /**
       * Run code in the session's main namespace. Resolves with the repr of the last expression (null when none);
       * a Python exception comes back as {ok: false, error} with the cleaned traceback.
       * @returns {Promise<{ok: boolean, value?: string|null, error?: string, errorType?: string}>}
       */
      async run(code) {
        try {
          const r = await this.request({ type: 'run', code: String(code) });
          return { ok: true, value: r.value };
        } catch (err) {
          if (!this.worker) throw err;
          return { ok: false, error: err.message, errorType: err.pythonType || '' };
        }
      }

      /**
       * Evaluate an expression synchronously in the worker and parse its text as JSON (null for None).
       * @param {string} code @param {{sameCommand?: boolean}} [options] sameCommand: part of the command before (see request)
       */
      async evalJson(code, options = {}) {
        const r = await this.request({ type: 'eval', code: String(code) }, undefined, options);
        return r.value === null || r.value === undefined ? null : JSON.parse(String(r.value));
      }

      /**
       * Write a file into Python's file system. The buffer is transferred, so pass a copy if it is needed later.
       * @param {string} path @param {ArrayBuffer|Uint8Array} bytes
       */
      async writeFile(path, bytes) {
        const buf = bytes instanceof ArrayBuffer ? bytes : (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : (await D.require('platform/turns').copy(bytes)).buffer);
        await this.request({ type: 'fs', op: 'write', path, bytes: buf }, [buf]);
      }
      /** @returns {Promise<Uint8Array>} */
      async readFile(path) { return new Uint8Array((await this.request({ type: 'fs', op: 'read', path })).value); }
      /** The file `from` with the pieces told at `path` made in it. @param {string} from @param {string} path @returns {Promise<Uint8Array>} */
      async readSpliced(from, path) { return new Uint8Array((await this.request({ type: 'fs', op: 'splice', from, path })).value); }
      async mkdir(path) { await this.request({ type: 'fs', op: 'mkdir', path }); }
      /** @returns {Promise<string[]>} names in a directory (empty when it does not exist) */
      async listdir(path) { try { return (await this.request({ type: 'fs', op: 'list', path })).value || []; } catch (_err) { return []; } }
      async unlink(path) { await this.request({ type: 'fs', op: 'unlink', path }); }
      async exists(path) { return !!(await this.request({ type: 'fs', op: 'exists', path })).value; }

      /** Load Pyodide packages (their wheels must be shipped or providable). @returns {Promise<string[]>} */
      async loadPackages(names) { return (await this.request({ type: 'packages', names })).value || []; }

      /** Send assets (wheels) to the worker; already shipped ones are skipped unless `force`. */
      async shipAssets(names, options = {}) {
        const assets = names.filter((a) => options.force || !this.shipped.has(a));
        if (assets.length && this.worker) {
          await D.workers.sendAssets(this.worker, assets, false);
          for (const a of assets) this.shipped.add(a);
        }
        return assets;
      }

      /** Ask Python to raise KeyboardInterrupt (only with SharedArrayBuffer, see `interruptible`). */
      interrupt() { if (this.interruptBuffer) this.interruptBuffer[0] = 2; }
      /** An interrupt that came too late for its work must not stop the next. */
      settle() { if (this.interruptBuffer) this.interruptBuffer[0] = 0; }

      /** Python has died of a native fault: the worker is closed, and what waits is told so in the person's words. @param {string} cause @param {{reject: (err: Error) => void}} [first] */
      crash(cause, first) {
        D.log('python', 'Python died', cause);
        const w = this.worker; const err = new Error(D.t('python.err.fatal'));
        this.worker = null; this.ready = null;
        if (w) { try { w.terminate(); } catch (_err) { /* ignore */ } }
        if (first) first.reject(err);
        this.fail(err);
      }

      fail(err) {
        for (const p of this.pending.values()) p.reject(err);
        this.pending.clear();
        this.handlers.closed(err);
      }

      /** Stop the worker; a new start() boots a fresh session (and re-reads cached components). */
      async close() {
        const w = this.worker;
        this.worker = null; this.ready = null; this.turn++; this.allowed = new Set();
        const err = new Error(D.t('python.err.closed'));
        for (const p of this.pending.values()) p.reject(err);
        this.pending.clear();
        if (w) { try { w.terminate(); } catch (_err) { /* ignore */ } }
      }
    }
    return { PythonEngine, workerSource };
  });
})();
