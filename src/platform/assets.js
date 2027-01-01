// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Asset loader for embedded third-party resources.
 *
 * Binaries (wasm, R packages, fonts) and ES module text are shipped as JavaScript wrapper files in
 * vendor/ that call `Dataspatium.assets.register(name, encoding, payload)`. `vendor/manifest.js` maps
 * asset names to wrapper files, so assets load lazily by injecting a <script> tag, which works under
 * file:// where fetch() does not. Decoding uses Uint8Array.fromBase64 and DecompressionStream.
 *
 * Asset names look like `webr/R.wasm` or `webr-repo/bin/emscripten/contrib/4.6/PACKAGES`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /** @type {Map<string, {encoding: string, payload: string}>} raw registrations awaiting decode */
  const registry = new Map();
  /** @type {Map<string, {kind: 'text'|'binary', data: any}>} decoded assets */
  const decoded = new Map();
  /** @type {Map<string, Promise<void>>} wrapper file URL -> load promise */
  const loading = new Map();
  /** Loading progress: listeners get ({name, file, size, phase: 'load'|'done'|'error'}, assets still in flight). */
  const progressListeners = new Set();
  const inFlight = new Map();
  function notifyProgress(info) {
    const active = Array.from(inFlight.values());
    for (const fn of Array.from(progressListeners)) { try { fn(info, active); } catch (err) { console.error('[assets] progress listener failed', err); } }
  }
  /** @type {{assets: Record<string, any>, libraries: Record<string, any>}} */
  let manifestData = { assets: {}, libraries: {} };
  const base = () => globalThis.DATASPATIUM_BASE || '';

  function manifest(m) { manifestData = m; }

  /**
   * Declare additional assets outside vendor/manifest.js (for example presets shipped with the app).
   * @param {Record<string, {file: string, encoding: string, size?: number, library?: string}>} entries
   */
  function addEntries(entries) { Object.assign(manifestData.assets, entries); }

  /** Called by wrapper files in vendor/. */
  function register(name, encoding, payload) { registry.set(name, { encoding, payload }); }

  /** The page's turns while a large file is read (P-2070); before platform/turns is there, at the very start, the work goes on without them. */
  const pacing = () => (D.has('platform/turns') ? D.require('platform/turns').pace() : { due: () => false, rest: async () => {} });
  /** The most letters of base64 read at a time (whole groups of four), and the most bytes gathered before they become a Blob. */
  const LETTERS = 1 << 20; const GATHERED = 4 << 20;
  /** @param {string} b64 @returns {Uint8Array} */
  function decodeBase64(b64) {
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /** The bytes of a wrapper file's base64 (tools/wrap_assets.py writes it without breaks), a large one in turns. @param {string} b64 @returns {Promise<Uint8Array>} */
  async function base64InTurns(b64) {
    if (b64.length <= LETTERS) return decodeBase64(b64);
    const out = new Uint8Array(b64.length / 4 * 3 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0)); const turn = pacing();
    for (let from = 0, at = 0; from < b64.length; from += LETTERS) {
      if (turn.due()) await turn.rest();
      const part = decodeBase64(b64.slice(from, from + LETTERS)); out.set(part, at); at += part.length;
    }
    return out;
  }

  /** @param {Uint8Array} bytes @returns {Promise<Uint8Array>} */
  async function gunzip(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Inject a classic script and resolve when it has executed. */
  function loadScript(url) {
    const existing = loading.get(url);
    if (existing) return existing;
    const p = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = url;
      el.async = true;
      el.onload = () => { el.remove(); resolve(); };
      el.onerror = () => { el.remove(); loading.delete(url); reject(new Error('Could not load script ' + url)); };
      document.head.appendChild(el);
    });
    loading.set(url, p);
    return p;
  }

  /** Whether the wrapper files come over the network (served by a web server) rather than from the disk (file://). */
  const overNetwork = () => { try { return typeof location !== 'undefined' && location.protocol !== 'file:'; } catch (_e) { return false; } };
  // The browser's own fetch, taken before net-shim wraps it: loading the app's files is not API traffic to count or log, and a test
  // that spies on fetch to prove a tool stays offline must not see them either.
  const nativeFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null;

  /** Wrapper files being fetched, by URL: the assets of one bundle wait for one download of it, not one each. */
  const fetching = new Map();
  /**
   * Over http(s): fetch a wrapper file in chunks, so that the download shows its bytes, speed and time left and can be
   * aborted (platform/downloads), then run it as the classic script it is, from a blob: URL. Under file:// the file is on disk
   * and a script tag is used directly (fetch is blocked there). The received bytes are the wrapper file's, so the total is the
   * wrapper file's size too (`fileSize` in the manifests, written by tools/wrap_assets.py and tools/wrap_local.py), never the
   * asset's own `size`; without it the total is unknown. A file already being fetched is not fetched again.
   * @param {string} url @param {{name: string, size: number, fileSize?: number}} info @param {{fetch?: Function, silence?: number}} [options] a fetch and a
   *   shorter silence for tests; one that breaks off or falls silent fails with what to do, and the next call fetches it anew (P-3315)
   */
  function fetchScript(url, info, options = {}) {
    const running = fetching.get(url);
    if (running) return running;
    const p = fetchOnce(url, info, options).finally(() => fetching.delete(url));
    fetching.set(url, p);
    return p;
  }
  async function fetchOnce(url, info, options) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const downloads = D.downloads;
    const dl = downloads ? downloads.begin({ name: info.name, label: String(info.name).split('/')[0], total: info.fileSize || null, abort: () => { if (controller) controller.abort(); } }) : null;
    const doFetch = options.fetch || nativeFetch || globalThis.fetch.bind(globalThis);
    const heard = (/** @type {Promise<any>} */ p) => (downloads ? downloads.heard(p, { name: info.name, silence: options.silence, stop: () => { if (controller) controller.abort(); } }) : p);
    let lastNotify = 0;
    try {
      const res = await heard(doFetch(url, controller ? { signal: controller.signal } : undefined));
      if (!res || !res.ok) throw new Error('Could not load script ' + url + (res ? ' (' + res.status + ')' : ''));
      let blob;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        // What has arrived is there at once for each read, and so the reading never let the page in (P-2070): it goes in turns, and the
        // pieces become Blobs on the way, since a Blob made of Blobs copies nothing.
        const blobs = []; let chunks = []; let gathered = 0; const turn = pacing();
        let received = 0;
        for (;;) {
          const { done, value } = await heard(reader.read());
          if (done) break;
          if (turn.due()) await turn.rest();
          chunks.push(value); gathered += value.byteLength;
          if (gathered >= GATHERED) { blobs.push(new Blob(chunks)); chunks = []; gathered = 0; }
          received += value.byteLength;
          if (dl) dl.update(received);
          info.received = received;
          // The listeners (status bar, R console) redraw on each notice: a few times a second is plenty.
          if (Date.now() - lastNotify > 250) { lastNotify = Date.now(); notifyProgress(info); }
        }
        blob = new Blob(blobs.concat(new Blob(chunks)), { type: 'text/javascript;charset=utf-8' });
      } else blob = new Blob([await heard(res.arrayBuffer())], { type: 'text/javascript;charset=utf-8' });
      // A classic script from a blob: URL, not eval: the file runs just as from a script tag, with no new case for the
      // Content-Security-Policy that docs/sv/sakerhet.md promises.
      const blobUrl = URL.createObjectURL(blob);
      try { await loadScript(blobUrl); } finally { URL.revokeObjectURL(blobUrl); loading.delete(blobUrl); }
      if (dl) dl.done();
    } catch (err) {
      if (dl && !dl.aborted) dl.fail(err);
      if ((dl && dl.aborted) || (err && err.name === 'AbortError')) {
        const e = /** @type {any} */ (new Error(D.t ? D.t('assets.err.aborted', { name: info.name }) : 'The download of ' + info.name + ' was cancelled'));
        e.aborted = true;
        throw e;
      }
      throw err;
    }
  }

  async function ensureRegistered(name) {
    if (registry.has(name)) return;
    const entry = manifestData.assets[name];
    if (!entry) throw new Error('Unknown asset: ' + name);
    if (entry.provided) throw new Error('Provided asset ' + name + ' is no longer in memory');
    const url = base() + entry.file;
    const info = { name, file: entry.file, size: entry.size || 0, fileSize: entry.fileSize || 0, received: 0, phase: 'load', at: Date.now() };
    inFlight.set(name, info);
    notifyProgress(info);
    try {
      if (overNetwork()) await fetchScript(url, info);
      else await loadScript(url);
      if (!registry.has(name)) {
        // The wrapper ran earlier and its payload was consumed; load it again.
        loading.delete(url);
        if (overNetwork()) await fetchScript(url, info); else await loadScript(url);
        if (!registry.has(name)) throw new Error('Asset ' + name + ' was not registered by ' + entry.file);
      }
    } catch (err) {
      inFlight.delete(name);
      notifyProgress(Object.assign({}, info, { phase: 'error' }));
      throw err;
    }
    inFlight.delete(name);
    notifyProgress(Object.assign({}, info, { phase: 'done' }));
  }

  /**
   * Decode an asset to {kind, data}. Binary data is an ArrayBuffer, text a string.
   * @param {string} name
   * @returns {Promise<{kind: 'text'|'binary', data: any}>}
   */
  /** @type {Map<string, Promise<{kind: 'text'|'binary', data: any}>>} decodes in flight, shared by concurrent callers */
  const decoding = new Map();
  async function decode(name) {
    const cached = decoded.get(name);
    if (cached) return cached;
    // Two concurrent loads of one asset share the work: the first decode drops the raw payload from the registry.
    if (decoding.has(name)) return decoding.get(name);
    const p = (async () => {
      await ensureRegistered(name);
      const raw = /** @type {{encoding: string, payload: string}} */ (registry.get(name));
      /** @type {{kind: 'text'|'binary', data: any}} */
      let result;
      if (raw.encoding === 'text') result = { kind: 'text', data: raw.payload };
      else if (raw.encoding === 'base64') result = { kind: 'binary', data: (await base64InTurns(raw.payload)).buffer };
      else if (raw.encoding === 'gzip+base64') result = { kind: 'binary', data: (await gunzip(await base64InTurns(raw.payload))).buffer };
      else throw new Error('Unknown encoding ' + raw.encoding + ' for ' + name);
      registry.delete(name); // drop the large base64 string
      decoded.set(name, result);
      return result;
    })();
    decoding.set(name, p);
    try { return await p; } finally { decoding.delete(name); }
  }

  /** @returns {Promise<ArrayBuffer|string>} */
  async function load(name) { return (await decode(name)).data; }

  /** @returns {Promise<string>} */
  async function loadText(name) {
    const e = await decode(name);
    return e.kind === 'text' ? e.data : new TextDecoder().decode(new Uint8Array(e.data));
  }

  /** Decoded entry if already in memory, otherwise null (no loading). */
  function peek(name) { return decoded.get(name) || null; }

  /**
   * Provide an asset that was not shipped as a wrapper file: a component fetched on demand (platform/components) or
   * generated text. It behaves like a decoded asset from then on (until taken by a worker transfer).
   * @param {string} name @param {'text'|'binary'} kind @param {string|ArrayBuffer} data
   */
  function provide(name, kind, data) {
    decoded.set(name, { kind, data });
    if (!manifestData.assets[name]) manifestData.assets[name] = { file: null, encoding: kind === 'text' ? 'text' : 'binary', size: kind === 'text' ? String(data).length : /** @type {ArrayBuffer} */ (data).byteLength, provided: true };
  }

  /** Remove a decoded asset from the cache (after transferring its buffer to a worker). */
  function take(name) { const e = decoded.get(name); decoded.delete(name); return e; }

  /** @param {string} prefix @returns {string[]} */
  function names(prefix) { return Object.keys(manifestData.assets).filter((n) => n.startsWith(prefix)); }

  async function loadAll(prefix) { const list = names(prefix); await Promise.all(list.map(decode)); return list; }

  function info(name) { return manifestData.assets[name]; }
  function libraries() { return manifestData.libraries; }
  /**
   * A component on demand that tools/wrap_assets.py made and lists in the manifest (not an asset: it is not in the release ZIP and is
   * fetched after consent by platform/components, F562 b): its file, size and SHA-256, or null.
   * @param {string} name @returns {{file: string, size: number, sha256: string, library: string}|null}
   */
  function component(name) { return (/** @type {any} */ (manifestData).components || {})[name] || null; }

  /**
   * Import an ES module shipped as text, via a blob: URL (works under file:// in Chromium and Firefox).
   * @param {string} name asset name of the module text
   */
  async function importModule(name) {
    const text = await loadText(name);
    const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    try { return await import(url); } finally { URL.revokeObjectURL(url); }
  }

  /** @type {Map<string, {index: any, urls: Map<string, string>, pending: Map<string, Promise<string>>, modules: Map<string, Promise<any>>}>} */
  const graphs = new Map();
  async function graphUrl(g, lib, spec) {
    if (g.urls.has(spec)) return g.urls.get(spec);
    if (g.pending.has(spec)) return g.pending.get(spec);
    const p = (async () => {
      const m = g.index.modules[spec];
      if (!m) throw new Error('Unknown module ' + spec + ' in graph ' + lib);
      let text = await loadText(lib + '/graph/' + m.file);
      for (const [from, to] of m.rewrites || []) {
        if (!text.includes(from)) throw new Error('Rewrite not found in ' + spec);
        text = text.replace(from, to);
      }
      if (m.append) text += '\n' + m.append;
      for (const [lit, dep] of Object.entries(m.deps || {})) {
        const url = await graphUrl(g, lib, dep);
        text = text.split('"' + lit + '"').join('"' + url + '"').split("'" + lit + "'").join("'" + url + "'");
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
      g.urls.set(spec, url);
      return url;
    })();
    g.pending.set(spec, p); p.catch(() => g.pending.delete(spec));
    return p;
  }
  /**
   * Import an ES module graph fetched by tools/fetch_vendor.py (type "esm-graph", e.g. mdb-reader): every module
   * text becomes a blob: URL in dependency order, its import specifiers rewritten to the URLs of its
   * dependencies (barrels were inlined and self-imports turned into aliases by the tool, so the graph is
   * acyclic). Works under file:// in Chromium and Firefox without import maps.
   * @param {string} lib library name in vendor.json @param {string} [spec] a module of the graph (default: the entry)
   */
  async function importGraph(lib, spec) {
    let g = graphs.get(lib);
    if (!g) {
      const index = JSON.parse(await loadText(lib + '/graph/index.json'));
      g = { index, urls: new Map(), pending: new Map(), modules: new Map() };
      graphs.set(lib, g);
    }
    const target = spec || g.index.entry;
    const had = g.modules.get(target); if (had) return had;
    // One that failed is not kept: the next try fetches what is missing.
    const made = graphUrl(g, lib, target).then((url) => import(url)); g.modules.set(target, made); made.catch(() => g.modules.delete(target));
    return made;
  }

  /** Load a directly shipped (non-wrapped) vendor script such as vendor/d3/d3.min.js. */
  function loadVendorScript(relativePath) { return loadScript(base() + relativePath); }

  /** @type {Map<string, Promise<string>>} */ const factories = new Map();
  /**
   * The factory of a directly shipped UMD script as text, for a Blob worker: file:// lets no worker load the file and lets no page read
   * it, but the script hands its factory to an AMD loader when there is one. The page is that loader for this script alone, told by the
   * script being run, so that others loading meanwhile see none. @param {string} relativePath @returns {Promise<string>} `function (exports) {…}`
   */
  function vendorFactory(relativePath) {
    const had = factories.get(relativePath); if (had) return had;
    const made = new Promise((resolve, reject) => {
      const s = document.createElement('script'); let source = ''; const define = Object.assign((/** @type {any[]} */ ...a) => { const f = a[a.length - 1]; if (typeof f === 'function') source = Function.prototype.toString.call(f); }, { amd: {} });
      const was = Object.getOwnPropertyDescriptor(globalThis, 'define'); const undo = () => { s.remove(); if (was) Object.defineProperty(globalThis, 'define', was); else delete /** @type {any} */ (globalThis).define; };
      Object.defineProperty(globalThis, 'define', { configurable: true, get: () => (document.currentScript === s ? define : was ? (was.get ? was.get() : was.value) : undefined) });
      s.onload = () => { undo(); if (source) resolve(source); else reject(new Error(relativePath + ': no factory')); }; s.onerror = () => { undo(); reject(new Error(relativePath)); };
      s.src = base() + relativePath; document.head.append(s);
    });
    factories.set(relativePath, made); made.catch(() => factories.delete(relativePath)); return made;
  }

  D.assets = { manifest, addEntries, register, decode, load, loadText, fetchScript, onProgress: (fn) => { progressListeners.add(fn); return () => progressListeners.delete(fn); }, loading: () => Array.from(inFlight.values()), loadAll, peek, take, provide, names, info, libraries, component, importModule, importGraph, loadScript, loadVendorScript, vendorFactory, decodeBase64, gunzip };
  D.define('platform/assets', [], () => D.assets);
})();
