// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tiny browser test harness. Tests register with `test(name, fn, timeoutMs, options)`; `run()` executes them
 * sequentially, renders results and prints the machine-readable lines tools/run-tests.ps1 looks for.
 * Parameters in the address choose a subset (all of them together):
 *   `?only=word1,word2`      the tests whose names contain one of the words;
 *   `?files=a.test.js,b`     the tests of these files (with or without `.test.js`); every file is still loaded;
 *   `?shard=2/3`             the second of three parts of the files, split by their time (tests/weights.js);
 *   `?serial=skip|only`      leave out, or run only, the files with a test marked `{serial: true}`;
 *   `?lines=1`              every line is kept in DATASPATIUM_LINES too (tests/setup.js), for a browser whose console nobody
 *                            can read (tools/safari_tests.py);
 *   `?canvas=none`         the browser gives no canvas on this machine (tools/safari_tests.py has tried a page without the app), or
 *         `software`         only one in memory, which tests/setup.js then asks for everywhere: a
 *                            test that was refused one is told as not run, never as passed or failed;
 *   `?timings=1`             a line `DATASPATIUM-TIME: <file> <ms> <tests>` per file after the summary.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/harness', [], () => {
    /** @type {Array<{name: string, fn: Function, timeoutMs: number, file: string, serial: boolean}>} */
    const tests = [];
    /** The file tests/start.js is loading; each test belongs to it. */
    let loadingFile = '';
    /** Where the run is: the test, its file and the files still to come (progress). @type {{test: string, file: string, left: string[]}|null} */
    let at = null;

    /**
     * Register a test. `options.serial` marks a test that measures time (the 50 ms limit of the main thread, "in under 5
     * seconds"): its whole file then runs alone in a parallel run, never beside other browsers (tools/run-tests.ps1 -Jobs).
     * @param {string} name @param {Function} fn @param {number} [timeoutMs] @param {{serial?: boolean}} [options]
     */
    function test(name, fn, timeoutMs = 20000, options = {}) {
      tests.push({ name, fn, timeoutMs, file: loadingFile, serial: !!(options && options.serial) });
    }

    /** @type {Map<string, string[]>} */ const own = new Map();
    /** Settings of the app, or in the browser's storage (`dataspatium.…`), that the tests of the file being loaded change: when its last test has run each is as it was before the first. @param {...string} keys */
    function restores(...keys) { own.set(loadingFile, (own.get(loadingFile) || []).concat(keys)); }
    /** @param {string} file @param {Map<string, string>} was what `around` told of the settings before the file */
    async function putBack(file, was) {
      const table = (await D.require('platform/storage/idb').open()).settings;
      for (const key of own.get(file) || []) {
        // The browser's own storage, for what must be known before the app's is open (the look): a test that puts back the value the app answers writes the default where there was nothing.
        if (key.startsWith('dataspatium.')) { const old = was.get(key); if (old === undefined) localStorage.removeItem(key); else localStorage.setItem(key, old); continue; }
        const before = was.get('app ' + key); const now = await table.get(key); if (before === undefined) { if (now) await table.delete(key); } else if (JSON.stringify(now) !== before) await table.put(JSON.parse(before));
      }
    }

    /** @param {string} file the file tests/start.js loads next; the tests it registers belong to it. */
    function loading(file) { loadingFile = file; }

    /**
     * An expected text of the write tools' describe, written with decimal points and (x, y), as the language in use writes it: a
     * decimal comma, and then semicolons between a point's coordinates (P-444). @param {string} text
     */
    function said(text) {
      const sign = D.require('ui/i18n').formatNumber(1.5).charAt(1);
      if (sign === '.') return text;
      return text.replace(/\((-?[\d.]+(?:, -?[\d.]+)+)\)/g, (_all, point) => `(${point.replace(/, /g, '; ')})`).replace(/(\d)\.(\d)/g, `$1${sign}$2`);
    }

    const assert = {
      ok(value, message) { if (!value) throw new Error(message || 'expected truthy value, got ' + String(value)); },
      equal(actual, expected, message) {
        if (actual !== expected) throw new Error((message ? message + ': ' : '') + 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
      },
      deepEqual(actual, expected, message) {
        const a = JSON.stringify(actual); const b = JSON.stringify(expected);
        if (a !== b) throw new Error((message ? message + ': ' : '') + 'expected ' + b + ', got ' + a);
      },
      async throws(fn, pattern) {
        try { await fn(); } catch (err) {
          if (pattern && !pattern.test(String(err && err.message))) throw new Error('error did not match ' + pattern + ': ' + err.message);
          return;
        }
        throw new Error('expected an error');
      },
    };

    /** Seconds a file without a measured weight counts as (about the median file). */
    const DEFAULT_WEIGHT = 1;

    /**
     * Splits files into n parts of about the same time: the heaviest file first, each into the part with the least so far,
     * ties to the lower part. The same files and weights give the same parts every time.
     * @param {string[]} files @param {Record<string, number>} weights seconds per file @param {number} n
     * @returns {string[][]}
     */
    function partition(files, weights, n) {
      const parts = Array.from({ length: Math.max(1, n) }, () => ({ files: /** @type {string[]} */ ([]), load: 0 }));
      const order = files.map((f, i) => ({ f, i, w: Number(weights[f]) >= 0 ? Number(weights[f]) : DEFAULT_WEIGHT }))
        .sort((a, b) => b.w - a.w || a.i - b.i);
      for (const x of order) {
        let k = 0;
        for (let j = 1; j < parts.length; j++) if (parts[j].load < parts[k].load) k = j;
        parts[k].files.push(x.f); parts[k].load += x.w;
      }
      // Each part keeps the files in the order of the suite.
      return parts.map((p) => files.filter((f) => p.files.includes(f)));
    }

    /** `a`, `a.test.js` and `tests/a.test.js` name the same file. @param {string} name */
    const fileName = (name) => { const s = name.trim().replace(/^\.?\/?tests\//, ''); return /\.js$/.test(s) ? s : s + '.test.js'; };

    /**
     * The tests the parameters choose, in the order they registered, and the problems with the parameters.
     * @param {Array<{name: string, file: string, serial: boolean}>} all
     * @param {URLSearchParams} params
     * @param {Record<string, number>} weights
     * @returns {{tests: any[], errors: string[]}}
     */
    function pick(all, params, weights) {
      const errors = [];
      const words = (key) => (params.get(key) || '').split(',').map((s) => s.trim()).filter(Boolean);
      let chosen = all;
      const files = Array.from(new Set(all.map((t) => t.file)));
      const named = words('files').map(fileName);
      if (named.length) {
        for (const f of named) if (!files.includes(f)) errors.push('files: no tests in ' + f);
        chosen = chosen.filter((t) => named.includes(t.file));
      }
      const serialFiles = new Set(all.filter((t) => t.serial).map((t) => t.file));
      const serial = params.get('serial');
      if (serial === 'skip') chosen = chosen.filter((t) => !serialFiles.has(t.file));
      else if (serial === 'only') chosen = chosen.filter((t) => serialFiles.has(t.file));
      else if (serial) errors.push('serial: skip or only, not ' + serial);
      const shard = params.get('shard');
      if (shard) {
        const m = /^(\d+)\/(\d+)$/.exec(shard);
        if (!m || +m[1] < 1 || +m[1] > +m[2]) errors.push('shard: i/n with 1 <= i <= n, not ' + shard);
        else {
          const part = partition(Array.from(new Set(chosen.map((t) => t.file))), weights, +m[2])[+m[1] - 1];
          chosen = chosen.filter((t) => part.includes(t.file));
        }
      }
      const only = words('only');
      if (only.length) chosen = chosen.filter((t) => only.some((w) => t.name.includes(w)));
      return { tests: chosen, errors };
    }

    /**
     * How far a test's deadline moves on when a download reports progress: the time the rest should take at the measured
     * speed with a margin, at least 30 s and at most 20 minutes. A stalled download stops extending.
     * @param {{remaining: number|null, received: number}} summary from D.downloads.summary()
     */
    function extensionFor(summary) {
      if (!summary || !summary.received) return 0;
      const rest = summary.remaining === null ? 60 : summary.remaining;
      return Math.min(20 * 60000, Math.max(30000, rest * 1500));
    }

    /** Rejects at the deadline; downloads in flight (D.downloads) push the deadline on, so a slow network is not a failure. */
    function deadlineFor(t) {
      let deadline = Date.now() + t.timeoutMs;
      let extended = 0;
      let lastReceived = -1;
      const dl = D.downloads;
      const unsub = dl && dl.onChange ? dl.onChange((items) => {
        if (!items.length) return;
        const summary = dl.summary();
        if (summary.received === lastReceived) return;
        lastReceived = summary.received;
        const next = Date.now() + extensionFor(summary);
        if (next > deadline) { extended += next - deadline; deadline = next; }
      }) : null;
      let timer = null;
      const promise = /** @type {any} */ (new Promise((_, rej) => {
        const tick = () => {
          if (Date.now() >= deadline) rej(new Error('timeout after ' + t.timeoutMs + ' ms' + (extended ? ' (+' + Math.round(extended / 1000) + ' s while downloading)' : '')));
          else timer = setTimeout(tick, 250);
        };
        timer = setTimeout(tick, 250);
      }));
      promise.stop = () => { clearTimeout(timer); if (unsub) unsub(); };
      return promise;
    }

    /**
     * How often a test that takes long is named in the log while it runs (P-3131): a page that is stopped from outside says no more of what it
     * was doing, and what the browser itself writes comes last in the log whenever it was written.
     */
    const STILL_MS = 120000;
    /**
     * `work`, or an error of its own after `ms`, when `stuck` has put right what later tests need and says what was found.
     * @template T @param {Promise<T>} work @param {number} ms @param {string} what @param {() => string|Promise<string>} stuck @returns {Promise<T>}
     */
    async function within(work, ms, what, stuck) {
      let timer = 0; work.catch(() => {});
      const late = new Promise((_r, reject) => { timer = setTimeout(async () => { const said = await Promise.resolve().then(stuck).catch(String); reject(new Error(`${what} has not come in ${Math.round(ms / 1000)} s: ${said}`)); }, ms); });
      try { return await Promise.race([work, /** @type {Promise<any>} */ (late)]); } finally { clearTimeout(timer); }
    }

    /** Browser noise that is no error in the app: ResizeObserver reports a loop it already resolved. */
    const BENIGN = /ResizeObserver loop/;

    /** What the app says when the browser gives no picture, and what Safari's worker says when it cannot hand over what R has drawn. */
    const NO_PICTURE = () => ['model.err.webgl', 'r.err.picture'].map((key) => D.require('ui/i18n').t(key).slice(0, 40)).concat('unknown transient reason');
    let copies = 0;
    /** How many times a 3D view has been copied to a canvas or made into a picture (countRefusals counts them). */
    const drawn3d = () => copies;
    const is3d = (/** @type {any} */ c) => !!(c && c.dmLight);
    /** Counts each time the browser refuses to read or repeat a canvas (?canvas=none). @returns {() => number} */
    function countRefusals() {
      let n = 0;
      const wrap = (/** @type {any} */ proto, /** @type {string} */ name) => { const own = proto[name]; proto[name] = function (/** @type {any[]} */ ...args) { try { return own.apply(this, args); } catch (err) { n++; throw err; } }; };
      for (const Context of [CanvasRenderingContext2D, /** @type {any} */ (globalThis).OffscreenCanvasRenderingContext2D]) if (Context) { wrap(Context.prototype, 'getImageData'); wrap(Context.prototype, 'createPattern'); wrap(Context.prototype, 'drawImage'); }
      const Offscreen = /** @type {any} */ (globalThis).OffscreenCanvas;
      if (Offscreen && Offscreen.prototype.convertToBlob) { const own = Offscreen.prototype.convertToBlob; Offscreen.prototype.convertToBlob = function (/** @type {any[]} */ ...args) { const made = own.apply(this, args); made.catch(() => { n++; }); return made; }; }
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (/** @type {any[]} */ ...args) { if (is3d(args[0])) copies++; return /** @type {any} */ (draw).apply(this, args); };
      const canvas = /** @type {any} */ (HTMLCanvasElement.prototype); const context = canvas.getContext;
      canvas.getContext = function (/** @type {string} */ kind, /** @type {any[]} */ ...rest) { const got = context.call(this, kind, ...rest); if (/^webgl/.test(kind) && got) this.dmLight = true; return got; };
      const blob = canvas.toBlob; const url = canvas.toDataURL;
      canvas.toBlob = function (/** @type {any} */ done, /** @type {any[]} */ ...rest) { return blob.call(this, (/** @type {any} */ b) => { if (!b) n++; done(b); }, ...rest); };
      canvas.toDataURL = function (/** @type {any[]} */ ...args) { const text = url.apply(this, args); if (text === 'data:,') n++; return text; };
      return () => n;
    }
    /**
     * Whether the browser still gives canvases, looked at after each test (P-1673): Safari has a limit for all of a page's canvases
     * together, and past it one of a single pixel fails. Told when it changes, with the largest that are still alive and where they were made.
     * @param {(line: string) => void} report
     */
    function watchCanvases(report) {
      /** @type {Array<{ref: WeakRef<any>, from: string}>} */
      let made = []; let works = /** @type {string|null} */ (null); let told = 0;
      const make = document.createElement;
      document.createElement = /** @type {any} */ (function (/** @type {any} */ name, /** @type {any} */ options) {
        const el = make.call(document, name, options);
        if (String(name).toLowerCase() === 'canvas') made.push({ ref: new WeakRef(el), from: (String(new Error().stack).split('\n').slice(1).find((x) => !/harness/.test(x)) || '').replace(/^.*?([\w.-]+\.js:\d+).*$/, '$1') });
        return el;
      });
      return { look(/** @type {string} */ where) {
        let now = 'yes';
        const c = make.call(document, 'canvas'); c.width = 2; c.height = 2;
        try { const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 2, 2); if (g.getImageData(0, 0, 1, 1).data[0] !== 255) now = 'blank'; } catch (err) { now = String((err && err.name) || err); }
        c.width = 0;
        const mb = (/** @type {number} */ px) => Math.round(px * 4 / 1e5) / 10; let sum = 0; const from = new Map(); const alive = [];
        for (const x of made) { const el = x.ref.deref(); if (!el) continue; alive.push(x); const px = el.width * el.height; sum += px; from.set(x.from, (from.get(x.from) || 0) + px); }
        made = alive;
        if (now === works && mb(sum) < told + 100) return;
        works = now; told = Math.max(told, mb(sum));
        report(`canvas | works: ${now} after ${where} :: ${alive.length} alive, ${mb(sum)} MB: ${[...from].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, px]) => `${f} ${mb(px)}`).join(', ')}`);
      } };
    }

    /**
     * @param {HTMLElement|null} listEl
     * @param {HTMLElement|null} summaryEl
     * @param {string[]} [broken] The test files that threw while they were loaded: each counts as a failure.
     */
    /** The modal dialogs open in the page, by what they say first: one left there makes the rest of the page inert for the tests after it (P-2147). @returns {Array<{el: HTMLDialogElement, words: string}>} */
    function leftOpen() {
      return Array.from(document.querySelectorAll('dialog[open]')).filter((x) => x.matches(':modal'))
        .map((x) => ({ el: /** @type {HTMLDialogElement} */ (x), words: String(x.getAttribute('aria-label') || x.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'a dialog without words' }));
    }

    /** What the app keeps beside the datasets, which stays when a dataset is removed. */
    const KEPT = ['Notebook', 'Chart', 'Dashboard', 'Script', 'Document', 'List'];
    /** All of it that there is now: the kind, the id and the name of each. @returns {Promise<Array<{k: string, id: string, name: string}>>} */
    async function kept() {
      if (!D.has || !D.has('platform/storage/idb')) return [];
      const idb = D.require('platform/storage/idb');
      return (await Promise.all(KEPT.map(async (k) => (await idb[`list${k}s`]()).map((/** @type {any} */ x) => ({ k, id: x.id, name: String(x.name || x.title || x.id) }))))).flat();
    }

    /**
     * What a file may change for those after it beside `kept`: the datasets, with those in the trash, and the settings, in the browser's storage, in the app's own and on the page
     * (language and look). Told by their names, never by what they hold: a setting can be a secret.
     * @returns {Promise<{datasets: Map<string, string>, settings: Map<string, string>}>}
     */
    async function around() {
      const datasets = new Map(); const settings = new Map(); const html = document.documentElement;
      for (const [k, v] of Object.entries(localStorage)) settings.set(k, v);
      for (const a of ['lang', 'data-theme']) settings.set('page ' + a, String(html.getAttribute(a)));
      if (D.has && D.has('platform/storage/idb')) {
        const d = await D.require('platform/storage/idb').open();
        for (const x of await d.datasets.toArray()) datasets.set(x.id, x.name + (x.trashed ? ' (in the trash)' : ''));
        for (const x of await d.settings.toArray()) settings.set('app ' + x.key, JSON.stringify(x));
      }
      return { datasets, settings };
    }
    /** Settings that change nothing for the files after: fetched components, the version and the time of the last copy, what is kept about one dataset, and the log of what an AI has done. */
    const OWN = /^app (component:|ailog|app\.lastVersion$|backup\.lastAt$|.*ds_[a-z0-9]+)/;
    /** Whether a setting says nothing: an empty list or text left where there was none changes nothing. @param {string|undefined} v */
    const empty = (v) => { if (v === undefined || v === '') return true; try { const x = JSON.parse(v); const y = x && typeof x === 'object' && 'value' in x ? x.value : x; return y === null || y === false || y === '' || (typeof y === 'object' && !Object.keys(y).length); } catch { return false; } };
    /**
     * A consent as it is kept, for a test that puts it back: consent.state answers 'granted' for all of them on the test page (tests/setup.js), and
     * one put back from that would stand granted for good, also in the browser of a person who has opened the page. @param {string} purpose
     */
    async function consentKept(purpose) { const v = await D.require('platform/storage/idb').getSetting('consent.' + purpose, null); return v === 'granted' || v === 'denied' ? v : null; }
    /** What differs between two of them, in words. @param {Awaited<ReturnType<typeof around>>} was @param {Awaited<ReturnType<typeof around>>} now */
    function differs(was, now) {
      const { datasets: a, settings: b } = was; const { datasets, settings } = now;
      return { datasets: [...datasets].filter(([id]) => !a.has(id)).map(([, name]) => `"${name}"`).concat([...a].filter(([id]) => !datasets.has(id)).map(([, name]) => `"${name}" is GONE, which was there before`)),
        settings: [...settings].filter(([k, v]) => !OWN.test(k) && b.get(k) !== v && !(empty(v) && empty(b.get(k)))).map(([k]) => k + (b.has(k) ? ' (changed)' : '')).concat([...b.keys()].filter((k) => !OWN.test(k) && !settings.has(k) && !empty(b.get(k))).map((k) => k + ' (gone)')) };
    }

    /** Takes away what has come since `before` was read with `kept`, for a walk that cannot know all it makes; what was there stays. @param {Awaited<ReturnType<typeof kept>>} before */
    async function takeAway(before) {
      const had = new Set(before.map((x) => x.k + x.id));
      for (const x of await kept()) if (!had.has(x.k + x.id)) await D.require('platform/storage/idb')[`delete${x.k}`](x.id);
    }

    async function run(listEl, summaryEl, broken = []) {
      let pass = 0; let fail = 0; let notRun = 0; const without = new Set();
      // An error or a rejection that nobody handles is a fault even when the test passes (F18 a): each one is reported with the
      // test that was running when it came, and counts as a failure.
      /** @type {Array<{test: string, text: string}>} */
      const stray = [];
      let current = '(before the first test)';
      const textOf = (x) => String((x && (x.stack || x.message)) || x);
      const onError = (ev) => { const text = textOf(ev.error || ev.message); if (!BENIGN.test(text)) stray.push({ test: current, text }); };
      const onRejection = (ev) => { const text = textOf(ev.reason); if (!BENIGN.test(text)) stray.push({ test: current, text }); };
      globalThis.addEventListener('error', onError);
      globalThis.addEventListener('unhandledrejection', onRejection);
      const report = (line) => {
        console.log('DATASPATIUM-LOG: ' + line);
        if (listEl) { const li = document.createElement('li'); li.className = line.startsWith('OK') ? 'ok' : 'fail'; li.textContent = line; listEl.appendChild(li); }
      };
      let params = new URLSearchParams('');
      try { params = new URLSearchParams(location.search); } catch (_e) { /* no location */ }
      const weights = D.has && D.has('tests/weights') ? D.require('tests/weights') : {};
      const chosen = pick(tests, params, weights);
      for (const b of broken) if (!BENIGN.test(b)) { fail++; report('FAIL | load :: ' + b.replace(/\s*\n\s*/g, ' | ')); }
      for (const e of chosen.errors) { fail++; report('FAIL | selection :: ' + e); }
      /** @type {Map<string, {ms: number, n: number}>} */
      const perFile = new Map();
      /** The dialogs already told of. @type {WeakSet<Element>} */ const open = new WeakSet();
      const order = Array.from(new Set(chosen.tests.map((t) => t.file)));
      const canvases = params.get('lines') ? watchCanvases(report) : null; if (canvases) canvases.look('(start)');
      const refusals = params.get('canvas') ? countRefusals() : null; if (refusals) report(params.get('canvas') === 'software' ? 'canvas | THE SOFTWARE CANVAS is used in this run: the graphics card gives none on this machine, also to a page without the app; a test that is refused one all the same is not run' : 'canvas | is unavailable on this machine, also to a page without the app: the tests that need one are not run');
      // Told after each file, never taken away here: the page can be opened in a person's own browser, whose charts and notebooks are there too.
      const there = async () => kept().catch(() => /** @type {Awaited<ReturnType<typeof kept>>} */ ([])); let known = new Set((await there()).map((x) => x.k + x.id)); let state = await around().catch(() => null);
      for (const t of chosen.tests) {
        current = t.name;
        if (!at || at.file !== t.file) at = { test: '', file: t.file, left: order.slice(order.indexOf(t.file) + 1) };
        at.test = t.name;
        // What points is the device's own again after a test that pressed with another pointer (ui/finger).
        if (D.has('ui/finger')) D.require('ui/finger').set('');
        // And the tool a test chose in Analysera is not the one the next begins with (ui/last-used).
        const TOOLS = 'dataspatium.analysis.tools'; const tools = localStorage.getItem(TOOLS); const CODE = 'dataspatium.analysis.code'; const code = localStorage.getItem(CODE);
        // And what a test did last in Dela is not where the next one begins (ui/modes/dela).
        const SHARED = 'dataspatium.dela.last'; const shared = localStorage.getItem(SHARED);
        const t0 = performance.now(); const before = refusals ? refusals() : 0; const before3d = drawn3d();
        let line;
        const deadline = deadlineFor(t);
        const slow = setInterval(() => console.log(`DATASPATIUM-LOG: STILL | ${t.file} | ${t.name} :: ${Math.round((performance.now() - t0) / 1000)} s`), STILL_MS);
        try {
          const detail = await Promise.race([t.fn(assert), deadline]).finally(() => { clearInterval(slow); if (deadline.stop) deadline.stop(); });
          pass++;
          line = `OK | ${t.name} :: ${detail === undefined ? 'ok' : String(detail)} (${Math.round(performance.now() - t0)} ms)`;
        } catch (err) {
          fail++;
          // A dialog that a failed test left open would be taken for their own by the tests after it.
          document.querySelectorAll('dialog[open]').forEach((x) => { try { /** @type {HTMLDialogElement} */ (x).close(); } catch { /* gone already */ } });
          // Firefox stacks do not include the message; print both.
          const message = String((err && err.message) || err);
          const stack = err && err.stack ? String(err.stack) : '';
          line = `FAIL | ${t.name} :: ${(stack.includes(message) ? stack : message + ' | ' + stack).replace(/\s*\n\s*/g, ' | ')}`;
        }
        // Safari on such a Mac draws in WebGL, but nothing can be copied out of it: a test that fails for that is not run either.
        const no3d = refusals && line.startsWith('FAIL') && (drawn3d() > before3d || NO_PICTURE().some((s) => line.includes(s)));
        if (refusals && (refusals() > before || no3d)) { without.add(t.name); notRun++; if (line.startsWith('OK')) pass--; else fail--; line = `NOT RUN | ${t.name} :: no canvas on this machine; it ended with ${line.slice(0, 4).trim()} ${line.slice(line.indexOf(' :: ') + 4, line.indexOf(' :: ') + 160)}`; }
        const f = perFile.get(t.file) || { ms: 0, n: 0 };
        f.ms += performance.now() - t0; f.n++; perFile.set(t.file, f);
        report(line);
        for (const [key, was] of [[TOOLS, tools], [CODE, code], [SHARED, shared]]) { if (was === null) localStorage.removeItem(/** @type {string} */ (key)); else localStorage.setItem(/** @type {string} */ (key), was); }
        const still = leftOpen(); const fresh = still.filter((x) => !open.has(x.el)); for (const x of still) open.add(x.el);
        if (fresh.length) report(`LEFT OPEN | ${t.name} :: ${fresh.map((x) => `"${x.words}"`).join(', ')}`);
        // The tests of a file may share a dialog; the next file begins without one.
        const next = chosen.tests[chosen.tests.indexOf(t) + 1];
        if (still.length && (!next || next.file !== t.file)) for (const x of still.reverse()) { try { x.el.close(); } catch { /* gone already */ } }
        // Nor with the messages of the one before: they take the room where its own would stand, and a reminder gives way to them.
        if (!next || next.file !== t.file) for (const x of document.querySelectorAll('.dm-toasts > .dm-toast')) x.remove();
        if (canvases) canvases.look(t.file + ': ' + t.name);
        // It would show in the lists of the tests after it, in this language and with its name.
        if (!next || next.file !== t.file) { const now = await there(); const stays = now.filter((x) => !known.has(x.k + x.id)); known = new Set(now.map((x) => x.k + x.id)); if (stays.length) report(`LEFT BEHIND | ${t.file} :: ${stays.map((x) => `${x.k} "${x.name}"`).join(', ')}`);
          if (state && own.has(t.file)) await putBack(t.file, state.settings).catch((err) => report(`SETTINGS not put back | ${t.file} :: ${err}`));
          const then = state; state = await around().catch(() => null); const other = then && state ? differs(then, state) : { datasets: [], settings: [] };
          if (other.datasets.length) report(`LEFT DATASETS | ${t.file} :: ${other.datasets.join(', ')}`); if (other.settings.length) report(`LEFT SETTINGS | ${t.file} :: ${other.settings.join(', ')}`); }
      }
      // Late errors from the last tests (a timer, a frame) still count.
      current = '(after the last test)';
      await new Promise((r) => setTimeout(r, 500));
      globalThis.removeEventListener('error', onError);
      globalThis.removeEventListener('unhandledrejection', onRejection);
      for (const s of stray) { if (without.has(s.test)) continue; fail++; report(`FAIL | uncaught during "${s.test}" :: ${s.text.replace(/\s*\n\s*/g, ' | ')}`); }
      if (params.get('timings')) for (const [file, f] of perFile) console.log(`DATASPATIUM-TIME: ${file} ${Math.round(f.ms)} ${f.n}`);
      const summary = `DATASPATIUM-TESTS: pass=${pass} fail=${fail}${refusals ? ' notrun=' + notRun : ''}`;
      console.log(summary);
      if (summaryEl) { summaryEl.textContent = summary; summaryEl.className = fail ? 'fail' : 'ok'; }
      return { pass, fail };
    }

    /**
     * Run the inline scripts of a page in a frame, in order, each from a blob: address: a srcdoc frame inherits the test page's
     * content policy, which has neither inline scripts nor, in the end, eval (P-192). @param {HTMLIFrameElement} frame
     */
    async function runPageScripts(frame) {
      const doc = /** @type {Document} */ (frame.contentDocument);
      for (const s of Array.from(doc.querySelectorAll('script:not([src])'))) {
        const type = s.getAttribute('type');
        if (type && !/javascript/.test(type)) continue;
        const url = URL.createObjectURL(new Blob([s.textContent || ''], { type: 'text/javascript' }));
        const own = doc.createElement('script'); own.nonce = s.nonce; // the page's own policy lets in what bears its number
        try {
          await new Promise((resolve, reject) => { own.onload = resolve; own.onerror = () => reject(new Error('the page\'s script did not run')); own.src = url; s.after(own); });
        } finally { URL.revokeObjectURL(url); own.remove(); }
      }
    }

    return { test, restores, putBack, leftOpen, differs, kept, consentKept, takeAway, runPageScripts, said, within, loading, run, progress: () => at, assert, extensionFor, partition, pick };
  });
})();
